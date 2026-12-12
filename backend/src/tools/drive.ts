import { google } from 'googleapis';
import { withRetry } from '../utils/retry.js';
import { getAuthorizedGoogleClient } from './google.auth.js';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

/** Searches non-trashed Google Drive files by name or returns recently modified files. */
export async function searchDriveFiles(params?: {
  query?: string;
  maxResults?: number;
}): Promise<{ files: DriveFileSummary[] }> {
  const auth = await getAuthorizedGoogleClient();
  const drive = google.drive({ version: 'v3', auth });
  const maxResults = Math.min(Math.max(params?.maxResults ?? 8, 1), 20);

  const trimmed = params?.query?.trim();
  const qParts = ['trashed = false'];
  if (trimmed) {
    const escaped = trimmed.replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }

  const response = await withRetry(() =>
    drive.files.list({
      q: qParts.join(' and '),
      pageSize: maxResults,
      orderBy: 'modifiedTime desc',
      fields: 'files(id, name, mimeType, modifiedTime, webViewLink)',
    }),
  );

  const files: DriveFileSummary[] = (response.data.files ?? []).map((f) => ({
    id: f.id ?? '',
    name: f.name ?? 'Untitled',
    mimeType: f.mimeType ?? 'application/octet-stream',
    modifiedTime: f.modifiedTime ?? undefined,
    webViewLink: f.webViewLink ?? undefined,
  }));

  return { files };
}
