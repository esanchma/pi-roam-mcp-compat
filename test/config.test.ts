import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bearer, token } from "../auth.ts";
import { parse } from "../config.ts";

const read = (sample: unknown) => parse(JSON.stringify({ mcpServers: { sample } }));
const trigger = {
	url: "http://127.0.0.1:19797/mcp/sample",
	headers: { Authorization: "!~/.local/bin/mcp-trigger auth-header" },
};

test("only the exact local endpoint and known provider can receive a bearer", () => {
	assert.equal(read(trigger).entries[0]?.input.source, "esanchma.mcp-compat.sample");
	for (const entry of [
		{ ...trigger, url: "https://example.org/mcp/sample" },
		{ ...trigger, url: `${trigger.url}/../other` },
		{ ...trigger, headers: { Authorization: "!some-command" } },
		{ ...trigger, headers: { Authorization: "Bearer static" } },
		{ ...trigger, headers: { ...trigger.headers, Other: "extra" } },
		{ url: "http://user:pw@example.org" },
	])
		assert.deepEqual(read(entry), { entries: [], rejected: ["sample"] });
});

test("ignore exposure, honor enabled and change identity only for changed inputs", () => {
	const server = { url: "https://example.org/mcp" };
	assert.deepEqual(read(server), read({ ...server, exposure: "direct" }));
	assert.deepEqual(read({ ...server, enabled: false }), { entries: [], rejected: [] });
	assert.notEqual(read(server).entries[0].key, read(trigger).entries[0].key);
	assert.throws(() => parse("{"));
	assert.throws(() => parse("{}"));
});

test("stdio passes literal argv through timeout and env without shell expansion", () => {
	const args = ["-e", "process.stdout.write(process.env.VALUE + process.argv[1])", "; echo hello"];
	const t = read({ command: process.execPath, args, env: { VALUE: "a b" }, timeout: 120 }).entries[0].input.transport;
	assert.equal(t.kind, "stdio");
	assert.equal(t.command, "/usr/bin/timeout");
	assert.deepEqual(t.args.slice(0, 4), ["--signal=KILL", "--", "120s", "/usr/bin/env"]);
	assert.equal(execFileSync(t.command, t.args, { encoding: "utf8" }), "a b; echo hello");
	assert.equal(read({ command: "fake", env: { KEY: "!cmd" } }).entries.length, 0);
});

test("auth-header runs without a shell and is read anew, failures yield no credential", async (t) => {
	const home = await mkdtemp(join(tmpdir(), "compat-"));
	t.after(() => rm(home, { recursive: true, force: true }));
	const dir = join(home, ".local/bin");
	await mkdir(dir, { recursive: true });
	const script = join(dir, "mcp-trigger");
	assert.equal(await token(home), undefined);
	for (const value of ["one", "two"]) {
		await writeFile(script, `#!/bin/sh\n[ "$1" = auth-header ] && echo Bearer ${value}\n`, { mode: 0o700 });
		assert.equal(await token(home), value);
	}
	await writeFile(script, "#!/bin/sh\necho Bearer bad; exit 1\n");
	assert.equal(await token(home), undefined);
	assert.equal(bearer("Bearer token\nOther: value"), undefined);
});
