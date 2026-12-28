import { PermissionFlagsBits, type Client, type Message } from "discord.js";
import { assertPublicUrl, readCapped } from "../harness/reader";

/**
 * TikTok and Instagram Reels links don't play in Discord. When someone posts
 * one in a server, the bot answers with a link that does, through a public
 * embed service. No AI is asked, so it costs nothing.
 *
 * Those services come and go (one now shows a legal notice, others answer
 * with a still picture), so each link is tried first the way Discord would,
 * and only one that really leads to a video is posted. When none does, the
 * bot says nothing.
 */

const DISCORD_AGENT = "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)";
/** Embed services, best first. The path is the original's. */
export const SERVICES = {
	TikTok: ["tnktok.com", "kktiktok.com"],
	Reel: ["kkinstagram.com", "eeinstagram.com", "uuinstagram.com", "toinstagram.com"],
} as const;
const TIKTOK_HOST = /^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/;
const INSTAGRAM_HOST = /^(?:(?:www|m)\.)?instagram\.com$/;
const MAX_LINKS = 3;
const MAX_HOPS = 5;
const TIMEOUT_MS = 10_000;
const PAGE_BYTES = 300_000;

export type Kind = keyof typeof SERVICES;

export interface VideoLink {
	kind: Kind;
	/** The path on the site, without what the share button added to track it. */
	path: string;
}

export interface FoundLink {
	url: string;
	/** Hidden behind a spoiler, so the answer is too. */
	spoiler: boolean;
}

/** Fetching, replaceable in tests. */
export interface Net {
	fetch: typeof fetch;
	/** Refuses addresses inside the home network, on every hop. */
	check(url: string): Promise<unknown>;
}
const NET: Net = { fetch: (...args) => fetch(...args), check: assertPublicUrl };

/** Every link in a message that shows a preview: not the ones in code, or in <> to keep them quiet. */
export function linksIn(content: string): FoundLink[] {
	const text = content.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, " ").replace(/<https?:\/\/[^\s>]*>/gi, " ");
	const spoilers = [...text.matchAll(/\|\|[\s\S]*?\|\|/g)].map((match) => [match.index, match.index + match[0].length]);
	return [...text.matchAll(/https?:\/\/[^\s<>|)\]]+/gi)].map((match) => ({
		url: match[0].replace(/[.,;:!?'"*_~]+$/, ""),
		spoiler: spoilers.some(([from, to]) => match.index > from && match.index < to),
	}));
}

function parse(url: string): URL | undefined {
	try {
		return new URL(url);
	} catch {
		return undefined;
	}
}

/** The video a link names, or undefined when it's something else (or a short link, see `shortLink`). */
export function videoLink(url: string): VideoLink | undefined {
	const parsed = parse(url);
	if (!parsed) return undefined;
	if (TIKTOK_HOST.test(parsed.hostname)) {
		const found = /^\/(@[\w.-]*)\/video\/(\d+)\/?$/.exec(parsed.pathname);
		return found ? { kind: "TikTok", path: `/${found[1]}/video/${found[2]}` } : undefined;
	}
	if (INSTAGRAM_HOST.test(parsed.hostname)) {
		const found = /^\/(?:[\w.]+\/)?reels?\/([\w-]+)\/?$/.exec(parsed.pathname);
		return found && found[1] !== "audio" ? { kind: "Reel", path: `/reel/${found[1]}/` } : undefined;
	}
	return undefined;
}

/** A link from the app's share button, which only leads to the video: vm.tiktok.com/…, instagram.com/share/reel/…. */
export function shortLink(url: string): boolean {
	const parsed = parse(url);
	if (!parsed) return false;
	if (/^v[mt]\.tiktok\.com$/.test(parsed.hostname)) return /^\/\w+\/?$/.test(parsed.pathname);
	if (TIKTOK_HOST.test(parsed.hostname)) return /^\/t\/\w+\/?$/.test(parsed.pathname);
	return INSTAGRAM_HOST.test(parsed.hostname) && /^\/share\/(?:reel\/)?[\w-]+\/?$/.test(parsed.pathname);
}

async function resolveLink(url: string, net: Net): Promise<VideoLink | undefined> {
	const direct = videoLink(url);
	if (direct || !shortLink(url)) return direct;
	let at = url;
	for (let hop = 0; hop < MAX_HOPS; hop++) {
		const response = await net.fetch(at, { redirect: "manual", headers: { "User-Agent": DISCORD_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
		await response.body?.cancel().catch(() => {});
		const next = response.headers.get("location");
		if (!next) return undefined;
		at = new URL(next, at).toString();
		const found = videoLink(at);
		if (found) return found;
		// Only ever along the site's own addresses.
		const host = new URL(at).hostname;
		if (!TIKTOK_HOST.test(host) && !INSTAGRAM_HOST.test(host)) return undefined;
	}
	return undefined;
}

/** The video a page offers as its preview, as the page writes it. */
export function pageVideo(html: string): string | undefined {
	const tags = html.match(/<meta\b[^>]*>/gi) || [];
	for (const key of ["og:video:secure_url", "og:video:url", "og:video", "twitter:player:stream"])
		for (const tag of tags) {
			if (!new RegExp(`(?:property|name)=["']${key}["']`, "i").test(tag)) continue;
			const content = /\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
			const url = (content?.[1] ?? content?.[2])?.replace(/&amp;/g, "&").trim();
			if (url) return url;
		}
	return undefined;
}

/**
 * The address to post for a service's link, if it leads to a video: the link
 * itself, or the video its page names when only a relative address is given,
 * which Discord might not follow.
 */
async function playing(url: string, net: Net, signal: AbortSignal, inPage = false): Promise<string | undefined> {
	let at = url;
	for (let hop = 0; hop < MAX_HOPS; hop++) {
		await net.check(at);
		const response = await net.fetch(at, { redirect: "manual", headers: { "User-Agent": DISCORD_AGENT, ...(inPage ? { Range: "bytes=0-1023" } : {}) }, signal });
		const next = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
		const type = response.headers.get("content-type") || "";
		if (next || !response.ok || inPage || !type.startsWith("text/html")) {
			await response.body?.cancel().catch(() => {});
			if (!next) return response.ok && type.startsWith("video/") ? url : undefined;
			at = new URL(next, at).toString();
			continue;
		}
		const named = pageVideo(await readCapped(response, PAGE_BYTES));
		if (!named) return undefined;
		const video = await playing(new URL(named, at).toString(), net, signal, true);
		return video && (/^https?:/i.test(named) ? url : video);
	}
	return undefined;
}

/** The first service, best first, that plays this video now. All are asked at once, so a dead one costs no wait. */
export async function playableLink(link: VideoLink, net: Net = NET): Promise<string | undefined> {
	const signal = AbortSignal.timeout(TIMEOUT_MS);
	const tries = SERVICES[link.kind].map((host) => playing(`https://${host}${link.path}`, net, signal).catch(() => undefined));
	for (const attempt of tries) {
		const url = await attempt;
		if (url) return url;
	}
	return undefined;
}

/** What to answer a message with, and whether that covers every link in it. */
export async function videoReply(content: string, net: Net = NET): Promise<{ text: string; all: boolean } | undefined> {
	const links = linksIn(content);
	const wanted = links.filter((link) => videoLink(link.url) || shortLink(link.url)).slice(0, MAX_LINKS);
	if (!wanted.length) return undefined;
	const lines = await Promise.all(
		wanted.map(async ({ url, spoiler }) => {
			const video = await resolveLink(url, net).catch(() => undefined);
			const playable = video && (await playableLink(video, net));
			if (!playable) return undefined;
			const line = `[${video.kind}](${playable})`;
			return spoiler ? `||${line}||` : line;
		}),
	);
	const found = lines.filter((line): line is string => Boolean(line));
	if (!found.length) return undefined;
	return { text: [...new Set(found)].join("\n"), all: found.length === links.length };
}

async function handleMessage(message: Message, net: Net): Promise<void> {
	const reply = await videoReply(message.content, net);
	if (!reply) return;
	await message.reply({ content: reply.text, allowedMentions: { parse: [], repliedUser: false } });
	// The original's own dead preview goes, where the bot may do that and no other link would lose its preview.
	const me = message.guild?.members.me;
	if (reply.all && me && "permissionsFor" in message.channel && message.channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageMessages))
		await message.suppressEmbeds(true).catch(() => {});
}

/** Servers only: in a DM the owner is talking to the assistant. */
export function setupVideoEmbeds(client: Client, on: () => boolean, net: Net = NET): void {
	client.on("messageCreate", (message) => {
		if (message.author.bot || !message.inGuild() || !on()) return;
		void handleMessage(message, net).catch((error) => console.warn("Could not answer a video link:", error instanceof Error ? error.message : error));
	});
}
