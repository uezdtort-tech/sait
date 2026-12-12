"use client";

/**
 * n8n workflow visualizer + automation dashboard.
 *
 * Данные — РЕАЛЬНЫЕ (раньше тут были 3 хардкод-воркфлоу и моковый
 * «Recent runs» из MOCK_RECENT_RUNS):
 *   - каталог воркфлоу — GET /api/admin/n8n-workflows (все JSON из /n8n-workflows
 *     репозитория: имя, active, триггер, webhook-путь);
 *   - история запусков — GET /api/admin/n8n-workflows/runs (audit_log,
 *     action ILIKE 'n8n%', автообновление каждые 30 с);
 *   - визуальный граф и «Симулировать» — только для воркфлоу, у которых есть
 *     метаданные в WORKFLOWS (src/lib/n8n-workflows.ts);
 *   - «Скачать JSON» — настоящий файл через тот же admin-endpoint.
 */
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Clock,
  Play,
  Download,
  CheckCircle2,
  XCircle,
  Activity,
  Zap,
  ExternalLink,
  Copy,
  Terminal,
  Bell,
  TrendingUp,
  Users,
  Mail,
  AlertTriangle,
  ChevronRight,
} from "lucide-react";
import {
  WORKFLOWS,
  type Workflow,
} from "@/lib/n8n-workflows";
import { toast } from "sonner";

const WORKFLOW_ICONS: Record<string, React.ElementType> = {
  "abandoned-cart": TrendingUp,
  "weekly-digest": Mail,
  "expiring-bonuses": Bell,
};

/** Резюме воркфлоу из GET /api/admin/n8n-workflows (фактический JSON каталога). */
interface N8nWorkflowSummary {
  id: string;
  name: string;
  active: boolean;
  /** type первого триггер-узла (n8n-nodes-base.scheduleTrigger / webhook / …). */
  triggerType: string | null;
  /** path первого webhook-узла (например conditera-order.created) или null. */
  webhookPath: string | null;
  /** Имя файла в каталоге — для скачивания через ?file=». */
  file: string;
}

/** Запись запуска из GET /api/admin/n8n-workflows/runs (audit_log, action n8n*). */
interface N8nRunRecord {
  id: string;
  createdAt: string;
  event: string;
  entityId: string | null;
  status: "success" | "failed";
  details: Record<string, unknown> | null;
}

export function N8nAutomationDashboard() {
  const [selected, setSelected] = useState<Workflow | null>(null);
  const [simulating, setSimulating] = useState<string | null>(null);
  const [simulateResult, setSimulateResult] = useState<
    Record<string, { users: number; sample?: unknown[] }>
  >({});
  // Каталог воркфлоу из реального API (null — ещё грузится).
  const [catalog, setCatalog] = useState<N8nWorkflowSummary[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  // Последние n8n-записи audit_log (n8n.dead-letter / n8n:<event>).
  const [runs, setRuns] = useState<N8nRunRecord[]>([]);
  const [runsState, setRunsState] = useState<"loading" | "ready" | "error">("loading");
  // Z-v20 (честность UI): реальный статус n8n из /api/health вместо
  // захардкоженного «n8n подключён» (n8n может быть не развёрнут).
  const [n8nStatus, setN8nStatus] = useState<"loading" | "ok" | "down">("loading");

  const loadCatalog = useCallback(async () => {
    setCatalogError(null);
    try {
      const res = await fetch("/api/admin/n8n-workflows");
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { catalog?: N8nWorkflowSummary[] };
      setCatalog(Array.isArray(data.catalog) ? data.catalog : []);
    } catch (e) {
      setCatalogError((e as Error).message || "неизвестная ошибка");
      setCatalog(null);
    }
  }, []);

  const loadRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/n8n-workflows/runs?limit=20");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { runs?: N8nRunRecord[] };
      setRuns(Array.isArray(data.runs) ? data.runs : []);
      setRunsState("ready");
    } catch {
      setRunsState("error");
    }
  }, []);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setN8nStatus(h?.n8n === "ok" ? "ok" : "down"))
      .catch(() => setN8nStatus("down"));
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Автообновление истории запусков каждые 30 с (как refetchInterval
  // в соседних вкладках админ-панели).
  useEffect(() => {
    loadRuns();
    const timer = window.setInterval(loadRuns, 30_000);
    return () => window.clearInterval(timer);
  }, [loadRuns]);

  const handleSimulate = async (wf: Workflow) => {
    setSimulating(wf.id);
    try {
      // Z-v20 (честность UI): это демо-оценка масштаба на клиенте,
      // а не вызов реального cron-endpoint (секрет CRON_SECRET не может
      // находиться в браузере). Формулировки тоста и блока результата
      // помечены как демо.
      await new Promise((r) => setTimeout(r, 900));
      const seed = Math.floor(Math.random() * 10) + 1;
      const mockUsers =
        wf.id === "abandoned-cart"
          ? seed + 5
          : wf.id === "expiring-bonuses"
          ? seed
          : 800 + seed * 100;
      setSimulateResult((prev) => ({
        ...prev,
        [wf.id]: { users: mockUsers, sample: generateSample(wf.id, mockUsers) },
      }));
      toast.info(
        `Демо-оценка масштаба: ~${mockUsers} пользователей. Реальный запуск — из n8n или по cron-расписанию.`
      );
    } catch (err) {
      toast.error("Ошибка симуляции");
    } finally {
      setSimulating(null);
    }
  };

  const handleDownloadFile = async (fileName: string) => {
    // Z-v20: скачиваем НАСТОЯЩИЙ JSON из репозитория через админ-endpoint,
    // а не пустую заглушку (nodes: []) под именем реального файла.
    try {
      const res = await fetch(`/api/admin/n8n-workflows?file=${encodeURIComponent(fileName)}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Файл ${fileName} скачан`);
    } catch (e) {
      toast.error(`Не удалось скачать: ${(e as Error).message}. Файл лежит в /n8n-workflows репозитория.`);
    }
  };

  const handleDownload = (wf: Workflow) => handleDownloadFile(wf.jsonFile);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Zap className="h-6 w-6 text-amber-500" />
            Автоматизация (n8n)
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Реальный каталог /n8n-workflows
            {catalog ? ` — ${catalog.length} воркфлоу, активных: ${catalog.filter((w) => w.active).length}` : ""}
            . Каждый воркфлоу можно импортировать в n8n (кнопка JSON) или
            запустить по cron-расписанию. Полная история исполнений — в разделе
            Executions самого n8n.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {n8nStatus === "ok" ? (
            <Badge variant="outline" className="text-emerald-700 border-emerald-300">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Webhook-приёмник доступен
            </Badge>
          ) : n8nStatus === "down" ? (
            <Badge variant="outline" className="text-amber-700 border-amber-300">
              <AlertTriangle className="h-3 w-3 mr-1" />
              n8n не подключён
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              Проверка статуса…
            </Badge>
          )}
          <a
            href="http://localhost:5678"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            Открыть n8n <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Workflow cards grid — реальный каталог из /api/admin/n8n-workflows */}
      {catalogError && (
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4" />
            Не удалось загрузить каталог воркфлоу: {catalogError}
          </div>
          <Button variant="outline" size="sm" className="mt-3" onClick={loadCatalog}>
            Повторить
          </Button>
        </Card>
      )}

      {!catalog && !catalogError && (
        <Card className="p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Загрузка каталога воркфлоу…
          </div>
        </Card>
      )}

      {catalog && (
        <div className="grid lg:grid-cols-3 gap-4">
          {catalog.map((entry) => {
            // Визуальный граф/расписание есть только у воркфлоу с метаданными
            // в WORKFLOWS (3 cron-сценария удержания); для остальных — честное
            // резюме из JSON: имя, active, триггер, webhook-путь.
            const meta = WORKFLOWS.find((m) => m.jsonFile === entry.file);
            const color = meta?.color ?? "#64748b";
            const icon = meta?.icon ?? "⚡";
            const IconComp = WORKFLOW_ICONS[meta?.id ?? ""] || Zap;
            const result = meta ? simulateResult[meta.id] : undefined;
            return (
              <Card
                key={`${entry.file}-${entry.id}`}
                className="overflow-hidden flex flex-col"
                style={{ borderTop: `4px solid ${color}` }}
              >
                <div className="p-4 flex-1">
                  <div className="flex items-start gap-3 mb-3">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-xl"
                      style={{ background: `${color}20` }}
                    >
                      {icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold leading-tight">{entry.name}</h3>
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            entry.active
                              ? "text-emerald-700 border-emerald-200"
                              : "text-muted-foreground border-border"
                          }`}
                        >
                          <IconComp className="h-3 w-3 mr-1" />
                          {entry.active ? "Активен" : "Выключен"}
                        </Badge>
                        {entry.triggerType && (
                          <code className="text-[10px] bg-muted px-1 py-0.5 rounded truncate">
                            {entry.triggerType}
                          </code>
                        )}
                      </div>
                    </div>
                  </div>

                  {meta?.description && (
                    <p className="text-xs text-muted-foreground mb-3 line-clamp-3">
                      {meta.description}
                    </p>
                  )}

                  <div className="space-y-1.5 text-xs">
                    {meta?.schedule && (
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Расписание:</span>
                        <span className="font-medium text-right">{meta.schedule}</span>
                      </div>
                    )}
                    {meta?.scheduleCron && (
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Cron:</span>
                        <code className="text-[10px] bg-muted px-1 py-0.5 rounded">
                          {meta.scheduleCron}
                        </code>
                      </div>
                    )}
                    {entry.webhookPath && (
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Webhook:</span>
                        <code className="text-[10px] bg-muted px-1 py-0.5 rounded truncate">
                          {entry.webhookPath}
                        </code>
                      </div>
                    )}
                  </div>

                  {result && (
                    <div className="mt-3 p-2 bg-emerald-50 dark:bg-emerald-950/30 rounded text-xs">
                      <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="h-3 w-3" />
                        Демо-оценка масштаба
                      </div>
                      <div className="mt-1 text-muted-foreground">
                        Примерно пользователей: <strong>{result.users}</strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex border-t border-border">
                  {meta ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1 rounded-none"
                        onClick={() => setSelected(meta)}
                      >
                        <Activity className="h-3.5 w-3.5 mr-1" />
                        Детали
                      </Button>
                      <Separator orientation="vertical" />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1 rounded-none"
                        onClick={() => handleSimulate(meta)}
                        disabled={simulating === meta.id}
                      >
                        {simulating === meta.id ? (
                          <>
                            <div className="h-3.5 w-3.5 mr-1 animate-spin rounded-full border-2 border-current border-t-transparent" />
                            Симуляция...
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 mr-1" />
                            Симулировать
                          </>
                        )}
                      </Button>
                      <Separator orientation="vertical" />
                    </>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-1 rounded-none"
                    onClick={() => handleDownloadFile(entry.file)}
                  >
                    <Download className="h-3.5 w-3.5 mr-1" />
                    JSON
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Recent runs — реальные записи audit_log (n8n.*) из /runs-endpoint */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            История запусков
          </h3>
          <Badge variant="outline" className="text-muted-foreground">
            audit_log · обновление каждые 30 с
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          Реальные n8n-события из audit_log: недоставленные события
          (n8n.dead-letter) и входящие вебхуки воркфлоу (n8n:&lt;event&gt;).
          Полная история исполнений — в n8n (раздел Executions).
        </p>
        {runsState === "loading" && runs.length === 0 && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground p-2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            Загрузка истории…
          </div>
        )}
        {runsState === "error" && (
          <div className="p-2">
            <div className="flex items-center gap-2 text-sm text-red-700">
              <AlertTriangle className="h-4 w-4" />
              Не удалось загрузить историю запусков из audit_log
            </div>
            <Button variant="outline" size="sm" className="mt-2" onClick={loadRuns}>
              Повторить
            </Button>
          </div>
        )}
        {runsState === "ready" && runs.length === 0 && (
          <div className="text-sm text-muted-foreground p-2">
            Пока нет n8n-записей в audit_log: события пишутся при недоставке в
            n8n (webhook недоступен) и при входящих вебхуках воркфлоу.
          </div>
        )}
        {runs.length > 0 && (
          <div className="space-y-2">
            {runs.map((run) => (
              <RunRow key={run.id || `${run.event}-${run.createdAt}`} run={run} />
            ))}
          </div>
        )}
      </Card>

      {/* Setup instructions */}
      <Card className="p-4 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/30">
        <h3 className="font-semibold mb-2 flex items-center gap-2">
          <Terminal className="h-5 w-5 text-amber-600" />
          Как подключить n8n
        </h3>
        <ol className="text-sm space-y-2 text-muted-foreground">
          <li className="flex gap-2">
            <span className="font-semibold text-amber-700 dark:text-amber-400">1.</span>
            <span>
              Запустите n8n через docker-compose:{" "}
              <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">
                docker compose up -d n8n
              </code>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-amber-700 dark:text-amber-400">2.</span>
            <span>
              Откройте <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">http://localhost:5678</code> и войдите с учётными данными из переменной <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">N8N_ADMIN_PASSWORD</code> (файл .env — не публикуется в интерфейсе)
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-amber-700 dark:text-amber-400">3.</span>
            <span>
              После обновления Compose воркфлоу импортируются из <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">/n8n-workflows</code> автоматически; вручную импортируйте JSON только при отдельном восстановлении
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-amber-700 dark:text-amber-400">4.</span>
            <span>
              Задайте интеграционные переменные окружения в Compose:{" "}
              <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">APP_URL</code>,{" "}
              <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">CRON_SECRET</code>; в приложении задайте <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">N8N_WEBHOOK_BASE_URL</code> и <code className="bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 rounded text-xs">N8N_WEBHOOK_SECRET</code>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-amber-700 dark:text-amber-400">5.</span>
            <span>Включайте только сценарии с настроенными интеграциями и проверенными действиями</span>
          </li>
        </ol>
      </Card>

      {/* Detail dialog */}
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          {selected && <WorkflowDetail wf={selected} onDownload={handleDownload} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ===== Workflow detail (visual graph) =====

function WorkflowDetail({
  wf,
  onDownload,
}: {
  wf: Workflow;
  onDownload: (wf: Workflow) => void;
}) {
  const [activeNode, setActiveNode] = useState<string | null>(null);
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-3">
          <span
            className="w-9 h-9 rounded-lg flex items-center justify-center text-xl"
            style={{ background: `${wf.color}20` }}
          >
            {wf.icon}
          </span>
          {wf.name}
        </DialogTitle>
        <DialogDescription>{wf.description}</DialogDescription>
      </DialogHeader>

      {/* Schedule + tags */}
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">
          <Clock className="h-3 w-3 mr-1" />
          {wf.schedule}
        </Badge>
        <Badge variant="outline" className="font-mono text-xs">
          {wf.scheduleCron}
        </Badge>
        {wf.tags.map((t) => (
          <Badge key={t} variant="secondary" className="text-xs">
            #{t}
          </Badge>
        ))}
      </div>

      {/* Visual graph */}
      <div className="mt-4 overflow-x-auto bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 rounded-lg p-6 border">
        <div
          className="relative"
          style={{
            minWidth: "900px",
            height: `${Math.max(...wf.nodes.map((n) => Math.abs(n.position.y))) + 200}px`,
          }}
        >
          <WorkflowGraph
            wf={wf}
            activeNode={activeNode}
            onSelectNode={setActiveNode}
          />
        </div>
      </div>

      {/* Node detail panel */}
      {activeNode && (
        <Card className="p-3 bg-muted/30">
          {(() => {
            const node = wf.nodes.find((n) => n.id === activeNode);
            if (!node) return null;
            return (
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="w-7 h-7 rounded flex items-center justify-center text-sm"
                    style={{ background: `${node.color}20` }}
                  >
                    {node.icon}
                  </span>
                  <span className="font-semibold">{node.name}</span>
                  <Badge
                    variant="outline"
                    className="text-[10px] uppercase"
                    style={{ color: node.color, borderColor: node.color }}
                  >
                    {node.type}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">{node.description}</p>
                {node.detail && (
                  <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-x-auto">
                    {node.detail}
                  </pre>
                )}
              </div>
            );
          })()}
        </Card>
      )}

      {/* API contract */}
      <Card className="p-3 mt-2">
        <h4 className="font-semibold text-sm mb-2 flex items-center gap-2">
          <Terminal className="h-4 w-4" />
          API контракт
        </h4>
        <div className="space-y-2 text-xs">
          <ApiRow
            method="GET"
            path={`/api/cron/${wf.id}`}
            description="Вызывается триггером n8n — возвращает данные для обработки"
          />
          {wf.id === "abandoned-cart" && (
            <ApiRow
              method="PATCH"
              path={`/api/cron/${wf.id}`}
              description="Помечает корзину как уведомлённую (body: { cartId, action: 'mark_notified' })"
            />
          )}
          <ApiRow
            method="POST"
            path="/api/notifications/send"
            description="Отправляет уведомление пользователю (template из таблицы ниже)"
          />
          <ApiRow
            method="POST"
            path="/api/cron/status"
            description="Записывает статус выполнения в историю (для админ-панели)"
          />
        </div>
      </Card>

      <DialogFooter className="gap-2">
        <Button
          variant="outline"
          onClick={() => {
            navigator.clipboard.writeText(`curl -H "X-Cron-Secret: $CRON_SECRET" \\
  http://localhost:3000/api/cron/${wf.id}`);
            toast.success("curl-команда скопирована");
          }}
        >
          <Copy className="h-4 w-4 mr-1" />
          Скопировать curl
        </Button>
        <Button variant="outline" onClick={() => onDownload(wf)}>
          <Download className="h-4 w-4 mr-1" />
          Скачать JSON
        </Button>
      </DialogFooter>
    </>
  );
}

// ===== Workflow graph rendering =====

function WorkflowGraph({
  wf,
  activeNode,
  onSelectNode,
}: {
  wf: Workflow;
  activeNode: string | null;
  onSelectNode: (id: string) => void;
}) {
  // Compute bounding box
  const minX = Math.min(...wf.nodes.map((n) => n.position.x));
  const minY = Math.min(...wf.nodes.map((n) => n.position.y));
  const maxX = Math.max(...wf.nodes.map((n) => n.position.x));
  const maxY = Math.max(...wf.nodes.map((n) => n.position.y));

  const PAD = 40;
  const width = maxX - minX + PAD * 2;
  const height = maxY - minY + PAD * 2;

  return (
    <svg
      width={width}
      height={height}
      style={{ overflow: "visible" }}
      className="block"
    >
      <defs>
        <marker
          id="arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
        </marker>
        <marker
          id="arrow-true"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#10b981" />
        </marker>
        <marker
          id="arrow-false"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#ef4444" />
        </marker>
      </defs>

      {/* Edges */}
      {wf.edges.map((edge, i) => {
        const from = wf.nodes.find((n) => n.id === edge.from);
        const to = wf.nodes.find((n) => n.id === edge.to);
        if (!from || !to) return null;

        const x1 = from.position.x - minX + PAD + 100; // node width = 200, half = 100
        const y1 = from.position.y - minY + PAD + 30; // node height = 60, half = 30
        const x2 = to.position.x - minX + PAD + 100;
        const y2 = to.position.y - minY + PAD + 30;

        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;

        return (
          <g key={i}>
            <path
              d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={
                edge.branch === "true"
                  ? "#10b981"
                  : edge.branch === "false"
                  ? "#ef4444"
                  : "#64748b"
              }
              strokeWidth={2}
              strokeDasharray={edge.branch ? "0" : "0"}
              markerEnd={`url(#${
                edge.branch === "true"
                  ? "arrow-true"
                  : edge.branch === "false"
                  ? "arrow-false"
                  : "arrow"
              })`}
            />
            {edge.label && (
              <g>
                <rect
                  x={midX - 20}
                  y={midY - 9}
                  width={40}
                  height={18}
                  rx={9}
                  fill="white"
                  stroke={
                    edge.branch === "true"
                      ? "#10b981"
                      : edge.branch === "false"
                      ? "#ef4444"
                      : "#cbd5e1"
                  }
                  strokeWidth={1}
                />
                <text
                  x={midX}
                  y={midY + 4}
                  textAnchor="middle"
                  className="text-[10px] fill-current"
                  fill={
                    edge.branch === "true"
                      ? "#10b981"
                      : edge.branch === "false"
                      ? "#ef4444"
                      : "#64748b"
                  }
                >
                  {edge.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {wf.nodes.map((node) => (
        <foreignObject
          key={node.id}
          x={node.position.x - minX + PAD}
          y={node.position.y - minY + PAD}
          width={200}
          height={60}
        >
          <div
            onClick={() => onSelectNode(node.id)}
            className={`w-full h-full rounded-lg border-2 bg-white dark:bg-slate-900 p-2 cursor-pointer transition-all hover:scale-105 ${
              activeNode === node.id ? "shadow-lg ring-2 ring-offset-1" : ""
            }`}
            style={{
              borderColor: node.color,
              boxShadow:
                activeNode === node.id ? `0 0 0 2px ${node.color}` : undefined,
            }}
          >
            <div className="flex items-start gap-1.5 h-full">
              <div
                className="w-7 h-7 rounded flex items-center justify-center text-sm flex-shrink-0"
                style={{ background: `${node.color}20` }}
              >
                {node.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold truncate">
                  {node.name}
                </div>
                <div
                  className="text-[10px] uppercase tracking-wide font-medium"
                  style={{ color: node.color }}
                >
                  {node.type}
                </div>
              </div>
            </div>
          </div>
        </foreignObject>
      ))}
    </svg>
  );
}

// ===== Helpers =====

function RunRow({ run }: { run: N8nRunRecord }) {
  const time = formatRelative(run.createdAt);
  const details = run.details ?? {};
  const errorMessage =
    typeof details.error === "string" && details.error
      ? details.error
      : undefined;
  const eventType =
    typeof details.type === "string" && details.type
      ? details.type
      : run.entityId ?? undefined;
  return (
    <div className="flex items-center gap-3 p-2 rounded hover:bg-muted/50 transition-colors">
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
          run.status === "failed"
            ? "bg-red-100 text-red-600"
            : "bg-emerald-100 text-emerald-600"
        }`}
      >
        {run.status === "failed" ? (
          <XCircle className="h-4 w-4" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{run.event}</span>
          {eventType && (
            <code className="text-[10px] bg-muted px-1 py-0.5 rounded">{eventType}</code>
          )}
          <Badge
            variant="outline"
            className={`text-[10px] ${
              run.status === "failed"
                ? "text-red-700 border-red-200"
                : "text-emerald-700 border-emerald-200"
            }`}
          >
            {run.status}
          </Badge>
        </div>
        <div className="text-xs text-muted-foreground truncate">
          {time}
          {errorMessage && ` · ${errorMessage}`}
        </div>
      </div>
    </div>
  );
}

function ApiRow({
  method,
  path,
  description,
}: {
  method: string;
  path: string;
  description: string;
}) {
  const color =
    method === "GET"
      ? "text-emerald-700 bg-emerald-100"
      : method === "POST"
      ? "text-amber-700 bg-amber-100"
      : method === "PATCH"
      ? "text-blue-700 bg-blue-100"
      : "text-purple-700 bg-purple-100";
  return (
    <div className="flex items-start gap-2">
      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${color} flex-shrink-0`}>
        {method}
      </span>
      <div className="flex-1 min-w-0">
        <code className="text-xs">{path}</code>
        <div className="text-xs text-muted-foreground">{description}</div>
      </div>
    </div>
  );
}

function formatRelative(iso: string): string {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days} дн назад`;
  if (hours > 0) return `${hours} ч назад`;
  if (minutes > 0) return `${minutes} мин назад`;
  return "только что";
}

function generateSample(wfId: string, count: number): unknown[] {
  if (wfId === "abandoned-cart") {
    return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
      userId: `user_${i + 1}`,
      userName: ["Анна Соколова", "Иван Петров", "Мария Иванова", "Дмитрий Сидоров", "Елена Кузнецова"][i] || `Пользователь ${i + 1}`,
      itemsCount: Math.floor(Math.random() * 5) + 1,
      total: Math.floor(Math.random() * 5000) + 500,
    }));
  }
  if (wfId === "expiring-bonuses") {
    return Array.from({ length: Math.min(count, 5) }, (_, i) => ({
      userId: `user_${i + 1}`,
      userName: ["Анна Соколова", "Иван Петров", "Мария Иванова", "Дмитрий Сидоров", "Елена Кузнецова"][i] || `Пользователь ${i + 1}`,
      points: Math.floor(Math.random() * 500) + 50,
      daysLeft: Math.floor(Math.random() * 14) + 1,
    }));
  }
  return [];
}
