import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { generateStudyTasks } from "@/lib/scheduling/scheduler";

const MAX_RAW_CONTENT_CHARS = 20_000;

const TopicInputSchema = z.object({
  name: z.string().trim().min(1).max(200),
  estimatedMinutes: z.coerce.number().positive().max(600),
  weight: z.coerce.number().min(0.1).max(10).default(1),
  difficulty: z.coerce.number().int().min(1).max(5).default(3),
});

// Accepts topics shaped either { estimatedMinutes } (this route's native
// shape) or { durationMinutes } (the shape /api/ai/parse and
// /api/ai/parse-pdf return), so the frontend can pass the AI response
// through directly without reshaping it first.
const CreateStudyPlanSchema = z.object({
  title: z.string().trim().min(1).max(200),
  examDate: z.coerce.date(),
  // The original syllabus text, if available — persisted so /api/ai/flashcards
  // and /api/ai/quiz have real source material to generate from later.
  rawContent: z.string().trim().max(MAX_RAW_CONTENT_CHARS).optional(),
  topics: z
    .array(
      z.preprocess((val) => {
        if (typeof val !== "object" || val === null) return val;
        const t = val as Record<string, unknown>;
        return { ...t, estimatedMinutes: t.estimatedMinutes ?? t.durationMinutes };
      }, TopicInputSchema)
    )
    .min(1, "At least one topic is required")
    .max(50, "Too many topics — please split this into multiple plans"),
});

  export async function GET(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
  ) {
    try {
      const user = await getAuthenticatedUser();
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const { id } = await params;
      const plan = await prisma.studyPlan.findFirst({
        where: { id, userId: user.id },
        include: {
          topics: true,
          tasks: { orderBy: { scheduledFor: "asc" } },
        },
      });

      if (!plan) {
        return NextResponse.json({ error: "Study plan not found" }, { status: 404 });
      }

      return NextResponse.json({ data: plan });
    } catch (error) {
      console.error("Study plan fetch failed:", error);
      return NextResponse.json({ error: "Unable to load study plan" }, { status: 500 });
    }
  }

  export async function DELETE(
    _request: Request,
    { params }: { params: Promise<{ id: string }> }
  ) {
    try {
      const user = await getAuthenticatedUser();
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const { id } = await params;
      const plan = await prisma.studyPlan.findFirst({
        where: { id, userId: user.id },
        select: { id: true },
      });

      if (!plan) {
        return NextResponse.json({ error: "Study plan not found" }, { status: 404 });
      }

      await prisma.studyPlan.delete({ where: { id: plan.id } });
      return NextResponse.json({ data: { id: plan.id } });
    } catch (error) {
      console.error("Study plan deletion failed:", error);
      return NextResponse.json({ error: "Unable to delete study plan" }, { status: 500 });
    }
  }

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const result = CreateStudyPlanSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { title, examDate, topics, rawContent } = result.data;

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (examDate < startOfToday) {
      return NextResponse.json(
        { error: "Exam date must be today or in the future" },
        { status: 422 }
      );
    }

    if (process.env.NODE_ENV === "development") {
      console.log("Creating study plan:", { title, examDate, topicCount: topics.length });
    }

    // Create the plan + topics first — the scheduler needs real, DB-generated
    // topic IDs before it can produce tasks that reference them.
    const plan = await prisma.studyPlan.create({
      data: {
        userId: user.id,
        title,
        examDate,
        rawContent: rawContent ?? "",
        topics: { create: topics },
      },
      include: { topics: true },
    });

    const generatedTasks = generateStudyTasks({
      topics: plan.topics,
      examDate: plan.examDate,
    });

    if (generatedTasks.length > 0) {
      await prisma.studyTask.createMany({
        data: generatedTasks.map((t) => ({
          studyPlanId: plan.id,
          topicId: t.topicId,
          userId: user.id,
          title: t.title,
          scheduledFor: t.scheduledFor,
          estimatedMinutes: t.estimatedMinutes,
        })),
      });
    }

    const fullPlan = await prisma.studyPlan.findUnique({
      where: { id: plan.id },
      include: { topics: true, tasks: true },
    });

    return NextResponse.json({ data: fullPlan }, { status: 201 });
  } catch (error) {
    console.error("Study plan creation failed:", error);
    return NextResponse.json({ error: "Unable to create study plan" }, { status: 500 });
  }
}