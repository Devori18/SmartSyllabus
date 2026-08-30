import { prisma } from "../db";

export async function requireGroupMember(
  userId: string,
  groupId: string
) {
  const membership =
    await prisma.groupMember.findUnique({
      where: {
        groupId_userId: {
          groupId,
          userId,
        },
      },
    });

  if (!membership) {
    throw new Error(
      "GROUP_ACCESS_DENIED"
    );
  }

  return membership;
}

export async function requireGroupAdmin(
  userId: string,
  groupId: string
) {
  const membership =
    await requireGroupMember(
      userId,
      groupId
    );

  if (membership.role !== "admin") {
    throw new Error(
      "GROUP_ADMIN_REQUIRED"
    );
  }

  return membership;
}
