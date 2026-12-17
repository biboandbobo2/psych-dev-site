import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../lib/firebase';
import { debugError } from '../lib/debug';

/**
 * Допустимые типы файлов
 */
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp3'];

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_AUDIO_SIZE = 10 * 1024 * 1024; // 10MB

/**
 * Валидация файла изображения
 */
export function validateImageFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: 'Поддерживаются только форматы: JPEG, PNG, GIF, WebP',
    };
  }

  if (file.size > MAX_IMAGE_SIZE) {
    return {
      valid: false,
      error: `Размер файла не должен превышать ${MAX_IMAGE_SIZE / 1024 / 1024}MB`,
    };
  }

  return { valid: true };
}

/**
 * Валидация аудио файла
 */
export function validateAudioFile(file: File): { valid: boolean; error?: string } {
  if (!ALLOWED_AUDIO_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: 'Поддерживаются только форматы: MP3, WAV, OGG',
    };
  }

  if (file.size > MAX_AUDIO_SIZE) {
    return {
      valid: false,
      error: `Размер файла не должен превышать ${MAX_AUDIO_SIZE / 1024 / 1024}MB`,
    };
  }

  return { valid: true };
}

/**
 * Загрузка изображения в Storage
 */
export async function uploadQuestionImage(
  testId: string,
  questionId: string,
  file: File
): Promise<string> {
  const validation = validateImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const fileExtension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' } as Record<string, string>)[file.type];
  const storagePath = `tests/${testId}/questions/${questionId}/image-${crypto.randomUUID()}.${fileExtension}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(storageRef);

  return downloadURL;
}

/**
 * Загрузка аудио в Storage
 */
export async function uploadQuestionAudio(
  testId: string,
  questionId: string,
  file: File
): Promise<string> {
  const validation = validateAudioFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const fileExtension = ({ 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg' } as Record<string, string>)[file.type];
  const storagePath = `tests/${testId}/questions/${questionId}/audio-${crypto.randomUUID()}.${fileExtension}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(storageRef);

  return downloadURL;
}

/**
 * Загрузка фото автора курса в Storage
 */
export async function uploadCourseAuthorPhoto(
  courseId: string,
  authorId: string,
  file: File
): Promise<string> {
  const validation = validateImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const fileExtension = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const storagePath = `courses/${courseId}/authors/${authorId}.${fileExtension}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

/**
 * Удаление файла из Storage по URL
 */
export async function deleteMediaFile(url: string): Promise<void> {
  try {
    const storageRef = ref(storage, url);
    await deleteObject(storageRef);
  } catch (error) {
    debugError('Ошибка удаления файла:', error);
    // Не бросаем ошибку, т.к. файл может быть уже удалён
  }
}

/**
 * Извлечение YouTube video ID из URL
 */
export function extractYouTubeVideoId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /^([a-zA-Z0-9_-]{11})$/, // Прямой ID
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Валидация YouTube URL
 */
export function validateYouTubeUrl(url: string): { valid: boolean; error?: string } {
  if (!url) {
    return { valid: false, error: 'Введите URL видео' };
  }

  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    return {
      valid: false,
      error: 'Неверный формат YouTube URL',
    };
  }

  return { valid: true };
}

/**
 * Извлечение стартовой секунды из YouTube URL (?t=95, ?t=1m35s, ?start=95)
 */
export function extractYouTubeStartSeconds(url: string): number | null {
  const match = url.match(/[?&](?:t|start)=([0-9hms]+)/i);
  if (!match) return null;

  const value = match[1];
  if (/^\d+$/.test(value)) {
    const seconds = parseInt(value, 10);
    return seconds > 0 ? seconds : null;
  }

  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!parts) return null;
  const seconds =
    parseInt(parts[1] || '0', 10) * 3600 +
    parseInt(parts[2] || '0', 10) * 60 +
    parseInt(parts[3] || '0', 10);
  return seconds > 0 ? seconds : null;
}

/**
 * Преобразование YouTube URL в embed URL (с сохранением стартовой секунды)
 */
export function getYouTubeEmbedUrl(url: string): string | null {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) return null;

  const start = extractYouTubeStartSeconds(url);
  const startParam = start ? `?start=${start}` : '';
  return `https://www.youtube-nocookie.com/embed/${videoId}${startParam}`;
}
