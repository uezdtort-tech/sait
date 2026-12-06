"use client";

/**
 * ConfectionerChannelTab — таб «Канал» в профиле кондитера, живой API (2026-12).
 *
 * До этого таб показывал demoSeed(MOCK_CHANNEL_POSTS) из стора — реальные
 * публикации (создание → модерация → лента) были доступны только через API.
 *
 * Поведение:
 *   • Посетитель: публичная лента GET /api/channel/posts?confectionerId=...
 *     (только одобренные и опубликованные).
 *   • Владелец-кондитер: GET /api/channel/posts?mine=1 — свои посты ВСЕХ
 *     статусов + форма создания (POST /api/channel/posts → status=pending).
 *     Статусы: опубликовано / на согласовании / отклонено (с причиной).
 *
 * Auth: cookie-сессия через csrfFetch (CSRF double-submit). Роли enforced
 * сервером (mine=1 → requireRole CONFECTIONER; POST → CONFECTIONER).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Clock,
  ImagePlus,
  Loader2,
  MessageCircle,
  Heart,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { csrfFetch } from "@/lib/api-client";
import { useAppStore } from "@/lib/store";

// Поле moderation_status — snake_case в БД (0017b_channel_moderation.sql)
interface ApiChannelPost {
  id: string;
  confectionerId: string;
  content: string;
  images: string[] | null;
  likesCount: number;
  commentsCount: number;
  isPinned: boolean;
  isPublished: boolean;
  publishedAt: string;
  moderation_status: string;
  rejection_reason: string | null;
  telegram_message_id: string | null;
  telegram_post_error: string | null;
}

interface Props {
  confectionerId: string;
  confectionerUserId?: string;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function extractImages(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\/\S+$/i.test(s))
    .slice(0, 10);
}

export function ConfectionerChannelTab({ confectionerId, confectionerUserId }: Props) {
  const user = useAppStore((s) => s.user);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  const isOwner = Boolean(
    isAuthenticated && user?.id && confectionerUserId && user.id === confectionerUserId
  );

  const [posts, setPosts] = useState<ApiChannelPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [content, setContent] = useState("");
  const [imagesRaw, setImagesRaw] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = isOwner
        ? `/api/channel/posts?mine=1&limit=50`
        : `/api/channel/posts?confectionerId=${encodeURIComponent(confectionerId)}&limit=50`;
      const res = await csrfFetch(url);
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error || `Ошибка загрузки (${res.status})`);
        setPosts([]);
        return;
      }
      setPosts(Array.isArray(body?.posts) ? body.posts : []);
    } catch {
      setError("Не удалось загрузить публикации");
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, [confectionerId, isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const text = content.trim();
    if (text.length < 10) {
      toast.error("Текст публикации — минимум 10 символов");
      return;
    }
    if (text.length > 10000) {
      toast.error("Текст публикации — максимум 10000 символов");
      return;
    }
    const images = extractImages(imagesRaw);
    if (imagesRaw.trim() && images.length === 0) {
      toast.error("Ссылки на изображения должны начинаться с http(s)://");
      return;
    }
    setSubmitting(true);
    try {
      const res = await csrfFetch("/api/channel/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text, images, isPinned: false }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(body?.error || `Не удалось отправить публикацию (${res.status})`);
        return;
      }
      toast.success("Публикация отправлена на согласование администратору");
      setContent("");
      setImagesRaw("");
      setShowForm(false);
      await load();
    } catch {
      toast.error("Сеть недоступна — попробуйте позже");
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = useMemo(
    () =>
      (p: ApiChannelPost) => {
        if (p.moderation_status === "pending" || !p.isPublished) {
          return (
            <Badge variant="outline" className="gap-1 text-amber-700 border-amber-300 bg-amber-50">
              <Clock className="h-3 w-3" />
              На согласовании
            </Badge>
          );
        }
        if (p.moderation_status === "rejected") {
          return (
            <Badge variant="outline" className="gap-1 text-red-700 border-red-300 bg-red-50">
              <XCircle className="h-3 w-3" />
              Отклонено
            </Badge>
          );
        }
        return (
          <Badge variant="outline" className="gap-1 text-emerald-700 border-emerald-300 bg-emerald-50">
            <BadgeCheck className="h-3 w-3" />
            Опубликовано
          </Badge>
        );
      },
    []
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Загружаем публикации…
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-muted-foreground mb-3">{error}</p>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          Повторить
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {isOwner && (
        <div>
          {!showForm ? (
            <Button onClick={() => setShowForm(true)} className="gap-2">
              <ImagePlus className="h-4 w-4" />
              Создать публикацию
            </Button>
          ) : (
            <Card className="p-4 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="channel-post-content">
                  Текст публикации (10..10000 символов)
                </Label>
                <Textarea
                  id="channel-post-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Расскажите о новинке, акции или работе…"
                  rows={4}
                  maxLength={10000}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="channel-post-images">
                  Ссылки на изображения (по одной в строке или через запятую, до 10)
                </Label>
                <Input
                  id="channel-post-images"
                  value={imagesRaw}
                  onChange={(e) => setImagesRaw(e.target.value)}
                  placeholder="https://…/photo1.jpg, https://…/photo2.jpg"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  После отправки публикация уходит на согласование администратору.
                </p>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>
                    Отмена
                  </Button>
                  <Button size="sm" onClick={() => void submit()} disabled={submitting}>
                    {submitting && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                    Отправить
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {posts.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">
          {isOwner
            ? "Публикаций пока нет. Создайте первую — после согласования она появится в ленте."
            : "У кондитера пока нет опубликованных материалов."}
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {posts.map((post) => {
            const firstImage = Array.isArray(post.images) ? post.images[0] : null;
            return (
              <Card key={post.id} className="overflow-hidden p-0 flex flex-col">
                {firstImage ? (
                  <div className="aspect-square bg-muted">
                    <img
                      src={firstImage}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                ) : null}
                <div className="p-3 flex-1 flex flex-col gap-2">
                  {isOwner && <div>{statusBadge(post)}</div>}
                  {isOwner && post.moderation_status === "rejected" && post.rejection_reason && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
                      Причина: {post.rejection_reason}
                    </p>
                  )}
                  <p className="text-sm line-clamp-4 flex-1">{post.content}</p>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Heart className="h-3 w-3" />
                        {post.likesCount ?? 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageCircle className="h-3 w-3" />
                        {post.commentsCount ?? 0}
                      </span>
                    </div>
                    <span>{formatDate(post.publishedAt)}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
