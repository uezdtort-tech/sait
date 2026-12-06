"use client";

/**
 * TelegramLinkCard — привязка Telegram-аккаунта к профилю сайта (2026-12).
 *
 * Данные: GET /api/telegram/link-code — статус связки (telegram_user_links,
 * миграция 0096); POST — генерация одноразового кода (8 символов, 30 мин).
 * Пользователь отправляет боту команду `/link КОД` — бот связывает chat_id
 * с профилем (redeemLinkCode). После привязки платформа шлёт уведомления
 * о заказах в Telegram (deliverTelegram → sendTelegramMessage).
 *
 * Карточка показывается в ProfileSettings во всех кабинетах.
 */

import * as React from "react";
import { Send, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { csrfFetch } from "@/lib/api-client";

interface LinkStatus {
  linked: boolean;
  chatId: string | null;
  username: string | null;
  botUsername: string;
}

interface LinkCodeResponse {
  code: string;
  expiresAt: string;
  instructions: string[];
}

export function TelegramLinkCard(): React.JSX.Element | null {
  const [status, setStatus] = React.useState<LinkStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [issuing, setIssuing] = React.useState(false);
  const [issued, setIssued] = React.useState<LinkCodeResponse | null>(null);

  const loadStatus = React.useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const res = await csrfFetch("/api/telegram/link-code");
      if (res.status === 401) {
        setStatus(null); // не авторизован — карточка скрыта
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as LinkStatus;
      setStatus(json);
    } catch (e) {
      console.warn("[telegram-link] status load failed:", e);
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function issueCode(): Promise<void> {
    setIssuing(true);
    try {
      const res = await csrfFetch("/api/telegram/link-code", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as LinkCodeResponse & {
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setIssued(body);
      toast.success("Код сгенерирован — отправьте его боту командой /link");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не удалось получить код");
    } finally {
      setIssuing(false);
    }
  }

  if (loading) {
    return (
      <Card className="p-5 flex items-center gap-2 text-muted-foreground" aria-busy="true">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="text-sm">Проверка привязки Telegram...</span>
      </Card>
    );
  }
  if (!status) return null; // гость или ошибка статуса — карточку не показываем

  const botLink = `https://t.me/${status.botUsername}`;

  return (
    <Card className="p-5 space-y-4" data-testid="telegram-link-card">
      <h3 className="font-semibold flex items-center gap-2">
        <Send className="h-5 w-5 text-primary" />
        Telegram
      </h3>
      <Separator />
      {status.linked ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-emerald-600 text-white">Привязан</Badge>
            {status.username && <Badge variant="outline">{status.username}</Badge>}
            {status.chatId && (
              <span className="text-xs text-muted-foreground">chat_id: {status.chatId}</span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Уведомления о заказах и статусах приходят в Telegram. Отвязать: команда{" "}
            <code className="font-mono">/unlink</code> в боте.
          </p>
          <Button variant="outline" size="sm" onClick={() => void loadStatus()}>
            <RefreshCw className="h-4 w-4" />
            Обновить статус
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Привяжите Telegram, чтобы получать уведомления о заказах и задавать вопросы
            помощнику прямо в боте.
          </p>
          {issued ? (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm">
                Ваш код (действует 30 минут, одноразовый):
              </p>
              <p
                className="font-mono text-2xl tracking-[0.3em] font-bold select-all"
                data-testid="telegram-link-code"
              >
                {issued.code}
              </p>
              <ol className="text-sm text-muted-foreground list-decimal list-inside space-y-1">
                <li>
                  Откройте бота{" "}
                  <a
                    href={botLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    @{status.botUsername}
                  </a>
                </li>
                <li>
                  Отправьте команду: <code className="font-mono">/link {issued.code}</code>
                </li>
                <li>Бот подтвердит привязку — нажмите «Обновить статус».</li>
              </ol>
              <Button variant="outline" size="sm" onClick={() => void loadStatus()}>
                <RefreshCw className="h-4 w-4" />
                Обновить статус
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => void issueCode()} disabled={issuing}>
              {issuing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Привязать Telegram
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
