import type { FastifyBaseLogger } from 'fastify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { EnvConfig } from '../config/env.js';
import type { OrderRecord, OrdersRepository } from '../db/ordersRepo.js';

export interface OrderMailer {
  isConfigured(): boolean;
  sendOrderReadyEmail(order: OrderRecord): Promise<boolean>;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function pluralChatsRu(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} чат`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} чата`;
  return `${count} чатов`;
}

export function buildOrderReadyEmailContent(
  order: OrderRecord,
  publicWebUrl: string,
  supportEmail: string,
): { subject: string; text: string; html: string } {
  const baseUrl = publicWebUrl.replace(/\/+$/, '');
  const zipUrl = `${baseUrl}/api/orders/${encodeURIComponent(order.id)}/download?format=zip&accessToken=${encodeURIComponent(order.accessToken)}`;
  const pdfUrl = `${baseUrl}/api/orders/${encodeURIComponent(order.id)}/download?format=pdf&accessToken=${encodeURIComponent(order.accessToken)}`;
  const allTitles = [order.stats.chatTitle, ...order.extraStats.map((s) => s.chatTitle)];
  const chatCount = allTitles.length;
  const remainingPromoCount = Math.max(0, 5 - chatCount);
  const chatSummaryLabel =
    chatCount === 1
      ? `«${allTitles[0] ?? 'Telegram'}»`
      : `${pluralChatsRu(chatCount)} (${allTitles.join(', ')})`;
  const safeChatSummary = escapeHtml(chatSummaryLabel);
  const safeSupportEmail = escapeHtml(supportEmail);
  const hasPromo = Boolean(order.promoToken && order.tariff === 'pack5' && remainingPromoCount > 0);
  const promoLabel = pluralChatsRu(remainingPromoCount);

  const subject = hasPromo
    ? `Ваш командный пакет «Итоги года 2026» и промо-код на ${promoLabel}`
    : `Ваш HD-пакет «Итоги года 2026» готов — ${allTitles[0] ?? 'Telegram'}`;

  const textLines = [
    `Здравствуйте!`,
    ``,
    `Ваш HD-пакет «Итоги года 2026» для ${chatSummaryLabel} готов к скачиванию.`,
    ``,
    `Скачать ZIP (${7 * chatCount} HD-карточек 1080×1920 PNG):`,
    zipUrl,
    ``,
    `Скачать PDF (единый отчёт на ${7 * chatCount} стр.):`,
    pdfUrl,
  ];

  if (hasPromo && order.promoToken) {
    textLines.push(
      ``,
      `========================================`,
      `ПРОМО-КОД ЕЩЁ НА ${promoLabel.toUpperCase()} (Командный пакет):`,
      order.promoToken,
      `========================================`,
      `Как применить: загрузите следующий result.json на ${baseUrl}/,`,
      `прокрутите до блока оплаты и вставьте этот код в поле «Промо-токен pack5».`,
    );
  }

  textLines.push(
    ``,
    `Если возникнут вопросы — просто ответьте на это письмо или напишите на ${supportEmail}.`,
    `${baseUrl}`,
  );

  const promoBlockHtml =
    hasPromo && order.promoToken
      ? `
        <div style="margin:24px 0;padding:20px 22px;border-radius:14px;background:#fefce8;border:2px solid #f59e0b;">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#b45309;margin-bottom:8px;">
            Промо-код ещё на ${escapeHtml(promoLabel)} (Командный пакет)
          </div>
          <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:20px;font-weight:700;color:#0f172a;background:#ffffff;padding:12px 16px;border-radius:10px;border:1px dashed #d97706;word-break:break-all;">
            ${escapeHtml(order.promoToken)}
          </div>
          <p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:#475569;">
            Загрузите следующий <code>result.json</code> на <a href="${escapeHtml(baseUrl)}" style="color:#0f766e;">${escapeHtml(baseUrl)}</a>, перейдите к блоку тарифов и активируйте этот код без повторной оплаты.
          </p>
        </div>`
      : '';

  const html = `<!doctype html>
<html lang="ru">
  <body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:18px;border:1px solid #e2e8f0;overflow:hidden;">
      <div style="padding:24px 28px;background:linear-gradient(135deg,#0b2e26 0%,#14493b 100%);color:#fffdf7;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#fcd34d;">
          Итоги года 2026
        </div>
        <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;font-weight:700;">
          Ваш HD-пакет готов к скачиванию
        </h1>
      </div>
      <div style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#334155;">
          Карточки <strong>1080×1920 PNG</strong> без водяного знака и AI-разбор для <strong>${safeChatSummary}</strong> успешно сформированы.
        </p>
        ${promoBlockHtml}
        <div style="margin:22px 0;">
          <a href="${escapeHtml(zipUrl)}" style="display:inline-block;padding:12px 20px;margin:0 10px 10px 0;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">
            Скачать ZIP (${7 * chatCount} HD PNG)
          </a>
          <a href="${escapeHtml(pdfUrl)}" style="display:inline-block;padding:12px 20px;margin:0 0 10px 0;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">
            Скачать PDF (${7 * chatCount} стр.)
          </a>
        </div>
        <p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px;">
          Сохраните это письмо — ссылки и промо-код останутся под рукой. По вопросам поддержки пишите на
          <a href="mailto:${safeSupportEmail}" style="color:#0f766e;">${safeSupportEmail}</a>.
        </p>
      </div>
    </div>
  </body>
</html>`;

  return { subject, text: textLines.join('\n'), html };
}

function parseFromAddress(raw: string): { email: string; name: string } {
  const match = /^(.*)<([^>]+)>\s*$/.exec(raw.trim());
  if (match) {
    const name = (match[1] ?? '').trim().replace(/^["']|["']$/g, '');
    const email = (match[2] ?? '').trim();
    return { email, name: name || 'Итоги года 2026' };
  }
  return { email: raw.trim(), name: 'Итоги года 2026' };
}

export function createOrderMailer(deps: {
  env: EnvConfig;
  repo: OrdersRepository;
  logger: FastifyBaseLogger;
  transporter?: Transporter;
  fetchImpl?: typeof fetch;
}): OrderMailer {
  const useRuSender = Boolean(
    !deps.transporter && deps.env.RUSENDER_API_KEY.trim() && deps.env.RUSENDER_KEY_ID > 0,
  );
  const useSmtp = Boolean(
    deps.transporter ||
      (deps.env.SMTP_HOST.trim() && deps.env.SMTP_USER.trim() && deps.env.SMTP_PASS.trim()),
  );
  const configured = useRuSender || useSmtp;
  const fetchFn = deps.fetchImpl ?? fetch;

  let cachedTransporter: Transporter | null = deps.transporter ?? null;

  function getTransporter(): Transporter | null {
    if (!useSmtp) {
      return null;
    }
    if (!cachedTransporter) {
      cachedTransporter = nodemailer.createTransport({
        host: deps.env.SMTP_HOST.trim(),
        port: deps.env.SMTP_PORT,
        secure: deps.env.SMTP_SECURE === 'true',
        auth: {
          user: deps.env.SMTP_USER.trim(),
          pass: deps.env.SMTP_PASS.trim(),
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    }
    return cachedTransporter;
  }

  return {
    isConfigured(): boolean {
      return configured;
    },

    async sendOrderReadyEmail(order: OrderRecord): Promise<boolean> {
      if (!order.email || !configured) {
        return false;
      }

      const claimed = deps.repo.claimEmailDelivery(order.id);
      if (!claimed) {
        return false;
      }

      const content = buildOrderReadyEmailContent(
        order,
        deps.env.PUBLIC_WEB_URL,
        deps.env.SMTP_REPLY_TO,
      );

      try {
        if (useRuSender) {
          const from = parseFromAddress(deps.env.SMTP_FROM);
          const response = await fetchFn(deps.env.RUSENDER_API_URL, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${deps.env.RUSENDER_API_KEY.trim()}`,
              'Idempotency-Key': `order-ready-${order.id}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              data: {
                from,
                to: { email: order.email },
                subject: content.subject,
                html: content.html,
                keyId: deps.env.RUSENDER_KEY_ID,
              },
            }),
            signal: AbortSignal.timeout(12_000),
          });

          if (!response.ok) {
            const errBody = await response.text().catch(() => '');
            throw new Error(`RuSender HTTP ${response.status}: ${errBody.slice(0, 240)}`);
          }
        } else {
          const transporter = getTransporter();
          if (!transporter) {
            deps.repo.resetEmailDelivery(order.id);
            return false;
          }

          await transporter.sendMail({
            from: deps.env.SMTP_FROM,
            replyTo: deps.env.SMTP_REPLY_TO,
            to: order.email,
            subject: content.subject,
            text: content.text,
            html: content.html,
          });
        }

        deps.logger.info(
          { orderId: order.id, tariff: order.tariff, provider: useRuSender ? 'rusender' : 'smtp' },
          'Order ready email delivered',
        );
        return true;
      } catch (err) {
        deps.repo.resetEmailDelivery(order.id);
        deps.logger.warn({ orderId: order.id, err }, 'Failed to deliver order ready email');
        return false;
      }
    },
  };
}
