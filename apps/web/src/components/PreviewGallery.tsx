import { useEffect, useRef, useState } from 'react';
import {
  PREVIEW_CARD_TITLES,
  PREVIEW_HEIGHT,
  PREVIEW_WIDTH,
  renderPreviewCard,
} from '../canvas/renderPreviewCards';
import { DEMO_PREVIEW_STATS } from '../data/demoStats';
import type { CardTheme, StatsPayload } from '../types/stats';
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon, UploadCloudIcon } from './Icons';
import { ThemeSelector } from './ThemeSelector';

interface PreviewGalleryProps {
  stats: StatsPayload | null;
  uploadedCount?: number;
  theme: CardTheme;
  onThemeChange: (theme: CardTheme) => void;
  onRequestUpload: () => void;
}

export function PreviewGallery({
  stats,
  uploadedCount = 0,
  theme,
  onThemeChange,
  onRequestUpload,
}: PreviewGalleryProps) {
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([null, null, null, null, null]);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const [renderedCount, setRenderedCount] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);

  const isDemo = stats === null;
  const activeStats = stats ?? DEMO_PREVIEW_STATS;

  useEffect(() => {
    let cancelled = false;
    setRenderedCount(0);

    const renderAll = async () => {
      let done = 0;
      for (let i = 0; i < 5; i += 1) {
        const canvas = canvasRefs.current[i];
        if (!canvas || cancelled) {
          continue;
        }
        await renderPreviewCard(canvas, i, activeStats, theme);
        done += 1;
      }
      if (!cancelled) {
        setRenderedCount(done);
      }
    };

    void renderAll();

    return () => {
      cancelled = true;
    };
  }, [activeStats, theme]);

  const handleSliderScroll = () => {
    const container = sliderRef.current;
    if (!container) {
      return;
    }

    const children = container.querySelectorAll<HTMLElement>('.preview-story-item');
    if (children.length === 0) {
      return;
    }

    const viewportCenter = container.scrollLeft + container.clientWidth / 2;
    let closestIdx = 0;
    let closestDistance = Number.POSITIVE_INFINITY;

    children.forEach((child, idx) => {
      const childCenter = child.offsetLeft + child.offsetWidth / 2;
      const distance = Math.abs(childCenter - viewportCenter);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIdx = idx;
      }
    });

    setActiveSlide(closestIdx);
  };

  const scrollToSlide = (index: number) => {
    const clamped = Math.max(0, Math.min(PREVIEW_CARD_TITLES.length - 1, index));
    const container = sliderRef.current;
    if (!container) {
      return;
    }

    const children = container.querySelectorAll<HTMLElement>('.preview-story-item');
    const target = children[clamped];
    if (!target) {
      return;
    }

    const targetLeft = target.offsetLeft - (container.clientWidth - target.offsetWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    setActiveSlide(clamped);
  };

  const handleScrollToCheckout = () => {
    document.getElementById('checkout-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="band band--gallery" aria-labelledby="preview-title">
      <div className="band-inner">
        <div className="gallery-header">
          <div>
            <div className="section-eyebrow-row">
              <h2 id="preview-title" className="section-title">
                5 карточек-сторис
              </h2>
              <span className={`mode-badge ${isDemo ? 'mode-badge--demo' : 'mode-badge--live'}`}>
                {isDemo ? 'Пример' : 'Ваши карточки'}
              </span>
            </div>
            <p className="section-subtitle">
              {isDemo
                ? 'Переключайте темы оформления — после загрузки файла здесь сразу появятся ваши итоги.'
                : uploadedCount > 1
                  ? `Превью показано для первого загруженного чата («${stats.chatTitle}»). После оплаты HD-карточки 1080×1920, AI-разбор, ZIP и PDF сформируются сразу для всех ${uploadedCount} загруженных файлов.`
                  : 'Превью 540×960 с защитной переливной меткой только для просмотра. Чистые 7 PNG 1080×1920 и PDF — в пакете ниже.'}
            </p>
          </div>
        </div>

        <ThemeSelector selectedTheme={theme} onSelectTheme={onThemeChange} />

        <div className="preview-slider-stage">
          <button
            type="button"
            className="slider-arrow-btn slider-arrow-btn--prev"
            disabled={activeSlide === 0}
            onClick={() => scrollToSlide(activeSlide - 1)}
            aria-label="Предыдущая карточка"
            data-testid="slider-prev-btn"
          >
            <ChevronLeftIcon />
          </button>

          <div
            ref={sliderRef}
            onScroll={handleSliderScroll}
            className="preview-grid"
            data-testid={isDemo ? 'demo-preview-gallery' : 'preview-gallery'}
            data-rendered-cards={renderedCount}
          >
            {PREVIEW_CARD_TITLES.map((title, idx) => (
              <div key={title} className="preview-story-item">
                <div
                  className="preview-canvas-wrap"
                  data-testid={
                    isDemo ? `demo-preview-canvas-wrap-${idx + 1}` : `preview-canvas-wrap-${idx + 1}`
                  }
                  onContextMenu={(e) => e.preventDefault()}
                  onDragStart={(e) => e.preventDefault()}
                >
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[idx] = el;
                    }}
                    width={PREVIEW_WIDTH}
                    height={PREVIEW_HEIGHT}
                    className="preview-canvas"
                    data-testid={isDemo ? `demo-preview-card-${idx + 1}` : `preview-card-${idx + 1}`}
                  />
                  <div
                    className="canvas-shield"
                    aria-hidden="true"
                    data-testid={isDemo ? `demo-canvas-shield-${idx + 1}` : `canvas-shield-${idx + 1}`}
                  />
                </div>
                <div className="preview-story-caption">
                  {title.replace(/^\d+\.\s*/, `0${idx + 1} `)}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="slider-arrow-btn slider-arrow-btn--next"
            disabled={activeSlide === PREVIEW_CARD_TITLES.length - 1}
            onClick={() => scrollToSlide(activeSlide + 1)}
            aria-label="Следующая карточка"
            data-testid="slider-next-btn"
          >
            <ChevronRightIcon />
          </button>
        </div>

        <div
          className="preview-slider-nav"
          aria-label="Индикатор слайдов"
          data-testid="preview-slider-nav"
        >
          <div className="slider-dots">
            {PREVIEW_CARD_TITLES.map((title, idx) => (
              <button
                key={title}
                type="button"
                className={`slider-dot ${activeSlide === idx ? 'slider-dot--active' : ''}`}
                onClick={() => scrollToSlide(idx)}
                aria-label={`Карточка ${idx + 1} из ${PREVIEW_CARD_TITLES.length}`}
                aria-current={activeSlide === idx ? 'true' : undefined}
              />
            ))}
          </div>
        </div>

        <div className="gallery-action-bar" data-testid="gallery-action-bar">
          <div className="gallery-action-copy">
            <div className="gallery-action-title">
              {isDemo ? 'Это пример на тестовых данных' : 'Ваши 5 карточек готовы к просмотру'}
            </div>
            <div className="gallery-action-subtitle">
              {isDemo
                ? 'Загрузите свой result.json, чтобы увидеть превью 5 карточек с вашими реальными итогами'
                : 'Сохранение превью отключено · получите все 7 HD-карточек 1080×1920 без водяного знака, ZIP и PDF'}
            </div>
          </div>

          {isDemo ? (
            <button
              type="button"
              className="btn btn--primary btn--pill"
              onClick={onRequestUpload}
              data-testid="upload-from-gallery-btn"
            >
              <UploadCloudIcon width="18" height="18" />
              <span>Загрузить result.json</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--primary btn--pill"
              onClick={handleScrollToCheckout}
              data-testid="scroll-to-checkout-btn"
            >
              <span>Получить HD-пакет (249 ₽)</span>
              <ArrowRightIcon />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
