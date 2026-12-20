import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  getCustomerSessionFromRequest,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
  getClientIp,
  checkServerRateLimit,
} from '@/lib/serverSupabase';
import { getCachedMenuData, getCachedStoreSettings } from '@/lib/serverMenuCache';
import {
  getCalendarDayStatus,
  getWarsawDateParts,
  isCalendarDaySelectable,
  normalizeStoreCalendar,
  resolveScheduledDateKey,
} from '@/lib/storeCalendar';

export const dynamic = 'force-dynamic';

const MIN_FORM_FILL_MS = 1200; // Людина фізично не заповнить/не надішле форму швидше 1.2 сек
const PHONE_LIMIT_WINDOW_MS = 10 * 60_000; // 10 хвилин
const MAX_ORDERS_PER_PHONE_WINDOW = 3; // Макс 3 замовлення за 10 хв на 1 номер телефону
const DUPLICATE_GUARD_WINDOW_MS = 30_000; // Анти-дубль ідентичного замовлення за 30 сек

const TRIVIAL_PHONE_SEQUENCES = new Set([
  '123456789',
  '987654321',
  '012345678',
  '123123123',
  '111222333',
]);

function isPlausiblePhoneNumber(rawPhone: unknown): boolean {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return false;
  const last9 = digits.slice(-9);
  // Відсікаємо очевидне бот-сміття: 111111111, 000000000, 123456789 тощо (без блокування +380 / +49 / +48)
  if (/^(\d)\1{8}$/.test(last9)) return false;
  if (TRIVIAL_PHONE_SEQUENCES.has(last9)) return false;
  return true;
}

function isAllowedOrigin(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== 'production') return true;
  const origin = req.headers.get('origin');
  if (!origin) return true; // Не блокуємо клієнтів зі специфічними проксі/приватними браузерами без Origin
  try {
    const originHost = new URL(origin).hostname.toLowerCase();
    const reqHost = req.nextUrl.hostname.toLowerCase();
    return (
      originHost === reqHost ||
      originHost === 'maks-sushi.pl' ||
      originHost.endsWith('.maks-sushi.pl') ||
      originHost.endsWith('.vercel.app')
    );
  } catch {
    return false;
  }
}

/**
 * Серверне створення замовлення (тихий багаторівневий анти-бот захист:
 * Origin check, Honeypot, Time-trap 1.2s, валідація телефону, IP + DB Rate Limit, анти-дубль 30с, перевірка ціни)
 */
export async function POST(req: NextRequest) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden origin', errorCode: 'forbiddenOrigin' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const order = body?.order;
    const antiSpam = body?.antiSpam;

    // 1. Honeypot: якщо приховане поле заповнене — віддаємо фейковий 200 OK і НЕ записуємо в БД
    if (typeof antiSpam?.hp === 'string' && antiSpam.hp.trim().length > 0) {
      return NextResponse.json({
        success: true,
        orderId: String(order?.id || 'MS-000000'),
        silentDrop: true,
      });
    }

    // 2. Time-trap (1.2 сек, рахується по годиннику клієнта — без похибки часових поясів)
    if (
      typeof antiSpam?.elapsedMs === 'number' &&
      Number.isFinite(antiSpam.elapsedMs) &&
      antiSpam.elapsedMs >= 0 &&
      antiSpam.elapsedMs < MIN_FORM_FILL_MS
    ) {
      return NextResponse.json({
        success: true,
        orderId: String(order?.id || 'MS-000000'),
        silentDrop: true,
      });
    }

    // 3. IP Rate Limit: макс. 5 замовлень за 10 хвилин з однієї IP-адреси
    const ip = getClientIp(req);
    if (!checkServerRateLimit(`order_create:${ip}`, 5, PHONE_LIMIT_WINDOW_MS)) {
      return NextResponse.json(
        { success: false, error: 'Too many orders, please wait.', errorCode: 'rateLimited' },
        { status: 429 }
      );
    }

    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ success: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    if (
      !order ||
      typeof order !== 'object' ||
      !order.id ||
      String(order.id).trim() === '__settings__' ||
      !String(order.name || '').trim() ||
      !Array.isArray(order.items) ||
      order.items.length === 0 ||
      order.items.length > 80
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid order payload', errorCode: 'invalidOrder' },
        { status: 400 }
      );
    }

    // 4. Валідація номера телефону (пропускає +48/+380/+49, відсікає сміття на кшталт 111111111)
    if (!isPlausiblePhoneNumber(order.phone)) {
      return NextResponse.json(
        { success: false, error: 'Invalid phone number', errorCode: 'invalidPhone' },
        { status: 400 }
      );
    }

    const orderId = String(order.id).trim();
    const numericSubtotal = Number(order.subtotal || 0);
    const numericDeliveryFee = Math.max(0, Number(order.deliveryFee ?? 0));
    const numericTotal = Number(order.total || 0);

    if (!Number.isFinite(numericSubtotal) || !Number.isFinite(numericTotal) || numericTotal < 0) {
      return NextResponse.json(
        { success: false, error: 'Invalid order amounts', errorCode: 'invalidOrder' },
        { status: 400 }
      );
    }

    // 4.5. Серверна перевірка календаря закладу (заборонені дати, режим "Тільки на сьогодні", повне закриття)
    try {
      const liveSettings = await getCachedStoreSettings();
      if (liveSettings) {
        const mode = liveSettings.ordersAcceptanceMode || (liveSettings.isOrdersPaused ? 'paused_today' : 'open');
        if (mode === 'closed') {
          return NextResponse.json(
            { success: false, error: 'Store is currently closed', errorCode: 'storeClosed' },
            { status: 400 }
          );
        }

        const cal = normalizeStoreCalendar(liveSettings.storeCalendar);
        const todayKey = getWarsawDateParts().dateKey;
        const targetDateKey =
          order.timingType === 'scheduled'
            ? resolveScheduledDateKey(order.scheduledDate)
            : todayKey;

        if (cal.onlyTodayMode && targetDateKey > todayKey) {
          return NextResponse.json(
            { success: false, error: 'Only same-day orders are accepted today', errorCode: 'onlyTodayMode' },
            { status: 400 }
          );
        }

        const dayStatus = getCalendarDayStatus(targetDateKey, cal, {
          isTodayPaused: mode === 'paused_today',
          isStoreClosed: false,
        });

        if (!isCalendarDaySelectable(dayStatus)) {
          return NextResponse.json(
            { success: false, error: 'Selected date is closed for online orders', errorCode: 'dateClosed' },
            { status: 400 }
          );
        }
      }
    } catch {
      // Якщо налаштування тимчасово недоступні — не блокуємо чесне замовлення
    }

    // 5. DB-backed Rate Limit по номеру телефону (працює між усіма serverless-інстансами Vercel)
    //    + Анти-дубль ідентичного замовлення за останні 30 секунд
    const phoneLast9 = extractPhoneLast9(order.phone);
    if (phoneLast9) {
      try {
        const tenMinAgoIso = new Date(Date.now() - PHONE_LIMIT_WINDOW_MS).toISOString();
        const { data: recentByPhone } = await adminDb
          .from('orders')
          .select('id,total,created_at')
          .neq('id', '__settings__')
          .neq('status', 'cancelled')
          .ilike('phone', buildPhoneIlikePatternServer(phoneLast9))
          .gte('created_at', tenMinAgoIso)
          .order('created_at', { ascending: false })
          .limit(5);

        if (Array.isArray(recentByPhone) && recentByPhone.length > 0) {
          const nowMs = Date.now();
          const recentDuplicate = recentByPhone.find((r: any) => {
            const createdMs = new Date(r.created_at).getTime();
            const sameTotal = Math.abs(Number(r.total || 0) - numericTotal) < 0.01;
            return !isNaN(createdMs) && nowMs - createdMs <= DUPLICATE_GUARD_WINDOW_MS && sameTotal;
          });

          if (recentDuplicate) {
            return NextResponse.json({
              success: true,
              orderId: recentDuplicate.id,
              duplicate: true,
            });
          }

          if (recentByPhone.length >= MAX_ORDERS_PER_PHONE_WINDOW) {
            return NextResponse.json(
              {
                success: false,
                error: 'Too many orders from this phone number',
                errorCode: 'rateLimited',
              },
              { status: 429 }
            );
          }
        }
      } catch {
        // Не блокуємо реального клієнта при тимчасовому збої перевірки
      }
    }

    // Базова серверна перевірка ціни по актуальному каталогу меню (захист від підміни total=1 zł)
    try {
      const menu = await getCachedMenuData();
      const catalogMap = new Map(menu.products.map((p) => [p.id, p]));
      let minCatalogSum = 0;

      for (const item of order.items) {
        if (item?.isGift) continue;
        const qty = Math.max(1, Math.min(50, Number(item?.quantity || 1)));
        const prod = item?.product;
        if (!prod?.id) continue;

        // Для комбо-наборів сумуємо базові страви всередині набору з урахуванням макс. знижки
        if (prod.isEventCombo && Array.isArray(prod.comboComponents) && prod.comboComponents.length > 0) {
          let comboBase = 0;
          for (const comp of prod.comboComponents) {
            const found = catalogMap.get(comp.id);
            if (found) comboBase += Number(found.price || 0);
          }
          if (comboBase > 0) {
            minCatalogSum += comboBase * 0.4 * qty; // Допускаємо знижку до 60% на комбо
          }
          continue;
        }

        const catalogProd = catalogMap.get(prod.id);
        if (catalogProd && catalogProd.price > 0) {
          const disc = Math.min(50, Math.max(0, Number(catalogProd.discountPercent || 0)));
          const effectiveUnit = catalogProd.price * (1 - disc / 100);
          minCatalogSum += effectiveUnit * qty;
        }
      }

      // Навіть із комбінацією знижок (самовивіз -10%, 1-ше замовлення -10%, ДР -10%)
      // чесний чек не може бути нижчим за 65% від суми позицій каталогу
      if (minCatalogSum > 20 && numericTotal < Math.floor(minCatalogSum * 0.6)) {
        return NextResponse.json(
          { success: false, error: 'Price integrity mismatch' },
          { status: 400 }
        );
      }
    } catch {
      // Якщо кеш каталогу тимчасово недоступний — не блокуємо чесне замовлення клієнта
    }

    // Якщо замовлення оформлює залогінений клієнт — безпечно прив'язуємо замовлення до його акаунту (через HttpOnly куку),
    // щоб він бачив у своїй історії навіть замовлення на друга / іншу адресу без перезапису власного профілю!
    const customerSession = getCustomerSessionFromRequest(req);

    // Вставка замовлення (повна схема -> сумісна схема)
    const fullRow = {
      id: orderId,
      ...(customerSession?.id ? { customer_id: customerSession.id } : {}),
      customer_name: String(order.name).trim(),
      phone: String(order.phone).trim(),
      delivery_method: order.deliveryMethod === 'pickup' ? 'pickup' : 'delivery',
      address: order.address || null,
      payment_method: String(order.paymentMethod || 'cash'),
      items: order.items,
      subtotal: numericSubtotal,
      delivery_fee: numericDeliveryFee,
      total: numericTotal,
      comment: order.comment ? String(order.comment) : null,
      timing_type: order.timingType || 'asap',
      scheduled_time: order.scheduledTime || null,
      scheduled_date: order.scheduledDate || null,
      persons_count: typeof order.personsCount === 'number' ? order.personsCount : 1,
      change_from: order.changeFrom ? String(order.changeFrom) : null,
      status: 'pending',
      created_at: order.createdAt || new Date().toISOString(),
    };

    const { data, error } = await adminDb
      .from('orders')
      .insert([fullRow])
      .select('id')
      .single();

    if (error) {
      const timingNote =
        order.timingType === 'scheduled' && order.scheduledTime
          ? `[НА ЧАС: ${order.scheduledTime}] `
          : '';
      const chopsticksNote =
        typeof order.personsCount === 'number' ? `[ПАЛИЧКИ: ${order.personsCount}] ` : '';
      const combinedComment = `${timingNote}${chopsticksNote}${order.comment || ''}`.trim();

      const { data: fallbackData, error: fallbackError } = await adminDb
        .from('orders')
        .insert([
          {
            id: orderId,
            customer_name: fullRow.customer_name,
            phone: fullRow.phone,
            delivery_method: fullRow.delivery_method,
            address: fullRow.address,
            payment_method: fullRow.payment_method,
            items: fullRow.items,
            subtotal: fullRow.subtotal,
            delivery_fee: fullRow.delivery_fee,
            total: fullRow.total,
            comment: combinedComment || null,
            status: 'pending',
            created_at: fullRow.created_at,
          },
        ])
        .select('id')
        .single();

      if (fallbackError || !fallbackData) {
        return NextResponse.json(
          { success: false, error: fallbackError?.message || error.message },
          { status: 500 }
        );
      }
    }

    // Автоматично записуємо незареєстрованого клієнта у public.guests на сервері
    const last9 = extractPhoneLast9(order.phone);
    if (last9) {
      try {
        const phonePattern = buildPhoneIlikePatternServer(last9);
        const { data: regCust } = await adminDb
          .from('customers')
          .select('id')
          .ilike('phone', phonePattern)
          .limit(1);

        if (!regCust || regCust.length === 0) {
          const { data: existingGuest } = await adminDb
            .from('guests')
            .select('orders_count,address')
            .eq('phone', last9)
            .maybeSingle();

          await adminDb.from('guests').upsert(
            {
              id: `guest_${last9}`,
              phone: last9,
              name: fullRow.customer_name || 'Гість',
              address: order.address?.street ? order.address : existingGuest?.address || null,
              orders_count: Number(existingGuest?.orders_count || 0) + 1,
              last_order_id: orderId,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'phone' }
          );
        }
      } catch {
        // Не зриваємо замовлення через допоміжну таблицю guests
      }
    }

    return NextResponse.json({ success: true, orderId: data?.id || orderId });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Create order error' },
      { status: 500 }
    );
  }
}
