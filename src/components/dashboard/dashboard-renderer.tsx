"use client";

/**
 * dashboard-renderer.tsx — единая точка рендера личных кабинетов (A-9).
 *
 * До сведения: динамические импорты 9 дашбордов, switch view→компонент и
 * DashboardSkeleton дублировались В ТРЁХ местах — src/app/page.tsx (SPA `/`),
 * src/components/route-fallback.tsx (stub-маршруты) и src/app/dashboard/page.tsx
 * (прямой URL /dashboard). Копии расходились: в dashboard/page.tsx отсутствовал
 * кейс dashboard-venue-owner (нишевая роль получала вечный skeleton на прямом
 * URL), нишевые dashboard-view в default падали в skeleton вместо
 * ExtraDashboards.
 *
 * Теперь все три точки входа вызывают <DashboardRenderer view={...} />:
 *   • один набор dynamic()-чанков (code-splitting сохранён, П.17/П.18);
 *   • одна диспетчеризация view→компонент;
 *   • один skeleton подгрузки;
 *   • канонический источник маппинга роль→view: primary-role.dashboardViewByRole.
 *
 * ssr: false у дашбордов сохранён — кабинеты под защитой auth, серверный
 * рендер не нужен (комментарий П.17 в app/page.tsx).
 */

import dynamic from "next/dynamic";

/** Skeleton для дашбордов во время подгрузки чанка */
export function DashboardSkeleton(): React.JSX.Element {
  return (
    <div className="container mx-auto px-4 py-12">
      <div className="animate-pulse space-y-4">
        <div className="h-8 w-64 bg-muted rounded" />
        <div className="h-4 w-96 bg-muted/70 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-8">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-muted/50 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

const CustomerDashboard = dynamic(
  () => import("@/components/dashboard/customer-dashboard-v2").then((m) => m.CustomerDashboardV2),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const ConfectionerDashboard = dynamic(
  () => import("@/components/dashboard/confectioner-dashboard-v2").then((m) => m.ConfectionerDashboardV2),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const SupplierDashboard = dynamic(
  () => import("@/components/dashboard/other-dashboards").then((m) => m.SupplierDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const CourierDashboard = dynamic(
  () => import("@/components/dashboard/other-dashboards").then((m) => m.CourierDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const AdminDashboard = dynamic(
  () => import("@/components/dashboard/other-dashboards").then((m) => m.AdminDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const ExtraDashboards = dynamic(
  () => import("@/components/dashboard/extra-dashboards").then((m) => m.ExtraDashboards),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const VenueOwnerDashboard = dynamic(
  () => import("@/components/dashboard/venue-owner-dashboard").then((m) => m.VenueOwnerDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const RecipeDeveloperDashboard = dynamic(
  () =>
    import("@/components/dashboard/recipe-developer-dashboard").then(
      (m) => m.RecipeDeveloperDashboard
    ),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);
const LoyaltyPartnerDashboard = dynamic(
  () =>
    import("@/components/dashboard/loyalty-partner-dashboard").then(
      (m) => m.LoyaltyPartnerDashboard
    ),
  { ssr: false, loading: () => <DashboardSkeleton /> }
);

/**
 * Рендер дашборда по SPA-view.
 *
 * Вызывается ТОЛЬКО для view с префиксом "dashboard-" (проверка у вызываемой
 * стороны: view.startsWith("dashboard-")). Для нераспознанных нишевых ролей —
 * ExtraDashboards (как require правило roleMap), для не-dashboard view — null.
 */
export function DashboardRenderer({ view }: { view: string }): React.JSX.Element | null {
  if (!view.startsWith("dashboard-")) return null;

  switch (view) {
    case "dashboard-customer":
      return <CustomerDashboard />;
    case "dashboard-confectioner":
      return <ConfectionerDashboard />;
    case "dashboard-supplier":
      return <SupplierDashboard />;
    case "dashboard-courier":
      return <CourierDashboard />;
    case "dashboard-admin":
      return <AdminDashboard />;
    case "dashboard-extra":
      return <ExtraDashboards />;
    case "dashboard-venue-owner":
      return <VenueOwnerDashboard />;
    case "dashboard-recipe-developer":
      return <RecipeDeveloperDashboard />;
    case "dashboard-loyalty-partner":
      return <LoyaltyPartnerDashboard />;
    default:
      // Нераспознанные dashboard-view нишевых ролей → их дашборд через roleMap,
      // а не skeleton/главная (поведение app/page.tsx до сведения)
      return <ExtraDashboards />;
  }
}
