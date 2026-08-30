import { prisma } from "@/lib/db";

/**
 * Returns the requesting user's membership row for a group, or null if
 * they're not a member (or the group doesn't exist — Prisma returns null
 * either way, which is what we want: a non-member should get the same
 * "not found" response as a nonexistent group, not a 403 that confirms
 * the group exists).
 */
export async function getGroupMembership(groupId: string, userId: string) {
  return prisma.groupMember.findUnique({
    where: { groupId_userId: { groupId, userId } },
  });
}