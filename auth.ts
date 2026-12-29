import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

export function bearer(stdout: string) {
	return /^Bearer ([a-zA-Z0-9._~+/-]+=*)$/i.exec(stdout.trim())?.[1];
}

export async function token(home: string, signal?: AbortSignal) {
	try {
		const { stdout } = await promisify(execFile)(join(home, ".local/bin/mcp-trigger"), ["auth-header"], {
			signal,
			timeout: 5000,
			maxBuffer: 8192,
			killSignal: "SIGKILL",
			encoding: "utf8",
		});
		return bearer(stdout);
	} catch {
		// execFile errors can contain stdout and stderr. Never forward them.
		return undefined;
	}
}
