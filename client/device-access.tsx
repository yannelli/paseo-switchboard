import { useState } from "react";
import { View } from "react-native";
import { deviceName, type Dashboard, type Device } from "../shared/management";
import { slug } from "../shared/switchboard";
import { DeviceGrant } from "./project-devices";
import type { Manage } from "./hub";
import { Button, Card, Field, Ink, Row, Split } from "./ui";

export function DeviceAccess({ hub, device: d, self, busy, manage }: {
  hub: Dashboard; device: Device; self: string; busy: boolean; manage: Manage;
}) {
  const [name, setName] = useState(d.Name);
  const [notes, setNotes] = useState(d.Notes);
  const [project, setProject] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [grant, confirmGrant] = useState(false);
  const id = d.ID;
  const others = hub.Devices.filter(p => p.ID !== id && ["active", "paused"].includes(p.Status));
  const names = new Set(hub.Projects);
  if (slug.safeParse(project).success) names.add(project);
  const fingerprint = <View style={{ gap: 4 }}>
    <Ink muted>Device fingerprint</Ink>
    <Ink selectable>{d.Fingerprint}</Ink>
  </View>;
  if (d.Status === "pending") return <Card title={d.MCP ? "Approve token" : "Check fingerprint"} icon="Shield">
    <Ink>{d.MCP ? "Approve this token within ten minutes, then grant project access." : `Compare with ${d.Name} before approving.`}</Ink>
    {fingerprint}
    <Row>
      <Button label="Approve" primary disabled={busy} onPress={() => manage({ action: "approve", id })} />
      <Button label="Reject" danger disabled={busy} onPress={() => manage({ action: "revoke", id })} />
    </Row>
  </Card>;
  return <>
    <Split>
      <Card title={d.MCP ? "Agent token" : "Device"} icon={d.MCP ? "KeyRound" : d.Kind === "browser" ? "Smartphone" : "Monitor"}>
        <Ink muted>{[d.Platform || d.Kind, d.Status, d.Admin && "Admin", d.Passkey && "Passkey",
          d.LastSeen ? "Last seen " + new Date(d.LastSeen).toLocaleString() : "Not seen yet"].filter(Boolean).join(" · ")}</Ink>
        {!!d.Description && <Ink>{d.Description}</Ink>}
        {fingerprint}
        <Field label={d.MCP ? "Token name" : "Device name"} value={name} onChangeText={setName} maxLength={40} />
        <Row><Button label="Rename" disabled={busy || d.Name === name || !deviceName.safeParse(name).success}
          onPress={() => manage({ action: "rename", id, value: name })} /></Row>
        <Field label="Admin notes" multiline value={notes} onChangeText={setNotes} maxLength={4000} />
        <Row><Button label="Save notes" disabled={busy || d.Notes === notes} onPress={() => manage({ action: "notes", id, value: notes })} /></Row>
      </Card>
      <Card title="Project access" icon="Folder">
        <Ink muted>{hub.Strict ? "New projects start denied." : "Allow all unless a project has an allowlist or an exception."}</Ink>
        {[...names].sort().map(key => <View key={key} style={{ gap: 8 }}>
          <DeviceGrant hub={hub} device={d} project={key} label={key} busy={busy} manage={manage} />
        </View>)}
        <Field label="Add project" placeholder="project-name" value={project} onChangeText={setProject} maxLength={63} />
        {!!project && !slug.safeParse(project).success && <Ink muted>Use lowercase letters, digits, hyphens or underscores.</Ink>}
      </Card>
    </Split>
    <Split>
      {!!others.length && <Card title="Device blocks" icon="Shield">
        <Ink muted>Blocking stops both directions and clears shared messages on the hub.</Ink>
        {others.map(other => {
          const reverse = !!other.Blocked?.[id];
          const blocked = !!d.Blocked?.[other.ID] || reverse;
          return <Row key={other.ID}><Ink style={{ flex: 1 }}>{other.Name}</Ink>
            <Button danger={!blocked} disabled={busy} label={blocked ? "Unblock" : "Block"}
              onPress={() => manage({ action: blocked ? "unblock" : "block",
                id: reverse ? other.ID : id, value: reverse ? id : other.ID })} />
          </Row>;
        })}
      </Card>}
      {self !== id && <Card title={d.MCP ? "Manage token" : "Manage device"} icon="Settings">
        {d.CanManageTokens && (d.TokenManager || d.Status === "active") && <>
          <Ink muted>Token managers can create, change and revoke any agent token and grant project access.</Ink>
          {grant ? <Row>
            <Button label="Cancel" onPress={() => confirmGrant(false)} />
            <Button label="Allow token management" primary disabled={busy}
              onPress={() => manage({ action: "token-manager", id, value: "on" })} />
          </Row> : <Row>
            <Button label={d.TokenManager ? "Remove token access" : "Enable token management"} disabled={busy}
              onPress={() => d.TokenManager ? manage({ action: "token-manager", id, value: "off" }) : confirmGrant(true)} />
          </Row>}
        </>}
        <Row>
          <Button label={d.Status === "paused" ? "Resume" : "Pause"} disabled={busy}
            onPress={() => manage({ action: d.Status === "paused" ? "resume" : "pause", id })} />
          {d.Push && <Button label="Test push" disabled={busy || hub.Locked || d.Status !== "active"}
            onPress={() => manage({ action: "push-test", id })} />}
          {!d.MCP && d.Kind === "host" && d.Status === "active" &&
            <Button label={d.Admin ? "Remove admin" : "Make admin"} disabled={busy}
              onPress={() => manage({ action: "admin", id, value: d.Admin ? "off" : "on" })} />}
          <Button label={confirm ? "Confirm revoke" : "Revoke"} danger disabled={busy}
            onPress={() => confirm ? manage({ action: "revoke", id }) : setConfirm(true)} />
        </Row>
        {confirm && <Ink danger>{d.MCP ? "Revoking deletes this token and its messages." : "This removes the device and its messages from the hub."}</Ink>}
      </Card>}
    </Split>
  </>;
}
