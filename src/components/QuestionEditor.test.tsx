import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuestionEditor } from './QuestionEditor';
import { createEmptyQuestion } from './tests/editor/hooks/useTestEditorForm';

vi.mock('./questions/editor/QuestionMediaUploader', () => ({ QuestionMediaUploader: () => null }));

afterEach(() => vi.restoreAllMocks());

describe('защита вариантов ответа', () => {
  it('требует подтверждения при удалении кнопкой и выбором количества', () => {
    const onChange = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const question = createEmptyQuestion();
    question.answers.push({ id: 'five', text: 'Пятый' }, { id: 'six', text: 'Шестой' });
    render(<QuestionEditor question={question} questionNumber={1} onChange={onChange} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByText('– Удалить'));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.calls[0][0].answers).toHaveLength(4);
  });
});
