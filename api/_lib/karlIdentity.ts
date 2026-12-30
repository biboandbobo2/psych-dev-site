import { SUPER_ADMIN_EMAIL } from '../../src/constants/superAdmin.js';
import { createHash, randomBytes } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { getAuth, type UserRecord } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export class PilotError extends Error {
  constructor(
    public status = 403,
    message = 'Доступ к Карлу закрыт.',
  ) {
    super(message);
  }
}
export function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
export function capabilities(user: Pick<UserRecord, 'email' | 'customClaims'>) {
  const claims = user.customClaims || {};
  const allCourses = user.email === SUPER_ADMIN_EMAIL;
  const courses: string[] =
    claims.role === 'admin' && Array.isArray(claims.editableCourses)
      ? claims.editableCourses.filter((course: unknown) => typeof course === 'string')
      : [];
  return { allCourses, courses, canPublish: allCourses || claims.coAdmin === true };
}
export function requireMember(user: UserRecord, member: FirebaseFirestore.DocumentData | undefined) {
  if (
    !member?.enabled ||
    user.disabled ||
    !user.emailVerified ||
    !user.email ||
    user.email.toLowerCase() !== SUPER_ADMIN_EMAIL ||
    member.emailHash !== digest(user.email.toLowerCase())
  )
    throw new PilotError();
  return user.email;
}
export async function pilotIdentity(req: VercelRequest) {
  const auth = getAuth(),
    db = getFirestore(),
    header = req.headers.authorization || '';
  const token = /^Karl ([0-9a-f]{64})$/.exec(header);
  const telegram = !!token;
  let uid: string;
  if (token) {
    const found = await db.collection('karlPilot').where('tgHash', '==', digest(token[1])).limit(2).get();
    if (found.size !== 1) throw new PilotError();
    uid = found.docs[0].id;
  } else {
    if (!header.startsWith('Bearer ')) throw new PilotError(401, 'Войдите на сайт.');
    const decoded = await auth.verifyIdToken(header.slice(7), true).catch(() => null);
    if (!decoded?.email_verified) throw new PilotError();
    uid = decoded.uid;
  }
  const ref = db.collection('karlPilot').doc(uid);
  const [user, snap] = await Promise.all([auth.getUser(uid), ref.get()]);
  const member = snap.data();
  const email = requireMember(user, member);
  if (!member || (token && member.tgHash !== digest(token[1]))) throw new PilotError();
  if (telegram && !member.linked && req.body.action !== 'pair')
    throw new PilotError(403, 'Сначала подключите Telegram на странице Карла.');
  return { uid, email, user, ref, telegram, member, ...capabilities(user) };
}
export type Pilot = Awaited<ReturnType<typeof pilotIdentity>>;
export function validPair(member: FirebaseFirestore.DocumentData, code: unknown, now: number) {
  return (
    typeof code === 'string' &&
    /^[a-f0-9]{48}$/.test(code) &&
    member.until > now &&
    member.pending === digest(code)
  );
}
export async function identityAction(p: Pilot, action: string, code: unknown) {
  if (action === 'context' && !p.telegram && p.member.linked) {
    if (
      typeof code !== 'string' ||
      !/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+){0,3}$/.test(code) ||
      code.length > 170
    )
      throw new PilotError(400, 'Не удалось определить страницу.');
    await p.ref.update({ currentPage: code, pageUntil: Date.now() + 900000 });
    return { shared: true };
  }
  if (action === 'status')
    return {
      page: p.telegram && p.member.pageUntil > Date.now() ? p.member.currentPage : undefined,
      linked: p.member.linked === true,
      canPublish: p.canPublish,
      courses: p.courses,
      allCourses: p.allCourses,
    };
  if (action === 'link' && !p.telegram) {
    const nonce = randomBytes(24).toString('hex');
    await p.ref.update({ pending: digest(nonce), until: Date.now() + 300000 });
    return { url: 'https://t.me/Dom_Academy_bot?start=site_' + nonce };
  }
  const clear = { pending: FieldValue.delete(), until: FieldValue.delete() };
  if (action === 'unlink' && !p.telegram) {
    await p.ref.update({
      ...clear,
      linked: false,
      draft: FieldValue.delete(),
      currentPage: FieldValue.delete(),
      pageUntil: FieldValue.delete(),
    });
    return { linked: false };
  }
  if (action === 'pair' && p.telegram) {
    await getFirestore().runTransaction(async (tx) => {
      const member = (await tx.get(p.ref)).data();
      if (!member?.enabled || member.tgHash !== p.member.tgHash || !validPair(member, code, Date.now()))
        throw new PilotError(
          403,
          'Ссылка истекла или вы открыли её из другого аккаунта. Повторите привязку на сайте.',
        );
      tx.update(p.ref, { ...clear, linked: true });
    });
    return { linked: true };
  }
  throw new PilotError();
}
