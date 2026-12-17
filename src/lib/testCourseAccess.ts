import { collection, doc, getDocFromServer, getDocs, query, setDoc, where } from 'firebase/firestore';
import type { DocumentReference } from 'firebase/firestore';
import { auth, db } from './firebase';

export function denied(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'permission-denied';
}

// Firestore rules не умеют искать группы. Подсказываем одну подходящую,
// а правила сверяют участника и выданный курс при каждом чтении.
const pending = new Map<string, Promise<boolean>>();
async function linkMembership(uid: string, course: string) {
  const groups = await getDocs(query(collection(db, 'groups'), where('memberIds', 'array-contains', uid)));
  const group = groups.docs.find((entry) => entry.data().grantedCourses?.includes(course));
  if (!group || auth.currentUser?.uid !== uid) return false;
  await setDoc(doc(db, 'users', uid, 'testCourseGroups', course), { groupId: group.id });
  return true;
}

export async function readTestContent(ref: DocumentReference, course: string) {
  const uid = auth.currentUser?.uid;
  try {
    return await getDocFromServer(ref);
  } catch (error) {
    if (!denied(error) || !uid || !course) throw error;
    const key = JSON.stringify([uid, course]);
    const link = pending.get(key) ?? linkMembership(uid, course).finally(() => pending.delete(key));
    pending.set(key, link);
    if (!(await link) || auth.currentUser?.uid !== uid) throw error;
    return getDocFromServer(ref);
  }
}
