import { useState, useEffect, useMemo, memo } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { getPublishedTests } from '../lib/tests';
import { getAllTestResults, groupResultsByTest } from '../lib/testResults';
import type { TestSummary, CourseType } from '../types/tests';
import type { TestAttemptSummary } from '../types/testResults';
import { buildTestChains, sortTestsByLessonOrder } from '../utils/testChainHelpers';
import { TestCard } from '../components/tests/TestCard';
import { debugLog, debugError } from '../lib/debug';
import { useCourseStore } from '../stores';
import { useCourses } from '../hooks/useCourses';
import { useCourseNavItems } from '../hooks/useCourseNavItems';

interface LegacyTest {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  questionCount?: number;
  duration?: string;
  active: boolean;
  link?: string;
}

const COURSE_TESTS: LegacyTest[] = [
  {
    id: 'general-knowledge',
    title: 'Общие знания по курсу',
    description: 'Проверьте своё понимание основных концепций психологии развития',
    icon: '📚',
    color: 'from-blue-500 to-blue-600',
    questionCount: 50,
    duration: '45 мин',
    active: false,
  },
  {
    id: 'developmental-stages',
    title: 'Этапы развития',
    description: 'Тест на знание возрастных периодов и их особенностей',
    icon: '🌱',
    color: 'from-green-500 to-green-600',
    questionCount: 40,
    duration: '35 мин',
    active: false,
  },
  {
    id: 'practical-application',
    title: 'Практическое применение',
    description: 'Кейсы и практические задачи по материалам курса',
    icon: '🎯',
    color: 'from-orange-500 to-orange-600',
    questionCount: 25,
    duration: '30 мин',
    active: false,
  },
  {
    id: 'cognitive-development',
    title: 'Когнитивное развитие',
    description: 'Тест по теориям и особенностям когнитивного развития',
    icon: '🧠',
    color: 'from-pink-500 to-pink-600',
    questionCount: 35,
    duration: '30 мин',
    active: false,
  },
  {
    id: 'social-emotional',
    title: 'Социально-эмоциональное развитие',
    description: 'Вопросы по социализации, эмоциям и привязанности',
    icon: '❤️',
    color: 'from-red-500 to-red-600',
    questionCount: 30,
    duration: '25 мин',
    active: false,
  },
];

interface PageConfig {
  icon: string;
  title: string;
  description: string;
  tipColor: string;
  tipText: string;
}

const PAGE_CONFIGS: Record<'full-course' | 'age-periods', PageConfig> = {
  'full-course': {
    icon: '📝',
    title: 'Тесты по курсу',
    description:
      'Проверьте свои знания с помощью тематических тестов. Тесты будут постепенно добавляться по мере наполнения курса.',
    tipColor: 'blue',
    tipText:
      'Рекомендуем проходить тесты после изучения соответствующих разделов курса. Результаты будут сохраняться в вашем профиле.',
  },
  'age-periods': {
    icon: '📊',
    title: 'Тесты по занятиям',
    description:
      'Здесь собраны тесты, посвящённые конкретным занятиям курса. Каждый тест проверяет ваши знания по определённой теме.',
    tipColor: 'purple',
    tipText:
      'Выбирайте тесты по занятиям, которые вы уже изучили. Это поможет закрепить материал и проверить понимание ключевых концепций.',
  },
};

interface TestsPageProps {
  rubricFilter: 'full-course' | 'age-periods';
}

function TestsPageComponent({ rubricFilter }: TestsPageProps) {
  const { user, hasCourseAccess } = useAuth();
  const [searchParams] = useSearchParams();
  const { currentCourse, setCurrentCourse } = useCourseStore();
  const { loading: coursesLoading } = useCourses();
  const { lessons } = useCourseNavItems(rubricFilter === 'age-periods' ? currentCourse : null);
  const [firestoreTests, setFirestoreTests] = useState<TestSummary[]>([]);
  const [loadingTests, setLoadingTests] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);
  const [resultsByTestId, setResultsByTestId] = useState<Map<string, TestAttemptSummary>>(
    () => new Map()
  );

  const courseParam = searchParams.get('course');

  // Синхронизация с URL параметром при первой загрузке
  useEffect(() => {
    if (courseParam && courseParam !== currentCourse) {
      setCurrentCourse(courseParam as CourseType);
    }
  }, [courseParam, currentCourse, setCurrentCourse]);

  const pageConfig = PAGE_CONFIGS[rubricFilter];

  // Загрузка опубликованных тестов из Firestore (метаданные, без вопросов)
  useEffect(() => {
    let cancelled = false;
    const loadTests = async () => {
      if (!user) {
        setFirestoreTests([]);
        setLoadingTests(false);
        return;
      }
      try {
        setLoadingTests(true);
        const tests = await getPublishedTests();
        if (cancelled) return;
        debugLog(`🔵 [TestsPage/${rubricFilter}] Загружено тестов из Firestore:`, tests.length);
        setFirestoreTests(tests);
      } catch (error) {
        debugError(`❌ [TestsPage/${rubricFilter}] Ошибка загрузки тестов:`, error);
      } finally {
        if (!cancelled) setLoadingTests(false);
      }
    };

    loadTests();
    return () => {
      cancelled = true;
    };
  }, [rubricFilter, user]);

  // Результаты пользователя — параллельно со списком тестов
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setResultsByTestId(new Map());
      setLoadingResults(false);
      return;
    }
    setLoadingResults(true);
    getAllTestResults(user.uid)
      .then((allResults) => {
        if (!cancelled) setResultsByTestId(groupResultsByTest(allResults));
      })
      .catch((resultsError) => {
        if (!cancelled) {
          debugError(`❌ [TestsPage/${rubricFilter}] Ошибка загрузки результатов:`, resultsError);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingResults(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, rubricFilter]);

  // Разблокировка считается локально из уже загруженных результатов —
  // раньше здесь было до 30 последовательных запросов isTestUnlocked.
  const testUnlockStatus = useMemo(() => {
    const status: Record<string, boolean> = {};
    for (const test of firestoreTests) {
      status[test.id] =
        !test.prerequisiteTestId ||
        (resultsByTestId.get(test.prerequisiteTestId)?.bestPercentage ?? -1) >=
          (test.requiredPercentage ?? 70);
    }
    return status;
  }, [firestoreTests, resultsByTestId]);

  // Фильтруем тесты в зависимости от rubricFilter и course
  const filteredTests = useMemo(() => {
    let filtered = firestoreTests;

    // Фильтр по курсу
    filtered = filtered.filter((test) => {
      // Если у теста нет поля course, считаем его тестом психологии развития (обратная совместимость)
      const testCourse = test.course || 'development';
      return testCourse === currentCourse && hasCourseAccess(testCourse);
    });

    // Фильтр по рубрике
    if (rubricFilter === 'full-course') {
      filtered = filtered.filter((test) => test.rubric === 'full-course');
    } else {
      filtered = filtered.filter((test) => test.rubric !== 'full-course');
    }

    if (rubricFilter === 'age-periods') {
      // Тесты по занятиям — в порядке занятий курса
      const lessonOrder = new Map(lessons.map((lesson, index) => [lesson.id, lesson.order ?? index]));
      return sortTestsByLessonOrder(filtered, lessonOrder);
    }

    return filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [firestoreTests, rubricFilter, currentCourse, lessons, hasCourseAccess]);

  const testChains = useMemo(() => buildTestChains(filteredTests), [filteredTests]);

  // Скелетоны держим, пока не готовы и список, и результаты (грузятся параллельно) —
  // иначе замки на тестах с prerequisite мигали бы locked → unlocked.
  const showLoading = loadingTests || loadingResults;

  // Placeholder-карточки («Скоро») показываем только когда в категории ещё нет
  // ни одного реального теста. Появился хоть один — заглушки прячутся.
  const showPlaceholders =
    rubricFilter === 'full-course' && !showLoading && testChains.length === 0;

  // Страница всегда в контексте курса: если курс не выбран и нет ?course=,
  // отправляем в «Дом», чтобы студент зашёл через intro-страницу курса.
  if (!coursesLoading && !currentCourse && !courseParam) {
    return <Navigate to="/home" replace />;
  }

  const requestedCourse = courseParam || currentCourse;
  if (requestedCourse && !hasCourseAccess(requestedCourse)) {
    return <div className="p-8 text-center">Тесты недоступны. Проверьте доступ к курсу.</div>;
  }
  if (courseParam && courseParam !== currentCourse) return <LoadingSkeleton />;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 py-12 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl p-8 mb-6">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-4xl">{pageConfig.icon}</span>
            <h1 className="text-3xl font-bold text-gray-900">{pageConfig.title}</h1>
          </div>
          <p className="text-gray-600 mb-6">{pageConfig.description}</p>

          <div
            className={`p-4 bg-${pageConfig.tipColor}-50 border border-${pageConfig.tipColor}-200 rounded-lg`}
          >
            <p className={`text-sm text-${pageConfig.tipColor}-800`}>
              💡 <strong>Совет:</strong> {pageConfig.tipText}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Тесты из Firestore */}
          {showLoading ? (
            <>
              <LoadingSkeleton />
              <LoadingSkeleton />
            </>
          ) : testChains.length === 0 ? (
            <EmptyState rubricFilter={rubricFilter} />
          ) : (
            testChains.map((chain) => (
              <TestCard
                key={chain.root.id}
                chain={chain}
                testUnlockStatus={testUnlockStatus}
                resultsByTestId={resultsByTestId}
              />
            ))
          )}

          {/* Заглушки для full-course */}
          {showPlaceholders &&
            COURSE_TESTS.map((test) => <PlaceholderCard key={test.id} test={test} />)}
        </div>
      </div>
    </div>
  );
}

// Export memoized version
export const TestsPage = memo(TestsPageComponent);

// Вспомогательные компоненты, мемоизированные для оптимизации
const LoadingSkeleton = memo(function LoadingSkeleton() {
  return (
    <div className="relative bg-white border-2 rounded-xl p-6 animate-pulse border-gray-200">
      <div className="w-16 h-16 bg-gray-200 rounded-xl mb-4" />
      <div className="h-6 bg-gray-200 rounded w-3/4 mb-2" />
      <div className="h-4 bg-gray-200 rounded w-full mb-4" />
      <div className="h-4 bg-gray-200 rounded w-1/2" />
    </div>
  );
});

const EmptyState = memo(function EmptyState({
  rubricFilter,
}: {
  rubricFilter: 'full-course' | 'age-periods';
}) {
  if (rubricFilter === 'full-course') {
    return (
      <div className="relative bg-white border-2 rounded-xl p-6 text-gray-500">
        Нет опубликованных тестов.
      </div>
    );
  }

  return (
    <div className="col-span-2 text-center py-12">
      <div className="text-6xl mb-4">📚</div>
      <p className="text-xl font-semibold text-gray-700 mb-2">
        Тесты по возрастным периодам скоро появятся
      </p>
      <p className="text-gray-500">
        Мы работаем над созданием тестов для каждого возрастного периода
      </p>
    </div>
  );
});

const PlaceholderCard = memo(function PlaceholderCard({ test }: { test: LegacyTest }) {
  const baseContent = (
    <>
      {!test.active && (
        <div className="absolute top-4 right-4">
          <span className="inline-flex items-center px-3 py-1 bg-yellow-100 text-yellow-800 rounded-full text-xs font-semibold">
            Скоро
          </span>
        </div>
      )}

      <div
        className={`inline-flex items-center justify-center w-16 h-16 rounded-xl bg-gradient-to-br ${test.color} text-4xl mb-4 shadow-md`}
      >
        {test.icon}
      </div>

      <h3 className="text-xl font-bold text-gray-900 mb-2">{test.title}</h3>
      <p className="text-sm text-gray-600 mb-4">{test.description}</p>

      <div className="flex items-center gap-4 text-sm text-gray-500 mb-3">
        {test.questionCount && (
          <div className="flex items-center gap-1">
            <span>📋</span>
            <span>{test.questionCount} вопросов</span>
          </div>
        )}
        {test.duration && (
          <div className="flex items-center gap-1">
            <span>⏱️</span>
            <span>{test.duration}</span>
          </div>
        )}
      </div>

      {!test.active && (
        <div className="absolute inset-0 bg-gray-50/50 rounded-xl backdrop-blur-[1px] cursor-not-allowed" />
      )}
    </>
  );

  if (test.active && test.link) {
    return (
      <div className="relative bg-white border-2 rounded-xl p-6 transition-all duration-300 border-gray-200 hover:border-blue-400 hover:shadow-lg">
        <Link to={test.link} className="block">
          {baseContent}
        </Link>
      </div>
    );
  }

  return (
    <div className="relative bg-white border-2 rounded-xl p-6 transition-all duration-300 border-gray-200 opacity-60 min-h-[280px]">
      {baseContent}
    </div>
  );
});
