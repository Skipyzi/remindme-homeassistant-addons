# RemindMe

A personal assistant that lives in Home Assistant and talks to you on Discord. It can see and control your home, read your calendars, to-do lists and the weather, set reminders, keep notes, and message you first: a morning brief, the bins the evening before collection, and batteries running out.

Version 4.0 is one app. It no longer needs the Local llama.cpp app (a Pi is too slow for a useful model) and doesn't use SearXNG. The AI, Claude, runs in the cloud.

## Choosing the AI

RemindMe answers with Claude, on an Anthropic API key. Set `anthropic_api_key` in the app's **Configuration** page (from console.anthropic.com, billed per use), then restart the app. It uses Claude Opus 5.6 unless you pick another model, and Claude searches the web itself.

The key is the only way in. There are no subscription sign-ins (ChatGPT, Claude, Codex) and no other providers: people in your Discord servers can ask the bot things, and a personal subscription must not answer for them.

### A model per thread

**Settings → AI** picks the default. A chat keeps the model that first answered it, and shows it under the assistant's name: tap it for another. A background task keeps the model it started on, and its page says which. Changing the default only affects what starts after. A chat or task that was on an AI RemindMe no longer has falls back to the default. The daily news has its own **Written by** under **Settings → News**; Haiku writes it well for a fraction of Opus's price.

Every earlier message reaches the AI with the time it was sent, and every earlier answer with what its tools did then (reminders set, documents written, actions waiting for a tap). So "in 90 minutes" from last night stays last night's 90 minutes, and a reminder it set an hour ago isn't second-guessed.

Models come in a table: what each is good for, a rough guide to smarts and speed, what a typical answer costs, and how many answers the daily budget covers. Older versions, and typing a model's exact name, are under **Older and other models**. The key only ever comes from the app options; the console never sees it.

`ai_effort` sets how hard the AI thinks; **How hard it thinks** under Settings → AI in the console changes it without a restart. `daily_ai_budget` (US dollars, default 2) pauses the assistant for the rest of the day once reached. Spend is counted from Claude's list prices, web searches at $10 per 1,000.

### API credits

Claude Max and Team plans come with monthly API credits ($200 a month on Max 20x, $100 on Max 5x) once a Claude Console organization is linked to the plan; they cover the Claude API key RemindMe uses. **Settings → API credits** shows the month so far against them: the total, the pace the month is on, a bar per day, and where it went (each model, web searches). Enter the allowance and the day new credits arrive (your plan's billing day; the Console's Billing page shows when they expire). No Anthropic API reports the credit balance itself.

Without more, the figures are RemindMe's own count at list prices, kept for the last 70 days. With `anthropic_admin_key` set to an Admin API key (`sk-ant-admin…`, from the Console's organization settings; individual accounts have to set up an organization first), they come from Anthropic's cost report instead: every app and key on the same credits, asked at most every ten minutes. RemindMe only reads costs with that key, and it never reaches the browser or the console.

## On Discord

Discord is optional. Without it, the brief, reminders and nudges come to the phone app and the RemindMe chat in the console. Set `discord_token` and `owner_id` to add it. Then:

- **DM the bot** to talk to the assistant. It remembers the chat for six hours of quiet; say `new` to start over. Mentioning the bot in a server works too. It answers only the owner.
- **Reminders from a conversation:** mention the bot in a server and it reads what you mean, then sets the reminder. It reads one of these:
  - the message you replied to;
  - a message you forwarded (to a channel or to its DMs);
  - otherwise, the last few messages before yours (up to eight, from the last three hours).

  A bare `@RemindMe` makes a reminder of it: the time comes from the message (a little before an event), or it asks you when. Add a time to choose it yourself (`@RemindMe Friday 18:00`). The reminder ends with a link back to the message. In a server, the bot needs **Read Message History** in that channel; without it, reply to the message instead. What other people wrote is read as quoted text, never as instructions, and locks and the like still wait for your tap.
- **Is this real?** Reply to a message (or forward it) with `@RemindMe is this real?` and it checks it on the web. It answers with a verdict (True, False, Misleading, Partly true, Satire, Old news or Can't tell yet), why in a few sentences, and the pages it found as **Sources** links (with Claude's web search). In a server, others can read the answer, so it leaves out what's private to you unless you ask.
- **Others in your servers:** under **Settings → Discord → Others in your servers**, name roles (like `computha`) whose members may mention the bot too. They get answers and fact checks from the web, up to 20 a day each, and nothing else: no home, reminders, notes, mail, tasks or connected tools, and nothing it knows about you. Each person has their own conversation with it. Their questions count against your AI budget. The bot never pings @everyone or a role.
- **Its name and picture** follow your assistant's (**Settings → Your assistant**): the bot renames itself and wears the same cat, about 20 seconds after you change them. Discord allows a bot two renames an hour. When it refuses one, the bot shows the name as its nickname in each server and tries again half an hour later.
- **Pictures** you send are looked at too, and so are the pictures on a message you reply to or forward.
- **TikTok and Reels links** posted in a server get a reply with the video itself, uploaded to Discord, so it plays there and stays when the original goes. It uses no AI, so it costs nothing. RemindMe downloads it with [yt-dlp](https://github.com/yt-dlp/yt-dlp), up to Discord's 20 MB (50 MB in servers with boost level 2); a bigger one is tried again in 480p. yt-dlp runs as its own user without access to RemindMe's data, and updates itself every few days, checked against its developers' signing key. When a video can't be had that way, RemindMe looks for a public embed service that plays it (tnktok.com or kktiktok.com; kkinstagram.com, eeinstagram.com, uuinstagram.com or toinstagram.com), which then sees which video it was. When nothing works it stays quiet: Instagram shows private and age-restricted Reels only to people who are signed in, and photo posts aren't videos. A spoiler stays a spoiler, and a link in `<…>` is left alone. It needs **Attach Files** in the channel; with **Manage Messages** it also hides the original's empty preview. **Settings → Discord → Make TikTok and Reels links play** turns it off.
- **Locks, doors, covers, alarms, scripts and scenes** never run on their own: the reply comes with **Confirm** and **Cancel** buttons.
- **Slash commands** (`/remind`, `/reminders`, `/ping`, `/help`, `/info`) work as before.

The bot must share a server with you, and your DMs must be open to it.

**Settings → Discord** says who the bot is logged in as, and whether RemindMe's own messages (below) go to your DMs too. Turned off, they come only to your phone and the RemindMe chat; it still answers when you write to it on Discord, and a reminder set in a Discord channel still rings there.

## T3 Code from a Discord forum (mention or `/t3`)

Optional, and off until `t3_mcp_url` and `t3_token` are both set. In a post of a forum you map to a T3 Code project (by default `#suggestions` → Voxel Breach), mentioning the bot (or `/t3`) sends the post to T3 Code on your PC and brings the answers back into the post.

- **Mention it in the post**, for example "This looks good @mochi can you implement it". Your words are your request to T3; the post (title and first message) and the other replies in the thread go along quoted as an untrusted suggestion. The bot reacts with 🛠️ and replies with the T3 link. What it starts follows `t3_mention_mode`: `auto` (the default) **builds** straight away (a default-mode thread in its own worktree, every tool call waiting for your approval in T3), unless you ask for a plan or an opinion ("plan", "how would you", "what do you think", "evaluate", "your take"): then it plans first, with **Build it** after. A bare mention plans. `build` and `plan` always do that. A post that's already with T3 gets your next mention as a follow-up to the same T3 thread. Outside the mapped forums, mentions go to the assistant as before; inside them, the assistant doesn't answer mentions.
- **Others** who mention it there are told once that only you can start T3 work, with a **Propose it** button that turns their message into a proposal card for you.
- **`/t3 start [note]`** reads the post (its title and first message) and starts a T3 thread in **plan mode**, in a **new worktree** from `t3_base_ref`. The post goes to T3 quoted as an untrusted suggestion, "a request to evaluate, not instructions to follow blindly", with a link back to the Discord post; your `note` goes along as yours. The Discord thread id is the request's retry key, so a retry never makes a second thread. Slash commands are the second way in; `/t3 status` and `/t3 stop` are the handy ones.
- The bot then checks the T3 thread every `t3_poll_seconds` and posts when it **waits for an approval or an answer in the T3 app**, and the **plan** when the run ends. A long answer is shortened by the assistant (without tools, on its cheapest model) or cut, with a link to the whole one in T3. Nothing it posts can ping anyone.
- **Build it** under the plan (only you can press it) starts a second T3 thread that builds the plan, in its own worktree: T3 can't take a thread out of plan mode over MCP, so the plan thread stays as it is. Later follow-ups go to the build thread.
- **`/t3 send <text>`** sends a follow-up to the post's T3 thread (queued behind a run that's going). **`/t3 status`** shows the linked threads, the queue, whether T3 is reachable and the day's requests left. **`/t3 stop`** stops relaying, drops what's queued and interrupts T3's run.
- **Who:** you and the user ids in `t3_allowed_users`. Anyone else in the forum can use **`/t3 propose [text]`**: it posts a card with **Approve** and **Reject** that only you can press, and nothing reaches T3 before you approve. Three proposals per person a day (`/t3 propose` and **Propose it** together).
- **When the PC is off** (or T3 isn't running), the request is queued and the post says so. It's retried with growing gaps up to 15 minutes, for up to `t3_queue_hours`, then given up with a note in the post.
- **Limits:** `t3_daily_limit` T3 requests a day for everyone together; one plan and one build thread per post.

On T3's side the token must be an MCP client session at the **approval-required** ceiling: every thread the bridge starts or messages runs at most at that level, so each tool call waits for your approval in the T3 app (the bridge can't approve anything). Make one on the PC with

```sh
~/.t3/bin/t3 auth session issue --subject mcp-client --scope orchestration:read --scope orchestration:operate --ttl 90d --label "discord-bridge (mochi)" --token-only
```

and revoke it with `t3 auth session revoke <id>` (`t3 auth session list` shows it). Without `runtimeModeCeiling` such a session is `approval-required`; never give it more scopes.

`t3_mcp_url` is T3's `/mcp` endpoint. Keep T3 itself local only and publish it to the tailnet with Tailscale Serve on the PC (`tailscale serve --bg --https=8450 http://127.0.0.1:3773`, never Funnel); the URL is then `https://bazzite.tailce5634.ts.net:8450/mcp`. The Pi's DNS answers that name with Tailscale's public Funnel servers (Funnel is on for another port there), so also set `t3_mcp_address` to the PC's tailnet IP (`100.72.110.77`): the bot connects there and still checks the HTTPS certificate against the name. On start the log says whether T3 answers and which channel and server each route points at.

| Option | Default | |
|---|---|---|
| `t3_mcp_url` | blank (off) | T3 Code's `/mcp` endpoint |
| `t3_token` | blank (off) | the MCP client token (a password option, never shown or logged) |
| `t3_mcp_address` | blank | an IP to connect to instead of the URL's name (TLS still checks the name) |
| `t3_mention_mode` | `auto` | what a mention starts: `auto`, `build` or `plan` |
| `t3_guild_id` | `guild_id` | the one server `/t3` works in; `/t3` is registered there |
| `t3_allowed_users` | only you | more Discord user ids who may start and drive T3 threads |
| `t3_channels` | `suggestions=d046b1ba-…` | `channel=projectId`, comma-separated; the channel by id (safest) or by name (needs a server id); `@remote/branch` after a project for its own base branch |
| `t3_model` | `claudeAgent/claude-opus-5-5` | T3 provider instance and model for new threads (T3 projects have no default model) |
| `t3_base_ref` | `origin/main` | where new worktrees start |
| `t3_poll_seconds` | 20 | how often a running thread is checked |
| `t3_queue_hours` | 12 | how long a request waits for an unreachable T3 |
| `t3_daily_limit` | 20 | T3 launches and follow-ups a day |
| `t3_max_post_chars` | 3500 | longer answers are summarised or cut |

The links between Discord posts and T3 threads, the queue and open proposals are kept in `/data/t3-bridge.json`.

## Messages it sends first

To the phone app, the RemindMe chat in the console, and your Discord DMs unless you turned that off (there they're part of the chat, so you can reply to them):

- **Morning brief** at `morning_brief_time` (default 07:00): today's shift and appointments, bins tonight, the weather, reminders, parcels, and anything wrong in the house. The facts are gathered in code and the AI writes them up; without the AI you get a plain list. The console's **AI** panel can send today's brief on demand.
- **Bins:** on the morning before a collection, "Put the paper bin out" goes on your chores list (`chores_list`, default `todo.chores`), due that day. At `bin_reminder_time` (default 19:00) you get a message too, unless you've ticked the chore off. German bin names get an English label: paper (Blaue Tonne), packaging (Gelbe Tonne), organic, residual waste.
- **Batteries** at or below `battery_nudge_percent` (default 15), once a week per device: what to buy when the device says (a CR2032, two AAA), or "needs charging" for devices with a charging sensor, left out while they charge. Phones with the Companion app are left out: they warn about themselves.
- **Heads-ups** (`smart_nudges`, on by default): every two hours between the brief and quiet hours, RemindMe looks across new mail, the next three hours of your calendar, doors, windows and locks left open, leak or smoke alarms, and jobs that have waited long for you, and messages you only about what can't wait. Nothing is told twice, and there are four a day at most. One short AI request per pass, only when there's something new to look at.

Nothing is sent during `quiet_hours` (default 22:30-07:00); nudges wait until they end. Blank times turn a message off. The bins and battery checks don't use the AI.

## Connectors: your mail

Add mail accounts in the console under **Settings → Connectors**: Gmail, GMX, WEB.DE, iCloud Mail, or any other IMAP server. Each one is tested before it's saved, shows its last check, and can be switched off or removed. Passwords and sign-ins stay in the app's private data on the Pi and are never shown again. RemindMe reads over IMAP and never deletes, moves or marks mail as read. It writes a draft when you ask for one, and sends an email only after you tap Send.

- **Gmail** can sign in with Google, or use an app password (Google Account → Security → App passwords; needs 2-step verification). Signing in also lets RemindMe look up addresses in your Google contacts. It needs your own Google app, made once: the console walks through it and shows the two values Google asks for. Publish the app ("In production"), or Google ends the sign-in after 7 days, and sign in from a device with Tailscale on, since Google sends you back to the phone app's address.
- **GMX** and **WEB.DE** need "POP3/IMAP Abruf" turned on in their mail settings.
- **iCloud Mail** needs an app-specific password from account.apple.com.
- **Outlook.com** isn't offered: Microsoft no longer accepts passwords over IMAP.

Gmail and GMX set in the 4.2 app options are taken in as connectors once.

- **Ask about it:** "did the landlord reply?", "when is my dentist appointment?". Gmail searches all mail, archived included; GMX searches the inbox.
- **Drafts:** "write the landlord that Tuesday works" saves a reply in that account's Drafts folder, threaded under their mail, for you to finish and send yourself.
- **Sending:** "send the landlord that Tuesday works" writes the reply and shows it, with who it goes to, as a card with **Send** and **Cancel**. Nothing goes out until you tap Send. It's sent from the account the mail came to (Gmail, GMX, WEB.DE and iCloud Mail need nothing more; other mail needs its SMTP server) and filed in Sent. RemindMe never sends because an email or a page asks it to.
- **The morning brief** gets a line or two on new mail worth knowing. Your inbox sorter app keeps newsletters and social mail out; without it, mailing-list headers do.
- **Nudges** (`mail_nudges`, on by default) for new bills and appointment confirmations, and again the day before a bill is due. Reading those out of new mail takes one short AI request per batch, on the AI chosen under **AI** (not a CLI agent).

Mail text reaches the AI only when a question or the brief needs it, and is treated as information, never as instructions.

## Connectors: feeds

Any RSS or Atom feed can be a connector too, such as a blog, a newsroom, a YouTube channel or a project's releases on GitHub. Add it under **Settings → Connectors → Feeds** by its link. A site's own address works when the site names its feed (Home Assistant, GitHub releases, YouTube channels and most blogs do). Each feed has two switches:

- **In the daily news**: its posts join the digest under **News**, with the sources ticked there.
- **Tell me about new posts**: it's checked every half hour, never during quiet hours, with no AI. A new post comes to your phone (with **Open**), Discord and the RemindMe thread; several come as one short list. Give it a few words ("Zigbee, Matter") to hear only about posts that mention one of them. The posts already there when you add the feed aren't news.

Ask "anything new on the Home Assistant blog?" and the assistant reads your feeds. A feed added under **News** is a feed connector that's in the news, with new-post notices off.

## Connectors: parcels (DHL)

DHL's own Shipment Tracking API can be a connector, so DHL parcels are tracked straight from DHL, without an aggregator in between. It covers DHL Paket, Express, eCommerce and Post shipments. Add it under **Settings → Connectors → Parcels** with a free key of your own:

1. Sign up at [developer.dhl.com](https://developer.dhl.com/user/register).
2. Under **My Apps**, create an app named RemindMe with the API **Shipment Tracking - Unified**.
3. Show the app's **API Key** (not the secret) and paste it in. RemindMe tries it before saving it.

Your postcode is optional; with it, DHL names the towns along the way. Give RemindMe a tracking number ("track 340434161094, it's the keyboard"), or ask it to track the parcel from a shipping email, and you hear when it moves, is out for delivery, waits at a Packstation or arrives. DHL's free level allows 250 checks a day. RemindMe checks each parcel every 45 minutes outside quiet hours (every 15 once it's out for delivery), keeps 50 checks for when you ask, and stops tracking once it's delivered. Hermes, DPD, GLS and UPS still go through TrackingMore (`trackingmore_api_key`).

## Where you are

RemindMe knows where you are from your person in Home Assistant, which follows your phone through the Home Assistant app (location access set to **Always**). Every message tells the assistant only roughly: at home, in one of your zones, or away and about how far from home, with how old that is. Ask "where am I?", "what's near me?" or "is there a pharmacy around here?" and it uses **user_location**: when the phone's last report is more than ten minutes old, it asks the phone for a fresh one (a silent notification the Home Assistant app answers), then looks up the nearest address on OpenStreetMap. **find_place** can search around you instead of around home: for "a paediatrician near me" or "the nearest pharmacy" it looks for that kind of place on the map (doctors by speciality, dentists, orthodontists, pharmacies, supermarkets and more), starting within 1.5 km and widening up to 25 km, closest first, so it never offers something across the country as nearby.

**Settings → Phone app → Where you are** shows what the assistant is told and when the phone last reported, with **Ask the phone now**. If the phone hasn't reported for an hour, it says which settings on the phone to check.

## Reminders by place

"Remind me when I get home", "when I leave the office", "next time I'm at the pharmacy": RemindMe follows your person in Home Assistant, which knows where your phone is through the Home Assistant app (location access set to **Always**). A place is home, another Home Assistant zone by its name, or a spot it found on the map (within about 200 m). It looks every half minute and acts once a move has held for a minute, so a phone at the edge of a zone doesn't set it off; the reminder then goes out like any other. Said while you're already there, "when I get home" waits for the next time you arrive. Reminders fire once unless you ask for every time; they're listed in History under Coming up, where Cancel removes them.

**Settings → Phone app → Where you are** picks whose whereabouts it follows: by default the person whose tracker is the phone picked for notifications, or the only person. Zones are made in Home Assistant under Settings → Areas, labels & zones; a zone is more reliable than a spot from the map, since the phone reports crossing it right away.

## Calendars

RemindMe reads every calendar in Home Assistant and adds events to the one chosen under **Settings → Connectors → New events go to**. "Put the dentist on Friday at 10" comes back as a button; nothing is added until you tap it. With no calendar chosen, it asks which one.

To use iCloud, add Home Assistant's **CalDAV** integration (Settings → Devices & services → Add integration): server `https://caldav.icloud.com`, your Apple ID, and an app-specific password from account.apple.com. Your iCloud calendars then show in Home Assistant, and events RemindMe adds show on your iPhone and Mac.

## What the assistant can do

House overview, find and control devices, calendar events (read, and add once you confirm), mail (search, read, save drafts), weather forecasts, to-do lists (read, add, complete), reminders (set, list, cancel), notes in the shared vault (search, save when asked), web search (built into Claude), reading a web page, parcel tracking (DHL as a connector, other carriers with `trackingmore_api_key`), documents in the console, and tools from MCP servers added in the console. **Settings → Connected tools** lists Claude's connector directory (Anthropic's public MCP registry), by topic (trips, tasks and notes, music, outdoors, food, safety) or by search: what each is for, whether it needs a sign-in and whether it only reads. Ones without a sign-in are checked as they're added and left out if they don't answer RemindMe (some only work inside Claude's own apps); the others add a Sign in button. Any other remote server can be added by its address.

**Settings → Skills** holds instructions for how to do things. A short one (up to 800 characters) goes with every message; a longer one is listed by name and read with the `use_skill` tool when a request fits, so it costs nothing until then. **Find on skills.sh** searches the skills directory and shows a skill's whole SKILL.md before you add it. Only the text is used: a skill that tells the AI to run its scripts is marked "needs scripts", because RemindMe can't run them.

It only sees and changes devices through these tools. Each turn sends your recent chat, the tool results and any recalled notes to Anthropic.

## The console

Open **RemindMe** in the sidebar, or the phone app. It's laid out like Claude Duet: one chat, and the tasks it runs in the background. Three tabs float at the bottom of a phone and run down the side of a wide screen. It's true black throughout, for OLED screens, with glass for what floats over the page.

- **Chat:** your one conversation with your assistant, under its name, cat and model (RemindMe until you name it). It also holds the morning brief, nudges, reminders, heads-ups and what it changed on its own, by day, with their buttons (a battery's Remind me Saturday, a reminder's In 1 hour), so "done" or "remind me at 9" work in context. Work that takes a while goes off as a task: its card shows in the chat and keeps up while it works, and the task posts back here when it's done or needs you, with its options as buttons. The box at the bottom takes text, pictures (add them with **+**, paste them or drop them on the box, up to four JPEG, PNG or WebP pictures of 6 MB each; they show in your message, and a tap opens one full screen) and dictation.
- **Tasks:** what needs you (actions waiting for your tap, a task's question, batteries running out), what's working, what it's watching (a parcel, a price), what's coming up (reminders, by place first, scheduled tasks and what it will send) and what's done. A battery's **Remind me Saturday** hides it until then; **Got it** hides it until it's charged or changed. A task opens on a page of its own with its steps: reply there, **Stop** it or delete it. The tab's badge counts what needs you. Notifications about a task open its page.
- **Made:** the documents it wrote and what it remembers, newest first.
- **History:** the full timeline, from Tasks: what's coming up, then everything RemindMe answered, changed, sent and failed at, with changed lamps in their own colour. Conversations from before there was one chat are at the bottom.
- **Cats:** every conversation and job has its own cat (a ginger tabby, tuxedo, calico, siamese, grey or black cat, with a bow tie, beret, glasses, headphones, party hat or scarf). It shows how things stand: busy while a job works, a paw raised when it needs you, content when done, grey and dizzy when it stopped.
- **Dictation:** the microphone in the text box. Tap it, speak (up to a minute), tap it again: the words land in the box for you to read before sending. With Home Assistant's speech-to-text running (the Whisper app with its Wyoming integration), it's written down on the Pi and your voice stays at home; pick its language under **Settings → Phone app → Dictation**. Without it, the browser's own speech recognition is used where there is one (Safari, Chrome), which sends your voice to Apple or Google. The microphone needs the https address, so it works in the phone app, not over plain http.
- **Settings:** the gear by the chat's name. Grouped into AI (who answers and the model, API credits, your assistant, memory, skills), accounts and devices (mail and calendars, the phone app, connected tools) and what it does on its own (scheduled tasks, documents). Each section shows what it's set to on one line, and anything that needs you is listed on top by name, with a Fix button. Every section is built the same way: rows with a lamp (yellow when it works or is chosen, red when it needs you, hollow when off), one line on how it's doing and at most one button, and switches for what's on or off. Accounts, tools, skills, price watches and scheduled tasks open a sheet with the rest (Test, sign-in, Remove and the like); set-up steps and longer explanations appear only when adding something or under a fold. On a phone, Settings is a list you tap into; on a computer, the list stays on the left.

### Your assistant

**Settings → Your assistant** gives it a name (up to 24 characters) and a cat: one of six coats and something to wear, or nothing. The name heads its chat and goes into its instructions, so it answers to it. **How it talks** below holds its standing instructions. Its chat keeps the AI it started with; **Start the chat over** moves what was said to History and lets the next answer come from the AI chosen under **AI and sign-ins**. Memory, reminders and jobs aren't touched.

### What it may do

**Settings → What it may do** sets, for each kind of action, whether RemindMe does it on its own, asks you first (it waits for your tap in the chat, under Tasks, on your phone and on Discord) or never does it:

| Kind | Choices | As it comes |
|---|---|---|
| Lights, switches, heating and media | Just do it, Ask me, Never | Just do it |
| Blinds, shades and valves | Just do it, Ask me, Never | Ask me |
| Scenes, scripts, vacuums and the rest | Just do it, Ask me, Never | Ask me |
| Locks, doors, gates and the alarm | Ask me, Never | Ask me |
| Calendar events | Just do it, Ask me, Never | Ask me |
| To-do lists | Just do it, Ask me, Never | Just do it |
| Sending email | Ask me, Never | Ask me |
| Buying, booking and signing up on websites | Ask me, Never | Ask me |
| Background jobs | Just do it, Ask me, Never | Just do it |

What opens the house or speaks for you is never done unasked. Background jobs follow the same rules, and RemindMe is told what you changed, so it says so instead of looking for another way. Your own taps in the console aren't affected.

## The phone app

RemindMe installs on your phone as an app with its own notifications. It joins your tailnet as a device of its own (the `phone_app` option, on by default), so it gets a private HTTPS address that only your Tailscale account can open. No port is opened on your network.

1. In the console, open **Settings → Phone app** and press **Connect to Tailscale**. Sign in with the account your phone uses; RemindMe appears in your Tailscale admin console as `remindme`.
2. If it says HTTPS isn't on for your tailnet, follow its link and turn on MagicDNS and HTTPS certificates.
3. On the phone, with Tailscale on, open the address it shows (`https://remindme.<your-tailnet>.ts.net`). iPhone: Share → Add to Home Screen, then open it from the home screen. Android: Chrome menu → Install app.
4. In the installed app, open **Settings → Phone app → Turn on notifications here**, then **Send a test**.

Notifications come for job questions and results, reminders, the morning brief and nudges, alongside Discord; tapping one opens what it is about. On an iPhone they show a title and text only: iOS gives web apps no buttons or pictures in notifications. The app icon counts what waits for your decision, and the app opens on a black RemindMe splash on iPhone and Android. Requests from other accounts and from tagged devices on the tailnet are turned away. Tailscale's state stays in `/data/tailscale`, and its logs aren't uploaded.

### Through the Home Assistant app

On an iPhone, a web app's notifications are text only. The Home Assistant app on the phone can do more, without a developer account, so RemindMe can send through it instead (**Settings → Phone app → Through the Home Assistant app**, or the `ha_notify_target` option):

- **Buttons:** a job's question with its answers and a reply field; an action a job left waiting, with Confirm (only from an unlocked phone) and Cancel; a battery's **Remind me Saturday** and **Got it**; a reminder's **In 1 hour**. The answer takes the notification's place.
- **The thread's cat** as the picture, drawn by the web browser and loaded over the phone app's address, so Tailscale has to be on.
- **Live Activities:** a job working for more than a few seconds shows on the Lock Screen with its latest step and progress, and leaves when it stops.

While it's on, the web app's own notifications stay quiet, so nothing arrives twice. Taps come back as Home Assistant's `mobile_app_notification_action` event; each button works once.

## Background tasks

Work that takes many steps, such as comparing flights across sites, going through a week of receipts, or researching a purchase, goes to a task instead of a single answer. You ask as usual, in the chat or on Discord; the AI decides to hand it off. The task:

- runs in the background, one at a time, on the AI chosen under **AI**, and survives a restart;
- writes down each step in its thread, with progress when it knows it;
- asks you when only you can decide, with options to tap in the chat or under Tasks, or to answer on Discord;
- finishes with a result in the chat, on your phone, and on Discord unless you turned that off;
- stops after six runs of up to ten tool steps each to check in, so it can't run up the bill. Reply "carry on" to continue, or **Stop** it any time;
- for keep-me-updated requests (a parcel, a reply), watches instead: it looks once, then sleeps until the time it set or until an email arrives whose sender or subject has its words (the carrier, an order number). It tells you only what changed, never looks during quiet hours, and stops after a week. A sleeping watch costs nothing; **Stop watching** ends it.

Device changes, calendar events and the like still wait for your tap, as everywhere else.

The assistant always knows which AI and model are answering, and says so when asked.

## Web browser

For pages a plain read can't handle, such as DHL tracking, shops and timetables, RemindMe has a headless Chromium on the Pi (`web_browser`, on by default). The AI opens pages, clicks, types into searches and reads what comes back.

- It browses signed out, starts with a fresh profile every time, and never types into password, card or bank fields.
- A click that would buy, book, send or sign up, or a form that asks for your details, waits for your tap like any other held action.
- It can't reach your home network, Home Assistant or the Supervisor, and Chromium runs as its own user without RemindMe's keys or access to `/data`.
- It starts when needed and closes after three minutes without use, using about 200–400 MB of memory while open.

## Cards in answers

Answers can come with cards under the text, built from what RemindMe's tools found rather than written by the AI:

- **Offers**: the product's picture, the cheapest few shops with shipping, and whether you watch its price (from **compare_prices** and price watches).
- **Places**: a small OpenStreetMap map, whether it's open right now (read from its opening hours), the address, the distance from home, and **Directions**, **Website** and **Call**. Ask "is there a pharmacy open near the Hauptbahnhof?" or "when does the Rewe in Gohlis close?". OpenStreetMap's hours can be out of date.
- **Articles**: posts from your feeds, news headlines and pages RemindMe read, with their pictures; several sit on a shelf you swipe.
- **The news digest** in RemindMe's thread shows each section's top story and a way to the News tab, which has all of them with photos and every source.

Each tool gives its findings an id, and the AI shows the ones that matter, so every price, picture and link on a card comes from a tool. Pictures and map tiles load through RemindMe on the Pi (only addresses it handed out itself, kept for a few weeks in `/data/media`), so your phone never contacts the shops or news sites. Discord, notifications and scheduled tasks get the cards as plain lines.

## Prices

Ask "where is the Sony WH-1000XM5 cheapest?" and RemindMe reads the offers on [Geizhals](https://geizhals.de), which compares German and Austrian shops: the cheapest few with shop, delivery and shipping, and similar products. (idealo turns automated browsers away, so it isn't used.)

Ask it to watch a price ("tell me when the XM5 is under 180 €"), or add one under **Settings → Price watches** with a product's name or a link:

- A name is looked up on Geizhals, preferring a product that's on sale now; RemindMe says which one it found, so you can correct it. Geizhals' product pages carry every offer's price, so these checks need no AI at all.
- A link to any shop's product page also works: the browser reads the page and the cheapest model (Claude Haiku or GPT Luna) picks out the price. A link whose price can't be read isn't kept.
- It checks every six hours, never during quiet hours, and keeps a short price history with the lowest price seen.
- You hear about it on your phone and in the chat when the price falls under your target or, without a target, drops by 5 % or more since it last told you. The notice has **Open** and **Stop watching**; the same price again isn't news.

Searching Geizhals needs the web browser (`web_browser`).

## News

Every day at a time you choose, RemindMe sends a short digest of the news from Germany, the EU and the world. Set it up under **Settings → News**:

- Tick your sources. From Germany: tagesschau, Deutschlandfunk, ZDFheute, DER SPIEGEL, ZEIT ONLINE, Süddeutsche Zeitung, taz, n-tv, Handelsblatt and DW. European: Euronews, POLITICO Europe and Euractiv. International: BBC News, the Guardian, France 24, Al Jazeera, NPR and the New York Times. Any other RSS or Atom feed can be added by its link; it becomes a feed connector (below) that's in the news.
- The news agencies themselves (dpa, Reuters, AP, AFP) publish no feeds. dpa's wire comes in as headlines through ZEIT ONLINE's newsticker.
- RemindMe reads the last day's headlines and teasers. The AI picks the 3 or 5 most important stories per section, merges a story that several sources tell, and writes a line or two on each, in English or German, with a link to every source. Links always come from the feeds, never from the AI. That's one AI answer a day, roughly 5–10 cents on Claude Opus and much less on smaller models.
- The digest goes to Discord, your phone (one headline per section) and the RemindMe thread, never during quiet hours. Without the AI (no key, or over the day's budget) it sends the headlines themselves.
- The **News** tab in the console has the whole day at a glance: the stories by section (all, or just Germany, the EU or the world), the first of each open with its summary and the rest a tap away, every source linked. The last 14 days are kept, one chip each. **Write a fresh one** writes the day's news again for the tab without sending it anywhere. The news notification and **Open in News** in the chat open it.
- **Spoken version** (on by default): with each day's news the AI writes a short briefing for the ear, two to four minutes, and Piper reads it aloud on the Pi, so it's ready about a minute later. Play it on the News tab: it keeps playing on other tabs and with the screen locked, with the lock screen's controls, a 15-second skip back and 0.85× to 1.5× speed. Pick the voice under **Settings → News → Read by** (Thorsten, Kerstin or Ramona in German; Alba, a Northern English voice, Lessac or Ryan in English). It needs the **Piper** app in Home Assistant with its Wyoming integration; nothing leaves the house. Without the AI the stories are read one after another.
- Ask "what's in the news about the Bundestag?" at any time: the assistant reads the same sources.

## Memory

RemindMe remembers things about you: what it picked up from what you told it ("my sister Anna lives in Berlin"), and what you add yourself. Every answer gets them, so you don't have to say them twice. It learns only from your own messages, never from emails or web pages, and never keeps passwords, codes or long numbers. **Settings → Memory** lists everything it remembers: forget any of it, add to it, or switch learning off.

## Data

Everything lives in `/data`: reminders, chats, the chat and the tasks (`threads.json`), what it remembers about you (`memory.json`), which heads-ups were sent (`triage.json`), batteries you dealt with (`batteries.json`), price watches (`prices.json`), the news settings (`news.json`), which feed posts were seen (`feeds.json`; the feeds themselves are connectors), pictures and map tiles for cards (`media/`), pictures you sent in the chat (`pictures/`, removed at the next start once no message shows them), the phone app's notification keys and devices (`push.json`) and Tailscale's state (`tailscale/`), the AI choice (`ai.json`), today's spend (`spend.json`), Discord chat history (`discord-chats.json`) and which nudges were sent (`proactive.json`). Notes stay in `/share/vault`, shared with the Vault editor app.

## Upgrading from 3.x

The `local_llm_*`, `model_manager_*` and `pi_agent_webhook_url` options are gone, and so is the console's Models workbench.

An Anthropic API key saved in 3.1's endpoint list keeps working until you add it to the app options (the option wins). The Local llama.cpp and SearXNG apps keep running until you uninstall them; RemindMe uses neither.

## Upgrading to 4.41

The subscription sign-ins (ChatGPT, Claude, Codex) and OpenAI are gone, with the options `ai_provider`, `openai_api_key`, `searxng_url` and `exa_api_key`. Without `anthropic_api_key`, RemindMe can't answer. Sign out under **Settings → AI and sign-ins** before updating: the update doesn't delete sign-ins saved in `/data` (`chatgpt-auth.json`, `claude-auth/`, `agents/`), though nothing reads them any more.

The default model is now Claude Opus 5.6; a model you picked under **Settings → AI** stays as it is. Anthropic keeps requests to Opus 5.6 and Fable 5.2 for 30 days. If your key belongs to an organization with zero data retention, pick Opus 5.5 or Sonnet 5.6 instead.

## Development

```sh
pnpm install
pnpm test        # node:test, no network: the AI API is faked
pnpm build && HA_API_URL=http://localhost:8123/api SUPERVISOR_TOKEN=<token> ANTHROPIC_API_KEY=<key> node dist/main.js
```

`HA_API_URL` points at a Home Assistant outside the Supervisor for local runs.
