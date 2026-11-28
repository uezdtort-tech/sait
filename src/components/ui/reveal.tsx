"use client";

/**
 * Reveal — появление блока при скролле (аудит conditera.ru 2026-11-28,
 * предложение №5 «fade-in анимации при скролле»).
 *
 * Принципы (важно после аудита №1 про SSR):
 *  - SSR/no-JS безопасно: контент рендерится видимым; прятать его может
 *    ТОЛЬКО эффект на клиенте при активном JS. Краулеры и скринридеры
 *    без JS видят страницу целиком.
 *  - Above-the-fold не анимируется: если блок уже виден при монтировании
 *    (верхние 85% экрана) — никакого мигания при гидрации.
 *  - prefers-reduced-motion: reduce — анимация полностью отключается.
 *  - Переиспользует существующую анимацию .fade-up из globals.css
 *    (та же кривая/длительность, что у заголовков страниц).
 */

import { useEffect, useRef, type ReactNode } from "react";

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** aria-label / role пробрасываются наружу при необходимости */
  "aria-label"?: string;
}

export function Reveal({ children, className, ...rest }: RevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Нет JS-API или пользователь просил меньше движения — показываем как есть.
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Анимируем только блоки, изначально находящиеся ниже первого экрана.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.85) return;

    el.style.opacity = "0";

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.style.opacity = "";
            el.classList.add("fade-up");
            io.disconnect();
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );
    io.observe(el);

    return () => {
      io.disconnect();
      el.style.opacity = "";
    };
  }, []);

  return (
    <div ref={ref} className={className} {...rest}>
      {children}
    </div>
  );
}
