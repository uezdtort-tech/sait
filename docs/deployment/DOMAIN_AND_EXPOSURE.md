# DOMAIN AND EXPOSURE — схема conditera.ru (БЕЗ публикации на этом этапе)

> Обновлено: 2026-10-22 · Схема уже реализована в `Caddyfile` (авто-HTTPS,
> Cloudflare Tunnel, антифрод X-Real-IP). Документ фиксирует: DNS, порты,
> секреты, firewall — что понадобится владельцу КОГДА будет принято решение
> о публикации. Никаких внешних действий в рамках Local Deployment не выполнялось.

## 1. Две поддержанные топологии ingress (уже в Caddyfile)

| Топология | Цепочка | Когда выбирать |
|---|---|---|
| **A. Прямой HTTPS** | клиент → Caddy :80/:443 (авто-сертификат Let's Encrypt) | домен указывает на ПК/сервер напрямую, порт 443 доступен |
| **B. Cloudflare Tunnel** | клиент → CF edge → cloudflared (outbound) → `http://localhost:80` → Caddy | ПК за NAT; нет открытых входящих портов |

Вариант B предпочтителен для домашнего ПК: не требует пробрасывать порты;
реальный IP клиента Caddy берёт из `CF-Connecting-IP` (edge подделать нельзя),
пир Caddy — локальный cloudflared.

## 2. DNS-записи (заполняет владелец у регистратора)

| Запись | Тип | Значение | Топология |
|---|---|---|---|
| `conditera.ru` | A | публичный IP ПК/сервера | A |
| `conditera.ru` | AAAA | публичный IPv6 — **только если IPv6 фактически доступен** | A |
| `www.conditera.ru` | CNAME | `conditera.ru` | A/B |
| `conditera.ru` | A | назначенный туннелем IP / CNAME `<tunnel-id>.cfargotunnel.com` | B |

TTL 300–3600. При Cloudflare-проксировании — включить «Proxied» (оранжевое облако).

## 3. Порты и firewall

**Слушают наружу (единственные):** Caddy `80/tcp`, `443/tcp` (+ `443/udp` HTTP/3).
При топологии B — НИЧЕГО не открывается входящего (туннель outbound :443 с ПК).

**Никогда не публиковать в интернет** (проверить `docker compose ps` / `ss -tlnp`):

| Сервис | Порт | Причина |
|---|---|---|
| PostgreSQL / embedded PG | 5432 / 54329 | данные, без TLS, сервисная роль |
| Supabase Kong/Studio | 8000/3000-studio | admin-поверхность |
| n8n Editor | 5678 | automations + креды (наружу только через caddy-маршрут с basic-auth) |
| Ollama | 11434 | вычислительный ресурс, без auth |
| Meilisearch | 7700 | поиск-данные |
| Redis | 6379 | без auth по умолчанию |

Firewall (ufw-пример для топологии A):

```bash
ufw default deny incoming
ufw allow 22/tcp        # SSH (ограничить по ключам)
ufw allow 80,443/tcp
ufw allow 443/udp       # HTTP/3
ufw enable
```

## 4. Секреты уровня домена

- Сертификаты: Caddy хранит в docker-volume `caddy_data` (авто-продление).
- Cloudflare Tunnel: `cloudflared tunnel login` → токен туннеля в конфиге
  cloudflared-службы (не в репозитории).
- Реселлерский API-токен регистратора — не нужен (DNS меняется вручную).

## 5. Чек-лист перед публикацией (отдельное решение владельца)

1. ☐ Полному прогону SMOKE_TESTS.md на production-like стеке.
2. ☐ Боевые ключи YooKassa + проверка провайдером (webhook IP-allowlist уже в коде).
3. ☐ SMTP настроен (email восстановления доступа работает в prod-режиме).
4. ☐ Демо-аккаунты `@demo.ru` удалены или перепаролены.
5. ☐ Бэкап + успешный restore→verify (BACKUP_AND_RESTORE.md §5).
6. ☐ `NEXT_PUBLIC_APP_URL=https://conditera.ru` (иначе SEO/schema.org укажут на localhost).
7. ☐ Firewall: закрыто всё кроме 80/443 (или туннель без входящих).
8. ☐ После публикации: `node scripts/deployment/smoke-local.mjs --base https://conditera.ru`.
