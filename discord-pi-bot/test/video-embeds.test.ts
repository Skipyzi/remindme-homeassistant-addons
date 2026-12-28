import assert from "node:assert/strict";
import test from "node:test";
import { PermissionFlagsBits } from "discord.js";
import { type Net, SERVICES, linksIn, pageVideo, setupVideoEmbeds, shortLink, uploadLimit, videoLink } from "../src/discord/videoEmbeds.ts";
import type { GetVideo } from "../src/discord/videoEmbeds.ts";

const TIKTOK = "/@scout2015/video/6718335390845095173";

/** A web made of answers by address; anything else is a 404. */
function web(pages: Record<string, { status?: number; type?: string; location?: string; body?: string }>, inside: string[] = []) {
	const asked: string[] = [];
	const net: Net = {
		fetch: (async (input: string) => {
			asked.push(input);
			const page = pages[input];
			if (!page) return new Response("no", { status: 404 });
			return new Response(page.body ?? "x", { status: page.status ?? (page.location ? 302 : 200), headers: { "content-type": page.type ?? "text/html; charset=utf-8", ...(page.location ? { location: page.location } : {}) } });
		}) as unknown as typeof fetch,
		async check(url) {
			if (inside.some((host) => url.includes(host))) throw new Error("not public");
		},
	};
	return { net, asked };
}
const page = (video: string) => ({ body: `<html><head><meta property="og:title" content="x"/><meta property="og:video" content="${video}"/></head></html>` });
const mp4 = { type: "video/mp4" };

test("TikTok videos and Reels are recognised, without what the share button added", () => {
	assert.deepEqual(videoLink(`https://www.tiktok.com${TIKTOK}?_t=abc&_r=1`), { kind: "TikTok", path: TIKTOK });
	assert.deepEqual(videoLink("https://www.instagram.com/reel/CDUMkliABpa/?igsh=xyz"), { kind: "Reel", path: "/reel/CDUMkliABpa/" });
	assert.deepEqual(videoLink("https://instagram.com/some.one/reels/Chunk8-jurw"), { kind: "Reel", path: "/reel/Chunk8-jurw/" });
	for (const other of ["https://www.tiktok.com/@scout2015", "https://www.instagram.com/p/abc/", "https://www.instagram.com/reels/audio/123/", "https://tiktok.com.evil.example/@a/video/1", "https://nottiktok.com/@a/video/1", "https://tnktok.com/@a/video/1", "https://youtu.be/x"])
		assert.equal(videoLink(other), undefined, other);
	assert.ok(shortLink("https://vm.tiktok.com/ZSe4FqkKd/") && shortLink("https://www.tiktok.com/t/ZTRC5xgJp/") && shortLink("https://www.instagram.com/share/reel/BAx_1"));
	assert.ok(!shortLink("https://www.tiktok.com/@scout2015") && !shortLink("https://example.com/t/abc"));
});

test("links in code or <> are left alone, and spoilers are noticed", () => {
	assert.deepEqual(linksIn("see <https://a.example/1> `https://a.example/2` ```\nhttps://a.example/3\n``` https://a.example/4, and ||https://a.example/5||"), [
		{ url: "https://a.example/4", spoiler: false },
		{ url: "https://a.example/5", spoiler: true },
	]);
});

/** Posts one message in a pretend server and returns what the bot did about it. */
async function post(content: string, options: { net?: Net; get?: GetVideo; bot?: boolean; dm?: boolean; may?: bigint[]; off?: boolean; tier?: number; refuseFiles?: boolean } = {}) {
	const did: string[] = [];
	let heard: (message: unknown) => void = () => {};
	setupVideoEmbeds({ on: (_event: string, listener: typeof heard) => (heard = listener) } as never, () => !options.off, options.get, options.net ?? web({}).net);
	heard({
		content,
		author: { bot: Boolean(options.bot) },
		inGuild: () => !options.dm,
		guild: { premiumTier: options.tier ?? 0, members: { me: {} } },
		channel: { sendTyping: async () => {}, permissionsFor: () => ({ has: (flag: bigint) => (options.may ?? [PermissionFlagsBits.AttachFiles]).includes(flag) }) },
		reply: async (payload: { content?: string; files?: Array<{ name: string; attachment: Buffer }>; allowedMentions: unknown }) => {
			assert.deepEqual(payload.allowedMentions, { parse: [], repliedUser: false });
			if (payload.files && options.refuseFiles) throw new Error("Request entity too large");
			did.push(payload.files ? `file ${payload.files[0].name} ${payload.files[0].attachment}` : payload.content!);
		},
		suppressEmbeds: async (value: boolean) => did.push(`suppress ${value}`),
	});
	await new Promise((done) => setTimeout(done, 40));
	return did;
}
const file = async () => ({ data: Buffer.from("mp4"), name: "video.mp4" });
const both = [PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ManageMessages];

test("a video is posted as a file, from its plain address, and the dead preview goes", async () => {
	const wanted: Array<[string, number]> = [];
	const get: GetVideo = async (url, limit) => {
		wanted.push([url, limit]);
		return file();
	};
	assert.deepEqual(await post(`lol https://www.tiktok.com${TIKTOK}?_t=1`, { get, may: both }), ["file video.mp4 mp4", "suppress true"]);
	assert.deepEqual(await post("||https://www.instagram.com/reel/CDUMkliABpa/?igsh=x|| https://youtu.be/x", { get, may: both, tier: 2 }), ["file SPOILER_video.mp4 mp4"], "a spoiler stays one, and the YouTube link keeps its preview");
	assert.deepEqual(wanted, [[`https://www.tiktok.com${TIKTOK}`, uploadLimit(0)], ["https://www.instagram.com/reel/CDUMkliABpa/", uploadLimit(2)]]);
	assert.ok(uploadLimit(0) < 20 * 1024 * 1024 && uploadLimit(2) < 50 * 1024 * 1024 && uploadLimit(3) === uploadLimit(2));
	assert.deepEqual(await post(`https://www.tiktok.com${TIKTOK} https://www.tiktok.com${TIKTOK}?again=1`, { get, may: both }), ["file video.mp4 mp4", "suppress true"], "the same one twice is posted once");
});

test("no file, no permission or a refused upload: a service's link instead", async () => {
	const service = `https://${SERVICES.TikTok[0]}${TIKTOK}`;
	const { net } = web({ [service]: page("https://cdn.example/v.mp4"), "https://cdn.example/v.mp4": mp4 });
	const link = [`[TikTok](${service})`];
	const url = `https://www.tiktok.com${TIKTOK}`;
	assert.deepEqual(await post(url, { net }), link);
	assert.deepEqual(await post(url, { net, get: async () => undefined }), link);
	assert.deepEqual(await post(url, { net, get: async () => Promise.reject(new Error("broken")) }), link);
	assert.deepEqual(await post(url, { net, get: file, refuseFiles: true }), link);
	assert.deepEqual(await post(url, { net, get: async () => assert.fail("not asked"), may: [] }), link, "may not attach files");
});

test("the first service that really plays the video is posted", async () => {
	const { net } = web({
		// Shut down: a page with a notice and no video.
		[`https://${SERVICES.TikTok[0]}${TIKTOK}`]: { body: '<meta content="Notice" property="og:title" />' },
		[`https://${SERVICES.TikTok[1]}${TIKTOK}`]: { location: "https://cdn.example/v.mp4" },
		"https://cdn.example/v.mp4": mp4,
	});
	assert.deepEqual(await post(`https://www.tiktok.com${TIKTOK}?_t=1`, { net }), [`[TikTok](https://${SERVICES.TikTok[1]}${TIKTOK})`]);
});

test("a still picture instead of the video doesn't count, and a relative video address is posted directly", async () => {
	const reel = "/reel/CDUMkliABpa/";
	const [first, second] = SERVICES.Reel;
	const { net } = web({
		[`https://${first}${reel}`]: { location: "https://cdn.example/still.jpg" },
		"https://cdn.example/still.jpg": { type: "image/jpeg" },
		[`https://${second}${reel}`]: page("/videos/CDUMkliABpa/1?audio=1&amp;x=2"),
		[`https://${second}/videos/CDUMkliABpa/1?audio=1&x=2`]: { location: "https://cdn.example/v.mp4" },
		"https://cdn.example/v.mp4": mp4,
	});
	assert.deepEqual(await post("||https://www.instagram.com/reels/CDUMkliABpa/||", { net }), [`||[Reel](https://${second}/videos/CDUMkliABpa/1?audio=1&x=2)||`]);
	assert.equal(pageVideo("<meta property='og:video' content=''>"), undefined);
});

test("nothing that plays: no answer, and nothing inside the home network is asked", async () => {
	const { net, asked } = web({ [`https://${SERVICES.TikTok[0]}${TIKTOK}`]: { location: "http://homeassistant:8123/x.mp4" }, "http://homeassistant:8123/x.mp4": mp4 }, ["homeassistant"]);
	assert.deepEqual(await post(`https://www.tiktok.com${TIKTOK}`, { net }), []);
	assert.ok(!asked.some((url) => url.includes("homeassistant")));
	const quiet = web({});
	assert.deepEqual(await post("https://youtu.be/x and hello", { net: quiet.net, get: async () => assert.fail("not asked") }), []);
	assert.deepEqual(quiet.asked, [], "other links are never looked at");
});

test("a short link is followed on TikTok's own addresses only", async () => {
	const urls: string[] = [];
	const get: GetVideo = async (url) => {
		urls.push(url);
		return file();
	};
	const good = web({ "https://vm.tiktok.com/ZSe4/": { location: `https://www.tiktok.com${TIKTOK}?_r=1` } });
	assert.deepEqual(await post("https://vm.tiktok.com/ZSe4/", { net: good.net, get }), ["file video.mp4 mp4"]);
	assert.deepEqual(urls, [`https://www.tiktok.com${TIKTOK}`]);
	const away = web({ "https://vm.tiktok.com/ZSe4/": { location: "https://evil.example/a" }, "https://evil.example/a": { location: `https://www.tiktok.com${TIKTOK}` } });
	assert.deepEqual(await post("https://vm.tiktok.com/ZSe4/", { net: away.net, get }), []);
	assert.deepEqual(away.asked, ["https://vm.tiktok.com/ZSe4/"]);
});

test("servers only, never for bots, and off when switched off", async () => {
	const url = `https://www.tiktok.com${TIKTOK}`;
	assert.deepEqual(await post(url, { get: file, bot: true }), []);
	assert.deepEqual(await post(url, { get: file, dm: true }), []);
	assert.deepEqual(await post(url, { get: file, off: true }), []);
});
