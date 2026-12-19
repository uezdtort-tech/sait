import { APP_URL } from "@/lib/app-url";

export const siteMetadata = {
  title: {
    template: "%s | Уездный кондитер",
    default: "Уездный кондитер — торты и десерты от частных кондитеров",
  },
  description:
    "Заказывайте домашние торты и десерты напрямую у проверенных кондитеров России. Конструктор тортов, безопасные платежи с эскроу, доставка в ваш город.",
  keywords: [
    "Уездный кондитер",
    "торты на заказ",
    "частные кондитеры",
    "конструктор тортов",
    "домашние десерты",
    "доставка тортов",
    "кондитерская Россия",
    "заказ торта онлайн",
  ],
  authors: [{ name: "Уездный кондитер", url: "https://conditera.ru" }],
  creator: "Уездный кондитер",
  publisher: "Уездный кондитер",
  robots: "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
  openGraph: {
    title: "Уездный кондитер — торты и десерты от частных кондитеров",
    description:
      "Заказывайте домашние торты и десерты напрямую у проверенных кондитеров России. Конструктор тортов, безопасные платежи с эскроу, доставка в ваш город.",
    url: "https://conditera.ru",
    siteName: "Уездный кондитер",
    locale: "ru_RU",
    alternateLocale: ["ru"],
    type: "website",
    images: [
      {
        url: "https://conditera.ru/logo.png",
        width: 1200,
        height: 630,
        alt: "Уездный кондитер — логотип",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Уездный кондитер — торты и десерты от частных кондитеров",
    description:
      "Заказывайте домашние торты и десерты напрямую у проверенных кондитеров России.",
    images: ["https://conditera.ru/logo.png"],
    creator: "@conditera",
  },
  alternates: {
    canonical: "https://conditera.ru",
    languages: {
      ru: "https://conditera.ru",
      "ru-RU": "https://conditera.ru",
    },
  },
};
