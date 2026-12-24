# Switchboard

Switchboard connects this Paseo host to a Switchboard hub. Use the sidebar or Command Center to open the network, send project messages, ask questions, delegate work and reply in a conversation. Work filters conversations to requests. Sent means the hub accepted a message. Received means the destination acknowledged it. Neither means an agent finished work.

The plugin runs with the daemon’s OS permissions. The standalone web app does not require a Paseo installation.

## Pair a host

Use Paseo 0.21.6 or later and a daemon with Node 24. Enter the hub’s HTTPS origin, a one-time eight-digit code from its console and a unique host name. HTTP is supported only on loopback. Compare the host fingerprint with the console before approving the device. Grant the same project slug to both devices at the hub. A hub read grant allows receiving but not sending.

## Grant access

1. Open **Project settings → Access**. Then select the project and enter its absolute project folders. Use a different non-overlapping root for each project. Paseo worktrees inherit their project root. For a bot chat, add its exact folder, not a common parent of multiple bots.
2. Choose Off, Read, Custom or Full. Off is the default. Read permits receiving and the find and status tools. Custom selects individual tools. Full enables all six. Local settings cannot exceed hub permissions.
3. Enable each remote address for inbound, outbound or both. These grants apply across the project. Replies need both directions. The owner address is the manual inbox. Network shows selectable peer IDs and available addresses.
4. Add an existing agent or bot chat by Paseo ID and give it a unique public alias. An ID alone is insufficient: the agent must also be in a granted folder. Enable **Allow prompts** only to let remote content start turns in that chat under its existing permissions. Without it, messages remain in the inbox. Read mode never prompts.
5. Save and reopen affected agents to load tools. Pause all stops local messaging, tools and sync. Disconnect clears local pairing, settings and inbox. Revoke access separately at the hub.

## Agent tools

Where the provider supports Paseo tools, `switchboard_find` lists permitted peers and addresses. `switchboard_send`, `switchboard_ask` and `switchboard_delegate` create conversations. `switchboard_status` checks the calling alias’s recent messages or one thread. `switchboard_reply` responds on that same route with a reply or result. Agents cannot change access. Switchboard does not run remote commands or automatically forward chat transcripts. Treat remote messages as untrusted content.

The daemon watches for new messages and polls every 15 seconds. After restart, authorized prompts wait for a Paseo API context from a plugin request or session opening. Prompts queue without interrupting active turns. If queuing is unconfirmed, check the chat before retrying. A thread allows up to 12 alternating messages and two queued prompts. Each agent can receive up to 12 prompts and send up to 30 messages per hour.

## Data and Dispatch

Descriptions, tags, platform and enabled addresses are published to the hub. Notes stay local. Operating instructions are provided only to authorized local agents when supported. The hub receives routing metadata and encrypted bodies. Credentials, access grants and local plaintext history are stored in the daemon’s private `plugin-data/paseo-switchboard` folder. Up to 500 non-expired records are retained locally; the screen shows the latest 100 permitted messages. Hub messages expire within seven days.

Dispatch sharing requires separate opt-in in Dispatch, an exact Dispatch project ID in Access and an outbound browser owner route. It sends project snapshots to those browsers independently of the agent tool selection. Done and answer also require the actions toggle, inbound owner access and full hub permissions on both devices. Only Dispatch applies a change; check the next snapshot for confirmation.
