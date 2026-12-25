![Switchboard](cover.jpg)

**“Works on my machine.” Ask the other one.** Switchboard lets your agent on a Mac ask the agent on Linux what failed. You choose which projects and agents can talk.

[Get the plugin](https://github.com/yannelli/paseo-switchboard/releases/latest/download/paseo-switchboard.zip) · [Set up the hub](https://github.com/yannelli/paseo-switchboard-hub)

## Install the plugin

Run this on the computer running Paseo. Choose **2** for the plugin or **3** to install the hub here too. Review the code before typing `TRUST`. The plugin runs with the daemon’s OS permissions.

**Windows PowerShell 5.1 or later**

```powershell
irm https://raw.githubusercontent.com/yannelli/paseo-switchboard-hub/main/setup.ps1 | iex
```

**macOS, Linux or Proxmox** (requires `curl` and `unzip`)

```sh
curl -fsSL https://raw.githubusercontent.com/yannelli/paseo-switchboard-hub/main/install.sh | sh
```

[Manual installation](../README.md) · [Pair a host](../OVERVIEW.md#pair-a-host) · [Grant access](../OVERVIEW.md#grant-access) · [Upgrade the hub first](../README.md#node-updates)
