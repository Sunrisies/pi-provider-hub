import { decodeKittyPrintable, matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import { filterModels, type RawModel } from "./discovery.ts";

export interface ModelPickerChoice {
	selected: RawModel[];
	expression: string;
}

export interface ModelPickerOptions {
	title: string;
	models: RawModel[];
	/** Model ids that start out checked. Unknown ids are ignored. */
	selectedIds?: Iterable<string>;
	initialQuery?: string;
	maxVisible?: number;
	onChange: () => void;
	onDone: (choice: ModelPickerChoice | null) => void;
}

// Strip terminal control characters from API-provided text and user input so a
// model id cannot inject escape sequences into the picker.
const CONTROL_RE = /[\x00-\x1f\x7f-\x9f]/g;

function safeText(value: string): string {
	return value.replace(CONTROL_RE, " ");
}

/**
 * Scrollable checkbox picker rendered through ctx.ui.custom().
 *
 * List mode: ↑/↓, PgUp/PgDn, Home/End move; Space toggles; "a" toggles every
 * model visible under the current query; "/" enters the keyword editor;
 * Enter confirms checked models; Esc cancels.
 *
 * Search mode: typing edits the keyword expression (same syntax as
 * filterModels: spaces/commas separate OR terms, "-word" excludes); Enter/Esc
 * leave search mode without discarding the query; Ctrl+U clears it.
 * Checked state lives outside the filtered view and survives query changes.
 */
export class ModelPicker {
	private readonly title: string;
	private readonly models: RawModel[];
	private readonly selected = new Set<string>();
	private readonly maxVisible: number;
	private readonly onChange: () => void;
	private readonly onDone: (choice: ModelPickerChoice | null) => void;
	private query: string;
	private editing = false;
	private cursor = 0;
	private top = 0;
	private notice: string | undefined;

	constructor(options: ModelPickerOptions) {
		this.title = safeText(options.title);
		this.models = options.models;
		this.maxVisible = Math.max(1, options.maxVisible ?? 12);
		this.onChange = options.onChange;
		this.onDone = options.onDone;
		this.query = options.initialQuery ?? "";
		const available = new Set(options.models.map((model) => model.id));
		for (const id of options.selectedIds ?? []) {
			if (available.has(id)) this.selected.add(id);
		}
		this.ensureCursorVisible();
	}

	private visibleModels(): RawModel[] {
		return filterModels(this.models, this.query);
	}

	private ensureCursorVisible(): void {
		const total = this.visibleModels().length;
		if (total === 0) {
			this.cursor = 0;
			this.top = 0;
			return;
		}
		this.cursor = Math.min(Math.max(this.cursor, 0), total - 1);
		const maxTop = Math.max(0, total - this.maxVisible);
		if (this.cursor < this.top) this.top = this.cursor;
		if (this.cursor >= this.top + this.maxVisible) this.top = this.cursor - this.maxVisible + 1;
		this.top = Math.min(Math.max(this.top, 0), maxTop);
	}

	private setQuery(next: string): void {
		const current = this.visibleModels()[this.cursor];
		this.query = safeText(next);
		const visible = this.visibleModels();
		if (current) {
			const index = visible.findIndex((model) => model.id === current.id);
			this.cursor = index >= 0 ? index : 0;
		} else {
			this.cursor = 0;
		}
		this.top = 0;
		this.ensureCursorVisible();
	}

	private move(delta: number): void {
		const total = this.visibleModels().length;
		if (total === 0) return;
		this.cursor = Math.min(Math.max(this.cursor + delta, 0), total - 1);
		this.ensureCursorVisible();
		this.onChange();
	}

	private toggleCurrent(): void {
		const current = this.visibleModels()[this.cursor];
		if (!current) return;
		if (this.selected.has(current.id)) this.selected.delete(current.id);
		else this.selected.add(current.id);
		this.onChange();
	}

	private toggleVisible(): void {
		const visible = this.visibleModels();
		if (visible.length === 0) return;
		const allSelected = visible.every((model) => this.selected.has(model.id));
		for (const model of visible) {
			if (allSelected) this.selected.delete(model.id);
			else this.selected.add(model.id);
		}
		this.onChange();
	}

	private confirm(): void {
		const selected = this.models.filter((model) => this.selected.has(model.id));
		if (selected.length === 0) {
			this.notice = "还没有勾选模型：空格勾选当前项，或按 a 全选当前列表";
			this.onChange();
			return;
		}
		this.onDone({ selected, expression: this.query.trim() });
	}

	private handleSearchInput(data: string): void {
		if (matchesKey(data, "enter")) {
			this.editing = false;
			this.onChange();
			return;
		}
		if (matchesKey(data, "escape")) {
			this.editing = false;
			this.onChange();
			return;
		}
		if (matchesKey(data, "ctrl+u")) {
			this.setQuery("");
			this.onChange();
			return;
		}
		if (matchesKey(data, "backspace")) {
			const chars = [...this.query];
			if (chars.length > 0) {
				chars.pop();
				this.setQuery(chars.join(""));
				this.onChange();
			}
			return;
		}
		if (matchesKey(data, "up")) return this.move(-1);
		if (matchesKey(data, "down")) return this.move(1);
		if (matchesKey(data, "pageUp")) return this.move(-this.maxVisible);
		if (matchesKey(data, "pageDown")) return this.move(this.maxVisible);

		const kitty = decodeKittyPrintable(data);
		let text = kitty;
		if (text === undefined) {
			if (data.includes("\x1b")) return;
			if ([...data].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) return;
			text = data;
		}
		if (text) {
			this.setQuery(this.query + text);
			this.onChange();
		}
	}

	handleInput(data: string): void {
		this.notice = undefined;
		if (this.editing) {
			this.handleSearchInput(data);
			return;
		}
		if (matchesKey(data, "up")) return this.move(-1);
		if (matchesKey(data, "down")) return this.move(1);
		if (matchesKey(data, "pageUp")) return this.move(-this.maxVisible);
		if (matchesKey(data, "pageDown")) return this.move(this.maxVisible);
		if (matchesKey(data, "home")) {
			this.cursor = 0;
			this.ensureCursorVisible();
			this.onChange();
			return;
		}
		if (matchesKey(data, "end")) {
			this.cursor = Math.max(0, this.visibleModels().length - 1);
			this.ensureCursorVisible();
			this.onChange();
			return;
		}
		if (matchesKey(data, "space")) return this.toggleCurrent();
		if (data === "a" || data === "A") return this.toggleVisible();
		if (data === "/") {
			this.editing = true;
			this.onChange();
			return;
		}
		if (matchesKey(data, "enter")) return this.confirm();
		if (matchesKey(data, "escape")) {
			this.onDone(null);
		}
	}

	render(width: number): string[] {
		const safeWidth = Math.max(1, width);
		const visible = this.visibleModels();
		const matching = visible.length;
		const total = this.models.length;
		const lines: string[] = [];

		lines.push(truncateToWidth(`${this.title} · 已选 ${this.selected.size}/${total}`, safeWidth, "…"));
		if (this.editing) {
			lines.push(truncateToWidth(`筛选：${this.query}▏`, safeWidth, "…"));
		} else if (this.query) {
			lines.push(
				truncateToWidth(`筛选：${this.query}（匹配 ${matching}/${total}，按 / 修改）`, safeWidth, "…"),
			);
		} else {
			lines.push(truncateToWidth("筛选：无（按 / 输入关键词，逗号/空格分隔，-word 排除）", safeWidth, "…"));
		}
		lines.push("─".repeat(safeWidth));

		if (matching === 0) {
			lines.push(truncateToWidth("没有匹配的模型，按 / 修改关键词", safeWidth, "…"));
		} else {
			const start = Math.min(this.top, Math.max(0, matching - this.maxVisible));
			const end = Math.min(matching, start + this.maxVisible);
			for (let index = start; index < end; index++) {
				const model = visible[index]!;
				const active = index === this.cursor;
				const checked = this.selected.has(model.id);
				const name = model.name?.trim();
				const label =
					name && name !== model.id ? `${model.id}  (${name})` : model.id;
				const prefix = `${active ? "❯" : " "} ${checked ? "[x]" : "[ ]"} `;
				lines.push(truncateToWidth(prefix + safeText(label), safeWidth, "…"));
			}
			if (matching > this.maxVisible) {
				lines.push(truncateToWidth(`显示第 ${start + 1}-${end} 个，共 ${matching} 个匹配`, safeWidth, "…"));
			}
		}

		if (this.notice) {
			lines.push(truncateToWidth(this.notice, safeWidth, "…"));
		} else if (this.editing) {
			lines.push(truncateToWidth("输入关键词 · Enter 完成 · Esc 退出编辑 · Ctrl+U 清空", safeWidth, "…"));
		} else {
			lines.push(
				truncateToWidth(
					"↑↓/PgUp/PgDn 移动 · 空格 勾选 · a 全选/取消当前 · / 筛选 · Enter 确认 · Esc 取消",
					safeWidth,
					"…",
				),
			);
		}
		return lines;
	}

	invalidate(): void {
		// No cached render state.
	}
}
