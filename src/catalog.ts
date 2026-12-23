import { CATALOG_FETCHED_AT, CATALOG_SOURCE, MODEL_CATALOG } from "./catalog-data.ts";

export { CATALOG_FETCHED_AT, CATALOG_SOURCE };

/** Metadata for a model id known to the bundled market catalog. */
export interface KnownModelMeta {
	readonly contextWindow: number;
	readonly maxTokens: number;
	readonly reasoning: boolean;
	readonly vision: boolean;
}

const exact = new Map<string, KnownModelMeta>();
const loose = new Map<string, KnownModelMeta | null>();

function decode(entry: readonly [number, number, number]): KnownModelMeta {
	return {
		contextWindow: entry[0],
		maxTokens: entry[1],
		reasoning: (entry[2] & 1) !== 0,
		vision: (entry[2] & 2) !== 0,
	};
}

function looseKey(id: string): string {
	return id.replace(/[^a-z0-9]+/g, "");
}

function addLoose(key: string, meta: KnownModelMeta): void {
	if (key.length < 3) return;
	const existing = loose.get(key);
	if (existing === undefined) {
		loose.set(key, meta);
		return;
	}
	if (existing === null) return;
	if (
		existing.contextWindow !== meta.contextWindow ||
		existing.maxTokens !== meta.maxTokens ||
		existing.reasoning !== meta.reasoning ||
		existing.vision !== meta.vision
	) {
		loose.set(key, null);
	}
}

for (const [id, entry] of Object.entries(MODEL_CATALOG)) {
	const meta = decode(entry);
	exact.set(id, meta);
	addLoose(looseKey(id), meta);
}

/** Snapshot suffixes such as "-20260205", "-0731" or "-2024-11-20". */
const SNAPSHOT_SUFFIX = /[-_](?:(?:19|20)\d{2}-?\d{2}-?\d{2}|\d{4})$/;

function candidateIds(id: string): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	const add = (value: string) => {
		const normalized = value.trim().toLowerCase();
		if (!normalized || seen.has(normalized)) return;
		seen.add(normalized);
		out.push(normalized);
	};

	add(id);
	add(id.replace(/^models\//, ""));
	for (let index = 0; index < out.length && out.length < 24; index++) {
		const value = out[index]!;
		const slash = value.lastIndexOf("/");
		if (slash >= 0) add(value.slice(slash + 1));
		if (/^[a-z]{2,6}:/.test(value)) add(value.slice(value.indexOf(":") + 1));
		if (SNAPSHOT_SUFFIX.test(value)) add(value.replace(SNAPSHOT_SUFFIX, ""));
	}
	return out;
}

/**
 * Look up model metadata by id. Exact ids win; otherwise tolerate gateway
 * prefixes (cn:), vendor prefixes (vendor/model), snapshot dates and separator
 * differences (hy4flash vs hy4-flash).
 */
export function lookupModelCatalog(id: string): KnownModelMeta | undefined {
	const trimmed = id.trim();
	if (!trimmed) return undefined;
	for (const candidate of candidateIds(trimmed)) {
		const hit = exact.get(candidate);
		if (hit) return hit;
		const fuzzy = loose.get(looseKey(candidate));
		if (fuzzy) return fuzzy;
	}
	return undefined;
}

export function catalogSize(): number {
	return exact.size;
}
