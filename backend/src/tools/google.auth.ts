import { google } from 'googleapis';
import { config } from '../config/env.js';
import {
  deleteOAuthToken,
  getOAuthToken,
  upsertOAuthToken,
} from '../db/repositories.js';
import { decryptSecret, encryptSecret } from '../security/crypto.js';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
];

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    config.GOOGLE_CLIENT_ID &&
      config.GOOGLE_CLIENT_SECRET &&
      config.TOKEN_ENCRYPTION_KEY,
  );
}

function createOAuthClient() {
  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
    throw new Error(
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env.',
    );
  }
  return new google.auth.OAuth2(
    config.GOOGLE_CLIENT_ID,
    config.GOOGLE_CLIENT_SECRET,
    config.GOOGLE_REDIRECT_URI,
  );
}

export function getGoogleAuthUrl(): string {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GOOGLE_SCOPES,
  });
}

export async function completeGoogleOAuth(code: string): Promise<void> {
  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.access_token) {
    throw new Error('Google OAuth did not return an access token.');
  }

  await upsertOAuthToken({
    provider: 'google',
    accessTokenEnc: encryptSecret(tokens.access_token),
    refreshTokenEnc: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
    expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
  });
}

export async function getGoogleConnectionStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  expiresAt: string | null;
}> {
  const configured = isGoogleOAuthConfigured();
  if (!configured) {
    return { configured: false, connected: false, expiresAt: null };
  }

  try {
    const token = await getOAuthToken('google');
    return {
      configured: true,
      connected: Boolean(token),
      expiresAt: token?.expiresAt ? token.expiresAt.toISOString() : null,
    };
  } catch {
    return { configured: true, connected: false, expiresAt: null };
  }
}

export async function disconnectGoogle(): Promise<void> {
  await deleteOAuthToken('google');
}

export async function getAuthorizedGoogleClient() {
  const stored = await getOAuthToken('google');
  if (!stored) {
    throw new Error(
      'Google account is not connected yet. Connect it from the Angular Connections page or GET /api/auth/google.',
    );
  }

  const client = createOAuthClient();
  client.setCredentials({
    access_token: decryptSecret(stored.accessTokenEnc),
    refresh_token: stored.refreshTokenEnc
      ? decryptSecret(stored.refreshTokenEnc)
      : undefined,
    expiry_date: stored.expiresAt ? stored.expiresAt.getTime() : undefined,
  });

  client.on('tokens', (tokens) => {
    if (!tokens.access_token) return;
    void upsertOAuthToken({
      provider: 'google',
      accessTokenEnc: encryptSecret(tokens.access_token),
      refreshTokenEnc: tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
      expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
    }).catch((err) => {
      console.warn('[google-auth] Failed to persist refreshed token:', err);
    });
  });

  return client;
}
