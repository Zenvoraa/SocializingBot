export async function apiRequest(path, options = {}) {
  const cleanPath = path.startsWith('/') ? path.slice(1) : path;
  const res = await fetch(`/api/proxy/${cleanPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const json = await res.json().catch(() => ({
    success: false,
    error: { message: 'Invalid JSON response from server' },
  }));

  if (!res.ok || !json.success) {
    const message = json.error?.message || `Request failed with status ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.code = json.error?.code;
    throw err;
  }

  return json.data;
}
