# Paseo Switchboard

Run [guided setup](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#guided-setup) on the daemon machine and choose **2** for the plugin or **3** for both the hub and plugin. Enter the hub URL, host name and eight-digit code during setup. For manual installation, [download the plugin ZIP](https://github.com/yannelli/paseo-switchboard/releases/latest/download/paseo-switchboard.zip) and follow the steps below.

Install this plugin on each Paseo daemon you want to connect. You need a running Switchboard hub. The standalone browser inbox is included in the hub. For Dispatch, install the [combined Dispatch ZIP](https://github.com/yannelli/paseo-dispatch/releases/latest/download/paseo-dispatch.zip) on the same daemon. [Private phone access and project snapshots](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#install-dispatch-on-a-phone) are separate opt-ins.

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

## Agent messages

Upgrade the hub first. Install the plugin on each daemon and reopen chats that need the new tools. Existing pairings, strict grants and exceptions stay in place. With **Allow all**, agents can find and message interactive chats on their own host and paired hosts. Open **Project settings → Profile** on the receiving host to choose **Next turn**, **Steer** or **Interrupt**. **Allow sender priority** lets a sending agent override that choice per message.

**Network → Manage hub → Message disclaimer** controls the warning for incoming agent messages and new sessions. It’s off by default on Hub 0.8.0 or later. Update receiving hosts and standalone Pi extensions too. Older hubs and clients keep the warning. Reopen an existing chat to refresh its startup instructions.

For standalone Pi and HTTP MCP clients, open **Network → Manage hub → Agent tokens** on an admin host. Copy the hub URL for Pi or the MCP URL for HTTP clients. Name the agent, select **Generate token** and save the token before closing. You can also [manage tokens from a browser](OVERVIEW.md#agent-tokens). See [Pair an external agent](https://github.com/yannelli/paseo-switchboard-hub#pair-an-external-agent) for client setup.

### Standalone Pi

```sh
pi install git:github.com/yannelli/pi-switchboard
```

Start Pi and run `/switchboard`. Paste the hub URL and token when prompted. [Switchboard for Pi](https://github.com/yannelli/pi-switchboard) saves the connection for future sessions.

## Node updates

On a paired administrator host open **Network → Manage hub → Updates**. Choose **Check hub** before installing plugins. If a newer stable hub is available, use **WSL Compose upgrade** on a stock installation or **Verify setup kit** for local upgrades. The Compose command runs on the Docker host under the owner’s control. Confirm the installed version and health after the upgrade.

Upgrade the hub manually first, then bootstrap the Switchboard plugin on each host. The background updater covers only the Switchboard plugin, not Dispatch, the hub or the updater itself. Existing hosts keep working without update support. On Windows, macOS and Linux run the verified kit's **Setup** as the original owner. Choose **6** for the wizard plugin upgrade. To opt into background updates choose **10** and type `ALLOW`. Choose **11** to restart after reboot or **12** to disable. No automatic enrollment. See [requirements and recovery](https://github.com/yannelli/paseo-switchboard-hub/blob/main/README.md#node-updates).

**Check all** checks enrolled hosts. Selecting hosts limits the check. **Update selected** and **Update all** ask for confirmation before installing the latest stable Switchboard plugin. A queue can contain up to 256 hosts. Offline jobs expire after 24 hours. **Stop queued jobs** leaves any current installation to finish. After a failure inspect the node and start a new queue. Updating the administrator host can briefly close this screen. Reopen it to see progress.

## Development

Use `npm ci`, `npm run typecheck`, and `npm test`. The ZIP needs only the files listed by `npm pack --dry-run`. The daemon supplies the SDK and UI dependencies. Keep `server/device.js` identical to the hub's `web/device.js`.

### Release

Publish changes to the standalone Pi package from this repository with `git subtree push --prefix=pi https://github.com/yannelli/pi-switchboard.git main`. Only the contents of `pi/` belong in that repository.

Run `npm version patch` (or `minor`) on `main`, then `git push origin main --follow-tags`. The version script updates `server/version.ts`. The tag starts the Release workflow, which runs the checks, builds `paseo-switchboard.zip` with `scripts/pack.sh`, publishes it as the latest release and checks its GitHub digest. If the hub has the same tag, the workflow waits for that hub release first. For a release with a matching hub version, use the hub's `scripts/release.sh`. Setup kits and enrolled updaters install the latest plugin release, so a plugin-only release needs no new hub kit.

Run `SWITCHBOARD_BINARY=/path/to/switchboard node --test tests/communication.mjs` with a local Hub build to verify agent tools and delivery between two synthetic hosts on loopback.
