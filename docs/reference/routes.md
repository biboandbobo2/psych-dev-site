# 🗺️ Routes Reference

> **Дата:** 2026-04-28
> **Статус:** Актуальный справочник

Полный список маршрутов приложения с правами доступа и описанием.

---

## 📋 Содержание

1. [Публичные маршруты](#публичные-маршруты)
2. [Защищённые маршруты](#защищённые-маршруты)
3. [Административные маршруты](#административные-маршруты)
4. [Система ролей](#система-ролей)
5. [Lazy Loading](#lazy-loading)

---

## Публичные маршруты

Доступны всем пользователям (с авторизацией и без).

### Главная страница (Home) и профиль

| Маршрут | Компонент | Описание |
|---------|-----------|----------|
| `/` | `Navigate → /home` | Редирект: любая точка входа на сайт ведёт на `/home`. |
| `/home` | `HomePage` | Домашний дашборд: continue-курсы, лента объявлений/событий, каталог курсов, выезжающий drawer со списком занятий, блок «Возможности платформы». Зарегистрированный гость без доступов видит `RegisteredGuestHome` (ветвление — `useGuestStatus`): там кнопка «Запросить доступ» открывает окно заявки с выбором курса и пишет её в `accessRequests` (AC-2). Пока заявка в статусе `new`, вместо кнопки — «Заявка отправлена dd.mm.yyyy · ждём ответа», дубль отправить нельзя; после отказа кнопка возвращается. |
| `/homepage` | `Navigate → /home` | Legacy-URL, сохранён для совместимости с внешними ссылками. |
| `/profile` | `Profile` | Профиль: меню в двух группах — «Учёба» (`achievements` — «Достижения», открывается по умолчанию; `history` — история поиска) и «Настройки» (`courses` — курсы на главной, `study` — настройки конспекта, `ai` — ключ Gemini, BYOK); под пунктами — короткие статусы. Раздел — через `?tab=`; неизвестный (в том числе старый `?tab=profile`) убирается из адреса. Почта и дата регистрации — в шапке меню. |
| `/profile?tab=karl` | `Profile` → `Karl` | Личный помощник только для владельца. Адрес `/karl` перенаправляет сюда. |
| `/features` | `FeaturesPage` | Обзор возможностей платформы (курсы, тесты, заметки, таймлайн, поиск, бронирование). |
| `/about` | `AboutPage` | О проекте DOM Academy (Development of Mind): 7 вкладок (проект, команда платформы, команда Академии, история, проекты, офлайн-центр, партнёры). Контент в `pages/about`, fallback на хардкод; карточки программ ведут на актуальные статические лендинги. |
| `/projects/:slug` | `DynamicProjectPage` | Страница проекта академии. Контент в `projectPages/{slug}`, fallback на хардкод-словарь (`dom-academy-overview`). |
| `/warm_springs2` | `WarmSprings2Page` | Лендинг интенсива по групповой психотерапии «Тёплые ключи» (Тбилиси, июль 2026). Статическая, не редактируется через `/superadmin/pages`. |
| `/vozrast` | `VozrastLandingPage` | Лендинг программы повышения квалификации «Понимание и помощь человеку в контексте возраста» (осень 2026). Standalone (без AppShell-сайдбара), статический контент в `src/pages/vozrastLanding/data.ts`. Карточка курса `development` в каталоге гостевой `/home` ведёт сюда, а не на intro (`COURSE_LANDING_PATHS` в `GuestLanding.tsx`). |
| `/academy/retraining-psychologist-consultant-belgrade` | `RetrainingLandingPage` (`city="belgrade"`) | Лендинг переподготовки «Психолог-консультант», Белград (старт 15.02.2027). Standalone, Tailwind + токены theme.css; общий контент и городские конфиги в `src/pages/retrainingLanding/data.ts`. |
| `/academy/retraining-psychologist-consultant-tbilisi` | `RetrainingLandingPage` (`city="tbilisi"`) | Тбилисская версия того же лендинга (общий компонент, городской конфиг). |
| `/login` | `Login` | Страница входа (eager load, не через lazy.ts). После входа — на `state.from` (с query), без него админ → `/admin`, остальные → `/home`. |

**Вводные страницы курсов:**

| Маршрут | Курс | Назначение |
|---------|------|------------|
| `/development/intro` | Психология развития | Вводная страница курса |
| `/clinical/intro` | Клиническая психология | Вводная страница курса |
| `/general/intro` | Общая психология | Вводная страница курса |

---

### Бронирование кабинетов

**Базовый путь:** `/booking`

| Маршрут | Компонент | Описание |
|---------|-----------|----------|
| `/booking` | `BookingPage` | Выбор кабинета, даты и времени |
| `/booking/account` | `BookingAccountPage` | Личный кабинет бронирований |
| `/booking/photos` | `BookingPhotosPage` | Фотогалерея кабинетов |
| `/booking/pricing` | `BookingPricingPage` | Тарифы и цены |
| `/booking/directions` | `BookingDirectionsPage` | Адрес DOM и маршрут к пространству в Тбилиси |

**Layout:** `BookingSectionLayout` — standalone layout (Sofia Sans, DOM-цвета), отдельный от основного приложения. Бронирование кабинетов в психологическом центре «Dom» в Тбилиси через alteg.io API.

**См. подробности:** [docs/guides/booking-system.md](../guides/booking-system.md)

---

### Курс: Психология развития

**Базовый путь:** `/`

| Маршрут | Описание | Возраст |
|---------|----------|---------|
| `/intro` | Вводное занятие | - |
| `/prenatal` | Пренатальное развитие | До рождения |
| `/0-1` | Младенчество | 0-1 год |
| `/1-3` | Ранний возраст | 1-3 года |
| `/3-6` | Дошкольный возраст | 3-6 лет |
| `/7-9` | Младший школьный возраст | 7-9 лет |
| `/10-13` | Подростковый возраст | 10-13 лет |
| `/14-18` | Юность | 14-18 лет |
| `/19-22` | Молодость (ранняя) | 19-22 года |
| `/22-27` | Молодость (поздняя) | 22-27 лет |
| `/28-40` | Зрелость | 28-40 лет |
| `/40-65` | Средний возраст | 40-65 лет |
| `/66-80` | Пожилой возраст | 66-80 лет |
| `/80-plus` | Долголетие | 80+ лет |

**Компонент:** `PeriodPage` (src/pages/PeriodPage.tsx) — eager load для быстрого отклика

---

### Курс: Клиническая психология

**Базовый путь:** `/clinical`

**Требование:** `courseAccess.clinical === true` (выдаётся Super Admin)

| Маршрут | Описание |
|---------|----------|
| `/clinical/intro` | Вводное занятие |
| `/clinical/1` | Тема 1: Патопсихология |
| `/clinical/2` | Тема 2: Расстройства личности |
| `/clinical/3` | Тема 3: Аффективные расстройства |
| `/clinical/4` | Тема 4: Психотические расстройства |
| `/clinical/5` | Тема 5: Невротические расстройства |
| `/clinical/6` | Тема 6: Психосоматика |
| `/clinical/7` | Тема 7: Зависимости |
| `/clinical/8` | Тема 8: Детская клиническая психология |
| `/clinical/9` | Тема 9: Геронтопсихология |
| `/clinical/10` | Тема 10: Методы психодиагностики |
| `/clinical/11` | Тема 11: Психотерапевтические подходы |
| `/clinical/12` | Тема 12: Кризисная интервенция |

**Компонент:** `ClinicalTopicDetail` (src/pages/ClinicalTopicDetail.tsx)

---

### Курс: Общая психология

**Базовый путь:** `/general`

**Требование:** `courseAccess.general === true` (выдаётся Super Admin)

| Маршрут | Описание |
|---------|----------|
| `/general/1` | Тема 1: История психологии |
| `/general/2` | Тема 2: Восприятие |
| `/general/3` | Тема 3: Внимание |
| `/general/4` | Тема 4: Память |
| `/general/5` | Тема 5: Мышление |
| `/general/6` | Тема 6: Речь |
| `/general/7` | Тема 7: Воображение |
| `/general/8` | Тема 8: Эмоции |
| `/general/9` | Тема 9: Чувства |
| `/general/10` | Тема 10: Мотивация |
| `/general/11` | Тема 11: Воля |
| `/general/12` | Тема 12: Личность |

**Компонент:** `GeneralTopicDetail` (src/pages/GeneralTopicDetail.tsx)

---

### Научный поиск

| Маршрут | Компонент | Описание |
|---------|-----------|----------|
| `/research` | `ResearchPage` | Поиск научных статей (OpenAlex, Semantic Scholar) + AI-помощник (Gemini) |

**Доступ:** требует авторизации (RequireAuth)

### Внутренние automation-маршруты

| Маршрут | Компонент | Описание |
|---------|-----------|----------|
| `/_timeline/automation` | `TimelineAutomation` | Внутренняя страница для automation harness: принимает уже собранный timeline payload через `window.__TIMELINE_AUTOMATION_PAYLOAD__`, рендерит холст и позволяет выгрузить JSON/PDF без пользовательской авторизации |

**Примечание:** маршрут не предназначен для обычного UX и используется только для smoke/QA-автоматизации таймлайна.

---

## Защищённые маршруты

Требуют авторизации (`request.auth != null`).

### Профиль и инструменты

| Маршрут | Компонент | Описание | Lazy |
|---------|-----------|----------|------|
| `/profile` | `Profile` | Профиль пользователя | ✅ |
| `/notes` | `Notes` | Создание и просмотр заметок | ✅ |
| `/timeline` | `Timeline` | Интерактивный таймлайн жизни | ✅ |
| `/disorder-table` | `DisorderTable` | Таблица по расстройствам (матрица функции × диагнозы); курс — `?course=<courseId>` | ✅ |

**Lazy Loading:** Эти страницы загружаются через `React.lazy` (см. `src/pages/lazy.ts`)

---

### Система тестирования

| Маршрут | Компонент | Описание | Lazy |
|---------|-----------|----------|------|
| `/tests` | `TestsPage` | Список тестов (rubricFilter="full-course") | ✅ |
| `/tests-lesson` | `TestsPage` | Тесты по возрастным периодам (rubricFilter="age-periods") | ✅ |
| `/tests/dynamic/:testId` | `DynamicTest` | Прохождение теста из Firestore | ✅ |

**Динамические тесты (Firestore):**
- Создаются через админ-панель (`/admin/content` → "Создать тест")
- Рубрики: курс целиком или конкретные возрастные периоды
- 1-20 вопросов с 4 вариантами ответа
- Система разблокировки уровней (`prerequisiteTestId`)

**См. подробности:** [docs/guides/testing-system.md](../guides/testing-system.md)

---

## Административные маршруты

Требуют роль **Admin** или **Super Admin**.

### Основная админ-панель

| Маршрут | Компонент | Роль | Описание | Lazy |
|---------|-----------|------|----------|------|
| `/admin` | `AdminLanding` → `AuthorCabinet` | Admin | Super Admin — редирект на `/superadmin`; Admin — кабинет автора: карточки своих курсов со сводкой и ссылками на контент / вопросы / телеметрию / «О курсе» | ✅ |
| `/superadmin` | `Admin` | Super Admin | Главная админ-панель | ✅ |
| `/coadmin` | `CoAdmin` | флаг `coAdmin === true` | Лендинг для со-админа: ссылка на редактор страниц DOM Academy | ✅ |
| `/admin/users` | `AdminUsers` | Super Admin / Co-admin | Пользователи и потоки: две вкладки, карточка пользователя, окно «Добавить» (см. ниже) | ✅ |
| `/admin/archive` | `AdminArchive` | Super Admin | Утилиты: диагностика токенов, загрузка ассетов, seed-admin | ✅ |
| `/migrate-topics` | `MigrateTopics` | Super Admin | Миграция тем в Firestore | ✅ |

---

### Редактирование контента

| Маршрут | Компонент | Роль | Описание | Lazy |
|---------|-----------|------|----------|------|
| `/admin/content` | `AdminContent` | Admin | Единый редактор для всех трёх курсов | ✅ |
| `/admin/content/edit/:periodId?course=development` | `AdminContentEdit` | Admin | Редактирование периода психологии развития | ✅ |
| `/admin/content/edit/:topicId?course=clinical` | `AdminContentEdit` | Admin | Редактирование темы клинической психологии | ✅ |
| `/admin/content/edit/:topicId?course=general` | `AdminContentEdit` | Admin | Редактирование темы общей психологии | ✅ |

**Примечание:** Переключатель курсов на `/admin/content` позволяет выбрать курс для редактирования.

**Firestore коллекции:**
- `development` → `periods/{periodId}`
- `clinical` → `clinical-topics/{topicId}`
- `general` → `general-topics/{topicId}`

---

### Управление темами, книгами, объявлениями, группами

| Маршрут | Компонент | Роль | Описание | Lazy |
|---------|-----------|------|----------|------|
| `/admin/questions?course=:courseId&tab=tests` | `AdminLectureQuestions` | Редактор курса / Super Admin | Архив комментариев к вопросам тестов. Без `tab=tests` открываются вопросы к занятиям | ✅ |
| `/admin/topics` | `AdminTopics` | Admin | Управление темами для заметок | ✅ |
| `/admin/books` | `AdminBooks` | Admin | Управление книгами для RAG-поиска | ✅ |
| `/admin/announcements` | `AdminAnnouncements` | Admin | События/объявления (calendar-style UX); посещаемость Zoom выбранной группы для её назначенного админа/super-admin | ✅ |
| `/admin/groups` | — (редирект) | Super Admin / Co-admin | `<Navigate to="/admin/users?tab=streams">` — потоки переехали во вкладку | — |
| `/admin/content/course-intro/:courseId` | `AdminCourseIntro` | Admin | Редактор вводной страницы курса | ✅ |
| `/superadmin/pages` | `AdminPagesList` | флаг `coAdmin` (включая super-admin) | Список редактируемых статических страниц (`/about` + проекты) | ✅ |
| `/superadmin/pages/about` | `AdminAboutPageEditor` | флаг `coAdmin` | Редактор `pages/about` — 6 фиксированных вкладок | ✅ |
| `/superadmin/pages/projects/:slug` | `AdminProjectPageEditor` | флаг `coAdmin` | Редактор `projectPages/{slug}` (создание/редактирование/удаление) | ✅ |
| `/superadmin/exams` | `AdminExams` | Super Admin / Co-admin | Управление экзаменами и слотами бронирования (см. [docs/guides/exam-booking.md](../guides/exam-booking.md)) | ✅ |
| `/admin/students` | `CourseStudents` | Admin (свои курсы; Super Admin / Co-admin — любые) | Студенты курса `?course=<id>`: потоки и индивидуальный доступ, почты, прогресс просмотра занятий, приглашение на курс по email. Курс вне прав — заглушка. См. [multi-course.md → Студенты курса](../guides/multi-course.md#студенты-курса-экран-adminstudents) | ✅ |
| `/admin/telemetry` | `AdminTelemetry` | Admin | Сводка продуктовой телеметрии `feature_events` по своим курсам (`editableCourses`) | ✅ |
| `/superadmin/telemetry` | `AdminTelemetry` | Admin (полный объём — Super Admin) | Тот же компонент: super-admin видит все курсы и блок «Посещения страниц» (PV-1), админ курса — только свои события (см. [docs/guides/product-telemetry.md](../guides/product-telemetry.md)) | ✅ |

---

### Динамические курсы

Динамические курсы создаются через админку и хранятся в Firestore (`courses/{courseId}` + nested periods).

| Маршрут | Компонент | Описание |
|---------|-----------|----------|
| `/course/:courseId/intro` | `DynamicCourseIntroRoute → CourseIntroPage` | Вводная страница динамического курса |
| `/course/:courseId/:periodId` | `DynamicCoursePeriodPage` | Период динамического курса (eager load) |

**См. подробности:** [docs/guides/multi-course.md](../guides/multi-course.md)

### Динамические маршруты для основных курсов (catch-all)

Эти роуты обрабатывают **новые** периоды курса, добавленные через админку и не попавшие в статический `ROUTE_CONFIG`:

| Маршрут | Курс | Компонент |
|---------|------|-----------|
| `/clinical/:periodId` | clinical | `DynamicPeriodPage` |
| `/general/:periodId` | general | `DynamicPeriodPage` |
| `/:periodId` | development | `DynamicPeriodPage` (catch-all) |

`/:periodId` также служит fallback'ом для legacy-URL по возрастам и подхватывает любой первый сегмент пути, не заматченный другими роутами.

### Debug-маршруты (только в DEV)

| Маршрут | Компонент | Когда видны |
|---------|-----------|-------------|
| `/_debug/palette` | `PaletteDebug` | Только при `import.meta.env.DEV === true` |
| `/_debug/home-v2` | `HomeV2Debug` | То же |

В production-build не зарегистрированы — попытка перейти даёт 404. См. wave-10 / H4.

### Создание тестов

Тесты создаются через `/admin/content`:
1. Кнопка "Создать тест" внизу списка периодов
2. Заполнение формы (title, description, rubric, questions)
3. Сохранение в Firestore (`tests/{testId}`)

**См. подробности:** [docs/guides/testing-system.md](../guides/testing-system.md)

---

## Система ролей

`UserRole` сужен до `'admin' | 'super-admin'` (Wave 2, коммит `b4b37e8`).
«Гость» и «Студент» — это **не значения** поля `role`, а **вычисляемые** статусы,
причём с учётом не только личного `courseAccess`, но и групп (потоков), где
состоит пользователь (`groups/{id}.grantedCourses`, `memberIds`):

- `userRole === null` + эффективный доступ (личный `courseAccess` ∪ группы) ограничен
  только курсами через системные группы (`groups.isSystem === true`, напр. `everyone`)
  или отсутствует вовсе → guest.
- `userRole === null` + есть хотя бы один платный доступ — личный `courseAccess[*] === true`
  или через несистемную группу (поток) → student.
- `userRole === 'admin'` → admin.
- `userRole === 'super-admin'` → super-admin.

`src/lib/roleHelpers.ts:computeDisplayRole` считает только личный `courseAccess`
и не видит группы. Там, где важен полный эффективный доступ (в т.ч. в админке),
используйте [`src/lib/effectiveAccess.ts`](../../src/lib/effectiveAccess.ts):
`computeEffectiveAccess`/`computeEffectiveAccessWithIndex`.

### Роли и права доступа

| Display-роль | Доступ | Маршруты |
|---|---|---|
| **Guest** | Публичный контент | `/home`, `/homepage`, `/features`, `/about`, `/projects/:slug`, `/booking/*`, `/login`, `/warm_springs2`, `/vozrast`, `/academy/retraining-psychologist-consultant-*`, intro-страницы курсов |
| **Student** | Базовый доступ (есть хотя бы один courseAccess) | + `/profile`, `/notes`, `/tests`, `/tests-lesson`, `/timeline`, `/research` |
| **Student + courseAccess.clinical** | Клиническая психология | + `/clinical/*`, `/disorder-table` |
| **Student + courseAccess.general** | Общая психология | + `/general/*` |
| **Admin** | Редактирование контента **только своих курсов** (claim `editableCourses`); чужие профили `users/*` не читает — свои студенты приходят из callable `getCourseStudents` | + `/admin/content`, `/admin/content/edit/*`, `/admin/content/course-intro/*`, `/admin/topics`, `/admin/books`, `/admin/announcements`, `/admin/telemetry`, `/admin/students` |
| **Co-admin** (флаг `coAdmin`, параллельно любой роли) | Помощник владельца: ведёт пользователей и потоки, редактирует страницы DOM Academy. Права (админ курса, со-админ) раздаёт только super-admin | + `/coadmin`, `/superadmin/pages/*`, `/admin/users`, `/superadmin/exams` |
| **Super Admin** | Полный доступ (всегда co-admin) | + `/superadmin`, `/superadmin/pages/*`, `/superadmin/telemetry`, `/admin/users`, `/superadmin/exams`, `/admin/archive`, `/migrate-topics` |

Admin администрирует только курсы из `editableCourses`: список курсов, редакторы, дропдауны и телеметрия ограничены ими, чужой курс недоступен даже по прямой ссылке. Подробности — [docs/guides/multi-course.md → Кабинет автора](../guides/multi-course.md#кабинет-автора).

### `/admin/users` — пользователи и потоки

Один экран управления людьми; точка входа — карточка «Пользователи и потоки»
в `/superadmin` и в `/coadmin`. Состояние экрана целиком в query, поэтому на
любой вид есть ссылка:

| Параметр | Значения | Что делает |
|---|---|---|
| `tab` | `users` (по умолчанию) / `streams` | Вкладка «Пользователи» или «Потоки» |
| `stream` | `groupId` | Фильтр списка по потоку; на него ведёт ссылка «Участники» с карточки потока |
| `user` | `uid` | Открытая карточка пользователя (drawer справа) |

- **Список** — роль (по эффективному доступу: личный `courseAccess` ∪
  `grantedCourses` потоков, см. `src/lib/effectiveAccess.ts`), доступ с
  источниками, чипы потоков, последний вход. Фильтры: поиск, роль, поток,
  курс, «ожидают регистрации», сортировка. Действий в строках нет.
- **Карточка** (`?user=`) — доступ к курсам (курс из потока помечен замком и
  здесь не меняется; личный — тумблером, сразу `updateCourseAccess`), потоки
  (`setGroupMembers`), права (`makeUserAdmin` / `setAdminEditableCourses` /
  `removeAdmin`, `makeUserCoAdmin` / `removeCoAdmin` — только super-admin),
  отключение (`toggleUserDisabled`). Опасные действия — двухшаговая кнопка.
- **Окно «Добавить»** — три режима для одного списка email: в поток, курсы
  лично, права администратора курса (см.
  [multi-course.md → Массовое открытие курсов](../guides/multi-course.md#массовое-открытие-курсов-bulk-enrollment)).
- **Вкладка «Потоки»** (`?tab=streams`) — карточки групп; клик открывает
  `GroupEditorModal`. Со-админ читает `groups` (правило `canReadGroup`).

### Гранулярный доступ к курсам

Super Admin и со-админ могут выдать студенту доступ к отдельным курсам через карточку на `/admin/users`:

```typescript
// Firestore: users/{userId}
{
  "courseAccess": {
    "clinical": true,    // Доступ к клинической психологии
    "general": false     // Нет доступа к общей психологии
    // ... ID динамических курсов
  }
  // role НЕ хранится для guest/student — null значение,
  // фактическая роль вычисляется через computeDisplayRole()
}
```

**Проверка доступа:**
```typescript
// src/stores/useAuthStore.ts
const hasClinicalAccess = useAuthStore(state => state.user?.courseAccess?.clinical);
const hasGeneralAccess = useAuthStore(state => state.user?.courseAccess?.general);
```

---

## Lazy Loading

### Конфигурация

**Файл:** `src/pages/lazy.ts`

Все ленивые страницы экспортируются через `React.lazy` + `lazyWithReload` (автоматический reload при chunk load failure).

**Исключения (eager load для быстрого отклика):**
- `Login` — первое что видит пользователь
- `PeriodPage` — самая посещаемая страница
- `DynamicCoursePeriodPage` — аналогично для clinical/general курсов
- `NotFound` — тривиальный компонент

### Manual Chunks (Vite)

**Файл:** `vite.config.js`

Используется динамический `chunkMapper` (не статический объект `manualChunks`). Ключевые чанки:

| Чанк | Паттерн |
|------|---------|
| `timeline` | `src/pages/Timeline.tsx` |
| `timeline-canvas` | `src/pages/timeline/components/TimelineCanvas` |
| `timeline-left-panel` | `src/pages/timeline/components/TimelineLeftPanel` |
| `timeline-right-panel` | `src/pages/timeline/components/TimelineRightPanel` |
| `timeline-bulk` | `src/pages/timeline/components/BulkEventCreator` |
| `timeline-help` | `src/pages/timeline/components/TimelineHelpModal` |
| `timeline-hooks` | `src/pages/timeline/hooks/` |
| `timeline-data` | `src/pages/timeline/data/` |
| `timeline-export` | `src/pages/timeline/utils/exporters/` |
| `tests` | `src/pages/TestsPage`, `src/pages/DynamicTest` |
| `research` | `src/pages/ResearchPage`, `src/features/researchSearch` |
| `admin` | `src/pages/Admin*`, `src/pages/admin/` |
| `notes` | `src/pages/Notes`, `src/pages/notes/` |
| `profile` | `src/pages/Profile` |
| `booking` | `src/pages/BookingPage`, `src/pages/booking/` |
| `event-icons` | `src/data/eventIconDataUrls` (тяжёлый, только dynamic import) |
| `shared-constants` | types/notes, periodConfig, testAppearance, sortNotes, themePresets |

**Проверка:** `npm run build` + анализ размеров в консоли

---

## Связанные документы

- 🏗️ [Architecture Overview](../architecture/overview.md) — обзор архитектуры
- 🗄️ [Firestore Schema](firestore-schema.md) — структура данных
- 🧪 [Testing System Guide](../guides/testing-system.md) — система тестирования
- 📘 [Architecture Guidelines](../architecture/guidelines.md) — архитектурные правила

---

**Последнее обновление:** 2026-04-28
**Версия:** 2.1


## Иконография (локальная версия, 2026-09-09)

Публичный standalone-раздел `/iconography/*`, lazy entry `IconographyPage` через `pages/lazy.ts`; регистрация не нужна. Подмаршруты: `/iconography`, `/catalog`, `/icon/:id`, `/schools`, `/schools/:id`, `/practice`, `/compare`, `/learn`, `/glossary`, `/about` относительно префикса; `/support` редиректит на `/about` до появления реквизитов. Каталог и изображения — статические ресурсы, не Firestore. Отдельная сборка также перенаправляет `/` на `/iconography`. Контракт query и правила публикации: [guide](../guides/iconography.md). Опубликовано в составе Академии (`academydom.com/iconography`, без ссылок с сайта).

Главная `/iconography` сразу открывает викторину узнавания образов: по умолчанию средний уровень и явно выбранная русская традиция. Икона дня и дополнительные режимы доступны после занятия; URL существующих страниц сохранены.
