import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export type YouTubeChannelSlot = 1 | 2;

interface PendingStateEntry {
  nonceHash: string;
  slot: YouTubeChannelSlot;
  expiresAt: number;
}

export interface YouTubeSessionEntry {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAtMs: number;
  channelId?: string;
  channelTitle?: string;
  channelThumb?: string;
  slot: YouTubeChannelSlot;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __oauthPendingStates?: Map<string, PendingStateEntry>;
  __oauthSessions?: Map<string, YouTubeSessionEntry>;
};

const pendingStates = (globalStore.__oauthPendingStates ??= new Map());
const sessions = (globalStore.__oauthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getSessionCookieName(slot: YouTubeChannelSlot): string {
  return slot === 2 ? 'oauth_session_2' : 'oauth_session_1';
}

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(slot: YouTubeChannelSlot = 1): {state: string; nonce: string} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    slot,
    expiresAt: now + STATE_TTL_MS,
  });
  return {state, nonce};
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): {valid: boolean; slot: YouTubeChannelSlot} {
  if (!incomingState || !cookieNonce) return {valid: false, slot: 1};
  const entry = pendingStates.get(incomingState);
  if (!entry) return {valid: false, slot: 1};
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return {valid: false, slot: 1};

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return {valid, slot: entry.slot};
}

export function saveYouTubeSession(
  sessionId: string,
  entry: Omit<YouTubeSessionEntry, 'expiresAt'>
): void {
  const now = Date.now();
  for (const [key, existing] of sessions.entries()) {
    if (existing.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    ...entry,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getYouTubeSession(sessionId: string | undefined): YouTubeSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteYouTubeSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export async function getValidYouTubeAccessToken(
  sessionId: string | undefined,
  clientId: string,
  clientSecret: string
): Promise<string | null> {
  const session = getYouTubeSession(sessionId);
  if (!session) return null;

  if (session.tokenExpiresAtMs - Date.now() > 60_000) {
    return session.accessToken;
  }

  if (!session.refreshToken) {
    return session.accessToken;
  }

  const refreshResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
    }),
  });

  if (!refreshResp.ok) {
    return null;
  }

  const refreshed = (await refreshResp.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!refreshed.access_token) {
    return null;
  }

  session.accessToken = refreshed.access_token;
  session.tokenExpiresAtMs = Date.now() + (refreshed.expires_in ?? 3600) * 1000;
  return session.accessToken;
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  slot: YouTubeChannelSlot = 1
): string {
  const payload = success
    ? {type: 'OAUTH_AUTH_SUCCESS', slot}
    : {type: 'OAUTH_AUTH_ERROR', slot, error: errorMessage || 'Authentication failed'};
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? `YouTube Channel ${slot} connected to My AI Agent. This window will close automatically.`
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>My AI Agent · YouTube OAuth</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
