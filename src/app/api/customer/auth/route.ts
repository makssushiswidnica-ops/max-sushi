import { NextRequest, NextResponse } from 'next/server';
import {
  getServerAdminSupabase,
  hashPassword,
  verifyPassword,
  setCustomerSessionCookie,
  clearCustomerSessionCookie,
  resolveCustomerSessionOrBridge,
  extractPhoneLast9,
  buildPhoneIlikePatternServer,
  getClientIp,
  checkServerRateLimit,
} from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

function unpackCustomerProfile(row: any) {
  const rawAddr = row.address && typeof row.address === 'object' ? { ...row.address } : undefined;
  const birthDate = rawAddr?._birthDate as string | undefined;
  const birthdayUsedYear = rawAddr?._birthdayUsedYear as number | undefined;
  const hadGuestOrders = Boolean(rawAddr?._hadGuestOrders);
  if (rawAddr) {
    delete rawAddr._birthDate;
    delete rawAddr._birthdayUsedYear;
    delete rawAddr._hadGuestOrders;
  }
  const defaultAddress = rawAddr && Object.keys(rawAddr).length > 0 ? rawAddr : undefined;

  return {
    id: String(row.id || `cust_${Date.now()}`),
    phone: String(row.phone || ''),
    name: String(row.name || ''),
    email: row.email || undefined,
    // Ніколи не повертаємо пароль або хеш пароля на клієнт!
    birthDate: birthDate || undefined,
    birthdayUsedYear: birthdayUsedYear || undefined,
    hadGuestOrders: hadGuestOrders || undefined,
    defaultAddress,
    preferredLanguage: row.language === 'uk' ? 'uk' : 'pl',
    savedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'logout') {
      const res = NextResponse.json({ ok: true });
      clearCustomerSessionCookie(res);
      return res;
    }

    const adminDb = getServerAdminSupabase();
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'serviceNotConfigured' }, { status: 503 });
    }

    const ip = getClientIp(req);

    // ------------------------------------------------------------------------
    // BRIDGE: тиха видача HttpOnly куки для вже залогінених раніше клієнтів
    // ------------------------------------------------------------------------
    if (action === 'bridge') {
      const resolved = await resolveCustomerSessionOrBridge(req, adminDb, {
        customerId: body?.customerId,
        phone: body?.phone,
      });
      if (!resolved) {
        return NextResponse.json({ ok: false }, { status: 401 });
      }
      const res = NextResponse.json({ ok: true });
      if (resolved.shouldSetCookie) {
        setCustomerSessionCookie(res, resolved.session);
      }
      return res;
    }

    // Захист від перебору паролів / спаму реєстрацій (15 спроб/хв з IP)
    if (!checkServerRateLimit(`cust_auth:${ip}`, 15, 60_000)) {
      return NextResponse.json({ ok: false, error: 'tooManyAttempts' }, { status: 429 });
    }

    // ------------------------------------------------------------------------
    // REGISTER: реєстрація нового клієнта з хешуванням пароля (scrypt)
    // ------------------------------------------------------------------------
    if (action === 'register') {
      const cleanPhone = String(body?.phone || '').trim();
      const cleanName = String(body?.name || '').trim();
      const cleanEmail = body?.email ? String(body.email).trim().toLowerCase() : undefined;
      const password = String(body?.password || '');
      const localDefaultAddress = body?.defaultAddress && typeof body.defaultAddress === 'object' ? body.defaultAddress : undefined;

      const last9 = extractPhoneLast9(cleanPhone);
      if (!cleanPhone || !last9) {
        return NextResponse.json({ ok: false, error: 'phoneRequired' }, { status: 400 });
      }
      if (!cleanName) {
        return NextResponse.json({ ok: false, error: 'nameRequired' }, { status: 400 });
      }
      if (password.length < 4) {
        return NextResponse.json({ ok: false, error: 'passwordTooShort' }, { status: 400 });
      }

      const phonePattern = buildPhoneIlikePatternServer(last9);

      const [phoneRes, emailRes, guestRes, orderRes] = await Promise.all([
        adminDb.from('customers').select('id').ilike('phone', phonePattern).limit(1),
        cleanEmail
          ? adminDb.from('customers').select('id').ilike('email', cleanEmail).limit(1)
          : Promise.resolve({ data: null }),
        adminDb
          .from('guests')
          .select('id,address')
          .ilike('phone', phonePattern)
          .limit(1),
        adminDb
          .from('orders')
          .select('id,address,status')
          .neq('id', '__settings__')
          .neq('status', 'cancelled')
          .ilike('phone', phonePattern)
          .order('created_at', { ascending: false })
          .limit(3),
      ]);

      if ((phoneRes.data && phoneRes.data.length > 0) || (emailRes.data && emailRes.data.length > 0)) {
        return NextResponse.json({ ok: false, error: 'userAlreadyExists' }, { status: 409 });
      }

      const guestRow = guestRes.data?.[0];
      const priorOrders = (orderRes.data || []).filter((o: any) => o.id !== '__settings__');
      const wasGuestBefore = Boolean(guestRow || priorOrders.length > 0);

      const orderWithAddr = priorOrders.find((o: any) => o.address && o.address.street);
      const resolvedAddress =
        (guestRow?.address && guestRow.address.street ? guestRow.address : undefined) ||
        (orderWithAddr?.address ? orderWithAddr.address : undefined) ||
        localDefaultAddress;

      const newId = `cust_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const packedAddress = {
        ...(resolvedAddress || {}),
        ...(wasGuestBefore ? { _hadGuestOrders: true } : {}),
      };

      const { error: insertError } = await adminDb.from('customers').upsert(
        {
          id: newId,
          phone: cleanPhone,
          name: cleanName,
          email: cleanEmail || null,
          password: hashPassword(password),
          address: Object.keys(packedAddress).length > 0 ? packedAddress : null,
          language: 'pl',
          created_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: 'phone' }
      );

      if (insertError) {
        return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
      }

      const profile = unpackCustomerProfile({
        id: newId,
        phone: cleanPhone,
        name: cleanName,
        email: cleanEmail,
        address: packedAddress,
        language: 'pl',
        updated_at: nowIso,
      });

      const res = NextResponse.json({ ok: true, profile, wasGuestBefore });
      setCustomerSessionCookie(res, { id: profile.id, phone: profile.phone });
      return res;
    }

    // ------------------------------------------------------------------------
    // LOGIN: перевірка пароля + тиха міграція старих паролів на scrypt
    // ------------------------------------------------------------------------
    if (action === 'login') {
      const rawId = String(body?.identifier || '').trim();
      const password = String(body?.password || '');
      if (!rawId) {
        return NextResponse.json({ ok: false, error: 'userNotFound' }, { status: 400 });
      }

      const isEmailLogin = rawId.includes('@');
      const cleanEmail = rawId.toLowerCase();
      const last9 = extractPhoneLast9(rawId);

      let remoteUsers: any[] | null = null;
      if (isEmailLogin) {
        const { data } = await adminDb
          .from('customers')
          .select('id,phone,name,email,password,address,language,created_at,updated_at')
          .ilike('email', cleanEmail)
          .limit(10);
        remoteUsers = data;
      } else if (last9) {
        const { data } = await adminDb
          .from('customers')
          .select('id,phone,name,email,password,address,language,created_at,updated_at')
          .ilike('phone', buildPhoneIlikePatternServer(last9))
          .limit(10);
        remoteUsers = data;
      }

      if (!remoteUsers || remoteUsers.length === 0) {
        return NextResponse.json({ ok: false, error: 'userNotFound' }, { status: 404 });
      }

      let matchedUser: any = null;
      let shouldUpgradeHash = false;

      for (const candidate of remoteUsers) {
        const check = verifyPassword(password, candidate.password);
        if (check.valid) {
          matchedUser = candidate;
          shouldUpgradeHash = check.needsUpgrade;
          break;
        }
      }

      if (!matchedUser) {
        return NextResponse.json({ ok: false, error: 'invalidPassword' }, { status: 401 });
      }

      // Тиха міграція старого текстового пароля на scrypt-хеш без жодного дискомфорту для клієнта
      if (shouldUpgradeHash && password) {
        adminDb
          .from('customers')
          .update({
            password: hashPassword(password),
            updated_at: new Date().toISOString(),
          })
          .eq('id', matchedUser.id)
          .then(() => {}, () => {});
      }

      const profile = unpackCustomerProfile(matchedUser);
      const res = NextResponse.json({ ok: true, profile });
      setCustomerSessionCookie(res, { id: profile.id, phone: profile.phone });
      return res;
    }

    return NextResponse.json({ ok: false, error: 'unknownAction' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Auth error' },
      { status: 500 }
    );
  }
}
