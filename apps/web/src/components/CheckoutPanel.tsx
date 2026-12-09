import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import {
  createOrder,
  getOrderDownloadUrl,
  getOrderStatus,
  redeemPromoToken,
  type OrderStatusResponse,
} from '../lib/api';
import type { CardTheme, StatsPayload, TariffType } from '../types/stats';
import { ArrowRightIcon, CheckCircleIcon, DownloadIcon, GiftIcon } from './Icons';

const ACTIVE_ORDER_STORAGE_KEY = 'tg_recap_active_order';

interface StoredOrderRef {
  orderId: string;
  accessToken: string;
}

interface CheckoutPanelProps {
  stats: StatsPayload | null;
  theme: CardTheme;
  onNavigate: (path: string) => void;
}

function readStoredOrder(): StoredOrderRef | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_ORDER_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      'orderId' in parsed &&
      'accessToken' in parsed &&
      typeof (parsed as StoredOrderRef).orderId === 'string' &&
      typeof (parsed as StoredOrderRef).accessToken === 'string'
    ) {
      return parsed as StoredOrderRef;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveStoredOrder(ref: StoredOrderRef): void {
  try {
    window.localStorage.setItem(ACTIVE_ORDER_STORAGE_KEY, JSON.stringify(ref));
  } catch {
    // ignore storage errors
  }
}

export function CheckoutPanel({ stats, theme, onNavigate }: CheckoutPanelProps) {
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

  const refreshStatus = useCallback(async (orderId: string, accessToken: string) => {
    setIsRefreshing(true);
    try {
      const status = await getOrderStatus(orderId, accessToken);
      setOrderStatus(status);
      setCheckoutError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка проверки заказа';
      setCheckoutError(msg);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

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

    if (!stats) {
      setRedeemError('Сначала загрузите файл result.json выше.');
      return;
    }

    if (promoInput.trim().length < 8) {
      setRedeemError('Введите корректный промо-токен (от 8 символов).');
      return;
    }

    setIsRedeeming(true);
    try {
      const redeemed = await redeemPromoToken({
        promoToken: promoInput.trim(),
        stats,
        theme,
      });

      const ref = { orderId: redeemed.orderId, accessToken: redeemed.accessToken };
      saveStoredOrder(ref);
      setActiveOrderRef(ref);
      setPaymentUrl(null);

      const fullStatus = await getOrderStatus(redeemed.orderId, redeemed.accessToken);
      setOrderStatus(fullStatus);
    } catch (err) {
      setRedeemError(err instanceof Error ? err.message : 'Ошибка активации токена');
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
                  <span>Разовый пакет</span>
                </div>
                <div className="tariff-price">249 ₽</div>
                <div className="tariff-desc">1 чат или канал: все 7 карточек, ZIP и PDF.</div>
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
                  <span className="tariff-pill">−20%</span>
                </div>
                <div className="tariff-price">999 ₽</div>
                <div className="tariff-desc">Текущий разбор + промо-токен ещё на 4 чата.</div>
              </button>
            </div>

            <div className="form-field">
              <label htmlFor="checkout-email" className="form-label">
                Email для чека (необязательно)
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
                  : `Оплатить (${tariff === 'single' ? '249 ₽' : '999 ₽'})`}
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
              <h3>Промо-токен pack5</h3>
            </div>
            <p className="redeem-desc">Уже купили пакет на 5 чатов? Введите токен для активации.</p>

            <form onSubmit={handleRedeemSubmit}>
              <div className="form-field">
                <label htmlFor="promo-token-input" className="form-label">
                  Код токена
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

              <button
                type="submit"
                className="btn btn--secondary btn--pill btn--full"
                disabled={!stats || isRedeeming || promoInput.trim().length < 8}
                data-testid="promo-submit"
              >
                {isRedeeming ? 'Активация…' : 'Активировать токен'}
              </button>
            </form>
          </div>
        </div>

        {activeOrderRef && orderStatus && (
          <div className="order-status-card" data-testid="order-status-card">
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
            )}

            {isPaid && (
              <>
                <div className="alert alert--success" style={{ marginTop: 12 }}>
                  <CheckCircleIcon style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                  Оплата подтверждена! Пакет из 7 HD-карточек готов к скачиванию.
                </div>

                {orderStatus.promoToken && (
                  <div style={{ marginTop: 10, fontSize: '0.92rem' }}>
                    Промо-токен <strong>pack5</strong> (осталось:{' '}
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
                    <span>Скачать ZIP (7 PNG 1080×1920)</span>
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
                    <span>Скачать PDF (7 стр.)</span>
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
