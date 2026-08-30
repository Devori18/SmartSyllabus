export function validateTimeRange(
  startMinute: number,
  endMinute: number
): void {
  if (!Number.isInteger(startMinute)) {
    throw new Error("Invalid start time");
  }

  if (!Number.isInteger(endMinute)) {
    throw new Error("Invalid end time");
  }

  if (startMinute < 0 || startMinute > 1439) {
    throw new Error("Invalid start time");
  }

  if (endMinute < 1 || endMinute > 1440) {
    throw new Error("Invalid end time");
  }

  if (startMinute >= endMinute) {
    throw new Error("Start time must be before end time");
  }
}

export function formatMinutes(minutes: number): string {
  if (
    !Number.isInteger(minutes) ||
    minutes < 0 ||
    minutes > 1440
  ) {
    throw new Error("Invalid minute value");
  }

  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  return `${hours.toString().padStart(2, "0")}:${mins
    .toString()
    .padStart(2, "0")}`;
}
