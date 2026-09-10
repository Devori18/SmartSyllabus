import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { TimetableSchema } from "@/lib/validation/timetable";
import { validateTimeRange } from "@/lib/time";
import { findTimetableConflict } from "@/lib/timetable/conflict";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const existing = await prisma.timetable.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Timetable entry not found" }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const result = TimetableSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const data = result.data;

    try {
      validateTimeRange(data.startMinute, data.endMinute);
    } catch (rangeError) {
      return NextResponse.json(
        { error: rangeError instanceof Error ? rangeError.message : "Invalid time range" },
        { status: 400 }
      );
    }

    const conflict = await findTimetableConflict(
      user.id,
      data.dayOfWeek,
      data.startMinute,
      data.endMinute,
      id
    );

    if (conflict) {
      return NextResponse.json(
        { error: "This class overlaps an existing timetable entry" },
        { status: 409 }
      );
    }

    const updated = await prisma.timetable.update({
      where: { id },
      data: {
        dayOfWeek: data.dayOfWeek,
        subject: data.subject,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
        location: data.location || null,
      },
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error("PATCH /api/timetable/:id failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;

    const existing = await prisma.timetable.findFirst({
      where: { id, userId: user.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Timetable entry not found" }, { status: 404 });
    }

    await prisma.timetable.delete({ where: { id } });

    return NextResponse.json({ data: { id } });
  } catch (error) {
    console.error("DELETE /api/timetable/:id failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}