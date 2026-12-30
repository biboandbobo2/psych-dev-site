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
          if (active.current) setLink(url.href);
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

  if (denied)
    return (
      <div className="mx-auto max-w-2xl rounded-[22px] border border-border bg-card p-8">
        <h1 className="font-display text-3xl text-ink">Доступ закрыт</h1>
      </div>
    );

  return (
    <main className="mx-auto max-w-5xl space-y-6">
      <header className="rounded-[28px] border border-border bg-pastel-sage px-6 py-8 sm:px-10 sm:py-10">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
          DOM Academy · помощник
        </p>
        <h1 className="font-display text-4xl text-ink sm:text-5xl">Карл</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink">
          Рабочее пространство для связи с Карлом и управления доступом к материалам академии.
        </p>
      </header>
      {status?.linked && typeof page === 'string' && (
        <section className="rounded-2xl bg-card border border-border p-5">
          <p>Открытая страница · {page}</p>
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
        </section>
      )}
      {error && (
        <div role="alert" className="rounded-2xl border border-border bg-card p-4 text-sm text-ink">
          {error}{' '}
          <button type="button" className="ml-2 underline" onClick={() => void run('status')}>
            Повторить
          </button>
        </div>
      )}
      {!status && !error && <p className="px-2 text-muted">Загружаем настройки…</p>}
      {status && (
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-[24px] border border-border bg-card p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Telegram</p>
            <h2 className="mt-2 font-display text-2xl text-ink">
              {status.linked ? 'Аккаунт привязан' : 'Свяжите аккаунты'}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Личные вопросы и сообщения отправляйте Карлу только в личном чате с ботом.
            </p>
            {status.linked ? (
              <button
                className={`${secondary} mt-6`}
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Отвязать Telegram от аккаунта?')) void run('unlink');
                }}
              >
                Отвязать Telegram
              </button>
            ) : (
              <>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Получите ссылку, откройте бота и нажмите «Старт». Ссылка действует 5 минут.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  {!link ? (
                    <button className={button} disabled={busy} onClick={() => void run('link')}>
                      Получить ссылку
                    </button>
                  ) : (
                    <a className={button} href={link} target="_blank" rel="noopener noreferrer">
                      Открыть бота в Telegram
                    </a>
                  )}
                  <button className={secondary} disabled={busy} onClick={() => void run('status')}>
                    Проверить привязку
                  </button>
                </div>
                {link && (
                  <button
                    className="mt-4 text-sm text-muted underline"
                    disabled={busy}
                    onClick={() => void run('link')}
                  >
                    Получить новую ссылку
                  </button>
                )}
              </>
            )}
          </section>
          <section className="rounded-[24px] border border-border bg-card p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Ваши права</p>
            <h2 className="mt-2 font-display text-2xl text-ink">Доступ к материалам</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div>
                <dt className="text-muted">Публикация</dt>
                <dd className="mt-1 text-ink">{status.canPublish ? 'Разрешена' : 'Недоступна'}</dd>
              </div>
              <div>
                <dt className="text-muted">Курсы</dt>
                <dd className="mt-1 break-words text-ink">
                  {status.allCourses
                    ? 'Все курсы'
                    : status.courses.length
                      ? status.courses.join(', ')
                      : 'Нет доступных курсов'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
      {status && <PilotDraft user={user} />}
      {status && <BookingHistory user={user} />}
    </main>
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
