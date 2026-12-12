import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../config/env.js';

const DEFAULT_TRUSTED_STORES = [
  ['Amazon India', 'amazon.in', 'IN'],
  ['Flipkart', 'flipkart.com', 'IN'],
  ['Cashify', 'cashify.in', 'IN'],
  ['Apple', 'apple.com', 'GLOBAL'],
  ['Amazon US', 'amazon.com', 'US'],
  ['Back Market', 'backmarket.com', 'US'],
] as const;

async function runMigrations(): Promise<void> {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const schemaPath = resolve(currentDir, 'schema.sql');
  const sql = await readFile(schemaPath, 'utf8');

  const isLocalHost =
    config.MYSQL_HOST === '127.0.0.1' || config.MYSQL_HOST === 'localhost';
  const connection = await mysql.createConnection({
    host: config.MYSQL_HOST,
    port: config.MYSQL_PORT,
    user: config.MYSQL_USER,
    password: config.MYSQL_PASSWORD,
    allowPublicKeyRetrieval: isLocalHost,
    multipleStatements: true,
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.MYSQL_DATABASE.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    );
    await connection.changeUser({ database: config.MYSQL_DATABASE });
    await connection.query(sql);

    const [prefRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM user_preferences',
    );
    if (Number(prefRows[0]?.count ?? 0) === 0) {
      await connection.execute(
        `INSERT INTO user_preferences (briefing_time, timezone, news_topics, ai_level, telegram_user_id)
         VALUES (?, ?, ?, ?, ?)`,
        [
          '08:00',
          'Asia/Kolkata',
          JSON.stringify([config.DEFAULT_NEWS_TOPIC]),
          config.DEFAULT_AI_LEVEL,
          config.ALLOWED_TELEGRAM_USER_ID ?? null,
        ],
      );
    }

    const [storeRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT COUNT(*) AS count FROM trusted_stores',
    );
    if (Number(storeRows[0]?.count ?? 0) === 0) {
      for (const [name, domain, country] of DEFAULT_TRUSTED_STORES) {
        await connection.execute(
          `INSERT INTO trusted_stores (name, domain, country, is_active) VALUES (?, ?, ?, 1)`,
          [name, domain, country],
        );
      }
    }

    console.log(`[db:migrate] Schema applied to MySQL database "${config.MYSQL_DATABASE}".`);
  } finally {
    await connection.end();
  }
}

runMigrations().catch((error) => {
  console.error('[db:migrate] Failed:', error);
  process.exitCode = 1;
});
