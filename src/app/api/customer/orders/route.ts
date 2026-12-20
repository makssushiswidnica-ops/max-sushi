import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  resolveCustomerSessionOrBridge,
  setCustomerSessionCookie,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
} from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

const CUSTOMER_ORDERS_FULL =
  'id,customer_name,phone,delivery_method,address,payment_method,items,subtotal,delivery_fee,total,comment,status,created_at,timing_type,scheduled_time,scheduled_date,persons_count,change_from';
const CUSTOMER_ORDERS_COMPAT =
  'id,customer_name,phone,delivery_method,address,payment_method,items,subtotal,delivery_fee,total,comment,status,created_at';

export async function GET(req: NextRequest) {
  try {
    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    const resolved = await resolveCustomerSessionOrBridge(req, adminDb);
    if (!resolved) {
      return NextResponse.json({ ok: false, error: 'unauthorized', orders: [], activeStatus: null }, { status: 401 });
    }

    const { session, shouldSetCookie } = resolved;
    const last9 = extractPhoneLast9(session.phone);
    if (!last9) {
      return NextResponse.json({ ok: true, orders: [], activeStatus: null });
    }

    const phonePattern = buildPhoneIlikePatternServer(last9);
    const statusOnly = req.nextUrl.searchParams.get('statusOnly') === '1';

    if (statusOnly) {
      const { data, error } = await adminDb
        .from('orders')
        .select('status,created_at')
        .neq('id', '__settings__')
        .ilike('phone', phonePattern)
        .order('created_at', { ascending: false })
        .limit(10);

      let activeStatus: 'pending' | 'kitchen' | 'in_delivery' | null = null;
      if (!error && data) {
        const active = data.find((o: any) => o.status !== 'delivered' && o.status !== 'cancelled');
        if (active) {
          if (active.status === 'pending') activeStatus = 'pending';
          else if (active.status === 'confirmed' || active.status === 'preparing') activeStatus = 'kitchen';
          else if (active.status === 'in_delivery') activeStatus = 'in_delivery';
        }
      }

      const res = NextResponse.json(
        { ok: true, activeStatus },
        { headers: { 'Cache-Control': 'no-store' } }
      );
      if (shouldSetCookie) setCustomerSessionCookie(res, session);
      return res;
    }

    let { data, error } = await adminDb
      .from('orders')
      .select(CUSTOMER_ORDERS_FULL)
      .neq('id', '__settings__')
      .ilike('phone', phonePattern)
      .order('created_at', { ascending: false })
      .limit(30);

    if (
      error &&
      (error.code === '42703' ||
        error.message?.toLowerCase().includes('column') ||
        error.message?.toLowerCase().includes('does not exist'))
    ) {
      const compat = await adminDb
        .from('orders')
        .select(CUSTOMER_ORDERS_COMPAT)
        .neq('id', '__settings__')
        .ilike('phone', phonePattern)
        .order('created_at', { ascending: false })
        .limit(30);
      data = compat.data as any;
      error = compat.error;
    }

    const orders = (!error && Array.isArray(data) ? data : []).map((d: any) => {
      const rawComment = d.comment || '';
      const matchScheduled = !d.scheduled_time && rawComment.match(/\[НА ЧАС:\s*([^\]]+)\]/i);
      const scheduledTime = d.scheduled_time || (matchScheduled ? matchScheduled[1].trim() : undefined);
      const timingType = d.timing_type || (scheduledTime ? 'scheduled' : 'asap');
      const cleanComment = matchScheduled ? rawComment.replace(/\[НА ЧАС:\s*[^\]]+\]\s*/i, '').trim() : rawComment;

      return {
        id: String(d.id || ''),
        name: d.customer_name || 'Клієнт',
        phone: d.phone || '',
        deliveryMethod: d.delivery_method || 'delivery',
        address: d.address,
        paymentMethod: d.payment_method || 'blik_online',
        changeFrom: d.change_from,
        comment: cleanComment,
        personsCount: d.persons_count || 1,
        timingType,
        scheduledDate: d.scheduled_date,
        scheduledTime,
        items: Array.isArray(d.items) ? d.items : [],
        subtotal: Number(d.subtotal || 0),
        deliveryFee: Number(d.delivery_fee ?? 0),
        total: Number(d.total || 0),
        status: d.status || 'pending',
        createdAt: d.created_at || new Date().toISOString(),
      };
    });

    // Самовідновлення при розсинхронізації localStorage vs HttpOnly куки
    // (у нормальному випадку 0 додаткових запитів до Supabase!)
    let accountSync: { phone: string; name?: string } | undefined;
    const headerPhoneLast9 = extractPhoneLast9(req.headers.get('x-customer-phone'));
    if (headerPhoneLast9 && headerPhoneLast9 !== last9) {
      const { data: realCust } = await adminDb
        .from('customers')
        .select('phone,name')
        .eq('id', session.id)
        .maybeSingle();
      if (realCust?.phone) {
        accountSync = {
          phone: String(realCust.phone),
          name: realCust.name ? String(realCust.name) : undefined,
        };
      }
    }

    const res = NextResponse.json(
      { ok: true, orders, ...(accountSync ? { accountSync } : {}) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    if (shouldSetCookie) setCustomerSessionCookie(res, session);
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Orders fetch error', orders: [] },
      { status: 500 }
    );
  }
}
