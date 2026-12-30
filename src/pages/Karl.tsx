import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { callKarl, KarlError } from './karl/client';
import BookingHistory from './karl/BookingHistory';
import PilotDraft from './karl/PilotDraft';

type KarlStatus = { linked: boolean; canPublish: boolean; courses: string[]; allCourses: boolean };
const button =
  'inline-flex items-center justify-center rounded-full bg-accent px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-50';
const secondary =
  'inline-flex items-center justify-center rounded-full border border-border px-6 py-3 text-sm font-medium text-ink transition-colors hover:bg-bg disabled:opacity-50';

function KarlContent({ user }: { user: User }) {
  const page = useLocation().state?.page;
  const [shared, setShared] = useState(false);
  const [status, setStatus] = useState<KarlStatus | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);

  const run = useCallback(
    async (action: 'status' | 'link' | 'unlink') => {
      setBusy(true);
      setError('');
      try {
        if (action === 'status') {
          const result = await callKarl<KarlStatus>(user, action);
          if (active.current) {
            setStatus(result);
            if (result.linked) setLink(null);
          }
        } else if (action === 'link') {
          const result = await callKarl<{ url: string }>(user, action);
          const url = new URL(result.url);
          if (
            url.protocol !== 'https:' ||
            url.hostname !== 't.me' ||
            url.pathname !== '/Dom_Academy_bot' ||
            !url.searchParams.get('start')
          ) {
            throw new Error('Не удалось получить ссылку для привязки');
          }
          if (active.current) {
            setLink(url.href);
            window.location.assign(url.href);
          }
        } else {
          await callKarl<unknown>(user, action);
          if (active.current) {
            setLink(null);
            setStatus((previous) => (previous ? { ...previous, linked: false } : null));
          }
        }
      } catch (reason) {
        if (active.current) {
          if (reason instanceof KarlError && reason.status === 403) {
            setDenied(true);
            setStatus(null);
            setLink(null);
          } else setError('Не удалось выполнить запрос. Попробуйте ещё раз.');
        }
      } finally {
        if (active.current) setBusy(false);
      }
    },
    [user],
  );

  useEffect(() => {
    active.current = true;
    void run('status');
    return () => {
      active.current = false;
    };
  }, [run]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void run('status');
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [run]);

  if (denied)
    return (
      <div className="mx-auto max-w-2xl rounded-[22px] border border-border bg-card p-8">
        <h1 className="font-display text-3xl text-ink">Доступ закрыт</h1>
      </div>
    );

  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-border bg-card p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-4xl text-ink">Карл</h1>
          {status?.linked && (
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden />
              Telegram подключён
            </span>
          )}
        </div>
        {status?.linked ? (
          <>
            <p className="mt-4 leading-relaxed text-ink">
              Задайте вопрос в Telegram. Если попросите Карла внести правку или забронировать кабинет, здесь
              появится черновик для подтверждения.
            </p>
            <a
              className={button + ' mt-5'}
              href="https://t.me/Dom_Academy_bot"
              target="_blank"
              rel="noopener noreferrer"
            >
              Написать Карлу
            </a>
          </>
        ) : status ? (
          <>
            <p className="mt-4 leading-relaxed text-ink">
              Подключите Telegram, чтобы спрашивать Карла о своих бронированиях. В чате нажмите кнопку
              «Старт». Вводить это слово вручную не нужно.
            </p>
            <button
              type="button"
              className={button + ' mt-5'}
              disabled={busy}
              onClick={() => void run('link')}
            >
              {link ? 'Получить новую ссылку' : 'Подключить Telegram'}
            </button>
            {link && (
              <p className="mt-3 text-sm text-muted">
                <a className="text-accent underline" href={link}>
                  Открыть Telegram
                </a>{' '}
                · Ссылка действует 5 минут.
                <button
                  type="button"
                  className="ml-2 underline"
                  disabled={busy}
                  onClick={() => void run('status')}
                >
                  Проверить подключение
                </button>
              </p>
            )}
          </>
        ) : (
          !error && <p className="mt-4 text-muted">Проверяем подключение…</p>
        )}
        {status?.linked && typeof page === 'string' && page !== '/profile' && page !== '/' && (
          <div className="mt-5 border-t border-border pt-4">
            <p className="break-all text-sm text-muted">Открытая страница · {page}</p>
            <button
              className={secondary + ' mt-3'}
              disabled={shared}
              onClick={() => {
                void callKarl(user, 'context', { code: page })
                  .then(() => setShared(true))
                  .catch(() => setError('Не удалось передать страницу.'));
              }}
            >
              {shared ? 'Адрес передан на 15 минут' : 'Передать Карлу адрес страницы'}
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 text-sm text-ink">
            {error}{' '}
            <button type="button" className="ml-2 underline" onClick={() => void run('status')}>
              Повторить
            </button>
          </div>
        )}
      </section>
      {status?.linked && <PilotDraft user={user} />}
      {status && (
        <div className="divide-y divide-border rounded-[24px] border border-border bg-card">
          <details className="px-5 py-4 sm:px-8">
            <summary className="cursor-pointer font-medium text-ink">История бронирований</summary>
            <div className="mt-4">
              <BookingHistory user={user} />
            </div>
          </details>
          <details className="px-5 py-4 sm:px-8">
            <summary className="cursor-pointer font-medium text-ink">Настройки и доступ</summary>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-muted">Публикация</dt>
                <dd>{status.canPublish ? 'Разрешена' : 'Недоступна'}</dd>
              </div>
              <div>
                <dt className="text-muted">Курсы</dt>
                <dd>
                  {status.allCourses ? 'Все курсы' : status.courses.join(', ') || 'Нет доступных курсов'}
                </dd>
              </div>
            </dl>
            {status.linked && (
              <button
                className={secondary + ' mt-5'}
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Отвязать Telegram от аккаунта?')) void run('unlink');
                }}
              >
                Отвязать Telegram
              </button>
            )}
          </details>
        </div>
      )}
    </div>
  );
}

export default function Karl() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="p-6 text-muted">Загрузка…</div>;
  if (!user)
    return (
      <div className="mx-auto max-w-2xl space-y-4 rounded-[22px] border border-border bg-card p-8">
        <h1 className="font-display text-3xl text-ink">Войдите в аккаунт</h1>
        <p className="text-muted">Чтобы открыть Карла, войдите в аккаунт академии.</p>
        <Link to="/login" state={{ from: location }} className={button}>
          Войти / Зарегистрироваться
        </Link>
      </div>
    );
  return <KarlContent key={user.uid} user={user} />;
}
