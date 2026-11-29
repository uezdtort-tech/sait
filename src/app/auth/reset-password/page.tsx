"use client";

/**
 * /auth/reset-password — установка нового пароля по одноразовой ссылке.
 *
 * Локальный рантайм БЕЗ Supabase GoTrue (/auth/v1/* → 501), поэтому страница
 * работает на собственном контракте:
 *   1. Пользователь приходит из письма: /auth/reset-password?token=<raw>
 *   2. Форма нового пароля → POST /api/auth/reset-password {token, newPassword}
 *   3. Успех → тост + редирект на /login (вход уже с новым паролем).
 *
 * Если токена нет / недействителен — показываем явную подсказку и кнопку
 * «Запросить новую ссылку» (модалка восстановления на странице /login через
 * ссылку «Забыли пароль?»).
 *
 * useSearchParams требует Suspense-границы (Next 16 App Router) — контент
 * вынесен в ResetPasswordForm, обёрнутый в <Suspense>.
 */

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Lock, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

function ResetPasswordForm(): React.JSX.Element {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [isSuccess, setIsSuccess] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setErrorMessage(null);

    if (password !== confirmPassword) {
      toast.error("Пароли не совпадают");
      return;
    }
    if (password.length < 8) {
      toast.error("Пароль должен быть не менее 8 символов");
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };

      if (!res.ok || !data.success) {
        // Недействительный/истёкший токен → 400 с понятным текстом от API
        setErrorMessage(data.error || "Не удалось изменить пароль");
        return;
      }

      setIsSuccess(true);
      toast.success("Пароль изменён", {
        description: "Теперь вы можете войти с новым паролем.",
      });
      setTimeout(() => {
        router.push("/login");
      }, 2000);
    } catch {
      setErrorMessage("Сервер недоступен. Попробуйте ещё раз.");
    } finally {
      setIsLoading(false);
    }
  };

  // Нет токена в URL — не рендерим форму, объясняем как получить ссылку
  if (!token) {
    return (
      <Card className="p-8 max-w-md w-full text-center space-y-4">
        <AlertTriangle className="h-12 w-12 text-amber-500 mx-auto" />
        <h1 className="font-display text-2xl font-bold">Ссылка не найдена</h1>
        <p className="text-sm text-muted-foreground">
          Страница для установки нового пароля открывается по одноразовой ссылке
          из письма. Запросите восстановление пароля ещё раз.
        </p>
        <Button onClick={() => router.push("/login")} className="w-full">
          Перейти к входу
        </Button>
        <p className="text-xs text-muted-foreground">
          На странице входа нажмите «Забыли пароль?» и укажите свой email.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-8 max-w-md w-full">
      {isSuccess ? (
        <div className="text-center space-y-3">
          <CheckCircle2 className="h-16 w-16 text-emerald-500 mx-auto" />
          <h1 className="font-display text-2xl font-bold">Пароль изменён</h1>
          <p className="text-sm text-muted-foreground">
            Через 2 секунды вы будете перенаправлены на страницу входа.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="text-center mb-4">
            <Lock className="h-12 w-12 text-primary mx-auto mb-2" />
            <h1 className="font-display text-2xl font-bold">Новый пароль</h1>
            <p className="text-sm text-muted-foreground">
              Введите новый пароль для вашего аккаунта
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {errorMessage}
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="mt-1 block font-medium underline"
              >
                Запросить новую ссылку
              </button>
            </div>
          )}

          <div>
            <Label htmlFor="new-password">Новый пароль</Label>
            <Input
              id="new-password"
              type="password"
              placeholder="Минимум 8 символов"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={128}
              autoFocus
            />
          </div>

          <div>
            <Label htmlFor="confirm-password">Повторите пароль</Label>
            <Input
              id="confirm-password"
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              maxLength={128}
            />
          </div>

          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Изменение...
              </>
            ) : (
              "Изменить пароль"
            )}
          </Button>
        </form>
      )}
    </Card>
  );
}

export default function ResetPasswordPage(): React.JSX.Element {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <React.Suspense
          fallback={
            <Card className="p-8 max-w-md w-full flex items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </Card>
          }
        >
          <ResetPasswordForm />
        </React.Suspense>
      </main>
      <Footer />
    </div>
  );
}
