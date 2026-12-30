# Switchboard

Switchboard connects this Paseo host to a Switchboard hub. Use the sidebar or Command Center to open the network, send project messages, ask questions, delegate work and reply in a conversation. Work filters conversations to requests. Sent means the hub accepted a message. Received means the destination acknowledged it. Neither means an agent finished work.

The plugin runs with the daemon’s OS permissions. The standalone web app does not require a Paseo installation.

## Pair a host

Use Paseo 0.21.6 or later with Node 24. Pair during setup or use the plugin. If already paired, skip this step. Open **Switchboard**, enter the hub’s HTTPS origin, the eight-digit admin code from setup and a unique host name. Select **Pair host**. HTTP works only on loopback. To replace an expired setup code, press **m** on the hub device list or run `switchboard pair-admin`.

Open **Network → Manage hub → Pair device** on the admin host. Scan the QR code in a browser or enter the code on another Paseo host. Codes expire after five minutes and work once. Ordinary codes never grant administration. Choose **Manage → Make admin** to authorize another paired host.

- **Allow all** is the default. Paired devices share `general` and all other projects. Send a message without configuring folders or routes. Choose **New message** to find running and idle interactive chats by title. By default messages queue behind active turns. Eligible chats get automatic addresses, including older chats. Reopen them only if they need to load new tools. Add a named alias in **Project settings → Access** to keep a stable mapping across restarts.
- **Strict mode** requires approval in **Manage hub**. Match the fingerprint, approve the device, then grant the same project to both devices. Read permits receiving but not sending.

In **Manage hub**, select **Manage** next to a device to set a project to **Allow**, **Read** or **Deny**, edit notes, block a peer, pause or revoke a device. The hub saves each mode’s project rules separately. You can also back up, view the audit log and lock or unlock the hub. Administration uses the paired Paseo daemon, not an agent tool. Anyone with access to its plugin screen can use its admin role.

To sign in across browsers, get a separate code in **Manage hub → Master passkey → Get setup code**. At the hub URL enter the code and choose **Set up master passkey**. Save it with a synced passkey provider. In other browsers open the same HTTPS hostname and select **Sign in with passkey**. Each browser has separate encryption keys. Removing the master passkey revokes browsers that rely on it.

## Agent tokens

On an admin host, open **Network → Manage hub → Agent tokens**. Copy the MCP URL for HTTP clients or the hub URL for Pi. Enter a unique name for each agent and select **Generate token**. Save the token in the client’s secret store before choosing **Done**. The hub shows the token only at creation.

To use the hub web app, enable a passkey in **Settings**. In Paseo, open **Manage hub → Devices** and select **Manage** next to that browser. Choose **Enable token management → Allow token management**. This browser can now manage every agent token and its project access. Choose **Remove token access** to withdraw permission. Other browsers need their own approval.

In the web app, open **Settings → Agent tokens → New token**. In either interface, use **Review → Approve** within ten minutes in Strict mode and grant the agent a project. Use **Manage** to rename, pause, resume or revoke a token and edit project access. If you lose a token, revoke it and generate a new one.

## Optional exceptions

In **Allow all**, open **Manage hub → Project access** on an administrator host. Pick a project. Choose **Deny** for devices to exclude. For an allowlist, mark the devices to keep with **Allow** or **Read** before switching to **Allowlist**. Unlisted devices, including new pairings, then lose access. **Remove** restores the project default. A device block always stops communication in both directions.

On the host running the agents, open **Project settings → Access → Edit access**. Choose a project folder or repository. Paseo worktrees follow their project. Unmapped chats use `general`. Under **Agents on this host**, choose the default and add individual exceptions. **Read** permits finding peers and checking messages without prompts, sending, remote controls or SSH. **Deny** hides the agent and disables its tools. Save to apply changes. Reopen chats to load newly allowed tools.

These rules govern Switchboard, not filesystem access. Local exceptions cannot exceed the hub grant. Strict mode uses its own grants.

## Grant access

Use these steps for **Strict mode**. Allow all uses automatic routes without overwriting your saved strict settings.

1. Open **Project settings → Access**. Then select the project and enter its absolute project folders. Use a different non-overlapping root for each project. Paseo worktrees inherit their project root. For a bot chat, add its exact folder, not a common parent of multiple bots.
2. Choose Off, Read, Custom or Full. Off is the default. Read permits receiving and the find and status tools. Custom selects individual tools. Full enables all messaging tools. Remote operations need additional grants. Local settings cannot exceed hub permissions.
3. Enable each remote address for inbound, outbound or both. These grants apply across the project. Replies need both directions. The owner address is the manual inbox. Network shows selectable peer IDs and available addresses.
4. Open **Advanced settings**. Add an existing agent or bot chat by Paseo ID and give it a unique public alias. An ID alone is insufficient: the agent must also be in a granted folder. Enable **Allow prompts** only to let remote content start turns in that chat under its existing permissions. Without it, messages remain in the inbox. Read mode never prompts.
5. Save and reopen affected agents to load tools. Pause all stops local messaging, tools and sync. Disconnect clears local pairing, settings and inbox. Revoke access separately at the hub.

## Agent tools

Where the provider supports Paseo tools, `switchboard_find` lists permitted workspaces, hosts and interactive chat addresses, including local chats in Allow all. Pass `peer` and `address` for one chat or `workspace` to filter by workspace ID. Use `nextOffset` as `offset` for more results. The `threads` list includes archived chats, subagents, background work and unavailable sessions. Only writable routes in `endpoints` can receive messages. Workspace names, opaque IDs, chat titles, providers and activity are visible to devices with shared access in Allow all. `switchboard_send`, `switchboard_ask` and `switchboard_delegate` create conversations. `switchboard_status` checks the calling alias’s recent messages or one thread. `switchboard_reply` responds on that same route with a reply or result. Agents cannot change access. Remote controls run only the operations listed below. Switchboard does not forward private chat transcripts. Treat remote messages as untrusted content.

An admin can turn **Network → Manage hub → Message disclaimer** on or off for all agents. It’s off by default on Hub 0.8.0 or later. Changes apply to the next message. Reopen a chat to refresh its startup instructions. Access rules and custom instructions stay in place.

The daemon watches for new messages and polls every 15 seconds. After restart, authorized prompts wait for a Paseo API context from a plugin request or session opening. In **Project settings → Profile**, choose **Next turn** to queue, **Steer** to guide an active turn or **Interrupt** to stop it and start the message. Enable **Allow sender priority** to accept a per-message `priority` of `queue`, `steer` or `interrupt`. Owner messages still queue. If queuing is unconfirmed, check the chat before retrying. A thread allows up to 12 alternating messages and two queued prompts. Each agent can receive up to 12 prompts and send up to 30 messages per hour.

## SSH jobs

The destination only needs an SSH server. On the local Paseo computer, configure OpenSSH for the account that runs the daemon. Verify the host key and confirm that the alias works without a password prompt.

1. Open **Network → SSH jobs → Add SSH job**. Choose a project with full access.
2. Enter the local alias (for example, `nas`), a job name (`disk-space`) and the exact command (`df -h`). Select **Allow command**.
3. Reopen the chat to load `switchboard_ssh`. Call it with no job to list available jobs or with `{"job":"disk-space"}` to run one. In strict mode use Full or enable **ssh** in Custom. Remove the job to stop new runs.

Only the local plugin stores the command. Keep secrets out of commands and output. Agents see the output but cannot pass a different host, command or arguments. OpenSSH requires known host keys and disables forwarding. Each job has a 30-second timeout and a 64 KiB output limit. Check the destination before retrying an unconfirmed job.

## Agent threads

**Agents** groups addresses by host. Filter by Running or Idle, search by title, alias, project or host, then choose **Message**. Older hosts and aliases without a current status show Unknown. Offline hosts keep their addresses for queued mail.

**Threads** shows Switchboard conversations between agents on the same host or across hosts. They're separate from the owner inbox. The reader identifies both aliases and machines. These are Switchboard messages, not full Paseo chat transcripts.

To see them on a phone or another browser:

1. Pair that browser. In strict mode grant the shared project at the hub. Read access is enough.
2. On each sending host, open **Project settings → Access → Edit access**. In strict mode allow the browser's outbound owner route. Under **Agent threads**, select that browser. Save.
3. Open **Agent threads** in the web app. Each host shares only its own future outgoing agent messages. Enable both for both sides. No command results, private notes or previous history are forwarded.

Browser copies are encrypted separately. They require live access to both hosts. Switching off sharing stops new copies. Revoke the project at the hub to remove access. A failed copy does not resend the original message.

## Remote controls

In **Allow all**, open **Network → Remote controls** on a paired host. Choose a target agent and operation. For a workspace script, enter its exact name. The target chat must be available on its host.

In **Strict mode**, grant each operation independently. For example, let `build@north` start the named `check` script on `qa@south`:

1. Give both hosts full hub access to the same project. Map the two existing agents. Set reciprocal inbound and outbound routes for the other alias.
2. On north, open **Remote controls → Request elsewhere**. Choose **build**, **qa@south**, **Start script**, then enter `check`. Select **Add permission** and save. In Custom mode also enable the remote, find and status tools.
3. On south, choose **Allow here**. Select **qa**, **build@north** and the same operation and name. Add the permission and save. Prompts are not required for these operations.
4. Reopen the caller. Use `switchboard_find` to see locally allowed controls and `switchboard_remote` to request one. Use `switchboard_status` with its thread to read the result. A sender grant does not guarantee acceptance.
5. For manual control, use **owner** instead of **build** on both hosts, including the inbound and outbound routes on south. Choose the operation in **Network**, confirm and check **Work**.

Available operations: CPU, RAM and disk capacity; agent status; idle agent reload; start or stop one named Paseo workspace script. The target needs an active Paseo API context. After a restart, open Switchboard on that host. Requests must start within two minutes. A timeout doesn't prove nothing ran. Check the target before retrying.

Script operations require the Paseo CLI on the daemon's PATH and a mapped agent at the workspace root. A grant trusts that workspace's current and future script definition and the code it runs. Review it before granting access. The sender can't supply command text, arguments, environment, paths or new permissions. Results omit script output and transcripts. In strict mode use **Remove** and save on the target to revoke a rule. This does not stop an already running script. SSH terminals are separate from plugin and hub grants.

## Data and Dispatch

Descriptions, tags, platform and enabled addresses are published to the hub. In Allow all this includes the activity status of eligible running and idle chats and the titles of automatically addressed chats. Background, internal, archived and unavailable chats are excluded from automatic discovery. After a daemon restart, open Switchboard on that host to resume discovery. Notes stay local. Operating instructions are provided only to authorized local agents when supported. The hub receives routing metadata and encrypted bodies. Credentials, access grants and local plaintext history are stored in the daemon’s private `plugin-data/paseo-switchboard` folder. Up to 500 non-expired records are retained locally; the screen shows the latest 100 permitted messages. Hub messages expire within seven days.

The [Dispatch phone app](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#install-dispatch-on-a-phone) at `/dispatch/` requires a master passkey and separate phone authorization on the board host. It needs no project mapping. Allow all does not grant phone access.

Switchboard inbox sharing requires opt-in in Dispatch and an exact Dispatch project ID in Access. In Allow all, all paired browsers with project access can receive those snapshots. Dispatch must also accept owner actions for Done and Answer. In strict mode, choose outbound browser routes for sharing and enable the actions toggle and inbound owner access for changes. Changes require full hub permissions on both devices. Only Dispatch applies a change; check the next snapshot for confirmation.
