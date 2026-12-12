/**
 * conditera-smtp-server — НАСТОЯЩИЙ SMTP-сервер (протокол-уровень, аналог Mailpit)
 * для песочницы/дев-контура CONDITERA.
 *
 * Что делает:
 *   • TCP SMTP на :1025 (env SMTP_LISTEN_PORT) через Bun.listen (bun:net).
 *     Реальный SMTP-диалог: 220 greeting, EHLO/HELO (multiline: PIPELINING,
 *     SIZE, 8BITMIME), MAIL FROM / RCPT TO (валидация синтаксиса, несколько
 *     RCPT), DATA → 354 → сбор до строки «.» → 250, RSET/NOOP → 250,
 *     QUIT → 221, VRFY → 252, AUTH PLAIN/LOGIN — принимаются любые креды
 *     (Mailpit-стиль, чтобы nodemailer с фиктивными user/pass тоже работал).
 *     Ошибки: 501 (синтаксис) / 503 (последовательность) / 500 / 552.
 *   • Минимальный MIME-парсинг: headers From/To/Cc/Subject/Date/Message-ID/
 *     In-Reply-To/Content-Type; text/plain и text/html; multipart/* (вложенные
 *     boundary); base64 + quoted-printable; RFC 2047 encoded-words (=??B?/Q?);
 *     dot-stuffing (RFC 5321 §4.5.2).
 *   • Персистентность: каждое письмо — в public.email_messages через pg
 *     (Client на process.env.DATABASE_URL, передаётся при запуске).
 *     Дедупликация: если Message-ID уже есть в журнале (nodemailer-отправка
 *     приложения, sendEmail вставляет строку со status='pending') — строка
 *     ОБНОВЛЯЕТСЯ (status='sent', sent_at, raw_source) — дублей в «Почте» нет.
 *     Иначе INSERT: direction='received' (конверт на @SMTP_LOCAL_DOMAIN) или
 *     'sent' (fallback, письмо из приложения мимо журнала).
 *   • /health через Bun.serve на :1026 (env SMTP_HEALTH_PORT):
 *     JSON {status:"ok", received:<count>}.
 *
 * Запуск:
 *   DATABASE_URL=postgresql://... bun index.ts
 *   (порт/хост опционально: SMTP_LISTEN_PORT=1025 SMTP_HEALTH_PORT=1026
 *    SMTP_LISTEN_HOST=127.0.0.1 SMTP_LOCAL_DOMAIN=conditera.ru)
 *
 * Прод: владелец подставляет внешний SMTP секретами в .env.local/.env.production
 * (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD), этот сервис остаётся dev-инструментом.
 *
 * Секреты: пароли/токены не логируются; DATABASE_URL не печатается.
 */

// ============================================================================
// Config
// ============================================================================

const SMTP_PORT = Number(process.env.SMTP_LISTEN_PORT || 1025);
const HEALTH_PORT = Number(process.env.SMTP_HEALTH_PORT || 1026);
const SMTP_HOSTNAME = process.env.SMTP_LISTEN_HOST || "127.0.0.1";
const LOCAL_DOMAIN = (process.env.SMTP_LOCAL_DOMAIN || "conditera.ru").toLowerCase();
const SERVER_NAME = process.env.SMTP_SERVER_NAME || "conditera-smtp";
const MAX_MESSAGE_SIZE = 10 * 1024 * 1024; // 10 MB — объявляем в EHLO (SIZE)
const HARD_BUFFER_CAP = 25 * 1024 * 1024;  // жёсткий кап буфера DATA
const IDLE_TIMEOUT_MS = 5 * 60 * 1000;     // RFC 5321 §4.5.3.2 — минимум 5 мин

let receivedCount = 0; // счётчик принятых писем (для /health и stdout)

if (!process.env.DATABASE_URL) {
  console.error("[smtp] FATAL: DATABASE_URL не задан. Запуск:");
  console.error("  DATABASE_URL=postgresql://... bun index.ts");
  process.exit(1);
}

// ============================================================================
// DB (pg) — ленивый Client с переподключением
// ============================================================================

import pg from "pg";

let dbClient: pg.Client | null = null;

async function db(): Promise<pg.Client> {
  if (dbClient) return dbClient;
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  client.on("error", (err) => {
    console.error("[smtp] pg client error:", err.message);
    dbClient = null;
  });
  await client.connect();
  dbClient = client;
  return client;
}

/** Разорвать соединение (при фатальной ошибке — пересоздадим при следующей записи). */
function dbReset(): void {
  const c = dbClient;
  dbClient = null;
  try {
    void c?.end();
  } catch {
    /* ignore */
  }
}

// ============================================================================
// MIME parsing
// ============================================================================

interface MimeAddress {
  name: string | null;
  email: string;
}

interface ParsedMessage {
  subject: string;
  from: MimeAddress | null;
  to: MimeAddress[];
  cc: MimeAddress[];
  messageId: string | null;
  inReplyTo: string | null;
  date: string | null;
  text: string | null;
  html: string | null;
}

interface HeadersMap {
  [key: string]: string;
}

/** Заголовки + тело одного MIME-блока. */
function splitHeadersBody(block: Buffer): { headers: HeadersMap; body: Buffer } {
  const s = block.toString("latin1"); // latin1 — 1:1 byte↔char, без потерь
  const m = s.match(/\r?\n\r?\n/);
  let headerStr: string;
  let bodyStr: string;
  if (m && m.index !== undefined) {
    headerStr = s.slice(0, m.index);
    bodyStr = s.slice(m.index + m[0].length);
  } else {
    headerStr = s;
    bodyStr = "";
  }
  return {
    headers: parseHeaderLines(headerStr),
    body: Buffer.from(bodyStr, "latin1"),
  };
}

/** Разбор заголовков с unfold-ом continuation-строк (RFC 5322 §2.2.3). */
function parseHeaderLines(headerStr: string): HeadersMap {
  const lines = headerStr.split(/\r?\n/);
  const unfolded: string[] = [];
  for (const line of lines) {
    if (/^[ \t]/.test(line) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += " " + line.trim();
    } else if (line.trim()) {
      unfolded.push(line);
    }
  }
  const headers: HeadersMap = {};
  for (const line of unfolded) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    headers[key] = headers[key] ? headers[key] + "\n" + value : value;
  }
  return headers;
}

/** Content-Type: тип + параметры (boundary, charset, ...). */
function parseContentType(value?: string): { type: string; declared: boolean; params: Record<string, string> } {
  if (!value) return { type: "text/plain", declared: false, params: {} };
  const [main, ...rest] = value.split(";");
  const params: Record<string, string> = {};
  for (const p of rest) {
    const m = p.match(/^\s*([\w\-.]+)\s*=\s*(?:"([^"]*)"|([^;\s]+))/);
    if (m) params[m[1].toLowerCase()] = (m[2] ?? m[3] ?? "").trim();
  }
  return { type: main.trim().toLowerCase(), declared: true, params };
}

/** quoted-printable → bytes (RFC 2045 §6.7). withUnderscore: RFC 2047 Q-кодировка. */
function qpDecode(s: string, withUnderscore = false): Buffer {
  const src = withUnderscore ? s.replace(/_/g, " ") : s;
  const cleaned = src.replace(/=\r?\n/g, ""); // soft line break
  const chunks: Buffer[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(cleaned.slice(i + 1, i + 3))) {
      chunks.push(Buffer.from([parseInt(cleaned.slice(i + 1, i + 3), 16)]));
      i += 3;
    } else {
      chunks.push(Buffer.from(ch, "latin1"));
      i += 1;
    }
  }
  return Buffer.concat(chunks);
}

/** Декодировать bytes в строку с учётом charset. */
function decodeCharset(bytes: Buffer, charset?: string): string {
  const cs = (charset || "utf-8").trim().toLowerCase();
  const label =
    cs === "cp1251" ? "windows-1251"
    : cs === "us-ascii" || cs === "ascii" ? "utf-8"
    : cs;
  try {
    return new TextDecoder(label, { fatal: false }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    } catch {
      return bytes.toString("latin1");
    }
  }
}

/** Декодировать тело части по Content-Transfer-Encoding. */
function decodeBody(body: Buffer, cte: string | undefined, charset: string | undefined): string {
  const enc = (cte || "").trim().toLowerCase();
  let bytes: Buffer;
  if (enc === "base64") {
    bytes = Buffer.from(body.toString("latin1").replace(/[^A-Za-z0-9+/=]/g, ""), "base64");
  } else if (enc === "quoted-printable") {
    bytes = qpDecode(body.toString("latin1"));
  } else {
    bytes = body; // 7bit / 8bit / binary
  }
  return decodeCharset(bytes, charset);
}

/** RFC 2047 encoded-words: =?charset?B/Q?text?= (в Subject, именах и т.д.). */
function decodeEncodedWords(value: string): string {
  if (!value) return value;
  // whitespace между двумя соседними encoded-words удаляется (RFC 2047 §6.2)
  const joined = value.replace(/(\?=)[ \t\r\n]+(\?=)/g, "$1$2");
  const wordRe = /=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g;
  if (!wordRe.test(joined)) return fixupLatin1(value);
  // Декодируем encoded-words; сегменты МЕЖДУ ними — raw latin1-байты заголовка,
  // их прогоняем через fixupLatin1. ВАЖНО: не применять fixup к уже декодированному
  // тексту (он корректный utf-8 — повторная перекодировка даёт кракозябры).
  let out = "";
  let last = 0;
  joined.replace(wordRe, (m, cs: string, enc: string, text: string, offset: number) => {
    out += fixupLatin1(joined.slice(last, offset));
    try {
      out += enc.toLowerCase() === "b"
        ? decodeCharset(Buffer.from(text, "base64"), cs)
        : decodeCharset(qpDecode(text, true), cs);
    } catch {
      out += text;
    }
    last = offset + m.length;
    return m;
  });
  out += fixupLatin1(joined.slice(last));
  return out;
}

/**
 * Заголовки разбираются как latin1 (byte-faithful). Если клиент прислал
 * raw-UTF8 в заголовке (не-RFC2047, как делает swaks/телнет) — восстановим
 * utf-8 из latin1-байтов. Если это не utf-8 — оставляем как есть.
 */
function fixupLatin1(value: string): string {
  if (!value || !/[^\x00-\x7F]/.test(value)) return value;
  try {
    const recovered = Buffer.from(value, "latin1").toString("utf8");
    if (!recovered.includes("\uFFFD")) return recovered;
  } catch {
    /* not utf-8 — оставляем как есть */
  }
  return value;
}

/** Разбить список адресов по запятым вне кавычек и <>. */
function splitAddressList(value: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  let inAngle = false;
  for (const ch of value) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === "<" && !inQuotes) inAngle = true;
    else if (ch === ">" && !inQuotes && inAngle) inAngle = false;
    if (ch === "," && !inQuotes && !inAngle) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** "Имя" <a@b.ru>, a@b.ru → [{name, email}] с декодированием encoded-words. */
function parseAddressList(value?: string): MimeAddress[] {
  if (!value) return [];
  const decoded = decodeEncodedWords(value);
  const out: MimeAddress[] = [];
  for (const raw of splitAddressList(decoded)) {
    const t = raw.trim();
    if (!t) continue;
    const angle = t.match(/<\s*([^<>\s]+)\s*>/);
    const email = angle ? angle[1] : t.replace(/^["']|["']$/g, "").trim();
    let name: string | null = null;
    if (angle) {
      const nm = t.slice(0, t.indexOf("<")).trim();
      name = nm ? nm.replace(/^"|"$/g, "").trim() || null : null;
    }
    out.push({ name, email });
  }
  return out;
}

/** Разрезать multipart-тело по boundary на блоки (Buffer[]). */
function splitMultipart(body: Buffer, boundary: string): Buffer[] {
  const s = body.toString("latin1");
  const esc = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("(?:^|\r?\n)--" + esc + "(--)?[ \t]*(?:\r?\n|$)", "g");
  const marks: Array<{ start: number; end: number; closed: boolean }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    const leadLen = (m[0].match(/^\r?\n/) || [""])[0].length;
    marks.push({
      start: m.index,
      end: m.index + leadLen + m[0].slice(leadLen).length,
      closed: m[1] === "--",
    });
    if (m[1] === "--") break; // closing delimiter — эпилог игнорируем
  }
  const parts: Buffer[] = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const from = marks[i].end;
    const to = marks[i + 1].start;
    if (to > from) {
      const chunk = s.slice(from, to).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
      if (chunk.trim()) parts.push(Buffer.from(chunk, "latin1"));
    }
  }
  return parts;
}

interface WalkResult {
  text: string | null;
  html: string | null;
}

/** Разобрать ОДНУ ЧАСТЬ (headers + body) и собрать из неё text/html. */
function walkPart(block: Buffer, depth: number): WalkResult {
  const { headers, body } = splitHeadersBody(block);
  return walkBody(body, headers, depth);
}

/**
 * Обход MIME-дерева по УЖЕ известным заголовкам блока.
 * Важно: walkBody вызывается и для тела всего письма (заголовки которого
 * спарсены в parseMessage), и для частей (заголовки спарсены в walkPart) —
 * повторный splitHeadersBody для тела верхнего уровня ломал multipart:
 * первым «пустым блоком» оказывался разделитель внутри первой части.
 */
function walkBody(body: Buffer, headers: HeadersMap, depth: number): WalkResult {
  if (depth > 8) return { text: null, html: null };
  const ct = parseContentType(headers["content-type"]);
  const cte = headers["content-transfer-encoding"];

  if (ct.type.startsWith("multipart/") && ct.params.boundary) {
    const result: WalkResult = { text: null, html: null };
    for (const part of splitMultipart(body, ct.params.boundary)) {
      const sub = walkPart(part, depth + 1);
      if (result.text === null && sub.text !== null) result.text = sub.text;
      if (result.html === null && sub.html !== null) result.html = sub.html;
    }
    return result;
  }

  if (ct.type === "message/rfc822") {
    return walkPart(body, depth + 1);
  }

  const charset = ct.params.charset;
  if (ct.type === "text/html") {
    return { text: null, html: decodeBody(body, cte, charset) };
  }
  if (ct.type === "text/plain" || (!ct.declared && depth === 0)) {
    return { text: decodeBody(body, cte, charset), html: null };
  }
  // вложения/картинки — в журнал не экстрагируем (raw_source хранит всё письмо)
  return { text: null, html: null };
}

/** Полный разбор сырого письма (wire-формат). */
function parseMessage(raw: Buffer): ParsedMessage {
  const { headers, body } = splitHeadersBody(raw);
  const walk = walkBody(body, headers, 0);

  const subject = decodeEncodedWords(headers["subject"] || "").trim();
  const fromList = parseAddressList(headers["from"]);
  const to = parseAddressList(headers["to"]);
  const cc = parseAddressList(headers["cc"]);
  const references = headers["references"];
  const inReplyTo = headers["in-reply-to"] || (references ? references.trim().split(/\s+/).pop() || null : null);

  return {
    subject,
    from: fromList[0] || null,
    to,
    cc,
    messageId: (headers["message-id"] || "").trim() || null,
    inReplyTo: inReplyTo ? inReplyTo.trim() : null,
    date: (headers["date"] || "").trim() || null,
    text: walk.text,
    html: walk.html,
  };
}

// ============================================================================
// Персистентность письма в email_messages
// ============================================================================

interface Envelope {
  mailFrom: string;
  rcptTo: string[];
  helo: string;
}

function isLocalAddress(addr: string): boolean {
  const domain = addr.split("@").pop() || "";
  return domain.toLowerCase() === LOCAL_DOMAIN;
}

function generateMessageId(): string {
  return `<${Date.now()}.${Math.random().toString(36).slice(2)}@${LOCAL_DOMAIN}>`;
}

/**
 * Сохранить/обновить письмо. Возвращает человекочитаемый результат маршрута.
 * Маршрутизация direction (согласована с admin-email-tab и /api/email/list,
 * которые различают inbound/outbound по direction === "received" | "sent"):
 *   1. Message-ID найден в журнале (nodemailer приложения уже вставил строку
 *      со status='pending') → UPDATE: status='sent', sent_at, raw_source.
 *      Направление остаётся 'sent' (это исходящая отправка приложения).
 *   2. Нет в журнале: конверт на @LOCAL_DOMAIN → INSERT direction='received'
 *      (входящее, видно во вкладке «Входящие»); иначе → INSERT 'sent'.
 */
async function storeMessage(raw: Buffer, envelope: Envelope): Promise<string> {
  const parsed = parseMessage(raw);
  const messageId = parsed.messageId || generateMessageId();

  const fromEmail = parsed.from?.email || envelope.mailFrom || `unknown@${LOCAL_DOMAIN}`;
  const fromName = parsed.from?.name || null;
  const toAddress = envelope.rcptTo.length
    ? envelope.rcptTo.join(", ")
    : parsed.to.map((a) => a.email).join(", ") || `unknown@${LOCAL_DOMAIN}`;
  const toName = envelope.rcptTo.length === 1 ? (parsed.to[0]?.name || null) : null;
  const subject = parsed.subject || "(без темы)";

  const client = await db();

  // --- 1. Дедупликация по Message-ID (отправка приложения через nodemailer) ---
  if (parsed.messageId) {
    const found = await client.query(
      `SELECT id FROM public.email_messages WHERE message_id = $1 LIMIT 1`,
      [parsed.messageId]
    );
    if (found.rows.length > 0) {
      await client.query(
        `UPDATE public.email_messages
            SET status = 'sent',
                sent_at = NOW(),
                updated_at = NOW(),
                external_id = $2,
                raw_source = COALESCE(raw_source, $3),
                metadata = metadata || $4::jsonb
          WHERE id = $1`,
        [
          found.rows[0].id,
          parsed.messageId,
          raw.toString("latin1"),
          JSON.stringify({ smtp_envelope: envelope, smtp_sink: SERVER_NAME }),
        ]
      );
      return "journal-updated";
    }
  }

  // --- 2. INSERT (входящее извне или письмо мимо журнала приложения) ---
  const incoming = envelope.rcptTo.some(isLocalAddress);
  const direction = incoming ? "received" : "sent";
  const status = incoming ? "delivered" : "sent";

  // user_id — best-effort связка с профилем получателя (для не-админского
  // доступа через /api/email/list: не-админ видит только свои письма)
  let userId: string | null = null;
  if (incoming) {
    try {
      const localRcpt = envelope.rcptTo.find(isLocalAddress) || envelope.rcptTo[0];
      const prof = await client.query(
        `SELECT id FROM public.profiles WHERE lower(email) = lower($1) LIMIT 1`,
        [localRcpt]
      );
      userId = prof.rows[0]?.id || null;
    } catch {
      userId = null; // справочная таблица может отсутствовать — не фатально
    }
  }

  await client.query(
    `INSERT INTO public.email_messages
       (direction, from_address, from_name, to_address, to_name,
        subject, text_body, html_body,
        user_id, message_id, in_reply_to,
        status, sent_at, received_at,
        metadata, raw_source, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,NOW(),NOW())`,
    [
      direction,
      fromEmail,
      fromName,
      toAddress,
      toName,
      subject,
      parsed.text,
      parsed.html,
      userId,
      messageId,
      parsed.inReplyTo,
      status,
      incoming ? null : new Date(),
      incoming ? new Date() : null,
      JSON.stringify({
        smtp_envelope: envelope,
        smtp_sink: SERVER_NAME,
        date_header: parsed.date,
        cc: parsed.cc.map((a) => a.email),
      }),
      raw.toString("latin1"),
    ]
  );

  return incoming ? "inserted-inbound" : "inserted-outbound";
}

// ============================================================================
// SMTP session state machine
// ============================================================================

interface Session {
  id: number;
  helo: boolean;
  heloName: string;
  state: "cmd" | "data";
  terminated: boolean; // QUIT получен — не отвечаем дальше
  authStage: "none" | "login-user" | "login-pass" | "plain-wait";
  mailFrom: string | null;
  rcptTo: string[];
  cmdBuf: string;
  dataBuf: Buffer[];
  dataSize: number;
  chain: Promise<void>; // сериализация обработки строк (PIPELINING-safe)
  timer: ReturnType<typeof setTimeout>;
}

let sessionSeq = 0;

function armTimer(session: Session, sock: import("bun").Socket<Session>): void {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => {
    sock.write("421 4.4.2 " + SERVER_NAME + " Error: timeout exceeded\r\n");
    setTimeout(() => { try { sock.end(); } catch { /* ignore */ } }, 25);
  }, IDLE_TIMEOUT_MS);
}

function resetTransaction(s: Session): void {
  s.mailFrom = null;
  s.rcptTo = [];
  s.dataBuf = [];
  s.dataSize = 0;
}

/** Валидация addr-spec (прагматичная RFC 5321 проверка). */
function validAddress(addr: string): boolean {
  if (!addr) return false;
  return /^[^\s@<>()\\,;:"']+@[^\s@<>()\\,;:"']+$/.test(addr);
}

/** Извлечь <addr> и параметры (SIZE=...) из хвоста MAIL FROM / RCPT TO. */
function parsePathArgs(rest: string): { addr: string; params: Record<string, string> } | null {
  const params: Record<string, string> = {};
  let addr = "";
  const angle = rest.match(/<\s*([^>]*)\s*>/);
  if (angle) {
    addr = angle[1].trim();
    const tail = rest.slice((angle.index || 0) + angle[0].length);
    for (const p of tail.split(/\s+/)) {
      const kv = p.match(/^([\w]+)=(.*)$/);
      if (kv) params[kv[1].toUpperCase()] = kv[2];
    }
  } else {
    const tokens = rest.trim().split(/\s+/);
    addr = (tokens.shift() || "").trim();
    for (const p of tokens) {
      const kv = p.match(/^([\w]+)=(.*)$/);
      if (kv) params[kv[1].toUpperCase()] = kv[2];
    }
  }
  return { addr, params };
}

/**
 * Обработать одну команду SMTP. Возвращает ответ (строка с \r\n)
 * или null, если ответ отправит асинхронный обработчик (DATA).
 */
function handleCommand(line: string, s: Session, sock: import("bun").Socket<Session>): string | null {
  const trimmed = line.trim();
  const verbMatch = trimmed.match(/^([A-Za-z]+)/);
  const verb = verbMatch ? verbMatch[1].toUpperCase() : "";

  // --- AUTH continuation (multi-step) ---
  if (s.authStage === "login-user") {
    s.authStage = "none";
    return "334 UGFzc3dvcmQ6"; // "Password:"
  }
  if (s.authStage === "login-pass" || s.authStage === "plain-wait") {
    s.authStage = "none";
    console.warn(`[smtp] AUTH accepted for session #${s.id} (dev-mode: любые креды)`);
    return "235 2.7.0 Authentication successful";
  }

  switch (verb) {
    case "EHLO": {
      s.helo = true;
      s.heloName = trimmed.slice(4).trim() || "client";
      resetTransaction(s);
      return [
        `250-${SERVER_NAME} Hello ${s.heloName}`,
        "250-PIPELINING",
        `250-SIZE ${MAX_MESSAGE_SIZE}`,
        "250-8BITMIME",
        "250-ENHANCEDSTATUSCODES",
        "250 OK",
      ].join("\r\n") + "\r\n";
    }
    case "HELO": {
      s.helo = true;
      s.heloName = trimmed.slice(4).trim() || "client";
      resetTransaction(s);
      return `250 ${SERVER_NAME} Hello ${s.heloName}\r\n`;
    }
    case "STARTTLS":
      // Не поддерживаем TLS (dev-сервер в песочнице); nodemailer не полезет,
      // т.к. STARTTLS не объявлен в EHLO.
      return "454 4.7.0 TLS not available\r\n";
    case "AUTH": {
      const rest = trimmed.slice(4).trim();
      if (/^PLAIN\s+/i.test(rest)) {
        const initial = rest.replace(/^PLAIN\s+/i, "").trim();
        if (initial && initial !== "=") {
          console.warn(`[smtp] AUTH PLAIN accepted (dev-mode: любые креды)`);
          return "235 2.7.0 Authentication successful\r\n";
        }
        s.authStage = "plain-wait";
        return "334 \r\n";
      }
      if (/^LOGIN(\s|$)/i.test(rest)) {
        s.authStage = "login-user";
        return "334 VXNlcm5hbWU6"; // "Username:"
      }
      return "501 5.5.4 AUTH mechanism not supported (use PLAIN or LOGIN)\r\n";
    }
    case "MAIL": {
      if (!/^MAIL\s+FROM\s*:/i.test(trimmed)) return "501 5.5.4 Syntax error\r\n";
      if (s.mailFrom !== null) return "503 5.5.1 Nested MAIL command\r\n";
      const rest = trimmed.replace(/^MAIL\s+FROM\s*:\s*/i, "");
      const parsed = parsePathArgs(rest);
      if (!parsed) return "501 5.5.4 Syntax error\r\n";
      // null sender <> допустим (RFC 5321 §4.5.5) — bounces
      if (parsed.addr !== "" && !validAddress(parsed.addr)) {
        return "501 5.1.7 Bad sender address syntax\r\n";
      }
      const size = parsed.params.SIZE ? parseInt(parsed.params.SIZE, 10) : 0;
      if (Number.isFinite(size) && size > MAX_MESSAGE_SIZE) {
        return "552 5.3.4 Message size exceeds fixed maximum\r\n";
      }
      s.mailFrom = parsed.addr;
      return "250 2.1.0 OK\r\n";
    }
    case "RCPT": {
      if (!/^RCPT\s+TO\s*:/i.test(trimmed)) return "501 5.5.4 Syntax error\r\n";
      if (s.mailFrom === null) return "503 5.5.1 Need MAIL before RCPT\r\n";
      const rest = trimmed.replace(/^RCPT\s+TO\s*:\s*/i, "");
      const parsed = parsePathArgs(rest);
      if (!parsed || !validAddress(parsed.addr)) {
        return "501 5.1.3 Bad recipient address syntax\r\n";
      }
      if (s.rcptTo.length >= 100) return "452 4.5.3 Too many recipients\r\n";
      s.rcptTo.push(parsed.addr);
      return "250 2.1.5 OK\r\n";
    }
    case "DATA": {
      if (s.mailFrom === null) return "503 5.5.1 Need MAIL before DATA\r\n";
      if (s.rcptTo.length === 0) return "503 5.5.1 Need RCPT before DATA\r\n";
      s.state = "data";
      s.dataBuf = [];
      s.dataSize = 0;
      return "354 End data with <CR><LF>.<CR><LF>\r\n";
    }
    case "RSET":
      resetTransaction(s);
      s.authStage = "none";
      return "250 2.0.0 OK\r\n";
    // (RSET не сбрасывает auth/helo — только транзакцию MAIL/RCPT/DATA)
    case "NOOP":
      return "250 2.0.0 OK\r\n";
    case "VRFY":
      return "252 2.5.2 Cannot VRFY user, but will accept message and attempt delivery\r\n";
    case "HELP":
      return "214 2.0.0 See RFC 5321; supported: EHLO HELO MAIL RCPT DATA RSET NOOP QUIT VRFY AUTH\r\n";
    case "QUIT":
      s.terminated = true;
      sock.write("221 2.0.0 " + SERVER_NAME + " closing connection\r\n");
      // Bun: end() сразу после write может отбросить незаписанный буфер —
      // даём событийному циклу шанс сместить данные, потом закрываем.
      setTimeout(() => { try { sock.end(); } catch { /* ignore */ } }, 25);
      return null;
    case "":
      // Пустая строка (лишний CRLF после терминатора DATA и т.п.) — молча
      // игнорируем: реальные клиенты её не шлют, а «болтливые» не ломаем.
      return null;
    default:
      return "500 5.5.2 Command not recognized\r\n";
  }
}

/** Обработать DATA-буфер: найти терминатор «.»; сохранить письмо; ответить 250/552/451. */
async function finishData(session: Session, sock: import("bun").Socket<Session>, dataBuf: Buffer[]): Promise<string> {
  const data = Buffer.concat(dataBuf);
  if (data.length > MAX_MESSAGE_SIZE) {
    return "552 5.3.4 Message size exceeds fixed maximum\r\n";
  }
  // Dot-unstuffing (RFC 5321 §4.5.2): строки, начинавшиеся с '..', теряют точку
  const rawStr = data.toString("latin1");
  const unstuffed = rawStr.replace(/^\.\./gm, ".");
  const raw = Buffer.from(unstuffed, "latin1");

  const envelope: Envelope = {
    mailFrom: session.mailFrom || "",
    rcptTo: [...session.rcptTo],
    helo: session.heloName,
  };

  try {
    const route = await storeMessage(raw, envelope);
    receivedCount += 1;
    const parsed = parseMessage(raw);
    const to = envelope.rcptTo.join(", ");
    console.log(
      `SMTP received mail from=${envelope.mailFrom || "<>"} to=${to} subject="${parsed.subject}" ` +
      `[${route}] bytes=${raw.length} total=${receivedCount}`
    );
    resetTransaction(session);
    return "250 2.6.0 OK: queued\r\n";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[smtp] storeMessage failed:", msg);
    dbReset(); // возможно, соединение умерло — пересоздадим при следующей попытке
    resetTransaction(session);
    return "451 4.3.0 Error processing message, try again later\r\n";
  }
}

/**
 * Найти терминатор данных CRLF.CRLF (или ".CRLF" в самом начале).
 * Возвращает { data: Buffer, rest: string } либо null, если терминатора нет.
 */
function extractDataTerminator(buf: Buffer): { data: Buffer; rest: string } | null {
  const s = buf.toString("latin1");
  const m = s.match(/(^|\r\n)\.\r\n/);
  if (!m || m.index === undefined) return null;
  const dataEnd = m.index + m[1].length; // отрезаем терминатор вместе с ведущим CRLF
  return {
    data: Buffer.from(s.slice(0, dataEnd), "latin1"),
    rest: s.slice(m.index + m[0].length),
  };
}

/** Ингест байт DATA-режима: накопление, поиск терминатора, сохранение. */
function ingestData(session: Session, sock: import("bun").Socket<Session>, buf: Buffer, fromString?: string): void {
  session.dataBuf.push(buf);
  session.dataSize += buf.length;
  if (session.dataSize > HARD_BUFFER_CAP) {
    sock.write("552 5.3.4 Message size exceeds fixed maximum\r\n");
    resetTransaction(session);
    session.state = "cmd";
    session.cmdBuf = "";
    return;
  }
  const found = extractDataTerminator(Buffer.concat(session.dataBuf));
  if (!found) return; // ждём продолжения
  const { data, rest } = found;
  session.dataBuf = [];
  session.dataSize = 0;
  session.state = "cmd";
  // сериализуем: DATA-обработка (async) → затем остаток команд (pipelined QUIT и т.п.)
  session.chain = session.chain
    .then(async () => {
      const reply = await finishData(session, sock, [data]);
      sock.write(reply);
    })
    .then(() => {
      processCommandBuffer(session, sock, rest, fromString);
    })
    .catch((err) => {
      console.error("[smtp] session chain error:", err instanceof Error ? err.message : err);
    });
}

/** Обработать пачку входящих байт от клиента. */
function handleData(session: Session, sock: import("bun").Socket<Session>, chunk: Uint8Array): void {
  armTimer(session, sock);

  if (session.state === "data") {
    ingestData(session, sock, Buffer.from(chunk));
    return;
  }

  // command state
  processCommandBuffer(session, sock, Buffer.from(chunk).toString("utf8"));
}

/** Разобрать буфер команд построчно (поддержка PIPELINING, включая DATA внутри пачки). */
function processCommandBuffer(session: Session, sock: import("bun").Socket<Session>, buf: string, _fromString?: string): void {
  let rest = buf;
  while (true) {
    // DATA-команда переключила состояние — весь остаток буфера это тело письма
    if (session.state === "data") {
      if (rest) ingestData(session, sock, Buffer.from(rest, "latin1"));
      session.cmdBuf = "";
      return;
    }
    const nl = rest.indexOf("\n");
    if (nl === -1) {
      session.cmdBuf = rest; // неполная строка — ждём продолжения
      return;
    }
    const line = rest.slice(0, nl).replace(/\r$/, "");
    rest = rest.slice(nl + 1);
    const reply = handleCommand(line, session, sock);
    if (reply) sock.write(reply);
    if (session.terminated || sock.closed) {
      session.cmdBuf = "";
      return;
    }
  }
}

// ============================================================================
// TCP SMTP server (Bun.listen)
// ============================================================================

const smtpServer = Bun.listen<Session>({
  hostname: SMTP_HOSTNAME,
  port: SMTP_PORT,
  socket: {
    open(sock) {
      sock.data = {
        id: ++sessionSeq,
        helo: false,
        heloName: "",
        state: "cmd",
        terminated: false,
        authStage: "none",
        mailFrom: null,
        rcptTo: [],
        cmdBuf: "",
        dataBuf: [],
        dataSize: 0,
        chain: Promise.resolve(),
        timer: setTimeout(() => {}, 0),
      };
      armTimer(sock, sock);
      sock.write(`220 ${SERVER_NAME} ESMTP Conditera dev-mail sink (Mailpit-like) ready\r\n`);
    },
    data(sock, chunk) {
      const s = sock.data as Session;
      if (!s) return;
      handleData(s, sock, chunk);
    },
    close(sock) {
      const s = sock.data as Session | undefined;
      if (s) clearTimeout(s.timer);
    },
    error(sock, err) {
      console.error("[smtp] socket error:", err.message);
      const s = sock.data as Session | undefined;
      if (s) clearTimeout(s.timer);
      try { sock.end(); } catch { /* ignore */ }
    },
  },
});

// ============================================================================
// Health server (Bun.serve)
// ============================================================================

const healthServer = Bun.serve({
  port: HEALTH_PORT,
  hostname: SMTP_HOSTNAME,
  fetch(): Response {
    return Response.json({
      status: "ok",
      received: receivedCount,
      service: SERVER_NAME,
      smtp_port: SMTP_PORT,
      uptime_sec: Math.round(process.uptime()),
    });
  },
});

// ============================================================================
// Startup log + graceful shutdown
// ============================================================================

console.log(`SMTP listening on :${SMTP_PORT} (host ${SMTP_HOSTNAME}, sink domain @${LOCAL_DOMAIN})`);
console.log(`Health endpoint on :${HEALTH_PORT}/ -> {"status":"ok","received":N}`);
console.log(`DB: email_messages via DATABASE_URL (${process.env.DATABASE_URL ? "set" : "MISSING"})`);

function shutdown(signal: string): void {
  console.log(`[smtp] ${signal} — останавливаюсь...`);
  try { smtpServer.stop(true); } catch { /* ignore */ }
  try { healthServer.stop(true); } catch { /* ignore */ }
  dbReset();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
