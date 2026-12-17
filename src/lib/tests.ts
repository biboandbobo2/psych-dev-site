import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  addDoc,
  updateDoc,
  writeBatch,
  deleteField,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { denied, readTestContent } from './testCourseAccess';
import { db } from './firebase';
import type {
  Test,
  TestSummary,
  TestQuestion,
  CreateTestData,
  UpdateTestData,
} from '../types/tests';
import { removeUndefined } from '../utils/removeUndefined';
import { debugError, debugLog } from '../lib/debug';
import {
  normalizeAppearance,
  sanitizeAppearanceForWrite,
  normalizeRevealPolicy,
  sanitizeRevealPolicyForWrite,
  normalizeQuestion,
  sanitizeQuestionForWrite,
} from './testsNormalization';

const TESTS_COLLECTION = 'tests';
// Вопросы живут отдельно от метаданных: tests/{id}/content/questions.
// Документ tests/{id} лёгкий, списки не тянут вопросы (раньше — ~4 МБ на выборку).
const CONTENT_SUBCOLLECTION = 'content';
const QUESTIONS_DOC_ID = 'questions';

export function questionsDocRef(testId: string) {
  return doc(db, TESTS_COLLECTION, testId, CONTENT_SUBCOLLECTION, QUESTIONS_DOC_ID);
}

/**
 * Преобразовать данные Firestore в метаданные теста (без вопросов)
 */
function firestoreToTestSummary(id: string, data: any): TestSummary {
  // Безопасное преобразование Timestamp в Date
  const toDate = (timestamp: any): Date => {
    if (!timestamp) return new Date(0);
    if (timestamp.toDate && typeof timestamp.toDate === 'function') {
      return timestamp.toDate();
    }
    if (timestamp instanceof Date) return timestamp;
    return new Date(0);
  };

  // Fallback на embedded questions — документы до миграции в subdoc
  const questionCount =
    typeof data.questionCount === 'number'
      ? data.questionCount
      : Array.isArray(data.questions)
        ? data.questions.length
        : 0;

  const defaultRevealPolicy =
    data.defaultRevealPolicy !== undefined
      ? normalizeRevealPolicy(data.defaultRevealPolicy)
      : undefined;

  return {
    id,
    title: data.title,
    course: data.course || 'development',
    rubric: data.rubric,
    prerequisiteTestId: data.prerequisiteTestId,
    questionCount,
    status: data.status,
    requiredPercentage: data.requiredPercentage ?? 70,
    defaultRevealPolicy,
    appearance: normalizeAppearance(data.appearance),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
    createdBy: data.createdBy,
  };
}

function normalizeQuestions(raw: unknown): TestQuestion[] {
  return Array.isArray(raw)
    ? raw.map((question: any, index: number) => normalizeQuestion(question, index))
    : [];
}

/**
 * Собрать полный тест: метаданные + вопросы из subdoc,
 * с fallback на embedded questions (документы до миграции).
 */
export function buildFullTest(id: string, data: any, contentData: any | undefined): Test {
  const questions =
    contentData !== undefined
      ? normalizeQuestions(contentData?.questions)
      : normalizeQuestions(data.questions);
  const summary = firestoreToTestSummary(id, data);
  return { ...summary, questionCount: questions.length, questions };
}

/**
 * Получить все тесты (только метаданные)
 */
export async function getAllTests(): Promise<TestSummary[]> {
  debugLog('🔵 [getAllTests] Загружаем все тесты...');
  const testsRef = collection(db, TESTS_COLLECTION);
  const q = query(testsRef, orderBy('updatedAt', 'desc'));

  const snapshot = await getDocs(q);
  const tests = snapshot.docs.map(doc => firestoreToTestSummary(doc.id, doc.data()));

  debugLog('✅ [getAllTests] Загружено тестов:', tests.length);
  return tests;
}

export async function getEditableTests(course: string, ownerUid?: string): Promise<TestSummary[]> {
  const filters = [where('course', '==', course)];
  if (ownerUid) filters.push(where('createdBy', '==', ownerUid));
  const snapshot = await getDocs(query(collection(db, TESTS_COLLECTION), ...filters));
  return snapshot.docs.map(item => firestoreToTestSummary(item.id, item.data()))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/**
 * Получить только опубликованные тесты (только метаданные)
 */
export async function getPublishedTests(): Promise<TestSummary[]> {
  debugLog('🔵 [getPublishedTests] Загружаем опубликованные тесты...');
  const testsRef = collection(db, TESTS_COLLECTION);
  const q = query(
    testsRef,
    where('status', '==', 'published'),
    orderBy('updatedAt', 'desc')
  );

  const snapshot = await getDocs(q);
  const tests = snapshot.docs.map(doc => firestoreToTestSummary(doc.id, doc.data()));

  debugLog('✅ [getPublishedTests] Загружено опубликованных тестов:', tests.length);
  return tests;
}

/**
 * Следующий уровень цепочки: опубликованный тест, для которого testId — prerequisite
 */
export async function getNextLevelTest(testId: string): Promise<TestSummary | null> {
  const q = query(
    collection(db, TESTS_COLLECTION),
    where('prerequisiteTestId', '==', testId),
    where('status', '==', 'published'),
    limit(1)
  );
  const snapshot = await getDocs(q);
  const next = snapshot.docs[0];
  return next ? firestoreToTestSummary(next.id, next.data()) : null;
}

/**
 * Получить опубликованные тесты с вопросами (для поиска по контенту).
 * Дорогая операция — использовать только там, где нужны тексты вопросов.
 */
export async function getPublishedTestsWithQuestions(hasAccess: (course: string) => boolean = () => true): Promise<Test[]> {
  debugLog('🔵 [getPublishedTestsWithQuestions] Загружаем тесты с вопросами...');
  const testsRef = collection(db, TESTS_COLLECTION);
  const q = query(testsRef, where('status', '==', 'published'), orderBy('updatedAt', 'desc'));

  const snapshot = await getDocs(q);
  const tests = await Promise.all(
    snapshot.docs.filter(item => hasAccess(item.data().course)).map(async (testDoc) => {
      const data = testDoc.data();
      // Документы до миграции хранят вопросы embedded — subdoc не запрашиваем
      if (Array.isArray(data.questions)) {
        return buildFullTest(testDoc.id, data, undefined);
      }
      const contentSnapshot = await readTestContent(questionsDocRef(testDoc.id), data.course)
        .catch(error => {
          if (denied(error)) return null;
          throw error;
        });
      if (!contentSnapshot) return null;
      return buildFullTest(
        testDoc.id,
        data,
        contentSnapshot.exists() ? contentSnapshot.data() : { questions: [] }
      );
    })
  );

  debugLog('✅ [getPublishedTestsWithQuestions] Загружено тестов:', tests.length);
  return tests.filter((test): test is Test => test !== null);
}

/**
 * Получить тест по ID (метаданные + вопросы)
 */
export async function getTestById(testId: string): Promise<Test | null> {
  debugLog('🔵 [getTestById] Загружаем тест:', testId);
  const testRef = doc(db, TESTS_COLLECTION, testId);
  const snapshot = await getDocFromServer(testRef);
  if (!snapshot.exists()) {
    debugError('❌ [getTestById] Тест не найден');
    return null;
  }

  const contentSnapshot = await readTestContent(questionsDocRef(testId), snapshot.data().course);
  if (!contentSnapshot.exists() && !Array.isArray(snapshot.data().questions)) {
    if (snapshot.data().questionCount > 0) throw new Error('Вопросы теста не найдены');
  }
  const test = buildFullTest(
    snapshot.id,
    snapshot.data(),
    contentSnapshot.exists() ? contentSnapshot.data() : undefined
  );
  debugLog('✅ [getTestById] Тест загружен:', test.title);
  return test;
}

/**
 * Создать новый тест
 */
export async function createTest(
  testData: CreateTestData,
  userId: string
): Promise<string> {
  debugLog('🔵 [createTest] Создаём новый тест:', testData.title);

  const testsRef = collection(db, TESTS_COLLECTION);
  const { appearance, defaultRevealPolicy, ...rest } = testData;

  const data = removeUndefined({
    ...rest,
    requiredPercentage: testData.requiredPercentage ?? 70,
    createdBy: userId,
    appearance: sanitizeAppearanceForWrite(appearance),
    defaultRevealPolicy: defaultRevealPolicy
      ? sanitizeRevealPolicyForWrite(defaultRevealPolicy)
      : undefined,
  });

  const docRef = await addDoc(testsRef, { ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  debugLog('✅ [createTest] Тест создан с ID:', docRef.id);
  return docRef.id;
}

/**
 * Обновить существующий тест
 */
export async function updateTest(
  testId: string,
  updates: UpdateTestData
): Promise<void> {
  debugLog('🔵 [updateTest] Обновляем тест:', testId);

  const testRef = doc(db, TESTS_COLLECTION, testId);
  const { appearance, defaultRevealPolicy, ...rest } = updates;

  const data = removeUndefined({
    ...rest,
    appearance: sanitizeAppearanceForWrite(appearance),
    defaultRevealPolicy:
      defaultRevealPolicy === null
        ? null
        : defaultRevealPolicy
        ? sanitizeRevealPolicyForWrite(defaultRevealPolicy)
        : undefined,
  });

  await updateDoc(testRef, { ...data, updatedAt: serverTimestamp() });
  debugLog('✅ [updateTest] Тест обновлён');
}

/**
 * Добавить или обновить вопрос в тесте
 */
export async function updateTestQuestions(
  testId: string,
  questions: TestQuestion[]
): Promise<void> {
  debugLog('🔵 [updateTestQuestions] Обновляем вопросы теста:', testId);

  const testRef = doc(db, TESTS_COLLECTION, testId);

  const batch = writeBatch(db);
  batch.set(questionsDocRef(testId), {
    questions: questions.map((question, index) => sanitizeQuestionForWrite(question, index)),
  });
  batch.update(testRef, {
    // Подчищаем embedded questions у документов до миграции
    questions: deleteField(),
    questionCount: questions.length,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  debugLog('✅ [updateTestQuestions] Вопросы обновлены, количество:', questions.length);
}

/**
 * Удалить тест
 */
async function changeTestStatus(testId: string, expected: Date | undefined, remove: boolean) {
  const ref = doc(db, TESTS_COLLECTION, testId);
  await runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if (!current.exists() || (expected && firestoreToTestSummary(testId, current.data()).updatedAt.getTime() !== expected.getTime())) {
      throw new Error('Тест изменился после открытия');
    }
    if (remove) {
      tx.delete(questionsDocRef(testId));
      tx.delete(ref);
    } else {
      tx.update(ref, { status: 'unpublished', updatedAt: serverTimestamp() });
    }
  });
}

export async function deleteTest(testId: string, expected?: Date): Promise<void> {
  await changeTestStatus(testId, expected, true);
}

/**
 * Опубликовать тест (изменить статус на 'published')
 */
export async function publishTest(testId: string): Promise<void> {
  debugLog('🔵 [publishTest] Публикуем тест:', testId);

  await updateTest(testId, { status: 'published' });

  debugLog('✅ [publishTest] Тест опубликован');
}

/**
 * Снять тест с публикации (пометить как "unpublished")
 */
export async function unpublishTest(testId: string, expected?: Date): Promise<void> {
  debugLog('🔵 [unpublishTest] Снимаем тест с публикации:', testId);

  await changeTestStatus(testId, expected, false);

  debugLog('✅ [unpublishTest] Тест снят с публикации');
}

/**
 * Проверить, существует ли тест с таким названием
 */
export async function isTestTitleUnique(
  title: string, excludeTestId?: string, course = 'development', ownerUid?: string
): Promise<boolean> {
  const tests = await getEditableTests(course, ownerUid);
  const normalized = title.trim().toLowerCase();
  return !tests.some(test => test.id !== excludeTestId && test.title.trim().toLowerCase() === normalized);
}
