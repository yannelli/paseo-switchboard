import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { id, slug } from "./switchboard";

export const candidatesRpc = defineRpc({
  name: "switchboard.candidates",
  input: z.strictObject({ project: slug, roots: z.array(z.string().min(1).max(4096)).max(24) }),
  output: z.array(z.object({ id, title: z.string() })),
});
