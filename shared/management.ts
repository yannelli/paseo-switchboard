import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { updateCommand, updateView } from "./updates";
import { id, slug } from "./switchboard";

const toggle = z.enum(["on", "off"]);
const command = z.discriminatedUnion("action", [
  updateCommand,
  z.strictObject({ action: z.literal("update-stop") }),
  z.strictObject({ action: z.enum(["pair", "lock", "unlock", "backup", "master-code", "master-remove"]) }),
  z.strictObject({ action: z.literal("strict"), value: toggle }),
  z.strictObject({ action: z.literal("admin"), id, value: toggle }),
  z.strictObject({ action: z.enum(["approve", "pause", "resume", "revoke", "push-test"]), id }),
  z.strictObject({ action: z.enum(["block", "unblock"]), id, value: id }),
  z.strictObject({ action: z.literal("rename"), id, value: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,39}$/) }),
  z.strictObject({ action: z.literal("notes"), id, value: z.string().max(4000) }),
  z.strictObject({ action: z.literal("grant"), id, project: slug, value: z.enum(["full", "read", "off"]) }),
]);
export type Command = z.infer<typeof command>;
const device = z.object({
  ID: id, Name: z.string(), Kind: z.enum(["host", "browser"]), Admin: z.boolean(),
  Status: z.enum(["pending", "active", "paused", "revoked"]), Online: z.boolean(), LastSeen: z.number(),
  Notes: z.string(), Description: z.string(), Platform: z.string(), Fingerprint: z.string(),
  Push: z.boolean(), Passkey: z.boolean(), Projects: z.record(z.string(), z.enum(["full", "read"])),
  Blocked: z.record(z.string(), z.boolean()).nullable(),
});
export type Device = z.infer<typeof device>;
export const dashboard = z.object({
  Updates: z.record(z.string(), updateView).optional(),
  Strict: z.boolean(), Master: z.boolean().optional(), Locked: z.boolean(), URL: z.string(), Version: z.string(),
  Revision: z.number().int(), InviteExpires: z.number(), Devices: z.array(device), Audit: z.array(z.string()),
  Projects: z.array(slug),
  Pending: z.number(), Delivered: z.number(), Expiring: z.number(),
});
export type Dashboard = z.infer<typeof dashboard>;
export const receipt = z.object({ message: z.string(), qr: z.string().optional() });
const input = z.strictObject({ host: id, revision: z.number().int(), command });
export type Request = z.infer<typeof input>;
export const hubRpc = defineRpc({ name: "switchboard.hub", input: z.strictObject({ host: id }), output: dashboard });
export const manageRpc = defineRpc({ name: "switchboard.manage", input, output: receipt.extend({ error: z.string() }) });
