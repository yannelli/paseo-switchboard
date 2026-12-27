import { useRpc } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { View } from "react-native";
import { deviceName, manageRpc, type Dashboard } from "../shared/management";
import { Button, Card, Field, Ink, Presence, Row, Split, row, useUI } from "./ui";

function CopyValue({ label, action, value }: { label: string; action: string; value: string }) {
  const toast = useToast();
  async function copy(): Promise<void> {
    try {
      await copyText(value);
      toast.show("Copied", { variant: "success" });
    } catch {
      toast.error("Select the text and copy it manually.");
    }
  }
  return <View style={{ gap: 6 }}>
    <Ink muted>{label}</Ink>
    <Row>
      <Ink selectable style={{ flexGrow: 1, flexBasis: 240 }}>{value}</Ink>
      <Button label={action} icon="Copy" onPress={() => void copy()} />
    </Row>
  </View>;
}

type Props = { hub: Dashboard; host: string; busy: boolean; refresh: () => void; open: (id: string) => void };

export function AgentTokens({ hub, host, busy, refresh, open }: Props) {
  const { tone } = useUI();
  const run = useRpc(manageRpc);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [token, setToken] = useState("");
  const [creating, setCreating] = useState(false);
  const pending = useRef(false);
  const tokens = hub.Devices.filter(d => d.MCP && d.Status !== "revoked");
  const valid = deviceName.safeParse(name).success;
  const duplicate = hub.Devices.some(d => d.Name === name.trim().toLowerCase() && d.Status !== "revoked");

  // Keep the one-time bearer out of the dashboard and React Query mutation cache.
  async function create(): Promise<void> {
    if (pending.current || busy || hub.Locked || !valid || duplicate) return;
    pending.current = true;
    setCreating(true);
    setError("");
    try {
      const result = await run({ host, revision: hub.Revision, command: { action: "agent-token", value: name.trim() } });
      if (result.token) setToken(result.token);
      else setError(result.error || "Check the token list before retrying.");
    } catch {
      setError("Check the token list before retrying.");
    } finally {
      pending.current = false;
      setCreating(false);
      refresh();
    }
  }

  return <>
    <Split>
      <Card title="Connection" icon="Link">
        <CopyValue label="MCP URL" action="Copy MCP URL" value={hub.URL + "/mcp"} />
        <CopyValue label="Pi hub URL" action="Copy hub URL" value={hub.URL} />
      </Card>
      {!hub.AgentTokens ? <Ink>Update the hub to manage agent tokens.</Ink> : token ? <Card title={name.trim().toLowerCase()} icon="KeyRound">
        <Ink>Copy this token now. You can’t view it again.</Ink>
        <CopyValue label="Token" action="Copy token" value={token} />
        {hub.Strict && <Ink>Approve the token within ten minutes and grant project access.</Ink>}
        <Row><Button primary label="Done" onPress={() => { setToken(""); setName(""); }} /></Row>
      </Card> : <Card title="New token" icon="KeyRound">
        <Field label="Token name" value={name} placeholder="review-bot" maxLength={40} editable={!creating}
          onChangeText={value => { setName(value); setError(""); }} />
        {name.length > 0 && !valid && <Ink danger>Start with a letter or digit. Use only letters, digits and hyphens.</Ink>}
        {duplicate && <Ink danger>That name is already in use.</Ink>}
        {!!error && <Ink danger>{error}</Ink>}
        <Row><Button primary label={creating ? "Generating…" : "Generate token"} disabled={!valid || duplicate || busy || creating || hub.Locked}
          onPress={() => void create()} /></Row>
      </Card>}
    </Split>
    {hub.AgentTokens && <Split>
      <Card title="Agent tokens" icon="Bot">
        {!tokens.length && <Ink muted>No agent tokens yet.</Ink>}
        {tokens.map(d => <View key={d.ID} style={{ ...row, gap: 12, borderTopWidth: 1, borderColor: tone.divider, paddingTop: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Ink style={{ fontWeight: "600" }}>{d.Name}</Ink>
            <Presence online={d.Online} label={d.Status === "pending" ? "Needs approval" : d.Status === "paused" ? "Paused" :
              d.Online ? "Online" : d.LastSeen ? "Last used " + new Date(d.LastSeen).toLocaleString() : "Never used"} />
          </View>
          <Button label={d.Status === "pending" ? "Review" : "Manage"} disabled={creating || !!token} onPress={() => open(d.ID)} />
        </View>)}
      </Card>
    </Split>}
  </>;
}
