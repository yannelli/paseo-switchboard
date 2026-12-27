import { dashboard, receipt, type Request } from "../shared/management";
import { Denied } from "./access";
import type { Client } from "./messages";
import { report } from "./log";

// Admin credentials stay on the paired daemon. Never register this as an agent tool.
export async function readHub(client: Client) {
  return dashboard.parse(await client.manage({ action: "view" }));
}

export async function manage(client: Client, { revision, command }: Request) {
  try {
    const result = await client.manage({ ...command, revision });
    return { ...receipt.parse(result), error: "" };
  } catch (error) {
    report("Hub management failed", error);
    const status = (error as { status?: number }).status;
    return { message: "", error: status === 409 ? "Hub settings changed. Check the latest values." :
      status === 403 || status === 401 ? "Use a paired admin host." :
      status === 422 ? "That name is already in use. Choose another." :
      status === 400 ? "Check the device and settings." :
      status === 503 ? "Hub locked." : "Change unconfirmed. Refresh before retrying." };
  }
}

export function pairedClient(client: Client | undefined, current: string | undefined, host: string): Client {
  if (!client || current !== host) throw new Denied("Pairing changed.");
  return client;
}
