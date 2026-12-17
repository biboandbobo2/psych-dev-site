import { useEffect, useState } from 'react';
import { useAuthStore, useCourseAccessChecker } from '../../../stores/useAuthStore';
import { getPublishedTestsWithQuestions } from '../../../lib/tests';
import { debugError } from '../../../lib/debug';
import type { Test } from '../../../types/tests';

const empty: Test[] = [];

export function useSearchTests(open: boolean) {
  const uid = useAuthStore(state => state.user?.uid);
  const access = useCourseAccessChecker();
  const [loaded, setLoaded] = useState<{ uid: string; access: typeof access; tests: Test[] }>();
  const current = loaded && loaded.uid === uid && loaded.access === access ? loaded : undefined;
  useEffect(() => {
    if (!open || !uid || current) return;
    let active = true;
    getPublishedTestsWithQuestions(access)
      .then(tests => { if (active) setLoaded({ uid, access, tests }); })
      .catch(error => {
        debugError('Не удалось загрузить тесты для поиска', error);
        if (active) setLoaded({ uid, access, tests: [] });
      });
    return () => { active = false; };
  }, [open, uid, access, current]);
  return { tests: current?.tests ?? empty, testsLoading: Boolean(open && uid && !current) };
}
