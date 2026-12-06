/**
 * GET  /api/admin/payment-methods — глобальные настройки способов оплаты + история.
 * PUT  /api/admin/payment-methods — обновить глобальные переключатели (ADMIN/SUPER_ADMIN).
 *
 * Маршрут А — оплата через Conditera (YooKassa); Маршрут Б — прямые платежи
 * кондитеру (банковский перевод). Отключение админом перекрывает настройки
 * кондитеров: кондитер не может включить способ, который админ отключил.
 *
 * История изменений пишется в payment_settings_history (кто/что/когда).
 *
 * Auth: ADMIN | SUPER_ADMIN (INSPECTOR — только GET, разделение полномочий
 * синхронно с /api/admin/payouts: инспектор читает, деньги двигают админы).
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";
import {
  getPaymentMethodsConfig,
  setPaymentMethodsConfig,
  getPaymentSettingsHistory,
} from "@/lib/payment-methods";

export const runtime = "nodejs";

const ADMIN_MANAGE_ROLES = ["ADMIN", "SUPER_ADMIN"] as const;
const ADMIN_VIEW_ROLES = ["ADMIN", "SUPER_ADMIN", "INSPECTOR"] as const;

function hasRole(user: { roles: string[] }, roles: readonly string[]): boolean {
  return user.roles.some((r) => roles.includes(r));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    if (!hasRole(user, ADMIN_VIEW_ROLES)) throw new HttpError(403, "Недостаточно прав");

    const config = await getPaymentMethodsConfig(true);
    const history = await getPaymentSettingsHistory(50);

    // Обогащаем историю e-mail'ом изменившего (для читаемости в UI).
    const userIds = Array.from(
      new Set(history.map((h) => h.changed_by).filter((v): v is string => Boolean(v)))
    );
    const emails = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("id, email")
        .in("id", userIds);
      for (const p of (profiles ?? []) as { id: string; email: string | null }[]) {
        if (p.email) emails.set(p.id, p.email);
      }
    }

    return NextResponse.json({
      config,
      history: history.map((h) => ({
        id: h.id,
        changes: h.changes,
        createdAt: h.created_at,
        changedByEmail: h.changed_by ? (emails.get(h.changed_by) ?? "—") : "система",
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    if (!hasRole(user, ADMIN_MANAGE_ROLES)) throw new HttpError(403, "Недостаточно прав");

    const { data: body, error: bodyError } = await safeJsonBody(request);
    if (bodyError || !body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Некорректное тело запроса");
    }

    const raw = body as Record<string, unknown>;
    const toBool = (v: unknown): boolean | null => {
      if (typeof v === "boolean") return v;
      return null;
    };

    const yookassa = toBool(raw.yookassa);
    const direct = toBool(raw.direct);
    const bankTransfer = toBool(raw.bankTransfer);
    if (yookassa === null || direct === null || bankTransfer === null) {
      throw new HttpError(400, "Ожидуются булевы поля: yookassa, direct, bankTransfer");
    }

    // Инвариант: банковский перевод — часть прямых платежей; нельзя включить
    // перевод при выключенном маршруте Б.
    if (direct === false && bankTransfer === true) {
      throw new HttpError(
        422,
        "Банковский перевод является частью прямых платежей — сначала включите маршрут прямых платежей"
      );
    }

    const prev = await getPaymentMethodsConfig(true);
    const result = await setPaymentMethodsConfig({ yookassa, direct, bankTransfer }, user.id);
    if (result.error) throw new HttpError(500, result.error);

    return NextResponse.json({
      ok: true,
      config: { yookassa, direct, bankTransfer },
      previous: prev,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
