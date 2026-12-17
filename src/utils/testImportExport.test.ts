import { expect, it } from 'vitest';
import { exportTestToJson, importTestFromJson } from './testImportExport';
import type { Test } from '../types/tests';

it('переносит курс и ссылки на медиа, не передаёт авторство импортёру из JSON', () => {
  const media = { imageUrl: 'https://example.test/a.jpg', audioUrl: 'https://example.test/a.mp3', videoUrl: 'https://example.test/v' };
  const test: Test = {
    title: 'Проба', course: 'external-x', id: 'one', createdBy: 'teacher', createdAt: new Date(), updatedAt: new Date(),
    status: 'published', rubric: 'full-course', questionCount: 1,
    questions: [{ id: 'q1', questionText: 'Вопрос', answers: [{ id: 'a', text: 'Да' }, { id: 'b', text: 'Нет' }],
      correctAnswerId: 'b', shuffleAnswers: false, revealPolicy: { mode: 'never' }, ...media }],
  };
  const restored = importTestFromJson(exportTestToJson(test));
  expect(restored.data?.course).toBe('external-x');
  expect(restored.data?.createdBy).toBeUndefined();
  expect(restored.questions?.[0]).toMatchObject(media);
});
