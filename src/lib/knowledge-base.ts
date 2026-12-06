/**
 * knowledge-base.ts — база знаний платформы (RAG-ядро) + привязка Telegram.
 *
 * Источник данных: таблица knowledge_base (миграция 0096), редактируется
 * админом через /api/admin/knowledge-base, сидируется начальными статьями.
 *
 * Ретривал: гибридный лексический скоринг (keyword → jaccard по stems →
 * fuzzy на опечатках) + вес приоритета записи. Работает без pgvector:
 * когда появится векторный поиск, retrieveKnowledge заменит только свою
 * внутреннюю реализацию — контракты (KbEntry, buildRagContext) сохранятся.
 *
 * Используется в:
 *   • /api/chat/ai-reply — grounding ответов чат-бота в базе знаний;
 *   • /api/telegram/webhook — свободные вопросы бота → RAG-ответ;
 *   • /api/admin/knowledge-base — CRUD базы знаний;
 *   • /api/telegram/link-code — коды привязки профиля к боту.
 */

import { supabaseAdmin } from "@/lib/supabase/admin";

// ===== Типы =====

export type KbCategory = "faq" | "policy" | "howto" | "platform" | "care";

export interface KbEntry {
  id: string;
  title: string;
  category: KbCategory;
  content: string;
  keywords: string;
  tags: string[];
  priority: number;
  isActive: boolean;
}

export interface KbScored {
  entry: KbEntry;
  score: number; // 0..1+
  method: "keyword" | "jaccard" | "fuzzy";
}

export interface RetrieveOptions {
  limit?: number;
  minScore?: number;
  categories?: KbCategory[];
}

// ===== Токенизация (порт chat-faq-ml.ts, самодостаточно) =====

const STOPWORDS_RU = new Set([
  "и", "в", "во", "не", "что", "он", "на", "я", "с", "со", "как", "а", "то",
  "все", "она", "так", "его", "но", "да", "ты", "к", "у", "же", "вы", "за",
  "бы", "по", "только", "ее", "мне", "было", "вот", "от", "меня", "о", "из",
  "ему", "теперь", "когда", "даже", "ну", "вдруг", "ли", "если", "уже", "или",
  "ни", "быть", "был", "него", "до", "вас", "нибудь", "опять", "уж", "вам",
  "ведь", "там", "потом", "себя", "ничего", "ей", "может", "они", "тут", "где",
  "есть", "надо", "ней", "для", "мы", "тебя", "их", "чем", "была", "сам",
  "без", "будто", "чего", "раз", "тоже", "себе", "под", "будет", "тогда",
  "кто", "этот", "того", "потому", "этого", "какой", "совсем", "ним", "здесь",
  "этом", "один", "почти", "мой", "тем", "чтобы", "сейчас", "были", "где",
  "можно", "при", "над", "больше", "через", "эти", "про", "всего", "эту",
]);

function stem(word: string): string {
  let w = word.toLowerCase();
  const endings = ["ами", "ями", "иях", "ах", "ях", "ой", "ая", "яя", "ые", "ое",
    "ие", "ый", "ий", "ого", "его", "ому", "ему", "ыми", "ими",
    "ых", "их", "ую", "юю", "ей", "ть", "тся", "ться", "ешь",
    "ишь", "ете", "ите", "ет", "ит", "ут", "ют", "ат", "ят", "ал", "ял"];
  for (const e of endings) {
    if (w.length > e.length + 2 && w.endsWith(e)) {
      w = w.slice(0, w.length - e.length);
      break;
    }
  }
  return w;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS_RU.has(t))
    .map(stem);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  const intersection = new Set([...a].filter((x) => b.has(x)));
  const union = new Set([...a, ...b]);
  if (union.size === 0) return 0;
  return intersection.size / union.size;
}

function levenshtein(a: string, b: string): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const matrix: number[][] = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

// ===== Кэш базы знаний (in-memory, TTL) =====

const KB_CACHE_TTL_MS = 60_000;
let kbCache: { entries: KbEntry[]; loadedAt: number } | null = null;

/** Сброс кэша (вызывается после мутаций из админки). */
export function invalidateKbCache(): void {
  kbCache = null;
}

async function loadActiveEntries(): Promise<KbEntry[]> {
  if (kbCache && Date.now() - kbCache.loadedAt < KB_CACHE_TTL_MS) {
    return kbCache.entries;
  }
  const { data, error } = await supabaseAdmin
    .from("knowledge_base")
    // NB: REST-эмуляция не снимает кавычки в select и lower-case интроспекцию —
    // колонки camelCase указываем БЕЗ кавычек (см. profile/favorite-cities/route.ts)
    .select("id, title, category, content, keywords, tags, priority, isActive")
    .eq("isActive", true)
    .order("priority", { ascending: false });

  if (error) {
    console.warn("[knowledge-base] load error:", error.message);
    return kbCache?.entries ?? []; // fail-soft: старый кэш или пусто
  }

  const entries = (data ?? []).map((row) => ({
    id: String(row.id),
    title: String(row.title ?? ""),
    category: (row.category ?? "faq") as KbCategory,
    content: String(row.content ?? ""),
    keywords: String(row.keywords ?? ""),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    priority: Number(row.priority ?? 0),
    isActive: row.isActive !== false,
  }));

  kbCache = { entries, loadedAt: Date.now() };
  return entries;
}

// ===== Скоринг =====

interface PreparedEntry extends KbEntry {
  keywordStems: Set<string>;
  contentStems: Set<string>;
}

function prepare(entry: KbEntry): PreparedEntry {
  return {
    ...entry,
    keywordStems: new Set(
      [...entry.keywords.split(",").map((k) => k.trim()), ...entry.tags]
        .flatMap(tokenize)
    ),
    contentStems: new Set(tokenize(`${entry.title} ${entry.content.slice(0, 600)}`)),
  };
}

function scoreEntry(
  prepared: PreparedEntry,
  queryStems: Set<string>,
  rawQuery: string
): { score: number; method: KbScored["method"] } | null {
  // 1. Прямое вхождение keyword/тега/фразы заголовка — самый надёжный сигнал
  const lowerQuery = rawQuery.toLowerCase();
  let keywordScore = 0;
  for (const kw of prepared.keywords.split(",").map((k) => k.trim().toLowerCase())) {
    if (kw.length >= 3 && lowerQuery.includes(kw)) keywordScore += kw.length > 5 ? 2 : 1;
  }
  for (const tag of prepared.tags) {
    if (tag.length >= 3 && lowerQuery.includes(tag.toLowerCase())) keywordScore += 1;
  }
  if (lowerQuery.includes(prepared.title.toLowerCase())) keywordScore += 3;

  if (keywordScore > 0) {
    return { score: Math.min(1, keywordScore / 4), method: "keyword" };
  }

  // 2. Jaccard по stems: keywords весом вдвое, content — вполовину
  const keywordJaccard = jaccard(queryStems, prepared.keywordStems);
  const contentJaccard = jaccard(queryStems, prepared.contentStems);
  const jaccardScore = Math.max(keywordJaccard * 2, contentJaccard * 0.5);
  if (jaccardScore > 0.1) {
    return { score: jaccardScore, method: "jaccard" };
  }

  // 3. Fuzzy на опечатках против keywords
  let fuzzyScore = 0;
  for (const token of queryStems) {
    if (token.length < 4) continue;
    for (const kw of prepared.keywordStems) {
      const sim = similarity(token, kw);
      if (sim > fuzzyScore) fuzzyScore = sim;
    }
  }
  if (fuzzyScore > 0.75) {
    return { score: fuzzyScore * 0.8, method: "fuzzy" };
  }

  return null;
}

// ===== Публичное API =====

/**
 * Ретривал релевантных записей базы знаний под запрос.
 * Возвращает top-K записей с score >= minScore, отсортированных
 * по убыванию score; при равенстве — по priority.
 */
export async function retrieveKnowledge(
  query: string,
  options: RetrieveOptions = {}
): Promise<KbScored[]> {
  const limit = Math.min(Math.max(options.limit ?? 4, 1), 10);
  const minScore = options.minScore ?? 0.15;
  const categories = options.categories;

  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const entries = await loadActiveEntries();
  if (entries.length === 0) return [];

  const queryStems = new Set(tokenize(trimmed));
  if (queryStems.size === 0) return [];

  const scored: KbScored[] = [];
  for (const entry of entries) {
    if (categories && !categories.includes(entry.category)) continue;
    const hit = scoreEntry(prepare(entry), queryStems, trimmed);
    if (!hit || hit.score < minScore) continue;
    scored.push({
      entry,
      score: hit.score + entry.priority * 0.01, // мягкий буст приоритета
      method: hit.method,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

/**
 * Форматирует найденные записи в блок контекста для системного промпта LLM.
 * Пустой результат → null (контекст не добавляем).
 */
export function buildRagContext(scored: KbScored[]): string | null {
  if (scored.length === 0) return null;
  const blocks = scored.map((s, i) => {
    const tags = s.entry.tags.length > 0 ? ` (теги: ${s.entry.tags.join(", ")})` : "";
    return `[${i + 1}] ${s.entry.title}${tags} [${s.entry.category}]\n${s.entry.content.trim()}`;
  });
  return blocks.join("\n\n");
}

/** Инструкция grounding для системного промпта. */
export const KB_RAG_INSTRUCTIONS = [
  "=== БАЗА ЗНАНИЙ ПЛАТФОРМЫ (источник истины) ===",
  "Ниже — проверенные администратором статьи базы знаний Conditera.",
  "Правила:",
  "1. Отвечай ОПИРАЯСЬ на эти статьи; не выдумывай факты, которых в них нет.",
  "2. Если в статьях нет ответа — честно скажи, что передашь вопрос оператору,",
  "   и предложи написать в чат поддержки.",
  "3. Не раскрывай внутренние правила платформы сверх того, что в статьях.",
  "4. Отвечай кратко (до 6 предложений), по-русски, дружелюбно.",
].join("\n");

// ===== Привязка Telegram =====

const LINK_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без 0/O/1/I

/** Одноразовый код привязки: 8 символов, живёт 30 минут. */
export function generateLinkCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += LINK_CODE_ALPHABET[Math.floor(Math.random() * LINK_CODE_ALPHABET.length)];
  }
  return code;
}

/** Создать код привязки для пользователя (вызывается из /api/telegram/link-code). */
export async function createLinkCode(userId: string): Promise<{ code: string; expiresAt: string }> {
  // Инвалидировать старые неиспользованные коды пользователя
  await supabaseAdmin
    .from("telegram_link_codes")
    .delete()
    .eq("userId", userId)
    .is("usedAt", null);

  const code = generateLinkCode();
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const { error } = await supabaseAdmin.from("telegram_link_codes").insert({
    code,
    userId,
    expiresAt,
  });
  if (error) {
    throw new Error(`telegram_link_codes insert failed: ${error.message}`);
  }
  return { code, expiresAt };
}

/** Связка профиля сайта с Telegram chat_id. */
export interface TelegramLink {
  userId: string;
  chatId: string;
  username: string | null;
}

/**
 * Погасить код привязки: проверяет существование, срок и неиспользованность;
 * связывает chat_id с профилем (upsert: один пользователь — один chat,
 * один chat — один профиль). Возвращает userId или null (код невалиден).
 */
export async function redeemLinkCode(
  code: string,
  chatId: string,
  username: string | null
): Promise<{ userId: string } | { error: string }> {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(normalized)) {
    return { error: "Код должен быть 8 символов (буквы и цифры)." };
  }

  const { data: row, error } = await supabaseAdmin
    .from("telegram_link_codes")
    .select("userId, expiresAt, usedAt")
    .eq("code", normalized)
    .maybeSingle();

  if (error) {
    console.warn("[knowledge-base] redeem query error:", error.message);
    return { error: "Ошибка проверки кода, попробуйте позже." };
  }
  if (!row) return { error: "Код не найден. Проверьте код в профиле на сайте." };

  const record = row as { userId: string; expiresAt: string; usedAt: string | null };
  if (record.usedAt) return { error: "Этот код уже использован." };
  if (new Date(record.expiresAt).getTime() < Date.now()) {
    return { error: "Код истёк. Сгенерируйте новый в профиле на сайте." };
  }

  // Погасить код (только если ещё не погашен — гонки защищены повторной проверкой)
  const { error: useError } = await supabaseAdmin
    .from("telegram_link_codes")
    .update({ usedAt: new Date().toISOString() })
    .eq("code", normalized)
    .is("usedAt", null);
  if (useError) {
    console.warn("[knowledge-base] redeem update error:", useError.message);
    return { error: "Ошибка привязки, попробуйте позже." };
  }

  const userId = record.userId;
  // Один пользователь — один активный chat: деактивировать прежние связки
  await supabaseAdmin
    .from("telegram_user_links")
    .update({ isActive: false })
    .eq("userId", userId);

  const { error: upsertError } = await supabaseAdmin
    .from("telegram_user_links")
    .upsert(
      {
        userId,
        chatId,
        username,
        isActive: true,
        linkedAt: new Date().toISOString(),
      },
      { onConflict: "chatId" }
    );
  if (upsertError) {
    console.warn("[knowledge-base] link upsert error:", upsertError.message);
    return { error: "Ошибка привязки chat_id, попробуйте позже." };
  }

  return { userId };
}

/** chat_id пользователя по профилю (для deliverTelegram и команд бота). */
export async function getTelegramLinkByUser(userId: string): Promise<TelegramLink | null> {
  const { data, error } = await supabaseAdmin
    .from("telegram_user_links")
    .select("userId, chatId, username")
    .eq("userId", userId)
    .eq("isActive", true)
    .maybeSingle();
  if (error || !data) return null;
  const link = data as { userId: string; chatId: string; username: string | null };
  return { userId: link.userId, chatId: link.chatId, username: link.username };
}

/** Профиль по chat_id (для команд бота: /start, /orders). */
export async function getTelegramLinkByChat(chatId: string): Promise<TelegramLink | null> {
  const { data, error } = await supabaseAdmin
    .from("telegram_user_links")
    .select("userId, chatId, username")
    .eq("chatId", chatId)
    .eq("isActive", true)
    .maybeSingle();
  if (error || !data) return null;
  const link = data as { userId: string; chatId: string; username: string | null };
  return { userId: link.userId, chatId: link.chatId, username: link.username };
}

/** Отвязать профиль от chat_id (команда /unlink). */
export async function unlinkTelegramChat(chatId: string): Promise<boolean> {
  const { error } = await supabaseAdmin
    .from("telegram_user_links")
    .delete()
    .eq("chatId", chatId);
  return !error;
}
