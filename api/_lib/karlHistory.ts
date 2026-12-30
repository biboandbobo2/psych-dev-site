import { getFirestore } from 'firebase-admin/firestore';
import { getAltegConfig, altegAuthHeaders } from './altegClient.js';
import { handleFindClients, type BookingRecord } from './bookingHandlers.js';
import { PilotError, type Pilot, digest } from './karlIdentity.js';

type Row = BookingRecord & { client?: { id: number } };
type Page = { data: Row[]; meta?: { total_count?: number } };
type Load = (id: number, page: number) => Promise<Page>;
export function day(ms: number) {
  return new Date(ms + 4 * 3600000).toISOString().slice(0, 10);
}
export function validDay(date: unknown): date is string {
  return (
    typeof date === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export async function collectRecords(ids: number[], load: Load) {
  const unique = new Map<number, Row>();
  let complete = true;
  if (!ids.length || ids.length > 10)
    throw new PilotError(409, 'Не удалось подтвердить связь с Altegio. Проверьте личный кабинет.');
  for (const id of new Set(ids)) {
    const seen = new Set<number>();
    for (let page = 1; page <= 30; page++) {
      let response: Page;
      try {
        response = await load(id, page);
      } catch {
        if (!unique.size) throw new PilotError(503, 'Altegio не вернул историю. Повторите позже.');
        complete = false;
        break;
      }
      const total = response.meta?.total_count,
        rows = response.data;
      if (!Array.isArray(rows)) throw new PilotError(502, 'Не удалось проверить список броней.');
      const before = seen.size;
      for (const row of rows) {
        if (
          !Number.isSafeInteger(row?.id) ||
          Number(row.client?.id) !== id ||
          !Number.isFinite(Date.parse(row.datetime)) ||
          !/(Z|[+-]\d\d:?\d\d)$/.test(row.datetime) ||
          !Number.isFinite(row.length) ||
          row.length < 0 ||
          typeof row.deleted !== 'boolean'
        ) {
          complete = false;
          continue;
        }
        seen.add(row.id);
        unique.set(row.id, row);
      }
      if (typeof total === 'number' && total >= 0) {
        if (seen.size === total) break;
        if (!rows.length || seen.size > total) {
          complete = false;
          break;
        }
      } else if (!rows.length) break;
      if (seen.size === before || page === 30) {
        complete = false;
        break;
      }
    }
  }
  return { rows: [...unique.values()], complete };
}
export function summary(rows: Row[], from: string, to: string, now: number) {
  const rooms: Record<string, number> = Object.create(null),
    months: Record<string, number> = Object.create(null);
  let past = 0,
    upcoming = 0,
    seconds = 0,
    cancelled = 0;
  for (const row of rows) {
    const ts = Date.parse(row.datetime),
      date = day(ts);
    if (date < from || date > to) continue;
    if (row.deleted) {
      cancelled++;
      continue;
    }
    if (ts >= now) {
      upcoming++;
      continue;
    }
    past++;
    seconds += row.length;
    const month = date.slice(0, 7),
      room = row.staff?.name || 'Кабинет';
    months[month] = (months[month] || 0) + 1;
    rooms[room] = (rooms[room] || 0) + 1;
  }
  return {
    from,
    to,
    past,
    minutes: Math.round(seconds / 60),
    upcoming,
    months,
    rooms,
    cancelled: cancelled || null,
  };
}
export async function history(p: Pilot, from: unknown, end: unknown) {
  const now = Date.now(),
    to = end || day(now);
  if (!validDay(from) || !validDay(to) || from > to)
    throw new PilotError(400, 'Проверьте даты начала и конца периода.');
  const { companyId, partnerToken, userToken } = getAltegConfig();
  // Only an operator-approved, unchanged secondary contact may extend the verified email.
  const profile = (await getFirestore().collection('users').doc(p.uid).get()).data();
  const phone = String(profile?.phone || '').replace(/\D/g, '');
  const verified = phone && p.member.phoneHash === digest(phone) ? phone : undefined;
  const clients = await handleFindClients(companyId, p.email, verified, partnerToken, userToken);
  const ids = clients
    .filter(
      (c) =>
        c.email?.toLowerCase() === p.email.toLowerCase() ||
        (verified && p.member.extraIds?.includes(c.id) && c.phone?.replace(/\D/g, '') === verified),
    )
    .map((c) => c.id)
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  const result = await collectRecords(ids, async (id, page) => {
    const params = new URLSearchParams({
      client_id: String(id),
      start_date: from,
      end_date: to,
      count: '50',
      page: String(page),
    });
    const r = await fetch('https://api.alteg.io/api/v1/records/' + companyId + '?' + params, {
      headers: altegAuthHeaders(partnerToken, userToken),
      redirect: 'error',
      signal: AbortSignal.timeout(8500),
    });
    if (!r.ok) throw Error('ALTEG');
    const json = await r.json();
    if (!json.success) throw Error('ALTEG');
    return json;
  });
  const consistent =
    (!p.member.extraIds || p.member.extraIds.every((id: number) => ids.includes(id))) &&
    clients.length < 20;
  return {
    ...summary(result.rows, from, to, now),
    profiles: ids.length,
    complete: consistent && result.complete,
  };
}
