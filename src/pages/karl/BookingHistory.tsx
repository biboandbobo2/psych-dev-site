import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Link } from 'react-router-dom';
import { BOOKING_TIME_ZONE } from '../../lib/bookingCancellation';
import { callKarl, KarlError } from './client';

type History = {
  from: string;
  to: string;
  past: number;
  minutes: number;
  upcoming: number;
  profiles: number;
  complete: boolean;
  months: Record<string, number>;
  rooms: Record<string, number>;
  cancelled: number | null;
};

function todayInTbilisi() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOOKING_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (name: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === name)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function Breakdown({ title, values }: { title: string; values: Record<string, number> }) {
  const entries = Object.entries(values);
  return (
    <div>
      <h3 className="font-medium text-ink">{title}</h3>
      {entries.length ? (
        <ul className="mt-2 space-y-1 text-sm text-muted">
          {entries.map(([name, count]) => (
            <li key={name} className="flex justify-between gap-4">
              <span className="break-words">{name}</span>
              <span className="shrink-0 text-ink">{count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">Нет данных</p>
      )}
    </div>
  );
}

export default function BookingHistory({ user }: { user: User }) {
  const [today] = useState(todayInTbilisi);
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [result, setResult] = useState<History | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!from || !to || from > to) {
      setError('Проверьте даты: начало периода должно быть не позже конца.');
      return;
    }
    setLoading(true);
    setError('');
    setResult(null);
    try {
      setResult(await callKarl<History>(user, 'history', { from, to }));
    } catch (reason) {
      setError(
        reason instanceof KarlError
          ? reason.message
          : 'Не удалось получить историю бронирований. Попробуйте ещё раз.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-[24px] border border-border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Кабинеты</p>
          <h2 className="mt-2 font-display text-2xl text-ink">Мои бронирования</h2>
        </div>
        <Link to="/booking/account" className="text-sm font-medium text-accent underline">
          Открыть кабинет бронирования
        </Link>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        Выберите период, чтобы посмотреть данные о бронированиях. Даты указаны по времени Тбилиси.
      </p>
      <form onSubmit={submit} className="mt-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-muted">
          С
          <input
            type="date"
            required
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
            className="rounded-xl border border-border bg-bg px-3 py-2 text-ink"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-muted">
          По
          <input
            type="date"
            required
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className="rounded-xl border border-border bg-bg px-3 py-2 text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-50"
        >
          {loading ? 'Считаем…' : 'Посчитать'}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-4 text-sm text-ink">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-6 border-t border-border pt-5">
          <p className="text-sm text-muted">
            Период: {result.from} — {result.to}
          </p>
          {!result.complete && (
            <p role="status" className="mt-3 rounded-xl bg-pastel-ochre p-3 text-sm text-ink">
              Показаны только найденные бронирования. Итог может быть больше.
            </p>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              [result.past, 'Прошедшие бронирования'],
              [result.minutes, 'Минут в прошедших'],
              [result.upcoming, 'Предстоящие'],
              [result.profiles, 'Профилей'],
            ].map(([value, label]) => (
              <div key={label} className="rounded-2xl bg-bg p-4">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 text-xl font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <Breakdown title="По месяцам" values={result.months} />
            <Breakdown title="По кабинетам" values={result.rooms} />
          </div>
          <p className="mt-5 text-sm text-muted">
            Отмены: {result.cancelled === null ? 'нет данных' : result.cancelled}. Данные об отменах могут
            быть неполными.
          </p>
        </div>
      )}
    </section>
  );
}
