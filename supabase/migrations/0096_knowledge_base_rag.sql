-- ============================================================================
-- 0096_knowledge_base_rag.sql — база знаний (RAG) + привязка Telegram-бота
-- ============================================================================
-- Проект: Уездный кондитер (CONDITERA)
--
-- Зачем (указание владельца, 2026-12): «Telegram-бот с базой знаний (RAG)».
-- До сих пор:
--   • «база знаний» была захардкожена в src/lib/chat-faq.ts (15 тем в коде);
--   • бот отвечал статическими командами и не знал о базе знаний;
--   • per-user Telegram-уведомления (deliverTelegram) были заглушкой,
--     потому что нет связки «бот chat_id ↔ профиль сайта».
--
-- Решение:
--   1. knowledge_base      — редактируемая база знаний (CRUD в админке),
--                            источник контекста для RAG в чате и в боте;
--   2. telegram_user_links — связка профиля сайта с chat_id бота
--                            (снимает заглушку deliverTelegram);
--   3. telegram_link_codes — одноразовые коды привязки: пользователь получает
--                            код на сайте (профиль), отправляет «/link КОД»
--                            боту — бот связывает chat_id с профилем.
--
-- Начальные записи базы знаний сидируются ниже (ON CONFLICT по title —
-- идемпотентно); админ может менять/дополнять через /api/admin/knowledge-base.
--
-- Стиль: camelCase в кавычках (как в 0017+), RLS, идемпотентно
-- (IF NOT EXISTS / DO $$ блоки) — повторный запуск безопасен.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Таблица knowledge_base
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_base (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title       TEXT NOT NULL,                       -- уникальный человекочитаемый заголовок
  category    TEXT NOT NULL DEFAULT 'faq',         -- faq | policy | howto | platform | care
  content     TEXT NOT NULL,                       -- текст ответа/статьи (подставляется в контекст LLM)
  keywords    TEXT NOT NULL DEFAULT '',            -- доп. ключевые слова через запятую для ретривала
  tags        TEXT[] NOT NULL DEFAULT '{}',        -- теги для фильтрации в админке
  priority    INTEGER NOT NULL DEFAULT 0,          -- вес записи при ретривале (0..10)
  "isActive"  BOOLEAN NOT NULL DEFAULT TRUE,
  source      TEXT NOT NULL DEFAULT 'seed',        -- seed | admin | api
  "createdBy" UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT knowledge_base_title_unique UNIQUE (title),
  CONSTRAINT knowledge_base_category_check CHECK (category IN ('faq','policy','howto','platform','care')),
  CONSTRAINT knowledge_base_priority_check CHECK (priority >= 0 AND priority <= 10)
);

CREATE INDEX IF NOT EXISTS idx_knowledge_base_active ON public.knowledge_base ("isActive", category);
CREATE INDEX IF NOT EXISTS idx_knowledge_base_priority ON public.knowledge_base (priority DESC);

COMMENT ON TABLE public.knowledge_base IS
  'База знаний для RAG (чат /api/chat/ai-reply и Telegram-бот): статьи/FAQ/политики платформы';

-- ---------------------------------------------------------------------------
-- 2. Таблица telegram_user_links — профиль сайта ↔ chat_id бота
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telegram_user_links (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  "userId"   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "chatId"   TEXT NOT NULL,                       -- Telegram chat_id (число, но храним TEXT — супер-группы с -100)
  username   TEXT,                                -- @username для логов/админки
  "linkedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "isActive" BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT telegram_user_links_user_unique UNIQUE ("userId"),
  CONSTRAINT telegram_user_links_chat_unique UNIQUE ("chatId")
);

CREATE INDEX IF NOT EXISTS idx_telegram_user_links_user ON public.telegram_user_links ("userId");
CREATE INDEX IF NOT EXISTS idx_telegram_user_links_chat ON public.telegram_user_links ("chatId");

COMMENT ON TABLE public.telegram_user_links IS
  'Связка профиль сайта ↔ Telegram chat_id (снимает заглушку deliverTelegram)';

-- ---------------------------------------------------------------------------
-- 3. Таблица telegram_link_codes — одноразовые коды привязки
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.telegram_link_codes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code        TEXT NOT NULL,                      -- 8 символов A-Z0-9, без похожих (0/O/1/I)
  "userId"    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "usedAt"    TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT telegram_link_codes_code_unique UNIQUE (code)
);

CREATE INDEX IF NOT EXISTS idx_telegram_link_codes_user ON public.telegram_link_codes ("userId");

COMMENT ON TABLE public.telegram_link_codes IS
  'Одноразовые коды привязки Telegram: сайт выдаёт код, бот /link КОД связывает chat_id';

-- ---------------------------------------------------------------------------
-- 4. RLS — каждый пользователь видит только свои связки/коды,
--    knowledge_base читают все аутентифицированные, меняют — админы
--    (сервисный ключ работает в обход RLS: API-роуты держат проверку ролей)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='knowledge_base'
  ) THEN
    ALTER TABLE public.knowledge_base ENABLE ROW LEVEL SECURITY;
    CREATE POLICY knowledge_base_select ON public.knowledge_base
      FOR SELECT USING (auth.uid() IS NOT NULL AND "isActive" = TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='telegram_user_links'
  ) THEN
    ALTER TABLE public.telegram_user_links ENABLE ROW LEVEL SECURITY;
    CREATE POLICY telegram_user_links_select ON public.telegram_user_links
      FOR SELECT USING (auth.uid() = "userId");
    CREATE POLICY telegram_user_links_insert ON public.telegram_user_links
      FOR INSERT WITH CHECK (auth.uid() = "userId");
    CREATE POLICY telegram_user_links_delete ON public.telegram_user_links
      FOR DELETE USING (auth.uid() = "userId");
    -- UPDATE не даём: строка пересоздаётся (upsert) через сервисный ключ
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='telegram_link_codes'
  ) THEN
    ALTER TABLE public.telegram_link_codes ENABLE ROW LEVEL SECURITY;
    CREATE POLICY telegram_link_codes_select ON public.telegram_link_codes
      FOR SELECT USING (auth.uid() = "userId");
    CREATE POLICY telegram_link_codes_insert ON public.telegram_link_codes
      FOR INSERT WITH CHECK (auth.uid() = "userId");
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 5. Сид начальной базы знаний (идемпотентно по title)
--    Факты платформы согласованы с системным промптом «Уездный помощник»
--    (src/app/api/chat/ai-reply/route.ts) и /track в Telegram-боте.
-- ---------------------------------------------------------------------------
INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Оплата заказов и эскроу',
  'policy',
  'Оплата проходит через безопасный расчёт (эскроу): деньги покупателя резервируются платформой и передаются кондитеру только после подтверждения выполнения заказа. Подтверждение оплаты ≠ банковская сверка: платёж считается завершённым после зачисления. Возврат средств оформляется через поддержку, если заказ не выполнен или испорчен.',
  'оплата, эскроу, платёж, деньги, возврат, расчёт',
  ARRAY['оплата','эскроу','безопасность'], 8, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Как отследить заказ',
  'faq',
  'Номер заказа приходит в уведомлении после оформления (формат: номер + дата). На сайте заказ виден в разделе «Заказы», статус обновляется по мере приготовления. В Telegram-боте команда /track и номер заказа покажут актуальный статус и кондитера.',
  'отследить, статус, номер заказа, где заказ, трек',
  ARRAY['заказы','статус'], 9, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Сроки изготовления тортов',
  'howto',
  'Стандартные сроки: бенто-торты и капкейки — от 24 часов; торты до 2 кг — от 48 часов; многоярусные и свадебные — от 5-7 дней. Точный срок указывает кондитер в карточке товара. Срочные заказы возможны по договорённости с кондитером.',
  'сроки, когда готов, сколько дней, срочно, изготовление',
  ARRAY['сроки','заказы'], 8, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Доставка и самовывоз',
  'policy',
  'Доступны два способа получения: доставка курьером (стоимость и радиус зависят от города и кондитера) и самовывоз по адресу кондитера. При оформлении заказа в чекауте можно выбрать сохранённый адрес. Дата и время доставки согласуются в чате заказа.',
  'доставка, самовывоз, курьер, адрес, когда привезут',
  ARRAY['доставка'], 8, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Уход за тортом и хранение',
  'care',
  'Торты с кремом хранятся в холодильнике при +2..+6°C до 72 часов. Перед подачей достаньте торт из холодильника за 30-60 минут — вкус раскрывается при комнатной температуре. Не замораживайте торт с живыми цветами и мастичными декорами. Перевозите торт в горизонтальном положении, в коробке, без прямого солнца.',
  'хранение, уход, холодильник, сколько хранить, перевозка',
  ARRAY['уход','хранение'], 7, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Как стать кондитером на платформе',
  'howto',
  'Регистрация кондитера: подайте заявку с описанием и фото работ. Профиль проходит модерацию администратора (проверка санитарных документов, качества фото, описания). После одобрения открывается кабинет: товары, заказы, чат с покупателями, статистика и выплаты. Комиссия платформы и условия выплат указаны в кабинете кондитера.',
  'кондитер, регистрация, стать, заявка, модерация, комиссия',
  ARRAY['кондитеры','регистрация'], 7, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Программа лояльности и бонусы',
  'policy',
  'За заказы начисляются бонусные баллы: базовая ставка зависит от суммы заказа, повышенная — за отзывы и участие в акциях. Баллы можно списать при следующем заказе. Срок жизни баллов ограничен — следите за уведомлениями об истечении.',
  'баллы, бонусы, лояльность, кэшбэк, скидка',
  ARRAY['лояльность','бонусы'], 7, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Поддержка и эскалация вопросов',
  'faq',
  'Поддержка работает через чат на сайте (кнопка чата внизу экрана): сначала отвечает помощник, сложные вопросы автоматически передаются оператору. В Telegram-боте команда /support откроет варианты связи. Срочные случаи по заказу — пишите в чате заказа: кондитер и оператор видят его сразу.',
  'поддержка, помощь, оператор, жалоба, контакт',
  ARRAY['поддержка'], 9, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Требования к фото и описанию товаров',
  'policy',
  'Фото товара: реальные снимки ваших работ без чужих водяных знаков, хорошее освещение, вес/размер виден или указан в описании. Описание: состав начинки, вес, срок изготовления, условия хранения. Фото и описания проходят автомодерацию и проверку администратора перед публикацией.',
  'фото, описание, карточка товара, модерация, требования',
  ARRAY['товары','модерация'], 6, 'seed'
) ON CONFLICT (title) DO NOTHING;

INSERT INTO public.knowledge_base (title, category, content, keywords, tags, priority, source) VALUES
(
  'Публикации в канале кондитера',
  'howto',
  'Кондитер создаёт карточку публикации в своём профиле (таб «Канал»): текст + изображения. После отправки публикация получает статус «На согласовании» и проверяется администратором платформы. Одобренные публикации выходят в публичную ленту и канал платформы в Telegram. Отклонённые — с указанием причины, можно исправить и отправить снова.',
  'публикация, канал, соцсети, согласование, модерация поста',
  ARRAY['публикации','канал'], 7, 'seed'
) ON CONFLICT (title) DO NOTHING;
