import type { Api } from 'grammy';

const TELEGRAM_MAX_LENGTH = 4000;

/** Splits a long message into Telegram-safe chunks under 4096 characters. */
export function splitMessageForTelegram(
  text: string,
  maxLength = TELEGRAM_MAX_LENGTH,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLength) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf('\n\n', maxLength);
    if (splitAt < maxLength * 0.4) {
      splitAt = remaining.lastIndexOf('\n', maxLength);
    }
    if (splitAt < maxLength * 0.4) {
      splitAt = remaining.lastIndexOf(' ', maxLength);
    }
    if (splitAt <= 0) {
      splitAt = maxLength;
    }

    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining.length > 0) {
    chunks.push(remaining);
  }

  return chunks;
}

/** Sends a potentially long reply to a Telegram chat in safe chunks. */
export async function sendTelegramMessage(
  api: Pick<Api, 'sendMessage'>,
  chatId: number | string,
  text: string,
): Promise<void> {
  const chunks = splitMessageForTelegram(text);
  for (const chunk of chunks) {
    await api.sendMessage(chatId, chunk);
  }
}
