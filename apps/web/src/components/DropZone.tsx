import { useState, type ChangeEvent, type DragEvent, type RefObject } from 'react';
import type { UploadedChatItem } from '../types/stats';
import { UploadCloudIcon } from './Icons';

export const MAX_BATCH_FILES = 5;

interface DropZoneProps {
  isParsing: boolean;
  parsingProgress: { done: number; total: number } | null;
  error: string | null;
  notice: string | null;
  uploadedItems: UploadedChatItem[];
  onFilesSelected: (files: File[]) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  fileInputRef?: RefObject<HTMLInputElement | null>;
}

function pluralFilesRu(count: number): string {
  if (count === 1) return '1 файл';
  if (count >= 2 && count <= 4) return `${count} файла`;
  return `${count} файлов`;
}

export function DropZone({
  isParsing,
  parsingProgress,
  error,
  notice,
  uploadedItems,
  onFilesSelected,
  onRemoveItem,
  onClearAll,
  fileInputRef,
}: DropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const primaryStats = uploadedItems[0]?.stats ?? null;
  const canAddMore = uploadedItems.length < MAX_BATCH_FILES;

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
  };

  const titleText = isParsing
    ? parsingProgress && parsingProgress.total > 1
      ? `Разбираем файлы (${parsingProgress.done + 1} из ${parsingProgress.total})…`
      : 'Разбираем историю в браузере…'
    : uploadedItems.length === 0
      ? 'Перетащите один или несколько result.json'
      : canAddMore
        ? 'Добавить ещё чат или канал (result.json)'
        : `Загружен максимум (${MAX_BATCH_FILES} из ${MAX_BATCH_FILES} файлов)`;

  return (
    <div id="upload-block" className="upload-block" aria-labelledby="upload-title">
      <div
        className={`dropzone ${isDragging ? 'dropzone--active' : ''} ${!canAddMore ? 'dropzone--full' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        data-testid="dropzone"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          multiple
          className="dropzone-input"
          onChange={handleInputChange}
          aria-label="Выбрать один или несколько файлов result.json"
          data-testid="file-input"
          disabled={isParsing || !canAddMore}
        />
        <div className="dropzone-row">
          <div className="dropzone-icon-wrap" aria-hidden="true">
            <UploadCloudIcon />
          </div>
          <div className="dropzone-copy">
            <div id="upload-title" className="dropzone-title">
              {titleText}
            </div>
            <div className="dropzone-hint">
              До {MAX_BATCH_FILES} чатов за раз · до 100 МБ каждый · всё остаётся в вашем браузере
            </div>
          </div>
          <span className="dropzone-cta" aria-hidden="true">
            {uploadedItems.length === 0
              ? 'Выбрать файлы'
              : canAddMore
                ? '+ Добавить ещё'
                : 'Лимит 5/5'}
          </span>
        </div>
      </div>

      <p className="dropzone-helper">Telegram Desktop → ⋮ → Экспорт истории чата → формат JSON</p>

      {error && (
        <div className="alert alert--error" role="alert" data-testid="parser-error">
          {error}
        </div>
      )}

      {notice && (
        <div className="alert alert--info" role="status" data-testid="batch-notice">
          {notice}
        </div>
      )}

      {uploadedItems.length > 0 && (
        <div className="uploaded-files-box" data-testid="uploaded-files-list">
          <div className="uploaded-files-header">
            <div className="uploaded-files-title">
              Загружено: <strong>{pluralFilesRu(uploadedItems.length)}</strong> из {MAX_BATCH_FILES}
            </div>
            {uploadedItems.length > 1 && (
              <button
                type="button"
                className="uploaded-files-clear"
                onClick={onClearAll}
                data-testid="clear-files-btn"
              >
                Очистить все
              </button>
            )}
          </div>

          <ul className="uploaded-files-ul">
            {uploadedItems.map((item, idx) => (
              <li
                key={item.id}
                className={`uploaded-file-row ${idx === 0 ? 'uploaded-file-row--primary' : ''}`}
                data-testid={`uploaded-file-item-${idx + 1}`}
              >
                <div className="uploaded-file-main">
                  <span className="uploaded-file-name">
                    <strong>{item.fileName}</strong>{' '}
                    <span className="uploaded-file-chat">({item.stats.chatTitle})</span>
                  </span>
                  <div className="uploaded-file-meta">
                    {idx === 0 && <span className="uploaded-file-badge">Превью</span>}
                    <span>
                      {item.stats.chatType === 'channel' ? 'Канал' : 'Чат'} ·{' '}
                      {item.stats.totalMessages.toLocaleString('ru-RU')}{' '}
                      {item.stats.chatType === 'channel' ? 'постов' : 'сообщ.'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="uploaded-file-remove"
                  onClick={() => onRemoveItem(item.id)}
                  aria-label={`Удалить ${item.fileName} (${item.stats.chatTitle})`}
                  data-testid={`remove-file-${idx + 1}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {primaryStats && primaryStats.fallbackNotice && (
        <div className="alert alert--warning" role="status" data-testid="fallback-notice">
          {primaryStats.fallbackNotice}
        </div>
      )}

      {primaryStats && (
        <div className="stats-summary-grid" data-testid="stats-summary">
          <div className="stat-chip">
            <div className="stat-chip-label">
              {uploadedItems.length > 1 ? 'Превью (1-й чат)' : 'Чат / канал'}
            </div>
            <div className="stat-chip-value">{primaryStats.chatTitle}</div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">
              {primaryStats.chatType === 'channel' ? 'Постов' : 'Сообщений'}
            </div>
            <div className="stat-chip-value">
              {primaryStats.totalMessages.toLocaleString('ru-RU')}
            </div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">Активных дней</div>
            <div className="stat-chip-value">{primaryStats.activeDays}</div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">Макс. серия</div>
            <div className="stat-chip-value">{primaryStats.longestStreakDays} дн.</div>
          </div>
        </div>
      )}
    </div>
  );
}
