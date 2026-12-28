import { Client, GatewayIntentBits, Partials } from "discord.js";
import { config, validateConfig } from "./config";
import { setupCommands } from "./commands";
import { startPresenceMonitor } from "./presence";
import { setupAssistantChat, type ChatDeps } from "./discord/assistantChat";
import { OwnerMessenger } from "./discord/messenger";
import { IdentitySync, type Identity } from "./discord/identity";
import { VideoDownloader } from "./discord/videoDownload";
import { setupVideoEmbeds } from "./discord/videoEmbeds";
import { startT3Bridge } from "./t3bridge/discord";

/**
 * The Discord side: slash commands and the assistant in DMs. Returns the
 * messenger that brief, nudges and reminders use when Discord is wanted, or
 * undefined when no bot token is set (everything else works without it).
 */
export function startBot(deps: ChatDeps & { identity?: Identity; videoEmbeds?: () => boolean }): OwnerMessenger | undefined {
	const errors = validateConfig();
	if (errors.length > 0) {
		console.warn(`Discord is off: ${errors.join("; ")}. The console still works.`);
		return undefined;
	}

	console.log("Starting Discord bot...");

	const client = new Client({
		intents: [
			GatewayIntentBits.Guilds,
			GatewayIntentBits.GuildMessages,
			GatewayIntentBits.MessageContent,
			GatewayIntentBits.DirectMessages,
		],
		// DMs arrive on channels the bot has not cached; without this they are dropped.
		partials: [Partials.Channel, Partials.Message],
		// The usual 15 seconds are too short to upload a video from home.
		rest: { timeout: 120_000 },
	});

	// Discord → T3 Code (src/t3bridge): off unless t3_mcp_url and t3_token are set.
	// Long answers are shortened by the assistant without tools, on its cheapest model.
	const t3 = startT3Bridge(client, (prompt) => deps.assistant.quick(prompt, undefined, { cheap: true }));
	setupCommands(client, t3);
	setupAssistantChat(client, t3 ? { ...deps, t3Mention: (message, prompt) => t3.onMention(message, prompt) } : deps);
	// TikTok and Reels links in servers get a reply that plays.
	if (deps.videoEmbeds) {
		const videos = VideoDownloader.fromEnv();
		void videos?.start().catch((error) => console.warn("Video downloads:", error instanceof Error ? error.message : error));
		setupVideoEmbeds(client, deps.videoEmbeds, videos && ((url, limit) => videos.get(url, limit)));
	}
	// The bot goes by the assistant's name and wears its cat.
	if (deps.identity) new IdentitySync(client, deps.identity).start();
	const messenger = new OwnerMessenger(client, config.ownerId, deps.chats);

	client.login(config.token).catch((error) => console.error("Discord login failed:", error));

	client.once("clientReady", async () => {
		if (client.user) {
			console.log(`Logged in as ${client.user.tag}`);
			await startPresenceMonitor(client);
		}
	});

	client.on("error", (error: Error) => {
		console.error("Client error:", error);
	});
	return messenger;
}
