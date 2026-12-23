import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { ModelPicker, type ModelPickerChoice } from "../src/picker.ts";

const DOWN = "\x1b[B";
const ENTER = "\r";
const ESC = "\x1b";
const BACKSPACE = "\x7f";
const CTRL_U = "\x15";
const PAGE_UP = "\x1b[5~";
const PAGE_DOWN = "\x1b[6~";
const HOME = "\x1b[H";
const END = "\x1b[F";

const MODELS = [
	{ id: "claude-opus-5" },
	{ id: "claude-sonnet-5" },
	{ id: "deepseek-v4-flash" },
	{ id: "gemini-4-argon" },
	{ id: "gpt-6.3-astra" },
	{ id: "kimi-k3" },
	{ id: "mimo-v2.6-pro" },
];

function setup(options: Partial<ConstructorParameters<typeof ModelPicker>[0]> = {}) {
	const done: Array<ModelPickerChoice | null> = [];
	let changes = 0;
	const picker = new ModelPicker({
		title: "勾选要添加的模型",
		models: MODELS,
		onChange: () => {
			changes++;
		},
		onDone: (choice) => {
			done.push(choice);
		},
		...options,
	});
	const press = (...keys: string[]) => {
		for (const key of keys) picker.handleInput(key);
	};
	const text = (width = 100) => picker.render(width).join("\n");
	return { picker, done, press, text, changes: () => changes };
}

test("picker starts empty, moves with arrows and toggles the current model", () => {
	const t = setup();
	const first = t.text();
	assert.match(first, /已选 0\/7/);
	assert.match(first, /❯ \[ \] claude-opus-5/);
	assert.equal(t.done.length, 0);

	t.press(DOWN, " ");
	const second = t.text();
	assert.match(second, /已选 1\/7/);
	assert.match(second, /❯ \[x\] claude-sonnet-5/);
	assert.match(second, / {2}\[ \] claude-opus-5/);
	assert.ok(t.changes() >= 2);

	t.press(" ");
	assert.match(t.text(), /已选 0\/7/);
});

test("a toggles every visible model and Enter requires at least one checked", () => {
	const t = setup();
	t.press(ENTER);
	assert.equal(t.done.length, 0);
	assert.match(t.text(), /还没有勾选模型/);

	t.press("a");
	assert.match(t.text(), /已选 7\/7/);
	t.press("a");
	assert.match(t.text(), /已选 0\/7/);

	t.press(DOWN, DOWN, " ", ENTER);
	assert.equal(t.done.length, 1);
	assert.deepEqual(
		t.done[0]?.selected.map((model) => model.id),
		["deepseek-v4-flash"],
	);
});

test("search filters visible models, keeps hidden checks, and returns checked ids in source order", () => {
	const t = setup();
	t.press("/", ..."claude", ENTER);
	let render = t.text();
	assert.match(render, /筛选：claude（匹配 2\/7/);
	assert.match(render, /claude-opus-5/);
	assert.doesNotMatch(render, /gpt-6\.3-astra/);

	t.press(" ");
	assert.match(t.text(), /已选 1\/7/);
	t.press("a");
	assert.match(t.text(), /已选 2\/7/);

	// Switch the query to gpt; the two checked claude models stay selected while hidden.
	t.press("/", CTRL_U, ..."gpt", ENTER);
	render = t.text();
	assert.match(render, /筛选：gpt（匹配 1\/7/);
	assert.match(render, /gpt-6\.3-astra/);
	assert.match(render, /已选 2\/7/);

	t.press(ENTER);
	assert.equal(t.done.length, 1);
	assert.deepEqual(
		t.done[0]?.selected.map((model) => model.id),
		["claude-opus-5", "claude-sonnet-5"],
	);
	assert.equal(t.done[0]?.expression, "gpt");
});

test("search mode supports backspace, Esc, Kitty input and does not confirm on Enter", () => {
	const t = setup();
	t.press("/", "g", "p", "t", "x");
	assert.match(t.text(), /筛选：gptx▏/);
	t.press(BACKSPACE);
	assert.match(t.text(), /筛选：gpt▏/);
	t.press(ESC);
	assert.equal(t.done.length, 0);
	assert.match(t.text(), /筛选：gpt（匹配 1\/7/);

	// Kitty protocol CSI-u for "a".
	t.press("/", "\x1b[97u");
	assert.match(t.text(), /筛选：gpta▏/);
	t.press(ENTER);
	assert.equal(t.done.length, 0);
	assert.match(t.text(), /没有匹配的模型/);
});

test("negative keywords exclude models and Esc cancels the whole picker", () => {
	const t = setup({ selectedIds: ["kimi-k3", "claude-opus-5", "removed-model"] });
	assert.match(t.text(), /已选 2\/7/);
	t.press("/", ..."-claude", ENTER);
	const render = t.text();
	assert.match(render, /匹配 5\/7/);
	assert.doesNotMatch(render, /claude-opus-5/);
	assert.doesNotMatch(render, /claude-sonnet-5/);

	t.press(ESC);
	assert.deepEqual(t.done, [null]);
});

test("page and home/end keys scroll a windowed list", () => {
	const models = Array.from({ length: 10 }, (_, index) => ({ id: `model-${index}` }));
	const t = setup({ models, maxVisible: 3 });
	let render = t.text();
	assert.match(render, /❯ \[ \] model-0\n/);
	assert.match(render, /显示第 1-3 个，共 10 个匹配/);
	assert.doesNotMatch(render, /model-3/);

	t.press(END);
	render = t.text();
	assert.match(render, /❯ \[ \] model-9/);
	assert.match(render, /显示第 8-10 个，共 10 个匹配/);
	assert.doesNotMatch(render, /model-6/);

	t.press(PAGE_UP);
	render = t.text();
	assert.match(render, /❯ \[ \] model-6/);
	assert.match(render, /显示第 7-9 个，共 10 个匹配/);

	t.press(HOME);
	assert.match(t.text(), /❯ \[ \] model-0/);
	t.press(PAGE_DOWN);
	assert.match(t.text(), /❯ \[ \] model-3/);
	assert.match(t.text(), /显示第 2-4 个，共 10 个匹配/);
});

test("every rendered line fits the requested width and strips control sequences", () => {
	const t = setup({
		title: "很长的标题".repeat(10),
		models: [
			{ id: "\x1b[31mred\x1b[0m-model-name-that-is-far-too-long", name: "很长的中文名称".repeat(8) },
			{ id: "short", name: "short" },
		],
		maxVisible: 4,
	});
	for (const width of [12, 20, 40]) {
		const lines = t.picker.render(width);
		for (const line of lines) {
			// truncateToWidth may append an SGR reset when it shortens a line;
			// anything else escape-like means API text leaked through.
			assert.ok(
				!line.replace(/\x1b\[0m/g, "").includes("\x1b"),
				"raw escape sequence leaked into render output",
			);
			assert.ok(visibleWidth(line) <= width, `line exceeds width ${width}: ${JSON.stringify(line)}`);
		}
	}
	assert.match(t.text(200), /\[31mred \[0m-model-name/);
});
