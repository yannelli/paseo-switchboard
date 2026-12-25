import { z } from "zod";

const nodes = z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1).max(256)
  .refine(ids => new Set(ids).size === ids.length);

export const updateCommand = z.strictObject({
  action: z.enum(["update-check", "update-install"]), nodes,
});

export const updateView = z.object({
  Version: z.string(), Platform: z.string(), Enrolled: z.boolean(), Seen: z.number(),
  Phase: z.string(), Latest: z.string(), Canary: z.boolean(), Expires: z.number(), Operation: z.string(),
});

export type UpdateView = z.infer<typeof updateView>;
