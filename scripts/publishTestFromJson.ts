/**
 * Публикация теста в коллекцию `tests` из JSON-исходника + (опционально) заливка
 * фото в Firebase Storage с проставлением `imageUrl` каждому вопросу.
 *
 * Объединяет три бывших одноразовых скрипта из /tmp/exam-general/ в один
 * переиспользуемый инструмент.
 *
 * Использование:
 *   npx tsx scripts/publishTestFromJson.ts <json-path> [options]
 *
 * Опции:
 *   --photos <dir>      Папка с фото; имя файла берётся из поля `_photoFile`
 *                       в соответствующем вопросе JSON.
 *   --update <testId>   Обновить существующий документ вместо создания нового.
 *   --status <status>   published | draft | unpublished (по умолчанию: published).
 *   --dry-run           Не писать в Firestore/Storage, показать что было бы сделано.
 *
 * Аутентификация: Application Default Credentials (gcloud auth application-default login).
 *
 * Формат JSON-исходника (упрощённо):
 *   {
 *     "test": {
 *       "title": "...",
 *       "course": "general" | "development" | "clinical" | "<custom>",
 *       "rubric": "full-course" | "<period-id>",
 *       "prerequisiteTestId"?: string,
 *       "requiredPercentage": number,
 *       "defaultRevealPolicy"?: { mode: "immediately" | "after_test" | ... },
 *       "appearance"?: { ... },
 *       "questions": [
 *         {
 *           "id": "q1-wundt",
 *           "questionText": "...",
 *           "answers": [{ "id": "q1-a1", "text": "..." }, ...],
 *           "correctAnswerId": "q1-a1",
 *           "shuffleAnswers": true,
 *           "revealPolicy": { "mode": "immediately" },
 *           "explanation": "...",
 *           "resourcesRight": [{ "title": "...", "url": "..." }],
 *           "_photoFile"?: "01-vundt.jpg"  // опционально, заливается из --photos dir
 *         }
 *       ]
 *     }
 *   }
 *
 * Чек-лист авторства тестов — см. docs/guides/testing-system.md.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { initAdmin } from './_adminInit';
import { lintTest } from './lintTestJson';

interface TestSource {
  test: {
    title: string;
    course: string;
    rubric: string;
    prerequisiteTestId?: string;
    requiredPercentage?: number;
    defaultRevealPolicy?: { mode: string; attempts?: number };
    appearance?: Record<string, unknown>;
    questions: Array<{
      id: string;
      _photoFile?: string;
      [k: string]: unknown;
    }>;
  };
}

interface CliOptions {
  jsonPath: string;
  photosDir?: string;
  updateTestId?: string;
  status: 'published' | 'draft' | 'unpublished';
  dryRun: boolean;
}

const SUPER_ADMIN_UID = 'OfAixOLZDdbBO5oVjYkB09D0UNH2';

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0].startsWith('--')) {
    console.error('Usage: tsx scripts/publishTestFromJson.ts <json-path> [--photos dir] [--update testId] [--status published|draft] [--dry-run]');
    process.exit(1);
  }
  const opts: CliOptions = {
    jsonPath: resolve(args[0]),
    status: 'published',
    dryRun: false,
  };
  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    if (a === '--photos') opts.photosDir = resolve(args[++i]);
    else if (a === '--update') opts.updateTestId = args[++i];
    else if (a === '--status') opts.status = args[++i] as CliOptions['status'];
    else if (a === '--dry-run') opts.dryRun = true;
    else { console.error('Unknown arg:', a); process.exit(1); }
  }
  return opts;
}

async function uploadPhoto(
  bucket: NonNullable<ReturnType<typeof initAdmin>['bucket']>,
  testId: string,
  questionId: string,
  localPath: string,
): Promise<string> {
  const dst = `tests/${testId}/questions/${questionId}/image-${randomUUID()}.jpg`;
  const token = randomUUID();
  await bucket.upload(localPath, {
    destination: dst,
    contentType: 'image/jpeg',
    metadata: {
      contentType: 'image/jpeg',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(dst)}?alt=media&token=${token}`;
}

async function main() {
  const opts = parseArgs();
  if (!existsSync(opts.jsonPath)) {
    console.error('JSON not found:', opts.jsonPath);
    process.exit(1);
  }

  const source = JSON.parse(readFileSync(opts.jsonPath, 'utf8')) as TestSource;
  if (!source.test || !Array.isArray(source.test.questions)) {
    console.error('Invalid JSON: ожидаю { test: { ..., questions: [...] } }');
    process.exit(1);
  }

  if (!source.test.title?.trim() || !source.test.course?.trim() || source.test.questions.some(q => {
    const answers = q.answers as { id: string; text: string }[];
    return typeof q.questionText !== 'string' || !q.questionText.trim() || !Array.isArray(answers)
      || answers.length < 2 || answers.length > 8 || answers.some(a => !a.text?.trim() || !a.id?.trim())
      || new Set(answers.map(a => a.id)).size !== answers.length;
  })) throw new Error('Проверьте название, курс, текст вопросов и варианты ответов.');

  const lint = lintTest(source.test.questions as unknown as Parameters<typeof lintTest>[0]);
  for (const w of lint.warnings) console.log(`⚠ ${w}`);
  if (lint.errors.length) {
    for (const e of lint.errors) console.error(`✗ ${e}`);
    console.error('Линтер нашёл ошибки — публикация отменена (см. scripts/lintTestJson.ts).');
    process.exit(1);
  }

  const { db, bucket } = initAdmin();
  const t = source.test;
  const now = FieldValue.serverTimestamp();

  // Подготовка questions: удаляем служебные поля, нормализуем revealPolicy/correctAnswerId
  const questions = t.questions.map((q) => {
    const cleaned: Record<string, unknown> = { ...q };
    delete cleaned._photoFile;
    return cleaned;
  });

  if (!questions.length || questions.length > 20 || !['published', 'draft', 'unpublished'].includes(opts.status)) {
    throw new Error('Проверьте статус теста и количество вопросов (от 1 до 20).');
  }

  if (opts.dryRun) {
    console.log('[dry-run] would', opts.updateTestId ? 'update' : 'create', 'test:', t.title);
    console.log('  course:', t.course, 'rubric:', t.rubric, 'status:', opts.status);
    console.log('  questions:', questions.length);
    if (opts.photosDir) {
      const withPhotos = t.questions.filter((q) => q._photoFile);
      console.log('  photos to upload:', withPhotos.length);
      for (const q of withPhotos) {
        const fp = join(opts.photosDir, q._photoFile!);
        console.log('   -', q.id, '<-', fp, existsSync(fp) ? '✓' : '✗ MISSING');
      }
    }
    return;
  }

  // Загрузить файлы до публикации. Прежние ссылки живут до успешной записи.
  const tests = db.collection('tests');
  const ref = opts.updateTestId ? tests.doc(opts.updateTestId) : tests.doc();
  const testId = ref.id;
  const content = ref.collection('content').doc('questions');
  const previous = opts.updateTestId ? await ref.get() : null;
  if (previous && !previous.exists) throw new Error('Тест не найден');
  if (opts.photosDir) {
    if (!bucket) throw new Error('Не настроено хранилище для фото');
    for (const [i, sourceQuestion] of t.questions.entries()) {
      if (!sourceQuestion._photoFile) continue;
      const path = join(opts.photosDir, sourceQuestion._photoFile);
      if (!existsSync(path)) throw new Error('Файл не найден: ' + path);
      questions[i].imageUrl = await uploadPhoto(bucket, testId, sourceQuestion.id, path);
    }
  }

  const metadata = {
    title: t.title, course: t.course, rubric: t.rubric, status: opts.status,
    questionCount: questions.length, requiredPercentage: t.requiredPercentage ?? 70,
    ...(t.defaultRevealPolicy ? { defaultRevealPolicy: t.defaultRevealPolicy } : {}),
    ...(t.appearance ? { appearance: t.appearance } : {}),
    ...(t.prerequisiteTestId ? { prerequisiteTestId: t.prerequisiteTestId } : {}),
    updatedAt: now,
  };
  const batch = db.batch();
  if (previous) {
    batch.update(ref, {
      ...metadata, questions: FieldValue.delete(),
      ...('prerequisiteTestId' in t && !t.prerequisiteTestId ? { prerequisiteTestId: FieldValue.delete() } : {}),
    }, { lastUpdateTime: previous.updateTime! });
  } else {
    batch.create(ref, { ...metadata, createdBy: SUPER_ADMIN_UID, createdAt: now });
  }
  batch.set(content, { questions });
  await batch.commit();
  console.log(`✓ ${previous ? 'updated' : 'created'} tests/${testId} (${questions.length} вопросов)`);

  console.log(`\nGoto: https://academydom.com/tests/dynamic/${testId}`);
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('FAIL:', e);
  process.exit(1);
});
