import { NextResponse } from "next/server";
import { z } from "zod";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getGroupMembership } from "@/lib/groups/access";

const CreateEventSchema = z
  .object({
    groupId: z.string().min(1),
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).optional(),
    startAt: z.coerce.date(),
    endAt: z.coerce.date(),
  })
  .refine((data) => data.endAt > data.startAt, {
    message: "endAt must be after startAt",
    path: ["endAt"],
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

    const events = await prisma.groupEvent.findMany({
      where: { groupId },
      orderBy: { startAt: "asc" },
    });

    return NextResponse.json({ data: events });
  } catch (error) {
    console.error("Failed to load group events:", error);
    return NextResponse.json({ error: "Unable to load events" }, { status: 500 });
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

    const result = CreateEventSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { groupId, title, description, startAt, endAt } = result.data;

    const membership = await getGroupMembership(groupId, user.id);
    if (!membership) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    const event = await prisma.groupEvent.create({
      data: { groupId, title, description, startAt, endAt },
    });

    return NextResponse.json({ data: event }, { status: 201 });
  } catch (error) {
    console.error("Failed to create group event:", error);
    return NextResponse.json({ error: "Unable to create event" }, { status: 500 });
  }
}