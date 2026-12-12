import { Router } from 'express';
import { z } from 'zod';
import type { PersonalAgentBrain } from '../agent/brain.js';
import { config } from '../config/env.js';
import {
  createTrustedStore,
  createWatchlist,
  deleteTrustedStore,
  deleteWatchlist,
  getUserPreferences,
  listDailyBriefings,
  listRecentAgentLogs,
  listRecentDealAlerts,
  listTrustedStores,
  listWatchlists,
  toggleTrustedStore,
  toggleWatchlist,
  updateUserPreferences,
} from '../db/repositories.js';
import {
  runDailyBriefing,
  type DailyBriefingScheduler,
} from '../scheduler/dailyBriefing.js';
import {
  completeGoogleOAuth,
  disconnectGoogle,
  getGoogleAuthUrl,
  getGoogleConnectionStatus,
} from '../tools/google.auth.js';
import type { Bot } from 'grammy';

const chatBodySchema = z.object({
  message: z.string().trim().min(1, 'message is required'),
  sessionId: z.string().trim().min(1).default('web:default'),
});

const preferencesSchema = z.object({
  briefingTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format'),
  timezone: z.string().trim().min(1),
  newsTopics: z.array(z.string().trim().min(1)).min(1),
  aiLevel: z.enum(['beginner', 'intermediate', 'advanced']),
});

const createStoreSchema = z.object({
  name: z.string().trim().min(1),
  domain: z.string().trim().min(3),
  country: z.string().trim().min(2).max(8).default('IN'),
});

const toggleSchema = z.object({
  isActive: z.boolean(),
});

const createWatchlistSchema = z.object({
  itemQuery: z.string().trim().min(1),
  conditionType: z.enum(['new', 'refurbished', 'any']).default('any'),
  minPrice: z.number().nonnegative().nullable().optional(),
  maxPrice: z.number().positive(),
  currency: z.string().trim().min(3).max(8).default('INR'),
});

export function createApiRouter(deps: {
  getBrain: () => PersonalAgentBrain;
  getBot: () => Bot | null;
  scheduler: DailyBriefingScheduler;
}): Router {
  const router = Router();

  router.post('/chat', async (req, res) => {
    const parsed = chatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    try {
      const result = await deps.getBrain().handleMessage({
        sessionId: parsed.data.sessionId,
        message: parsed.data.message,
        triggerType: 'web',
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Internal server error',
      });
    }
  });

  router.get('/preferences', async (_req, res) => {
    res.json(await getUserPreferences());
  });

  router.put('/preferences', async (req, res) => {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }

    try {
      const updated = await updateUserPreferences(parsed.data);
      await deps.scheduler.startOrReschedule();
      res.json(updated);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to save preferences',
      });
    }
  });

  router.get('/trusted-stores', async (_req, res) => {
    try {
      res.json(await listTrustedStores(false));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list stores',
      });
    }
  });

  router.post('/trusted-stores', async (req, res) => {
    const parsed = createStoreSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      res.status(201).json(await createTrustedStore(parsed.data));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to add store',
      });
    }
  });

  router.patch('/trusted-stores/:id', async (req, res) => {
    const id = Number(req.params.id);
    const parsed = toggleSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Invalid store ID or payload' });
      return;
    }
    await toggleTrustedStore(id, parsed.data.isActive);
    res.json({ id, isActive: parsed.data.isActive });
  });

  router.delete('/trusted-stores/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid store ID' });
      return;
    }
    await deleteTrustedStore(id);
    res.status(204).end();
  });

  router.get('/watchlists', async (_req, res) => {
    try {
      res.json(await listWatchlists(false));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list watchlists',
      });
    }
  });

  router.post('/watchlists', async (req, res) => {
    const parsed = createWatchlistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      res.status(201).json(await createWatchlist(parsed.data));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create watchlist',
      });
    }
  });

  router.patch('/watchlists/:id', async (req, res) => {
    const id = Number(req.params.id);
    const parsed = toggleSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Invalid watchlist ID or payload' });
      return;
    }
    await toggleWatchlist(id, parsed.data.isActive);
    res.json({ id, isActive: parsed.data.isActive });
  });

  router.delete('/watchlists/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid watchlist ID' });
      return;
    }
    await deleteWatchlist(id);
    res.status(204).end();
  });

  router.get('/deals', async (_req, res) => {
    try {
      res.json(await listRecentDealAlerts(25));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list deals',
      });
    }
  });

  router.get('/briefings', async (_req, res) => {
    try {
      res.json(await listDailyBriefings(14));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to list briefings',
      });
    }
  });

  router.post('/briefings/run', async (_req, res) => {
    try {
      const output = await runDailyBriefing({
        getBrain: deps.getBrain,
        bot: deps.getBot(),
        triggerType: 'web',
      });
      res.json(output);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to run daily briefing',
      });
    }
  });

  router.get('/logs', async (_req, res) => {
    try {
      res.json(await listRecentAgentLogs(25));
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load logs',
      });
    }
  });

  router.get('/auth/google/status', async (_req, res) => {
    res.json(await getGoogleConnectionStatus());
  });

  router.get('/auth/google', (_req, res) => {
    try {
      res.redirect(getGoogleAuthUrl());
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Google OAuth not configured',
      });
    }
  });

  router.get('/auth/google/callback', async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) {
      res.status(400).send('Missing OAuth authorization code.');
      return;
    }
    try {
      await completeGoogleOAuth(code);
      res.redirect(`${config.FRONTEND_URL}/connections?google=connected`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google OAuth failed';
      res.status(500).send(`Google OAuth error: ${message}`);
    }
  });

  router.post('/auth/google/disconnect', async (_req, res) => {
    await disconnectGoogle();
    res.json({ connected: false });
  });

  return router;
}
