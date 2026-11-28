-- ============================================================================
-- 0090_cities.sql — справочник городов для город-селектора (ТЗ «City Selector»)
-- ============================================================================
-- Проект: Уездный кондитер (CONDITERA)
--
-- Зачем: город пользователя влияет на выдачу кондитеров, товаров, конструктора
-- и доставки. Нужна единая сущность City с slug (для URL/cookie), координатами
-- (для обратного геокодирования «lat,lng → ближайший город») и флагом isMajor
-- (крупные города для быстрого доступа в селекторе).
--
-- Стиль колонок: camelCase в кавычках — как в 0017 (confectioners).
--
-- Идемпотентно: CREATE TABLE/INDEX IF NOT EXISTS + ON CONFLICT (slug) DO
-- NOTHING — уже существующие (возможно отредактированные админом) города
-- НЕ перезатираются. Повторный запуск безопасен.
--
-- Координаты — центры городов (WGS-84), используются /api/geo/reverse для
-- offline-обратного геокодирования (ближайший город по haversine), поэтому
-- внешние геосервисы не обязательны (self-hosted, без утечки координат наружу).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Таблица cities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cities (
  id          text PRIMARY KEY,                       -- стабильные сиды 'city_*', новые — gen_random_uuid()::text
  name        text NOT NULL,                          -- «Казань»
  slug        text NOT NULL UNIQUE,                   -- «kazan»
  region      text,                                   -- «Татарстан» (различение одноимённых городов)
  latitude    double precision,
  longitude   double precision,
  "isMajor"   boolean NOT NULL DEFAULT false,         -- крупные города — быстрый доступ в селекторе
  "isActive"  boolean NOT NULL DEFAULT true,
  "sortOrder" integer NOT NULL DEFAULT 0,             -- крупные: 1..N по населению; остальные: 200+
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cities_name      ON public.cities (name);
CREATE INDEX IF NOT EXISTS idx_cities_is_major  ON public.cities ("isMajor") WHERE "isActive" = true;
CREATE INDEX IF NOT EXISTS idx_cities_sort      ON public.cities ("sortOrder");

-- ---------------------------------------------------------------------------
-- 2. RLS: публичное чтение активных городов, запись — только service-role
--    (API работает под supabaseAdmin и RLS не подчиняется; политики нужны
--    для возможных прямых anon-чтений).
-- ---------------------------------------------------------------------------
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cities_public_read ON public.cities;
CREATE POLICY cities_public_read ON public.cities
  FOR SELECT TO anon, authenticated
  USING ("isActive" = true);

-- ---------------------------------------------------------------------------
-- 3. Сиды: 40 крупных городов РФ (isMajor, sortOrder по населению)
--    + города из seed_confectioners.sql и их зон доставки (isMajor=false).
--    ON CONFLICT (slug) DO NOTHING.
-- ---------------------------------------------------------------------------
INSERT INTO public.cities (id, name, slug, region, latitude, longitude, "isMajor", "sortOrder") VALUES
  ('city_moscow',          'Москва',             'moskva',                 'Москва',                 55.7558, 37.6173,  true, 1),
  ('city_spb',             'Санкт-Петербург',    'sankt-peterburg',        'Санкт-Петербург',        59.9311, 30.3609,  true, 2),
  ('city_novosibirsk',     'Новосибирск',        'novosibirsk',            'Новосибирская область',  55.0084, 82.9357,  true, 3),
  ('city_ekaterinburg',    'Екатеринбург',       'ekaterinburg',           'Свердловская область',   56.8389, 60.6057,  true, 4),
  ('city_kazan',           'Казань',             'kazan',                  'Республика Татарстан',   55.7963, 49.1088,  true, 5),
  ('city_nizhny_novgorod', 'Нижний Новгород',    'nizhniy-novgorod',       'Нижегородская область',  56.3269, 44.0059,  true, 6),
  ('city_chelyabinsk',     'Челябинск',          'chelyabinsk',            'Челябинская область',    55.1644, 61.4368,  true, 7),
  ('city_samara',          'Самара',             'samara',                 'Самарская область',      53.1959, 50.1002,  true, 8),
  ('city_omsk',            'Омск',               'omsk',                   'Омская область',         54.9885, 73.3242,  true, 9),
  ('city_rostov_on_don',   'Ростов-на-Дону',     'rostov-na-donu',         'Ростовская область',     47.2357, 39.7015,  true, 10),
  ('city_ufa',             'Уфа',                'ufa',                    'Республика Башкортостан',54.7388, 55.9721,  true, 11),
  ('city_krasnoyarsk',     'Красноярск',         'krasnoyarsk',            'Красноярский край',      56.0153, 92.8932,  true, 12),
  ('city_voronezh',        'Воронеж',            'voronezh',               'Воронежская область',    51.6720, 39.1843,  true, 13),
  ('city_perm',            'Пермь',              'perm',                   'Пермский край',          58.0105, 56.2502,  true, 14),
  ('city_volgograd',       'Волгоград',          'volgograd',              'Волгоградская область',  48.7080, 44.5133,  true, 15),
  ('city_krasnodar',       'Краснодар',          'krasnodar',              'Краснодарский край',     45.0355, 38.9753,  true, 16),
  ('city_tyumen',          'Тюмень',             'tyumen',                 'Тюменская область',      57.1530, 65.5343,  true, 17),
  ('city_saratov',         'Саратов',            'saratov',                'Саратовская область',    51.5336, 46.0343,  true, 18),
  ('city_tula',            'Тула',               'tula',                   'Тульская область',       54.1961, 37.6182,  true, 19),
  ('city_tver',            'Тверь',              'tver',                   'Тверская область',       56.8587, 35.9176,  true, 20),
  ('city_yaroslavl',       'Ярославль',          'yaroslavl',              'Ярославская область',    57.6261, 39.8845,  true, 21),
  ('city_izhevsk',         'Ижевск',             'izhevsk',                'Удмуртская Республика',  56.8527, 53.2115,  true, 22),
  ('city_barnaul',         'Барнаул',            'barnaul',                'Алтайский край',         53.3606, 83.7636,  true, 23),
  ('city_ulyanovsk',       'Ульяновск',          'ulyanovsk',              'Ульяновская область',    54.3142, 48.4031,  true, 24),
  ('city_irkutsk',         'Иркутск',            'irkutsk',                'Иркутская область',      52.2871, 104.3050, true, 25),
  ('city_khabarovsk',      'Хабаровск',          'khabarovsk',             'Хабаровский край',       48.4802, 135.0719, true, 26),
  ('city_vladivostok',     'Владивосток',        'vladivostok',            'Приморский край',        43.1155, 131.8855, true, 27),
  ('city_tomsk',           'Томск',              'tomsk',                  'Томская область',        56.4846, 84.9476,  true, 28),
  ('city_orenburg',        'Оренбург',           'orenburg',               'Оренбургская область',   51.7727, 55.0988,  true, 29),
  ('city_ryazan',          'Рязань',             'ryazan',                 'Рязанская область',      54.6295, 39.7415,  true, 30),
  ('city_astrakhan',       'Астрахань',          'astrakhan',              'Астраханская область',   46.3497, 48.0408,  true, 31),
  ('city_penza',           'Пенза',              'penza',                  'Пензенская область',     53.2007, 45.0046,  true, 32),
  ('city_lipetsk',         'Липецк',             'lipetsk',                'Липецкая область',       52.6031, 39.5708,  true, 33),
  ('city_kirov',           'Киров',              'kirov',                  'Кировская область',      58.6035, 49.6679,  true, 34),
  ('city_cheboksary',      'Чебоксары',          'cheboksary',             'Чувашская Республика',   56.1439, 47.2489,  true, 35),
  ('city_kaliningrad',     'Калининград',        'kaliningrad',            'Калининградская область',54.7104, 20.4522,  true, 36),
  ('city_kursk',           'Курск',              'kursk',                  'Курская область',        51.7373, 36.1874,  true, 37),
  ('city_belgorod',        'Белгород',           'belgorod',               'Белгородская область',   50.5952, 36.5872,  true, 38),
  ('city_sochi',           'Сочи',               'sochi',                  'Краснодарский край',     43.5855, 39.7231,  true, 39),
  ('city_stavropol',       'Ставрополь',         'stavropol',              'Ставропольский край',    45.0428, 41.9734,  true, 40)
ON CONFLICT (slug) DO NOTHING;

-- Города присутствия кондитеров и их зон доставки (демо-сиды + окрестности)
INSERT INTO public.cities (id, name, slug, region, latitude, longitude, "isMajor", "sortOrder") VALUES
  ('city_volokolamsk',     'Волоколамск',        'volokolamsk',            'Московская область',     56.0403, 35.9581,  false, 200),
  ('city_mozhaysk',        'Можайск',            'mozhaysk',               'Московская область',     55.5053, 36.0266,  false, 201),
  ('city_klin',            'Клин',               'klin',                   'Московская область',     56.3888, 36.8244,  false, 202),
  ('city_istra',           'Истра',              'istra',                  'Московская область',     55.9152, 36.8624,  false, 203),
  ('city_ruza',            'Руза',               'ruza',                   'Московская область',     55.8355, 36.1936,  false, 204),
  ('city_shchekino',       'Щёкино',             'shchekino',              'Тульская область',       54.0001, 37.5287,  false, 205),
  ('city_novomoskovsk',    'Новомосковск',       'novomoskovsk',           'Тульская область',       54.0111, 38.2761,  false, 206),
  ('city_aleksin',         'Алексин',            'aleksin',                'Тульская область',       54.5074, 37.2224,  false, 207),
  ('city_khimki',          'Химки',              'khimki',                 'Московская область',     55.8970, 37.4297,  false, 208),
  ('city_balashikha',      'Балашиха',           'balashikha',             'Московская область',     55.7963, 37.9385,  false, 209),
  ('city_podolsk',         'Подольск',           'podolsk',                'Московская область',     55.4312, 37.5457,  false, 210),
  ('city_mytishchi',       'Мытищи',             'mytishchi',              'Московская область',     55.9116, 37.7308,  false, 211),
  ('city_krasnogorsk',     'Красногорск',        'krasnogorsk',            'Московская область',     55.8315, 37.3300,  false, 212),
  ('city_odintsovo',       'Одинцово',           'odintsovo',              'Московская область',     55.6777, 37.2696,  false, 213),
  ('city_kudrovo',         'Кудрово',            'kudrovo',                'Ленинградская область',  59.8930, 30.5672,  false, 214),
  ('city_vsevolozhsk',     'Всеволожск',         'vsevolozhsk',            'Ленинградская область',  60.0167, 30.6333,  false, 215)
ON CONFLICT (slug) DO NOTHING;

-- После DDL — сброс кэша схемы PostgREST (конвенция проекта, см. 0056/0061a)
NOTIFY pgrst, 'reload schema';
