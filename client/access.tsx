import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { View } from "react-native";
import { modes, project, tools, type Peer, type Project, type Route } from "../shared/switchboard";
import { Button, Card, Field, Host, Ink, Row, Split, Toggle, type Panel } from "./ui";

function Agents({ choose }: { choose: (id: string, cwd: string) => void }) {
  const api = usePaseo();
  const { host } = useContext(Host)!;
  const [query, setQuery] = useState("");
  const list = useQuery({ queryKey: ["switchboard", host.id, "agents"], retry: false, gcTime: 0,
    queryFn: () => api.agents.list({ filter: { excludeSubagents: true }, order: "updated_at", page: { limit: 50 } }) });
  return <View style={{ gap: 8 }}>
    <Field label="Find recent chats" value={query} onChangeText={setQuery} />
    {list.isError && <Ink danger>Couldn’t list agents. Paste the ID below.</Ink>}
    {list.isLoading && <Ink muted>Loading agents…</Ink>}
    {list.data?.entries.map(e => e.agent).filter(a => !a.archivedAt && !a.internal && !a.background &&
      [a.title, a.cwd, a.id].join(" ").toLowerCase().includes(query.toLowerCase())).slice(0, 6).map(a =>
      <View key={a.id} style={{ gap: 4 }}>
        <Button label={a.title || a.provider} icon="MessageSquare" onPress={() => choose(a.id, a.cwd)} />
        <Ink muted selectable>{a.cwd}</Ink>
      </View>)}
  </View>;
}

function Routes({ peers, draft, patch }: { peers: Peer[]; draft: Project; patch: (value: Partial<Project>) => void }) {
  const routes: Route[] = peers.flatMap(peer => !Object.hasOwn(peer.projects, draft.project) ? [] :
    ["owner", ...peer.endpoints.filter(e => e.project === draft.project).map(e => e.address)].map(address => ({ peer: peer.id, address })));
  const all = [...routes, ...draft.inbound, ...draft.outbound];
  return <Card title="Allowed routes" icon="ArrowLeftRight">
    <Ink muted>Inbound accepts messages. Outbound allows sending. Replies need both. These grants apply to every local address in this project.</Ink>
    {!all.length && <Ink>Set a shared project slug to see peers.</Ink>}
    {all.map(({ peer, address }, i) => {
      const matches = (r: Route) => r.peer === peer && r.address === address;
      if (all.findIndex(matches) !== i) return null;
      const other = peers.find(p => p.id === peer);
      return <View key={`${peer}:${address}`} style={{ gap: 8 }}>
        <Ink style={{ fontWeight: "600" }}>{address}@{other?.name || "Unavailable"}</Ink>
        <Ink muted>Device {peer.slice(0, 12)}</Ink>
        <Row>{(["inbound", "outbound"] as const).map(key => <Toggle key={key} label={key === "inbound" ? "Inbound" : "Outbound"}
          value={draft[key].some(matches)} set={yes => patch({ [key]: yes ? [...draft[key], { peer, address }] : draft[key].filter(r => !matches(r)) })} />)}</Row>
      </View>;
    })}
  </Card>;
}

function Editor({ data, save, busy, slug, close }: Panel & { slug: string; close: () => void }) {
  const saved = data.projects.find(p => p.project === slug);
  const [draft, set] = useState<Project>(saved ?? { project: slug, roots: [], mode: "off", tools: [], agents: [], inbound: [], outbound: [], dispatch: "", actions: false });
  const [roots, setRoots] = useState(draft.roots.join("\n"));
  const [select, setSelect] = useState(-1);
  const [remove, setRemove] = useState(false);
  const patch = (value: Partial<Project>) => set({ ...draft, ...value });
  const validation = project.safeParse({ ...draft, roots: roots.split("\n").map(path => path.trim()).filter(Boolean) });
  return <View style={{ gap: 16 }}>
    <Row><Button label="Back" icon="ChevronLeft" onPress={close} /><Ink title>{slug || "New project"}</Ink></Row>
    <Split>
      <Card title="Project access" icon="Folder">
        {!saved && <Field label="Hub project slug" value={draft.project} onChangeText={project => patch({ project })} maxLength={63} />}
        <Ink muted>Hub grant: {data.self?.projects[draft.project] || "none"}</Ink>
        <Field label="Absolute folders, one per line" multiline value={roots} onChangeText={setRoots} placeholder="/workspace/my-project" />
        <Ink muted>Paseo worktrees inherit the root. For a bot chat, explicitly add its own folder.</Ink>
        <Row>{modes.map(mode => <Button key={mode} label={mode[0].toUpperCase() + mode.slice(1)} selected={draft.mode === mode}
          onPress={() => patch({ mode })} />)}</Row>
        <Ink muted>{{ off: "No messaging, tools or Dispatch sync.", read: "Receive only. Agents can find and check status. No prompts.",
          custom: "Select agent tools below. Messaging and Dispatch use their own route grants.",
          full: "All six agent tools. Routes and prompts still need separate grants." }[draft.mode]}</Ink>
        {draft.mode === "custom" && <Row>{tools.map(tool => <Toggle key={tool} label={tool} value={draft.tools.includes(tool)}
          set={yes => patch({ tools: yes ? [...draft.tools, tool] : draft.tools.filter(t => t !== tool) })} />)}</Row>}
      </Card>
      <Routes draft={draft} peers={data.peers} patch={patch} />
    </Split>
    <Split>
      <Card title="Agents and bot chats" icon="MessagesSquare">
        <Ink muted>Only listed agents receive tools. Allow prompts to queue remote messages in an existing chat with its current permissions.</Ink>
        {draft.agents.map((agent, index) => {
          const update = (value: Partial<typeof agent>) => patch({ agents: draft.agents.map((a, i) => i === index ? { ...a, ...value } : a) });
          return <View key={index} style={{ gap: 8 }}>
            <Row><Button label={select === index ? "Close picker" : "Choose existing chat"} onPress={() => setSelect(select === index ? -1 : index)} /></Row>
            {select === index && <Agents choose={(agentId, cwd) => {
              update({ agentId, prompt: false });
              if (!roots.trim()) setRoots(cwd);
              setSelect(-1);
            }} />}
            <Field label="Agent ID" value={agent.agentId} onChangeText={agentId => update({ agentId, prompt: false })} />
            <Field label="Public alias" placeholder="reviewer" value={agent.address} onChangeText={address => update({ address })} />
            <Row><Toggle label="Allow prompts" value={agent.prompt} set={prompt => update({ prompt })} />
              <Button label="Remove" danger onPress={() => { setSelect(-1); patch({ agents: draft.agents.filter((_, i) => i !== index) }); }} /></Row>
          </View>;
        })}
        <Button label="Add agent" icon="Plus" onPress={() => patch({ agents: [...draft.agents, { agentId: "", address: "", prompt: false }] })} />
      </Card>
      <Card title="Dispatch" icon="ListChecks">
        <Ink muted>Leave blank to disable. Sync requires Dispatch opt-in and an outbound browser owner route. Actions also require inbound access and full hub grants.</Ink>
        <Field label="Dispatch project ID" value={draft.dispatch} onChangeText={dispatch => patch({ dispatch, actions: false })} />
        {!!draft.dispatch && <Toggle label="Allow done and answer" value={draft.actions} set={actions => patch({ actions })} />}
      </Card>
    </Split>
    {!validation.success && <Ink muted>Enter a project slug, folder and IDs for any agents. Use lowercase letters, numbers, hyphens and underscores for slugs and aliases. The owner alias is reserved.</Ink>}
    <Row><Button label="Save access" primary disabled={busy || !validation.success}
      onPress={() => { if (validation.success) save({ action: "project", project: validation.data }, close); }} />
      {!!saved && <Button label={remove ? "Confirm removal" : "Remove project"} danger disabled={busy}
        onPress={() => remove ? save({ action: "remove", project: slug }, close) : setRemove(true)} />}</Row>
  </View>;
}

export function Access(panel: Panel) {
  const { data } = panel;
  const [edit, setEdit] = useState<string | null>(null);
  if (edit !== null) return <Editor {...panel} slug={edit} close={() => setEdit(null)} />;
  const slugs = new Set([...Object.keys(data.self?.projects ?? {}), ...data.projects.map(p => p.project)]);
  return <View style={{ gap: 16 }}>
    <Row><Ink title>Project access</Ink><Button label="New project" icon="Plus" onPress={() => setEdit("")} /></Row>
    <Ink muted>Projects start off. Only the hub can grant more access. Reopen agents after editing grants to load newly enabled tools.</Ink>
    <Split>{[...slugs].map(slug => {
      const p = data.projects.find(p => p.project === slug);
      return <Card key={slug} title={slug} icon="Folder">
        <Ink>Local: {p?.mode || "off"} · Hub: {data.self?.projects[slug] || "none"}</Ink>
        <Ink muted>{p?.agents.length ?? 0} agents · {p?.inbound.length ?? 0} inbound · {p?.outbound.length ?? 0} outbound</Ink>
        <Button label="Edit access" onPress={() => setEdit(slug)} />
      </Card>;
    })}</Split>
  </View>;
}
