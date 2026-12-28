import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, open, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

/**
 * Gets a TikTok or a Reel as a file, with yt-dlp, so it can be posted as an
 * upload: nothing then depends on somebody else's embed service, and the video
 * stays when the original goes.
 *
 * yt-dlp runs as a user of its own with a clean environment (run.sh, the
 * Dockerfile), one at a time, on addresses built from the video's id only. It
 * has to keep up with the sites, so newer releases are fetched into /data, and
 * used only when yt-dlp's signing key vouches for them. The one the image
 * ships is the fallback.
 */

const RELEASE = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
const RUN_MS = 90_000;
/** Waiting longer than this many videos would answer long after the talk moved on. */
const MAX_WAITING = 8;
const UPDATE_EVERY_MS = 3 * 24 * 60 * 60_000;
/** After a failure an update is looked for sooner, but not on every private video. */
const UPDATE_AFTER_FAILURE_MS = 6 * 60 * 60_000;

export interface VideoFile {
	data: Buffer;
	name: string;
}

export interface DownloadOptions {
	/** Runs yt-dlp's Python as its own user: ["/sbin/su-exec", "videos"]. Empty in tests. */
	as?: string[];
	/** Where that user may write. Emptied at start. */
	work: string;
	/** The yt-dlp the image ships. */
	bundled: string;
	/** Newer ones, kept across restarts, and the copy the user can read. */
	store: string;
	/** yt-dlp's public signing key, for gpgv. */
	key: string;
	fetch?: typeof fetch;
}

/** Every setting comes from here: no config files, and only the two sites' own extractors. */
export function downloadArgs(url: string, folder: string, limit: number, height: number): string[] {
	return [
		"--ignore-config",
		"--no-cache-dir",
		"--no-playlist",
		"--playlist-items", "1",
		"--use-extractors", "TikTok,Instagram",
		"--no-warnings",
		"--quiet",
		"--no-progress",
		"--no-mtime",
		"--socket-timeout", "15",
		"--retries", "2",
		"--max-filesize", String(limit),
		// H.264 in an MP4 plays everywhere Discord runs; nothing is converted, which would keep the Pi busy.
		"--format", "b[vcodec~='^(h264|avc)']/bv[vcodec~='^(h264|avc)']+ba[ext=m4a]/bv[vcodec~='^(h264|avc)']",
		"--format-sort", `res:${height}`,
		"--merge-output-format", "mp4",
		"--output", join(folder, "video.%(ext)s"),
		"--",
		url,
	];
}

export class VideoDownloader {
	private queue: Promise<unknown> = Promise.resolve();
	private waiting = 0;
	private lastUpdate = 0;
	private updating?: Promise<void>;

	constructor(private readonly options: DownloadOptions) {}

	/** Set up when the app ships yt-dlp (YTDLP_PATH). */
	static fromEnv(env: NodeJS.ProcessEnv = process.env): VideoDownloader | undefined {
		if (!env.YTDLP_PATH || !existsSync(env.YTDLP_PATH)) return undefined;
		return new VideoDownloader({
			as: ["/sbin/su-exec", "videos"],
			work: env.VIDEO_WORK_PATH || "/var/lib/remindme-video/work",
			bundled: env.YTDLP_PATH,
			store: env.YTDLP_DATA_PATH || "/data/yt-dlp",
			key: env.YTDLP_KEY_PATH || "/usr/local/share/yt-dlp.gpg",
		});
	}

	/** Clears what a crash left behind, and looks for a newer yt-dlp now and then. */
	async start(): Promise<void> {
		for (const name of await readdir(this.options.work).catch(() => [])) await rm(join(this.options.work, name), { recursive: true, force: true });
		await this.update(0);
		setInterval(() => void this.update(UPDATE_EVERY_MS), 60 * 60_000).unref();
	}

	/** The video as a file of at most `limit` bytes, or undefined when it can't be had. */
	get(url: string, limit: number): Promise<VideoFile | undefined> {
		if (this.waiting >= MAX_WAITING) return Promise.resolve(undefined);
		this.waiting++;
		const turn = this.queue.then(() => this.download(url, limit)).finally(() => this.waiting--);
		this.queue = turn.catch(() => {});
		return turn;
	}

	private async download(url: string, limit: number): Promise<VideoFile | undefined> {
		// Too big at 720p: once more, smaller.
		for (const height of [720, 480]) {
			const result = await this.run(url, limit, height);
			if (result.file) return result.file;
			if (result.error) {
				console.warn("yt-dlp:", result.error);
				// The site may have changed: a newer yt-dlp is there for the next one.
				void this.update(UPDATE_AFTER_FAILURE_MS);
				return undefined;
			}
		}
		return undefined;
	}

	private async run(url: string, limit: number, height: number): Promise<{ file?: VideoFile; error?: string }> {
		const folder = await mkdtemp(join(this.options.work, "v-"));
		try {
			// Its own user writes here; nobody else needs to look.
			if (this.options.as?.length) await chmod(folder, 0o777);
			const problem = await this.exec([await this.tool(), ...downloadArgs(url, folder, limit, height)], folder);
			if (problem !== undefined) return { error: problem };
			const data = await readPlain(join(folder, "video.mp4"), limit);
			// Nothing written: it was over the limit, which yt-dlp doesn't count as an error.
			return data ? { file: { data, name: "video.mp4" } } : {};
		} finally {
			await rm(folder, { recursive: true, force: true }).catch(() => {});
		}
	}

	/** Runs Python on a yt-dlp; undefined when it worked, or its last words. */
	private exec(args: string[], home: string): Promise<string | undefined> {
		const [command, ...rest] = [...(this.options.as || []), "/usr/bin/python3", ...args];
		return new Promise((done) => {
			// A group of its own, so ffmpeg goes with it. Nothing from RemindMe's environment: no tokens or keys.
			const child = spawn(command, rest, { cwd: "/", detached: true, stdio: ["ignore", "ignore", "pipe"], env: { HOME: home, TMPDIR: home, PATH: "/usr/bin:/bin", LANG: "C.UTF-8", PYTHONDONTWRITEBYTECODE: "1" } });
			let said = "";
			let late = false;
			child.stderr.on("data", (chunk: Buffer) => (said = (said + chunk).slice(-2_000)));
			const timer = setTimeout(() => {
				late = true;
				try {
					process.kill(-child.pid!, "SIGKILL");
				} catch {
					// Already gone.
				}
			}, RUN_MS);
			child.on("error", (error) => {
				clearTimeout(timer);
				done(error.message);
			});
			child.on("close", (code) => {
				clearTimeout(timer);
				done(late ? "took too long" : code === 0 ? undefined : said.trim().split("\n").pop()?.slice(0, 300) || `stopped with ${code}`);
			});
		});
	}

	private get newer(): string {
		return join(dirname(this.options.work), "yt-dlp");
	}

	private async tool(): Promise<string> {
		return existsSync(this.newer) ? this.newer : this.options.bundled;
	}

	/** Looks for a newer release unless that was done less than `age` ago. */
	update(age: number): Promise<void> {
		if (this.updating) return this.updating;
		if (age && Date.now() - this.lastUpdate < age) return Promise.resolve();
		this.lastUpdate = Date.now();
		this.updating = this.fetchNewer()
			.catch((error) => console.warn("Could not update yt-dlp:", error instanceof Error ? error.message : error))
			.finally(() => (this.updating = undefined));
		return this.updating;
	}

	private async fetchNewer(): Promise<void> {
		const { store, key } = this.options;
		await mkdir(store, { recursive: true });
		const at = (name: string) => join(store, name);
		// The one from last time first, so a restart without internet still has it.
		if (!existsSync(this.newer)) await this.install().catch(() => {});
		const get = async (name: string) => {
			const response = await (this.options.fetch || fetch)(`${RELEASE}/${name}`, { signal: AbortSignal.timeout(60_000) });
			if (!response.ok) throw new Error(`${name}: ${response.status}`);
			return Buffer.from(await response.arrayBuffer());
		};
		const sums = await get("SHA2-256SUMS");
		if (existsSync(this.newer) && sums.equals(await readFile(at("SHA2-256SUMS")).catch(() => Buffer.alloc(0)))) return;
		await writeFile(at("new.sums"), sums);
		await writeFile(at("new.sig"), await get("SHA2-256SUMS.sig"));
		await promisify(execFile)("gpgv", ["--keyring", key, at("new.sig"), at("new.sums")], { timeout: 15_000 });
		const file = await get("yt-dlp");
		if (createHash("sha256").update(file).digest("hex") !== checksum(sums.toString())) throw new Error("the download doesn't match its checksum");
		await writeFile(at("yt-dlp"), file);
		await rename(at("new.sums"), at("SHA2-256SUMS"));
		await rm(at("new.sig"), { force: true });
		await this.install();
		console.log("yt-dlp was updated.");
	}

	/** Copies the stored release to where yt-dlp's user can read it: /data is closed to everyone but root. */
	private async install(): Promise<void> {
		const file = await readFile(join(this.options.store, "yt-dlp"));
		if (createHash("sha256").update(file).digest("hex") !== checksum(await readFile(join(this.options.store, "SHA2-256SUMS"), "utf8"))) throw new Error("the stored yt-dlp is damaged");
		await writeFile(`${this.newer}.new`, file, { mode: 0o644 });
		const problem = await this.exec([`${this.newer}.new`, "--ignore-config", "--version"], this.options.work);
		if (problem !== undefined) throw new Error(`the new version doesn't start: ${problem}`);
		await rename(`${this.newer}.new`, this.newer);
	}
}

/** A real file's contents up to a size. Never through a link, which could name one of RemindMe's own files. */
export async function readPlain(path: string, limit: number): Promise<Buffer | undefined> {
	const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => undefined);
	if (!file) return undefined;
	try {
		const info = await file.stat();
		return info.isFile() && info.nlink === 1 && info.size > 0 && info.size <= limit ? await file.readFile() : undefined;
	} finally {
		await file.close();
	}
}

/** The plain `yt-dlp` file's checksum in a SHA2-256SUMS list. */
export function checksum(sums: string): string | undefined {
	return /^([0-9a-f]{64}) [ *]yt-dlp$/m.exec(sums)?.[1];
}
