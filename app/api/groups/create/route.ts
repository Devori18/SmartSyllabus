import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "crypto";

import { getAuthenticatedUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const CreateGroupSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

const JOIN_CODE_LENGTH = 8;
// Excludes visually ambiguous characters (0/O, 1/I) so codes are easy to
// read aloud or type from a screenshot.
const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_JOIN_CODE_ATTEMPTS = 5;

function generateJoinCode(): string {
  const bytes = randomBytes(JOIN_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
    code += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return code;
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const memberships = await prisma.groupMember.findMany({
      where: { userId: user.id },
      include: { group: true },
      orderBy: { joinedAt: "desc" },
    });

    return NextResponse.json({
      data: memberships.map(({ group, role, joinedAt }) => ({ group, role, joinedAt })),
    });
  } catch (error) {
    console.error("Group list failed:", error);
    return NextResponse.json({ error: "Unable to load groups" }, { status: 500 });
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

    const result = CreateGroupSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid input", details: result.error.flatten() },
        { status: 400 }
      );
    }

    const { name } = result.data;

    // joinCode is unique. Collisions are astronomically unlikely at 8 chars
    // from a 33-char alphabet, but we retry on P2002 rather than assume.
    let group = null;
    for (let attempt = 0; attempt < MAX_JOIN_CODE_ATTEMPTS; attempt++) {
      const joinCode = generateJoinCode();
      try {
        group = await prisma.$transaction(async (tx) => {
          const created = await tx.group.create({
            data: { name, joinCode, createdById: user.id },
          });
          // Creator is auto-enrolled as a member with an elevated role.
          // No route currently checks this role, but it's set correctly
          // now so future admin-only actions don't need a backfill.
          await tx.groupMember.create({
            data: { groupId: created.id, userId: user.id, role: "owner" },
          });
          return created;
        });
        break;
      } catch (error: unknown) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "P2002"
        ) continue; // joinCode collision, retry
        throw error;
      }
    }

    if (!group) {
      console.error("Failed to generate a unique group join code after retries");
      return NextResponse.json(
        { error: "Could not create group right now. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({ data: group }, { status: 201 });
  } catch (error) {
    console.error("Group creation failed:", error);
    return NextResponse.json({ error: "Unable to create group" }, { status: 500 });
  }
}