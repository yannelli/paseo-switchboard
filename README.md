# Paseo Switchboard

Run [guided setup](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#guided-setup) on the daemon machine and choose **2** for the plugin or **3** for both the hub and plugin. Enter the hub URL, host name and eight-digit code during setup. For manual installation, [download the plugin ZIP](https://github.com/yannelli/paseo-switchboard/releases/latest/download/paseo-switchboard.zip) and follow the steps below.

Install this plugin on each Paseo daemon you want to connect. You need a running Switchboard hub. The standalone browser inbox is included in the hub.

1. Use Paseo 0.21.6 with Node 24. Extract the plugin ZIP to a permanent directory or use this checkout.
2. Review the code before installing. The plugin runs with the daemon's OS permissions.
3. From the directory containing `paseo-plugin.json`, run:

   ```sh
   paseo plugin add "$PWD"
   paseo plugin ls paseo-switchboard
   ```

4. Check that the status is **running**. Open **Switchboard** in the sidebar. Follow [Pair a host](OVERVIEW.md#pair-a-host) to enter the hub URL and setup code. With **Allow all**, you can message the next paired device immediately.

**Upgrading from 0.2.x?** Update the hub first. It switches to **Allow all** once and makes the oldest active Paseo host the admin. Run the [upgrade launcher](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#upgrade-an-existing-installation) once per computer with the original account. Use the repair launcher for missing files. Use **Network → Manage hub** on the admin host to switch modes or limit a device.

For a manual directory-backed update, replace the plugin files in the same folder and run `paseo plugin reload paseo-switchboard`. Don't add a second copy with the same ID.

Use **New message** to reach existing running and idle chats in Allow all. For a machine without Paseo, set up a local [SSH job](OVERVIEW.md#ssh-jobs).

See [Agent threads](OVERVIEW.md#agent-threads) for browser sharing and [Remote controls](OVERVIEW.md#remote-controls) for named workspace scripts and Paseo operations. Thread sharing is optional. Remote controls are enabled in Allow all.

## Development

Use `npm ci`, `npm run typecheck`, and `npm test`. The ZIP needs only the files listed by `npm pack --dry-run`. The daemon supplies the SDK and UI dependencies. Keep `server/device.js` identical to the hub's `web/device.js`.

Run `SWITCHBOARD_BINARY=/path/to/switchboard node --test tests/communication.mjs` with a local Hub build to verify agent tools and delivery between two synthetic hosts on loopback.
