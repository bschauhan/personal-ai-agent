import mysql, { type Pool } from 'mysql2/promise';
import { config } from '../config/env.js';

let pool: Pool | null = null;

/** Returns a shared MySQL connection pool. */
export function getPool(): Pool {
  if (!pool) {
    const isLocalHost =
      config.MYSQL_HOST === '127.0.0.1' || config.MYSQL_HOST === 'localhost';
    pool = mysql.createPool({
      host: config.MYSQL_HOST,
      port: config.MYSQL_PORT,
      user: config.MYSQL_USER,
      password: config.MYSQL_PASSWORD,
      database: config.MYSQL_DATABASE,
      allowPublicKeyRetrieval: isLocalHost,
      waitForConnections: true,
      connectionLimit: 5,
      multipleStatements: true,
    });
  }
  return pool;
}

/** Checks whether MySQL is reachable without throwing. */
export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    await getPool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export interface AgentLogEntry {
  triggerType: 'cron' | 'telegram' | 'web';
  prompt: string;
  toolsUsed: string[];
  status: 'success' | 'error' | 'denied';
  errorMessage?: string;
}

/**
 * Records an agent interaction in MySQL when available.
 * Fails silently with a warning so local testing works even before MySQL is started.
 */
export async function recordAgentLog(entry: AgentLogEntry): Promise<void> {
  try {
    await getPool().execute(
      `INSERT INTO agent_logs (trigger_type, prompt, tools_used, status, error_message)
       VALUES (?, ?, ?, ?, ?)`,
      [
        entry.triggerType,
        entry.prompt.slice(0, 2000),
        JSON.stringify(entry.toolsUsed),
        entry.status,
        entry.errorMessage ?? null,
      ],
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[db] Skipped agent_logs insert: ${message}`);
  }
}

/** Closes the MySQL pool gracefully on shutdown. */
export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
