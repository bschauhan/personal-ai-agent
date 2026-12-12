import cron, { type ScheduledTask } from 'node-cron';
import type { Bot } from 'grammy';
import type { PersonalAgentBrain } from '../agent/brain.js';
import { sendTelegramMessage } from '../channels/telegram.sender.js';
import {
  getUserPreferences,
  saveDailyBriefing,
  type UserPreferences,
} from '../db/repositories.js';
import { fetchUpcomingCalendarEvents } from '../tools/calendar.js';
import { searchDriveFiles } from '../tools/drive.js';
import { fetchUnreadEmails } from '../tools/gmail.js';
import { getGoogleConnectionStatus } from '../tools/google.auth.js';
import { fetchAiUpdatesAndLearning, fetchTopicNews } from '../tools/news.js';
import { checkWatchlistsForNewDeals } from '../tools/shopping.js';
import { withRetry } from '../utils/retry.js';

/** Converts "HH:MM" into a daily 5-field cron expression ("M H * * *"). */
export function buildDailyCronExpression(briefingTime: string): string {
  const match = briefingTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return '0 8 * * *';
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return '0 8 * * *';
  }
  return `${minute} ${hour} * * *`;
}

export interface DailyBriefingOutput {
  briefingDate: string;
  summaryText: string;
  deliveredVia: 'telegram' | 'web' | 'both';
}

export async function runDailyBriefing(params: {
  getBrain: () => PersonalAgentBrain;
  bot: Bot | null;
  triggerType: 'cron' | 'telegram' | 'web';
}): Promise<DailyBriefingOutput> {
  const prefs: UserPreferences = await getUserPreferences();
  const today = new Date().toISOString().slice(0, 10);

  const googleStatus = await getGoogleConnectionStatus();
  const [topicNewsList, aiLearning, dealMatches, emails, events, files] =
    await Promise.all([
      Promise.all(
        prefs.newsTopics.slice(0, 3).map((topic) =>
          fetchTopicNews(topic, 3).catch(() => ({ topic, items: [] })),
        ),
      ),
      fetchAiUpdatesAndLearning(prefs.aiLevel, 4).catch(() => ({
        level: prefs.aiLevel,
        latestAiStories: [],
        learningInstruction: 'Teach one practical beginner AI concept.',
      })),
      checkWatchlistsForNewDeals().catch(() => []),
      googleStatus.connected
        ? fetchUnreadEmails({ maxResults: 5 }).catch(() => ({ emails: [] }))
        : Promise.resolve(null),
      googleStatus.connected
        ? fetchUpcomingCalendarEvents({ daysAhead: 1, maxResults: 8 }).catch(() => ({
            events: [],
          }))
        : Promise.resolve(null),
      googleStatus.connected
        ? searchDriveFiles({ maxResults: 5 }).catch(() => ({ files: [] }))
        : Promise.resolve(null),
    ]);

  const prompt = [
    `Create my concise, easy-to-read daily briefing for ${today}.`,
    'Format it with clean sections and real links:',
    '1) Today\'s Schedule & Inbox (Google Calendar, Gmail, Drive — or note if Google is not connected yet)',
    '2) Your Custom News',
    '3) Daily AI Updates & 1 Bite-Sized AI Concept to Learn',
    '4) New Trusted-Store Deals (only if new deals matched watchlists)',
    '',
    'Raw gathered data (JSON):',
    JSON.stringify({
      googleConnected: googleStatus.connected,
      emails: emails?.emails ?? [],
      calendarEvents: events?.events ?? [],
      recentDriveFiles: files?.files ?? [],
      topicNews: topicNewsList,
      aiLearning,
      newWatchlistDeals: dealMatches,
    }),
  ].join('\n');

  const result = await withRetry(
    () =>
      params.getBrain().handleMessage({
        sessionId: `briefing:${today}`,
        triggerType: params.triggerType,
        message: prompt,
      }),
    { attempts: 2, baseDelayMs: 500 },
  );

  let deliveredToTelegram = false;
  const targetChatId = prefs.telegramChatId ?? prefs.telegramUserId;
  if (params.bot && targetChatId && params.triggerType !== 'telegram') {
    await withRetry(
      () => sendTelegramMessage(params.bot!.api, targetChatId, result.reply),
      { attempts: 2, baseDelayMs: 400 },
    );
    deliveredToTelegram = true;
  } else if (params.triggerType === 'telegram') {
    deliveredToTelegram = true;
  }

  const deliveredVia: 'telegram' | 'web' | 'both' =
    params.triggerType === 'web' && deliveredToTelegram
      ? 'both'
      : deliveredToTelegram
        ? 'telegram'
        : 'web';

  try {
    await saveDailyBriefing({
      briefingDate: today,
      summaryText: result.reply,
      deliveredVia,
    });
  } catch (error) {
    console.warn('[briefing] Could not save briefing to MySQL:', error);
  }

  return {
    briefingDate: today,
    summaryText: result.reply,
    deliveredVia,
  };
}

export class DailyBriefingScheduler {
  private task: ScheduledTask | null = null;

  constructor(
    private readonly deps: {
      getBrain: () => PersonalAgentBrain;
      getBot: () => Bot | null;
    },
  ) {}

  async startOrReschedule(): Promise<{ cronExpr: string; timezone: string }> {
    if (this.task) {
      this.task.stop();
      this.task = null;
    }

    const prefs = await getUserPreferences();
    const cronExpr = buildDailyCronExpression(prefs.briefingTime);
    const timezone = prefs.timezone || 'Asia/Kolkata';

    this.task = cron.schedule(
      cronExpr,
      () => {
        void this.executeScheduledRun();
      },
      { timezone },
    );

    console.log(`[scheduler] Daily briefing scheduled at "${cronExpr}" (${timezone}).`);
    return { cronExpr, timezone };
  }

  private async executeScheduledRun(): Promise<void> {
    const bot = this.deps.getBot();
    try {
      await runDailyBriefing({
        getBrain: this.deps.getBrain,
        bot,
        triggerType: 'cron',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[scheduler] Daily briefing failed:', message);

      const prefs = await getUserPreferences();
      const targetChatId = prefs.telegramChatId ?? prefs.telegramUserId;
      if (bot && targetChatId) {
        await sendTelegramMessage(
          bot.api,
          targetChatId,
          `Daily briefing failed after retries: ${message}`,
        ).catch(() => undefined);
      }
    }
  }

  stop(): void {
    if (this.task) {
      this.task.stop();
      this.task = null;
    }
  }
}
