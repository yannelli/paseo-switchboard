import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { id } from "./switchboard";

export const stable = z.string().regex(/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
export const release = z.strictObject({
  latest: stable, installed: stable, healthy: z.boolean(), kit: digest, helper: digest.optional(),
});
export type HubRelease = z.infer<typeof release>;
export const releaseRpc = defineRpc({
  name: "switchboard.hub-release", input: z.strictObject({ host: id }), output: release,
});

export function needsUpgrade({ latest, installed }: HubRelease): boolean {
  const current = installed.split(".").map(Number);
  for (const [i, value] of latest.split(".").entries()) {
    if (Number(value) !== current[i]) return Number(value) > current[i];
  }
  return false;
}

// Only locally validated literals go into the owner's command. Never accept
// a command, URL, project or hostname from release metadata.
export function composeCommand(info: HubRelease, origin: string, project: string): string | undefined {
  if (!release.safeParse(info).success || !info.helper || !needsUpgrade(info) || !info.healthy ||
    !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(project) || !origin.startsWith("https://")) return;
  const hostname = origin.slice(8);
  if (hostname.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) return;
  const root = "https://github.com/yannelli/paseo-switchboard-hub/releases/download/v" + info.latest + "/";
  const fetch = (file: string, hash: string) =>
    `curl -q -fsSL --proto '=https' --proto-redir '=https' -o ${file} ${root}${file} && echo '${hash}  ${file}' | sha256sum -c -`;
  return [
    "(umask 077", 'd=$(mktemp -d)', 'cd "$d"',
    fetch("upgrade-compose.py", info.helper), fetch("switchboard-setup.zip", info.kit),
    `python3 -I upgrade-compose.py ${info.latest} ${info.kit} ${project} ${hostname})`,
  ].join(" && ");
}
