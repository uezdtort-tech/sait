/**
 * cake-builder-submit.ts — единый контракт отправки RFQ конструктора тортов.
 *
 * CB-1 (docs/domain/cake-builder.md §8.2/§16): страница /cake-builder раньше
 * отправляла мёртвый контракт {draftId, confectionerIds, estimatedPrice(копейки)}
 * через use-inquiry-submit.ts → /api/inquiries отвечал 400 (zod-схема требует
 * project + estimatedPriceRubles), и страница молча деградировала на legacy
 * /api/quotes — заявки уходили мимо вкладки «Заявки из конструктора».
 *
 * Этот модуль — единственный клиент отправки для страницы (после фазы 2 — для
 * обоих UI): сборка тела из состояния мастера, POST /api/inquiries, разбор
 * ошибок сервера. Валидационные ошибки (400/422) превращаются в
 * CakeBuilderValidationError — вызывающий НЕ должен деградировать на legacy-контур
 * при валидационном отказе (молчаливый фолбэк и был сутью CB-1).
 *
 * Серверный контракт (src/app/api/inquiries/route.ts, submitSchema):
 *   { project, confectionerIds: UUID[1..20] (auth users), estimatedPriceRubles,
 *     estimatedDeliveryCostRubles?, requestDiscount?, discountPercent?, discountComment? }
 * Успех: { inquiryId, negotiationsCount }.
 */

import { csrfFetch } from "@/lib/api-client";
import type { CakeBuilderState } from "@/lib/types";

/** negotiations.confectioner_id — auth users UUID; демо-записи ("u0", …) отсекаются. */
const AUTH_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CakeBuilderProjectPayload {
  productType: string;
  eventType: string | null;
  base: string | null;
  tiers: number | null;
  shape: string | null;
  filling: string | null;
  coating: string | null;
  decorations: string[];
  dietary: string[];
  servings: number;
  quantity: number;
  city: string;
  deliveryDate: string;
  deliveryType: "delivery" | "pickup";
  address: string;
  inscription: string;
  comment: string;
}

export interface CakeBuilderSubmitPayload {
  project: CakeBuilderProjectPayload;
  /** auth users UUID кондитеров (НЕ confectioners.id) */
  confectionerIds: string[];
  /** цена изделия в РУБЛЯХ (доставка отдельно) */
  estimatedPriceRubles: number;
  estimatedDeliveryCostRubles?: number;
  requestDiscount?: boolean;
  discountPercent?: number;
  discountComment?: string;
}

export interface CakeBuilderSubmitResult {
  inquiryId?: string;
  negotiationsCount?: number;
}

/** Ошибка валидации сервера (400/422): контракт клиента не совпал с zod-схемой. */
export class CakeBuilderValidationError extends Error {
  /** fieldErrors из zod .flatten(): { поле: [сообщения] } */
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]>) {
    super(message);
    this.name = "CakeBuilderValidationError";
    this.fieldErrors = fieldErrors;
  }
}

/** Отфильтровать auth-UUID кондитеров (демо-записи магазина не проходят). */
export function filterAuthUserIds(userIds: Array<string | null | undefined>): string[] {
  return [...new Set(userIds.filter((v): v is string => !!v && AUTH_UUID_RE.test(v)))];
}

/** Проверка одного userId: negotiations матчятся только с auth users UUID. */
export function isAuthUserId(userId: string | null | undefined): boolean {
  return !!userId && AUTH_UUID_RE.test(userId);
}

/** Дефолты из справочника типов изделий (CAKE_BUILDER_OPTIONS.productTypes). */
export interface ProductTypeDefaults {
  defaultServings?: number;
  defaultQuantity?: number;
}

/** Сборка project-тела из состояния мастера (источник: cake-builder-dialog.tsx:184-210). */
export function buildInquiryProjectPayload(
  cakeBuilder: CakeBuilderState,
  defaults?: ProductTypeDefaults
): CakeBuilderProjectPayload {
  return {
    productType: cakeBuilder.productType || "cake",
    eventType: cakeBuilder.eventType || null,
    base: cakeBuilder.base || null,
    tiers: cakeBuilder.tiers ?? null,
    shape: cakeBuilder.shape || null,
    filling: cakeBuilder.filling || null,
    coating: cakeBuilder.coating || null,
    decorations: cakeBuilder.decorations || [],
    dietary: cakeBuilder.dietary || [],
    servings: cakeBuilder.servings || defaults?.defaultServings || 8,
    quantity: cakeBuilder.quantity || defaults?.defaultQuantity || 1,
    city: cakeBuilder.city || "",
    deliveryDate: cakeBuilder.deliveryDate || "",
    deliveryType: cakeBuilder.deliveryType || "delivery",
    address: cakeBuilder.address || "",
    inscription: cakeBuilder.inscription || "",
    comment: cakeBuilder.comment || "",
  };
}

/**
 * POST /api/inquiries (CSRF + credentials — единый auth-контракт).
 * Бросает CakeBuilderValidationError при 400/422 (валидация),
 * Error при прочих сбоях (сеть/5xx — повод для деградации вызывающего).
 */
export async function submitCakeBuilderInquiry(
  payload: CakeBuilderSubmitPayload
): Promise<CakeBuilderSubmitResult> {
  const response = await csrfFetch("/api/inquiries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      project: payload.project,
      confectionerIds: payload.confectionerIds,
      estimatedPriceRubles: payload.estimatedPriceRubles,
      estimatedDeliveryCostRubles: payload.estimatedDeliveryCostRubles ?? 0,
      requestDiscount: payload.requestDiscount ?? false,
      discountPercent: payload.requestDiscount ? payload.discountPercent ?? 0 : 0,
      discountComment: payload.requestDiscount ? payload.discountComment ?? "" : "",
    }),
  });

  const result = (await response.json().catch(() => ({}))) as
    | { inquiryId?: string; negotiationsCount?: number; error?: string; details?: { fieldErrors?: Record<string, string[]> } }
    | null;

  if (!response.ok) {
    if (response.status === 400 || response.status === 422) {
      const fieldErrors = result?.details?.fieldErrors ?? {};
      const firstFieldMessage = Object.values(fieldErrors)[0]?.[0];
      throw new CakeBuilderValidationError(
        firstFieldMessage || result?.error || "Проверьте параметры проекта",
        fieldErrors
      );
    }
    throw new Error(
      result?.error || `Не удалось отправить проект (HTTP ${response.status})`
    );
  }

  return {
    inquiryId: result?.inquiryId,
    negotiationsCount: result?.negotiationsCount,
  };
}
