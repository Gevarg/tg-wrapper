import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import brandIconUrl from '../assets/brand-icon.png';
import { CheckCircleIcon, DownloadIcon, ArrowRightIcon } from '../components/Icons';
import { getLegalRequisites } from '../components/Footer';
import {
  getOrderDownloadUrl,
  getOrderStatus,
  readStoredOrder,
  type OrderStatusResponse,
  type StoredOrderRef,
} from '../lib/api';

interface PaymentResultPageProps {
  mode: 'success' | 'fail';
  onNavigate: (path: string) => void;
}

interface RedirectMeta {
  invId: string | null;
  outSum: string | null;
  shpOrderId: string | null;
  isTest: boolean;
}

function parseRedirectMeta(): RedirectMeta {
  const params = new URLSearchParams(window.location.search);
  return {
    invId: params.get('InvId')?.trim() || params.get('invId')?.trim() || null,
    outSum: params.get('OutSum')?.trim() || params.get('outSum')?.trim() || null,
    shpOrderId: params.get('Shp_orderId')?.trim() || params.get('orderId')?.trim() || null,
    isTest: params.get('IsTest') === '1',
  };
}

export function PaymentResultPage({ mode, onNavigate }: PaymentResultPageProps) {
  const req = getLegalRequisites();
  const meta = useMemo(() => parseRedirectMeta(), []);

  const [storedRef] = useState<StoredOrderRef | null>(() => {
    const saved = readStoredOrder();
    if (!saved) {
      return null;
    }
    if (meta.shpOrderId && saved.orderId !== meta.shpOrderId) {
      return null;
    }
    return saved;
  });

  const [orderStatus, setOrderStatus] = useState<OrderStatusResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const checkOrder = useCallback(async (ref: StoredOrderRef, silent = false) => {
    if (!silent) {
      setIsChecking(true);
    }
    try {
      const nextStatus = await getOrderStatus(ref.orderId, ref.accessToken);
      setOrderStatus(nextStatus);
      setStatusError(null);
    } catch (err) {
      if (!silent) {
        setStatusError(err instanceof Error ? err.message : 'Не удалось проверить статус заказа.');
      }
    } finally {
      if (!silent) {
        setIsChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    if (mode !== 'success' || !storedRef) {
      return;
    }
    void checkOrder(storedRef);
  }, [mode, storedRef, checkOrder]);

  useEffect(() => {
    if (mode !== 'success' || !storedRef) {
      return;
    }
    if (orderStatus?.status === 'READY') {
      return;
    }

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts >= 60) {
        window.clearInterval(timer);
        return;
      }
      void checkOrder(storedRef, true);
    }, 2_000);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkOrder(storedRef, true);
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [mode, storedRef, orderStatus?.status, checkOrder]);

  const handleLinkClick = (targetPath: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(targetPath);
  };

  const isPaid = orderStatus?.status === 'PAID' || orderStatus?.status === 'READY';
  const isReady = orderStatus?.status === 'READY';

  if (mode === 'fail') {
    return (
      <section className="band band--legal" data-testid="payment-fail-page">
        <div className="band-inner">
          <div className="legal-doc payment-result-card">
            <div className="legal-topbar">
              <a
                href="/"
                className="legal-brand"
                onClick={handleLinkClick('/')}
                aria-label="На главную"
              >
                <img src={brandIconUrl} alt="Итоги года 2026" width="36" height="36" />
              </a>
              <a href="/" className="back-link" onClick={handleLinkClick('/')}>
                ← Вернуться на главную
              </a>
            </div>

            <span className="payment-badge payment-badge--fail">Оплата не завершена</span>
            <h1>Платёж отменён или не прошёл</h1>
            <p>
              Средства не списаны (если банк поставил временный холд — он снимается автоматически).
              Вы можете вернуться к оформлению и попробовать другой способ оплаты.
            </p>

            {(meta.invId || meta.outSum) && (
              <ul className="payment-meta-list" data-testid="payment-meta-list">
                {meta.invId && (
                  <li>
                    <strong>Номер счёта (InvId):</strong>{' '}
                    <span className="mono-code">{meta.invId}</span>
                  </li>
                )}
                {meta.outSum && (
                  <li>
                    <strong>Сумма:</strong> {meta.outSum} ₽
                  </li>
                )}
              </ul>
            )}

            <div className="payment-actions">
              <button
                type="button"
                className="btn btn--primary btn--pill"
                onClick={() => onNavigate('/#checkout-panel')}
                data-testid="retry-payment-btn"
              >
                <span>Повторить оплату</span>
                <ArrowRightIcon />
              </button>
              <a href="/" className="btn btn--secondary btn--pill" onClick={handleLinkClick('/')}>
                На главную
              </a>
            </div>

            <p className="payment-support-note">
              Вопросы по оплате: <a href={`mailto:${req.email}`}>{req.email}</a>
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="band band--legal" data-testid="payment-success-page">
      <div className="band-inner">
        <div className="legal-doc payment-result-card">
          <div className="legal-topbar">
            <a
              href="/"
              className="legal-brand"
              onClick={handleLinkClick('/')}
              aria-label="На главную"
            >
              <img src={brandIconUrl} alt="Итоги года 2026" width="36" height="36" />
            </a>
            <a href="/" className="back-link" onClick={handleLinkClick('/')}>
              ← Вернуться на главную
            </a>
          </div>

          <span
            className={`payment-badge ${isPaid ? 'payment-badge--success' : 'payment-badge--pending'}`}
          >
            {isPaid ? 'Оплата подтверждена' : 'Оплата принята Robokassa'}
          </span>

          <h1>
            {isReady
              ? 'Ваш HD-пакет «Итоги 2026» готов'
              : isPaid
                ? 'Собираем ваш HD-пакет и AI-разбор…'
                : 'Проверяем подтверждение оплаты…'}
          </h1>

          {(meta.invId || meta.outSum || orderStatus) && (
            <ul className="payment-meta-list" data-testid="payment-meta-list">
              {meta.invId && (
                <li>
                  <strong>Номер счёта (InvId):</strong>{' '}
                  <span className="mono-code">{meta.invId}</span>
                </li>
              )}
              {(orderStatus?.amount || meta.outSum) && (
                <li>
                  <strong>Сумма:</strong> {orderStatus?.amount ?? meta.outSum} ₽
                  {meta.isTest ? ' (тестовый платёж)' : ''}
                </li>
              )}
              {orderStatus && (
                <li>
                  <strong>Статус заказа:</strong>{' '}
                  <span className="mono-code" data-testid="success-order-status">
                    {orderStatus.status}
                  </span>
                </li>
              )}
            </ul>
          )}

          {storedRef && isPaid && !isReady && (
            <>
              <div className="alert alert--info">
                Платёж подтверждён сервером! Прямо сейчас формируются AI-психопортрет и 7
                HD-карточек 1080×1920 — кнопки скачивания появятся здесь автоматически через
                несколько секунд.
              </div>

              {orderStatus?.promoToken && (
                <div style={{ marginTop: 12, fontSize: '0.93rem' }}>
                  Промо-токен <strong>pack5</strong> (осталось генераций:{' '}
                  {orderStatus.promoRemainingUses ?? 0}):{' '}
                  <span className="mono-code" data-testid="success-promo-token">
                    {orderStatus.promoToken}
                  </span>
                </div>
              )}
            </>
          )}

          {storedRef && isReady && (
            <>
              <div className="alert alert--success">
                <CheckCircleIcon style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                Платёж подтверждён сервером. Все 7 PNG-карточек 1080×1920 (включая AI-психопортрет
                и номинации) и PDF готовы к скачиванию.
              </div>

              {orderStatus?.promoToken && (
                <div style={{ marginTop: 12, fontSize: '0.93rem' }}>
                  Промо-токен <strong>pack5</strong> (осталось генераций:{' '}
                  {orderStatus.promoRemainingUses ?? 0}):{' '}
                  <span className="mono-code" data-testid="success-promo-token">
                    {orderStatus.promoToken}
                  </span>
                </div>
              )}

              <div className="payment-actions">
                <a
                  href={getOrderDownloadUrl(storedRef.orderId, storedRef.accessToken, 'zip')}
                  className="btn btn--primary btn--pill"
                  data-testid="success-download-zip"
                >
                  <DownloadIcon />
                  <span>Скачать ZIP (7 PNG 1080×1920)</span>
                </a>
                <a
                  href={getOrderDownloadUrl(storedRef.orderId, storedRef.accessToken, 'pdf')}
                  className="btn btn--secondary btn--pill"
                  data-testid="success-download-pdf"
                >
                  <DownloadIcon />
                  <span>Скачать PDF (7 стр.)</span>
                </a>
              </div>
            </>
          )}

          {storedRef && !isPaid && (
            <>
              <p>
                Robokassa перенаправила вас обратно, сейчас сервер обрабатывает уведомление{' '}
                <code>ResultURL</code>. Обычно это занимает 1–3 секунды.
              </p>

              {statusError && (
                <div className="alert alert--error" role="alert">
                  {statusError}
                </div>
              )}

              <div className="payment-actions">
                <button
                  type="button"
                  className="btn btn--primary btn--pill"
                  disabled={isChecking}
                  onClick={() => checkOrder(storedRef)}
                  data-testid="success-refresh-btn"
                >
                  {isChecking ? 'Проверяем…' : 'Обновить статус заказа'}
                </button>
                <a
                  href="/#checkout-panel"
                  className="btn btn--secondary btn--pill"
                  onClick={handleLinkClick('/#checkout-panel')}
                >
                  Перейти к заказу
                </a>
              </div>
            </>
          )}

          {!storedRef && (
            <>
              <p>
                Спасибо за оплату! Как только сервер получит уведомление от Robokassa: если заказ
                оформлялся через Telegram-бота — готовый ZIP и PDF автоматически придут в чат; если
                через браузер — вернитесь на страницу, где оформлялся заказ, и нажмите «Проверить
                статус».
              </p>
              <div className="payment-actions">
                <a href="/" className="btn btn--primary btn--pill" onClick={handleLinkClick('/')}>
                  На главную
                </a>
              </div>
            </>
          )}

          <p className="payment-support-note">
            Поддержка: <a href={`mailto:${req.email}`}>{req.email}</a>
          </p>
        </div>
      </div>
    </section>
  );
}
