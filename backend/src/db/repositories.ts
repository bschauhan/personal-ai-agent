import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { config } from '../config/env.js';
import { getPool } from './pool.js';

export type AiLevel = 'beginner' | 'intermediate' | 'advanced';
export type ConditionType = 'new' | 'refurbished' | 'any';

export interface UserPreferences {
  id: number;
  briefingTime: string;
  timezone: string;
  newsTopics: string[];
  aiLevel: AiLevel;
  telegramUserId: number | null;
  telegramChatId: number | null;
}

export interface TrustedStore {
  id: number;
  name: string;
  domain: string;
  country: string;
  isActive: boolean;
}

export interface ShoppingWatchlist {
  id: number;
  itemQuery: string;
  conditionType: ConditionType;
  minPrice: number | null;
  maxPrice: number;
  currency: string;
  isActive: boolean;
}

export interface DealAlertRecord {
  id: number;
  watchlistId: number;
  storeDomain: string;
  title: string;
  price: number;
  currency: string;
  url: string;
  sentAt: string;
}

export interface DailyBriefingRecord {
  id: number;
  briefingDate: string;
  summaryText: string;
  deliveredVia: 'telegram' | 'web' | 'both';
  createdAt: string;
}

export interface AgentLogRecord {
  id: number;
  triggerType: 'cron' | 'telegram' | 'web';
  prompt: string;
  toolsUsed: string[];
  status: 'success' | 'error' | 'denied';
  errorMessage: string | null;
  createdAt: string;
}

export interface StoredOAuthToken {
  provider: string;
  accessTokenEnc: string;
  refreshTokenEnc: string | null;
  expiresAt: Date | null;
}

function parseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map(String);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function getUserPreferences(): Promise<UserPreferences> {
  const fallback: UserPreferences = {
    id: 0,
    briefingTime: '08:00',
    timezone: 'Asia/Kolkata',
    newsTopics: [config.DEFAULT_NEWS_TOPIC],
    aiLevel: config.DEFAULT_AI_LEVEL,
    telegramUserId: config.ALLOWED_TELEGRAM_USER_ID ?? null,
    telegramChatId: null,
  };

  try {
    const [rows] = await getPool().query<RowDataPacket[]>(
      'SELECT * FROM user_preferences ORDER BY id ASC LIMIT 1',
    );
    const row = rows[0];
    if (!row) return fallback;

    const topics = parseJsonArray(row.news_topics);
    return {
      id: Number(row.id),
      briefingTime: String(row.briefing_time ?? '08:00'),
      timezone: String(row.timezone ?? 'Asia/Kolkata'),
      newsTopics: topics.length > 0 ? topics : [config.DEFAULT_NEWS_TOPIC],
      aiLevel: (row.ai_level as AiLevel) ?? config.DEFAULT_AI_LEVEL,
      telegramUserId: row.telegram_user_id ? Number(row.telegram_user_id) : null,
      telegramChatId: row.telegram_chat_id ? Number(row.telegram_chat_id) : null,
    };
  } catch {
    return fallback;
  }
}

export async function updateUserPreferences(input: {
  briefingTime: string;
  timezone: string;
  newsTopics: string[];
  aiLevel: AiLevel;
}): Promise<UserPreferences> {
  const pool = getPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM user_preferences ORDER BY id ASC LIMIT 1',
  );

  if (rows.length === 0) {
    await pool.execute(
      `INSERT INTO user_preferences (briefing_time, timezone, news_topics, ai_level, telegram_user_id)
       VALUES (?, ?, ?, ?, ?)`,
      [
        input.briefingTime,
        input.timezone,
        JSON.stringify(input.newsTopics),
        input.aiLevel,
        config.ALLOWED_TELEGRAM_USER_ID ?? null,
      ],
    );
  } else {
    await pool.execute(
      `UPDATE user_preferences
       SET briefing_time = ?, timezone = ?, news_topics = ?, ai_level = ?
       WHERE id = ?`,
      [
        input.briefingTime,
        input.timezone,
        JSON.stringify(input.newsTopics),
        input.aiLevel,
        Number(rows[0].id),
      ],
    );
  }

  return getUserPreferences();
}

export async function listTrustedStores(activeOnly = false): Promise<TrustedStore[]> {
  const sql = activeOnly
    ? 'SELECT * FROM trusted_stores WHERE is_active = 1 ORDER BY name ASC'
    : 'SELECT * FROM trusted_stores ORDER BY name ASC';
  const [rows] = await getPool().query<RowDataPacket[]>(sql);
  return rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    domain: String(row.domain).toLowerCase(),
    country: String(row.country),
    isActive: Boolean(row.is_active),
  }));
}

export async function createTrustedStore(input: {
  name: string;
  domain: string;
  country?: string;
}): Promise<TrustedStore> {
  const normalizedDomain = input.domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];

  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO trusted_stores (name, domain, country, is_active)
     VALUES (?, ?, ?, 1)`,
    [input.name.trim(), normalizedDomain, (input.country ?? 'IN').toUpperCase()],
  );

  return {
    id: result.insertId,
    name: input.name.trim(),
    domain: normalizedDomain,
    country: (input.country ?? 'IN').toUpperCase(),
    isActive: true,
  };
}

export async function toggleTrustedStore(id: number, isActive: boolean): Promise<void> {
  await getPool().execute('UPDATE trusted_stores SET is_active = ? WHERE id = ?', [
    isActive ? 1 : 0,
    id,
  ]);
}

export async function deleteTrustedStore(id: number): Promise<void> {
  await getPool().execute('DELETE FROM trusted_stores WHERE id = ?', [id]);
}

export async function listWatchlists(activeOnly = false): Promise<ShoppingWatchlist[]> {
  const sql = activeOnly
    ? 'SELECT * FROM shopping_watchlists WHERE is_active = 1 ORDER BY id DESC'
    : 'SELECT * FROM shopping_watchlists ORDER BY id DESC';
  const [rows] = await getPool().query<RowDataPacket[]>(sql);
  return rows.map((row) => ({
    id: Number(row.id),
    itemQuery: String(row.item_query),
    conditionType: row.condition_type as ConditionType,
    minPrice: row.min_price !== null ? Number(row.min_price) : null,
    maxPrice: Number(row.max_price),
    currency: String(row.currency),
    isActive: Boolean(row.is_active),
  }));
}

export async function createWatchlist(input: {
  itemQuery: string;
  conditionType?: ConditionType;
  minPrice?: number | null;
  maxPrice: number;
  currency?: string;
}): Promise<ShoppingWatchlist> {
  const conditionType = input.conditionType ?? 'any';
  const minPrice = input.minPrice ?? null;
  const currency = (input.currency ?? 'INR').toUpperCase();

  const [result] = await getPool().execute<ResultSetHeader>(
    `INSERT INTO shopping_watchlists (item_query, condition_type, min_price, max_price, currency, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`,
    [input.itemQuery.trim(), conditionType, minPrice, input.maxPrice, currency],
  );

  return {
    id: result.insertId,
    itemQuery: input.itemQuery.trim(),
    conditionType,
    minPrice,
    maxPrice: input.maxPrice,
    currency,
    isActive: true,
  };
}

export async function toggleWatchlist(id: number, isActive: boolean): Promise<void> {
  await getPool().execute('UPDATE shopping_watchlists SET is_active = ? WHERE id = ?', [
    isActive ? 1 : 0,
    id,
  ]);
}

export async function deleteWatchlist(id: number): Promise<void> {
  await getPool().execute('DELETE FROM shopping_watchlists WHERE id = ?', [id]);
}

export async function getSentDealUrls(watchlistId: number): Promise<Set<string>> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT url FROM deal_alerts WHERE watchlist_id = ?',
    [watchlistId],
  );
  return new Set(rows.map((row) => String(row.url)));
}

export async function recordDealAlert(input: {
  watchlistId: number;
  storeDomain: string;
  title: string;
  price: number;
  currency: string;
  url: string;
}): Promise<void> {
  await getPool().execute(
    `INSERT IGNORE INTO deal_alerts (watchlist_id, store_domain, title, price, currency, url)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.watchlistId,
      input.storeDomain,
      input.title.slice(0, 255),
      input.price,
      input.currency,
      input.url.slice(0, 768),
    ],
  );
}

export async function listRecentDealAlerts(limit = 20): Promise<DealAlertRecord[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM deal_alerts ORDER BY sent_at DESC LIMIT ?',
    [limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    watchlistId: Number(row.watchlist_id),
    storeDomain: String(row.store_domain),
    title: String(row.title),
    price: Number(row.price),
    currency: String(row.currency),
    url: String(row.url),
    sentAt: new Date(row.sent_at).toISOString(),
  }));
}

export async function saveDailyBriefing(input: {
  briefingDate: string;
  summaryText: string;
  deliveredVia: 'telegram' | 'web' | 'both';
}): Promise<void> {
  await getPool().execute(
    `INSERT INTO daily_briefings (briefing_date, summary_text, delivered_via)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       summary_text = VALUES(summary_text),
       delivered_via = VALUES(delivered_via)`,
    [input.briefingDate, input.summaryText, input.deliveredVia],
  );
}

export async function listDailyBriefings(limit = 14): Promise<DailyBriefingRecord[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM daily_briefings ORDER BY briefing_date DESC LIMIT ?',
    [limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    briefingDate:
      row.briefing_date instanceof Date
        ? row.briefing_date.toISOString().slice(0, 10)
        : String(row.briefing_date),
    summaryText: String(row.summary_text),
    deliveredVia: row.delivered_via as 'telegram' | 'web' | 'both',
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function listRecentAgentLogs(limit = 25): Promise<AgentLogRecord[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM agent_logs ORDER BY created_at DESC LIMIT ?',
    [limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    triggerType: row.trigger_type as 'cron' | 'telegram' | 'web',
    prompt: String(row.prompt),
    toolsUsed: parseJsonArray(row.tools_used),
    status: row.status as 'success' | 'error' | 'denied',
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function getOAuthToken(provider: string): Promise<StoredOAuthToken | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    'SELECT * FROM oauth_tokens WHERE provider = ? LIMIT 1',
    [provider],
  );
  const row = rows[0];
  if (!row) return null;

  return {
    provider: String(row.provider),
    accessTokenEnc: String(row.access_token_enc),
    refreshTokenEnc: row.refresh_token_enc ? String(row.refresh_token_enc) : null,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
  };
}

export async function upsertOAuthToken(input: {
  provider: string;
  accessTokenEnc: string;
  refreshTokenEnc: string | null;
  expiresAt: Date | null;
}): Promise<void> {
  await getPool().execute(
    `INSERT INTO oauth_tokens (provider, access_token_enc, refresh_token_enc, expires_at)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       access_token_enc = VALUES(access_token_enc),
       refresh_token_enc = COALESCE(VALUES(refresh_token_enc), refresh_token_enc),
       expires_at = VALUES(expires_at)`,
    [input.provider, input.accessTokenEnc, input.refreshTokenEnc, input.expiresAt],
  );
}

export async function deleteOAuthToken(provider: string): Promise<void> {
  await getPool().execute('DELETE FROM oauth_tokens WHERE provider = ?', [provider]);
}
