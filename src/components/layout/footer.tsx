"use client";

import { useAppStore } from "@/lib/store";
import { siteConfig, getCopyrightYears } from "@/lib/site-config";
import { usePublishedNavMenu } from "@/hooks/use-published-nav-menu";
import { usePublishedBrand } from "@/hooks/use-published-cms";
import { isExternalCmsHref, cmsInternalNav } from "@/hooks/use-published-cms";
import { Cake, Mail, Phone, MapPin, Sparkles, Send } from "lucide-react";
import type { ViewKey } from "@/lib/types";
// SEO-аудит 2026-12-16 (#5): колонки футера были <button onClick> — в HTML
// не было ни одной <a href> на разделы. SmartNavLink рендерит настоящий
// <a href="/catalog"> (краулер идёт по ссылке), перехватывая обычный клик
// для SPA-перехода без перезагрузки.
import { SmartNavLink } from "@/components/layout/smart-nav-link";

const FOOTER_COLUMNS: {
  title: string;
  links: { label: string; view?: ViewKey; href?: string }[];
}[] = [
  {
    title: "Покупателям",
    links: [
      { label: "Каталог", view: "catalog" },
      { label: "Конструктор тортов", view: "cake-builder" },
      { label: "Кондитеры", view: "confectioners" },
      { label: "Готовые изделия", view: "ready-made" },
      { label: "Акции и скидки", view: "promotions" },
      { label: "Подарочные сертификаты", view: "gift-certificates" },
      { label: "Программа лояльности", view: "dashboard-customer" },
    ],
  },
  {
    title: "B2B и услуги",
    links: [
      { label: "Корпоративам", view: "corporate-events" },
      { label: "Магазин декора", view: "decor-shop" },
      { label: "Услуги и площадки", view: "services-shop" },
      { label: "Ингредиенты (B2B)", view: "supplier-shop" },
      { label: "Тендеры", view: "tenders" },
    ],
  },
  {
    title: "Кондитерам",
    links: [
      { label: "Стать кондитером", view: "for-confectioners" },
      { label: "Кабинет кондитера", view: "dashboard-confectioner" },
      // FIX «не заверенные ссылки»: Тарифы ведут на страницу «Кондитерам»
      // (там карточки тарифов BASIC/STANDARD/PREMIUM), а не на about;
      // Курьерам — на кабинет курьера (гвард роли отработает), а не на auth.
      { label: "Тарифы", view: "for-confectioners" },
      { label: "Поставщикам", view: "for-suppliers" },
      { label: "Курьерам", view: "dashboard-courier" },
    ],
  },
  {
    title: "О платформе",
    links: [
      { label: "О нас", view: "about" },
      { label: "Отзывы", view: "reviews" },
      { label: "Блог", view: "blog" },
      { label: "Рецепты", view: "recipes" },
      { label: "Контакты", view: "contacts" },
      { label: "Помощь", view: "help" },
      { label: "FAQ", view: "faq" },
    ],
  },
];

export function Footer() {
  const navigate = useAppStore((s) => s.navigate);
  // Z-brand/CMS: опубликованные пункты меню футера (cms_nav_menu, location=footer).
  // Нет пунктов → колонка не рендерится, хардкод-колонки без изменений.
  const cmsFooterItems = usePublishedNavMenu("footer");
  // Z-brand: логотип из настроек (brand_logo_url); null → системный /logo.png
  // (как в шапке — см. usePublishedBrand()).
  const brand = usePublishedBrand();

  const goToCmsFooterItem = (url: string) => {
    if (isExternalCmsHref(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    // FIX: query-параметры CMS-ссылок ("/about?legal=terms") разбираются в
    // (view, params) — раньше "about?legal=terms" уходило в navigate как
    // невалидный viewKey и рендерилась HomePage (битый переход).
    const { view, params } = cmsInternalNav(url);
    navigate(view as never, params);
  };

  return (
    <footer className="footer-dark relative mt-auto">
      {/* Лёгкое зерно поверх тёмного шоколада (V2) */}
      <div className="grain-overlay absolute inset-0" aria-hidden="true" />
      <div className="container mx-auto px-4 py-14 relative">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8">
          {/* Brand */}
          <div className="col-span-2 lg:col-span-2">
            <button
              onClick={() => navigate("home")}
              className="flex items-center gap-2 mb-4"
            >
              <img src={brand.logoUrl ?? "/logo.png"} alt={siteConfig.name} className="h-12 w-12 rounded-full object-cover shadow-md ring-1 ring-white/15" />
              {/* W3C: button допускает только phrasing content — span-контейнеры */}
              <span className="text-left leading-tight">
                <span className="logo-text text-lg text-[oklch(0.92_0.012_80)] block">{siteConfig.name}</span>
              </span>
            </button>
            <p className="text-sm text-[oklch(0.70_0.02_65)] mb-4 max-w-xs">
              {siteConfig.description}
            </p>
            <div className="space-y-2.5 text-sm">
              <a
                href={`mailto:${siteConfig.supportEmail}`}
                className="footer-link flex items-center gap-2"
              >
                <Mail className="h-4 w-4" />
                {siteConfig.supportEmail}
              </a>
              {/* Аудит 2026-11-28 (#5): телефон рендерится только если задан
                  NEXT_PUBLIC_SUPPORT_PHONE — без env показываемого фейкового
                  номера «8 (800) 000-00-00» больше нет */}
              {siteConfig.phone && (
                <a
                  href={`tel:${siteConfig.phoneHref}`}
                  className="footer-link flex items-center gap-2"
                >
                  <Phone className="h-4 w-4" />
                  {siteConfig.phone}
                </a>
              )}
              {siteConfig.address && (
                <div className="flex items-center gap-2 text-[oklch(0.70_0.02_65)]">
                  <MapPin className="h-4 w-4" />
                  {siteConfig.address}
                </div>
              )}
            </div>
            {/* Дизайн-ревизия 2026-11-29 (п.2.4/3.5): соц-иконки с hover-подсветкой.
                Telegram — из site-config (есть дефолт t.me/conditera); VK — только
                если задан NEXT_PUBLIC_VK_URL (пустая строка по умолчанию — кнопка
                не рендерится, тот же паттерн, что у телефона без env).
                Lucide не содержит бренд-иконок: Telegram — Send (бумажный
                самолётик), VK — инлайн-SVG фирменного знака.
                Целевые зоны 44×44 (a11y), aria-label, focus-visible-ring. */}
            <div className="mt-4 flex items-center gap-2">
              <a
                href={siteConfig.telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Telegram-канал «Уездный кондитер»"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[oklch(0.85_0.02_75)] transition-all duration-200 hover:scale-110 hover:border-white/30 hover:bg-white/20 hover:text-[oklch(0.92_0.012_80)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Send className="h-5 w-5" aria-hidden="true" />
              </a>
              {siteConfig.vkUrl && (
                <a
                  href={siteConfig.vkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Сообщество ВКонтакте"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[oklch(0.85_0.02_75)] transition-all duration-200 hover:scale-110 hover:border-white/30 hover:bg-white/20 hover:text-[oklch(0.92_0.012_80)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
                    <path d="M13.162 18.994c.609 0 .858-.406.851-.905-.031-1.917.714-2.949 2.059-1.604 1.488 1.488 1.796 2.509 3.603 2.509h3.201c.937 0 1.173-.395.937-.937-.251-.559-1.133-1.631-2.322-2.768-3.684-3.417-4.036-3.92 1.592-7.618 1.391-.921 2.969-2.02 3.974-3.3.516-.652.076-1.438-.543-1.438h-3.527c-.744 0-1.033.451-1.285.878-.845 1.424-2.436 3.481-3.063 3.481-.579 0-.851-.631-.851-1.466V4.993c0-.861-.238-1.466-1.422-1.466h-3.94c-.861 0-1.29.665-1.29 1.243 0 .786.605 1.104 2.375 1.372v4.857c0 1.749-.268 2.069-.942 2.069-1.896 0-4.524-4.293-5.488-6.128-.306-.6-.825-.899-1.412-.899H.479C.19 6.04-.122 6.42.032 7.069c2.009 7.317 6.288 12.19 12.494 12.19h1.21z" />
                  </svg>
                </a>
              )}
            </div>
          </div>

          {/* Link columns */}
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.18em]! text-[oklch(0.92_0.012_80)] mb-4">
                {col.title}
              </h3>
              <ul className="space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.view ? (
                      <SmartNavLink
                        view={link.view}
                        className="footer-link text-sm text-left"
                      >
                        {link.label}
                      </SmartNavLink>
                    ) : (
                      <span className="footer-link text-sm">{link.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {/* Z-brand/CMS: колонка из опубликованных пунктов (location=footer) */}
          {cmsFooterItems.length > 0 && (
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.18em]! text-[oklch(0.92_0.012_80)] mb-4">
                Меню
              </h3>
              <ul className="space-y-2.5">
                {cmsFooterItems.map((item) => (
                  <li key={item.id}>
                    {isExternalCmsHref(item.url) ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="footer-link text-sm"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <button
                        onClick={() => goToCmsFooterItem(item.url)}
                        className="footer-link text-sm text-left"
                      >
                        {item.label}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Payment & social */}
        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
          <div className="flex flex-wrap items-center gap-3 text-xs text-[oklch(0.70_0.02_65)]">
            <span className="font-medium text-[oklch(0.80_0.02_70)]">Принимаем:</span>
            {["Visa", "Mastercard", "Мир", "СБП", "YooKassa"].map((p) => (
              <span
                key={p}
                className="px-2.5 py-1 bg-white/10 border border-white/15 rounded-md text-[11px] font-medium text-[oklch(0.85_0.02_75)]"
              >
                {p}
              </span>
            ))}
          </div>
          <div className="text-xs text-[oklch(0.70_0.02_65)]">
            © {getCopyrightYears()} {siteConfig.name}. Все права защищены.
            {siteConfig.inn && ` ИНН ${siteConfig.inn}.`}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {/* SEO-аудит 2026-12-16 (#5): правовые документы — настоящие ссылки
                на /about?legal=<doc> (about-маршрут передаёт searchParams в
                RouteFallback, view "legal" открывает нужный документ). */}
            <SmartNavLink view="legal" params={{ legal: "privacy" }} className="footer-link">Политика конфиденциальности</SmartNavLink>
            <SmartNavLink view="legal" params={{ legal: "terms" }} className="footer-link">Пользовательское соглашение</SmartNavLink>
            <SmartNavLink view="legal" params={{ legal: "offer" }} className="footer-link">Договор-оферта</SmartNavLink>
            <SmartNavLink view="legal" params={{ legal: "consent" }} className="footer-link">Согласие на обработку ПД</SmartNavLink>
            <SmartNavLink view="legal" params={{ legal: "cookies" }} className="footer-link">Cookies</SmartNavLink>
          </div>
        </div>
      </div>
    </footer>
  );
}
