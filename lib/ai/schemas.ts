import { z } from "zod";

export const ParsedTopicSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(200),

  difficulty: z
    .number()
    .int()
    .min(1)
    .max(5),

  estimatedMinutes: z
    .number()
    .int()
    .min(15)
    .max(600),

  weight: z
    .number()
    .min(0.1)
    .max(10)
    .default(1),
});

export const ParsedDeadlineSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(200),

  date: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      "Date must use YYYY-MM-DD"
    ),
});

export const ParsedSyllabusSchema = z.object({
  topics: z
    .array(ParsedTopicSchema)
    .min(1)
    .max(100),

  deadlines: z
    .array(ParsedDeadlineSchema)
    .max(100),
});

export type ParsedSyllabus =
  z.infer<typeof ParsedSyllabusSchema>;

export type ParsedTopic =
  z.infer<typeof ParsedTopicSchema>;
