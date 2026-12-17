// Thin fetch wrapper: JSON in/out, cookie auth, readable errors.
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string>,
    public code?: string,
  ) {
    super(message);
  }
}

type Handler = (err: ApiError) => void;
let onAuthError: Handler | null = null;
/** Called on 401 / password-change-required so the app can redirect. */
export const setAuthErrorHandler = (h: Handler | null) => {
  onAuthError = h;
};

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      credentials: 'same-origin',
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: body == null ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    const err = new ApiError(res.status, data.error || `Request failed (${res.status})`, data.details, data.code);
    if ((res.status === 401 || data.code === 'PASSWORD_CHANGE_REQUIRED') && !url.startsWith('/auth/login')) onAuthError?.(err);
    throw err;
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
};

/** Build a multipart body: structured data as JSON in `data`, plus files. */
export function formData(data: unknown, files: File[] = []) {
  const fd = new FormData();
  fd.append('data', JSON.stringify(data));
  for (const f of files) fd.append('files', f, f.name);
  return fd;
}

export const fileUrl = (ticketId: string, fileId: string) => `/api/tickets/${ticketId}/files/${fileId}`;
