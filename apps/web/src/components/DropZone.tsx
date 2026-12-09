import { useState, type ChangeEvent, type DragEvent, type RefObject } from 'react';
import type { StatsPayload } from '../types/stats';
import { UploadCloudIcon } from './Icons';

interface DropZoneProps {
  isParsing: boolean;
  error: string | null;
  stats: StatsPayload | null;
  onFileSelected: (file: File) => void;
  fileInputRef?: RefObject<HTMLInputElement | null>;
}

export function DropZone({
  isParsing,
  error,
  stats,
  onFileSelected,
  fileInputRef,
}: DropZoneProps) {
  const [isDragging, setIsDragging] = useState(false);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFileSelected(file);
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
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <div id="upload-block" className="upload-block" aria-labelledby="upload-title">
      <div
        className={`dropzone ${isDragging ? 'dropzone--active' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        data-testid="dropzone"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="dropzone-input"
          onChange={handleInputChange}
          aria-label="Выбрать файл result.json"
          data-testid="file-input"
          disabled={isParsing}
        />
        <div className="dropzone-row">
          <div className="dropzone-icon-wrap" aria-hidden="true">
            <UploadCloudIcon />
          </div>
          <div className="dropzone-copy">
            <div id="upload-title" className="dropzone-title">
              {isParsing ? 'Разбираем историю в браузере…' : 'Перетащите result.json сюда'}
            </div>
            <div className="dropzone-hint">Файлы до 100 МБ · всё остаётся на вашем устройстве</div>
          </div>
          <span className="dropzone-cta" aria-hidden="true">
            Выбрать файл
          </span>
        </div>
      </div>

      <p className="dropzone-helper">Telegram Desktop → ⋮ → Экспорт истории чата → формат JSON</p>

      {error && (
        <div className="alert alert--error" role="alert" data-testid="parser-error">
          {error}
        </div>
      )}

      {stats && stats.fallbackNotice && (
        <div className="alert alert--warning" role="status" data-testid="fallback-notice">
          {stats.fallbackNotice}
        </div>
      )}

      {stats && (
        <div className="stats-summary-grid" data-testid="stats-summary">
          <div className="stat-chip">
            <div className="stat-chip-label">Чат / канал</div>
            <div className="stat-chip-value">{stats.chatTitle}</div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">
              {stats.chatType === 'channel' ? 'Постов' : 'Сообщений'}
            </div>
            <div className="stat-chip-value">{stats.totalMessages.toLocaleString('ru-RU')}</div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">Активных дней</div>
            <div className="stat-chip-value">{stats.activeDays}</div>
          </div>
          <div className="stat-chip">
            <div className="stat-chip-label">Макс. серия</div>
            <div className="stat-chip-value">{stats.longestStreakDays} дн.</div>
          </div>
        </div>
      )}
    </div>
  );
}
