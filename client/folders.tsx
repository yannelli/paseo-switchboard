import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { View } from "react-native";
import { Button, Field, Host, Ink, Row } from "./ui";

export function Folders({ roots, set }: { roots: string[]; set: (roots: string[]) => void }) {
  const api = usePaseo();
  const { host } = useContext(Host)!;
  const [open, show] = useState(false);
  const [search, filter] = useState("");
  const [path, enter] = useState("");
  const list = useQuery({ queryKey: ["switchboard", host.id, "folders"], retry: false, gcTime: 0, enabled: open,
    async queryFn() {
      const { projects } = await api.projects.list();
      const choices = new Map(projects.map(p => [p.projectRootPath,
        (p.projectCustomName || p.projectDisplayName) + (p.projectKind === "git" ? " · Repository" : " · Folder")]));
      let cursor: string | undefined;
      do {
        const { entries, pageInfo } = await api.workspaces.list({ page: { limit: 100, cursor } });
        for (const ws of entries) {
          if (!ws.archivingAt && ws.workspaceDirectory && ws.workspaceKind !== "worktree" && !choices.has(ws.workspaceDirectory)) {
            choices.set(ws.workspaceDirectory, ws.name + " · Folder");
          }
        }
        const after = pageInfo.hasMore ? pageInfo.nextCursor ?? undefined : undefined;
        if (after && after === cursor) throw new Error("Paseo repeated a workspace page");
        cursor = after;
      } while (cursor);
      return [...choices];
    } });
  const matches = list.data?.filter(([root, name]) => !roots.includes(root) &&
    (root + " " + name).toLowerCase().includes(search.toLowerCase()));
  function add(root: string) {
    set([...roots, root]);
    enter(""); filter(""); show(false);
  }
  return <>
    {roots.map(root => <Row key={root}>
      <Ink selectable style={{ flex: 1 }}>{root}</Ink>
      <Button label="Remove" quiet danger onPress={() => set(roots.filter(r => r !== root))} />
    </Row>)}
    <Row><Button label={open ? "Close picker" : "Choose project or folder"} icon="Folder" onPress={() => show(!open)} /></Row>
    {open && <>
      <Field label="Find project or repository" value={search} onChangeText={filter} />
      {list.isLoading && <Ink muted>Loading folders…</Ink>}
      {list.isError && <Ink danger>Couldn’t list folders. Enter the path below.</Ink>}
      {matches?.slice(0, 6).map(([root, name]) => <View key={root} style={{ gap: 4 }}>
        <Button label={name} onPress={() => add(root)} />
        <Ink muted>{root}</Ink>
      </View>)}
      {matches && matches.length > 6 && <Ink muted>Showing 6 of {matches.length}. Refine your search.</Ink>}
      {!matches?.length && list.isSuccess && <Ink muted>No matching folders.</Ink>}
      <Field label="Other absolute folder" value={path} onChangeText={enter} maxLength={4096} />
      <Row><Button label="Add folder" disabled={!path.trim() || roots.includes(path.trim())} onPress={() => add(path.trim())} /></Row>
    </>}
  </>;
}
