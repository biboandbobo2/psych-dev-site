import { getFirestore } from 'firebase-admin/firestore';
import { DURATION_OPTIONS, ROOMS } from '../../src/pages/booking/types.js';
import { BOOKING_UTC_OFFSET } from '../../src/lib/bookingCancellation.js';
import { getAltegConfig } from './altegClient.js';
import { handleBook, handleBusy, handleCheck, handleFindClients, handleSlots } from './bookingHandlers.js';
import { PilotError, type Pilot } from './karlIdentity.js';

const ROOM_NAMES = ['Бордовый', 'Лазурный', 'Изумрудный'] as const;
type RoomName = (typeof ROOM_NAMES)[number];
export type RoomRequest = {
  date: string;
  time: string;
  room: RoomName;
  minutes: 60 | 90;
  format: 'individual' | 'group';
};

function parseRoom(data: Record<string, unknown>): RoomRequest {
  const { date, time, room, minutes, format } = data;
  if (
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(date + 'T00:00:00Z')) ||
    new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date ||
    typeof time !== 'string' ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    !ROOM_NAMES.includes(room as RoomName) ||
    (minutes !== 60 && minutes !== 90) ||
    (format !== 'individual' && format !== 'group') ||
    (format === 'group' && room === 'Изумрудный')
  ) {
    throw new PilotError(400, 'Укажите корректные дату, время, кабинет, длительность и формат.');
  }
  const [h, m] = time.split(':').map(Number);
  const start = h * 60 + m;
  if (
    start < 9 * 60 ||
    start + minutes > 22 * 60 ||
    Date.parse(`${date}T${time}:00${BOOKING_UTC_OFFSET}`) <= Date.now()
  ) {
    throw new PilotError(400, 'Выберите будущее время в пределах 09:00–22:00 по Тбилиси.');
  }
  return { date, time, room: room as RoomName, minutes, format };
}

function details(request: RoomRequest) {
  const room = ROOMS.find(
    (r) => r.name === request.room + ' кабинет' || r.name.startsWith(request.room + ' '),
  );
  const duration = DURATION_OPTIONS.find((d) => d.minutes === request.minutes);
  if (!room || !duration) throw new PilotError(400, 'Кабинет или длительность недоступны.');
  return {
    staffId: Number(room.id),
    serviceId: Number(duration.serviceId),
    datetime: `${request.date}T${request.time}:00${BOOKING_UTC_OFFSET}`,
    price:
      request.format === 'individual'
        ? request.minutes === 60
          ? 25
          : 35
        : request.minutes === 60
          ? 30
          : 45,
  };
}

function slotTime(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  const [h, m] = value.split(':').map(Number);
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function busyStart(value: unknown): number {
  if (typeof value !== 'string') return NaN;
  // Alteg may return local wall time without an offset.
  const local = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}$/.test(value);
  return Date.parse(local ? value.replace(' ', 'T') + BOOKING_UTC_OFFSET : value);
}

async function ensureAvailable(request: RoomRequest, config: ReturnType<typeof getAltegConfig>) {
  const { companyId, partnerToken, userToken } = config;
  const { staffId, serviceId, datetime } = details(request);
  const [slots, busy] = await Promise.all([
    handleSlots(companyId, String(staffId), request.date, String(serviceId), partnerToken),
    handleBusy(companyId, String(staffId), request.date, partnerToken, userToken, false),
  ]);
  if (
    !Array.isArray(slots) ||
    !slots.some((s) => s && slotTime(s.time) === request.time) ||
    !Array.isArray(busy)
  ) {
    throw new PilotError(409, 'Это время недоступно. Выберите другой слот.');
  }
  const start = Date.parse(datetime);
  const end = start + request.minutes * 60_000;
  for (const interval of busy) {
    const from = busyStart(interval?.start);
    const length = interval?.lengthSeconds;
    if (
      !Number.isFinite(from) ||
      typeof length !== 'number' ||
      !Number.isFinite(length) ||
      length <= 0 ||
      (start < from + length * 1000 && end > from)
    ) {
      throw new PilotError(409, 'Это время недоступно. Выберите другой слот.');
    }
  }
  const checked = await handleCheck(companyId, [{ id: 1, staffId, serviceId, datetime }], partnerToken);
  if (checked === false || (checked && typeof checked === 'object' && checked.success === false)) {
    throw new PilotError(409, 'Это время недоступно. Выберите другой слот.');
  }
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[+\d\s().-]+$/.test(value)) return null;
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return '+' + digits;
}

async function clientFor(p: Pilot, config: ReturnType<typeof getAltegConfig>) {
  const clients = await handleFindClients(
    config.companyId,
    p.email,
    undefined,
    config.partnerToken,
    config.userToken,
  );
  const matches = clients.filter(
    (c) => typeof c.email === 'string' && c.email.trim().toLowerCase() === p.email.trim().toLowerCase(),
  );
  const phones = new Set(matches.map((c) => normalizePhone(c.phone)));
  if (!matches.length || phones.size !== 1 || phones.has(null)) {
    throw new PilotError(409, 'Не удалось однозначно определить телефон в системе бронирования.');
  }
  return { phone: [...phones][0]!, name: p.user.displayName || matches[0].name || p.email };
}

export async function prepareRoom(
  _p: Pilot,
  data: Record<string, unknown>,
): Promise<{ target: string; after: string; booking: RoomRequest }> {
  const booking = parseRoom(data);
  const config = getAltegConfig();
  await ensureAvailable(booking, config);
  const { price } = details(booking);
  const format = booking.format === 'individual' ? 'индивидуальная практика' : 'группа, пара или дети';
  return {
    target: '/booking',
    after: `${booking.date} в ${booking.time} (Тбилиси), ${booking.minutes} мин, ${booking.room} кабинет, ${format}. Разовая бронь — ${price} gel.`,
    booking,
  };
}

export async function confirmRoom(p: Pilot, booking: RoomRequest): Promise<void> {
  const request = parseRoom(booking);
  const config = getAltegConfig();
  const client = await clientFor(p, config);
  const snap = await getFirestore().collection('users').doc(p.uid).get();
  const notify = snap.data()?.prefs?.emailBookingConfirmations !== false;
  await ensureAvailable(request, config);
  const { staffId, serviceId, datetime } = details(request);
  try {
    const result = await handleBook(
      config.companyId,
      {
        appointments: [{ staffId, serviceId, datetime }],
        name: client.name,
        phone: client.phone,
        email: p.email,
        comment: request.format === 'group' ? 'Группа, пара или дети' : 'Индивидуальная практика',
      },
      config.partnerToken,
      notify,
    );
    if (!result || (Array.isArray(result) && result.length === 0)) throw new Error('Empty booking result');
  } catch {
    // The request may have reached Alteg. Never retry a potentially completed booking.
    throw new PilotError(
      502,
      'Результат бронирования неизвестен. Проверьте записи в личном кабинете перед новой попыткой.',
    );
  }
}
