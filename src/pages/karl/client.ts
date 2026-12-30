import type { User } from 'firebase/auth';

export class KarlError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export async function callKarl<T>(
  user: User,
  action: string,
  fields: Record<string, unknown> = {},
): Promise<T> {
  const token = await user.getIdToken();
  const response = await fetch('/api/karl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...fields, page: location.pathname }),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const message =
      typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
        ? body.error
        : 'Не удалось выполнить запрос';
    throw new KarlError(message, response.status);
  }
  return body as T;
}
