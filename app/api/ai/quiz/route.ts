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
  count: z.coerce.number().int().min(1).max(15).default(8),
});

const QuizQuestionSchema = z.union([
  z.object({
    type: z.literal("multiple_choice"),
    question: z.string().trim().min(1),
    options: z.array(z.string().trim().min(1)).min(2).max(6),
    correctIndex: z.coerce.number().int().min(0),
  }),
  z.object({
    type: z.literal("short_answer"),
    question: z.string().trim().min(1),
    answer: z.string().trim().min(1),
  }),
]);

const QuizResponseSchema = z
  .object({
    questions: z.array(QuizQuestionSchema).min(1).max(15),
  })
  .superRefine((data, ctx) => {
    data.questions.forEach((q, i) => {
      if (q.type === "multiple_choice" && q.correctIndex >= q.options.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `correctIndex ${q.correctIndex} out of range for question ${i} (${q.options.length} options)`,
          path: ["questions", i, "correctIndex"],
        });
      }
    });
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
        { error: "This plan has no source content to generate a quiz from." },
        { status: 422 }
      );
    }

    const promptText = `
You are generating a study quiz from syllabus source material.

${scopeLabel}

Generate exactly ${count} questions, using a MIX of "multiple_choice" and "short_answer" types.
Return ONLY valid JSON in this exact shape:
{
  "questions": [
    { "type": "multiple_choice", "question": string, "options": string[], "correctIndex": number },
    { "type": "short_answer", "question": string, "answer": string }
  ]
}

RULES:
- "correctIndex" is a zero-based index into "options" and MUST point at the correct option.
- "options" must have between 2 and 6 choices for multiple_choice questions.
- Base questions only on the SOURCE CONTENT below — do not invent facts not supported by it.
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
      console.error("Gemini call failed (quiz):", error);
      return NextResponse.json(
        {
          error: timedOut
            ? "Quiz generation took too long. Please try again."
            : "Unable to generate quiz",
        },
        { status: timedOut ? 504 : 502 }
      );
    }

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(stripCodeFence(aiResult.text));
    } catch {
      console.error("Gemini returned non-JSON output (quiz):", aiResult.text);
      return NextResponse.json(
        { error: "Could not generate a quiz from this content. Try again." },
        { status: 422 }
      );
    }

    const validated = QuizResponseSchema.safeParse(rawParsed);
    if (!validated.success) {
      console.error("Quiz response failed validation:", validated.error.flatten(), rawParsed);
      return NextResponse.json(
        { error: "Could not generate a quiz from this content. Try again." },
        { status: 422 }
      );
    }

    return NextResponse.json({ data: validated.data.questions });
  } catch (error) {
    console.error("Unexpected error in /api/ai/quiz:", error);
    return NextResponse.json({ error: "Unable to generate quiz" }, { status: 500 });
  }
}