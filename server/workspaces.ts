import { createHash } from "node:crypto";
import type { Api } from "./access";
import { Denied, placement } from "./access";
import type { State, Workspace } from "./device.js";
import type { Store } from "./store";

export function workspaceKey(id: string): string {
  return createHash("sha256").update(id).digest("hex").slice(0, 24);
}

export async function listWorkspaces(store: Store, state: State, api: Api): Promise<Workspace[]> {
  if (!state.allowAll || !state.directory || !api.workspaces?.list) return [];
  const result: Workspace[] = [];
  let cursor: string | undefined;
  do {
    const { entries, pageInfo } = await api.workspaces.list({ includeBackground: true, page: { limit: 100, cursor } });
    for (const ws of entries) {
      if (ws.archivingAt) continue;
      try {
        const { slug } = await placement(api, store.current.projects, { id: ws.id, cwd: ws.workspaceDirectory, workspaceId: ws.id });
        const project = slug ?? "general";
        if (!Object.hasOwn(state.self.projects, project)) continue;
        result.push({ project, id: workspaceKey(ws.id), name: Array.from(ws.name).slice(0, 80).join("") });
      } catch (error) {
        if (!(error instanceof Denied)) throw error;
      }
    }
    const after = pageInfo.hasMore ? pageInfo.nextCursor ?? undefined : undefined;
    if (after && after === cursor) throw new Error("Paseo repeated a workspace page");
    cursor = after;
  } while (cursor);
  return result.sort((a, b) => a.id.localeCompare(b.id));
}
