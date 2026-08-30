import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { groupJoinRateLimit } from "@/lib/rate-limit";

const JoinGroupSchema = z.object({
  joinCode: z.string().trim().min(1).max(20),
});

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Join codes are guessable strings by design (users type them). Rate
    // limit attempts per user to slow brute-force enumeration.
    const { success } = await groupJoinRateLimit.limit(user.id);
    if (!success) {
      return NextResponse.json(
        { error: "Too many join attempts. Please try again later." },
        { status: 429 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const result = JoinGroupSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const joinCode = result.data.joinCode.toUpperCase();

    const group = await prisma.group.findUnique({ where: { joinCode } });
    if (!group) {
      return NextResponse.json({ error: "Invalid join code" }, { status: 404 });
    }

    try {
      const membership = await prisma.groupMember.create({
        data: { groupId: group.id, userId: user.id, role: "member" },
      });
      return NextResponse.json({ data: { group, membership } }, { status: 201 });
    } catch (error) {
      // Handles the race of two concurrent join requests for the same
      // user, same group — same P2002 pattern used in registration.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          { error: "You're already a member of this group" },
          { status: 409 }
        );
      }
      throw error;
    }
  } catch (error) {
    console.error("Group join failed:", error);
    return NextResponse.json({ error: "Unable to join group" }, { status: 500 });
  }
}