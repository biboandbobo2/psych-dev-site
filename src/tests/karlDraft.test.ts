import { describe, it, expect } from 'vitest';
import { current, locationFor, patchFor, draftAction } from '../../api/_lib/karlDraft';
import type { Pilot } from '../../api/_lib/karlIdentity';
const p = {
  allCourses: false,
  canPublish: true,
  courses: ['clinical'],
  telegram: true,
  member: { linked: true },
} as unknown as Pilot;
describe('pilot drafts', () => {
  it('only accepts managed collections and a single slug', () => {
    expect(locationFor(p, { kind: 'lesson', course: 'clinical', slug: 'intro' }).path).toBe(
      'clinical-topics/intro',
    );
    for (const slug of ['a/other', '..', 'admin:123', '__x__', ''])
      expect(() => locationFor(p, { kind: 'page', slug })).toThrow();
    expect(() => locationFor(p, { kind: 'lesson', slug: 'intro', course: 'general' })).toThrow();
    expect(() => locationFor({ ...p, canPublish: false }, { kind: 'create', slug: 'intro' })).toThrow();
  });
  it('edits exactly one item leaving links, options and order intact', () => {
    const video = { title: 'old', url: 'https://test', isPublic: false };
    const source = { sections: { video_section: { content: [video] } } };
    const data = { before: 'old', after: 'new', section: 'video_section' };
    expect(patchFor(source, 'lesson', data).value).toEqual([{ ...video, title: 'new' }]);
    expect(video.title).toBe('old');
    expect(() => patchFor(source, 'lesson', { ...data, section: '__proto__' })).toThrow();
    expect(() => patchFor({ paragraphs: ['old', 'old'] }, 'page', data)).toThrow();
    expect(() => patchFor({ intro: 'other' }, 'page', data)).toThrow();
  });
  it('rejects stale drafts or mismatched confirmations', async () => {
    expect(() => current(undefined, 'x')).toThrow();
    for (const action of ['commit', 'discard', 'undo'])
      await expect(draftAction(p, action, { id: 'x' })).rejects.toThrow();
    await expect(draftAction({ ...p, telegram: false }, 'draft', { kind: 'book' })).rejects.toThrow();
  });
});
