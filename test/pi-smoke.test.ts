import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "node_modules", "@earendil-works", "pi-coding-agent", "dist", "bundle", "cli.js");
const hasPiCli = existsSync(cli);

test(
	"real pi CLI loads the extension and lists its registered models",
	{ skip: hasPiCli ? false : "pi CLI is not installed (run npm install)", timeout: 60000 },
	() => {
		const agentDir = mkdtempSync(join(tmpdir(), "pi-hub-smoke-"));
		try {
			const hub = {
				version: 1,
				providers: [
					{
						id: "smoke",
						name: "Smoke Site",
						baseUrl: "http://127.0.0.1:9/v1",
						apiKey: "test-key",
						api: "openai-completions",
						filter: "",
						models: [
							{
								id: "smoke-model-a",
								name: "Smoke A",
								reasoning: true,
								input: ["text", "image"],
								cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
								contextWindow: 1000000,
								maxTokens: 384000,
							},
							{
								id: "smoke-model-b",
								name: "Smoke B",
								reasoning: false,
								input: ["text"],
								cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
								contextWindow: 131072,
								maxTokens: 8192,
							},
						],
						createdAt: "2026-12-23T00:00:00.000Z",
						updatedAt: "2026-12-23T00:00:00.000Z",
					},
				],
			};
			writeFileSync(join(agentDir, "provider-hub.json"), JSON.stringify(hub), "utf8");

			const result = spawnSync(
				process.execPath,
				[
					cli,
					"--agent-dir",
					agentDir,
					"--no-extensions",
					"--no-skills",
					"--no-prompt-templates",
					"--no-context-files",
					"--offline",
					"-e",
					join(root, "index.ts"),
					"--list-models",
					"smoke",
				],
				{
					encoding: "utf8",
					timeout: 45000,
					env: { ...process.env, PI_OFFLINE: "1" },
				},
			);

			assert.equal(result.error, undefined, result.error?.message ?? "spawn failed");
			assert.equal(result.status, 0, `pi exited ${result.status}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`);
			const output = result.stdout.replace(/\s+/g, " ");
			assert.match(output, /smoke\s+smoke-model-a\s+1M\s+384K\s+yes\s+yes/, output);
			assert.match(output, /smoke\s+smoke-model-b\s+131\.1K\s+8\.2K\s+no\s+no/, output);
		} finally {
			rmSync(agentDir, { recursive: true, force: true });
		}
	},
);
