# Paseo Switchboard

[Download the plugin ZIP](https://github.com/yannelli/paseo-switchboard/releases/latest/download/paseo-switchboard.zip) or use the [guided setup kit](https://github.com/yannelli/paseo-switchboard-hub/releases/latest/download/switchboard-setup.zip). Sign in to GitHub first. For the kit, extract it, open the switchboard folder and run `sh setup.sh` or `.\setup.ps1`. Choose **Install the Paseo plugin**. Run the installer on the daemon machine.

Install this plugin on each Paseo daemon you want to connect. You need a running Switchboard hub. The standalone browser inbox is included in the hub.

1. Use Paseo 0.21.6 with Node 24. Extract the plugin ZIP to a permanent directory or use this checkout.
2. Review the code before installing. The plugin runs with the daemon's OS permissions.
3. From the directory containing `paseo-plugin.json`, run:

   ```sh
   paseo plugin add "$PWD"
   paseo plugin ls paseo-switchboard
   ```

4. Check that the status is **running**. Open **Switchboard** in the sidebar. Follow [Pair a host](OVERVIEW.md#pair-a-host) to set the hub URL, approve the fingerprint and enable specific routes.

For a directory-backed update, replace the plugin files in the same folder and run `paseo plugin reload paseo-switchboard`. Don't add a second copy with the same ID.

See [Agent threads](OVERVIEW.md#agent-threads) for browser sharing and [Remote controls](OVERVIEW.md#remote-controls) for named workspace scripts and Paseo operations. Both are off by default.

## Development

Use `npm ci`, `npm run typecheck`, and `npm test`. The ZIP needs only the files listed by `npm pack --dry-run`. The daemon supplies the SDK and UI dependencies. Keep `server/device.js` identical to the hub's `web/device.js`.
