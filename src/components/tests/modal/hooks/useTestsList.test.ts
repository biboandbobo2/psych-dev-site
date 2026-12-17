import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestSummary } from '../../../../types/tests';
import { getEditableTests } from '../../../../lib/tests';
import { useTestsList } from './useTestsList';

const auth = vi.hoisted(() => ({
  user: { uid: 'author-a' } as { uid: string } | null,
  isSuperAdmin: false,
}));

vi.mock('../../../../auth/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('../../../../lib/tests', () => ({ getEditableTests: vi.fn() }));

function summary(id: string, course: string, createdBy: string): TestSummary {
  return { id, title: id, course, createdBy } as TestSummary;
}

describe('useTestsList', () => {
  const load = vi.mocked(getEditableTests);

  beforeEach(() => {
    auth.user = { uid: 'author-a' };
    auth.isSuperAdmin = false;
    load.mockReset();
  });

  it('запрашивает курс и автора, оставляет только их тесты и ссылки', async () => {
    load.mockResolvedValue([
      summary('own', 'external-x', 'author-a'),
      summary('foreign-author', 'external-x', 'author-b'),
      summary('foreign-course', 'development', 'author-a'),
    ]);
    const { result } = renderHook(() => useTestsList('external-x'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(load).toHaveBeenCalledWith('external-x', 'author-a');
    expect(result.current.tests.map((test) => test.id)).toEqual(['own']);
    expect(result.current.nextLevelCache).toEqual({ own: 'own' });
  });

  it('передаёт undefined только для супер-админа', async () => {
    auth.isSuperAdmin = true;
    load.mockResolvedValue([summary('other', 'clinical', 'author-b')]);
    const { result } = renderHook(() => useTestsList('clinical'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(load).toHaveBeenCalledWith('clinical', undefined);
    expect(result.current.tests[0]?.id).toBe('other');
  });

  it('не запрашивает данные без пользователя или курса', async () => {
    auth.user = null;
    const { result, rerender } = renderHook(({ course }) => useTestsList(course), {
      initialProps: { course: 'external-x' },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    auth.user = { uid: 'author-a' };
    rerender({ course: '' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(load).not.toHaveBeenCalled();
  });

  it('скрывает старый список и игнорирует запоздавший ответ при смене курса или автора', async () => {
    let finish!: (tests: TestSummary[]) => void;
    load.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    load.mockResolvedValueOnce([summary('new', 'clinical', 'author-b')]);
    const { result, rerender } = renderHook(({ course }) => useTestsList(course), {
      initialProps: { course: 'external-x' },
    });
    auth.user = { uid: 'author-b' };
    rerender({ course: 'clinical' });
    await waitFor(() => expect(result.current.tests.map((test) => test.id)).toEqual(['new']));
    await act(async () => { finish([summary('old', 'external-x', 'author-a')]); });
    expect(result.current.tests.map((test) => test.id)).toEqual(['new']);
    expect(load).toHaveBeenLastCalledWith('clinical', 'author-b');
  });
});
