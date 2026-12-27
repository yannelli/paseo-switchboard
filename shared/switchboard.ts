import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { agentRules } from "./agent-rules";

export const tools = ["find", "send", "ask", "delegate", "status", "reply", "remote", "ssh"] as const;
export type Tool = typeof tools[number];
export const modes = ["off", "read", "custom", "full"] as const;
export const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/);
export const id = z.string().trim().min(1).max(256);
export const sshJob = z.strictObject({
  name: slug, project: slug, host: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/),
  command: z.string().trim().min(1).max(1024).regex(/^[^\r\n\0]+$/),
});
export type SSHJob = z.infer<typeof sshJob>;
export const content = z.string().trim().min(1).max(5000);
export const title = z.string().trim().min(1).max(120);
export const destination = z.strictObject({ peer: id, address: slug });
export const operations = ["capacity", "status", "reload", "start", "stop"] as const;
const script = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/);
export const remote = destination.extend({
  operation: z.enum(operations), script: script.optional(),
});
export type Remote = z.infer<typeof remote>;
const permission = remote.extend({
  local: slug, direction: z.enum(["inbound", "outbound"]),
});
export type Permission = z.infer<typeof permission>;
export const operationNames = {
  capacity: "Check resources", status: "Agent status", reload: "Reload idle agent",
  start: "Start script", stop: "Stop script",
};
const agent = z.strictObject({ address: slug.refine(value => value !== "owner"), agentId: id, prompt: z.boolean() });
export const project = z.strictObject({
  project: slug, roots: z.array(z.string().trim().min(1).max(4096)).min(1).max(24),
  mode: z.enum(modes), tools: z.array(z.enum(tools)).max(tools.length), agents: z.array(agent).max(32),
  inbound: z.array(destination).max(256), outbound: z.array(destination).max(256),
  permissions: z.array(permission).max(128).default([]),
  observers: z.array(id).max(8).default([]),
  dispatch: z.string().trim().max(128), actions: z.boolean(),
});
export type Project = z.infer<typeof project>;
export type Route = z.infer<typeof destination>;
export const priority = z.enum(["queue", "steer", "interrupt"]);
export const profile = z.strictObject({
  description: z.string().trim().max(1024), tags: z.array(z.string().trim().min(1).max(80)).max(32),
  delivery: priority.optional(), senderPriority: z.boolean().optional(),
  notes: z.string().max(4000), instructions: z.string().max(4000),
});
export type Profile = z.infer<typeof profile>;
const endpoint = z.object({
  project: z.string(), address: z.string(), title: z.string(), capabilities: z.array(z.string()),
  readOnly: z.boolean().optional(),
  status: z.enum(["running", "idle"]).optional(),
});
const peer = z.object({
  external: z.boolean().optional(),
  id: z.string(), name: z.string(), kind: z.enum(["browser", "host"]), online: z.boolean(), seen: z.number(),
  description: z.string(), tags: z.array(z.string()), platform: z.string(), endpoints: z.array(endpoint),
  projects: z.record(z.string(), z.enum(["read", "full"])),
});
export type Peer = z.infer<typeof peer>;
export const entry = z.object({
  id: z.string(), thread: z.string(), project: z.string(), peer: z.string(), address: z.string(), local: z.string(),
  incoming: z.boolean(), created: z.number(), expires: z.number(), kind: z.string(), title: z.string(), text: z.string(),
  status: z.enum(["Sent", "Received", "Inbox", "Waiting for Paseo", "Queue unconfirmed", "Queued", "Blocked", "Prompt limit", "Failed", "Applied"]),
});
export type Entry = z.infer<typeof entry>;
export const projectRules = z.strictObject({ project: slug, rules: agentRules });
export const view = z.object({
  agentRules: z.array(projectRules).default([]),
  ssh: z.array(sshJob.omit({ command: true })), revision: z.number(), paused: z.boolean(), profile, projects: z.array(project),
  device: z.object({ url: z.string(), name: z.string(), id: z.string(), fingerprint: z.string() }).nullable(),
  self: peer.nullable(), peers: z.array(peer), entries: z.array(entry),
  status: z.string(), warning: z.string(), admin: z.boolean(), allowAll: z.boolean(),
});
export type View = z.infer<typeof view>;
export const compose = destination.extend({ priority: priority.optional(), kind: z.enum(["message", "ask", "delegate"]), title, text: content });
export const reply = z.strictObject({ priority: priority.optional(), thread: id, text: content, kind: z.enum(["reply", "result"]) });
export type Compose = z.infer<typeof compose>;
export type Reply = z.infer<typeof reply>;
const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("pair"), url: z.string().trim().max(512), code: z.string().regex(/^\d{4}-?\d{4}$/), name: z.string().regex(/^[a-zA-Z0-9-]{1,40}$/) }),
  z.strictObject({ action: z.literal("ssh-add"), job: sshJob }),
  z.strictObject({ action: z.literal("ssh-remove"), project: slug, name: slug }),
  z.strictObject({ action: z.literal("disconnect") }),
  z.strictObject({ action: z.literal("pause"), paused: z.boolean() }),
  z.strictObject({ action: z.literal("refresh") }),
  z.strictObject({ action: z.literal("profile"), profile }),
  z.strictObject({ action: z.literal("project"), project, rules: agentRules.optional() }),
  projectRules.extend({ action: z.literal("agent-rules") }),
  z.strictObject({ action: z.literal("remove"), project: slug }),
  remote.extend({ action: z.literal("remote"), project: slug }),
  compose.extend({ action: z.literal("send"), project: slug }),
  reply.extend({ action: z.literal("reply"), project: slug }),
]);
export type Change = z.infer<typeof change>;
export const viewRpc = defineRpc({ name: "switchboard.view", input: z.strictObject({}), output: view });
export const changeRpc = defineRpc({
  name: "switchboard.change", input: z.strictObject({ revision: z.number().int(), change }),
  output: z.object({ view, error: z.string() }),
});
