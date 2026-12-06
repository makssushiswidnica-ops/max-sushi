import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const ADMIN_EMAIL = 'makssushiswidnica@gmail.com';
export const CUSTOMER_SESSION_COOKIE = 'ms_cust_session';
const CUSTOMER_SESSION_TTL_SEC = 90 * 24 * 60 * 60; // 90 днів

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://czjqvocewhucknsrnese.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN6anF2b2Nld2h1Y2tuc3JuZXNlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNDE4NTYsImV4cCI6MjEwODkxNzg1Nn0.OTnqNg6TMY8-38KPuqaRzTvZIXC4AoSTPtr0GBhbCaQ';

let cachedAdminClient: SupabaseClient | null = null;
let cachedAnonClient: SupabaseClient | null = null;

/**
 * Серверний клієнт Supabase із SUPABASE_SERVICE_ROLE_KEY (працює ТІЛЬКИ на сервері, обходить RLS безпечно)
 */
export function getServerAdminSupabase(): SupabaseClient | null {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!SUPABASE_URL || !serviceKey || SUPABASE_URL.includes('demo-max-sushi')) {
    return null;
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(SUPABASE_URL, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}

export function getServerAnonSupabase(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_URL.includes('demo-max-sushi')) {
    return null;
  }
  if (!cachedAnonClient) {
    cachedAnonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAnonClient;
}

/**
 * Перевірка Bearer JWT адміністратора (makssushiswidnica@gmail.com) через Supabase Auth
 */
export async function verifyAdminBearerToken(req: NextRequest): Promise<boolean> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return false;

  const client = getServerAnonSupabase() || getServerAdminSupabase();
  if (!client) return false;

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.email) return false;
    return data.user.email.trim().toLowerCase() === ADMIN_EMAIL;
  } catch {
    return false;
  }
}

// ============================================================================
// ХЕШУВАННЯ ПАРОЛІВ КЛІЄНТІВ (scrypt + безшовне оновлення старих паролів)
// ============================================================================

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(
  plain: string,
  stored?: string | null
): { valid: boolean; needsUpgrade: boolean } {
  if (!stored) {
    return { valid: true, needsUpgrade: true };
  }

  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, storedHex] = parts;
    try {
      const derivedBuf = crypto.scryptSync(plain, salt, 32);
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derivedBuf.length !== storedBuf.length) {
        return { valid: false, needsUpgrade: false };
      }
      const valid = crypto.timingSafeEqual(derivedBuf, storedBuf);
      return { valid, needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Зворотна сумісність із уже існуючими клієнтами (тихо переводимо в scrypt при вході)
  const valid = plain === stored;
  return { valid, needsUpgrade: valid };
}

// ============================================================================
// ПІДПИСАНА HttpOnly СЕСІЙНА КУКА КЛІЄНТА (HMAC-SHA256)
// ============================================================================

export interface CustomerSessionPayload {
  id: string;
  phone: string;
  iat: number;
}

function getSessionSecret(): string {
  const base =
    process.env.CUSTOMER_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.TELEGRAM_BOT_TOKEN ||
    'maks-sushi-local-fallback-secret';
  return crypto.createHash('sha256').update(`ms_session_v1:${base}`).digest('hex');
}

function signSessionPayload(payload: CustomerSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token?: string | null): CustomerSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as CustomerSessionPayload;
    if (!parsed?.id || !parsed?.phone || typeof parsed.iat !== 'number') return null;
    if (Date.now() - parsed.iat > CUSTOMER_SESSION_TTL_SEC * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getCustomerSessionFromRequest(req: NextRequest): CustomerSessionPayload | null {
  const raw = req.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
  return verifySessionToken(raw);
}

export function setCustomerSessionCookie(
  res: NextResponse,
  customer: { id: string; phone: string }
): void {
  const token = signSessionPayload({
    id: customer.id,
    phone: customer.phone,
    iat: Date.now(),
  });
  res.cookies.set(CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: CUSTOMER_SESSION_TTL_SEC,
  });
}

export function clearCustomerSessionCookie(res: NextResponse): void {
  res.cookies.set(CUSTOMER_SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

// ============================================================================
// НОРМАЛІЗАЦІЯ ТЕЛЕФОНУ ТА ПРОСТИЙ IP RATE LIMITER
// ============================================================================

export function extractPhoneLast9(phone?: string | null): string {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 6) return '';
  return digits.slice(-9);
}

export function buildPhoneIlikePatternServer(digits: string): string {
  const clean = digits.replace(/\D/g, '').slice(-9);
  if (!clean) return '';
  return `%${clean.split('').join('%')}%`;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
}

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkServerRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 2000) {
    for (const [k, v] of rateLimitBuckets.entries()) {
      if (now > v.resetAt) rateLimitBuckets.delete(k);
    }
  }
  const entry = rateLimitBuckets.get(bucketKey);
  if (!entry || now > entry.resetAt) {
    rateLimitBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

/**
 * Безшовна перевірка існуючої сесії: приймає підписану HttpOnly куку АБО (для вже залогінених
 * до оновлення клієнтів у localStorage) звіряє пару (id + останні 9 цифр телефону) в БД та видає куку.
 */
export async function resolveCustomerSessionOrBridge(
  req: NextRequest,
  adminDb: SupabaseClient,
  bridgeBody?: { customerId?: string; phone?: string }
): Promise<{ session: CustomerSessionPayload; shouldSetCookie: boolean } | null> {
  const existing = getCustomerSessionFromRequest(req);
  if (existing) {
    return { session: existing, shouldSetCookie: false };
  }

  const bridgeId = (bridgeBody?.customerId || req.headers.get('x-customer-id') || '').trim();
  const bridgePhone = (bridgeBody?.phone || req.headers.get('x-customer-phone') || '').trim();
  const last9 = extractPhoneLast9(bridgePhone);
  if (!bridgeId || !last9) return null;

  try {
    const { data, error } = await adminDb
      .from('customers')
      .select('id,phone')
      .eq('id', bridgeId)
      .ilike('phone', buildPhoneIlikePatternServer(last9))
      .maybeSingle();

    if (error || !data) return null;
    return {
      session: { id: data.id, phone: data.phone, iat: Date.now() },
      shouldSetCookie: true,
    };
  } catch {
    return null;
  }
}
