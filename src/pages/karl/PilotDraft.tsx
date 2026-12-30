import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link } from 'react-router-dom';
import { callKarl, KarlError } from './client';

type Draft = {
  id: string;
  kind: 'create' | 'page' | 'lesson' | 'book';
  target: string;
  before: string;
  after: string;
  expires: number;
};
type DraftStatus = { draft: Draft | null; undoId?: string };
type ActionResult = { message: string; url?: string };
const primary =
  'rounded-full bg-accent px-6 py-3 text-sm font-medium text-white hover:bg-accent-deep disabled:opacity-50';
const secondary =
  'rounded-full border border-border px-6 py-3 text-sm font-medium text-ink hover:bg-bg disabled:opacity-50';

function safeResultPath(value?: string) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  try {
    const parsed = new URL(value, window.location.origin);
    if (parsed.origin !== window.location.origin) return null;
    if (parsed.pathname.startsWith('/projects/') || parsed.pathname === '/booking/account')
      return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    /* Некорректный адрес не показываем. */
  }
  return null;
}

function actionLabel(kind: Draft['kind']) {
  if (kind === 'create') return 'Опубликовать страницу';
  if (kind === 'book') return 'Забронировать';
  return 'Внести правку';
}

export default function PilotDraft({ user }: { user: User }) {
  const [status, setStatus] = useState<DraftStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ActionResult | null>(null);
  const [uncertainId, setUncertainId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const active = useRef(true);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await callKarl<DraftStatus>(user, 'draftStatus');
      if (active.current) setStatus(next);
    } catch {
      if (active.current) setError('Не удалось получить состояние черновика.');
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  }, [user]);

  useEffect(() => {
    active.current = true;
    void refresh();
    const update = () => { if (!document.hidden) void refresh(); };
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
      active.current = false;
    };
  }, [refresh]);

  async function act(action: 'commit' | 'discard' | 'undo', id: string) {
    if (inFlight.current || uncertainId === id) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const response = await callKarl<ActionResult>(user, action, { id });
      if (active.current) {
        setResult(response);
        setStatus((previous) =>
          previous ? { draft: null, undoId: action === 'discard' ? previous.undoId : undefined } : null,
        );
      }
    } catch (reason) {
      if (active.current) {
        if (reason instanceof KarlError && reason.status < 500) {
          setError(reason.message);
          return;
        }
        setUncertainId(id);
        setError(
          'Результат действия неизвестен. Проверьте состояние через «Обновить» и результат в соответствующем разделе, прежде чем действовать снова. Повтор для этого черновика заблокирован.',
        );
      }
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  }

  const draft = status?.draft;
  const resultPath = safeResultPath(result?.url);
  if (!draft && !status?.undoId && !error && !result && !uncertainId) return null;
  return (
    <section className="rounded-[24px] border border-border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            Закрытый предпросмотр
          </p>
          <h2 className="mt-2 font-display text-2xl text-ink">Черновик Карла</h2>
        </div>
        <button type="button" className={secondary} disabled={busy} onClick={() => void refresh()}>
          Обновить
        </button>
      </div>
      {busy && !status && <p className="mt-4 text-sm text-muted">Загружаем черновик…</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
      {uncertainId && !error && (
        <p role="status" className="mt-4 text-sm text-muted">
          Результат предыдущего действия неизвестен. Проверьте его в соответствующем разделе; повтор для
          этого объекта заблокирован.
        </p>
      )}
      {result && (
        <p role="status" className="mt-4 text-sm text-ink">
          {result.message}{' '}
          {resultPath && (
            <Link className="text-accent underline" to={resultPath}>
              Открыть результат
            </Link>
          )}
        </p>
      )}
      {status && !draft && (
        <div className="mt-4 text-sm leading-relaxed text-muted">
          <p>
            Черновика пока нет. Попросите Карла в личном чате подготовить страницу, правку или бронь, затем
            обновите этот экран.
          </p>
          {status.undoId && (
            <button
              type="button"
              className={`${secondary} mt-4`}
              disabled={busy || uncertainId === status.undoId}
              onClick={() => {
                if (status.undoId && window.confirm('Откатить последнюю правку?'))
                  void act('undo', status.undoId);
              }}
            >
              Откатить последнюю правку
            </button>
          )}
        </div>
      )}
      {draft && (
        <div className="mt-5 space-y-4">
          <p className="text-sm text-ink">
            <strong>
              {draft.kind === 'create'
                ? 'Публикация страницы'
                : draft.kind === 'book'
                  ? 'Бронирование'
                  : 'Правка'}
            </strong>{' '}
            · {draft.target}
          </p>
          <p className="text-sm text-muted">
            Действует до{' '}
            {new Date(draft.expires).toLocaleString('ru-RU', {
              timeZone: 'Asia/Tbilisi',
              dateStyle: 'medium',
              timeStyle: 'short',
            })}{' '}
            (Тбилиси).
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ['До', draft.before],
              ['После', draft.after],
            ].map(([label, text]) => (
              <div key={label} className="min-w-0 rounded-2xl bg-bg p-4">
                <h3 className="text-sm font-medium text-ink">{label}</h3>
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm text-ink">
                  {text}
                </pre>
              </div>
            ))}
          </div>
          {uncertainId === draft.id && (
            <p className="text-sm text-muted">
              Повтор для этого черновика заблокирован: сначала проверьте результат.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={primary}
              disabled={busy || uncertainId === draft.id || draft.expires <= Date.now()}
              onClick={() => {
                const detail =
                  draft.kind === 'book'
                    ? `\n\nОбъект: ${draft.target}\n\nДо:\n${draft.before}\n\nПосле:\n${draft.after}`
                    : `\n\nОбъект: ${draft.target}`;
                if (window.confirm(`${actionLabel(draft.kind)}?${detail}`)) void act('commit', draft.id);
              }}
            >
              {actionLabel(draft.kind)}
            </button>
            <button
              type="button"
              className={secondary}
              disabled={busy || uncertainId === draft.id}
              onClick={() => void act('discard', draft.id)}
            >
              Отменить черновик
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
