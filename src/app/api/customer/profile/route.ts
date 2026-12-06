import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  hashPassword,
  resolveCustomerSessionOrBridge,
  setCustomerSessionCookie,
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

    const { session, shouldSetCookie } = resolved;

    const packedAddress: Record<string, any> = {
      ...(body?.defaultAddress && typeof body.defaultAddress === 'object' ? body.defaultAddress : {}),
      ...(body?.birthDate ? { _birthDate: String(body.birthDate) } : {}),
      ...(typeof body?.birthdayUsedYear === 'number' ? { _birthdayUsedYear: body.birthdayUsedYear } : {}),
      ...(body?.hadGuestOrders ? { _hadGuestOrders: true } : {}),
    };

    const updates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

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

    const res = NextResponse.json({ ok: true });
    if (shouldSetCookie) {
      setCustomerSessionCookie(res, session);
    }
    return res;
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Profile update error' },
      { status: 500 }
    );
  }
}
