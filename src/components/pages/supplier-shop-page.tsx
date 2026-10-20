"use client";

/**
 * supplier-shop — B2B-магазин ингредиентов и оборудования.
 *
 * Gate 20 G8.4: страница была ЦЕЛИКОМ на моках (MOCK_SUPPLIERS +
 * MOCK_SUPPLIER_PRODUCTS) с «рабочей» корзиной, фильтрами по поставщикам
 * и ценами. Реального публичного контура каталога поставщиков нет:
 *   • /api/supplier/* — кабинет самого поставщика (роль SUPPLIER, ownership);
 *   • /api/b2b/catalog — оптовые цены витринных товаров для
 *     CORPORATE_CLIENT/WHOLESALER, это не магазин сырья/оборудования.
 * Честное состояние «Раздел в подготовке» БЕЗ фейковых карточек;
 * контур каталога поставщиков — backlog (см. worklog Gate 20).
 * CTA для поставщиков оставлен: это реальный призыв, а не выдуманные данные.
 */
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Package, Store } from "lucide-react";
import { MarketplaceCtaCard } from "@/components/marketplace/marketplace-cta-card";

export function SupplierShopPage() {
  return (
    <div className="container mx-auto px-4 py-6 lg:py-10">
      <div className="mb-6">
        <Badge className="mb-2 bg-emerald-100 text-emerald-800 border-emerald-200">
          <Store className="h-3 w-3 mr-1" />
          B2B-магазин
        </Badge>
        <h1 className="font-display text-2xl lg:text-3xl font-bold mb-2">
          Магазин ингредиентов и оборудования
        </h1>
        <p className="text-muted-foreground">
          Оптовые поставки для кондитеров: мука, шоколад, сливки, ягоды и
          многое другое. Прямые поставки от производителей.
        </p>
      </div>

      {/* Честное пустое состояние (Gate 20 G8.4): каталога поставщиков
          ещё нет — не показываем фейковые товары и корзину */}
      <Card className="p-12 text-center">
        <Package className="h-10 w-10 mx-auto mb-3 text-muted-foreground" aria-hidden />
        <h2 className="font-semibold mb-1">Раздел в подготовке</h2>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          Каталог ингредиентов и оборудования от поставщиков скоро появится.
          Если вы поставщик — оставьте заявку, и мы поможем разместить ваш
          каталог одними из первых.
        </p>
      </Card>

      {/* CTA: зазывалка для поставщиков ингредиентов */}
      <MarketplaceCtaCard
        badge="Для поставщиков и производителей"
        title="Вы поставляете ингредиенты, сырьё или упаковку?"
        description="Продавайте кондитерам напрямую: оптовые цены, повторные заказы из личного кабинета, складской учёт и готовая аудитория из тысяч домашних и студийных кондитеров. Комиссия — от 4%."
        primaryLabel="Присоединиться и разместить каталог"
        secondaryLabel="Условия для поставщиков"
        secondaryView="for-suppliers"
      />
    </div>
  );
}
