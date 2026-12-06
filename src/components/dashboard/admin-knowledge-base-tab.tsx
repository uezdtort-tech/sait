"use client";

/**
 * AdminKnowledgeBaseTab — CRUD базы знаний (RAG-источник чата и Telegram-бота).
 *
 * Данные: GET /api/admin/knowledge-base (ADMIN | SUPER_ADMIN) — все записи,
 * включая неактивные. Мутации: POST (создать), PATCH /[id] (правка текста/
 * категории/приоритета/активности), DELETE /[id]. Каждая мутация на сервере
 * сбрасывает RAG-кэш (invalidateKbCache) — боты сразу видят изменения.
 *
 * Зачем (миграция 0096): записи knowledge_base подставляются в системный
 * промпт «Уездного помощника» (чат /api/chat/ai-reply и Telegram-бот) как
 * источник истины. Админ редактирует статьи — боты отвечают по актуальным
 * правилам платформы без пересборки кода.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { csrfFetch } from "@/lib/api-client";
import { EmptyState } from "@/components/dashboard/_shared";

// snake_case/кавычки колонок — как отдаёт knowledge_base (миграция 0096)
interface KbRow {
  id: string;
  title: string;
  category: string;
  content: string;
  keywords: string;
  tags: string[];
  priority: number;
  isActive: boolean;
  source: string;
  createdAt: string;
  updatedAt: string;
}

const CATEGORIES = [
  { value: "faq", label: "FAQ" },
  { value: "policy", label: "Правила" },
  { value: "howto", label: "Инструкция" },
  { value: "platform", label: "Платформа" },
  { value: "care", label: "Уход" },
] as const;

function categoryLabel(cat: string): string {
  return CATEGORIES.find((c) => c.value === cat)?.label ?? cat;
}

interface FormState {
  title: string;
  category: string;
  keywords: string;
  tags: string;
  priority: string;
  content: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  category: "faq",
  keywords: "",
  tags: "",
  priority: "5",
  content: "",
};

export function AdminKnowledgeBaseTab() {
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin-knowledge-base"],
    queryFn: async (): Promise<KbRow[]> => {
      const res = await csrfFetch("/api/admin/knowledge-base");
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const json = (await res.json()) as { entries?: KbRow[] };
      return json.entries ?? [];
    },
  });

  const entries = data ?? [];
  const activeCount = entries.filter((e) => e.isActive).length;

  async function createEntry(): Promise<void> {
    if (form.title.trim().length < 3) {
      toast.error("Заголовок — минимум 3 символа");
      return;
    }
    if (form.content.trim().length < 10) {
      toast.error("Текст статьи — минимум 10 символов");
      return;
    }
    setCreating(true);
    try {
      const res = await csrfFetch("/api/admin/knowledge-base", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          content: form.content.trim(),
          category: form.category,
          keywords: form.keywords.trim(),
          tags: form.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          priority: Number(form.priority) || 0,
          isActive: true,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      toast.success("Статья добавлена — боты увидят её сразу (кэш сброшен)");
      setForm(EMPTY_FORM);
      setShowForm(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-knowledge-base"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось создать запись");
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(entry: KbRow): Promise<void> {
    setBusyId(entry.id);
    try {
      const res = await csrfFetch(`/api/admin/knowledge-base/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !entry.isActive }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      toast.success(entry.isActive ? "Статья отключена из RAG" : "Статья снова в RAG");
      void queryClient.invalidateQueries({ queryKey: ["admin-knowledge-base"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось обновить запись");
    } finally {
      setBusyId(null);
    }
  }

  async function removeEntry(entry: KbRow): Promise<void> {
    if (!window.confirm(`Удалить статью «${entry.title}»? Действие необратимо.`)) return;
    setBusyId(entry.id);
    try {
      const res = await csrfFetch(`/api/admin/knowledge-base/${entry.id}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      toast.success("Статья удалена");
      void queryClient.invalidateQueries({ queryKey: ["admin-knowledge-base"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось удалить запись");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" />
              База знаний (RAG)
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              Источник истины для AI-помощника в чате и Telegram-боте. Всего{" "}
              {entries.length}, активно {activeCount}.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="Обновить список"
            >
              <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            </Button>
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus className="h-4 w-4" />
              {showForm ? "Скрыть форму" : "Добавить статью"}
            </Button>
          </div>
        </div>

        {showForm && (
          <div className="space-y-3 rounded-lg border p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="kb-title">Заголовок (уникальный, 3..120)</Label>
                <Input
                  id="kb-title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Например: Возврат средств при отмене заказа"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Категория</Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm({ ...form, category: v })}
                >
                  <SelectTrigger aria-label="Категория статьи">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kb-priority">Приоритет (0..10)</Label>
                <Input
                  id="kb-priority"
                  type="number"
                  min={0}
                  max={10}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kb-keywords">Ключевые слова через запятую</Label>
                <Input
                  id="kb-keywords"
                  value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                  placeholder="возврат, отмена, деньги"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kb-tags">Теги через запятую (до 10)</Label>
                <Input
                  id="kb-tags"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  placeholder="оплата, заказы"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="kb-content">Текст статьи (10..5000)</Label>
                <Textarea
                  id="kb-content"
                  value={form.content}
                  onChange={(e) => setForm({ ...form, content: e.target.value })}
                  rows={5}
                  maxLength={5000}
                  placeholder="Ответ, который бот подставит в контекст LLM и может цитировать дословно..."
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setForm(EMPTY_FORM);
                  setShowForm(false);
                }}
              >
                Отмена
              </Button>
              <Button size="sm" onClick={() => void createEntry()} disabled={creating}>
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Создать
              </Button>
            </div>
          </div>
        )}
      </Card>

      {isLoading ? (
        <Card className="p-8 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </Card>
      ) : isError ? (
        <Card className="p-6">
          <p className="text-sm text-destructive">
            Не удалось загрузить базу знаний:{" "}
            {error instanceof Error ? error.message : "ошибка"}
          </p>
        </Card>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="База знаний пуста"
          text="Добавьте первую статью — она станет источником ответов AI-помощника."
        />
      ) : (
        <div className="space-y-3 max-h-[36rem] overflow-y-auto pr-1">
          {entries.map((entry) => (
            <Card key={entry.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium break-words">{entry.title}</span>
                    <Badge variant="secondary">{categoryLabel(entry.category)}</Badge>
                    <Badge variant="outline">приоритет {entry.priority}</Badge>
                    {entry.isActive ? (
                      <Badge className="bg-emerald-600 text-white">в RAG</Badge>
                    ) : (
                      <Badge variant="destructive">отключена</Badge>
                    )}
                    {entry.source !== "seed" && (
                      <Badge variant="outline">{entry.source}</Badge>
                    )}
                  </div>
                  {entry.keywords && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Ключевые слова: {entry.keywords}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggleActive(entry)}
                    disabled={busyId === entry.id}
                    aria-label={entry.isActive ? "Отключить статью" : "Включить статью"}
                  >
                    {busyId === entry.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Power className="h-4 w-4" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeEntry(entry)}
                    disabled={busyId === entry.id}
                    className="text-destructive hover:text-destructive"
                    aria-label="Удалить статью"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <p className="text-sm text-muted-foreground whitespace-pre-line line-clamp-4">
                {entry.content}
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
