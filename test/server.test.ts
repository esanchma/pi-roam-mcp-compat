import { strict as assert } from "node:assert";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { keyedThingId, Things } from "@earendil-works/pi-roam/v1/server";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { parse } from "../config.ts";

test("native servers in an isolated Pi: add, sync and disable", { timeout: 45000 }, async () => {
	const pi = await testServer({ plugins: [process.cwd()] }, context);
	try {
		const dir = join(pi.home, ".pi/agent");
		await mkdir(dir, { recursive: true });
		const file = join(dir, "mcp.json");
		const text = JSON.stringify({
			mcpServers: {
				fixture: { command: "/usr/bin/true", env: { FLAG: "1" }, timeout: 120 },
				sample: {
					url: "http://127.0.0.1:19797/mcp/sample",
					headers: { Authorization: "!~/.local/bin/mcp-trigger auth-header" },
				},
			},
		});
		const entries = parse(text).entries;
		await writeFile(file, text);
		const names = () =>
			pi.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const workspace = await things.pi({}, ctx);
				return Promise.all(
					entries.map(({ key }) =>
						things.nameOf(
							{
								thing: keyedThingId(workspace, {
									kind: "keyed",
									thingKind: McpServerKind.name,
									key,
								}),
							},
							ctx,
						),
					),
				);
			}, context);
		const wait = async (target: Array<string | null>) => {
			for (let i = 0; i < 60; i++) {
				if (JSON.stringify(await names()) === JSON.stringify(target)) return;
				await delay(250);
			}
			assert.deepEqual(pi.errors, []);
			assert.deepEqual(await names(), target);
		};
		await wait(["fixture", "sample"]);
		await writeFile(file, JSON.stringify({ mcpServers: { sample: { enabled: false } } }));
		await wait([null, null]);
		assert.deepEqual(pi.errors, []);
	} finally {
		await pi.close(context);
	}
});
