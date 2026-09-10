import { NextResponse } from "next/server";
import { z } from "zod";
import { extractText, getDocumentProxy } from "unpdf";
import { google } from "@ai-sdk/google";
import { generateText } from "ai";

import { getAuthenticatedUser } from "@/lib/auth";
import { aiGenerationRateLimit } from "@/lib/rate-limit";

const MAX_PDF_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_CONTENT_CHARS = 20_000;
const AI_TIMEOUT_MS = 30_000;
const PDF_MAGIC_BYTES = "%PDF-";

const AiTopicSchema = z.object({
  name: z.string().trim().min(1),
  durationMinutes: z.coerce.number().positive().max(600),
});

const AiPdfResponseSchema = z.object({
  title: z.string().trim().min(1).optional(),
  examDate: z.string().trim().min(1).optional(),
  topics: z.array(AiTopicSchema).min(1, "No topics could be extracted"),
});

function isLikelyPdf(bytes: Uint8Array): boolean {
  const header = new TextDecoder("ascii").decode(bytes.slice(0, 5));
  return header === PDF_MAGIC_BYTES;
}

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

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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

    const formData = await request.formData();
    const pdfFile = formData.get("pdf") as File | null;
    if (!pdfFile) {
      return NextResponse.json({ error: "No PDF file provided" }, { status: 400 });
    }

    if (pdfFile.type !== "application/pdf") {
      return NextResponse.json({ error: "File must be a PDF" }, { status: 400 });
    }

    if (pdfFile.size > MAX_PDF_SIZE_BYTES) {
      return NextResponse.json(
        { error: `PDF must be under ${MAX_PDF_SIZE_BYTES / (1024 * 1024)}MB` },
        { status: 413 }
      );
    }

    const arrayBuffer = await pdfFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    if (!isLikelyPdf(bytes)) {
      return NextResponse.json(
        { error: "File does not appear to be a valid PDF" },
        { status: 400 }
      );
    }

    let rawText: string;
    try {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: true });
      rawText = text.trim();
    } catch (err) {
      console.error("PDF text extraction failed:", err);
      return NextResponse.json(
        { error: "Could not read this PDF. It may be encrypted, scanned, or corrupted. Please copy the text and paste it instead." },
        { status: 422 }
      );
    }

    if (rawText.length < 50) {
      return NextResponse.json(
        { error: "Not enough readable text found in this PDF. Please copy the text and paste it instead." },
        { status: 422 }
      );
    }

    const truncated = rawText.length > MAX_CONTENT_CHARS;
    const contentForAi = rawText.substring(0, MAX_CONTENT_CHARS);

    const promptText = `
Parse this syllabus and return ONLY valid JSON:
{
  "title": string,
  "examDate": string (YYYY-MM-DD ONLY),
  "topics": [
    { "name": string, "durationMinutes": number }
  ]
}

RULES:
- durationMinutes MUST be a NUMBER like 90 — NOT "90 min"
- examDate MUST be "YYYY-MM-DD" format
- Return JSON ONLY — no markdown, no backticks
`;

    const model = google(process.env.GEMINI_MODEL || "gemini-2.0-flash");

    let result;
    try {
      result = await generateTextWithTimeout({
        model,
        prompt: `${promptText}\n\nSYLLABUS TEXT:\n${contentForAi}`,
      });
    } catch (error: unknown) {
      const timedOut = error instanceof Error && error.name === "AbortError";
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

    const cleanJsonStr = result.text
      .replace(/^\s*```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(cleanJsonStr);
    } catch {
      console.error("Gemini returned non-JSON output:", cleanJsonStr);
      return NextResponse.json(
        { error: "Could not extract structured topics from this PDF. Try pasting the text instead." },
        { status: 422 }
      );
    }

    const validated = AiPdfResponseSchema.safeParse(rawParsed);
    if (!validated.success) {
      console.error("Gemini response failed schema validation:", validated.error.flatten(), rawParsed);
      return NextResponse.json(
        { error: "Could not extract structured topics from this PDF. Try pasting the text instead." },
        { status: 422 }
      );
    }

    if (!validated.data.examDate) {
      return NextResponse.json(
        { error: "We couldn't detect an exam or deadline date in this PDF. Please include a date and try again." },
        { status: 422 }
      );
    }

    const examDateMs = new Date(validated.data.examDate).getTime();
    if (Number.isNaN(examDateMs)) {
      return NextResponse.json(
        { error: `Detected date "${validated.data.examDate}" isn't valid. Please check the PDF content.` },
        { status: 422 }
      );
    }

    const normalizedData = {
      title: validated.data.title?.trim() || "Untitled Study Plan",
      examDate: validated.data.examDate,
      rawContent: contentForAi,
      topics: validated.data.topics.map((t) => ({
        name: t.name,
        durationMinutes: t.durationMinutes,
      })),
      ...(truncated && {
        warning: "This PDF was long — only the first portion was analyzed.",
      }),
    };

    return NextResponse.json({ data: normalizedData });
  } catch (err) {
    console.error("PDF Parse Error:", err);
    return NextResponse.json(
      { error: "Could not read PDF. Please copy text and paste instead." },
      { status: 500 }
    );
  }
}