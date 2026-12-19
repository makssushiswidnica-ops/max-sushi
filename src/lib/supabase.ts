import { createClient } from '@supabase/supabase-js';
import { Order, FirstOrderPromo, BirthdayPromo, EventCombosPromo, OrdersAcceptanceMode, StoreCalendarConfig } from '@/types';
import { getWarsawDateParts } from '@/lib/storeCalendar';

// Отримуємо змінні оточення для проєкту Maks Sushi на Supabase
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://czjqvocewhucknsrnese.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN6anF2b2Nld2h1Y2tuc3JuZXNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNDE4NTYsImV4cCI6MjEwODkxNzg1Nn0.OTnqNg6TMY8-38KPuqaRzTvZIXC4AoSTPtr0GBhbCaQ';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('demo-max-sushi')
);

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

/**
 * Надійна відправка сповіщення про нове замовлення в Telegram-групу з автоматичними повторними спробами (retry)
 * та прапорцем keepalive для гарантованої доставки навіть при закритті вкладки.
 */
export async function notifyTelegramOrder(
  order: Order,
  options?: { force?: boolean; source?: string; maxRetries?: number }
): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const maxRetries = options?.maxRetries ?? 3;
  const isForce = Boolean(options?.force);
  const source = options?.source || 'client';

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch('/api/telegram/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order,
          force: isForce,
          source,
          attempt,
        }),
        keepalive: true,
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.ok) {
          return true;
        }
        console.warn(`Telegram notify attempt ${attempt} returned non-ok payload:`, data);
      } else {
        console.warn(`Telegram notify attempt ${attempt} HTTP status ${res.status}`);
      }
    } catch (err: any) {
      console.warn(`Telegram notify attempt ${attempt} network error:`, err?.message || err);
    }

    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }

  return false;
}

export interface OrderAntiSpamMeta {
  hp?: string;
  elapsedMs?: number;
}

/**
 * Зберігає оформлене замовлення через захищений серверний API (/api/orders/create)
 * із резервним fallback та локальною історією
 */
export async function createOrder(
  order: Order,
  antiSpam?: OrderAntiSpamMeta
): Promise<{
  success: boolean;
  orderId: string;
  error?: string;
  errorCode?: string;
  silentDrop?: boolean;
  duplicate?: boolean;
}> {
  try {
    let savedToServer = false;
    let resolvedOrderId = order.id;

    if (typeof window !== 'undefined' && isSupabaseConfigured) {
      try {
        const res = await fetch('/api/orders/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order, antiSpam }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok && data?.success) {
          // Тихе відхилення бота: не пишемо в localStorage і НЕ спамимо в Telegram
          if (data?.silentDrop) {
            return { success: true, orderId: order.id, silentDrop: true };
          }
          // Анти-дубль за 30с: замовлення вже збережено й надіслано в Telegram
          if (data?.duplicate) {
            return { success: true, orderId: data.orderId || order.id, duplicate: true };
          }
          savedToServer = true;
          resolvedOrderId = data.orderId || order.id;
        } else if (res.status === 429 || res.status === 400 || res.status === 403) {
          return {
            success: false,
            orderId: order.id,
            error: data?.error || 'Order rejected',
            errorCode: data?.errorCode || (res.status === 429 ? 'rateLimited' : 'invalidOrder'),
          };
        } else if (res.status !== 503) {
          console.warn('Server order creation notice:', data?.error || res.status);
        }
      } catch (e) {
        console.warn('Server /api/orders/create network notice:', e);
      }
    }

    // Резервний прямий запис (працює лише якщо серверний ключ ще не налаштований, напр. локально)
    if (!savedToServer && isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('orders')
        .insert([
          {
            id: order.id,
            customer_name: order.name,
            phone: order.phone,
            delivery_method: order.deliveryMethod,
            address: order.address,
            payment_method: order.paymentMethod,
            items: order.items,
            subtotal: order.subtotal,
            delivery_fee: order.deliveryFee,
            total: order.total,
            comment: order.comment,
            timing_type: order.timingType,
            scheduled_time: order.scheduledTime,
            scheduled_date: order.scheduledDate,
            persons_count: order.personsCount ?? 1,
            change_from: order.changeFrom,
            status: order.status,
            created_at: order.createdAt,
            accepted_at: (order as any).accepted_at || (order as any).acceptedAt,
          },
        ])
        .select('id')
        .single();

      if (error) {
        console.warn('Supabase full insert notice, attempting compatible insert:', error.message);

        // Сумісний інсерт для таблиць, де ще не виконано ALTER TABLE
        const timingNote = order.timingType === 'scheduled' && order.scheduledTime
          ? `[НА ЧАС: ${order.scheduledTime}] `
          : '';
        const chopsticksNote = typeof order.personsCount === 'number'
          ? `[ПАЛИЧКИ: ${order.personsCount}] `
          : '';
        const combinedComment = `${timingNote}${chopsticksNote}${order.comment || ''}`.trim();

        const { data: fallbackData, error: fallbackError } = await supabase
          .from('orders')
          .insert([
            {
              id: order.id,
              customer_name: order.name,
              phone: order.phone,
              delivery_method: order.deliveryMethod,
              address: order.address,
              payment_method: order.paymentMethod,
              items: order.items,
              subtotal: order.subtotal,
              delivery_fee: order.deliveryFee,
              total: order.total,
              comment: combinedComment,
              status: order.status,
              created_at: order.createdAt,
            },
          ])
          .select('id')
          .single();

        if (fallbackError) {
          console.warn('Supabase fallback insert error:', fallbackError.message);
        } else if (fallbackData) {
          savedToServer = true;
          resolvedOrderId = fallbackData.id;
        }
      } else if (data) {
        savedToServer = true;
        resolvedOrderId = data.id;
      }
    }

    // Зберігаємо також у LocalStorage як історію замовлень клієнта
    if (typeof window !== 'undefined') {
      const existingHistory = JSON.parse(localStorage.getItem('max-sushi-orders') || '[]');
      existingHistory.unshift(order);
      localStorage.setItem('max-sushi-orders', JSON.stringify(existingHistory.slice(0, 20)));
      window.dispatchEvent(new CustomEvent('max-sushi-new-order', { detail: order }));
    }

    notifyTelegramOrder(order);
    return { success: true, orderId: resolvedOrderId };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown order error';
    console.error('Error creating order:', message);
    return { success: true, orderId: order.id }; // повертаємо успіх для клієнта
  }
}

export interface SyncedStoreSettings {
  isOrdersPaused?: boolean;
  ordersAcceptanceMode?: OrdersAcceptanceMode;
  prepWaitTimeMinutes?: number;
  pausedAtDate?: string; // YYYY-MM-DD
  cityFreeThreshold?: number;
  cityStandardFee?: number;
  suburb10kmFee?: number;
  maxDeliveryKm?: number;
  firstOrderPromo?: FirstOrderPromo;
  birthdayPromo?: BirthdayPromo;
  eventCombosPromo?: EventCombosPromo;
  storeCalendar?: StoreCalendarConfig;
  giftPromo?: {
    enabled: boolean;
    minAmount: number;
    productId: string;
  };
}

/**
 * Отримує глобальні системні налаштування магазину з Supabase (синхронізація між усіма пристроями)
 * Автоматично відновлює прийом замовлень по завершенню робочого дня або наступного ранку
 * (тільки для режиму "пауза на сьогодні", але не при повному закритті / відпустці).
 */
export async function fetchStoreSettings(): Promise<SyncedStoreSettings | null> {
  try {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase
      .from('orders')
      .select('comment')
      .eq('id', '__settings__')
      .maybeSingle();

    if (error || !data?.comment) return null;
    const settings: SyncedStoreSettings = JSON.parse(data.comment);

    // Автоматичне відновлення прийому замовлень по завершенню робочого дня:
    // Пт, Сб заклад працює до 22:00, інші дні до 21:00.
    // Скидається ТІЛЬКИ режим "пауза на сьогодні" (paused_today). Повне закриття (closed) не скидається!
    const isPausedToday = settings.ordersAcceptanceMode === 'paused_today' ||
      (settings.isOrdersPaused && !settings.ordersAcceptanceMode);

    if (isPausedToday) {
      const warsaw = getWarsawDateParts();
      const todayStr = warsaw.dateKey;
      const closingHour = (warsaw.weekday === 5 || warsaw.weekday === 6) ? 22 : 21;
      const isPastClosing = warsaw.hours >= closingHour;
      const isNextDay = Boolean(settings.pausedAtDate && settings.pausedAtDate !== todayStr);

      if (isPastClosing || isNextDay) {
        settings.isOrdersPaused = false;
        settings.ordersAcceptanceMode = 'open';
        settings.pausedAtDate = undefined;
      }
    }

    return settings;
  } catch (e) {
    console.warn('Failed to fetch store settings:', e);
    return null;
  }
}

/**
 * Зберігає глобальні системні налаштування магазину в Supabase для миттєвої синхронізації
 */
export async function saveStoreSettings(settings: Partial<SyncedStoreSettings>): Promise<boolean> {
  try {
    if (!isSupabaseConfigured) return false;

    // Читаємо існуючі налаштування напряму без рекурсивного виклику fetchStoreSettings
    const { data: existingData } = await supabase
      .from('orders')
      .select('comment')
      .eq('id', '__settings__')
      .maybeSingle();

    let current: SyncedStoreSettings = {};
    if (existingData?.comment) {
      try {
        current = JSON.parse(existingData.comment);
      } catch {}
    }

    // Синхронізуємо прапорці паузи та дату
    const updates: Partial<SyncedStoreSettings> = { ...settings };

    if (settings.ordersAcceptanceMode === 'paused_today') {
      updates.isOrdersPaused = true;
      updates.pausedAtDate = getWarsawDateParts().dateKey;
    } else if (settings.ordersAcceptanceMode === 'closed') {
      updates.isOrdersPaused = true;
      updates.pausedAtDate = undefined; // Повне закриття не прив'язується до дати і не скидається автоматично
    } else if (settings.ordersAcceptanceMode === 'open') {
      updates.isOrdersPaused = false;
      updates.pausedAtDate = undefined;
    } else if (settings.isOrdersPaused === true) {
      updates.ordersAcceptanceMode = updates.ordersAcceptanceMode || 'paused_today';
      updates.pausedAtDate = getWarsawDateParts().dateKey;
    } else if (settings.isOrdersPaused === false) {
      updates.ordersAcceptanceMode = 'open';
      updates.pausedAtDate = undefined;
    }

    const merged = { ...current, ...updates };

    // Спершу оновлюємо існуючий рядок '__settings__' через UPDATE, щоб уникнути конфліктів RLS на INSERT
    const { error: updateError, data: updateData } = await supabase
      .from('orders')
      .update({
        comment: JSON.stringify(merged),
        status: 'system',
      })
      .eq('id', '__settings__')
      .select('id');

    const triggerSettingsRevalidate = async () => {
      if (typeof window === 'undefined') return;
      try {
        const { data: sessData } = await supabase.auth.getSession();
        const token = sessData?.session?.access_token;
        if (!token) return;
        await fetch('/api/menu/revalidate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ scope: 'settings' }),
        });
      } catch {}
    };

    if (!updateError && updateData && updateData.length > 0) {
      triggerSettingsRevalidate();
      return true;
    }

    // Якщо рядка ще не було створено — виконуємо upsert
    const { error } = await supabase.from('orders').upsert({
      id: '__settings__',
      customer_name: '__SYSTEM_SETTINGS__',
      phone: '000000000',
      delivery_method: 'delivery',
      payment_method: 'cash',
      status: 'system',
      comment: JSON.stringify(merged),
      total: 0,
      subtotal: 0,
      items: [],
    });
    if (!error) {
      triggerSettingsRevalidate();
    }
    return !error;
  } catch (e) {
    console.warn('Failed to save store settings:', e);
    return false;
  }
}
