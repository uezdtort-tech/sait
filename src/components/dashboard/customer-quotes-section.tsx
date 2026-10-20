"use client";
/**
 * CustomerQuotesSection — запросы цен из конструктора торта + ответы
 * кондитеров (Gate 20 B3).
 *
 * Прежде покупатель отправлял POST /api/quotes, но ответы кондитеров
 * (confectioner_quotes) нигде не показывались — вкладка «Согласование»
 * читала zustand-мок negotiations. Теперь секция питается реальным
 * конвейером GET /api/quotes?mode=my (хук use-customer-quotes, без
 * мок-фолбэка): пусто — честное «Запросов пока нет», ошибка — честная.
 *
 * Дизайн — крем/графит/ягодный (тема приложения: muted/foreground/primary),
 * согласован с соседними вкладками (Card/Badge/Avatar).
 */
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { formatCurrency, formatDate } from "@/lib/finance";
import { useCustomerQuotes } from "@/lib/use-customer-quotes";

const RESPONSE_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Ждёт вашего решения", className: "bg-amber-50 text-amber-700 border-amber-200" },
  accepted: { label: "Принято", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  rejected: { label: "Кондитер отклонил", className: "bg-muted text-muted-foreground border-border" },
  expired: { label: "Истекло", className: "bg-muted text-muted-foreground border-border" },
};

export function CustomerQuotesSection() {
  const { quotes, isLoading, isError, refetch } = useCustomerQuotes();

  return (
    <div className="space-y-3 mb-6">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-display text-xl font-bold">Запросы цен из конструктора</h2>
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          Обновить
        </Button>
      </div>

      {isError && (
        <Card className="p-4 text-sm text-muted-foreground">
          Не удалось загрузить запросы — проверьте соединение и нажмите «Обновить».
        </Card>
      )}

      {isLoading && (
        <Card className="p-4 text-sm text-muted-foreground">Загрузка запросов…</Card>
      )}

      {!isLoading && !isError && quotes.length === 0 && (
        <Card className="p-6 text-center text-muted-foreground text-sm">
          Запросов пока нет — соберите торт в конструкторе и отправьте запрос кондитерам
        </Card>
      )}

      {quotes.map((qr) => (
        <Card key={qr.id} className="p-4">
          <div className="flex items-start justify-between gap-2 flex-wrap mb-2">
            <div>
              <div className="font-semibold">{qr.productLabel || "Торт из конструктора"}</div>
              <div className="text-xs text-muted-foreground">
                {qr.city}
                {qr.deliveryDate ? ` • к ${formatDate(qr.deliveryDate)}` : ""} • бюджет до{" "}
                {formatCurrency(qr.budget)}
              </div>
            </div>
            <Badge
              variant="outline"
              className={
                qr.responses.length > 0
                  ? "text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "text-[10px]"
              }
            >
              {qr.responses.length > 0
                ? `Ответов: ${qr.responses.length}`
                : "Ожидает ответа кондитеров"}
            </Badge>
          </div>

          {qr.responses.length === 0 ? (
            <div className="text-sm text-muted-foreground p-3 bg-muted/50 rounded">
              Кондитеры ещё не ответили — предложения появятся здесь (обычно в течение 48 часов)
            </div>
          ) : (
            <div className="space-y-2">
              {qr.responses.map((r) => {
                const status = RESPONSE_STATUS[r.status] || {
                  label: r.status,
                  className: "",
                };
                return (
                  <div
                    key={r.id}
                    className="flex items-start gap-3 p-3 border border-border rounded-lg"
                  >
                    <Avatar className="h-9 w-9">
                      {r.confectionerAvatar && (
                        <AvatarImage src={r.confectionerAvatar} alt="" loading="lazy" decoding="async" />
                      )}
                      <AvatarFallback>{r.confectionerName[0]}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{r.confectionerName}</div>
                      {r.comment && (
                        <div className="text-xs text-muted-foreground mt-0.5">{r.comment}</div>
                      )}
                      {r.prepDays != null && r.status !== "rejected" && (
                        <div className="text-xs text-muted-foreground mt-0.5">
                          Изготовление: {r.prepDays} дн.
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      {r.status !== "rejected" ? (
                        <>
                          <div className="font-semibold text-sm">{formatCurrency(r.totalPrice)}</div>
                          <Badge variant="outline" className={`text-[10px] mt-1 ${status.className}`}>
                            {status.label}
                          </Badge>
                        </>
                      ) : (
                        <Badge variant="outline" className={`text-[10px] ${status.className}`}>
                          {status.label}
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
