import {
  MenuData,
  PUBLIC_CATEGORIES_SELECT,
  PUBLIC_PRODUCTS_SELECT,
  normalizeMenuRows,
} from '@/lib/menuService';
import { SyncedStoreSettings } from '@/lib/supabase';
import { getWarsawDateParts } from '@/lib/storeCalendar';
import { categories as defaultCategories, products as defaultProducts } from '@/lib/mockData';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://czjqvocewhucknsrnese.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN6anF2b2Nld2h1Y2tuc3JuZXNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNDE4NTYsImV4cCI6MjEwODkxNzg1Nn0.OTnqNg6TMY8-38KPuqaRzTvZIXC4AoSTPtr0GBhbCaQ';

const isServerSupabaseConfigured = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes('demo-max-sushi')
);

const SUPABASE_HEADERS = {
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
};

/**
 * Серверне кешування меню (categories + products) через Next.js Data Cache (revalidate: 3600с + тег 'menu').
 * Тисячі відвідувачів отримують меню з кешу Vercel без жодного прямого запиту у Supabase.
 * При редагуванні товарів в адмінці кеш миттєво скидається через /api/menu/revalidate.
 */
export async function getCachedMenuData(): Promise<MenuData> {
  if (!isServerSupabaseConfigured) {
    return { categories: defaultCategories, products: defaultProducts };
  }

  try {
    const [categoriesRes, productsRes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/categories?select=${encodeURIComponent(PUBLIC_CATEGORIES_SELECT)}&order=sort_order.asc`,
        {
          headers: SUPABASE_HEADERS,
          next: { revalidate: 3600, tags: ['menu'] },
        }
      ),
      fetch(
        `${SUPABASE_URL}/rest/v1/products?select=${encodeURIComponent(PUBLIC_PRODUCTS_SELECT)}&order=id.asc`,
        {
          headers: SUPABASE_HEADERS,
          next: { revalidate: 3600, tags: ['menu'] },
        }
      ),
    ]);

    if (!categoriesRes.ok || !productsRes.ok) {
      return { categories: defaultCategories, products: defaultProducts };
    }

    const [rawCategories, rawProducts] = await Promise.all([
      categoriesRes.json(),
      productsRes.json(),
    ]);

    const normalized = normalizeMenuRows(
      Array.isArray(rawCategories) ? rawCategories : [],
      Array.isArray(rawProducts) ? rawProducts : []
    );

    return {
      categories: normalized.categories,
      products: normalized.products.filter((p) => p.isAvailable !== false),
    };
  } catch {
    return { categories: defaultCategories, products: defaultProducts };
  }
}

/**
 * Серверне кешування глобальних налаштувань закладу (рядок '__settings__', лише колонка comment).
 * Кешується на 5 хв + миттєво скидається через тег 'store-settings' при змінах в адмінці.
 */
export async function getCachedStoreSettings(): Promise<SyncedStoreSettings | null> {
  if (!isServerSupabaseConfigured) return null;

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/orders?id=eq.__settings__&select=comment`,
      {
        headers: SUPABASE_HEADERS,
        next: { revalidate: 300, tags: ['store-settings'] },
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const raw = rows?.[0]?.comment;
    if (!raw) return null;

    const settings: SyncedStoreSettings = JSON.parse(raw);

    // Автоматичне відновлення прийому замовлень по завершенню робочого дня (лише для 'paused_today')
    const isPausedToday =
      settings.ordersAcceptanceMode === 'paused_today' ||
      (settings.isOrdersPaused && !settings.ordersAcceptanceMode);

    if (isPausedToday) {
      const warsaw = getWarsawDateParts();
      const todayStr = warsaw.dateKey;
      const closingHour = warsaw.weekday === 5 || warsaw.weekday === 6 ? 22 : 21;
      const isPastClosing = warsaw.hours >= closingHour;
      const isNextDay = Boolean(settings.pausedAtDate && settings.pausedAtDate !== todayStr);

      if (isPastClosing || isNextDay) {
        settings.isOrdersPaused = false;
        settings.ordersAcceptanceMode = 'open';
        settings.pausedAtDate = undefined;
      }
    }

    return settings;
  } catch {
    return null;
  }
}
