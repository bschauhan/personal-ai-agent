import cors from 'cors';
import express from 'express';
import { webhookCallback, type Bot } from 'grammy';
import { PersonalAgentBrain } from './agent/brain.js';
import { createTelegramBot } from './channels/telegram.bot.js';
import { config } from './config/env.js';
import { checkDatabaseHealth, closePool } from './db/pool.js';
import { createApiRouter } from './routes/api.js';
import {
  DailyBriefingScheduler,
  runDailyBriefing,
} from './scheduler/dailyBriefing.js';
import { getGoogleConnectionStatus } from './tools/google.auth.js';

let sharedBrain: PersonalAgentBrain | null = null;

function getBrain(): PersonalAgentBrain {
  if (!sharedBrain) {
    sharedBrain = new PersonalAgentBrain();
  }
  return sharedBrain;
}

async function main(): Promise<void> {
  const app = express();
  app.use(cors({ origin: config.FRONTEND_URL }));
  app.use(express.json());

  let bot: Bot | null = null;
  const scheduler = new DailyBriefingScheduler({
    getBrain,
    getBot: () => bot,
  });

  app.get('/health', async (_req, res) => {
    const [mysqlConnected, googleStatus] = await Promise.all([
      checkDatabaseHealth(),
      getGoogleConnectionStatus(),
    ]);
    res.json({
      status: 'ok',
      phase: 5,
      mysqlConnected,
      geminiConfigured: Boolean(config.GEMINI_API_KEY),
      telegramConfigured: Boolean(config.TELEGRAM_BOT_TOKEN),
      telegramMode: config.TELEGRAM_MODE,
      telegramOwnerLocked: Boolean(config.ALLOWED_TELEGRAM_USER_ID),
      googleConfigured: googleStatus.configured,
      googleConnected: googleStatus.connected,
    });
  });

  if (config.TELEGRAM_BOT_TOKEN) {
    bot = createTelegramBot({
      token: config.TELEGRAM_BOT_TOKEN,
      allowedUserId: config.ALLOWED_TELEGRAM_USER_ID,
      getBrain,
      runFullBriefing: async () => {
        const output = await runDailyBriefing({
          getBrain,
          bot,
          triggerType: 'telegram',
        });
        return output.summaryText;
      },
    });
  }

  if (bot && config.TELEGRAM_MODE === 'webhook') {
    if (!config.TELEGRAM_WEBHOOK_URL) {
      throw new Error('TELEGRAM_WEBHOOK_URL is required when TELEGRAM_MODE=webhook.');
    }
    app.use(
      '/api/telegram/webhook',
      webhookCallback(bot, 'express', {
        secretToken: config.TELEGRAM_WEBHOOK_SECRET,
      }),
    );
  }

  app.use(
    '/api',
    createApiRouter({
      getBrain,
      getBot: () => bot,
      scheduler,
    }),
  );

  const server = app.listen(config.PORT, async () => {
    console.log(`[server] Listening on http://localhost:${config.PORT}`);
    await scheduler.startOrReschedule();

    if (bot) {
      if (config.TELEGRAM_MODE === 'webhook' && config.TELEGRAM_WEBHOOK_URL) {
        await bot.api.setWebhook(config.TELEGRAM_WEBHOOK_URL, {
          secret_token: config.TELEGRAM_WEBHOOK_SECRET,
        });
        console.log(`[telegram] Webhook registered at ${config.TELEGRAM_WEBHOOK_URL}`);
      } else {
        void bot.start({
          onStart: (botInfo) => {
            console.log(`[telegram] Bot @${botInfo.username} running in polling mode.`);
          },
        });
      }
    } else {
      console.log(
        '[telegram] TELEGRAM_BOT_TOKEN is not set in backend/.env — running HTTP API only.',
      );
    }
  });

  const shutdown = async () => {
    console.log('\n[server] Shutting down...');
    scheduler.stop();
    if (bot && config.TELEGRAM_MODE === 'polling') {
      await bot.stop();
    }
    server.close();
    await closePool();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((error) => {
  console.error('[server] Fatal startup error:', error);
  process.exit(1);
});
