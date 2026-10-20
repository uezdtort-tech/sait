'use client';

/**
 * useHistorySync — popstate-синхронизация URL → store (Gate 18.3, fix D2).
 *
 * navigate() пишет pushState (см. store.ts); здесь обрабатываются кнопки
 * Back/Forward: URL парсится (parseUrlToView) и view выставляется в store
 * напрямую (setState, БЕЗ повторного pushState — иначе история растёт).
 *
 * Особый случай "/dashboard": конкретный дашборд зависит от роли
 * (dashboardViewByRole), как в DashboardFallback.
 *
 * Подключён в обоих app-shell: src/app/page.tsx (маршрут "/") и
 * src/components/route-fallback.tsx (все stub-маршруты).
 */
import { useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { parseUrlToView, dashboardViewByRole } from '@/lib/view-url';

export function useHistorySync() {
  useEffect(() => {
    const applyLocation = () => {
      if (typeof window === 'undefined') return;
      const parsed = parseUrlToView(window.location.pathname, window.location.search);
      if (!parsed) return; // не наш URL — store не трогаем

      let view = parsed.view;
      if (view === 'dashboard') {
        const { activeRole, user } = useAppStore.getState();
        const role = activeRole || user?.roles?.[0];
        view = (role && dashboardViewByRole[role]) || 'dashboard-customer';
      }

      const { nav } = useAppStore.getState();
      const paramsChanged = JSON.stringify(nav.params ?? null) !== JSON.stringify(parsed.params ?? null);
      if (nav.view !== view || paramsChanged) {
        useAppStore.setState({
          nav: { view: view as never, params: parsed.params },
          mobileMenuOpen: false,
        });
        window.scrollTo({ top: 0 });
      }
    };

    window.addEventListener('popstate', applyLocation);
    return () => window.removeEventListener('popstate', applyLocation);
  }, []);
}
