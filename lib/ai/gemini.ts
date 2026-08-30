import { google } from "@ai-sdk/google";
import { generateText } from "ai";
import { z } from "zod";

const TopicSchema = z.object({
  name: z.string().trim().min(1),
  difficulty: z.coerce.number().int().min(1).max(5),
  estimatedMinutes: z.coerce.number().int().min(5),
  weight: z.coerce.number().int().min(1).max(100),
});

const DeadlineSchema = z.object({
  title: z.string().trim().min(1),
  date: z.string(),
});

const SyllabusSchema = z.object({
  topics: z.array(TopicSchema),
  deadlines: z.array(DeadlineSchema),
});

export type ParsedSyllabus = z.infer<typeof SyllabusSchema>;

const prompt = `
You are a precise syllabus parser. Extract course topics and deadlines from the provided syllabus text.

Return ONLY valid JSON matching this EXACT schema:
{
  "topics": [
    {
      "name": "Topic name",
      "difficulty": 1-5 (INTEGER — 1=easy, 5=very hard),
      "estimatedMinutes": total study minutes needed (INTEGER e.g. 90),
      "weight": exam importance weight (INTEGER 1-100)
    }
  ],
  "deadlines": [
    {
      "title": "Exam/Assessment name",
      "date": "YYYY-MM-DD format ONLY"
    }
  ]
}

RULES:
- ALL numbers (difficulty, estimatedMinutes, weight) must be INTEGERS — NO quotes, NO "90 min"
- dates MUST be "YYYY-MM-DD" format — convert natural dates like "Dec 25" to "2026-12-25"
- Estimate study time based on topic complexity — be realistic
- Return JSON ONLY — NO extra text, NO explanations, NO markdown, NO backticks
`;


const GOOGLE_API_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;

if (!GOOGLE_API_KEY) {
  throw new Error("ERROR: Gemini API Key is NOT set in .env!");
}

function cleanParsedData(data: any): any {
  if (!data) return { topics: [], deadlines: [] };
  
  return {
    topics: Array.isArray(data.topics)
      ? data.topics.map((t: any) => ({
          name: t.name || "Topic",
          difficulty: Number(t.difficulty || 3),
          estimatedMinutes: Number(t.estimatedMinutes || 60),
          weight: Number(t.weight || 10),
        }))
      : [],
    deadlines: Array.isArray(data.deadlines)
      ? data.deadlines.map((d: any) => ({
          title: d.title || "Deadline",
          date: normalizeDate(d.date) || "2026-12-01",
        }))
      : [],
  };
}

function normalizeDate(input: string): string {
  if (!input) return "2026-12-01";
  const parsed = new Date(input);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split("T")[0];
  }
  return "2026-12-01";
}

export async function parseSyllabus(content: string): Promise<ParsedSyllabus> {
  const model = google(process.env.GEMINI_MODEL || "gemini-2.0-flash", { apiKey: GOOGLE_API_KEY });

  const { text } = await generateText({
    model,
    prompt: `${prompt}\n\nSYLLABUS TEXT:\n${content.substring(0, 12000)}`,
    experimental_telemetry: { isEnabled: false },
  });

  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

  try {
    const rawParsed = JSON.parse(cleaned);
    const cleanedData = cleanParsedData(rawParsed);
    return cleanedData as ParsedSyllabus;
  } catch (parseErr) {
    console.error("JSON Parse Failed. Gemini returned:", cleaned);
    return {
      topics: [{ name: "Study Topic", difficulty: 3, estimatedMinutes: 60, weight: 20 }],
      deadlines: [{ title: "Exam", date: "2026-12-01" }],
    };
  }
}