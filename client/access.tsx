import { usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useContext, useState } from "react";
import { View } from "react-native";
import { modes, project, tools, type Peer, type Project, type Route } from "../shared/switchboard";
import type { AgentRules } from "../shared/agent-rules";
import { AgentExceptions } from "./agent-rules";
import { Folders } from "./folders";
import { labels } from "./levels";
import { Permissions } from "./controls";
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
  const [draft, set] = useState<Project>(saved ?? { project: slug, roots: [], mode: data.allowAll ? "full" : "off", tools: [], agents: [], inbound: [], outbound: [], permissions: [], observers: [], dispatch: "", actions: false });
  const [roots, setRoots] = useState(draft.roots);
  const [advanced, expand] = useState(false);
  const [rules, setRules] = useState<AgentRules>(data.agentRules.find(row => row.project === slug)?.rules ??
    { fallback: "full", exceptions: [] });
  const [select, setSelect] = useState(-1);
  const [remove, setRemove] = useState(false);
  const patch = (value: Partial<Project>) => {
    const next = { ...draft, ...value };
    if (!data.allowAll) next.observers = next.observers.filter(id => next.outbound.some(r => r.peer === id && r.address === "owner"));
    next.permissions = next.permissions.filter(p =>
      [next.inbound, next.outbound].every(routes => routes.some(r => r.peer === p.peer && r.address === p.address)) &&
      (p.local === "owner" || next.agents.some(a => a.address === p.local &&
        draft.agents.some(old => old.address === p.local && old.agentId === a.agentId))));
    if (next.project !== draft.project) { next.permissions = []; next.observers = []; }
    set(next);
  };
  const validation = project.safeParse({ ...draft, roots });
  const exists = !slug && (data.projects.some(p => p.project === draft.project) || Object.hasOwn(data.self?.projects ?? {}, draft.project));
  const rulesOnly = data.allowAll && !!slug && !saved && !roots.length && !draft.agents.length && !draft.dispatch && !draft.observers.length;
  const grant = data.self?.projects[draft.project] ?? "off";
  return <View style={{ gap: 16 }}>
    <Row><Button label="Back" icon="ChevronLeft" onPress={close} /><Ink title>{slug || "New project"}</Ink></Row>
    <Split>
      <Card title="Project access" icon="Folder">
        {!saved && <Field label="Hub project slug" value={draft.project} onChangeText={project => patch({ project })} maxLength={63} />}
        {exists && <Ink danger>Edit the existing project instead.</Ink>}
        <Ink>{draft.project && !slug && !exists ? "New hub project" : "Hub access · " + labels[grant]}</Ink>
        <Folders roots={roots} set={setRoots} />
        <Ink muted>Paseo worktrees inherit these folders. Only the project slug is shared, not folder paths.</Ink>
        {draft.project === "general" && data.allowAll && <Ink muted>Unmapped chats use general.</Ink>}
        {!data.allowAll && <>
        <Row>{modes.map(mode => <Button key={mode} label={mode[0].toUpperCase() + mode.slice(1)} selected={draft.mode === mode}
          onPress={() => patch({ mode })} />)}</Row>
        <Ink muted>{{ off: "No messaging, tools or Dispatch sync.", read: "Receive only. Agents can find and check status. No prompts.",
          custom: "Select agent tools below. Messaging and Dispatch use their own route grants.",
          full: "Messaging tools enabled. Remote controls and prompts need separate grants." }[draft.mode]}</Ink>
        {draft.mode === "custom" && <Row>{tools.map(tool => <Toggle key={tool} label={tool} value={draft.tools.includes(tool)}
          set={yes => patch({ tools: yes ? [...draft.tools, tool] : draft.tools.filter(t => t !== tool) })} />)}</Row>}
        </>}
      </Card>
      {data.allowAll ? <AgentExceptions {...{ rules, roots }} grant={slug ? grant : "full"} project={draft.project} set={setRules} /> :
        <Routes draft={draft} peers={data.peers} patch={patch} />}
    </Split>
    <Row><Button label="Advanced settings" icon={advanced ? "ChevronUp" : "ChevronDown"} selected={advanced} onPress={() => expand(!advanced)} /></Row>
    {!advanced && !data.allowAll && <Ink muted>Add agent aliases and remote controls in Advanced settings.</Ink>}
    {advanced && <>
    <Split>
      <Card title="Agents and bot chats" icon="MessagesSquare">
        <Ink muted>{data.allowAll ? "Add a stable alias for a chat. Agent exceptions still apply." : "Only listed agents receive tools. Allow prompts to queue messages in an existing chat."}</Ink>
        {draft.agents.map((agent, index) => {
          const update = (value: Partial<typeof agent>) => patch({ agents: draft.agents.map((a, i) => i === index ? { ...a, ...value } : a) });
          return <View key={index} style={{ gap: 8 }}>
            <Row><Button label={select === index ? "Close picker" : "Choose existing chat"} onPress={() => setSelect(select === index ? -1 : index)} /></Row>
            {select === index && <Agents choose={(agentId, cwd) => {
              update({ agentId, prompt: false });
              if (!roots.length) setRoots([cwd]);
              setSelect(-1);
            }} />}
            <Field label="Agent ID" value={agent.agentId} onChangeText={agentId => update({ agentId, prompt: false })} />
            <Field label="Public alias" placeholder="reviewer" value={agent.address} onChangeText={address => update({ address })} />
            <Row>{!data.allowAll && <Toggle label="Allow prompts" value={agent.prompt} set={prompt => update({ prompt })} />}
              <Button label="Remove" danger onPress={() => { setSelect(-1); patch({ agents: draft.agents.filter((_, i) => i !== index) }); }} /></Row>
          </View>;
        })}
        <Button label="Add agent" icon="Plus" onPress={() => patch({ agents: [...draft.agents, { agentId: "", address: "", prompt: false }] })} />
      </Card>
      <Card title="Dispatch" icon="ListChecks">
        <Ink muted>{data.allowAll ? "Leave blank to disable. Mapped projects can sync and accept actions if enabled in Dispatch." : "Sync requires Dispatch opt-in and an outbound browser route. Actions require inbound and full hub grants."}</Ink>
        <Field label="Dispatch project ID" value={draft.dispatch} onChangeText={dispatch => patch({ dispatch, actions: false })} />
        {!data.allowAll && !!draft.dispatch && <Toggle label="Allow done and answer" value={draft.actions} set={actions => patch({ actions })} />}
      </Card>
    </Split>
    <Split>
      {!data.allowAll && <Permissions draft={draft} peers={data.peers} patch={patch} />}
      <Card title="Agent threads" icon="MessagesSquare">
        <Ink muted>Send future outgoing agent messages to selected browsers. Enable on both hosts for both sides. No private Paseo chat history is shared.</Ink>
        {!draft.observers.length && !data.allowAll && <Ink muted>Off. Add an outbound browser route to share.</Ink>}
        {Array.from(new Set([...draft.observers, ...data.peers.filter(p => data.allowAll && p.kind === "browser").map(p => p.id), ...draft.outbound.filter(r => r.address === "owner" &&
          data.peers.some(p => p.kind === "browser" && p.id === r.peer)).map(r => r.peer)])).map(id =>
          <Toggle key={id} label={data.peers.find(p => p.id === id)?.name ?? "Unavailable"} value={draft.observers.includes(id)}
            set={yes => patch({ observers: yes ? [...draft.observers, id] : draft.observers.filter(o => o !== id) })} />)}
      </Card>
    </Split>
    </>}
    {!rulesOnly && !validation.success && <Ink muted>Enter a project slug, folder and IDs for any agents. Use lowercase letters, numbers, hyphens and underscores for slugs and aliases. The owner alias is reserved.</Ink>}
    <Row><Button label="Save access" primary disabled={busy || exists || (!rulesOnly && !validation.success)}
      onPress={() => {
        if (rulesOnly) save({ action: "agent-rules", project: slug, rules }, close);
        else if (validation.success) save({ action: "project", project: validation.data, ...(data.allowAll ? { rules } : {}) }, close);
      }} />
      {!!saved && <Button label={remove ? "Confirm removal" : "Remove project"} danger disabled={busy}
        onPress={() => remove ? save({ action: "remove", project: slug }, close) : setRemove(true)} />}</Row>
  </View>;
}

export function Access(panel: Panel) {
  const { data } = panel;
  const [edit, setEdit] = useState<string | null>(null);
  if (edit !== null) return <Editor {...panel} slug={edit} close={() => setEdit(null)} />;
  const slugs = new Set([...Object.keys(data.self?.projects ?? {}), ...data.projects.map(p => p.project), ...data.agentRules.map(row => row.project)]);
  return <View style={{ gap: 16 }}>
    <Row><Ink title>Project access</Ink><Button label="New project" icon="Plus" onPress={() => setEdit("")} /></Row>
    <Ink muted>{data.allowAll ? "Allow all is on. Map a folder to limit local agents. Manage hub controls device access." : "Strict mode. Set hub grants in Manage hub. Reopen agents after changing tools."}</Ink>
    <Split>{[...slugs].map(slug => {
      const p = data.projects.find(p => p.project === slug);
      const rules = data.agentRules.find(row => row.project === slug)?.rules;
      return <Card key={slug} title={slug} icon="Folder">
        <Ink>Hub: {labels[data.self?.projects[slug] ?? "off"]} · {data.allowAll ? (rules?.fallback === "off" ? "Agent allowlist" :
          rules?.fallback === "read" ? "Agents read only" : "Allow all agents") : "Local: " + (p?.mode || "off")}</Ink>
        <Ink muted>{data.allowAll ? (rules?.exceptions.length ?? 0) + " exceptions · " + (p?.roots.length ?? 0) + " folders" : ((p?.agents.length ?? 0) + " agents · " + (p?.inbound.length ?? 0) + " inbound · " + (p?.outbound.length ?? 0) + " outbound")}</Ink>
        <Button label="Edit access" onPress={() => setEdit(slug)} />
      </Card>;
    })}</Split>
  </View>;
}
