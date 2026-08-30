import { NextResponse } from "next/server";
import { z } from "zod";

import { getAuthenticatedUser } from "@/lib/auth";
import { parseSyllabus } from "@/lib/ai/gemini";
import { aiGenerationRateLimit } from "@/lib/rate-limit";

const MAX_CONTENT_CHARS = 20_000;
const AI_TIMEOUT_MS = 30_000;

const RequestSchema = z.object({
  content: z
    .string()
    .trim()
    .min(20, "Please provide more syllabus content")
    .max(MAX_CONTENT_CHARS, "Syllabus is too large"),
});

const AiTopicSchema = z.object({
  name: z.string().trim().min(1),
  estimatedMinutes: z.coerce.number().positive().max(24 * 60),
});

const AiDeadlineSchema = z.object({
  title: z.string().trim().min(1).optional(),
  date: z.string().trim().min(1).optional(),
});

const AiResponseSchema = z.object({
  topics: z.array(AiTopicSchema).min(1, "No topics could be extracted"),
  deadlines: z.array(AiDeadlineSchema).optional().default([]),
});

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    ),
  ]);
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

    let aiResult: unknown;
    try {
      aiResult = await withTimeout(
        parseSyllabus(result.data.content),
        AI_TIMEOUT_MS,
        "Syllabus analysis"
      );
    } catch (error) {
      const timedOut = error instanceof Error && error.message.includes("timed out");
      console.error("Gemini call failed:", error);
      return NextResponse.json(
        {
          error: timedOut
            ? "Syllabus analysis took too long. Please try again."
            : "Unable to analyze syllabus",
        },
        { status: timedOut ? 504 : 502 }
      );
    }

    const validated = AiResponseSchema.safeParse(aiResult);
    if (!validated.success) {
      console.error("Gemini returned an unexpected shape:", validated.error.flatten(), aiResult);
      return NextResponse.json(
        { error: "Could not extract structured topics from this syllabus. Try pasting more detail." },
        { status: 422 }
      );
    }

    const { topics, deadlines } = validated.data;
    const firstDeadline = deadlines[0];

    if (!firstDeadline?.date) {
      return NextResponse.json(
        {
          error:
            "We couldn't detect an exam or deadline date in this syllabus. Please include a date and try again.",
        },
        { status: 422 }
      );
    }

    const examDateMs = new Date(firstDeadline.date).getTime();
    if (Number.isNaN(examDateMs)) {
      return NextResponse.json(
        {
          error: `Detected date "${firstDeadline.date}" isn't valid. Please check the syllabus content.`,
        },
        { status: 422 }
      );
    }

    const transformed = {
      title: firstDeadline.title?.trim() || "Untitled Study Plan",
      examDate: firstDeadline.date,
      topics: topics.map((t) => ({
        name: t.name,
        durationMinutes: t.estimatedMinutes,
      })),
    };

    return NextResponse.json({ data: transformed });
  } catch (error) {
    console.error("Unexpected error in /api/ai/parse:", error);
    return NextResponse.json({ error: "Unable to analyze syllabus" }, { status: 500 });
  }
}