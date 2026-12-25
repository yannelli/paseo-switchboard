import { z } from "zod";
import { release, stable, type HubRelease } from "../shared/hub-release";
import type { Client } from "./messages";
import { readHub } from "./management";
import { report } from "./log";

const metadata = z.object({
  tag_name: z.string(), html_url: z.string(), draft: z.literal(false), prerelease: z.literal(false),
  assets: z.array(z.object({
    name: z.string(), state: z.string(), digest: z.string().nullable().optional(),
    browser_download_url: z.string(), size: z.number().int(),
  })),
});

export async function checkRelease(client: Client, origin: string): Promise<HubRelease> {
  // Authenticate against the paired hub even when it predates update queues.
  const hub = await readHub(client);
  if (hub.URL !== origin || hub.Locked) throw new Error("Check the paired hub.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    return await fetchRelease(origin, hub.Version, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRelease(origin: string, installed: string, signal: AbortSignal): Promise<HubRelease> {
  const request = { redirect: "error", credentials: "omit", cache: "no-store", signal } as const;
  const response = await fetch("https://api.github.com/repos/yannelli/paseo-switchboard-hub/releases/latest", request);
  if (!response.ok) throw new Error("Check the official hub release.");
  const data = metadata.parse(await response.json());
  const latest = stable.parse(data.tag_name.slice(1));
  const root = "https://github.com/yannelli/paseo-switchboard-hub/releases/";
  if (data.tag_name !== "v" + latest || data.html_url !== root + "tag/v" + latest) throw new Error("Invalid stable release.");
  function asset(name: string): string | undefined {
    const files = data.assets.filter(a => a.name === name);
    if (!files.length) return;
    const [file] = files;
    if (files.length !== 1 || file.state !== "uploaded" || file.size < 1 ||
      file.browser_download_url !== root + "download/v" + latest + "/" + name ||
      !file.digest?.startsWith("sha256:")) throw new Error("Invalid release asset.");
    return file.digest.slice(7);
  }
  let healthy = false;
  try {
    healthy = (await fetch(origin + "/health", request)).status === 204;
  } catch (error) {
    report("Hub health check failed", error);
  }
  return release.parse({ latest, installed, healthy,
    kit: asset("switchboard-setup.zip"), helper: asset("upgrade-compose.py") });
}
