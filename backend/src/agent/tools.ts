import { Type, type FunctionDeclaration } from '@google/genai';
import { config } from '../config/env.js';
import {
  createWatchlist,
  deleteWatchlist,
  listWatchlists,
  type ConditionType,
} from '../db/repositories.js';
import { fetchUpcomingCalendarEvents } from '../tools/calendar.js';
import { searchDriveFiles } from '../tools/drive.js';
import { createEmailDraft, fetchUnreadEmails } from '../tools/gmail.js';
import { fetchAiUpdatesAndLearning, fetchTopicNews } from '../tools/news.js';
import {
  getEffectiveTrustedStores,
  searchTrustedShopping,
} from '../tools/shopping.js';

export const agentToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_topic_news',
    description:
      'Fetch the latest news headlines for a specific topic, industry, or region.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'Topic or search query, e.g. "AI startups" or "India tech".',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of headlines to return (1 to 10, default 5).',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'get_daily_ai_learning',
    description:
      'Fetch the latest AI news updates and guidance for teaching one daily AI concept.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        level: {
          type: Type.STRING,
          description: 'Learner level: "beginner", "intermediate", or "advanced".',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of AI stories to fetch (1 to 10, default 5).',
        },
      },
    },
  },
  {
    name: 'search_trusted_shopping',
    description:
      'Search only allowlisted trusted websites for new or refurbished products (such as phones or laptops) within a price range.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Product search query, e.g. "iPhone 14" or "ThinkPad laptop".',
        },
        condition: {
          type: Type.STRING,
          description: 'Product condition: "new", "refurbished", or "any".',
        },
        minPrice: {
          type: Type.NUMBER,
          description: 'Optional minimum budget.',
        },
        maxPrice: {
          type: Type.NUMBER,
          description: 'Optional maximum budget.',
        },
        currency: {
          type: Type.STRING,
          description: 'Currency code such as "INR" or "USD".',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'manage_shopping_watchlist',
    description:
      'List, add, or remove items from the user shopping deal watchlist in MySQL.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: '"list", "add", or "remove".',
        },
        itemQuery: {
          type: Type.STRING,
          description: 'Required when action is "add".',
        },
        condition: {
          type: Type.STRING,
          description: '"new", "refurbished", or "any" when adding.',
        },
        maxPrice: {
          type: Type.NUMBER,
          description: 'Maximum price budget when adding.',
        },
        currency: {
          type: Type.STRING,
          description: 'Currency code (e.g. "INR" or "USD") when adding.',
        },
        watchlistId: {
          type: Type.INTEGER,
          description: 'Watchlist ID when action is "remove".',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'list_trusted_stores',
    description: 'List the currently active trusted shopping websites.',
  },
  {
    name: 'get_unread_emails',
    description: 'Read unread or matching emails from the connected Gmail inbox.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional Gmail search query, defaults to "is:unread".',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Maximum emails to return (1 to 15, default 5).',
        },
      },
    },
  },
  {
    name: 'create_email_draft',
    description:
      'Create a Gmail draft for the user to review before sending (never sends directly).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        to: { type: Type.STRING, description: 'Recipient email address.' },
        subject: { type: Type.STRING, description: 'Email subject.' },
        body: { type: Type.STRING, description: 'Plain-text email body.' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'get_calendar_events',
    description: 'Fetch upcoming events from the user Google Calendar.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysAhead: {
          type: Type.INTEGER,
          description: 'How many days ahead to check (1 to 30, default 1).',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Max events to return (1 to 25, default 10).',
        },
      },
    },
  },
  {
    name: 'search_drive_files',
    description: 'Search or list recent files in the user Google Drive.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Optional filename filter. Leave empty for recent files.',
        },
        maxResults: {
          type: Type.INTEGER,
          description: 'Max files to return (1 to 20, default 8).',
        },
      },
    },
  },
];

export type ToolHandler = (args: Record<string, unknown>) => Promise<Record<string, unknown>>;

export const toolHandlers: Record<string, ToolHandler> = {
  async get_topic_news(args) {
    const topic =
      typeof args.topic === 'string' && args.topic.trim()
        ? args.topic.trim()
        : config.DEFAULT_NEWS_TOPIC;
    const limit = typeof args.limit === 'number' ? args.limit : 5;
    return await fetchTopicNews(topic, limit);
  },

  async get_daily_ai_learning(args) {
    const rawLevel = args.level;
    const level =
      rawLevel === 'intermediate' || rawLevel === 'advanced' || rawLevel === 'beginner'
        ? rawLevel
        : config.DEFAULT_AI_LEVEL;
    const limit = typeof args.limit === 'number' ? args.limit : 5;
    return await fetchAiUpdatesAndLearning(level, limit);
  },

  async search_trusted_shopping(args) {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query) {
      return { error: 'query is required' };
    }
    const rawCondition = args.condition;
    const condition: ConditionType =
      rawCondition === 'new' || rawCondition === 'refurbished' || rawCondition === 'any'
        ? rawCondition
        : 'any';
    return await searchTrustedShopping({
      query,
      condition,
      minPrice: typeof args.minPrice === 'number' ? args.minPrice : null,
      maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : null,
      currency: typeof args.currency === 'string' ? args.currency : 'INR',
    });
  },

  async manage_shopping_watchlist(args) {
    const action = String(args.action ?? 'list');
    if (action === 'list') {
      return { watchlists: await listWatchlists(false) };
    }
    if (action === 'add') {
      const itemQuery = typeof args.itemQuery === 'string' ? args.itemQuery.trim() : '';
      const maxPrice = typeof args.maxPrice === 'number' ? args.maxPrice : 0;
      if (!itemQuery || maxPrice <= 0) {
        return { error: 'itemQuery and a positive maxPrice are required to add a watchlist.' };
      }
      const rawCondition = args.condition;
      const conditionType: ConditionType =
        rawCondition === 'new' || rawCondition === 'refurbished' || rawCondition === 'any'
          ? rawCondition
          : 'any';
      const created = await createWatchlist({
        itemQuery,
        conditionType,
        maxPrice,
        currency: typeof args.currency === 'string' ? args.currency : 'INR',
      });
      return { created };
    }
    if (action === 'remove') {
      const id = Number(args.watchlistId);
      if (!Number.isInteger(id) || id <= 0) {
        return { error: 'Valid watchlistId is required to remove.' };
      }
      await deleteWatchlist(id);
      return { removedId: id };
    }
    return { error: `Unsupported watchlist action: ${action}` };
  },

  async list_trusted_stores() {
    return { stores: await getEffectiveTrustedStores() };
  },

  async get_unread_emails(args) {
    return await fetchUnreadEmails({
      query: typeof args.query === 'string' ? args.query : undefined,
      maxResults: typeof args.maxResults === 'number' ? args.maxResults : undefined,
    });
  },

  async create_email_draft(args) {
    const to = typeof args.to === 'string' ? args.to : '';
    const subject = typeof args.subject === 'string' ? args.subject : '';
    const body = typeof args.body === 'string' ? args.body : '';
    if (!to || !subject || !body) {
      return { error: 'to, subject, and body are required.' };
    }
    return await createEmailDraft({ to, subject, body });
  },

  async get_calendar_events(args) {
    return await fetchUpcomingCalendarEvents({
      daysAhead: typeof args.daysAhead === 'number' ? args.daysAhead : undefined,
      maxResults: typeof args.maxResults === 'number' ? args.maxResults : undefined,
    });
  },

  async search_drive_files(args) {
    return await searchDriveFiles({
      query: typeof args.query === 'string' ? args.query : undefined,
      maxResults: typeof args.maxResults === 'number' ? args.maxResults : undefined,
    });
  },
};
