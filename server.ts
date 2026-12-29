import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { arr, contribute, defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { keyedThingId, makeThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type McpSignInSource, McpSignInSources } from "@earendil-works/pi-roam/v1/server/mcp";
import { token } from "./auth.ts";
import { parse } from "./config.ts";
import { compat } from "./plugin.ts";

const messages = compat.messages({ en: { source: "mcp-trigger", signedOut: "mcp-trigger did not provide a token." } });
const ledger = compat.document("managed", {
	version: 1,
	schema: obj({ keys: arr(str()) }),
	initial: () => ({ keys: [] }),
	persist: true,
	checkpointWhen: () => true,
});

export default defineFacet((host) => {
	contribute(host, compat.id("sync"), (self) => {
		const things = self.get(Things, {});
		const managed = self.document(ledger);
		const sources = self.writable<readonly McpSignInSource[]>([]);
		const changes = self.writable(0);
		self.contribute(McpSignInSources, sources);
		const runtime = self.registry(ServerRuntime);
		const file = () => join(runtime.value.home, ".pi/agent/mcp.json");
		self.onLive(async (ctx) => {
			const workspace = await things.pi({}, ctx);
			const id = (key: string) => keyedThingId(workspace, { kind: "keyed", thingKind: McpServerKind.name, key });
			const save = async (keys: string[]) =>
				self.tx(async (tx) => {
					(await tx.draft(managed)).keys = keys;
				}, ctx);
			let previous = "";
			let lastError = "";
			while (!ctx.abortSignal?.aborted) {
				const problems: string[] = [];
				try {
					const { entries, rejected } = parse(await readFile(file(), "utf8"));
					if (rejected.length) problems.push(`Unsupported: ${rejected.join(", ")}`);
					const auth = entries.flatMap(({ input }) =>
						input.source && input.transport.kind === "http"
							? [{ source: input.source, url: input.transport.url }]
							: [],
					);
					const signature = JSON.stringify(auth);
					if (previous !== signature) {
						previous = signature;
						sources.set(
							auth.map(({ source, url }) => ({
								source,
								maker: compat.name,
								label: messages.message("source"),
								signedOut: messages.message("signedOut"),
								url: () => url,
								token: (context) => token(runtime.value.home, context.abortSignal),
								changes,
								gone: async () => {},
							})),
						);
						changes.set(changes.value + 1);
					}
					const wanted = new Set(entries.map((e) => e.key));
					for (const key of managed.value.keys) {
						if (wanted.has(key)) continue;
						const thing = id(key);
						if ((await things.nameOf({ thing }, ctx)) !== null) await things.remove({ thing }, ctx);
					}
					const keys = [...wanted].sort();
					// Record intent before making anything. A restart can retry a keyed make safely.
					if (keys.join() !== managed.value.keys.join()) await save(keys);
					for (const entry of entries) {
						try {
							if ((await things.nameOf({ thing: id(entry.key) }, ctx)) !== null) continue;
							await makeThing(
								things,
								McpServerKind,
								{ workspace, ...entry, by: { kind: "plugin", plugin: compat.name } },
								ctx,
							);
						} catch {
							problems.push(`Cannot create ${entry.name}`);
						}
					}
				} catch {
					problems.push("Cannot read or reconcile user mcp.json; retrying");
				}
				const error = problems.join("; ");
				if (error && error !== lastError && !ctx.abortSignal?.aborted) console.warn("mcp-compat:", error);
				lastError = error;
				await delay(5000, undefined, { signal: ctx.abortSignal }).catch(() => {});
			}
		});
	});
});
