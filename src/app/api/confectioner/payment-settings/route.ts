/**
 * GET /api/confectioner/payment-settings — настройки оплаты кондитера.
 * PUT /api/confectioner/payment-settings — сохранить реквизиты и способы оплаты.
 *
 * Кондитер управляет:
 *   • банковскими реквизитами (счёт, банк, БИК) — legalInfo JSONB;
 *   • инструкцией покупателю для прямого платежа — paymentSettings JSONB;
 *   • флагами приёма способов оплаты (acceptDirect и др.).
 *
 * ВАЖНО: кондитер может ТОЛЬКО ОТКЛЮЧАТЬ способы, разрешённые админом.
 * Способ, глобально отключённый админом, кондитер включить не может —
 * сервер молча приводит флаг к false и возвращает предупреждение.
 *
 * Auth: CONFECTIONER
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getUserFromRequest } from "@/lib/auth";
import { requireRole } from "@/lib/role-guards";
import { safeJsonBody, HttpError, handleRouteError } from "@/lib/http-helpers";
import { getPaymentMethodsConfig } from "@/lib/payment-methods";

export const runtime = "nodejs";

interface RouteContext { params: Promise<Record<string, string>>; }

const MAX_INSTRUCTIONS = 500;
const MAX_BANK_FIELD = 200;

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireRole(user.id, "CONFECTIONER");
    if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

    const { data: conf, error } = await supabaseAdmin
      .from("confectioners")
      .select("id, businessName, legalInfo, paymentSettings, balance, totalEarnings")
      .eq("userId", user.id)
      .maybeSingle();
    if (error) throw new HttpError(500, "Не удалось загрузить профиль кондитера");
    if (!conf) throw new HttpError(404, "Профиль кондитера не найден");

    const config = await getPaymentMethodsConfig(true);

    const legalInfo = (conf.legalInfo ?? {}) as Record<string, unknown>;
    const paymentSettings = (conf.paymentSettings ?? {}) as Record<string, unknown>;

    return NextResponse.json({
      adminConfig: config,
      businessName: conf.businessName,
      // Маршрут А: баланс платформы (эскроу-релизы), доступный к выплате
      balance: Number(conf.balance ?? 0),
      totalEarnings: Number(conf.totalEarnings ?? 0),
      bankDetails: {
        bankAccount: legalInfo.bankAccount ?? null,
        bankName: legalInfo.bankName ?? null,
        bankBik: legalInfo.bankBik ?? null,
        recipientName: legalInfo.recipientName ?? conf.businessName ?? null,
      },
      paymentSettings: {
        acceptDirect: paymentSettings.acceptDirect !== false,
        directPaymentInstructions:
          typeof paymentSettings.directPaymentInstructions === "string"
            ? paymentSettings.directPaymentInstructions
            : "",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PUT(
  request: NextRequest,
  _context: RouteContext
): Promise<NextResponse> {
  try {
    const user = await getUserFromRequest(request);
    if (!user) throw new HttpError(401, "Не авторизован");
    const guard = await requireRole(user.id, "CONFECTIONER");
    if (guard) return new NextResponse(guard.body, { status: guard.status, headers: guard.headers });

    const { data: body, error: bodyError } = await safeJsonBody(request);
    if (bodyError || !body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Некорректное тело запроса");
    }
    const raw = body as Record<string, unknown>;

    const config = await getPaymentMethodsConfig(true);

    const { data: conf, error: confError } = await supabaseAdmin
      .from("confectioners")
      .select("id, businessName, legalInfo, paymentSettings")
      .eq("userId", user.id)
      .maybeSingle();
    if (confError) throw new HttpError(500, "Не удалось загрузить профиль кондитера");
    if (!conf) throw new HttpError(404, "Профиль кондитера не найден");

    const legalInfo = { ...((conf.legalInfo ?? {}) as Record<string, unknown>) };
    const paymentSettings = { ...((conf.paymentSettings ?? {}) as Record<string, unknown>) };
    const warnings: string[] = [];

    // --- Банковские реквизиты (если переданы) ---
    if (raw.bankDetails !== undefined) {
      if (!raw.bankDetails || typeof raw.bankDetails !== "object" || Array.isArray(raw.bankDetails)) {
        throw new HttpError(400, "bankDetails должен быть объектом");
      }
      const bd = raw.bankDetails as Record<string, unknown>;

      if (bd.bankAccount !== undefined && bd.bankAccount !== null && bd.bankAccount !== "") {
        const account = String(bd.bankAccount).replace(/\s+/g, "");
        if (!/^\d{20}$/.test(account)) {
          throw new HttpError(422, "Номер счёта должен состоять из 20 цифр");
        }
        legalInfo.bankAccount = account;
      }
      if (bd.bankBik !== undefined && bd.bankBik !== null && bd.bankBik !== "") {
        const bik = String(bd.bankBik).replace(/\s+/g, "");
        if (!/^\d{9}$/.test(bik)) {
          throw new HttpError(422, "БИК должен состоять из 9 цифр");
        }
        legalInfo.bankBik = bik;
      }
      if (bd.bankName !== undefined && bd.bankName !== null && bd.bankName !== "") {
        const name = String(bd.bankName).trim();
        if (name.length > MAX_BANK_FIELD) throw new HttpError(422, "Название банка слишком длинное");
        legalInfo.bankName = name;
      }
      if (bd.recipientName !== undefined && bd.recipientName !== null && bd.recipientName !== "") {
        const rn = String(bd.recipientName).trim();
        if (rn.length > MAX_BANK_FIELD) throw new HttpError(422, "Получатель слишком длинный");
        legalInfo.recipientName = rn;
      }
    }

    // --- Настройки прямых платежей (если переданы) ---
    if (raw.paymentSettings !== undefined) {
      if (
        !raw.paymentSettings ||
        typeof raw.paymentSettings !== "object" ||
        Array.isArray(raw.paymentSettings)
      ) {
        throw new HttpError(400, "paymentSettings должен быть объектом");
      }
      const ps = raw.paymentSettings as Record<string, unknown>;

      if (ps.acceptDirect !== undefined) {
        if (typeof ps.acceptDirect !== "boolean") {
          throw new HttpError(400, "acceptDirect должен быть boolean");
        }
        // Защита: админ отключил маршрут Б глобально → кондитер включить не может.
        if (ps.acceptDirect === true && (!config.direct || !config.bankTransfer)) {
          warnings.push(
            "Администратор временно отключил прямые платежи — способ остался выключенным"
          );
          paymentSettings.acceptDirect = false;
        } else {
          paymentSettings.acceptDirect = ps.acceptDirect;
        }
      }

      if (ps.directPaymentInstructions !== undefined) {
        if (typeof ps.directPaymentInstructions !== "string") {
          throw new HttpError(400, "directPaymentInstructions должен быть строкой");
        }
        const instructions = ps.directPaymentInstructions.trim();
        if (instructions.length > MAX_INSTRUCTIONS) {
          throw new HttpError(422, `Инструкция не длиннее ${MAX_INSTRUCTIONS} символов`);
        }
        paymentSettings.directPaymentInstructions = instructions;
      }
    }

    const { error: updateError } = await supabaseAdmin
      .from("confectioners")
      .update({ legalInfo, paymentSettings, updatedAt: new Date().toISOString() })
      .eq("userId", user.id);
    if (updateError) {
      console.error("[confectioner/payment-settings] update failed:", updateError.message);
      throw new HttpError(500, "Не удалось сохранить настройки");
    }

    return NextResponse.json({ ok: true, warnings });
  } catch (error) {
    return handleRouteError(error);
  }
}
