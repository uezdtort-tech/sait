/**
 * Telegram Mini App — страница для встраивания в Telegram WebApp.
 *
 * URL: https://conditera.ru/telegram?initData=...
 *
 * Полноценный каталог тортов + быстрый заказ внутри Telegram.
 */
import type { Metadata } from "next";
import { CatalogPage } from "@/components/pages/catalog-page";
import { pageMetadata } from "@/lib/seo-pages";

// Встраиваемая страница Telegram — не для поисковой выдачи
// (SEO-аудит 2026-12-16).
export const metadata: Metadata = pageMetadata("telegram-app");

export default function TelegramWebAppPage() {
  return (
    <div className="telegram-webapp">
      <CatalogPage />
    </div>
  );
}
