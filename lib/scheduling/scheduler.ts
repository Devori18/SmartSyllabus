export interface SchedulableTopic {
  id: string;
  name: string;
  estimatedMinutes: number;
  weight: number;
  difficulty: number;
}

export interface GeneratedTask {
  topicId: string;
  title: string;
  scheduledFor: Date;
  estimatedMinutes: number;
}

interface GenerateStudyTasksOptions {
  topics: SchedulableTopic[];
  examDate: Date;
  startDate?: Date; // defaults to "tomorrow" relative to now
  maxSessionMinutes?: number;
  sessionHour?: number; // 0-23, local hour sessions are anchored to
  blockedSlots?: { dayOfWeek: number; startMinute: number; endMinute: number }[];
}

const DEFAULT_MAX_SESSION_MINUTES = 45;
const MIN_SESSION_MINUTES = 15;
const DEFAULT_SESSION_HOUR = 18;

/**
 * Splits each topic into bounded-size study sessions and interleaves them
 * (round-robin, not "finish topic A before starting topic B") across every
 * day between now and examDate. Higher-weight topics are queued earlier so
 * they get first pick of early days. Multiple sessions landing on the same
 * day get sequential (non-overlapping) time slots.
 *
 * Pure function — no I/O, no Prisma — so it's independently testable and
 * reusable. v1 heuristic: doesn't yet account for the user's Timetable
 * (class schedule) or timezone. Good enough to make the feature work;
 * worth revisiting once real usage data exists.
 */
export function generateStudyTasks({
  topics,
  examDate,
  startDate,
  maxSessionMinutes = DEFAULT_MAX_SESSION_MINUTES,
  sessionHour = DEFAULT_SESSION_HOUR,
  blockedSlots = [],
}: GenerateStudyTasksOptions): GeneratedTask[] {
  if (topics.length === 0) return [];

  const today = startDate ?? new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const examDay = new Date(examDate.getFullYear(), examDate.getMonth(), examDate.getDate());
  const start = new Date(todayStart);
  if (examDay.getTime() > todayStart.getTime()) start.setDate(start.getDate() + 1);

  const daysAvailable = Math.max(
    1,
    Math.round((examDay.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  );

  interface Session {
    topicId: string;
    title: string;
    minutes: number;
  }

  const sortedTopics = [...topics].sort((a, b) => b.weight - a.weight);
  const sessionQueue: Session[] = [];

  for (const topic of sortedTopics) {
    let remaining = topic.estimatedMinutes;
    let part = 1;
    const totalParts = Math.ceil(topic.estimatedMinutes / maxSessionMinutes);

    while (remaining > 0) {
      // Fold a trailing sliver (< MIN_SESSION_MINUTES) into the previous
      // chunk of the same topic instead of creating a near-empty session.
      if (remaining < MIN_SESSION_MINUTES && sessionQueue.length > 0) {
        const last = sessionQueue[sessionQueue.length - 1];
        if (last.topicId === topic.id) {
          last.minutes += remaining;
          remaining = 0;
          break;
        }
      }

      const minutes = Math.min(maxSessionMinutes, remaining);
      sessionQueue.push({
        topicId: topic.id,
        title: totalParts > 1 ? `${topic.name} (Part ${part}/${totalParts})` : topic.name,
        minutes,
      });
      remaining -= minutes;
      part += 1;
    }
  }

  const minutesUsedPerDay = new Map<number, number>();
  const tasks: GeneratedTask[] = [];

  for (let i = 0; i < sessionQueue.length; i++) {
    const dayOffset = i % daysAvailable;
    const minutesAlreadyToday = minutesUsedPerDay.get(dayOffset) ?? 0;
    const session = sessionQueue[i];

    const scheduledFor = new Date(start);
    scheduledFor.setDate(start.getDate() + dayOffset);
    scheduledFor.setHours(sessionHour, 0, 0, 0);
    let sessionStartMinute = sessionHour * 60 + minutesAlreadyToday;
    const dayOfWeek = scheduledFor.getDay();
    const daySlots = blockedSlots.filter((slot) => slot.dayOfWeek === dayOfWeek);
    let moved = true;
    while (moved) {
      moved = false;
      for (const slot of daySlots) {
        if (sessionStartMinute < slot.endMinute && sessionStartMinute + session.minutes > slot.startMinute) {
          sessionStartMinute = slot.endMinute;
          moved = true;
        }
      }
    }
    scheduledFor.setMinutes(sessionStartMinute);

    tasks.push({
      topicId: session.topicId,
      title: session.title,
      scheduledFor,
      estimatedMinutes: session.minutes,
    });

    minutesUsedPerDay.set(dayOffset, sessionStartMinute - sessionHour * 60 + session.minutes);
  }

  return tasks;
}