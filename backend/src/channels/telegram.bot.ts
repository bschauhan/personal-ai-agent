import { Bot, type Context } from 'grammy';
import type { PersonalAgentBrain } from '../agent/brain.js';
import { getPool, recordAgentLog } from '../db/pool.js';
import { listWatchlists } from '../db/repositories.js';
import { checkWatchlistsForNewDeals } from '../tools/shopping.js';
import { splitMessageForTelegram } from './telegram.sender.js';

export type AccessCheckResult =
  | { allowed: true }
  | { allowed: false; reason: 'not_configured' | 'unauthorized' };

/** Fail-closed owner check for incoming Telegram messages. */
export function checkTelegramAccess(
  userId: number | undefined,
  allowedUserId: number | undefined,
): AccessCheckResult {
  if (!allowedUserId) {
    return { allowed: false, reason: 'not_configured' };
  }
  if (!userId || userId !== allowedUserId) {
    return { allowed: false, reason: 'unauthorized' };
  }
  return { allowed: true };
}

async function replyInChunks(ctx: Context, text: string): Promise<void> {
  for (const chunk of splitMessageForTelegram(text)) {
    await ctx.reply(chunk);
  }
}

async function saveTelegramIds(userId: number, chatId: number): Promise<void> {
  try {
    await getPool().execute(
      `UPDATE user_preferences
       SET telegram_user_id = ?, telegram_chat_id = ?
       ORDER BY id ASC
       LIMIT 1`,
      [userId, chatId],
    );
  } catch {
    // MySQL might not be started yet during initial local setup.
  }
}

export function createTelegramBot(options: {
  token: string;
  allowedUserId?: number;
  getBrain: () => PersonalAgentBrain;
  runFullBriefing?: () => Promise<string>;
}): Bot {
  const bot = new Bot(options.token);

  bot.command('start', async (ctx) => {
    const userId = ctx.from?.id;
    const chatId = ctx.chat.id;
    const access = checkTelegramAccess(userId, options.allowedUserId);

    if (!access.allowed) {
      if (access.reason === 'not_configured') {
        await ctx.reply(
          `Your Telegram User ID is: ${userId ?? 'unknown'}\n` +
            `Add ALLOWED_TELEGRAM_USER_ID=${userId ?? ''} to backend/.env and restart the server to lock this bot to you.`,
        );
        return;
      }
      await ctx.reply('Access denied. This is a private personal AI agent.');
      return;
    }

    await saveTelegramIds(userId!, chatId);
    await ctx.reply(
      'Personal AI Agent connected!\n\n' +
        'Commands:\n' +
        '/briefing - Full daily briefing (Google, News, AI Learning, Deals)\n' +
        '/watchlists - View your shopping watchlists\n' +
        '/deals - Check watchlists for new trusted-store deals\n' +
        '/help - Show help\n\n' +
        'Or ask anything naturally, like "Find a refurbished laptop under 45000 INR".',
    );
  });

  bot.command('help', async (ctx) => {
    const access = checkTelegramAccess(ctx.from?.id, options.allowedUserId);
    if (!access.allowed) {
      await ctx.reply('Access denied. This is a private personal AI agent.');
      return;
    }

    await ctx.reply(
      'Available commands:\n' +
        '/briefing - Run your complete daily briefing\n' +
        '/watchlists - List active shopping watchlists\n' +
        '/deals - Check watchlists for new deals right now\n' +
        '/help - Show this help message\n\n' +
        'You can also chat freely about emails, calendar, Drive files, news, AI learning, or shopping!',
    );
  });

  bot.command('briefing', async (ctx) => {
    const access = checkTelegramAccess(ctx.from?.id, options.allowedUserId);
    if (!access.allowed) {
      await ctx.reply('Access denied. This is a private personal AI agent.');
      return;
    }

    await ctx.replyWithChatAction('typing');
    try {
      if (options.runFullBriefing) {
        const summary = await options.runFullBriefing();
        await replyInChunks(ctx, summary);
      } else {
        const result = await options.getBrain().handleMessage({
          sessionId: `tg:${ctx.chat.id}`,
          triggerType: 'telegram',
          message:
            'Give me my daily briefing: unread emails, upcoming calendar events, recent Drive files, top news, today AI learning tip, and new shopping deals.',
        });
        await replyInChunks(ctx, result.reply);
      }
    } catch (error) {
      await ctx.reply(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  bot.command('watchlists', async (ctx) => {
    const access = checkTelegramAccess(ctx.from?.id, options.allowedUserId);
    if (!access.allowed) {
      await ctx.reply('Access denied. This is a private personal AI agent.');
      return;
    }

    try {
      const items = await listWatchlists(false);
      if (items.length === 0) {
        await ctx.reply('No shopping watchlists saved yet. Ask me to add one or use the Angular dashboard!');
        return;
      }
      const lines = items.map(
        (w) =>
          `#${w.id} [${w.isActive ? 'active' : 'paused'}] ${w.itemQuery} (${w.conditionType}, max ${w.maxPrice} ${w.currency})`,
      );
      await replyInChunks(ctx, `Your shopping watchlists:\n${lines.join('\n')}`);
    } catch (error) {
      await ctx.reply(`Could not read watchlists: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  bot.command('deals', async (ctx) => {
    const access = checkTelegramAccess(ctx.from?.id, options.allowedUserId);
    if (!access.allowed) {
      await ctx.reply('Access denied. This is a private personal AI agent.');
      return;
    }

    await ctx.replyWithChatAction('typing');
    try {
      const matches = await checkWatchlistsForNewDeals();
      if (matches.length === 0) {
        await ctx.reply('No brand-new deals found across your active watchlists right now.');
        return;
      }
      const lines = matches.flatMap((group) => [
        `Watchlist: ${group.itemQuery}`,
        ...group.newDeals.map(
          (d) =>
            `- ${d.title} (${d.price ? `${d.price} ${d.currency}` : d.storeDomain})\n  ${d.url}`,
        ),
      ]);
      await replyInChunks(ctx, lines.join('\n'));
    } catch (error) {
      await ctx.reply(`Error checking deals: ${error instanceof Error ? error.message : String(error)}`);
    }
  });

  bot.on('message:text', async (ctx) => {
    const userId = ctx.from?.id;
    const access = checkTelegramAccess(userId, options.allowedUserId);

    if (!access.allowed) {
      await recordAgentLog({
        triggerType: 'telegram',
        prompt: ctx.message.text,
        toolsUsed: [],
        status: 'denied',
        errorMessage: `Blocked user ${userId ?? 'unknown'} (${access.reason})`,
      });
      await ctx.reply(
        access.reason === 'not_configured'
          ? 'Bot not locked yet. Run /start to get your User ID and set ALLOWED_TELEGRAM_USER_ID in backend/.env.'
          : 'Access denied. This is a private personal AI agent.',
      );
      return;
    }

    await ctx.replyWithChatAction('typing');
    try {
      const result = await options.getBrain().handleMessage({
        sessionId: `tg:${ctx.chat.id}`,
        triggerType: 'telegram',
        message: ctx.message.text,
      });
      await replyInChunks(ctx, result.reply);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong.';
      await ctx.reply(`Error: ${message}`);
    }
  });

  bot.catch((err) => {
    console.error('[telegram] Bot error:', err.error);
  });

  return bot;
}
