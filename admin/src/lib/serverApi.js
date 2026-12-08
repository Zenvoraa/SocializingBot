import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { API_CONFIG } from '@/lib/config';

export async function getSessionTokens() {
  const cookieStore = await cookies();
  return {
    accessToken: cookieStore.get('nexora_access_token')?.value || null,
    refreshToken: cookieStore.get('nexora_refresh_token')?.value || null,
  };
}

export async function backendFetch(path, options = {}) {
  const { accessToken } = await getSessionTokens();
  if (!accessToken) {
    redirect('/login');
  }

  const res = await fetch(`${API_CONFIG.internalApiUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers || {}),
    },
    cache: 'no-store',
  });

  if (res.status === 401) {
    redirect('/login');
  }

  const json = await res.json().catch(() => ({ success: false, error: { message: 'Invalid server response' } }));
  if (!res.ok || !json.success) {
    const err = new Error(json.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return json.data;
}

export async function getCurrentAdmin() {
  try {
    return await backendFetch('/auth/me');
  } catch {
    return null;
  }
}
