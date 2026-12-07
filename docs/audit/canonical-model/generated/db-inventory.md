# Фактическая схема БД — машинный реестр (generated)

> Источник: supabase/migrations/*.sql, файлов: **106**. Сгенерировано scripts/db-audit/extract-schema.ts — НЕ редактировать руками.
> Статистика: таблиц **265**, колонок **3277**, FK **256**, индексов **468**, функций **74**, триггеров **70**, политик RLS **10**, enum **8**.

## Enum-типы
- **user_role** (0001_init): CUSTOMER, CONFECTIONER, ADMIN, SUPER_ADMIN, COURIER, SUPPLIER, VENUE_OWNER, ANIMATOR_AGENCY, RECREATION_CENTER, KIDS_CLUB, GUEST, MODERATOR, SUPPORT, STUDIO, BLOGGER, TASTER, FRANCHISEE, NUTRITIONIST, CORPORATE_CLIENT, QUALITY_INSPECTOR, CERTIFICATION_AGENT, COPYWRITER, FOOD_SERVICE, EVENT_ORGANIZER, PICKUP_POINT, WHOLESALER, INSPECTOR
- **loyalty_level** (0001_init): BRONZE, SILVER, GOLD, PLATINUM
- **trust_level** (0001_init): NEW, VERIFIED, MASTER, EXPERT
- **account_type** (0001_init): individual, legal
- **tax_mode** (0001_init): NPD, USN, OSNO, PSN, SELF_EMPLOYED
- **tariff** (0001_init): START, BASIC, PREMIUM, BUSINESS
- **order_status** (0001_init): PENDING, NEGOTIATING, CONFIRMED, PREPARING, READY, IN_DELIVERY, DELIVERED, COMPLETED, CANCELLED, REFUNDED
- **payment_status** (0001_init): pending, waiting_for_capture, succeeded, escrow, released, cancelled, refunded

## Таблицы

### abandoned_cart_logs  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| user_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| session_id | TEXT | да | — | — | 0019_missing_runtime_tables |
| cart_items | JSONB | нет | — | — | 0019_missing_runtime_tables |
| cart_total | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| cart_items_count | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| abandoned_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| reminder_sent_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| reminder_channel | TEXT | да | — | — | 0019_missing_runtime_tables |
| reminder_status | TEXT | да | — | — | 0019_missing_runtime_tables |
| recovered_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| recovery_order_id | UUID | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (user_id) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_abandoned_cart_logs_user_id, idx_abandoned_cart_logs_abandoned_at, idx_abandoned_cart_logs_reminder_status, idx_abandoned_cart_logs_session_id

### accounts  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| provider | TEXT | нет | — | — | 0017_sync_missing_tables |
| providerAccountId | TEXT | нет | — | — | 0017_sync_missing_tables |
| refreshToken | TEXT | да | — | — | 0017_sync_missing_tables |
| accessToken | TEXT | да | — | — | 0017_sync_missing_tables |
| accessTokenExpiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| refreshTokenExpiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| scope | TEXT | да | — | — | 0017_sync_missing_tables |
| tokenType | TEXT | да | 'Bearer' | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "accounts_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### action_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| action | TEXT | нет | — | — | 0017_sync_missing_tables |
| entity | TEXT | да | — | — | 0017_sync_missing_tables |
| entityId | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| ip | TEXT | да | — | — | 0017_sync_missing_tables |
| userAgent | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "action_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### addresses  (создана: 0001_init; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0001_init |
| user_id | UUID | нет | — | → auth.users.id cascade | 0001_init |
| label | TEXT | да | — | — | 0001_init |
| text | TEXT | нет | — | — | 0001_init |
| lat | DECIMAL(10, 7) | да | — | — | 0001_init |
| lng | DECIMAL(10, 7) | да | — | — | 0001_init |
| is_default | BOOLEAN | да | FALSE | — | 0001_init |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0001_init |

**FK:**
- (user_id) → auth.users(id) cascade [0001_init]

**Индексы:** idx_addresses_user_id

### ai_assistant_conversations  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 3)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| user_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| role_context | user_role | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| title | VARCHAR(255) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| message_count | INT | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| last_message_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| is_archived | BOOLEAN | нет | FALSE | — | 0012_new_roles_recipes_loyalty_ai |
| metadata | JSONB | да | '{}'::jsonb | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (user_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]
- (user_id) → auth.users(id) cascade [0088_ai_assistant_repair]

**Триггеры:**
- trg_ai_conversations_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0012_new_roles_recipes_loyalty_ai]
- trg_ai_conversations_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0067a_repair_updated_at_triggers]
- trg_ai_conversations_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0088_ai_assistant_repair]

**Индексы:** idx_ai_conversations_user, idx_ai_conversations_role

### ai_assistant_logs  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | BIGSERIAL PRIMARY KEY | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| conversation_id | UUID | да | — | → ai_assistant_conversations.id set null | 0012_new_roles_recipes_loyalty_ai |
| user_id | UUID | да | — | → auth.users.id set null | 0012_new_roles_recipes_loyalty_ai |
| role_context | user_role | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| request_type | VARCHAR(50) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| input_text | TEXT | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| output_text | TEXT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| input_tokens | INT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| output_tokens | INT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| model_used | VARCHAR(100) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| latency_ms | INT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| was_helpful | BOOLEAN | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| feedback_text | TEXT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| error_code | VARCHAR(50) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| error_message | TEXT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (conversation_id) → ai_assistant_conversations(id) set null [0012_new_roles_recipes_loyalty_ai]
- (user_id) → auth.users(id) set null [0012_new_roles_recipes_loyalty_ai]
- (conversation_id) → ai_assistant_conversations(id) set null [0088_ai_assistant_repair]
- (user_id) → auth.users(id) set null [0088_ai_assistant_repair]

**Индексы:** idx_ai_logs_conversation, idx_ai_logs_user, idx_ai_logs_type, idx_ai_logs_error, idx_ai_logs_conversation_id

### ai_learning_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | да | — | — | 0017_sync_missing_tables |
| sourceType | TEXT | нет | — | — | 0017_sync_missing_tables |
| sourceId | TEXT | да | — | — | 0017_sync_missing_tables |
| extractedFacts | JSONB | да | — | — | 0017_sync_missing_tables |
| memoriesCreated | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| userFeedback | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "ai_learning_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### ai_learning_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| globalPreferences | JSONB | да | — | — | 0017_sync_missing_tables |
| communicationStyle | JSONB | да | — | — | 0017_sync_missing_tables |
| behaviorPatterns | JSONB | да | — | — | 0017_sync_missing_tables |
| suggestionStats | JSONB | да | — | — | 0017_sync_missing_tables |
| lastLearnedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "ai_learning_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### app_error_events  (создана: 0079_diagnostics_incidents; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0079_diagnostics_incidents |
| event_id | text | нет | — | — | 0079_diagnostics_incidents |
| occurred_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |
| environment | text | нет | 'development' | — | 0079_diagnostics_incidents |
| app_version | text | нет | 'unknown' | — | 0079_diagnostics_incidents |
| service | text | нет | 'conditera-web' | — | 0079_diagnostics_incidents |
| component | text | нет | 'api' | — | 0079_diagnostics_incidents |
| severity | text | нет | 'error' | — | 0079_diagnostics_incidents |
| error_code | text | да | — | — | 0079_diagnostics_incidents |
| message | text | нет | — | — | 0079_diagnostics_incidents |
| correlation_id | text | да | — | — | 0079_diagnostics_incidents |
| request_id | text | да | — | — | 0079_diagnostics_incidents |
| route | text | да | — | — | 0079_diagnostics_incidents |
| http_status | integer | да | — | — | 0079_diagnostics_incidents |
| stack_trace | text | да | — | — | 0079_diagnostics_incidents |
| fingerprint | text | нет | — | — | 0079_diagnostics_incidents |
| source | text | нет | 'server' | — | 0079_diagnostics_incidents |
| actor_id | uuid | да | — | — | 0079_diagnostics_incidents |
| metadata | jsonb | нет | '{}'::jsonb | — | 0079_diagnostics_incidents |
| created_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |

**Индексы:** idx_app_error_events_fingerprint, idx_app_error_events_occurred, idx_app_error_events_severity, idx_app_error_events_component

### app_incident_history  (создана: 0079_diagnostics_incidents; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0079_diagnostics_incidents |
| incident_id | uuid | нет | — | → app_incidents.id cascade | 0079_diagnostics_incidents |
| from_status | text | да | — | — | 0079_diagnostics_incidents |
| to_status | text | нет | — | — | 0079_diagnostics_incidents |
| actor_id | uuid | да | — | — | 0079_diagnostics_incidents |
| note | text | да | — | — | 0079_diagnostics_incidents |
| created_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |

**FK:**
- (incident_id) → app_incidents(id) cascade [0079_diagnostics_incidents]

**Индексы:** idx_app_incident_history_incident

### app_incidents  (создана: 0079_diagnostics_incidents; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0079_diagnostics_incidents |
| fingerprint | text | нет | — | — | 0079_diagnostics_incidents |
| title | text | нет | — | — | 0079_diagnostics_incidents |
| component | text | нет | 'api' | — | 0079_diagnostics_incidents |
| priority | text | нет | 'P2' | — | 0079_diagnostics_incidents |
| status | text | нет | 'NEW' | — | 0079_diagnostics_incidents |
| severity | text | нет | 'error' | — | 0079_diagnostics_incidents |
| error_code | text | да | — | — | 0079_diagnostics_incidents |
| last_route | text | да | — | — | 0079_diagnostics_incidents |
| occurrence_count | integer | нет | 1 | — | 0079_diagnostics_incidents |
| first_seen_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |
| last_seen_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |
| first_version | text | да | — | — | 0079_diagnostics_incidents |
| last_version | text | да | — | — | 0079_diagnostics_incidents |
| resolved_at | timestamptz | да | — | — | 0079_diagnostics_incidents |
| resolved_version | text | да | — | — | 0079_diagnostics_incidents |
| fix_commit | text | да | — | — | 0079_diagnostics_incidents |
| ignore_reason | text | да | — | — | 0079_diagnostics_incidents |
| ignore_actor_id | uuid | да | — | — | 0079_diagnostics_incidents |
| notified_at | timestamptz | да | — | — | 0079_diagnostics_incidents |
| created_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |
| updated_at | timestamptz | нет | now() | — | 0079_diagnostics_incidents |

**Индексы:** idx_app_incidents_status, idx_app_incidents_component

### ateliers  (создана: 0008_geo; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0008_geo |
| confectioner_geo_id | UUID | нет | — | → confectioner_geo.id cascade | 0008_geo |
| name | TEXT | нет | — | — | 0008_geo |
| description | TEXT | да | — | — | 0008_geo |
| lat | DECIMAL(10, 7) | да | — | — | 0008_geo |
| lng | DECIMAL(10, 7) | да | — | — | 0008_geo |
| address | TEXT | да | — | — | 0008_geo |
| services | TEXT[] | да | '{}' | — | 0008_geo |
| photos | TEXT[] | да | '{}' | — | 0008_geo |
| working_hours | JSONB | да | — | — | 0008_geo |
| capacity | INTEGER | да | 10 | — | 0008_geo |
| is_active | BOOLEAN | да | TRUE | — | 0008_geo |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |

**FK:**
- (confectioner_geo_id) → confectioner_geo(id) cascade [0008_geo]

**Триггеры:**
- ateliers_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0008_geo]

**Индексы:** idx_ateliers_geo, idx_ateliers_active

### audit_log  (создана: 0018_audit_log_table; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0018_audit_log_table |
| user_id | UUID | да | — | → auth.users.id set null | 0018_audit_log_table |
| action | TEXT | нет | — | — | 0018_audit_log_table |
| entity_type | TEXT | да | — | — | 0018_audit_log_table |
| entity_id | TEXT | да | — | — | 0018_audit_log_table |
| metadata | JSONB | да | '{}'::jsonb | — | 0018_audit_log_table |
| ip | INET | да | — | — | 0018_audit_log_table |
| user_agent | TEXT | да | — | — | 0018_audit_log_table |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0018_audit_log_table |

**FK:**
- (user_id) → auth.users(id) set null [0018_audit_log_table]

**Индексы:** idx_audit_log_user_id, idx_audit_log_action, idx_audit_log_entity, idx_audit_log_created_at

### audit_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| action | TEXT | нет | — | — | 0017_sync_missing_tables |
| entity | TEXT | да | — | — | 0017_sync_missing_tables |
| entityId | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| ip | TEXT | да | — | — | 0017_sync_missing_tables |
| userAgent | TEXT | да | — | — | 0017_sync_missing_tables |
| timestamp | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "audit_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### auth.users  (создана: 0001_init; RLS: НЕТ; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|

**Триггеры:**
- on_auth_user_created: AFTER INSERT INSERT → public.handle_new_user [0001_init]

### badges  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| code | TEXT | нет | — | — | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| icon | TEXT | да | — | — | 0010_extended_catalog |
| category | TEXT | да | — | — | 0010_extended_catalog |
| requirement | JSONB | да | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |

### banners  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| subtitle | TEXT | да | — | — | 0017_sync_missing_tables |
| image | TEXT | нет | — | — | 0017_sync_missing_tables |
| link | TEXT | да | — | — | 0017_sync_missing_tables |
| buttonText | TEXT | да | — | — | 0017_sync_missing_tables |
| position | TEXT | нет | 'hero' | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| startDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| endDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "banners_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### blacklist  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| scope | TEXT | нет | — | — | 0017_sync_missing_tables |
| value | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| reason | TEXT | нет | — | — | 0017_sync_missing_tables |
| reasonDetails | TEXT | нет | — | — | 0017_sync_missing_tables |
| blockedBy | TEXT | нет | — | — | 0017_sync_missing_tables |
| blockedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| isPermanent | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| CONSTRAINT | "blacklist_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### blogger_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| referralCode | TEXT | нет | — | — | 0017_sync_missing_tables |
| followersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| postsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| clicksCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| conversionsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalEarned | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| platform | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "blogger_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### builder_config  (создана: 0014_builder_config; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT PRIMARY KEY | да | — | — | 0014_builder_config |
| category | TEXT | нет | — | — | 0014_builder_config |
| key | TEXT | нет | — | — | 0014_builder_config |
| label | TEXT | нет | — | — | 0014_builder_config |
| description | TEXT | да | — | — | 0014_builder_config |
| icon | TEXT | да | — | — | 0014_builder_config |
| price_modifier | INTEGER | да | 0 | — | 0014_builder_config |
| sort_order | INTEGER | да | 0 | — | 0014_builder_config |
| is_active | BOOLEAN | да | true | — | 0014_builder_config |
| metadata | JSONB | да | '{}' | — | 0014_builder_config |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |

**Индексы:** idx_builder_config_category, idx_builder_config_active, idx_builder_config_sort

### builder_decor_shops  (создана: 0014_builder_config; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT PRIMARY KEY | да | gen_random_uuid()::TEXT | — | 0014_builder_config |
| name | TEXT | нет | — | — | 0014_builder_config |
| description | TEXT | да | — | — | 0014_builder_config |
| logo | TEXT | да | — | — | 0014_builder_config |
| website | TEXT | да | — | — | 0014_builder_config |
| city | TEXT | да | — | — | 0014_builder_config |
| delivery_cities | TEXT[] | да | '{}' | — | 0014_builder_config |
| avg_price_level | TEXT | да | 'medium' | — | 0014_builder_config |
| rating | NUMERIC | да | 0 | — | 0014_builder_config |
| reviews_count | INTEGER | да | 0 | — | 0014_builder_config |
| is_active | BOOLEAN | да | true | — | 0014_builder_config |
| is_verified | BOOLEAN | да | false | — | 0014_builder_config |
| categories | TEXT[] | да | '{}' | — | 0014_builder_config |
| metadata | JSONB | да | '{}' | — | 0014_builder_config |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |

**Индексы:** idx_decor_shops_city, idx_decor_shops_active

### builder_partner_offers  (создана: 0014_builder_config; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT PRIMARY KEY | да | gen_random_uuid()::TEXT | — | 0014_builder_config |
| partner_id | TEXT | нет | — | — | 0014_builder_config |
| partner_type | TEXT | нет | — | — | 0014_builder_config |
| partner_name | TEXT | нет | — | — | 0014_builder_config |
| partner_avatar | TEXT | да | — | — | 0014_builder_config |
| city | TEXT | да | — | — | 0014_builder_config |
| product_type | TEXT | да | — | — | 0014_builder_config |
| avg_price | INTEGER | да | — | — | 0014_builder_config |
| min_price | INTEGER | да | — | — | 0014_builder_config |
| max_price | INTEGER | да | — | — | 0014_builder_config |
| rating | NUMERIC | да | 0 | — | 0014_builder_config |
| reviews_count | INTEGER | да | 0 | — | 0014_builder_config |
| is_verified | BOOLEAN | да | false | — | 0014_builder_config |
| is_active | BOOLEAN | да | true | — | 0014_builder_config |
| specialties | TEXT[] | да | '{}' | — | 0014_builder_config |
| metadata | JSONB | да | '{}' | — | 0014_builder_config |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0014_builder_config |

**Индексы:** idx_partner_offers_city, idx_partner_offers_type, idx_partner_offers_active, idx_partner_offers_partner

### business_expenses  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| category | TEXT | нет | — | — | 0017_sync_missing_tables |
| amount | INTEGER | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| date | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| receiptUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "business_expenses_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### cake_builder_drafts  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| event_type | TEXT | да | — | — | 0004_cake_builder_chat |
| base | TEXT | да | — | — | 0004_cake_builder_chat |
| filling | TEXT | да | — | — | 0004_cake_builder_chat |
| coating | TEXT | да | — | — | 0004_cake_builder_chat |
| decorations | TEXT[] | да | '{}' | — | 0004_cake_builder_chat |
| dietary | TEXT[] | да | '{}' | — | 0004_cake_builder_chat |
| servings | INTEGER | да | 8 | — | 0004_cake_builder_chat |
| city | TEXT | да | — | — | 0004_cake_builder_chat |
| delivery_date | DATE | да | — | — | 0004_cake_builder_chat |
| delivery_type | TEXT | да | 'delivery' | — | 0004_cake_builder_chat |
| inscription | TEXT | да | — | — | 0004_cake_builder_chat |
| comment | TEXT | да | — | — | 0004_cake_builder_chat |
| step | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| is_submitted | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| product_type | TEXT, ADD COLUMN IF NOT EXISTS tiers INTEGER, ADD COLUMN IF  | нет | '{}'::jsonb | — | 0063_cake_project_spec |

**FK:**
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Триггеры:**
- cake_drafts_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0004_cake_builder_chat]

**Индексы:** idx_drafts_user, idx_drafts_updated

### cake_builder_options  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| category | TEXT | нет | — | — | 0004_cake_builder_chat |
| key | TEXT | нет | — | — | 0004_cake_builder_chat |
| name | TEXT | нет | — | — | 0004_cake_builder_chat |
| description | TEXT | да | — | — | 0004_cake_builder_chat |
| price_modifier | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| image_url | TEXT | да | — | — | 0004_cake_builder_chat |
| is_active | BOOLEAN | да | TRUE | — | 0004_cake_builder_chat |
| sort_order | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| metadata | JSONB | да | — | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| UNIQUE | (category, key) | да | — | — | 0004_cake_builder_chat |

**Триггеры:**
- cake_options_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0004_cake_builder_chat]

**Индексы:** idx_cake_options_category, idx_cake_options_active

### cake_subscriptions  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| customerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| schedule | TEXT | нет | 'monthly' | — | 0017_sync_missing_tables |
| discountPercent | INTEGER | нет | 15 | — | 0017_sync_missing_tables |
| servings | INTEGER | нет | 8 | — | 0017_sync_missing_tables |
| pricePerDelivery | INTEGER | нет | — | — | 0017_sync_missing_tables |
| deliveryAddress | TEXT | да | — | — | 0017_sync_missing_tables |
| deliveryCity | TEXT | да | — | — | 0017_sync_missing_tables |
| paymentMethod | TEXT | нет | 'card' | — | 0017_sync_missing_tables |
| yookassaPaymentId | TEXT | да | — | — | 0017_sync_missing_tables |
| nextDeliveryAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| lastDeliveryAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| cancelReason | TEXT | да | — | — | 0017_sync_missing_tables |
| deliveriesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalSpent | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "cake_subscriptions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### canned_responses  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| title | TEXT | нет | — | — | 0010_extended_catalog |
| body | TEXT | нет | — | — | 0010_extended_catalog |
| category | TEXT | да | — | — | 0010_extended_catalog |
| created_by | UUID | да | — | → auth.users.id set null | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (created_by) → auth.users(id) set null [0010_extended_catalog]

**Триггеры:**
- canned_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

### capacity_reservations  (создана: 0054_order_lifecycle_capacity; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0054_order_lifecycle_capacity |
| order_id | uuid | нет | — | → orders.id cascade | 0054_order_lifecycle_capacity |
| confectioner_id | uuid | нет | — | → auth.users.id cascade | 0054_order_lifecycle_capacity |
| reserved_date | date | нет | — | — | 0054_order_lifecycle_capacity |
| start_minute | integer | нет | — | — | 0054_order_lifecycle_capacity |
| end_minute | integer | нет | — | — | 0054_order_lifecycle_capacity |
| estimated_minutes | integer | нет | — | — | 0054_order_lifecycle_capacity |
| status | text | нет | 'reserved' | — | 0054_order_lifecycle_capacity |
| created_by | uuid | да | — | — | 0054_order_lifecycle_capacity |
| released_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| released_by | uuid | да | — | — | 0054_order_lifecycle_capacity |
| note | text | да | — | — | 0054_order_lifecycle_capacity |
| created_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| updated_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| CONSTRAINT | chk_capacity_reservation_span | да | — | — | 0054_order_lifecycle_capacity |

**FK:**
- (order_id) → orders(id) cascade [0054_order_lifecycle_capacity]
- (confectioner_id) → auth.users(id) cascade [0054_order_lifecycle_capacity]

**Индексы:** idx_capacity_reservations_conf_date, idx_capacity_reservations_order, uq_capacity_reservations_order_active

### cart_items  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| user_id | UUID | да | — | → auth.users.id cascade | 0002_marketplace |
| session_id | TEXT | да | — | — | 0002_marketplace |
| product_id | UUID | нет | — | → products.id cascade | 0002_marketplace |
| quantity | INTEGER | нет | 1 | — | 0002_marketplace |
| selected_attributes | JSONB | да | — | — | 0002_marketplace |
| notes | TEXT | да | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| CONSTRAINT | cart_owner_check | нет | — | — | 0002_marketplace |
| metadata | JSONB | да | — | — | 0062_cart_custom_items |
| custom_config | jsonb | да | — | — | 0062a_cart_sync_custom |
| client_ref | text | да | — | — | 0062a_cart_sync_custom |

**FK:**
- (user_id) → auth.users(id) cascade [0002_marketplace]
- (product_id) → products(id) cascade [0002_marketplace]

**Триггеры:**
- cart_items_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]

**Индексы:** idx_cart_user, idx_cart_session, idx_cart_product, uq_cart_user_client_ref, idx_cart_user_updated

### certification_agent_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| license | TEXT | да | — | — | 0017_sync_missing_tables |
| licenseExpiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| certificationsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "certification_agent_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### challenges  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| type | TEXT | да | — | — | 0010_extended_catalog |
| target_value | INTEGER | нет | — | — | 0010_extended_catalog |
| reward_type | TEXT | да | — | — | 0010_extended_catalog |
| reward_value | INTEGER | да | — | — | 0010_extended_catalog |
| starts_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| ends_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |

### channel_comments  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| postId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| text | TEXT | нет | — | — | 0017_sync_missing_tables |
| isDeleted | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "channel_comments_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### channel_followers  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "channel_followers_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### channel_likes  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| postId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "channel_likes_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### channel_posts  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| content | TEXT | нет | — | — | 0017_sync_missing_tables |
| images | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| likesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| commentsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isPinned | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| isPublished | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| publishedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "channel_posts_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| moderation_status | TEXT | да | 'approved' | — | 0017b_channel_moderation |
| moderated_by | TEXT | да | — | — | 0017b_channel_moderation |
| moderated_at | TIMESTAMPTZ | да | — | — | 0017b_channel_moderation |
| rejection_reason | TEXT | да | — | — | 0017b_channel_moderation |
| telegram_message_id | BIGINT | да | — | — | 0017b_channel_moderation |
| telegram_posted_at | TIMESTAMPTZ | да | — | — | 0017b_channel_moderation |
| telegram_post_error | TEXT | да | — | — | 0017b_channel_moderation |

**Индексы:** idx_channel_posts_moderation

### channel_stories  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| image | TEXT | нет | — | — | 0017_sync_missing_tables |
| video | TEXT | да | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | 'image' | — | 0017_sync_missing_tables |
| caption | TEXT | да | — | — | 0017_sync_missing_tables |
| duration | INTEGER | нет | 5 | — | 0017_sync_missing_tables |
| productId | TEXT | да | — | — | 0017_sync_missing_tables |
| promotionId | TEXT | да | — | — | 0017_sync_missing_tables |
| viewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| likesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| repliesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| viewedBy | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "channel_stories_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### chat_channel_members  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| channel_id | UUID | нет | — | → chat_channels.id cascade | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| role | TEXT | да | 'member' | — | 0004_cake_builder_chat |
| muted | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| last_read_message_id | UUID | да | — | — | 0004_cake_builder_chat |
| last_read_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| joined_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| left_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| UNIQUE | (channel_id, user_id) | да | — | — | 0004_cake_builder_chat |

**FK:**
- (channel_id) → chat_channels(id) cascade [0004_cake_builder_chat]
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Индексы:** idx_channel_members_channel, idx_channel_members_user

### chat_channels  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| type | TEXT | нет | 'direct' | — | 0004_cake_builder_chat |
| name | TEXT | да | — | — | 0004_cake_builder_chat |
| negotiation_id | UUID | да | — | → negotiations.id cascade | 0004_cake_builder_chat |
| support_ticket_id | UUID | да | — | — | 0004_cake_builder_chat |
| last_message_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| last_message_text | TEXT | да | — | — | 0004_cake_builder_chat |
| messages_count | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| deleted_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| order_id | uuid | да | — | — | 0040_local_runtime |

**FK:**
- (negotiation_id) → negotiations(id) cascade [0004_cake_builder_chat]

**Триггеры:**
- chat_channels_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0004_cake_builder_chat]

**Индексы:** idx_channels_type, idx_channels_negotiation, idx_channels_last_message, idx_channels_type_last_message, idx_channels_support_ticket, uq_chat_channels_order_id

### chat_escalations  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| chat_room_id | UUID | нет | — | — | 0019_missing_runtime_tables |
| user_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| reason | TEXT | да | — | — | 0019_missing_runtime_tables |
| priority | TEXT | нет | 'normal' | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'pending' | — | 0019_missing_runtime_tables |
| assigned_to | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| assigned_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| resolved_by | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| resolved_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| resolution | TEXT | да | — | — | 0019_missing_runtime_tables |
| messages_count | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| wait_time_sec | INTEGER | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (user_id) → auth.users(id) set null [0019_missing_runtime_tables]
- (assigned_to) → auth.users(id) set null [0019_missing_runtime_tables]
- (resolved_by) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_chat_escalations_status, idx_chat_escalations_priority, idx_chat_escalations_assigned_to, idx_chat_escalations_chat_room_id, idx_chat_escalations_created_at

### chat_message_reactions  (создана: 0009_cms_payments_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0009_cms_payments_extended |
| message_id | UUID | нет | — | → chat_messages.id cascade | 0009_cms_payments_extended |
| user_id | UUID | нет | — | → auth.users.id cascade | 0009_cms_payments_extended |
| emoji | TEXT | нет | — | — | 0009_cms_payments_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |
| UNIQUE | (message_id, user_id, emoji) | да | — | — | 0009_cms_payments_extended |

**FK:**
- (message_id) → chat_messages(id) cascade [0009_cms_payments_extended]
- (user_id) → auth.users(id) cascade [0009_cms_payments_extended]

**Индексы:** idx_chat_reactions_message

### chat_message_reads  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| message_id | UUID | нет | — | → chat_messages.id cascade | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| read_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| UNIQUE | (message_id, user_id) | да | — | — | 0004_cake_builder_chat |

**FK:**
- (message_id) → chat_messages(id) cascade [0004_cake_builder_chat]
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Индексы:** idx_message_reads_message, idx_message_reads_user

### chat_messages  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| channel_id | UUID | нет | — | → chat_channels.id cascade | 0004_cake_builder_chat |
| sender_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| text | TEXT | да | — | — | 0004_cake_builder_chat |
| attachments | JSONB | да | — | — | 0004_cake_builder_chat |
| reply_to_id | UUID | да | — | → chat_messages.id set null | 0004_cake_builder_chat |
| is_edited | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| edited_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| is_deleted | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| deleted_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| is_system | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| system_event | TEXT | да | — | — | 0004_cake_builder_chat |
| metadata | JSONB | да | — | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| room_id | text | да | — | — | 0040_local_runtime |
| is_bot | boolean | да | false | — | 0040_local_runtime |
| bot_kind | text | да | — | — | 0040_local_runtime |
| quick_replies | jsonb | да | — | — | 0040_local_runtime |
| idempotency_key | text | да | — | — | 0040_local_runtime |

**FK:**
- (channel_id) → chat_channels(id) cascade [0004_cake_builder_chat]
- (sender_id) → auth.users(id) cascade [0004_cake_builder_chat]
- (reply_to_id) → chat_messages(id) set null [0004_cake_builder_chat]

**Триггеры:**
- chat_messages_update_channel: AFTER INSERT INSERT → public.update_channel_last_message [0004_cake_builder_chat]

**Индексы:** idx_chat_messages_channel, idx_chat_messages_sender, idx_chat_messages_created, idx_chat_messages_id_created, uq_chat_messages_idem, idx_chat_messages_reply_to

### chat_notification_settings  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| roomId | TEXT | да | — | — | 0017_sync_missing_tables |
| pushEnabled | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| emailEnabled | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| inAppEnabled | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| muteUntil | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "chat_notification_settings_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### chat_rooms  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | 'direct' | — | 0017_sync_missing_tables |
| name | TEXT | нет | — | — | 0017_sync_missing_tables |
| avatar | TEXT | да | — | — | 0017_sync_missing_tables |
| participants | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| lastMessage | TEXT | да | — | — | 0017_sync_missing_tables |
| lastMessageAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| orderId | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "chat_rooms_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| last_message | text | да | — | — | 0040_local_runtime |
| last_message_at | timestamptz | да | — | — | 0040_local_runtime |
| order_id | uuid | да | — | — | 0040_local_runtime |

### chat_typing  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| channel_id | UUID | нет | — | → chat_channels.id cascade | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| expires_at | TIMESTAMPTZ | да | NOW() + INTERVAL '3 seconds' | — | 0004_cake_builder_chat |

**FK:**
- (channel_id) → chat_channels(id) cascade [0004_cake_builder_chat]
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Индексы:** idx_typing_channel, idx_typing_user, idx_typing_expires

### cities  (создана: 0090_cities; RLS: включён; политик: 1; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | text PRIMARY KEY | да | — | — | 0090_cities |
| name | text | нет | — | — | 0090_cities |
| slug | text | нет | — | — | 0090_cities |
| region | text | да | — | — | 0090_cities |
| latitude | double precision | да | — | — | 0090_cities |
| longitude | double precision | да | — | — | 0090_cities |
| isMajor | boolean | нет | false | — | 0090_cities |
| isActive | boolean | нет | true | — | 0090_cities |
| sortOrder | integer | нет | 0 | — | 0090_cities |
| createdAt | timestamptz | нет | now() | — | 0090_cities |

**Индексы:** idx_cities_name, idx_cities_is_major, idx_cities_sort

**RLS-политики:** cities_public_read

### cms_audit  (создана: 0082_cms_versions_audit; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0082_cms_versions_audit |
| entity_type | text | да | — | — | 0082_cms_versions_audit |
| entity_id | text | да | — | — | 0082_cms_versions_audit |
| action | text | нет | — | — | 0082_cms_versions_audit |
| actor_id | uuid | да | — | — | 0082_cms_versions_audit |
| details | jsonb | да | — | — | 0082_cms_versions_audit |
| created_at | timestamptz | нет | now() | — | 0082_cms_versions_audit |

**Индексы:** idx_cms_audit_entity, idx_cms_audit_action

### cms_banners  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| title | TEXT | нет | — | — | 0005_crm_cms |
| image_url | TEXT | да | — | — | 0005_crm_cms |
| link_url | TEXT | да | — | — | 0005_crm_cms |
| position | TEXT | нет | 'home_hero' | — | 0005_crm_cms |
| text | TEXT | да | — | — | 0005_crm_cms |
| cta_text | TEXT | да | — | — | 0005_crm_cms |
| starts_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| ends_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| target_audience | TEXT[] | да | — | — | 0005_crm_cms |
| is_active | BOOLEAN | да | TRUE | — | 0005_crm_cms |
| sort_order | INTEGER | да | 0 | — | 0005_crm_cms |
| impressions_count | INTEGER | да | 0 | — | 0005_crm_cms |
| clicks_count | INTEGER | да | 0 | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**Триггеры:**
- cms_banners_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_banners_position, idx_banners_active, idx_banners_dates

### cms_blocks  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| pageId | TEXT | да | — | — | 0017_sync_missing_tables |
| section | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | да | — | — | 0017_sync_missing_tables |
| subtitle | TEXT | да | — | — | 0017_sync_missing_tables |
| content | TEXT | да | — | — | 0017_sync_missing_tables |
| image | TEXT | да | — | — | 0017_sync_missing_tables |
| link | TEXT | да | — | — | 0017_sync_missing_tables |
| linkText | TEXT | да | — | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| updatedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "cms_blocks_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### cms_media  (создана: 0009_cms_payments_extended; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0009_cms_payments_extended |
| name | TEXT | нет | — | — | 0009_cms_payments_extended |
| url | TEXT | нет | — | — | 0009_cms_payments_extended |
| type | TEXT | нет | — | — | 0009_cms_payments_extended |
| size_bytes | BIGINT | да | — | — | 0009_cms_payments_extended |
| mime_type | TEXT | да | — | — | 0009_cms_payments_extended |
| alt_text | TEXT | да | — | — | 0009_cms_payments_extended |
| width | INTEGER | да | — | — | 0009_cms_payments_extended |
| height | INTEGER | да | — | — | 0009_cms_payments_extended |
| uploaded_by | UUID | да | — | → auth.users.id set null | 0009_cms_payments_extended |
| is_public | BOOLEAN | да | TRUE | — | 0009_cms_payments_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |

**FK:**
- (uploaded_by) → auth.users(id) set null [0009_cms_payments_extended]

**Триггеры:**
- cms_media_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0009_cms_payments_extended]

**Индексы:** idx_cms_media_type, idx_cms_media_uploaded_by

### cms_nav_menu  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| location | TEXT | нет | 'header' | — | 0005_crm_cms |
| label | TEXT | нет | — | — | 0005_crm_cms |
| url | TEXT | нет | — | — | 0005_crm_cms |
| icon | TEXT | да | — | — | 0005_crm_cms |
| parent_id | UUID | да | — | → cms_nav_menu.id cascade | 0005_crm_cms |
| sort_order | INTEGER | да | 0 | — | 0005_crm_cms |
| is_active | BOOLEAN | да | TRUE | — | 0005_crm_cms |
| show_for_roles | TEXT[] | да | — | — | 0005_crm_cms |
| show_for_authenticated | BOOLEAN | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (parent_id) → cms_nav_menu(id) cascade [0005_crm_cms]

**Триггеры:**
- cms_nav_menu_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_nav_location, idx_nav_active, idx_nav_parent

### cms_page_history  (создана: 0009_cms_payments_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0009_cms_payments_extended |
| page_id | UUID | нет | — | → cms_pages.id cascade | 0009_cms_payments_extended |
| content | TEXT | нет | — | — | 0009_cms_payments_extended |
| version | INTEGER | нет | — | — | 0009_cms_payments_extended |
| changed_by | UUID | да | — | → auth.users.id set null | 0009_cms_payments_extended |
| change_comment | TEXT | да | — | — | 0009_cms_payments_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |

**FK:**
- (page_id) → cms_pages(id) cascade [0009_cms_payments_extended]
- (changed_by) → auth.users(id) set null [0009_cms_payments_extended]

**Индексы:** idx_cms_page_history_page

### cms_pages  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| slug | TEXT | нет | — | — | 0005_crm_cms |
| title | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| content | TEXT | нет | — | — | 0005_crm_cms |
| seo_title | TEXT | да | — | — | 0005_crm_cms |
| seo_description | TEXT | да | — | — | 0005_crm_cms |
| seo_keywords | TEXT[] | да | — | — | 0005_crm_cms |
| status | TEXT | нет | 'draft' | — | 0005_crm_cms |
| is_in_menu | BOOLEAN | да | FALSE | — | 0005_crm_cms |
| menu_order | INTEGER | да | 0 | — | 0005_crm_cms |
| parent_id | UUID | да | — | → cms_pages.id cascade | 0005_crm_cms |
| published_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| deleted_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |

**FK:**
- (parent_id) → cms_pages(id) cascade [0005_crm_cms]

**Триггеры:**
- cms_pages_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_cms_pages_slug, idx_cms_pages_status, idx_cms_pages_parent

### cms_section_blocks  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| sectionId | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| content | TEXT | да | — | — | 0017_sync_missing_tables |
| order | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "cms_section_blocks_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### cms_sections  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| slug | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| visible | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "cms_sections_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### cms_site_settings  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| key | TEXT PRIMARY KEY | да | — | — | 0005_crm_cms |
| value | TEXT | нет | — | — | 0005_crm_cms |
| value_type | TEXT | да | 'string' | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| category | TEXT | да | 'general' | — | 0005_crm_cms |
| is_public | BOOLEAN | да | TRUE | — | 0005_crm_cms |
| updated_by | UUID | да | — | → auth.users.id | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (updated_by) → auth.users(id)  [0005_crm_cms]

**Триггеры:**
- cms_settings_updated_by: BEFORE UPDATE UPDATE → public.update_settings_updated_by [0005_crm_cms]

**Индексы:** idx_settings_category, idx_settings_public

### cms_versions  (создана: 0082_cms_versions_audit; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0082_cms_versions_audit |
| entity_type | text | нет | 'site_settings' | — | 0082_cms_versions_audit |
| entity_id | text | нет | 'global' | — | 0082_cms_versions_audit |
| version | integer | нет | — | — | 0082_cms_versions_audit |
| data | jsonb | нет | — | — | 0082_cms_versions_audit |
| status | text | нет | 'draft' | — | 0082_cms_versions_audit |
| comment | text | да | — | — | 0082_cms_versions_audit |
| created_by | uuid | да | — | — | 0082_cms_versions_audit |
| created_at | timestamptz | нет | now() | — | 0082_cms_versions_audit |

**Индексы:** idx_cms_versions_one_published, idx_cms_versions_entity

### coatings  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| type | TEXT | нет | 'cream' | — | 0010_extended_catalog |
| price_modifier | INTEGER | да | 0 | — | 0010_extended_catalog |
| color_code | TEXT | да | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| sort_order | INTEGER | да | 0 | — | 0010_extended_catalog |

### confectioner_ateliers  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| about | TEXT | да | — | — | 0017_sync_missing_tables |
| workshopPhotos | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| presentationVideo | TEXT | да | — | — | 0017_sync_missing_tables |
| equipment | JSONB | да | — | — | 0017_sync_missing_tables |
| experienceYears | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| education | JSONB | да | — | — | 0017_sync_missing_tables |
| certificates | JSONB | да | — | — | 0017_sync_missing_tables |
| awards | JSONB | да | — | — | 0017_sync_missing_tables |
| workingHours | JSONB | да | — | — | 0017_sync_missing_tables |
| teamSize | INTEGER | нет | 1 | — | 0017_sync_missing_tables |
| techniques | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| deliveryCities | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| serviceRadiusKm | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| socialLinks | JSONB | да | — | — | 0017_sync_missing_tables |
| totalStudents | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalLessons | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "confectioner_ateliers_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### confectioner_capabilities  (создана: 0022_confectioner_capabilities; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0022_confectioner_capabilities |
| confectioner_id | TEXT | нет | — | — | 0022_confectioner_capabilities |
| product_types | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| bases | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| filling_ids | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| coatings | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| shapes | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| max_tiers | INTEGER | нет | 1 | — | 0022_confectioner_capabilities |
| decorations | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| dietary | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| additional_skills | TEXT[] | нет | '{}' | — | 0022_confectioner_capabilities |
| self_pickup | BOOLEAN | да | true | — | 0022_confectioner_capabilities |
| self_delivery | BOOLEAN | да | false | — | 0022_confectioner_capabilities |
| courier_delivery | BOOLEAN | да | true | — | 0022_confectioner_capabilities |
| russia_delivery | BOOLEAN | да | false | — | 0022_confectioner_capabilities |
| min_order_amount | INTEGER | да | 0 | — | 0022_confectioner_capabilities |
| min_prep_days | INTEGER | да | 2 | — | 0022_confectioner_capabilities |
| max_prep_days | INTEGER | да | 7 | — | 0022_confectioner_capabilities |
| is_active | BOOLEAN | да | TRUE | — | 0022_confectioner_capabilities |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0022_confectioner_capabilities |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0022_confectioner_capabilities |

**FK:**
- (confectioner_id) → confectioners(id) cascade [0022_confectioner_capabilities]

**Индексы:** idx_cap_confectioner, idx_cap_product_types, idx_cap_bases, idx_cap_filling_ids, idx_cap_coatings, idx_cap_shapes, idx_cap_dietary, idx_cap_decorations, idx_cap_max_tiers, idx_cap_active, idx_cap_confectioner_active

### confectioner_capacity  (создана: 0054_order_lifecycle_capacity; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| user_id | uuid PRIMARY KEY | да | — | → auth.users.id cascade | 0054_order_lifecycle_capacity |
| workday_start_minute | integer | да | — | — | 0054_order_lifecycle_capacity |
| workday_end_minute | integer | да | — | — | 0054_order_lifecycle_capacity |
| daily_capacity_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| packaging_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| quality_check_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| handoff_buffer_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| delivery_buffer_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| is_active | boolean | нет | true | — | 0054_order_lifecycle_capacity |
| created_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| updated_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |

**FK:**
- (user_id) → auth.users(id) cascade [0054_order_lifecycle_capacity]

### confectioner_geo  (создана: 0008_geo; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0008_geo |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0008_geo |
| lat | DECIMAL(10, 7) | да | — | — | 0008_geo |
| lng | DECIMAL(10, 7) | да | — | — | 0008_geo |
| address | TEXT | да | — | — | 0008_geo |
| city | TEXT | да | — | — | 0008_geo |
| delivery_radius_km | INTEGER | да | 10 | — | 0008_geo |
| working_hours | JSONB | да | — | — | 0008_geo |
| tasting_available | BOOLEAN | да | FALSE | — | 0008_geo |
| tasting_price | INTEGER | да | 0 | — | 0008_geo |
| has_atelier | BOOLEAN | да | FALSE | — | 0008_geo |
| is_active | BOOLEAN | да | TRUE | — | 0008_geo |
| is_verified | BOOLEAN | да | FALSE | — | 0008_geo |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |

**FK:**
- (confectioner_id) → auth.users(id) cascade [0008_geo]

**Триггеры:**
- confectioner_geo_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0008_geo]

**Индексы:** idx_confectioner_geo_lat_lng, idx_confectioner_geo_city

### confectioner_lessons  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | 'video_lesson' | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | нет | — | — | 0017_sync_missing_tables |
| videoUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| videoDuration | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| posterUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| presentationUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| chapters | JSONB | да | — | — | 0017_sync_missing_tables |
| materials | JSONB | да | — | — | 0017_sync_missing_tables |
| difficultyLevel | TEXT | нет | 'beginner' | — | 0017_sync_missing_tables |
| price | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| productId | TEXT | да | — | — | 0017_sync_missing_tables |
| viewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| likesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| enrolledCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| reviewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| tags | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'draft' | — | 0017_sync_missing_tables |
| rejectionReason | TEXT | да | — | — | 0017_sync_missing_tables |
| scheduledAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| maxParticipants | INTEGER | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "confectioner_lessons_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### confectioner_pricing  (создана: 0023_pricing_components; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0023_pricing_components |
| confectioner_id | TEXT | нет | — | → confectioners.id cascade | 0023_pricing_components |
| city | TEXT | нет | — | — | 0023_pricing_components |
| base_price_per_portion | INTEGER | нет | 180 | — | 0023_pricing_components |
| base_price_per_kg | INTEGER | нет | 1200 | — | 0023_pricing_components |
| min_order_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| packaging_basic_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| packaging_premium_price | INTEGER | нет | 30000 | — | 0023_pricing_components |
| packaging_gift_price | INTEGER | нет | 50000 | — | 0023_pricing_components |
| packaging_custom_price | INTEGER | нет | 100000 | — | 0023_pricing_components |
| print_wafer_price | INTEGER | нет | 20000 | — | 0023_pricing_components |
| print_chocolate_price | INTEGER | нет | 35000 | — | 0023_pricing_components |
| print_topper_price | INTEGER | нет | 15000 | — | 0023_pricing_components |
| print_photo_price | INTEGER | нет | 25000 | — | 0023_pricing_components |
| decor_sugar_flowers_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| decor_airbrush_price | INTEGER | нет | 50000 | — | 0023_pricing_components |
| decor_hand_painting_price | INTEGER | нет | 80000 | — | 0023_pricing_components |
| decor_3d_figures_price | INTEGER | нет | 150000 | — | 0023_pricing_components |
| decor_isomalt_price | INTEGER | нет | 40000 | — | 0023_pricing_components |
| decor_wafer_paper_price | INTEGER | нет | 30000 | — | 0023_pricing_components |
| storage_standard_hours | INTEGER | нет | 48 | — | 0023_pricing_components |
| storage_extended_price | INTEGER | нет | 5000 | — | 0023_pricing_components |
| storage_refrigerated_price | INTEGER | нет | 10000 | — | 0023_pricing_components |
| delivery_in_city_price | INTEGER | нет | 30000 | — | 0023_pricing_components |
| delivery_in_city_free_from | INTEGER | нет | 300000 | — | 0023_pricing_components |
| delivery_suburb_price | INTEGER | нет | 50000 | — | 0023_pricing_components |
| delivery_intercity_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| delivery_express_price | INTEGER | нет | 70000 | — | 0023_pricing_components |
| delivery_night_price | INTEGER | нет | 100000 | — | 0023_pricing_components |
| delivery_self_pickup_discount | INTEGER | нет | 0 | — | 0023_pricing_components |
| service_installation_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| service_tasting_price | INTEGER | нет | 20000 | — | 0023_pricing_components |
| service_urgency_surcharge | INTEGER | нет | 30 | — | 0023_pricing_components |
| service_urgency_min_days | INTEGER | нет | 2 | — | 0023_pricing_components |
| service_inscription_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| service_custom_design_price | INTEGER | нет | 50000 | — | 0023_pricing_components |
| accepts_discount_requests | BOOLEAN | нет | TRUE | — | 0023_pricing_components |
| max_discount_percent | INTEGER | нет | 10 | — | 0023_pricing_components |
| discount_min_order | INTEGER | нет | 500000 | — | 0023_pricing_components |
| is_active | BOOLEAN | нет | TRUE | — | 0023_pricing_components |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |

**FK:**
- (confectioner_id) → confectioners(id) cascade [0023_pricing_components]

**Индексы:** idx_pricing_confectioner, idx_pricing_city, idx_pricing_active, idx_pricing_confectioner_city

### confectioner_quotes  (создана: 0023_pricing_components; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0023_pricing_components |
| quote_request_id | UUID | нет | — | → quote_requests.id cascade | 0023_pricing_components |
| confectioner_id | TEXT | нет | — | → confectioners.id cascade | 0023_pricing_components |
| base_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| filling_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| coating_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| decoration_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| packaging_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| printing_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| storage_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| delivery_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| service_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| custom_design_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| subtotal | INTEGER | нет | 0 | — | 0023_pricing_components |
| discount_percent | INTEGER | нет | 0 | — | 0023_pricing_components |
| discount_amount | INTEGER | нет | 0 | — | 0023_pricing_components |
| total_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| prep_days | INTEGER | нет | 3 | — | 0023_pricing_components |
| available_date | TEXT | да | — | — | 0023_pricing_components |
| comment | TEXT | да | — | — | 0023_pricing_components |
| offered_packaging | TEXT | да | — | — | 0023_pricing_components |
| offered_delivery | TEXT | да | — | — | 0023_pricing_components |
| status | TEXT | нет | 'pending' | — | 0023_pricing_components |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |
| valid_until | TIMESTAMPTZ | да | — | — | 0085_offer_expiry |

**FK:**
- (quote_request_id) → quote_requests(id) cascade [0023_pricing_components]
- (confectioner_id) → confectioners(id) cascade [0023_pricing_components]

**Индексы:** idx_quotes_request, idx_quotes_confectioner, idx_quotes_status, idx_quotes_confectioner_status

### confectioner_transactions  (создана: 0017_sync_missing_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| amount | INTEGER | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| orderId | TEXT | да | — | — | 0017_sync_missing_tables |
| balanceAfter | INTEGER | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "confectioner_transactions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

**Индексы:** idx_conf_transactions_confectioner_created

### confectioners  (создана: 0017_sync_missing_tables; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| businessName | TEXT | нет | — | — | 0017_sync_missing_tables |
| slug | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | нет | — | — | 0017_sync_missing_tables |
| avatar | TEXT | нет | — | — | 0017_sync_missing_tables |
| cover | TEXT | да | — | — | 0017_sync_missing_tables |
| city | TEXT | нет | — | — | 0017_sync_missing_tables |
| location | JSONB | нет | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| reviewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| ordersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| verified | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| verificationStatus | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| verifiedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| verifiedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| rejectionReason | TEXT | да | — | — | 0017_sync_missing_tables |
| trustLevel | "TrustLevel" | нет | 'NEW' | — | 0017_sync_missing_tables |
| tariff | "Tariff" | нет | 'START' | — | 0017_sync_missing_tables |
| legalInfo | JSONB | нет | — | — | 0017_sync_missing_tables |
| taxMode | "TaxMode" | нет | 'NPD' | — | 0017_sync_missing_tables |
| specialization | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| portfolioImages | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| followersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| responseTime | TEXT | нет | '' | — | 0017_sync_missing_tables |
| joinedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| selfPickup | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| deliveryOptions | TEXT[] | да | ARRAY['own']::TEXT[] | — | 0017_sync_missing_tables |
| paymentSettings | JSONB | да | — | — | 0017_sync_missing_tables |
| ecoBadges | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| balance | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalEarnings | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| monthlyEarnings | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "confectioners_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| business_scale | TEXT | нет | 'home' | — | 0055_business_scale |

**Триггеры:**
- trg_confectioners_updated_at: BEFORE UPDATE UPDATE → public.set_confectioners_updated_at [0026_storage_buckets_and_confectioners_rls]

**Индексы:** idx_confectioners_verified_rating, idx_confectioners_city_verified, idx_confectioners_slug_verified

### configs  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| key | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| value | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| description | TEXT | да | — | — | 0011_rbac_franchise_escrow |
| category | TEXT | да | 'general' | — | 0011_rbac_franchise_escrow |
| is_public | BOOLEAN | да | TRUE | — | 0011_rbac_franchise_escrow |
| updated_by | UUID | да | — | → auth.users.id set null | 0011_rbac_franchise_escrow |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

**FK:**
- (updated_by) → auth.users(id) set null [0011_rbac_franchise_escrow]

**Триггеры:**
- configs_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0011_rbac_franchise_escrow]

### constructor_drafts  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| data | JSONB | нет | — | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "constructor_drafts_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### content_reports  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| reporter_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| content_type | TEXT | нет | — | — | 0005_crm_cms |
| content_id | UUID | нет | — | — | 0005_crm_cms |
| reason | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| status | TEXT | нет | 'pending' | — | 0005_crm_cms |
| resolved_by | UUID | да | — | → auth.users.id | 0005_crm_cms |
| resolved_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| resolution_comment | TEXT | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (reporter_id) → auth.users(id) cascade [0005_crm_cms]
- (resolved_by) → auth.users(id)  [0005_crm_cms]

**Триггеры:**
- content_reports_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_reports_status, idx_reports_content

### conversation_memories  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| customerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| chatRoomId | TEXT | да | — | — | 0017_sync_missing_tables |
| orderId | TEXT | да | — | — | 0017_sync_missing_tables |
| memoryType | TEXT | нет | — | — | 0017_sync_missing_tables |
| content | TEXT | нет | — | — | 0017_sync_missing_tables |
| confidence | DOUBLE PRECISION | нет | 0.5 | — | 0017_sync_missing_tables |
| sourceMessageId | TEXT | да | — | — | 0017_sync_missing_tables |
| sourceText | TEXT | да | — | — | 0017_sync_missing_tables |
| confirmed | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| isGlobal | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "conversation_memories_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### copywriter_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| skills | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| articlesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "copywriter_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### corporate_client_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| companyName | TEXT | нет | — | — | 0017_sync_missing_tables |
| inn | TEXT | да | — | — | 0017_sync_missing_tables |
| budget | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| contractStart | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| contractEnd | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| managerName | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "corporate_client_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### courier_locations  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| courierId | TEXT | нет | — | — | 0017_sync_missing_tables |
| lat | DOUBLE PRECISION | нет | — | — | 0017_sync_missing_tables |
| lng | DOUBLE PRECISION | нет | — | — | 0017_sync_missing_tables |
| heading | DOUBLE PRECISION | да | — | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "courier_locations_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### courier_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| transport | TEXT | нет | 'bike' | — | 0017_sync_missing_tables |
| availability | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| region | TEXT | да | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| deliveriesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "courier_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### customer_interactions  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| user_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| type | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| related_id | UUID | да | — | — | 0005_crm_cms |
| related_type | TEXT | да | — | — | 0005_crm_cms |
| initiated_by | UUID | да | — | → auth.users.id | 0005_crm_cms |
| metadata | JSONB | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (user_id) → auth.users(id) cascade [0005_crm_cms]
- (initiated_by) → auth.users(id)  [0005_crm_cms]

**Индексы:** idx_interactions_user, idx_interactions_created

### customer_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| loyaltyLevel | TEXT | нет | 'BRONZE' | — | 0017_sync_missing_tables |
| bonusBalance | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| preferences | JSONB | да | — | — | 0017_sync_missing_tables |
| totalOrders | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalSpent | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "customer_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### decor_items  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| type | TEXT | нет | 'edible' | — | 0010_extended_catalog |
| price_modifier | INTEGER | да | 0 | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| sort_order | INTEGER | да | 0 | — | 0010_extended_catalog |

### decor_products  (создана: 0040_local_runtime; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0040_local_runtime |
| shop_id | uuid | да | — | — | 0040_local_runtime |
| title | text | нет | — | — | 0040_local_runtime |
| description | text | да | — | — | 0040_local_runtime |
| price | numeric | нет | 0 | — | 0040_local_runtime |
| images | jsonb | да | '[]'::jsonb | — | 0040_local_runtime |
| category | text | да | — | — | 0040_local_runtime |
| in_stock | boolean | да | true | — | 0040_local_runtime |
| is_active | boolean | да | true | — | 0040_local_runtime |
| created_at | timestamptz | да | now() | — | 0040_local_runtime |
| updated_at | timestamptz | да | now() | — | 0040_local_runtime |

### deliveries  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| order_id | UUID | нет | — | → orders.id cascade | 0002_marketplace |
| courier_id | UUID | да | — | → auth.users.id set null | 0002_marketplace |
| status | TEXT | да | 'assigned' | — | 0002_marketplace |
| address | TEXT | нет | — | — | 0002_marketplace |
| lat | DECIMAL(10, 7) | да | — | — | 0002_marketplace |
| lng | DECIMAL(10, 7) | да | — | — | 0002_marketplace |
| pickup_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| delivered_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| estimated_time | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| cost | INTEGER | нет | 0 | — | 0002_marketplace |
| courier_earnings | INTEGER | да | 0 | — | 0002_marketplace |
| notes | TEXT | да | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |

**FK:**
- (order_id) → orders(id) cascade [0002_marketplace]
- (courier_id) → auth.users(id) set null [0002_marketplace]

**Триггеры:**
- deliveries_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]

**Индексы:** idx_deliveries_order, idx_deliveries_courier, idx_deliveries_status

### delivery_tracking  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| delivery_id | UUID | да | — | → deliveries.id cascade | 0006_products_extended |
| order_id | UUID | нет | — | → orders.id cascade | 0006_products_extended |
| courier_id | UUID | да | — | → auth.users.id set null | 0006_products_extended |
| lat | DECIMAL(10, 7) | нет | — | — | 0006_products_extended |
| lng | DECIMAL(10, 7) | нет | — | — | 0006_products_extended |
| heading | DECIMAL(5, 2) | да | — | — | 0006_products_extended |
| speed | DECIMAL(5, 2) | да | — | — | 0006_products_extended |
| status | TEXT | да | — | — | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |

**FK:**
- (delivery_id) → deliveries(id) cascade [0006_products_extended]
- (order_id) → orders(id) cascade [0006_products_extended]
- (courier_id) → auth.users(id) set null [0006_products_extended]

**Индексы:** idx_delivery_tracking_delivery, idx_delivery_tracking_order, idx_delivery_tracking_created

### delivery_zones  (создана: 0008_geo; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0008_geo |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0008_geo |
| name | TEXT | нет | — | — | 0008_geo |
| cities | TEXT[] | да | '{}' | — | 0008_geo |
| delivery_price | INTEGER | да | 0 | — | 0008_geo |
| min_order_amount | INTEGER | да | 0 | — | 0008_geo |
| estimated_hours | INTEGER | да | 24 | — | 0008_geo |
| is_active | BOOLEAN | да | TRUE | — | 0008_geo |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |

**FK:**
- (confectioner_id) → auth.users(id) cascade [0008_geo]

**Индексы:** idx_delivery_zones_confectioner, idx_delivery_zones_active

### design_settings  (создана: 0009_cms_payments_extended; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0009_cms_payments_extended |
| theme | TEXT | да | 'default' | — | 0009_cms_payments_extended |
| primary_color | TEXT | да | '#8B2942' | — | 0009_cms_payments_extended |
| accent_color | TEXT | да | '#D97706' | — | 0009_cms_payments_extended |
| background_color | TEXT | да | '#FFFFFF' | — | 0009_cms_payments_extended |
| text_color | TEXT | да | '#1F2937' | — | 0009_cms_payments_extended |
| font_heading | TEXT | да | 'Brokgauz_amp_Efron-Italic' | — | 0009_cms_payments_extended |
| font_body | TEXT | да | 'Geist' | — | 0009_cms_payments_extended |
| layout_style | TEXT | да | 'classic' | — | 0009_cms_payments_extended |
| max_width | INTEGER | да | 1280 | — | 0009_cms_payments_extended |
| animations_enabled | BOOLEAN | да | TRUE | — | 0009_cms_payments_extended |
| custom_css | TEXT | да | — | — | 0009_cms_payments_extended |
| custom_js | TEXT | да | — | — | 0009_cms_payments_extended |
| updated_by | UUID | да | — | → auth.users.id set null | 0009_cms_payments_extended |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |

**FK:**
- (updated_by) → auth.users(id) set null [0009_cms_payments_extended]

**Триггеры:**
- design_settings_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0009_cms_payments_extended]

### direct_payments  (создана: 0093_direct_payments; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0093_direct_payments |
| order_id | UUID | нет | — | → orders.id cascade | 0093_direct_payments |
| confectioner_user_id | UUID | нет | — | — | 0093_direct_payments |
| amount | NUMERIC(12,2) | нет | — | — | 0093_direct_payments |
| method | TEXT | нет | 'bank_transfer' | — | 0093_direct_payments |
| status | TEXT | нет | 'awaiting_payment' | — | 0093_direct_payments |
| destination_snapshot | JSONB | нет | '{}'::jsonb | — | 0093_direct_payments |
| payment_purpose | TEXT | нет | — | — | 0093_direct_payments |
| buyer_note | TEXT | да | — | — | 0093_direct_payments |
| dispute_reason | TEXT | да | — | — | 0093_direct_payments |
| resolution_note | TEXT | да | — | — | 0093_direct_payments |
| confirmed_at | TIMESTAMPTZ | да | — | — | 0093_direct_payments |
| confirmed_by | UUID | да | — | — | 0093_direct_payments |
| resolved_at | TIMESTAMPTZ | да | — | — | 0093_direct_payments |
| created_at | TIMESTAMPTZ | нет | now() | — | 0093_direct_payments |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0093_direct_payments |
| CONSTRAINT | direct_payments_order_unique  (order_id) | да | — | — | 0093_direct_payments |

**FK:**
- (order_id) → orders(id) cascade [0093_direct_payments]

**Индексы:** idx_direct_payments_confectioner, idx_direct_payments_order

### domain_events  (создана: 0053_ops_center; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0053_ops_center |
| type | text | нет | — | — | 0053_ops_center |
| entity_type | text | да | — | — | 0053_ops_center |
| entity_id | text | да | — | — | 0053_ops_center |
| actor_id | uuid | да | — | — | 0053_ops_center |
| payload | jsonb | нет | '{}'::jsonb | — | 0053_ops_center |
| source | text | нет | 'app' | — | 0053_ops_center |
| occurred_at | timestamptz | нет | now() | — | 0053_ops_center |
| dedup_key | text | да | — | — | 0060_p11_hardening_integrity |

**Индексы:** idx_domain_events_type, idx_domain_events_entity, uq_domain_events_dedup

### email_messages  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| direction | TEXT | нет | — | — | 0019_missing_runtime_tables |
| from_address | TEXT | нет | — | — | 0019_missing_runtime_tables |
| from_name | TEXT | да | — | — | 0019_missing_runtime_tables |
| to_address | TEXT | нет | — | — | 0019_missing_runtime_tables |
| to_name | TEXT | да | — | — | 0019_missing_runtime_tables |
| subject | TEXT | да | — | — | 0019_missing_runtime_tables |
| text_body | TEXT | да | — | — | 0019_missing_runtime_tables |
| html_body | TEXT | да | — | — | 0019_missing_runtime_tables |
| user_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| order_id | UUID | да | — | — | 0019_missing_runtime_tables |
| ticket_id | UUID | да | — | — | 0019_missing_runtime_tables |
| lead_id | UUID | да | — | — | 0019_missing_runtime_tables |
| template | TEXT | да | — | — | 0019_missing_runtime_tables |
| message_id | TEXT | да | — | — | 0019_missing_runtime_tables |
| in_reply_to | TEXT | да | — | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'pending' | — | 0019_missing_runtime_tables |
| sent_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| error_message | TEXT | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (user_id) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_email_messages_user_id, idx_email_messages_direction, idx_email_messages_status, idx_email_messages_order_id, idx_email_messages_ticket_id, idx_email_messages_created_at, idx_email_messages_message_id

### escrow_accounts  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| order_id | UUID | нет | — | → orders.id cascade | 0011_rbac_franchise_escrow |
| held_amount | INTEGER | нет | — | — | 0011_rbac_franchise_escrow |
| confectioner_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| platform_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| courier_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| partner_amount | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| commission_rate | DECIMAL(4,2) | да | 10.00 | — | 0011_rbac_franchise_escrow |
| status | TEXT | нет | 'held' | — | 0011_rbac_franchise_escrow |
| held_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| released_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| refunded_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| release_scheduled_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| metadata | JSONB | да | — | — | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

**FK:**
- (order_id) → orders(id) cascade [0011_rbac_franchise_escrow]

**Триггеры:**
- escrow_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0011_rbac_franchise_escrow]

**Индексы:** idx_escrow_order, idx_escrow_status

### event_organizer_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| agencyName | TEXT | нет | — | — | 0017_sync_missing_tables |
| inn | TEXT | да | — | — | 0017_sync_missing_tables |
| eventsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| specialties | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "event_organizer_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### favorite_confectioners  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| user_id | UUID | нет | — | → auth.users.id cascade | 0006_products_extended |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |
| UNIQUE | (user_id, confectioner_id) | да | — | — | 0006_products_extended |

**FK:**
- (user_id) → auth.users(id) cascade [0006_products_extended]
- (confectioner_id) → auth.users(id) cascade [0006_products_extended]

**Индексы:** idx_fav_confectioners_user

### fillings  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| base_sponge | TEXT | нет | 'classic' | — | 0010_extended_catalog |
| flavor_group | TEXT | нет | 'cream' | — | 0010_extended_catalog |
| dietary_tags | TEXT[] | да | '{}' | — | 0010_extended_catalog |
| price_multiplier | DECIMAL(3,2) | да | 1.0 | — | 0010_extended_catalog |
| is_seasonal | BOOLEAN | да | FALSE | — | 0010_extended_catalog |
| season_months | INT[] | да | '{}' | — | 0010_extended_catalog |
| color_code | TEXT | да | '#F5DEB3' | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| sort_order | INTEGER | да | 0 | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| category | text | да | — | — | 0043_additive_schema_alignment |
| consistency | text | да | — | — | 0043_additive_schema_alignment |
| allergens | text[] | да | '{}' | — | 0043_additive_schema_alignment |
| slice_image | text | да | — | — | 0043_additive_schema_alignment |
| slice_config | jsonb | да | '{}'::jsonb | — | 0043_additive_schema_alignment |

**Триггеры:**
- fillings_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_fillings_flavor_group, idx_fillings_active, idx_fillings_status, idx_fillings_usage_count, idx_fillings_created_by, idx_fillings_flavor_status, idx_fillings_status_usage, idx_fillings_category, uq_fillings_name

### financial_audit_log  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | да | — | → auth.users.id set null | 0010_extended_catalog |
| action | TEXT | нет | — | — | 0010_extended_catalog |
| entity_type | TEXT | да | — | — | 0010_extended_catalog |
| entity_id | UUID | да | — | — | 0010_extended_catalog |
| old_value | JSONB | да | — | — | 0010_extended_catalog |
| new_value | JSONB | да | — | — | 0010_extended_catalog |
| ip_address | TEXT | да | — | — | 0010_extended_catalog |
| user_agent | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) set null [0010_extended_catalog]

**Индексы:** idx_audit_log_user, idx_audit_log_created

### financial_audit_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| action | TEXT | нет | — | — | 0017_sync_missing_tables |
| entity | TEXT | да | — | — | 0017_sync_missing_tables |
| entityId | TEXT | да | — | — | 0017_sync_missing_tables |
| amount | INTEGER | да | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| ip | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "financial_audit_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### financial_ledger  (создана: 0063a_financial_ledger; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0063a_financial_ledger |
| created_at | timestamptz | нет | now() | — | 0063a_financial_ledger |
| entry_type | text | нет | — | — | 0063a_financial_ledger |
| amount | numeric | нет | — | — | 0063a_financial_ledger |
| currency | text | нет | 'RUB' | — | 0063a_financial_ledger |
| payment_id | uuid | да | — | → payments.id | 0063a_financial_ledger |
| order_id | uuid | да | — | — | 0063a_financial_ledger |
| refund_id | uuid | да | — | → refunds.id | 0063a_financial_ledger |
| actor_id | uuid | да | — | — | 0063a_financial_ledger |
| idempotency_key | text | да | — | — | 0063a_financial_ledger |
| metadata | jsonb | да | — | — | 0063a_financial_ledger |

**FK:**
- (payment_id) → payments(id)  [0063a_financial_ledger]
- (refund_id) → refunds(id)  [0063a_financial_ledger]

**Индексы:** uq_financial_ledger_idem_key, idx_financial_ledger_payment, idx_financial_ledger_order, idx_financial_ledger_refund, idx_financial_ledger_created

### food_service_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| venueName | TEXT | нет | — | — | 0017_sync_missing_tables |
| venueType | TEXT | нет | 'restaurant' | — | 0017_sync_missing_tables |
| seats | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| address | TEXT | да | — | — | 0017_sync_missing_tables |
| inn | TEXT | да | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "food_service_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### franchise_networks  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| franchiser_id | UUID | нет | — | → auth.users.id cascade | 0011_rbac_franchise_escrow |
| name | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| region | TEXT | да | — | — | 0011_rbac_franchise_escrow |
| description | TEXT | да | — | — | 0011_rbac_franchise_escrow |
| royalty_rate | DECIMAL(4,2) | да | 5.00 | — | 0011_rbac_franchise_escrow |
| monthly_fee | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| is_active | BOOLEAN | да | TRUE | — | 0011_rbac_franchise_escrow |
| contract_start | DATE | да | — | — | 0011_rbac_franchise_escrow |
| contract_end | DATE | да | — | — | 0011_rbac_franchise_escrow |
| total_confectioners | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| total_sales | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

**FK:**
- (franchiser_id) → auth.users(id) cascade [0011_rbac_franchise_escrow]

**Триггеры:**
- franchise_networks_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0011_rbac_franchise_escrow]

**Индексы:** idx_franchise_networks_franchiser

### franchise_points  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| network_id | UUID | нет | — | → franchise_networks.id cascade | 0011_rbac_franchise_escrow |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0011_rbac_franchise_escrow |
| status | TEXT | да | 'pending' | — | 0011_rbac_franchise_escrow |
| joined_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| left_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| UNIQUE | (network_id, confectioner_id) | да | — | — | 0011_rbac_franchise_escrow |

**FK:**
- (network_id) → franchise_networks(id) cascade [0011_rbac_franchise_escrow]
- (confectioner_id) → auth.users(id) cascade [0011_rbac_franchise_escrow]

**Индексы:** idx_franchise_points_network

### franchisee_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| region | TEXT | нет | — | — | 0017_sync_missing_tables |
| royaltyRate | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| startDate | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| endDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "franchisee_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### fraud_alerts  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| user_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| order_id | UUID | да | — | — | 0019_missing_runtime_tables |
| alert_type | TEXT | нет | — | — | 0019_missing_runtime_tables |
| severity | TEXT | нет | 'medium' | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'open' | — | 0019_missing_runtime_tables |
| trigger_rule | TEXT | да | — | — | 0019_missing_runtime_tables |
| trigger_data | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| risk_score | INTEGER | да | 0 | — | 0019_missing_runtime_tables |
| ip_address | INET | да | — | — | 0019_missing_runtime_tables |
| user_agent | TEXT | да | — | — | 0019_missing_runtime_tables |
| description | TEXT | да | — | — | 0019_missing_runtime_tables |
| reviewed_by | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| reviewed_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| review_notes | TEXT | да | — | — | 0019_missing_runtime_tables |
| resolution | TEXT | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (user_id) → auth.users(id) set null [0019_missing_runtime_tables]
- (reviewed_by) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_fraud_alerts_status, idx_fraud_alerts_severity, idx_fraud_alerts_user_id, idx_fraud_alerts_order_id, idx_fraud_alerts_alert_type, idx_fraud_alerts_created_at

### fraud_log  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| user_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| order_id | UUID | да | — | — | 0019_missing_runtime_tables |
| event_type | TEXT | нет | — | — | 0019_missing_runtime_tables |
| risk_score | INTEGER | да | 0 | — | 0019_missing_runtime_tables |
| ip_address | INET | да | — | — | 0019_missing_runtime_tables |
| user_agent | TEXT | да | — | — | 0019_missing_runtime_tables |
| fingerprint | TEXT | да | — | — | 0019_missing_runtime_tables |
| details | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| triggered_rules | TEXT[] | да | '{}' | — | 0019_missing_runtime_tables |
| is_blocked | BOOLEAN | да | FALSE | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (user_id) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_fraud_log_user_id, idx_fraud_log_order_id, idx_fraud_log_event_type, idx_fraud_log_created_at, idx_fraud_log_is_blocked, idx_fraud_log_fingerprint

### gift_certificates  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| code | TEXT | нет | — | — | 0010_extended_catalog |
| purchaser_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| recipient_email | TEXT | да | — | — | 0010_extended_catalog |
| recipient_name | TEXT | да | — | — | 0010_extended_catalog |
| amount | INTEGER | нет | — | — | 0010_extended_catalog |
| status | TEXT | нет | 'purchased' | — | 0010_extended_catalog |
| activated_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| used_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| expires_at | TIMESTAMPTZ | да | NOW() + INTERVAL '365 days' | — | 0010_extended_catalog |
| payment_id | UUID | да | — | → payments.id | 0010_extended_catalog |
| applied_to_order_id | UUID | да | — | → orders.id | 0010_extended_catalog |
| pdf_url | TEXT | да | — | — | 0010_extended_catalog |
| is_personalized | BOOLEAN | да | FALSE | — | 0010_extended_catalog |
| message | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (purchaser_id) → auth.users(id) cascade [0010_extended_catalog]
- (payment_id) → payments(id)  [0010_extended_catalog]
- (applied_to_order_id) → orders(id)  [0010_extended_catalog]

**Триггеры:**
- gift_certs_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_gift_certs_code, idx_gift_certs_purchaser

### holiday_reminders  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| date | DATE | нет | — | — | 0010_extended_catalog |
| remind_days_before | INT | да | 7 | — | 0010_extended_catalog |
| is_recurring | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| last_notified_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]

**Индексы:** idx_holiday_reminders_user, idx_holiday_reminders_date

### holidays  (создана: 0021_holidays_events; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0021_holidays_events |
| name | TEXT | нет | — | — | 0021_holidays_events |
| description | TEXT | да | — | — | 0021_holidays_events |
| holiday_type | TEXT | нет | 'federal' | — | 0021_holidays_events |
| month | INTEGER | да | — | — | 0021_holidays_events |
| day | INTEGER | да | — | — | 0021_holidays_events |
| is_floating | BOOLEAN | да | FALSE | — | 0021_holidays_events |
| floating_calc | TEXT | да | — | — | 0021_holidays_events |
| region | TEXT | да | — | — | 0021_holidays_events |
| city | TEXT | да | — | — | 0021_holidays_events |
| category | TEXT | нет | 'general' | — | 0021_holidays_events |
| recommended_product_types | TEXT[] | да | '{}' | — | 0021_holidays_events |
| icon | TEXT | да | '🎉' | — | 0021_holidays_events |
| is_seasonal | BOOLEAN | да | FALSE | — | 0021_holidays_events |
| season_months | INTEGER[] | да | '{}' | — | 0021_holidays_events |
| is_active | BOOLEAN | да | TRUE | — | 0021_holidays_events |
| sort_order | INTEGER | да | 0 | — | 0021_holidays_events |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0021_holidays_events |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0021_holidays_events |
| CONSTRAINT | chk_date | нет | — | — | 0021_holidays_events |

**Индексы:** idx_holidays_month_day, idx_holidays_category, idx_holidays_type, idx_holidays_region, idx_holidays_active, idx_holidays_sort

### image_processing_queue  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| mediaFileId | TEXT | нет | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'queued' | — | 0017_sync_missing_tables |
| params | JSONB | да | — | — | 0017_sync_missing_tables |
| resultUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| error | TEXT | да | — | — | 0017_sync_missing_tables |
| startedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| completedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "image_processing_queue_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### inquiries  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| event_type | TEXT | да | — | — | 0004_cake_builder_chat |
| base | TEXT | да | — | — | 0004_cake_builder_chat |
| filling | TEXT | да | — | — | 0004_cake_builder_chat |
| coating | TEXT | да | — | — | 0004_cake_builder_chat |
| decorations | TEXT[] | да | '{}' | — | 0004_cake_builder_chat |
| dietary | TEXT[] | да | '{}' | — | 0004_cake_builder_chat |
| servings | INTEGER | да | 8 | — | 0004_cake_builder_chat |
| city | TEXT | да | — | — | 0004_cake_builder_chat |
| delivery_date | DATE | да | — | — | 0004_cake_builder_chat |
| delivery_type | TEXT | да | 'delivery' | — | 0004_cake_builder_chat |
| inscription | TEXT | да | — | — | 0004_cake_builder_chat |
| comment | TEXT | да | — | — | 0004_cake_builder_chat |
| estimated_price | INTEGER | да | — | — | 0004_cake_builder_chat |
| status | TEXT | да | 'open' | — | 0004_cake_builder_chat |
| expires_at | TIMESTAMPTZ | да | NOW() + INTERVAL '48 hours' | — | 0004_cake_builder_chat |
| negotiations_count | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| submitted_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| closed_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| product_type | TEXT, ADD COLUMN IF NOT EXISTS tiers INTEGER, ADD COLUMN IF  | нет | '{}'::jsonb | — | 0063_cake_project_spec |

**FK:**
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Триггеры:**
- inquiries_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0004_cake_builder_chat]

**Индексы:** idx_inquiries_user, idx_inquiries_status, idx_inquiries_city, idx_inquiries_expires, idx_inquiries_project_city

### insurance_contributions  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| amount | INTEGER | нет | — | — | 0017_sync_missing_tables |
| period | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | 'pension' | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| paidAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "insurance_contributions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### inventory_items  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| owner_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| name | TEXT | нет | — | — | 0010_extended_catalog |
| category | TEXT | да | — | — | 0010_extended_catalog |
| quantity | DECIMAL(10,2) | да | 0 | — | 0010_extended_catalog |
| unit | TEXT | да | 'kg' | — | 0010_extended_catalog |
| min_quantity | DECIMAL(10,2) | да | 0 | — | 0010_extended_catalog |
| cost_per_unit | INTEGER | да | 0 | — | 0010_extended_catalog |
| supplier | TEXT | да | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (owner_id) → auth.users(id) cascade [0010_extended_catalog]

**Триггеры:**
- inventory_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_inventory_owner

### inventory_movements  (создана: 0046_inventory_movements; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0046_inventory_movements |
| item_id | UUID | нет | — | → inventory_items.id cascade | 0046_inventory_movements |
| user_id | UUID | да | — | → profiles.id set null | 0046_inventory_movements |
| type | TEXT | нет | — | — | 0046_inventory_movements |
| quantity | NUMERIC | нет | — | — | 0046_inventory_movements |
| reason | TEXT | да | — | — | 0046_inventory_movements |
| order_id | UUID | да | — | — | 0046_inventory_movements |
| created_at | TIMESTAMPTZ | нет | now() | — | 0046_inventory_movements |

**FK:**
- (item_id) → inventory_items(id) cascade [0046_inventory_movements]
- (user_id) → profiles(id) set null [0046_inventory_movements]

**Индексы:** idx_inventory_movements_item_created, idx_inventory_movements_order, idx_inventory_movements_user_created

### inventory_write_offs  (создана: 0049_inventory_write_off_idempotency; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0049_inventory_write_off_idempotency |
| owner_id | UUID | нет | — | → profiles.id cascade | 0049_inventory_write_off_idempotency |
| order_id | UUID | да | — | — | 0049_inventory_write_off_idempotency |
| signature | TEXT | нет | — | — | 0049_inventory_write_off_idempotency |
| items | JSONB | нет | — | — | 0049_inventory_write_off_idempotency |
| result | JSONB | нет | '{}'::jsonb | — | 0049_inventory_write_off_idempotency |
| created_at | TIMESTAMPTZ | нет | now() | — | 0049_inventory_write_off_idempotency |
| CONSTRAINT | uq_inventory_write_off_batch  (owner_id, order_id, signature | да | — | — | 0049_inventory_write_off_idempotency |
| batch_id | UUID, ADD COLUMN IF NOT EXISTS idempotency_key TEXT | да | — | — | 0071_inventory_writeoff_idempotency_rls |

**FK:**
- (owner_id) → profiles(id) cascade [0049_inventory_write_off_idempotency]

**Индексы:** idx_inventory_write_offs_order, idx_inventory_write_offs_owner_created, uq_inventory_write_offs_batch, uq_inventory_write_offs_idempotency

### knowledge_base  (создана: 0096_knowledge_base_rag; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0096_knowledge_base_rag |
| title | TEXT | нет | — | — | 0096_knowledge_base_rag |
| category | TEXT | нет | 'faq' | — | 0096_knowledge_base_rag |
| content | TEXT | нет | — | — | 0096_knowledge_base_rag |
| keywords | TEXT | нет | '' | — | 0096_knowledge_base_rag |
| tags | TEXT[] | нет | '{}' | — | 0096_knowledge_base_rag |
| priority | INTEGER | нет | 0 | — | 0096_knowledge_base_rag |
| isActive | BOOLEAN | нет | TRUE | — | 0096_knowledge_base_rag |
| source | TEXT | нет | 'seed' | — | 0096_knowledge_base_rag |
| createdBy | UUID | да | — | → profiles.id set null | 0096_knowledge_base_rag |
| createdAt | TIMESTAMPTZ | нет | NOW() | — | 0096_knowledge_base_rag |
| updatedAt | TIMESTAMPTZ | нет | NOW() | — | 0096_knowledge_base_rag |
| CONSTRAINT | knowledge_base_title_unique  (title) | да | — | — | 0096_knowledge_base_rag |

**FK:**
- (createdBy) → profiles(id) set null [0096_knowledge_base_rag]

**Индексы:** idx_knowledge_base_active, idx_knowledge_base_priority

### lead_activities  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| lead_id | UUID | нет | — | → leads.id cascade | 0005_crm_cms |
| user_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| type | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| outcome | TEXT | да | — | — | 0005_crm_cms |
| scheduled_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| completed_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| metadata | JSONB | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (lead_id) → leads(id) cascade [0005_crm_cms]
- (user_id) → auth.users(id) cascade [0005_crm_cms]

**Индексы:** idx_lead_activities_lead, idx_lead_activities_scheduled

### leads  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| source | TEXT | нет | 'other' | — | 0005_crm_cms |
| name | TEXT | нет | — | — | 0005_crm_cms |
| email | TEXT | да | — | — | 0005_crm_cms |
| phone | TEXT | да | — | — | 0005_crm_cms |
| company | TEXT | да | — | — | 0005_crm_cms |
| inquiry | TEXT | да | — | — | 0005_crm_cms |
| budget | INTEGER | да | — | — | 0005_crm_cms |
| event_date | DATE | да | — | — | 0005_crm_cms |
| city | TEXT | да | — | — | 0005_crm_cms |
| status | TEXT | нет | 'new' | — | 0005_crm_cms |
| stage | TEXT | да | 'awareness' | — | 0005_crm_cms |
| assigned_to | UUID | да | — | → auth.users.id set null | 0005_crm_cms |
| metadata | JSONB | да | — | — | 0005_crm_cms |
| contacted_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| qualified_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| won_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| lost_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| lost_reason | TEXT | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (assigned_to) → auth.users(id) set null [0005_crm_cms]

**Триггеры:**
- leads_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_leads_status, idx_leads_assigned, idx_leads_source, idx_leads_created

### lesson_enrollments  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| lesson_id | UUID | нет | — | → lessons.id cascade | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| status | TEXT | да | 'pending' | — | 0010_extended_catalog |
| payment_id | UUID | да | — | → payments.id | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| UNIQUE | (lesson_id, user_id) | да | — | — | 0010_extended_catalog |

**FK:**
- (lesson_id) → lessons(id) cascade [0010_extended_catalog]
- (user_id) → auth.users(id) cascade [0010_extended_catalog]
- (payment_id) → payments(id)  [0010_extended_catalog]

**Индексы:** idx_lesson_enrollments_lesson, idx_lesson_enrollments_lesson_user

### lessons  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| atelier_id | UUID | да | — | → ateliers.id set null | 0010_extended_catalog |
| title | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| topic | TEXT | да | — | — | 0010_extended_catalog |
| difficulty | TEXT | да | 'beginner' | — | 0010_extended_catalog |
| duration_minutes | INTEGER | да | 180 | — | 0010_extended_catalog |
| max_participants | INTEGER | да | 10 | — | 0010_extended_catalog |
| price | INTEGER | нет | — | — | 0010_extended_catalog |
| scheduled_at | TIMESTAMPTZ | нет | — | — | 0010_extended_catalog |
| status | TEXT | да | 'scheduled' | — | 0010_extended_catalog |
| image_url | TEXT | да | — | — | 0010_extended_catalog |
| enrolled_count | INTEGER | да | 0 | — | 0010_extended_catalog |
| rating | FLOAT | да | 0 | — | 0010_extended_catalog |
| reviews_count | INTEGER | да | 0 | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (confectioner_id) → auth.users(id) cascade [0010_extended_catalog]
- (atelier_id) → ateliers(id) set null [0010_extended_catalog]

**Триггеры:**
- lessons_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_lessons_confectioner, idx_lessons_scheduled

### live_stream_messages  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| streamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| sessionId | TEXT | да | — | — | 0017_sync_missing_tables |
| userName | TEXT | нет | — | — | 0017_sync_missing_tables |
| userAvatar | TEXT | да | — | — | 0017_sync_missing_tables |
| text | TEXT | нет | — | — | 0017_sync_missing_tables |
| pinned | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| deleted | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "live_stream_messages_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### live_stream_orders  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| streamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| orderId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "live_stream_orders_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### live_stream_viewers  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| streamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| sessionId | TEXT | да | — | — | 0017_sync_missing_tables |
| joinedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| leftAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| watchTime | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| liked | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| ordered | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| CONSTRAINT | "live_stream_viewers_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### live_streams  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| thumbnailUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'scheduled' | — | 0017_sync_missing_tables |
| streamUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| streamKey | TEXT | да | — | — | 0017_sync_missing_tables |
| productId | TEXT | да | — | — | 0017_sync_missing_tables |
| viewersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| peakViewers | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalViewers | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| likesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| ordersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| revenue | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| recordUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| scheduledAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| startedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| endedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "live_streams_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### loyalty_cross_actions  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| partner_id | UUID | нет | — | → loyalty_partners.id cascade | 0012_new_roles_recipes_loyalty_ai |
| title | VARCHAR(200) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| description | TEXT | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| discount_type | VARCHAR(20) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| discount_value | NUMERIC(10,2) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| start_at | TIMESTAMPTZ | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| end_at | TIMESTAMPTZ | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| usage_limit | INT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| usage_count | INT | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| is_active | BOOLEAN | нет | TRUE | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| CONSTRAINT | chk_cross_action_dates | да | — | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (partner_id) → loyalty_partners(id) cascade [0012_new_roles_recipes_loyalty_ai]

**Триггеры:**
- trg_loyalty_cross_actions_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0012_new_roles_recipes_loyalty_ai]
- trg_loyalty_cross_actions_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0067a_repair_updated_at_triggers]

**Индексы:** idx_cross_actions_partner, idx_cross_actions_active

### loyalty_partners  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| user_id | UUID | да | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| company_name | VARCHAR(200) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| company_type | VARCHAR(50) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| inn | VARCHAR(12) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| legal_address | TEXT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| contact_email | VARCHAR(255) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| contact_phone | VARCHAR(20) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| api_key_hash | VARCHAR(255) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| api_key_scopes | JSONB | да | '[]'::jsonb | — | 0012_new_roles_recipes_loyalty_ai |
| is_verified | BOOLEAN | нет | FALSE | — | 0012_new_roles_recipes_loyalty_ai |
| is_active | BOOLEAN | нет | TRUE | — | 0012_new_roles_recipes_loyalty_ai |
| partnership_started_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| partnership_ended_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (user_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]

**Триггеры:**
- trg_loyalty_partners_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0012_new_roles_recipes_loyalty_ai]
- trg_loyalty_partners_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0067a_repair_updated_at_triggers]

**Индексы:** idx_loyalty_partners_user, idx_loyalty_partners_type, idx_loyalty_partners_active

### loyalty_point_exchanges  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| user_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| partner_id | UUID | нет | — | → loyalty_partners.id restrict | 0012_new_roles_recipes_loyalty_ai |
| direction | VARCHAR(10) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| points_amount | INT | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| external_txn_id | VARCHAR(255) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| status | VARCHAR(20) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| external_payload | JSONB | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| completed_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (user_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]
- (partner_id) → loyalty_partners(id) restrict [0012_new_roles_recipes_loyalty_ai]

**Индексы:** idx_loyalty_exchanges_user, idx_loyalty_exchanges_partner, idx_loyalty_exchanges_status

### loyalty_transactions  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| amount | INTEGER | нет | — | — | 0010_extended_catalog |
| order_id | UUID | да | — | → orders.id | 0010_extended_catalog |
| expires_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]
- (order_id) → orders(id)  [0010_extended_catalog]

**Индексы:** idx_loyalty_user, idx_loyalty_tx_order_type

### maintenance_log  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| status | TEXT | да | 'queued' | — | 0010_extended_catalog |
| started_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| finished_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| duration_ms | INTEGER | да | — | — | 0010_extended_catalog |
| records_affected | INTEGER | да | — | — | 0010_extended_catalog |
| backup_path | TEXT | да | — | — | 0010_extended_catalog |
| backup_size_bytes | BIGINT | да | — | — | 0010_extended_catalog |
| error | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

### maintenance_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | "MaintenanceType" | нет | — | — | 0017_sync_missing_tables |
| status | "MaintenanceStatus" | нет | 'queued' | — | 0017_sync_missing_tables |
| startedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| finishedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| durationMs | INTEGER | да | — | — | 0017_sync_missing_tables |
| recordsAffected | INTEGER | да | — | — | 0017_sync_missing_tables |
| backupPath | TEXT | да | — | — | 0017_sync_missing_tables |
| backupSizeBytes | INTEGER | да | — | — | 0017_sync_missing_tables |
| tablesCount | INTEGER | да | — | — | 0017_sync_missing_tables |
| details | JSONB | да | — | — | 0017_sync_missing_tables |
| errorMessage | TEXT | да | — | — | 0017_sync_missing_tables |
| triggeredBy | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "maintenance_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### media_files  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| url | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| size | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| filename | TEXT | да | — | — | 0017_sync_missing_tables |
| mimeType | TEXT | да | — | — | 0017_sync_missing_tables |
| width | INTEGER | да | — | — | 0017_sync_missing_tables |
| height | INTEGER | да | — | — | 0017_sync_missing_tables |
| alt | TEXT | да | — | — | 0017_sync_missing_tables |
| uploadedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "media_files_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### message_attachments  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| messageId | TEXT | нет | — | — | 0017_sync_missing_tables |
| url | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| size | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| filename | TEXT | да | — | — | 0017_sync_missing_tables |
| mimeType | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "message_attachments_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### message_reactions  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| messageId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| emoji | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "message_reactions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### message_reports  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| messageId | TEXT | нет | — | — | 0017_sync_missing_tables |
| reporterId | TEXT | нет | — | — | 0017_sync_missing_tables |
| reason | TEXT | нет | — | — | 0017_sync_missing_tables |
| details | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| resolvedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| resolvedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "message_reports_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### moderation_queue  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| content_type | TEXT | нет | — | — | 0005_crm_cms |
| content_id | UUID | нет | — | — | 0005_crm_cms |
| author_id | UUID | да | — | → auth.users.id set null | 0005_crm_cms |
| auto_status | TEXT | да | 'pending' | — | 0005_crm_cms |
| auto_reason | TEXT | да | — | — | 0005_crm_cms |
| flagged_keywords | TEXT[] | да | — | — | 0005_crm_cms |
| manual_status | TEXT | да | — | — | 0005_crm_cms |
| moderated_by | UUID | да | — | → auth.users.id | 0005_crm_cms |
| moderated_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| moderation_comment | TEXT | да | — | — | 0005_crm_cms |
| content_snapshot | JSONB | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (author_id) → auth.users(id) set null [0005_crm_cms]
- (moderated_by) → auth.users(id)  [0005_crm_cms]

**Триггеры:**
- moderation_queue_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_moderation_content, idx_moderation_status, idx_moderation_pending

### moderation_reports  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| item_id | UUID | нет | — | — | 0019_missing_runtime_tables |
| item_type | TEXT | нет | — | — | 0019_missing_runtime_tables |
| reason | TEXT | нет | — | — | 0019_missing_runtime_tables |
| description | TEXT | да | — | — | 0019_missing_runtime_tables |
| reporter_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| reporter_name | TEXT | да | — | — | 0019_missing_runtime_tables |
| reporter_ip | INET | да | — | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'pending' | — | 0019_missing_runtime_tables |
| moderator_id | UUID | да | — | → auth.users.id set null | 0019_missing_runtime_tables |
| moderator_notes | TEXT | да | — | — | 0019_missing_runtime_tables |
| resolved_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| resolution | TEXT | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (reporter_id) → auth.users(id) set null [0019_missing_runtime_tables]
- (moderator_id) → auth.users(id) set null [0019_missing_runtime_tables]

**Индексы:** idx_moderation_reports_status, idx_moderation_reports_item, idx_moderation_reports_reporter, idx_moderation_reports_moderator, idx_moderation_reports_created_at

### moderation_rules  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| pattern | TEXT | нет | — | — | 0010_extended_catalog |
| action | TEXT | нет | 'flag' | — | 0010_extended_catalog |
| category | TEXT | да | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

### moderator_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| permissions | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| casesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "moderator_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### mv_confectioner_monthly_revenue  (создана: 0024_supabase_optimization; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|

**Индексы:** idx_mv_revenue_confectioner_month

### nav_menu_items  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| label | TEXT | нет | — | — | 0017_sync_missing_tables |
| link | TEXT | нет | — | — | 0017_sync_missing_tables |
| icon | TEXT | да | — | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| isDropdown | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| parentId | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "nav_menu_items_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### negotiation_messages  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| negotiation_id | UUID | нет | — | → negotiations.id cascade | 0004_cake_builder_chat |
| sender_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| text | TEXT | нет | — | — | 0004_cake_builder_chat |
| attachments | JSONB | да | — | — | 0004_cake_builder_chat |
| is_system | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| read_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |

**FK:**
- (negotiation_id) → negotiations(id) cascade [0004_cake_builder_chat]
- (sender_id) → auth.users(id) cascade [0004_cake_builder_chat]

**Индексы:** idx_neg_messages_negotiation, idx_neg_messages_created

### negotiation_revisions  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| negotiation_id | UUID | нет | — | → negotiations.id cascade | 0004_cake_builder_chat |
| quoted_price | INTEGER | да | — | — | 0004_cake_builder_chat |
| quoted_delivery_cost | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| quoted_prep_time | TEXT | да | — | — | 0004_cake_builder_chat |
| quoted_items | JSONB | да | — | — | 0004_cake_builder_chat |
| discount_percent | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| discount_comment | TEXT | да | — | — | 0004_cake_builder_chat |
| changed_by | UUID | нет | — | → auth.users.id | 0004_cake_builder_chat |
| change_reason | TEXT | да | — | — | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |

**FK:**
- (negotiation_id) → negotiations(id) cascade [0004_cake_builder_chat]
- (changed_by) → auth.users(id)  [0004_cake_builder_chat]

**Индексы:** idx_revisions_negotiation

### negotiations  (создана: 0004_cake_builder_chat; RLS: включён; политик: 0; триггеров: 3)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0004_cake_builder_chat |
| inquiry_id | UUID | нет | — | → inquiries.id cascade | 0004_cake_builder_chat |
| user_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0004_cake_builder_chat |
| quoted_price | INTEGER | да | — | — | 0004_cake_builder_chat |
| quoted_delivery_cost | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| quoted_prep_time | TEXT | да | — | — | 0004_cake_builder_chat |
| quoted_items | JSONB | да | — | — | 0004_cake_builder_chat |
| discount_requested | BOOLEAN | да | FALSE | — | 0004_cake_builder_chat |
| discount_percent | INTEGER | да | 0 | — | 0004_cake_builder_chat |
| discount_comment | TEXT | да | — | — | 0004_cake_builder_chat |
| status | TEXT | да | 'pending_confectioner' | — | 0004_cake_builder_chat |
| expires_at | TIMESTAMPTZ | да | NOW() + INTERVAL '48 hours' | — | 0004_cake_builder_chat |
| quoted_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| accepted_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| declined_at | TIMESTAMPTZ | да | — | — | 0004_cake_builder_chat |
| order_id | UUID | да | — | → orders.id set null | 0004_cake_builder_chat |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0004_cake_builder_chat |
| UNIQUE | (inquiry_id, confectioner_id) | да | — | — | 0004_cake_builder_chat |
| valid_until | TIMESTAMPTZ | да | — | — | 0085_offer_expiry |

**FK:**
- (inquiry_id) → inquiries(id) cascade [0004_cake_builder_chat]
- (user_id) → auth.users(id) cascade [0004_cake_builder_chat]
- (confectioner_id) → auth.users(id) cascade [0004_cake_builder_chat]
- (order_id) → orders(id) set null [0004_cake_builder_chat]

**Триггеры:**
- negotiations_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0004_cake_builder_chat]
- negotiations_update_inquiry_count: AFTER INSERT OR DELETE INSERT,DELETE → public.update_inquiry_negotiations_count [0004_cake_builder_chat]
- trg_negotiation_offer_expiry_guard: BEFORE UPDATE UPDATE → public.fn_negotiation_offer_expiry_guard [0085_offer_expiry]

**Индексы:** idx_negotiations_inquiry, idx_negotiations_user, idx_negotiations_confectioner, idx_negotiations_status

### notification_preferences  (создана: 0001_init; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| user_id | UUID PRIMARY KEY | да | — | → auth.users.id cascade | 0001_init |
| email_enabled | BOOLEAN | да | TRUE | — | 0001_init |
| push_enabled | BOOLEAN | да | FALSE | — | 0001_init |
| telegram_enabled | BOOLEAN | да | FALSE | — | 0001_init |
| sms_enabled | BOOLEAN | да | FALSE | — | 0001_init |
| in_app_enabled | BOOLEAN | да | TRUE | — | 0001_init |
| order_created | BOOLEAN | да | TRUE | — | 0001_init |
| order_status_changed | BOOLEAN | да | TRUE | — | 0001_init |
| order_delivered | BOOLEAN | да | TRUE | — | 0001_init |
| new_message | BOOLEAN | да | TRUE | — | 0001_init |
| promotions | BOOLEAN | да | FALSE | — | 0001_init |
| weekly_digest | BOOLEAN | да | TRUE | — | 0001_init |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0001_init |
| payment_updates | BOOLEAN | да | TRUE | — | 0059_notification_prefs_columns |
| new_review | BOOLEAN | да | TRUE | — | 0059_notification_prefs_columns |
| loyalty | BOOLEAN | да | TRUE | — | 0059_notification_prefs_columns |
| abandoned_cart | BOOLEAN | да | TRUE | — | 0059_notification_prefs_columns |
| quiet_hours_start | INT | да | 22 | — | 0059_notification_prefs_columns |
| quiet_hours_end | INT | да | 9 | — | 0059_notification_prefs_columns |
| timezone | TEXT | да | 'Europe/Moscow' | — | 0059_notification_prefs_columns |
| max_per_day | INT | да | 20 | — | 0059_notification_prefs_columns |

**FK:**
- (user_id) → auth.users(id) cascade [0001_init]

### notifications  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| title | TEXT | нет | — | — | 0010_extended_catalog |
| body | TEXT | да | — | — | 0010_extended_catalog |
| channel | TEXT | да | 'in_app' | — | 0010_extended_catalog |
| status | TEXT | да | 'queued' | — | 0010_extended_catalog |
| metadata | JSONB | да | — | — | 0010_extended_catalog |
| read_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]

**Индексы:** idx_notifications_user, idx_notifications_unread, idx_notifications_user_unread, idx_notifications_user_created, uq_notifications_dedup

### nutritionist_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| specializations | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| certificates | JSONB | да | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| consultationsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "nutritionist_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### oauth_identity_links  (создана: 0056_oauth_identity_links; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0056_oauth_identity_links |
| provider | TEXT | нет | — | — | 0056_oauth_identity_links |
| provider_subject | TEXT | нет | — | — | 0056_oauth_identity_links |
| user_id | UUID | нет | — | → auth.users.id cascade | 0056_oauth_identity_links |
| provider_email | TEXT | нет | — | — | 0056_oauth_identity_links |
| created_at | TIMESTAMPTZ | нет | now() | — | 0056_oauth_identity_links |
| last_authenticated_at | TIMESTAMPTZ | нет | now() | — | 0056_oauth_identity_links |
| CONSTRAINT | oauth_identity_links_provider_subject_key  (provider, provid | да | — | — | 0056_oauth_identity_links |

**FK:**
- (user_id) → auth.users(id) cascade [0056_oauth_identity_links]

**Индексы:** oauth_identity_links_user_id_idx

### operator_escalations  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| ticket_id | UUID | нет | — | → support_tickets.id cascade | 0010_extended_catalog |
| operator_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| reason | TEXT | нет | — | — | 0010_extended_catalog |
| priority | TEXT | да | 'high' | — | 0010_extended_catalog |
| status | TEXT | да | 'pending' | — | 0010_extended_catalog |
| resolved_by | UUID | да | — | → auth.users.id | 0010_extended_catalog |
| resolved_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| room_id | uuid, ADD COLUMN IF NOT EXISTS user_id uuid, ADD COLUMN IF N | да | — | → profiles.id set null | 0043_additive_schema_alignment |

**FK:**
- (ticket_id) → support_tickets(id) cascade [0010_extended_catalog]
- (operator_id) → auth.users(id) cascade [0010_extended_catalog]
- (resolved_by) → auth.users(id)  [0010_extended_catalog]
- (room_id) → profiles(id) set null [0043_additive_schema_alignment]

**Индексы:** idx_operator_escalations_room, idx_operator_escalations_user

### ops_tasks  (создана: 0053_ops_center; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0053_ops_center |
| dedup_key | text | нет | — | — | 0053_ops_center |
| type | text | нет | — | — | 0053_ops_center |
| severity | text | нет | 'info' | — | 0053_ops_center |
| title | text | нет | — | — | 0053_ops_center |
| description | text | да | — | — | 0053_ops_center |
| entity_type | text | да | — | — | 0053_ops_center |
| entity_id | text | да | — | — | 0053_ops_center |
| assignee_role | text | да | — | — | 0053_ops_center |
| assignee_id | uuid | да | — | — | 0053_ops_center |
| payload | jsonb | нет | '{}'::jsonb | — | 0053_ops_center |
| action_label | text | да | — | — | 0053_ops_center |
| action_url | text | да | — | — | 0053_ops_center |
| status | text | нет | 'open' | — | 0053_ops_center |
| source | text | нет | 'engine' | — | 0053_ops_center |
| due_at | timestamptz | да | — | — | 0053_ops_center |
| resolved_by | uuid | да | — | — | 0053_ops_center |
| resolved_at | timestamptz | да | — | — | 0053_ops_center |
| resolve_comment | text | да | — | — | 0053_ops_center |
| created_at | timestamptz | нет | now() | — | 0053_ops_center |
| updated_at | timestamptz | нет | now() | — | 0053_ops_center |

**Индексы:** idx_ops_tasks_queue, idx_ops_tasks_assignee, idx_ops_tasks_role

### order_fraud_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| ipHash | TEXT | нет | — | — | 0017_sync_missing_tables |
| deviceFp | TEXT | да | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| orderId | TEXT | да | — | — | 0017_sync_missing_tables |
| action | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "order_fraud_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| ip_hash | text | да | — | — | 0040_local_runtime |
| device_fp | text | да | — | — | 0040_local_runtime |
| user_id | text | да | — | — | 0040_local_runtime |
| order_id | text | да | — | — | 0040_local_runtime |
| created_at | timestamptz | да | now() | — | 0040_local_runtime |

### order_items  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| order_id | UUID | нет | — | → orders.id cascade | 0002_marketplace |
| product_id | UUID | да | — | → products.id set null | 0002_marketplace |
| product_title | TEXT | нет | — | — | 0002_marketplace |
| product_image | TEXT | да | — | — | 0002_marketplace |
| unit_price | INTEGER | нет | — | — | 0002_marketplace |
| quantity | INTEGER | нет | 1 | — | 0002_marketplace |
| selected_attributes | JSONB | да | — | — | 0002_marketplace |
| total | INTEGER | нет | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| title | text | да | — | — | 0040_local_runtime |
| image | text | да | — | — | 0040_local_runtime |
| price | numeric | да | 0 | — | 0040_local_runtime |
| customization | jsonb | да | — | — | 0040_local_runtime |
| price_version_id | uuid | да | — | → product_price_history.id | 0084_order_items_price_version |

**FK:**
- (order_id) → orders(id) cascade [0002_marketplace]
- (product_id) → products(id) set null [0002_marketplace]
- (price_version_id) → product_price_history(id)  [0084_order_items_price_version]

**Индексы:** idx_order_items_order, idx_order_items_product

### order_media  (создана: 0054_order_lifecycle_capacity; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0054_order_lifecycle_capacity |
| order_id | uuid | нет | — | → orders.id cascade | 0054_order_lifecycle_capacity |
| kind | text | нет | 'ready_photo' | — | 0054_order_lifecycle_capacity |
| media_type | text | нет | 'photo' | — | 0054_order_lifecycle_capacity |
| storage_path | text | нет | — | — | 0054_order_lifecycle_capacity |
| original_filename | text | да | — | — | 0054_order_lifecycle_capacity |
| mime_type | text | нет | — | — | 0054_order_lifecycle_capacity |
| file_size | integer | нет | — | — | 0054_order_lifecycle_capacity |
| width | integer | да | — | — | 0054_order_lifecycle_capacity |
| height | integer | да | — | — | 0054_order_lifecycle_capacity |
| uploaded_by | uuid | да | — | → auth.users.id set null | 0054_order_lifecycle_capacity |
| uploaded_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| status | text | нет | 'approved' | — | 0054_order_lifecycle_capacity |
| created_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| updated_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |

**FK:**
- (order_id) → orders(id) cascade [0054_order_lifecycle_capacity]
- (uploaded_by) → auth.users(id) set null [0054_order_lifecycle_capacity]

**Индексы:** idx_order_media_order

### order_negotiations  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| orderId | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| proposedPrice | INTEGER | нет | — | — | 0017_sync_missing_tables |
| originalPrice | INTEGER | да | — | — | 0017_sync_missing_tables |
| message | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| resolvedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "order_negotiations_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### order_production  (создана: 0054_order_lifecycle_capacity; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| order_id | uuid PRIMARY KEY | да | — | → orders.id cascade | 0054_order_lifecycle_capacity |
| estimated_minutes | integer | да | — | — | 0054_order_lifecycle_capacity |
| estimate_source | text | нет | 'default' | — | 0054_order_lifecycle_capacity |
| estimate_is_approximate | boolean | нет | true | — | 0054_order_lifecycle_capacity |
| latest_safe_start_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| deadline_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| planned_start_minute | integer | да | — | — | 0054_order_lifecycle_capacity |
| planned_date | date | да | — | — | 0054_order_lifecycle_capacity |
| risk_level | text | нет | 'GREEN' | — | 0054_order_lifecycle_capacity |
| risk_reasons | jsonb | нет | '[]'::jsonb | — | 0054_order_lifecycle_capacity |
| risk_calculated_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| started_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| completed_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| ready_photo_required | boolean | нет | false | — | 0054_order_lifecycle_capacity |
| photo_attached_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| checklist_created_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| created_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| updated_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |

**FK:**
- (order_id) → orders(id) cascade [0054_order_lifecycle_capacity]

**Индексы:** idx_order_production_risk

### order_production_checklist  (создана: 0054_order_lifecycle_capacity; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0054_order_lifecycle_capacity |
| order_id | uuid | нет | — | → orders.id cascade | 0054_order_lifecycle_capacity |
| stage_key | text | нет | — | — | 0054_order_lifecycle_capacity |
| label | text | нет | — | — | 0054_order_lifecycle_capacity |
| sort_order | integer | нет | 0 | — | 0054_order_lifecycle_capacity |
| is_done | boolean | нет | false | — | 0054_order_lifecycle_capacity |
| done_at | timestamptz | да | — | — | 0054_order_lifecycle_capacity |
| done_by | uuid | да | — | — | 0054_order_lifecycle_capacity |
| created_at | timestamptz | нет | now() | — | 0054_order_lifecycle_capacity |
| CONSTRAINT | uq_order_checklist_stage  (order_id, stage_key) | да | — | — | 0054_order_lifecycle_capacity |

**FK:**
- (order_id) → orders(id) cascade [0054_order_lifecycle_capacity]

**Индексы:** idx_order_checklist_order

### order_status_history  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| order_id | UUID | нет | — | → orders.id cascade | 0006_products_extended |
| status_from | TEXT | да | — | — | 0006_products_extended |
| status_to | TEXT | нет | — | — | 0006_products_extended |
| changed_by | UUID | да | — | → auth.users.id set null | 0006_products_extended |
| comment | TEXT | да | — | — | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |

**FK:**
- (order_id) → orders(id) cascade [0006_products_extended]
- (changed_by) → auth.users(id) set null [0006_products_extended]

**Индексы:** idx_order_status_history_order

### order_tracking  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| orderId | TEXT | нет | — | — | 0017_sync_missing_tables |
| courierId | TEXT | да | — | — | 0017_sync_missing_tables |
| lat | DOUBLE PRECISION | нет | — | — | 0017_sync_missing_tables |
| lng | DOUBLE PRECISION | нет | — | — | 0017_sync_missing_tables |
| heading | DOUBLE PRECISION | да | — | — | 0017_sync_missing_tables |
| speed | DOUBLE PRECISION | да | — | — | 0017_sync_missing_tables |
| timestamp | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "order_tracking_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### orders  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| number | TEXT | нет | — | — | 0002_marketplace |
| user_id | UUID | нет | — | → auth.users.id restrict | 0002_marketplace |
| confectioner_id | UUID | да | — | → auth.users.id restrict | 0002_marketplace |
| subtotal | INTEGER | нет | — | — | 0002_marketplace |
| delivery_cost | INTEGER | да | 0 | — | 0002_marketplace |
| discount | INTEGER | да | 0 | — | 0002_marketplace |
| total | INTEGER | нет | — | — | 0002_marketplace |
| status | order_status | да | 'PENDING' | — | 0002_marketplace |
| type | TEXT | да | 'product' | — | 0002_marketplace |
| delivery_address | TEXT | да | — | — | 0002_marketplace |
| delivery_city | TEXT | да | — | — | 0002_marketplace |
| delivery_postal_code | TEXT | да | — | — | 0002_marketplace |
| delivery_lat | DECIMAL(10, 7) | да | — | — | 0002_marketplace |
| delivery_lng | DECIMAL(10, 7) | да | — | — | 0002_marketplace |
| delivery_type | TEXT | да | 'delivery' | — | 0002_marketplace |
| delivery_date | DATE | да | — | — | 0002_marketplace |
| delivery_time_window | TEXT | да | — | — | 0002_marketplace |
| notes | TEXT | да | — | — | 0002_marketplace |
| metadata | JSONB | да | — | — | 0002_marketplace |
| confirmed_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| paid_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| shipped_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| delivered_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| completed_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| cancelled_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| payment_status | payment_status | да | 'pending' | — | 0034_money_path_identity |
| escrow_released_at | TIMESTAMPTZ | да | — | — | 0034_money_path_identity |
| payout_transferred_at | TIMESTAMPTZ | да | — | — | 0034_money_path_identity |
| tariff_snapshot | TEXT | да | — | — | 0034_money_path_identity |
| commission_rate_snapshot | DOUBLE PRECISION | да | — | — | 0034_money_path_identity |
| payout_reserved_at | TIMESTAMPTZ | да | — | — | 0036_payout_integrity |
| payout_request_id | UUID | да | — | — | 0037_payout_linkage |
| delivery_time | text | да | — | — | 0040_local_runtime |
| comment | text | да | — | — | 0040_local_runtime |
| payment_method | text | да | — | — | 0040_local_runtime |
| bonus_points_redeemed | integer | да | 0 | — | 0040_local_runtime |
| legal_status_snapshot | text | да | — | — | 0040_local_runtime |
| promo_code | text | да | — | — | 0040_local_runtime |
| promo_discount | numeric | да | 0 | — | 0040_local_runtime |
| customer_id | uuid | да | — | — | 0040_local_runtime |
| is_draft | boolean | да | false | — | 0040_local_runtime |
| bonus_discount_rub | numeric | да | 0 | — | 0040_local_runtime |
| promo_code_applied | text | да | — | — | 0040_local_runtime |
| promo_code_id | uuid | да | — | — | 0040_local_runtime |

**FK:**
- (user_id) → auth.users(id) restrict [0002_marketplace]
- (confectioner_id) → auth.users(id) restrict [0002_marketplace]

**Триггеры:**
- orders_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]
- orders_generate_number: BEFORE INSERT INSERT → public.generate_order_number [0002_marketplace]

**Индексы:** idx_orders_user, idx_orders_confectioner, idx_orders_status, idx_orders_number, idx_orders_created, idx_orders_customer_status_date, idx_orders_confectioner_status_date, idx_orders_customer_created, idx_orders_created_at, idx_orders_escrow_hold, idx_orders_payout_batch, idx_orders_payout_reserved, idx_orders_payout_request, uq_orders_idempotency, idx_orders_personal_moment_neg

### organization_verifications  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | да | — | → auth.users.id set null | 0010_extended_catalog |
| inn | TEXT | нет | — | — | 0010_extended_catalog |
| ogrn | TEXT | да | — | — | 0010_extended_catalog |
| kpp | TEXT | да | — | — | 0010_extended_catalog |
| company_name | TEXT | да | — | — | 0010_extended_catalog |
| full_name | TEXT | да | — | — | 0010_extended_catalog |
| opf_code | TEXT | да | — | — | 0010_extended_catalog |
| opf_short | TEXT | да | — | — | 0010_extended_catalog |
| status | TEXT | да | 'unknown' | — | 0010_extended_catalog |
| trigger | TEXT | да | 'registration' | — | 0010_extended_catalog |
| verified_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| confectioner_id | TEXT, ADD COLUMN IF NOT EXISTS management_name TEXT, ADD COL | да | — | — | 0031_org_verifications_schema |

**FK:**
- (user_id) → auth.users(id) set null [0010_extended_catalog]

**Индексы:** idx_org_verif_user_id, idx_org_verif_conf_id, idx_org_verif_created_at, idx_org_verif_inn, idx_org_verif_conf_created

### password_reset_tokens  (создана: 0091_password_reset_tokens; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0091_password_reset_tokens |
| user_id | UUID | нет | — | → profiles.id cascade | 0091_password_reset_tokens |
| token_hash | TEXT | нет | — | — | 0091_password_reset_tokens |
| expires_at | TIMESTAMPTZ | нет | — | — | 0091_password_reset_tokens |
| used_at | TIMESTAMPTZ | да | — | — | 0091_password_reset_tokens |
| requested_ip_hash | TEXT | да | — | — | 0091_password_reset_tokens |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0091_password_reset_tokens |

**FK:**
- (user_id) → profiles(id) cascade [0091_password_reset_tokens]

**Индексы:** idx_prt_user_id, idx_prt_expires

### payment_settings_history  (создана: 0093_direct_payments; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0093_direct_payments |
| changed_by | UUID | да | — | — | 0093_direct_payments |
| changes | JSONB | нет | — | — | 0093_direct_payments |
| created_at | TIMESTAMPTZ | нет | now() | — | 0093_direct_payments |

**Индексы:** idx_payment_settings_history_created

### payments  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| order_id | UUID | нет | — | → orders.id cascade | 0002_marketplace |
| yookassa_payment_id | TEXT | да | — | — | 0002_marketplace |
| yookassa_status | TEXT | да | — | — | 0002_marketplace |
| amount | INTEGER | нет | — | — | 0002_marketplace |
| currency | TEXT | да | 'RUB' | — | 0002_marketplace |
| status | payment_status | да | 'pending' | — | 0002_marketplace |
| method | payment_method | да | — | — | 0002_marketplace |
| escrow_released_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| refund_amount | INTEGER | да | — | — | 0002_marketplace |
| refund_reason | TEXT | да | — | — | 0002_marketplace |
| refunded_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| metadata | JSONB | да | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |

**FK:**
- (order_id) → orders(id) cascade [0002_marketplace]

**Триггеры:**
- payments_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]

**Индексы:** idx_payments_order, idx_payments_status, idx_payments_yookassa_id

### payout_requests  (создана: 0009_cms_payments_extended; RLS: включён; политик: 1; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0009_cms_payments_extended |
| user_id | UUID | нет | — | → auth.users.id cascade | 0009_cms_payments_extended |
| amount | INTEGER | нет | — | — | 0009_cms_payments_extended |
| status | TEXT | нет | 'pending' | — | 0009_cms_payments_extended |
| method | TEXT | да | 'card' | — | 0009_cms_payments_extended |
| bank_details | JSONB | да | — | — | 0009_cms_payments_extended |
| processed_by | UUID | да | — | → auth.users.id set null | 0009_cms_payments_extended |
| processed_at | TIMESTAMPTZ | да | — | — | 0009_cms_payments_extended |
| payment_id | TEXT | да | — | — | 0009_cms_payments_extended |
| rejection_reason | TEXT | да | — | — | 0009_cms_payments_extended |
| metadata | JSONB | да | — | — | 0009_cms_payments_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |

**FK:**
- (user_id) → auth.users(id) cascade [0009_cms_payments_extended]
- (processed_by) → auth.users(id) set null [0009_cms_payments_extended]

**Триггеры:**
- payout_requests_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0009_cms_payments_extended]

**Индексы:** idx_payouts_user, idx_payouts_status

**RLS-политики:** payouts_update_admin

### payouts  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0019_missing_runtime_tables |
| amount | INTEGER | нет | — | — | 0019_missing_runtime_tables |
| currency | TEXT | нет | 'RUB' | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'pending' | — | 0019_missing_runtime_tables |
| method | TEXT | нет | 'card' | — | 0019_missing_runtime_tables |
| destination | JSONB | нет | — | — | 0019_missing_runtime_tables |
| transaction_id | TEXT | да | — | — | 0019_missing_runtime_tables |
| provider | TEXT | да | — | — | 0019_missing_runtime_tables |
| fee_amount | INTEGER | да | 0 | — | 0019_missing_runtime_tables |
| net_amount | INTEGER | нет | — | — | 0019_missing_runtime_tables |
| requested_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| processed_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| completed_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| error_message | TEXT | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (confectioner_id) → auth.users(id) cascade [0019_missing_runtime_tables]

**Индексы:** idx_payouts_confectioner_id, idx_payouts_status, idx_payouts_method, idx_payouts_requested_at, idx_payouts_transaction_id

### permissions  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| name | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| slug | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| module | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| description | TEXT | да | — | — | 0011_rbac_franchise_escrow |
| is_system | BOOLEAN | да | FALSE | — | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

### pickup_point_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| address | TEXT | нет | — | — | 0017_sync_missing_tables |
| storageType | TEXT | нет | 'ambient' | — | 0017_sync_missing_tables |
| capacity | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| workingHours | TEXT | да | — | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "pickup_point_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### price_inquiries  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| draftId | TEXT | да | — | — | 0017_sync_missing_tables |
| confectionerIds | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| message | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| responsesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "price_inquiries_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### product_attributes  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| product_id | UUID | нет | — | → products.id cascade | 0002_marketplace |
| name | TEXT | нет | — | — | 0002_marketplace |
| value | TEXT | нет | — | — | 0002_marketplace |
| price_modifier | INTEGER | да | 0 | — | 0002_marketplace |
| sort_order | INTEGER | да | 0 | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |

**FK:**
- (product_id) → products(id) cascade [0002_marketplace]

**Индексы:** idx_product_attributes_product

### product_categories  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| slug | TEXT | нет | — | — | 0002_marketplace |
| name | TEXT | нет | — | — | 0002_marketplace |
| icon | TEXT | да | — | — | 0002_marketplace |
| description | TEXT | да | — | — | 0002_marketplace |
| parent_id | UUID | да | — | → product_categories.id set null | 0002_marketplace |
| group_name | TEXT | да | 'Кондитерские изделия' | — | 0002_marketplace |
| link | TEXT | да | — | — | 0002_marketplace |
| sort_order | INTEGER | да | 0 | — | 0002_marketplace |
| is_active | BOOLEAN | да | TRUE | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |

**FK:**
- (parent_id) → product_categories(id) set null [0002_marketplace]

**Индексы:** idx_categories_slug, idx_categories_parent

### product_favorites  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| user_id | UUID | нет | — | → auth.users.id cascade | 0002_marketplace |
| product_id | UUID | нет | — | → products.id cascade | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| UNIQUE | (user_id, product_id) | да | — | — | 0002_marketplace |

**FK:**
- (user_id) → auth.users(id) cascade [0002_marketplace]
- (product_id) → products(id) cascade [0002_marketplace]

**Индексы:** idx_favorites_user, idx_favorites_product

### product_images  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| product_id | UUID | нет | — | → products.id cascade | 0002_marketplace |
| url | TEXT | нет | — | — | 0002_marketplace |
| alt_text | TEXT | да | — | — | 0002_marketplace |
| sort_order | INTEGER | да | 0 | — | 0002_marketplace |
| is_primary | BOOLEAN | да | FALSE | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |

**FK:**
- (product_id) → products(id) cascade [0002_marketplace]

**Индексы:** idx_product_images_product, idx_product_images_primary

### product_media  (создана: 0052_product_card_media; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0052_product_card_media |
| product_id | uuid | нет | — | → products.id cascade | 0052_product_card_media |
| media_type | text | нет | — | — | 0052_product_card_media |
| storage_path | text | нет | — | — | 0052_product_card_media |
| original_filename | text | да | — | — | 0052_product_card_media |
| mime_type | text | нет | — | — | 0052_product_card_media |
| file_size | integer | нет | — | — | 0052_product_card_media |
| width | integer | да | — | — | 0052_product_card_media |
| height | integer | да | — | — | 0052_product_card_media |
| duration_seconds | integer | да | — | — | 0052_product_card_media |
| sort_order | integer | нет | 0 | — | 0052_product_card_media |
| status | text | нет | 'pending' | — | 0052_product_card_media |
| is_cover | boolean | нет | false | — | 0052_product_card_media |
| uploaded_by | uuid | да | — | → auth.users.id set null | 0052_product_card_media |
| uploaded_at | timestamptz | нет | now() | — | 0052_product_card_media |
| moderated_by | uuid | да | — | → auth.users.id set null | 0052_product_card_media |
| moderated_at | timestamptz | да | — | — | 0052_product_card_media |
| moderation_comment | text | да | — | — | 0052_product_card_media |
| created_at | timestamptz | нет | now() | — | 0052_product_card_media |
| updated_at | timestamptz | нет | now() | — | 0052_product_card_media |

**FK:**
- (product_id) → products(id) cascade [0052_product_card_media]
- (uploaded_by) → auth.users(id) set null [0052_product_card_media]
- (moderated_by) → auth.users(id) set null [0052_product_card_media]

**Триггеры:**
- trg_product_media_limit: BEFORE INSERT INSERT → public.fn_product_media_limit [0052_product_card_media]
- trg_product_media_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0052_product_card_media]

**Индексы:** idx_product_media_list, idx_product_media_status, uq_product_media_cover

### product_price_audit  (создана: 0083_product_price_history; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0083_product_price_history |
| product_id | uuid | да | — | — | 0083_product_price_history |
| history_id | uuid | да | — | — | 0083_product_price_history |
| action | TEXT | нет | — | — | 0083_product_price_history |
| actor_id | uuid | да | — | — | 0083_product_price_history |
| details | jsonb | да | — | — | 0083_product_price_history |
| created_at | timestamptz | нет | now() | — | 0083_product_price_history |

**Индексы:** idx_product_price_audit_product

### product_price_history  (создана: 0083_product_price_history; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0083_product_price_history |
| product_id | uuid | нет | — | → products.id cascade | 0083_product_price_history |
| product_variant_id | uuid | да | — | → product_variants.id cascade | 0083_product_price_history |
| amount | INTEGER | нет | — | — | 0083_product_price_history |
| currency | TEXT | нет | 'RUB' | — | 0083_product_price_history |
| effective_from | TIMESTAMPTZ | нет | — | — | 0083_product_price_history |
| effective_to | TIMESTAMPTZ | да | — | — | 0083_product_price_history |
| reason | TEXT | нет | — | — | 0083_product_price_history |
| comment | TEXT | да | — | — | 0083_product_price_history |
| source | TEXT | нет | 'confectioner_ui' | — | 0083_product_price_history |
| previous_version_id | uuid | да | — | → product_price_history.id | 0083_product_price_history |
| cost_snapshot_rub | INTEGER | да | — | — | 0083_product_price_history |
| idempotency_key | TEXT | да | — | — | 0083_product_price_history |
| created_by | uuid | нет | — | — | 0083_product_price_history |
| created_at | timestamptz | нет | now() | — | 0083_product_price_history |
| CONSTRAINT | product_price_history_range_check | да | — | — | 0083_product_price_history |

**FK:**
- (product_id) → products(id) cascade [0083_product_price_history]
- (product_variant_id) → product_variants(id) cascade [0083_product_price_history]
- (previous_version_id) → product_price_history(id)  [0083_product_price_history]

**Индексы:** uq_product_price_history_idempotency, idx_product_price_history_lookup

### product_reviews  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| product_id | UUID | нет | — | → products.id cascade | 0002_marketplace |
| user_id | UUID | нет | — | → auth.users.id cascade | 0002_marketplace |
| rating | INTEGER | нет | — | — | 0002_marketplace |
| text | TEXT | да | — | — | 0002_marketplace |
| pros | TEXT | да | — | — | 0002_marketplace |
| cons | TEXT | да | — | — | 0002_marketplace |
| status | TEXT | да | 'pending' | — | 0002_marketplace |
| moderated_by | UUID | да | — | → auth.users.id | 0002_marketplace |
| moderated_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| helpful_count | INTEGER | да | 0 | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| UNIQUE | (product_id, user_id) | да | — | — | 0002_marketplace |
| order_id | UUID | да | — | → orders.id set null | 0057_order_reviews |
| photos | JSONB | да | '[]'::jsonb | — | 0057_order_reviews |

**FK:**
- (product_id) → products(id) cascade [0002_marketplace]
- (user_id) → auth.users(id) cascade [0002_marketplace]
- (moderated_by) → auth.users(id)  [0002_marketplace]
- (order_id) → orders(id) set null [0057_order_reviews]

**Триггеры:**
- product_reviews_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]
- product_reviews_update_rating: AFTER INSERT OR UPDATE OR DELETE INSERT,UPDATE,DELETE → public.update_product_rating [0002_marketplace]

**Индексы:** idx_reviews_product, idx_reviews_user, idx_reviews_status, idx_reviews_approved_helpful, idx_reviews_order, uq_product_reviews_order

### product_slices  (создана: 0017_sync_missing_tables; RLS: включён; политик: 4; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| fillingName | TEXT | нет | — | — | 0017_sync_missing_tables |
| image | TEXT | да | — | — | 0017_sync_missing_tables |
| config | JSONB | да | — | — | 0017_sync_missing_tables |
| caption | TEXT | да | — | — | 0017_sync_missing_tables |
| sortOrder | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "product_slices_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

**Индексы:** idx_product_slices_product_sort_created

**RLS-политики:** product_slices_select_visible, product_slices_insert_owner, product_slices_update_owner, product_slices_delete_owner

### product_variants  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| product_id | UUID | нет | — | → products.id cascade | 0006_products_extended |
| name | TEXT | нет | — | — | 0006_products_extended |
| weight_grams | INTEGER | да | — | — | 0006_products_extended |
| price_modifier | INTEGER | да | 0 | — | 0006_products_extended |
| sku | TEXT | да | — | — | 0006_products_extended |
| in_stock | BOOLEAN | да | TRUE | — | 0006_products_extended |
| is_default | BOOLEAN | да | FALSE | — | 0006_products_extended |
| sort_order | INTEGER | да | 0 | — | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |

**FK:**
- (product_id) → products(id) cascade [0006_products_extended]

**Триггеры:**
- product_variants_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0006_products_extended]

**Индексы:** idx_product_variants_product, idx_product_variants_default

### product_videos  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| product_id | UUID | нет | — | → products.id cascade | 0006_products_extended |
| video_url | TEXT | нет | — | — | 0006_products_extended |
| poster_url | TEXT | да | — | — | 0006_products_extended |
| title | TEXT | да | — | — | 0006_products_extended |
| description | TEXT | да | — | — | 0006_products_extended |
| duration_seconds | INTEGER | да | — | — | 0006_products_extended |
| is_primary | BOOLEAN | да | FALSE | — | 0006_products_extended |
| sort_order | INTEGER | да | 0 | — | 0006_products_extended |
| status | TEXT | да | 'processing' | — | 0006_products_extended |
| views_count | INTEGER | да | 0 | — | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |

**FK:**
- (product_id) → products(id) cascade [0006_products_extended]

**Триггеры:**
- product_videos_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0006_products_extended]

**Индексы:** idx_product_videos_product, idx_product_videos_primary

### products  (создана: 0002_marketplace; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0002_marketplace |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0002_marketplace |
| category_id | UUID | да | — | → product_categories.id set null | 0002_marketplace |
| slug | TEXT | нет | — | — | 0002_marketplace |
| title | TEXT | нет | — | — | 0002_marketplace |
| description | TEXT | да | — | — | 0002_marketplace |
| long_description | TEXT | да | — | — | 0002_marketplace |
| price | INTEGER | нет | — | — | 0002_marketplace |
| old_price | INTEGER | да | — | — | 0002_marketplace |
| currency | TEXT | да | 'RUB' | — | 0002_marketplace |
| weight_grams | INTEGER | да | — | — | 0002_marketplace |
| servings | INTEGER | да | — | — | 0002_marketplace |
| tags | TEXT[] | да | '{}' | — | 0002_marketplace |
| dietary_features | TEXT[] | да | '{}' | — | 0002_marketplace |
| status | TEXT | да | 'draft' | — | 0002_marketplace |
| is_featured | BOOLEAN | да | FALSE | — | 0002_marketplace |
| views_count | INTEGER | да | 0 | — | 0002_marketplace |
| sales_count | INTEGER | да | 0 | — | 0002_marketplace |
| rating_average | DECIMAL(3, 2) | да | 0 | — | 0002_marketplace |
| reviews_count | INTEGER | да | 0 | — | 0002_marketplace |
| published_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0002_marketplace |
| deleted_at | TIMESTAMPTZ | да | — | — | 0002_marketplace |
| search_vector | tsvector GENERATED ALWAYS AS ( to_tsvector('russian', coales | да | — | — | 0002_marketplace |
| images | text[] | да | '{}' | — | 0040_local_runtime |
| fillings | jsonb | да | '[]'::jsonb | — | 0043_additive_schema_alignment |
| model_url | text | да | — | — | 0043_additive_schema_alignment |
| model_usdz_url | text | да | — | — | 0043_additive_schema_alignment |
| ar_enabled | boolean | да | false | — | 0043_additive_schema_alignment |
| short_description | text, ADD COLUMN IF NOT EXISTS diameter_cm numeric(6,2), ADD | нет | — | → recipes.id set null | 0052_product_card_media |

**FK:**
- (confectioner_id) → auth.users(id) cascade [0002_marketplace]
- (category_id) → product_categories(id) set null [0002_marketplace]
- (short_description) → recipes(id) set null [0052_product_card_media]

**Триггеры:**
- products_updated_at: BEFORE UPDATE UPDATE → public.handle_marketplace_updated_at [0002_marketplace]

**Индексы:** idx_products_confectioner, idx_products_category, idx_products_status, idx_products_featured, idx_products_price, idx_products_tags, idx_products_dietary, idx_products_search, idx_products_title_trgm, idx_products_category_active, idx_products_status_created, idx_products_status_reviews

### profiles  (создана: 0001_init; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | — | → auth.users.id cascade | 0001_init |
| email | TEXT | нет | — | — | 0001_init |
| name | TEXT | да | — | — | 0001_init |
| phone | TEXT | да | — | — | 0001_init |
| avatar_url | TEXT | да | — | — | 0001_init |
| bio | TEXT | да | — | — | 0001_init |
| city | TEXT | да | — | — | 0001_init |
| is_blocked | BOOLEAN | да | FALSE | — | 0001_init |
| blocked_reason | TEXT | да | — | — | 0001_init |
| blocked_at | TIMESTAMPTZ | да | — | — | 0001_init |
| loyalty_level | loyalty_level | да | 'BRONZE' | — | 0001_init |
| bonus_balance | INTEGER | да | 0 | — | 0001_init |
| account_type | account_type | да | 'individual' | — | 0001_init |
| default_delivery_address | TEXT | да | — | — | 0001_init |
| dietary_restrictions | TEXT[] | да | — | — | 0001_init |
| allergens | TEXT[] | да | — | — | 0001_init |
| preferred_payment_method | TEXT | да | — | — | 0001_init |
| birth_date | DATE | да | — | — | 0001_init |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0001_init |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0001_init |
| deleted_at | TIMESTAMPTZ | да | — | — | 0001_init |
| password_hash | TEXT, ADD COLUMN IF NOT EXISTS legal_info JSONB, ADD COLUMN  | нет | — | — | 0028_profiles_registration_columns |
| is_bot | boolean | да | false | — | 0040_local_runtime |
| bot_role | text | да | — | — | 0040_local_runtime |
| notify_prefs | jsonb | нет | '{}'::jsonb | — | 0042_profile_notify_prefs |

**FK:**
- (id) → auth.users(id) cascade [0001_init]

**Триггеры:**
- profiles_updated_at: BEFORE UPDATE UPDATE → public.handle_updated_at [0001_init]

**Индексы:** idx_profiles_notify_prefs

### promo_campaigns  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| code | TEXT | нет | — | — | 0017_sync_missing_tables |
| name | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| discountType | TEXT | нет | 'percent' | — | 0017_sync_missing_tables |
| value | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| startDate | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| endDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| maxUses | INTEGER | да | — | — | 0017_sync_missing_tables |
| usedCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "promo_campaigns_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### promo_code_usages  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| promo_code_id | UUID | нет | — | → promo_codes.id cascade | 0005_crm_cms |
| user_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| order_id | UUID | да | — | → orders.id set null | 0005_crm_cms |
| discount_amount | INTEGER | нет | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| UNIQUE | (promo_code_id, user_id, order_id) | да | — | — | 0005_crm_cms |

**FK:**
- (promo_code_id) → promo_codes(id) cascade [0005_crm_cms]
- (user_id) → auth.users(id) cascade [0005_crm_cms]
- (order_id) → orders(id) set null [0005_crm_cms]

**Индексы:** idx_promo_usages_code, idx_promo_usages_user

### promo_codes  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| code | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| type | TEXT | нет | 'percent' | — | 0005_crm_cms |
| value | INTEGER | нет | 0 | — | 0005_crm_cms |
| min_order_amount | INTEGER | да | 0 | — | 0005_crm_cms |
| max_uses | INTEGER | да | — | — | 0005_crm_cms |
| used_count | INTEGER | да | 0 | — | 0005_crm_cms |
| valid_from | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| valid_to | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| applies_to | TEXT | да | 'all' | — | 0005_crm_cms |
| target_id | UUID | да | — | — | 0005_crm_cms |
| is_active | BOOLEAN | да | TRUE | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**Триггеры:**
- promo_codes_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_promo_code, idx_promo_active

### promotions  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| value | DOUBLE PRECISION | да | — | — | 0017_sync_missing_tables |
| promoCode | TEXT | да | — | — | 0017_sync_missing_tables |
| minOrderAmount | INTEGER | да | — | — | 0017_sync_missing_tables |
| startDate | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| endDate | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| cities | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| isPromoted | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| promotedUntil | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| promotionBudget | INTEGER | да | — | — | 0017_sync_missing_tables |
| image | TEXT | да | — | — | 0017_sync_missing_tables |
| views | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| clicks | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| conversions | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| usedCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "promotions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### purchase_draft_items  (создана: 0053_ops_center; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0053_ops_center |
| draft_id | uuid | нет | — | → purchase_drafts.id cascade | 0053_ops_center |
| inventory_item_id | uuid | да | — | → inventory_items.id set null | 0053_ops_center |
| name | text | нет | — | — | 0053_ops_center |
| quantity | numeric(12,2) | нет | — | — | 0053_ops_center |
| unit | text | нет | — | — | 0053_ops_center |
| estimated_cost | integer | да | — | — | 0053_ops_center |
| supplier | text | да | — | — | 0053_ops_center |

**FK:**
- (draft_id) → purchase_drafts(id) cascade [0053_ops_center]
- (inventory_item_id) → inventory_items(id) set null [0053_ops_center]

**Индексы:** idx_purchase_draft_items_draft

### purchase_drafts  (создана: 0053_ops_center; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0053_ops_center |
| owner_id | uuid | нет | — | → auth.users.id cascade | 0053_ops_center |
| status | text | нет | 'draft' | — | 0053_ops_center |
| source | text | нет | 'manual' | — | 0053_ops_center |
| note | text | да | — | — | 0053_ops_center |
| created_at | timestamptz | нет | now() | — | 0053_ops_center |
| updated_at | timestamptz | нет | now() | — | 0053_ops_center |
| expected_eta | timestamptz | да | — | — | 0054_order_lifecycle_capacity |

**FK:**
- (owner_id) → auth.users(id) cascade [0053_ops_center]

**Индексы:** idx_purchase_drafts_owner

### purchase_order_items  (создана: 0064a_supplier_procurement; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0064a_supplier_procurement |
| order_id | UUID | нет | — | → purchase_orders.id cascade | 0064a_supplier_procurement |
| product_id | UUID | нет | — | → supplier_products.id | 0064a_supplier_procurement |
| product_name | TEXT | нет | — | — | 0064a_supplier_procurement |
| unit | TEXT | нет | — | — | 0064a_supplier_procurement |
| quantity | INTEGER | нет | — | — | 0064a_supplier_procurement |
| confirmed_quantity | INTEGER | да | — | — | 0064a_supplier_procurement |
| unit_price | INTEGER | нет | — | — | 0064a_supplier_procurement |
| line_total | INTEGER | нет | — | — | 0064a_supplier_procurement |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |

**FK:**
- (order_id) → purchase_orders(id) cascade [0064a_supplier_procurement]
- (product_id) → supplier_products(id)  [0064a_supplier_procurement]

**Индексы:** idx_po_items_order

### purchase_order_status_history  (создана: 0064a_supplier_procurement; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0064a_supplier_procurement |
| order_id | UUID | нет | — | → purchase_orders.id cascade | 0064a_supplier_procurement |
| from_status | TEXT | да | — | — | 0064a_supplier_procurement |
| to_status | TEXT | нет | — | — | 0064a_supplier_procurement |
| changed_by | UUID | да | — | → auth.users.id set null | 0064a_supplier_procurement |
| changed_by_role | TEXT | да | — | — | 0064a_supplier_procurement |
| comment | TEXT | да | — | — | 0064a_supplier_procurement |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |

**FK:**
- (order_id) → purchase_orders(id) cascade [0064a_supplier_procurement]
- (changed_by) → auth.users(id) set null [0064a_supplier_procurement]

**Индексы:** idx_po_history_order

### purchase_orders  (создана: 0064a_supplier_procurement; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0064a_supplier_procurement |
| number | TEXT | нет | — | — | 0064a_supplier_procurement |
| buyer_id | UUID | нет | — | → auth.users.id cascade | 0064a_supplier_procurement |
| supplier_id | UUID | нет | — | → auth.users.id cascade | 0064a_supplier_procurement |
| status | public.purchase_order_status | нет | 'SUBMITTED' | — | 0064a_supplier_procurement |
| buyer_comment | TEXT | да | — | — | 0064a_supplier_procurement |
| supplier_comment | TEXT | да | — | — | 0064a_supplier_procurement |
| rejection_reason | TEXT | да | — | — | 0064a_supplier_procurement |
| delivery_method | TEXT | нет | 'delivery' | — | 0064a_supplier_procurement |
| delivery_address | TEXT | да | — | — | 0064a_supplier_procurement |
| requested_delivery_date | DATE | да | — | — | 0064a_supplier_procurement |
| promised_shipment_date | DATE | да | — | — | 0064a_supplier_procurement |
| subtotal | INTEGER | нет | 0 | — | 0064a_supplier_procurement |
| confirmed_subtotal | INTEGER | да | — | — | 0064a_supplier_procurement |
| currency | TEXT | нет | 'RUB' | — | 0064a_supplier_procurement |
| source_order_id | TEXT | да | — | — | 0064a_supplier_procurement |
| idempotency_key | UUID | да | — | — | 0064a_supplier_procurement |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |
| confirmed_at | TIMESTAMPTZ | да | — | — | 0064a_supplier_procurement |
| rejected_at | TIMESTAMPTZ | да | — | — | 0064a_supplier_procurement |
| shipped_at | TIMESTAMPTZ | да | — | — | 0064a_supplier_procurement |
| delivered_at | TIMESTAMPTZ | да | — | — | 0064a_supplier_procurement |
| cancelled_at | TIMESTAMPTZ | да | — | — | 0064a_supplier_procurement |

**FK:**
- (buyer_id) → auth.users(id) cascade [0064a_supplier_procurement]
- (supplier_id) → auth.users(id) cascade [0064a_supplier_procurement]

**Индексы:** idx_purchase_orders_buyer, idx_purchase_orders_supplier, idx_purchase_orders_status, uq_purchase_orders_idempotency

### push_subscriptions  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| endpoint | TEXT | нет | — | — | 0010_extended_catalog |
| keys | JSONB | нет | — | — | 0010_extended_catalog |
| is_active | BOOLEAN | да | TRUE | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]

**Индексы:** idx_push_subs_user

### quality_inspector_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| certificates | JSONB | да | — | — | 0017_sync_missing_tables |
| inspectionsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| region | TEXT | да | — | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "quality_inspector_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### quote_requests  (создана: 0023_pricing_components; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0023_pricing_components |
| customer_id | UUID | да | — | → auth.users.id set null | 0023_pricing_components |
| customer_name | TEXT | да | — | — | 0023_pricing_components |
| customer_avatar | TEXT | да | — | — | 0023_pricing_components |
| product_type | TEXT | да | — | — | 0023_pricing_components |
| product_type_label | TEXT | да | — | — | 0023_pricing_components |
| event_type | TEXT | да | — | — | 0023_pricing_components |
| base | TEXT | да | — | — | 0023_pricing_components |
| filling | TEXT | да | — | — | 0023_pricing_components |
| filling_id | TEXT | да | — | — | 0023_pricing_components |
| coating | TEXT | да | — | — | 0023_pricing_components |
| decorations | TEXT[] | да | '{}' | — | 0023_pricing_components |
| dietary | TEXT[] | да | '{}' | — | 0023_pricing_components |
| servings | INTEGER | да | — | — | 0023_pricing_components |
| quantity | INTEGER | да | — | — | 0023_pricing_components |
| tiers | INTEGER | да | 1 | — | 0023_pricing_components |
| shape | TEXT | да | — | — | 0023_pricing_components |
| inscription | TEXT | да | — | — | 0023_pricing_components |
| comment | TEXT | да | — | — | 0023_pricing_components |
| city | TEXT | нет | — | — | 0023_pricing_components |
| delivery_date | TEXT | да | — | — | 0023_pricing_components |
| delivery_type | TEXT | да | 'delivery' | — | 0023_pricing_components |
| address | TEXT | да | — | — | 0023_pricing_components |
| discount_requested | BOOLEAN | да | FALSE | — | 0023_pricing_components |
| discount_percent | INTEGER | да | 0 | — | 0023_pricing_components |
| discount_comment | TEXT | да | — | — | 0023_pricing_components |
| estimated_price | INTEGER | нет | 0 | — | 0023_pricing_components |
| estimated_delivery_cost | INTEGER | нет | 0 | — | 0023_pricing_components |
| confectioner_ids | TEXT[] | нет | '{}' | — | 0023_pricing_components |
| status | TEXT | нет | 'pending' | — | 0023_pricing_components |
| expires_at | TIMESTAMPTZ | нет | NOW() + INTERVAL '48 hours' | — | 0023_pricing_components |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0023_pricing_components |

**FK:**
- (customer_id) → auth.users(id) set null [0023_pricing_components]

**Индексы:** idx_quote_customer, idx_quote_confectioners, idx_quote_status, idx_quote_city, idx_quote_created, idx_quote_status_created

### recipe_acceptances  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| rating | INTEGER | да | — | — | 0010_extended_catalog |
| comment | TEXT | да | — | — | 0010_extended_catalog |
| photo_url | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| UNIQUE | (recipe_id, user_id) | да | — | — | 0010_extended_catalog |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0092_recipe_acceptances_canonical |
| price_from | INTEGER | нет | — | — | 0092_recipe_acceptances_canonical |
| price_to | INTEGER | да | — | — | 0092_recipe_acceptances_canonical |
| prep_days | INTEGER | нет | 3 | — | 0092_recipe_acceptances_canonical |
| delivery | BOOLEAN | нет | true | — | 0092_recipe_acceptances_canonical |
| self_pickup | BOOLEAN | нет | true | — | 0092_recipe_acceptances_canonical |
| notes | TEXT | да | — | — | 0092_recipe_acceptances_canonical |
| status | TEXT | нет | 'active' | — | 0092_recipe_acceptances_canonical |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0092_recipe_acceptances_canonical |

**FK:**
- (recipe_id) → recipes(id) cascade [0010_extended_catalog]
- (user_id) → auth.users(id) cascade [0010_extended_catalog]
- (recipe_id) → recipes(id) cascade [0092_recipe_acceptances_canonical]
- (confectioner_id) → auth.users(id) cascade [0092_recipe_acceptances_canonical]

**Индексы:** idx_recipe_acceptances_recipe, idx_recipe_acceptances_confectioner, idx_recipe_acceptances_status

### recipe_card_cost_history  (создана: 0070_recipe_production_contour; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0070_recipe_production_contour |
| card_id | UUID | нет | — | → recipe_production_cards.id cascade | 0070_recipe_production_contour |
| card_version_id | UUID | нет | — | → recipe_production_card_versions.id restrict | 0070_recipe_production_contour |
| computed_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| cost_per_unit_rub | INTEGER | нет | — | — | 0070_recipe_production_contour |
| cost_per_batch_rub | INTEGER | нет | — | — | 0070_recipe_production_contour |
| breakdown | JSONB | нет | '{}'::jsonb | — | 0070_recipe_production_contour |
| price_basis | TEXT | нет | — | — | 0070_recipe_production_contour |
| created_by | UUID | да | — | → auth.users.id set null | 0070_recipe_production_contour |
| created_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |

**FK:**
- (card_id) → recipe_production_cards(id) cascade [0070_recipe_production_contour]
- (card_version_id) → recipe_production_card_versions(id) restrict [0070_recipe_production_contour]
- (created_by) → auth.users(id) set null [0070_recipe_production_contour]

**Индексы:** idx_recipe_card_cost_history_version

### recipe_cook_logs  (создана: 0092_recipe_acceptances_canonical; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|

**Индексы:** idx_recipe_cook_logs_recipe, idx_recipe_cook_logs_user

### recipe_ingredient_substitutes  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| ingredient_id | UUID | нет | — | → recipe_ingredients.id cascade | 0066_recipe_children |
| name | TEXT | нет | — | — | 0066_recipe_children |
| qty | NUMERIC(12,3) | да | — | — | 0066_recipe_children |
| unit | TEXT | да | — | — | 0066_recipe_children |
| position | INT | да | — | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |

**FK:**
- (ingredient_id) → recipe_ingredients(id) cascade [0066_recipe_children]

**Индексы:** idx_recipe_ingredient_substitutes_ingredient

### recipe_ingredients  (создана: 0053_ops_center; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | uuid_generate_v4() | — | 0053_ops_center |
| recipe_id | uuid | нет | — | → recipes.id cascade | 0053_ops_center |
| name | text | нет | — | — | 0053_ops_center |
| qty | numeric(12,3) | нет | — | — | 0053_ops_center |
| unit | text | нет | — | — | 0053_ops_center |
| inventory_item_id | uuid | да | — | → inventory_items.id set null | 0053_ops_center |
| sort_order | integer | нет | 0 | — | 0053_ops_center |
| created_at | timestamptz | нет | now() | — | 0053_ops_center |
| display_qty | TEXT, ADD COLUMN IF NOT EXISTS is_optional BOOLEAN | нет | — | — | 0067_recipe_ingredients_normalization |

**FK:**
- (recipe_id) → recipes(id) cascade [0053_ops_center]
- (inventory_item_id) → inventory_items(id) set null [0053_ops_center]

**Индексы:** idx_recipe_ingredients_recipe

### recipe_marketplace  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| author_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| title | VARCHAR(200) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| slug | VARCHAR(220) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| description | TEXT | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| base_price | NUMERIC(10,2) | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| is_premium | BOOLEAN | нет | FALSE | — | 0012_new_roles_recipes_loyalty_ai |
| premium_price | NUMERIC(8,2) | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| royalty_rate | NUMERIC(3,2) | нет | 0.05 | — | 0012_new_roles_recipes_loyalty_ai |
| cooking_time_min | INT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| difficulty | SMALLINT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| tags | TEXT[] | да | '{}' | — | 0012_new_roles_recipes_loyalty_ai |
| preview_image | TEXT | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| steps_json | JSONB | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| ingredients_json | JSONB | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| views | INT | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| purchases_count | INT | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| rating | NUMERIC(2,1) | нет | 0 | — | 0012_new_roles_recipes_loyalty_ai |
| is_published | BOOLEAN | нет | FALSE | — | 0012_new_roles_recipes_loyalty_ai |
| published_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| recipe_id | UUID | да | — | — | 0068_recipe_marketplace_bridge |

**FK:**
- (author_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]

**Триггеры:**
- trg_recipe_marketplace_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0012_new_roles_recipes_loyalty_ai]
- trg_recipe_marketplace_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0067a_repair_updated_at_triggers]

**Индексы:** idx_recipe_marketplace_author, idx_recipe_marketplace_slug, idx_recipe_marketplace_tags, idx_recipe_marketplace_published, uq_recipe_marketplace_active_recipe

### recipe_media  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0066_recipe_children |
| type | TEXT | нет | — | — | 0066_recipe_children |
| url | TEXT | нет | — | — | 0066_recipe_children |
| storage_path | TEXT | да | — | — | 0066_recipe_children |
| position | INT | да | — | — | 0066_recipe_children |
| caption | TEXT | да | — | — | 0066_recipe_children |
| origin | TEXT | нет | 'author_upload' | — | 0066_recipe_children |
| ai_generated | BOOLEAN | нет | false | — | 0066_recipe_children |
| step_id | UUID | да | — | — | 0066_recipe_children |
| alt_text | TEXT | да | — | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |

**FK:**
- (recipe_id) → recipes(id) cascade [0066_recipe_children]
- (step_id, recipe_id) → recipe_steps(id, recipe_id) cascade [0066_recipe_children]

**Индексы:** idx_recipe_media_recipe, idx_recipe_media_ai_generated

### recipe_production_batches  (создана: 0070_recipe_production_contour; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0070_recipe_production_contour |
| card_version_id | UUID | нет | — | → recipe_production_card_versions.id restrict | 0070_recipe_production_contour |
| owner_id | UUID | нет | — | → auth.users.id restrict | 0070_recipe_production_contour |
| order_id | UUID | да | — | → orders.id set null | 0070_recipe_production_contour |
| planned_qty | NUMERIC(12,3) | нет | — | — | 0070_recipe_production_contour |
| planned_unit | TEXT | нет | — | — | 0070_recipe_production_contour |
| status | TEXT | нет | 'planned' | — | 0070_recipe_production_contour |
| notes | TEXT | да | — | — | 0070_recipe_production_contour |
| created_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |

**FK:**
- (card_version_id) → recipe_production_card_versions(id) restrict [0070_recipe_production_contour]
- (owner_id) → auth.users(id) restrict [0070_recipe_production_contour]
- (order_id) → orders(id) set null [0070_recipe_production_contour]

**Индексы:** idx_recipe_production_batches_version, idx_recipe_production_batches_owner

### recipe_production_card_versions  (создана: 0070_recipe_production_contour; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0070_recipe_production_contour |
| card_id | UUID | нет | — | → recipe_production_cards.id cascade | 0070_recipe_production_contour |
| version_no | INT | нет | — | — | 0070_recipe_production_contour |
| snapshot | JSONB | нет | — | — | 0070_recipe_production_contour |
| approved_by | UUID | да | — | → auth.users.id set null | 0070_recipe_production_contour |
| approved_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| created_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| CONSTRAINT | uq_recipe_production_card_versions  (card_id, version_no) | да | — | — | 0070_recipe_production_contour |

**FK:**
- (card_id) → recipe_production_cards(id) cascade [0070_recipe_production_contour]
- (approved_by) → auth.users(id) set null [0070_recipe_production_contour]

**Индексы:** idx_recipe_production_card_versions_card

### recipe_production_cards  (создана: 0070_recipe_production_contour; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0070_recipe_production_contour |
| owner_id | UUID | нет | — | → auth.users.id cascade | 0070_recipe_production_contour |
| recipe_id | UUID | нет | — | → recipes.id restrict | 0070_recipe_production_contour |
| recipe_version_id | UUID | да | — | → recipe_versions.id restrict | 0070_recipe_production_contour |
| product_id | UUID | да | — | → products.id set null | 0070_recipe_production_contour |
| title | TEXT | нет | — | — | 0070_recipe_production_contour |
| status | TEXT | нет | 'draft' | — | 0070_recipe_production_contour |
| approved_by | UUID | да | — | → auth.users.id set null | 0070_recipe_production_contour |
| approved_at | TIMESTAMPTZ | да | — | — | 0070_recipe_production_contour |
| batch_yield_qty | NUMERIC(12,3) | да | — | — | 0070_recipe_production_contour |
| batch_yield_unit | TEXT | да | — | — | 0070_recipe_production_contour |
| portions_per_batch | INT | да | — | — | 0070_recipe_production_contour |
| created_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |
| CONSTRAINT | uq_recipe_production_cards_owner_product
     (owner_id, pro | да | — | — | 0070_recipe_production_contour |

**FK:**
- (owner_id) → auth.users(id) cascade [0070_recipe_production_contour]
- (recipe_id) → recipes(id) restrict [0070_recipe_production_contour]
- (recipe_version_id) → recipe_versions(id) restrict [0070_recipe_production_contour]
- (product_id) → products(id) set null [0070_recipe_production_contour]
- (approved_by) → auth.users(id) set null [0070_recipe_production_contour]

**Индексы:** idx_recipe_production_cards_owner, idx_recipe_production_cards_recipe

### recipe_production_ingredients  (создана: 0070_recipe_production_contour; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0070_recipe_production_contour |
| card_id | UUID | нет | — | → recipe_production_cards.id cascade | 0070_recipe_production_contour |
| source_ingredient_id | UUID | да | — | → recipe_ingredients.id set null | 0070_recipe_production_contour |
| inventory_item_id | UUID | да | — | → inventory_items.id restrict | 0070_recipe_production_contour |
| qty_per_unit | NUMERIC(12,3) | нет | — | — | 0070_recipe_production_contour |
| qty_per_batch | NUMERIC(12,3) | да | — | — | 0070_recipe_production_contour |
| unit | TEXT | нет | — | — | 0070_recipe_production_contour |
| brutto_qty | NUMERIC(12,3) | да | — | — | 0070_recipe_production_contour |
| waste_pct | NUMERIC(5,2) | нет | 0 | — | 0070_recipe_production_contour |
| is_optional | BOOLEAN | нет | false | — | 0070_recipe_production_contour |
| created_at | TIMESTAMPTZ | нет | now() | — | 0070_recipe_production_contour |

**FK:**
- (card_id) → recipe_production_cards(id) cascade [0070_recipe_production_contour]
- (source_ingredient_id) → recipe_ingredients(id) set null [0070_recipe_production_contour]
- (inventory_item_id) → inventory_items(id) restrict [0070_recipe_production_contour]

**Индексы:** idx_recipe_production_ingredients_card

### recipe_purchases  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| recipe_id | UUID | нет | — | → recipe_marketplace.id cascade | 0012_new_roles_recipes_loyalty_ai |
| buyer_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| price_paid | NUMERIC(10,2) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| royalty_amount | NUMERIC(10,2) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| commission_amount | NUMERIC(10,2) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| payment_id | UUID | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| is_active | BOOLEAN | нет | TRUE | — | 0012_new_roles_recipes_loyalty_ai |
| expires_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| CONSTRAINT | chk_recipe_purchase_payment | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| recipe_version_id | UUID | да | — | — | 0072_recipe_purchases_entitlement |

**FK:**
- (recipe_id) → recipe_marketplace(id) cascade [0012_new_roles_recipes_loyalty_ai]
- (buyer_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]

**Индексы:** idx_recipe_purchases_recipe, idx_recipe_purchases_buyer, idx_recipe_purchases_active, idx_recipe_purchases_payment, uq_recipe_purchases_recipe_buyer

### recipe_sources  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0066_recipe_children |
| source_type | TEXT | нет | — | — | 0066_recipe_children |
| source_url | TEXT | да | — | — | 0066_recipe_children |
| source_author | TEXT | да | — | — | 0066_recipe_children |
| source_published_at | TIMESTAMPTZ | да | — | — | 0066_recipe_children |
| imported_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |
| import_method | TEXT | да | — | — | 0066_recipe_children |
| raw_payload | JSONB | да | — | — | 0066_recipe_children |
| rights_confirmed | BOOLEAN | нет | false | — | 0066_recipe_children |
| rights_note | TEXT | да | — | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |
| CONSTRAINT | uq_recipe_sources_recipe_url  (recipe_id, source_url) | да | — | — | 0066_recipe_children |

**FK:**
- (recipe_id) → recipes(id) cascade [0066_recipe_children]

**Индексы:** idx_recipe_sources_recipe

### recipe_steps  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0066_recipe_children |
| position | INT | нет | — | — | 0066_recipe_children |
| title | TEXT | да | — | — | 0066_recipe_children |
| description | TEXT | нет | — | — | 0066_recipe_children |
| time_min | INT | да | — | — | 0066_recipe_children |
| time_max | INT | да | — | — | 0066_recipe_children |
| temperature_c | INT | да | — | — | 0066_recipe_children |
| tips | TEXT | да | — | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |
| CONSTRAINT | uq_recipe_steps_id_recipe  (id, recipe_id) | да | — | — | 0066_recipe_children |

**FK:**
- (recipe_id) → recipes(id) cascade [0066_recipe_children]

**Индексы:** idx_recipe_steps_recipe

### recipe_subscriptions  (создана: 0012_new_roles_recipes_loyalty_ai; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0012_new_roles_recipes_loyalty_ai |
| subscriber_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| author_id | UUID | нет | — | → auth.users.id cascade | 0012_new_roles_recipes_loyalty_ai |
| price_per_month | NUMERIC(8,2) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| status | VARCHAR(20) | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| current_period_start | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| current_period_end | TIMESTAMPTZ | нет | — | — | 0012_new_roles_recipes_loyalty_ai |
| next_renewal_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| cancelled_at | TIMESTAMPTZ | да | — | — | 0012_new_roles_recipes_loyalty_ai |
| created_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0012_new_roles_recipes_loyalty_ai |
| UNIQUE | (subscriber_id, author_id) | да | — | — | 0012_new_roles_recipes_loyalty_ai |

**FK:**
- (subscriber_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]
- (author_id) → auth.users(id) cascade [0012_new_roles_recipes_loyalty_ai]

**Триггеры:**
- trg_recipe_subscriptions_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0012_new_roles_recipes_loyalty_ai]
- trg_recipe_subscriptions_updated: BEFORE UPDATE UPDATE → public.update_updated_at_column [0067a_repair_updated_at_triggers]

**Индексы:** idx_recipe_subs_subscriber, idx_recipe_subs_author, idx_recipe_subs_status

### recipe_variants  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0066_recipe_children |
| title | TEXT | нет | — | — | 0066_recipe_children |
| description | TEXT | да | — | — | 0066_recipe_children |
| is_default | BOOLEAN | нет | false | — | 0066_recipe_children |
| overrides | JSONB | нет | '[]'::jsonb | — | 0066_recipe_children |
| servings | INT | да | — | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |

**FK:**
- (recipe_id) → recipes(id) cascade [0066_recipe_children]

**Индексы:** idx_recipe_variants_recipe

### recipe_versions  (создана: 0066_recipe_children; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0066_recipe_children |
| recipe_id | UUID | нет | — | → recipes.id cascade | 0066_recipe_children |
| version_no | INT | нет | — | — | 0066_recipe_children |
| created_by | UUID | да | — | → auth.users.id set null | 0066_recipe_children |
| changelog | TEXT | да | — | — | 0066_recipe_children |
| snapshot | JSONB | нет | — | — | 0066_recipe_children |
| origin | TEXT | нет | 'publish' | — | 0066_recipe_children |
| created_at | TIMESTAMPTZ | нет | now() | — | 0066_recipe_children |
| CONSTRAINT | uq_recipe_versions_recipe_version  (recipe_id, version_no) | да | — | — | 0066_recipe_children |

**FK:**
- (recipe_id) → recipes(id) cascade [0066_recipe_children]
- (created_by) → auth.users(id) set null [0066_recipe_children]

**Индексы:** idx_recipe_versions_created_by

### recipes  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| author_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| title | TEXT | нет | — | — | 0010_extended_catalog |
| description | TEXT | да | — | — | 0010_extended_catalog |
| content | TEXT | нет | — | — | 0010_extended_catalog |
| difficulty | TEXT | да | 'easy' | — | 0010_extended_catalog |
| prep_time_minutes | INTEGER | да | — | — | 0010_extended_catalog |
| cook_time_minutes | INTEGER | да | — | — | 0010_extended_catalog |
| servings | INTEGER | да | 8 | — | 0010_extended_catalog |
| calories_per_serving | INTEGER | да | — | — | 0010_extended_catalog |
| protein_g | DECIMAL(5,1) | да | — | — | 0010_extended_catalog |
| fat_g | DECIMAL(5,1) | да | — | — | 0010_extended_catalog |
| carb_g | DECIMAL(5,1) | да | — | — | 0010_extended_catalog |
| tags | TEXT[] | да | '{}' | — | 0010_extended_catalog |
| category | TEXT | да | — | — | 0010_extended_catalog |
| image_url | TEXT | да | — | — | 0010_extended_catalog |
| video_url | TEXT | да | — | — | 0010_extended_catalog |
| slug | TEXT | да | — | — | 0010_extended_catalog |
| status | TEXT | да | 'draft' | — | 0010_extended_catalog |
| views_count | INTEGER | да | 0 | — | 0010_extended_catalog |
| likes_count | INTEGER | да | 0 | — | 0010_extended_catalog |
| published_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| subtitle | TEXT, ADD COLUMN IF NOT EXISTS allergens TEXT[] | нет | false | — | 0065_recipes_content_extension |
| moderated_by | UUID | да | — | → auth.users.id set null | 0076_recipe_moderation_fields |
| moderated_at | TIMESTAMPTZ | да | — | — | 0076_recipe_moderation_fields |
| moderation_reason | TEXT | да | — | — | 0076_recipe_moderation_fields |

**FK:**
- (author_id) → auth.users(id) cascade [0010_extended_catalog]
- (moderated_by) → auth.users(id) set null [0076_recipe_moderation_fields]

**Триггеры:**
- recipes_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_recipes_author, idx_recipes_status, idx_recipes_tags, idx_recipes_status_published, idx_recipes_title_trgm

### recurring_orders  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| customerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| supplierId | TEXT | нет | — | — | 0017_sync_missing_tables |
| schedule | TEXT | нет | — | — | 0017_sync_missing_tables |
| items | JSONB | нет | — | — | 0017_sync_missing_tables |
| nextRunAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| lastRunAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "recurring_orders_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### referrals  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| referralCode | TEXT | нет | — | — | 0017_sync_missing_tables |
| totalInvited | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| activeReferrals | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| totalEarned | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| availableBalance | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "referrals_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### refresh_tokens  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| token | TEXT | нет | — | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| revokedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "refresh_tokens_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### refunds  (создана: 0009_cms_payments_extended; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0009_cms_payments_extended |
| payment_id | UUID | нет | — | → payments.id cascade | 0009_cms_payments_extended |
| order_id | UUID | нет | — | → orders.id cascade | 0009_cms_payments_extended |
| amount | INTEGER | нет | — | — | 0009_cms_payments_extended |
| reason | TEXT | да | — | — | 0009_cms_payments_extended |
| status | TEXT | нет | 'requested' | — | 0009_cms_payments_extended |
| initiated_by | UUID | нет | — | → auth.users.id set null | 0009_cms_payments_extended |
| yookassa_refund_id | TEXT | да | — | — | 0009_cms_payments_extended |
| processed_by | UUID | да | — | → auth.users.id set null | 0009_cms_payments_extended |
| processed_at | TIMESTAMPTZ | да | — | — | 0009_cms_payments_extended |
| rejection_reason | TEXT | да | — | — | 0009_cms_payments_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0009_cms_payments_extended |
| idempotency_key | text | да | — | — | 0041_refund_idempotency |

**FK:**
- (payment_id) → payments(id) cascade [0009_cms_payments_extended]
- (order_id) → orders(id) cascade [0009_cms_payments_extended]
- (initiated_by) → auth.users(id) set null [0009_cms_payments_extended]
- (processed_by) → auth.users(id) set null [0009_cms_payments_extended]

**Триггеры:**
- refunds_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0009_cms_payments_extended]

**Индексы:** idx_refunds_payment, idx_refunds_order, idx_refunds_status, uq_refunds_user_idempotency, uq_refunds_one_requested_per_payment, idx_refunds_initiated_by_created, idx_refunds_open_queue

### relationship_contexts  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| customerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| ordersCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| chatsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| relationshipType | TEXT | нет | 'new' | — | 0017_sync_missing_tables |
| preferences | JSONB | да | — | — | 0017_sync_missing_tables |
| communicationStyle | JSONB | да | — | — | 0017_sync_missing_tables |
| keyFacts | JSONB | да | — | — | 0017_sync_missing_tables |
| lastOrderId | TEXT | да | — | — | 0017_sync_missing_tables |
| lastOrderDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| trustScore | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| avgRating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "relationship_contexts_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### repeat_order_templates  (создана: 0006_products_extended; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0006_products_extended |
| user_id | UUID | нет | — | → auth.users.id cascade | 0006_products_extended |
| order_id | UUID | нет | — | → orders.id cascade | 0006_products_extended |
| name | TEXT | да | — | — | 0006_products_extended |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0006_products_extended |

**FK:**
- (user_id) → auth.users(id) cascade [0006_products_extended]
- (order_id) → orders(id) cascade [0006_products_extended]

**Индексы:** idx_repeat_templates_user

### reviews  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| rating | INTEGER | нет | — | — | 0017_sync_missing_tables |
| text | TEXT | нет | — | — | 0017_sync_missing_tables |
| images | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "reviews_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| status | text | нет | 'approved' | — | 0043_additive_schema_alignment |

**Индексы:** idx_reviews_status

### role_permissions  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| role | TEXT | нет | — | — | 0011_rbac_franchise_escrow |
| permission_id | UUID | нет | — | → permissions.id cascade | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| UNIQUE | (role, permission_id) | да | — | — | 0011_rbac_franchise_escrow |

**FK:**
- (permission_id) → permissions(id) cascade [0011_rbac_franchise_escrow]

**Индексы:** idx_role_permissions_role

### royalty_payments  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| network_id | UUID | нет | — | → franchise_networks.id cascade | 0011_rbac_franchise_escrow |
| period_month | DATE | нет | — | — | 0011_rbac_franchise_escrow |
| total_sales | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| royalty_rate | DECIMAL(4,2) | нет | — | — | 0011_rbac_franchise_escrow |
| royalty_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| status | TEXT | нет | 'pending' | — | 0011_rbac_franchise_escrow |
| paid_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

**FK:**
- (network_id) → franchise_networks(id) cascade [0011_rbac_franchise_escrow]

**Триггеры:**
- royalty_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0011_rbac_franchise_escrow]

**Индексы:** idx_royalty_network, idx_royalty_period

### scheduled_jobs  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| name | TEXT | нет | — | — | 0005_crm_cms |
| description | TEXT | да | — | — | 0005_crm_cms |
| type | TEXT | нет | — | — | 0005_crm_cms |
| function_name | TEXT | да | — | — | 0005_crm_cms |
| sql_query | TEXT | да | — | — | 0005_crm_cms |
| cron_expression | TEXT | нет | — | — | 0005_crm_cms |
| timezone | TEXT | да | 'Europe/Moscow' | — | 0005_crm_cms |
| is_active | BOOLEAN | да | TRUE | — | 0005_crm_cms |
| last_run_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| next_run_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| runs_count | INTEGER | да | 0 | — | 0005_crm_cms |
| success_count | INTEGER | да | 0 | — | 0005_crm_cms |
| failure_count | INTEGER | да | 0 | — | 0005_crm_cms |
| last_error | TEXT | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**Триггеры:**
- scheduled_jobs_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]

**Индексы:** idx_jobs_active, idx_jobs_next_run

### semaphores  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | — | — | 0017_sync_missing_tables |
| value | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| verified | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| attempts | INTEGER | нет | 1 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "semaphores_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### service_bookings  (создана: 0040_local_runtime; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | uuid PRIMARY KEY | да | gen_random_uuid() | — | 0040_local_runtime |
| service_product_id | uuid | да | — | → service_products.id set null | 0040_local_runtime |
| user_id | uuid | да | — | — | 0040_local_runtime |
| provider_id | uuid | да | — | — | 0040_local_runtime |
| booking_date | date | нет | — | — | 0040_local_runtime |
| start_time | text | да | — | — | 0040_local_runtime |
| end_time | text | да | — | — | 0040_local_runtime |
| address | text | да | — | — | 0040_local_runtime |
| comment | text | да | — | — | 0040_local_runtime |
| status | text | нет | 'pending' | — | 0040_local_runtime |
| price | numeric | да | 0 | — | 0040_local_runtime |
| order_id | uuid | да | — | — | 0040_local_runtime |
| created_at | timestamptz | да | now() | — | 0040_local_runtime |
| updated_at | timestamptz | да | now() | — | 0040_local_runtime |

**FK:**
- (service_product_id) → service_products(id) set null [0040_local_runtime]

**Индексы:** idx_service_bookings_provider, idx_service_bookings_user

### service_products  (создана: 0029_service_products; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0029_service_products |
| provider_id | UUID | нет | — | → auth.users.id cascade | 0029_service_products |
| provider_role | TEXT | нет | 'ANIMATOR_AGENCY' | — | 0029_service_products |
| title | TEXT | нет | — | — | 0029_service_products |
| description | TEXT | да | — | — | 0029_service_products |
| category | TEXT | нет | — | — | 0029_service_products |
| price_type | TEXT | нет | 'fixed' | — | 0029_service_products |
| price | INTEGER | нет | 0 | — | 0029_service_products |
| old_price | INTEGER | да | — | — | 0029_service_products |
| duration_minutes | INTEGER | да | — | — | 0029_service_products |
| age_min | INTEGER | да | — | — | 0029_service_products |
| age_max | INTEGER | да | — | — | 0029_service_products |
| city | TEXT | да | — | — | 0029_service_products |
| region | TEXT | да | — | — | 0029_service_products |
| service_format | TEXT | нет | 'travel' | — | 0029_service_products |
| images | TEXT[] | да | '{}' | — | 0029_service_products |
| tags | TEXT[] | да | '{}' | — | 0029_service_products |
| includes | TEXT[] | да | '{}' | — | 0029_service_products |
| safety_note | TEXT | да | — | — | 0029_service_products |
| customizable | BOOLEAN | да | FALSE | — | 0029_service_products |
| suitable_for | TEXT[] | да | '{}' | — | 0029_service_products |
| contacts | JSONB | да | '{}'::jsonb | — | 0029_service_products |
| is_active | BOOLEAN | нет | TRUE | — | 0029_service_products |
| is_verified | BOOLEAN | нет | FALSE | — | 0029_service_products |
| rating | DECIMAL(2, 1) | да | 0 | — | 0029_service_products |
| reviews_count | INTEGER | да | 0 | — | 0029_service_products |
| bookings_count | INTEGER | да | 0 | — | 0029_service_products |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0029_service_products |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0029_service_products |

**FK:**
- (provider_id) → auth.users(id) cascade [0029_service_products]

**Индексы:** idx_service_products_provider, idx_service_products_role, idx_service_products_category, idx_service_products_city, idx_service_products_is_active, idx_service_products_created_at, idx_service_products_popular, idx_service_products_provider_active, idx_service_products_active_created

### sessions  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| token | TEXT | нет | — | — | 0017_sync_missing_tables |
| ip | TEXT | да | — | — | 0017_sync_missing_tables |
| userAgent | TEXT | да | — | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "sessions_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### simplex_contacts  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| simplexConnId | TEXT | да | — | — | 0017_sync_missing_tables |
| simplexAddress | TEXT | да | — | — | 0017_sync_missing_tables |
| simplexName | TEXT | да | — | — | 0017_sync_missing_tables |
| profileType | TEXT | нет | 'confectioner' | — | 0017_sync_missing_tables |
| active | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| connectionsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "simplex_contacts_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### simplex_messages  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| simplexContactId | TEXT | нет | — | — | 0017_sync_missing_tables |
| simplexChatId | TEXT | нет | — | — | 0017_sync_missing_tables |
| simplexMsgId | TEXT | нет | — | — | 0017_sync_missing_tables |
| fromName | TEXT | да | — | — | 0017_sync_missing_tables |
| text | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| direction | TEXT | нет | 'incoming' | — | 0017_sync_missing_tables |
| readByOperator | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| orderId | TEXT | да | — | — | 0017_sync_missing_tables |
| receivedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "simplex_messages_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### site_settings  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| key | TEXT | нет | — | — | 0017_sync_missing_tables |
| value | TEXT | нет | — | — | 0017_sync_missing_tables |
| category | TEXT | нет | 'general' | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| updatedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "site_settings_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### split_payments  (создана: 0011_rbac_franchise_escrow; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0011_rbac_franchise_escrow |
| payment_id | UUID | нет | — | → payments.id cascade | 0011_rbac_franchise_escrow |
| order_id | UUID | нет | — | → orders.id cascade | 0011_rbac_franchise_escrow |
| confectioner_id | UUID | да | — | → auth.users.id set null | 0011_rbac_franchise_escrow |
| courier_id | UUID | да | — | → auth.users.id set null | 0011_rbac_franchise_escrow |
| partner_id | UUID | да | — | → auth.users.id set null | 0011_rbac_franchise_escrow |
| total_amount | INTEGER | нет | — | — | 0011_rbac_franchise_escrow |
| confectioner_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| platform_amount | INTEGER | нет | 0 | — | 0011_rbac_franchise_escrow |
| courier_amount | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| partner_amount | INTEGER | да | 0 | — | 0011_rbac_franchise_escrow |
| commission_rate | DECIMAL(4,2) | да | 10.00 | — | 0011_rbac_franchise_escrow |
| status | TEXT | нет | 'pending' | — | 0011_rbac_franchise_escrow |
| processed_at | TIMESTAMPTZ | да | — | — | 0011_rbac_franchise_escrow |
| metadata | JSONB | да | — | — | 0011_rbac_franchise_escrow |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0011_rbac_franchise_escrow |

**FK:**
- (payment_id) → payments(id) cascade [0011_rbac_franchise_escrow]
- (order_id) → orders(id) cascade [0011_rbac_franchise_escrow]
- (confectioner_id) → auth.users(id) set null [0011_rbac_franchise_escrow]
- (courier_id) → auth.users(id) set null [0011_rbac_franchise_escrow]
- (partner_id) → auth.users(id) set null [0011_rbac_franchise_escrow]

**Триггеры:**
- split_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0011_rbac_franchise_escrow]

**Индексы:** idx_split_payment_order, idx_split_payment_confectioner

### stock_movements  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| inventory_id | UUID | нет | — | → inventory_items.id cascade | 0010_extended_catalog |
| type | TEXT | нет | — | — | 0010_extended_catalog |
| quantity | DECIMAL(10,2) | нет | — | — | 0010_extended_catalog |
| reason | TEXT | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (inventory_id) → inventory_items(id) cascade [0010_extended_catalog]

**Индексы:** idx_stock_movements_inventory

### storage.objects  (создана: 0026_storage_buckets_and_confectioners_rls; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|

### story_likes  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| storyId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "story_likes_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### story_replies  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| storyId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| text | TEXT | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "story_replies_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### studio_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| studioName | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamSize | INTEGER | нет | 1 | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| specialties | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "studio_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### subscriptions  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| type | TEXT | нет | 'monthly' | — | 0010_extended_catalog |
| product_template | JSONB | да | — | — | 0010_extended_catalog |
| next_delivery_date | DATE | нет | — | — | 0010_extended_catalog |
| delivery_day_of_week | INT | да | 1 | — | 0010_extended_catalog |
| status | TEXT | нет | 'active' | — | 0010_extended_catalog |
| paused_until | DATE | да | — | — | 0010_extended_catalog |
| price_per_delivery | INTEGER | нет | — | — | 0010_extended_catalog |
| discount_percent | INTEGER | да | 10 | — | 0010_extended_catalog |
| total_deliveries | INTEGER | да | 0 | — | 0010_extended_catalog |
| metadata | JSONB | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]

**Триггеры:**
- subscriptions_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0010_extended_catalog]

**Индексы:** idx_subscriptions_user, idx_subscriptions_active

### supplier_product_movements  (создана: 0064a_supplier_procurement; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0064a_supplier_procurement |
| product_id | UUID | нет | — | → supplier_products.id cascade | 0064a_supplier_procurement |
| supplier_id | UUID | нет | — | → auth.users.id cascade | 0064a_supplier_procurement |
| type | TEXT | нет | — | — | 0064a_supplier_procurement |
| quantity | INTEGER | нет | — | — | 0064a_supplier_procurement |
| order_id | UUID | да | — | — | 0064a_supplier_procurement |
| reason | TEXT | да | — | — | 0064a_supplier_procurement |
| created_by | UUID | да | — | → auth.users.id set null | 0064a_supplier_procurement |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |

**FK:**
- (product_id) → supplier_products(id) cascade [0064a_supplier_procurement]
- (supplier_id) → auth.users(id) cascade [0064a_supplier_procurement]
- (created_by) → auth.users(id) set null [0064a_supplier_procurement]

**Индексы:** idx_supplier_movements_product, idx_supplier_movements_order

### supplier_products  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| supplier_id | UUID | нет | — | → auth.users.id cascade | 0019_missing_runtime_tables |
| product_name | TEXT | нет | — | — | 0019_missing_runtime_tables |
| sku | TEXT | да | — | — | 0019_missing_runtime_tables |
| category | TEXT | да | — | — | 0019_missing_runtime_tables |
| description | TEXT | да | — | — | 0019_missing_runtime_tables |
| unit | TEXT | нет | 'piece' | — | 0019_missing_runtime_tables |
| quantity | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| min_stock | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| max_stock | INTEGER | да | — | — | 0019_missing_runtime_tables |
| price | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| cost_price | INTEGER | да | — | — | 0019_missing_runtime_tables |
| currency | TEXT | нет | 'RUB' | — | 0019_missing_runtime_tables |
| image_url | TEXT | да | — | — | 0019_missing_runtime_tables |
| is_active | BOOLEAN | нет | TRUE | — | 0019_missing_runtime_tables |
| last_restocked_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| metadata | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| status | TEXT | нет | 'draft' | — | 0064a_supplier_procurement |

**FK:**
- (supplier_id) → auth.users(id) cascade [0019_missing_runtime_tables]

**Индексы:** idx_supplier_products_supplier_id, idx_supplier_products_category, idx_supplier_products_is_active, idx_supplier_products_product_name, idx_supplier_products_sku, idx_supplier_products_low_stock, idx_supplier_products_status, idx_supplier_products_public_catalog

### supplier_profile_reviews  (создана: 0064a_supplier_procurement; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0064a_supplier_procurement |
| profile_id | TEXT | нет | — | → supplier_profiles.id cascade | 0064a_supplier_procurement |
| action | TEXT | нет | — | — | 0064a_supplier_procurement |
| from_status | TEXT | да | — | — | 0064a_supplier_procurement |
| to_status | TEXT | нет | — | — | 0064a_supplier_procurement |
| actor_id | UUID | да | — | → auth.users.id set null | 0064a_supplier_procurement |
| actor_role | TEXT | да | — | — | 0064a_supplier_procurement |
| comment | TEXT | да | — | — | 0064a_supplier_procurement |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0064a_supplier_procurement |

**FK:**
- (profile_id) → supplier_profiles(id) cascade [0064a_supplier_procurement]
- (actor_id) → auth.users(id) set null [0064a_supplier_procurement]

**Индексы:** idx_supplier_reviews_profile

### supplier_profiles  (создана: 0017_sync_missing_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| companyName | TEXT | нет | — | — | 0017_sync_missing_tables |
| inn | TEXT | да | — | — | 0017_sync_missing_tables |
| deliveryTerms | TEXT | да | — | — | 0017_sync_missing_tables |
| minOrderAmount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| regions | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "supplier_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |
| verificationStatus | TEXT | нет | 'draft' | — | 0064a_supplier_procurement |

**Индексы:** idx_supplier_profiles_verification, idx_supplier_profiles_user

### support_tickets  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| number | TEXT | нет | — | — | 0005_crm_cms |
| user_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| assigned_to | UUID | да | — | → auth.users.id set null | 0005_crm_cms |
| subject | TEXT | нет | — | — | 0005_crm_cms |
| category | TEXT | нет | 'other' | — | 0005_crm_cms |
| priority | TEXT | нет | 'medium' | — | 0005_crm_cms |
| status | TEXT | нет | 'open' | — | 0005_crm_cms |
| order_id | UUID | да | — | → orders.id set null | 0005_crm_cms |
| messages_count | INTEGER | да | 0 | — | 0005_crm_cms |
| first_response_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| resolved_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| closed_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |
| metadata | JSONB | да | — | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |

**FK:**
- (user_id) → auth.users(id) cascade [0005_crm_cms]
- (assigned_to) → auth.users(id) set null [0005_crm_cms]
- (order_id) → orders(id) set null [0005_crm_cms]

**Триггеры:**
- support_tickets_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0005_crm_cms]
- tickets_generate_number: BEFORE INSERT INSERT → public.generate_ticket_number [0005_crm_cms]

**Индексы:** idx_tickets_user, idx_tickets_assigned, idx_tickets_status, idx_tickets_priority

### taster_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| certificates | JSONB | да | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| reviewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| specialties | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "taster_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### tasting_bookings  (создана: 0008_geo; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0008_geo |
| tasting_id | UUID | нет | — | → tastings.id cascade | 0008_geo |
| user_id | UUID | нет | — | → auth.users.id cascade | 0008_geo |
| participants_count | INTEGER | да | 1 | — | 0008_geo |
| status | TEXT | да | 'pending' | — | 0008_geo |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |
| UNIQUE | (tasting_id, user_id) | да | — | — | 0008_geo |

**FK:**
- (tasting_id) → tastings(id) cascade [0008_geo]
- (user_id) → auth.users(id) cascade [0008_geo]

**Триггеры:**
- tasting_bookings_update_count: AFTER INSERT OR UPDATE OR DELETE INSERT,UPDATE,DELETE → public.update_tasting_participants [0008_geo]

**Индексы:** idx_tasting_bookings_tasting, idx_tasting_bookings_user

### tastings  (создана: 0008_geo; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0008_geo |
| atelier_id | UUID | нет | — | → ateliers.id cascade | 0008_geo |
| date | DATE | нет | — | — | 0008_geo |
| start_time | TIME | нет | — | — | 0008_geo |
| end_time | TIME | нет | — | — | 0008_geo |
| max_participants | INTEGER | да | 10 | — | 0008_geo |
| current_participants | INTEGER | да | 0 | — | 0008_geo |
| price | INTEGER | да | 0 | — | 0008_geo |
| status | TEXT | да | 'scheduled' | — | 0008_geo |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0008_geo |

**FK:**
- (atelier_id) → ateliers(id) cascade [0008_geo]

**Триггеры:**
- tastings_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0008_geo]

**Индексы:** idx_tastings_atelier, idx_tastings_date

### tax_reports  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| period | TEXT | нет | — | — | 0017_sync_missing_tables |
| income | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| expenses | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| tax | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| taxMode | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'draft' | — | 0017_sync_missing_tables |
| filedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "tax_reports_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### team_activity_logs  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | да | — | — | 0017_sync_missing_tables |
| action | TEXT | нет | — | — | 0017_sync_missing_tables |
| entity | TEXT | да | — | — | 0017_sync_missing_tables |
| entityId | TEXT | да | — | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "team_activity_logs_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### team_events  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| date | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| location | TEXT | да | — | — | 0017_sync_missing_tables |
| durationMin | INTEGER | нет | 60 | — | 0017_sync_missing_tables |
| createdBy | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "team_events_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### team_invitations  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| email | TEXT | нет | — | — | 0017_sync_missing_tables |
| token | TEXT | нет | — | — | 0017_sync_missing_tables |
| role | TEXT | нет | 'member' | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'pending' | — | 0017_sync_missing_tables |
| invitedBy | TEXT | да | — | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| acceptedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "team_invitations_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### team_members  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| role | TEXT | нет | 'member' | — | 0017_sync_missing_tables |
| joinedAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "team_members_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### team_tasks  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| teamId | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'todo' | — | 0017_sync_missing_tables |
| priority | TEXT | нет | 'medium' | — | 0017_sync_missing_tables |
| assigneeId | TEXT | да | — | — | 0017_sync_missing_tables |
| dueDate | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| completedAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "team_tasks_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### telegram_link_codes  (создана: 0096_knowledge_base_rag; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0096_knowledge_base_rag |
| code | TEXT | нет | — | — | 0096_knowledge_base_rag |
| userId | UUID | нет | — | → profiles.id cascade | 0096_knowledge_base_rag |
| expiresAt | TIMESTAMPTZ | нет | — | — | 0096_knowledge_base_rag |
| usedAt | TIMESTAMPTZ | да | — | — | 0096_knowledge_base_rag |
| createdAt | TIMESTAMPTZ | нет | NOW() | — | 0096_knowledge_base_rag |
| CONSTRAINT | telegram_link_codes_code_unique  (code) | да | — | — | 0096_knowledge_base_rag |

**FK:**
- (userId) → profiles(id) cascade [0096_knowledge_base_rag]

**Индексы:** idx_telegram_link_codes_user

### telegram_user_links  (создана: 0096_knowledge_base_rag; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0096_knowledge_base_rag |
| userId | UUID | нет | — | → profiles.id cascade | 0096_knowledge_base_rag |
| chatId | TEXT | нет | — | — | 0096_knowledge_base_rag |
| username | TEXT | да | — | — | 0096_knowledge_base_rag |
| linkedAt | TIMESTAMPTZ | нет | NOW() | — | 0096_knowledge_base_rag |
| isActive | BOOLEAN | нет | TRUE | — | 0096_knowledge_base_rag |
| CONSTRAINT | telegram_user_links_user_unique  ("userId") | да | — | — | 0096_knowledge_base_rag |

**FK:**
- (userId) → profiles(id) cascade [0096_knowledge_base_rag]

**Индексы:** idx_telegram_user_links_user, idx_telegram_user_links_chat

### tender_invitations  (создана: 0007_tenders; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0007_tenders |
| tender_id | UUID | нет | — | → tenders.id cascade | 0007_tenders |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0007_tenders |
| status | TEXT | да | 'pending' | — | 0007_tenders |
| invited_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |
| responded_at | TIMESTAMPTZ | да | — | — | 0007_tenders |
| UNIQUE | (tender_id, confectioner_id) | да | — | — | 0007_tenders |

**FK:**
- (tender_id) → tenders(id) cascade [0007_tenders]
- (confectioner_id) → auth.users(id) cascade [0007_tenders]

**Индексы:** idx_tender_invitations_tender, idx_tender_invitations_confectioner

### tender_offers  (создана: 0007_tenders; RLS: включён; политик: 0; триггеров: 2)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0007_tenders |
| tender_id | UUID | нет | — | → tenders.id cascade | 0007_tenders |
| confectioner_id | UUID | нет | — | → auth.users.id cascade | 0007_tenders |
| offer_price | INTEGER | нет | — | — | 0007_tenders |
| offer_description | TEXT | да | — | — | 0007_tenders |
| proposed_delivery_date | DATE | да | — | — | 0007_tenders |
| proposed_items | JSONB | да | — | — | 0007_tenders |
| status | TEXT | нет | 'pending' | — | 0007_tenders |
| is_winner | BOOLEAN | да | FALSE | — | 0007_tenders |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |
| UNIQUE | (tender_id, confectioner_id) | да | — | — | 0007_tenders |

**FK:**
- (tender_id) → tenders(id) cascade [0007_tenders]
- (confectioner_id) → auth.users(id) cascade [0007_tenders]

**Триггеры:**
- tender_offers_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0007_tenders]
- tender_offers_update_count: AFTER INSERT OR DELETE INSERT,DELETE → public.update_tender_offers_count [0007_tenders]

**Индексы:** idx_tender_offers_tender, idx_tender_offers_confectioner, idx_tender_offers_winner

### tender_reviews  (создана: 0007_tenders; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0007_tenders |
| tender_id | UUID | нет | — | → tenders.id cascade | 0007_tenders |
| reviewer_id | UUID | нет | — | → auth.users.id cascade | 0007_tenders |
| target_user_id | UUID | нет | — | → auth.users.id cascade | 0007_tenders |
| rating | INTEGER | нет | — | — | 0007_tenders |
| comment | TEXT | да | — | — | 0007_tenders |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |
| UNIQUE | (tender_id, reviewer_id, target_user_id) | да | — | — | 0007_tenders |

**FK:**
- (tender_id) → tenders(id) cascade [0007_tenders]
- (reviewer_id) → auth.users(id) cascade [0007_tenders]
- (target_user_id) → auth.users(id) cascade [0007_tenders]

**Индексы:** idx_tender_reviews_tender

### tenders  (создана: 0007_tenders; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0007_tenders |
| customer_id | UUID | нет | — | → auth.users.id cascade | 0007_tenders |
| title | TEXT | нет | — | — | 0007_tenders |
| description | TEXT | да | — | — | 0007_tenders |
| category | TEXT | да | — | — | 0007_tenders |
| required_servings | INTEGER | да | — | — | 0007_tenders |
| budget_min | INTEGER | да | — | — | 0007_tenders |
| budget_max | INTEGER | да | — | — | 0007_tenders |
| required_city | TEXT | да | — | — | 0007_tenders |
| required_delivery_date | DATE | да | — | — | 0007_tenders |
| end_date | TIMESTAMPTZ | нет | — | — | 0007_tenders |
| specifications | JSONB | да | — | — | 0007_tenders |
| status | TEXT | нет | 'active' | — | 0007_tenders |
| is_public | BOOLEAN | да | TRUE | — | 0007_tenders |
| is_urgent | BOOLEAN | да | FALSE | — | 0007_tenders |
| chat_channel_id | UUID | да | — | — | 0007_tenders |
| offers_count | INTEGER | да | 0 | — | 0007_tenders |
| views_count | INTEGER | да | 0 | — | 0007_tenders |
| awarded_at | TIMESTAMPTZ | да | — | — | 0007_tenders |
| closed_at | TIMESTAMPTZ | да | — | — | 0007_tenders |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |
| updated_at | TIMESTAMPTZ | да | NOW() | — | 0007_tenders |

**FK:**
- (customer_id) → auth.users(id) cascade [0007_tenders]

**Триггеры:**
- tenders_updated_at: BEFORE UPDATE UPDATE → public.handle_chat_updated_at [0007_tenders]

**Индексы:** idx_tenders_customer, idx_tenders_status, idx_tenders_city, idx_tenders_end_date

### ticket_messages  (создана: 0005_crm_cms; RLS: включён; политик: 0; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0005_crm_cms |
| ticket_id | UUID | нет | — | → support_tickets.id cascade | 0005_crm_cms |
| sender_id | UUID | нет | — | → auth.users.id cascade | 0005_crm_cms |
| text | TEXT | нет | — | — | 0005_crm_cms |
| attachments | JSONB | да | — | — | 0005_crm_cms |
| is_internal | BOOLEAN | да | FALSE | — | 0005_crm_cms |
| is_system | BOOLEAN | да | FALSE | — | 0005_crm_cms |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0005_crm_cms |
| read_at | TIMESTAMPTZ | да | — | — | 0005_crm_cms |

**FK:**
- (ticket_id) → support_tickets(id) cascade [0005_crm_cms]
- (sender_id) → auth.users(id) cascade [0005_crm_cms]

**Триггеры:**
- ticket_messages_update_ticket: AFTER INSERT INSERT → public.update_ticket_on_message [0005_crm_cms]

**Индексы:** idx_ticket_messages_ticket, idx_ticket_messages_sender

### two_factor_challenges  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| operation | TEXT | нет | — | — | 0017_sync_missing_tables |
| codeHash | TEXT | нет | — | — | 0017_sync_missing_tables |
| attempts | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| resolved | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| expiresAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "two_factor_challenges_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### uploads  (создана: 0015_uploads_registry; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0015_uploads_registry |
| filename | TEXT | нет | — | — | 0015_uploads_registry |
| original_name | TEXT | да | — | — | 0015_uploads_registry |
| url | TEXT | нет | — | — | 0015_uploads_registry |
| thumb_url | TEXT | да | — | — | 0015_uploads_registry |
| mime_type | TEXT | да | — | — | 0015_uploads_registry |
| size_bytes | BIGINT | да | — | — | 0015_uploads_registry |
| original_size_bytes | BIGINT | да | — | — | 0015_uploads_registry |
| category | TEXT | нет | 'temp' | — | 0015_uploads_registry |
| uploaded_by | TEXT | да | — | — | 0015_uploads_registry |
| has_watermark | BOOLEAN | да | false | — | 0015_uploads_registry |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0015_uploads_registry |
| metadata | JSONB | да | '{}' | — | 0015_uploads_registry |

**Индексы:** idx_uploads_url, idx_uploads_category, idx_uploads_uploaded_by

### user_badges  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| badge_id | UUID | нет | — | → badges.id cascade | 0010_extended_catalog |
| awarded_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| UNIQUE | (user_id, badge_id) | да | — | — | 0010_extended_catalog |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]
- (badge_id) → badges(id) cascade [0010_extended_catalog]

### user_challenges  (создана: 0010_extended_catalog; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0010_extended_catalog |
| user_id | UUID | нет | — | → auth.users.id cascade | 0010_extended_catalog |
| challenge_id | UUID | нет | — | → challenges.id cascade | 0010_extended_catalog |
| progress | INTEGER | да | 0 | — | 0010_extended_catalog |
| completed | BOOLEAN | да | FALSE | — | 0010_extended_catalog |
| completed_at | TIMESTAMPTZ | да | — | — | 0010_extended_catalog |
| created_at | TIMESTAMPTZ | да | NOW() | — | 0010_extended_catalog |
| UNIQUE | (user_id, challenge_id) | да | — | — | 0010_extended_catalog |
| claimed | boolean | нет | — | — | 0044_user_challenges_claim |

**FK:**
- (user_id) → auth.users(id) cascade [0010_extended_catalog]
- (challenge_id) → challenges(id) cascade [0010_extended_catalog]

**Индексы:** idx_user_challenges_open

### user_consent_events  (создана: 0061a_user_consent_events; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0061a_user_consent_events |
| user_id | UUID | нет | — | → auth.users.id cascade | 0061a_user_consent_events |
| event_type | TEXT | нет | — | — | 0061a_user_consent_events |
| consent_type | TEXT | нет | — | — | 0061a_user_consent_events |
| document_version | TEXT | нет | — | — | 0061a_user_consent_events |
| source | TEXT | нет | — | — | 0061a_user_consent_events |
| provider | TEXT | да | — | — | 0061a_user_consent_events |
| ip_address | TEXT | да | — | — | 0061a_user_consent_events |
| user_agent | TEXT | да | — | — | 0061a_user_consent_events |
| created_at | TIMESTAMPTZ | нет | now() | — | 0061a_user_consent_events |

**FK:**
- (user_id) → auth.users(id) cascade [0061a_user_consent_events]

**Индексы:** user_consent_events_user_type_idx

### user_favorite_cities  (создана: 0095_user_favorite_cities; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0095_user_favorite_cities |
| userId | UUID | нет | — | → profiles.id cascade | 0095_user_favorite_cities |
| cityId | TEXT | нет | — | → cities.id cascade | 0095_user_favorite_cities |
| createdAt | TIMESTAMPTZ | нет | NOW() | — | 0095_user_favorite_cities |
| UNIQUE | ("userId", "cityId") | да | — | — | 0095_user_favorite_cities |

**FK:**
- (userId) → profiles(id) cascade [0095_user_favorite_cities]
- (cityId) → cities(id) cascade [0095_user_favorite_cities]

**Индексы:** idx_user_favorite_cities_user, idx_user_favorite_cities_city

### user_holidays  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| type | TEXT | нет | 'birthday' | — | 0017_sync_missing_tables |
| date | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| recurring | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| personName | TEXT | да | — | — | 0017_sync_missing_tables |
| relationship | TEXT | да | — | — | 0017_sync_missing_tables |
| reminderDays | INTEGER | нет | 14 | — | 0017_sync_missing_tables |
| notes | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "user_holidays_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### user_roles  (создана: 0001_init; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | uuid_generate_v4() | — | 0001_init |
| user_id | UUID | нет | — | → auth.users.id cascade | 0001_init |
| role | user_role | нет | — | — | 0001_init |
| is_active | BOOLEAN | да | TRUE | — | 0001_init |
| assigned_at | TIMESTAMPTZ | да | NOW() | — | 0001_init |
| assigned_by | UUID | да | — | → auth.users.id | 0001_init |
| deactivated_at | TIMESTAMPTZ | да | — | — | 0001_init |
| UNIQUE | (user_id, role) | да | — | — | 0001_init |

**FK:**
- (user_id) → auth.users(id) cascade [0001_init]
- (assigned_by) → auth.users(id)  [0001_init]

**Индексы:** idx_user_roles_user_id, idx_user_roles_role, idx_user_roles_user_active

### users  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| email | TEXT | нет | — | — | 0017_sync_missing_tables |
| passwordHash | TEXT | нет | — | — | 0017_sync_missing_tables |
| name | TEXT | нет | — | — | 0017_sync_missing_tables |
| phone | TEXT | да | — | — | 0017_sync_missing_tables |
| avatar | TEXT | да | — | — | 0017_sync_missing_tables |
| roles | "UserRole"[] | да | ARRAY['CUSTOMER']::"UserRole"[] | — | 0017_sync_missing_tables |
| accountType | "AccountType" | нет | 'individual' | — | 0017_sync_missing_tables |
| legalInfo | JSONB | да | — | — | 0017_sync_missing_tables |
| city | TEXT | да | — | — | 0017_sync_missing_tables |
| loyaltyLevel | "LoyaltyLevel" | нет | 'BRONZE' | — | 0017_sync_missing_tables |
| bonusBalance | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| isBlocked | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| blockedReason | TEXT | да | — | — | 0017_sync_missing_tables |
| tfaSecret | TEXT | да | — | — | 0017_sync_missing_tables |
| tfaEnabled | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| tfaBackupCodes | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| tfaRequiredFor | TEXT[] | да | ARRAY[]::TEXT[] | — | 0017_sync_missing_tables |
| lastLoginIp | TEXT | да | — | — | 0017_sync_missing_tables |
| lastLoginAt | TIMESTAMP(3) | да | — | — | 0017_sync_missing_tables |
| isBot | BOOLEAN | нет | false | — | 0017_sync_missing_tables |
| botRole | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "users_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### venue_bookings  (создана: 0033_venue_bookings; RLS: включён; политик: 4; триггеров: 1)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0033_venue_bookings |
| venue_id | UUID | нет | — | → venues.id cascade | 0033_venue_bookings |
| user_id | UUID | нет | — | → auth.users.id cascade | 0033_venue_bookings |
| event_date | DATE | нет | — | — | 0033_venue_bookings |
| start_time | TEXT | да | — | — | 0033_venue_bookings |
| end_time | TEXT | да | — | — | 0033_venue_bookings |
| hours | INTEGER | да | — | — | 0033_venue_bookings |
| guests | INTEGER | да | — | — | 0033_venue_bookings |
| contact_name | TEXT | да | — | — | 0033_venue_bookings |
| contact_phone | TEXT | да | — | — | 0033_venue_bookings |
| message | TEXT | да | — | — | 0033_venue_bookings |
| status | TEXT | нет | 'pending' | — | 0033_venue_bookings |
| price_snapshot | INTEGER | да | — | — | 0033_venue_bookings |
| deposit_amount | INTEGER | нет | 0 | — | 0033_venue_bookings |
| deposit_paid | BOOLEAN | нет | false | — | 0033_venue_bookings |
| owner_reply | TEXT | да | — | — | 0033_venue_bookings |
| created_at | TIMESTAMPTZ | нет | now() | — | 0033_venue_bookings |
| updated_at | TIMESTAMPTZ | нет | now() | — | 0033_venue_bookings |

**FK:**
- (venue_id) → venues(id) cascade [0033_venue_bookings]
- (user_id) → auth.users(id) cascade [0033_venue_bookings]

**Триггеры:**
- trg_venue_bookings_updated: BEFORE UPDATE UPDATE → public.update_venue_bookings_updated_at [0033_venue_bookings]

**Индексы:** idx_venue_bookings_venue, idx_venue_bookings_user, idx_venue_bookings_status, idx_venue_bookings_event_date, idx_venue_bookings_venue_status

**RLS-политики:** venue_bookings_select_own_or_owner, venue_bookings_insert_own, venue_bookings_update_own_or_owner, venue_bookings_delete_own

### venues  (создана: 0019_missing_runtime_tables; RLS: включён; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | UUID PRIMARY KEY | да | gen_random_uuid() | — | 0019_missing_runtime_tables |
| owner_id | UUID | нет | — | → auth.users.id cascade | 0019_missing_runtime_tables |
| name | TEXT | нет | — | — | 0019_missing_runtime_tables |
| description | TEXT | да | — | — | 0019_missing_runtime_tables |
| address | TEXT | нет | — | — | 0019_missing_runtime_tables |
| city | TEXT | да | — | — | 0019_missing_runtime_tables |
| region | TEXT | да | — | — | 0019_missing_runtime_tables |
| lat | DECIMAL(10, 7) | да | — | — | 0019_missing_runtime_tables |
| lng | DECIMAL(10, 7) | да | — | — | 0019_missing_runtime_tables |
| capacity | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| price_per_hour | INTEGER | нет | 0 | — | 0019_missing_runtime_tables |
| min_rent_hours | INTEGER | нет | 1 | — | 0019_missing_runtime_tables |
| images | TEXT[] | да | '{}' | — | 0019_missing_runtime_tables |
| amenities | TEXT[] | да | '{}' | — | 0019_missing_runtime_tables |
| contacts | JSONB | да | '{}'::jsonb | — | 0019_missing_runtime_tables |
| rules | TEXT | да | — | — | 0019_missing_runtime_tables |
| is_active | BOOLEAN | нет | TRUE | — | 0019_missing_runtime_tables |
| is_verified | BOOLEAN | нет | FALSE | — | 0019_missing_runtime_tables |
| verified_at | TIMESTAMPTZ | да | — | — | 0019_missing_runtime_tables |
| verified_by | UUID | да | — | → auth.users.id | 0019_missing_runtime_tables |
| rating | DECIMAL(2, 1) | да | 0 | — | 0019_missing_runtime_tables |
| reviews_count | INTEGER | да | 0 | — | 0019_missing_runtime_tables |
| bookings_count | INTEGER | да | 0 | — | 0019_missing_runtime_tables |
| created_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |
| updated_at | TIMESTAMPTZ | нет | NOW() | — | 0019_missing_runtime_tables |

**FK:**
- (owner_id) → auth.users(id) cascade [0019_missing_runtime_tables]
- (verified_by) → auth.users(id)  [0019_missing_runtime_tables]

**Индексы:** idx_venues_owner_id, idx_venues_city, idx_venues_is_active, idx_venues_is_verified, idx_venues_capacity, idx_venues_price, idx_venues_created_at, idx_venues_city_active

### video_feed_items  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| confectionerId | TEXT | нет | — | — | 0017_sync_missing_tables |
| videoUrl | TEXT | нет | — | — | 0017_sync_missing_tables |
| posterUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| title | TEXT | нет | — | — | 0017_sync_missing_tables |
| description | TEXT | да | — | — | 0017_sync_missing_tables |
| viewsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| likesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| commentsCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| sharesCount | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| productId | TEXT | да | — | — | 0017_sync_missing_tables |
| audioTitle | TEXT | да | — | — | 0017_sync_missing_tables |
| status | TEXT | нет | 'active' | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "video_feed_items_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

**Индексы:** idx_video_feed_active_rating

### video_reviews  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| videoUrl | TEXT | нет | — | — | 0017_sync_missing_tables |
| thumbnailUrl | TEXT | да | — | — | 0017_sync_missing_tables |
| rating | INTEGER | нет | — | — | 0017_sync_missing_tables |
| text | TEXT | да | — | — | 0017_sync_missing_tables |
| duration | INTEGER | нет | — | — | 0017_sync_missing_tables |
| views | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| likes | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "video_reviews_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### wholesale_prices  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| minQuantity | INTEGER | нет | 1 | — | 0017_sync_missing_tables |
| price | INTEGER | нет | — | — | 0017_sync_missing_tables |
| currency | TEXT | нет | 'RUB' | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "wholesale_prices_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### wholesaler_profiles  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| companyName | TEXT | нет | — | — | 0017_sync_missing_tables |
| inn | TEXT | да | — | — | 0017_sync_missing_tables |
| volumePerMonth | INTEGER | нет | 0 | — | 0017_sync_missing_tables |
| contractType | TEXT | да | — | — | 0017_sync_missing_tables |
| rating | DOUBLE PRECISION | нет | 0 | — | 0017_sync_missing_tables |
| isActive | BOOLEAN | нет | true | — | 0017_sync_missing_tables |
| metadata | JSONB | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| updatedAt | TIMESTAMP(3) | нет | — | — | 0017_sync_missing_tables |
| CONSTRAINT | "wholesaler_profiles_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### wishlist_items  (создана: 0017_sync_missing_tables; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| id | TEXT | нет | — | — | 0017_sync_missing_tables |
| userId | TEXT | нет | — | — | 0017_sync_missing_tables |
| productId | TEXT | нет | — | — | 0017_sync_missing_tables |
| note | TEXT | да | — | — | 0017_sync_missing_tables |
| createdAt | TIMESTAMP(3) | нет | CURRENT_TIMESTAMP | — | 0017_sync_missing_tables |
| CONSTRAINT | "wishlist_items_pkey" PRIMARY KEY ("id") | да | — | — | 0017_sync_missing_tables |

### yookassa_refund_events  (создана: 0039_release_readiness; RLS: НЕТ; политик: 0; триггеров: 0)

| Колонка | Тип | NULL | Default | FK | Из |
|---|---|---|---|---|---|
| refund_id | text PRIMARY KEY | да | — | — | 0039_release_readiness |
| payment_id | uuid | нет | — | — | 0039_release_readiness |
| amount_kopecks | integer | нет | — | — | 0039_release_readiness |
| created_at | timestamptz | нет | now() | — | 0039_release_readiness |

## Функции (RPC)
- **add_bonus_balance**(p_user_id TEXT, p_points INTEGER) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers, 0045_fix_bonus_balance_rpc_uuid_text
- **add_confectioner_balance**(p_confectioner_id TEXT, p_amount INTEGER, p_type TEXT DEFAULT 'credit', p_order_id TEXT DEFAULT NULL, p_metadata JSONB DEFAULT NULL) → —; SECURITY DEFINER; миграции: 0036_payout_integrity, 0038_ledger_reconciliation
- **apply_inventory_movement_atomic**(p_item_id uuid, p_type text, p_quantity numeric, p_actor uuid, p_reason text DEFAULT NULL, p_order_id uuid DEFAULT NULL) → —; SECURITY INVOKER(по умолчанию); миграции: 0048_inventory_atomic_movement
- **apply_inventory_write_off_batch**(p_owner_id uuid, p_items jsonb, p_order_id uuid DEFAULT NULL, p_batch_id uuid DEFAULT NULL, p_idempotency_key text DEFAULT NULL, p_signature text DEFAULT NULL) → —; SECURITY INVOKER(по умолчанию); миграции: 0071_inventory_writeoff_idempotency_rls
- **apply_order_write_off_atomic**(p_owner_id uuid, p_order_id uuid, p_items jsonb, p_signature text, p_reason text DEFAULT NULL, p_allow_overage boolean DEFAULT false, p_actor_is_admin boolean DEFAULT false) → —; SECURITY INVOKER(по умолчанию); миграции: 0081_order_writeoff_atomic_and_recipe_atomic_patch
- **apply_yookassa_refund**(p_payment_id uuid, p_refund_id text, p_amount_kopecks integer) → —; SECURITY DEFINER; миграции: 0039_release_readiness
- **auto_assign_confectioner**(p_order_id UUID, p_city TEXT DEFAULT NULL) → —; SECURITY DEFINER; миграции: 0011_rbac_franchise_escrow
- **can_manage_product_slices**(p_product_id text) → —; SECURITY DEFINER; миграции: 0064_product_slices_rls
- **can_read_product_slices**(p_product_id text) → —; SECURITY DEFINER; миграции: 0064_product_slices_rls
- **cleanup_expired_typing**() → —; SECURITY INVOKER(по умолчанию); миграции: 0004_cake_builder_chat
- **close_expired_tenders**() → —; SECURITY INVOKER(по умолчанию); миграции: 0007_tenders
- **consume_tfa_backup_code**(p_user_id UUID, p_code_hash TEXT) → —; SECURITY DEFINER; миграции: 0037_payout_linkage
- **consume_tfa_backup_code_v2**(p_user_id uuid, p_code_hash text) → —; SECURITY DEFINER; миграции: 0039_release_readiness
- **decrement_comment_likes**(p_comment_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **decrement_followers_count**(p_confectioner_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **decrement_live_viewers**(p_stream_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **decrement_post_likes**(p_post_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **decrement_promo_used_count**(p_promo_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **decrement_story_likes**(p_story_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **deduct_bonus_balance**(p_user_id TEXT, p_points INTEGER) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers, 0045_fix_bonus_balance_rpc_uuid_text
- **deduct_confectioner_balance**(p_confectioner_id TEXT, p_amount INTEGER, p_type TEXT DEFAULT 'debit', p_order_id TEXT DEFAULT NULL, p_metadata JSONB DEFAULT NULL) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers, 0038_ledger_reconciliation
- **find_confectioners_by_capabilities**(p_product_type TEXT DEFAULT NULL, p_base TEXT DEFAULT NULL, p_filling_id TEXT DEFAULT NULL, p_coating TEXT DEFAULT NULL, p_shape TEXT DEFAULT NULL, p_max_tiers INTEGER DEFAULT NULL, p_dietary TEXT[] D) → —; SECURITY INVOKER(по умолчанию); миграции: 0024_supabase_optimization
- **fn_negotiation_offer_expiry_guard**() → —; SECURITY INVOKER(по умолчанию); миграции: 0085_offer_expiry
- **fn_product_media_limit**() → —; SECURITY INVOKER(по умолчанию); миграции: 0052_product_card_media
- **generate_order_number**() → —; SECURITY INVOKER(по умолчанию); миграции: 0002_marketplace
- **generate_ticket_number**() → —; SECURITY INVOKER(по умолчанию); миграции: 0005_crm_cms
- **get_popular_products**(p_city TEXT DEFAULT NULL, p_category TEXT DEFAULT NULL, p_limit INTEGER DEFAULT 20) → —; SECURITY INVOKER(по умолчанию); миграции: 0024_supabase_optimization
- **get_product_price_at**(p_product_id uuid, p_variant_id uuid DEFAULT NULL, p_at timestamptz DEFAULT now() → —; SECURITY INVOKER(по умолчанию); миграции: 0083_product_price_history
- **handle_chat_updated_at**() → —; SECURITY INVOKER(по умолчанию); миграции: 0004_cake_builder_chat
- **handle_marketplace_updated_at**() → —; SECURITY INVOKER(по умолчанию); миграции: 0002_marketplace
- **handle_new_user**() → —; SECURITY DEFINER; миграции: 0001_init
- **handle_updated_at**() → —; SECURITY INVOKER(по умолчанию); миграции: 0001_init
- **increment_comment_likes**(p_comment_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_followers_count**(p_confectioner_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_lesson_enrolled_count**(p_lesson_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_live_likes**(p_stream_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_live_viewers**(p_stream_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_live_viewers_full**(p_stream_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_moderation_rule_hits**(p_rule_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_post_likes**(p_post_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_promo_used_count**(p_promo_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_story_likes**(p_story_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_story_replies**(p_story_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **increment_story_views**(p_story_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **inventory_unit_alias_info**(p_raw text, OUT dim text, OUT factor numeric) → —; SECURITY INVOKER(по умолчанию); миграции: 0081_order_writeoff_atomic_and_recipe_atomic_patch
- **inventory_unit_convert_qty**(p_qty numeric, p_from text, p_to text) → —; SECURITY INVOKER(по умолчанию); миграции: 0081_order_writeoff_atomic_and_recipe_atomic_patch
- **is_platform_admin**() → —; SECURITY DEFINER; миграции: 0074_user_roles_rls_recursion_fix
- **log_order_status_change**() → —; SECURITY DEFINER; миграции: 0006_products_extended
- **record_financial_entry**(p_entry_type TEXT, p_amount NUMERIC, p_currency TEXT DEFAULT 'RUB', p_payment_id UUID DEFAULT NULL, p_order_id UUID DEFAULT NULL, p_refund_id UUID DEFAULT NULL, p_actor_id UUID DEFAULT NULL, p_idempot) → —; SECURITY DEFINER; миграции: 0063a_financial_ledger
- **refresh_monthly_revenue**() → —; SECURITY INVOKER(по умолчанию); миграции: 0024_supabase_optimization
- **register_unique_story_view**(p_story_id TEXT, p_user_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **release_escrow_after_delivery**() → —; SECURITY DEFINER; миграции: 0011_rbac_franchise_escrow
- **release_escrow_order**(p_order_id UUID, p_conf_id TEXT, p_payout INTEGER) → —; SECURITY DEFINER; миграции: 0037_payout_linkage
- **reserve_refund**(p_payment_id UUID, p_amount NUMERIC) → —; SECURITY DEFINER; миграции: 0035_payment_integrity
- **revenue_month**() → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **revenue_today**() → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **save_page_version**() → —; SECURITY DEFINER; миграции: 0009_cms_payments_extended
- **search_products**(search_query TEXT, result_limit INTEGER DEFAULT 20) → —; SECURITY DEFINER; миграции: 0003_search_function
- **set_confectioners_updated_at**() → —; SECURITY INVOKER(по умолчанию); миграции: 0026_storage_buckets_and_confectioners_rls
- **set_product_price**(p_actor uuid, p_product_id uuid, p_variant_id uuid, p_amount integer, p_effective_from timestamptz, p_reason text, p_comment text DEFAULT NULL, p_source text DEFAULT 'confectioner_ui', p_cost_snapshot) → —; SECURITY INVOKER(по умолчанию); миграции: 0083_product_price_history, 0086_price_history_fixes
- **sum_succeeded_payments**(p_from_ts TIMESTAMPTZ, p_to_ts TIMESTAMPTZ DEFAULT NULL) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **sync_effective_product_prices**() → —; SECURITY INVOKER(по умолчанию); миграции: 0083_product_price_history
- **toggle_follow_channel**(p_confectioner_id TEXT, p_user_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **toggle_story_like**(p_story_id TEXT, p_user_id TEXT) → —; SECURITY DEFINER; миграции: 0013_atomic_counter_helpers
- **update_channel_last_message**() → —; SECURITY INVOKER(по умолчанию); миграции: 0004_cake_builder_chat
- **update_inquiry_negotiations_count**() → —; SECURITY INVOKER(по умолчанию); миграции: 0004_cake_builder_chat
- **update_product_rating**() → —; SECURITY INVOKER(по умолчанию); миграции: 0002_marketplace
- **update_recipe_with_ingredients**(p_recipe_id uuid, p_root jsonb DEFAULT NULL, p_steps jsonb DEFAULT NULL, p_ingredients jsonb DEFAULT NULL, p_substitutes jsonb DEFAULT NULL, p_variants jsonb DEFAULT NULL, p_sources jsonb DEFAULT NULL) → —; SECURITY INVOKER(по умолчанию); миграции: 0081_order_writeoff_atomic_and_recipe_atomic_patch
- **update_settings_updated_by**() → —; SECURITY DEFINER; миграции: 0005_crm_cms
- **update_tasting_participants**() → —; SECURITY INVOKER(по умолчанию); миграции: 0008_geo
- **update_tender_offers_count**() → —; SECURITY INVOKER(по умолчанию); миграции: 0007_tenders
- **update_ticket_on_message**() → —; SECURITY INVOKER(по умолчанию); миграции: 0005_crm_cms
- **update_updated_at_column**() → —; SECURITY INVOKER(по умолчанию); миграции: 0012_new_roles_recipes_loyalty_ai, 0067a_repair_updated_at_triggers, 0088_ai_assistant_repair
- **update_venue_bookings_updated_at**() → —; SECURITY INVOKER(по умолчанию); миграции: 0033_venue_bookings

## Индексы (полный список)
- idx_abandoned_cart_logs_abandoned_at ON abandoned_cart_logs [0019_missing_runtime_tables]
- idx_abandoned_cart_logs_reminder_status ON abandoned_cart_logs [0019_missing_runtime_tables]
- idx_abandoned_cart_logs_session_id ON abandoned_cart_logs [0019_missing_runtime_tables]
- idx_abandoned_cart_logs_user_id ON abandoned_cart_logs [0019_missing_runtime_tables]
- idx_addresses_user_id ON addresses [0001_init]
- idx_ai_conversations_role ON ai_assistant_conversations [0088_ai_assistant_repair]
- idx_ai_conversations_user ON ai_assistant_conversations [0088_ai_assistant_repair]
- idx_ai_logs_conversation ON ai_assistant_logs [0088_ai_assistant_repair]
- idx_ai_logs_conversation_id ON ai_assistant_logs [0012_new_roles_recipes_loyalty_ai]
- idx_ai_logs_error ON ai_assistant_logs [0012_new_roles_recipes_loyalty_ai]
- idx_ai_logs_type ON ai_assistant_logs [0012_new_roles_recipes_loyalty_ai]
- idx_ai_logs_user ON ai_assistant_logs [0088_ai_assistant_repair]
- idx_app_error_events_component ON app_error_events [0079_diagnostics_incidents]
- idx_app_error_events_fingerprint ON app_error_events [0079_diagnostics_incidents]
- idx_app_error_events_occurred ON app_error_events [0079_diagnostics_incidents]
- idx_app_error_events_severity ON app_error_events [0079_diagnostics_incidents]
- idx_app_incident_history_incident ON app_incident_history [0079_diagnostics_incidents]
- idx_app_incidents_component ON app_incidents [0079_diagnostics_incidents]
- idx_app_incidents_status ON app_incidents [0079_diagnostics_incidents]
- idx_ateliers_active ON ateliers [0008_geo]
- idx_ateliers_geo ON ateliers [0008_geo]
- idx_audit_log_action ON audit_log [0018_audit_log_table]
- idx_audit_log_created ON financial_audit_log [0010_extended_catalog]
- idx_audit_log_created_at ON audit_log [0018_audit_log_table]
- idx_audit_log_entity ON audit_log [0018_audit_log_table]
- idx_audit_log_user ON financial_audit_log [0010_extended_catalog]
- idx_audit_log_user_id ON audit_log [0018_audit_log_table]
- idx_banners_active ON cms_banners [0005_crm_cms]
- idx_banners_dates ON cms_banners [0005_crm_cms]
- idx_banners_position ON cms_banners [0005_crm_cms]
- idx_builder_config_active ON builder_config [0014_builder_config]
- idx_builder_config_category ON builder_config [0014_builder_config]
- idx_builder_config_sort ON builder_config [0014_builder_config]
- idx_cake_options_active ON cake_builder_options [0004_cake_builder_chat]
- idx_cake_options_category ON cake_builder_options [0004_cake_builder_chat]
- idx_cap_active ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_bases ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_coatings ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_confectioner ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_confectioner_active ON confectioner_capabilities [0024_supabase_optimization]
- idx_cap_decorations ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_dietary ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_filling_ids ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_max_tiers ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_product_types ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_cap_shapes ON confectioner_capabilities [0022_confectioner_capabilities]
- idx_capacity_reservations_conf_date ON capacity_reservations [0054_order_lifecycle_capacity]
- idx_capacity_reservations_order ON capacity_reservations [0054_order_lifecycle_capacity]
- idx_cart_product ON cart_items [0002_marketplace]
- idx_cart_session ON cart_items [0002_marketplace]
- idx_cart_user ON cart_items [0002_marketplace]
- idx_cart_user_updated ON cart_items [0062a_cart_sync_custom]
- idx_categories_parent ON product_categories [0002_marketplace]
- idx_categories_slug ON product_categories [0002_marketplace]
- idx_channel_members_channel ON chat_channel_members [0004_cake_builder_chat]
- idx_channel_members_user ON chat_channel_members [0004_cake_builder_chat]
- idx_channel_posts_moderation ON channel_posts [0017b_channel_moderation]
- idx_channels_last_message ON chat_channels [0004_cake_builder_chat]
- idx_channels_negotiation ON chat_channels [0004_cake_builder_chat]
- idx_channels_support_ticket ON chat_channels [0047_chat_support_indexes]
- idx_channels_type ON chat_channels [0004_cake_builder_chat]
- idx_channels_type_last_message ON chat_channels [0047_chat_support_indexes]
- idx_chat_escalations_assigned_to ON chat_escalations [0019_missing_runtime_tables]
- idx_chat_escalations_chat_room_id ON chat_escalations [0019_missing_runtime_tables]
- idx_chat_escalations_created_at ON chat_escalations [0019_missing_runtime_tables]
- idx_chat_escalations_priority ON chat_escalations [0019_missing_runtime_tables]
- idx_chat_escalations_status ON chat_escalations [0019_missing_runtime_tables]
- idx_chat_messages_channel ON chat_messages [0004_cake_builder_chat]
- idx_chat_messages_created ON chat_messages [0004_cake_builder_chat]
- idx_chat_messages_id_created ON chat_messages [0004_cake_builder_chat]
- idx_chat_messages_reply_to ON chat_messages [0050_hot_path_indexes]
- idx_chat_messages_sender ON chat_messages [0004_cake_builder_chat]
- idx_chat_reactions_message ON chat_message_reactions [0009_cms_payments_extended]
- idx_cities_is_major ON cities [0090_cities]
- idx_cities_name ON cities [0090_cities]
- idx_cities_sort ON cities [0090_cities]
- idx_cms_audit_action ON cms_audit [0082_cms_versions_audit]
- idx_cms_audit_entity ON cms_audit [0082_cms_versions_audit]
- idx_cms_media_type ON cms_media [0009_cms_payments_extended]
- idx_cms_media_uploaded_by ON cms_media [0009_cms_payments_extended]
- idx_cms_page_history_page ON cms_page_history [0009_cms_payments_extended]
- idx_cms_pages_parent ON cms_pages [0005_crm_cms]
- idx_cms_pages_slug ON cms_pages [0005_crm_cms]
- idx_cms_pages_status ON cms_pages [0005_crm_cms]
- idx_cms_versions_entity ON cms_versions [0082_cms_versions_audit]
- idx_cms_versions_one_published ON cms_versions UNIQUE [0082_cms_versions_audit]
- idx_conf_transactions_confectioner_created ON confectioner_transactions [0038_ledger_reconciliation]
- idx_confectioner_geo_city ON confectioner_geo [0008_geo]
- idx_confectioner_geo_lat_lng ON confectioner_geo [0008_geo]
- idx_confectioners_city_verified ON confectioners [0026_storage_buckets_and_confectioners_rls]
- idx_confectioners_slug_verified ON confectioners [0026_storage_buckets_and_confectioners_rls]
- idx_confectioners_verified_rating ON confectioners [0026_storage_buckets_and_confectioners_rls]
- idx_cross_actions_active ON loyalty_cross_actions [0012_new_roles_recipes_loyalty_ai]
- idx_cross_actions_partner ON loyalty_cross_actions [0012_new_roles_recipes_loyalty_ai]
- idx_decor_shops_active ON builder_decor_shops [0014_builder_config]
- idx_decor_shops_city ON builder_decor_shops [0014_builder_config]
- idx_deliveries_courier ON deliveries [0002_marketplace]
- idx_deliveries_order ON deliveries [0002_marketplace]
- idx_deliveries_status ON deliveries [0002_marketplace]
- idx_delivery_tracking_created ON delivery_tracking [0006_products_extended]
- idx_delivery_tracking_delivery ON delivery_tracking [0006_products_extended]
- idx_delivery_tracking_order ON delivery_tracking [0006_products_extended]
- idx_delivery_zones_active ON delivery_zones [0008_geo]
- idx_delivery_zones_confectioner ON delivery_zones [0008_geo]
- idx_direct_payments_confectioner ON direct_payments [0093_direct_payments]
- idx_direct_payments_order ON direct_payments [0093_direct_payments]
- idx_domain_events_entity ON domain_events [0053_ops_center]
- idx_domain_events_type ON domain_events [0053_ops_center]
- idx_drafts_updated ON cake_builder_drafts [0004_cake_builder_chat]
- idx_drafts_user ON cake_builder_drafts [0004_cake_builder_chat]
- idx_email_messages_created_at ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_direction ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_message_id ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_order_id ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_status ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_ticket_id ON email_messages [0019_missing_runtime_tables]
- idx_email_messages_user_id ON email_messages [0019_missing_runtime_tables]
- idx_escrow_order ON escrow_accounts [0011_rbac_franchise_escrow]
- idx_escrow_status ON escrow_accounts [0011_rbac_franchise_escrow]
- idx_fav_confectioners_user ON favorite_confectioners [0006_products_extended]
- idx_favorites_product ON product_favorites [0002_marketplace]
- idx_favorites_user ON product_favorites [0002_marketplace]
- idx_fillings_active ON fillings [0010_extended_catalog]
- idx_fillings_category ON fillings [0043_additive_schema_alignment]
- idx_fillings_created_by ON fillings [0020_filling_moderation]
- idx_fillings_flavor_group ON fillings [0010_extended_catalog]
- idx_fillings_flavor_status ON fillings [0020_filling_moderation]
- idx_fillings_status ON fillings [0020_filling_moderation]
- idx_fillings_status_usage ON fillings [0024_supabase_optimization]
- idx_fillings_usage_count ON fillings [0020_filling_moderation]
- idx_financial_ledger_created ON financial_ledger [0063a_financial_ledger]
- idx_financial_ledger_order ON financial_ledger [0063a_financial_ledger]
- idx_financial_ledger_payment ON financial_ledger [0063a_financial_ledger]
- idx_financial_ledger_refund ON financial_ledger [0063a_financial_ledger]
- idx_franchise_networks_franchiser ON franchise_networks [0011_rbac_franchise_escrow]
- idx_franchise_points_network ON franchise_points [0011_rbac_franchise_escrow]
- idx_fraud_alerts_alert_type ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_alerts_created_at ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_alerts_order_id ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_alerts_severity ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_alerts_status ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_alerts_user_id ON fraud_alerts [0019_missing_runtime_tables]
- idx_fraud_log_created_at ON fraud_log [0019_missing_runtime_tables]
- idx_fraud_log_event_type ON fraud_log [0019_missing_runtime_tables]
- idx_fraud_log_fingerprint ON fraud_log [0019_missing_runtime_tables]
- idx_fraud_log_is_blocked ON fraud_log [0019_missing_runtime_tables]
- idx_fraud_log_order_id ON fraud_log [0019_missing_runtime_tables]
- idx_fraud_log_user_id ON fraud_log [0019_missing_runtime_tables]
- idx_gift_certs_code ON gift_certificates [0010_extended_catalog]
- idx_gift_certs_purchaser ON gift_certificates [0010_extended_catalog]
- idx_holiday_reminders_date ON holiday_reminders [0010_extended_catalog]
- idx_holiday_reminders_user ON holiday_reminders [0010_extended_catalog]
- idx_holidays_active ON holidays [0021_holidays_events]
- idx_holidays_category ON holidays [0021_holidays_events]
- idx_holidays_month_day ON holidays [0021_holidays_events]
- idx_holidays_region ON holidays [0021_holidays_events]
- idx_holidays_sort ON holidays [0021_holidays_events]
- idx_holidays_type ON holidays [0021_holidays_events]
- idx_inquiries_city ON inquiries [0004_cake_builder_chat]
- idx_inquiries_expires ON inquiries [0004_cake_builder_chat]
- idx_inquiries_project_city ON inquiries [0063_cake_project_spec]
- idx_inquiries_status ON inquiries [0004_cake_builder_chat]
- idx_inquiries_user ON inquiries [0004_cake_builder_chat]
- idx_interactions_created ON customer_interactions [0005_crm_cms]
- idx_interactions_user ON customer_interactions [0005_crm_cms]
- idx_inventory_movements_item_created ON inventory_movements [0046_inventory_movements]
- idx_inventory_movements_order ON inventory_movements [0046_inventory_movements]
- idx_inventory_movements_user_created ON inventory_movements [0046_inventory_movements]
- idx_inventory_owner ON inventory_items [0010_extended_catalog]
- idx_inventory_write_offs_order ON inventory_write_offs [0049_inventory_write_off_idempotency]
- idx_inventory_write_offs_owner_created ON inventory_write_offs [0049_inventory_write_off_idempotency]
- idx_jobs_active ON scheduled_jobs [0005_crm_cms]
- idx_jobs_next_run ON scheduled_jobs [0005_crm_cms]
- idx_knowledge_base_active ON knowledge_base [0096_knowledge_base_rag]
- idx_knowledge_base_priority ON knowledge_base [0096_knowledge_base_rag]
- idx_lead_activities_lead ON lead_activities [0005_crm_cms]
- idx_lead_activities_scheduled ON lead_activities [0005_crm_cms]
- idx_leads_assigned ON leads [0005_crm_cms]
- idx_leads_created ON leads [0005_crm_cms]
- idx_leads_source ON leads [0005_crm_cms]
- idx_leads_status ON leads [0005_crm_cms]
- idx_lesson_enrollments_lesson ON lesson_enrollments [0010_extended_catalog]
- idx_lesson_enrollments_lesson_user ON lesson_enrollments [0050_hot_path_indexes]
- idx_lessons_confectioner ON lessons [0010_extended_catalog]
- idx_lessons_scheduled ON lessons [0010_extended_catalog]
- idx_loyalty_exchanges_partner ON loyalty_point_exchanges [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_exchanges_status ON loyalty_point_exchanges [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_exchanges_user ON loyalty_point_exchanges [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_partners_active ON loyalty_partners [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_partners_type ON loyalty_partners [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_partners_user ON loyalty_partners [0012_new_roles_recipes_loyalty_ai]
- idx_loyalty_tx_order_type ON loyalty_transactions [0050_hot_path_indexes]
- idx_loyalty_user ON loyalty_transactions [0010_extended_catalog]
- idx_message_reads_message ON chat_message_reads [0004_cake_builder_chat]
- idx_message_reads_user ON chat_message_reads [0004_cake_builder_chat]
- idx_moderation_content ON moderation_queue [0005_crm_cms]
- idx_moderation_pending ON moderation_queue [0005_crm_cms]
- idx_moderation_reports_created_at ON moderation_reports [0019_missing_runtime_tables]
- idx_moderation_reports_item ON moderation_reports [0019_missing_runtime_tables]
- idx_moderation_reports_moderator ON moderation_reports [0019_missing_runtime_tables]
- idx_moderation_reports_reporter ON moderation_reports [0019_missing_runtime_tables]
- idx_moderation_reports_status ON moderation_reports [0019_missing_runtime_tables]
- idx_moderation_status ON moderation_queue [0005_crm_cms]
- idx_mv_revenue_confectioner_month ON mv_confectioner_monthly_revenue UNIQUE [0024_supabase_optimization]
- idx_nav_active ON cms_nav_menu [0005_crm_cms]
- idx_nav_location ON cms_nav_menu [0005_crm_cms]
- idx_nav_parent ON cms_nav_menu [0005_crm_cms]
- idx_neg_messages_created ON negotiation_messages [0004_cake_builder_chat]
- idx_neg_messages_negotiation ON negotiation_messages [0004_cake_builder_chat]
- idx_negotiations_confectioner ON negotiations [0004_cake_builder_chat]
- idx_negotiations_inquiry ON negotiations [0004_cake_builder_chat]
- idx_negotiations_status ON negotiations [0004_cake_builder_chat]
- idx_negotiations_user ON negotiations [0004_cake_builder_chat]
- idx_notifications_unread ON notifications [0010_extended_catalog]
- idx_notifications_user ON notifications [0010_extended_catalog]
- idx_notifications_user_created ON notifications [0032_db_fixes_and_optimization]
- idx_notifications_user_unread ON notifications [0024_supabase_optimization]
- idx_operator_escalations_room ON operator_escalations [0043_additive_schema_alignment]
- idx_operator_escalations_user ON operator_escalations [0043_additive_schema_alignment]
- idx_ops_tasks_assignee ON ops_tasks [0053_ops_center]
- idx_ops_tasks_queue ON ops_tasks [0053_ops_center]
- idx_ops_tasks_role ON ops_tasks [0053_ops_center]
- idx_order_checklist_order ON order_production_checklist [0054_order_lifecycle_capacity]
- idx_order_items_order ON order_items [0002_marketplace]
- idx_order_items_product ON order_items [0002_marketplace]
- idx_order_media_order ON order_media [0054_order_lifecycle_capacity]
- idx_order_production_risk ON order_production [0054_order_lifecycle_capacity]
- idx_order_status_history_order ON order_status_history [0006_products_extended]
- idx_orders_confectioner ON orders [0002_marketplace]
- idx_orders_confectioner_status_date ON orders [0024_supabase_optimization]
- idx_orders_created ON orders [0002_marketplace]
- idx_orders_created_at ON orders [0032_db_fixes_and_optimization]
- idx_orders_customer_created ON orders [0032_db_fixes_and_optimization]
- idx_orders_customer_status_date ON orders [0024_supabase_optimization]
- idx_orders_escrow_hold ON orders [0034_money_path_identity]
- idx_orders_number ON orders [0002_marketplace]
- idx_orders_payout_batch ON orders [0034_money_path_identity]
- idx_orders_payout_request ON orders [0037_payout_linkage]
- idx_orders_payout_reserved ON orders [0036_payout_integrity]
- idx_orders_personal_moment_neg ON orders [0099_personal_moments_resilience]
- idx_orders_status ON orders [0002_marketplace]
- idx_orders_user ON orders [0002_marketplace]
- idx_org_verif_conf_created ON organization_verifications [0032_db_fixes_and_optimization]
- idx_org_verif_conf_id ON organization_verifications [0031_org_verifications_schema]
- idx_org_verif_created_at ON organization_verifications [0031_org_verifications_schema]
- idx_org_verif_inn ON organization_verifications [0031_org_verifications_schema]
- idx_org_verif_user_id ON organization_verifications [0031_org_verifications_schema]
- idx_partner_offers_active ON builder_partner_offers [0014_builder_config]
- idx_partner_offers_city ON builder_partner_offers [0014_builder_config]
- idx_partner_offers_partner ON builder_partner_offers [0014_builder_config]
- idx_partner_offers_type ON builder_partner_offers [0014_builder_config]
- idx_payment_settings_history_created ON payment_settings_history [0093_direct_payments]
- idx_payments_order ON payments [0002_marketplace]
- idx_payments_status ON payments [0002_marketplace]
- idx_payments_yookassa_id ON payments [0002_marketplace]
- idx_payouts_confectioner_id ON payouts [0019_missing_runtime_tables]
- idx_payouts_method ON payouts [0019_missing_runtime_tables]
- idx_payouts_requested_at ON payouts [0019_missing_runtime_tables]
- idx_payouts_status ON payouts [0019_missing_runtime_tables]
- idx_payouts_transaction_id ON payouts [0019_missing_runtime_tables]
- idx_payouts_user ON payout_requests [0009_cms_payments_extended]
- idx_po_history_order ON purchase_order_status_history [0064a_supplier_procurement]
- idx_po_items_order ON purchase_order_items [0064a_supplier_procurement]
- idx_pricing_active ON confectioner_pricing [0023_pricing_components]
- idx_pricing_city ON confectioner_pricing [0023_pricing_components]
- idx_pricing_confectioner ON confectioner_pricing [0023_pricing_components]
- idx_pricing_confectioner_city ON confectioner_pricing [0023_pricing_components]
- idx_product_attributes_product ON product_attributes [0002_marketplace]
- idx_product_images_primary ON product_images [0002_marketplace]
- idx_product_images_product ON product_images [0002_marketplace]
- idx_product_media_list ON product_media [0052_product_card_media]
- idx_product_media_status ON product_media [0052_product_card_media]
- idx_product_price_audit_product ON product_price_audit [0083_product_price_history]
- idx_product_price_history_lookup ON product_price_history [0083_product_price_history]
- idx_product_slices_product_sort_created ON product_slices [0064_product_slices_rls]
- idx_product_variants_default ON product_variants [0006_products_extended]
- idx_product_variants_product ON product_variants [0006_products_extended]
- idx_product_videos_primary ON product_videos [0006_products_extended]
- idx_product_videos_product ON product_videos [0006_products_extended]
- idx_products_category ON products [0002_marketplace]
- idx_products_category_active ON products [0024_supabase_optimization]
- idx_products_confectioner ON products [0002_marketplace]
- idx_products_dietary ON products [0002_marketplace]
- idx_products_featured ON products [0002_marketplace]
- idx_products_price ON products [0002_marketplace]
- idx_products_search ON products [0002_marketplace]
- idx_products_status ON products [0002_marketplace]
- idx_products_status_created ON products [0032_db_fixes_and_optimization]
- idx_products_status_reviews ON products [0051_hot_query_indexes]
- idx_products_tags ON products [0002_marketplace]
- idx_products_title_trgm ON products [0002_marketplace]
- idx_profiles_notify_prefs ON profiles [0042_profile_notify_prefs]
- idx_promo_active ON promo_codes [0005_crm_cms]
- idx_promo_code ON promo_codes [0005_crm_cms]
- idx_promo_usages_code ON promo_code_usages [0005_crm_cms]
- idx_promo_usages_user ON promo_code_usages [0005_crm_cms]
- idx_prt_expires ON password_reset_tokens [0091_password_reset_tokens]
- idx_prt_user_id ON password_reset_tokens [0091_password_reset_tokens]
- idx_purchase_draft_items_draft ON purchase_draft_items [0053_ops_center]
- idx_purchase_drafts_owner ON purchase_drafts [0053_ops_center]
- idx_purchase_orders_buyer ON purchase_orders [0064a_supplier_procurement]
- idx_purchase_orders_status ON purchase_orders [0064a_supplier_procurement]
- idx_purchase_orders_supplier ON purchase_orders [0064a_supplier_procurement]
- idx_push_subs_user ON push_subscriptions [0010_extended_catalog]
- idx_quote_city ON quote_requests [0023_pricing_components]
- idx_quote_confectioners ON quote_requests [0023_pricing_components]
- idx_quote_created ON quote_requests [0023_pricing_components]
- idx_quote_customer ON quote_requests [0023_pricing_components]
- idx_quote_status ON quote_requests [0023_pricing_components]
- idx_quote_status_created ON quote_requests [0024_supabase_optimization]
- idx_quotes_confectioner ON confectioner_quotes [0023_pricing_components]
- idx_quotes_confectioner_status ON confectioner_quotes [0024_supabase_optimization]
- idx_quotes_request ON confectioner_quotes [0023_pricing_components]
- idx_quotes_status ON confectioner_quotes [0023_pricing_components]
- idx_recipe_acceptances_confectioner ON recipe_acceptances [0092_recipe_acceptances_canonical]
- idx_recipe_acceptances_recipe ON recipe_acceptances [0092_recipe_acceptances_canonical]
- idx_recipe_acceptances_status ON recipe_acceptances [0092_recipe_acceptances_canonical]
- idx_recipe_card_cost_history_version ON recipe_card_cost_history [0070_recipe_production_contour]
- idx_recipe_cook_logs_recipe ON recipe_cook_logs [0092_recipe_acceptances_canonical]
- idx_recipe_cook_logs_user ON recipe_cook_logs [0092_recipe_acceptances_canonical]
- idx_recipe_ingredient_substitutes_ingredient ON recipe_ingredient_substitutes [0066_recipe_children]
- idx_recipe_ingredients_recipe ON recipe_ingredients [0053_ops_center]
- idx_recipe_marketplace_author ON recipe_marketplace [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_marketplace_published ON recipe_marketplace [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_marketplace_slug ON recipe_marketplace [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_marketplace_tags ON recipe_marketplace [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_media_ai_generated ON recipe_media [0066_recipe_children]
- idx_recipe_media_recipe ON recipe_media [0066_recipe_children]
- idx_recipe_production_batches_owner ON recipe_production_batches [0070_recipe_production_contour]
- idx_recipe_production_batches_version ON recipe_production_batches [0070_recipe_production_contour]
- idx_recipe_production_card_versions_card ON recipe_production_card_versions [0070_recipe_production_contour]
- idx_recipe_production_cards_owner ON recipe_production_cards [0070_recipe_production_contour]
- idx_recipe_production_cards_recipe ON recipe_production_cards [0070_recipe_production_contour]
- idx_recipe_production_ingredients_card ON recipe_production_ingredients [0070_recipe_production_contour]
- idx_recipe_purchases_active ON recipe_purchases [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_purchases_buyer ON recipe_purchases [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_purchases_payment ON recipe_purchases [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_purchases_recipe ON recipe_purchases [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_sources_recipe ON recipe_sources [0066_recipe_children]
- idx_recipe_steps_recipe ON recipe_steps [0066_recipe_children]
- idx_recipe_subs_author ON recipe_subscriptions [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_subs_status ON recipe_subscriptions [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_subs_subscriber ON recipe_subscriptions [0012_new_roles_recipes_loyalty_ai]
- idx_recipe_variants_recipe ON recipe_variants [0066_recipe_children]
- idx_recipe_versions_created_by ON recipe_versions [0066_recipe_children]
- idx_recipes_author ON recipes [0010_extended_catalog]
- idx_recipes_status ON recipes [0010_extended_catalog]
- idx_recipes_status_published ON recipes [0065_recipes_content_extension]
- idx_recipes_tags ON recipes [0065_recipes_content_extension]
- idx_recipes_title_trgm ON recipes [0065_recipes_content_extension]
- idx_refunds_initiated_by_created ON refunds [0041_refund_idempotency]
- idx_refunds_open_queue ON refunds [0041_refund_idempotency]
- idx_refunds_order ON refunds [0009_cms_payments_extended]
- idx_refunds_payment ON refunds [0009_cms_payments_extended]
- idx_refunds_status ON refunds [0009_cms_payments_extended]
- idx_repeat_templates_user ON repeat_order_templates [0006_products_extended]
- idx_reports_content ON content_reports [0005_crm_cms]
- idx_reports_status ON content_reports [0005_crm_cms]
- idx_reviews_approved_helpful ON product_reviews [0051_hot_query_indexes]
- idx_reviews_order ON product_reviews [0057_order_reviews]
- idx_reviews_product ON product_reviews [0002_marketplace]
- idx_reviews_status ON reviews [0043_additive_schema_alignment]
- idx_reviews_user ON product_reviews [0002_marketplace]
- idx_revisions_negotiation ON negotiation_revisions [0004_cake_builder_chat]
- idx_role_permissions_role ON role_permissions [0011_rbac_franchise_escrow]
- idx_royalty_network ON royalty_payments [0011_rbac_franchise_escrow]
- idx_royalty_period ON royalty_payments [0011_rbac_franchise_escrow]
- idx_service_bookings_provider ON service_bookings [0040_local_runtime]
- idx_service_bookings_user ON service_bookings [0040_local_runtime]
- idx_service_products_active_created ON service_products [0051_hot_query_indexes]
- idx_service_products_category ON service_products [0029_service_products]
- idx_service_products_city ON service_products [0029_service_products]
- idx_service_products_created_at ON service_products [0029_service_products]
- idx_service_products_is_active ON service_products [0029_service_products]
- idx_service_products_popular ON service_products [0032_db_fixes_and_optimization]
- idx_service_products_provider ON service_products [0029_service_products]
- idx_service_products_provider_active ON service_products [0032_db_fixes_and_optimization]
- idx_service_products_role ON service_products [0029_service_products]
- idx_settings_category ON cms_site_settings [0005_crm_cms]
- idx_settings_public ON cms_site_settings [0005_crm_cms]
- idx_split_payment_confectioner ON split_payments [0011_rbac_franchise_escrow]
- idx_split_payment_order ON split_payments [0011_rbac_franchise_escrow]
- idx_stock_movements_inventory ON stock_movements [0010_extended_catalog]
- idx_subscriptions_active ON subscriptions [0010_extended_catalog]
- idx_subscriptions_user ON subscriptions [0010_extended_catalog]
- idx_supplier_movements_order ON supplier_product_movements [0064a_supplier_procurement]
- idx_supplier_movements_product ON supplier_product_movements [0064a_supplier_procurement]
- idx_supplier_products_category ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_products_is_active ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_products_low_stock ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_products_product_name ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_products_public_catalog ON supplier_products [0064a_supplier_procurement]
- idx_supplier_products_sku ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_products_status ON supplier_products [0064a_supplier_procurement]
- idx_supplier_products_supplier_id ON supplier_products [0019_missing_runtime_tables]
- idx_supplier_profiles_user ON supplier_profiles [0064a_supplier_procurement]
- idx_supplier_profiles_verification ON supplier_profiles [0064a_supplier_procurement]
- idx_supplier_reviews_profile ON supplier_profile_reviews [0064a_supplier_procurement]
- idx_tasting_bookings_tasting ON tasting_bookings [0008_geo]
- idx_tasting_bookings_user ON tasting_bookings [0008_geo]
- idx_tastings_atelier ON tastings [0008_geo]
- idx_tastings_date ON tastings [0008_geo]
- idx_telegram_link_codes_user ON telegram_link_codes [0096_knowledge_base_rag]
- idx_telegram_user_links_chat ON telegram_user_links [0096_knowledge_base_rag]
- idx_telegram_user_links_user ON telegram_user_links [0096_knowledge_base_rag]
- idx_tender_invitations_confectioner ON tender_invitations [0007_tenders]
- idx_tender_invitations_tender ON tender_invitations [0007_tenders]
- idx_tender_offers_confectioner ON tender_offers [0007_tenders]
- idx_tender_offers_tender ON tender_offers [0007_tenders]
- idx_tender_offers_winner ON tender_offers [0007_tenders]
- idx_tender_reviews_tender ON tender_reviews [0007_tenders]
- idx_tenders_city ON tenders [0007_tenders]
- idx_tenders_customer ON tenders [0007_tenders]
- idx_tenders_end_date ON tenders [0007_tenders]
- idx_tenders_status ON tenders [0007_tenders]
- idx_ticket_messages_sender ON ticket_messages [0005_crm_cms]
- idx_ticket_messages_ticket ON ticket_messages [0005_crm_cms]
- idx_tickets_assigned ON support_tickets [0005_crm_cms]
- idx_tickets_priority ON support_tickets [0005_crm_cms]
- idx_tickets_status ON support_tickets [0005_crm_cms]
- idx_tickets_user ON support_tickets [0005_crm_cms]
- idx_typing_channel ON chat_typing [0004_cake_builder_chat]
- idx_typing_expires ON chat_typing [0004_cake_builder_chat]
- idx_typing_user ON chat_typing [0004_cake_builder_chat]
- idx_uploads_category ON uploads [0015_uploads_registry]
- idx_uploads_uploaded_by ON uploads [0015_uploads_registry]
- idx_uploads_url ON uploads [0015_uploads_registry]
- idx_user_challenges_open ON user_challenges [0044_user_challenges_claim]
- idx_user_favorite_cities_city ON user_favorite_cities [0095_user_favorite_cities]
- idx_user_favorite_cities_user ON user_favorite_cities [0095_user_favorite_cities]
- idx_user_roles_role ON user_roles [0001_init]
- idx_user_roles_user_active ON user_roles [0032_db_fixes_and_optimization]
- idx_user_roles_user_id ON user_roles [0001_init]
- idx_venue_bookings_event_date ON venue_bookings [0033_venue_bookings]
- idx_venue_bookings_status ON venue_bookings [0033_venue_bookings]
- idx_venue_bookings_user ON venue_bookings [0033_venue_bookings]
- idx_venue_bookings_venue ON venue_bookings [0033_venue_bookings]
- idx_venue_bookings_venue_status ON venue_bookings [0033_venue_bookings]
- idx_venues_capacity ON venues [0019_missing_runtime_tables]
- idx_venues_city ON venues [0019_missing_runtime_tables]
- idx_venues_city_active ON venues [0032_db_fixes_and_optimization]
- idx_venues_created_at ON venues [0019_missing_runtime_tables]
- idx_venues_is_active ON venues [0019_missing_runtime_tables]
- idx_venues_is_verified ON venues [0019_missing_runtime_tables]
- idx_venues_owner_id ON venues [0019_missing_runtime_tables]
- idx_venues_price ON venues [0019_missing_runtime_tables]
- idx_video_feed_active_rating ON video_feed_items [0051_hot_query_indexes]
- oauth_identity_links_user_id_idx ON oauth_identity_links [0056_oauth_identity_links]
- uq_capacity_reservations_order_active ON capacity_reservations UNIQUE [0054_order_lifecycle_capacity]
- uq_cart_user_client_ref ON cart_items UNIQUE [0062a_cart_sync_custom]
- uq_chat_channels_order_id ON chat_channels UNIQUE [0060_p11_hardening_integrity]
- uq_chat_messages_idem ON chat_messages UNIQUE [0040_local_runtime]
- uq_domain_events_dedup ON domain_events UNIQUE [0060_p11_hardening_integrity]
- uq_fillings_name ON fillings UNIQUE [0060_p11_hardening_integrity]
- uq_financial_ledger_idem_key ON financial_ledger UNIQUE [0063a_financial_ledger]
- uq_inventory_write_offs_batch ON inventory_write_offs UNIQUE [0071_inventory_writeoff_idempotency_rls]
- uq_inventory_write_offs_idempotency ON inventory_write_offs UNIQUE [0071_inventory_writeoff_idempotency_rls]
- uq_notifications_dedup ON notifications UNIQUE [0060_p11_hardening_integrity]
- uq_orders_idempotency ON orders UNIQUE [0060_p11_hardening_integrity]
- uq_product_media_cover ON product_media UNIQUE [0052_product_card_media]
- uq_product_price_history_idempotency ON product_price_history UNIQUE [0083_product_price_history]
- uq_product_reviews_order ON product_reviews UNIQUE [0060_p11_hardening_integrity]
- uq_purchase_orders_idempotency ON purchase_orders UNIQUE [0064a_supplier_procurement]
- uq_recipe_marketplace_active_recipe ON recipe_marketplace UNIQUE [0068_recipe_marketplace_bridge]
- uq_recipe_purchases_recipe_buyer ON recipe_purchases UNIQUE [0072_recipe_purchases_entitlement]
- uq_refunds_one_requested_per_payment ON refunds UNIQUE [0041_refund_idempotency]
- uq_refunds_user_idempotency ON refunds UNIQUE [0041_refund_idempotency]
- user_consent_events_user_type_idx ON user_consent_events [0061a_user_consent_events]

## Представления
- IF (materialized) [0011_rbac_franchise_escrow]
- IF (materialized) [0011_rbac_franchise_escrow]
- IF (materialized) [0011_rbac_franchise_escrow]
- IF (materialized) [0011_rbac_franchise_escrow]
- IF (materialized) [0011_rbac_franchise_escrow]
- IF (materialized) [0024_supabase_optimization]
- v_order_money  [0034_money_path_identity]