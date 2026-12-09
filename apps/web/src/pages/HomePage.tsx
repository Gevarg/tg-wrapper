import { useEffect, useRef, useState } from 'react';
import { PREVIEW_HEIGHT, PREVIEW_WIDTH, renderPreviewCard } from '../canvas/renderPreviewCards';
import { CheckoutPanel } from '../components/CheckoutPanel';
import { DropZone, MAX_BATCH_FILES } from '../components/DropZone';
import { GeoFaqSection, HOW_STEPS } from '../components/GeoFaqSection';
import { PreviewGallery } from '../components/PreviewGallery';
import { DEMO_PREVIEW_STATS } from '../data/demoStats';
import type { CardTheme, UploadedChatItem } from '../types/stats';
import type { ParserWorkerResponse } from '../workers/parser.worker';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

const HERO_FAN_INDICES = [0, 1, 2] as const;

export function HomePage({ onNavigate }: HomePageProps) {
  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fanCanvasRefs = useRef<Array<HTMLCanvasElement | null>>([null, null, null]);
  const queueRef = useRef<File[]>([]);
  const activeFileRef = useRef<File | null>(null);
  const batchTotalRef = useRef(0);
  const batchDoneRef = useRef(0);

  const [isParsing, setIsParsing] = useState(false);
  const [parsingProgress, setParsingProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [parseError, setParseError] = useState<string | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [uploadedItems, setUploadedItems] = useState<UploadedChatItem[]>([]);
  const [theme, setTheme] = useState<CardTheme>('new_year_gradient');

  useEffect(() => {
    const worker = new Worker(new URL('../workers/parser.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    const processNext = () => {
      const nextFile = queueRef.current.shift() ?? null;
      activeFileRef.current = nextFile;
      if (!nextFile) {
        setIsParsing(false);
        setParsingProgress(null);
        return;
      }
      setParsingProgress({ done: batchDoneRef.current, total: batchTotalRef.current });
      worker.postMessage({ type: 'parse', file: nextFile });
    };

    worker.onmessage = (event: MessageEvent<ParserWorkerResponse>) => {
      const payload = event.data;
      const currentFile = activeFileRef.current;
      batchDoneRef.current += 1;

      if (payload.type === 'success') {
        const fileName = currentFile?.name || 'result.json';
        const newItem: UploadedChatItem = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName,
          stats: payload.stats,
        };
        setUploadedItems((prev) => {
          if (prev.length >= MAX_BATCH_FILES) {
            return prev;
          }
          return [...prev, newItem];
        });
        setParseError(null);
      } else {
        const label = currentFile ? ` (${currentFile.name})` : '';
        setParseError(`${payload.message}${label}`);
      }

      processNext();
    };

    worker.onerror = () => {
      queueRef.current = [];
      activeFileRef.current = null;
      setIsParsing(false);
      setParsingProgress(null);
      setParseError('Произошла ошибка в фоновом обработчике файла. Попробуйте другой result.json.');
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const primaryStats = uploadedItems[0]?.stats ?? null;
  const heroPreviewStats = primaryStats ?? DEMO_PREVIEW_STATS;

  useEffect(() => {
    let cancelled = false;
    const drawHeroFan = async () => {
      for (let slot = 0; slot < HERO_FAN_INDICES.length; slot += 1) {
        const canvas = fanCanvasRefs.current[slot];
        if (!canvas || cancelled) {
          continue;
        }
        await renderPreviewCard(canvas, HERO_FAN_INDICES[slot], heroPreviewStats, theme);
      }
    };
    void drawHeroFan();
    return () => {
      cancelled = true;
    };
  }, [heroPreviewStats, theme]);

  const handleFilesSelected = (files: File[]) => {
    const worker = workerRef.current;
    if (!worker) {
      setParseError('Воркер разбора ещё не инициализирован.');
      return;
    }

    const availableSlots = MAX_BATCH_FILES - uploadedItems.length - queueRef.current.length;
    if (availableSlots <= 0) {
      setBatchNotice(`Достигнут лимит ${MAX_BATCH_FILES} файлов за один заказ. Удалите лишние, чтобы добавить новые.`);
      return;
    }

    const accepted = files.slice(0, availableSlots);
    if (files.length > accepted.length) {
      setBatchNotice(
        `В один заказ можно добавить до ${MAX_BATCH_FILES} чатов — взяты первые ${accepted.length} файла.`,
      );
    } else {
      setBatchNotice(null);
    }

    setParseError(null);
    const wasIdle = !activeFileRef.current && queueRef.current.length === 0;
    queueRef.current.push(...accepted);

    if (wasIdle) {
      batchDoneRef.current = 0;
      batchTotalRef.current = accepted.length;
      const firstFile = queueRef.current.shift() ?? null;
      activeFileRef.current = firstFile;
      if (firstFile) {
        setIsParsing(true);
        setParsingProgress({ done: 0, total: accepted.length });
        worker.postMessage({ type: 'parse', file: firstFile });
      }
    } else {
      batchTotalRef.current += accepted.length;
      setParsingProgress({ done: batchDoneRef.current, total: batchTotalRef.current });
    }
  };

  const handleRemoveItem = (id: string) => {
    setUploadedItems((prev) => prev.filter((item) => item.id !== id));
    setBatchNotice(null);
  };

  const handleClearAll = () => {
    setUploadedItems([]);
    setParseError(null);
    setBatchNotice(null);
  };

  const handleRequestUpload = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
      return;
    }
    document.getElementById('upload-block')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <>
      <section className="band band--hero">
        <div className="aurora-bg" aria-hidden="true">
          <span className="aurora-orb aurora-orb--a" />
          <span className="aurora-orb aurora-orb--b" />
          <span className="aurora-orb aurora-orb--c" />
          <span className="snow-layer snow-layer--near" />
          <span className="snow-layer snow-layer--far" />
        </div>

        <div className="band-inner hero-center">
          <h1>
            Итоги 2026 года
            <br />в вашем <span className="hero-shimmer">Telegram</span>
          </h1>
          <p className="hero-subtitle">
            Локальный разбор <code>result.json</code> прямо в браузере — загрузите 1 или сразу до 5
            чатов и получите праздничные сторис-карточки.
          </p>

          <DropZone
            isParsing={isParsing}
            parsingProgress={parsingProgress}
            error={parseError}
            notice={batchNotice}
            uploadedItems={uploadedItems}
            onFilesSelected={handleFilesSelected}
            onRemoveItem={handleRemoveItem}
            onClearAll={handleClearAll}
            fileInputRef={fileInputRef}
          />

          <div className="hero-how-steps" aria-label="Как сделать итоги года за 3 шага">
            <ol className="how-steps-grid how-steps-grid--hero">
              {HOW_STEPS.map((item) => (
                <li key={item.step} className="how-step-card">
                  <span className="how-step-num">{item.step}</span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="band-inner hero-showcase" aria-label="Живой пример карточек-сторис">
          <div className="hero-fan" data-testid="hero-preview-fan">
            {HERO_FAN_INDICES.map((cardIdx, slot) => (
              <div
                key={cardIdx}
                className={`hero-fan-card hero-fan-card--${slot + 1}`}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
              >
                <canvas
                  ref={(el) => {
                    fanCanvasRefs.current[slot] = el;
                  }}
                  width={PREVIEW_WIDTH}
                  height={PREVIEW_HEIGHT}
                  className="hero-fan-canvas"
                />
                <div className="canvas-shield" aria-hidden="true" />
              </div>
            ))}
          </div>
          <div className="hero-stage-caption">
            {primaryStats
              ? uploadedItems.length > 1
                ? `Превью 1-го чата · ${primaryStats.chatTitle} (+ ещё ${uploadedItems.length - 1} в заказе)`
                : `Ваши итоги · ${primaryStats.chatTitle}`
              : 'Пример карточек — переключите тему или загрузите свой чат'}
          </div>
        </div>
      </section>

      <PreviewGallery
        stats={primaryStats}
        uploadedCount={uploadedItems.length}
        theme={theme}
        onThemeChange={setTheme}
        onRequestUpload={handleRequestUpload}
      />

      <CheckoutPanel uploadedItems={uploadedItems} theme={theme} onNavigate={onNavigate} />

      <GeoFaqSection />
    </>
  );
}
