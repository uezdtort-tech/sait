"use client";

/**
 * dashboard/page.tsx — main dashboard entry point.
 *
 * Рендерит дашборд в зависимости от роли пользователя (через view в store):
 *   CUSTOMER                → CustomerDashboard
 *   CONFECTIONER, STUDIO    → ConfectionerDashboard
 *   SUPPLIER                → SupplierDashboard
 *   COURIER                 → CourierDashboard
 *   ADMIN, SUPER_ADMIN      → AdminDashboard
 *   RECIPE_DEVELOPER        → RecipeDeveloperDashboard  ← NEW v2.0
 *   LOYALTY_PARTNER         → LoyaltyPartnerDashboard   ← NEW v2.0
 *   Все остальные роли      → ExtraDashboards
 *
 * Использует dynamic imports для code-splitting — каждый дашборд грузится
 * отдельным chunk'ом, что уменьшает initial bundle size.
 */

import { useEffect, useRef } from "react";
import { useAppStore } from "@/lib/store";
import { dashboardViewByRole, pickPrimaryRole } from "@/lib/primary-role";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { AuthModal } from "@/components/layout/auth-modal";
import { PromoPopup } from "@/components/layout/promo-popup";
import { CartDrawer } from "@/components/marketplace/cart-drawer";
import { ChatWidget } from "@/components/chat/chat-widget";
import { useChatOrderBridge } from "@/components/chat/chat-order-bridge";
import { useSeoMetadata } from "@/lib/use-seo-metadata";
// A-9 (сведение двойного рендера кабинетов): диспетчеризация и чанки
// дашбордов едины с SPA (app/page.tsx, route-fallback.tsx) через
// DashboardRenderer. Раньше здесь была собственная копия БЕЗ кейса
// dashboard-venue-owner — нишевая роль на прямом URL получала вечный skeleton.
import { DashboardRenderer, DashboardSkeleton } from "@/components/dashboard/dashboard-renderer";
import type { user_role } from "@/lib/supabase/types";

// Code-split дашбордов и skeleton — общий модуль DashboardRenderer (A-9).

/**
 * Главная роль пользователя → view id (используется в store.navigate).
 * Маппинг — единый источник в primary-role.ts (dashboardViewByRole):
 * store.setSupabaseUser пересчитывает view при смене пользователя
 * тем же маппингом — рассинхрон невозможен.
 */
const dashboardByRole = dashboardViewByRole;

export default function DashboardPage(): React.JSX.Element {
  const navigate = useAppStore((s) => s.navigate);
  const user = useAppStore((s) => s.user);
  const activeRole = useAppStore((s) => s.activeRole);
  const authModalOpen = useAppStore((s) => s.authModalOpen);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const view = useAppStore((s) => s.nav.view);
  // «Сообщение кондитеру» из карточки заказа (customer-dashboard) → ChatWidget
  const chatOrderId = useChatOrderBridge();

  useSeoMetadata(view || "dashboard-customer");

  // Первопричина «кабинет не той роли при входе на /dashboard» (A-4: прежний
  // комментарий ошибочно ссылался на персист nav.view — на самом деле nav НЕ
  // входит в partialize, после reload view всегда «home»). Оба сценария
  // обрабатываются здесь:
  //   • после reload view = «home» → пересчёт по activeRole (он персистится);
  //   • SPA-вход под другим пользователем: view мог остаться dashboard-* от
  //     прежнего пользователя → пересчёт при смене user.id (lastUserIdRef);
  //     при том же пользователе view не трогаем — ручной выбор роли
  //     сохраняется (синхронизацию activeRole↔view делает store.setActiveRole).
  const lastUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    // Если пользователь не авторизован — открываем модалку логина.
    // STALE-CLOSURE GUARD: снапшот `user` мог устареть — эффект из рендера
    // «до hydration/auth-sync» выполняется ПОСЛЕ восстановления сессии
    // (persist-hydration / SupabaseAuthSync уже поставили пользователя и
    // закрыли модалку). Без проверки актуального состояния store эффект
    // слепо переоткрывал модалку поверх успешного входа (редирект с главной
    // на /dashboard показывал «Войдите…» при живой сессии).
    if (!user) {
      lastUserIdRef.current = null;
      if (!useAppStore.getState().user) setAuthModalOpen(true);
      return;
    }
    const userChanged = lastUserIdRef.current !== user.id;
    lastUserIdRef.current = user.id;
    // Если view не дашборд ИЛИ пользователь сменился — выставляем по роли.
    // Fallback — pickPrimaryRole (каноническая иерархия), НЕ roles[0]:
    // у мультит-рольных аккаунтов roles[0] возрождал бы D-01-баг.
    if (!view || !view.startsWith("dashboard-") || userChanged) {
      const role = (activeRole || pickPrimaryRole(user.roles)) as user_role;
      const targetView = dashboardByRole[role] || "dashboard-customer";
      navigate(targetView as never);
    }
  }, [user, activeRole, view, navigate, setAuthModalOpen]);

  const renderDashboard = (): React.JSX.Element => {
    // A-9: единая диспетчеризация с SPA — все dashboard-* view, включая
    // dashboard-venue-owner и нишевые (ExtraDashboards в default).
    if (view && view.startsWith("dashboard-")) {
      return <DashboardRenderer view={view} />;
    }
    // Если пользователь авторизован, но view ещё не установлен (effect
    // выставит по роли) — skeleton до подстановки
    return <DashboardSkeleton />;
  };

  // Если не залогинен — показываем приглашение войти
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex items-center justify-center px-4">
          <div className="text-center space-y-6 max-w-md">
            <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
              <svg
                className="h-10 w-10 text-primary"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
                />
              </svg>
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold mb-2">
                Войдите в личный кабинет
              </h1>
              <p className="text-muted-foreground">
                Личный кабинет доступен только авторизованным пользователям.
                Войдите или зарегистрируйтесь, чтобы получить доступ к заказам,
                профилю и личным кабинетам разных ролей.
              </p>
            </div>
            <button
              onClick={() => setAuthModalOpen(true)}
              className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Войти / Зарегистрироваться
            </button>
          </div>
        </main>
        <Footer />
          <AuthModal />

        <PromoPopup />
        <CartDrawer />
        <ChatWidget initialOrderId={chatOrderId ?? undefined} />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1">{renderDashboard()}</main>
        <AuthModal />
      <PromoPopup />
      <CartDrawer />
      <ChatWidget initialOrderId={chatOrderId ?? undefined} />
    </div>
  );
}
