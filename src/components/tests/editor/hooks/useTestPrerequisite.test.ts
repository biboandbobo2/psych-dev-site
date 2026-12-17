import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TestSummary } from '../../../../types/tests';
import { useTestPrerequisite } from './useTestPrerequisite';

const level = (id: string, prerequisiteTestId?: string): TestSummary => ({
  id, prerequisiteTestId, title: id, course: 'development', rubric: 'full-course', status: 'published',
  createdAt: new Date(), updatedAt: new Date(), createdBy: 'teacher', questionCount: 1,
});

describe('защита цепочки тестов', () => {
  const existingTests = [level('a'), level('b', 'a'), level('c', 'b'), level('d')];
  it('сохраняет три действующих уровня и запрещает замыкание цепочки и четвёртый уровень', () => {
    const canLink = (testId: string | null, target: string) =>
      renderHook(() => useTestPrerequisite({ existingTests, testId })).result.current.canAttachPrerequisite(target);
    expect(canLink('c', 'b')).toBe(true);
    expect(canLink('b', 'a')).toBe(true);
    expect(canLink('a', 'c')).toBe(false);
    expect(canLink(null, 'c')).toBe(false);
    expect(canLink('a', 'd')).toBe(false);
    expect(canLink(null, 'd')).toBe(true);
  });
});
