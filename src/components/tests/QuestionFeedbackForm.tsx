import { useState, type FormEvent } from 'react';
import { QuestionChangedError, sendQuestionFeedback, type FeedbackContext } from '../../lib/testQuestionFeedback';

export function QuestionFeedbackForm(context: FeedbackContext) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const pending = state === 'sending';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || state !== 'idle') return;
    setState('sending');
    setError('');
    try {
      await sendQuestionFeedback(context, text);
      setState('sent');
    } catch (reason) {
      setState('idle');
      setError(reason instanceof QuestionChangedError
        ? 'Авторы уже изменили вопрос. Скопируйте комментарий, чтобы вернуться к нему позже.'
        : 'Не удалось отправить комментарий. Текст сохранён в поле, попробуйте ещё раз.');
    }
  }

  if (state === 'sent') {
    return <p role="status" className="mt-4 text-sm text-emerald-800">Спасибо! Комментарий отправлен авторам курса.</p>;
  }

  return (
    <div className="mt-3 text-left text-sm">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 font-medium text-slate-600 hover:text-blue-800 hover:underline">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinejoin="round" className="h-5 w-5">
          <path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-6 4v-4a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2Z" />
          <path d="M7 9h10M7 13h7" />
        </svg>
        {open ? 'Свернуть комментарий' : pending ? 'Отправляем…' : text ? 'Продолжить комментарий' : 'Оставить комментарий к вопросу'}
      </button>
      {open && (
        <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label className="block font-medium text-slate-900">
            Что осталось непонятным или с чем вы не согласны?
            <textarea autoFocus rows={4} maxLength={2000} required disabled={pending}
              value={text} onChange={(event) => setText(event.target.value)}
              placeholder="Например, «Мне подходят два варианта, потому что…»"
              className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 text-base font-normal text-slate-900" />
          </label>
          <p className="mt-2 text-slate-600">
            Авторы курса увидят вопрос, варианты и ваш выбор, если вы уже ответили. Имя не прикладываем. На баллы это не влияет.
          </p>
          {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <button type="submit" disabled={pending || !text.trim()}
              className="rounded-lg bg-blue-700 px-4 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-50">
              {pending ? 'Отправляем…' : 'Отправить'}
            </button>
            <span className="text-xs text-slate-500">{text.length} / 2000</span>
          </div>
        </form>
      )}
    </div>
  );
}
