import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../../../../auth/AuthProvider';
import { getEditableTests } from '../../../../lib/tests';
import { debugError } from '../../../../lib/debug';
import type { TestSummary } from '../../../../types/tests';

interface TestsListState {
  scope: string;
  tests: TestSummary[];
  loading: boolean;
  error: string | null;
}

/** Загружает тесты выбранного курса, для автора — только его собственные. */
export function useTestsList(course: string) {
  const { user, isSuperAdmin } = useAuth();
  const uid = user?.uid;
  const scope = JSON.stringify([course, uid, isSuperAdmin]);
  const requestId = useRef(0);
  const [state, setState] = useState<TestsListState>({
    scope: '',
    tests: [],
    loading: true,
    error: null,
  });

  const loadTests = useCallback(async () => {
    const id = ++requestId.current;
    if (!uid || !course) {
      setState({ scope, tests: [], loading: false, error: null });
      return;
    }
    setState({ scope, tests: [], loading: true, error: null });
    try {
      const loaded = await getEditableTests(course, isSuperAdmin ? undefined : uid);
      const tests = loaded.filter((test) =>
        test.course === course && (isSuperAdmin || test.createdBy === uid)
      );
      if (requestId.current === id) {
        setState({ scope, tests, loading: false, error: null });
      }
    } catch (error) {
      if (requestId.current !== id) return;
      debugError('Ошибка загрузки тестов:', error);
      setState({ scope, tests: [], loading: false, error: 'Не удалось загрузить список тестов' });
    }
  }, [course, uid, isSuperAdmin, scope]);

  useEffect(() => {
    void loadTests();
    return () => { requestId.current += 1; };
  }, [loadTests]);

  // До запуска эффекта старый список уже не относится к текущему курсу или пользователю.
  const current = state.scope === scope
    ? state
    : { tests: [], loading: Boolean(uid && course), error: null };
  const nextLevelCache = useMemo(() => Object.fromEntries(
    current.tests.map((test) => [test.id, test.title])
  ), [current.tests]);

  const refreshTests = useCallback(() => { void loadTests(); }, [loadTests]);
  const removeTest = useCallback((testId: string) => {
    setState((prev) => prev.scope === scope
      ? { ...prev, tests: prev.tests.filter((test) => test.id !== testId) }
      : prev);
  }, [scope]);

  return {
    tests: current.tests,
    loading: current.loading,
    error: current.error,
    nextLevelCache,
    loadTests,
    refreshTests,
    removeTest,
  };
}
