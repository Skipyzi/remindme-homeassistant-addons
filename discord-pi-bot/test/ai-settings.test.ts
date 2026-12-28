import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { AiSettings } from "../src/ai/settings.ts";
import { SpendLedger, costOf } from "../src/ai/spend.ts";
import { legacyAnthropicKey, withLegacyKeys } from "../src/ai/legacyEndpoints.ts";
import { writeFileSync } from "node:fs";

const path = () => join(mkdtempSync(join(tmpdir(), "ai-")), "ai.json");

test("Claude with a key works out of the box on Opus 5.6", () => {
	const settings = new AiSettings({ ANTHROPIC_API_KEY: "sk-ant-secret" }, path());
	const status = settings.status();
	assert.equal(status.ready, true);
	assert.equal(status.model, "claude-opus-5-6");
	assert.equal(settings.provider()?.label, "Claude");
	assert.ok(!JSON.stringify(status).includes("sk-ant-secret"), "keys never leave the server");
});

test("only an Anthropic API key makes it answer; other keys and saved sign-ins don't", async () => {
	const file = path();
	writeFileSync(file, JSON.stringify({ provider: "chatgpt", models: { chatgpt: "gpt-6-luna", claude: "claude-haiku-5-5" }, effort: "high" }));
	const none = new AiSettings({ AI_PROVIDER: "openai", OPENAI_API_KEY: "o", CHATGPT_AUTH_PATH: "/data/chatgpt-auth.json" }, file);
	await none.load();
	assert.match(none.problem(), /Add an Anthropic API key/);
	assert.equal(none.provider(), undefined);
	assert.equal(none.cheapProvider(), undefined);
	assert.equal(none.pick({ provider: "claude", model: "claude-haiku-5-5" }).provider, undefined);
	assert.deepEqual(none.choices(), []);

	const settings = new AiSettings({ ANTHROPIC_API_KEY: "a" }, file);
	await settings.load();
	assert.equal(settings.providerId(), "claude", "a choice saved for ChatGPT falls back to Claude");
	assert.equal(settings.model(), "claude-haiku-5-5", "and Claude's own saved model stays");
	assert.equal(settings.effort(), "high");
});

test("the console's choice is saved", async () => {
	const file = path();
	const env = { ANTHROPIC_API_KEY: "a" };
	const settings = new AiSettings(env, file);
	await settings.choose({ model: "claude-sonnet-5-5", effort: "medium" });
	assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { models: { claude: "claude-sonnet-5-5" }, effort: "medium" });
	await assert.rejects(settings.choose({ effort: "max" }), /low, medium or high/);
	const reloaded = new AiSettings(env, file);
	await reloaded.load();
	assert.equal(reloaded.model(), "claude-sonnet-5-5");
	assert.equal(reloaded.effort(), "medium");
	await reloaded.choose({ model: "" });
	assert.equal(reloaded.model(), "claude-opus-5-6", "blank goes back to the default");
});

test("a blank budget option means the default, and 0 means no cap", () => {
	assert.equal(new AiSettings({ DAILY_AI_BUDGET: "" }, path()).dailyBudget(), 2);
	assert.equal(new AiSettings({ DAILY_AI_BUDGET: "0" }, path()).dailyBudget(), 0);
	assert.equal(new AiSettings({ DAILY_AI_BUDGET: "5.5" }, path()).dailyBudget(), 5.5);
});

test("spend is priced for Claude, counted for the rest, and resets each day", async () => {
	const cached = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 0 };
	assert.deepEqual(["claude-fable-5-2", "claude-opus-5-6", "claude-sonnet-5-6", "claude-sonnet-5-5"].map((model) => costOf(model, cached)), [0.2, 0.2, 0.1, 0.1], "the newest models have prices, so the daily budget counts them");
	assert.equal(costOf("claude-opus-5-5", { inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0 }), 4 + 2 + 0.2);
	assert.equal(costOf("gpt-5.5", { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }), undefined);
	const ledger = new SpendLedger(path());
	const morning = new Date("2026-10-28T08:00:00");
	await ledger.record("claude-opus-5-5", { inputTokens: 500_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, morning);
	await ledger.record("muse-spark", { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 }, morning);
	assert.equal(ledger.today(morning).usd, 2);
	assert.equal(ledger.today(morning).unpriced, true);
	assert.equal(ledger.overBudget(2, morning), true);
	assert.equal(ledger.overBudget(0, morning), false);
	assert.equal(ledger.overBudget(2, new Date("2026-10-29T08:00:00")), false);
});

test("the Anthropic key saved by RemindMe 3.x fills a blank option, and the option wins", () => {
	const file = path();
	writeFileSync(
		file,
		JSON.stringify({
			endpoints: [
				{ url: "not a url", apiKey: "x" },
				{ url: "https://api.openai.com/v1/responses", authProvider: "chatgpt", model: "gpt-5.5" },
				{ url: "https://api.openai.com/v1/responses", apiKey: "sk-openai" },
				{ url: "https://api.anthropic.com/v1/messages", authProvider: "claude", apiKey: "sk-ant-oat-subscription" },
				{ url: "https://api.anthropic.com/v1/messages", apiKey: "sk-ant-old" },
			],
		}),
	);
	assert.equal(legacyAnthropicKey(file), "sk-ant-old", "never one that belongs to a sign-in, and no other provider's");
	assert.equal(withLegacyKeys({ ANTHROPIC_API_KEY: "sk-ant-new" }, file).ANTHROPIC_API_KEY, "sk-ant-new", "the option wins");
	assert.equal(withLegacyKeys({ ANTHROPIC_API_KEY: "" }, file).ANTHROPIC_API_KEY, "sk-ant-old");
	assert.equal(legacyAnthropicKey(join(tmpdir(), "missing-endpoints.json")), undefined);
});

test("a thread or a chore can have a model of its own, from Claude's", () => {
	const settings = new AiSettings({ ANTHROPIC_API_KEY: "a" }, path());
	const groups = settings.choices();
	assert.deepEqual(groups.map((group) => group.provider), ["claude"]);
	assert.deepEqual(groups[0].models.map((model) => model.id), ["claude-fable-5-2", "claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]);
	assert.equal(groups[0].models[3].name, "Claude Haiku 5.5");

	assert.deepEqual(settings.checkChoice({ provider: "claude", model: "claude-haiku-5-5" }), { provider: "claude", model: "claude-haiku-5-5" });
	assert.equal(settings.checkChoice({ provider: "chatgpt", model: "gpt-6-luna" }), undefined, "ChatGPT is gone");
	assert.equal(settings.checkChoice({ provider: "claude", model: "haiku; rm -rf" }), undefined);
	assert.equal(settings.checkChoice({ provider: "nope", model: "x" }), undefined);
	assert.equal(settings.checkChoice(null), undefined);
	assert.equal(settings.choiceName({ provider: "claude", model: "claude-haiku-5-5" }), "Claude Haiku 5.5");

	const haiku = settings.pick({ provider: "claude", model: "claude-haiku-5-5" });
	assert.equal(haiku.provider?.model, "claude-haiku-5-5");
	assert.equal(settings.pick({ provider: "claude", model: "claude-haiku-5-5" }).provider, haiku.provider, "built once");
	assert.equal(settings.pick().provider?.model, "claude-opus-5-6", "no choice: the default");
	assert.equal(settings.pick({ provider: "chatgpt", model: "gpt-6-luna" } as never).provider?.model, "claude-opus-5-6", "a thread pinned to ChatGPT: the default");
});
