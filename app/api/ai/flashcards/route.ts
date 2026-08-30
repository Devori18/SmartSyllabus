import { NextResponse } from "next/server";
import { z } from "zod";
import { google } from "@ai-sdk/google";
import { generateText } from "ai";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { aiGenerationRateLimit } from "@/lib/rate-limit";

const MAX_RAW_CONTENT_CHARS = 20_000;
const AI_TIMEOUT_MS = 30_000;

const RequestSchema = z.object({
  studyPlanId: z.string().min(1),
  topicId: z.string().min(1).optional(),
  count: z.coerce.number().int().min(1).max(20).default(10),
});

const FlashcardSchema = z.object({
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
});

const FlashcardResponseSchema = z.object({
  flashcards: z.array(FlashcardSchema).min(1).max(20),
});

async function generateTextWithTimeout(
  ...args: Parameters<typeof generateText>
): Promise<Awaited<ReturnType<typeof generateText>>> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const [options] = args;
    return await generateText({ ...options, abortSignal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function stripCodeFence(text: string): string {
  return text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/, "")
    .trim();
}

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Rate limit by user.id BEFORE any expensive work (DB reads, AI calls).
    // This is the real cost-abuse guard for this endpoint.
    const { success, limit, remaining, reset } = await aiGenerationRateLimit.limit(user.id);
    if (!success) {
      return NextResponse.json(
        { error: "You've reached the generation limit. Please try again later." },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": String(limit),
            "X-RateLimit-Remaining": String(remaining),
            "X-RateLimit-Reset": String(reset),
          },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const result = RequestSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { studyPlanId, topicId, count } = result.data;

    const plan = await prisma.studyPlan.findUnique({
      where: { id: studyPlanId },
      include: { topics: true },
    });

    if (!plan || plan.userId !== user.id) {
      return NextResponse.json({ error: "Study plan not found" }, { status: 404 });
    }

    let scopeLabel: string;
    if (topicId) {
      const topic = plan.topics.find((t) => t.id === topicId);
      if (!topic) {
        return NextResponse.json({ error: "Topic not found in this plan" }, { status: 404 });
      }
      scopeLabel = `Focus specifically on this topic: "${topic.name}" (difficulty: ${topic.difficulty ?? "unspecified"}).`;
    } else {
      const topicNames = plan.topics.map((t) => t.name).join(", ") || "(no topics extracted)";
      scopeLabel = `Cover the whole plan. Extracted topics: ${topicNames}.`;
    }

    const rawContent = (plan.rawContent ?? "").slice(0, MAX_RAW_CONTENT_CHARS);
    if (!rawContent.trim()) {
      return NextResponse.json(
        { error: "This plan has no source content to generate flashcards from." },
        { status: 422 }
      );
    }

    const promptText = `
You are generating study flashcards from syllabus source material.

${scopeLabel}

Generate exactly ${count} flashcards. Return ONLY valid JSON in this exact shape:
{
  "flashcards": [
    { "front": string, "back": string }
  ]
}

RULES:
- "front" is a short question or term, "back" is the answer/definition.
- Base flashcards only on the SOURCE CONTENT below — do not invent facts not supported by it.
- Return JSON ONLY — no markdown, no backticks, no commentary.

SOURCE CONTENT:
${rawContent}
`;

    const model = google(process.env.GEMINI_MODEL || "gemini-2.0-flash");

    let aiResult;
    try {
      aiResult = await generateTextWithTimeout({ model, prompt: promptText });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      console.error("Gemini call failed (flashcards):", error);
      return NextResponse.json(
        {
          error: timedOut
            ? "Flashcard generation took too long. Please try again."
            : "Unable to generate flashcards",
        },
        { status: timedOut ? 504 : 502 }
      );
    }

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(stripCodeFence(aiResult.text));
    } catch {
      console.error("Gemini returned non-JSON output (flashcards):", aiResult.text);
      return NextResponse.json(
        { error: "Could not generate flashcards from this content. Try again." },
        { status: 422 }
      );
    }

    const validated = FlashcardResponseSchema.safeParse(rawParsed);
    if (!validated.success) {
      console.error("Flashcard response failed validation:", validated.error.flatten(), rawParsed);
      return NextResponse.json(
        { error: "Could not generate flashcards from this content. Try again." },
        { status: 422 }
      );
    }

    return NextResponse.json({ data: validated.data.flashcards });
  } catch (error) {
    console.error("Unexpected error in /api/ai/flashcards:", error);
    return NextResponse.json({ error: "Unable to generate flashcards" }, { status: 500 });
  }
}