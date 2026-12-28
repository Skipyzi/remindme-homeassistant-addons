import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync("public/harness.html", "utf8");
const app = readFileSync("public/app.js", "utf8");

test("the console is laid out like Duet: one chat, Tasks and Made in tabs, and the ledger as History", () => {
	assert.match(html, /class="rm-tabbar"/);
	for (const tab of ["chat", "tasks", "made"]) assert.match(html, new RegExp(`@click="goTab\\('${tab}'\\)"`), tab);
	assert.match(html, /aria-label="Needs you"/);
	assert.match(html, /aria-label="Working on"/);
	assert.match(html, /aria-label="Coming up"/);
	assert.match(html, /class="rm-compose"/);
	assert.match(html, /class="rm-thread"/);
	assert.doesNotMatch(html, /New thread/, "there is one chat; work that takes a while becomes a task");
	assert.match(html, /id="history-title"/);
	assert.match(html, /class="rm-ledger"/);
	assert.match(html, /class="rm-now"/);
	for (const tab of ["Everything", "Coming up", "What it did", "Messages"]) assert.match(app, new RegExp(`label: "${tab}"`));
	assert.match(app, /fetch\("\.\/api\/inbox"/);
	assert.match(app, /\.\/api\/threads\/\$\{FEED\}\/messages/);
	assert.match(app, /"\.\/api\/ledger"/);
	assert.doesNotMatch(app, /"\.\/api\/chat"/, "the single console chat is gone; every request is a thread");
});

test("the old dev-harness pieces are gone from the page", () => {
	for (const gone of ["tok/s", "first signal", "Model instruments", "scanlines", "artifact-panel", "thinking-select", "model-cookbook", "endpoints.js"])
		assert.doesNotMatch(html, new RegExp(gone), gone);
});

test("settings keep every section", () => {
	for (const section of ["AI", "API credits", "Your assistant", "What it may do", "Memory", "Skills", "Connectors", "Phone app", "Discord", "Connected tools", "News", "Price watches", "Scheduled tasks", "Documents"])
		assert.match(app, new RegExp(`label: "${section}", group: `), section);
});

test("settings rows keep every action in the sheet they open", () => {
	// Connectors, tools and skills are one line each; their switches, tests, sign-ins and Remove live in the sheet.
	for (const kind of ["mail", "feed", "dhl", "add-mail", "add-feed", "add-dhl", "icloud", "mcp", "add-mcp", "skill", "add-skill", "skill-preview", "price", "add-price", "task", "add-task", "plan", "admin-key"])
		assert.match(html, new RegExp(`pop\\?\\.kind === '${kind}'`), kind);
	for (const action of ["checkPriceWatch(popWatch)", "removePriceWatch(popWatch)", "setPriceTarget(popWatch", "runTask(popTask)", "deleteTask(popTask)", "addPriceWatch()", "addTask()", "testConnector(popConnector)", "removeConnector(popConnector)", "signInGoogle($event, popConnector.values.address)", "testMcp(popServer)", "deleteMcp(popServer)", "signInMcp($event, popServer)", "deleteSkill(popSkill)", "importSkill()", "saveCreditPlan()", "addFromDirectory(entry)", "findSkills()"])
		assert.ok(html.includes(action), action);
	assert.doesNotMatch(html, /class="rm-flag(s)?[ "][^>]*>(instructions only|needs scripts)/, "skill tags aren't the capitalised confirm flag");
});

test("every settings section uses switches, not the old checkboxes", () => {
	const start = html.indexOf('aria-labelledby="settings-title"');
	const end = html.lastIndexOf("</body>");
	const settings = html.slice(start, end);
	assert.ok(start > 0 && end > start);
	assert.doesNotMatch(settings, /type="checkbox"/, "switches, not checkboxes");
	assert.doesNotMatch(settings, /class="rm-tag"/, "no capitalised tags");
	for (const toggle of ["setLearning(!memory.learn)", "setDiscordMessages(!discord.messages)", "saveNews({ on: !news.on }", "toggleNewsSource(source.id, !news.sources.includes(source.id))", "toggleOwnFeed(feed, !feed.news)", "pushOn ? disablePush() : enablePush()", "chooseHaPhone({ liveActivities: !haPhone.liveActivities })"])
		assert.ok(settings.includes(toggle), toggle);
});

test("answers render through the DOM-building markdown renderer, never as HTML", () => {
	assert.match(app, /RemindMeRichText\.render\(element, text\)/);
	assert.doesNotMatch(app, /innerHTML/);
	assert.doesNotMatch(html, /x-html/);
});

test("the console installs as a phone app with its own notifications", () => {
	const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
	assert.equal(manifest.display, "standalone");
	assert.equal(manifest.start_url, "./");
	assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
	for (const icon of manifest.icons) assert.ok(readFileSync(`public/${icon.src}`).length > 500, icon.src);
	assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
	assert.match(html, /rel="apple-touch-icon"/);
	const worker = readFileSync("public/sw.js", "utf8");
	assert.match(worker, /addEventListener\("push"/);
	assert.match(worker, /addEventListener\("notificationclick"/);
	assert.match(worker, /includes\("\/api\/"\)/, "the API is never cached");
	assert.match(app, /serviceWorker\.register\("\.\/sw\.js"\)/);
	assert.match(app, /hassio_ingress/, "no service worker inside the Home Assistant panel");
});

test("the installed app opens on a splash: iPhone launch images for every screen, and the same splash in the page", () => {
	const startups = [...html.matchAll(/rel="apple-touch-startup-image" media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)[^"]*" href="\.\/(splash\/splash-(\d+)x(\d+)\.png)"/g)];
	assert.ok(startups.length >= 10, `${startups.length} launch images`);
	for (const [, width, height, ratio, path, pixelsWide, pixelsHigh] of startups) {
		assert.equal(Number(pixelsWide), Number(width) * Number(ratio), path);
		assert.equal(Number(pixelsHigh), Number(height) * Number(ratio), path);
		const png = readFileSync(`public/${path}`);
		assert.equal(png.readUInt32BE(16), Number(pixelsWide), `${path} is as wide as its screen`);
		assert.equal(png.readUInt32BE(20), Number(pixelsHigh), `${path} is as tall as its screen`);
	}
	assert.match(html, /class="rm-splash" x-show="splash"/);
	assert.doesNotMatch(html, /<meta name="apple-mobile-web-app-status-bar-style"/, "any status bar style blurs the top of the installed app on iOS 26.1+");
	assert.match(app, /--app-height/);
	assert.match(readFileSync("public/styles.css", "utf8"), /@media \(display-mode: standalone\) \{\s*\.rm-splash/);
});

test("threads have cats, drawn by components/cats.js", () => {
	assert.match(html, /components\/cats\.js/);
	assert.ok(html.indexOf("components/cats.js") < html.indexOf("app.js\""), "cats.js loads before the console script");
	assert.match(html, /drawCat\(\$el, thread\.id/);
	assert.match(app, /catState\(thread\)/);
});

test("models are picked from a table that explains them, not a box of ids", () => {
	assert.match(html, /<table class="rm-models"/);
	assert.match(html, /Older and other models/);
	assert.match(html, /Or type a model's exact name/);
	assert.doesNotMatch(html, /datalist id="ai-models"/);
	assert.match(app, /pickModel\(id\)/);
});

test("Claude on an API key is the only AI: no subscription sign-ins, agents or other providers", () => {
	assert.doesNotMatch(html + app, /api\/ai\/signin|ChatGPT|Codex|OpenAI|account-terminal/);
	const pkg = JSON.parse(readFileSync("package.json", "utf8"));
	for (const gone of ["@anthropic-ai/claude-code", "@openai/codex", "openai"]) assert.ok(!pkg.dependencies[gone], gone);
	const options = readFileSync("config.yaml", "utf8");
	assert.doesNotMatch(options, /openai|ai_provider|chatgpt|codex/i);
	assert.match(options, /anthropic_api_key: password\?/);
});

test("Discord settings can turn off playing TikTok and Reels links", () => {
	assert.match(html, /setVideoEmbeds\(!discord\.videoEmbeds\)/);
	assert.match(app, /"PUT", \{ videoEmbeds: on \}/);
});

test("a task the chat starts shows as its card in the chat, and its news comes back there", () => {
	assert.match(html, /x-for="job in message\.jobs \|\| \[\]"/);
	assert.match(html, /class="rm-task"/);
	assert.match(app, /receipt\.job/);
	assert.match(app, /entry\.threadId/);
});

test("on an iPhone home-screen app, no text sits in iOS 26's blurred top edge", () => {
	const css = readFileSync("public/styles.css", "utf8");
	// Only a copy that draws under the status bar (safe area at the top above 0) keeps the strip clear.
	assert.match(css, /@media \(display-mode: standalone\) \{\s*@supports \(-webkit-touch-callout: none\) \{\s*:root \{\s*--edge-ramp: min\(\d+px, calc\(env\(safe-area-inset-top, 0px\) \* 100\)\);/);
	assert.match(app, /checkHomeScreenCopy\(\)/);
	assert.match(html, /oldHomeCopy && !oldCopyHidden/);
	for (const top of [".rm-bar", ".rm-title", ".rm-sheet-in"]) assert.match(css, new RegExp(`\\${top} \\{[^}]*env\\(safe-area-inset-top\\) \\+ var\\(--edge-ramp\\)`), top);
});

test("the model picker says when the AI can't be reached instead of hiding it", () => {
	assert.match(html, /x-show="aiError"[^>]*x-text="aiError"/);
	assert.match(app, /data\.unreachable/);
});

test("a picture can be pasted or dropped into the message box, not only picked with +", () => {
	assert.match(html, /x-ref="ask" @paste="pastePictures\(\$event\)"/);
	assert.match(html, /@drop\.prevent="dropPictures\(\$event\)"/);
	assert.match(app, /pastePictures\(event\) \{/);
	assert.match(app, /item\.kind === "file"/, "pasted files come from the clipboard's items");
	assert.match(app, /PICTURE_TYPES\.includes\(file\.type\)/);
});

test("your message shows the pictures you sent, and a tap opens one full screen", () => {
	assert.match(html, /class="rm-me-pics"/);
	assert.match(html, /@click="viewing = pictureSrc\(picture\)"/);
	assert.match(html, /class="rm-viewer"/);
	assert.match(html, /x-text="shownText\(message\)"/);
	assert.match(app, /\.\/api\/pictures\/\$\{picture\.id\}/);
	assert.match(app, /pictures: attachments\.map\(\(picture\) => \(\{ src: picture\.dataUrl \}\)\)/, "the picture shows at once, before the Pi has it");
});

test("Settings → Discord says which roles may ask too, and saves them", () => {
	assert.match(html, /x-model="discordRoles"/);
	assert.match(html, /@submit\.prevent="saveGuestRoles\(\)"/);
	assert.match(app, /"\.\/api\/discord", "PUT", \{ guestRoles: this\.discordRoles \}/);
});

test("News is a tab: the day's stories by section, earlier days, and the briefing to listen to", () => {
	assert.match(html, /@click="goTab\('news'\)"/);
	assert.match(app, /const TABS = \["chat", "tasks", "news", "made"\]/);
	assert.match(html, /<section class="rm-view rm-news" x-show="tab === 'news'"/);
	assert.match(html, /x-show="tab !== 'made' && tab !== 'news'"/, "the chat stays out of the News tab");
	assert.match(html, /x-for="day in newsDays"/);
	assert.match(html, /x-for="section in newsShown"/);
	assert.match(html, /@click="toggleStory\(section, index, item\)"/);
	assert.match(app, /"\.\/api\/news\/editions"/);
	assert.match(app, /"\.\/api\/news\/refresh"/);
	// One player for the app, so it plays on with other tabs and the screen off, with lock-screen controls.
	assert.match(html, /<audio x-ref="newsAudio" preload="none"/);
	assert.match(html, /@click="toggleListen\(\)"/);
	assert.match(app, /navigator\.mediaSession\.metadata = new MediaMetadata/);
	assert.match(app, /\/spoken`, "POST"/);
	for (const state of ["making", "failed", "none", "unavailable"]) assert.match(html, new RegExp(`x-show="spokenState === '${state}'"`), state);
	// In the chat the news is its top stories and a way to the tab, not the whole card.
	assert.match(app, /embeds: stories \? undefined : entry\.embeds/);
	assert.match(html, /@click="openNews\(message\.news\)"/);
	assert.match(html, /saveNews\(\{ spoken: !news\.spoken \}/);
	assert.match(html, /@change="saveVoice\(\$event\.target\.value\)"/);
});
