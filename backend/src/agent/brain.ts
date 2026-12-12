import {
  GoogleGenAI,
  createPartFromFunctionResponse,
  type Content,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';
import { config } from '../config/env.js';
import { recordAgentLog } from '../db/pool.js';
import { agentToolDeclarations, toolHandlers, type ToolHandler } from './tools.js';

const SYSTEM_INSTRUCTION = `You are a helpful, beginner-friendly Personal AI Agent.
Keep your answers clear, structured, and concise so they read cleanly on Telegram and in the web dashboard.

Capabilities:
1. Custom topic news (get_topic_news)
2. Daily AI updates & bite-sized AI learning (get_daily_ai_learning)
3. Trusted-store shopping search & watchlists (search_trusted_shopping, manage_shopping_watchlist, list_trusted_stores)
4. Google Workspace: Gmail inbox (get_unread_emails), Gmail drafts (create_email_draft), Google Calendar (get_calendar_events), Google Drive (search_drive_files)

Safety rules:
- Shopping is strictly recommend-only from allowlisted trusted stores; return links and prices and never claim to purchase items.
- For outgoing emails, always create a draft using create_email_draft and ask the user to review/send it.
- If Google Workspace is not connected yet, tell the user clearly they can connect their Google account from the dashboard Connections tab.
- Always include real links when citing news, deals, calendar events, or Drive files.`;

const MAX_TOOL_ROUNDS = 6;
const MAX_HISTORY_TURNS = 10;

export interface AgentResult {
  reply: string;
  toolsUsed: string[];
}

export type GenerateContentFn = (params: {
  model: string;
  contents: Content[];
}) => Promise<Pick<GenerateContentResponse, 'candidates' | 'functionCalls' | 'text'>>;

export class PersonalAgentBrain {
  private readonly historyBySession = new Map<string, Content[]>();
  private readonly generateContent: GenerateContentFn;
  private readonly handlers: Record<string, ToolHandler>;

  constructor(options?: {
    apiKey?: string;
    model?: string;
    generateContent?: GenerateContentFn;
    handlers?: Record<string, ToolHandler>;
  }) {
    const model = options?.model ?? config.GEMINI_MODEL;
    this.handlers = options?.handlers ?? toolHandlers;

    if (options?.generateContent) {
      this.generateContent = options.generateContent;
    } else {
      const apiKey = options?.apiKey ?? config.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is missing. Add it to backend/.env before chatting.');
      }
      const ai = new GoogleGenAI({ apiKey });
      this.generateContent = ({ contents }) =>
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            tools: [{ functionDeclarations: agentToolDeclarations }],
          },
        });
    }
  }

  async handleMessage(params: {
    sessionId: string;
    message: string;
    triggerType: 'cron' | 'telegram' | 'web';
  }): Promise<AgentResult> {
    const trimmed = params.message.trim();
    if (!trimmed) {
      return { reply: 'Please send a non-empty message.', toolsUsed: [] };
    }

    const previousHistory = this.historyBySession.get(params.sessionId) ?? [];
    const contents: Content[] = [
      ...previousHistory,
      { role: 'user', parts: [{ text: trimmed }] },
    ];
    const toolsUsed: string[] = [];

    try {
      let finalReply = '';

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const response = await this.generateContent({
          model: config.GEMINI_MODEL,
          contents,
        });

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const calls = response.functionCalls ?? [];
        if (calls.length === 0) {
          finalReply = response.text?.trim() || 'Done.';
          break;
        }

        const responseParts: Part[] = [];
        for (const call of calls) {
          const name = call.name ?? 'unknown_tool';
          toolsUsed.push(name);
          const handler = this.handlers[name];

          let payload: Record<string, unknown>;
          if (!handler) {
            payload = { error: `Unknown tool: ${name}` };
          } else {
            try {
              payload = await handler((call.args as Record<string, unknown>) ?? {});
            } catch (err) {
              payload = { error: err instanceof Error ? err.message : String(err) };
            }
          }

          responseParts.push(
            createPartFromFunctionResponse(call.id ?? name, name, payload),
          );
        }

        contents.push({ role: 'user', parts: responseParts });
      }

      if (!finalReply) {
        finalReply = 'I reached the tool step limit while working on that. Please try a narrower request.';
      }

      this.historyBySession.set(
        params.sessionId,
        contents.slice(-(MAX_HISTORY_TURNS * 2)),
      );

      await recordAgentLog({
        triggerType: params.triggerType,
        prompt: trimmed,
        toolsUsed,
        status: 'success',
      });

      return { reply: finalReply, toolsUsed };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await recordAgentLog({
        triggerType: params.triggerType,
        prompt: trimmed,
        toolsUsed,
        status: 'error',
        errorMessage: message,
      });
      throw error;
    }
  }
}
