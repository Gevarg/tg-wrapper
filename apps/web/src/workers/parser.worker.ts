import { parseTelegramExport } from '../parser/telegramParser';
import type { StatsPayload } from '../types/stats';

export const MAX_EXPORT_FILE_BYTES = 100 * 1024 * 1024; // 100 MB

export type ParserWorkerRequest = {
  type: 'parse';
  file: File;
};

export type ParserWorkerResponse =
  | {
      type: 'success';
      stats: StatsPayload;
      durationMs: number;
    }
  | {
      type: 'error';
      message: string;
    };

function postTypedMessage(payload: ParserWorkerResponse): void {
  self.postMessage(payload);
}

self.addEventListener('message', async (event: MessageEvent<ParserWorkerRequest>) => {
  const data = event.data;
  if (!data || data.type !== 'parse' || !(data.file instanceof File)) {
    postTypedMessage({
      type: 'error',
      message: 'Некорректный запрос к воркеру разбора файла.',
    });
    return;
  }

  const file = data.file;
  if (file.size === 0) {
    postTypedMessage({
      type: 'error',
      message: 'Выбран пустой файл. Загрузите result.json из экспорта Telegram Desktop.',
    });
    return;
  }

  if (file.size > MAX_EXPORT_FILE_BYTES) {
    postTypedMessage({
      type: 'error',
      message:
        'Файл превышает лимит 100 МБ. Экспортируйте только нужный чат за 2026 год без медиафайлов.',
    });
    return;
  }

  try {
    const startedAt = performance.now();
    const text = await file.text();

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      postTypedMessage({
        type: 'error',
        message: 'Не удалось прочитать JSON. Проверьте, что выбран файл result.json из Telegram Desktop.',
      });
      return;
    }

    const stats = parseTelegramExport(parsed);
    const durationMs = Math.round(performance.now() - startedAt);

    postTypedMessage({
      type: 'success',
      stats,
      durationMs,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Не удалось разобрать файл экспорта Telegram.';
    postTypedMessage({
      type: 'error',
      message,
    });
  }
});
