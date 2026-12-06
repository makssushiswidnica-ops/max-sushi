import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
  getClientIp,
  checkServerRateLimit,
} from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

/**
 * Повертає ВИКЛЮЧНО булеві прапорці права на знижки (1-ше замовлення / День народження),
 * без жодного витоку імен, адрес чи історії замовлень клієнтів.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    if (!checkServerRateLimit(`cust_elig:${ip}`, 30, 60_000)) {
      return NextResponse.json({ ok: false, error: 'rateLimited' }, { status: 429 });
    }

    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const last9 = extractPhoneLast9(body?.phone);
    if (!last9) {
      return NextResponse.json({
        ok: true,
        hasPriorOrders: false,
        usedBirthdayThisYear: false,
      });
    }

    const phonePattern = buildPhoneIlikePatternServer(last9);
    const currentYear = new Date().getFullYear();
    const yearStart = `${currentYear}-01-01T00:00:00.000Z`;

    const [guestRes, orderRes, birthdayRes] = await Promise.all([
      adminDb.from('guests').select('id').ilike('phone', phonePattern).limit(1),
      adminDb
        .from('orders')
        .select('id')
        .neq('id', '__settings__')
        .neq('status', 'cancelled')
        .ilike('phone', phonePattern)
        .limit(1),
      adminDb
        .from('orders')
        .select('id')
        .neq('id', '__settings__')
        .neq('status', 'cancelled')
        .ilike('phone', phonePattern)
        .gte('created_at', yearStart)
        .ilike('comment', '%URODZINY%')
        .limit(1),
    ]);

    const hasPriorOrders = Boolean(
      (guestRes.data && guestRes.data.length > 0) ||
      (orderRes.data && orderRes.data.length > 0)
    );
    const usedBirthdayThisYear = Boolean(birthdayRes.data && birthdayRes.data.length > 0);

    return NextResponse.json(
      { ok: true, hasPriorOrders, usedBirthdayThisYear },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Eligibility error' },
      { status: 500 }
    );
  }
}
