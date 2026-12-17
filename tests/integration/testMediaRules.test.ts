import { Blob } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, it, vi } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';

describe('вложения вопросов в Storage', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    // Node SDK отправляет multipart через fetch, которому нужен нативный Blob.
    vi.stubGlobal('Blob', Blob);
    env = await initializeTestEnvironment({
      projectId: 'demo-quiz-media',
      storage: { host: '127.0.0.1', port: 9199, rules: readFileSync('storage.rules', 'utf8') },
    });
  });
  afterAll(async () => { vi.unstubAllGlobals(); await env.cleanup(); });

  it('только ведущий может создать файл, заменить или удалить сохранённый нельзя', async () => {
    const path = 'tests/t/questions/q/image-' + crypto.randomUUID() + '.png';
    const admin = env.authenticatedContext('teacher', { role: 'admin' }).storage('gs://demo-quiz-media.appspot.com');
    const student = env.authenticatedContext('reader', { role: 'student' }).storage('gs://demo-quiz-media.appspot.com');
    const bytes = new Uint8Array([1, 2]);
    await assertFails(uploadBytes(ref(student, path), bytes));
    await assertFails(uploadBytes(ref(admin, 'tests/t/questions/q/image.png'), bytes));
    await assertSucceeds(uploadBytes(ref(admin, path), bytes));
    await assertFails(uploadBytes(ref(admin, path), bytes));
    await assertFails(deleteObject(ref(admin, path)));
  });
});
