import { z } from "zod";

export const TimetableSchema = z
  .object({
    dayOfWeek: z
      .number()
      .int()
      .min(0)
      .max(6),

    subject: z
      .string()
      .trim()
      .min(1, "Subject is required")
      .max(200, "Subject is too long"),

    startMinute: z
      .number()
      .int()
      .min(0)
      .max(1439),

    endMinute: z
      .number()
      .int()
      .min(1)
      .max(1440),

    location: z
      .string()
      .trim()
      .max(200)
      .optional(),
  })
  .refine(
    (data) => data.startMinute < data.endMinute,
    {
      message: "Start time must be before end time",
      path: ["endMinute"],
    }
  );

export type TimetableInput = z.infer<
  typeof TimetableSchema
>;