import { prisma } from "@/lib/db";

/**
 * Finds an existing timetable entry for this user that overlaps the given
 * day/time range. Pass excludeId when checking an update, so the entry
 * being edited doesn't conflict with itself.
 */
export async function findTimetableConflict(
  userId: string,
  dayOfWeek: number,
  startMinute: number,
  endMinute: number,
  excludeId?: string
) {
  return prisma.timetable.findFirst({
    where: {
      userId,
      dayOfWeek,
      startMinute: { lt: endMinute },
      endMinute: { gt: startMinute },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}