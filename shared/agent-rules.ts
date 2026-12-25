import { z } from "zod";

export const level = z.enum(["full", "read", "off"]);
export type Level = z.infer<typeof level>;
export const agentRules = z.strictObject({
  fallback: level,
  exceptions: z.array(z.strictObject({
    agentId: z.string().trim().min(1).max(256), access: level,
  })).max(256),
});
export type AgentRules = z.infer<typeof agentRules>;

// An explicit exception replaces the fallback, never a device or project restriction.
export function agentAccess(rules: AgentRules | undefined, id: string, grant: Level): Level {
  if (grant === "off") return "off";
  const matches = rules?.exceptions.filter(e => e.agentId === id) ?? [];
  if (matches.some(e => e.access === "off")) return "off";
  if (matches.some(e => e.access === "read")) return "read";
  const local = matches.length ? "full" : rules?.fallback ?? "full";
  return local === "full" ? grant : local;
}
