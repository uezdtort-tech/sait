import { NextRequest, NextResponse } from "next/server";
import { safeJsonBody } from "@/lib/http-helpers";
import { checkFraudLimit } from "@/lib/anti-fraud";
import { supabaseAdmin, isAdminConfigured } from "@/lib/supabase/admin";
import { APP_URL } from "@/lib/app-url";

export const runtime = "nodejs";

interface ResendConfirmationBody {
  email: string;
}

/**
 * POST /api/auth/resend-confirmation
 * Повторная отправка signup confirmation. Ответ не раскрывает, существует ли email.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const limit = await checkFraudLimit(request, "password_reset");
    if (!limit.allowed) {
      const retryAfter = Math.ceil((limit.resetAt - Date.now()) / 1000);
      return NextResponse.json(
        { error: limit.reason, retryAfter },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    const { data: body, error: parseError } =
      await safeJsonBody<ResendConfirmationBody>(request);
    if (parseError || !body || typeof body.email !== "string") {
      return NextResponse.json({ error: "Укажите корректный email." }, { status: 400 });
    }
    const email = body.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json({ error: "Укажите корректный email." }, { status: 400 });
    }

    if (!isAdminConfigured()) {
      return NextResponse.json(
        { error: "Сервис авторизации временно недоступен." },
        { status: 503 }
      );
    }

    const { error } = await supabaseAdmin.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: new URL("/login?confirmed=1", APP_URL).toString(),
      },
    });
    if (error) {
      // Не раскрываем, существует ли пользователь и подтверждён ли адрес.
      console.warn("[auth/resend-confirmation] GoTrue resend rejected:", error.message);
    }

    return NextResponse.json({
      success: true,
      message: "Если аккаунт ожидает подтверждения, письмо будет отправлено повторно.",
    });
  } catch (error) {
    console.error(
      "[auth/resend-confirmation] failed:",
      error instanceof Error ? error.message : String(error)
    );
    return NextResponse.json(
      { error: "Не удалось отправить письмо. Попробуйте позже." },
      { status: 503 }
    );
  }
}
