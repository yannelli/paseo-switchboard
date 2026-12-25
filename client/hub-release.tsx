import { useState } from "react";
import { composeCommand, needsUpgrade, type HubRelease } from "../shared/hub-release";
import { Card, Field, Ink, Row, Button, Split } from "./ui";

type Props = {
  current: string; origin: string; result?: HubRelease; checking: boolean; failed: boolean;
  check: () => void; disabled: boolean; active: boolean;
};

export function HubReleaseCard({ current, origin, result, checking, failed, check, disabled, active }: Props) {
  const [local, showKit] = useState(false);
  const [compose, open] = useState(false);
  const [project, setProject] = useState("");
  const info = !failed && !checking && result?.installed === current ? result : undefined;
  const command = info && composeCommand(info, origin, project);
  return <Split><Card title="Hub">
    <Row>
      <Ink>Installed v{current}{info ? " · Stable v" + info.latest : ""}</Ink>
      <Button label={checking ? "Checking…" : "Check hub"} disabled={disabled || checking} onPress={check} />
    </Row>
    {failed ? <Ink danger>Couldn’t verify the official hub release. Check the connection and try again.</Ink> :
      !info ? <Ink muted>Check the hub before installing plugins.</Ink> :
      !info.healthy ? <Ink danger>Health check failed. Restore hub access and check again.</Ink> :
      !needsUpgrade(info) ? <Ink>Hub healthy · No newer stable release.</Ink> : <>
        <Ink>Upgrade the hub first. Run the upgrade on the Docker host or use the verified setup kit for other installations.</Ink>
        {active ? <Ink danger>Finish or stop the plugin queue first.</Ink> :
          !composeCommand(info, origin, "test") ? <Ink muted>Compose requires an HTTPS domain and a verified upgrade helper. Use the local setup kit.</Ink> :
          !compose ? <Button label="WSL Compose upgrade" onPress={() => open(true)} /> : <>
            <Ink selectable>{origin}</Ink>
            <Field label="Compose project" value={project} onChangeText={setProject} maxLength={63} />
            <Ink muted>Use the project name from docker compose ls. Only stock single-service projects with the local Docker engine are supported.</Ink>
            {command ? <>
              <Ink>Copy this command into WSL on the Docker host. It verifies both files, saves backups and restarts the hub.</Ink>
              <Ink selectable style={{ fontFamily: "monospace" }}>{command}</Ink>
              <Ink>Keep the recovery directory. After both health checks return 204, choose Check hub again.</Ink>
            </> : !!project && <Ink danger>Use lowercase letters, numbers, hyphens or underscores. Start with a letter or number.</Ink>}
            <Button label="Close instructions" onPress={() => open(false)} />
          </>}
      </>}
    {info && <>
      <Button label={local ? "Hide setup kit" : "Verify setup kit"} onPress={() => showKit(!local)} />
      {local && <>
        <Ink selectable>https://github.com/yannelli/paseo-switchboard-hub/releases/download/v{info.latest}/switchboard-setup.zip</Ink>
        <Ink selectable>SHA-256: {info.kit}</Ink>
        <Ink>Check the downloaded ZIP before extracting it. Stop if the hash differs.</Ink>
        <Ink selectable>{"Windows PowerShell: Get-FileHash switchboard-setup.zip -Algorithm SHA256\nmacOS: shasum -a 256 switchboard-setup.zip\nLinux: sha256sum switchboard-setup.zip"}</Ink>
        <Ink>Open setup.cmd, setup.command or sh setup.sh. Choose 6 for a wizard plugin. Disable enrollment first with 12.</Ink>
      </>}
    </>}
  </Card></Split>;
}
