/**
 * Регрессионные проверки прод-`firestore.rules`.
 *
 * Цель: ловить классы ошибок, аналогичные MR-8 — когда правка catch-all
 * или другой match-блок ломает list/get для коллекций фронта, либо открывает
 * server-only коллекции авторизованным клиентам.
 *
 * Запускается на эмуляторе Firestore с **прод**-rules
 * (через `@firebase/rules-unit-testing`, отдельный projectId), независимо
 * от других интеграционных тестов с их open-all `tests/integration/firestore.rules`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'firestore-rules-regression';
const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

const SUPER_ADMIN_EMAIL = 'biboandbobo2@gmail.com';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: 'localhost',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await Promise.all([
      setDoc(doc(db, 'tests', 't1'), {
        title: 'Published Test', createdBy: 'lecturer-uid', questionCount: 3,
        status: 'published',
        rubric: 'full-course',
        course: 'development',
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'books', 'b1'), { title: 'Internal Book' }),
      setDoc(doc(db, 'videoTranscripts', 'v1'), { videoId: 'v1' }),
      setDoc(doc(db, 'lecture_chunks', 'c1'), { lectureKey: 'l1' }),
      setDoc(doc(db, 'biographyJobs', 'job-alice'), {
        userId: 'alice',
        status: 'completed',
      }),
      setDoc(doc(db, 'pages', 'home'), { content: 'home' }),
      setDoc(doc(db, 'homeFeed', 'shared'), { announcements: [] }),
      setDoc(doc(db, 'aiUsageDaily', 'alice_2026-01-01'), { uid: 'alice', count: 1 }),
      setDoc(doc(db, 'groups', 'g1'), {
        name: 'Первый поток',
        memberIds: ['alice', 'bob'],
        announcementAdminIds: [],
      }),
      setDoc(doc(db, 'lectureQuestions', 'q-group'), {
        authorUid: 'alice',
        authorName: 'Alice',
        courseId: 'development',
        periodId: 'prenatal',
        text: 'Вопрос группе про матрицы Грофа',
        visibility: 'group',
        groupId: 'g1',
        startMs: 120000,
        createdAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'lectureQuestions', 'q-private'), {
        authorUid: 'alice',
        authorName: 'Alice',
        courseId: 'development',
        periodId: 'prenatal',
        text: 'Личный вопрос только лектору',
        visibility: 'lecturers',
        groupId: null,
        startMs: null,
        createdAt: serverTimestamp(),
      }),
      // Живые открытые конспекты (этап C): private / group / lecturers +
      // manual-заметка с «подделанной» видимостью (не должна открыться).
      setDoc(doc(db, 'notes', 'note-private'), {
        userId: 'alice',
        title: 'Приватный конспект',
        content: 'секрет',
        noteScope: 'lecture',
        courseId: 'development',
        periodId: 'prenatal',
        visibility: 'private',
        groupId: null,
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'notes', 'note-open-group'), {
        userId: 'alice',
        authorName: 'Alice',
        title: 'Открытый конспект',
        content: 'тезисы',
        noteScope: 'lecture',
        courseId: 'development',
        periodId: 'prenatal',
        visibility: 'group',
        groupId: 'g1',
        lectureSegments: [{ id: 's1', startMs: 1000, text: 'тезисы' }],
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'notes', 'note-open-lecturers'), {
        userId: 'alice',
        authorName: 'Alice',
        title: 'Конспект лекторам',
        content: 'тезисы лекторам',
        noteScope: 'lecture',
        courseId: 'development',
        periodId: 'prenatal',
        visibility: 'lecturers',
        groupId: null,
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'notes', 'note-manual-forged'), {
        userId: 'alice',
        title: 'Ручная заметка',
        content: 'личное',
        noteScope: 'manual',
        courseId: 'development',
        periodId: 'prenatal',
        visibility: 'group',
        groupId: 'g1',
        updatedAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'notes', 'note-legacy'), {
        userId: 'alice',
        title: 'Старая lecture-заметка без visibility',
        content: 'легаси',
        noteScope: 'lecture',
        courseId: 'development',
        periodId: 'prenatal',
        updatedAt: serverTimestamp(),
      }),
    ]);
  });
});

describe('tests коллекция (та самая регрессия MR-8)', () => {
  it('аноним: get tests/<id> → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'tests', 't1')));
  });

  it('аноним: list tests where status=published → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      getDocs(query(collection(db, 'tests'), where('status', '==', 'published')))
    );
  });

  it('обычный авторизованный: list всех tests → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(db, 'tests')));
  });

  it('обычный пользователь: write tests/<id> → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(setDoc(doc(db, 'tests', 't1'), { title: 'hack', status: 'published' }));
  });

  it('super-admin (email): write tests/<new> → success', async () => {
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't-new'), { title: 'new', status: 'draft', course: 'clinical' })
    );
  });

  it('аноним: get tests/<id>/content/questions → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'tests', 't1', 'content', 'questions')));
  });

  it('обычный пользователь: write tests/<id>/content/questions → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'tests', 't1', 'content', 'questions'), { questions: [] })
    );
  });
});

// AC-1 (2026-08-29): запись в tests сужена с isAdmin() до canEditCourse(course).
// Фикстура beforeEach выше кладёт tests/t1 с course: 'development'.
describe('tests: запись гейтится курсом теста (AC-1)', () => {
  const ownerCtx = () =>
    testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
      .firestore();
  const strangerCtx = () =>
    testEnv
      .authenticatedContext('other-lecturer', { role: 'admin', editableCourses: ['clinical'] })
      .firestore();
  const superCtx = () =>
    testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore();

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'tests', 't-legacy'), {
          title: 'Тест без поля course', questionCount: 1,
          status: 'published',
          rubric: 'full-course',
        }),
        setDoc(doc(db, 'tests', 't1', 'content', 'questions'), { questions: [{}, {}, {}] }),
        setDoc(doc(db, 'tests', 't-legacy', 'content', 'questions'), { questions: [{}] }),
      ]);
    });
  });

  it('админ курса: create теста СВОЕГО курса → success', async () => {
    const db = ownerCtx();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't-mine'), {
        title: 'Мой тест', createdBy: 'lecturer-uid',
        status: 'draft',
        rubric: 'full-course',
        course: 'development',
      })
    );
  });

  it('админ курса: create теста ЧУЖОГО курса → denied', async () => {
    const db = ownerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't-alien'), {
        title: 'Чужой тест',
        status: 'draft',
        rubric: 'full-course',
        course: 'clinical',
      })
    );
  });

  it('админ курса: create теста БЕЗ поля course → denied', async () => {
    const db = ownerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't-nocourse'), { title: 'Без курса', status: 'draft' })
    );
  });

  it('super-admin: create теста БЕЗ поля course → success', async () => {
    const db = superCtx();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't-nocourse'), { title: 'Без курса', status: 'draft' })
    );
  });

  it('админ курса: create с не-строковым course (число/массив) → denied', async () => {
    // Ветка `is string` в courseOf(): мусорный тип падает в '' и режется
    // осознанно, а не ошибкой вычисления rules.
    const db = ownerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't-badtype'), { title: 'Числовой курс', course: 123 })
    );
    await assertFails(
      setDoc(doc(db, 'tests', 't-badtype'), { title: 'Массив-курс', course: ['development'] })
    );
  });

  it('админ курса: update теста СВОЕГО курса → success', async () => {
    const db = ownerCtx();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't1'), { title: 'Отредактировано' }, { merge: true })
    );
  });

  it('админ ЧУЖОГО курса: update теста development → denied', async () => {
    const db = strangerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't1'), { title: 'Захват' }, { merge: true })
    );
  });

  it('админ курса: перенос СВОЕГО теста в чужой курс → denied', async () => {
    const db = ownerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't1'), { course: 'clinical' }, { merge: true })
    );
  });

  it('админ чужого курса: перенос теста development в СВОЙ курс → denied', async () => {
    const db = strangerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't1'), { course: 'clinical' }, { merge: true })
    );
  });

  it('админ курса: update легаси-теста без course → denied', async () => {
    const db = ownerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't-legacy'), { title: 'Правка легаси' }, { merge: true })
    );
  });

  it('super-admin: перенос теста между курсами и update легаси-теста → success', async () => {
    const db = superCtx();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't1'), { course: 'clinical' }, { merge: true })
    );
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't-legacy'), { title: 'Правка легаси' }, { merge: true })
    );
  });

  it('админ курса: delete теста СВОЕГО курса → success, чужого → denied', async () => {
    await assertFails(deleteDoc(doc(strangerCtx(), 'tests', 't1')));
    const db = ownerCtx();
    await assertFails(deleteDoc(doc(db, 'tests/t1')));
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tests/t1/content/questions'));
    batch.delete(doc(db, 'tests/t1'));
    await assertSucceeds(batch.commit());
  });

  it('админ курса: delete легаси-теста без course → denied, super-admin → success', async () => {
    await assertFails(deleteDoc(doc(ownerCtx(), 'tests', 't-legacy')));
    const db = superCtx();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tests/t-legacy/content/questions'));
    batch.delete(doc(db, 'tests/t-legacy'));
    await assertSucceeds(batch.commit());
  });

  it('админ без editableCourses: create/update/delete → denied', async () => {
    const db = testEnv.authenticatedContext('admin-empty', { role: 'admin' }).firestore();
    await assertFails(
      setDoc(doc(db, 'tests', 't-empty-admin'), { title: 'x', course: 'development' })
    );
    await assertFails(setDoc(doc(db, 'tests', 't1'), { title: 'x' }, { merge: true }));
    await assertFails(deleteDoc(doc(db, 'tests', 't1')));
  });

  it('content/questions: админ курса пишет вопросы СВОЕГО теста → success', async () => {
    const db = ownerCtx();
    await assertSucceeds(
      setDoc(doc(db, 'tests', 't1', 'content', 'questions'), { questions: [{ id: 'q1' }, {}, {}] })
    );
  });

  it('content/questions: админ ЧУЖОГО курса пишет вопросы → denied', async () => {
    const db = strangerCtx();
    await assertFails(
      setDoc(doc(db, 'tests', 't1', 'content', 'questions'), { questions: [] })
    );
  });

  it('content/questions: нельзя оставить тест без вопросов', async () => {
    const db = ownerCtx();
    await assertFails(deleteDoc(doc(db, 'tests', 't1', 'content', 'questions')));
    const batch = writeBatch(db);
    batch.update(doc(db, 'tests/t1'), { questionCount: 0 });
    batch.set(doc(db, 'tests/t1/content/questions'), { questions: [] });
    await assertFails(batch.commit());
  });

  it('content/questions: вопросы легаси-теста без course — админу denied, super-admin success', async () => {
    await assertFails(
      setDoc(doc(ownerCtx(), 'tests', 't-legacy', 'content', 'questions'), { questions: [] })
    );
    await assertSucceeds(
      setDoc(doc(superCtx(), 'tests', 't-legacy', 'content', 'questions'), { questions: [{}] })
    );
  });

  it('content/questions без родительского теста: запрещено всем', async () => {
    await assertFails(
      setDoc(doc(ownerCtx(), 'tests', 't-orphan', 'content', 'questions'), { questions: [] })
    );
    await assertFails(
      setDoc(doc(superCtx(), 'tests', 't-orphan', 'content', 'questions'), { questions: [] })
    );
  });

  it('второй ведущий того же курса не редактирует ни карточку, ни вопросы, ни цепочку', async () => {
    const db = testEnv.authenticatedContext('peer', { role: 'admin', editableCourses: ['development'] }).firestore();
    const test = doc(db, 'tests/t1');
    const content = doc(db, 'tests/t1/content/questions');
    await assertFails(updateDoc(test, { title: 'чужой' }));
    await assertFails(updateDoc(test, { createdBy: 'peer' }));
    await assertFails(updateDoc(doc(ownerCtx(), 'tests/t1'), { createdBy: 'peer' }));
    await assertFails(deleteDoc(test));
    await assertFails(setDoc(content, { questions: [] }));
    await assertFails(deleteDoc(content));
    await assertFails(setDoc(doc(db, 'tests/forged'), { createdBy: 'lecturer-uid', course: 'development' }));
    await assertFails(setDoc(doc(db, 'tests/link'), {
      course: 'development', createdBy: 'peer', prerequisiteTestId: 't1',
    }));
    await assertFails(updateDoc(doc(testEnv.authenticatedContext('lecturer-uid', {
      role: 'admin', editableCourses: ['clinical'],
    }).firestore(), 'tests/t1'), { title: 'доступ отозван' }));
  });

  it('создание вместе с вопросами и список черновиков только автора', async () => {
    const db = ownerCtx();
    const batch = writeBatch(db);
    batch.set(doc(db, 'tests/new'), { createdBy: 'lecturer-uid', course: 'development', status: 'draft' });
    batch.set(doc(db, 'tests/new/content/questions'), { questions: [] });
    await assertSucceeds(batch.commit());
    const course = where('course', '==', 'development');
    await assertSucceeds(getDocs(query(collection(db, 'tests'), course, where('createdBy', '==', 'lecturer-uid'))));
    await assertFails(getDocs(query(collection(db, 'tests'), course)));
    const peer = testEnv.authenticatedContext('peer', { role: 'admin', editableCourses: ['development'] }).firestore();
    await assertFails(getDoc(doc(peer, 'tests/new')));
    await assertFails(getDoc(doc(peer, 'tests/new/content/questions')));
    await assertSucceeds(getDoc(doc(db, 'tests/new/content/questions')));
    await assertSucceeds(getDocs(collection(superCtx(), 'tests')));
  });

  it('личный доступ, отзыв, запрет самовыдачи и приватность попыток', async () => {
    const db = testEnv.authenticatedContext('learner').firestore();
    const profile = doc(db, 'users/learner');
    const access = { courseAccess: { development: true } };
    const questions = doc(db, 'tests/t1/content/questions');
    await assertSucceeds(getDocs(query(collection(db, 'tests'), where('status', '==', 'published'))));
    await assertFails(getDoc(questions));
    await assertFails(setDoc(profile, access));
    await assertFails(setDoc(profile, { role: 'admin' }));
    await assertSucceeds(setDoc(profile, { role: 'student' }));
    await assertSucceeds(updateDoc(profile, { displayName: 'Имя' }));
    for (const change of [access, { role: 'admin' }, { coAdmin: true }, { adminEditableCourses: ['development'] }]) {
      await assertFails(updateDoc(profile, change));
    }
    const result = doc(db, 'testResults/attempt');
    const data = { testId: 't1', userId: 'learner', totalQuestions: 3, score: 2, percentage: 67, completedAt: serverTimestamp() };
    await assertFails(setDoc(result, data));
    await assertSucceeds(updateDoc(doc(superCtx(), 'users/learner'), access));
    await assertSucceeds(getDoc(questions));
    await assertFails(setDoc(result, { ...data, percentage: 100 }));
    await assertSucceeds(setDoc(result, data));
    await assertFails(updateDoc(result, { score: 3 }));
    await assertFails(deleteDoc(result));
    await assertFails(getDoc(doc(ownerCtx(), 'testResults/attempt')));
    await assertSucceeds(getDoc(doc(superCtx(), 'testResults/attempt')));
    await assertSucceeds(updateDoc(doc(superCtx(), 'users/learner'), { courseAccess: {} }));
    await assertFails(getDoc(questions));
    await assertSucceeds(getDoc(result));
  });

  it('указатель на группу проверяется заново после смены курсов или исключения', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    const group = doc(superCtx(), 'groups/g1');
    const link = doc(db, 'users/alice/testCourseGroups/development');
    const questions = doc(db, 'tests/t1/content/questions');
    await assertFails(setDoc(link, { groupId: 'g1' }));
    await assertSucceeds(updateDoc(group, { grantedCourses: ['development'] }));
    await assertFails(setDoc(doc(testEnv.authenticatedContext('other').firestore(), 'users/other/testCourseGroups/development'), { groupId: 'g1' }));
    await assertSucceeds(setDoc(link, { groupId: 'g1' }));
    await assertSucceeds(getDoc(questions));
    await assertSucceeds(updateDoc(group, { grantedCourses: [] }));
    await assertFails(getDoc(questions));
    await assertSucceeds(updateDoc(group, { grantedCourses: ['development'], memberIds: [] }));
    await assertFails(getDoc(questions));
  });
});

describe('server-only коллекции не утекают клиенту', () => {
  it('обычный авторизованный: list books → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(db, 'books')));
  });

  // videoTranscripts — метаданные намеренно публичны (payload-файлы публичны
  // в Storage, клиентский useVideoTranscript читает их напрямую, см. rules);
  // server-only остаётся только write.
  it('videoTranscripts: get → success (метаданные публичны), write → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'videoTranscripts', 'v1')));
    await assertFails(setDoc(doc(db, 'videoTranscripts', 'v1'), { videoId: 'hacked' }));
  });

  it('обычный авторизованный: list lecture_chunks → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(db, 'lecture_chunks')));
  });

  it('super-admin: client write в books → denied (Admin SDK only)', async () => {
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertFails(setDoc(doc(db, 'books', 'b2'), { title: 'x' }));
  });
});

describe('notes: живой открытый конспект (этап C редизайна)', () => {
  const lecturerCtx = () =>
    testEnv
      .authenticatedContext('lecturer-uid', {
        role: 'admin',
        editableCourses: ['development'],
      })
      .firestore();
  const foreignLecturerCtx = () =>
    testEnv
      .authenticatedContext('other-lecturer', {
        role: 'admin',
        editableCourses: ['clinical'],
      })
      .firestore();

  it('владелец: get всех своих заметок → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-private')));
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-open-group')));
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-legacy')));
  });

  it('одногруппник: get открытого group-конспекта → success', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-open-group')));
  });

  // getLectureNote читает детерминированный id lecture__{uid}__… до первого
  // сохранения — get несуществующего документа по своему префиксу разрешён.
  it('get несуществующей заметки: свой lecture-префикс → success, чужой → denied', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(getDoc(doc(db, 'notes', 'lecture__bob__clinical%3A%3Ac1%3A%3Av1')));
    await assertFails(getDoc(doc(db, 'notes', 'lecture__alice__clinical%3A%3Ac1%3A%3Av1')));
    await assertFails(getDoc(doc(db, 'notes', 'random-nonexistent-id')));
  });

  it('одногруппник: приватный, lecturers и легаси-конспект → denied', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertFails(getDoc(doc(db, 'notes', 'note-private')));
    await assertFails(getDoc(doc(db, 'notes', 'note-open-lecturers')));
    await assertFails(getDoc(doc(db, 'notes', 'note-legacy')));
  });

  it('manual-заметка с «подделанной» visibility=group не открывается никому', async () => {
    const bob = testEnv.authenticatedContext('bob').firestore();
    await assertFails(getDoc(doc(bob, 'notes', 'note-manual-forged')));
    const lecturer = lecturerCtx();
    await assertFails(getDoc(doc(lecturer, 'notes', 'note-manual-forged')));
  });

  it('посторонний (не в группе): get открытого group-конспекта → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(db, 'notes', 'note-open-group')));
  });

  it('одногруппник: list конспектов группы (контур чата) → success', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'notes'),
          where('courseId', '==', 'development'),
          where('periodId', '==', 'prenatal'),
          where('noteScope', '==', 'lecture'),
          where('visibility', '==', 'group'),
          where('groupId', '==', 'g1')
        )
      )
    );
  });

  it('посторонний: тот же list-запрос конспектов чужой группы → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(
      getDocs(
        query(
          collection(db, 'notes'),
          where('courseId', '==', 'development'),
          where('periodId', '==', 'prenatal'),
          where('noteScope', '==', 'lecture'),
          where('visibility', '==', 'group'),
          where('groupId', '==', 'g1')
        )
      )
    );
  });

  it('одногруппник: list без visibility-фильтра → denied (приватное не утекает)', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertFails(
      getDocs(
        query(
          collection(db, 'notes'),
          where('courseId', '==', 'development'),
          where('periodId', '==', 'prenatal'),
          where('noteScope', '==', 'lecture'),
          where('groupId', '==', 'g1')
        )
      )
    );
  });

  it('лектор курса: get и list открытых конспектов (group и lecturers) → success', async () => {
    const db = lecturerCtx();
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-open-group')));
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-open-lecturers')));
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'notes'),
          where('courseId', '==', 'development'),
          where('periodId', '==', 'prenatal'),
          where('noteScope', '==', 'lecture'),
          where('visibility', '==', 'lecturers')
        )
      )
    );
  });

  it('лектор курса: приватный конспект → denied', async () => {
    const db = lecturerCtx();
    await assertFails(getDoc(doc(db, 'notes', 'note-private')));
  });

  // Фиксация сужения этапа C: широкий `|| isAdmin()` из notes read убран —
  // приватные заметки через клиент не читает даже супер-админ.
  it('супер-админ: приватный и manual → denied, открытый group-конспект → success', async () => {
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertFails(getDoc(doc(db, 'notes', 'note-private')));
    await assertFails(getDoc(doc(db, 'notes', 'note-manual-forged')));
    await assertSucceeds(getDoc(doc(db, 'notes', 'note-open-group')));
  });

  it('лектор чужого курса: открытый конспект → denied', async () => {
    const db = foreignLecturerCtx();
    await assertFails(getDoc(doc(db, 'notes', 'note-open-group')));
    await assertFails(getDoc(doc(db, 'notes', 'note-open-lecturers')));
  });

  it('одногруппник: update чужого открытого конспекта → denied', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertFails(
      setDoc(doc(db, 'notes', 'note-open-group'), { content: 'правка' }, { merge: true })
    );
  });

  it('владелец: update видимости своей заметки → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(
      setDoc(
        doc(db, 'notes', 'note-private'),
        { visibility: 'group', groupId: 'g1' },
        { merge: true }
      )
    );
  });
});

describe('disorderTables: чужую таблицу видит только преподаватель её курса', () => {
  const POTOK2 = 'osnovy-patopsihologii-2y-potok';
  const table = (uid: string, courseId: string) => `${uid}_${courseId}`;
  const potok2AdminCtx = () =>
    testEnv
      .authenticatedContext('potok2-admin', { role: 'admin', editableCourses: [POTOK2] })
      .firestore();
  const clinicalAdminCtx = () =>
    testEnv
      .authenticatedContext('clinical-admin', { role: 'admin', editableCourses: ['clinical'] })
      .firestore();
  const authorCtx = () =>
    testEnv
      .authenticatedContext('author', { role: 'admin', editableCourses: ['other-course'] })
      .firestore();

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all(
        [table('alice', 'clinical'), table('bob', POTOK2)].flatMap((id) => [
          setDoc(doc(db, 'disorderTables', id), { userId: id.split('_')[0] }),
          setDoc(doc(db, 'disorderTables', id, 'entries', 'e1'), { text: 'личная запись' }),
          setDoc(doc(db, 'disorderTables', id, 'comments', 'c1'), { text: 'комментарий' }),
        ])
      );
    });
  });

  it('владелец: читает и пишет свою таблицу 2-го потока', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(getDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e1')));
    await assertSucceeds(
      setDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e2'), { text: 'новая' })
    );
  });

  it('другой студент: чужая таблица → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e1')));
    await assertFails(getDocs(collection(db, 'disorderTables', table('bob', POTOK2), 'entries')));
  });

  it('админ 2-го потока: читает и комментирует таблицы своего курса, но не clinical', async () => {
    const db = potok2AdminCtx();
    await assertSucceeds(getDocs(collection(db, 'disorderTables', table('bob', POTOK2), 'entries')));
    await assertSucceeds(
      setDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'comments', 'c2'), { text: 'ок' })
    );
    await assertFails(getDocs(collection(db, 'disorderTables', table('alice', 'clinical'), 'entries')));
    await assertFails(getDoc(doc(db, 'disorderTables', table('alice', 'clinical'), 'comments', 'c1')));
  });

  it('админ clinical: таблицы 2-го потока → denied', async () => {
    const db = clinicalAdminCtx();
    await assertSucceeds(getDoc(doc(db, 'disorderTables', table('alice', 'clinical'), 'entries', 'e1')));
    await assertFails(getDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e1')));
    await assertFails(
      setDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'comments', 'c2'), { text: 'x' })
    );
  });

  it('админ чужого курса (внешний автор): ни читать, ни комментировать', async () => {
    const db = authorCtx();
    await assertFails(getDoc(doc(db, 'disorderTables', table('alice', 'clinical'))));
    await assertFails(getDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e1')));
    await assertFails(
      setDoc(doc(db, 'disorderTables', table('alice', 'clinical'), 'comments', 'c2'), { text: 'x' })
    );
  });

  it('со-админ и супер-админ: читают таблицы любого курса', async () => {
    const coAdmin = testEnv
      .authenticatedContext('co', { role: 'admin', coAdmin: true, editableCourses: [] })
      .firestore();
    const superDb = testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore();
    for (const db of [coAdmin, superDb]) {
      await assertSucceeds(getDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e1')));
      await assertSucceeds(getDoc(doc(db, 'disorderTables', table('alice', 'clinical'), 'comments', 'c1')));
    }
  });

  it('админ курса не пишет записи в чужую таблицу', async () => {
    const db = potok2AdminCtx();
    await assertFails(
      setDoc(doc(db, 'disorderTables', table('bob', POTOK2), 'entries', 'e9'), { text: 'x' })
    );
  });
});

describe('per-uid ограничения уважаются (без catch-all override)', () => {
  it('owner: get свой biographyJobs/<job> → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'biographyJobs', 'job-alice')));
  });

  it('не-owner: get чужой biographyJobs/<job> → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(db, 'biographyJobs', 'job-alice')));
  });

  // Реальный flow импорта биографии: клиент подписывается на
  // biographyJobs/{jobId} ДО того, как CF создаст документ. Чтение
  // несуществующего документа должно быть разрешено, иначе listener
  // получает permission-denied и навсегда закрывается (модалка виснет).
  it('authenticated: get несуществующей biographyJobs/<job> (подписка до создания) → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'biographyJobs', 'job-not-created-yet')));
  });

  it('unauthenticated: get несуществующей biographyJobs/<job> → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'biographyJobs', 'job-not-created-yet')));
  });

  it('обычный пользователь: get свой aiUsageDaily → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'aiUsageDaily', 'alice_2026-01-01')));
  });

  it('другой пользователь: get чужой aiUsageDaily → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(db, 'aiUsageDaily', 'alice_2026-01-01')));
  });

  // useByokUsage подписывается на документ текущего дня до первого AI-запроса:
  // правило не должно падать на resource == null (в эмуляторе такой сбой
  // рвал весь Listen-канал, audit-backlog NT-1).
  it('обычный пользователь: get своего несуществующего aiUsageDaily (день без запросов) → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'aiUsageDaily', 'alice_2026-02-02')));
  });

  it('другой пользователь: get чужого несуществующего aiUsageDaily → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(db, 'aiUsageDaily', 'alice_2026-02-02')));
  });
});

describe('публичные коллекции остаются публичными', () => {
  it('аноним: get pages/<id> → success', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'pages', 'home')));
  });

  it('аноним: get homeFeed/<id> → success', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'homeFeed', 'shared')));
  });
});

describe('lectureQuestions: вопросы студентов по занятиям', () => {
  const lecturerCtx = () =>
    testEnv
      .authenticatedContext('lecturer-uid', {
        role: 'admin',
        editableCourses: ['development'],
      })
      .firestore();
  const foreignLecturerCtx = () =>
    testEnv
      .authenticatedContext('other-lecturer', {
        role: 'admin',
        editableCourses: ['clinical'],
      })
      .firestore();

  it('автор: get своего private-вопроса → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'lectureQuestions', 'q-private')));
  });

  it('одногруппник: get группового вопроса → success', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(getDoc(doc(db, 'lectureQuestions', 'q-group')));
  });

  it('одногруппник: get вопроса «только лектору» → denied', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertFails(getDoc(doc(db, 'lectureQuestions', 'q-private')));
  });

  it('посторонний: get группового вопроса → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(db, 'lectureQuestions', 'q-group')));
  });

  it('лектор курса (editableCourses содержит courseId): get обоих вопросов → success', async () => {
    const db = lecturerCtx();
    await assertSucceeds(getDoc(doc(db, 'lectureQuestions', 'q-group')));
    await assertSucceeds(getDoc(doc(db, 'lectureQuestions', 'q-private')));
  });

  it('админ чужого курса: get вопроса → denied', async () => {
    const db = foreignLecturerCtx();
    await assertFails(getDoc(doc(db, 'lectureQuestions', 'q-private')));
  });

  it('лектор курса: list по courseId → success', async () => {
    const db = lecturerCtx();
    await assertSucceeds(
      getDocs(
        query(collection(db, 'lectureQuestions'), where('courseId', '==', 'development'))
      )
    );
  });

  it('одногруппник: list по groupId+visibility → success', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'lectureQuestions'),
          where('groupId', '==', 'g1'),
          where('visibility', '==', 'group')
        )
      )
    );
  });

  it('одногруппник: широкий list без фильтров → denied', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertFails(getDocs(collection(db, 'lectureQuestions')));
  });

  it('участник группы: create вопроса от своего имени → success', async () => {
    const db = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(
      setDoc(doc(db, 'lectureQuestions', 'q-new'), {
        authorUid: 'bob',
        authorName: 'Bob',
        courseId: 'development',
        periodId: 'prenatal',
        text: 'Новый вопрос',
        visibility: 'group',
        groupId: 'g1',
        startMs: null,
        createdAt: serverTimestamp(),
      })
    );
  });

  it('create с чужим authorUid → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(
      setDoc(doc(db, 'lectureQuestions', 'q-forged'), {
        authorUid: 'alice',
        courseId: 'development',
        periodId: 'prenatal',
        text: 'Подделка',
        visibility: 'lecturers',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('create в группу без членства → denied', async () => {
    const db = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(
      setDoc(doc(db, 'lectureQuestions', 'q-outsider'), {
        authorUid: 'mallory',
        courseId: 'development',
        periodId: 'prenatal',
        text: 'Я не из этой группы',
        visibility: 'group',
        groupId: 'g1',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('update вопроса запрещён даже автору', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'lectureQuestions', 'q-group'), { text: 'правка' }, { merge: true })
    );
  });

  it('delete: автор → success, одногруппник → denied, лектор курса → success', async () => {
    const bob = testEnv.authenticatedContext('bob').firestore();
    await assertFails(deleteDoc(doc(bob, 'lectureQuestions', 'q-group')));

    const alice = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(deleteDoc(doc(alice, 'lectureQuestions', 'q-group')));

    const lecturer = lecturerCtx();
    await assertSucceeds(deleteDoc(doc(lecturer, 'lectureQuestions', 'q-private')));
  });
});

describe('sharedLectureNotes: расшаренные фрагменты конспекта', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'sharedLectureNotes', 's-group'), {
        authorUid: 'alice',
        authorName: 'Alice',
        courseId: 'development',
        periodId: 'prenatal',
        segments: [{ id: 'seg-1', startMs: 60000, text: 'Конспект про матрицы' }],
        visibility: 'group',
        groupId: 'g1',
        createdAt: serverTimestamp(),
      });
    });
  });

  it('одногруппник читает групповой шеринг, посторонний — нет', async () => {
    const bob = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(getDoc(doc(bob, 'sharedLectureNotes', 's-group')));

    const mallory = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(mallory, 'sharedLectureNotes', 's-group')));
  });

  it('лектор курса читает, админ чужого курса — нет', async () => {
    const lecturer = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
      .firestore();
    await assertSucceeds(getDoc(doc(lecturer, 'sharedLectureNotes', 's-group')));

    const foreign = testEnv
      .authenticatedContext('other-lecturer', { role: 'admin', editableCourses: ['clinical'] })
      .firestore();
    await assertFails(getDoc(doc(foreign, 'sharedLectureNotes', 's-group')));
  });

  it('участник группы создаёт шеринг от своего имени, с пустыми сегментами — нет', async () => {
    const bob = testEnv.authenticatedContext('bob').firestore();
    await assertSucceeds(
      setDoc(doc(bob, 'sharedLectureNotes', 's-new'), {
        authorUid: 'bob',
        courseId: 'development',
        periodId: 'prenatal',
        segments: [{ id: 'seg-1', startMs: null, text: 'Мой конспект' }],
        visibility: 'group',
        groupId: 'g1',
        createdAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(bob, 'sharedLectureNotes', 's-empty'), {
        authorUid: 'bob',
        courseId: 'development',
        periodId: 'prenatal',
        segments: [],
        visibility: 'group',
        groupId: 'g1',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('delete: одногруппник — нет, автор — да', async () => {
    const bob = testEnv.authenticatedContext('bob').firestore();
    await assertFails(deleteDoc(doc(bob, 'sharedLectureNotes', 's-group')));

    const alice = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(deleteDoc(doc(alice, 'sharedLectureNotes', 's-group')));
  });
});

describe('users: персональные данные читают только владелец, супер-админ и со-админ', () => {
  const ctx = {
    alice: () => testEnv.authenticatedContext('alice').firestore(),
    courseAdmin: () =>
      testEnv
        .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
        .firestore(),
    coAdmin: () =>
      testEnv.authenticatedContext('co-uid', { role: 'student', coAdmin: true }).firestore(),
    superAdmin: () =>
      testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore(),
  };

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'users', 'alice'), {
        email: 'alice@example.com',
        displayName: 'Alice',
        phone: '+70000000000',
      });
      await setDoc(doc(db, 'users', 'alice', 'private', 'settings'), {
        geminiApiKey: 'AIzaSyTOPSECRET',
      });
    });
  });

  it('владелец читает свой документ', async () => {
    await assertSucceeds(getDoc(doc(ctx.alice(), 'users', 'alice')));
  });

  it('админ курса НЕ читает чужой users/{uid} (утечка почт и телефонов)', async () => {
    await assertFails(getDoc(doc(ctx.courseAdmin(), 'users', 'alice')));
    await assertFails(getDocs(collection(ctx.courseAdmin(), 'users')));
  });

  it('со-админ читает чужой users/{uid}', async () => {
    await assertSucceeds(getDoc(doc(ctx.coAdmin(), 'users', 'alice')));
    await assertSucceeds(getDocs(collection(ctx.coAdmin(), 'users')));
  });

  it('супер-админ читает чужой users/{uid}', async () => {
    await assertSucceeds(getDoc(doc(ctx.superAdmin(), 'users', 'alice')));
  });

  it('обычный пользователь не читает чужой users/{uid}', async () => {
    const mallory = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(mallory, 'users', 'alice')));
  });

  it('private/settings (BYOK-ключ) читает и пишет только владелец', async () => {
    await assertSucceeds(getDoc(doc(ctx.alice(), 'users', 'alice', 'private', 'settings')));
    await assertSucceeds(
      setDoc(
        doc(ctx.alice(), 'users', 'alice', 'private', 'settings'),
        { geminiApiKey: 'AIzaSyNEW' },
        { merge: true }
      )
    );

    await assertFails(getDoc(doc(ctx.courseAdmin(), 'users', 'alice', 'private', 'settings')));
    await assertFails(getDoc(doc(ctx.coAdmin(), 'users', 'alice', 'private', 'settings')));
    await assertFails(getDoc(doc(ctx.superAdmin(), 'users', 'alice', 'private', 'settings')));
    await assertFails(
      setDoc(doc(ctx.superAdmin(), 'users', 'alice', 'private', 'settings'), {
        geminiApiKey: 'AIzaSyHIJACK',
      })
    );
  });

  it('обычный админ больше не правит чужой users/{uid}', async () => {
    await assertFails(
      setDoc(doc(ctx.courseAdmin(), 'users', 'alice'), { displayName: 'Взлом' }, { merge: true })
    );
  });
});

describe('groups: потоки ведёт супер-админ и со-админ', () => {
  it('со-админ создаёт и правит группу', async () => {
    const coAdmin = testEnv
      .authenticatedContext('co-uid', { role: 'student', coAdmin: true })
      .firestore();
    await assertSucceeds(
      setDoc(doc(coAdmin, 'groups', 'g-new'), {
        name: 'Новый поток',
        memberIds: [],
        announcementAdminIds: [],
      })
    );
    await assertSucceeds(
      setDoc(doc(coAdmin, 'groups', 'g1'), { name: 'Переименован' }, { merge: true })
    );
  });

  it('админ курса группу не создаёт', async () => {
    const courseAdmin = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
      .firestore();
    await assertFails(
      setDoc(doc(courseAdmin, 'groups', 'g-hijack'), {
        name: 'Чужой поток',
        memberIds: [],
        announcementAdminIds: [],
      })
    );
  });
});

describe('courseProgress: прогресс просмотров для лекторов курса', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'alice', 'courseProgress', 'development'), {
        watchedLessonIds: ['prenatal'],
      });
      await setDoc(doc(db, 'users', 'alice', 'courseProgress', 'clinical'), {
        watchedLessonIds: [],
      });
    });
  });

  it('владелец читает свой прогресс', async () => {
    const alice = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'courseProgress', 'development')));
  });

  it('лектор курса читает прогресс студента по своему курсу, по чужому — нет', async () => {
    const lecturer = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
      .firestore();
    await assertSucceeds(getDoc(doc(lecturer, 'users', 'alice', 'courseProgress', 'development')));
    await assertFails(getDoc(doc(lecturer, 'users', 'alice', 'courseProgress', 'clinical')));
  });

  it('обычный пользователь не читает чужой прогресс и не пишет его', async () => {
    const mallory = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDoc(doc(mallory, 'users', 'alice', 'courseProgress', 'development')));

    const lecturer = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['development'] })
      .firestore();
    await assertFails(
      setDoc(doc(lecturer, 'users', 'alice', 'courseProgress', 'development'), {
        watchedLessonIds: ['prenatal', 'infancy'],
      })
    );
  });
});

describe('courses: canEditCourse для динамических курсов', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'courses', 'demo-course'), {
          name: 'Демо-курс',
          published: true,
          order: 10,
        }),
        setDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1'), {
          period: 'lesson-1',
          title: 'Первое занятие',
          published: true,
          order: 0,
        }),
        setDoc(doc(db, 'courses', 'other-course'), {
          name: 'Чужой курс',
          published: true,
          order: 11,
        }),
      ]);
    });
  });

  it('аноним: list курсов и get занятия → success (публичное чтение)', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(db, 'courses')));
    await assertSucceeds(getDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1')));
  });

  it('студент без admin-роли: write в курс и занятие → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(setDoc(doc(db, 'courses', 'demo-course'), { name: 'x' }, { merge: true }));
    await assertFails(
      setDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1'), { title: 'x' }, { merge: true })
    );
  });

  it('админ своего курса: update курса (published), create/delete занятий → success', async () => {
    const db = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['demo-course'] })
      .firestore();
    await assertSucceeds(
      setDoc(doc(db, 'courses', 'demo-course'), { published: false }, { merge: true })
    );
    await assertSucceeds(
      setDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-2'), {
        period: 'lesson-2',
        title: 'Новое занятие',
        published: false,
        order: 1,
      })
    );
    await assertSucceeds(deleteDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1')));
  });

  it('админ чужого курса: write в demo-course и его занятия → denied', async () => {
    const db = testEnv
      .authenticatedContext('other-lecturer', { role: 'admin', editableCourses: ['other-course'] })
      .firestore();
    await assertFails(
      setDoc(doc(db, 'courses', 'demo-course'), { published: false }, { merge: true })
    );
    await assertFails(
      setDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1'), { title: 'x' }, { merge: true })
    );
  });

  it('обычный админ: создание НОВОГО курса → denied (id ещё не в editableCourses)', async () => {
    const db = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['demo-course'] })
      .firestore();
    await assertFails(
      setDoc(doc(db, 'courses', 'brand-new-course'), { name: 'Новый', published: true, order: 12 })
    );
  });

  it('super-admin: создание нового курса и удаление курса с занятием → success', async () => {
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertSucceeds(
      setDoc(doc(db, 'courses', 'brand-new-course'), { name: 'Новый', published: true, order: 12 })
    );
    await assertSucceeds(deleteDoc(doc(db, 'courses', 'demo-course', 'lessons', 'lesson-1')));
    await assertSucceeds(deleteDoc(doc(db, 'courses', 'demo-course')));
  });
});

describe('courseNavIndex: nav-индекс курса (LS-3)', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'courseNavIndex', 'demo-course'), {
        v: 1,
        updatedAt: '2026-08-23T00:00:00.000Z',
        items: [{ id: 'lesson-1', title: 'Первое занятие', order: 0 }],
      });
    });
  });

  it('аноним: get courseNavIndex/<courseId> → success (публичное чтение)', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'courseNavIndex', 'demo-course')));
  });

  it('студент без admin-роли: write индекса → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'courseNavIndex', 'demo-course'), { v: 1, updatedAt: 'x', items: [] })
    );
  });

  it('лектор своего курса: rewrite индекса → success', async () => {
    const db = testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['demo-course'] })
      .firestore();
    await assertSucceeds(
      setDoc(doc(db, 'courseNavIndex', 'demo-course'), { v: 1, updatedAt: 'x', items: [] })
    );
  });

  it('лектор чужого курса: write индекса demo-course → denied', async () => {
    const db = testEnv
      .authenticatedContext('other-lecturer', { role: 'admin', editableCourses: ['other-course'] })
      .firestore();
    await assertFails(
      setDoc(doc(db, 'courseNavIndex', 'demo-course'), { v: 1, updatedAt: 'x', items: [] })
    );
  });
});

describe('feature_events: продуктовая телеметрия (PT-1)', () => {
  const validEvent = () => ({
    hashedUid: 'a1b2c3d4e5f60718',
    event: 'research_search',
    platform: 'desktop',
    createdAt: serverTimestamp(),
  });

  it('аноним: create события → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'feature_events', 'e1'), validEvent()));
  });

  it('авторизованный: create валидного события → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(setDoc(doc(db, 'feature_events', 'e1'), validEvent()));
  });

  it('авторизованный: create с courseId/periodId → success', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertSucceeds(
      setDoc(doc(db, 'feature_events', 'e2'), {
        ...validEvent(),
        event: 'study_mode_opened',
        courseId: 'development',
        periodId: 'infancy',
      })
    );
  });

  it('авторизованный: create с лишним полем (текст запроса) → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'feature_events', 'e3'), { ...validEvent(), query: 'секретный текст' })
    );
  });

  it('авторизованный: create с клиентским createdAt (не serverTimestamp) → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'feature_events', 'e4'), { ...validEvent(), createdAt: 'x' })
    );
  });

  it('авторизованный: create с platform вне словаря → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'feature_events', 'e5'), { ...validEvent(), platform: 'tablet' })
    );
  });

  it('авторизованный: create с event длиннее 64 символов → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'feature_events', 'e6'), { ...validEvent(), event: 'x'.repeat(65) })
    );
  });

  // События трёх видов: свой курс админа, чужой курс и событие без courseId.
  const seedEvents = async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'feature_events', 'own-course'), {
        hashedUid: 'a1b2c3d4e5f60718',
        event: 'study_mode_opened',
        courseId: 'demo-course',
        platform: 'desktop',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'feature_events', 'foreign-course'), {
        hashedUid: 'b1b2c3d4e5f60718',
        event: 'study_mode_opened',
        courseId: 'other-course',
        platform: 'desktop',
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'feature_events', 'no-course'), {
        hashedUid: 'c1b2c3d4e5f60718',
        event: 'research_search',
        platform: 'desktop',
        createdAt: serverTimestamp(),
      });
    });
  };

  const lecturerDb = () =>
    testEnv
      .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['demo-course'] })
      .firestore();

  const superAdminDb = () =>
    testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore();

  it('авторизованный (не админ): get/list событий → denied', async () => {
    await seedEvents();
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDoc(doc(db, 'feature_events', 'own-course')));
    await assertFails(getDocs(collection(db, 'feature_events')));
  });

  it('авторизованный: update/delete события → denied', async () => {
    await seedEvents();
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(
      setDoc(doc(db, 'feature_events', 'own-course'), { ...validEvent(), event: 'other' })
    );
    await assertFails(deleteDoc(doc(db, 'feature_events', 'own-course')));
  });

  it('админ курса: list с фильтром по своему курсу → success', async () => {
    await seedEvents();
    const db = lecturerDb();
    await assertSucceeds(
      getDocs(query(collection(db, 'feature_events'), where('courseId', '==', 'demo-course')))
    );
  });

  it('админ курса: list без фильтра по курсу → denied', async () => {
    await seedEvents();
    const db = lecturerDb();
    await assertFails(getDocs(collection(db, 'feature_events')));
  });

  it('админ курса: list с фильтром по чужому курсу → denied', async () => {
    await seedEvents();
    const db = lecturerDb();
    await assertFails(
      getDocs(query(collection(db, 'feature_events'), where('courseId', '==', 'other-course')))
    );
  });

  it('админ курса: get события своего курса → success, чужого → denied', async () => {
    await seedEvents();
    const db = lecturerDb();
    await assertSucceeds(getDoc(doc(db, 'feature_events', 'own-course')));
    await assertFails(getDoc(doc(db, 'feature_events', 'foreign-course')));
  });

  it('админ курса: событие без courseId → denied (видит только супер-админ)', async () => {
    await seedEvents();
    const db = lecturerDb();
    await assertFails(getDoc(doc(db, 'feature_events', 'no-course')));
  });

  it('супер-админ: list всех событий без фильтра → success', async () => {
    await seedEvents();
    await assertSucceeds(getDocs(collection(superAdminDb(), 'feature_events')));
  });

  it('супер-админ: событие без courseId читается → success', async () => {
    await seedEvents();
    await assertSucceeds(getDoc(doc(superAdminDb(), 'feature_events', 'no-course')));
  });
});

describe('page_visit_daily / page_visit_months: телеметрия посещений (PV-1)', () => {
  const DAILY_ID = 'vozrast__2026-08-28';
  const validDailyView = () => ({
    pageId: 'vozrast',
    date: '2026-08-28',
    views: increment(1),
    uniqueGuests: increment(1),
    newVisitors: increment(1),
    hours: { '14': increment(1) },
    updatedAt: serverTimestamp(),
  });

  const seedDaily = () =>
    testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'page_visit_daily', DAILY_ID), {
        pageId: 'vozrast',
        date: '2026-08-28',
        views: 3,
        uniqueGuests: 2,
        updatedAt: serverTimestamp(),
      });
    });

  it('аноним: create дневного агрегата (первый просмотр за день) → success', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(
      setDoc(doc(db, 'page_visit_daily', DAILY_ID), validDailyView(), { merge: true })
    );
  });

  it('аноним: инкремент поверх существующего агрегата (+scroll) → success', async () => {
    await seedDaily();
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(
      setDoc(
        doc(db, 'page_visit_daily', DAILY_ID),
        {
          pageId: 'vozrast',
          date: '2026-08-28',
          views: increment(1),
          scroll: { p50: increment(1) },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  });

  it('аноним: docId не совпадает с pageId__date → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(db, 'page_visit_daily', 'other__2026-08-28'), validDailyView(), { merge: true })
    );
  });

  it('аноним: create с лишним полем (идентификатор) → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, 'page_visit_daily', DAILY_ID),
        { ...validDailyView(), visitorId: 'abc123' },
        { merge: true }
      )
    );
  });

  it('аноним: скачок счётчика (+100 за раз) → denied', async () => {
    await seedDaily();
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, 'page_visit_daily', DAILY_ID),
        {
          pageId: 'vozrast',
          date: '2026-08-28',
          views: increment(100),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
    );
  });

  it('аноним: смена pageId существующего агрегата → denied', async () => {
    await seedDaily();
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, 'page_visit_daily', DAILY_ID),
        { pageId: 'hacked', views: increment(1), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('аноним и не-админ: get/list дневных агрегатов → denied', async () => {
    await seedDaily();
    const anon = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'page_visit_daily', DAILY_ID)));
    const alice = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(alice, 'page_visit_daily')));
  });

  it('супер-админ: list дневных агрегатов → success; delete → denied', async () => {
    await seedDaily();
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertSucceeds(getDocs(collection(db, 'page_visit_daily')));
    await assertFails(deleteDoc(doc(db, 'page_visit_daily', DAILY_ID)));
  });

  it('аноним: create/инкремент месячного счётчика → success', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(
      setDoc(
        doc(db, 'page_visit_months', '2026-08'),
        { writes: increment(2), views: increment(1), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
    await assertSucceeds(
      setDoc(
        doc(db, 'page_visit_months', '2026-08'),
        { writes: increment(2), views: increment(0), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('аноним: чтение месячного счётчика (проверка автостопа) → success', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'page_visit_months', '2026-08'), {
        writes: 10,
        views: 5,
        updatedAt: serverTimestamp(),
      });
    });
    const db = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(db, 'page_visit_months', '2026-08')));
  });

  it('аноним: скачок месячного writes (+100) → denied', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'page_visit_months', '2026-08'), {
        writes: 10,
        views: 5,
        updatedAt: serverTimestamp(),
      });
    });
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, 'page_visit_months', '2026-08'),
        { writes: increment(100), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  });

  it('аноним: месячный doc с кривым id → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(
        doc(db, 'page_visit_months', 'not-a-month'),
        { writes: increment(2), updatedAt: serverTimestamp() },
        { merge: true }
      )
    );
  });
});

describe('accessRequests: заявки на доступ к курсу (AC-2)', () => {
  const OWN_COURSE = 'demo-course';
  const FOREIGN_COURSE = 'other-course';

  const newRequest = (overrides: Record<string, unknown> = {}) => ({
    uid: 'alice',
    email: 'alice@example.com',
    displayName: 'Alice',
    courseId: OWN_COURSE,
    message: 'Хочу на курс, учусь на психолога',
    status: 'new',
    createdAt: serverTimestamp(),
    ...overrides,
  });

  const ctx = {
    alice: () => testEnv.authenticatedContext('alice').firestore(),
    mallory: () => testEnv.authenticatedContext('mallory').firestore(),
    courseAdmin: () =>
      testEnv
        .authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: [OWN_COURSE] })
        .firestore(),
    coAdmin: () =>
      testEnv.authenticatedContext('co-uid', { role: 'student', coAdmin: true }).firestore(),
    superAdmin: () =>
      testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore(),
  };

  // Три вида заявок: свой курс админа, чужой курс и «не знаю / несколько».
  const seedRequests = async () => {
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      await setDoc(doc(db, 'accessRequests', 'req-own-course'), newRequest());
      await setDoc(
        doc(db, 'accessRequests', 'req-foreign-course'),
        newRequest({ uid: 'bob', email: 'bob@example.com', courseId: FOREIGN_COURSE })
      );
      await setDoc(
        doc(db, 'accessRequests', 'req-no-course'),
        newRequest({ uid: 'carol', email: 'carol@example.com', courseId: null })
      );
    });
  };

  const resolution = (uid: string, status: 'approved' | 'declined' = 'approved') => ({
    status,
    resolvedAt: serverTimestamp(),
    resolvedBy: uid,
  });

  it('аноним: create заявки → denied', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'accessRequests', 'r1'), newRequest()));
  });

  it('авторизованный: create своей заявки с курсом → success', async () => {
    await assertSucceeds(setDoc(doc(ctx.alice(), 'accessRequests', 'r1'), newRequest()));
  });

  it('авторизованный: create заявки без курса («не знаю») → success', async () => {
    await assertSucceeds(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r2'), newRequest({ courseId: null }))
    );
  });

  it('авторизованный: create с пустым сообщением → success', async () => {
    await assertSucceeds(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r3'), newRequest({ message: '' }))
    );
  });

  it('авторизованный: create с чужим uid → denied', async () => {
    await assertFails(setDoc(doc(ctx.alice(), 'accessRequests', 'r4'), newRequest({ uid: 'bob' })));
  });

  it('авторизованный: create сразу со статусом approved → denied', async () => {
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r5'), newRequest({ status: 'approved' }))
    );
  });

  it('авторизованный: create с лишним ключом → denied', async () => {
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r6'), newRequest({ resolvedBy: 'alice' }))
    );
  });

  it('авторизованный: create без обязательного ключа → denied', async () => {
    const { displayName: _omitted, ...withoutDisplayName } = newRequest();
    await assertFails(setDoc(doc(ctx.alice(), 'accessRequests', 'r7'), withoutDisplayName));
  });

  it('авторизованный: create с сообщением длиннее 1000 символов → denied', async () => {
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r8'), newRequest({ message: 'x'.repeat(1001) }))
    );
  });

  it('авторизованный: create с клиентским createdAt → denied', async () => {
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r9'), newRequest({ createdAt: 'вчера' }))
    );
  });

  it('авторизованный: create с courseId вне формата slug → denied', async () => {
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r10'), newRequest({ courseId: 'курс/../hack' }))
    );
    await assertFails(
      setDoc(doc(ctx.alice(), 'accessRequests', 'r11'), newRequest({ courseId: 'x'.repeat(81) }))
    );
  });

  it('автор заявки: читает свою и находит её списком по uid', async () => {
    await seedRequests();
    const db = ctx.alice();
    await assertSucceeds(getDoc(doc(db, 'accessRequests', 'req-own-course')));
    await assertSucceeds(
      getDocs(query(collection(db, 'accessRequests'), where('uid', '==', 'alice')))
    );
  });

  it('обычный пользователь: чужую заявку не читает и не листает коллекцию', async () => {
    await seedRequests();
    const db = ctx.mallory();
    await assertFails(getDoc(doc(db, 'accessRequests', 'req-own-course')));
    await assertFails(getDocs(collection(db, 'accessRequests')));
    await assertFails(getDocs(query(collection(db, 'accessRequests'), where('uid', '==', 'alice'))));
  });

  it('супер-админ: читает все новые заявки и закрывает любую', async () => {
    await seedRequests();
    const db = ctx.superAdmin();
    await assertSucceeds(
      getDocs(query(collection(db, 'accessRequests'), where('status', '==', 'new')))
    );
    await assertSucceeds(getDoc(doc(db, 'accessRequests', 'req-no-course')));
    await assertSucceeds(
      updateDoc(doc(db, 'accessRequests', 'req-foreign-course'), resolution('super-uid'))
    );
  });

  it('со-админ: читает все новые заявки и отклоняет любую', async () => {
    await seedRequests();
    const db = ctx.coAdmin();
    await assertSucceeds(
      getDocs(query(collection(db, 'accessRequests'), where('status', '==', 'new')))
    );
    await assertSucceeds(
      updateDoc(doc(db, 'accessRequests', 'req-no-course'), resolution('co-uid', 'declined'))
    );
  });

  it('админ курса: list только с фильтром по своему курсу', async () => {
    await seedRequests();
    const db = ctx.courseAdmin();
    await assertSucceeds(
      getDocs(
        query(
          collection(db, 'accessRequests'),
          where('status', '==', 'new'),
          where('courseId', '==', OWN_COURSE)
        )
      )
    );
    await assertFails(
      getDocs(query(collection(db, 'accessRequests'), where('status', '==', 'new')))
    );
    await assertFails(
      getDocs(
        query(
          collection(db, 'accessRequests'),
          where('status', '==', 'new'),
          where('courseId', '==', FOREIGN_COURSE)
        )
      )
    );
  });

  it('админ курса: заявку чужого курса и заявку без курса не читает', async () => {
    await seedRequests();
    const db = ctx.courseAdmin();
    await assertSucceeds(getDoc(doc(db, 'accessRequests', 'req-own-course')));
    await assertFails(getDoc(doc(db, 'accessRequests', 'req-foreign-course')));
    await assertFails(getDoc(doc(db, 'accessRequests', 'req-no-course')));
  });

  it('админ курса: закрывает заявку своего курса, но не чужую и не без курса', async () => {
    await seedRequests();
    const db = ctx.courseAdmin();
    await assertSucceeds(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), resolution('lecturer-uid'))
    );
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-foreign-course'), resolution('lecturer-uid'))
    );
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-no-course'), resolution('lecturer-uid'))
    );
  });

  it('закрытие заявки: чужой resolvedBy и статус вне словаря → denied', async () => {
    await seedRequests();
    const db = ctx.superAdmin();
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), resolution('lecturer-uid'))
    );
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), {
        status: 'new',
        resolvedAt: serverTimestamp(),
        resolvedBy: 'super-uid',
      })
    );
  });

  it('подмена текста, автора или курса заявки → denied даже супер-админу', async () => {
    await seedRequests();
    const db = ctx.superAdmin();
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), {
        ...resolution('super-uid'),
        message: 'переписанная заявка',
      })
    );
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), {
        ...resolution('super-uid'),
        uid: 'mallory',
      })
    );
    await assertFails(
      updateDoc(doc(db, 'accessRequests', 'req-own-course'), {
        ...resolution('super-uid'),
        courseId: FOREIGN_COURSE,
      })
    );
  });

  it('автор заявки: собственную заявку не одобряет и не удаляет', async () => {
    await seedRequests();
    const db = ctx.alice();
    await assertFails(updateDoc(doc(db, 'accessRequests', 'req-own-course'), resolution('alice')));
    await assertFails(deleteDoc(doc(db, 'accessRequests', 'req-own-course')));
  });

  it('delete: только супер-админ', async () => {
    await seedRequests();
    await assertFails(deleteDoc(doc(ctx.coAdmin(), 'accessRequests', 'req-own-course')));
    await assertFails(deleteDoc(doc(ctx.courseAdmin(), 'accessRequests', 'req-own-course')));
    await assertSucceeds(deleteDoc(doc(ctx.superAdmin(), 'accessRequests', 'req-own-course')));
  });
});

describe('default-deny для новых неизвестных коллекций', () => {
  it('обычный авторизованный: write в произвольную новую коллекцию → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(setDoc(doc(db, 'random_new_collection', 'doc1'), { x: 1 }));
  });

  it('super-admin: write в произвольную новую коллекцию → denied', async () => {
    const db = testEnv
      .authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL })
      .firestore();
    await assertFails(setDoc(doc(db, 'random_new_collection', 'doc1'), { x: 1 }));
  });

  it('обычный авторизованный: list произвольной новой коллекции → denied', async () => {
    const db = testEnv.authenticatedContext('alice').firestore();
    await assertFails(getDocs(collection(db, 'random_new_collection')));
  });
});

describe('users/{uid}/achievements: «храповик» полученных наклеек', () => {
  const alice = () => testEnv.authenticatedContext('alice').firestore();
  const badge = (db: ReturnType<typeof alice>, id = 'first-test') =>
    doc(db, 'users', 'alice', 'achievements', id);

  it('владелец создаёт наклейку с серверной датой и читает свои', async () => {
    await assertSucceeds(setDoc(badge(alice()), { earnedAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(alice(), 'users', 'alice', 'achievements')));
  });

  it('дата из прошлого допустима, из будущего — нет', async () => {
    await assertSucceeds(setDoc(badge(alice(), 'night-shift'), { earnedAt: Timestamp.fromDate(new Date('2026-09-01')) }));
    await assertFails(setDoc(badge(alice(), 'bullseye'), { earnedAt: Timestamp.fromMillis(Date.now() + 86_400_000) }));
  });

  it('лишние поля и кривой id отклоняются', async () => {
    await assertFails(setDoc(badge(alice()), { earnedAt: serverTimestamp(), extra: 1 }));
    await assertFails(setDoc(badge(alice(), 'Bad_ID'), { earnedAt: serverTimestamp() }));
  });

  it('полученную наклейку нельзя изменить или удалить', async () => {
    await assertSucceeds(setDoc(badge(alice()), { earnedAt: serverTimestamp() }));
    await assertFails(setDoc(badge(alice()), { earnedAt: serverTimestamp() }));
    await assertFails(deleteDoc(badge(alice())));
  });

  it('чужие наклейки не читаются и не создаются', async () => {
    const mallory = testEnv.authenticatedContext('mallory').firestore();
    await assertFails(getDocs(collection(mallory, 'users', 'alice', 'achievements')));
    await assertFails(setDoc(badge(mallory), { earnedAt: serverTimestamp() }));
  });
});

describe('courses.guestHome: показ на гостевой главной меняет только супер-админ', () => {
  const lecturer = () =>
    testEnv.authenticatedContext('lecturer-uid', { role: 'admin', editableCourses: ['ext-course'] }).firestore();
  const superAdmin = () => testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore();

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), 'courses', 'ext-course'), { name: 'Курс автора', published: true });
    });
  });

  it('админ курса правит свой курс, не трогая guestHome', async () => {
    await assertSucceeds(updateDoc(doc(lecturer(), 'courses', 'ext-course'), { name: 'Новое имя' }));
  });

  it('админ курса не может вывести свой курс на главную', async () => {
    await assertFails(updateDoc(doc(lecturer(), 'courses', 'ext-course'), { guestHome: true }));
    await assertFails(setDoc(doc(lecturer(), 'courses', 'ext-new'), { name: 'X', guestHome: true }));
  });

  it('супер-админ включает и выключает показ на главной', async () => {
    await assertSucceeds(updateDoc(doc(superAdmin(), 'courses', 'ext-course'), { guestHome: true }));
    await assertSucceeds(updateDoc(doc(superAdmin(), 'courses', 'ext-course'), { guestHome: false }));
  });
});

describe('zoomAttendanceGroups: сырые данные посещаемости доступны только серверу', () => {
  const roles = ['anonymous', 'member', 'assigned group admin', 'super-admin'] as const;

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'groups', 'g1'), {
          name: 'Первый поток', memberIds: ['alice'], announcementAdminIds: ['assigned-admin'],
        }),
        setDoc(doc(db, 'zoomAttendanceGroups', 'g1'), { accountKey: 'account-one', minPercent: 50 }),
        setDoc(doc(db, 'zoomAttendanceGroups', 'g1', 'sessions', 'event-1'), {
          status: 'ready', participants: [{ name: 'Private participant', email: 'private@example.test' }],
        }),
      ]);
    });
  });

  it.each(roles)('%s cannot get, list, or write configs and nested sessions', async (role) => {
    const db = role === 'anonymous'
      ? testEnv.unauthenticatedContext().firestore()
      : role === 'member'
        ? testEnv.authenticatedContext('alice').firestore()
        : role === 'assigned group admin'
          ? testEnv.authenticatedContext('assigned-admin', { role: 'admin' }).firestore()
          : testEnv.authenticatedContext('super-uid', { email: SUPER_ADMIN_EMAIL }).firestore();
    const config = doc(db, 'zoomAttendanceGroups', 'g1');
    const configs = collection(db, 'zoomAttendanceGroups');
    const session = doc(db, 'zoomAttendanceGroups', 'g1', 'sessions', 'event-1');
    const sessions = collection(db, 'zoomAttendanceGroups', 'g1', 'sessions');

    await assertFails(getDoc(config));
    await assertFails(getDocs(configs));
    await assertFails(getDoc(session));
    await assertFails(getDocs(sessions));
    await assertFails(setDoc(doc(db, 'zoomAttendanceGroups', 'g1', 'sessions', 'new-event'), { status: 'ready' }));
    await assertFails(updateDoc(config, { minPercent: 80 }));
    await assertFails(deleteDoc(session));
  });
});

describe('testQuestionFeedback — архив комментариев к тестам', () => {
  const question = { id: 'q1', questionText: 'Вопрос', options: ['Да', 'Нет'], correctOptionIndex: 1 };
  const modern = {
    id: 'modern', questionText: 'Вопрос с вариантами', correctAnswerId: 'b',
    answers: [{ id: 'a', text: 'Один' }, { id: 'b', text: 'Два' }, { id: 'c', text: 'Три' }],
  };
  const entry = {
    courseId: 'development', testId: 'quiz', testTitle: 'Тест', questionIndex: 0,
    question, answerOrder: [1, 0], selectedIndex: null, text: 'Почему оба\nответа подходят?',
    createdAt: serverTimestamp(), reviewed: false,
  };
  const student = () => testEnv.authenticatedContext('student', { email: 's@example.test' }).firestore();
  const editor = (course: string) => testEnv.authenticatedContext('editor-' + course, {
    email: 'editor@example.test', role: 'admin', editableCourses: [course],
  }).firestore();
  const ref = (db: ReturnType<typeof student>) => doc(db, 'testQuestionFeedback/f1');

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const db = c.firestore();
      const test = { course: 'development', title: 'Тест', status: 'published' };
      await setDoc(doc(db, 'users/student'), { courseAccess: { development: true } });
      await setDoc(doc(db, 'tests/quiz'), test);
      await setDoc(doc(db, 'tests/quiz/content/questions'), { questions: [question, modern] });
      await setDoc(doc(db, 'tests/old'), { ...test, questions: [question] });
      await setDoc(doc(db, 'tests/draft'), { ...test, status: 'draft', questions: [question] });
    });
  });

  it('принимает до выбора и после выбора, в том числе старые тесты', async () => {
    const db = student();
    await assertSucceeds(setDoc(ref(db), entry));
    await assertSucceeds(setDoc(doc(db, 'testQuestionFeedback/current'), {
      ...entry, questionIndex: 1, question: modern, answerOrder: [2, 0, 1], selectedIndex: 2,
    }));
    await assertSucceeds(setDoc(doc(db, 'testQuestionFeedback/f2'), {
      ...entry, testId: 'old', selectedIndex: 1,
    }));
  });

  it('отклоняет гостя, подмену контекста, статуса и лишние поля', async () => {
    await assertFails(setDoc(ref(testEnv.unauthenticatedContext().firestore()), entry));
    const target = ref(student());
    for (const change of [
      { testId: 'draft' }, { testId: 'no-test' }, { courseId: 'clinical' }, { testTitle: 'Ложь' },
      { questionIndex: 1 }, { question: { ...question, questionText: 'Изменён' } },
      { text: ' \n ' }, { text: 'x'.repeat(2001) }, { reviewed: true }, { email: 'x' },
      { createdAt: Timestamp.fromMillis(0) }, { answerOrder: [0, 0] }, { answerOrder: [0, 2] },
      { answerOrder: [0, 1, 2] }, { selectedIndex: 3 },
    ]) {
      await assertFails(setDoc(target, { ...entry, ...change }));
    }
  });

  it('читает только редактор своего курса и супер-админ, меняется только отметка разбора', async () => {
    const author = student();
    await assertSucceeds(setDoc(ref(author), entry));
    for (const db of [author, editor('clinical'), testEnv.unauthenticatedContext().firestore()]) {
      await assertFails(getDoc(ref(db)));
      await assertFails(getDocs(collection(db, 'testQuestionFeedback')));
      await assertFails(updateDoc(ref(db), { reviewed: true }));
      await assertFails(deleteDoc(ref(db)));
    }
    const db = editor('development');
    await assertFails(getDocs(collection(db, 'testQuestionFeedback')));
    await assertSucceeds(getDocs(query(collection(db, 'testQuestionFeedback'), where('courseId', '==', 'development'))));
    await assertSucceeds(getDoc(ref(testEnv.authenticatedContext('owner', { email: SUPER_ADMIN_EMAIL }).firestore())));
    await assertSucceeds(updateDoc(ref(db), { reviewed: true }));
    await assertSucceeds(updateDoc(ref(db), { reviewed: false }));
    await assertFails(updateDoc(ref(db), { text: 'Другое' }));
    await assertFails(deleteDoc(ref(db)));
  });
});
