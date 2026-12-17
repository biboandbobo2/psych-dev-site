import { QuestionFeedbackForm } from '../components/tests/QuestionFeedbackForm';
import { useState, useEffect, useMemo, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { getTestById } from '../lib/tests';
import { isTestUnlocked } from '../lib/testAccess';
import { getTestResults } from '../lib/testResults';
import type { TestResult } from '../types/testResults';
import type { Test, QuestionAnswer, TestAppearance } from '../types/tests';
import { mergeAppearance, createGradient, hexToRgba } from '../utils/testAppearance';
import { shuffleArray } from '../utils/array';
import { isFirstLevelTest } from '../utils/testRevealPolicy';
import { useTestProgress } from '../hooks/useTestProgress';
import { useAnswerValidation } from '../hooks/useAnswerValidation';
import { useQuestionNavigation } from '../hooks/useQuestionNavigation';
import { TestIntroScreen } from '../components/tests/TestIntroScreen';
import { TestQuestionScreen } from '../components/tests/TestQuestionScreen';
import { TestResultsScreen } from '../components/tests/TestResultsScreen';
import { debugError } from '../lib/debug';

export default function DynamicTest() {
  const { testId } = useParams<{ testId: string }>();
  const { user } = useAuth();
  return <DynamicTestContent key={`${testId}:${user?.uid}`} testId={testId} />;
}

function DynamicTestContent({ testId }: { testId: string | undefined }) {
  const { user, hasCourseAccess } = useAuth();

  // Загрузка теста
  const [test, setTest] = useState<Test | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // История попыток, загруженная параллельно с тестом; после прохождения сбрасывается,
  // чтобы вводный экран при повторе показал и новую попытку
  const [prefetchedHistory, setPrefetchedHistory] = useState<TestResult[] | undefined>();

  // Хуки для управления состоянием теста
  const allowedTest = test && hasCourseAccess(test.course || 'development') ? test : null;
  const testProgress = useTestProgress({ test: allowedTest, user });
  const answerValidation = useAnswerValidation({
    currentQuestion: testProgress.currentQuestion,
    testRevealPolicy: test?.defaultRevealPolicy,
    onScoreIncrement: testProgress.incrementScore,
  });
  const questionNavigation = useQuestionNavigation({
    moveToNextQuestion: testProgress.moveToNextQuestion,
    finishTest: testProgress.finishTest,
    resetAnswerState: answerValidation.resetAnswerState,
  });

  const { handleRestart } = testProgress;
  const { resetAnswerState } = answerValidation;

  // Отменяем устаревшие ответы при смене пользователя, теста или прав.
  useEffect(() => {
    let cancelled = false;
    handleRestart();
    resetAnswerState();
    const loadTest = async () => {
      setTest(null);
      setPrefetchedHistory(undefined);
      setError(null);
      setLoading(true);
      if (!testId || !user) {
        setError(!testId ? 'ID теста не указан' : 'Войдите, чтобы пройти тест');
        setLoading(false);
        return;
      }
      try {
        const loadedTest = await getTestById(testId);
        if (cancelled) return;
        if (!loadedTest) {
          setError('Тест не найден');
          return;
        }
        if (loadedTest.status !== 'published' || !hasCourseAccess(loadedTest.course || 'development')) {
          setError('Тест недоступен. Проверьте доступ к курсу.');
          return;
        }
        if (loadedTest.prerequisiteTestId) {
          const unlocked = await isTestUnlocked(user.uid, loadedTest.prerequisiteTestId, loadedTest.requiredPercentage ?? 70);
          if (cancelled) return;
          if (!unlocked) {
            setError(`Тест заблокирован. Пройдите предыдущий уровень с результатом ≥${loadedTest.requiredPercentage ?? 70}%`);
            return;
          }
        }
        const history = await getTestResults(user.uid, testId).catch((historyError) => {
          debugError('Не удалось заранее загрузить историю теста:', historyError);
          return undefined;
        });
        if (cancelled) return;
        setPrefetchedHistory(history);
        setTest(loadedTest);
      } catch (err) {
        if (cancelled) return;
        debugError('Ошибка загрузки теста:', err);
        setError((err as { code?: string })?.code === 'permission-denied'
          ? 'Тест недоступен. Проверьте доступ к курсу.'
          : 'Не удалось загрузить тест');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadTest();
    return () => { cancelled = true; };
  }, [testId, user, hasCourseAccess, handleRestart, resetAnswerState]);

  useEffect(() => {
    if (testProgress.finished) setPrefetchedHistory(undefined);
  }, [testProgress.finished]);

  // Определяем URL для возврата в зависимости от рубрики теста
  const backUrl = useMemo(() => {
    if (!test) return '/tests';
    return test.rubric === 'full-course' ? '/tests' : '/tests-lesson';
  }, [test]);

  // Перемешивание вариантов ответов
  const displayedAnswers = useMemo(() => {
    const currentQuestion = testProgress.currentQuestion;
    if (!currentQuestion) return [];
    if (!currentQuestion.shuffleAnswers) return currentQuestion.answers;
    return shuffleArray(currentQuestion.answers);
    // намеренно гранулярные deps: перемешивать варианты только при смене вопроса,
    // а не при каждом апдейте прогресса
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    testProgress.currentQuestion?.id,
    testProgress.currentQuestion?.shuffleAnswers,
    testProgress.currentQuestion?.answers,
  ]);

  const appearance: TestAppearance = mergeAppearance(test?.appearance);

  const pageBackgroundStyle: CSSProperties = {
    backgroundImage: createGradient(
      appearance.backgroundGradientFrom,
      appearance.backgroundGradientTo,
      appearance.resolvedTheme?.background
    ),
  };

  const accentGradientStyle: CSSProperties = {
    backgroundImage: createGradient(
      appearance.accentGradientFrom,
      appearance.accentGradientTo,
      appearance.resolvedTheme?.primary
    ),
  };

  const badgeGradientStyle: CSSProperties = {
    backgroundImage: createGradient(
      appearance.badgeGradientFrom || appearance.accentGradientFrom,
      appearance.badgeGradientTo || appearance.accentGradientTo,
      appearance.resolvedTheme?.badge
    ),
  };

  const accentColor = appearance.accentGradientFrom || '#7c3aed';
  const infoBoxStyle: CSSProperties = {
    borderColor: accentColor,
    backgroundColor: hexToRgba(accentColor, 0.12),
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 px-4 py-12">
        <div className="mx-auto max-w-3xl text-center">
          <div className="animate-pulse space-y-4">
            <div className="mx-auto h-12 w-64 rounded-lg bg-gray-200" />
            <div className="mx-auto h-8 w-48 rounded-lg bg-gray-200" />
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error || !test || !allowedTest) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 px-4 py-12">
        <div className="mx-auto max-w-3xl">
          <div className="rounded-2xl border-2 border-red-200 bg-white p-8 text-center shadow-lg">
            <div className="mb-4 text-6xl">❌</div>
            <h1 className="mb-2 text-2xl font-bold text-gray-900">{error || 'Тест недоступен. Проверьте доступ к курсу.'}</h1>
            <Link
              to="/tests"
              className="mt-4 inline-block rounded-lg bg-blue-600 px-6 py-3 text-white transition hover:bg-blue-700"
            >
              ← Вернуться к тестам
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Start screen
  if (!testProgress.started) {
    return (
      <TestIntroScreen
        test={test}
        appearance={appearance}
        totalQuestions={testProgress.totalQuestions}
        backUrl={backUrl}
        pageBackgroundStyle={pageBackgroundStyle}
        accentGradientStyle={accentGradientStyle}
        badgeGradientStyle={badgeGradientStyle}
        infoBoxStyle={infoBoxStyle}
        accentColor={accentColor}
        onStart={testProgress.handleStart}
        user={user}
        testId={testId!}
        initialHistory={prefetchedHistory}
      />
    );
  }

  // Finish screen
  if (testProgress.finished) {
    return (
      <TestResultsScreen
        test={test}
        appearance={appearance}
        score={testProgress.score}
        totalQuestions={testProgress.totalQuestions}
        backUrl={backUrl}
        pageBackgroundStyle={pageBackgroundStyle}
        accentGradientStyle={accentGradientStyle}
        badgeGradientStyle={badgeGradientStyle}
        infoBoxStyle={infoBoxStyle}
        accentColor={accentColor}
        onRestart={testProgress.handleRestart}
        user={user}
        testId={testId!}
      />
    );
  }

  // Question screen
  if (!testProgress.currentQuestion) {
    return <div>Вопрос не найден</div>;
  }

  return (
    <TestQuestionScreen
      currentQuestion={testProgress.currentQuestion}
      displayedAnswers={displayedAnswers}
      currentQuestionIndex={testProgress.currentQuestionIndex}
      totalQuestions={testProgress.totalQuestions}
      score={testProgress.score}
      progress={testProgress.progress}
      appearance={appearance}
      pageBackgroundStyle={pageBackgroundStyle}
      accentGradientStyle={accentGradientStyle}
      accentColor={accentColor}
      selectedAnswer={answerValidation.selectedAnswer}
      answerState={answerValidation.answerState}
      showExplanation={answerValidation.showExplanation}
      shouldRevealCorrectAnswer={answerValidation.shouldRevealCorrectAnswer}
      effectiveRevealPolicy={answerValidation.effectiveRevealPolicy}
      canShowPostTestAnswerNote={isFirstLevelTest(test)}
      attemptCount={answerValidation.attemptCount}
      feedback={
        <QuestionFeedbackForm
          key={`${test.id}:${testProgress.currentQuestionIndex}`}
          test={test}
          questionIndex={testProgress.currentQuestionIndex}
          displayedAnswers={displayedAnswers}
          selectedAnswer={answerValidation.selectedAnswer}
        />
      }
      onAnswer={answerValidation.handleAnswer}
      onNext={questionNavigation.handleNext}
      onRetry={answerValidation.retryAnswer}
    />
  );
}
