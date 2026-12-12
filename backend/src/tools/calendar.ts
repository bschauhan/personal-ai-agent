import { google } from 'googleapis';
import { withRetry } from '../utils/retry.js';
import { getAuthorizedGoogleClient } from './google.auth.js';

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

/** Lists upcoming Google Calendar events from the primary calendar. */
export async function fetchUpcomingCalendarEvents(params?: {
  daysAhead?: number;
  maxResults?: number;
}): Promise<{ events: CalendarEventSummary[] }> {
  const auth = await getAuthorizedGoogleClient();
  const calendar = google.calendar({ version: 'v3', auth });

  const daysAhead = Math.min(Math.max(params?.daysAhead ?? 1, 1), 30);
  const maxResults = Math.min(Math.max(params?.maxResults ?? 10, 1), 25);

  const now = new Date();
  const until = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const response = await withRetry(() =>
    calendar.events.list({
      calendarId: 'primary',
      timeMin: now.toISOString(),
      timeMax: until.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults,
    }),
  );

  const events: CalendarEventSummary[] = (response.data.items ?? []).map((item) => ({
    id: item.id ?? '',
    summary: item.summary ?? '(Untitled event)',
    start: item.start?.dateTime ?? item.start?.date ?? '',
    end: item.end?.dateTime ?? item.end?.date ?? '',
    location: item.location ?? undefined,
    htmlLink: item.htmlLink ?? undefined,
  }));

  return { events };
}
