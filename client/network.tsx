import { useState } from "react";
import { View } from "react-native";
import type { Route } from "../shared/switchboard";
import { SSH } from "./ssh";
import { RemoteControls } from "./controls";
import { Button, Card, Field, Ink, Presence, Row, Split, Toggle, type Panel } from "./ui";

export type Target = Route & { project: string };

function Identifier({ id }: { id: string }) {
  const [shown, show] = useState(false);
  return <View style={{ alignItems: "flex-start", gap: 4 }}>
    <Button label={shown ? "Hide device ID" : "Show device ID"} icon={shown ? "ChevronUp" : "ChevronDown"} quiet onPress={() => show(!shown)} />
    {shown && <Ink muted selectable>{id}</Ink>}
  </View>;
}

export function Pairing({ data, save, busy }: Panel) {
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return <View style={{ maxWidth: 540, width: "100%", alignSelf: "center" }}>
    <Card title="Pair this host" icon="Network">
      <Ink>Use the admin code from setup or a code from Network → Manage hub.</Ink>
      {data.status === "Revoked" && <Ink danger>Host revoked. Local access and messages cleared.</Ink>}
      <Field label="Hub URL" placeholder="https://hub.example.com" value={url} onChangeText={setUrl} keyboardType="url" />
      <Field label="Pairing code" value={code} placeholder="1234-5678" secureTextEntry keyboardType="number-pad"
        maxLength={9} onChangeText={value => setCode(value.replace(/\D/g, "").slice(0, 8))} />
      <Field label="Host name" placeholder="studio-mac" maxLength={40} value={name} onChangeText={setName} />
      <Ink muted>Use letters, numbers and hyphens.</Ink>
      <Button label={busy ? "Pairing…" : "Pair host"} primary icon="Link" disabled={busy || !url.trim() || code.length !== 8 || !/^[a-zA-Z0-9-]+$/.test(name)}
        onPress={() => { save({ action: "pair", url: url.trim(), code, name }); setCode(""); }} />
    </Card>
  </View>;
}

export function Connection({ data, save, busy }: Panel) {
  const [confirm, setConfirm] = useState(false);
  const device = data.device!;
  return <Card title={data.self?.name ?? device.name} icon="Monitor">
    <Ink selectable>{device.url}</Ink>
    <Ink muted>Host fingerprint</Ink><Ink selectable>{device.fingerprint}</Ink>
    {data.status === "Awaiting approval" && <Ink>Strict mode: match this fingerprint in Manage hub and approve the host.</Ink>}
    <Identifier id={device.id} />
    {confirm ? <>
      <Ink danger>Clear local credentials, grants and conversations? Revoke this device at the hub too.</Ink>
      <Row><Button label="Cancel" onPress={() => setConfirm(false)} />
        <Button label="Clear this host" disabled={busy} danger onPress={() => save({ action: "disconnect" })} /></Row>
    </> : <Row><Button label="Disconnect" danger onPress={() => setConfirm(true)} /></Row>}
  </Card>;
}

export function Network(panel: Panel & { project: string; compose: (target: Target) => void }) {
  const { data, project: filter, compose } = panel;
  const peers = data.peers.filter(peer => !filter || Object.hasOwn(peer.projects, filter));
  return <Split>
    <SSH {...panel} />
    {!peers.length && <Card title="No shared devices" icon="Network"><Ink>{data.allowAll ? "Pair another device from Manage hub." : "Give both devices the same project in Manage hub."}</Ink></Card>}
    {peers.map(peer => <Card key={peer.id} title={peer.name} icon={peer.kind === "browser" ? "Smartphone" : "Monitor"}>
      <Presence label={[peer.online ? "Online" : "Offline", peer.platform || peer.kind].join(" · ")} online={peer.online} />
      {!!peer.description && <Ink>{peer.description}</Ink>}
      {!!peer.tags.length && <Ink muted>{peer.tags.join(" · ")}</Ink>}
      <Identifier id={peer.id} />
      {Object.keys(peer.projects).filter(slug => !filter || slug === filter).map(project => {
        const grant = data.projects.find(p => p.project === project && p.mode !== "off" && p.mode !== "read");
        const aliases = new Set([...(peer.external ? [] : ["owner"]), ...peer.endpoints.filter(e => e.project === project).map(e => e.address)]);
        return <View key={project} style={{ gap: 6 }}>
          <Ink muted>{project} · {peer.projects[project]}</Ink>
          <Row>{[...aliases].map(address => <Button key={address} label={address === "owner" ? address :
            peer.endpoints.find(e => e.project === project && e.address === address)?.title || address} icon="Send" disabled={data.paused ||
            data.self?.projects[project] !== "full" || (!data.allowAll && !grant?.outbound.some(r => r.peer === peer.id && r.address === address))}
            onPress={() => compose({ project, peer: peer.id, address })} />)}</Row>
          {(data.allowAll || grant) && !peer.external && peer.kind === "host" && <RemoteControls key={data.revision} panel={panel} project={project} grant={grant} peer={peer} />}
        </View>;
      })}
    </Card>)}
  </Split>;
}

export function Profile(panel: Panel) {
  const { data, save, busy } = panel;
  const [profile, setProfile] = useState(data.profile);
  const [tags, setTags] = useState(profile.tags.join(", "));
  return <Split>
    <Card title="Host profile" icon="Contact">
      <Ink muted>Devices with shared projects can see your description and tags.</Ink>
      <Field label="Description" multiline maxLength={1024} value={profile.description} onChangeText={description => setProfile({ ...profile, description })} />
      <Field label="Tags" placeholder="design, reviews" value={tags} onChangeText={setTags} />
      <Field label="Private notes" multiline maxLength={4000} value={profile.notes} onChangeText={notes => setProfile({ ...profile, notes })} />
      <Ink>Agent message delivery</Ink>
      <Row>{(["queue", "steer", "interrupt"] as const).map(delivery =>
        <Button key={delivery} selected={(profile.delivery ?? "queue") === delivery}
          label={{ queue: "Next turn", steer: "Steer", interrupt: "Interrupt" }[delivery]}
          onPress={() => setProfile({ ...profile, delivery })} />)}</Row>
      <Toggle label="Allow sender priority" value={!!profile.senderPriority}
        set={senderPriority => setProfile({ ...profile, senderPriority })} />
      {profile.senderPriority && <Ink muted>Sending agents can override delivery and interrupt a running turn.</Ink>}
      <Field label="Operating instructions" multiline maxLength={4000} value={profile.instructions} onChangeText={instructions => setProfile({ ...profile, instructions })} />
      <Ink muted>Instructions go only to authorized local agents when their sessions open. Notes stay on this host.</Ink>
      <Button label="Save profile" primary disabled={busy} onPress={() => save({ action: "profile", profile: {
        ...profile, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean),
      } })} />
    </Card>
    <Connection {...panel} />
  </Split>;
}
