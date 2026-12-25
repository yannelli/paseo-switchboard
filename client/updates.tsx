import { useState } from "react";
import { View } from "react-native";
import type { Dashboard, Device } from "../shared/management";
import type { UpdateView } from "../shared/updates";
import type { Manage } from "./hub";
import { Button, Card, Ink, Presence, Row, Split, useUI } from "./ui";

const running = new Set(["queued", "checking", "verifying", "backup", "health", "stopping"]);
const progress = new Map([
  ["checking", "Checking GitHub"], ["verifying", "Verifying download"],
  ["backup", "Backing up plugin"], ["health", "Checking reload and connection"],
  ["updated", "Updated and connected"], ["current", "Up to date"],
  ["stopping", "Waiting for the interrupted update lease to expire"],
  ["stopped", "Stopped"], ["checked", "Checked"],
]);
const failure = new Map([
  ["expired", "Queue expired. Check the updater and retry."],
  ["timeout", "Update unconfirmed. Inspect the node before retrying."],
  ["metadata", "Stable release unavailable or older. Check GitHub and the updater log."],
  ["integrity", "Download or verification failed. Check the official ZIP and digest."],
  ["unmanaged", "Check the local wizard install and enabled plugin. Repair locally."],
  ["rollback", "Reload failed. Previous plugin restored. Check the node before retrying."],
  ["repair", "Recovery needed. Inspect the backup and run updates recover locally."],
  ["failed", "Update stopped. Check the release and hub connection before retrying."],
]);

function status(device: Device, node?: UpdateView): string {
  if (device.Status !== "active") return device.Status === "paused" ? "Paused" : "Approve this host first.";
  if (!node) return "No version reported. Upgrade the plugin manually and reconnect.";
  if (node.Platform !== "linux") return "Manual only. Use the verified setup kit locally.";
  if (!node.Enrolled) return "Not enrolled. Start the local updater after enrollment.";
  if (node.Phase === "queued") return "Queued until " + new Date(node.Expires).toLocaleString();
  if (node.Phase) return failure.get(node.Phase) ?? progress.get(node.Phase) ?? "Check the local updater.";
  return "Enrolled";
}

export function Updates({ hub, busy, manage }: { hub: Dashboard; busy: boolean; manage: Manage }) {
  const { tone, compact } = useUI();
  const [selected, select] = useState<string[]>([]);
  const [review, confirm] = useState<string[]>();
  const nodes = hub.Updates;
  if (!nodes) return <Ink>Hub v{hub.Version} has no update queue. Upgrade the hub manually first.</Ink>;
  const hosts = hub.Devices.filter(d => d.Kind === "host" && d.Status !== "revoked");
  const all = hosts.filter(d => d.Status === "active" && nodes[d.ID]?.Enrolled).map(d => d.ID);
  const picked = all.filter(id => selected.includes(id));
  const target = picked.length ? picked : all;
  const active = Object.values(nodes).some(n => running.has(n.Phase));
  const waiting = Object.values(nodes).some(n => n.Phase === "queued");
  const disabled = busy || hub.Locked || active;
  const schedule = (action: "update-check" | "update-install", ids: string[]) => {
    if (disabled || !ids.length || !ids.every(id => all.includes(id))) return;
    manage({ action, nodes: ids });
    confirm(undefined);
  };

  return <>
    <Ink muted>Hub v{hub.Version} · Hub upgrades are manual.</Ink>
    <Split><Card title="Switchboard plugins">
      <Ink>One host at a time, starting with an online canary when available. Offline jobs expire after 24 hours. A failure stops the queue.</Ink>
      {hub.Locked ? <Ink danger>Unlock the hub first.</Ink> :
        active ? <Row>
          <Ink>Queue in progress</Ink>
          {waiting && <Button label="Stop queued jobs" disabled={busy} onPress={() => manage({ action: "update-stop" })} />}
        </Row> : review ? <>
          <Ink>Install the latest official stable plugin on {hosts.filter(d => review.includes(d.ID)).map(d => d.Name).join(", ")}? Each plugin will reload.</Ink>
          <Row>
            <Button label="Cancel" onPress={() => confirm(undefined)} />
            <Button primary label="Confirm update" disabled={disabled || !review.every(id => all.includes(id))}
              onPress={() => schedule("update-install", review)} />
          </Row>
        </> : <Row>
          <Button label={picked.length ? "Check selected" : "Check all"} disabled={disabled || !target.length || target.length > 256}
            onPress={() => schedule("update-check", target)} />
          <Button label="Update selected" disabled={disabled || !picked.length || picked.length > 256}
            onPress={() => confirm(picked)} />
          <Button label="Update all" disabled={disabled || !all.length || all.length > 256} onPress={() => confirm(all)} />
        </Row>}
      {all.length > 256 && <Ink muted>Select up to 256 hosts per queue.</Ink>}
      {hosts.map(d => {
        const n = nodes[d.ID];
        const online = !!n && Date.now() - n.Seen < 65000;
        const checked = picked.includes(d.ID);
        return <View key={d.ID} style={{ borderTopWidth: 1, borderColor: tone.divider, paddingTop: 14, gap: 12,
          flexDirection: compact ? "column" : "row", alignItems: compact ? "flex-start" : "center" }}>
          <View style={{ gap: 4, minWidth: 0, flexGrow: 1, flexShrink: 1 }}>
            <Row>
              <Ink style={{ fontWeight: "600" }}>{d.Name}</Ink>
              {n?.Enrolled && <Presence online={online} label={online ? "Updater online" : "Updater offline"} />}
            </Row>
            {n && <Ink muted>Installed v{n.Version}{n.Latest ? " · Last check v" + n.Latest : ""}</Ink>}
            <Ink danger={failure.has(n?.Phase)}>{n?.Canary ? "Canary · " : ""}{status(d, n)}</Ink>
          </View>
          {all.includes(d.ID) && <Button label={checked ? "Selected" : "Select"} selected={checked}
            icon={checked ? "CheckSquare" : "Square"} disabled={disabled || !!review}
            onPress={() => select(checked ? picked.filter(id => id !== d.ID) : [...picked, d.ID])} />}
        </View>;
      })}
    </Card></Split>
    <Split><Card title="First upgrade">
      <Ink>Upgrade each plugin manually with the verified setup kit. Only user-owned Linux wizard installs support unattended updates.</Ink>
      <Ink>Run these commands as the local owner. Leave the second process running.</Ink>
      <Ink selectable>{"switchboard updates enroll\nswitchboard updates run"}</Ink>
      <Ink muted selectable>Opt out locally: switchboard updates disable</Ink>
    </Card></Split>
  </>;
}
