import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG_FETCHED_AT, CATALOG_SOURCE, catalogSize, lookupModelCatalog } from "../src/catalog.ts";

test("catalog is a substantial snapshot of models.dev", () => {
	assert.equal(CATALOG_SOURCE, "https://models.dev/api.json");
	assert.ok(!Number.isNaN(Date.parse(CATALOG_FETCHED_AT)));
	assert.ok(catalogSize() >= 2500, `expected a broad catalog, got ${catalogSize()}`);
});

test("lookupModelCatalog resolves current models to their native metadata", () => {
	assert.deepEqual(lookupModelCatalog("deepseek-v4.1-flash"), {
		contextWindow: 1000000,
		maxTokens: 384000,
		reasoning: true,
		vision: true,
	});
	assert.deepEqual(lookupModelCatalog("glm-5.4"), {
		contextWindow: 1000000,
		maxTokens: 131072,
		reasoning: true,
		vision: true,
	});
	assert.deepEqual(lookupModelCatalog("mimo-v2.6-pro"), {
		contextWindow: 1048576,
		maxTokens: 131072,
		reasoning: true,
		vision: true,
	});
	assert.deepEqual(lookupModelCatalog("minimax-m3.1-flash"), {
		contextWindow: 1000000,
		maxTokens: 524288,
		reasoning: true,
		vision: true,
	});
	assert.deepEqual(lookupModelCatalog("gpt-6.3-astra"), {
		contextWindow: 1050000,
		maxTokens: 128000,
		reasoning: true,
		vision: true,
	});
	assert.deepEqual(lookupModelCatalog("claude-opus-5-6"), {
		contextWindow: 1000000,
		maxTokens: 128000,
		reasoning: true,
		vision: true,
	});
});

test("lookupModelCatalog tolerates gateway prefixes, snapshots and separator changes", () => {
	assert.equal(lookupModelCatalog("cn:deepseek-v4-flash")?.contextWindow, 1048576);
	assert.equal(lookupModelCatalog("models/gemini-3.5-flash")?.maxTokens, 65536);
	assert.equal(lookupModelCatalog("moonshotai/kimi-k3")?.maxTokens, 1048576);
	assert.equal(lookupModelCatalog("claude-opus-4-6-20260205")?.contextWindow, 1000000);
	assert.equal(lookupModelCatalog("hy4flash")?.contextWindow, 1048576);
	assert.equal(lookupModelCatalog("Gemini-3.8-Flash")?.contextWindow, 1048576);
});

test("lookupModelCatalog does not guess for unknown or router pseudo models", () => {
	assert.equal(lookupModelCatalog("cn:auto"), undefined);
	assert.equal(lookupModelCatalog("my-private-model"), undefined);
	assert.equal(lookupModelCatalog(""), undefined);
});
