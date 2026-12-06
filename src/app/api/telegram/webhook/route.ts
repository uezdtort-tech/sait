/**
 * POST /api/telegram/webhook — приём обновлений от Telegram Bot API.
 * Telegram отправляет сюда сообщения, callback_query, inline_query.
 *
 * Возможности (2026-12, указание владельца «Telegram-бот с базой знаний (RAG)»):
 *   • Свободные вопросы → RAG: retrieveKnowledge() из базы знаний
 *     (knowledge_base, миграция 0096) → контекст → chatComplete();
 *     при недоступности LLM возвращается текст релевантной статьи.
 *   • /link КОД — привязка chat_id к профилю сайта (снимает заглушку
 *     deliverTelegram); /unlink — отвязка; /orders — заказы привязанного
 *     пользователя.
 *
 * Безопасность:
 *   • Telegram webhook всегда возвращает 200 OK (иначе ретраи).
 *   • Секрет-токен: в production fail-closed (503 без валидного
 *     TELEGRAM_WEBHOOK_SECRET); в dev без секрета — accept с warn.
 *   • Команды /stats, /health, /broadcast — только для админов (TELEGRAM_ADMIN_CHAT_IDS).
 *   • /track — публичный поиск заказа по номеру.
 *   • DEV dry-run: без TELEGRAM_BOT_TOKEN сообщения НЕ отправляются, а
 *     собираются в dev_replies ответа (только NODE_ENV != production) —
 *     позволяет тестировать логику бота без реального токена.
 *   • Type-safe interfaces для всех Telegram update types.
 *   • При любой ошибке — возвращаем 200 OK (не блокируем Telegram).
 */
import { NextRequest, NextResponse } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { sendTelegramMessage, BOT_COMMANDS } from "@/lib/telegram-bot";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { timingSafeEqualStr } from "@/lib/secure-compare";
import { chatComplete } from "@/lib/llm";
import {
  buildRagContext,
  getTelegramLinkByChat,
  KB_RAG_INSTRUCTIONS,
  redeemLinkCode,
  retrieveKnowledge,
  unlinkTelegramChat,
} from "@/lib/knowledge-base";

export const runtime = "nodejs";

interface SupabaseError {
  message: string;
}

interface TgUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  photo_url?: string;
}

interface TgChat {
  id: number;
  type: string;
}

interface TgMessage {
  message_id: number;
  chat: TgChat;
  from?: TgUser;
  text?: string;
  date?: number;
}

interface TgCallbackQuery {
  id: string;
  data?: string;
  message?: TgMessage;
  from?: TgUser;
}

interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
  inline_query?: unknown;
}

interface OrderRow {
  number: string;
  status: string;
  total: number;
  payment_status: string;
  delivery_date: string | null;
  confectioner_id: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: "⏳ Ожидает подтверждения",
  CONFIRMED: "✅ Подтверждён",
  IN_PROGRESS: "🎂 Готовится",
  READY: "🎉 Готов к выдаче",
  DELIVERING: "🚚 В доставке",
  COMPLETED: "✅ Завершён",
  CANCELLED: "❌ Отменён",
  DISPUTE: "⚠️ Спор",
};

// ===== DEV dry-run: ответы без реального токена =====
const IS_DEV = process.env.NODE_ENV !== "production";
let devReplies: string[] = [];

/**
 * Единая точка ответа бота: с токеном — реальная отправка,
 * без токена (dev) — лог + сбор в dev_replies ответа webhook.
 */
async function replyToChat(opts: {
  chatId: number;
  text: string;
  parseMode?: "HTML";
}): Promise<void> {
  if (process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    await sendTelegramMessage(opts);
    return;
  }
  console.info(
    `[telegram dev-dry-run] chat=${opts.chatId} (TELEGRAM_BOT_TOKEN не задан — не отправлено):\n${opts.text}`
  );
  if (IS_DEV) devReplies.push(opts.text);
}


/**
 * Проверить, является ли chatId админским.
 */
function isAdminChat(chatId: number): boolean {
  const adminIds = (process.env.TELEGRAM_ADMIN_CHAT_IDS || "").split(",").filter(Boolean);
  return adminIds.includes(String(chatId));
}

/**
 * Обработка входящего сообщения от пользователя боту.
 */
async function handleMessage(message: TgMessage): Promise<void> {
  const chatId = message.chat.id;
  const text = message.text || "";
  const fromUser = message.from;
  const username = fromUser?.username ? `@${fromUser.username}` : fromUser?.first_name || "Гость";

  // Команды (начинаются с /)
  if (text.startsWith("/")) {
    const [command, ...args] = text.slice(1).split(" ");
    await handleCommand(chatId, command.toLowerCase(), args.join(" "), username, fromUser);
    return;
  }

  // Обычное сообщение → RAG-ответ из базы знаний (LLM + grounding)
  await handleFreeQuestion(chatId, text, username);
}

/**
 * Свободный вопрос пользователя → RAG: база знаний → LLM с grounding.
 * Fail-safe: LLM недоступен → текст релевантной статьи; статьи нет → подсказка.
 */
const TG_SYSTEM_PROMPT = `Ты — «Уездный помощник» в Telegram-боте маркетплейса домашних кондитеров «Уездный кондитер» (conditera.ru).
Отвечай на русском, кратко (до 6 предложений), дружелюбно, можно умеренно использовать эмодзи.`;

async function handleFreeQuestion(chatId: number, text: string, _username: string): Promise<void> {
  let scored: Awaited<ReturnType<typeof retrieveKnowledge>> = [];
  try {
    scored = await retrieveKnowledge(text, { limit: 3, minScore: 0.15 });
  } catch (ragError) {
    console.warn(
      "[telegram/webhook] RAG retrieval failed (fail-soft):",
      ragError instanceof Error ? ragError.message : ragError
    );
  }
  const ragContext = buildRagContext(scored);
  const sourcesLine =
    scored.length > 0 ? `\n\n📚 Источник базы знаний: ${scored.map((s) => s.entry.title).join(", ")}` : "";

  const system = ragContext
    ? `${TG_SYSTEM_PROMPT}\n\n${KB_RAG_INSTRUCTIONS}\n\n${ragContext}`
    : TG_SYSTEM_PROMPT;

  const result = await chatComplete([
    { role: "system", content: system },
    { role: "user", content: text },
  ]);
  if (result) {
    await replyToChat({ chatId, text: `${result.text}${sourcesLine}` });
    return;
  }

  // LLM недоступен: возвращаем текст лучшей статьи базы знаний
  if (scored.length > 0) {
    await replyToChat({
      chatId,
      text: `${scored[0].entry.content.trim()}${sourcesLine}`,
    });
    return;
  }

  await replyToChat({
    chatId,
    text: `Здравствуйте! Я бот «Уездного кондитера» 🍰\n\nЗадайте вопрос о заказах, оплате, доставке или уходе за тортом — отвечу по базе знаний. Команды: /help`,
  });
}

/**
 * Обработка команд бота.
 */
async function handleCommand(
  chatId: number,
  command: string,
  args: string,
  username: string,
  fromUser?: TgUser
): Promise<void> {
  switch (command) {
    case "start": {
      const link = await getTelegramLinkByChat(String(chatId));
      if (link) {
        await replyToChat({
          chatId,
          text: [
            `🍰 С возвращением, ${username}!`,
            "",
            "Ваш Telegram привязан к профилю на сайте — уведомления о заказах приходят сюда.",
            "",
            "Спросите меня о платформе (оплата, доставка, сроки, уход за тортом) — отвечу по базе знаний.",
            "",
            "Команды: /help",
            `🌐 Сайт: ${APP_URL}`,
          ].join("\n"),
        });
        return;
      }
      await replyToChat({
        chatId,
        text: [
          `🍰 Добро пожаловать в «Уездный кондитер», ${username}!`,
          "",
          "Я помогу с заказами тортов и десертов и отвечу на вопросы о платформе (база знаний).",
          "",
          "🔗 Привяжите аккаунт, чтобы получать уведомления о заказах:",
          "1. Откройте сайт → Профиль → «Привязать Telegram»",
          "2. Отправьте мне команду: /link КОД (8 символов из профиля)",
          "",
          "Команды: /help, /catalog, /track <номер>, /support",
          `🌐 Наш сайт: ${APP_URL}`,
        ].join("\n"),
      });
      break;
    }

    case "link": {
      if (!args) {
        await replyToChat({
          chatId,
          text: [
            "🔗 <b>Привязка аккаунта</b>",
            "",
            "1. Откройте сайт и войдите в профиль",
            `2. Профиль → «Привязать Telegram» → получите код: ${APP_URL}/dashboard`,
            "3. Отправьте мне команду:",
            "/link КОД",
            "",
            "Код действует 30 минут, одноразовый.",
          ].join("\n"),
          parseMode: "HTML",
        });
        return;
      }
      const result = await redeemLinkCode(args, String(chatId), fromUser?.username ?? null);
      if ("error" in result) {
        await replyToChat({ chatId, text: `❌ ${result.error}` });
        return;
      }
      await replyToChat({
        chatId,
        text: [
          "✅ Telegram привязан к вашему профилю!",
          "",
          "Теперь уведомления о заказах и статусах будут приходить сюда.",
          "Также можете задавать вопросы о платформе — отвечу по базе знаний.",
          "",
          "Отвязать: /unlink",
        ].join("\n"),
      });
      break;
    }

    case "unlink": {
      const ok = await unlinkTelegramChat(String(chatId));
      await replyToChat({
        chatId,
        text: ok
          ? "🔓 Telegram отвязан от профиля. Уведомления больше не будут приходить сюда.\n\nПривязать заново: /link КОД (код — в профиле на сайте)."
          : "❌ Не удалось отвязать аккаунт. Попробуйте позже.",
      });
      break;
    }

    case "help": {
      const helpText = BOT_COMMANDS
        .map((c) => `/${c.command} — ${c.description}`)
        .join("\n");
      await replyToChat({
        chatId,
        text: `📋 <b>Команды бота</b>\n\n${helpText}\n\n🌐 Сайт: ${APP_URL}`,
        parseMode: "HTML",
      });
      break;
    }

    case "catalog":
      await replyToChat({
        chatId,
        text: `🍰 <b>Каталог тортов и десертов</b>\n\nОткройте наш полный каталог на сайте:\n${APP_URL}/catalog\n\nТам вы найдете:\n• Торты на заказ\n• Капкейки и макаронс\n• Чизкейки и десерты\n• Конструктор торта`,
        parseMode: "HTML",
      });
      break;

    case "orders": {
      const link = await getTelegramLinkByChat(String(chatId));
      if (!link) {
        await replyToChat({
          chatId,
          text: [
            "📦 Для просмотра ваших заказов привяжите аккаунт:",
            "",
            `1. Сайт → Профиль → «Привязать Telegram»: ${APP_URL}/dashboard`,
            "2. Отправьте мне: /link КОД",
            "",
            "После привязки здесь будут последние заказы, а уведомления о статусах — приходить в этот чат.",
          ].join("\n"),
        });
        return;
      }
      try {
        const { data: rows, error } = await supabaseAdmin
          .from("orders")
          .select("number, status, total, delivery_date, created_at")
          .eq("user_id", link.userId)
          .order("created_at", { ascending: false })
          .limit(3);
        if (error) throw new Error(error.message);
        if (!rows || rows.length === 0) {
          await replyToChat({
            chatId,
            text: "📦 Заказов пока нет.\n\nВыберите торт в каталоге: " + APP_URL + "/catalog",
          });
          return;
        }
        const lines = rows.map((o) => {
          const row = o as { number: string; status: string; total: number; delivery_date: string | null };
          return [
            `📦 ${row.number}`,
            `   ${STATUS_LABELS[row.status] || row.status} · ${Number(row.total).toLocaleString("ru-RU")} ₽`,
            row.delivery_date ? `   Доставка: ${new Date(row.delivery_date).toLocaleDateString("ru-RU")}` : "",
          ].filter(Boolean).join("\n");
        });
        await replyToChat({
          chatId,
          text: ["📦 <b>Последние заказы</b>", "", ...lines].join("\n\n"),
          parseMode: "HTML",
        });
      } catch {
        await replyToChat({
          chatId,
          text: "❌ Не удалось загрузить заказы. Попробуйте позже.",
        });
      }
      break;
    }

    case "track":
      if (!args) {
        await replyToChat({
          chatId,
          text: "Использование: /track <номер заказа>\n\nПример: /track UK-2025-0234",
        });
        return;
      }
      // Поиск заказа по номеру
      try {
        const { data: order, error } = await supabaseAdmin
          .from("orders")
          .select("number, status, total, payment_status, delivery_date, confectioner_id")
          .ilike("number", args.toUpperCase())
          .maybeSingle() as { data: OrderRow | null; error: SupabaseError | null };

        if (error || !order) {
          await replyToChat({
            chatId,
            text: `❌ Заказ ${args} не найден.\n\nПроверьте номер заказа. Формат: UK-2025-XXXX`,
          });
          return;
        }

        // orders.confectioner_name не существует — имя кондитера берём из confectioners.businessName
        let confectionerName: string | null = null;
        if (order.confectioner_id) {
          const { data: conf } = await supabaseAdmin
            .from("confectioners")
            .select("businessName")
            .eq("id", order.confectioner_id)
            .maybeSingle();
          confectionerName = conf?.businessName || null;
        }

        await replyToChat({
          chatId,
          text: [
            `📦 <b>Заказ ${order.number}</b>`,
            "",
            `Статус: ${STATUS_LABELS[order.status] || order.status}`,
            `Сумма: ${order.total.toLocaleString("ru-RU")} ₽`,
            `Оплата: ${order.payment_status}`,
            confectionerName ? `Кондитер: ${confectionerName}` : "",
            order.delivery_date
              ? `Доставка: ${new Date(order.delivery_date).toLocaleDateString("ru-RU")}`
              : "",
            "",
            `Подробнее: ${APP_URL}/dashboard`,
          ]
            .filter(Boolean)
            .join("\n"),
          parseMode: "HTML",
        });
      } catch {
        await replyToChat({
          chatId,
          text: "❌ Не удалось найти заказ. Попробуйте позже.",
        });
      }
      break;

    case "support":
      await replyToChat({
        chatId,
        text: [
          "🛟 <b>Поддержка «Уездного кондитера»</b>",
          "",
          "Связаться с нами можно несколькими способами:",
          "",
          `💬 Чат на сайте: ${APP_URL} (виджет в правом нижнем углу)`,
          "📧 Email: support@conditera.ru",
          `🎫 Создать тикет: ${APP_URL}/dashboard?tab=crm-tickets`,
          "",
          "Время работы: ежедневно 10:00-22:00 (МСК)",
        ].join("\n"),
        parseMode: "HTML",
      });
      break;

    case "contacts":
      await replyToChat({
        chatId,
        text: [
          "📞 <b>Контакты</b>",
          "",
          `🌐 Сайт: ${APP_URL}`,
          "📧 Email: info@conditera.ru",
          "📱 Telegram: @conditera_support",
          "",
          "Найти кондитера в вашем городе:",
          `${APP_URL}/confectioners`,
        ].join("\n"),
        parseMode: "HTML",
      });
      break;

    case "stats":
      if (!isAdminChat(chatId)) {
        await replyToChat({
          chatId,
          text: "❌ Команда доступна только администраторам.",
        });
        return;
      }
      try {
        const [usersRes, ordersRes, productsRes, ticketsRes] = await Promise.all([
          supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
          supabaseAdmin.from("orders").select("*", { count: "exact", head: true }),
          supabaseAdmin.from("products").select("*", { count: "exact", head: true }),
          supabaseAdmin
            .from("support_tickets")
            .select("*", { count: "exact", head: true })
            .in("status", ["open", "in_progress"]),
        ]);

        await replyToChat({
          chatId,
          text: [
            "📊 <b>Статистика платформы</b>",
            "",
            `Пользователей: ${usersRes.count || 0}`,
            `Заказов: ${ordersRes.count || 0}`,
            `Товаров: ${productsRes.count || 0}`,
            `Открытых тикетов: ${ticketsRes.count || 0}`,
            "",
            `Время: ${new Date().toLocaleString("ru-RU")}`,
          ].join("\n"),
          parseMode: "HTML",
        });
      } catch {
        await replyToChat({
          chatId,
          text: "❌ Не удалось получить статистику.",
        });
      }
      break;

    case "health":
      if (!isAdminChat(chatId)) {
        await replyToChat({
          chatId,
          text: "❌ Команда доступна только администраторам.",
        });
        return;
      }
      {
        const services = [
          { name: "Web (Next.js)", url: `${APP_URL}/api/health` },
          { name: "Meilisearch", url: `${APP_URL}/api/search/health` },
        ];
        const results = await Promise.all(
          services.map(async (s) => {
            try {
              const res = await fetch(s.url, { signal: AbortSignal.timeout(5000) });
              return `${res.ok ? "✅" : "❌"} ${s.name}: ${res.status}`;
            } catch {
              return `❌ ${s.name}: недоступен`;
            }
          })
        );
        await replyToChat({
          chatId,
          text: `🏥 <b>Статус сервисов</b>\n\n${results.join("\n")}`,
          parseMode: "HTML",
        });
      }
      break;

    case "broadcast":
      if (!isAdminChat(chatId)) {
        await replyToChat({
          chatId,
          text: "❌ Команда доступна только администраторам.",
        });
        return;
      }
      if (!args) {
        await replyToChat({
          chatId,
          text: "Использование: /broadcast <текст сообщения>",
        });
        return;
      }
      {
        const { sendToChannel } = await import("@/lib/telegram-bot");
        const sent = await sendToChannel(args);
        await replyToChat({
          chatId,
          text: sent ? "✅ Сообщение отправлено в канал." : "❌ Ошибка отправки.",
        });
      }
      break;

    default:
      await replyToChat({
        chatId,
        text: `Неизвестная команда: /${command}\n\nВведите /help для списка команд.`,
      });
  }
}

/**
 * Обработка callback_query (inline кнопки).
 */
async function handleCallbackQuery(callbackQuery: TgCallbackQuery): Promise<void> {
  const chatId = callbackQuery.message?.chat?.id;
  const data = callbackQuery.data;

  if (!chatId) return;

  await replyToChat({
    chatId,
    text: `Вы нажали: ${data || "—"}`,
  });
}

// ===== Webhook handler =====
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // === Безопасность: secret token от Telegram ===
    // setWebhook(..., secret_token: TELEGRAM_WEBHOOK_SECRET) → Telegram присылает его
    // в каждом update в заголовке X-Telegram-Bot-Api-Secret-Token. Без проверки
    // любой может подделать update (спуфинг команд, вплоть до admin /broadcast).
    const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    const invalidProductionSecret = process.env.NODE_ENV === "production" &&
      (!webhookSecret || /^(CHANGE_ME|dev_)/i.test(webhookSecret));
    if (invalidProductionSecret) {
      console.error(
        "[telegram/webhook] TELEGRAM_WEBHOOK_SECRET отсутствует или является placeholder — update отклонён (fail-closed)"
      );
      return NextResponse.json({ ok: false }, { status: 503 });
    }
    if (webhookSecret) {
      const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token")?.trim();
      if (!got || !timingSafeEqualStr(got, webhookSecret)) {
        console.warn("[telegram/webhook] rejected: missing/invalid X-Telegram-Bot-Api-Secret-Token");
        return NextResponse.json({ ok: false }, { status: 401 });
      }
    } else {
      console.warn(
        "[telegram/webhook] TELEGRAM_WEBHOOK_SECRET не задан — update принимается без проверки (только dev)"
      );
    }

    const update = (await request.json().catch(() => null)) as TgUpdate | null;
    if (!update) {
      return NextResponse.json({ ok: true });
    }

    devReplies = []; // чистый сбор ответов на этот update (dev dry-run)

    // Обработка сообщения
    if (update.message) {
      await handleMessage(update.message);
    }
    // Обработка callback_query (inline кнопки)
    else if (update.callback_query) {
      await handleCallbackQuery(update.callback_query);
    }

    // Telegram ожидает 200 OK; в dev без токена отдаём собранные ответы
    const payload: Record<string, unknown> = { ok: true };
    if (IS_DEV && devReplies.length > 0) {
      payload.dev_replies = devReplies;
    }
    return NextResponse.json(payload);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("POST /api/telegram/webhook error:", msg);
    // Всё равно возвращаем 200 — иначе Telegram будет ретраить
    return NextResponse.json({ ok: true });
  }
}

// GET — для проверки что webhook жив
export async function GET(): Promise<NextResponse> {
  return NextResponse.json({
    status: "ok",
    service: "telegram-webhook",
    timestamp: new Date().toISOString(),
  });
}
