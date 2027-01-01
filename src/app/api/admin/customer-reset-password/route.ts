import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  verifyAdminBearerToken,
  hashPassword,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
} from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

/**
 * Захищений адмін-ендпоїнт для миттєвого скидання пароля клієнта (public.customers).
 * Генерує легкий тимчасовий пароль (напр. sushi4821), одразу хешує в scrypt і зберігає в БД.
 */
export async function POST(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminBearerToken(req);
    if (!isAdmin) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY не налаштовано на сервері' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawQuery = String(body?.query || '').trim();
    if (!rawQuery) {
      return NextResponse.json(
        { ok: false, error: 'Введіть номер телефону або e-mail клієнта' },
        { status: 400 }
      );
    }

    const isEmail = rawQuery.includes('@');
    let customerRow: any = null;

    if (isEmail) {
      const { data, error } = await adminDb
        .from('customers')
        .select('id,name,phone,email')
        .ilike('email', rawQuery.toLowerCase())
        .limit(1)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }
      customerRow = data;
    } else {
      const last9 = extractPhoneLast9(rawQuery);
      if (!last9) {
        return NextResponse.json(
          { ok: false, error: 'Введіть коректний номер телефону (мінімум 6 цифр) або e-mail' },
          { status: 400 }
        );
      }
      const { data, error } = await adminDb
        .from('customers')
        .select('id,name,phone,email')
        .ilike('phone', buildPhoneIlikePatternServer(last9))
        .limit(1)
        .maybeSingle();
      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      }
      customerRow = data;
    }

    if (!customerRow) {
      return NextResponse.json(
        { ok: false, error: 'Клієнта з таким телефоном або e-mail не знайдено в базі зареєстрованих' },
        { status: 404 }
      );
    }

    const pin = crypto.randomInt(1000, 10000);
    const tempPassword = `sushi${pin}`;

    const { error: updateError } = await adminDb
      .from('customers')
      .update({
        password: hashPassword(tempPassword),
        updated_at: new Date().toISOString(),
      })
      .eq('id', customerRow.id);

    if (updateError) {
      return NextResponse.json({ ok: false, error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      customer: {
        id: String(customerRow.id),
        name: String(customerRow.name || 'Клієнт'),
        phone: String(customerRow.phone || ''),
        email: customerRow.email ? String(customerRow.email) : undefined,
      },
      tempPassword,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Password reset error' },
      { status: 500 }
    );
  }
}
