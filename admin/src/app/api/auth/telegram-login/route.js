import { NextResponse } from 'next/server';
import { API_CONFIG } from '@/lib/config';

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const backendRes = await fetch(`${API_CONFIG.internalApiUrl}/auth/telegram-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const json = await backendRes.json().catch(() => ({
    success: false,
    error: { message: 'Authentication server unavailable' },
  }));

  if (!backendRes.ok || !json.success) {
    return NextResponse.json(json, { status: backendRes.status || 401 });
  }

  const { accessToken, refreshToken, admin } = json.data;
  const response = NextResponse.json({ success: true, data: { admin } });
  const isProd = process.env.NODE_ENV === 'production';
  response.cookies.set('nexora_access_token', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24,
  });
  response.cookies.set('nexora_refresh_token', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}
