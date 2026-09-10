import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const plans = await prisma.studyPlan.findMany({
      where: { userId: user.id },
      orderBy: { examDate: "asc" },
      include: { tasks: { select: { completed: true } } },
    });

    return NextResponse.json({
      data: plans.map(({ tasks, ...plan }) => {
        const completedTasks = tasks.filter((task) => task.completed).length;
        return {
          ...plan,
          totalTasks: tasks.length,
          completedTasks,
          progress: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
        };
      }),
    });
  } catch (error) {
    console.error("Failed to list study plans:", error);
    return NextResponse.json({ error: "Failed to load study plans" }, { status: 500 });
  }
}