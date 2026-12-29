# MCP compatibility

A server plugin for Pi Roam 1.12 on Linux. It reads **only** the server user's
`~/.pi/agent/mcp.json` and creates native MCP servers in **Global**. No config
symlink, proxy or change to Pi coding agent is required.

## Before enabling

Treat the file as trusted executable code. Anyone who can edit it can configure
programs to run as the Pi server user. Imported tools may be available to other
people and agents with access to Global. Review the file and Global permissions
first. Do not put secrets in `args`, `url` or literal `env`: these become part of
the stored transport and may be visible in Settings and process arguments.
Run the plugin on the same machine as the commands and mcp-trigger.

## Local development and installation

Use Node.js 26.15.1 or later and Pi Roam 1.12.0. From this checkout:

```sh
npm install --ignore-scripts
npm run check
npm test
# Only on the Pi where you want these servers:
pi-roam plugin install "$PWD"
```

Apply the plugin on the Plugins page if prompted. Check Global → Settings
for the imported servers. The tests use a throwaway Pi and synthetic credentials.

## Mapping

- `mcpServers` is required. `enabled: false` skips a server. `exposure`,
  `toolExposure` and `description` are ignored; Roam controls discovery and Code Mode.
- HTTP accepts ordinary `http` and `https` URLs. The only supported header is
  `"Authorization": "!~/.local/bin/mcp-trigger auth-header"` on the exact URL
  `http://127.0.0.1:19797/mcp/<server-name>`. A native `McpSignInSources` provider
  executes the fixed binary without a shell and returns the token without the Bearer
  prefix. It does not store the token or forward command diagnostics. Other headers,
  `auth` and `oauth` settings are rejected, not silently stripped.
- stdio supports `command`, `args`, absolute `cwd`, literal `env` via `/usr/bin/env`
  and `"NAME": "${NAME}"` by inheritance. Use absolute paths or commands on PATH;
  no shell, tilde or general variable expansion. `timeout` wraps stdio with
  `/usr/bin/timeout --signal=KILL`: **total process lifetime in seconds**, not
  per-request inactivity. Even healthy processes expire. HTTP uses Roam's defaults.

## Lifecycle

Every five seconds the plugin checks the file and reconciles its own keyed servers.
Unreadable files, invalid JSON and missing `mcpServers` preserve the last state.
A valid map is authoritative: disabled, removed or unsupported entries lose their
managed server. Changing a transport replaces the server, including its identity
and any custom permissions. Keep configuration changes in the source file:
manual edits in Roam are not synced back and manual deletion triggers recreation.
Unrelated servers are not modified; a separately configured copy may appear twice.

Disabling or uninstalling the plugin stops reconciliation, **not** persistent
native servers. To remove the imports, disable the plugin and remove those servers
in Settings, or first disable their entries in the source and wait for reconciliation.
