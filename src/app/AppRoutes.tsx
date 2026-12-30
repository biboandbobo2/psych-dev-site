import { Suspense, type ReactNode } from 'react';
import { Routes, Route, Navigate, Location, useLocation, useParams } from 'react-router-dom';
import RequireAuth from '../auth/RequireAuth';
import RequireAdmin from '../auth/RequireAdmin';
import RequireCoAdmin from '../auth/RequireCoAdmin';
import Login from '../pages/Login';
import { useAuthStore } from '../stores/useAuthStore';
import {
  HomePage,
  IconographyPage,
  Admin,
  CoAdmin,
  AdminArchive,
  AdminUsers,
  AdminContent,
  AdminContentEdit,
  AdminTopics,
  AdminBooks,
  MigrateTopics,
  Profile,
  Notes,
  Timeline,
  DisorderTable,
  TimelineAutomation,
  DynamicTest,
  TestsPage,
  ResearchPage,
  DynamicPeriodPage,
  FeaturesPage,
  AboutPage,
  CourseIntroPage,
  AdminCourseIntro,
  AdminAnnouncements,
  AdminExams,
  AdminTelemetry,
  AuthorCabinet,
  AdminLectureQuestions,
  AdminCourseStudents,
  AdminPagesList,
  AdminAboutPageEditor,
  AdminProjectPageEditor,
  PaletteDebug,
  HomeV2Debug,
  WarmSprings2Page,
  VozrastLandingPage,
  RetrainingLandingPage,
  DynamicProjectPage,
  BookingSectionLayout,
  BookingPage,
  BookingAccountPage,
  BookingPhotosPage,
  BookingPricingPage,
  BookingDirectionsPage,
} from '../pages/lazy';
import { PageLoader } from '../components/ui';
import { ErrorState, EmptyState } from '../shared/ui/states';
import { ROUTE_CONFIG, CLINICAL_ROUTE_CONFIG, GENERAL_ROUTE_CONFIG, NOT_FOUND_REDIRECT } from '../routes';
import { PeriodPage } from '../pages/PeriodPage';
import NotFound from './NotFound';
import DynamicCoursePeriodPage from '../pages/DynamicCoursePeriodPage';
import type { Period, ClinicalTopic, GeneralTopic } from '../types/content';

export interface CourseDataStatus {
  loading: boolean;
  error: string | null;
}

interface AppRoutesProps {
  location: Location;
  periodMap: Map<string, Period>;
  clinicalTopicsMap: Map<string, ClinicalTopic>;
  generalTopicsMap: Map<string, GeneralTopic>;
  periodsStatus: CourseDataStatus;
  clinicalStatus: CourseDataStatus;
  generalStatus: CourseDataStatus;
  isSuperAdmin: boolean;
  isCoAdmin: boolean;
}

// LS-2: загрузка/ошибки/пустота курс-данных скоупятся курсовыми страницами,
// а не всем приложением — /home, /booking и админка их не ждут.
function KarlRedirect() {
  const location = useLocation();
  return <Navigate to="/profile?tab=karl" state={location.state} replace />;
}

function CourseDataBoundary({
  status,
  empty = false,
  children,
}: {
  status: CourseDataStatus;
  empty?: boolean;
  children: ReactNode;
}) {
  if (status.loading) return <PageLoader />;
  if (status.error) return <ErrorState message={status.error} />;
  if (empty) return <EmptyState />;
  return <>{children}</>;
}

function AdminLanding() {
  const isSuperAdmin = useAuthStore((state) => state.isSuperAdmin);
  // Super-admin как и раньше уходит в общую панель; админ курса получает
  // кабинет автора — сводку по своим курсам.
  if (isSuperAdmin) return <Navigate to="/superadmin" replace />;
  return <AuthorCabinet />;
}

function DynamicCourseIntroRoute() {
  const { courseId } = useParams<{ courseId: string }>();
  if (!courseId) return <Navigate to="/home" replace />;
  return <CourseIntroPage courseId={courseId} />;
}

export function AppRoutes({ location, periodMap, clinicalTopicsMap, generalTopicsMap, periodsStatus, clinicalStatus, generalStatus, isSuperAdmin, isCoAdmin }: AppRoutesProps) {
  const canEditPages = isSuperAdmin || isCoAdmin;
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/iconography/*" element={<IconographyPage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/homepage" element={<Navigate to="/home" replace />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/warm_springs2" element={<WarmSprings2Page />} />
        <Route path="/vozrast" element={<VozrastLandingPage />} />
        <Route
          path="/academy/retraining-psychologist-consultant-belgrade"
          element={<RetrainingLandingPage city="belgrade" />}
        />
        <Route
          path="/academy/retraining-psychologist-consultant-tbilisi"
          element={<RetrainingLandingPage city="tbilisi" />}
        />
        <Route path="/projects/:slug" element={<DynamicProjectPage />} />
        <Route path="/booking" element={<BookingSectionLayout />}>
          <Route index element={<BookingPage />} />
          <Route path="account" element={<BookingAccountPage embedded />} />
          <Route path="photos" element={<BookingPhotosPage embedded />} />
          <Route path="pricing" element={<BookingPricingPage embedded />} />
          <Route path="directions" element={<BookingDirectionsPage embedded />} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminLanding />
            </RequireAdmin>
          }
        />
        <Route
          path="/superadmin"
          element={
            <RequireAdmin>
              {isSuperAdmin ? <Admin /> : <Navigate to="/admin/content" replace />}
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/content"
          element={
            <RequireAdmin>
              <AdminContent />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/topics"
          element={
            <RequireAdmin>
              <AdminTopics />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/content/edit/:periodId"
          element={
            <RequireAdmin>
              <AdminContentEdit />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/content/course-intro/:courseId"
          element={
            <RequireAdmin>
              <AdminCourseIntro />
            </RequireAdmin>
          }
        />
        <Route
          path="/admin/announcements"
          element={
            <RequireAdmin>
              <AdminAnnouncements />
            </RequireAdmin>
          }
        />
        <Route
          path="/superadmin/exams"
          element={
            <RequireCoAdmin>
              <AdminExams />
            </RequireCoAdmin>
          }
        />
        <Route
          path="/superadmin/telemetry"
          element={
            <RequireAdmin>
              <AdminTelemetry />
            </RequireAdmin>
          }
        />
        {/* Тот же экран под «своим» адресом для админа курса: сводка
            ограничена его курсами самими rules. */}
        <Route
          path="/admin/telemetry"
          element={
            <RequireAdmin>
              <AdminTelemetry />
            </RequireAdmin>
          }
        />
        {/* Потоки переехали во вкладку страницы «Пользователи». */}
        <Route path="/admin/groups" element={<Navigate to="/admin/users?tab=streams" replace />} />
        <Route
          path="/admin/questions"
          element={
            <RequireAdmin>
              <AdminLectureQuestions />
            </RequireAdmin>
          }
        />
        {/* Свои студенты курса: админ видит только курсы из editableCourses,
            super-admin и со-админ — любой (callable пускает их так же). */}
        <Route
          path="/admin/students"
          element={
            <RequireAdmin>
              <AdminCourseStudents />
            </RequireAdmin>
          }
        />
        <Route
          path="/coadmin"
          element={
            <RequireCoAdmin>
              <CoAdmin />
            </RequireCoAdmin>
          }
        />
        <Route
          path="/superadmin/pages"
          element={
            <RequireCoAdmin>
              {canEditPages ? <AdminPagesList /> : <Navigate to="/home" replace />}
            </RequireCoAdmin>
          }
        />
        <Route
          path="/superadmin/pages/about"
          element={
            <RequireCoAdmin>
              {canEditPages ? <AdminAboutPageEditor /> : <Navigate to="/home" replace />}
            </RequireCoAdmin>
          }
        />
        <Route
          path="/superadmin/pages/projects/:slug"
          element={
            <RequireCoAdmin>
              {canEditPages ? <AdminProjectPageEditor /> : <Navigate to="/home" replace />}
            </RequireCoAdmin>
          }
        />
        {import.meta.env.DEV && <Route path="/_debug/palette" element={<PaletteDebug />} />}
        {import.meta.env.DEV && <Route path="/_debug/home-v2" element={<HomeV2Debug />} />}
        <Route
          path="/admin/books"
          element={
            <RequireAdmin>
              <AdminBooks />
            </RequireAdmin>
          }
        />
        <Route path="/profile" element={<Profile />} />
        <Route path="/karl" element={<KarlRedirect />} />
        <Route path="/development/intro" element={<CourseIntroPage courseId="development" />} />
        <Route path="/clinical/intro" element={<CourseIntroPage courseId="clinical" />} />
        <Route path="/general/intro" element={<CourseIntroPage courseId="general" />} />
        <Route path="/_timeline/automation" element={<TimelineAutomation />} />
        <Route
          path="/notes"
          element={
            <RequireAuth>
              <Notes />
            </RequireAuth>
          }
        />
        <Route
          path="/timeline"
          element={
            <RequireAuth>
              <Timeline />
            </RequireAuth>
          }
        />
        <Route
          path="/disorder-table"
          element={
            <RequireAuth>
              <DisorderTable />
            </RequireAuth>
          }
        />
        <Route
          path="/tests"
          element={
            <RequireAuth>
              <TestsPage rubricFilter="full-course" />
            </RequireAuth>
          }
        />
        <Route
          path="/tests-lesson"
          element={
            <RequireAuth>
              <TestsPage rubricFilter="age-periods" />
            </RequireAuth>
          }
        />
        <Route
          path="/research"
          element={
            <RequireAuth>
              <ResearchPage />
            </RequireAuth>
          }
        />
        <Route
          path="/tests/dynamic/:testId"
          element={
            <RequireAuth>
              <DynamicTest />
            </RequireAuth>
          }
        />
        <Route
          path="/admin/users"
          element={
            <RequireCoAdmin>
              <AdminUsers />
            </RequireCoAdmin>
          }
        />
        {isSuperAdmin && (
          <>
            <Route
              path="/admin/archive"
              element={
                <RequireAdmin>
                  <AdminArchive />
                </RequireAdmin>
              }
            />
            <Route
              path="/migrate-topics"
              element={
                <RequireAuth>
                  <MigrateTopics />
                </RequireAuth>
              }
            />
          </>
        )}
        {ROUTE_CONFIG.map((config) => (
          <Route
            key={config.path}
            path={config.path}
            element={
              <CourseDataBoundary status={periodsStatus} empty={periodMap.size === 0}>
                <PeriodPage
                  config={config}
                  period={config.periodId ? periodMap.get(config.periodId) : null}
                />
              </CourseDataBoundary>
            }
          />
        ))}
        {CLINICAL_ROUTE_CONFIG.filter((config) => config.path !== '/clinical/intro').map((config) => (
          <Route
            key={config.path}
            path={config.path}
            element={
              <CourseDataBoundary status={clinicalStatus}>
                <PeriodPage
                  config={config}
                  period={config.periodId ? clinicalTopicsMap.get(config.periodId) : null}
                />
              </CourseDataBoundary>
            }
          />
        ))}
        {GENERAL_ROUTE_CONFIG.filter((config) => config.path !== '/general/intro').map((config) => (
          <Route
            key={config.path}
            path={config.path}
            element={
              <CourseDataBoundary status={generalStatus}>
                <PeriodPage
                  config={config}
                  period={config.periodId ? generalTopicsMap.get(config.periodId) : null}
                />
              </CourseDataBoundary>
            }
          />
        ))}
        {/* Динамические роуты для занятий, созданных через админку */}
        <Route
          path="/clinical/:periodId"
          element={
            <CourseDataBoundary status={clinicalStatus}>
              <DynamicPeriodPage course="clinical" topicsMap={clinicalTopicsMap} />
            </CourseDataBoundary>
          }
        />
        <Route
          path="/general/:periodId"
          element={
            <CourseDataBoundary status={generalStatus}>
              <DynamicPeriodPage course="general" topicsMap={generalTopicsMap} />
            </CourseDataBoundary>
          }
        />
        <Route path="/course/:courseId/intro" element={<DynamicCourseIntroRoute />} />
        <Route
          path="/course/:courseId/:periodId"
          element={<DynamicCoursePeriodPage />}
        />
        <Route
          path="/:periodId"
          element={
            <CourseDataBoundary status={periodsStatus} empty={periodMap.size === 0}>
              <DynamicPeriodPage course="development" topicsMap={periodMap} />
            </CourseDataBoundary>
          }
        />
        <Route
          path="*"
          element={
            NOT_FOUND_REDIRECT ? (
              <Navigate to="/prenatal" replace />
            ) : (
              <NotFound />
            )
          }
        />
      </Routes>
    </Suspense>
  );
}
