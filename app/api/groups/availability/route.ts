import { NextResponse } from "next/server";
import { z } from "zod";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getGroupMembership } from "@/lib/groups/access";

const SlotSchema = z
  .object({
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startMinute: z.coerce.number().int().min(0).max(1439),
    endMinute: z.coerce.number().int().min(1).max(1440),
  })
  .refine((slot) => slot.endMinute > slot.startMinute, {
    message: "endMinute must be after startMinute",
    path: ["endMinute"],
  });

const SubmitAvailabilitySchema = z.object({
  groupId: z.string().min(1),
  slots: z.array(SlotSchema).max(50),
});

interface Interval {
  start: number;
  end: number;
}

// Intersects per-member interval lists for a single day, returning only
// the ranges where EVERY considered member is free.
function intersectIntervals(memberSlotLists: Interval[][]): Interval[] {
  if (memberSlotLists.length === 0) return [];

  let common: Interval[] = [...memberSlotLists[0]].sort((a, b) => a.start - b.start);

  for (let i = 1; i < memberSlotLists.length; i++) {
    const next = [...memberSlotLists[i]].sort((a, b) => a.start - b.start);
    const merged: Interval[] = [];

    for (const a of common) {
      for (const b of next) {
        const start = Math.max(a.start, b.start);
        const end = Math.min(a.end, b.end);
        if (start < end) merged.push({ start, end });
      }
    }

    common = merged;
    if (common.length === 0) break;
  }

  return common;
}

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

    const [members, allSlots] = await Promise.all([
      prisma.groupMember.findMany({ where: { groupId }, select: { userId: true } }),
      prisma.groupAvailability.findMany({ where: { groupId } }),
    ]);

    const memberIds = members.map((m) => m.userId);
    const submittedUserIds = new Set(allSlots.map((s) => s.userId));

    // Only compute overlap for members who've actually submitted something.
    // A member with no submission at all is excluded rather than treated
    // as "free all day" (would overstate real availability) or "busy all
    // day" (would understate it) — both are silent guesses we shouldn't make.
    const consideredUserIds = memberIds.filter((id) => submittedUserIds.has(id));

    const overlapByDay: Record<number, Interval[]> = {};

    for (let day = 0; day <= 6; day++) {
      const perMemberSlots: Interval[][] = consideredUserIds.map((userId) =>
        allSlots
          .filter((s) => s.userId === userId && s.dayOfWeek === day)
          .map((s) => ({ start: s.startMinute, end: s.endMinute }))
      );

      // A considered member with zero slots on this specific day means
      // they marked themselves unavailable that day — the whole day has
      // no overlap, not "ignore this member for today."
      if (perMemberSlots.some((slots) => slots.length === 0)) {
        overlapByDay[day] = [];
        continue;
      }

      overlapByDay[day] = intersectIntervals(perMemberSlots);
    }

    return NextResponse.json({
      data: {
        membersConsidered: consideredUserIds.length,
        totalMembers: memberIds.length,
        overlapByDay,
      },
    });
  } catch (error) {
    console.error("Failed to compute group availability:", error);
    return NextResponse.json({ error: "Unable to load availability" }, { status: 500 });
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

    const result = SubmitAvailabilitySchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { groupId, slots } = result.data;

    const membership = await getGroupMembership(groupId, user.id);
    if (!membership) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }

    // Replace-all semantics: each submission is the user's complete current
    // week for this group, not an incremental patch. Avoids ambiguity about
    // whether a second POST adds to or overwrites earlier slots.
    await prisma.$transaction([
      prisma.groupAvailability.deleteMany({ where: { groupId, userId: user.id } }),
      prisma.groupAvailability.createMany({
        data: slots.map((slot) => ({
          groupId,
          userId: user.id,
          dayOfWeek: slot.dayOfWeek,
          startMinute: slot.startMinute,
          endMinute: slot.endMinute,
        })),
      }),
    ]);

    return NextResponse.json({ data: { groupId, slotsSaved: slots.length } });
  } catch (error) {
    console.error("Failed to save group availability:", error);
    return NextResponse.json({ error: "Unable to save availability" }, { status: 500 });
  }
}