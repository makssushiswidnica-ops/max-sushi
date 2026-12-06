import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
  getClientIp,
  checkServerRateLimit,
} from '@/lib/serverSupabase';
import { getCachedMenuData } from '@/lib/serverMenuCache';

export const dynamic = 'force-dynamic';

/**
 * Серверне створення замовлення (захищене від спаму, підміни id='__settings__' та грубої підміни ціни)
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    // Макс. 6 замовлень за 2 хвилини з одного IP
    if (!checkServerRateLimit(`order_create:${ip}`, 6, 120_000)) {
      return NextResponse.json({ success: false, error: 'Too many orders, please wait.' }, { status: 429 });
    }

    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ success: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const order = body?.order;

    if (
      !order ||
      typeof order !== 'object' ||
      !order.id ||
      String(order.id).trim() === '__settings__' ||
      !String(order.name || '').trim() ||
      !extractPhoneLast9(order.phone) ||
      !Array.isArray(order.items) ||
      order.items.length === 0 ||
      order.items.length > 80
    ) {
      return NextResponse.json({ success: false, error: 'Invalid order payload' }, { status: 400 });
    }

    const orderId = String(order.id).trim();
    const numericSubtotal = Number(order.subtotal || 0);
    const numericDeliveryFee = Math.max(0, Number(order.deliveryFee ?? 0));
    const numericTotal = Number(order.total || 0);

    if (!Number.isFinite(numericSubtotal) || !Number.isFinite(numericTotal) || numericTotal < 0) {
      return NextResponse.json({ success: false, error: 'Invalid order amounts' }, { status: 400 });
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

    // Вставка замовлення (повна схема -> сумісна схема)
    const fullRow = {
      id: orderId,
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
