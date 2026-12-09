export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export interface TelegramUser {
  id: number;
  first_name?: string;
  username?: string;
}

export interface TelegramDocument {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TelegramMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramUser;
  text?: string;
  document?: TelegramDocument;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  data?: string;
  message?: TelegramMessage;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface TelegramFileInfo {
  filePath: string;
  fileSize?: number;
}

export interface BotCommandSpec {
  command: string;
  description: string;
}

export interface TelegramApiClient {
  sendMessage(
    chatId: number | string,
    text: string,
    options?: {
      parseMode?: 'HTML';
      inlineKeyboard?: InlineKeyboardButton[][];
      disableWebPagePreview?: boolean;
    },
  ): Promise<void>;
  answerCallbackQuery(callbackQueryId: string, text?: string): Promise<void>;
  sendDocument(
    chatId: number | string,
    filename: string,
    content: Buffer,
    mimeType: string,
    caption?: string,
  ): Promise<void>;
  getFile(fileId: string): Promise<TelegramFileInfo>;
  downloadFile(filePath: string): Promise<Buffer>;
  getUpdates(offset: number, timeoutSec: number, signal?: AbortSignal): Promise<TelegramUpdate[]>;
  setMyCommands(commands: readonly BotCommandSpec[]): Promise<void>;
  deleteWebhook(): Promise<void>;
}

interface TelegramEnvelope<T> {
  ok?: boolean;
  description?: string;
  result?: T;
}

export function createTelegramApiClient(config: {
  token: string;
  apiBaseUrl: string;
}): TelegramApiClient {
  const baseUrl = config.apiBaseUrl.replace(/\/+$/, '');
  const botBase = `${baseUrl}/bot${config.token}`;
  const fileBase = `${baseUrl}/file/bot${config.token}`;

  async function callJson<T>(
    method: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<T> {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSignal])
      : timeoutSignal;

    const response = await fetch(`${botBase}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      throw new Error(`Telegram ${method} HTTP ${response.status}`);
    }

    const body = (await response.json()) as TelegramEnvelope<T>;
    if (!body.ok || body.result === undefined) {
      throw new Error(`Telegram ${method} rejected: ${body.description ?? 'unknown error'}`);
    }
    return body.result;
  }

  return {
    async sendMessage(chatId, text, options = {}) {
      await callJson<unknown>(
        'sendMessage',
        {
          chat_id: chatId,
          text,
          ...(options.parseMode ? { parse_mode: options.parseMode } : {}),
          ...(options.disableWebPagePreview !== undefined
            ? { disable_web_page_preview: options.disableWebPagePreview }
            : {}),
          ...(options.inlineKeyboard
            ? { reply_markup: { inline_keyboard: options.inlineKeyboard } }
            : {}),
        },
        12_000,
      );
    },

    async answerCallbackQuery(callbackQueryId, text) {
      await callJson<boolean>(
        'answerCallbackQuery',
        {
          callback_query_id: callbackQueryId,
          ...(text ? { text } : {}),
        },
        10_000,
      );
    },

    async sendDocument(chatId, filename, content, mimeType, caption) {
      const form = new FormData();
      form.append('chat_id', String(chatId));
      form.append(
        'document',
        new Blob([new Uint8Array(content)], { type: mimeType }),
        filename,
      );
      if (caption) {
        form.append('caption', caption);
      }

      const response = await fetch(`${botBase}/sendDocument`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(30_000),
      });

      if (!response.ok) {
        throw new Error(`Telegram sendDocument HTTP ${response.status}`);
      }

      const body = (await response.json()) as TelegramEnvelope<unknown>;
      if (!body.ok) {
        throw new Error(`Telegram sendDocument rejected: ${body.description ?? 'unknown error'}`);
      }
    },

    async getFile(fileId) {
      const result = await callJson<{ file_path?: string; file_size?: number }>(
        'getFile',
        { file_id: fileId },
        12_000,
      );
      if (!result.file_path) {
        throw new Error('Telegram getFile returned no file_path');
      }
      return { filePath: result.file_path, fileSize: result.file_size };
    },

    async downloadFile(filePath) {
      const cleanPath = filePath.replace(/^\/+/, '');
      const response = await fetch(`${fileBase}/${cleanPath}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`Telegram file download HTTP ${response.status}`);
      }
      return Buffer.from(await response.arrayBuffer());
    },

    async getUpdates(offset, timeoutSec, signal) {
      return callJson<TelegramUpdate[]>(
        'getUpdates',
        {
          offset,
          timeout: timeoutSec,
          allowed_updates: ['message', 'callback_query'],
        },
        (timeoutSec + 8) * 1000,
        signal,
      );
    },

    async setMyCommands(commands) {
      await callJson<boolean>('setMyCommands', { commands }, 10_000);
    },

    async deleteWebhook() {
      await callJson<boolean>('deleteWebhook', { drop_pending_updates: false }, 10_000);
    },
  };
}
