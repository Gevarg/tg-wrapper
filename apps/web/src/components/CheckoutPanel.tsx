import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import {
  ACTIVE_ORDER_STORAGE_KEY,
  createOrder,
  getOrderDownloadUrl,
  getOrderStatus,
  readStoredOrder,
  redeemPromoToken,
  saveStoredOrder,
  type OrderStatusResponse,
  type StoredOrderRef,
} from '../lib/api';
import type { CardTheme, TariffType, UploadedChatItem } from '../types/stats';
import { ArrowRightIcon, CheckCircleIcon, DownloadIcon, GiftIcon } from './Icons';

interface CheckoutPanelProps {
  uploadedItems: UploadedChatItem[];
  theme: CardTheme;
  onNavigate: (path: string) => void;
}

const SINGLE_UNIT_PRICE_RUB = 249;
const PACK5_PRICE_RUB = 999;

function pluralChatsRu(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} чат`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} чата`;
  return `${count} чатов`;
}

function pluralGenerationsRu(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} генерация`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} генерации`;
  return `${count} генераций`;
}

export function CheckoutPanel({ uploadedItems, theme, onNavigate }: CheckoutPanelProps) {
  const stats = uploadedItems[0]?.stats ?? null;
  const extraStats = uploadedItems.slice(1).map((item) => item.stats);
  const uploadedCount = uploadedItems.length;
  const effectiveCount = Math.max(1, uploadedCount);
  const singleTotalRub = SINGLE_UNIT_PRICE_RUB * effectiveCount;
  const remainingPromoAfterPack5 = Math.max(0, 5 - effectiveCount);
  const pack5SavingsRub = Math.max(0, SINGLE_UNIT_PRICE_RUB * 5 - PACK5_PRICE_RUB);
  const [tariff, setTariff] = useState<TariffType>('single');
  const [email, setEmail] = useState('');
  const [pdnConsent, setPdnConsent] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [activeOrderRef, setActiveOrderRef] = useState<StoredOrderRef | null>(null);
  const [orderStatus, setOrderStatus] = useState<OrderStatusResponse | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [promoInput, setPromoInput] = useState('');
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);
  const orderCardRef = useRef<HTMLDivElement | null>(null);

  const refreshStatus = useCallback(
    async (orderId: string, accessToken: string, silent = false) => {
      if (!silent) {
        setIsRefreshing(true);
      }
      try {
        const status = await getOrderStatus(orderId, accessToken);
        setOrderStatus(status);
        if (!silent) {
          setCheckoutError(null);
        }
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Ошибка проверки заказа';
          setCheckoutError(msg);
        }
      } finally {
        if (!silent) {
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlOrderId = params.get('orderId');
    const urlToken = params.get('accessToken');

    if (urlOrderId && urlToken) {
      const ref = { orderId: urlOrderId, accessToken: urlToken };
      saveStoredOrder(ref);
      setActiveOrderRef(ref);
      void refreshStatus(ref.orderId, ref.accessToken);
      return;
    }

    const stored = readStoredOrder();
    if (stored) {
      setActiveOrderRef(stored);
      void getOrderStatus(stored.orderId, stored.accessToken)
        .then((status) => {
          setOrderStatus(status);
        })
        .catch(() => {
          window.localStorage.removeItem(ACTIVE_ORDER_STORAGE_KEY);
          setActiveOrderRef(null);
        });
    }
  }, [refreshStatus]);

  useEffect(() => {
    if (!activeOrderRef) {
      return;
    }
    if (orderStatus?.status === 'READY') {
      return;
    }

    let attempts = 0;
    const poll = () => {
      attempts += 1;
      if (attempts > 120) {
        window.clearInterval(timer);
        return;
      }
      void refreshStatus(activeOrderRef.orderId, activeOrderRef.accessToken, true);
    };

    const timer = window.setInterval(poll, 2_500);

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshStatus(activeOrderRef.orderId, activeOrderRef.accessToken, true);
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [activeOrderRef, orderStatus?.status, refreshStatus]);

  const handleCheckoutSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCheckoutError(null);

    if (!stats) {
      setCheckoutError('Сначала загрузите файл result.json выше.');
      return;
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail.length > 0 && !pdnConsent) {
      setCheckoutError('Для отправки чека и ссылки на email отметьте согласие на обработку ПДн.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createOrder({
        stats,
        extraStats,
        theme,
        tariff,
        email: trimmedEmail || undefined,
        pdnConsent,
      });

      const ref = { orderId: created.orderId, accessToken: created.accessToken };
      saveStoredOrder(ref);
      setActiveOrderRef(ref);
      setPaymentUrl(created.paymentUrl);
      setOrderStatus({
        orderId: created.orderId,
        status: created.status,
        tariff: created.tariff,
        theme,
        amount: created.amount,
        chatCount: created.chatCount ?? effectiveCount,
        chatTitles: uploadedItems.map((item) => item.stats.chatTitle),
        promoToken: null,
        promoRemainingUses: null,
        createdAt: new Date().toISOString(),
        readyAt: null,
      });
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Ошибка оформления заказа');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRedeemSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRedeemError(null);
    setRedeemSuccess(null);

    if (!stats) {
      setRedeemError('Сначала загрузите файл result.json выше.');
      return;
    }

    if (promoInput.trim().length < 8) {
      setRedeemError('Введите корректный промо-код (от 8 символов).');
      return;
    }

    setIsRedeeming(true);
    try {
      const redeemed = await redeemPromoToken({
        promoToken: promoInput.trim(),
        stats,
        extraStats,
        theme,
      });

      const ref = { orderId: redeemed.orderId, accessToken: redeemed.accessToken };
      saveStoredOrder(ref);
      setActiveOrderRef(ref);
      setPaymentUrl(null);

      const fullStatus = await getOrderStatus(redeemed.orderId, redeemed.accessToken);
      setOrderStatus(fullStatus);
      setRedeemSuccess(
        `Промо-код активирован! Осталось генераций: ${redeemed.remainingUses}. Файлы готовы к скачиванию ниже.`,
      );
      window.setTimeout(() => {
        orderCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    } catch (err) {
      setRedeemError(err instanceof Error ? err.message : 'Ошибка активации промо-кода');
    } finally {
      setIsRedeeming(false);
    }
  };

  const handlePrivacyClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate('/privacy');
  };

  const isPaid = orderStatus?.status === 'PAID' || orderStatus?.status === 'READY';
  const isReady = orderStatus?.status === 'READY';

  return (
    <section
      id="checkout-panel"
      className="band band--pricing"
      aria-labelledby="checkout-title"
      data-testid="checkout-panel"
    >
      <div className="pricing-glow" aria-hidden="true">
        <span className="aurora-orb aurora-orb--p1" />
        <span className="aurora-orb aurora-orb--p2" />
      </div>
      <div className="band-inner pricing-inner">
        <div className="pricing-head">
          <h2 id="checkout-title" className="section-title">
            HD-пакет без водяного знака
          </h2>
          <p className="section-subtitle">
            7 PNG 1080×1920 · AI-психопортрет и номинации · PDF + ZIP
          </p>
        </div>

        <div className="checkout-grid">
          <form className="checkout-card" onSubmit={handleCheckoutSubmit}>
            <div className="tariff-grid" role="radiogroup" aria-label="Выбор тарифа">
              <button
                type="button"
                role="radio"
                aria-checked={tariff === 'single'}
                className={`tariff-card ${tariff === 'single' ? 'tariff-card--active' : ''}`}
                onClick={() => setTariff('single')}
                data-testid="tariff-single"
              >
                <div className="tariff-header-row">
                  <span>
                    {effectiveCount === 1
                      ? 'Разовый пакет'
                      : `Поштучно (${pluralChatsRu(effectiveCount)})`}
                  </span>
                </div>
                <div className="tariff-price" data-testid="single-tariff-price">
                  {singleTotalRub.toLocaleString('ru-RU')} ₽
                </div>
                <div className="tariff-desc">
                  {effectiveCount === 1
                    ? '1 чат или канал: все 7 карточек, ZIP и PDF.'
                    : `Все ${pluralChatsRu(effectiveCount)} сразу (${7 * effectiveCount} HD-карточек), единый ZIP и PDF.`}
                </div>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={tariff === 'pack5'}
                className={`tariff-card ${tariff === 'pack5' ? 'tariff-card--active' : ''}`}
                onClick={() => setTariff('pack5')}
                data-testid="tariff-pack5"
              >
                <div className="tariff-header-row">
                  <span>Командный (5 чатов)</span>
                  <span className="tariff-pill">
                    {effectiveCount === 5 ? `−${pack5SavingsRub} ₽` : '−20%'}
                  </span>
                </div>
                <div className="tariff-price">{PACK5_PRICE_RUB} ₽</div>
                <div className="tariff-desc" data-testid="pack5-tariff-desc">
                  {remainingPromoAfterPack5 === 0
                    ? 'Все 5 загруженных чатов сразу в одном архиве (лимит пакета 5/5).'
                    : effectiveCount === 1
                      ? 'Текущий разбор + промо-код ещё на 4 чата.'
                      : `Все ${pluralChatsRu(effectiveCount)} сразу + промо-код ещё на ${pluralChatsRu(remainingPromoAfterPack5)}.`}
                </div>
              </button>
            </div>

            <div className="form-field">
              <label htmlFor="checkout-email" className="form-label">
                {tariff === 'pack5' && remainingPromoAfterPack5 > 0
                  ? `Email для чека, ссылок и промо-кода на ${pluralChatsRu(remainingPromoAfterPack5)} (необязательно)`
                  : 'Email для чека и ссылок на скачивание (необязательно)'}
              </label>
              <input
                id="checkout-email"
                type="email"
                className="text-input"
                placeholder="name@example.ru"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="checkout-email"
              />
            </div>

            <label className="consent-label">
              <input
                type="checkbox"
                checked={pdnConsent}
                onChange={(e) => setPdnConsent(e.target.checked)}
                data-testid="pdn-consent"
              />
              <span>
                Согласие на обработку ПДн (при вводе email) по{' '}
                <a href="/privacy" onClick={handlePrivacyClick}>
                  Политике обработки ПДн
                </a>
              </span>
            </label>

            {checkoutError && (
              <div className="alert alert--error" role="alert" data-testid="checkout-error">
                {checkoutError}
              </div>
            )}

            <button
              type="submit"
              className="btn btn--primary btn--pill btn--full"
              disabled={!stats || isSubmitting}
              data-testid="checkout-submit"
            >
              <span>
                {isSubmitting
                  ? 'Создаём счёт…'
                  : `Оплатить (${tariff === 'single' ? `${singleTotalRub.toLocaleString('ru-RU')} ₽` : `${PACK5_PRICE_RUB} ₽`})`}
              </span>
              <ArrowRightIcon />
            </button>

            {!stats && (
              <p className="checkout-helper">
                Кнопка оплаты активируется после загрузки <code>result.json</code>.
              </p>
            )}
          </form>

          <div className="redeem-box">
            <div className="redeem-title-row">
              <GiftIcon />
              <h3>Промо-код pack5</h3>
            </div>
            <p className="redeem-desc">
              {uploadedCount > 1
                ? `Загружено ${pluralChatsRu(uploadedCount)} — с промо-кода спишется ${pluralGenerationsRu(uploadedCount)}.`
                : 'Уже купили пакет на 5 чатов? Введите промо-код для активации.'}
            </p>

            <form onSubmit={handleRedeemSubmit}>
              <div className="form-field">
                <label htmlFor="promo-token-input" className="form-label">
                  Ваш промо-код
                </label>
                <input
                  id="promo-token-input"
                  type="text"
                  className="text-input"
                  placeholder="PACK5-XXXXXXXXXXXXXXXX"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  data-testid="promo-input"
                />
              </div>

              {redeemError && (
                <div className="alert alert--error" role="alert" data-testid="redeem-error">
                  {redeemError}
                </div>
              )}

              {redeemSuccess && (
                <div className="alert alert--success" role="status" data-testid="redeem-success">
                  {redeemSuccess}
                </div>
              )}

              <button
                type="submit"
                className="btn btn--secondary btn--pill btn--full"
                disabled={!stats || isRedeeming || promoInput.trim().length < 8}
                data-testid="promo-submit"
              >
                {isRedeeming ? 'Генерируем пакет… (~10–20 сек)' : 'Активировать промо-код'}
              </button>
            </form>
          </div>
        </div>

        {activeOrderRef && orderStatus && (
          <div ref={orderCardRef} className="order-status-card" data-testid="order-status-card">
            <div className="order-status-header">
              <div>
                <strong>Заказ:</strong> <span className="mono-code">{orderStatus.orderId}</span>
                <div className="order-status-meta">
                  Статус: <strong data-testid="order-status-value">{orderStatus.status}</strong> ·{' '}
                  {orderStatus.amount} ₽
                </div>
              </div>

              <button
                type="button"
                className="btn btn--secondary btn--pill"
                onClick={() => refreshStatus(activeOrderRef.orderId, activeOrderRef.accessToken)}
                disabled={isRefreshing}
                data-testid="refresh-order-btn"
              >
                {isRefreshing ? 'Обновляем…' : 'Проверить статус'}
              </button>
            </div>

            {!isPaid && paymentUrl && (
              <>
                <div className="actions-row">
                  <a
                    href={paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--primary btn--pill"
                    data-testid="payment-link"
                  >
                    <span>Перейти к оплате в Robokassa</span>
                    <ArrowRightIcon />
                  </a>
                </div>
                <p className="checkout-helper" style={{ marginTop: 10 }}>
                  После оплаты форма обновится автоматически — обновлять страницу не нужно.
                </p>
              </>
            )}

            {isPaid && !isReady && (
              <>
                <div className="alert alert--info" style={{ marginTop: 12 }}>
                  Оплата подтверждена! Собираем AI-разбор и 7 HD-карточек 1080×1920 — ссылки на
                  скачивание появятся здесь автоматически через несколько секунд…
                </div>

                {orderStatus.promoToken && (
                  <div style={{ marginTop: 10, fontSize: '0.92rem' }}>
                    Промо-код <strong>pack5</strong> (осталось:{' '}
                    {orderStatus.promoRemainingUses ?? 0}):{' '}
                    <span className="mono-code" data-testid="promo-token-value">
                      {orderStatus.promoToken}
                    </span>
                  </div>
                )}
              </>
            )}

            {isReady && (
              <>
                <div className="alert alert--success" style={{ marginTop: 12 }}>
                  <CheckCircleIcon style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                  Готово! Архив ZIP из {7 * (orderStatus.chatCount ?? 1)} HD-карточек 1080×1920 и
                  PDF сформированы
                  {(orderStatus.chatCount ?? 1) > 1
                    ? ` (чатов в архиве: ${orderStatus.chatCount}).`
                    : '.'}
                </div>

                {orderStatus.promoToken && (
                  <div style={{ marginTop: 10, fontSize: '0.92rem' }}>
                    Промо-код <strong>pack5</strong> (осталось:{' '}
                    {orderStatus.promoRemainingUses ?? 0}):{' '}
                    <span className="mono-code" data-testid="promo-token-value">
                      {orderStatus.promoToken}
                    </span>
                  </div>
                )}

                <div className="actions-row">
                  <a
                    href={getOrderDownloadUrl(
                      activeOrderRef.orderId,
                      activeOrderRef.accessToken,
                      'zip',
                    )}
                    className="btn btn--primary btn--pill"
                    data-testid="download-zip-link"
                  >
                    <DownloadIcon />
                    <span>Скачать ZIP</span>
                  </a>
                  <a
                    href={getOrderDownloadUrl(
                      activeOrderRef.orderId,
                      activeOrderRef.accessToken,
                      'pdf',
                    )}
                    className="btn btn--secondary btn--pill"
                    data-testid="download-pdf-link"
                  >
                    <DownloadIcon />
                    <span>Скачать PDF</span>
                  </a>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
