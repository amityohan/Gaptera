import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { PublicOnlyRoute } from './components/auth/PublicOnlyRoute';
import { AppShell } from './components/layout/AppShell';
import { AuthLayout } from './components/layout/AuthLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LearningSessionPage } from './pages/LearningSessionPage';
import { LoginPage } from './pages/LoginPage';
import { MaterialDetailPage } from './pages/MaterialDetailPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { MemoryPalacePage } from './pages/MemoryPalacePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProgressPage } from './pages/ProgressPage';
import { RegisterPage } from './pages/RegisterPage';
import { RevisionPage } from './pages/RevisionPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubjectDetailPage } from './pages/SubjectDetailPage';
import { SubjectsPage } from './pages/SubjectsPage';

const MemoryPalaceRoomPage = lazy(
  () => import('./pages/MemoryPalaceRoomPage'),
);

function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="subjects" element={<SubjectsPage />} />
          <Route path="subjects/:id" element={<SubjectDetailPage />} />
          <Route path="materials" element={<MaterialsPage />} />
          <Route path="materials/:id" element={<MaterialDetailPage />} />
          <Route path="revision" element={<RevisionPage />} />
          <Route
            path="learn/session/:sessionId"
            element={<LearningSessionPage />}
          />
          <Route path="memory-palace" element={<MemoryPalacePage />} />
          <Route
            path="memory-palace/:materialId"
            element={
              <Suspense
                fallback={
                  <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface p-8 text-center text-sm text-text-secondary">
                    Loading 3D Memory Palace…
                  </div>
                }
              >
                <MemoryPalaceRoomPage />
              </Suspense>
            }
          />
          <Route path="progress" element={<ProgressPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

export default App;
