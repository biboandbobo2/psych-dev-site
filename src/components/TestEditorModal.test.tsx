import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestEditorModal } from './TestEditorModal';

const auth = vi.hoisted(() => ({
  user: { uid: 'author-a' } as { uid: string } | null,
  isSuperAdmin: false,
}));

vi.mock('../auth/AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock('../routes', () => ({ ROUTE_BY_PERIOD: {} }));
vi.mock('./TestEditorForm', () => ({
  TestEditorForm: ({ testId, defaultCourse }: { testId: string | null; defaultCourse: string }) =>
    <div>Форма {testId ?? 'нового'} {defaultCourse}</div>,
}));
vi.mock('./tests/modal/hooks/useTestsList', () => ({
  useTestsList: (course: string) => ({
    tests: [{
      id: 'allowed', title: 'Доступный тест', course, rubric: 'full-course',
      questionCount: 1, status: 'draft', createdAt: new Date(), updatedAt: new Date(),
    }],
    loading: false, error: null, nextLevelCache: {}, refreshTests: vi.fn(),
  }),
}));
vi.mock('./tests/modal/hooks/useTestsFilters', () => ({
  useTestsFilters: () => ({
    filters: { query: '', statuses: [], rubric: 'all', sort: 'updated-desc' },
    handlers: {}, filterOpen: false,
  }),
}));
vi.mock('./tests/modal/hooks/useTestImportExport', () => ({
  useTestImportExport: () => ({ clearImportedTest: vi.fn() }),
}));
vi.mock('./tests/modal/hooks/useTestDelete', () => ({
  useTestDelete: () => ({ handleRequestDelete: vi.fn() }),
}));
vi.mock('./tests/modal/components', () => ({
  TestsListHeader: () => null,
  TestsListTable: ({ onSelectTest }: { onSelectTest: (id: string) => void }) => <>
    <button onClick={() => onSelectTest('allowed')}>Открыть доступный</button>
    <button onClick={() => onSelectTest('foreign')}>Попытка чужого</button>
  </>,
  TestsFilterPanel: () => null,
  FilterButton: () => null,
  TestDeleteConfirmDialog: () => null,
}));

describe('TestEditorModal', () => {
  beforeEach(() => {
    auth.user = { uid: 'author-a' };
    auth.isSuperAdmin = false;
  });

  it('не открывает тест вне списка', () => {
    render(<TestEditorModal onClose={vi.fn()} defaultCourse="external-x" />);
    fireEvent.click(screen.getByText('Попытка чужого'));
    expect(screen.queryByText(/Форма/)).toBeNull();
    fireEvent.click(screen.getByText('Открыть доступный'));
    expect(screen.getByText('Форма allowed external-x')).toBeTruthy();
  });

  it('закрывает открытую форму при смене курса или пользователя', () => {
    const onClose = vi.fn();
    const { rerender } = render(<TestEditorModal onClose={onClose} defaultCourse="external-x" />);
    fireEvent.click(screen.getByText('Открыть доступный'));
    rerender(<TestEditorModal onClose={onClose} defaultCourse="clinical" />);
    expect(screen.queryByText(/Форма/)).toBeNull();
    fireEvent.click(screen.getByText('Открыть доступный'));
    auth.user = { uid: 'author-b' };
    rerender(<TestEditorModal onClose={onClose} defaultCourse="clinical" />);
    expect(screen.queryByText(/Форма/)).toBeNull();
    auth.user = null;
    rerender(<TestEditorModal onClose={onClose} defaultCourse="clinical" />);
    expect(screen.queryByText('Управление тестами')).toBeNull();
  });
});
