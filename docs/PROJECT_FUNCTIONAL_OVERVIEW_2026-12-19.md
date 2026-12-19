# CONDITERA «Уездный кондитер» — полный функциональный обзор кода

> Дата: 2026-12-19 · Base: `main` = fc3890ce · Стек: Next.js 16 (App Router, React 19,
> TypeScript, output standalone) + Tailwind v4 + shadcn/ui + PostgreSQL 17 (self-hosted
> Supabase) + Socket.IO + N8n + Caddy.
> Документ собран фактической разведкой кода: все пути, имена таблиц/колонок и
> фрагменты — реальные, из репозитория. Сегменты кода обрезаны до сути.

---

## 1. Архитектура приложения

### 1.1 Двойной рендеринг: SPA-ядро + SSR-stub маршруты

Приложение — гибрид. Единая SPA-оболочка (`src/app/page.tsx`, `"use client"`)
диспетчеризует view по store-навигации; параллельно 27 публичных URL имеют
SSR-stub-маршруты (`src/app/<page>/page.tsx`), которые отдают настоящие
SEO-метаданные + `<RouteFallback view="…"/>`:

```tsx
// src/app/catalog/page.tsx — SSR-обёртка SPA-вью
import { RouteFallback } from "@/components/route-fallback";
import { pageMetadata } from "@/lib/seo-pages";

export const metadata = pageMetadata("catalog");   // title/description/canonical/hreflang в SSR-HTML

export default function Page() {
  return <RouteFallback view="catalog" />;          // клиентский чанк грузит SPA-вью
}
```

Тяжёлые вью — code-split через `dynamic()` (П.18: компиляция `/` стоила ~1 GB RSS
и была источником OOM; теперь каждый view — отдельный чанк, Turbopack грузит лениво).

### 1.2 Провайдеры корня (`src/app/layout.tsx`)

Порядок: theme-migration скрипт (`beforeInteractive`, zustand-ключ → next-themes,
FOUC-защита) → JsonLd (Organization + WebSite) → `BrandThemeApplier` → Яндекс.Метрика
(111432662, webvisor) → GTM (GTM-NBFSHZG5) → VK Pixel → `ThemeProvider(next-themes)`
→ `QueryProvider` (TanStack) → `StoreHydrator` (zustand persist ПОСЛЕ attach дерева —
анти-hydration-mismatch) → `ServiceWorkerRegister` → `PushNotificationManager` →
вью → тостеры → `AIAssistantWidget` → `SupabaseAuthSync`.

`revalidate = 60` — ISR: статические страницы отдают `s-maxage=60, stale-while-revalidate=300`
(лечит заморозку SPA-оболочки CDN'ом).

### 1.3 Состояние

| Слой | Инструмент | Ключ |
|---|---|---|
| Клиентское (картina, корзина, нав, тема) | Zustand persist | `conditera-storage` (localStorage) |
| Серверные данные | TanStack Query | хуки `use-marketplace.ts`, `use-dashboard-data.ts` |
| Реалтайм | Socket.IO (мини-сервис :3030) | `/socket.io` rewrite из next.config |
| Город | Zustand persist + cookie ×3 | `conditera-city`, `selected_city_*` |

---

## 2. База данных и миграции

### 2.1 Масштаб

- **117 файлов миграций** (0001–0110, без 0073; вариантные 0016b/0017b/0061a/0062a-b/0063a/0064a/0066a/0067a).
- **~273 уникальных таблицы** (CamelCase-таблицы 0017 местами дублируют snake_case).
- RLS: 189 `ENABLE ROW LEVEL SECURITY` / 180 таблиц до 0109; миграция **0109** добавила 22 (см. §2.5).

### 2.2 Механизм применения — `supabase/init-scripts/01-apply-migrations.sh`

Идемпотентность через журнал `public.schema_migrations(filename PK, applied_at)`;
fail-fast `ON_ERROR_STOP=1`; файл помечается применённым только после успешного psql:

```bash
PSQL() { psql -v ON_ERROR_STOP=1 -q -U "$PSQL_USER" -d "$PSQL_DB" "$@"; }
if [ "$TABLE_EXISTS" != "1" ]; then
  PSQL -c "CREATE TABLE IF NOT EXISTS public.schema_migrations
    (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
fi
# цикл по $MIGRATIONS_DIR/*.sql:
if psql -v ON_ERROR_STOP=1 -U "$PSQL_USER" -d "$PSQL_DB" -f "$sql_file"; then
  PSQL -c "INSERT INTO public.schema_migrations(filename) VALUES ('${filename}')"
else echo "❌ МИГРАЦИЯ УПАЛА: ${filename}"; exit 1; fi
```

Доп. защиты: детекция дублей migration-ID (Z-v24); откладывание 0026/0106 до
появления `storage.buckets`; seed только при `SEED_MODE=demo` (в compose — `none`);
финальная проверка 22 критических таблиц. Мигратор — сервис `supabase-app-migrator`
(PG 17.12.0.006, `PGHOST=supabase-db, PGUSER=supabase, PGDATABASE=supabase`).

### 2.3 Домены таблиц (основные группы)

| Домен | Таблицы (примеры) |
|---|---|
| Каталог (42) | products, product_categories, product_images/attributes/videos/variants/media, product_price_history/audit, cart_items, fillings, coatings, decor_items/decor_products, promo_codes/usages, promotions, gift_certificates, cake_builder_drafts, builder_config, cities |
| Деньги (32) | orders, order_items, order_status_history, payments, refunds, yookassa_refund_events, escrow_accounts, split_payments, payouts, direct_payments, financial_ledger, financial_audit_log, deliveries, delivery_zones/tracking, tax_reports |
| Пользователи (28) | profiles, user_roles, addresses, oauth_identity_links, password_reset_tokens, sessions, confectioners, confectioner_geo/capacity/pricing, organization_verifications, courier_profiles |
| Рецепты (17) | recipes, recipe_versions, recipe_ingredients, recipe_marketplace, recipe_purchases, recipe_production_cards/batches |
| Лояльность (9) | loyalty_transactions, loyalty_partners, loyalty_point_exchanges, loyalty_cross_actions, referrals, badges, challenges |
| Уведомления/каналы (25) | notifications, notification_outbox/templates/deliveries/preferences, push_subscriptions, email_messages, telegram_user_links, channel_posts/stories, live_streams, video_feed_items |
| AI/RAG (12) | ai_assistant_conversations/logs, ai_tool_calls, knowledge_base/documents/chunks/embeddings |
| CMS (16) | cms_pages, cms_versions, cms_banners/blocks/sections, cms_nav_menu, cms_audit, site_settings |

### 2.4 Ключевые миграции (реальные фрагменты)

**0001 init** — роли Supabase-совместимости, profiles, user_roles, 27 enum-ролей,
триггер `AFTER INSERT ON auth.users` → профиль + роль CUSTOMER:

```sql
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL, name TEXT, phone TEXT, avatar_url TEXT,
  is_blocked BOOLEAN DEFAULT FALSE,
  loyalty_level loyalty_level DEFAULT 'BRONZE',
  bonus_balance INTEGER DEFAULT 0, account_type account_type DEFAULT 'individual', ...);
CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role user_role NOT NULL, is_active BOOLEAN DEFAULT TRUE, UNIQUE (user_id, role));
```

**0002 marketplace** — ядро каталога; FTS-вектор как GENERATED-колонка:

```sql
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (to_tsvector('russian',
    coalesce(title,'') || ' ' || coalesce(description,''))) STORED;
```

**0003** — RPC `search_products()` (Postgres FTS, русский язык).
**0011** — RBAC + эскроу: `escrow_accounts` (доли копейками, `commission_rate 10%`,
`status held|released|refunded`, `release_scheduled_at = +7 дней`), `split_payments`,
триггер `orders_release_escrow → release_escrow_after_delivery()`.
**0034/0037/0063a/0103** — эволюция money-path: ledger (`financial_ledger`) → payout-раунды →
**этап 1: прямой расчёт сторон (платформа вне движения денег)**, `direct_payments`.
**0083/0084/0086** — датированная история цен (`EXCLUDE USING gist … tstzrange`
против пересечений), `order_items.price_version_id`, forward-only установка цен.
**0090 cities** — справочник 40 городов РФ (camelCase, RLS public read по `"isActive"`).
**0096** — knowledge_base для RAG + привязка Telegram-бота.
**0110** (последняя, прод-инцидент):

```sql
-- {"code":"42703","message":"column orders.status does not exist"}
BEGIN;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS status TEXT;
UPDATE public.orders SET status = 'PENDING' WHERE status IS NULL;
COMMIT;
```

### 2.5 RLS-модель и hardening 0109

Роли: `anon`, `authenticated`, `service_role` (BYPASSRLS — только backend), владелец
таблиц — `supabase_admin`. Корень исторической дыры — 0010: массовый
`GRANT SELECT ON ALL TABLES TO anon, authenticated` при таблицах без RLS.
**0109_rls_hardening.sql** закрывает 22 таблицы:

```sql
-- Категория A (18 приватных): RLS без политик = deny-all + REVOKE
FOREACH t IN ARRAY cat_a LOOP           -- ai_tool_calls, knowledge_*, notification_outbox/…
  IF to_regclass(t) IS NOT NULL THEN
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM anon', t);
    EXECUTE format('REVOKE ALL ON TABLE %s FROM authenticated', t);
  END IF;
END LOOP;
-- Категория B (4 каталога): decor_products, recipe_marketplace,
-- product_price_history, loyalty_partners — public read
EXECUTE format('CREATE POLICY rls_public_read ON %s FOR SELECT USING (true)', t);
EXECUTE format('GRANT SELECT ON TABLE %s TO anon', t);
```

Приложение читает через `pg.Pool` (superuser) / `supabaseAdmin` (service_role) —
обе цепочки auth RL S-bypass, поэтому hardening на auth не влияет.

### 2.6 Supabase-стек (`docker-compose.supabase.yml`)

**14 сервисов**: supabase-db (PG17), kong (gate :8000 наружу), gotrue, postgrest,
realtime, storage (+imgproxy), app-migrator, meta, edge-functions, studio
(только `127.0.0.1:8100`), analytics (logflare), vector, pooler (supavisor).
Required-переменные: `POSTGRES_PASSWORD`, `SECRET_KEY_BASE`, `JWT_SECRET`;
OAuth: `EXTERNAL_{GOOGLE,VK,YANDEX}_{CLIENT_ID,SECRET,ENABLED}`; env_file `.env.supabase-pooler`.
⚠️ `POSTGRES_*` действует только при первой initdb — смена пароля на живом volume
требует `ALTER ROLE … WITH PASSWORD` внутри БД (прод-инцидент 2026-12-19).

---

## 3. Аутентификация и безопасность

### 3.1 Двойной auth-контракт

**Канал 1 — собственный app-JWT (HS256, `jose`)**: access `cd_session` (7d) + refresh
`cd_refresh` (30d), httpOnly cookies; `Authorization: Bearer` — для chat-server/e2e.
**Канал 2 — GoTrue** (`sb-*-auth-token`, включая chunked `.0/.1`): SSR-клиент и
OAuth-фолбэк. Единая точка — `getUserFromRequest()`: Bearer → cd_session → sb-*;
роли читаются из `user_roles` на каждом запросе; `is_blocked/deleted_at` → fail-closed.

```ts
// src/lib/auth.ts
export async function createAccessToken(payload: JwtPayload): Promise<string> {
  return new SignJWT(payload as unknown as JWTPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(process.env.JWT_EXPIRES_IN || "7d")
    .sign(JWT_SECRET);
}
```

Secrets fail-closed: в production заглушки (`CHANGE_ME*`, `dev-`) → throw на module load.

### 3.2 Регистрация без GoTrue (fallback через pg.Pool)

`POST /api/auth/register` вставляет пользователя **напрямую в `auth.users`** SQL-ом
(коммит b0885c30) — исторический мотив: GoTrue без SMTP падал 500 «Ошибка при
создании профиля», а старый fallback оставлял пустой `encrypted_password`, из-за
чего не создавался профиль (FK `profiles.id → auth.users.id`):

```ts
// src/app/api/auth/register/route.ts (шаг 7)
const userId = crypto.randomUUID();
const passwordHash = await hashPassword(password);          // bcryptjs cost 10
await getPool().query(
  `INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at,
     raw_user_meta_data, created_at, updated_at)
   VALUES ($1, $2, $3, now(), $4::jsonb, now(), now())
   ON CONFLICT (id) DO NOTHING`,
  [userId, emailLower, passwordHash, JSON.stringify({ name, phone, role: finalRole, accountType })]
);
```

Полный конвейер: anti-fraud (3/ч, 10/сут на IP) → валидация (согласия ПДн/оферта
обязательны; ADMIN/MODERATOR — только по приглашению) → уникальность email/телефона →
blacklist → DaData (юрлицо/ИНН) → вставка → profiles → user_roles →
`user_consent_events` (152-ФЗ) → токены. Компенсация при сбое: удаление
auth.users/profiles/ролей.

### 3.3 OAuth (PKCE, провайдеры: google, yandex, vk)

- `GET /api/auth/oauth/[provider]` — authorization URL, `code_challenge` S256, state, nonce.
- `.../callback/route.ts` — обмен кода с `code_verifier`; state сверяется с HttpOnly-cookie;
  Google дополнительно валидируется как OIDC ID token (remote JWKS); **аккаунты не
  сливаются по email**; привязка — `oauth_identity_links` (миграция 0056).

```ts
// обмен кода Яндекса
const body = new URLSearchParams({
  grant_type: "authorization_code", code,
  client_id: config!.clientId, code_verifier: codeVerifier, device_id: "conditera-web" });
const res = await fetch("https://oauth.yandex.ru/token", { method: "POST", body });
```

- `/api/auth/oauth/handoff` — одноразовая передача сессии в браузер через
  httpOnly-cookie `oauth_handoff` + `sec-fetch-site` guard.
- Redirect_uri — из env: `GOOGLE_OAUTH_REDIRECT / YANDEX_OAUTH_REDIRECT / VK_OAUTH_REDIRECT`.

### 3.4 Сессия, 2FA, сброс пароля

- `GET /api/auth/session` — три источника (Bearer / cd_session / GoTrue), 403
  `ACCOUNT_BLOCKED` + очистка cookies для заблокированных.
- `POST /api/auth/refresh` — rate-limit 10/min/IP; refresh-token не ротируется.
- `SupabaseAuthSync` — на каждой странице сверяет persisted-пользователя с сервером
  (лечит «зомби-сессию» после logout в другой вкладке); `api-client.ts` — авто-refresh
  и один повтор запроса с новым Bearer.
- 2FA: TOTP (`/api/auth/2fa/setup|verify|disable|login-verify`, temp-token 5m).
- Сброс: raw 32-байтный токен в письме, в БД только `sha256(raw)` (`password_reset_tokens`),
  TTL 60 мин, повторный запрос инвалидирует прежние; новый bcrypt-хеш + отзыв refresh.

### 3.5 Edge-слой `src/proxy.ts` (Next 16: middleware → proxy)

correlation-id `x-request-id` → upload role-guard → Supabase `updateSession` →
**CSRF double-submit** (POST/PUT/PATCH/DELETE при cookie-аутентификации:
`x-csrf-token` vs cookie `csrf_token`, timing-safe; exempt: webhook/cron/login/register/oauth)
→ security headers (HSTS, COOP/CORP, CSP с whitelist Метрики/VK/GTM) →
Cache-Control (`no-store` для auth/payment/profile/admin; `s-maxage=60` для HTML).
`X-Robots-Tag: noindex` для preview-хоста — в `next.config.ts`.

### 3.6 Защитные механизмы API

| Механизм | Файл | Суть |
|---|---|---|
| Cron auth | `cron-auth.ts` | `X-Cron-Secret` = `CRON_SECRET`, timing-safe, fail-closed |
| Anti-fraud | `anti-fraud.ts` | IP-hash+соль: заказ 5/ч·20/сут, регистрация 3/ч·10/сут, login 20/ч, отзыв 10/ч, reset 5/ч |
| STRICT anti-fraud | ↑ | сначала INSERT попытки, потом COUNT окна — конкурентные запросы не размывают лимит |
| Rate-limit | `rate-limit.ts` | `enforceRateLimit` (refresh 10/min и др.) |
| Webhook-секреты | routes | Telegram `X-Telegram-Bot-Api-Secret-Token`, n8n `X-N8N-Secret`, YooKassa HMAC + CIDR-allowlist |
| Модерация | `content-moderation.ts` | 10 типов контента, 18+/экстремизм/спам, очередь ModerationQueue |

```ts
// src/lib/anti-fraud.ts — STRICT-порядок
const { error: logErr } = await supabaseAdmin.from("order_fraud_logs").insert({
  ip_hash: ipHash, device_fp: deviceFp || null, user_id: userId || null, action, ... });
const { count } = await supabaseAdmin.from("order_fraud_logs")
  .select("id", { count: "exact", head: true })
  .eq("ip_hash", ipHash).eq("action", action).gte("created_at", hourAgoIso);
```

Клиенты Supabase: `supabaseAdmin` (service_role, fail-closed в prod) ·
`supabaseBrowser` (anon, cookie-сессии) · `getSupabaseServer()` (SSR) ·
`pg.Pool` (прямой SQL: auth.users, телефонный поиск, oauth-линки).

---

## 4. Коммерческий контур

### 4.1 Каталог

Хуки `use-marketplace.ts`: `useCategories`, `useProducts`, `useProduct`, `useSearchProducts`
(RPC FTS `search_products`), `useFavorites`, `useCart`, `useOrders`, `useLiveProducts`.
Фильтры `ProductFilters`: категория (slug→id), цена (gte/lte), `dietary_features` и
`tags` (`.contains`, PG-массивы), сортировки newest/price_asc/price_desc/rating/popular,
пагинация `.range()`. База всегда `.eq("status","published").is("deleted_at", null)`.

Модель `products`: цена **INTEGER в копейках**, `tags TEXT[]`, `dietary_features TEXT[]`,
`rating_average DECIMAL(3,2)`, `sales_count`, `search_vector`, `fillings jsonb`;
лимит 6 фото на товар (0108); медиа-модерация `product_media` (pending/approved/rejected).

### 4.2 Корзина: локальная истина + серверное зеркало

- Локально: zustand `conditera-storage` (истина UI).
- Сервер: `cart_items` (`user_id, client_ref, product_id NULLABLE, custom_config`) —
  цен в корзине нет, пересчёт только на checkout.
- Merge (`cart-merge.ts`): контент-ключ `product:<id>|<attrs>` или `custom:<canonicalJson>`,
  `quantity = MAX(server, incoming)`, лимиты 50 позиций / 999 шт.
- Sync (`cart-sync.ts`): single-flight очередь, ретраи 3× экспоненциально, `reconcile()`,
  смена владельца → очистка локальной (нет утечки между аккаунтами), flush по `online`.
- API: `/api/cart` GET/POST/PUT/DELETE + `/api/cart/[ref]` PATCH/DELETE (всегда по `user_id` из сессии).
- Брошенная корзина: edge-function + `/api/cron/abandoned-cart` + n8n-воркфлоу.

### 4.3 Checkout: идемпотентность и статусы

`POST /api/checkout` (1133 строки): rate-limit 5/min → auth → **Idempotency-Key** →
Zod-валидация (product_id XOR custom) → серверные цены `get_product_price_at(now)` +
модификаторы начинок / `calculateBuilderPrice` (клиенту не доверяем) → промокод →
`calculateDelivery` → gate `checkAcceptance` (capacity/inventory/deadline, 503 fail-closed)
→ INSERT orders → order_items (снапшот + `price_version_id`) → `direct_payments` → очистка корзины.

```ts
const orderNumber = `UK-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
await supabaseAdmin.from("orders").insert({
  number: orderNumber, user_id: user.id, confectioner_id: confectionerId,
  subtotal, delivery_cost: deliveryCost, discount, total,
  status: "PENDING", type: "product", payment_method: "direct",
  promo_code: appliedPromoCode, promo_discount: discount,
  tariff_snapshot: snapshot.tariffSnapshot, commission_rate_snapshot: snapshot.commissionRateSnapshot,
});
await supabaseAdmin.from("direct_payments").insert({
  order_id: order.id, status: "awaiting_payment", destination_snapshot, payment_purpose });
```

**Идемпотентность**: сервер — заголовок `Idempotency-Key`, повтор ≤15 мин → replay заказа
(гонка закрыта уникальным индексом 0060 на `metadata->>'idempotency_key'`); потерянный
ответ → `POST /api/checkout/recover` (окно 30 дней). Клиент — UUID-ключ в localStorage,
привязанный к сигнатуре тела (FNV-1a), исходы success/rejected/unknown.

**Статусы заказа** (enum `order_status`, 0001): `PENDING → NEGOTIATING → CONFIRMED →
PREPARING → READY → IN_DELIVERY → DELIVERED → COMPLETED`, боковые `CANCELLED/REFUNDED`.
Переходы — `src/lib/ops/lifecycle.ts`: paid-гейт (`PAID_PAYMENT_STATUSES = {escrow,
succeeded, released}`), CAS `WHERE status = $from`, журнал `order_status_history`.

### 4.4 Деньги: два контура

**Этап 1 (0103, текущий) — прямой расчёт**: checkout создаёт `payment_method:"direct"`,
платформа вне движения денег. `direct_payments.status`: `awaiting_payment →
payment_claimed → confirmed | disputed | cancelled`; подтверждение кондитера →
`orders.payment_status pending→succeeded` → открытие производства. Guard-триггер 0103
запрещает escrow-статусы для direct-заказов.

**Legacy YooKassa + эскроу** (старые заказы): `src/lib/yookassa.ts` — `createPayment`
(`capture:true`, детерминированные Idempotence-Key `uezd_konditer:create:{orderId}`),
webhook с HMAC-верификацией + CIDR-allowlist; `payment.succeeded` → `payments` + CAS
`payment_status:"escrow"` → CONFIRMED. Эскроу: `escrow_accounts` (доли копейками,
комиссия 10%), релиз — `GET /api/cron/escrow-release` (30 мин): заказы escrow старше
24 ч → RPC `release_escrow_order` (атомарный claim) + запись в `financial_ledger`
(`escrow-released:<orderId>`) + уведомление. Возвраты: `yookassa_refund_events` +
RPC `apply_yookassa_refund` (дедуп по refund_id).

**Выплаты**: `POST /api/payouts/request` (резерв CAS + RPC `deduct_confectioner_balance`)
→ админ `PATCH /api/admin/payouts` approve→complete. Баланс — `confectioners.balance/totalEarnings`.

### 4.5 Курьеры, цены, отзывы, промо

- **Курьеры**: `deliveries` (courier_id, earnings) — единая точка чтения
  `courier-assignments.ts` (`orders.courier_id` — фантомная колонка, давала 42703);
  `delivery_tracking` — realtime-геолокация; `/api/courier/*`.
- **История цен** (0083): `product_price_history` (`effective_from/to`,
  EXCLUDE-gist против пересечений) + `product_price_audit` (пишет `set_product_price`);
  checkout берёт базу из `get_product_price_at(now)`.
- **Отзывы**: `product_reviews` UNIQUE(product,user); `/api/reviews` требует заказ
  DELIVERED/COMPLETED, один отзыв на заказ; агрегат — триггер
  `update_product_rating()` (AVG/COUNT по approved, исправлен в 0100).
- **Промокоды** (`promo_codes`): percent/fixed/free_delivery, applies_to
  all|first_order|category|confectioner, `promo_code_usages` UNIQUE(code,user,order).
- **Сертификаты** (`gift_certificates`): 500–10000 ₽, +365 дней, purchased/activated/used/expired.

---

## 5. Конструктор тортов (cake-builder)

Изоморфный прайсинг: один и тот же модуль на клиенте (живая оценка) и на сервере
(пересчёт при checkout):

```ts
// src/lib/cake-builder-pricing.ts — calculateBuilderUnitPrice()
let unitPrice = pt.priceBase;                  // тип изделия
unitPrice += base.priceBase + filling.price + coating.price;
(config.decorations || []).forEach((dec) => { unitPrice += dec.price; });
if (pt.unit === "порция") {
  const extraServings = Math.max(0, servings - (pt.minServings || 4));
  return unitPrice + extraServings * BUILDER_EXTRA_SERVINGS_RATE;  // 180 ₽/порция
}
return unitPrice * quantity;
```

- Начинки: mock ∪ БД (`fillings`, `status='APPROVED' AND is_active`); ошибка БД →
  throw → 503 (fail-closed, без silent-fallback на mock).
- Справочник опций переопределяется таблицей `builder_config` (0014).
- Сохраняемый «проект» — `cake_builder_drafts` (+`project_spec JSONB`, 0063).
- Отправка — **RFQ**: `POST /api/inquiries` (`project` + `confectionerIds: UUID[1..20]`
  + `estimatedPriceRubles`) → заявка + переговоры (`negotiations`).
- Визуал: `cake-visual-map.ts` (config → SVG-палитра); undo/redo в zustand-слайсе
  (`use-cake-builder-history.ts`, Ctrl+Z/Y).

---

## 6. Рецепты (RECIPE-02/03)

Платные рецепты с единым серверным **Access Resolver** (клиентские флаги игнорируются):

```ts
// src/lib/recipes/access-resolver.ts — правила (первое совпадение):
// 1. не published и не автор/стафф → none
// 2. автор → full  3. MODERATOR/ADMIN → full
// 4. нет активного платного оффера → full/FREE_CONTENT
// 5. entitlement + платёж подтверждён → full/PURCHASED
const CONFIRMED_PAYMENT_STATUSES = new Set(["succeeded", "escrow", "released"]);
// 6. иначе → preview/PAID_NOT_PURCHASED  7. refunded → preview/REVOKED_REFUND
```

- `gateRecipeContent()` вырезает steps/ingredients/variants при `level!=='full'`.
- `recipe_purchases` UNIQUE(recipe_id, buyer_id) (0072); право выдаёт
  `grantEntitlement()` **только из webhook подтверждения платежа** (не из UI);
  роялти `pricePaid × royaltyRate`, комиссия платформы 10%.
- Атомарная замена состава — RPC `update_recipe_with_ingredients` (0081).
- Маршруты: `/api/recipes`, `/api/recipes/[id]`, `/api/recipes/marketplace`
  (POST — роль RECIPE_DEVELOPER), `/api/recipes/purchases`.

---

## 7. Магазины, площадки, тендеры, B2B

| Модуль | Таблицы | API |
|---|---|---|
| Декор | decor_products (0040, цена в ₽), builder_decor_shops | `/api/decor/products`, `/api/builder/decor-shops` |
| Услуги | service_products (0029), service_bookings | `/api/services/bookings` (→ n8n event), `/api/services/[id]` |
| Площадки | venues (0019), venue_bookings (0033) | `/api/venues`, `/api/venues/bookings` |
| Поставщик | supplier_profiles/products, purchase_orders(+items/status_history), склад | `/api/suppliers`, `/api/supplier/*`, `/api/b2b/catalog` |
| Тендеры | tenders (budget_min/max, required_city, end_date), tender_offers UNIQUE(tender,confectioner) | `/api/tenders`, `/api/tenders/[id]/bid` |
| Корпоративные | B2B-контур | оплата по счёту, НДС, закрывающие документы, отсрочка до 14 дней, мин. 15000 ₽ |

---

## 8. Лояльность

Начисление: `awardOrderPoints()` — 1 балл / 100 ₽ × множитель уровня
(SILVER 1.2 / GOLD 1.5 / PLATINUM 2.0); истечение через `POINTS_EXPIRE_MONTHS`.
Атомарность — RPC, без TOCTOU:

```ts
// src/lib/loyalty.ts — recordLoyaltyTx()
const { data: newBalance, error } = await supabaseAdmin
  .rpc("add_bonus_balance", { p_user_id: input.userId, p_points: input.points });
// исключение внутри RPC при недостаточном балансе; затем журнал loyalty_transactions
// (type: EARN|REDEEM|EXPIRE|REFUND|ADJUST|BONUS_WELCOME|BONUS_BIRTHDAY|BONUS_REFERRAL)
```

Списание `/api/loyalty/redeem`: идемпотентно по order_id, максимум
`MAX_REDEMPTION_PERCENT`% от суммы, только PENDING|NEGOTIATING. Кросс-акции с
партнёрами (`loyalty_cross_actions`, POST — только LOYALTY_PARTNER).

---

## 9. Уведомления и Telegram

### 9.1 Мультиканальные уведомления

`src/lib/notifications.ts` — 42+ шаблона, каналы in_app → push → email → sms → telegram,
quiet hours, frequency cap. Собственная подсистема 0107: `notification_outbox`
(status pending…dead + idempotency_key), `notification_templates`, `notification_deliveries`.

Web-push (VAPID):

```ts
// src/app/api/notifications/send/route.ts
webpushClient.setVapidDetails(subject, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
// SSRF-гвард isAllowedPushEndpoint(): только fcm/mozilla/apple/windows, https, :443
await webpushClient.sendNotification({ endpoint, keys: { p256dh, auth } }, payload);
```

Клиент: `PushNotificationManager` (отложенный opt-in, раз на юзера) →
`usePushNotifications` (vapid-key → `pushManager.subscribe` → push-subscribe) →
`sw.js` (`push` → showNotification, `notificationclick` → navigate).

### 9.2 Telegram

- **Бот**: команды `/start /help /orders /support /track`, админские
  `/stats /broadcast /health`; алерты в канал `@conditera_alerts`.
- **Webhook** (`/api/telegram/webhook`, всегда 200, секрет-токен fail-closed):
  свободные вопросы → **RAG** `retrieveKnowledge()` (knowledge_base) → `chatComplete()`;
  `/link КОД` привязывает chat_id к профилю.
- **Mini App** (`/telegram`, noindex): `GET /api/telegram/webapp?initData=…` —
  валидация HMAC-SHA256 подписи initData, отдаёт каталог/кондитеров/акции.

---

## 10. AI-подсистемы

### 10.1 LLM-слой

`src/lib/ai-config.ts`: `AI_PROVIDER_ORDER` (default `ollama,zai`), fallback-цепочка.
`src/lib/llm.ts` — `chatComplete()`: Ollama `POST /api/chat` → z-ai-web-dev-sdk → null
(роут отдаёт свой fallback). Не streaming.

```ts
async function chatViaZai(messages: LlmMessage[]): Promise<LlmResult | null> {
  const ZAIModule = (await import("z-ai-web-dev-sdk").catch(() => null)) as any;
  const zai = await (ZAIModule?.default ?? ZAIModule).create();
  const completion = await zai.chat.completions.create({
    messages, temperature: cfg.zai.temperature, max_tokens: cfg.zai.maxTokens });
  return completion?.choices?.[0]?.message?.content || null;
}
```

### 10.2 Ассистент и диалоги

- `/api/ai-assistant/chat` (auth, message ≤5000, request_type chat|forecast|…,
  лог в `ai_assistant_logs`, счётчики в `ai_assistant_conversations`) + conversations/
  feedback/diagnostics; FAB-виджет для авторизованных.
- `/api/ai/ask|search|compare` — ответы по товару с grounding (только данные БД),
  LLM→структурные фильтры для поиска.
- `/api/ai-dialogue/*` + `engine.ts` — память пары покупатель↔кондитер
  (relationship context, memories); `ai-dialogue-access.ts` — IDOR-guard.
- RAG: `knowledge_base` (0096) + `knowledge_documents/chunks/embeddings` (0107);
  retrieval-конвейер ещё не реализован (`/api/health` → `rag:false`).
- Аудит инструментов: `ai_tool_calls` (tool_name, args, authorized, correlation_id).

---

## 11. Чат реального времени (Socket.IO, мини-сервис :3030)

- Модель: `chat_channels` (direct|group|support|negotiation, order_id) +
  `chat_channel_members` + `chat_messages` (idempotency_key, is_bot/bot_kind/quick_replies).
- `mini-services/chat-server/index.ts`: JWT из `handshake.auth.token` (jose),
  CORS `NEXT_PUBLIC_APP_URL`, персистенция через Next API (CSRF double-submit),
  `CHAT_AI_FALLBACK=1` → `/api/chat/ai-reply` (LLM, timeout 20s).
- События: `room:join/leave`, `message:send/receive/sent/read/react/pin`,
  `typing:start/stop`, `bot:quick_reply`, `order:notify`, `courier:location`.

```ts
socket.on("message:send", async (data) => {
  const access = await verifyRoomAccess(socket, data.roomId, true);
  if (!access.ok) return socket.emit("message:error", {...});
  socket.to(roomId).emit("message:receive", { roomId, message });  // whitelist полей
  socket.emit("message:sent", { roomId, messageId, status: "sent" });
  // persistMessage() → POST /api/chat/rooms/{id}/messages
});
```

- Автоматизация: `chat-automation.ts` (бот-сообщения по статусам заказа),
  `chat-faq.ts`/`chat-faq-ml.ts` (exact → Jaccard → Levenshtein → русская стеммизация,
  ниже порога — эскалация), `chat-escalations.ts` (дедуп открытых), `canned-responses.ts`
  (шаблоны операторов), `/api/operator/*` (escalations/assign/resolve).
- Голосовые: клиентский MediaRecorder → blob → чат (`media-src 'self' data: blob:`).

---

## 12. CMS и брендинг

- `cms_pages` / `cms_versions` / `cms_audit` (0005/0082): версионирование, публикация,
  откат; самолечение пустого списка страниц (0089), публичные дефолты (0087).
- `/api/cms/*`: pages, blocks, banners, nav-menu, media, settings + settings/{publish,versions,rollback}.
- `BrandThemeApplier` — `brand_accent_color` из published-документа → CSS-переменные
  `--primary/--primary-foreground/--ring/--sidebar-primary` (foreground по BT.601-люминации).
- Редактор — вкладки админ-кабинета (`admin-cms-tabs.tsx`): Главная/Баннеры/Страницы/
  Отзывы/Навигация, модерация блоков header/footer/mobile.

---

## 13. PWA

- `public/manifest.webmanifest` (static, standalone, icons 192/512).
- `sw.js` v4.2: прекеш `/`, `/offline.html`; **NetworkFirst** — страницы,
  **CacheFirst** — изображения, **StaleWhileRevalidate** — каталог-API;
  never-cache: `/api/(auth|payment|orders|cart|admin)/`, приватные страницы,
  подписанные Storage-URL; background sync заказов.
- Push-подписка:

```ts
const { publicKey } = await csrfFetch("/api/notifications/vapid-key").then(r => r.json());
const subscription = await registration.pushManager.subscribe({
  userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
await csrfFetch("/api/notifications/push-subscribe", { method: "POST", body: ... });
```

---

## 14. SEO-подсистема

| Файл | Роль |
|---|---|
| `src/lib/seo-pages.ts` | 29 ключей: уникальные title/description/canonical/noindex; SSR (`pageMetadata()`) + клиент (`use-seo-metadata.ts`) |
| `src/lib/schema-org.tsx` | Organization, WebSite+SearchAction, Product/Offer, Recipe, BreadcrumbList, ProfilePage |
| `src/app/sitemap.ts` | ISR 60с: 23 статических + верифицированные кондитеры (mock удалён) |
| `src/app/robots.txt/route.ts` | RFC 9309-формат, закрытие приватных зон, соцкраулеры, preview-host `Disallow: /` |
| `public/.well-known/security.txt` | RFC 9116 (Contact/Expires/Canonical) |
| `src/app/product/page.tsx` | SSR Product JSON-LD по `?id=uuid|slug`, тихий fallback при сбое БД |

Метрики в layout: Яндекс.Метрика 111432662 (webvisor, ecommerce dataLayer), GTM
GTM-NBFSHZG5, VK Pixel 882408489; `analytics.ts` — одна шина `trackAnalytics()` в
три счётчика (`ym reachGoal` / `dataLayer` / `VK.Retargeting.Event`).

---

## 15. Дашборды и CRM

- `dashboard-renderer.tsx` — единый рендер 9 view (dynamic-чанки, ssr:false):
  customer, confectioner, supplier, courier, admin, extra, venue-owner,
  recipe-developer, loyalty-partner. Маппинг ролей — `primary-role.ts`
  (compile-time проверка полноты).
- `use-dashboard-data.ts` — TanStack Query + мутации с автоинвалидацией.
- Админ (~40 табов): ops-center, users, orders, payouts, refunds, moderation,
  supplier-verification, knowledge-base, blacklist, incidents, audit, CMS,
  CRM (tickets/leads-Kanban/customers), email, security, automation(n8n)…
- Кондитер: today, inquiries, orders, products, production (карты/партии), recipes,
  payments, earnings, clients. Клиент: orders, subscriptions, favorites, bonuses.
- Производственный контур: `recipe_production_cards/batches`, capacity-engine (0054),
  чек-листы `order_production_checklist`.

---

## 16. Инфраструктура

### 16.1 Docker-топологии

| Файл | Состав |
|---|---|
| `docker-compose.yml` | web:3000, meilisearch 1.59, redis 8, chat-service:3030, n8n:5678, caddy:80/443, smp-server:5223, simplex-bridge, mailu |
| `docker-compose.supabase.yml` | 14 сервисов Supabase (см. §2.6) |
| `docker-compose.dev.yml` | db-dev, mailpit, meili-dev, n8n-dev, redis-dev, pgbouncer, migrator |

### 16.2 Caddy (`Caddyfile`)

Авто-HTTPS; `www`→301 apex; `/api/auth/v1/*`→gotrue:9999; `/api/{rest,realtime,storage}/v1/*`→kong:8000;
`/api/*`→web:3000 (health `/api/health`); `/socket.io/*`→chat-service:3030 (таймауты 300s);
`/n8n/*`→n8n:5678; доверенный X-Real-IP (CF-заголовок только от loopback-пира);
security headers + HSTS preload; gzip/zstd.

### 16.3 N8n

29 workflow (`n8n-workflows/`): abandoned-cart, дайджесты, модерация, demand-forecasting,
AI smart-cake-search, auto-approve, telegram, franchise-reports; интеграция
`src/lib/n8n.ts` + `/api/webhooks/n8n` + `X-N8N-Secret`.

### 16.4 next.config.ts (ключевое)

```ts
output: "standalone",
// CSP: script-src 'self' 'unsafe-inline' yookassa mc.yandex vk googletagmanager (+dev unsafe-eval)
// no-store для /api/(auth|payment|profile|admin)/(.*)
rewrites: [{ source: "/socket.io", destination: "http://127.0.0.1:3030/socket.io/" }],
skipTrailingSlashRedirect: true,
// X-Robots-Tag: noindex, nofollow для preview-хоста space-z.ai
```

### 16.5 CI/CD и мини-сервисы

CI (`.github/workflows/`, 11): `ci.yml` (typecheck, lint, vitest+coverage, Next build,
Docker build + SHA-проверка), deploy/staging, e2e (Playwright), maintenance,
postgres17-compose-validation, миграционная валидация, backup-tooling.
Mini-services: chat-server (:3030), cron-runner (:3031, `cron-registry.json` →
`/api/cron/*`), telegram-poller (:3032), smtp-server (:1025/1026), simplex-bridge
(:5225/5226), mcp-server (:3111, read-only).
Локальный PG: `scripts/db/runtime.mjs` (`@embedded-postgres`, `.pgdata`, порт 54329).
Скрипты: `db:push`, `db:setup|seed`, `db:start|stop|status`, `ops:backup|daily-report`,
`check:quick|full|secrets`, `verify:route-error-coverage`.

---

## 17. Структура .env (имена, production)

- **NEXT_PUBLIC_***: APP_NAME, APP_URL, SUPABASE_URL, SUPABASE_ANON_KEY, VAPID_PUBLIC_KEY, YANDEX_METRIKA_ID.
- **Auth**: JWT_SECRET, JWT_REFRESH_SECRET, JWT_EXPIRES_IN, JWT_REFRESH_EXPIRES_IN, TFA_ENCRYPTION_KEY, IP_HASH_SALT.
- **Supabase**: SUPABASE_SERVICE_ROLE_KEY, POSTGRES_PASSWORD, SECRET_KEY_BASE, EXTERNAL_{GOOGLE,VK,YANDEX}_*, *_OAUTH_REDIRECT.
- **Деньги**: YOOKASSA_SHOP_ID/SECRET_KEY, DADATA_API_KEY/SECRET_KEY.
- **Каналы**: TELEGRAM_{BOT_TOKEN,WEBHOOK_SECRET,CHANNEL_ID}, VAPID_PUBLIC/PRIVATE_KEY, SMTP_*, MAILGUN_SIGNING_KEY.
- **Инфра**: DATABASE_URL, CRON_SECRET, BOT_SECRET, MEILI_URL/MASTER_KEY, REDIS_URL, AI_PROVIDER_ORDER, SENTRY_DSN.

---

## 18. Известные расхождения и долги (честная инвентаризация)

1. **`/api/tenders/[id]/bid` не пишет в `tender_offers`** — отклик идёт в массив
   `confectionerIds` + `responsesCount`; UNIQUE-контракт таблицы не задействован.
2. **Неиспользуемые таблицы**: `recipe_subscriptions`, `voice_sessions/voice_consents`
   (схема 0107 готова, STT/TTS-контур — план; `/api/health` → `features.voice:false`),
   `notification_outbox`-контур дублируется старым `notifications`.
3. **RAG не завершён**: `knowledge_base` есть, retrieval-конвейера нет (`rag:false`).
4. **`favorite_confectioners`** — таблица есть, API-маршрута нет (только схема).
5. **Edge Function `send-push`** — заглушка 501; реальная отправка — `/api/notifications/send`.
6. CamelCase/snake_case дубли таблиц из 0017 (фактических таблиц меньше 273).
7. 0109 закрывает RLS 22 таблиц; 93 имени без RLS до него — часть — CamelCase-дубли,
   требуется точечная ревизия остатка (doc 0109 §5: 27 политик `USING(true)`).

— агент, 2026-12-19
