import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DynamicTest from './DynamicTest';

const mocks = vi.hoisted(() => ({ getTest: vi.fn(), history: vi.fn(), access: vi.fn(), user: { uid: 'student' } }));
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: mocks.user, hasCourseAccess: mocks.access }) }));
vi.mock('../lib/tests', () => ({ getTestById: mocks.getTest }));
vi.mock('../lib/testResults', () => ({ getTestResults: mocks.history, saveTestResult: vi.fn() }));
vi.mock('../components/tests/TestIntroScreen', () => ({ TestIntroScreen: () => <div>Начать тест</div> }));
vi.mock('../components/tests/TestQuestionScreen', () => ({ TestQuestionScreen: () => null }));
vi.mock('../components/tests/TestResultsScreen', () => ({ TestResultsScreen: () => null }));
vi.mock('../components/tests/QuestionFeedbackForm', () => ({ QuestionFeedbackForm: () => null }));

beforeEach(() => { vi.clearAllMocks(); mocks.access.mockReturnValue(false); });
function show() {
  return render(<MemoryRouter initialEntries={['/tests/dynamic/test']}><Routes><Route path="/tests/dynamic/:testId" element={<DynamicTest />} /></Routes></MemoryRouter>);
}

describe('доступ к тесту по прямой ссылке', () => {
  it('не показывает тест и не запрашивает историю без доступа к его курсу', async () => {
    mocks.getTest.mockResolvedValue({ id: 'test', course: 'clinical', status: 'published', questions: [] });
    show();
    expect(await screen.findByText('Тест недоступен. Проверьте доступ к курсу.')).toBeTruthy();
    expect(mocks.access).toHaveBeenCalledWith('clinical');
    expect(mocks.history).not.toHaveBeenCalled();
    expect(screen.queryByText('Начать тест')).toBeNull();
  });
  it('убирает тест при отзыве доступа', async () => {
    mocks.access.mockReturnValue(true);
    mocks.getTest.mockResolvedValue({ id: 'test', course: 'clinical', status: 'published', questions: [] });
    mocks.history.mockResolvedValue([]);
    const view = show();
    expect(await screen.findByText('Начать тест')).toBeTruthy();
    mocks.access.mockReturnValue(false);
    view.rerender(<MemoryRouter initialEntries={['/tests/dynamic/test']}><Routes><Route path="/tests/dynamic/:testId" element={<DynamicTest />} /></Routes></MemoryRouter>);
    expect(screen.queryByText('Начать тест')).toBeNull();
    expect(screen.getByText('Тест недоступен. Проверьте доступ к курсу.')).toBeTruthy();
  });
  it('показывает понятный отказ при запрете чтения', async () => {
    mocks.getTest.mockRejectedValue({ code: 'permission-denied' });
    show();
    await waitFor(() => expect(screen.getByText('Тест недоступен. Проверьте доступ к курсу.')).toBeTruthy());
    expect(mocks.history).not.toHaveBeenCalled();
  });
});
