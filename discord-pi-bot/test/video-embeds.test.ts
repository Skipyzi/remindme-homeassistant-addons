import assert from "node:assert/strict";
import test from "node:test";
import { PermissionFlagsBits } from "discord.js";
import { type Net, SERVICES, linksIn, pageVideo, setupVideoEmbeds, shortLink, videoLink, videoReply } from "../src/discord/videoEmbeds.ts";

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

test("the first service that really plays the video is posted", async () => {
	const { net } = web({
		// Shut down: a page with a notice and no video.
		[`https://${SERVICES.TikTok[0]}${TIKTOK}`]: { body: '<meta content="Notice" property="og:title" />' },
		[`https://${SERVICES.TikTok[1]}${TIKTOK}`]: { location: "https://cdn.example/v.mp4" },
		"https://cdn.example/v.mp4": mp4,
	});
	assert.deepEqual(await videoReply(`lol https://www.tiktok.com${TIKTOK}?_t=1`, net), { text: `[TikTok](https://${SERVICES.TikTok[1]}${TIKTOK})`, all: true });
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
	const reply = await videoReply(`||https://www.instagram.com/reels/CDUMkliABpa/|| and https://youtu.be/x`, net);
	assert.match(reply!.text, new RegExp(`^\\|\\|\\[Reel\\]\\(https://${second}/videos/CDUMkliABpa/1\\?audio=1&x=2\\)\\|\\|$`), "still a spoiler");
	assert.equal(reply!.all, false, "the YouTube link keeps its preview");
	assert.equal(pageVideo("<meta property='og:video' content=''>"), undefined);
});

test("nothing that plays: no answer, and nothing inside the home network is asked", async () => {
	const { net, asked } = web({ [`https://${SERVICES.TikTok[0]}${TIKTOK}`]: { location: "http://homeassistant:8123/x.mp4" }, "http://homeassistant:8123/x.mp4": mp4 }, ["homeassistant"]);
	assert.equal(await videoReply(`https://www.tiktok.com${TIKTOK}`, net), undefined);
	assert.ok(!asked.some((url) => url.includes("homeassistant")));
	const quiet = web({});
	assert.equal(await videoReply("https://youtu.be/x and hello", quiet.net), undefined);
	assert.deepEqual(quiet.asked, [], "other links are never looked at");
});

test("a short link is followed on TikTok's own addresses only", async () => {
	const service = `https://${SERVICES.TikTok[0]}${TIKTOK}`;
	const good = web({ "https://vm.tiktok.com/ZSe4/": { location: `https://www.tiktok.com${TIKTOK}?_r=1` }, [service]: page("https://cdn.example/v.mp4"), "https://cdn.example/v.mp4": mp4 });
	assert.equal((await videoReply("https://vm.tiktok.com/ZSe4/", good.net))?.text, `[TikTok](${service})`);
	const away = web({ "https://vm.tiktok.com/ZSe4/": { location: "https://evil.example/a" }, "https://evil.example/a": { location: `https://www.tiktok.com${TIKTOK}` } });
	assert.equal(await videoReply("https://vm.tiktok.com/ZSe4/", away.net), undefined);
	assert.deepEqual(away.asked, ["https://vm.tiktok.com/ZSe4/"]);
});

test("on Discord: servers only, never for bots, off when switched off, and the dead preview goes", async () => {
	const service = `https://${SERVICES.TikTok[0]}${TIKTOK}`;
	const { net } = web({ [service]: page("https://cdn.example/v.mp4"), "https://cdn.example/v.mp4": mp4 });
	let listener: (message: unknown) => void = () => {};
	let on = true;
	setupVideoEmbeds({ on: (_event: string, heard: typeof listener) => (listener = heard) } as never, () => on, net);
	const post = async (options: { bot?: boolean; dm?: boolean; may?: boolean } = {}) => {
		const did: unknown[] = [];
		listener({
			content: `https://www.tiktok.com${TIKTOK}`,
			author: { bot: Boolean(options.bot) },
			inGuild: () => !options.dm,
			guild: { members: { me: {} } },
			channel: { permissionsFor: () => ({ has: (flag: bigint) => Boolean(options.may) && flag === PermissionFlagsBits.ManageMessages }) },
			reply: async (payload: unknown) => did.push(payload),
			suppressEmbeds: async (value: boolean) => did.push(`suppress ${value}`),
		});
		await new Promise((done) => setTimeout(done, 40));
		return did;
	};
	const answer = { content: `[TikTok](${service})`, allowedMentions: { parse: [], repliedUser: false } };
	assert.deepEqual(await post(), [answer]);
	assert.deepEqual(await post({ may: true }), [answer, "suppress true"]);
	assert.deepEqual(await post({ bot: true }), []);
	assert.deepEqual(await post({ dm: true }), []);
	on = false;
	assert.deepEqual(await post(), []);
});
