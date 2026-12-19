import type { Metadata } from "next";
import { Geist, Geist_Mono, Neucha } from "next/font/google";
import localFont from "next/font/local";
import Script from "next/script";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { QueryProvider } from "@/components/query-provider";
import { SupabaseAuthSync } from "@/components/layout/supabase-auth-sync";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { BrandThemeApplier } from "@/components/cms/brand-theme-applier";
import { PushNotificationManager } from "@/components/pwa/push-notification-manager";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";

// NEW v2.0 — глобальный AI-помощник (FAB внизу справа для авторизованных)
import { AIAssistantWidget } from "@/components/ai/ai-assistant-widget";
// П.24: Schema.org — Organization и WebSite на каждой странице
import { siteConfig } from "@/lib/site-config";
import { JsonLd, organizationJsonLd, websiteJsonLd } from "@/lib/schema-org";
import { APP_URL } from "@/lib/app-url";

// Brokgauz & Efron — фирменный шрифт заголовков «Уездного кондитера»
// (классическая русская энциклопедическая антиква, дарит аутентичный
// дореволюционный кондитерский колорит).
//
// 2026-12-05 (указание владельца): в проект загружена и ПРЯМАЯ гарнитура
// Regular (upload/Brokgauz_amp_Efron-Regular.ttf → src/app/fonts/) — теперь
// семейство содержит оба начертания:
//   - normal → Brokgauz_amp_Efron-Regular.ttf (базовый стиль заголовков)
//   - italic → Brokgauz_amp_Efron-Italic.ttf  (курсивный вариант)
// Как изменить шрифты заголовков (ЕДИНАЯ ТОЧКА — globals.css):
//   :root { --heading-style: normal; }  → прямая антиква (по умолчанию)
//   :root { --heading-style: italic; }  → курсивная антиква (как раньше)
// Замена самой гарнитуры: подменить файл(ы) в src/app/fonts/ и src-пути ниже.
const brokgauz = localFont({
  src: [
    {
      path: "./fonts/Brokgauz_amp_Efron-Regular.ttf",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/Brokgauz_amp_Efron-Italic.ttf",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-display",
  display: "swap",
});

// TriodPostnaja Medium — фирменный шрифт названия бренда «Уездный кондитер».
// Старославянская полунаклонная «постная» антиква — аутентичный православный
// книжный стиль, отлично ложится на дореволюционную тему проекта.
const triod = localFont({
  src: "./fonts/TriodPostnaja-Medium.ttf",
  variable: "--font-brand",
  display: "swap",
  weight: "500",
  style: "normal",
});

const neucha = Neucha({
  variable: "--font-script",
  subsets: ["latin", "cyrillic"],
  weight: ["400"],
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Идентификатор счётчика Яндекс.Метрики — тот же, что в lib/yandex-metrika.ts.
// Z-analytics (2026-12, указание владельца): id 111432662 задан как ДЕФОЛТ —
// раньше env по умолчанию был пуст и счётчик вообще не рендерился.
// Пустая строка в env (NEXT_PUBLIC_YANDEX_METRIKA_ID="") по-прежнему отключает счётчик.
const METRIKA_ID = process.env.NEXT_PUBLIC_YANDEX_METRIKA_ID || "111432662";
// GTM-контейнер Google Analytics 4 (указание владельца, 2026-12).
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID || "GTM-NBFSHZG5";
// VK Pixel (ретаргетинг) (указание владельца, 2026-12).
const VK_PIXEL_ID = process.env.NEXT_PUBLIC_VK_PIXEL_ID || "882408489";

// SEO-аудит conditera.ru (2026-12-16): title/description главной и дефолты
// для всех страниц. Тексты синхронизированы с src/lib/seo-pages.ts (ключ ""
// — главная): #2/#3 — до фикса этот же title/description отдавался на КАЖДОЙ
// странице; #6 — description теперь развёрнут и != title (CTA + преимущества).
// Дефолт layout'а видят только маршруты без собственного metadata.
const SEO_HOME = `${siteConfig.name} — торты и десерты от частных кондитеров России`;
const SEO_HOME_DESCRIPTION =
  "Закажите домашние торты и десерты у проверенных частных кондитеров по всей России. Конструктор тортов, безопасные платежи с эскроу, доставка в ваш город — заходите и выбирайте!";

export const metadata: Metadata = {
  // SEO: единый источник абсолютного URL — src/lib/app-url.ts.
  // Аудит 2026-11-28 (#2): env-переменная имела приоритет над prod-защитой,
  // из-за чего без заданной переменной schema.org/og-URL уезжали на localhost.
  // Теперь: env → если нет, prod = https://conditera.ru, dev = localhost.
  metadataBase: new URL(APP_URL),
  manifest: "/manifest.webmanifest",
  title: SEO_HOME,
  description: SEO_HOME_DESCRIPTION,
  keywords: [
    siteConfig.name,
    "маркетплейс тортов",
    "частные кондитеры",
    "домашние кондитеры",
    "конструктор тортов",
    "заказать торт онлайн",
    "заказ торта",
    "десерты на заказ",
    "торт на заказ с доставкой",
  ],
  authors: [{ name: siteConfig.name }],
  robots: { index: true, follow: true },
  alternates: {
    canonical: "/",
    // Аудит #7 (hreflang): сайт русскоязычный, ориентирован на Россию.
    // Наследуется всеми страницами, переопределяется в pageMetadata().
    languages: {
      "ru-RU": "/",
      ru: "/",
      "x-default": "/",
    },
  },
  icons: {
    icon: "/favicon.png",
    apple: "/favicon.png",
  },
  openGraph: {
    title: SEO_HOME,
    description: SEO_HOME_DESCRIPTION,
    siteName: siteConfig.name,
    type: "website",
    url: "/",
    images: ["/logo.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: SEO_HOME,
    description: SEO_HOME_DESCRIPTION,
    images: ["/logo.png"],
  },
};

// Аудит 2026-11-28 (#6): дефолтный Cache-Control статически сгенерированных
// страниц — s-maxage=31536000 (год). CDN замораживает SPA-оболочку, и краулеры
// видят вечную «Загрузку…» (наблюдалось на conditera.ru). revalidate=60 делает
// все статические страницы ISR с s-maxage=60; подстраховка — тот же
// Cache-Control в src/proxy.ts. Динамические маршруты (cookies/headers/API)
// остаются динамическими, поведение не меняется.
export const revalidate = 60;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" suppressHydrationWarning data-scroll-behavior="smooth">
      <body
        className={`${brokgauz.variable} ${triod.variable} ${neucha.variable} ${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {/* MULTI-THEME (указание владельца, 2026-12): миграция старого
            zustand-ключа conditera-storage.theme → next-themes (localStorage
            «theme») + применение сохранённой цветовой схемы (data-theme) ДО
            гидрации — без вспышки светлой темы (FOUC). Первый ребёнок body:
            выполняется раньше скрипта next-themes ниже по дереву. */}
        <Script id="theme-migration" strategy="beforeInteractive">
          {`
            (function(){
              try {
                if (!localStorage.getItem('theme')) {
                  var raw = localStorage.getItem('conditera-storage');
                  if (raw) {
                    var t = (JSON.parse(raw).state || {}).theme;
                    if (t === 'dark' || t === 'light') localStorage.setItem('theme', t);
                  }
                }
                var s = localStorage.getItem('conditera-theme-scheme');
                if (s && ['ruby','honey','mint','lavender','cocoa'].indexOf(s) !== -1) {
                  document.documentElement.setAttribute('data-theme', s);
                }
              } catch (e) {}
            })();
          `}
        </Script>
        {/* П.24: Schema.org Organization + WebSite — на каждой странице,
            чтобы Google показывал лого, контакты и sitelinks search box в выдаче */}
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />

        {/* Z-brand: применение бренд-настроек (акцент/лого) из опубликованного
            CMS-документа на всех маршрутах. Ничего не рендерит. */}
        <BrandThemeApplier />

        {/* Яндекс Метрика — счётчик 111432662 (как в lib/yandex-metrika.ts).
            Фикс: раньше в tag.js подставлялся NEXT_PUBLIC_YANDEX_METRIKA (без _ID)
            -> id=undefined и CSP-ошибки, если env задан только с суффиксом _ID. */}
        {METRIKA_ID && (
          <>
            <Script id="yandex-metrika" strategy="afterInteractive">
              {`
                (function(m,e,t,r,i,k,a){
                    m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
                    m[i].l=1*new Date();
                    for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}
                    k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
                })(window, document,'script','https://mc.yandex.ru/metrika/tag.js?id=${METRIKA_ID}', 'ym');

                ym(${METRIKA_ID}, 'init', {
                  ssr: true,
                  webvisor: true,
                  clickmap: true,
                  ecommerce: "dataLayer",
                  referrer: document.referrer,
                  url: location.href,
                  accurateTrackBounce: true,
                  trackLinks: true
                });
              `}
            </Script>
            <noscript>
              <div>
                <img
                  src={`https://mc.yandex.ru/watch/${METRIKA_ID}`}
                  style={{ position: "absolute", left: "-9999px" }}
                  alt=""
                />
              </div>
            </noscript>
          </>
        )}

        {/* Google Tag Manager (GTM-NBFSHZG5) — контейнер GA4. Стандартный
            сниппет: инициализация dataLayer + загрузка gtm.js. Noscript-фрейм
            покрыт CSP frame-src (www.googletagmanager.com). */}
        {GTM_ID && (
          <>
            <Script id="google-tag-manager" strategy="afterInteractive">
              {`
                (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;
                j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
                f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');
              `}
            </Script>
            <noscript>
              <iframe
                src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
                height="0"
                width="0"
                style={{ display: "none", visibility: "hidden" }}
                title="Google Tag Manager"
              />
            </noscript>
          </>
        )}

        {/* VK Pixel (882408489) — ретаргетинг ВКонтакте. Стандартный сниппет
            openapi.js → VK.Retargeting.Init + стартовый Hit. Noscript-пиксель
            vk.com/rtrg покрыт img-src https:. */}
        {VK_PIXEL_ID && (
          <>
            <Script id="vk-pixel" strategy="afterInteractive">
              {`
                !function(){var t=document.createElement("script");t.type="text/javascript";
                t.async=!0;t.src="https://vk.com/js/api/openapi.js?169";
                t.onload=function(){VK.Retargeting.Init("${VK_PIXEL_ID}");VK.Retargeting.Hit();
                };document.head.appendChild(t)}();
              `}
            </Script>
            <noscript>
              <img
                src={`https://vk.com/rtrg?p=${VK_PIXEL_ID}`}
                style={{ position: "fixed", left: "-999px" }}
                alt=""
              />
            </noscript>
          </>
        )}

        {/* next-themes: режим light/dark/system (класс .dark на <html>,
            инлайн-анти-FOUC скрипт, выбор персистится в localStorage «theme»).
            Схемы (data-theme) переключаются независимо в theme-scheme.ts. */}
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <QueryProvider>
            {/* StoreHydrator (origin/main): Zustand localStorage-гидрация до
                первого рендера клиента. SupabaseAuthSync здесь НЕ дублируем —
                единственный инстанс ниже (аудит 2026-12-12: двойная
                синхронизация давала гонки сессии). */}
            <StoreHydrator />
            <ServiceWorkerRegister />
            <PushNotificationManager />
            {children}
            <Toaster />
            <SonnerToaster position="top-right" richColors />
            {/* NEW v2.0 — глобальный AI-помощник для авторизованных пользователей */}
            <AIAssistantWidget />
            {/* Z-2026-11-16 (auth-recovery): сверка сессии с сервером на КАЖДОЙ
                странице, не только /dashboard. Раньше persist-пользователь zustand
                («conditera-storage») выживал после logout в другой вкладке,
                server-side блокировки или истечения JWT — шапка показывала
                аватар без сессии, а первая мутация падала 401.
                SupabaseAuthSync на boot вызывает /api/auth/session и
                setSupabaseUser(null) при отсутствии сессии. */}
            <SupabaseAuthSync />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
