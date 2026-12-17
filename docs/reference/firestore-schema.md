# 🗄️ Firestore Schema Reference

> **Дата:** 2026-04-28
> **Статус:** Актуальный справочник

Полная структура данных Firestore для Psych Dev Site.

---

## 📋 Содержание

1. [Пользователи и роли](#пользователи-и-роли) — включая groups, accessRequests и aiUsageDaily
2. [Образовательный контент](#образовательный-контент)
3. [Заметки и темы](#заметки-и-темы)
4. [Система тестирования](#система-тестирования)
5. [Таймлайн жизни](#таймлайн-жизни)
6. [Таблица по расстройствам](#таблица-по-расстройствам)
7. [Книги (RAG)](#книги-rag)
8. [Видео-транскрипты](#видео-транскрипты) — включая search chunks с индексом
9. [Продуктовая телеметрия](#продуктовая-телеметрия)
10. [Правила доступа](#правила-доступа)

---

## Пользователи и роли

### `users/{userId}`

Профили пользователей с системой ролей и гранулярным доступом к курсам.

```typescript
interface User {
  // Идентификация
  uid: string;                            // Совпадает с Firebase Auth UID
  email: string;
  displayName?: string | null;
  photoURL?: string | null;

  // Роль (только для admin/super-admin; для гостей и студентов поле либо
  // отсутствует, либо null — фактическая display-роль вычисляется через
  // computeDisplayRole(role, courseAccess), см. src/lib/roleHelpers.ts)
  role?: 'admin' | 'super-admin';

  // Параллельный флаг: со-админ страниц DOM Academy (/superadmin/pages*).
  // Не зависит от role — может стоять поверх admin'а или обычного юзера.
  // Источник истины — custom claim `coAdmin: true`; здесь дублируется для
  // отображения в админ-UI и реактивной подписки клиента.
  coAdmin?: boolean;
  coAdminPromotedAt?: Timestamp;
  coAdminPromotedBy?: string;

  // Гранулярный доступ к курсам (вкл/выкл per courseId).
  // Обязательное поле для студентов — пустой объект для гостей.
  courseAccess?: {
    clinical?: boolean;
    general?: boolean;
    development?: boolean;
    // ID динамических курсов (`courses/{courseId}`)
    [courseId: string]: boolean | undefined;
  };
  courseAccessUpdatedAt?: Timestamp;
  courseAccessUpdatedBy?: string;         // uid того, кто менял доступ

  // Поля admin-роли (только для role === 'admin')
  adminEditableCourses?: string[];        // Список courseIds, которые admin может редактировать
  promotedAt?: Timestamp;
  promotedBy?: string;
  roleUpdatedAt?: Timestamp;
  roleUpdatedBy?: string;

  // Booking integration (alteg.io)
  phone?: string;                         // Международный формат, +XXXXXXXXXXX
  altegClientIds?: number[];              // Cache связок с alteg.io clients
  altegClientId?: number;                 // Legacy single-id (deprecated)

  // BYOK-ключ Gemini здесь НЕ хранится — он в users/{uid}/private/settings

  // /home «актуальные курсы»: личные правки поверх дефолта (актуальные
  // потоков + купленные). Без лимита (технический предел callable — 50).
  // Итог = (дефолт − unfeatured) ∪ featured; пусто → последний просмотренный,
  // иначе самый старый доступный. Пишет только callable setMyFeaturedCourses.
  featuredCourseIds?: string[];           // добавленные студентом
  unfeaturedCourseIds?: string[];         // убранные из дефолта
  featuredCoursesUpdatedAt?: Timestamp;
  featuredCoursesUpdatedBy?: string;

  // Студенческий поток (для grouping в админке)
  studentStream?: string | 'none';
  studentStreamUpdatedAt?: Timestamp;
  studentStreamUpdatedBy?: string;

  // Уведомления / preferences
  prefs?: {
    emailBookingConfirmations?: boolean;
  };
  prefsUpdatedAt?: Timestamp;

  // Дефолты режима конспекта (секция «Режим конспекта» в профиле).
  // Per-lecture настройки в шестерёнке оверлея приоритетнее.
  studyDefaults?: {
    questionsVisibility?: 'group' | 'lecturers';            // «мои вопросы видят», дефолт 'group'
    noteVisibility?: 'private' | 'group' | 'lecturers';     // «мой конспект видят», дефолт 'private'
  };

  // Метаданные
  createdAt: Timestamp;
  lastLoginAt?: Timestamp;
}
```

**Display-роли** (вычисляются, не хранятся):
- `userRole === null` + эффективный доступ (личный `courseAccess` ∪ группы, где пользователь состоит) ограничен только курсами через системные группы (`groups.isSystem === true`, напр. `everyone`) или отсутствует вовсе → **guest**
- `userRole === null` + есть хотя бы один платный доступ — личный `courseAccess[*] === true` или через несистемную группу (поток) → **student**
- `userRole === 'admin'` → **admin** (редактирование контента; courseAccess/группы могут быть — админ курса может быть студентом другого курса)
- `userRole === 'super-admin'` → **super-admin** (полный доступ; всегда co-admin)
- `coAdmin === true` → дополнительный бейдж «Со-админ» поверх любой роли (доступ к `/superadmin/pages*`)

`src/lib/roleHelpers.ts:computeDisplayRole` считает только личный `courseAccess` и не видит группы — годится там, где группы недоступны/не нужны. Для полного эффективного доступа (личный ∪ группы), в т.ч. в админке, используйте [`src/lib/effectiveAccess.ts`](../../src/lib/effectiveAccess.ts): `computeEffectiveAccess`/`computeEffectiveAccessWithIndex`.

**Кто читает и меняет чужие профили:**
- Коллекция закрыта для админа курса — своих студентов он получает через callable
  `getCourseStudents({ courseId })` ([`functions/src/courseStudents.ts`](../../functions/src/courseStudents.ts)),
  которая отдаёт только `uid / displayName / email / photoURL / lastLoginAt /
  pendingRegistration / disabled` (ни `phone`, ни `geminiApiKey`, ни `prefs`).
- `courseAccess`, `disabled` и состав потоков правят super-admin **и со-админ**
  (`updateCourseAccess`, `toggleUserDisabled`, группы).
- Роли и админские права — только super-admin (`setUserRole`, `makeUserAdmin`,
  `removeAdmin`, `setAdminEditableCourses`, `makeUserCoAdmin`, `removeCoAdmin`,
  `seedAdmin`). Отключить владельца нельзя никому.

**Пример документа (студент с booking):**
```json
{
  "uid": "abc123def456",
  "email": "student@example.com",
  "displayName": "Иван Петров",
  "photoURL": "https://lh3.googleusercontent.com/...",
  "courseAccess": {
    "clinical": true,
    "general": false,
    "development": true
  },
  "phone": "+995555000000",
  "altegClientIds": [181300000],
  "createdAt": "2026-04-15T10:00:00Z",
  "lastLoginAt": "2026-04-28T15:30:00Z"
}
```

**Правила доступа:** read — владелец, супер-админ и со-админ (он ведёт
пользователей и потоки). Админ курса (внешний автор с claim `editableCourses`)
чужие профили **не читает**: список своих студентов он получает callable-функцией
`getCourseStudents` (uid, имя, почта, аватар, `lastLoginAt`, `pendingRegistration`,
`disabled`, у индивидуальных студентов — `featured` — и ничего больше). Update — владелец и супер-админ; delete — супер-админ.

### `users/{userId}/private/settings`

Приватные настройки пользователя. Сюда переехал BYOK-ключ Gemini из корневого
документа — его не должен видеть никто, включая супер-админа.

```typescript
interface UserPrivateSettings {
  geminiApiKey?: string;                  // Пользовательский Gemini API key (BYOK)
}
```

**Правила доступа:** read/write — **только владелец** (`isOwner(userId)`).
Супер-админ и со-админ доступа не имеют.

Legacy-хвост в корневом `users/{uid}.geminiApiKey` мигрирует лениво при входе
(`src/stores/useAuthStore.ts`); остаток добирается разово скриптом
`scripts/migrateGeminiKeysToPrivate.ts`.

### `users/{userId}/courseProgress/{courseId}`

Прогресс просмотра курса (multi-device sync поверх localStorage): `watchedLessonIds[]`, `videoStats`, resume point видео, last-lesson. Источник истины по типам — `src/lib/courseProgress/types.ts`.

- `watchedLessonIds[]` — занятия, у которых просмотрена **главная лекция** (первое видео секций «Видео-лекция»/«Видео»). До 2026-09-30 сюда попадало занятие, у которого любое видео дошло до 80% по позиции ползунка, — такие старые отметки считаются просмотром главной лекции.
- `videoStats.{lessonId}.{videoKey}` — статистика каждого основного видео (доп. видео из «Дополнительные видео» не учитываются). `videoKey` — id YouTube, для прочих ссылок `url-<хэш>` (`src/features/periods/utils/lessonVideos.ts`). Поля: `spans: number[]` — реально проигранные отрезки в секундах плоским массивом `[s0, e0, s1, e1, …]`, слитые (Firestore не хранит массивы массивов); `duration` — длительность, сек; `watched: true` — проиграно ≥ 60% длительности **по минутам** (перемотка к концу не засчитывается, пересмотр одного куска не накручивает), после этого отрезки больше не пишутся; `openedExternally: true` — студент ушёл смотреть видео вне сайта: наши ссылки на YouTube/источник или «Смотреть на YouTube»/название ролика внутри плеера **до запуска** видео (косвенный признак: фокус в iframe, видео не запускалось, страница скрылась). Клик по YouTube посреди просмотра видео не останавливает и неотличим от прослушивания в фоне — не засчитывается. Запись — `src/lib/courseVideoStats.ts` (localStorage по uid + облако, merge по видео).

**Правила доступа:** владелец — read/write; лекторы курса (`canEditCourse(courseId)`) — read по своему курсу (статистика просмотров группы на `/admin/questions`). Осознанный выбор scope (ревью 2026-07-12): грант курс-широкий — лектор может прочитать прогресс любого студента по своему курсу, не только участников своих групп; group-scope в rules невыразим без отдельной связки лектор↔группа в данных.

### `users/{userId}/achievements/{badgeId}`

Полученные наклейки «Достижений» — «храповик»: один документ на наклейку, единственное поле `earnedAt: Timestamp`. Каталог наклеек и подсчёт — `src/features/achievements/` (`catalog.ts`, `compute.ts`); считает браузер из уже читаемых данных (прогресс, `testResults`, `notes`, `lectureQuestions`) и дописывает сюда новые наклейки (`achievementsCloud.ts`). При первой записи `earnedAt` — дата события, если она известна (первый пройденный тест, ночная попытка и т. п.), иначе серверное время. Однажды записанная наклейка показывается полученной, даже если данные потом изменились (курс дополнился занятиями, тест удалили, доступ к курсу пропал). «Не туда» пишется со страницы 404.

**Правила доступа:** читает только владелец; создаёт только владелец, `badgeId` — `^[a-z0-9-]{1,40}$`, единственное поле `earnedAt` и оно не позже `request.time`; `update`/`delete` запрещены всем. Подделать себе наклейку через DevTools можно — осознанный компромисс (наклейки не дают рейтингов и доступа), см. `docs/design/макет-редизайна/решения-и-вопросы.md`.

### `groups/{groupId}`

Группы пользователей — потоки, выпускные группы, тематические подборки. Используются для:
- `featuredCourseIds[]` — какие курсы подсвечивать на `/home` для участников группы (без лимита; студент может убрать их у себя; у системной «Все» не используется).
- Email-рассылок об объявлениях (через Cloud Function).

```typescript
interface Group {
  id: string;
  name: string;
  description?: string;
  members?: string[];               // uids пользователей-участников
  featuredCourseIds?: string[];     // поднимаются на /home для members (кроме «Все»)
  emailListId?: string;             // Связка с email-рассылочной системой (legacy)
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

**Special-case группа `everyone`** — все пользователи неявно её члены, используется для глобальных featured courses на /home.

**Кто управляет:** super-admin и со-админ (`createGroup`, `updateGroup`,
`setGroupMembers`, `addGroupMembersByEmail`, `deleteGroup`); `featuredCourseIds`
дополнительно — админ из `announcementAdminIds` группы.

**Правила доступа:** read — админы, участники группы и админы из
`announcementAdminIds`; create/update/delete — супер-админ и со-админ (клиент
ходит через Cloud Functions, rules согласованы с правами со-админа).

См. [docs/guides/multi-course.md](../guides/multi-course.md).

### `zoomAttendanceGroups/{groupId}`

Серверные настройки Zoom-посещаемости: `accountKey: string | null`,
`minPercent: number` (1–100), `updatedAtMs`, `lastPolledAtMs`.
Credentials хранятся отдельно в Secret Manager, а не в Firestore.

- `sessions/{eventId}` — `accountKey`, `meetingId`, `eventStartMs`, `eventEndMs`,
  `status: pending | ready | error`, безопасное `message`, `syncedAtMs`,
  `lastAttemptMs`, `retryAfterMs`, `activeSnapshot`, `leaseId`, `leaseUntilMs`.
- `sessions/{eventId}/snapshots/{snapshotId}` — `createdAtMs`, `meetingUuids`,
  `rowCount`; подколлекция `participants/{key}` содержит имя, email (или null),
  `aliasKey` (или null) и интервалы `{startMs, endMs}` в пределах занятия.
  `key`/`aliasKey` — SHA-256 с областью аккаунта; гостевые ключи также включают
  UUID сессии/подключение. Snapshot становится активным после полной записи.
- `sessions/{eventId}/overrides/{key}` — ручная привязка конкретного участника:
  `studentId: string | null`, `updatedAtMs`, `updatedBy`.
- `aliases/{hash}` — такой же контракт сохранённой привязки стабильного
  Zoom-профиля/email либо явно подтверждённого админом имени. Область — конкретная
  группа и аккаунт. Для имени hash = SHA-256(`${accountKey}:name:${normalizedName}`),
  где нормализация — NFC, trim, схлопывание пробелов, lowercase. Ключи исходных
  строк/snapshots не меняются; name alias вычисляется при чтении. Общие и
  неоднозначные в отчёте имена не используются, сильные совпадения имеют приоритет.

- `register/settings` — закрытая ведомость владельца. В группе-источнике
  хранятся `sourceGroupId`, `linkedGroupId`, `accountKey`, `title`, `startAtMs`,
  `students` с локальными ID, `aliases`, исключения `exceptions` по занятию,
  `excluded`, `revision`, необязательный `spreadsheetId`. В связанной группе
  хранится только указатель `sourceGroupId`. Доступ к ведомости не даёт прав
  на изменение состава групп. Группа без собственного импорта не получает
  верхнеуровневый документ настроек при создании указателя.
- `register/settings/lessons/{eventId}` — время, тип, источник встречи,
  статус и интервалы по подписям без email. `linkedArchive` отмечает
  историческую встречу из календаря связанной группы. Публикация вместе со snapshot.

Всё дерево `zoomAttendanceGroups` рекурсивно **server-only**, без прямого
чтения/записи клиентом, включая super-admin. Callable проверяет назначенного
админа группы; студент получает только свой агрегат при текущем членстве.
Группа `everyone`/системные группы не подключаются. Старые snapshots не
удаляются автоматически. Подробнее: [Zoom-посещаемость](../guides/zoom-attendance.md).

### `accessRequests/{requestId}` (AC-2)

Заявка на доступ к курсу, отправленная зарегистрированным гостем с `/home`
(`src/pages/home/AccessRequestModal.tsx`). Раньше такая заявка уходила только
в Telegram и в админке не существовала; теперь Telegram — канал уведомления,
а хранилище — эта коллекция. Id документа auto-id.

```typescript
interface AccessRequestDoc {
  uid: string;                 // автор заявки (= request.auth.uid)
  email: string | null;        // почта на момент заявки
  displayName: string | null;
  courseId: string | null;     // выбранный курс или null — «не знаю / несколько»
  message: string;             // до 1000 символов, может быть пустым
  status: 'new' | 'approved' | 'declined';
  createdAt: Timestamp;        // serverTimestamp (rules требуют request.time)
  resolvedAt?: Timestamp;      // проставляются при закрытии заявки
  resolvedBy?: string;         // uid того, кто закрыл
}
```

**Кто пишет:** автор заявки — только `create` и только про себя
(`uid == request.auth.uid`, `status == 'new'`, строгий `hasOnly` по семи ключам,
`courseId` — slug `[A-Za-z0-9_-]` до 80 символов или null). Закрывают заявку
супер-админ, со-админ и администратор курса из `courseId`; менять им разрешено
только `status`, `resolvedAt`, `resolvedBy` — текст, автор и курс заявки
неизменны. `delete` — только супер-админ.

**Кто читает:** автор — свои заявки; супер-админ и со-админ — все; админ курса
— только заявки своего курса. Как и с `feature_events`, из семантики
list-запросов следует: запрос админа курса обязан содержать
`where('courseId', '==', ...)`, иначе отклоняется целиком, а заявки без курса
видят только супер-админ и со-админ.

**Индексов нет намеренно.** Деплой `firestore.indexes.json` в проекте сломан
(MR-5), поэтому запросы обходятся без composite-индексов: только equality по
`status`, `courseId`, `uid` и никакого `orderBy` — порядок задаёт клиент
(`sortAccessRequests` в `src/types/accessRequests.ts`). Хуки —
`src/hooks/useAccessRequests.ts`, панель в админке —
`src/components/accessRequests/AccessRequestsPanel.tsx`.

### `aiUsageDaily/{uid}_{day}`

Best-effort трекинг BYOK-усилий (запросов и токенов) пользователя за сутки — для отображения квоты в Profile (Wave 6, см. CODE_REVIEW). Не критичный — ошибки записи silently игнорируются в `api/assistant.ts`.

```typescript
interface AiUsageDaily {
  uid: string;                      // user uid
  day: string;                      // ISO date YYYY-MM-DD (UTC)
  requests: number;                 // Количество запросов за день
  tokensUsed: number;               // Сумма tokensUsed из ответов AI
  updatedAt: Timestamp;
}
```

ID документа: `{uid}_{day}` (например `abc123_2026-04-28`).

Rules: read — только владелец, причём и для **несуществующего** документа (клиент
подписывается на текущий день до первого AI-запроса): владение проверяется по
префиксу id (`docId.split('_')[0] == request.auth.uid`), `resource.data.uid` — только
если документ есть. Без guard'а на `resource == null` правило падало с «Null value
error», а в эмуляторе это рвало Listen-канал целиком (audit-backlog NT-1). Write — только Admin SDK.

---

## Образовательный контент

### `periods/{periodId}`

Курс **психологии развития** — 14 возрастных периодов + intro.

```typescript
interface Period {
  // Идентификация
  id: string;                     // ID периода (prenatal, 0-1, 1-3, ..., intro)
  title: string;                  // Заголовок (напр., "0-1 год: Младенчество")
  subtitle: string;               // Подзаголовок

  // Статус
  published: boolean;             // Опубликован ли период
  order: number;                  // Порядок отображения (для drag-and-drop)

  // Визуальное оформление
  accent: string;                 // Основной цвет (hex, напр., "#3b82f6")
  accent100: string;              // Светлый оттенок (hex)

  // Заглушка (если контент не готов)
  placeholderEnabled?: boolean;   // Показывать ли заглушку вместо контента
  placeholderText?: string;       // Кастомный текст заглушки

  // Структурированный контент
  sections: {
    video_section?: VideoSection;
    concepts?: Concept[];
    authors?: Author[];
    core_literature?: Literature[];
    extra_literature?: Literature[];
  };
}

interface VideoSection {
  videos: Video[];
}

interface Video {
  id: string;                     // Уникальный ID видео
  title: string;                  // Название видео
  description?: string;           // Описание
  youtube_url: string;            // URL YouTube видео
  audio_url?: string;             // URL аудио версии (Storage)
}

interface Concept {
  id: string;
  term: string;                   // Термин
  definition: string;             // Определение
}

interface Author {
  id: string;
  name: string;                   // Имя автора
  contribution: string;           // Вклад в психологию развития
  image_url?: string;             // URL портрета (Storage)
}

interface Literature {
  id: string;
  title: string;                  // Название книги/статьи
  author: string;                 // Автор
  year?: number;                  // Год публикации
  type?: 'book' | 'article';     // Тип литературы
}
```

**Примечание:** Коллекции `clinical-topics` и `general-topics` используют **идентичную структуру**.

---

### `clinical-topics/{topicId}`

Курс **клинической психологии** — 12 тем + intro.

**Структура:** идентична `periods` (см. выше).

**Примеры ID:** `intro`, `1`, `2`, ..., `12`

---

### `general-topics/{topicId}`

Курс **общей психологии** — 12 тем.

**Структура:** идентична `periods` (см. выше).

**Примеры ID:** `1`, `2`, ..., `12`

---

### `courseNavIndex/{courseId}` (LS-3)

Лёгкий nav-индекс курса: только id/title/order **опубликованных** занятий — для списков навигации (шторка «Список занятий» на `/home`) без чтения полной коллекции уроков. Read public, write `canEditCourse(courseId)`.

```typescript
interface CourseNavIndexDoc {
  v: number;                     // версия схемы, сейчас 1
  updatedAt: string;             // ISO timestamp последней пересборки
  items: Array<{
    id: string;                  // канонический lesson id (period)
    title: string;               // label || title урока
    order?: number;
  }>;
  courseOpen?: boolean;          // isCourseOpen: все published-уроки с публичными видео
}
```

**Кто пишет:** админ-хуки после мутаций контента — `useContentSaver` (save/delete), `useReorderLessons` — через `rebuildCourseNavIndex` (`src/lib/courseNavIndex.ts`). Разовый бэкфилл: `npx tsx scripts/backfillCourseNavIndex.ts`.

**Кто читает:** `useCourseNavItems` (SWR-кэш в localStorage, ключ `nav-index:{courseId}`) и `useCoursesOpenness` (готовый флаг `courseOpen` вместо чтения всех занятий всех курсов на /home); при отсутствии/невалидности дока — fallback на полную коллекцию уроков.

---

### `pages/home`

Контент главной страницы (hero-секция, CTA, описание курсов).

```typescript
interface HomePage {
  hero: {
    title: string;                // Заголовок
    subtitle: string;             // Подзаголовок
    cta_text: string;             // Текст кнопки
    cta_link: string;             // Ссылка кнопки
  };

  courses: {
    development: CourseDescription;
    clinical: CourseDescription;
    general: CourseDescription;
  };
}

interface CourseDescription {
  title: string;
  description: string;
  cta_text: string;
  cta_link: string;
}
```

### `pages/about`

Контент страницы `/about` (7 вкладок + список партнёров). Read public, write `isAdmin` или `isCoAdmin`. Редактируется через `/superadmin/pages/about`.

```typescript
interface AboutPageDocument {
  version: number;                 // схема, сейчас 1
  lastModified?: string;           // ISO timestamp последней правки через UI
  tabs: AboutTab[];                // 7 фиксированных вкладок
  partners: Partner[];             // партнёры, отображаются на вкладке kind: 'partners'
}

// AboutTab — дискриминированный union по полю kind:
//   - text: { intro?, sections: [{ heading?, paragraphs[] }] }
//   - placeholder: { intro, note? }
//   - offline: { intro, paragraphs[], bookingPath, bookingLabel, instagramUrl, instagramLabel }
//   - partners: { intro }
//   - projects: { intro, sections? }; карточки программ — из STATIC_PROJECTS + projectPages
// Полные типы: src/pages/about/aboutContent.ts

interface Partner {
  id: string;                      // стабильный slug, например 'existedu'
  name: string;
  url: string;
  description: string[];
}
```

При отсутствии документа клиент показывает fallback-константы из `aboutContent.ts` + `partnersContent.ts`.

### `courses/{courseId}` — поле `guestHome` (гостевая главная)

`guestHome: boolean` — показывать курс гостю на `/home`. Открытые курсы (`courseNavIndex/{id}.courseOpen`) попадают в группу «Открытый доступ», остальные — в «Программу переподготовки». Меняет супер-админ в редакторе (`/admin/content` → «Главная для гостей», `src/components/GuestHomeCoursesModal.tsx`). Короткие названия, описания и обложки карточек пока в коде: `src/pages/home/guestLandingData.ts`.

**Правила доступа:** `create`/`update` курса без изменения `guestHome` — как раньше (`canEditCourse`); создать курс с `guestHome` или изменить его может только супер-админ — админ курса не выводит свой курс на главную сам.

### `courses/{courseId}` — поле `intro` («О курсе»)

Контент страницы «О курсе» (`/{courseId}/intro` для core-курсов, `/course/{courseId}/intro` для динамических). Read public, write `canEditCourse(courseId)`. Редактируется через `/admin/content/course-intro/{courseId}`. Рендер — `CourseAboutSection`, markdown через `renderMiniMarkdown` (абзацы, **жирный**, *курсив*, ссылки, списки `- `, заголовки `##`/`###`).

```typescript
interface CourseIntro {
  idea?: string;                   // markdown, блок «Идея курса»
  program?: string;                // markdown, блок «Программа»
  authors?: CourseIntroAuthor[];   // карточки ведущих/авторов
  authorsTitle?: string;           // заголовок секции авторов, по умолчанию «Авторы»
  facts?: { label: string; value: string }[];  // карточки ключевых фактов (сроки, формат, стоимость)
  cta?: { label: string; url: string; note?: string };  // кнопка записи (шапка + низ секции)
  updatedAt?: number;              // Date.now() при сохранении
  updatedBy?: string;              // uid редактора
}

interface CourseIntroAuthor {
  id: string;                      // обязателен, иначе автор отбрасывается при нормализации
  name: string;                    // обязателен
  role?: string;
  bio?: string;                    // markdown
  photoUrl?: string;               // Storage: courses/{courseId}/authors/{authorId}.{ext}
  links?: { label: string; url: string }[];
}
```

Порядок блоков на странице: факты → идея → программа → авторы → CTA. Полные типы: `src/types/courseIntro.ts`, нормализация — `normalizeCourseIntro` в `src/hooks/useCourseIntro.ts`.

### `projectPages/{slug}`

Страницы проектов академии (`/projects/{slug}`). Read public, write **`isSuperAdmin`** (волна 4). Создаются и редактируются через `/superadmin/pages/projects/:slug`.

```typescript
interface ProjectPageDocument {
  version: number;                 // схема, сейчас 1
  lastModified?: string;
  title: string;
  subtitle?: string;
  intro: string;
  paragraphs?: string[];
  images?: { src: string; alt: string; caption?: string }[];
  cta?: { label: string; to?: string; href?: string };  // взаимоисключающие to/href
}
```

Slug — строка `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`, сразу становится URL `/projects/{slug}` и ID документа. Авто-генерируется из названия через `generateLessonId`.

Fallback-словарь `src/pages/projects/projectFallbacks.ts` содержит хардкод-данные для slug-ов, которые ещё не мигрированы (на момент wave 4 — `dom-academy-overview`).

---

## Заметки и темы

### `notes/{noteId}`

Личные заметки пользователей: ручные, лекционные конспекты (режим конспекта) и timeline-заметки. Источник истины по типам — `src/types/notes.ts`, запись — `src/hooks/useNotes.ts`.

```typescript
interface Note {
  id: string;                     // Уникальный ID заметки
  userId: string;                 // ID владельца (users/{userId})
  title: string;
  content: string;                // Плоский текст (для lecture — без таймкодов)

  ageRange: AgeRange | null;      // Legacy-период курса development (или null)
  periodId: string | null;        // ID занятия
  periodKey: string | null;       // "courseId::periodId" — ключ группировки
  periodTitle: string | null;
  courseId: string | null;

  noteScope: 'manual' | 'lecture' | 'timeline';

  // Только для noteScope='lecture' (режим конспекта):
  lectureVideoId: string | null;  // YouTube id или URL видео
  lectureKey: string | null;      // "courseId::periodId::videoId"
  lectureSegments: LectureNoteSegment[] | null;
  //   { id: string; startMs: number | null; text: string }
  //   startMs — момент видео; в content таймкоды не попадают

  // Живой открытый конспект (этап C редизайна, только noteScope='lecture').
  // Отсутствие поля = 'private'. Пишутся каждым сейвом (upsertLectureNote
  // options.share) из настройки «мой конспект видят» в шестерёнке оверлея.
  visibility?: 'private' | 'group' | 'lecturers';
  groupId?: string | null;        // Снапшот целевой группы при visibility='group'
  authorName?: string | null;     // Снапшот displayName для чата

  topicId: string | null;         // ID темы для размышления (topics/{topicId})
  topicTitle: string | null;

  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

**ID документа:** ручные заметки — auto-id (`addDoc`); лекционный конспект — детерминированный `lecture__{uid}__{encodeURIComponent(lectureKey)}` (один документ на пользователя+лекцию, upsert через `setDoc merge`).

**Заголовок lecture-заметки:** при создании `title` получает название видео.
Владелец может изменить его в разделе «Заметки»; автосохранение конспекта
обновляет текст и сегменты без записи `title`. Связь с лекцией определяется
`lectureKey` и ID документа, поэтому переименование не меняет привязку.

**Правила доступа** (этап C, 2026-08-25):
- Владелец — полный доступ к своим заметкам.
- Чужие заметки читаются ТОЛЬКО при `noteScope='lecture'` с явной видимостью: `visibility='group'` — участники группы `groupId` (per-doc `get()` членства, как в `lectureQuestions`); `'group'|'lecturers'` — лекторы курса (`canEditCourse`).
- manual/timeline и приватные конспекты не читает через клиент никто, кроме владельца — широкий `|| isAdmin()` из notes read сознательно убран этапом C (Admin SDK правила не ограничивают).
- List-запросы чата фиксируют `noteScope`+`visibility`+`groupId` equality-фильтрами — иначе правило непровабельно (см. rules-тесты).

---

### `lectureQuestions/{questionId}`

Вопросы студентов к семинару по занятиям курса. Задаются из режима конспекта (с таймкодом момента видео) или со страницы занятия. Клиентские запросы — только equality-фильтры (composite-индексы не нужны).

```typescript
interface LectureQuestion {
  authorUid: string;
  authorName: string | null;
  courseId: string;
  periodId: string;
  periodTitle: string | null;
  lectureTitle: string | null;
  videoId: string | null;         // YouTube id, если задан из оверлея
  startMs: number | null;         // Момент лекции
  text: string;                   // ≤ 2000 символов (правила)
  visibility: 'group' | 'lecturers';
  groupId: string | null;         // Обязателен при visibility='group'
  sourceSegmentId: string | null; // Id абзаца конспекта, если вопрос создан кнопкой «?»
  createdAt: Timestamp;
}
```

**Правила доступа:**
- read: автор; лекторы курса (`canEditCourse(courseId)` по custom claim `editableCourses`); участники группы `groupId` при `visibility='group'`
- create: только от своего имени; для `visibility='group'` — только участник группы
- update: запрещён всем; delete: автор или лектор курса

Вопрос — **снапшот**: созданный кнопкой «?» вопрос хранит текст абзаца на момент отправки, правка абзаца его не обновляет; снятие «?» удаляет вопрос.

UI: кнопка «?» у абзаца конспекта в оверлее, секция «Вопросы к семинару» на странице занятия, лекторский экран `/admin/questions`.

### `sharedLectureNotes/{shareId}` — ЛЕГАСИ

**Контур «Поделиться конспектом» выпилен этапом C (2026-08-25)** в пользу живых открытых конспектов (`notes.visibility`). Коллекция не пополняется; старые записи видны только на лекторском `/admin/questions` (просмотр и удаление). Follow-up на полный выпил — в audit-backlog.

Расшаренные фрагменты конспекта — **снапшот** выбранных сегментов на момент отправки (правки задним числом не протекают). Модель доступа идентична `lectureQuestions`.

```typescript
interface SharedLectureNote {
  authorUid: string;
  authorName: string | null;
  courseId: string;
  periodId: string;
  periodTitle: string | null;
  lectureTitle: string | null;
  videoId: string | null;
  segments: LectureNoteSegment[]; // 1..100 (правила)
  visibility: 'group' | 'lecturers';
  groupId: string | null;
  createdAt: Timestamp;
}
```

---

### `topics/{topicId}`

Темы для размышлений (редактируются админами).

```typescript
interface Topic {
  id: string;                     // Уникальный ID темы
  text: string;                   // Текст темы
  order: number;                  // Порядок отображения
}
```

**Правила доступа:**
- Чтение: все авторизованные пользователи
- Редактирование: только админы

**Пример документа:**
```json
{
  "id": "topic_1",
  "text": "Какое событие в этом возрасте повлияло на вас больше всего?",
  "order": 1
}
```

---

## Система тестирования

### `tests/{testId}`

Метаданные теста — **без вопросов**. Вопросы вынесены в subdoc
`tests/{testId}/content/questions` (август 2026), чтобы списки тестов
(/tests, /tests-lesson, «О курсе», админка) не тянули тяжёлые массивы вопросов
(~4 МБ на выборку до разделения).

Актуальные типы: `src/types/tests.ts` (`TestSummary` — метаданные,
`Test = TestSummary + questions`). Доступ к данным: `src/lib/tests.ts`.

**Кто пишет:** админ курса теста — редактор в `/admin/content` (`TestEditorForm` →
`src/lib/tests.ts`). Rules гейтят запись по полю `course`: `create` —
`canEditCourse(request.resource.data.course)`, `update` — права **на старый и на
новый** курс (перенос теста между курсами требует обоих), `delete` —
`canEditCourse(resource.data.course)`. Документ без строкового `course`
(легаси) пишет только super-admin. Курсы берутся из claim `editableCourses` —
тот же список, которым UI ограничивает селектор курса (`useEditableCourses`).

**Кто читает:** публично (`read: if true`) — тесты видны гостям на /tests и
/tests-lesson.

```typescript
interface TestSummary {              // документ tests/{testId}
  id: string;
  title: string;
  course: CourseType;                // 'development' | 'clinical' | 'general' | id динамического курса
  rubric: TestRubric;                // 'full-course' | AgeRange | id темы ('general-3', 'intro', ...)
  prerequisiteTestId?: string;       // тест-предшественник (цепочки уровней)
  questionCount: number;             // хранится в документе, поддерживается при записи вопросов
  status: 'draft' | 'published' | 'unpublished';
  requiredPercentage?: number;       // порог прохождения (default 70)
  defaultRevealPolicy?: RevealPolicy;
  appearance?: TestAppearance;       // оформление (иконки, градиенты, тема)
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy: string;
}
```

### `tests/{testId}/content/questions`

Единственный документ подколлекции — массив вопросов теста.

```typescript
{
  questions: TestQuestion[];         // см. src/types/tests.ts (answers[], correctAnswerId,
                                     // revealPolicy, explanation, imageUrl, ...)
}
```

**Кто пишет:** админ курса **родительского** теста — в subdoc своего поля курса
нет, поэтому rules читают `tests/{testId}.course` через `get()`. Родитель на
момент записи всегда существует: клиент создаёт тест и только потом пишет
вопросы, а при удалении сначала убирает вопросы и лишь затем сам тест
(`src/lib/tests.ts`). Если родителя нет — писать может только super-admin.

**Кто читает:** публично (`read: if true`).

Как читается:

- Списки — `getPublishedTests()` / `getAllTests()` → только `TestSummary`.
- Прохождение/редактор — `getTestById()` → метаданные + subdoc параллельно.
- Поиск по контенту — `getPublishedTestsWithQuestions()` (дорогая, только для search drawers).
- **Fallback:** документы старого формата с embedded `questions` в родителе
  читаются без subdoc (обратная совместимость на время миграции;
  скрипт: `scripts/migrate-tests-split-content.cjs`).

**См. подробности:** [docs/guides/testing-system.md](../guides/testing-system.md)

---

### `testQuestionFeedback/{feedbackId}`

Закрытый архив отзывов к отдельным вопросам. Один документ на отправку, ID генерирует Firestore. Схема записи:

- `courseId`, `testId`, `testTitle` и `questionIndex` (от нуля) указывают на опубликованный тест.
- `question` хранит исходный снимок объекта вопроса целиком, включая ID, ключ и пояснение при наличии. Правила сверяют его с `content/questions` или со встроенным массивом в старом тесте.
- `answerOrder` перечисляет индексы исходных вариантов в порядке показа. `selectedIndex` указывает на выбранный вариант в исходном массиве или равен `null`, если студент ещё не ответил.
- `text` содержит от 1 до 2000 символов, `createdAt` задаёт сервер, `reviewed` изначально равен `false`. Данные учётной записи не записываются.

Создание доступно вошедшему пользователю. Чтение и изменение только `reviewed` разрешены через `canEditCourse(courseId)`. Клиент запрашивает записи по равенству `courseId`. Удаление запрещено. Архив не зависит от `testResults`.

### `testResults/{resultId}`

Результаты прохождения тестов.

```typescript
interface TestResult {
  id: string;                     // Уникальный ID результата
  userId: string;                 // ID пользователя
  testId: string;                 // ID теста

  score: number;                  // Количество правильных ответов
  totalQuestions: number;         // Общее количество вопросов
  passed: boolean;                // Пройден ли тест (score === totalQuestions)

  answers: Answer[];              // Подробности ответов

  // Метаданные
  completedAt: Timestamp;
}

interface Answer {
  questionId: string;
  selectedAnswerIndex: number;
  isCorrect: boolean;
}
```

**Правила доступа:**
- Пользователь видит только свои результаты

**Пример документа:**
```json
{
  "id": "result_abc123",
  "userId": "user_xyz789",
  "testId": "test_erikson_stages",
  "score": 8,
  "totalQuestions": 10,
  "passed": false,
  "answers": [
    {
      "questionId": "q1",
      "selectedAnswerIndex": 1,
      "isCorrect": true
    }
  ],
  "completedAt": "2026-01-08T16:45:00Z"
}
```

---

## Таймлайн жизни

### `timelines/{userId}`

Интерактивный таймлайн жизни пользователя с событиями и ветвями.

```typescript
interface Timeline {
  userId: string;                 // ID владельца (совпадает с document ID)
  activeCanvasId: string;         // Какой холст сейчас открыт у пользователя
  canvases: TimelineCanvas[];     // Все холсты пользователя
  updatedAt: Timestamp;
}

interface TimelineCanvas {
  id: string;
  name: string;
  createdAt: string;              // ISO string
  data: TimelineData;
}

interface TimelineData {
  currentAge: number;
  ageMax: number;
  nodes: TimelineNode[];
  edges: TimelineEdge[];
  birthDetails?: {
    date?: string;
    place?: string;
    notes?: string;
  };
  selectedPeriodization?: string | null;
}

interface TimelineNode {
  id: string;
  age: number;
  x?: number;                     // X-координата узла
  parentX?: number;               // X-координата линии-родителя
  label: string;
  notes?: string;
  sphere?: 'education' | 'career' | 'family' | 'health' | 'friends' | 'place' | 'finance' | 'hobby' | 'other';
  isDecision: boolean;
  iconId?: string;
}

interface TimelineEdge {
  id: string;
  x: number;                      // X-координата ветки
  startAge: number;
  endAge: number;
  color: string;
  nodeId: string;                 // Событие, от которого идёт ветка
  label?: string;                 // Название ветки (2026-07); нет — в UI показывается название origin-события
}
```

**Правила доступа:**
- Пользователь видит только свой таймлайн (`request.auth.uid == userId`)

**Пример документа:**
```json
{
  "userId": "user_xyz789",
  "activeCanvasId": "canvas_main",
  "canvases": [
    {
      "id": "canvas_main",
      "name": "Таймлайн 1",
      "createdAt": "2026-03-12T12:00:00.000Z",
      "data": {
        "currentAge": 25,
        "ageMax": 100,
        "nodes": [
          {
            "id": "node_1",
            "age": 18,
            "x": 2000,
            "label": "Поступление в университет",
            "notes": "Переезд в другой город",
            "sphere": "education",
            "isDecision": true,
            "iconId": "graduation-cap"
          }
        ],
        "edges": [],
        "birthDetails": {
          "place": "Санкт-Петербург"
        },
        "selectedPeriodization": "erikson"
      }
    }
  ],
  "updatedAt": "2026-01-08T14:30:00Z"
}
```

**См. подробности:** [docs/guides/timeline.md](../guides/timeline.md)

---

## Таблица по расстройствам

### `disorderTables/{userId}_{courseId}`

Корневой документ таблицы студента. Один документ на пару пользователь + курс.

| Поле | Тип | Описание |
|------|-----|----------|
| `userId` | `string` | UID пользователя |
| `courseId` | `string` | ID курса из `DISORDER_TABLE_COURSE_IDS`: `clinical`, `osnovy-patopsihologii-2y-potok` |
| `updatedAt` | `Timestamp` | Время последнего изменения |

**ID документа:** `{userId}_{courseId}` (например, `abc123_clinical`)

### `disorderTables/{docId}/entries/{entryId}`

Записи в ячейках таблицы (пересечение функция × расстройство).

| Поле | Тип | Описание |
|------|-----|----------|
| `rowIds` | `string[]` | Выбранные строки — ровно 1 элемент (функция: perception, attention, memory, thinking, consciousness, work-capacity, emotional-personality, behavior) |
| `columnIds` | `string[]` | Выбранные столбцы — 1+ элементов (расстройства: schizophrenic-spectrum, epilepsy, alcoholism, dementia, frontal-syndrome, depression-bipolar, anxiety, personality-disorders) |
| `text` | `string` | Текст наблюдения (3–4000 символов) |
| `track` | `string \| null` | Цветовая метка: `patopsychology`, `psychiatry` или `null` |
| `createdAt` | `Timestamp` | Время создания |
| `updatedAt` | `Timestamp` | Время последнего изменения |

**Правила доступа:** владелец читает и пишет свои документы (docId начинается с его UID). Чужую таблицу (корень, `entries`, `comments`) читает только преподаватель её курса — со-админ или админ курса (`canEditCourse` по хвосту docId после последнего `_`); `comments` пишет тоже только он. Админ другого курса чужие таблицы не видит (сужено 2026-09-23, раньше — любой `isAdmin()`).

**Batch-лимит:** При bulk-создании записи разбиваются на группы по 450 (лимит Firestore — 500 операций на batch).

**См. подробности:** [docs/guides/disorder-table.md](../guides/disorder-table.md)

---

## Книги (RAG)

### `books/{bookId}`

Метаданные загруженных книг для RAG-поиска.

```typescript
interface Book {
  id: string;                     // Уникальный ID книги
  title: string;                  // Название книги
  author: string;                 // Автор

  // Статус обработки
  status: 'processing' | 'ready' | 'error';

  // Метаданные
  totalChunks: number;            // Количество чанков
  active: boolean;                // Активна ли книга (используется в поиске)

  // Метаданные загрузки
  uploadedAt: Timestamp;
  uploadedBy: string;             // userId загрузившего админа

  // Storage
  storagePath: string;            // Путь к PDF в Storage

  // Обработка
  processingError?: string;       // Ошибка обработки (если status === 'error')
}
```

**Пример документа:**
```json
{
  "id": "book_abc123",
  "title": "Психология развития и возрастная психология",
  "author": "Шаповаленко И.В.",
  "status": "ready",
  "totalChunks": 342,
  "active": true,
  "uploadedAt": "2025-12-20T10:00:00Z",
  "uploadedBy": "admin_uid_123",
  "storagePath": "books/book_abc123.pdf"
}
```

---

### `book_chunks/{chunkId}`

Текстовые чанки с embeddings для семантического поиска.

```typescript
interface BookChunk {
  id: string;                     // Уникальный ID чанка
  bookId: string;                 // ID книги (books/{bookId})

  text: string;                   // Текст чанка (5-15 предложений)

  // Embeddings (для векторного поиска)
  embedding: number[];            // 768-мерный вектор (text-embedding-004)

  // Метаданные страниц
  pageStart: number;              // Начальная страница
  pageEnd: number;                // Конечная страница

  // Позиция в книге
  chunkIndex: number;             // Порядковый номер чанка
}
```

**Технические детали:**
- **Размер чанка:** 5-15 предложений (1500-2500 символов)
- **Overlap:** 2 предложения между соседними чанками
- **Embedding модель:** `text-embedding-004` (Gemini)
- **Обработка:** Cloud Function `ingestBook` (Gen2)

**Пример документа:**
```json
{
  "id": "chunk_xyz789",
  "bookId": "book_abc123",
  "text": "Кризис семи лет характеризуется потерей непосредственности...",
  "embedding": [0.123, -0.456, 0.789, ...],
  "pageStart": 45,
  "pageEnd": 46,
  "chunkIndex": 23
}
```

**См. подробности:** [docs/guides/book-rag.md](../guides/book-rag.md)

---

## Видео-транскрипты

### `videoTranscripts/{youtubeVideoId}`

Метаданные импортированных транскриптов YouTube. Полный payload с таймкодами хранится в Firebase Storage и переиспользуется по `youtubeVideoId`.

```typescript
interface VideoTranscriptDoc {
  youtubeVideoId: string;                    // YouTube video id, например dQw4w9WgXcQ
  source: 'youtube' | 'manual';   // manual = стенограмма студийного качества (importManualTranscript.ts); refresh её не трогает
  status: 'pending' | 'available' | 'unavailable' | 'failed';

  language: string | null;                  // Код языка, например "ru" / "en"
  languageName: string | null;              // Человекочитаемое название, если известно
  isAutoGenerated: boolean | null;          // true для auto captions, если источник это сообщает
  availableLanguages?: string[];            // Список известных caption languages

  storagePath: string | null;               // video-transcripts/{videoId}/transcript.v1.json
  version: number;                          // Версия формата payload

  segmentCount: number;                     // Количество сегментов
  durationMs: number | null;                // Общая длительность транскрипта
  textLength: number;                       // Длина агрегированного fullText
  fullTextPreview: string | null;           // Первые ~280 символов для админских списков

  fetchedAt: Timestamp | null;              // Когда transcript был успешно скачан
  updatedAt: Timestamp;                     // Последнее обновление документа
  lastCheckedAt: Timestamp;                 // Последняя попытка проверки transcript

  errorCode: string | null;                 // Код ошибки импорта
  errorMessage: string | null;              // Текст последней ошибки
}
```

**Storage payload:** `video-transcripts/{youtubeVideoId}/transcript.v1.json`

```typescript
interface VideoTranscriptStoragePayload {
  youtubeVideoId: string;
  version: number;
  source: 'youtube' | 'manual';   // manual = стенограмма студийного качества (importManualTranscript.ts); refresh её не трогает
  language: string | null;
  languageName: string | null;
  isAutoGenerated: boolean | null;
  fetchedAt: string;                        // ISO string
  durationMs: number | null;
  fullText: string;
  segments: Array<{
    index: number;
    startMs: number;
    endMs: number;
    durationMs: number;
    text: string;
  }>;
}
```

**Почему Firestore + Storage:**
- `Firestore` даёт быстрый флаг “есть transcript или нет”
- `Storage` хранит полный JSON с сегментами и таймкодами
- один transcript можно использовать в нескольких курсах и уроках без дублирования

### `videoTranscriptSearch/{youtubeVideoId}` + `searchChunks/{chunkId}`

Производный индекс для глобального полнотекстового поиска по транскриптам через `/api/transcript-search`. Каждое видео разбито на ~300-character chunks по 4 segments максимум.

```typescript
interface VideoTranscriptSearchDoc {
  youtubeVideoId: string;
  chunkCount: number;               // Общее количество chunks (= chunks.length × references.length)
  referenceCount: number;           // Сколько раз это видео используется в курсах/уроках
  updatedAt: Timestamp;
  version: number;
}

interface VideoTranscriptSearchChunkDoc {
  // Ссылка на видео и контекст
  youtubeVideoId: string;
  referenceKey: string;             // {courseId}::{lessonId}::{referenceIndex}
  courseId: string;
  periodId: string;                 // = lessonId
  periodTitle: string;
  lectureTitle: string;
  sourcePath: string;
  sourceUrl: string;

  // Содержимое chunk
  chunkIndex: number;
  startMs: number;
  endMs: number;
  timestampLabel: string;           // "MM:SS" формат
  segmentCount: number;
  text: string;                     // Оригинальный текст
  normalizedText: string;           // lowercase + collapsed whitespace

  // Wave 8 (H7/MR-1): префиксные токены для array-contains-any индекса.
  // Каждое слово ≥ 3 символов разворачивается в префиксы длиной 3..N.
  // Опциональное поле — на до-миграционных chunks может отсутствовать.
  searchTokens?: string[];

  updatedAt: Timestamp;
  version: number;
}
```

**Single-field collection-group index:** на `searchTokens` с `arrayConfig: CONTAINS, queryScope: COLLECTION_GROUP` (создан через REST API из-за бага firebase-tools 14.22, см. MR-5).

См. [docs/guides/lecture-transcript-ai.md](../guides/lecture-transcript-ai.md) и `api/transcript-search.ts`.

### `transcriptJobs/{jobId}` + `runs/{runId}`

Очередь refresh-операций для transcripts (cron-fetch новых transcripts через Cloud Functions). Подробно в `shared/videoTranscripts/schema.ts`.

---

## Продуктовая телеметрия

### `feature_events/{eventId}` (PT-1)

Сырые события использования фич — по одному документу на событие. Принципы: агрегаты, не слежка (усечённый SHA-256 от uid, никаких текстов запросов/заметок); fire-and-forget (`src/lib/telemetry.ts`); запись только с прода, гостей не трекаем.

```typescript
interface FeatureEventDoc {
  hashedUid: string;             // SHA-256(uid) hex, усечённый до 16 символов
  event: string;                 // словарь FeatureEventName в src/lib/telemetry.ts:
                                 // study_mode_opened | transcript_opened | selection_explain |
                                 // selection_search | research_search | book_rag_question |
                                 // lecture_ai_question | lecture_question_asked | note_shared |
                                 // test_started | test_completed
  courseId?: string;             // где применимо (для test_* — test.course)
  periodId?: string;             // где применимо
  platform: 'mobile' | 'desktop'; // matchMedia('(pointer: coarse)')
  createdAt: Timestamp;          // serverTimestamp (rules требуют request.time)
}
```

**Кто пишет:** клиент, `trackFeatureEvent(event, meta?)` из `src/lib/telemetry.ts` — только авторизованные (rules: `create` с валидацией ключей/длин, `update/delete` — никому). Дедуп повторов `event+meta` в рамках сессии — счётчики означают «фича использована в сессии», а не число кликов.

**Кто читает:** super-admin — всю коллекцию; админ курса — только события своих курсов (rules: `read: if isSuperAdmin() || canEditCourse(resource.data.get('courseId', ''))`, курсы берутся из claim `editableCourses`). Следствие семантики list-запросов: запрос обычного админа обязан содержать `where('courseId', '==', ...)`, иначе отклоняется целиком; события без `courseId` (`research_search`, `book_rag_question`) видит только super-admin. Сводка — `/admin/telemetry` и `/superadmin/telemetry` (`src/pages/admin/telemetry/AdminTelemetry.tsx`), агрегация на клиенте. Как читать цифры: [docs/guides/product-telemetry.md](../guides/product-telemetry.md).

**Ретеншн:** пока не настроен (отложен до первых данных, см. PT-1 в audit-backlog). Кандидаты: чистка шагом weekly job `weeklyTranscriptRefresh` либо Firestore TTL-политика на `createdAt`.

### `page_visit_daily/{pageId__date}` (PV-1)

Телеметрия посещений публичных страниц (лендингов) — по одному документу-агрегату на страницу×день, только инкременты. Privacy-first: идентификаторов посетителя в данных нет вообще; «уникальность» считается локально в браузере (отметка в localStorage) и уходит как `increment(1)`. Кто и когда трекается — конфиг `TRACKED_PAGES` в `src/lib/pageVisits.ts` (добавить страницу = одна строка, деплой rules не нужен).

```typescript
interface PageVisitDailyDoc {
  pageId: string;                 // из TRACKED_PAGES (src/lib/pageVisits.ts — source of truth):
                                  // лендинги (vozrast, retraining-*) + booking-страницы
  date: string;                   // YYYY-MM-DD, локальная дата посетителя; doc id = `${pageId}__${date}`
  views?: number;                 // просмотры
  uniqueGuests?: number;          // дневные уникальные без аккаунта
  uniqueUsers?: number;           // дневные уникальные с аккаунтом
  newVisitors?: number;           // впервые на этой странице (с этого браузера)
  hours?: Record<string, number>; // просмотры по часам 0–23 (локальное время посетителя)
  scroll?: Record<'p0'|'p25'|'p50'|'p75'|'p100', number>; // max-глубина скролла за просмотр
  clicks?: Record<string, number>; // клики по [data-track-click] (дедуп в рамках просмотра)
  updatedAt: Timestamp;           // serverTimestamp (rules требуют request.time)
}
```

**Кто пишет:** любой посетитель, включая гостей (`src/lib/pageVisits.ts`, хук `usePageVisitTracking` в `AppShell` до ветвления standalone-лендингов). Rules: `create/update` с валидацией формы (docId == pageId__date, счётчики — только рост малыми шагами ≤5, карты ограничены по размеру), `delete` — никому. Значения внутри карт не валидируются — целостность best-effort.

**Кто читает:** только админ — раздел «Посещения страниц» в `/superadmin/telemetry` (`AdminPageVisits.tsx`).

### `page_visit_months/{YYYY-MM}` (PV-1)

Месячный счётчик записей телеметрии посещений — автостоп и оценка стоимости.

```typescript
interface PageVisitMonthDoc {
  writes: number;    // документо-записей телеметрии за месяц (каждый батч = +2)
  views: number;     // просмотров за месяц
  updatedAt: Timestamp;
}
```

**Кто пишет:** клиент, вторым элементом каждого батча. **Кто читает:** публично (`read: if true`) — клиент перед записью проверяет автостоп `MONTHLY_WRITE_CAP` (100 000 записей/мес, одно чтение на сессию с кэшем в sessionStorage); наружу утекают только суммарные счётчики. При достижении потолка подсчёт молча останавливается до 1 числа, админ-сводка показывает плашку.

---

## Правила доступа

### Firestore Security Rules

**Основные принципы:**

1. **Приватность по умолчанию**
   - Пользователи видят только свои данные (заметки, результаты тестов, таймлайны)
   - Правило: `request.auth.uid == resource.data.userId`
   - `users/{uid}` читают владелец, супер-админ и со-админ; `users/{uid}/private/*`
     — только владелец

2. **Контент доступен всем для чтения**
   - `periods`, `clinical-topics`, `general-topics`, `pages` — чтение для всех
   - Редактирование: только админы

3. **Темы и тесты**
   - Чтение: публичное (в т.ч. гости)
   - Редактирование тем — любой админ; тестов — только админ курса теста
     (`canEditCourse(course)`), см. секцию `tests/{testId}`

4. **Книги (RAG)**
   - `books` — чтение для всех, редактирование только админы
   - `book_chunks` — чтение для всех (для поиска)

**Пример правил:**
```javascript
// firestore.rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Профиль: владелец, супер-админ и со-админ; приватные настройки
    // (BYOK-ключ) — только владелец
    match /users/{userId} {
      allow read: if isOwner(userId) || isSuperAdmin() || isCoAdmin();
      allow update: if isOwner(userId) || isSuperAdmin();

      match /private/{docId} {
        allow read, write: if isOwner(userId);
      }
    }

    // Заметки приватные
    match /notes/{noteId} {
      allow read, write: if request.auth != null
        && request.auth.uid == resource.data.userId;
    }

    // Контент доступен всем для чтения
    match /periods/{periodId} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Тесты доступны для чтения всем (в т.ч. гостям),
    // редактирование — только админ курса теста.
    // Упрощённо: точный текст — в firestore.rules (там курс читается через
    // helper courseOf() с data.get('course','') и проверкой is string, чтобы
    // документ без строкового course не ронял вычисление, а падал в '' —
    // тогда его пишет только super-admin).
    match /tests/{testId} {
      allow read: if true;
      allow create: if canEditCourse(courseOf(request.resource.data));
      allow update: if canEditCourse(courseOf(resource.data)) &&
        canEditCourse(courseOf(request.resource.data));
      allow delete: if canEditCourse(courseOf(resource.data));

      // Вопросы теста — по курсу родительского документа
      match /content/{contentId} {
        allow read: if true;
        allow write: if isSuperAdmin() || canEditCourse(
          get(/databases/$(database)/documents/tests/$(testId)).data.course
        );
      }
    }

    // Результаты тестов приватные
    match /testResults/{resultId} {
      allow read, write: if request.auth != null
        && request.auth.uid == resource.data.userId;
    }

    // Таймлайны приватные
    match /timelines/{userId} {
      allow read, write: if request.auth != null
        && request.auth.uid == userId;
    }

    // Книги доступны всем для чтения
    match /books/{bookId} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Чанки доступны всем (для поиска)
    match /book_chunks/{chunkId} {
      allow read: if true;
      allow write: if false;  // Только через Cloud Function
    }

    // Helper functions
    function isAdmin() {
      return request.auth != null
        && get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['admin', 'super-admin'];
    }
  }
}
```

---

## Связанные документы

- 🏗️ [Architecture Overview](../architecture/overview.md) — обзор архитектуры
- 🧪 [Testing System Guide](../guides/testing-system.md) — система тестирования
- 🗺️ [Timeline Guide](../guides/timeline.md) — таймлайн жизни
- 📚 [Book RAG Guide](../guides/book-rag.md) — поиск по книгам

---

## Операционные коллекции

### `opsRuntime/{docId}`

Служебные документы runtime-автоматизации. Сейчас используется для дедупликации budget-alert уведомлений.

Пример документа:

```typescript
{
  periodKey: "2026-03",          // billing period в UTC
  thresholdKey: "0.2",           // threshold-бакет budget alert
  lastCostCents: 688,            // последний зафиксированный spend в центах
  sentCount: 2,                  // сколько Telegram-сообщений уже ушло в этом threshold-бакете
  updatedAt: Timestamp,          // server timestamp последнего обновления
}
```

Примечания:
- Коллекция не пользовательская, а operational/runtime.
- Документы создаются Cloud Function `billingBudgetAlert`.
- Предназначение: остановить повторяющиеся Telegram-сообщения, если расход больше не растёт.

---

## Бронирование экзамена

### `exams/{examId}`

Конфигурация экзамена. Полный гид: [docs/guides/exam-booking.md](../guides/exam-booking.md).

```typescript
{
  title: string;                       // "Зачёт по курсу общей психологии"
  courseId: string;                    // "general"
  groupIds: string[];                  // ["stream-first", "студенты-второго-потока-..."]
  slotDurationMinutes: number;         // 40 по умолчанию
  essayMinChars: number;               // 1000
  essayMaxChars: number;               // 3500
  cancelLeadTimeHours: number;         // 48
  timezone: string;                    // "Asia/Tbilisi"
  status: 'active' | 'archived';
  announcement: { title: string; body: string };
  createdAt: Timestamp;
  createdBy: string;
  updatedAt: Timestamp;
}
```

### `exams/{examId}/slots/{slotId}`

Один временной слот. `bookings` — публичный факт занятости (без имён).

```typescript
{
  startAt: Timestamp;                  // UTC
  endAt: Timestamp;                    // = startAt + slotDurationMinutes
  bookings: Record<string, { bookedAt: Timestamp } | null>;
  createdAt: Timestamp;
  createdBy: string;

  // Служебные поля для уведомлений преподавателю (onExamSlotWrite trigger).
  // Студенты видят, но эти строки им бесполезны.
  personalGcalEventId?: string | null;   // GCal event id в личном календаре препода
  personalGcalSyncedAt?: Timestamp;
  personalGcalSyncError?: string;        // последняя ошибка экспорта (если была)
}
```

### `exams/{examId}/bookingDetails/{slotId}__{groupId}`

Приватные детали брони (имя, email). Read только владелец брони + super-admin.

```typescript
{
  slotId: string;
  groupId: string;
  userId: string;
  userName: string;
  userEmail: string;
  bookedAt: Timestamp;
}
```

### `exams/{examId}/essays/{userId}`

Текст эссе. Read только владелец + super-admin. Write — только server-side через Cloud Function.

```typescript
{
  userId: string;
  slotId: string;
  groupId: string;
  text: string;
  charCount: number;
  createdAt: Timestamp;
}
```

### `exams/{examId}/userIndex/{userId}`

Индекс «у юзера есть бронь» — O(1) проверка уникальности «один юзер ≤ одна бронь». Read только владелец + super-admin.

```typescript
{
  slotId: string;
  groupId: string;
  bookedAt: Timestamp;
}
```

---

**Последнее обновление:** 2026-04-28

> **Что обновлено в апреле 2026:**
> - User: `role` сужен до `'admin' | 'super-admin'`, добавлены поля booking-интеграции (`phone`, `altegClientIds`), BYOK (`geminiApiKey`), home-customisation (`featuredCourseIds`, `studentStream`), preferences и метаданные обновлений (`courseAccessUpdatedAt/By`, `roleUpdatedAt/By`).
> - Добавлены коллекции: `groups/{groupId}`, `aiUsageDaily/{uid}_{day}`, `videoTranscriptSearch/{videoId}` + `searchChunks/{chunkId}` (с полем `searchTokens` для индексированного поиска через `array-contains-any`), упоминание `transcriptJobs/runs`, `opsRuntime/{docId}` (operational), `biographyJobs/{jobId}` (timeline auto-generation pipeline).
>
> Не покрыто: dynamic courses (`courses/{courseId}/periods/.../lessons/...`), bookings cache, lecture/book RAG-метаданные расширились — синхронизировать в следующей волне.
**Версия:** 1.0
