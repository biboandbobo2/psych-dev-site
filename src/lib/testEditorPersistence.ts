import { collection, deleteField, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Test } from '../types/tests';
import { MAX_QUESTION_ANSWERS, MIN_QUESTION_ANSWERS } from '../types/tests';
import { db } from './firebase';
import { buildFullTest, questionsDocRef } from './tests';
import { sanitizeAppearanceForWrite, sanitizeQuestionForWrite } from './testsNormalization';
import { removeUndefined } from '../utils/removeUndefined';

type Edit = Pick<Test, 'title' | 'course' | 'rubric' | 'status' | 'appearance' | 'questions' |
  'prerequisiteTestId' | 'requiredPercentage'>;

export class TestSaveError extends Error {}

export function validateTestEdit(edit: Edit) {
  if (!edit.title.trim()) throw new TestSaveError('Введите название теста');
  if (edit.questions.length < 1 || edit.questions.length > 20) {
    throw new TestSaveError('В тесте должно быть от 1 до 20 вопросов.');
  }
  if (edit.status !== 'published') return;
  const ids = new Set<string>();
  edit.questions.forEach((question, index) => {
    const prefix = 'Вопрос ' + (index + 1) + '. ';
    const { answers, correctAnswerId } = question;
    if (!question.questionText.trim()) throw new TestSaveError(prefix + 'Заполните текст вопроса.');
    if (!question.id || ids.has(question.id)) throw new TestSaveError(prefix + 'Проверьте идентификатор вопроса при импорте.');
    ids.add(question.id);
    if (answers.length < MIN_QUESTION_ANSWERS || answers.length > MAX_QUESTION_ANSWERS ||
        answers.some(answer => !answer.text.trim())) {
      throw new TestSaveError(prefix + 'Заполните варианты ответа или удалите пустые.');
    }
    const keys = new Set(answers.map(answer => answer.id.trim()));
    if (keys.size !== answers.length || keys.has('') || !correctAnswerId || !keys.has(correctAnswerId)) {
      throw new TestSaveError(prefix + 'Проверьте варианты и выберите правильный ответ.');
    }
  });
}

// Сверяем и содержимое: у части старых тестов поле updatedAt не было Timestamp.
export async function saveTestEdit(uid: string, edit: Edit, original: Test | null) {
  validateTestEdit(edit);
  const ref = original ? doc(db, 'tests', original.id) : doc(collection(db, 'tests'));
  const content = questionsDocRef(ref.id);
  const { questions, appearance, ...fields } = edit;
  const data = removeUndefined({
    ...fields, title: edit.title.trim(), questionCount: questions.length,
    appearance: sanitizeAppearanceForWrite(appearance),
  });
  const clean = questions.map(sanitizeQuestionForWrite);
  await runTransaction(db, async tx => {
    if (original) {
      const current = await tx.get(ref);
      const body = await tx.get(content);
      if (!current.exists() || JSON.stringify(buildFullTest(ref.id, current.data(), body.data())) !== JSON.stringify(original)) {
        throw new TestSaveError('Тест изменился после открытия. Ваши правки остались в форме. Скопируйте их и откройте тест заново.');
      }
      tx.update(ref, {
        ...data, updatedAt: serverTimestamp(), questions: deleteField(),
        ...(!edit.prerequisiteTestId && original.prerequisiteTestId
          ? { prerequisiteTestId: deleteField(), requiredPercentage: 70 } : {}),
      });
    } else {
      tx.set(ref, {
        ...data, createdBy: uid, requiredPercentage: edit.requiredPercentage ?? 70,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    }
    tx.set(content, { questions: clean });
  });
  return ref.id;
}
