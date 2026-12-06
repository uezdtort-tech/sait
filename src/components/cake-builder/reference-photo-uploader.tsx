"use client";

/**
 * ReferencePhotoUploader — загрузка референс-фото заказа в конструкторе
 * (указание владельца, 2026-12: «карточки заказа в конструкторе… нужно
 * добавить еще загрузку в проект и использование для хранения Supabase Storage»).
 *
 * Маршрут хранения: POST /api/upload (multipart) → Supabase Storage API
 * (storage-шим, bucket `media`, файл физически пишется в проект
 * upload/storage/media/cake-references/) → публичный URL
 * /storage/v1/object/public/media/... → сохраняется в конфиге конструктора
 * (referencePhotoUrl) и уезжает в карточку заказа (order_items).
 *
 * Валидация: JPEG/PNG/WebP, до 10 МБ (сервер проверяет magic-bytes + размер).
 */

import * as React from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { csrfFetch } from "@/lib/api-client";
import { toast } from "sonner";

interface ReferencePhotoUploaderProps {
  value?: string | null;
  onChange: (url: string | null) => void;
  disabled?: boolean;
}

const ACCEPTED_MIME = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024; // 10 МБ — серверный лимит /api/upload

export function ReferencePhotoUploader({
  value,
  onChange,
  disabled,
}: ReferencePhotoUploaderProps): React.JSX.Element {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);

  async function handleFile(file: File) {
    if (disabled || uploading) return;
    if (!ACCEPTED_MIME.includes(file.type)) {
      toast.error("Поддерживаются JPEG, PNG и WebP");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Файл больше 10 МБ");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "cake-references");
      form.append("ownerType", "cake-builder");
      const res = await csrfFetch("/api/upload", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !data?.url) {
        toast.error(data?.message || "Не удалось загрузить фото");
        return;
      }
      onChange(data.url);
      toast.success("Референс-фото загружено в Supabase Storage");
    } catch {
      toast.error("Ошибка сети — попробуйте ещё раз");
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove() {
    if (disabled) return;
    onChange(null);
    toast.info("Референс-фото убрано из заказа");
    // Файл в storage не удаляем: он мог попасть в снапшоты прежних заказов
  }

  if (value) {
    return (
      <div className="space-y-2">
        <div className="relative rounded-lg border border-border overflow-hidden bg-muted/30 max-w-[220px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="Референс-фото заказа"
            className="w-full h-auto object-cover max-h-44"
            loading="lazy"
            decoding="async"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRemove}
          disabled={disabled}
        >
          <Trash2 className="h-3.5 w-3.5 mr-1 text-destructive" />
          Убрать фото
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_MIME.join(",")}
        className="hidden"
        aria-label="Выбрать референс-фото"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void handleFile(f);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || uploading}
        className="w-full rounded-lg border-2 border-dashed border-border hover:border-primary/50 hover:bg-accent/30 transition-colors p-5 flex flex-col items-center gap-2 text-center disabled:opacity-60"
        aria-label="Загрузить референс-фото"
      >
        {uploading ? (
          <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
        ) : (
          <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="text-sm font-medium">
          {uploading ? "Загружаем…" : "Загрузить референс-фото"}
        </span>
        <span className="text-xs text-muted-foreground leading-snug">
          Покажите кондитеру, какой торт хотите: JPEG/PNG/WebP до 10 МБ.
          Хранится в Supabase Storage проекта.
        </span>
      </button>
    </div>
  );
}
