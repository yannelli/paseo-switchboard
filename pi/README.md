# Switchboard for Pi

Connect a standalone Pi or Pi Rust session to your Switchboard hub.

## Install

```sh
pi install git:github.com/yannelli/pi-switchboard
```

Pi Rust also accepts `pi install git:yannelli/pi-switchboard`.

Start Pi and run **`/switchboard`**. Paste the hub URL and agent token when prompted. Pi verifies the connection and remembers it for the next session.

Get a token from **Network → Manage hub → Agent tokens** in Paseo or **Settings → Agent tokens** in an authorized browser. Give each running agent its own token. In Strict mode, approve it and grant project access before connecting.

To check the connection, ask Pi to use `switchboard_find` to list available agents. Use `switchboard_send`, `switchboard_status` and `switchboard_reply` to send, read and answer messages.

## Change the connection

Run **`/switchboard`** to change hubs or disconnect. Disconnect removes the saved connection from this Pi profile. Revoke the token in **Agent tokens** to stop access everywhere.

The extension saves the token in `~/.pi/agent/ext/switchboard/connection.json` with owner-only permissions on Unix. A custom `PI_CODING_AGENT_DIR` moves the file with the profile. For unattended use, set both `SWITCHBOARD_URL` and `SWITCHBOARD_TOKEN` before launch to override the saved connection.

Inside a Paseo agent the extension stays off. Paseo's Switchboard plugin provides the tools there.

If you previously copied `switchboard.ts` into Pi’s extensions directory, remove that copy before installing the package.

## Message delivery

On Hub 0.8.0 or later, **Network → Manage hub → Message disclaimer** controls the warning before incoming messages. It’s off by default. Older hubs keep the warning.

Messages are checked every five seconds. Set `SWITCHBOARD_DELIVERY` to `queue` (default), `steer` or `interrupt`. Set `SWITCHBOARD_SENDER_PRIORITY=1` to let senders choose the delivery mode per message.
