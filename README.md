# MCP compatibility

**Configure MCP servers once in Pi coding agent. Use them in Pi Roam.**

[![Pi Roam](https://img.shields.io/badge/Pi_Roam-1.12-6246ea)](#install) [![Platform](https://img.shields.io/badge/platform-Linux-334155)](#compatibility) [![MCP](https://img.shields.io/badge/MCP-stdio_%2B_Streamable_HTTP-087f73)](#compatibility)

`pi-roam-mcp-compat` reads `~/.pi/agent/mcp.json` and keeps **native MCP servers** in sync under **Global → Settings**. Edit the same file you already use in the terminal. Roam handles connections, tool discovery, permissions and Code Mode.

No second configuration file, symlink or proxy. The plugin never writes back to Pi coding agent.

[Install](#install) · [Example](#example) · [Compatibility](#compatibility) · [mcp-trigger](#mcp-trigger-authentication) · [Troubleshooting](#troubleshooting) · [Development](#development)

## Install

You need a running Pi Roam server on Linux with the built-in `pi.mcp` plugin enabled. Tested with Pi Roam 1.12.0. Run Pi Roam as the user whose configuration you want to import.

> [!IMPORTANT]
> **Review the file before installing.** A stdio entry can run a program as the Pi Roam server user. Imported servers live in Global, so their tools may be available to other people and agents. Only use a file you trust and check who has access to Global.

```sh
pi-roam plugin install git:github.com/esanchma/pi-roam-mcp-compat
```

Open **Global → Settings** and select an imported MCP server. Check **Status** and **Tools**. If the file already contains supported servers, there's nothing else to configure.

## Example

Suppose you use Microsoft Learn in the terminal. Add this entry to the existing `mcpServers` object in `~/.pi/agent/mcp.json`, or use the whole example if you're starting from scratch:

```json
{
  "mcpServers": {
    "microsoft-learn": {
      "url": "https://learn.microsoft.com/api/mcp",
      "exposure": "direct"
    }
  }
}
```

Within about five seconds, **microsoft-learn** should appear in Global. Once connected, an agent can discover its tools in Code Mode:

```js
return await api("mcp__microsoft_learn");
```

`exposure: "direct"` still applies in Pi coding agent. Roam uses its own discovery model. Set `"enabled": false` to disable the entry in both clients; the plugin removes its copy from Roam on the next pass.

## Compatibility

The plugin reads only the server user's `~/.pi/agent/mcp.json`. It does not import project files or replace Roam's own configuration readers.

| Pi coding agent setting | What happens in Roam |
| --- | --- |
| `url` | Native Streamable HTTP over `http` or `https`. No credentials in the URL. |
| `command`, `args` | Native stdio. Use an absolute executable path or a command on the server's `PATH`. Arguments are passed without a shell. |
| `cwd` | Absolute paths only. Without it, the program starts in the server user's home directory. |
| `env` | Literal values via `/usr/bin/env`. `"NAME": "${NAME}"` inherits the server's variable. No command substitution or general variable expansion. |
| `timeout` | For stdio, `/usr/bin/timeout --signal=KILL` limits **process lifetime** in seconds. HTTP uses Roam's defaults. |
| `enabled` | Defaults to `true`. Disabled entries are not imported. |
| `exposure`, `toolExposure`, `description` | Ignored. Roam manages tool discovery. |
| `headers.Authorization` | Only the exact [mcp-trigger configuration](#mcp-trigger-authentication) below. Other headers, `auth` and `oauth` are rejected. |

> [!WARNING]
> Pi coding agent's timeout applies to a **request**. This plugin's stdio timeout starts when the **process** starts. A value of `120` kills even a healthy server after two minutes, including any calls in progress. Omit it for long-running servers that should stay alive.

Keep secrets out of literal `env` values, arguments and URLs. Roam stores the transport, and command-line arguments can also appear in process listings.

## mcp-trigger authentication

If you use [mcp-trigger](https://github.com/esanchma/mcp-trigger), the plugin can reuse its local authentication command without copying a token into Roam. For example:

```json
{
  "mcpServers": {
    "photocraft": {
      "url": "http://127.0.0.1:19797/mcp/photocraft",
      "headers": {
        "Authorization": "!~/.local/bin/mcp-trigger auth-header"
      }
    }
  }
}
```

The URL must be exactly `http://127.0.0.1:19797/mcp/<server-name>`, where `<server-name>` matches the entry key. The command above must be the only header value. Run mcp-trigger on the same host as Pi Roam.

The plugin registers a native `McpSignInSources` provider for that URL. When Roam requests a token, the provider runs the fixed executable without a shell, validates the `Bearer …` response and returns just the token. Roam constructs the HTTP header. The plugin neither persists the token nor logs command output.

This is deliberately **not** a general-purpose `!command` interpreter. A different command or destination is rejected rather than retried without authentication.

## How sync works

Every five seconds, the plugin compares the file with the servers it manages. The direction is always **Pi coding agent → Pi Roam**.

| Change | Result |
| --- | --- |
| Add an entry or re-enable it | A native server is created. Unchanged entries keep their identity across restarts. |
| Change a URL, command or other transport setting | The server is replaced. Review custom permissions on the new server. |
| Remove, disable or make an entry unsupported | Its managed server is removed. An empty `mcpServers` object removes all imports. |
| File missing, unreadable, invalid JSON or missing `mcpServers` | The last managed state is preserved while the plugin retries. |
| Delete an imported server in Roam | It comes back if still enabled in the file. Edits in Roam never update the file. |

Servers created separately in Roam are left alone, even if they have the same name or URL.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No servers appear | Run `pi-roam plugin list` and look for `esanchma.mcp-compat`. Check the **server user's** home directory and the `mcpServers` key. |
| One server is missing | Check `enabled`, unsupported headers and the server log for `mcp-compat:`. `pi-roam paths` shows the log location. |
| A command works in your terminal but not in Roam | The server may have a different `PATH` or working directory. Use an absolute `command` and `cwd`. |
| A server appears twice | Check for a separate entry in Roam's Settings or `~/.config/pi/mcp.json`. The plugin does not take ownership of existing servers. |
| mcp-trigger needs sign-in | Verify the endpoint path, executable permissions and local service. Don't paste the output of `auth-header` into logs or issues. |

### Update or uninstall

For the Git installation above:

```sh
pi-roam plugin update git:github.com/esanchma/pi-roam-mcp-compat
```

Removing the plugin **stops sync but does not delete native servers**. To keep the terminal configuration intact, remove the plugin first, then delete the imported servers in Global → Settings.

```sh
pi-roam plugin remove git:github.com/esanchma/pi-roam-mcp-compat
```

## Development

Use Node.js 26.15.1 or later. To work from a checkout instead of the Git installation:

```sh
git clone https://github.com/esanchma/pi-roam-mcp-compat.git
cd pi-roam-mcp-compat
npm install --ignore-scripts
npm run check
npm test
```

Tests exercise argument handling, credential validation and server creation/removal in an isolated Pi Roam instance with synthetic credentials. They do not need your MCP servers.

To load the checkout into your running Pi, run `pi-roam plugin install "$PWD"`. After editing the source, use **Apply** on the Plugins page.

Start with [config.ts](config.ts) for field mapping, [auth.ts](auth.ts) for token handling and [server.ts](server.ts) for the sync loop. [Report an issue](https://github.com/esanchma/pi-roam-mcp-compat/issues) with your Roam version and a **redacted** example if a server behaves differently between clients.
