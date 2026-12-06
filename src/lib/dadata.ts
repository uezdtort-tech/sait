/**
 * DaData Party + Address Suggestions API integration.
 *
 * Docs: https://dadata.ru/api/suggest/party/, https://dadata.ru/api/suggest/address/
 *
 * Use cases:
 *   1. Registration — verify the organization is ACTIVE before allowing a legal account
 *   2. Profile update — re-verify when confectioner changes INN
 *   3. Invoice/payout — verify before issuing a B2B invoice or processing a payout
 *   4. Cron (daily) — re-verify all active organizations to catch recent liquidations
 *   5. Checkout/profile — precise delivery address autocomplete (Suggestions Address API)
 *   6. Самозанятые (НПД) — отсутствуют в ЕГРЮЛ/ЕГРИП; для них доступна только
 *      контрольная сумма ИНН (12 цифр) — причина возвращается в reason.
 *
 * If DADATA_API_KEY is not set, all checks return a soft "unknown" result
 * (we don't block registration in dev mode).
 *
 * Quota: free tier = 10 000 requests/day. All suggestions go through a TTL-cache
 * (see withCache) to avoid burning the quota on repeated queries.
 */
import { supabaseAdmin } from "./supabase/admin";
import { validateInnChecksum } from "./inn";

interface SupabaseError {
  message: string;
}

const DADATA_SUGGEST_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/party";
const DADATA_FIND_URL = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party";
const DADATA_ADDRESS_SUGGEST_URL =
  "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/address";

// ===== TTL-кэш (защита бесплатной квоты 10k/день от повторных запросов) =====
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 минут
const CACHE_MAX_ENTRIES = 300;
const cacheStore = new Map<string, { value: unknown; expiresAt: number }>();

function cacheGet<T>(key: string): T | null {
  const hit = cacheStore.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return hit.value as T;
}

function cacheSet(key: string, value: unknown): void {
  // LRU-эвикция: при переполнении удаляем самую старую запись
  if (cacheStore.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey !== undefined) cacheStore.delete(oldestKey);
  }
  cacheStore.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function withCache<T>(key: string, producer: () => Promise<T>): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== null) return hit;
  const value = await producer();
  // Кэшируем и пустые результаты (negative caching) — повторные пустые
  // запросы тоже расходуют квоту.
  cacheSet(key, value);
  return value;
}

export interface DaDataParty {
  // Ключевые поля
  inn: string;
  kpp?: string;
  ogrn: string;
  name: {
    full?: string;
    short?: string;
  };
  opf: {
    type?: "LEGAL" | "INDIVIDUAL"; // юрлицо или ИП
    code?: string; // 12300 = ООО, 50102 = ИП
    full?: string;
    short?: string;
  };
  state: {
    status?: "ACTIVE" | "LIQUIDATING" | "LIQUIDATED" | "REORGANIZING";
    actuality_date?: number; // unix timestamp (ms)
    registration_date?: number;
    liquidation_date?: number;
  };
  address?: {
    value?: string;
    unrestricted_value?: string;
  };
  management?: {
    name?: string;
    post?: string;
  };
  // Доп. поля
  branch_type?: "MAIN" | "BRANCH";
  type?: "LEGAL" | "INDIVIDUAL";
  okved?: string;
  okveds?: Array<{ code: string; name: string }>;
  finance?: {
    tax_system?: string;
    income?: string;
    expense?: string;
  };
}

export interface VerificationResult {
  success: boolean;
  status: "ACTIVE" | "LIQUIDATING" | "LIQUIDATED" | "REORGANIZING" | "UNKNOWN";
  isAllowed: boolean; // true если организация действующая и можно регистрировать/выставлять счета
  reason?: string;
  party?: DaDataParty;
  // Подготовленные данные для записи в БД
  normalized?: {
    inn: string;
    ogrn?: string;
    kpp?: string;
    companyName: string;
    fullName?: string;
    opfCode?: string;
    opfShort?: string;
    managementName?: string;
    managementPost?: string;
    legalAddress?: string;
    registeredAt?: Date;
    liquidatedAt?: Date;
  };
}

/**
 * Check if DaData API key is configured.
 */
export function isDaDataConfigured(): boolean {
  return !!process.env.DADATA_API_KEY;
}

/**
 * Low-level: call DaData suggest/party API by INN or query (TTL-cached).
 */
async function suggestParty(query: string): Promise<DaDataParty | null> {
  return withCache(`party:suggest:${query.toLowerCase().trim()}`, async () => {
  const apiKey = process.env.DADATA_API_KEY;
  if (!apiKey) {
    console.warn("[dadata] DADATA_API_KEY not set — skipping verification");
    return null;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Authorization": `Token ${apiKey}`,
  };
  if (process.env.DADATA_SECRET_KEY) {
    headers["X-Secret"] = process.env.DADATA_SECRET_KEY;
  }

  try {
    const resp = await fetch(DADATA_SUGGEST_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, count: 1 }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      console.error(`[dadata] suggest HTTP ${resp.status}: ${await resp.text()}`);
      return null;
    }

    const data = await resp.json();
    if (!data.suggestions || data.suggestions.length === 0) {
      return null;
    }
    return data.suggestions[0].data as DaDataParty;
  } catch (e) {
    console.error("[dadata] suggest error:", e);
    return null;
  }
  });
}

/**
 * Low-level: call DaData findById/party API (more precise for INN lookup, TTL-cached).
 */
async function findByIdParty(inn: string): Promise<DaDataParty | null> {
  return withCache(`party:find:${inn}`, async () => {
  const apiKey = process.env.DADATA_API_KEY;
  if (!apiKey) {
    return null;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Authorization": `Token ${apiKey}`,
  };
  if (process.env.DADATA_SECRET_KEY) {
    headers["X-Secret"] = process.env.DADATA_SECRET_KEY;
  }

  try {
    const resp = await fetch(DADATA_FIND_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: inn, count: 1 }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      console.error(`[dadata] findById HTTP ${resp.status}: ${await resp.text()}`);
      return null;
    }

    const data = await resp.json();
    if (!data.suggestions || data.suggestions.length === 0) {
      return null;
    }
    return data.suggestions[0].data as DaDataParty;
  } catch (e) {
    console.error("[dadata] findById error:", e);
    return null;
  }
  });
}

/**
 * Validate INN checksum (10 or 12 digits) — re-export клиентобезопасной реализации
 * из src/lib/inn.ts (там же используется на клиенте в формах регистрации).
 */
export { validateInnChecksum };

/**
 * Main: verify an organization by INN.
 * Returns whether it's active and allowed to register / issue invoices.
 */
export async function verifyOrganization(inn: string): Promise<VerificationResult> {
  // Step 1: validate INN format + checksum
  if (!validateInnChecksum(inn)) {
    return {
      success: false,
      status: "UNKNOWN",
      isAllowed: false,
      reason: "Неверный ИНН (контрольная сумма не совпадает)",
    };
  }

  // Step 2: if DaData not configured — soft allow (dev mode)
  if (!isDaDataConfigured()) {
    console.warn("[dadata] not configured — allowing in dev mode");
    return {
      success: true,
      status: "UNKNOWN",
      isAllowed: true,
      reason: "DaData не настроена — проверка пропущена (dev mode)",
    };
  }

  // Step 3: query DaData
  const party = await findByIdParty(inn);
  if (!party) {
    // Самозанятые (НПД) не регистрируются в ЕГРЮЛ/ЕГРИП — их нет в справочнике
    // DaData. 12-значный ИНН с корректной контрольной суммой и без записи в
    // ЕГРИП — вероятный самозанятый: сообщаем это вместо сухого «не найдена».
    if (inn.length === 12) {
      return {
        success: false,
        status: "UNKNOWN",
        isAllowed: false,
        reason:
          "ИНН корректен (контрольная сумма верна), но не найден в ЕГРИП. Самозанятые (НПД) не регистрируются в ЕГРИП — подтверждение статуса плательщика НПД выполняется через личный кабинет ФНС «Мой налог»",
      };
    }
    return {
      success: false,
      status: "UNKNOWN",
      isAllowed: false,
      reason: "Организация не найдена в ЕГРЮЛ/ЕГРИП",
    };
  }

  // Step 4: check status
  const status = party.state?.status || "UNKNOWN";
  const isAllowed =
    status === "ACTIVE" || status === "REORGANIZING"; // reorganizing is still active

  const registeredAt = party.state?.registration_date
    ? new Date(party.state.registration_date)
    : undefined;
  const liquidatedAt = party.state?.liquidation_date
    ? new Date(party.state.liquidation_date)
    : undefined;

  let reason: string | undefined;
  if (status === "LIQUIDATED") {
    reason = `Организация ликвидирована${liquidatedAt ? ` (${liquidatedAt.toLocaleDateString("ru-RU")})` : ""}`;
  } else if (status === "LIQUIDATING") {
    reason = "Организация в процессе ликвидации";
  } else if (status === "UNKNOWN") {
    reason = "Статус организации неизвестен";
  }

  return {
    success: true,
    status,
    isAllowed,
    reason,
    party,
    normalized: {
      inn: party.inn,
      ogrn: party.ogrn,
      kpp: party.kpp,
      companyName: party.name?.short || party.name?.full || "",
      fullName: party.name?.full,
      opfCode: party.opf?.code,
      opfShort: party.opf?.short,
      managementName: party.management?.name,
      managementPost: party.management?.post,
      legalAddress: party.address?.unrestricted_value || party.address?.value,
      registeredAt,
      liquidatedAt,
    },
  };
}

/**
 * Persist verification result to DB and take action if needed.
 */
export async function recordVerification(
  result: VerificationResult,
  options: {
    userId?: string;
    confectionerId?: string;
    trigger:
      | "REGISTRATION"
      | "PROFILE_UPDATE"
      | "INVOICE_ISSUE"
      | "PAYOUT_REQUEST"
      | "CRON_PERIODIC"
      | "ADMIN_MANUAL";
    verifiedBy?: string;
  }
): Promise<{ id: string; actionTaken: string }> {
  // Determine action
  let actionTaken = "approved";
  if (!result.isAllowed) {
    if (options.trigger === "REGISTRATION") {
      actionTaken = "blocked";
    } else if (options.trigger === "CRON_PERIODIC") {
      // Mark as suspended — user/confectioner must re-verify
      actionTaken = "suspended";
      await suspendUserOrConfectioner(options.userId, options.confectionerId, result.reason);
    } else {
      actionTaken = "blocked";
    }
  }

  const { data: record, error: recErr } = await supabaseAdmin
    .from("organization_verifications")
    .insert({
      user_id: options.userId || null,
      confectioner_id: options.confectionerId || null,
      inn: result.normalized?.inn || "",
      ogrn: result.normalized?.ogrn || null,
      kpp: result.normalized?.kpp || null,
      company_name: result.normalized?.companyName || "",
      full_name: result.normalized?.fullName || null,
      opf_code: result.normalized?.opfCode || null,
      opf_short: result.normalized?.opfShort || null,
      status: result.status,
      management_name: result.normalized?.managementName || null,
      management_post: result.normalized?.managementPost || null,
      legal_address: result.normalized?.legalAddress || null,
      registered_at: result.normalized?.registeredAt?.toISOString() || null,
      liquidated_at: result.normalized?.liquidatedAt?.toISOString() || null,
      trigger: options.trigger,
      success: result.success,
      error_message: result.reason || null,
      raw_data: result.party ? (result.party as unknown as Record<string, unknown>) : null,
      action_taken: actionTaken,
      verified_by: options.verifiedBy || null,
      created_at: new Date().toISOString(),
    })
    .select("id")
    .single() as { data: { id: string } | null; error: SupabaseError | null };

  if (recErr || !record) {
    console.error("[dadata] verification record insert failed:", recErr?.message);
    return { id: `error-${Date.now()}`, actionTaken };
  }

  return { id: record.id, actionTaken };
}

/**
 * Block a user (mark as blocked with reason).
 * Used when organization is liquidated during periodic cron check.
 */
async function suspendUserOrConfectioner(
  userId: string | undefined,
  confectionerId: string | undefined,
  reason?: string
): Promise<void> {
  if (userId) {
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({
        is_blocked: true,
        blocked_reason: `Организация признана недействующей: ${reason || ""}`.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);

    if (error) {
      console.error("[dadata] user suspend failed:", error.message);
    } else {
      console.warn(`[dadata] user ${userId} suspended: ${reason}`);
    }
  }

  if (confectionerId) {
    const { error } = await supabaseAdmin
      .from("confectioners")
      .update({
        verified: false,
        trustLevel: "NEW",
        updatedAt: new Date().toISOString(),
      })
      .eq("id", confectionerId);

    if (error) {
      console.error("[dadata] confectioner unverify failed:", error.message);
    } else {
      console.warn(`[dadata] confectioner ${confectionerId} unverified: ${reason}`);
    }
  }
}

/**
 * Bulk: find all users/confectioners with legal accounts that haven't been verified recently.
 * Used by the daily cron.
 */
export async function findOrganizationsNeedingRecheck(daysInterval = 30): Promise<
  Array<{ userId: string; confectionerId?: string; inn: string; lastVerifiedAt?: Date }>
> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysInterval);
  const cutoffIso = cutoff.toISOString();

  const result: Array<{ userId: string; confectionerId?: string; inn: string; lastVerifiedAt?: Date }> = [];

  // Find all confectioners with legal_info that haven't been re-checked recently
  try {
    const { data: confectioners, error } = await supabaseAdmin
      .from("confectioners")
      .select("id, userId, legalInfo")
      .not("legalInfo", "is", null) as { data: Array<{ id: string; userId: string; legalInfo: unknown }> | null; error: SupabaseError | null };

    if (error) {
      console.warn("[dadata] confectioners lookup failed:", error.message);
    }

    for (const c of confectioners || []) {
      const legalInfo = c.legalInfo as { inn?: string } | null;
      if (!legalInfo?.inn) continue;

      // Get last verification for this confectioner
      const { data: lastVer } = await supabaseAdmin
        .from("organization_verifications")
        .select("created_at")
        .eq("confectioner_id", c.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle() as { data: { created_at: string } | null; error: SupabaseError | null };

      const lastDate = lastVer ? new Date(lastVer.created_at) : undefined;
      if (lastDate && lastDate > cutoff) continue;

      result.push({
        userId: c.userId,
        confectionerId: c.id,
        inn: legalInfo.inn,
        lastVerifiedAt: lastDate,
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[dadata] confectioners recheck lookup failed:", msg);
  }

  // Find legal users (customers with legal accounts)
  try {
    const { data: legalUsers, error } = await supabaseAdmin
      .from("profiles")
      .select("id, legal_info")
      .eq("account_type", "legal")
      .not("legal_info", "is", null) as { data: Array<{ id: string; legal_info: unknown }> | null; error: SupabaseError | null };

    if (error) {
      console.warn("[dadata] legal users lookup failed:", error.message);
    }

    for (const u of legalUsers || []) {
      const legalInfo = u.legal_info as { inn?: string } | null;
      if (!legalInfo?.inn) continue;

      const { data: lastVer } = await supabaseAdmin
        .from("organization_verifications")
        .select("created_at")
        .eq("user_id", u.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle() as { data: { created_at: string } | null; error: SupabaseError | null };

      const lastDate = lastVer ? new Date(lastVer.created_at) : undefined;
      if (lastDate && lastDate > cutoff) continue;

      result.push({
        userId: u.id,
        inn: legalInfo.inn,
        lastVerifiedAt: lastDate,
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn("[dadata] legal users recheck lookup failed:", msg);
  }

  return result;
}

/**
 * Auto-fill suggestion: when user types partial company name or INN,
 * return top matches from DaData for autocomplete.
 */
export async function suggestOrganizations(query: string): Promise<
  Array<{
    inn: string;
    ogrn?: string;
    kpp?: string;
    name: string;
    fullName?: string;
    opfShort?: string;
    status: string;
    managementName?: string;
    legalAddress?: string;
  }>
> {
  if (!isDaDataConfigured() || query.length < 2) {
    return [];
  }

  const party = await suggestParty(query);
  if (!party) return [];

  // suggestParty returns a single best match; for real autocomplete we'd return multiple
  return [
    {
      inn: party.inn,
      ogrn: party.ogrn,
      kpp: party.kpp,
      name: party.name?.short || party.name?.full || "",
      fullName: party.name?.full,
      opfShort: party.opf?.short,
      status: party.state?.status || "UNKNOWN",
      managementName: party.management?.name,
      legalAddress: party.address?.unrestricted_value || party.address?.value,
    },
  ];
}

/**
 * Verify that legalInfo provided by user matches what DaData returned.
 * Checks: INN (must match exactly), OGRN (must match), company name (case-insensitive contains).
 * Returns mismatches list.
 */
export function verifyLegalInfoMatches(
  userLegalInfo: {
    inn: string;
    ogrn?: string;
    companyName: string;
  },
  daDataNormalized: {
    inn: string;
    ogrn?: string;
    companyName: string;
    fullName?: string;
  }
): { matches: boolean; mismatches: string[] } {
  const mismatches: string[] = [];

  if (userLegalInfo.inn !== daDataNormalized.inn) {
    mismatches.push(`ИНН не совпадает: указан ${userLegalInfo.inn}, в ЕГРЮЛ ${daDataNormalized.inn}`);
  }

  if (userLegalInfo.ogrn && daDataNormalized.ogrn && userLegalInfo.ogrn !== daDataNormalized.ogrn) {
    mismatches.push(`ОГРН не совпадает: указан ${userLegalInfo.ogrn}, в ЕГРЮЛ ${daDataNormalized.ogrn}`);
  }

  // Name check — case-insensitive, ignore punctuation differences
  const normalize = (s: string) => s.toLowerCase().replace(/[«»"'ё]/g, (m) => m === "ё" ? "е" : "").replace(/[^a-zа-я0-9 ]/gi, " ").trim();
  const userName = normalize(userLegalInfo.companyName);
  const daDataName = normalize(daDataNormalized.companyName);
  const daDataFullName = daDataNormalized.fullName ? normalize(daDataNormalized.fullName) : "";

  if (userName && daDataName && !userName.includes(daDataName) && !daDataName.includes(userName) &&
      (!daDataFullName || (!userName.includes(daDataFullName) && !daDataFullName.includes(userName)))) {
    mismatches.push(`Наименование не совпадает: указано "${userLegalInfo.companyName}", в ЕГРЮЛ "${daDataNormalized.companyName}"`);
  }

  return { matches: mismatches.length === 0, mismatches };
}

// ===== Адресные подсказки (Suggestions Address API) =====

/** Структурированная часть подсказки DaData address (ключевые поля). */
export interface DaDataAddressData {
  postal_code?: string;
  country?: string;
  city?: string;
  city_with_type?: string;
  settlement?: string;
  street?: string;
  street_with_type?: string;
  house?: string;
  house_type?: string;
  flat?: string;
  flat_type?: string;
  geo_lat?: string;
  geo_lon?: string;
  qc_complete?: string;
}

export interface DaDataAddressSuggestion {
  /** Короткое значение («г. Москва, ул Тверская, д 16») */
  value: string;
  /** Полное значение с индексом и страной */
  unrestrictedValue: string;
  postalCode?: string;
  city?: string;
  street?: string;
  house?: string;
  flat?: string;
  lat?: number;
  lng?: number;
}

/**
 * Address autocomplete via DaData Suggestions API (TTL-cached).
 * Используется: чекаут (адрес доставки), профиль покупателя (адреса),
 * юридический адрес при регистрации юрлица.
 *
 * Authorization: Token <API_KEY> (X-Secret не обязателен для Suggestions).
 * Мягкая деградация: без ключа или при сетевой ошибке — пустой массив,
 * UI продолжает работать обычным текстовым вводом.
 */
export async function suggestAddresses(
  query: string,
  count = 8,
  locations?: Array<{ city?: string; city_type?: string }>
): Promise<DaDataAddressSuggestion[]> {
  if (!isDaDataConfigured() || query.trim().length < 2) {
    return [];
  }

  const clampedCount = Math.min(Math.max(1, count), 10);
  return withCache(
    `addr:${query.toLowerCase().trim()}:${clampedCount}:${locations ? JSON.stringify(locations) : ""}`,
    async () => {
      const apiKey = process.env.DADATA_API_KEY;
      if (!apiKey) return [];

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Authorization": `Token ${apiKey}`,
      };
      if (process.env.DADATA_SECRET_KEY) {
        headers["X-Secret"] = process.env.DADATA_SECRET_KEY;
      }

      try {
        const body: Record<string, unknown> = { query, count: clampedCount };
        if (locations && locations.length > 0) {
          // Ограничение поиска городом (снимает мусор из других регионов)
          body.locations = locations;
        }

        const resp = await fetch(DADATA_ADDRESS_SUGGEST_URL, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });

        if (!resp.ok) {
          console.error(`[dadata] address suggest HTTP ${resp.status}: ${await resp.text()}`);
          return [];
        }

        const data = (await resp.json()) as {
          suggestions?: Array<{ value?: string; unrestricted_value?: string; data?: DaDataAddressData }>;
        };

        return (data.suggestions || [])
          .filter((s) => !!s.value)
          .map((s) => ({
            value: s.value as string,
            unrestrictedValue: s.unrestricted_value || (s.value as string),
            postalCode: s.data?.postal_code,
            city: s.data?.city || s.data?.settlement,
            street: s.data?.street,
            house: s.data?.house,
            flat: s.data?.flat,
            lat: s.data?.geo_lat ? parseFloat(s.data.geo_lat) : undefined,
            // DaData отдаёт долготу в поле geo_lon (lon), не geo_lng
            lng: s.data?.geo_lon ? parseFloat(s.data.geo_lon) : undefined,
          }));
      } catch (e) {
        console.error("[dadata] address suggest error:", e);
        return [];
      }
    }
  );
}
