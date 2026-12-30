import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { callKarl } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('callKarl', () => {
  it('sends the token and request fields and returns the response directly', async () => {
    const user = { getIdToken: vi.fn().mockResolvedValue('test-token') } as unknown as User;
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ linked: true }) });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('location', { pathname: '/karl' });
    await expect(callKarl(user, 'status', { example: 1 })).resolves.toEqual({ linked: true });
    expect(fetchMock).toHaveBeenCalledWith('/api/karl', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' },
      body: JSON.stringify({ action: 'status', example: 1 }),
    });
  });

  it('passes a page only when the user explicitly shares it', async () => {
    const user = { getIdToken: vi.fn().mockResolvedValue('test-token') } as unknown as User;
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    await callKarl(user, 'context', { code: '/course/example' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'context', code: '/course/example' });
  });

  it('preserves the status and message on API errors', async () => {
    const user = { getIdToken: vi.fn().mockResolvedValue('test-token') } as unknown as User;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: 'closed' }) }),
    );
    vi.stubGlobal('location', { pathname: '/karl' });
    await expect(callKarl(user, 'status')).rejects.toMatchObject({
      message: 'closed',
      status: 403,
      name: 'Error',
    });
  });
});
