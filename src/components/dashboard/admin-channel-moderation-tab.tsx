"use client";

/**
 * AdminChannelModerationTab — очередь согласования публикаций канала (2026-12).
 *
 * Данные: GET /api/channel/posts?status=...&limit=50 (ADMIN | SUPER_ADMIN).
 * Действия: POST /api/channel/posts/[id]/moderate { action: approve|reject,
 * rejectionReason } — approve публикует пост в ленте и (при настроенном
 * токене) в Telegram-канале платформы; reject требует причину.
 *
 * UI: Tabs по статусам (pending по умолчанию), карточки с контентом/
 * изображениями/метаданными Telegram, toast-фидбек.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  X,
  Megaphone,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { csrfFetch } from "@/lib/api-client";
import { EmptyState } from "@/components/dashboard/_shared";

// moderation_* — snake_case колонки из 0017b_channel_moderation.sql
interface ChannelPostItem {
  id: string;
  confectionerId: string;
  content: string;
  images: string[] | null;
  likesCount: number;
  commentsCount: number;
  isPinned: boolean;
  isPublished: boolean;
  publishedAt: string;
  createdAt: string;
  moderation_status: string;
  moderated_by: string | null;
  moderated_at: string | null;
  rejection_reason: string | null;
  telegram_message_id: string | null;
  telegram_posted_at: string | null;
  telegram_post_error: string | null;
}

type StatusFilter = "pending" | "approved" | "rejected" | "all";

const STATUS_FILTERS: StatusFilter[] = ["pending", "approved", "rejected", "all"];

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ru-RU", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function AdminChannelModerationTab() {
  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [rejecting, setRejecting] = useState<ChannelPostItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-channel-posts", filter],
    queryFn: async (): Promise<{ posts: ChannelPostItem[]; total: number }> => {
      const res = await csrfFetch(`/api/channel/posts?status=${filter}&limit=50`);
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Ошибка загрузки (${res.status})`);
      }
      return { posts: body?.posts ?? [], total: body?.total ?? 0 };
    },
  });

  const moderate = async (post: ChannelPostItem, action: "approve" | "reject", reason?: string) => {
    setBusyId(post.id);
    try {
      const res = await csrfFetch(`/api/channel/posts/${post.id}/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(action === "reject" ? { rejectionReason: (reason || "").trim() || undefined } : {}),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(body?.error || `Не удалось (${res.status})`);
        return;
      }
      if (action === "approve") {
        if (body?.telegramPosted) {
          toast.success("Одобрено и опубликовано в Telegram-канале");
        } else {
          toast.success("Одобрено и опубликовано в ленте" + (body?.telegramError ? " (Telegram-канал: нет токена бота)" : ""));
        }
      } else {
        toast.success("Публикация отклонена, автор уведомлён");
      }
      setRejecting(null);
      setRejectReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin-channel-posts"] });
    } catch {
      toast.error("Сеть недоступна — попробуйте позже");
    } finally {
      setBusyId(null);
    }
  };

  const posts = data?.posts ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-display text-lg font-semibold flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-primary" />
          Публикации канала — согласование
        </h2>
        <Button variant="outline" size="sm" onClick={() => void refetch()}>
          Обновить
        </Button>
      </div>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as StatusFilter)}>
        <TabsList className="flex-wrap h-auto">
          {STATUS_FILTERS.map((s) => (
            <TabsTrigger key={s} value={s}>
              {s === "pending" && "На согласовании"}
              {s === "approved" && "Одобренные"}
              {s === "rejected" && "Отклонённые"}
              {s === "all" && "Все"}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isLoading && (
        <div className="flex items-center justify-center py-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          Загружаем очередь…
        </div>
      )}

      {error && (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {(error as Error).message}
        </Card>
      )}

      {!isLoading && !error && posts.length === 0 && (
        <EmptyState
          icon={Megaphone}
          title="Нет публикаций в этой очереди"
          text={
            filter === "pending"
              ? "Все карточки кондитеров обработаны. Новые появятся здесь автоматически."
              : "Публикаций с этим статусом пока нет."
          }
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {posts.map((post) => (
          <Card key={post.id} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              {post.moderation_status === "pending" && (
                <Badge variant="outline" className="gap-1 text-amber-700 border-amber-300 bg-amber-50">
                  <Clock className="h-3 w-3" />
                  На согласовании
                </Badge>
              )}
              {post.moderation_status === "approved" && (
                <Badge variant="outline" className="gap-1 text-emerald-700 border-emerald-300 bg-emerald-50">
                  <CheckCircle2 className="h-3 w-3" />
                  Одобрено {formatDate(post.moderated_at)}
                </Badge>
              )}
              {post.moderation_status === "rejected" && (
                <Badge variant="outline" className="gap-1 text-red-700 border-red-300 bg-red-50">
                  <XCircle className="h-3 w-3" />
                  Отклонено {formatDate(post.moderated_at)}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                от {post.confectionerId.slice(0, 8)} · {formatDate(post.createdAt)}
              </span>
            </div>

            {Array.isArray(post.images) && post.images.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {post.images.slice(0, 4).map((img, i) => (
                  <div key={i} className="h-20 w-20 rounded border overflow-hidden bg-muted shrink-0">
                    <img
                      src={img}
                      alt={`Изображение публикации ${i + 1}`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                ))}
              </div>
            )}

            <p className="text-sm whitespace-pre-line line-clamp-6">{post.content}</p>

            {post.rejection_reason && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
                Причина отклонения: {post.rejection_reason}
              </p>
            )}

            {(post.telegram_message_id || post.telegram_post_error) && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                {post.telegram_message_id ? (
                  <>
                    <Send className="h-3 w-3" />
                    Telegram: message_id {post.telegram_message_id} ({formatDate(post.telegram_posted_at)})
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3 text-amber-600" />
                    Telegram: {post.telegram_post_error}
                  </>
                )}
              </p>
            )}

            {post.moderation_status !== "approved" && (
              <div className="flex gap-2 justify-end pt-1">
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => {
                    setRejecting(post);
                    setRejectReason("");
                  }}
                  disabled={busyId === post.id}
                >
                  <X className="h-4 w-4 mr-1" />
                  Отклонить
                </Button>
                <Button
                  size="sm"
                  onClick={() => void moderate(post, "approve")}
                  disabled={busyId === post.id}
                >
                  {busyId === post.id && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  <Check className="h-4 w-4 mr-1" />
                  Одобрить
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>

      <Dialog open={Boolean(rejecting)} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Отклонить публикацию</DialogTitle>
            <DialogDescription>
              Автор получит уведомление с причиной и сможет отправить карточку заново.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">Причина отклонения</Label>
            <Textarea
              id="reject-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Например: не хватает состава начинки и веса в описании"
              rows={3}
              maxLength={500}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              Отмена
            </Button>
            <Button
              variant="destructive"
              disabled={!rejectReason.trim() || busyId === rejecting?.id}
              onClick={() => rejecting && void moderate(rejecting, "reject", rejectReason)}
            >
              {busyId === rejecting?.id && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              Отклонить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
