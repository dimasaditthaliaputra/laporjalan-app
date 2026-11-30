// Semua pemanggilan API lewat sini. Server tetap menjadi sumber kebenaran validasi.
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

interface CallOptions {
  body?: unknown;
  raw?: Blob;
}

export async function call<T = unknown>(method: string, url: string, { body, raw }: CallOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Requested-With': 'laporjalan' };
  let payload: BodyInit | undefined;
  if (raw) {
    payload = raw;
    headers['Content-Type'] = raw.type || 'application/octet-stream';
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' });
  let data: unknown = null;
  try { data = await res.json(); } catch { /* respons bukan JSON */ }
  if (res.status === 401 && url !== '/api/login' && url !== '/api/me') {
    onUnauthorized();
    throw new ApiError('Sesi berakhir. Silakan login lagi.', 401);
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    throw new ApiError(msg || `Permintaan gagal (${res.status})`, res.status);
  }
  return data as T;
}

export const errorMessage = (ex: unknown) => (ex instanceof Error ? ex.message : 'Terjadi kesalahan');
