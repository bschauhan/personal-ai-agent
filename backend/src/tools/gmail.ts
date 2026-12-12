import { google } from 'googleapis';
import { withRetry } from '../utils/retry.js';
import { getAuthorizedGoogleClient } from './google.auth.js';

export interface EmailSummary {
  id: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

/** Reads unread or query-matched Gmail messages (read-only). */
export async function fetchUnreadEmails(params?: {
  maxResults?: number;
  query?: string;
}): Promise<{ emails: EmailSummary[] }> {
  const auth = await getAuthorizedGoogleClient();
  const gmail = google.gmail({ version: 'v1', auth });
  const maxResults = Math.min(Math.max(params?.maxResults ?? 5, 1), 15);
  const query = params?.query?.trim() || 'is:unread';

  const listResponse = await withRetry(() =>
    gmail.users.messages.list({
      userId: 'me',
      q: query,
      maxResults,
    }),
  );

  const messageRefs = listResponse.data.messages ?? [];
  const emails: EmailSummary[] = [];

  for (const ref of messageRefs) {
    if (!ref.id) continue;
    const detail = await gmail.users.messages.get({
      userId: 'me',
      id: ref.id,
      format: 'metadata',
      metadataHeaders: ['Subject', 'From', 'Date'],
    });
    const headers = detail.data.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

    emails.push({
      id: ref.id,
      subject: getHeader('Subject') || '(No subject)',
      from: getHeader('From') || 'Unknown sender',
      date: getHeader('Date'),
      snippet: detail.data.snippet ?? '',
    });
  }

  return { emails };
}

/**
 * Creates a Gmail draft without sending it automatically.
 * Keeps external email sending under explicit user review.
 */
export async function createEmailDraft(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ draftId: string; status: string; to: string; subject: string }> {
  const auth = await getAuthorizedGoogleClient();
  const gmail = google.gmail({ version: 'v1', auth });

  const rawLines = [
    `To: ${params.to.trim()}`,
    `Subject: ${params.subject.trim()}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    params.body,
  ];
  const encoded = Buffer.from(rawLines.join('\r\n'), 'utf8').toString('base64url');

  const draft = await gmail.users.drafts.create({
    userId: 'me',
    requestBody: {
      message: { raw: encoded },
    },
  });

  return {
    draftId: draft.data.id ?? '',
    status: 'draft_created_pending_user_review',
    to: params.to.trim(),
    subject: params.subject.trim(),
  };
}
