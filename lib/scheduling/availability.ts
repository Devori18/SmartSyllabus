export interface TimeRange {
  start: number;
  end: number;
}

function validateRange(range: TimeRange): void {
  if (!Number.isInteger(range.start)) {
    throw new Error("Invalid range start");
  }

  if (!Number.isInteger(range.end)) {
    throw new Error("Invalid range end");
  }

  if (
    range.start < 0 ||
    range.end > 1440 ||
    range.start >= range.end
  ) {
    throw new Error("Invalid time range");
  }
}

export function mergeTimeRanges(
  ranges: TimeRange[]
): TimeRange[] {
  if (ranges.length === 0) {
    return [];
  }

  ranges.forEach(validateRange);

  const sorted = ranges
    .map(range => ({
      start: range.start,
      end: range.end,
    }))
    .sort((a, b) => a.start - b.start);

  const merged: TimeRange[] = [sorted[0]];

  for (const current of sorted.slice(1)) {
    const previous = merged[merged.length - 1];

    if (current.start <= previous.end) {
      previous.end = Math.max(
        previous.end,
        current.end
      );
    } else {
      merged.push(current);
    }
  }

  return merged;
}

export function findFreeTimeRanges(
  blockedRanges: TimeRange[],
  dayStart = 480,
  dayEnd = 1260,
  minDuration = 30
): TimeRange[] {
  if (dayStart < 0 || dayEnd > 1440) {
    throw new Error("Invalid day boundaries");
  }

  if (dayStart >= dayEnd) {
    throw new Error(
      "dayStart must be before dayEnd"
    );
  }

  if (minDuration <= 0) {
    throw new Error(
      "minDuration must be positive"
    );
  }

  const merged = mergeTimeRanges(
    blockedRanges
      .map(range => ({
        start: Math.max(range.start, dayStart),
        end: Math.min(range.end, dayEnd),
      }))
      .filter(range => range.start < range.end)
  );

  const free: TimeRange[] = [];

  let cursor = dayStart;

  for (const block of merged) {
    if (cursor < block.start) {
      const duration = block.start - cursor;

      if (duration >= minDuration) {
        free.push({
          start: cursor,
          end: block.start,
        });
      }
    }

    cursor = Math.max(cursor, block.end);
  }

  if (cursor < dayEnd) {
    const duration = dayEnd - cursor;

    if (duration >= minDuration) {
      free.push({
        start: cursor,
        end: dayEnd,
      });
    }
  }

  return free;
}

export function intersectTimeRanges(
  ranges: TimeRange[][]
): TimeRange[] {
  if (ranges.length === 0) {
    return [];
  }

  let result = ranges[0];

  for (const currentRanges of ranges.slice(1)) {
    const intersections: TimeRange[] = [];

    for (const a of result) {
      for (const b of currentRanges) {
        const start = Math.max(a.start, b.start);
        const end = Math.min(a.end, b.end);

        if (start < end) {
          intersections.push({ start, end });
        }
      }
    }

    result = mergeTimeRanges(intersections);

    if (result.length === 0) {
      break;
    }
  }

  return result;
}
