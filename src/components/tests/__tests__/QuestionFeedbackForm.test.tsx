import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QuestionFeedbackForm } from '../QuestionFeedbackForm';
import { QuestionChangedError, sendQuestionFeedback, type FeedbackContext } from '../../../lib/testQuestionFeedback';

vi.mock('../../../lib/testQuestionFeedback', () => ({
  sendQuestionFeedback: vi.fn(),
  QuestionChangedError: class extends Error {},
}));

const context: FeedbackContext = {
  test: { id: 'quiz', course: 'development', title: 'Тест', questions: [] },
  questionIndex: 0,
  displayedAnswers: [{ id: 'b', text: 'Второй' }, { id: 'a', text: 'Первый' }],
  selectedAnswer: null,
};

function openForm() {
  render(<QuestionFeedbackForm {...context} />);
  fireEvent.click(screen.getByText('Оставить комментарий к вопросу'));
  return screen.getByRole('textbox');
}

describe('Комментарий к вопросу', () => {
  it('пустой текст не отправляется, черновик сохраняется при сворачивании', () => {
    const field = openForm();
    fireEvent.change(field, { target: { value: '  ' } });
    expect(screen.getByText('Отправить')).toBeDisabled();
    fireEvent.change(field, { target: { value: 'Два варианта' } });
    fireEvent.click(screen.getByText('Свернуть комментарий'));
    fireEvent.click(screen.getByText('Продолжить комментарий'));
    expect(screen.getByRole('textbox')).toHaveValue('Два варианта');
  });

  it('после ошибки оставляет текст и позволяет повторить отправку', async () => {
    vi.mocked(sendQuestionFeedback).mockRejectedValueOnce(new Error()).mockResolvedValueOnce();
    fireEvent.change(openForm(), { target: { value: 'Два варианта' } });
    fireEvent.click(screen.getByText('Отправить'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось отправить');
    expect(screen.getByRole('textbox')).toHaveValue('Два варианта');
    fireEvent.click(screen.getByText('Отправить'));
    expect(await screen.findByRole('status')).toHaveTextContent('Спасибо');
    expect(sendQuestionFeedback).toHaveBeenLastCalledWith(context, 'Два варианта');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('не сообщает об успехе, если автор уже изменил вопрос', async () => {
    vi.mocked(sendQuestionFeedback).mockRejectedValueOnce(new QuestionChangedError());
    fireEvent.change(openForm(), { target: { value: 'А что значит «позже»?' } });
    fireEvent.click(screen.getByText('Отправить'));
    expect(await screen.findByRole('alert')).toHaveTextContent('изменили вопрос');
    expect(screen.getByRole('textbox')).toHaveValue('А что значит «позже»?');
  });
});
