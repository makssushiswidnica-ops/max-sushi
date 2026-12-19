import React from 'react';
import { HeroBanner } from '@/components/layout/HeroBanner';
import { MenuCatalog } from '@/components/menu/MenuCatalog';
import { getCachedMenuData, getCachedStoreSettings } from '@/lib/serverMenuCache';

// Серверне ISR-кешування сторінки каталогу (миттєво оновлюється через /api/menu/revalidate при змінах в адмінці)
export const revalidate = 300;

export default async function CatalogPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  await params; // Валідація Promise параметрів Next.js 15/16
  const [menuData, storeSettings] = await Promise.all([
    getCachedMenuData(),
    getCachedStoreSettings(),
  ]);

  const initialDeliverySettings = storeSettings
    ? {
        cityFreeThreshold: storeSettings.cityFreeThreshold,
        cityStandardFee: storeSettings.cityStandardFee,
        suburb10kmFee: storeSettings.suburb10kmFee,
        maxDeliveryKm: storeSettings.maxDeliveryKm,
      }
    : undefined;

  return (
    <div>
      <HeroBanner
        initialFreeThreshold={initialDeliverySettings?.cityFreeThreshold}
        initialDeliverySettings={initialDeliverySettings}
      />
      <MenuCatalog
        initialCategories={menuData.categories}
        initialProducts={menuData.products}
      />
    </div>
  );
}
