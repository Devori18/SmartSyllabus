import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;

    const task = await prisma.studyTask.findUnique({
      where: { id },
      select: { studyPlan: { select: { userId: true } }, completed: true },
    });

    if (!task || task.studyPlan.userId !== user.id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const updated = await prisma.studyTask.update({
      where: { id },
      data: {
        completed: !task.completed,
        completedAt: !task.completed ? new Date() : null,
      },
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error("Failed to update study task:", error);
    return NextResponse.json({ error: "Failed to update study task" }, { status: 500 });
  }
}