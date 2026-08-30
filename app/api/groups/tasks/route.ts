import { NextResponse } from "next/server";
import { z } from "zod";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getGroupMembership } from "@/lib/groups/access";

const CreateTaskSchema = z.object({
  groupId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  dueAt: z.coerce.date().optional(),
  assignedToId: z.string().min(1).optional(),
});

const UpdateTaskSchema = z.object({
  taskId: z.string().min(1),
  completed: z.boolean().optional(),
  assignedToId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  dueAt: z.coerce.date().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const groupId = searchParams.get("groupId");
    if (!groupId) {
      return NextResponse.json({ error: "groupId is required" }, { status: 400 });
    }

    const membership = await getGroupMembership(groupId, user.id);
    if (!membership) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const tasks = await prisma.groupTask.findMany({
      where: { groupId },
      orderBy: [{ completed: "asc" }, { dueAt: "asc" }],
    });

    return NextResponse.json({ data: tasks });
  } catch (error) {
    console.error("Failed to load group tasks:", error);
    return NextResponse.json({ error: "Unable to load tasks" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const result = CreateTaskSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { groupId, title, description, dueAt, assignedToId } = result.data;

    const membership = await getGroupMembership(groupId, user.id);
    if (!membership) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    // If assigning to someone, they must actually be a member of THIS
    // group — otherwise this becomes a way to assign tasks to (or leak
    // membership info about) arbitrary users outside the group.
    if (assignedToId) {
      const assigneeMembership = await getGroupMembership(groupId, assignedToId);
      if (!assigneeMembership) {
        return NextResponse.json(
          { error: "Assignee is not a member of this group" },
          { status: 400 }
        );
      }
    }

    const task = await prisma.groupTask.create({
      data: { groupId, title, description, dueAt, assignedToId },
    });

    return NextResponse.json({ data: task }, { status: 201 });
  } catch (error) {
    console.error("Failed to create group task:", error);
    return NextResponse.json({ error: "Unable to create task" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const result = UpdateTaskSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { taskId, ...updates } = result.data;

    const task = await prisma.groupTask.findUnique({ where: { id: taskId } });
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    // Ownership check by way of group membership — task IDs aren't scoped
    // to a user, so we must resolve groupId first, then verify membership.
    const membership = await getGroupMembership(task.groupId, user.id);
    if (!membership) {
      // 404, not 403 — don't confirm the task exists to a non-member.
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    if (updates.assignedToId) {
      const assigneeMembership = await getGroupMembership(task.groupId, updates.assignedToId);
      if (!assigneeMembership) {
        return NextResponse.json(
          { error: "Assignee is not a member of this group" },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.groupTask.update({
      where: { id: taskId },
      data: updates,
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error("Failed to update group task:", error);
    return NextResponse.json({ error: "Unable to update task" }, { status: 500 });
  }
}