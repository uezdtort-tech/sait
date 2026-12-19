# RLS hardening: закрытие «unrestricted»-таблиц (миграция 0109)

- **Дата**: 2026-12-18 (MSK)
- **Миграция**: `supabase/migrations/0109_rls_hardening.sql`
- **Инициатор**: вопрос owner «unrestricted — практически половина таблиц? это влияет на регистрацию/авторизацию?» → разбор агента + команда «делай»
- **Связанные**: `docs/AGENT_RECOMMENDATIONS_SUPABASE_STACK_2026-12-18.md`, миграция `0010` (источник blanket-гранта), `0066a` (гранты service_role)

## 1. Проблема

Миграция `0010_extended_catalog.sql` выдала массовый грант:

```sql
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
```

Часть таблиц создана **без RLS** → через PostgREST-shim `/rest/v1` любой посетитель (роль `anon`, ключ публичный по дизайну) мог читать приватные данные: брони, покупки рецептов, финансовые события ЮKassa, голосовые данные, базу знаний и др.

**Факты аудита (2026-12-18):** 187 уникальных таблиц, 168 с включённым RLS, **24 без RLS** (22 общедоступных после исключения `auth.users` и парсинг-артефакта); плюс 27 политик `USING (true)` (в основном осознанное публичное чтение каталога).

## 2. Ответ на вопрос owner: влияет ли это на регистрацию/авторизацию?

**Нет.** Все auth-цепочки серверные и обходят RLS по построению:

| Цепочка | Доступ | RLS |
|---|---|---|
| Регистрация (после b0885c30) | pg.Pool = superuser | обходит всегда |
| Логин | supabaseAdmin = service_role (BYPASSRLS) + pool-fallback | обходит |
| OAuth (Yandex/Google/VK) | прямой pool + supabaseAdmin | обходит |

- Регистрация падала из-за GoTrue (нет SMTP, пустой `encrypted_password`) — фикс `b0885c30`.
- OAuth зависит от `EXTERNAL_*` секретов на проде, а не от RLS.
- `auth.users` без RLS — **штатный дизайн Supabase** (защита грантами, не политиками) — в миграции не трогается.
- Публичной таблицы `accounts` нет; `escrow_accounts` имеет RLS с политиками участников.

## 3. Что делает миграция 0109

### Категория A — приватные/сервисные (deny-all: RLS без политик + REVOKE ALL от anon/authenticated)

`ai_tool_calls`, `knowledge_chunks`, `knowledge_documents`, `knowledge_embeddings`, `knowledge_sources`, `notification_deliveries`, `notification_outbox`, `notification_templates`, `ai_assistant_logs`, `product_price_audit`, `yookassa_refund_events`, `recipe_purchases`, `recipe_subscriptions`, `service_bookings`, `voice_consents`, `voice_sessions`, `loyalty_cross_actions`, `loyalty_point_exchanges`

### Категория B — публичный каталог (RLS + `FOR SELECT USING (true)` + GRANT SELECT — поведение не меняется)

`decor_products`, `recipe_marketplace`, `product_price_history`, `loyalty_partners`

### Гарантии совместимости

1. **service_role не затронут** (BYPASSRLS) — n8n и shim-админ продолжают работать.
2. **Приложение не затронуто**: pg.Pool (superuser) / supabaseAdmin обходят RLS; фронтенд через `/rest/v1` не ходит (проверено: только тесты; `src/lib/supabase/browser.ts` без `.from()`).
3. **Владелец таблиц** (supabase_admin) RLS без `FORCE` не ограничивает — миграции продолжат применяться.
4. Идемпотентность: gварды `to_regclass`/`pg_roles` — отсутствующие таблицы/роли пропускаются; повторный запуск безопасен. Синтаксис валидирован на пустом кластере (2026-12-18, no-op прогон).

## 4. Развёртывание на проде

1. **Порядок**: применить **после** лечения P1-миграций каталога (не смешивать окна).
2. Механизм штатный: `bash supabase/init-scripts/01-apply-migrations.sh` — файл применится по порядку и отметится в `public.schema_migrations` (fail-fast `ON_ERROR_STOP=1`).
3. Проверка после применения (ожидание: 22 строки `rls_enabled = true|true` и пусто в чтении anon):

```sql
SELECT relname, relrowsecurity AS rls_enabled
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND relname IN ('service_bookings','recipe_purchases','recipe_subscriptions',
    'voice_sessions','yookassa_refund_events','knowledge_documents',
    'notification_outbox','ai_assistant_logs','product_price_audit',
    'loyalty_cross_actions','loyalty_point_exchanges','ai_tool_calls',
    'knowledge_chunks','knowledge_embeddings','knowledge_sources',
    'notification_deliveries','notification_templates','voice_consents',
    'decor_products','recipe_marketplace','product_price_history','loyalty_partners')
ORDER BY relname;
```

4. **Откат** (если потребуется): `ALTER TABLE ... DISABLE ROW LEVEL SECURITY;` + восстановление грантов из 0010 (`GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;`) — обе операции идемпотентны.

## 5. Последующие шаги (вне текущей миграции)

- Ревизия 27 политик `USING (true)`: кандидаты на сужение — `uploads_read_all`, `order_media_select`, `purchase_drafts_select`, `ops_tasks_select`, `domain_events_select` (могут отдавать пользовательские/внутренние данные через REST).
- При появлении REST-интеграций с anon-ключом — гранты добавлять точечно, не «ON ALL TABLES».
