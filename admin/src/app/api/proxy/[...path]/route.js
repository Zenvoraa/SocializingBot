import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { API_CONFIG } from '@/lib/config';

async function proxyRequest(request, context) {
  const params = await context.params;
  const pathSegments = params?.path || [];
  if (
    !Array.isArray(pathSegments) ||
    pathSegments.length === 0 ||
    !['admin', 'auth'].includes(pathSegments[0]) ||
    pathSegments.some((seg) => seg === '..' || seg.includes('..'))
  ) {
    return NextResponse.json(
      { success: false, error: { message: 'Forbidden proxy path', code: 'FORBIDDEN' } },
      { status: 403 }
    );
  }
  const targetPath = `/${pathSegments.join('/')}`;
  const url = new URL(request.url);
  const query = url.search || '';

  const cookieStore = await cookies();
  let accessToken = cookieStore.get('nexora_access_token')?.value;
  const refreshToken = cookieStore.get('nexora_refresh_token')?.value;

  if (!accessToken) {
    return NextResponse.json(
      { success: false, error: { message: 'Authentication required', code: 'UNAUTHORIZED' } },
      { status: 401 }
    );
  }

  const bodyText =
    request.method !== 'GET' && request.method !== 'HEAD' ? await request.text() : undefined;

  const forward = (token) =>
    fetch(`${API_CONFIG.internalApiUrl}${targetPath}${query}`, {
      method: request.method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: bodyText || undefined,
      cache: 'no-store',
    });

  let backendRes = await forward(accessToken);
  let refreshedTokens = null;

  if (backendRes.status === 401 && refreshToken) {
    const refreshRes = await fetch(`${API_CONFIG.internalApiUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
    });
    const refreshJson = await refreshRes.json().catch(() => null);
    if (refreshRes.ok && refreshJson?.success && refreshJson.data?.accessToken) {
      refreshedTokens = refreshJson.data;
      accessToken = refreshedTokens.accessToken;
      backendRes = await forward(accessToken);
    }
  }

  const data = await backendRes.json().catch(() => ({
    success: false,
    error: { message: 'Invalid response from backend' },
  }));

  const response = NextResponse.json(data, { status: backendRes.status });

  if (refreshedTokens) {
    const isProd = process.env.NODE_ENV === 'production';
    response.cookies.set('nexora_access_token', refreshedTokens.accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 60 * 60 * 24,
    });
    response.cookies.set('nexora_refresh_token', refreshedTokens.refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
  }

  return response;
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
