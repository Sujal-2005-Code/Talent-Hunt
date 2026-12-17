import { env } from './env';
import { ApiError } from './errors';

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const response = await fetch(`${env.NEXT_PUBLIC_API_URL}${normalizedPath}`, {
    ...rest,
    credentials: 'include',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    if (payload && typeof payload === 'object' && 'message' in payload) {
      if (typeof payload.message === 'string') {
        message = payload.message;
      } else if (Array.isArray(payload.message)) {
        const parts = (payload.message as unknown[]).filter(
          (item): item is string => typeof item === 'string',
        );
        if (parts.length > 0) {
          message = parts.join(' ');
        }
      }
    }
    throw new ApiError(message, response.status, payload);
  }

  return payload as T;
}
