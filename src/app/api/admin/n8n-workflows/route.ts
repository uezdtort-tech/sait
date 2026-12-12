/**
 * GET /api/admin/n8n-workflows — реальные данные по n8n-воркфлоу.
 *
 * Два режима (и то и другое — из каталога /n8n-workflows репозитория):
 *  1. ?file=<name>.json — скачать НАСТОЯЩИЙ JSON воркфлоу для импорта в n8n
 *     (историческое поведение, используется кнопкой «Скачать JSON»).
 *  2. Без параметра — { workflows: <имена файлов>, catalog: [...] }, где catalog —
 *     ВСЕ воркфлоу каталога (29 шт.) с полями {id, name, active, triggerType,
 *     webhookPath, file}, распарсенными из фактических JSON-файлов. Это данные
 *     для вкладки «Автоматизация (n8n)» админ-панели: раньше UI показывал 3
 *     хардкод-воркфлоу и моковый «Recent runs» (MOCK_RECENT_RUNS) — теперь
 *     список берётся из этого endpoint'а, а запуски — из
 *     /api/admin/n8n-workflows/runs (audit_log).
 *
 * Auth: ADMIN / SUPER_ADMIN (requireAnyRole).
 * Безопасность: имя файла валидируется по белому списку фактического
 * содержимого каталога (без path traversal — только имя, без разделителей).
 */
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getUserFromRequest } from "@/lib/auth";
import { requireAnyRole } from "@/lib/role-guards";

export const runtime = "nodejs";

const WORKFLOWS_DIR = path.join(process.cwd(), "n8n-workflows");

/** Резюме одного воркфлоу каталога — для вкладки автоматизаций. */
export interface N8nWorkflowSummary {
  /** n8n id из JSON (uuid или slug); fallback — имя файла без расширения. */
  id: string;
  name: string;
  active: boolean;
  /** type первого триггер-узла (scheduleTrigger / webhook / …) или null. */
  triggerType: string | null;
  /** path первого webhook-узла (например conditera-order.created) или null. */
  webhookPath: string | null;
  /** Имя файла в каталоге — для скачивания через ?file=. */
  file: string;
}

function listWorkflowFiles(): string[] {
  try {
    return fs
      .readdirSync(WORKFLOWS_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort();
  } catch {
    return [];
  }
}

/**
 * Разобрать JSON воркфлоу в резюме. Ошибка парсинга одного файла не валит
 * весь каталог — файл помечается как неактивный с id по имени файла.
 */
function parseWorkflowSummary(file: string): N8nWorkflowSummary {
  const fallbackId = file.replace(/\.json$/i, "");
  try {
    const raw = fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8");
    const doc = JSON.parse(raw) as {
      id?: string;
      name?: string;
      active?: boolean;
      nodes?: Array<{ type?: string; parameters?: { path?: string } }>;
    };
    const nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
    const triggerNode = nodes.find((n) =>
      typeof n?.type === "string" && n.type.toLowerCase().includes("trigger")
    );
    const webhookNode = nodes.find(
      (n) =>
        typeof n?.type === "string" &&
        n.type.toLowerCase().includes("webhook") &&
        typeof n?.parameters?.path === "string" &&
        n.parameters.path.length > 0
    );
    return {
      id: typeof doc.id === "string" && doc.id ? doc.id : fallbackId,
      name: typeof doc.name === "string" && doc.name ? doc.name : fallbackId,
      active: doc.active === true,
      triggerType: triggerNode?.type ?? webhookNode?.type ?? null,
      webhookPath: webhookNode?.parameters?.path ?? null,
      file,
    };
  } catch {
    // Битый JSON не должен скрывать сам факт существования воркфлоу
    return {
      id: fallbackId,
      name: fallbackId,
      active: false,
      triggerType: null,
      webhookPath: null,
      file,
    };
  }
}

function buildCatalog(): N8nWorkflowSummary[] {
  return listWorkflowFiles().map(parseWorkflowSummary);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Не авторизован" }, { status: 401 });
  }
  const guard = await requireAnyRole(user.id, ["ADMIN", "SUPER_ADMIN"]);
  if (guard) {
    return new NextResponse(guard.body, {
      status: guard.status,
      headers: guard.headers,
    });
  }

  const file = request.nextUrl.searchParams.get("file");

  // Без параметра — список файлов + резюме всех воркфлоу каталога.
  // Поле workflows (имена файлов) сохранено для обратной совместимости.
  if (!file) {
    return NextResponse.json(
      { workflows: listWorkflowFiles(), catalog: buildCatalog() },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // Валидация имени: без разделителей пути, только белый список каталога
  if (
    file.includes("/") ||
    file.includes("\\") ||
    file.includes("..") ||
    !file.endsWith(".json")
  ) {
    return NextResponse.json({ error: "Недопустимое имя файла" }, { status: 400 });
  }

  if (!listWorkflowFiles().includes(file)) {
    return NextResponse.json({ error: "Файл не найден" }, { status: 404 });
  }

  try {
    const raw = fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8");
    JSON.parse(raw); // гарантируем валидный JSON
    return new NextResponse(raw, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e: unknown) {
    console.error("[admin/n8n-workflows] read failed:", (e as Error)?.message);
    return NextResponse.json({ error: "Ошибка чтения файла" }, { status: 500 });
  }
}
