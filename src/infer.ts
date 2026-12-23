import { lookupModelCatalog } from "./catalog.ts";
import type { RawModel } from "./discovery.ts";
import type { StoredModel } from "./store.ts";

const DEFAULT_CONTEXT = 131072;
const DEFAULT_MAX_TOKENS = 8192;
const REASONING_MAX_TOKENS = 16384;

/** Common context sizes keyed by the numeric part of a 64k/128k/200k suffix. */
const SUFFIX_CONTEXT: Record<number, number> = {
	8: 8192,
	16: 16384,
	32: 32768,
	64: 65536,
	128: 131072,
	200: 200000,
	256: 262144,
	512: 524288,
	1000: 1000000,
	1024: 1048576,
};

/**
 * Last-resort guesses for ids the bundled catalog does not know (private
 * aliases, brand-new snapshots). The catalog is consulted first; keep this
 * table small and version-aware.
 */
const FAMILY_CONTEXT: Array<[RegExp, number]> = [
	[/claude-(?:fable|mythos)|claude-(?:opus|sonnet)-4[.-][6-9]|claude-(?:opus|sonnet)-[5-9]|claude-haiku-[5-9]/i, 1_000_000],
	[/claude/i, 200_000],
	[/gemini/i, 1_048_576],
	[/glm-(?:5\.[2-9]|[6-9])/i, 1_000_000],
	[/deepseek-(?:v[4-9]|flash|pro)/i, 1_000_000],
	[/kimi-k(?:3|[4-9])/i, 1_048_576],
	[/mimo-v2\.[5-9]/i, 1_048_576],
	[/minimax-m(?:3|4)/i, 1_000_000],
	[/gpt-4\.1/i, 1_047_576],
	[/gpt-5\.[4-9]-(?:mini|nano)/i, 400_000],
	[/gpt-5\.[4-9]|gpt-6/i, 1_050_000],
	[/gpt-[56]/i, 400_000],
	[/o[1-4]/i, 200_000],
	[/deepseek/i, 131_072],
	[/qwen/i, 131_072],
];

const VISION_RE = /(^|[-_/])(vision|vl|omni|pixtral|llava|image)([-_/]|$)/i;
const VISION_FAMILY_RE =
	/claude|gpt-4o|gpt-4\.1|gpt-[5-9]|gemini|glm-5\.[3-9]-flash|kimi-k3|mimo-v2\.[5-9]|minimax-m[3-9]/i;
const REASONING_RE =
	/(^|[-_/])(o1|o3|o4|r1|reasoning|reasoner|thinking|think|qwq)([-_/]|$)/i;
const REASONING_FAMILY_RE =
	/deepseek-(?:r1|v[4-9])|gpt-[5-9](?!-chat)|gemini-(?:2\.5|[3-9])|glm-[56]|kimi-k[3-9]|mimo-v2\.[5-9]|minimax-m[34]|step-5|claude-(?:fable|(?:opus|sonnet)-4[.-][6-9]|(?:opus|sonnet)-[5-9]|haiku-[5-9])/i;

export function inferContextWindow(id: string): number {
	const suffix = /(?:^|[-_/.])(\d{1,4})(k|m)(?:[-_/.]|$)/i.exec(id);
	if (suffix) {
		const amount = Number(suffix[1]);
		const unit = suffix[2]!.toLowerCase();
		if (unit === "m") return amount * 1_000_000;
		const known = SUFFIX_CONTEXT[amount];
		if (known) return known;
		if (amount >= 8) return amount * 1000;
	}
	for (const [pattern, size] of FAMILY_CONTEXT) {
		if (pattern.test(id)) return size;
	}
	return DEFAULT_CONTEXT;
}

export function inferVision(id: string): boolean {
	return VISION_RE.test(id) || VISION_FAMILY_RE.test(id);
}

export function inferReasoning(id: string): boolean {
	return REASONING_RE.test(id) || REASONING_FAMILY_RE.test(id);
}

/**
 * Convert a discovered model into the stored/registered form. Precedence:
 * value reported by the provider API → bundled market catalog → name-based
 * guess → conservative default.
 */
export function toStoredModel(raw: RawModel): StoredModel {
	const known = lookupModelCatalog(raw.id);
	const reasoning = raw.reasoning ?? known?.reasoning ?? inferReasoning(raw.id);
	const vision = raw.vision ?? known?.vision ?? inferVision(raw.id);
	return {
		id: raw.id,
		name: raw.name?.trim() || raw.id,
		reasoning,
		input: vision ? ["text", "image"] : ["text"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: raw.contextWindow ?? known?.contextWindow ?? inferContextWindow(raw.id),
		maxTokens: raw.maxTokens ?? known?.maxTokens ?? (reasoning ? REASONING_MAX_TOKENS : DEFAULT_MAX_TOKENS),
	};
}
