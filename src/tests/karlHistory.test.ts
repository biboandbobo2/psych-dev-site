import { it, expect } from 'vitest';
import { collectRecords, day, summary, validDay } from '../../api/_lib/karlHistory';
const row = (id: number, uid = 1) => ({
  id,
  datetime: '2026-06-01T20:00:00Z',
  length: 3600,
  deleted: false,
  client: { id: uid },
});
it('does not silently stop at 50 or double-count overlaps', async () => {
  const data = Array.from({ length: 51 }, (_, i) => row(i + 1));
  const all = await collectRecords([1, 2], async (id, n) =>
    id === 2
      ? { data: [row(4, 2)], meta: { total_count: 1 } }
      : { data: data.slice((n - 1) * 50, n * 50), meta: { total_count: 51 } },
  );
  expect(all.complete).toBe(true);
  expect(all.rows.length).toBe(51);
});
it('does not confuse no link and no bookings', async () => {
  await expect(collectRecords([], async () => ({ data: [] }))).rejects.toThrow();
  expect(await collectRecords([1], async () => ({ data: [] }))).toEqual({ rows: [], complete: true });
});
it('does not return another client or claim complete on repeated pages', async () => {
  expect((await collectRecords([2], async () => ({ data: [row(1)] }))).rows).toHaveLength(0);
  expect(
    (await collectRecords([1], async () => ({ data: [row(1)], meta: { total_count: 2 } }))).complete,
  ).toBe(false);
});
it('uses Tbilisi midnight and separates upcoming, cancelled and past', () => {
  expect(day(Date.parse(row(1).datetime))).toBe('2026-06-02');
  expect(validDay('2026-02-29')).toBe(false);
  expect(
    summary(
      [
        row(1),
        { ...row(2), deleted: true },
        { ...row(3), datetime: '2026-06-02T19:00:00Z' },
        { ...row(4), datetime: '2026-06-01T19:59:59Z' },
      ],
      '2026-06-02',
      '2026-06-02',
      Date.parse('2026-06-02T15:00:00Z'),
    ),
  ).toMatchObject({ past: 1, upcoming: 1, cancelled: 1, minutes: 60 });
});
