import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";
import { TimetableSchema } from "@/lib/validation/timetable";
import { validateTimeRange } from "@/lib/time";
import { findTimetableConflict } from "@/lib/timetable/conflict";

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const dayParam = searchParams.get("day");

    let dayOfWeek: number | undefined;
    if (dayParam !== null) {
      const parsedDay = Number(dayParam);
      if (!Number.isInteger(parsedDay) || parsedDay < 0 || parsedDay > 6) {
        return NextResponse.json({ error: "Invalid dayOfWeek" }, { status: 400 });
      }
      dayOfWeek = parsedDay;
    }

    const timetable = await prisma.timetable.findMany({
      where: {
        userId: user.id,
        ...(dayOfWeek !== undefined ? { dayOfWeek } : {}),
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });

    return NextResponse.json({ data: timetable });
  } catch (error) {
    console.error("GET /api/timetable failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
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

    const result = TimetableSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Validation failed", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const data = result.data;

    // validateTimeRange presumably throws on an invalid range — caught here
    // and converted to a 400, instead of falling into the generic catch
    // below and surfacing as a misleading 500.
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
      data.endMinute
    );

    if (conflict) {
      return NextResponse.json(
        { error: "This class overlaps an existing timetable entry" },
        { status: 409 }
      );
    }

    const timetable = await prisma.timetable.create({
      data: {
        userId: user.id,
        dayOfWeek: data.dayOfWeek,
        subject: data.subject,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
        location: data.location || null,
      },
    });

    return NextResponse.json({ data: timetable }, { status: 201 });
  } catch (error) {
    console.error("POST /api/timetable failed:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}