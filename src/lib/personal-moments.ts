/**
 * personal-moments.ts — серверный снимок связки «принятое предложение
 * (Personal Moments) ↔ заказ» и процедура сверки (reconciliation).
 *
 * Пробелы, которые закрывает модуль (см. миграцию 0099):
 *   1. metadata.personal_moment — НЕИЗМЕНЯЕМЫЙ серверный снимок связки на
 *      момент оформления (пишется ЕДИНСТВЕННЫЙ раз в INSERT orders).
 *      Используется для восстановления связи negotiations.order_id и/или
 *      order_items, когда сбой между созданием заказа и записью связи
 *      оставил заказ «осиротевшим».
 *   2. reconcilePersonalMomentOrders — идемпотентная серверная сверка:
 *      находит заказы с metadata.personal_moment, проверяет владельца и
 *      снимок, восстанавливает ОТСУТСТВУЮЩУЮ связь и событие order.created,
 *      НЕ создавая второй заказ. Если order_items отсутствуют —
 *      восстанавливает их из снимка, а без снимка переводит заказ в
 *      состояние «требуется безопасная сверка» (metadata.reconciliation
 *      = needs_review + событие order.reconciliation_needed): заказ НЕ
 *      притворяется полностью оформленным.
 *
 * Идемпотентность: условные UPDATE (.is("order_id", null)), дедуп-ключи
 * domain_events (UNIQUE dedup_key 0060), atomic jsonb_set для флага
 * needs_review. Повторный запуск процедуры безопасен.
 */

import { supabaseAdmin } from "@/lib/supabase/admin";
import { getPool } from "@/lib/postgrest/pool";
import { recordEvent } from "@/lib/ops/events";
import type { NegotiationRecord } from "@/lib/negotiation-binding";

/** Максимум позиций в снимке (checkout кладёт ≤50 — CheckoutSchema cartItems.max). */
const MAX_SNAPSHOT_ITEMS = 50;

/** Снимок одной позиции заказа (рубли — как в order_items). */
export interface PersonalMomentSnapshotItem {
  productId: string | null;
  title: string;
  quantity: number;
  unitPriceRub: number;
  totalRub: number;
  attributes: Record<string, unknown> | null;
}

/** metadata.personal_moment — серверный снимок связки (не меняется после INSERT). */
export interface PersonalMomentMeta {
  negotiationId: string;
  revisionId: string | null;
  /** Согласованная цена в КОПЕЙКАХ (как negotiations.quoted_price). */
  quotedPrice: number;
  /** Цена в рублях — как order_items.unit_price custom-позиции. */
  quotedPriceRub: number;
  quotedDeliveryCost: number | null;
  validUntil: string | null;
  boundAt: string;
  buyerId: string;
  /** Состав позиций на момент оформления (рубли). Пустой у backfill (0099). */
  snapshot: {
    items: PersonalMomentSnapshotItem[];
    totalRub: number;
    capturedAt: string;
  };
}

/**
 * Сборка снимка из проверенных сервером данных checkout. orderItems —
 * ПОСЛЕ оверрайда quoted_price (тот же массив, что идёт в order_items).
 */
export function buildPersonalMomentMeta(args: {
  negotiation: NegotiationRecord;
  revisionId: string | null;
  buyerId: string;
  orderItems: Array<{
    product_id: string | null;
    product_title: string;
    unit_price: number;
    quantity: number;
    total: number;
    selected_attributes: Record<string, unknown> | null;
  }>;
  totalRub: number;
  boundAt: Date;
}): PersonalMomentMeta {
  const vu = args.negotiation.valid_until;
  const items = args.orderItems.slice(0, MAX_SNAPSHOT_ITEMS).map((it) => ({
    productId: it.product_id ?? null,
    title: String(it.product_title ?? "").slice(0, 200),
    quantity: Math.max(1, Math.min(999, Math.round(Number(it.quantity) || 1))),
    unitPriceRub: Number(it.unit_price) || 0,
    totalRub: Number(it.total) || 0,
    attributes: (it.selected_attributes ?? null) as Record<string, unknown> | null,
  }));
  return {
    negotiationId: args.negotiation.id,
    revisionId: args.revisionId,
    quotedPrice: Math.round(Number(args.negotiation.quoted_price) || 0),
    quotedPriceRub: Math.round(Number(args.negotiation.quoted_price) || 0) / 100,
    quotedDeliveryCost: args.negotiation.quoted_delivery_cost ?? null,
    validUntil:
      vu instanceof Date
        ? vu.toISOString()
        : typeof vu === "string"
          ? vu
          : null,
    boundAt: args.boundAt.toISOString(),
    buyerId: args.buyerId,
    snapshot: {
      items,
      totalRub: Number(args.totalRub) || 0,
      capturedAt: args.boundAt.toISOString(),
    },
  };
}

// ============================================================================
// Reconciliation
// ============================================================================

export interface ReconcileDetail {
  orderId: string;
  negotiationId: string | null;
  action:
    | "healthy"
    | "link_restored"
    | "order_created_event_restored"
    | "items_restored"
    | "flagged";
  reason?: string;
}

export interface ReconcileSummary {
  checked: number;
  healthy: number;
  linksRestored: number;
  creationEventsRestored: number;
  itemsRestored: number;
  flagged: number;
  errors: number;
  details: ReconcileDetail[];
}

interface CandidateOrder {
  id: string;
  number: string | null;
  user_id: string | null;
  status: string | null;
  payment_status: string | null;
  total: number | null;
  metadata: Record<string, unknown> | null;
  [key: string]: unknown;
}

interface NegRow {
  id: string;
  user_id: string;
  status: string | null;
  quoted_price: number | null;
  quoted_delivery_cost: number | null;
  order_id: string | null;
}

/** Флаг «требуется безопасная сверка» — атомарный jsonb_set (без lost update). */
async function flagNeedsReview(
  orderId: string,
  reason: string,
  detail: Record<string, unknown> = {}
): Promise<boolean> {
  try {
    const pool = getPool();
    const payload = JSON.stringify({
      status: "needs_review",
      reason,
      at: new Date().toISOString(),
      ...detail,
    });
    const res = await pool.query(
      `UPDATE public.orders
         SET metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{reconciliation}', $2::jsonb, true),
             updated_at = now()
       WHERE id = $1::uuid
         AND COALESCE(metadata->'reconciliation'->>'status', '') IS DISTINCT FROM 'needs_review'
       RETURNING id`,
      [orderId, payload]
    );
    return (res.rowCount ?? 0) > 0;
  } catch (e) {
    console.warn(
      `[personal-moments] flagNeedsReview(${orderId}) failed:`,
      e instanceof Error ? e.message : e
    );
    return false;
  }
}

/** Валидация снимка позиции перед восстановлением order_items (рубли). */
function isValidSnapshotItem(it: PersonalMomentSnapshotItem): boolean {
  return (
    it &&
    typeof it.title === "string" &&
    it.title.length > 0 &&
    Number.isFinite(it.quantity) &&
    it.quantity >= 1 &&
    it.quantity <= 999 &&
    Number.isFinite(it.unitPriceRub) &&
    it.unitPriceRub >= 0 &&
    Number.isFinite(it.totalRub) &&
    it.totalRub >= 0
  );
}

/**
 * Сверка заказов Personal Moments. Batch (limit), идемпотентна, safe:
 * сбой по одному заказу не останавливает остальные. НЕ создаёт заказы.
 */
export async function reconcilePersonalMomentOrders(opts?: {
  limit?: number;
  source?: "cron" | "app";
  actorId?: string | null;
}): Promise<ReconcileSummary> {
  const limit = Math.max(1, Math.min(500, Math.round(opts?.limit ?? 100)));
  const source = opts?.source ?? "cron";

  const summary: ReconcileSummary = {
    checked: 0,
    healthy: 0,
    linksRestored: 0,
    creationEventsRestored: 0,
    itemsRestored: 0,
    flagged: 0,
    errors: 0,
    details: [],
  };

  let candidates: CandidateOrder[];
  try {
    const pool = getPool();
    const res = await pool.query<CandidateOrder>(
      `SELECT id::text, number, user_id::text, status, payment_status, total, metadata
         FROM public.orders
        WHERE metadata->'personal_moment'->>'negotiationId' IS NOT NULL
        ORDER BY created_at DESC
        LIMIT $1`,
      [limit]
    );
    candidates = res.rows;
  } catch (e) {
    console.error(
      "[personal-moments] candidate query failed:",
      e instanceof Error ? e.message : e
    );
    summary.errors++;
    return summary;
  }

  for (const order of candidates) {
    summary.checked++;
    try {
      const pm = (order.metadata ?? {}).personal_moment as PersonalMomentMeta | undefined;
      const negotiationId = pm?.negotiationId ?? null;
      if (!negotiationId) {
        summary.healthy++; // фильтр SQL гарантирует наличие — защита от мусора
        continue;
      }

      const { data: neg, error: negErr } = await supabaseAdmin
        .from("negotiations")
        .select("id, user_id, status, quoted_price, quoted_delivery_cost, order_id")
        .eq("id", negotiationId)
        .maybeSingle();

      if (negErr) {
        console.error(`[personal-moments] negotiation ${negotiationId} load failed:`, negErr.message);
        summary.errors++;
        continue;
      }

      const negRow = (neg ?? null) as NegRow | null;

      // (a) Переговоры исчезли (удалены владельцем/админом) — заказ остаётся
      // валидным, но связь восстановить нечем: флаг, без переписывания.
      if (!negRow) {
        if (await flagNeedsReview(order.id, "negotiation_missing", { negotiationId })) {
          summary.flagged++;
          summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "negotiation_missing" });
          void recordEvent("order.reconciliation_needed", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-reconciliation:${order.id}:negotiation-missing`,
            payload: { negotiationId, reason: "negotiation_missing" },
            source,
            actorId: opts?.actorId ?? null,
          });
        } else {
          summary.healthy++;
        }
        continue;
      }

      // (b) Владелец снимка ≠ владелец переговоров — подозрение на подмену
      // metadata: НИЧЕГО не переписываем, нужен человек.
      if (order.user_id && negRow.user_id !== order.user_id) {
        if (await flagNeedsReview(order.id, "owner_mismatch", {
          negotiationId,
          orderUserId: order.user_id,
          negotiationUserId: negRow.user_id,
        })) {
          summary.flagged++;
          summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "owner_mismatch" });
          void recordEvent("order.reconciliation_needed", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-reconciliation:${order.id}:owner-mismatch`,
            payload: { negotiationId, reason: "owner_mismatch" },
            source,
            actorId: opts?.actorId ?? null,
          });
        } else {
          summary.healthy++;
        }
        continue;
      }

      // (c) Снимок цены vs текущие переговоры: расхождение — флаг (цену НЕ
      // переписываем: checkout зафиксировал серверную цену на момент заказа).
      if (
        pm?.quotedPrice != null &&
        negRow.quoted_price != null &&
        Math.round(Number(negRow.quoted_price)) !== Math.round(Number(pm.quotedPrice))
      ) {
        if (await flagNeedsReview(order.id, "snapshot_mismatch", {
          negotiationId,
          snapshotQuotedPrice: pm.quotedPrice,
          negotiationQuotedPrice: negRow.quoted_price,
        })) {
          summary.flagged++;
          summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "snapshot_mismatch" });
          void recordEvent("order.reconciliation_needed", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-reconciliation:${order.id}:snapshot-mismatch`,
            payload: { negotiationId, reason: "snapshot_mismatch" },
            source,
            actorId: opts?.actorId ?? null,
          });
        } else {
          summary.healthy++;
        }
        continue;
      }

      // (d) Связь: переговорка ни к чему не привязана — восстанавливаем
      // УСЛОВНО (первая победа; конкурентный reconcile/checkout не перезапишет).
      let linkFreshlyRestored = false;
      if (!negRow.order_id) {
        const { data: linkRows, error: linkErr } = await supabaseAdmin
          .from("negotiations")
          .update({ order_id: order.id })
          .eq("id", negotiationId)
          .is("order_id", null)
          .select("id");
        if (linkErr) {
          console.error(`[personal-moments] link restore failed for ${order.id}:`, linkErr.message);
          summary.errors++;
          continue;
        }
        linkFreshlyRestored = Array.isArray(linkRows) && linkRows.length > 0;
        if (linkFreshlyRestored) {
          summary.linksRestored++;
          summary.details.push({ orderId: order.id, negotiationId, action: "link_restored" });
          void recordEvent("order.personal_moment_link_restored", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-pm-link-restored:${order.id}`,
            payload: { negotiationId, by: "reconciliation" },
            source,
            actorId: opts?.actorId ?? null,
          });
        }
      } else if (negRow.order_id !== order.id) {
        // (e) Переговорка привязана к ДРУГОМУ заказу — двойное расходование
        // предложения. Не выбираем «победителя» вслепую — нужен человек.
        if (await flagNeedsReview(order.id, "order_id_conflict", {
          negotiationId,
          boundOrderId: negRow.order_id,
          thisOrderId: order.id,
        })) {
          summary.flagged++;
          summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "order_id_conflict" });
          void recordEvent("order.reconciliation_needed", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-reconciliation:${order.id}:order-id-conflict`,
            payload: { negotiationId, boundOrderId: negRow.order_id, reason: "order_id_conflict" },
            source,
            actorId: opts?.actorId ?? null,
          });
        } else {
          summary.healthy++;
        }
        continue;
      }

      // (f) Событие order.created: checkout пишет его рядом с заказом; сбой
      // между INSERT и записью события лечим каноническим дедуп-ключом
      // (UNIQUE 0060 — гонка двух reconcile пишет ровно одну строку).
      try {
        const pool = getPool();
        const ev = await pool.query(
          `SELECT 1 FROM public.domain_events
            WHERE entity_type = 'order' AND entity_id = $1::text AND type = 'order.created'
            LIMIT 1`,
          [order.id]
        );
        if ((ev.rowCount ?? 0) === 0) {
          await recordEvent("order.created", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-created:${order.id}`,
            payload: {
              number: order.number,
              total: order.total,
              source: "reconciliation",
              restored: true,
              actorId: order.user_id,
            },
            source,
            actorId: opts?.actorId ?? null,
          });
          summary.creationEventsRestored++;
          summary.details.push({ orderId: order.id, negotiationId, action: "order_created_event_restored" });
        }
      } catch (e) {
        console.warn(`[personal-moments] order.created check failed for ${order.id}:`, e instanceof Error ? e.message : e);
      }

      // (g) order_items отсутствуют: восстановление ИЗ СЕРВЕРНОГО СНИМКА,
      // иначе — needs_review (заказ НЕ притворяется оформленным).
      const { count: itemsCount, error: cntErr } = await supabaseAdmin
        .from("order_items")
        .select("id", { count: "exact", head: true })
        .eq("order_id", order.id);
      if (cntErr) {
        console.error(`[personal-moments] items count failed for ${order.id}:`, cntErr.message);
        summary.errors++;
        continue;
      }
      if ((itemsCount ?? 0) === 0) {
        const snapItems = pm?.snapshot?.items ?? [];
        if (snapItems.length > 0 && snapItems.every(isValidSnapshotItem)) {
          const { error: insErr } = await supabaseAdmin.from("order_items").insert(
            snapItems.slice(0, MAX_SNAPSHOT_ITEMS).map((it) => ({
              order_id: order.id,
              product_id: it.productId ?? null,
              product_title: it.title,
              unit_price: it.unitPriceRub, // рубли (0034: identity денег)
              quantity: it.quantity,
              selected_attributes: it.attributes ?? null,
              total: it.totalRub,
            }))
          );
          if (insErr) {
            console.error(`[personal-moments] items restore failed for ${order.id}:`, insErr.message);
            summary.errors++;
            continue;
          }
          summary.itemsRestored++;
          summary.details.push({ orderId: order.id, negotiationId, action: "items_restored" });
          void recordEvent("order.items_restored", {
            entityType: "order",
            entityId: order.id,
            dedupKey: `order-items-restored:${order.id}`,
            payload: { negotiationId, items: snapItems.length, from: "personal_moment.snapshot" },
            source,
            actorId: opts?.actorId ?? null,
          });
        } else if (snapItems.length > 0) {
          // Снимок есть, но повреждён — безопасная сверка человеком.
          if (await flagNeedsReview(order.id, "snapshot_invalid", { negotiationId, items: snapItems.length })) {
            summary.flagged++;
            summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "snapshot_invalid" });
            void recordEvent("order.reconciliation_needed", {
              entityType: "order",
              entityId: order.id,
              dedupKey: `order-reconciliation:${order.id}:snapshot-invalid`,
              payload: { negotiationId, reason: "snapshot_invalid" },
              source,
              actorId: opts?.actorId ?? null,
            });
          } else {
            summary.healthy++;
          }
        } else {
          // Снимка нет (legacy-заказ) и позиций нет — needs_review.
          if (await flagNeedsReview(order.id, "order_items_missing", { negotiationId })) {
            summary.flagged++;
            summary.details.push({ orderId: order.id, negotiationId, action: "flagged", reason: "order_items_missing" });
            void recordEvent("order.reconciliation_needed", {
              entityType: "order",
              entityId: order.id,
              dedupKey: `order-reconciliation:${order.id}:items-missing`,
              payload: { negotiationId, reason: "order_items_missing" },
              source,
              actorId: opts?.actorId ?? null,
            });
          } else {
            summary.healthy++;
          }
        }
        continue;
      }

      summary.healthy++;
    } catch (e) {
      summary.errors++;
      console.error(`[personal-moments] reconcile failed for ${order.id}:`, e instanceof Error ? e.message : e);
    }
  }

  console.info(
    `[personal-moments] reconcile: checked=${summary.checked} healthy=${summary.healthy} ` +
      `linksRestored=${summary.linksRestored} eventsRestored=${summary.creationEventsRestored} ` +
      `itemsRestored=${summary.itemsRestored} flagged=${summary.flagged} errors=${summary.errors}`
  );
  return summary;
}
