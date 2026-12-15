# Реестр соответствия ТЗ v3.1 / Master Prompt v4 (2026-12-15)

> Цель: устранимые расхождения проекта с `Conditera_Full_TZ_v3.1_2026-12-13.md`
> и `Conditera_Master_Prompt_v4_2026-12-13.md` (в `upload/`). Метод — по правилу
> «запрета сокращения» ТЗ (реестр уточнений v3.1): устаревшее не удаляется молча,
> помечается статусом и планом замены.
> Исполнительные шаги фиксируются миграцией `0107_tz31_alignment.sql`.

## Статусы

- **OK** — соответствует документам, изменений не требуется.
- **FIXED (0107)** — расхождение устранено миграцией/правкой в этом реестре.
- **PARTIAL** — реализовано частично; план ниже.
- **PLAN** — требуется отдельный этап разработки (не блокирует текущие контуры).

## Матрица соответствия

| # | Ось | Требование ТЗ v3.1 / Master v4 | Фактическое состояние репо | Статус / шаги |
|---|---|---|---|---|
| 1 | БД | PostgreSQL 17 внутри единого Supabase Runtime, одна логическая БД `conditera` | PG 17.12 (embedded dev), миграции `supabase/migrations`, БД `conditera`; merged-стек по ADR 0001 | **OK** |
| 2 | Миграции | Supabase CLI migrations каноничны; Prisma — только клиент | `prisma/`-схемы нет; `0016b_prisma_enums.sql` лишь дублирует enum для совместимости | **OK**; 0107 выровняла `"UserRole"` (26→30 ролей) |
| 3 | Роли | 30 ролей ТЗ (§2.1) | `user_role` enum — 30 значений; `user_roles`+`permissions`+`role_permissions`; 17+ ролевых профилей | **OK**; квота сидов RBAC (51+) сохранена |
| 4 | Платежи | Первая модель — прямой расчёт (СБП), escrow выключен по умолчанию, YooKassa — будущий адаптер | `direct_payments` + `/api/orders/[id]/direct-payment` работают; НО health-флаг `escrow: true` заявлял escrow основной моделью | **FIXED (0107)**: health теперь `direct_settlement: true`, `escrow: false` (таблицы сохранены как выключенная capability) |
| 5 | Auth | Supabase Auth/GoTrue — единственный источник идентичности и сессии; свои пароли/refresh-токены запрещены (§0.3, §10, §19.3) | Собственный app-JWT (`cd_session`/`cd_refresh`, `src/lib/auth.ts`) + bcrypt-пароли в `/api/auth/register` — рабочий фолбэк, введённый из-за GoTrue 501 на проде | **PLAN** (этап A1): вернуть `/api/auth/*` на GoTrue после восстановления прод-GoTrue; свой JWT вывести из продажи по флагу; пароли не хранить (см. «Этап A» ниже). Текущий фолбэк не удалять до подтверждения GoTrue |
| 6 | Уведомления | Собственная подсистема: domain event → transactional outbox → очередь → worker → SMTP/SMS-адаптеры → журнал; n8n — не владелец (§19) | Было: `notifications`, `notification_preferences`, отправка через n8n. 0107 добавил `notification_outbox`, `notification_templates`, `notification_deliveries`, `notification_provider_configs` | **PARTIAL**: схема готова; нужен worker (cron/API), SMTP-адаптер, шаблоны сидами, флаг `notifications: true` по факту работы |
| 7 | RAG | Обязательная подсистема в той же БД на pgvector: sources/documents/chunks/embeddings, ACL, гибридный поиск, приёмка ≥30 запросов (§16) | Было: только `knowledge_base` без векторного поиска; pgvector в embedded dev-PG отсутствует. 0107 добавил `knowledge_sources/documents/chunks/embeddings` с двойной веткой: `vector(1536)`+HNSW в Supabase Runtime, jsonb-фолбэк без фальшивого векторного поиска | **PARTIAL**: схема готова; нужен конвейер (chunking → embedding → индексация) и retrieval; флаг `rag: false` до приёмки §16.3 |
| 8 | AI-помощник | Единый ролевой AI для всех ролей, чат+голос, tools через защищённый backend, журнал tool calls (§15.2, §17) | `/api/ai-assistant/{chat,conversations,feedback,diagnostics}`, `ai_assistant_conversations/logs`; feedback хранится в `ai_assistant_logs` | **PARTIAL**: 0107 добавил `ai_tool_calls` (журнал вызовов с авторизацией и correlation_id); голосовой контур — план |
| 9 | Голос | STT/TTS, тот же ассистент, аудио не хранится по умолчанию, согласия (§18) | Таблиц не было. 0107: `voice_sessions` (audio_retained=false), `voice_consents` | **PARTIAL**: схема готова; STT/TTS-контур — отдельный этап; флаг `voice: false` |
| 10 | Health | features: rbac, direct_settlement, notifications, rag, ai_assistant, voice (§8) | Раньше: escrow:true, без direct_settlement/notifications/rag/voice | **FIXED (0107)**: полный набор, честные значения |
| 11 | MCP | Локальный MCP через Supabase CLI, только локально, не публиковать; продуктовые AI-tools изолированы (§15) | `docs/MCP_SETUP.md` существует; продуктовых tools нет | **PARTIAL**: локальный контур — по docs; продуктовый tool-gateway — план (с `ai_tool_calls` как журналом) |
| 12 | Cake Studio | Отдельное Windows-приложение; интеграция после стабилизации веба, не блокирует запуск (§0.9, ТЗ Часть 5) | Не в веб-репо; ТЗ Часть 5 документирована | **OK** |
| 13 | Восстановление пароля | Recovery через Supabase Auth; свои reset-токены запрещены (§19.3) | Сейчас own-flow с bcrypt; `docs/AUTH.md` описывает own | **PLAN** вместе с п.5 |
| 14 | Домен/порты | Имена сервисов docker-сети; Caddy admin localhost:2019; `NEXT_PUBLIC_*` литералом в бандле; n8n entrypoint с `exec n8n start` | Зафиксировано в ADR 0001, Caddyfile, compose; проверено в прод-runbook | **OK** |

## Этап A — миграция Auth на Supabase Auth (PLAN, после восстановления прод-GoTrue)

1. **A1**: проверить GoTrue прод (`/auth/v1/health`), передеплой `cb42589` при необходимости.
2. **A2**: `supabase-goauth` SMTP-конфиг через подсистему уведомлений (п.6) — шаблоны Auth email.
3. **A3**: `/api/auth/register|login|forgot-password|callback` — переключение на GoTrue за env-флагом `AUTH_PROVIDER=gotrue`; bcrypt-путь остаётся dev-фолбэком до миграции учёток.
4. **A4**: перенос существующих аккаунтов: `auth.users` + `profiles` уже 1:1 (18/17 на проде); пароли own-системы НЕ переносить — использовать recovery-письмо GoTrue для установки пароля.
5. **A5**: удалить из продажи `cd_session`/`cd_refresh` (флаг, наблюдение, затем вырезать); обновить `docs/AUTH.md`, `docs/API_AUTH_MATRIX.md`.

## Гейты приёмки для этапов A/6/7/8/9

- По Master v4 §12 (гейты каждого этапа) и §20.2 (форма отчёта).
- Особо: п.6 — сценарий «SMTP недоступен/истёк токен/repeat» (§19.3); п.7 — 30 контрольных RAG-запросов на домен (§16.3); п.8 — prompt-injection защита и переключение AI→человек; п.9 — подтверждение критических действий вне голоса.

## Что сознательно НЕ менялось

- `escrow_accounts`, `escrow_release` cron — сохранены как выключенная будущая capability (реестр v3.1 «Платежи»), код не удалён, не заявлен как активный.
- Own-JWT фолбэк — не удалён: единственный работающий auth-контур при недоступном GoTrue; вывод по этапу A.
- n8n — остаётся для необязательных workflow; таблицы уведомлений ему не принадлежат.
