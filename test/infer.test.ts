import assert from "node:assert/strict";
import { test } from "node:test";
import { inferContextWindow, inferReasoning, inferVision, toStoredModel } from "../src/infer.ts";

test("inferContextWindow uses size suffixes", () => {
	assert.equal(inferContextWindow("qwen2.5-72b-instruct-128k"), 131072);
	assert.equal(inferContextWindow("some-model-256k"), 262144);
	assert.equal(inferContextWindow("model-1m"), 1000000);
	assert.equal(inferContextWindow("model-200k"), 200000);
	assert.equal(inferContextWindow("model-8b"), 131072);
});

test("inferContextWindow falls back to model families and the default", () => {
	assert.equal(inferContextWindow("claude-sonnet-4"), 200000);
	assert.equal(inferContextWindow("gemini-2.5-pro"), 1048576);
	assert.equal(inferContextWindow("deepseek-chat"), 131072);
	assert.equal(inferContextWindow("gpt-4.1-mini"), 1047576);
	assert.equal(inferContextWindow("llama-3.3-70b"), 131072);
});

test("inferVision", () => {
	assert.equal(inferVision("gpt-4o"), true);
	assert.equal(inferVision("claude-3-5-sonnet"), true);
	assert.equal(inferVision("gemini-2.5-flash"), true);
	assert.equal(inferVision("qwen2.5-vl-72b"), true);
	assert.equal(inferVision("llava-1.6"), true);
	assert.equal(inferVision("deepseek-chat"), false);
	assert.equal(inferVision("text-davinci-003"), false);
});

test("inferReasoning", () => {
	assert.equal(inferReasoning("o3-mini"), true);
	assert.equal(inferReasoning("deepseek-r1"), true);
	assert.equal(inferReasoning("gpt-5"), true);
	assert.equal(inferReasoning("gpt-5-chat"), false);
	assert.equal(inferReasoning("qwen3-32b-thinking"), true);
	assert.equal(inferReasoning("gpt-4o"), false);
});

test("toStoredModel prefers discovered metadata and applies defaults", () => {
	const discovered = toStoredModel({
		id: "m1",
		contextWindow: 64000,
		maxTokens: 4096,
		vision: false,
		reasoning: true,
	});
	assert.equal(discovered.contextWindow, 64000);
	assert.equal(discovered.maxTokens, 4096);
	assert.deepEqual(discovered.input, ["text"]);
	assert.equal(discovered.reasoning, true);
	assert.deepEqual(discovered.cost, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

	const inferred = toStoredModel({ id: "gemini-2.5-pro" });
	assert.equal(inferred.contextWindow, 1048576);
	assert.equal(inferred.maxTokens, 65536);
	assert.equal(inferred.reasoning, true);
	assert.deepEqual(inferred.input, ["text", "image"]);

	const plain = toStoredModel({ id: "gpt-4o" });
	assert.equal(plain.contextWindow, 128000);
	assert.equal(plain.maxTokens, 16384);
	assert.equal(plain.reasoning, false);
	assert.deepEqual(plain.input, ["text", "image"]);

	const reasoning = toStoredModel({ id: "o4-mini" });
	assert.equal(reasoning.contextWindow, 200000);
	assert.equal(reasoning.maxTokens, 100000);
	assert.equal(reasoning.reasoning, true);
	assert.deepEqual(reasoning.input, ["text", "image"]);
});

test("toStoredModel uses the bundled market catalog for current models", () => {
	const deepseek = toStoredModel({ id: "deepseek-v4-flash" });
	assert.equal(deepseek.contextWindow, 1048576);
	assert.equal(deepseek.maxTokens, 393216);
	assert.equal(deepseek.reasoning, true);
	assert.deepEqual(deepseek.input, ["text", "image"]);

	const glm = toStoredModel({ id: "glm-5.3" });
	assert.equal(glm.contextWindow, 1000000);
	assert.equal(glm.maxTokens, 131072);
	assert.equal(glm.reasoning, true);

	const kimi = toStoredModel({ id: "kimi-k3.1-pro" });
	assert.equal(kimi.contextWindow, 1048576);
	assert.equal(kimi.maxTokens, 1048576);
	assert.equal(kimi.reasoning, true);

	const mimo = toStoredModel({ id: "mimo-v2.6-pro" });
	assert.equal(mimo.contextWindow, 1048576);
	assert.equal(mimo.maxTokens, 131072);

	const claude = toStoredModel({ id: "claude-opus-5-5" });
	assert.equal(claude.contextWindow, 1000000);
	assert.equal(claude.maxTokens, 128000);
	assert.equal(claude.reasoning, true);

	const gpt = toStoredModel({ id: "gpt-6.3-astra" });
	assert.equal(gpt.contextWindow, 1050000);
	assert.equal(gpt.maxTokens, 128000);

	const gemini = toStoredModel({ id: "gemini-4-argon" });
	assert.equal(gemini.contextWindow, 1048576);
	assert.equal(gemini.maxTokens, 32768);
});

test("API-reported metadata wins over the bundled catalog, including explicit false", () => {
	const gateway = toStoredModel({
		id: "gpt-5.6-luna",
		contextWindow: 400000,
		maxTokens: 32000,
		vision: false,
		reasoning: false,
	});
	assert.equal(gateway.contextWindow, 400000);
	assert.equal(gateway.maxTokens, 32000);
	assert.equal(gateway.reasoning, false);
	assert.deepEqual(gateway.input, ["text"]);

	const partial = toStoredModel({ id: "gpt-5.6-luna", contextWindow: 400000 });
	assert.equal(partial.contextWindow, 400000);
	assert.equal(partial.maxTokens, 128000);
	assert.equal(partial.reasoning, true);
});

test("name rules still cover aliases missing from the catalog", () => {
	const alias = toStoredModel({ id: "kimi-k3-1" });
	assert.equal(alias.contextWindow, 1048576);
	assert.equal(alias.reasoning, true);

	const snapshot = toStoredModel({ id: "claude-opus-4-6-20260205" });
	assert.equal(snapshot.contextWindow, 1000000);
	assert.equal(snapshot.maxTokens, 128000);

	const direct = toStoredModel({ id: "my-private-model" });
	assert.equal(direct.contextWindow, 131072);
	assert.equal(direct.maxTokens, 8192);
	assert.equal(direct.reasoning, false);
});