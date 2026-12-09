# Project Engineering Contract (AGENTS.md) — Project #13: «Итоги года 2026» для Telegram

## Non-Negotiable Constraints
1. **Stack**:
   - TypeScript strict (`"strict": true`, no implicit `any`, Zod validation on all API boundaries).
   - Frontend (`apps/web`): Vite + React + Web Worker JSON parser + Canvas 2D preview (1080×1920 vertical story cards).
   - Backend (`apps/api`): Fastify (Node.js 22+) + SQLite (`node:sqlite`, swappable to PostgreSQL) + Satori & `@resvg/resvg-js` PNG renderer + ProxyAPI LLM client + Robokassa billing.
   - **Local Fonts Only**: All typography (Inter / Cyrillic-capable TTF/WOFF) MUST be bundled locally (`@fontsource/inter` or `assets/fonts/`). Zero external font CDNs.
2. **Security & 152-FZ (RF)**:
   - NEVER add Google Analytics, GTM, Google Fonts CDN (`fonts.googleapis.com`, `fonts.gstatic.com`), Facebook Pixel, or foreign OAuth login buttons (Art. 13.55 KoAP).
   - Analytics allowed ONLY via Yandex Metrika (optional, behind `VITE_YANDEX_METRIKA_ID` env flag).
   - Every form collecting email/name/phone MUST have an unchecked separate consent checkbox + links to `/privacy` and `/offer`.
   - Footer MUST display env-driven Self-Employed Full Name, INN, Email, Phone (Robokassa moderation requirement).
   - NEVER hardcode API keys or Robokassa passwords in frontend bundles. All LLM calls go strictly via backend ProxyAPI endpoint.
3. **Robokassa Payment Contract**:
   - `SignatureValue`: SHA256 preferred (MD5 supported); sort all `Shp_*` params alphabetically.
   - Verify `ResultURL` signature using exact RAW `OutSum` string (Prod: `490.000000`, Test: `490.00`). Never convert `OutSum` to float before hashing.
   - Enforce idempotency on `InvId` and return exact plain text `OK{InvId}` with HTTP 200.
   - Watermark removal & HD PNG/AI-summary unlock MUST occur strictly after verified server-side Robokassa `ResultURL` webhook (`status === 'PAID'`).
4. **Domain Invariants (Project #13)**:
   - Telegram `result.json` parser MUST handle polymorphic `text` field (`string | Array<string | { type: string; text: string; href?: string }>`).
   - Handle UTF-16 surrogate pairs (emoji) and long nicknames (>60 chars) with safe grapheme-aware truncation.
   - Filter Russian stop-words in top-words calculation.
   - Render 5 vertical cards at exact resolution `1080×1920` PNG without clipped text.
5. **Verification Bar**:
   - Never mock the system under test (SUT) to force green tests. Every milestone requires real command output logs verified by tests.
   - Run `deslop-please --lang ts` to keep deep modules and narrow interfaces (`module-cycle`, `tangle`, `field-leak`, `shallow-module`, `wide-directory`, `long-file`).
