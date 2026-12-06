/**
 * GET  /api/telegram/link-code — статус привязки Telegram текущего пользователя
 * POST /api/telegram/link-code — сгенерировать одноразовый код привязки (30 мин)
 *
 * Auth: любой авторизованный пользователь.
 *
 * Флоу: пользователь в профиле нажимает «Привязать Telegram» → получает код
 * → отправляет боту команду `/link КОД` → бот связывает chat_id с профилем
 * (см. redeemLinkCode в src/lib/knowledge-base.ts). После привязки
 * платформа может отправлять пользователю уведомления в Telegram.
 */

import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";
import {
  createLinkCode,
  getTelegramLinkByUser,
} from "@/lib/knowledge-base";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");

    const link = await getTelegramLinkByUser(user.id);
    return NextResponse.json({
      linked: Boolean(link),
      chatId: link?.chatId ?? null,
      username: link?.username ?? null,
      // Имя бота платформы (задаётся в BotFather; env →fallback, показывается в UI профиля)
      botUsername: process.env.TELEGRAM_BOT_USERNAME?.trim() || "conditera_bot",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");

    // Тело не обязательно; допускаем { } или валидный JSON
    await safeJsonBody<Record<string, unknown>>(request).catch(() => ({}));

    const { code, expiresAt } = await createLinkCode(user.id);

    return NextResponse.json({
      code,
      expiresAt,
      instructions: [
        "1. Откройте Telegram-бота платформы.",
        "2. Отправьте команду: /link " + code,
        "3. Бот подтвердит привязку — уведомления будут приходить в Telegram.",
      ],
    }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
