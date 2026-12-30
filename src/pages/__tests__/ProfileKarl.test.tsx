import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Profile from '../Profile';

const state = vi.hoisted(() => ({ email: 'biboandbobo2@gmail.com', emailVerified: true }));
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ user: { ...state, uid: 'owner', metadata: {} }, loading: false }),
}));
vi.mock('../../components/profile', () => ({
  ProfileSideNav: ({ groups }: { groups: { items: { label: string }[] }[] }) => (
    <nav>
      {groups.flatMap((group) => group.items.map((item) => <span key={item.label}>{item.label}</span>))}
    </nav>
  ),
  FeaturedCoursesSection: () => null,
  GeminiKeySection: () => null,
  SearchHistorySection: () => null,
  StudyDefaultsSection: () => null,
  useProfileStatuses: () => ({}),
}));
vi.mock('../../features/achievements', () => ({
  AchievementsSection: () => <div>Достижения</div>,
  useAchievements: () => ({ result: null, loading: false }),
}));
vi.mock('../lazy', () => ({ Karl: () => <div>Содержимое Карла</div> }));

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Profile />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  state.email = 'biboandbobo2@gmail.com';
  state.emailVerified = true;
});
describe('Карл в профиле', () => {
  it('открывает вкладку владельцу без бокового меню и с выходом в кабинет', () => {
    show('/profile?tab=karl');
    expect(screen.getByText('Содержимое Карла')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Личный кабинет/ })).toHaveAttribute('href', '/profile');
  });
  it('не показывает вкладку другому пользователю', () => {
    state.email = 'other@example.com';
    show('/profile?tab=karl');
    expect(screen.queryByText('Содержимое Карла')).not.toBeInTheDocument();
    expect(screen.queryByText('Карл')).not.toBeInTheDocument();
  });
  it('не показывает вкладку без подтверждённого адреса', () => {
    state.emailVerified = false;
    show('/profile?tab=karl');
    expect(screen.queryByText('Содержимое Карла')).not.toBeInTheDocument();
    expect(screen.queryByText('Карл')).not.toBeInTheDocument();
  });
});
