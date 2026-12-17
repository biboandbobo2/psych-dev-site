import { useEffect, useState } from 'react';
import type { TestSummary } from '../../../types/tests';
import { useCourseAccessChecker } from '../../../stores/useAuthStore';
import { getPublishedTests } from '../../../lib/tests';
import { debugError } from '../../../lib/debug';

const testsCache = new Map<string, TestSummary[]>();
let publishedTestsPromise: Promise<TestSummary[]> | null = null;

async function loadPublishedTests(): Promise<TestSummary[]> {
  if (!publishedTestsPromise) {
    publishedTestsPromise = getPublishedTests().catch((error) => {
      publishedTestsPromise = null;
      throw error;
    });
  }
  return publishedTestsPromise;
}

export function usePeriodTests(periodId: string | undefined, course: string) {
  const allowed = useCourseAccessChecker()(course);
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (!periodId || !allowed) {
      setTests([]);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const key = JSON.stringify([course, periodId]);
    const cached = testsCache.get(key);
    if (cached) {
      setTests(cached);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const run = async () => {
      try {
        setLoading(true);
        const allTests = await loadPublishedTests();
        if (cancelled) return;
        const filtered = allTests.filter((test) => test.rubric === periodId && test.course === course);
        testsCache.set(key, filtered);
        setTests(filtered);
      } catch (error) {
        if (!cancelled) {
          debugError('[usePeriodTests] Failed to load tests for period:', periodId, error);
          setTests([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, [periodId, course, allowed]);

  return { tests: allowed ? tests.filter(t => t.course === course && t.rubric === periodId) : [], loading };
}
