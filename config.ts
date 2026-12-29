import { createHash } from "node:crypto";
import type { McpServerInput } from "@earendil-works/pi-roam/v1/mcp";

export type Entry = { name: string; input: McpServerInput; key: string };
const prefix = "esanchma.mcp-compat.";
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const literal = (v: unknown): v is string => typeof v === "string" && !v.includes("\0") && !v.includes("${");

function convert(name: string, raw: Record<string, unknown>): McpServerInput | undefined {
	if (["auth", "oauth", "shared", "runOn"].some((k) => k in raw)) return;
	if ("url" in raw) {
		const { url, headers } = raw;
		if ("command" in raw || !literal(url) || !/^https?:\/\/\S+$/.test(url) || !URL.canParse(url)) return;
		const parsed = new URL(url);
		if (parsed.username || parsed.password || ![undefined, "http", "streamable-http"].includes(raw.type as string))
			return;
		const transport = { kind: "http", url } as const;
		if (headers === undefined) return { transport };
		// Never evaluate shell commands from headers, or follow a configured token to a different address.
		if (
			!object(headers) ||
			Object.keys(headers).length !== 1 ||
			headers.Authorization !== "!~/.local/bin/mcp-trigger auth-header" ||
			url !== `http://127.0.0.1:19797/mcp/${name}`
		)
			return;
		return { transport, source: prefix + name };
	}
	const { command, args = [] } = raw;
	if (
		!literal(command) ||
		!command ||
		!Array.isArray(args) ||
		!args.every(literal) ||
		"headers" in raw ||
		(raw.type !== undefined && raw.type !== "stdio")
	)
		return;
	const folder = raw.cwd;
	if (folder !== undefined && (!literal(folder) || !folder.startsWith("/"))) return;
	let executable = command;
	let argv: string[] = [...args];
	if (raw.env !== undefined) {
		if (!object(raw.env) || executable.startsWith("-") || executable.includes("=")) return;
		const vars: string[] = [];
		for (const [k, v] of Object.entries(raw.env)) {
			if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) return;
			if (v === `\${${k}}`) continue;
			if (!literal(v) || v.startsWith("!")) return;
			vars.push(`${k}=${v}`);
		}
		argv = ["--", ...vars, executable, ...argv];
		executable = "/usr/bin/env";
	}
	if (raw.timeout !== undefined) {
		if (typeof raw.timeout !== "number" || !Number.isFinite(raw.timeout) || raw.timeout <= 0) return;
		argv = ["--signal=KILL", "--", `${raw.timeout}s`, executable, ...argv];
		executable = "/usr/bin/timeout";
	}
	return { transport: { kind: "stdio", command: executable, args: argv, ...(folder ? { folder } : {}) } };
}

export function parse(text: string) {
	const root: unknown = JSON.parse(text);
	if (!object(root) || !object(root.mcpServers)) throw new Error("Expected mcpServers");
	const entries: Entry[] = [];
	const rejected: string[] = [];
	for (const [name, raw] of Object.entries(root.mcpServers)) {
		if (!/^[a-zA-Z0-9_-]{1,100}$/.test(name)) {
			rejected.push("<invalid name>");
			continue;
		}
		if (object(raw) && raw.enabled === false) continue;
		const input = object(raw) && (raw.enabled === undefined || raw.enabled === true) ? convert(name, raw) : undefined;
		if (!input) {
			rejected.push(name);
			continue;
		}
		// A changed transport gets a fresh identity, not an old server's sign-in.
		const key =
			prefix +
			createHash("sha256")
				.update(JSON.stringify([name, input]))
				.digest("hex");
		entries.push({ name, input, key });
	}
	return { entries, rejected };
}
