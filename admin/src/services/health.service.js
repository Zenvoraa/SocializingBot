import { API_CONFIG } from '@/lib/config';

export async function getBackendHealth() {
  try {
    const response = await fetch(`${API_CONFIG.internalApiUrl}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    const data = await response.json();
    return {
      reachable: true,
      httpStatus: response.status,
      ...data,
    };
  } catch (error) {
    return {
      reachable: false,
      status: 'unreachable',
      error: error.message,
      dependencies: {
        mongodb: { status: 'unknown' },
        redis: { status: 'unknown' },
      },
    };
  }
}
