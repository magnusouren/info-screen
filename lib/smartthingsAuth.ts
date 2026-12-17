import {
  smartThingsClientId,
  smartThingsClientSecret,
  smartThingsRedirectUri,
} from "./env";
import { redis } from "./redis";

const TOKEN_URL = "https://api.smartthings.com/oauth/token";
const AUTHORIZE_URL = "https://api.smartthings.com/oauth/authorize";
const TOKENS_KEY = "smartthings:tokens";
const REFRESH_LOCK_KEY = "smartthings:refresh-lock";
const REFRESH_LOCK_MS = 15 * 1000;
const SCOPES = "r:scenes:* x:scenes:* r:devices:* x:devices:*";

export const OAUTH_STATE_COOKIE = "smartthings_oauth_state";

// Refresh a bit before actual expiry so we never hand out a stale token.
const EXPIRY_BUFFER_MS = 5 * 60 * 1000;

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms epoch
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

function basicAuthHeader(): string {
  return (
    "Basic " +
    Buffer.from(`${smartThingsClientId}:${smartThingsClientSecret}`).toString(
      "base64"
    )
  );
}

class TokenRequestError extends Error {
  constructor(public status: number) {
    super(`SmartThings token-endepunkt svarte ${status}`);
  }
}

async function requestToken(body: URLSearchParams): Promise<StoredTokens> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) {
    throw new TokenRequestError(res.status);
  }
  const json = (await res.json()) as TokenResponse;
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: Date.now() + json.expires_in * 1000,
  };
}

export function buildAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: smartThingsClientId,
    scope: SCOPES,
    response_type: "code",
    redirect_uri: smartThingsRedirectUri,
    state,
  });
  return `${AUTHORIZE_URL}?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<void> {
  if (!redis) throw new Error("Redis er ikke konfigurert");
  const tokens = await requestToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: smartThingsRedirectUri,
    })
  );
  await redis.set(TOKENS_KEY, tokens);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// SmartThings refresh tokens are single-use: once one is spent, the old one is
// rejected. The dashboard calls lights, scenes and sensors at the same time, so
// without a lock several requests refresh at once and all but one fail. Only
// the request holding the lock refreshes; the others wait for the new tokens.
async function refresh(current: StoredTokens): Promise<StoredTokens | null> {
  const gotLock = await redis!.set(REFRESH_LOCK_KEY, "1", {
    nx: true,
    px: REFRESH_LOCK_MS,
  });

  if (!gotLock) {
    for (let waited = 0; waited < REFRESH_LOCK_MS; waited += 250) {
      await sleep(250);
      const latest = await redis!.get<StoredTokens>(TOKENS_KEY);
      if (!latest) return null;
      if (latest.refreshToken !== current.refreshToken) return latest;
    }
    throw new Error("Tidsavbrudd mens SmartThings-token ble fornyet");
  }

  try {
    // Another request may have refreshed between our read and the lock.
    const latest = await redis!.get<StoredTokens>(TOKENS_KEY);
    if (!latest) return null;
    if (latest.refreshToken !== current.refreshToken) return latest;

    const tokens = await requestToken(
      new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: current.refreshToken,
      })
    );
    await redis!.set(TOKENS_KEY, tokens);
    return tokens;
  } catch (err) {
    // 400/401 means the refresh token is expired or revoked. Retrying will
    // never work, so forget the tokens: the routes then answer with a
    // connectUrl and the dashboard shows "Koble til SmartThings" again.
    if (err instanceof TokenRequestError && (err.status === 400 || err.status === 401)) {
      await redis!.del(TOKENS_KEY);
      return null;
    }
    throw err;
  } finally {
    await redis!.del(REFRESH_LOCK_KEY);
  }
}

export function smartThingsConfigured(): boolean {
  return !!(
    smartThingsClientId &&
    smartThingsClientSecret &&
    smartThingsRedirectUri &&
    redis
  );
}

// Returns null when SmartThings hasn't been connected yet (no tokens stored),
// so the caller can point the user at buildAuthorizeUrl().
export async function getAccessToken(): Promise<string | null> {
  if (!smartThingsConfigured()) return null;
  const stored = await redis!.get<StoredTokens>(TOKENS_KEY);
  if (!stored) return null;

  if (Date.now() < stored.expiresAt - EXPIRY_BUFFER_MS) {
    return stored.accessToken;
  }
  try {
    const refreshed = await refresh(stored);
    return refreshed?.accessToken ?? null;
  } catch (err) {
    console.error("Kunne ikke fornye SmartThings-token", err);
    throw err;
  }
}
