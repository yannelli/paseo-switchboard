import { useState } from "react";
import { View } from "react-native";
import { operationNames, operations, type Peer, type Permission, type Project } from "../shared/switchboard";
import { Button, Card, Field, Ink, Row, type Panel } from "./ui";

function title(p: Permission): string {
  return operationNames[p.operation] + (p.script ? " · " + p.script : "");
}

export function Permissions({ draft, peers, patch }: {
  draft: Project; peers: Peer[]; patch: (value: Partial<Project>) => void;
}) {
  const [direction, setDirection] = useState<Permission["direction"]>("outbound");
  const [local, setLocal] = useState("");
  const [target, setTarget] = useState("");
  const [operation, choose] = useState<Permission["operation"]>("capacity");
  const [script, setScript] = useState("");
  const inbound = direction === "inbound";
  const hosts = peers.filter(peer => !peer.external && peer.kind === "host" && peer.projects[draft.project] === "full");
  const routes = draft.outbound.filter(r => (inbound || r.address !== "owner") &&
    hosts.some(p => p.id === r.peer) && draft.inbound.some(i => i.address === r.address && i.peer === r.peer));
  const aliases = draft.agents.map(a => a.address).filter(Boolean);
  if (!inbound) aliases.unshift("owner");
  const route = routes.find(r => target === r.peer + ":" + r.address);
  const name = (peer: string) => peers.find(p => p.id === peer)?.name ?? "Unavailable";
  const needsScript = operation === "start" || operation === "stop";
  const valid = route && aliases.includes(local) && (!needsScript || /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(script));
  return <Card title="Remote controls" icon="SlidersHorizontal">
    <Ink muted>Both hosts must allow the same operation. Use two-way routes and full hub grants.</Ink>
    {draft.permissions.map((rule, index) => <View key={index} style={{ gap: 4 }}>
      <Ink>{title(rule)}</Ink>
      <Row><Ink muted>{rule.local} {rule.direction === "inbound" ? "←" : "→"} {rule.address}@{name(rule.peer)}</Ink>
        <Button label="Remove" danger onPress={() => patch({ permissions: draft.permissions.filter(p => p !== rule) })} /></Row>
    </View>)}
    <Row>{(["outbound", "inbound"] as const).map(d => <Button key={d} label={d === "inbound" ? "Allow here" : "Request elsewhere"}
      selected={d === direction} onPress={() => { setDirection(d); setLocal(""); setTarget(""); }} />)}</Row>
    {!routes.length || !aliases.length ? <Ink muted>Add an agent and a two-way host route first.</Ink> : <>
      <Ink>{inbound ? "Local target" : "Local caller"}</Ink>
      <Row>{aliases.map((a, i) => <Button key={i} label={a} selected={a === local} onPress={() => setLocal(a)} />)}</Row>
      <Ink>{inbound ? "Remote caller" : "Remote target"}</Ink>
      <Row>{routes.map(r => <Button key={r.peer + ":" + r.address} label={r.address + "@" + name(r.peer)}
        selected={route === r} onPress={() => setTarget(r.peer + ":" + r.address)} />)}</Row>
      <Row>{operations.map(op => <Button key={op} selected={operation === op} label={operationNames[op]} onPress={() => choose(op)} />)}</Row>
      {needsScript && <>
        <Field label="Paseo script name" placeholder="web" value={script} onChangeText={setScript} maxLength={63} />
        <Ink danger>Trust the named script and its project code. Changes to that code affect future runs.</Ink>
      </>}
      <Button label="Add permission" disabled={!valid} onPress={() => {
        if (!valid || !route) return;
        patch({ permissions: [...draft.permissions, { ...route, direction, local, operation, ...(needsScript ? { script } : {}) }] });
        setLocal(""); setTarget(""); setScript("");
      }} />
    </>}
  </Card>;
}

export function RemoteControls({ panel, grant, peer, project }: { panel: Panel; grant?: Project; peer: Peer; project: string }) {
  const [script, setScript] = useState("");
  const [expanded, expand] = useState(false);
  const all = panel.data.allowAll;
  const [selected, select] = useState<Permission>();
  const [sent, setSent] = useState("");
  const rules: Permission[] = all ? peer.endpoints.filter(e => e.project === project && !e.readOnly && e.address !== "owner")
    .flatMap(e => operations.map(operation => ({ direction: "outbound" as const, local: "owner", peer: peer.id, address: e.address, operation })))
    : grant?.permissions.filter(p => p.direction === "outbound" && p.local === "owner" && p.peer === peer.id &&
      !peer.endpoints.some(e => e.project === project && e.address === p.address && e.readOnly)) ?? [];
  if (!rules.length || peer.projects[project] !== "full" || panel.data.self?.projects[project] !== "full") return null;
  const named = all && (selected?.operation === "start" || selected?.operation === "stop");
  const active = rules.find(r => r.address === selected?.address && r.operation === selected.operation && r.script === selected.script);
  return <View style={{ gap: 8 }}>
    <Row><Button label="Remote controls" icon={expanded ? "ChevronUp" : "ChevronDown"} onPress={() => expand(!expanded)} /></Row>
    {expanded && <>
    <Row>{rules.map((p, i) => <Button key={i} label={title(p) + " · " + p.address} selected={p === active}
      onPress={() => { select(p); setSent(""); }} />)}</Row>
    {named && <Field label="Paseo script name" value={script} onChangeText={setScript} maxLength={63} />}
    {active && <Row>
      <Button primary label={"Confirm: " + title(active)} disabled={panel.busy || !peer.online || (named && !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(script))} onPress={() => {
        const { address, operation } = active;
        panel.save({ action: "remote", project, peer: peer.id, address, operation, script: named ? script : active.script },
          () => { setSent("Sent. Check Work for the result."); select(undefined); });
      }} />
      <Button label="Cancel" onPress={() => select(undefined)} />
    </Row>}
    {!!sent && <Ink muted>{sent}</Ink>}
    </>}
  </View>;
}
