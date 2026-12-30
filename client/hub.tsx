import { useRpc } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Image, View } from "react-native";
import { hubRpc, manageRpc, type Command, type Dashboard, type Request } from "../shared/management";
import { ProjectDevices } from "./project-devices";
import { AgentTokens } from "./agent-tokens";
import { Updates } from "./updates";
import { DeviceAccess } from "./device-access";
import { Button, Card, Ink, Presence, Row, Split, row, useUI, type Panel } from "./ui";

export type Manage = (command: Command) => void;

export function Hub({ panel, back }: { panel: Panel; back: () => void }) {
  const { gutter, tone, compact } = useUI();
  const host = panel.data.device!.id;
  const read = useRpc(hubRpc);
  const run = useRpc(manageRpc);
  const query = useQuery({ queryKey: ["switchboard", "hub", host], queryFn: () => read({ host }),
    refetchInterval: 5000, retry: false, gcTime: 0 });
  const [id, select] = useState("");
  const [updates, showUpdates] = useState(false);
  const [tokens, showTokens] = useState(false);
  const [audit, showAudit] = useState(false);
  const pending = useRef(false);
  const mutation = useMutation({
    mutationFn: (input: Request) => run(input), networkMode: "always", retry: false, gcTime: 0,
    onSettled: async () => {
      try { await query.refetch(); } finally { pending.current = false; }
    },
  });
  const data = query.data;
  const busy = mutation.isPending || query.isError || query.isPaused || panel.busy;
  const manage: Manage = command => {
    if (!data || busy || pending.current) return;
    pending.current = true;
    mutation.mutate({ host, revision: data.Revision, command });
  };
  const device = data?.Devices.find(d => d.ID === id && d.Status !== "revoked");
  const error = mutation.isError ? "Couldn’t confirm the change. Check the hub." : mutation.data?.error;
  const result = mutation.data;
  const master = mutation.variables?.command.action === "master-code";
  const activeCode = (result?.qr || master && result?.message) && data && data.InviteExpires > Date.now() &&
    data.Revision === (mutation.variables?.revision ?? 0) + 1;
  const close = () => {
    select("");
    if (!device) { showTokens(false); showAudit(false); showUpdates(false); }
    mutation.reset();
  };
  return <>
    <View style={{ ...row, minHeight: 60, paddingHorizontal: gutter - 8, gap: 8, borderBottomWidth: 1, borderColor: tone.divider }}>
      <Button label="Back" iconOnly quiet icon="ArrowLeft" onPress={device || tokens || audit || updates ? close : back} />
      <Ink title lines={1}>{device?.Name ?? (audit ? "Audit log" : updates ? "Updates" : tokens ? "Agent tokens" : "Manage hub")}</Ink>
      <View style={{ flex: 1 }} />
      {!audit && !updates && !tokens && !device && data && <Button label={compact ? "Pair" : "Pair device"} primary icon="Plus"
        disabled={busy || data.Locked} onPress={() => manage({ action: "pair" })} />}
    </View>
    {!!error && <Ink danger style={{ padding: gutter }}>{error}</Ink>}
    <ScrollView key={id || (updates ? "updates" : tokens ? "tokens" : String(audit))} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: gutter }}>
      <View style={{ maxWidth: 960, width: "100%", alignSelf: "center", gap: 16 }}>
        {query.isError || query.isPaused ? <Row>
          <Ink danger>Can’t reach hub settings. Use a connected admin host.</Ink>
          <Button label="Retry" onPress={() => void query.refetch()} />
        </Row> : !data ? <Ink muted>Loading hub…</Ink> : <>
          {!!result?.message && !result.qr && !master && <Ink selectable>{result.message}</Ink>}
          {updates ? <Updates host={host} hub={data} busy={busy} manage={manage} /> :
          audit ? data.Audit.map((line, i) => <Ink selectable key={i}>{line}</Ink>) :
            device ? <DeviceAccess key={device.ID + ":" + data.Revision} device={device} hub={data}
              self={host} busy={busy} manage={manage} /> :
            tokens ? <AgentTokens hub={data} host={host} busy={busy} refresh={() => void query.refetch()}
              open={id => { mutation.reset(); select(id); }} /> : <>
              {activeCode && <Split>
                <Card>
                  <View style={{ flexDirection: compact ? "column" : "row", alignItems: "center", gap: 16 }}>
                    {!master && <Image accessibilityLabel="Pair in browser" source={{ uri: "data:image/png;base64," + result.qr }}
                      style={{ width: 176, height: 176 }} />}
                    <View style={{ gap: 8, flexShrink: 1 }}>
                      <Ink muted>One-time code · 5 minutes</Ink>
                      <Ink selectable style={{ fontSize: 32, letterSpacing: 3, lineHeight: 40, fontWeight: "600" }}>
                        {result.message.slice(0, 4)}-{result.message.slice(4)}
                      </Ink>
                      <Ink selectable>{data.URL}</Ink>
                      <Ink muted>{master ? "Open the hub in a browser and choose Set up master passkey." :
                        "Scan to open the web inbox or enter the code in Paseo."}</Ink>
                    </View>
                  </View>
                </Card>
              </Split>}
              <Row>
                <Button label="Agent tokens" icon="KeyRound" onPress={() => { mutation.reset(); showTokens(true); }} />
                <Button label="Updates" icon="Download" onPress={() => { mutation.reset(); showUpdates(true); }} />
              </Row>
              <Overview hub={data} self={host} busy={busy} manage={manage}
                open={id => { mutation.reset(); select(id); }} audit={() => showAudit(true)} />
            </>}
        </>}
      </View>
    </ScrollView>
  </>;
}

function Overview({ hub, self, busy, manage, open, audit }: {
  hub: Dashboard; self: string; busy: boolean; manage: Manage; open: (id: string) => void; audit: () => void;
}) {
  const { tone } = useUI();
  const [remove, confirm] = useState(false);
  const devices = hub.Devices.filter(d => !d.MCP && d.Status !== "revoked")
    .sort((a, b) => Number(b.Status === "pending") - Number(a.Status === "pending"));
  return <>
    <Presence online={!hub.Locked} label={hub.Locked ? "Hub locked" : hub.URL + "  ·  v" + hub.Version} />
    <Split>
      <Card title="Devices" icon="Monitor">
        {devices.map(d => <View key={d.ID} style={{ ...row, gap: 12, borderTopWidth: 1, borderColor: tone.divider, paddingTop: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Ink style={{ fontWeight: "600" }}>{d.Name}{self === d.ID ? " (this host)" : ""}</Ink>
            <Presence online={d.Online} label={[d.Status === "pending" ? "Waiting for approval" :
              d.Status === "paused" ? "Paused" : d.Online ? "Online" : "Offline",
              d.Admin ? "Admin" : d.Platform || d.Kind].join(" · ")} />
          </View>
          <Button label={d.Status === "pending" ? "Review" : "Manage"} primary={d.Status === "pending"} onPress={() => open(d.ID)} />
        </View>)}
      </Card>
    </Split>
    <Split><ProjectDevices hub={hub} busy={busy} manage={manage} self={self} /></Split>
    <Split>
      <Card title="Access" icon="Shield">
        <Row>
          <Button label="Allow all" icon={!hub.Strict ? "Check" : undefined} selected={!hub.Strict} disabled={busy}
            onPress={() => hub.Strict && manage({ action: "strict", value: "off" })} />
          <Button label="Strict mode" icon={hub.Strict ? "Check" : undefined} selected={hub.Strict} disabled={busy}
            onPress={() => !hub.Strict && manage({ action: "strict", value: "on" })} />
        </Row>
        <Ink muted>{hub.Strict ? "Approve new devices here. Choose projects and routes individually." :
          "Devices connect immediately. Project exceptions and device blocks still apply."}</Ink>
      </Card>
      {hub.MessageDisclaimer !== undefined && <Card title="Message disclaimer" icon="MessageSquare">
        <Row>
          <Button label="Off" icon={!hub.MessageDisclaimer ? "Check" : undefined} selected={!hub.MessageDisclaimer} disabled={busy}
            onPress={() => hub.MessageDisclaimer && manage({ action: "message-disclaimer", value: "off" })} />
          <Button label="On" icon={hub.MessageDisclaimer ? "Check" : undefined} selected={hub.MessageDisclaimer} disabled={busy}
            onPress={() => !hub.MessageDisclaimer && manage({ action: "message-disclaimer", value: "on" })} />
        </Row>
        <Ink muted>Warn agents about untrusted content at startup and on each new message.</Ink>
      </Card>}
    </Split>
    <Split>
      <Card title="Hub activity" icon="Activity">
        <Ink muted>{hub.Pending} queued · {hub.Delivered} delivered · {hub.Expiring} expiring soon</Ink>
        <Row>
          <Button label="Audit log" onPress={audit} />
          <Button label="Back up" disabled={busy} onPress={() => manage({ action: "backup" })} />
          <Button label={hub.Locked ? "Unlock hub" : "Lock hub"} disabled={busy} danger={!hub.Locked}
            onPress={() => manage({ action: hub.Locked ? "unlock" : "lock" })} />
        </Row>
      </Card>
      {hub.Master !== undefined && <Card title="Master passkey" icon="KeyRound">
        <Ink muted>{hub.Master ? "Use your synced passkey on another device or browser." : "Use one passkey to sign in across browsers."}</Ink>
        {!hub.Master ? <Button label="Get setup code" disabled={busy || hub.Locked} onPress={() => manage({ action: "master-code" })} /> :
          !remove ? <Button label="Remove passkey" danger disabled={busy} onPress={() => confirm(true)} /> : <>
            <Ink danger>This revokes browsers paired with this passkey.</Ink>
            <Row><Button label="Cancel" onPress={() => confirm(false)} />
              <Button label="Revoke access" danger disabled={busy} onPress={() => { confirm(false); manage({ action: "master-remove" }); }} /></Row>
          </>}
      </Card>}
    </Split>
  </>;
}
