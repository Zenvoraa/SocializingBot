import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { API_CONFIG } from '@/lib/config';

export async function GET() {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get('nexora_access_token')?.value;
  if (!accessToken) {
    return NextResponse.json({ success: false, error: { message: 'Not authenticated' } }, { status: 401 });
  }

  const res = await fetch(`${API_CONFIG.internalApiUrl}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({ success: false }));
  return NextResponse.json(json, { status: res.status });
}
