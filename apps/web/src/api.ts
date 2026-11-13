export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public details?: unknown) { super(message); }
}

export async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown; code?: string; details?: unknown } | null;
    throw new ApiError(typeof body?.message === 'string' ? body.message : 'Не удалось связаться с сервером. Попробуйте ещё раз.', response.status, body?.code, body?.details);
  }
  return response.json() as Promise<T>;
}
export type ApiClient = typeof requestJson;
