import { useState, useCallback, useRef } from 'react';
import { useAuth } from '../../../../auth/AuthProvider';
import { unpublishTest, isTestTitleUnique } from '../../../../lib/tests';
import { saveTestEdit, TestSaveError, validateTestEdit } from '../../../../lib/testEditorPersistence';
import type { Test, TestSummary, TestQuestion, TestAppearance, TestRubric, CourseType } from '../../../../types/tests';
import { debugError } from '../../../../lib/debug';

interface FormData {
  title: string;
  course: CourseType;
  rubric: TestRubric;
  questionCount: number;
  questions: TestQuestion[];
  currentStatus: 'draft' | 'published' | 'unpublished';
  questionCountError: string | null;
}

interface PrerequisiteData {
  isNextLevel: boolean;
  prerequisiteTestId?: string;
  requiredPercentage: number;
  previousTestError: string | null;
  thresholdError: string | null;
  canAttachPrerequisite: (targetId?: string) => boolean;
}

interface UseTestSaveOptions {
  testId: string | null;
  original: Test | null;
  existingTests: TestSummary[];
  formData: FormData;
  prerequisiteData: PrerequisiteData;
  buildAppearancePayload: () => TestAppearance;
  onSaved: () => void;
}

export function useTestSave({
  testId, original, existingTests,
  formData,
  prerequisiteData,
  buildAppearancePayload,
  onSaved,
}: UseTestSaveOptions) {
  const { user, isSuperAdmin } = useAuth();
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const child = testId ? existingTests.find(test => test.prerequisiteTestId === testId) : undefined;

  const save = useCallback(async (publish: boolean) => {
    if (busy.current) return;
    if (!user) return alert('Необходима авторизация');
    if (testId && original?.id !== testId) return alert('Дождитесь загрузки теста');
    const { title, course, rubric, questions, questionCount, questionCountError } = formData;
    const { isNextLevel, prerequisiteTestId, requiredPercentage, previousTestError,
      thresholdError, canAttachPrerequisite } = prerequisiteData;
    if (questionCountError || questionCount !== questions.length) {
      return alert(questionCountError || 'Проверьте количество вопросов.');
    }
    if (child && original?.course !== course) return alert('Сначала отвяжите следующий тест «' + child.title + '».');
    if (isNextLevel) {
      if (!prerequisiteTestId || previousTestError) return alert(previousTestError || 'Выберите предыдущий тест.');
      const previous = existingTests.find(test => test.id === prerequisiteTestId);
      if (!previous || previous.course !== course) return alert('Выберите предыдущий тест из этого курса.');
      if ((publish || original?.status === 'published') && previous.status !== 'published') {
        return alert('Сначала опубликуйте предыдущий тест «' + previous.title + '».');
      }
      if (thresholdError || !Number.isFinite(requiredPercentage) || requiredPercentage < 0 || requiredPercentage > 100) {
        return alert('Укажите порог прохождения от 0 до 100%.');
      }
      if (!canAttachPrerequisite(prerequisiteTestId)) return alert('Проверьте цепочку. Допустимо до трёх уровней без повторов.');
    }
    busy.current = true;
    setSaving(true);
    try {
      const status = publish ? 'published' : original?.status ?? 'draft';
      const edit = {
        title, course, rubric, questions, status, appearance: buildAppearancePayload(),
        prerequisiteTestId: isNextLevel ? prerequisiteTestId : undefined,
        requiredPercentage: isNextLevel ? requiredPercentage : undefined,
      };
      validateTestEdit(edit);
      if (!await isTestTitleUnique(title, testId ?? undefined, course, isSuperAdmin ? undefined : user.uid)) {
        return alert('Тест с таким названием уже существует. Выберите другое название.');
      }
      await saveTestEdit(user.uid, edit, original);
      alert(publish ? 'Тест опубликован!' : status === 'draft' ? 'Тест сохранён как черновик' : 'Изменения сохранены');
      onSaved();
    } catch (error) {
      debugError('Ошибка сохранения:', error);
      alert(error instanceof TestSaveError ? error.message : 'Не удалось сохранить тест. Правки остались в форме.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [user, isSuperAdmin, testId, original, existingTests, child, formData, prerequisiteData, buildAppearancePayload, onSaved]);

  const handleUnpublish = useCallback(async () => {
    if (busy.current || !testId || original?.id !== testId) return;
    if (child?.status === 'published') return alert('Сначала снимите с публикации или отвяжите тест «' + child.title + '».');
    if (!confirm('Снять тест с публикации? Студенты больше не смогут его проходить.')) return;
    try {
      busy.current = true;
      setSaving(true);
      await unpublishTest(testId, original.updatedAt);
      alert('Тест снят с публикации');
      onSaved();
    } catch (error) {
      debugError('Ошибка снятия с публикации:', error);
      alert('Не удалось снять тест с публикации');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [testId, original, child, onSaved]);

  return {
    saving,
    handlers: { handleSaveDraft: () => save(false), handlePublish: () => save(true), handleUnpublish },
  };
}
