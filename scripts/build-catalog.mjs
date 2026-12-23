// Regenerates src/catalog-data.ts from the public models.dev catalog.
// Usage: node scripts/build-catalog.mjs [path-or-url-to-api.json]
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_SOURCE = "https://models.dev/api.json";
const OUT_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "catalog-data.ts");

// First-party vendors (and their own coding/token plans) are authoritative when
// the same model id shows up on resellers with a smaller or larger limit.
const FIRST_PARTY_PRIORITY = [
	"openai",
	"anthropic",
	"google",
	"deepseek",
	"zai",
	"zhipuai",
	"moonshotai",
	"moonshotai-cn",
	"xiaomi",
	"minimax",
	"minimax-cn",
	"stepfun",
	"stepfun-ai",
	"sensenova",
	"alibaba",
	"alibaba-cn",
	"tencent-tokenhub",
	"tencent-token-plan",
	"tencent-token-plan-intl",
	"tencent-coding-plan",
	"volcengine",
	"volcengine-coding-plan",
	"xai",
	"mistral",
	"meta",
	"cohere",
	"perplexity",
	"nvidia",
	"groq",
	"cerebras",
	"sambanova",
	"arcee",
	"inception",
	"liquid",
	"poolside",
	"sakana",
	"sarvam",
	"upstage",
	"thinkingmachines",
	"longcat",
	"tenstorrent",
	"inflection",
	"ai21",
	"reka",
	"bytedance",
	"baidu",
	"huawei-maas",
	"kimi-code-plan-cn",
	"kimi-code-plan-global",
	"zai-coding-plan",
	"zhipuai-coding-plan",
	"xiaomi-token-plan-cn",
	"xiaomi-token-plan-sgp",
	"xiaomi-token-plan-ams",
	"minimax-coding-plan",
	"minimax-cn-coding-plan",
	"stepfun-step-plan",
	"stepfun-ai-step-plan",
	"alibaba-coding-plan-cn",
	"alibaba-coding-plan",
	"alibaba-token-plan-cn",
	"alibaba-token-plan",
	"google-vertex",
	"google-vertex-anthropic",
];

const priority = new Map(FIRST_PARTY_PRIORITY.map((id, index) => [id, index]));

// Router pseudo-models ("auto") mean different things per gateway; never use
// them as metadata fallbacks.
const NON_MODEL_IDS = new Set(["auto"]);

function canonicalId(rawId) {
	let id = String(rawId ?? "").trim().toLowerCase();
	// Drop leading vendor namespaces such as "hf:" or "cn:" and provider
	// prefixes such as "moonshotai/kimi-k3" or "accounts/fireworks/models/...".
	id = id.replace(/^[a-z]{2,8}:/, "");
	const slash = id.lastIndexOf("/");
	if (slash >= 0) id = id.slice(slash + 1);
	return id;
}

function flagsOf(model) {
	const reasoning = model.reasoning === true;
	const inputs = Array.isArray(model.modalities?.input) ? model.modalities.input : [];
	const vision = inputs.includes("image");
	return (reasoning ? 1 : 0) | (vision ? 2 : 0);
}

function pickEntry(candidates) {
	// Prefer the first-party vendor with the highest priority.
	const official = candidates.filter((entry) => priority.has(entry.provider));
	if (official.length > 0) {
		return official.reduce((best, entry) =>
			priority.get(entry.provider) < priority.get(best.provider) ? entry : best,
		);
	}
	// Otherwise take the most commonly reported limit pair; break ties toward
	// the larger context, then the larger output cap, then provider id.
	const counts = new Map();
	for (const entry of candidates) {
		const key = `${entry.contextWindow}/${entry.maxTokens}`;
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return [...candidates].sort((a, b) => {
		const countDiff =
			(counts.get(`${b.contextWindow}/${b.maxTokens}`) ?? 0) -
			(counts.get(`${a.contextWindow}/${a.maxTokens}`) ?? 0);
		if (countDiff) return countDiff;
		if (a.contextWindow !== b.contextWindow) return b.contextWindow - a.contextWindow;
		if (a.maxTokens !== b.maxTokens) return b.maxTokens - a.maxTokens;
		return a.provider.localeCompare(b.provider);
	})[0];
}

async function loadSource() {
	const input = process.argv[2];
	if (input) {
		if (/^https?:\/\//i.test(input)) {
			const response = await fetch(input, { headers: { accept: "application/json" } });
			if (!response.ok) throw new Error(`GET ${input} failed: ${response.status}`);
			return response.json();
		}
		return JSON.parse(await readFile(input, "utf8"));
	}
	const response = await fetch(DEFAULT_SOURCE, { headers: { accept: "application/json" } });
	if (!response.ok) throw new Error(`GET ${DEFAULT_SOURCE} failed: ${response.status}`);
	return response.json();
}

const payload = await loadSource();
if (!payload || typeof payload !== "object") throw new Error("unexpected catalog payload");

const byId = new Map();
let providerCount = 0;
let rawModelCount = 0;
for (const [providerId, provider] of Object.entries(payload)) {
	providerCount++;
	const models = provider && typeof provider.models === "object" && provider.models ? provider.models : {};
	for (const model of Object.values(models)) {
		rawModelCount++;
		if (!model || typeof model !== "object") continue;
		const id = canonicalId(model.id);
		const contextWindow = model.limit?.context;
		const maxTokens = model.limit?.output;
		if (!id || NON_MODEL_IDS.has(id)) continue;
		if (!(typeof contextWindow === "number" && contextWindow > 0)) continue;
		if (!(typeof maxTokens === "number" && maxTokens > 0)) continue;
		const entry = { provider: providerId, contextWindow, maxTokens, flags: flagsOf(model) };
		if (!byId.has(id)) byId.set(id, []);
		byId.get(id).push(entry);
	}
}

const chosen = new Map();
let officialPicked = 0;
for (const [id, candidates] of byId) {
	const entry = pickEntry(candidates);
	if (priority.has(entry.provider)) officialPicked++;
	chosen.set(id, [entry.contextWindow, entry.maxTokens, entry.flags]);
}

const fetchedAt = new Date().toISOString();
const header = `// Generated by scripts/build-catalog.mjs. Do not edit by hand.
// Source: ${DEFAULT_SOURCE}
// Fetched at: ${fetchedAt}
// Format: id -> [contextWindow, maxTokens, flags]; flags bit 0 = reasoning, bit 1 = accepts image input.

export const CATALOG_SOURCE = ${JSON.stringify(DEFAULT_SOURCE)};
export const CATALOG_FETCHED_AT = ${JSON.stringify(fetchedAt)};

export type CatalogEntry = readonly [contextWindow: number, maxTokens: number, flags: number];

export const MODEL_CATALOG: Record<string, CatalogEntry> = {
`;
const body = [...chosen.keys()]
	.sort()
	.map((id) => `\t${JSON.stringify(id)}: [${chosen.get(id).join(", ")}],`)
	.join("\n");
const content = `${header}${body}\n};\n`;
await writeFile(OUT_FILE, content, "utf8");

console.log(
	`catalog: ${chosen.size} unique models from ${providerCount} providers / ${rawModelCount} entries ` +
		`(first-party ${officialPicked}, consensus ${chosen.size - officialPicked}) -> ${OUT_FILE}`,
);
