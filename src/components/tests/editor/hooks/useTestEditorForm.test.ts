import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTestEditorForm } from './useTestEditorForm';

vi.mock('../../../../lib/tests', () => ({ getTestById: vi.fn() }));

afterEach(() => vi.restoreAllMocks());

describe('защита вопросов от удаления', () => {
  it('сохраняет содержимое при вводе 15 → 1 → 15', () => {
    const { result } = renderHook(() => useTestEditorForm({ testId: null }));
    act(() => result.current.handlers.handleQuestionCountInputChange('15'));
    const last = { ...result.current.form.questions[14], questionText: 'Сохранить' };
    act(() => result.current.handlers.handleQuestionChange(14, last));
    act(() => result.current.handlers.handleQuestionCountInputChange('1'));
    expect(result.current.form.questions).toHaveLength(15);
    expect(result.current.form.questionCountError).toContain('Удалите');
    act(() => result.current.handlers.handleQuestionCountInputChange('15'));
    expect(result.current.form.questions[14]).toEqual(last);
    expect(result.current.form.questionCountError).toBeNull();
  });

  it('удаляет вопрос только после подтверждения', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { result } = renderHook(() => useTestEditorForm({ testId: null }));
    act(() => result.current.handlers.handleQuestionDelete(0));
    expect(result.current.form.questions).toHaveLength(10);
    act(() => result.current.handlers.handleQuestionDelete(0));
    expect(result.current.form.questions).toHaveLength(9);
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
