import { costOf } from "./spend";
import type { ProviderId } from "./types";

/**
 * The current models in plain words, for the console's model table. Smarts
 * and speed are a rough guide (1 to 4), not a benchmark; cost comes from the
 * list prices the daily budget already uses.
 */
export interface CatalogEntry {
	id: string;
	name: string;
	/** What it's good for, in one line. */
	what: string;
	smarts: 1 | 2 | 3 | 4;
	speed: 1 | 2 | 3 | 4;
	recommended?: boolean;
}

const CLAUDE: CatalogEntry[] = [
	{ id: "claude-fable-5-2", name: "Claude Fable 5.2", what: "Anthropic's most capable. For the hardest research and long jobs.", smarts: 4, speed: 2 },
	{ id: "claude-opus-5-6", name: "Claude Opus 5.6", what: "Careful and thorough. Good at long jobs and tricky questions.", smarts: 3, speed: 3, recommended: true },
	{ id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", what: "Nearly as good for everyday things, at half Opus's price.", smarts: 2, speed: 3 },
	{ id: "claude-haiku-5-5", name: "Claude Haiku 5.5", what: "Fast and very cheap. Quick questions and the house.", smarts: 1, speed: 4 },
];

/** A provider's current models, best first, without its older ones. */
export const catalogEntries = (provider: ProviderId): CatalogEntry[] => ({ claude: CLAUDE })[provider];

/*
 * A typical answer: a couple of rounds with the tools, most of the prompt
 * read from the cache. Measured roughly from RemindMe's own turns.
 */
const TYPICAL_ANSWER = { inputTokens: 3_000, outputTokens: 700, cacheReadTokens: 24_000, cacheWriteTokens: 2_000 };

export interface ModelRow extends CatalogEntry {
	/** US dollars for a typical answer, where the price is known. */
	perAnswerUsd?: number;
	/** How many typical answers the daily budget covers. */
	perDay?: number;
}

export interface ModelTable {
	/** The daily budget in US dollars, for the "on $x a day" column. */
	budget: number;
	/** The current models this provider offers, best first. */
	featured: ModelRow[];
	/** Everything else it lists: older versions and models without a description. */
	others: string[];
}

/** The table for one provider, from the models it lists right now. */
export function modelTable(provider: ProviderId, listed: string[], budget: number): ModelTable {
	const available = new Set(listed);
	const featured: ModelRow[] = catalogEntries(provider)
		.filter((entry) => available.has(entry.id))
		.map((entry) => {
			const perAnswerUsd = costOf(entry.id, TYPICAL_ANSWER);
			return { ...entry, ...(perAnswerUsd !== undefined ? { perAnswerUsd, perDay: budget > 0 ? Math.floor(budget / perAnswerUsd) : undefined } : {}) };
		});
	const shown = new Set(featured.map((entry) => entry.id));
	return { budget, featured, others: listed.filter((id) => !shown.has(id)) };
}
