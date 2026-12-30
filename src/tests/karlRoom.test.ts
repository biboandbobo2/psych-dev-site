import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pilot } from '../../api/_lib/karlIdentity';
import { prepareRoom, confirmRoom } from '../../api/_lib/karlRoom';

const mocks = vi.hoisted(() => ({
  slots: vi.fn(),
  busy: vi.fn(),
  check: vi.fn(),
  find: vi.fn(),
  book: vi.fn(),
  read: vi.fn(),
}));
vi.mock('../../api/_lib/bookingHandlers', () => ({
  handleSlots: mocks.slots,
  handleBusy: mocks.busy,
  handleCheck: mocks.check,
  handleFindClients: mocks.find,
  handleBook: mocks.book,
}));
vi.mock('../../api/_lib/altegClient', () => ({
  getAltegConfig: () => ({ companyId: 'company', partnerToken: 'partner', userToken: 'user' }),
}));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({ collection: () => ({ doc: () => ({ get: mocks.read }) }) }),
}));

const pilot = {
  uid: 'uid',
  email: 'pilot@example.test',
  user: { displayName: 'Pilot' },
} as unknown as Pilot;
const request = {
  date: '2030-06-02',
  time: '14:00',
  room: 'Бордовый',
  minutes: 90,
  format: 'group',
} as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2030-06-01T00:00:00Z'));
  vi.resetAllMocks();
  mocks.slots.mockResolvedValue([{ time: '14:00', seance_length: 7200 }]);
  mocks.busy.mockResolvedValue([]);
  mocks.check.mockResolvedValue(null);
  mocks.find.mockResolvedValue([{ id: 1, email: pilot.email, phone: '+995 555 123 456' }]);
  mocks.read.mockResolvedValue({
    data: () => ({ phone: '+995999999999', prefs: { emailBookingConfirmations: false } }),
  });
  mocks.book.mockResolvedValue([{ id: 1 }]);
});
afterEach(() => vi.useRealTimers());

describe('private room booking', () => {
  it('prepares a priced preview without looking up contacts or booking', async () => {
    const preview = await prepareRoom(pilot, request);
    expect(preview).toEqual({
      target: '/booking',
      booking: request,
      after:
        '2030-06-02 в 14:00 (Тбилиси), 90 мин, Бордовый кабинет, группа, пара или дети. Разовая бронь — 45 gel.',
    });
    expect(mocks.slots).toHaveBeenCalledWith('company', '2769648', request.date, '13451976', 'partner');
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.book).not.toHaveBeenCalled();
    expect(mocks.check).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['individual', 60, 25],
    ['individual', 90, 35],
    ['group', 60, 30],
    ['group', 90, 45],
  ] as const)('quotes %s for %i minutes at %i gel', async (format, minutes, price) => {
    const preview = await prepareRoom(pilot, { ...request, format, minutes });
    expect(preview.after).toContain(`Разовая бронь — ${price} gel`);
  });
  it('rejects invalid dates, format and unsupported room combinations', async () => {
    for (const patch of [
      { date: '2030-02-29' },
      { time: '08:00' },
      { room: 'Изумрудный' },
      { minutes: 120 },
      { format: 'unknown' },
    ]) {
      await expect(prepareRoom(pilot, { ...request, ...patch })).rejects.toThrow();
    }
    expect(mocks.slots).not.toHaveBeenCalled();
  });
  it('rejects missing and overlapping slots and failed check', async () => {
    mocks.slots.mockResolvedValueOnce([{ time: '14:30' }]);
    await expect(prepareRoom(pilot, request)).rejects.toThrow();
    mocks.busy.mockResolvedValueOnce([{ start: '2030-06-02T15:00:00+04:00', lengthSeconds: 3600 }]);
    await expect(prepareRoom(pilot, request)).rejects.toThrow();
    mocks.check.mockResolvedValueOnce(false);
    await expect(prepareRoom(pilot, request)).rejects.toThrow();
    expect(mocks.book).not.toHaveBeenCalled();
  });
  it('rechecks availability and books once with exact-email Alteg phone and preference', async () => {
    await prepareRoom(pilot, request);
    await confirmRoom(pilot, request);
    expect(mocks.find).toHaveBeenCalledWith('company', pilot.email, undefined, 'partner', 'user');
    expect(mocks.book).toHaveBeenCalledTimes(1);
    expect(mocks.book).toHaveBeenCalledWith(
      'company',
      expect.objectContaining({
        phone: '+995555123456',
        email: pilot.email,
        appointments: [{ staffId: 2769648, serviceId: 13451976, datetime: '2030-06-02T14:00:00+04:00' }],
      }),
      'partner',
      false,
    );
    expect(mocks.check).toHaveBeenCalledTimes(2);
  });
  it('refuses mismatched email and ambiguous phones, ignoring profile phone', async () => {
    mocks.find.mockResolvedValueOnce([{ email: 'other@example.test', phone: '+995999999999' }]);
    await expect(confirmRoom(pilot, request)).rejects.toThrow();
    mocks.find.mockResolvedValueOnce([
      { email: pilot.email, phone: '+995555123456' },
      { email: pilot.email, phone: '+995555123457' },
    ]);
    await expect(confirmRoom(pilot, request)).rejects.toThrow();
    expect(mocks.book).not.toHaveBeenCalled();
  });
  it('never retries an uncertain booking', async () => {
    mocks.book.mockRejectedValueOnce(new Error('timeout'));
    await expect(confirmRoom(pilot, request)).rejects.toThrow('Результат бронирования неизвестен');
    expect(mocks.book).toHaveBeenCalledTimes(1);
  });
  it('refuses booking if slot disappears after preview', async () => {
    await prepareRoom(pilot, request);
    mocks.slots.mockResolvedValueOnce([]);
    await expect(confirmRoom(pilot, request)).rejects.toThrow();
    expect(mocks.book).not.toHaveBeenCalled();
  });
});
