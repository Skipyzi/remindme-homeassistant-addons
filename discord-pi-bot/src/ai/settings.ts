import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { catalogEntries } from "./catalog";
import { ClaudeProvider, DEFAULT_CLAUDE_MODEL } from "./claude";
import type { Effort, Provider, ProviderId } from "./types";

/**
 * Who can answer: Claude, on an Anthropic API key, and nothing else. Other
 * people can ask RemindMe things on Discord, and a personal subscription must
 * not answer for them, so there are no subscription sign-ins here.
 */
export const PROVIDERS: Array<{ id: ProviderId; label: string }> = [{ id: "claude", label: "Claude" }];

const EFFORTS: Effort[] = ["low", "medium", "high"];

/** A model picked for one thread or one chore, instead of the one chosen under AI. */
export interface ModelChoice {
	provider: ProviderId;
	model: string;
}

/** What the console may change. The key only ever comes from the app options. */
interface Choice {
	models?: Partial<Record<ProviderId, string>>;
	effort?: Effort;
}

export interface AiStatus {
	provider: ProviderId;
	label: string;
	model: string;
	effort: Effort;
	ready: boolean;
	/** Why the assistant can't answer yet, in words for the console and Discord. */
	problem: string;
}

function isProvider(value: unknown): value is ProviderId {
	return PROVIDERS.some((provider) => provider.id === value);
}

function isEffort(value: unknown): value is Effort {
	return EFFORTS.includes(value as Effort);
}

/**
 * Which model answers, at what effort. The app options supply the key and the
 * defaults; the console's choice is saved on top of them, so a change needs no
 * restart. Choices saved for providers RemindMe no longer has are ignored, and
 * what they were picked for falls back to the default.
 */
export class AiSettings {
	private choice: Choice = {};
	private readonly built = new Map<string, Provider>();

	constructor(
		private readonly env: NodeJS.ProcessEnv = process.env,
		private readonly path = env.AI_DATA_PATH || "./data/ai.json",
	) {}

	async load(): Promise<void> {
		try {
			const saved = JSON.parse(await readFile(this.path, "utf8")) as Choice;
			const model = saved.models?.claude;
			this.choice = {
				models: typeof model === "string" && model ? { claude: model } : {},
				effort: isEffort(saved.effort) ? saved.effort : undefined,
			};
		} catch {
			this.choice = {};
		}
	}

	configured(): boolean {
		return Boolean(this.env.ANTHROPIC_API_KEY);
	}

	providerId(): ProviderId {
		return "claude";
	}

	model(): string {
		return this.choice.models?.claude || this.env.AI_MODEL || DEFAULT_CLAUDE_MODEL;
	}

	effort(): Effort {
		if (this.choice.effort) return this.choice.effort;
		return isEffort(this.env.AI_EFFORT) ? this.env.AI_EFFORT : "low";
	}

	dailyBudget(): number {
		const raw = this.env.DAILY_AI_BUDGET;
		const value = raw === undefined || raw.trim() === "" ? 2 : Number(raw);
		return Number.isFinite(value) && value >= 0 ? value : 2;
	}

	/** Claude on one model, built once. */
	private build(model: string): Provider {
		let provider = this.built.get(model);
		if (!provider) {
			provider = new ClaudeProvider(this.env.ANTHROPIC_API_KEY || "", model);
			this.built.set(model, provider);
		}
		return provider;
	}

	/** "Claude". */
	label(id: ProviderId): string {
		return PROVIDERS.find((provider) => provider.id === id)?.label || id;
	}

	problem(): string {
		return this.configured() ? "" : "No AI is set up yet. Add an Anthropic API key in the RemindMe app's options, then restart the app.";
	}

	/** The AI the assistant drives now, or undefined with `problem()` saying why. */
	provider(): Provider | undefined {
		return this.configured() ? this.build(this.model()) : undefined;
	}

	/** The same AI on its cheapest model, for small chores such as reading a price off a page. */
	cheapProvider(): Provider | undefined {
		return this.configured() ? this.build("claude-haiku-5-5") : undefined;
	}

	/** The models a thread or a chore can be given: the current ones, and the one picked under AI. */
	choices(): Array<{ provider: ProviderId; label: string; models: Array<{ id: string; name: string }> }> {
		if (!this.configured()) return [];
		return PROVIDERS.map((entry) => {
			const models = catalogEntries(entry.id).map((row) => ({ id: row.id, name: row.name }));
			const chosen = this.model();
			if (!models.some((row) => row.id === chosen)) models.unshift({ id: chosen, name: chosen });
			return { provider: entry.id, label: entry.label, models };
		});
	}

	/** A choice sent by the console, checked: a provider that's set up, and a model name. */
	checkChoice(value: unknown): ModelChoice | undefined {
		if (!value || typeof value !== "object") return undefined;
		const { provider, model } = value as Record<string, unknown>;
		if (!isProvider(provider) || !this.configured() || typeof model !== "string" || !/^[\w.:/-]{1,100}$/.test(model)) return undefined;
		return { provider, model };
	}

	/** What answers when nothing else is picked: the model chosen under AI, when it's ready. */
	current(): ModelChoice | undefined {
		return this.configured() ? { provider: this.providerId(), model: this.model() } : undefined;
	}

	/** A choice in plain words: "Claude Haiku 5.5", or the provider and model name. */
	choiceName(choice: ModelChoice): string {
		return catalogEntries(choice.provider).find((row) => row.id === choice.model)?.name || `${this.label(choice.provider)} ${choice.model}`;
	}

	/**
	 * What answers for a thread or a chore with a model of its own: that
	 * model, or the one chosen under AI when there's none or it was picked for
	 * a provider that's gone.
	 */
	pick(choice?: ModelChoice): { provider?: Provider; problem: string } {
		if (choice?.model && isProvider(choice.provider) && this.configured()) return { provider: this.build(choice.model), problem: "" };
		return { provider: this.provider(), problem: this.problem() };
	}

	async listModels(): Promise<string[]> {
		return this.provider()?.listModels() ?? [];
	}

	async choose(update: { model?: unknown; effort?: unknown }): Promise<void> {
		const next: Choice = { ...this.choice, models: { ...(this.choice.models || {}) } };
		if (update.model !== undefined) {
			const model = String(update.model).trim();
			if (model.length > 200) throw new Error("That model name is too long");
			if (model) next.models!.claude = model;
			else delete next.models!.claude;
		}
		if (update.effort !== undefined) {
			if (!isEffort(update.effort)) throw new Error("Effort must be low, medium or high");
			next.effort = update.effort;
		}
		this.choice = next;
		await mkdir(dirname(this.path), { recursive: true });
		await writeFile(`${this.path}.tmp`, JSON.stringify(this.choice, null, 2));
		await rename(`${this.path}.tmp`, this.path);
	}

	status(): AiStatus {
		const problem = this.problem();
		return { provider: this.providerId(), label: this.label(this.providerId()), model: this.model(), effort: this.effort(), ready: !problem, problem };
	}
}
