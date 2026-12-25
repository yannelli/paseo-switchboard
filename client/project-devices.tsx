import { useState } from "react";
import { View } from "react-native";
import type { Dashboard, Device } from "../shared/management";
import type { Manage } from "./hub";
import { labels, Levels } from "./levels";
import { Button, Card, Ink, Row, useUI } from "./ui";

type Props = { hub: Dashboard; busy: boolean; manage: Manage };

export function DeviceGrant({ hub, device, project, busy, manage, label }: Props & {
  device: Device; project: string; label: string;
}) {
  const saved = hub.Strict ? device.Projects[project] : device.Overrides?.[project];
  const effective = hub.Locked || device.Status !== "active" ? "off" : device.Projects[project] ?? "off";
  const known = hub.Projects.includes(project);
  const id = device.ID;
  const reset = hub.Allowlists !== undefined && saved
    ? () => manage({ action: "grant", id, project, value: "inherit" }) : undefined;
  return <>
    <Row>
      <Ink style={{ fontWeight: "600" }}>{label}</Ink>
      <Ink muted>{known ? "Effective: " + labels[effective] : "New project"}{device.Status === "paused" ? " · Paused" : ""}</Ink>
    </Row>
    <Levels value={hub.Allowlists ? saved : known ? device.Projects[project] ?? "off" : undefined}
      set={value => manage({ action: "grant", id, project, value })} busy={busy} remove={reset} />
  </>;
}

export function ProjectDevices({ hub, self, busy, manage }: Props & { self: string }) {
  const { tone } = useUI();
  const [selected, select] = useState("");
  const [confirm, setConfirm] = useState(false);
  const project = selected || hub.Projects[0];
  const listed = !!hub.Allowlists?.[project];
  const devices = hub.Devices.filter(d => d.Status === "active" || d.Status === "paused");
  return <Card title="Project access" icon="Folder">
    <Row>{hub.Projects.map(name => <Button key={name} label={name} selected={name === project}
      onPress={() => { select(name); setConfirm(false); }} />)}</Row>
    {project && <>
      {hub.Strict ? <Ink>Strict mode · Only listed devices have access.</Ink> :
        hub.Allowlists && <>
          <Row>
            <Button label="Allow all" selected={!listed} disabled={busy} onPress={() => listed && setConfirm(true)} />
            <Button label="Allowlist" selected={listed} disabled={busy} onPress={() => !listed && setConfirm(true)} />
          </Row>
          <Ink muted>{listed ? "Unlisted devices are denied, including new pairings." :
            "Unlisted devices have access. Choose Deny to add a device to the denylist."}</Ink>
          {confirm && <>
            <Ink danger>{listed ? "Allow all unlisted devices? Explicit exceptions stay in place." :
              "Deny all unlisted devices and clear their project messages from the hub? Choose Allow or Read first for devices to keep."}</Ink>
            <Row>
              <Button label="Cancel" onPress={() => setConfirm(false)} />
              <Button label="Confirm change" disabled={busy} danger onPress={() => {
                setConfirm(false);
                manage({ action: "allowlist", project, value: listed ? "off" : "on" });
              }} />
            </Row>
          </>}
        </>}
      <Ink muted>Read can receive but not send. Device blocks always win. Changes apply immediately.</Ink>
      {devices.map(device => <View key={device.ID} style={{ gap: 8, borderTopWidth: 1, borderColor: tone.divider, paddingTop: 12 }}>
        <DeviceGrant {...{ hub, device, project, busy, manage }} label={device.Name + (device.ID === self ? " · This host" : " · " + device.Kind)} />
        {devices.some(d => d.Blocked?.[device.ID] || device.Blocked?.[d.ID]) &&
          <Ink muted>Blocked with {devices.filter(d => d.Blocked?.[device.ID] || device.Blocked?.[d.ID]).map(d => d.Name).join(", ")}</Ink>}
      </View>)}
    </>}
  </Card>;
}
