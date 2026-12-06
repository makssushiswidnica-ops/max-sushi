import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { verifyAdminBearerToken } from '@/lib/serverSupabase';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    // Захист від cache-busting спаму: скидати серверний кеш може ТІЛЬКИ авторизований адмін
    const isAdmin = await verifyAdminBearerToken(req);
    if (!isAdmin) {
      return NextResponse.json(
        { revalidated: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const scope = body?.scope || 'all';

    if (scope === 'menu' || scope === 'all') {
      revalidateTag('menu', { expire: 0 });
    }
    if (scope === 'settings' || scope === 'all') {
      revalidateTag('store-settings', { expire: 0 });
    }

    revalidatePath('/pl');
    revalidatePath('/uk');

    return NextResponse.json({ revalidated: true, scope }, { status: 200 });
  } catch (err: any) {
    return NextResponse.json(
      { revalidated: false, error: err?.message || 'Revalidation failed' },
      { status: 500 }
    );
  }
}
