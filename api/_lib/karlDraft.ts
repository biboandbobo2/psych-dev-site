import { randomUUID } from 'node:crypto';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { CORE_COURSE_META, isCoreCourse } from '../../src/constants/courses.js';
import { CONTENT_SECTION_KEYS } from '../../src/pages/admin/content-editor/utils/contentSections.js';
import { PilotError, type Pilot, digest } from './karlIdentity.js';
import { prepareRoom, confirmRoom, type RoomRequest } from './karlRoom.js';

type Data = Record<string, unknown>;
type Kind = 'create' | 'page' | 'lesson' | 'book';
type Patch = {
  path: string;
  field: string;
  oldValue: unknown;
  value: unknown;
  stamp: string;
  course: string;
};
type Draft = {
  id: string;
  kind: Kind;
  target: string;
  before: string;
  after: string;
  expires: number;
  patch?: Patch;
  booking?: RoomRequest;
};
type Undo = { id: string; kind: Kind; patch: Patch; at: number };
const invalid = (message = 'Проверьте параметры черновика.') => new PilotError(400, message);
const conflict = () =>
  new PilotError(409, 'Материал или черновик изменился. Обновите страницу и проверьте ещё раз.');
const stamp = (doc: FirebaseFirestore.DocumentSnapshot) =>
  doc.updateTime?.toDate().toISOString() + '-' + doc.updateTime?.nanoseconds;
function plain(v: unknown, limit = 1200) {
  if (
    typeof v !== 'string' ||
    !v.trim() ||
    v.length > limit ||
    /[<>]/.test(v) ||
    Array.from(v).some((ch) => ch.charCodeAt(0) < 32 && !'\t\n\r'.includes(ch))
  )
    throw invalid();
  return v.trim();
}
function slug(s: unknown) {
  const key = plain(s, 90);
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(key))
    throw invalid('Укажите адрес из латинских букв, цифр и дефисов.');
  return key;
}
export function checkScope(p: Pilot, kind: Kind, course: string) {
  if (kind === 'book') return;
  if (kind === 'lesson' ? p.allCourses || p.courses.includes(course) : p.canPublish) return;
  throw new PilotError(403, 'Не хватает прав редактора.');
}
export function locationFor(p: Pilot, data: Data) {
  if (!['page', 'create', 'lesson'].includes(String(data.kind)) || typeof data.kind !== 'string')
    throw invalid();
  const kind = data.kind as Kind,
    course = kind === 'lesson' ? slug(data.course) : '';
  checkScope(p, kind, course);
  const id = slug(data.slug);
  const path =
    kind !== 'lesson'
      ? 'projectPages/' + id
      : (isCoreCourse(course) ? CORE_COURSE_META[course].collection : 'courses/' + course + '/lessons') +
        '/' +
        id;
  return { path, kind, course, id };
}
// Replace one existing text value. Never change lesson visibility, links, test answers or section order.
export function patchFor(doc: FirebaseFirestore.DocumentData, kind: Kind, data: Data) {
  const before = plain(data.before),
    after = plain(data.after);
  if (after === before) throw invalid('Текст не изменился.');
  if (kind === 'page') {
    if (doc.intro === before && !doc.paragraphs?.includes(before))
      return { field: 'intro', oldValue: before, value: after, before, after };
    const rows = doc.paragraphs;
    if (doc.intro === before || !Array.isArray(rows) || rows.filter((v) => v === before).length !== 1)
      throw conflict();
    return {
      field: 'paragraphs',
      value: rows.map((v) => (v === before ? after : v)),
      oldValue: rows,
      before,
      after,
    };
  }
  const name = plain(data.section, 40);
  if (!CONTENT_SECTION_KEYS.some((x) => x === name) || name === 'self_questions') throw invalid();
  const key = ['authors', 'concepts'].includes(name) ? 'name' : 'title';
  const rows = doc.sections?.[name]?.content;
  if (!Array.isArray(rows) || rows.filter((r) => r?.[key] === before).length !== 1) throw conflict();
  return {
    field: 'sections.' + name + '.content',
    oldValue: rows,
    before,
    after,
    value: rows.map((r) => (r?.[key] === before ? { ...r, [key]: after } : r)),
  };
}
export async function inspectText(p: Pilot, data: Data) {
  const { path, kind } = locationFor(p, data);
  const doc = (await getFirestore().doc(path).get()).data();
  if (!doc || kind === 'create') throw invalid('Не нашёл материал.');
  if (kind === 'page') return { title: doc.title, intro: doc.intro, paragraphs: doc.paragraphs || [] };
  const sections: Record<string, string[]> = {};
  for (const k of CONTENT_SECTION_KEYS) {
    const rows = doc.sections?.[k]?.content;
    if (Array.isArray(rows) && k !== 'self_questions')
      sections[k] = rows.map((r) => r?.title || r?.name).filter(Boolean);
  }
  return { title: doc.title, sections };
}
async function textDraft(p: Pilot, data: Data) {
  const { path, kind, course, id } = locationFor(p, data);
  const ref = getFirestore().doc(path),
    snapshot = await ref.get();
  const patch = { path, course, stamp: stamp(snapshot) };
  if (kind === 'create') {
    if (snapshot.exists) throw invalid('Этот адрес проекта уже занят.');
    const title = plain(data.title, 140),
      intro = plain(data.intro, 2400);
    return {
      kind,
      target: '/projects/' + id,
      before: '',
      after: title + '\n\n' + intro,
      patch: { ...patch, field: '', oldValue: null, value: { version: 1, title, intro } },
    };
  }
  if (!snapshot.exists) throw invalid('Не нашёл материал.');
  const source = snapshot.data()!;
  const { field, oldValue, value, before, after } = patchFor(source, kind, data);
  const target =
    kind === 'page'
      ? '/projects/' + id
      : course + ' / ' + id + ' · ' + String(source.title || '') + ' · ' + String(data.section);
  return { kind, target, before, after, patch: { ...patch, field, oldValue, value } };
}
function preview(d: Draft) {
  const { id, kind, target, before, after, expires } = d;
  return { id, kind, target, before, after, expires };
}
async function propose(p: Pilot, data: Data) {
  const draft: Draft = {
    id: randomUUID(),
    expires: Date.now() + 15 * 60000,
    ...(data.kind === 'book'
      ? { kind: 'book' as const, before: '', ...(await prepareRoom(p, data)) }
      : await textDraft(p, data)),
  };
  if (JSON.stringify(draft).length > 90000)
    throw invalid('Для большого материала используйте редактор курса.');
  await getFirestore().runTransaction(async (tx) => {
    const member = (await tx.get(p.ref)).data();
    if (!member?.enabled || !member.linked || member.tgHash !== p.member.tgHash) throw new PilotError();
    if (member.draft?.expires > Date.now())
      throw new PilotError(409, 'Уже есть черновик. Подтвердите или отмените его на сайте.');
    tx.update(p.ref, { draft });
  });
  return preview(draft);
}
export function current(d: Draft | undefined, id: unknown) {
  if (!d || d.id !== id || d.expires <= Date.now()) throw conflict();
  return d;
}
async function apply(p: Pilot, action: string, id: unknown) {
  const result = await getFirestore().runTransaction(async (tx) => {
    const member = (await tx.get(p.ref)).data();
    if (!member?.enabled || !member.linked || member.emailHash !== p.member.emailHash)
      throw new PilotError();
    const clear = FieldValue.delete();
    if (action === 'undo') {
      const u: Undo = member.undo;
      if (!u || id !== u.id || member.draft?.expires > Date.now()) throw conflict();
      checkScope(p, u.kind, u.patch.course);
      const ref = getFirestore().doc(u.patch.path),
        snap = await tx.get(ref);
      if (
        !snap.exists ||
        !snap.get('updatedAt')?.isEqual(member.editTime) ||
        digest(JSON.stringify(snap.get(u.patch.field))) !== digest(JSON.stringify(u.patch.value))
      )
        throw conflict();
      tx.update(ref, {
        [u.patch.field]: u.patch.oldValue,
        updatedAt: FieldValue.serverTimestamp(),
        ...(u.kind === 'page' ? { lastModified: new Date().toISOString() } : {}),
      });
      tx.update(p.ref, { undo: clear, editTime: clear });
      return { message: 'Предыдущее значение восстановлено.' };
    }
    const d = current(member.draft, id);
    if (action === 'discard') {
      tx.update(p.ref, { draft: clear });
      return { message: 'Черновик отменён.' };
    }
    if (action !== 'commit') throw new PilotError();
    if (d.kind === 'book' && d.booking) {
      // Consume first. Never retry a booking when the remote outcome is unknown.
      if (member.bookAfter > Date.now())
        throw new PilotError(409, 'Проверьте последние записи в личном кабинете.');
      tx.update(p.ref, { draft: clear, bookAfter: Date.now() + 60000 });
      return { booking: d.booking };
    }
    const change = d.patch!;
    checkScope(p, d.kind, change.course);
    const target = getFirestore().doc(change.path),
      snap = await tx.get(target);
    if (change.stamp !== stamp(snap)) throw conflict();
    const timestamp = FieldValue.serverTimestamp();
    if (d.kind === 'create') {
      if (snap.exists) throw conflict();
      tx.create(target, {
        ...(change.value as Data),
        updatedAt: timestamp,
        lastModified: new Date().toISOString(),
      });
      tx.update(p.ref, { draft: clear });
      return { message: 'Страница опубликована.', url: d.target };
    }
    if (!snap.exists) throw conflict();
    tx.update(target, {
      [change.field]: change.value,
      updatedAt: timestamp,
      ...(d.kind === 'page' ? { lastModified: new Date().toISOString() } : {}),
    });
    tx.update(p.ref, {
      draft: clear,
      undo: { id: d.id, kind: d.kind, patch: change, at: Date.now() },
      editTime: timestamp,
    });
    return { message: 'Правка сохранена.' };
  });
  if (!result.booking) return result;
  try {
    await confirmRoom(p, result.booking);
  } catch (e) {
    if (e instanceof PilotError) throw e;
    throw new PilotError(
      502,
      'Нет подтверждения от Altegio. Проверьте «Мои бронирования» перед новой попыткой.',
    );
  }
  return { message: 'Кабинет забронирован.', url: '/booking/account' };
}
export async function draftAction(p: Pilot, action: string, body: Data) {
  if (action === 'draftStatus' && !p.telegram) {
    const d: Draft = p.member.draft,
      u: Undo = p.member.undo;
    if (d && d.expires > Date.now()) checkScope(p, d.kind, d.patch?.course || '');
    return {
      draft: d && d.expires > Date.now() ? preview(d) : null,
      undoId: p.member.linked ? u?.id : undefined,
    };
  }
  if (!p.member.linked) throw new PilotError();
  if (p.telegram) {
    if (action === 'inspect') return inspectText(p, body);
    if (action === 'draft') return propose(p, body);
  } else if (['commit', 'discard', 'undo'].includes(action)) return apply(p, action, body.id);
  throw new PilotError();
}
