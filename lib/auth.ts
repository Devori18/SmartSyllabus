import { NextResponse } from "next/server";
import { auth } from "@/auth";

import { prisma } from "@/lib/db";

export async function getAuthenticatedUser() {
  const session = await auth();

  if (!session?.user?.id) {
    return null;
  }

  return prisma.user.findUnique({
    where: {
      id: session.user.id,
    },

    select: {
      id: true,
      email: true,
      name: true,
      timezone: true,
    },
  });
}

export async function requireAuthenticatedUser() {
  const user =
    await getAuthenticatedUser();

  if (!user) {
    throw new Error("UNAUTHENTICATED");
  }

  return user;
}

export function unauthorized(
  message = "Unauthorized"
) {
  return NextResponse.json(
    {
      error: message,
    },
    {
      status: 401,
    }
  );
}