import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  hashPassword,
  resolveCustomerSessionOrBridge,
  setCustomerSessionCookie,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
} from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    const body = await req.json().catch(() => ({}));
    const resolved = await resolveCustomerSessionOrBridge(req, adminDb, {
      customerId: body?.customerId,
      phone: body?.phone,
    });

    if (!resolved) {
      return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    }

    const { session } = resolved;
    let shouldSetCookie = resolved.shouldSetCookie;
    let nextSession = session;

    const packedAddress: Record<string, any> = {
      ...(body?.defaultAddress && typeof body.defaultAddress === 'object' ? body.defaultAddress : {}),
      ...(body?.birthDate ? { _birthDate: String(body.birthDate) } : {}),
      ...(typeof body?.birthdayUsedYear === 'number' ? { _birthdayUsedYear: body.birthdayUsedYear } : {}),
      ...(body?.hadGuestOrders ? { _hadGuestOrders: true } : {}),
    };

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    // Якщо клієнт явно змінює номер телефону у профілі — перевіряємо унікальність,
    // оновлюємо його в БД і одразу перевипускаємо HttpOnly куку з новим номером!
    if (typeof body?.phone === 'string' && body.phone.trim()) {
      const requestedPhone = body.phone.trim();
      const requestedLast9 = extractPhoneLast9(requestedPhone);
      const sessionLast9 = extractPhoneLast9(session.phone);

      if (requestedLast9 && requestedLast9 !== sessionLast9) {
        const { data: conflicts } = await adminDb
          .from('customers')
          .select('id')
          .neq('id', session.id)
          .ilike('phone', buildPhoneIlikePatternServer(requestedLast9))
          .limit(1);

        if (conflicts && conflicts.length > 0) {
          return NextResponse.json(
            { ok: false, error: 'phoneAlreadyUsed' },
            { status: 409 }
          );
        }

        updates.phone = requestedPhone;
        nextSession = { ...session, phone: requestedPhone, iat: Date.now() };
        shouldSetCookie = true;
      }
    }

    if (typeof body?.name === 'string' && body.name.trim()) {
      updates.name = body.name.trim();
    }
    if (typeof body?.email === 'string') {
      updates.email = body.email.trim().toLowerCase() || null;
    }
    if (typeof body?.newPassword === 'string' && body.newPassword.length >= 4) {
      updates.password = hashPassword(body.newPassword);
    }
    if (body?.preferredLanguage === 'pl' || body?.preferredLanguage === 'uk') {
      updates.language = body.preferredLanguage;
    }
    if (
      body?.defaultAddress !== undefined ||
      body?.birthDate !== undefined ||
      body?.birthdayUsedYear !== undefined ||
      body?.hadGuestOrders !== undefined
    ) {
      updates.address = Object.keys(packedAddress).length > 0 ? packedAddress : null;
    }

    const { error } = await adminDb
      .from('customers')
      .update(updates)
      .eq('id', session.id);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const res = NextResponse.json({ ok: true, phone: nextSession.phone });
    if (shouldSetCookie) {
      setCustomerSessionCookie(res, nextSession);
    }
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Profile update error' },
      { status: 500 }
    );
  }
}
