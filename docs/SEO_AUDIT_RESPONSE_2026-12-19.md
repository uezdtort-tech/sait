# Ответ на SEO-аудит conditera.ru — 2026-12-19

> Источник: внешний SEO-аудит (таблица «Полный SEO-аудит сайта conditera.ru»,
> 13 пунктов + план «Неделя 1/2/3»). Проверка агента выполнена 2026-12-19
> двумя способами: (1) сверка с актуальным `main` (55e9379e), (2) прямые
> запросы к живому conditera.ru (HTML `/`, `/catalog`, заголовки, sitemap,
> API).

---

## 0. Главный вывод: аудит меряет УСТАРЕВШУЮ сборку, а не текущий код

Живой сайт отдаёт **старый** `<head>`:

| Сигнал | Живой conditera.ru (замер 2026-12-19 16:16 UTC) | main 55e9379e | Что это значит |
|---|---|---|---|
| `<title>` `/` | «Кондитера — от торта до сладкого стола» | «Уездный кондитер — торты и десерты…» | брендинг до 2026-12-16 |
| `<title>` `/catalog` | дубль главной | уникальный «Каталог кондитерских изделий…» | фикс #2 (8817f479) НЕ deployed |
| canonical `/catalog` | `https://conditera.ru` | `https://conditera.ru/catalog` | фикс #4 (8817f479) НЕ deployed |
| hreflang | отсутствует | ru-RU/ru/x-default на каждой странице | фикс #7 (8817f479) НЕ deployed |
| Cache-Control | `s-maxage=60` | `s-maxage=60` (фикс 2026-11-28) | база сборки **старше** 2026-12-16, но **новее** 2026-11-28 |
| sitemap.xml | 23 URL | 23 статических + кондитеры | аудит ошибся («3 URL» — не так) |
| `<html lang>` | `lang="ru"` есть | есть | пункт #10 аудита — «требует подтверждения» → подтверждено, ОК |

**Вывод:** рабочая копия на проде (домашний ПК 192.168.1.52) отстаёт от
GitHub `main`: в ней есть фиксы кэша от 2026-11-28, но нет SEO-коммита
**8817f479** от 2026-12-16 (уникальные title/description/canonical/hreflang
в SSR — ровно то, что «нашёл» аудит в пунктах 1, 2, 5) и нет коммита
**55e9379e** от 2026-12-19 (синхронизация прод-инцидента: 0110
orders.status, типизация login, VAPID). Пересобрать контейнеры без
`git pull` — и аудит «Неделя 1» п. 3–4 закрывается сам.

**Действие (owner, единственное для п. 1/2/5/7/10):**

```bash
cd ~/conditera && git fetch origin && git pull origin main   # до 55e9379e+
bun install
bash supabase/init-scripts/01-apply-migrations.sh            # 0109 RLS + 0110 orders.status
docker compose up -d --build                                 # НЕ docker restart: env из .env читается только при create
```

После rebuild — повторный замер титула `/catalog` (должен стать уникальным)
и canonical (→ `https://conditera.ru/catalog`).

---

## 1. Постраничный вердикт по пунктам аудита

| # | Пункт аудита | Вердикт | Где исправлено |
|---|---|---|---|
| 1 | Дубли title/description на всех страницах | **Уже исправлено в main** (8817f479, 2026-12-16); прод не обновлён | `src/lib/seo-pages.ts` — единый реестр 26 страниц; 27 stub-маршрутов экспортируют `pageMetadata()`; SSR-HTML получает уникальные title/description без JS |
| 2 | Canonical /catalog → главная | **Уже исправлено в main**; прод не обновлён | `pageMetadata()` → `alternates.canonical` по каждому пути; `/product?id=…` канонизируется на `/catalog` (решение о дедупликации query-URL — worklog 2026-11-16) |
| 3 | 503 `/api/catalog/categories`, `/api/video-feed` | **Подтверждено на живом сайте сейчас** (замер: оба 503). Это тот же **P1** из production-watch 2026-12-19 21:01Z (catalog API 500/503), причина — неприменённые миграции БД; код тут ни при чём | Лечится тем же деплоем: `git pull` + `01-apply-migrations.sh` + rebuild. До этого поисковик видит каталог пустым — **п.1 плана «Неделя 1» не закрыт миграциями, а деплоем** |
| 4 | React error #418 (hydration mismatch) | Снят на уровне кода в main; прод показывает ошибку старой сборки | `StoreHydrator` ре hydrates zustand-стор ТОЛЬКО в `useEffect` (после attach дерева) — классическая причина #418 устранена; `<html suppressHydrationWarning>` для theme-атрибутов next-themes. После деплоя — проверить консоль на проде (см. §3) |
| 5 | Нет hreflang | **Уже в main** (8817f479) | layout.tsx + `pageMetadata()`: `ru-RU`, `ru`, `x-default` на каждой странице, абсолютные URL через metadataBase |
| 6 | Нет Product/Offer/BreadcrumbList/LocalBusiness | **Частично уже**, **остаток закрыт сейчас** | BreadcrumbList: уже на /catalog, /confectioners, /confectioners/[slug], /cake-builder. Product/Offer: хелпер существовал, но не использовался → **этим коммитом** подключён SSR-JSON-LD на `/product?id=…` (`fetchProductForSchema` через service_role, только published, тихий fallback). Recipe: есть для рецептов. LocalBusiness: **намеренно не добавляем** — маркетплейс без физической точки; схемное зло (Google требует физ. адрес/часы); Organization уже содержит адрес, контакты, sameAs. Вернёмся, если появятся пункты выдачи |
| 7 | Sitemap «только 3 URL» | **Факт неверен**, и уже расширен в main | Живой sitemap = 23 URL (замер). В main: 23 статических + динамические профили верифицированных кондитеров (`/confectioners/<slug>`, честный per-entity lastmod), ISR 60с. Товарные карточки в sitemap не добавляем сознательно: у карточек canonical → /catalog (query-URL — класс дублей); вернёмся при появлении slug-роута `/product/<slug>` |
| 8 | Нет `/.well-known/security.txt` | **Закрыт этим коммитом** | `public/.well-known/security.txt` (RFC 9116: Contact, Expires ≤ 1 года, Preferred-Languages, Canonical) |
| 9 | meta keywords устарел | Согласны, не влияет | Оставлен (безвреден; Я.Вебмастер исторически читает). Не тратим время |
| 10 | `<html lang="ru">` | **Подтверждено: есть** (и на живом сайте, и в main) | layout.tsx |
| 11 | OG/Twitter Cards | ✅ Совпадает с main | `pageMetadata()` дублирует og:/twitter: per-page |
| 12 | robots.txt | ✅ Совпадает | `src/app/robots.txt/route.ts` (RFC 9309-формат, social crawlers, Sitemap, preview-хост закрыт) |
| 13 | sitemap.xml 200 OK | ✅ Совпадает | ISR revalidate=60 |
| — | Core Web Vitals (план «Неделя 3») | Отложено | RUM-мониторинг: Метрика webvisor уже включена; замер LCP/INP/CLS — после деплоя и восстановления API (сейчас 503 искажают все метрики) |

### Что НОВОГО в этом коммите (остальное уже было в main)

1. **`src/app/product/page.tsx`** — SSR Product/Offer JSON-LD по `?id=uuid|slug`
   (audit #6): тихая загрузка через `supabaseAdmin` (published, not deleted),
   `product_images` сортировка is_primary → sort_order, fallback `/logo.png`,
   AggregateRating только при реальных значениях; при ошибке БД страница
   работает как раньше.
2. **`src/lib/schema-org.tsx`** — `Offer.url` → deep link `/product?id=…`
   (раньше `/catalog?product=…` — URL класса дублей).
3. **`public/.well-known/security.txt`** (audit #8).

---

## 2. Порядок «Неделя 1» — скорректированная версия

Аудит предлагает: 1) 503 → backend; 2) React #418; 3) уникальные
title/description; 4) canonical. По факту пункты 2–4 уже в коде, а пункт 1
— то же самое действие, что и для 2–4: **синхронизировать прод с main**.
Итого один шаг вместо четырёх:

1. `git pull` + миграции + `docker compose up -d --build` (см. §0).
2. Верификация деплоя (5 GET, агент может сделать production-watch):
   - `/catalog`: уникальный title, canonical сам на себя, hreflang ×3;
   - `/api/catalog/categories`: 200;
   - `/api/video-feed`: 200;
   - `/sitemap.xml`: 23+ URL;
   - консоль браузера: нет #418.
3. В Я.Вебмастер/Search Console: «Проверить роботом» для /catalog и /
   (переползание старого кэша выдачи ускоряется на недели).

## 3. Про React #418 — техническая справка

Minified React 19 #418 = hydration mismatch (SSR-HTML ≠ первый клиентский
рендер). В старой сборке причина: zustand persist читал localStorage до
первого клиентского рендера (стор «видел» persisted-состояние, сервер —
нет). В main `StoreHydrator` вызывает `persist.rehydrate()` в `useEffect`
— после attach дерева, поэтому первый клиентский рендер всегда совпадает с
SSR. Тема (next-themes) покрыта `suppressHydrationWarning` на `<html>`.
Если после деплоя #418 появится снова — это внешние инъекции в DOM
(расширения браузера у реальных пользователей; на headless-краулеры не
влияет) — фиксировать URL и сценарий, а не искать в коде.

## 4. Связь с P1 и правами доступа

- 503 каталога = P1 production-watch (частично применённые миграции).
  **0109 (RLS) и 0110 (orders.status) применятся тем же
  `01-apply-migrations.sh` при деплое** — отдельного окна не нужно.
- Напоминание-цепочка (не связано с SEO, но критично): после стабилизации
  — `openssl rand -hex 32` → SECRET_KEY_BASE (pooler recreate) и **отзыв
  push-токена GitHub** (использован ≥6 раз).

— агент, 2026-12-19
