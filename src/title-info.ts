import { z } from "zod";

export const titleInfoSchema = z
  .object({
    title: z.string().nullable(),
    locked: z.boolean(),
    suggestion: z.string().nullable(),
    description: z.string(),
    activity: z.string(),
    history: z.array(z.string()),
  })
  .strict();

export type TitleInfo = z.infer<typeof titleInfoSchema>;
