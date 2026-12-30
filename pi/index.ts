import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { unlinkSync } from "node:fs";
import { checkConnection, loadConnection, saveConnection, settingsFile, validToken } from "./connection.ts";
import { hubURL, registerSwitchboard, type Connection } from "./switchboard.ts";

export default function install(pi: ExtensionAPI): void {
  // Paseo's Switchboard plugin registers the same tools and Pi exits on duplicate names.
  if (process.env.PASEO_AGENT_ID) return;
  const file = settingsFile();
  const { SWITCHBOARD_URL: origin, SWITCHBOARD_TOKEN: token } = process.env;
  const fromEnv = !!(origin || token);
  let current: Connection | undefined;
  let error: string | undefined;
  try {
    const saved = fromEnv ? { origin, token } : loadConnection(file);
    if (saved) {
      if (!saved.origin || !saved.token) throw new Error();
      current = { url: hubURL(saved.origin), token: saved.token };
    }
  } catch {
    error = fromEnv ? "Check SWITCHBOARD_URL and SWITCHBOARD_TOKEN." : "Can’t read Switchboard settings. Run /switchboard to reconnect.";
  }

  const connect = registerSwitchboard(pi, current);
  pi.on("session_start", (_event, ctx) => {
    if (ctx.hasUI && !current) ctx.ui.notify(error || "Run /switchboard to connect.", error ? "warning" : "info");
  });

  pi.registerCommand("switchboard", {
    description: "Connect Pi to a Switchboard hub or change the saved connection.",
    async handler(_args, ctx) {
      const { ui } = ctx;
      if (fromEnv) {
        if (current) ui.notify("Switchboard uses " + current.url.origin + " from your environment.", "info");
        else ui.notify("Check SWITCHBOARD_URL and SWITCHBOARD_TOKEN.", "warning");
        return;
      }
      if (current) {
        const choice = await ui.select(current.url.origin, ["Change connection", "Disconnect"]);
        if (!choice) return;
        if (choice === "Disconnect") {
          try {
            unlinkSync(file);
          } catch (cause) {
            if ((cause as NodeJS.ErrnoException).code !== "ENOENT") return ui.notify("Couldn’t remove the saved connection.", "error");
          }
          current = undefined;
          connect(undefined, ctx);
          ui.notify("Disconnected from Switchboard.", "info");
          return;
        }
      }
      const address = await ui.input("Switchboard hub URL", "https://hub.example.com");
      if (!address?.trim()) return;
      let url: URL;
      try {
        url = hubURL(address.trim());
      } catch {
        return ui.notify("Enter the HTTPS hub URL from Agent tokens.", "error");
      }
      const token = (await ui.input("Agent token for " + url.host, "Paste the token from Agent tokens"))?.trim();
      if (!token) return;
      if (!validToken(token)) return ui.notify("Copy the full agent token from Switchboard.", "error");
      const next = { url, token };
      const problem = await checkConnection(next);
      if (problem) return ui.notify(problem, "error");
      try {
        saveConnection(file, next);
      } catch {
        return ui.notify("Couldn’t save the connection. Check your Pi directory permissions.", "error");
      }
      current = next;
      error = undefined;
      connect(current, ctx);
      ui.notify("Connected to " + url.origin, "info");
    },
  });
}
