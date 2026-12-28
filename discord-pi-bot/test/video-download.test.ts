import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { VideoDownloader, checksum, downloadArgs, readPlain } from "../src/discord/videoDownload.ts";

/** A pretend yt-dlp in Python: what it does depends on the address it's given. */
const FAKE = `
import os, sys, time
url = sys.argv[-1]
out = sys.argv[sys.argv.index("--output") + 1].replace("%(ext)s", "mp4")
height = sys.argv[sys.argv.index("--format-sort") + 1]
if "private" in url: sys.exit("ERROR: [Instagram] This content isn't available to everyone")
if "secret" in url: open(out, "w").write(",".join(sorted(k for k in os.environ if "TOKEN" in k or "KEY" in k)) or "clean")
elif "big" in url and height == "res:720": pass
elif "link" in url: os.symlink("/etc/passwd", out)
else: open(out, "w").write(height)
`;

function downloader() {
	const root = mkdtempSync(join(tmpdir(), "video-"));
	const work = join(root, "work");
	mkdirSync(work);
	writeFileSync(join(root, "bundled"), FAKE);
	const offline = (async () => new Response("no", { status: 503 })) as unknown as typeof fetch;
	return { work, videos: new VideoDownloader({ work, bundled: join(root, "bundled"), store: join(root, "store"), key: join(root, "key"), fetch: offline }) };
}

test("a video comes back as a file, smaller when it was too big, and nothing stays on disk", async () => {
	process.env.DISCORD_BOT_TOKEN ??= "x";
	const { work, videos } = downloader();
	assert.equal((await videos.get("https://www.tiktok.com/@a/video/1", 1_000))?.data.toString(), "res:720");
	assert.equal((await videos.get("https://www.tiktok.com/@a/video/big", 1_000))?.data.toString(), "res:480");
	assert.equal(await videos.get("https://www.instagram.com/reel/private/", 1_000), undefined);
	assert.equal(await videos.get("https://www.instagram.com/reel/link/", 100_000), undefined, "a link to another file is never read");
	assert.equal((await videos.get("https://www.tiktok.com/@a/video/secret", 1_000))?.data.toString(), "clean", "no tokens or keys reach it");
	assert.deepEqual(readdirSync(work), []);
	const many = await Promise.all(Array.from({ length: 12 }, () => videos.get("https://www.tiktok.com/@a/video/1", 1_000)));
	assert.equal(many.filter(Boolean).length, 8, "a flood is cut off");
});

test("only plain files within the limit are read", async () => {
	const folder = mkdtempSync(join(tmpdir(), "plain-"));
	const at = (name: string) => join(folder, name);
	writeFileSync(at("a"), "12345");
	assert.equal((await readPlain(at("a"), 5))?.toString(), "12345");
	assert.equal(await readPlain(at("a"), 4), undefined);
	symlinkSync(at("a"), at("soft"));
	assert.equal(await readPlain(at("soft"), 5), undefined);
	linkSync(at("a"), at("hard"));
	assert.equal(await readPlain(at("hard"), 5), undefined);
	assert.equal(await readPlain(at("none"), 5), undefined);
});

test("yt-dlp gets fixed settings and an address that can't be read as one", () => {
	const args = downloadArgs("https://www.tiktok.com/@a/video/1", "/w", 10, 720);
	assert.equal(args[0], "--ignore-config");
	assert.deepEqual(args.slice(-2), ["--", "https://www.tiktok.com/@a/video/1"]);
	assert.equal(args[args.indexOf("--use-extractors") + 1], "TikTok,Instagram");
	const sum = "a".repeat(64);
	assert.equal(checksum(`${"b".repeat(64)}  yt-dlp.exe\n${sum}  yt-dlp\n`), sum);
	assert.equal(checksum("nothing"), undefined);
});
