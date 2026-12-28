import { readFileSync } from "node:fs";

interface StoredEndpoint {
	url?: string;
	apiKey?: string;
	authProvider?: string;
}

/**
 * RemindMe 3.x kept API keys in a list of endpoints in /data. The Anthropic
 * key saved there, if any. Endpoints that went through a subscription sign-in
 * are skipped, and so is every other provider: RemindMe only talks to Claude.
 */
export function legacyAnthropicKey(path: string | undefined): string | undefined {
	if (!path) return undefined;
	try {
		const stored = JSON.parse(readFileSync(path, "utf8")) as { endpoints?: StoredEndpoint[] };
		if (!Array.isArray(stored.endpoints)) return undefined;
		for (const endpoint of stored.endpoints) {
			if (endpoint.authProvider || typeof endpoint.url !== "string" || !URL.canParse(endpoint.url)) continue;
			if (new URL(endpoint.url).hostname === "api.anthropic.com" && typeof endpoint.apiKey === "string" && endpoint.apiKey) return endpoint.apiKey;
		}
	} catch {
		// No list, or not one that can be read.
	}
	return undefined;
}

/** The environment with the 3.x key filled in when the option is blank. */
export function withLegacyKeys(env: NodeJS.ProcessEnv, path = env.LEGACY_ENDPOINTS_PATH): NodeJS.ProcessEnv {
	const key = env.ANTHROPIC_API_KEY || legacyAnthropicKey(path);
	return key ? { ...env, ANTHROPIC_API_KEY: key } : { ...env };
}
