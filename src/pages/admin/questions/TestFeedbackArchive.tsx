import { useEffect, useState } from 'react';
import { debugError } from '../../../lib/debug';
import {
  markFeedbackReviewed, watchQuestionFeedback, type QuestionFeedback,
} from '../../../lib/testQuestionFeedback';

function FeedbackCard({ item }: { item: QuestionFeedback }) {
  const { question, reviewed } = item;
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  async function toggleReviewed() {
    setFailed(false);
    setSaving(true);
    try {
      await markFeedbackReviewed(item.id, !reviewed);
    } catch (error) {
      debugError('[TestFeedbackArchive] Не удалось изменить статус', error);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-4 [overflow-wrap:anywhere] sm:p-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm text-slate-600">
        <h2 className="font-semibold text-slate-900">{item.testTitle} · Вопрос {item.questionIndex + 1}</h2>
        <time dateTime={item.createdAt.toISOString()}>
          {item.createdAt.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}
        </time>
      </div>
      <p className="whitespace-pre-wrap border-l-2 border-blue-400 pl-3 leading-6 text-slate-900">{item.text}</p>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium text-slate-700">Вопрос и варианты на момент отправки</summary>
        <p className="my-3 whitespace-pre-wrap">{question.questionText}</p>
        <ol className="ml-6 list-[upper-alpha] space-y-2">
          {item.answerOrder.map((index) => {
            const answer = question.answers[index];
            if (!answer) return null;
            return (
              <li key={index}>
                {answer.text}
                {item.selectedIndex === index && <strong className="ml-2 text-blue-800">Выбор студента</strong>}
                {answer.id === question.correctAnswerId && <strong className="ml-2 text-emerald-800">По ключу</strong>}
              </li>
            );
          })}
        </ol>
        {item.selectedIndex === null && <p className="mt-3 text-slate-600">Отправлено до выбора ответа.</p>}
        {question.explanation && <p className="mt-3 whitespace-pre-wrap"><b>Разбор. </b>{question.explanation}</p>}
        <p className="mt-3 text-xs text-slate-500">ID теста {item.testId} · ID вопроса {question.id}</p>
      </details>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className={reviewed ? 'text-slate-600' : 'font-medium text-blue-800'}>
          {reviewed ? 'Разобрано' : 'Новое'}
        </span>
        <button type="button" disabled={saving} onClick={toggleReviewed}
          className="rounded-lg border border-slate-300 px-3 py-2 hover:bg-slate-50 disabled:opacity-50">
          {reviewed ? 'Вернуть в новые' : 'Отметить разобранным'}
        </button>
      </div>
      {failed && <p role="alert" className="mt-2 text-red-800">Не удалось сохранить статус. Повторите попытку.</p>}
    </li>
  );
}

export function TestFeedbackArchive({ courseId }: { courseId: string }) {
  const [items, setItems] = useState<QuestionFeedback[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('new');
  const [search, setSearch] = useState('');

  useEffect(() => watchQuestionFeedback(courseId, setItems, (error) => {
    debugError('[TestFeedbackArchive] Не удалось загрузить комментарии', error);
    setFailed(true);
  }), [courseId]);

  if (failed) return <p role="alert" className="text-red-800">Не удалось загрузить комментарии к тестам.</p>;
  if (!items) return <p role="status">Загружаем комментарии…</p>;
  if (items.length === 0) return <p>Пока нет комментариев к тестам этого курса.</p>;

  const term = search.trim().toLowerCase();
  const fresh = items.filter((item) => !item.reviewed).length;
  const visible = items.filter((item) => {
    if (filter !== 'all' && item.reviewed !== (filter === 'reviewed')) return false;
    return [item.testTitle, item.text, item.question.questionText, item.question.id, item.testId]
      .some((value) => value.toLowerCase().includes(term));
  });

  return (
    <section aria-label="Комментарии к тестам">
      <div className="mb-4 flex flex-wrap gap-3 text-sm">
        <select aria-label="Статус комментария" value={filter} onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="new">Новые ({fresh})</option>
          <option value="reviewed">Разобранные ({items.length - fresh})</option>
          <option value="all">Все ({items.length})</option>
        </select>
        <input type="search" aria-label="Поиск по комментариям" value={search}
          placeholder="Тест, вопрос или комментарий" onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-auto rounded-lg border border-slate-300 px-3 py-2" />
      </div>
      {visible.length === 0 && <p>{term ? 'Ничего не найдено.' : 'В этой категории пока нет комментариев.'}</p>}
      <ul className="space-y-4">
        {visible.map((item) => <FeedbackCard key={item.id} item={item} />)}
      </ul>
    </section>
  );
}
