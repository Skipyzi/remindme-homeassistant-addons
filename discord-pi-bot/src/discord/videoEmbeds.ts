import { AttachmentBuilder, PermissionFlagsBits, type Client, type Message } from "discord.js";
import { assertPublicUrl, readCapped } from "../harness/reader";
import type { VideoFile } from "./videoDownload";

/**
 * TikTok and Instagram Reels links don't play in Discord. When someone posts
 * one in a server, the bot answers with the video itself, downloaded and
 * uploaded (videoDownload.ts). No AI is asked, so it costs nothing.
 *
 * When that fails (too big, or the site won't hand it over), a public embed
 * service's link is the second choice. Those come and go (one now shows a
 * legal notice, others answer with a still picture), so each is tried first
 * the way Discord would, and only one that really leads to a video is posted.
 * When nothing works, the bot says nothing.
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
const MIB = 1024 * 1024;
const SITES = { TikTok: "https://www.tiktok.com", Reel: "https://www.instagram.com" } as const;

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

/** The video as a file under a size, or undefined. */
export type GetVideo = (url: string, limit: number) => Promise<VideoFile | undefined>;

/** The largest file a server takes from a bot, which depends on its boosts. More than 50 MB is too much for the Pi's memory. */
export function uploadLimit(boostTier: number): number {
	// A little under, for good measure.
	return Math.floor((boostTier >= 2 ? 50 : 20) * MIB * 0.98);
}

export type Answer = { content: string } | { files: AttachmentBuilder[] };

/** What to answer one video with, best first: the file, where it may be posted, then a link that plays. */
export async function* videoAnswers(video: VideoLink, spoiler: boolean, options: { limit: number; get?: GetVideo; net?: Net }): AsyncGenerator<Answer> {
	const file = options.limit > 0 ? await options.get?.(`${SITES[video.kind]}${video.path}`, options.limit).catch(() => undefined) : undefined;
	if (file) yield { files: [new AttachmentBuilder(file.data, { name: file.name }).setSpoiler(spoiler)] };
	const playable = await playableLink(video, options.net);
	const line = `[${video.kind}](${playable})`;
	if (playable) yield { content: spoiler ? `||${line}||` : line };
}

async function handleMessage(message: Message<true>, net: Net, get?: GetVideo): Promise<void> {
	const links = linksIn(message.content);
	const wanted = links.filter((link) => videoLink(link.url) || shortLink(link.url)).slice(0, MAX_LINKS);
	if (!wanted.length) return;
	const me = message.guild.members.me;
	const mine = me && message.channel.permissionsFor(me);
	const limit = mine?.has(PermissionFlagsBits.AttachFiles) ? uploadLimit(message.guild.premiumTier) : 0;
	if (limit && get) void message.channel.sendTyping().catch(() => {});
	const seen = new Set<string>();
	let answered = 0;
	for (const { url, spoiler } of wanted) {
		const video = await resolveLink(url, net).catch(() => undefined);
		if (!video) continue;
		// The same video twice in one message gets one answer.
		if (seen.has(video.path)) {
			answered++;
			continue;
		}
		for await (const answer of videoAnswers(video, spoiler, { limit, get, net })) {
			try {
				await message.reply({ ...answer, allowedMentions: { parse: [], repliedUser: false } });
			} catch (error) {
				// The upload was refused: a link may still do.
				if ("files" in answer) {
					console.warn("Could not upload a video:", error instanceof Error ? error.message : error);
					continue;
				}
				throw error;
			}
			seen.add(video.path);
			answered++;
			break;
		}
	}
	// The original's own dead preview goes, where the bot may do that and no other link would lose its preview.
	if (answered && answered === links.length && mine?.has(PermissionFlagsBits.ManageMessages)) await message.suppressEmbeds(true).catch(() => {});
}

/** Servers only: in a DM the owner is talking to the assistant. */
export function setupVideoEmbeds(client: Client, on: () => boolean, get?: GetVideo, net: Net = NET): void {
	client.on("messageCreate", (message) => {
		if (message.author.bot || !message.inGuild() || !on()) return;
		void handleMessage(message, net, get).catch((error) => console.warn("Could not answer a video link:", error instanceof Error ? error.message : error));
	});
}
