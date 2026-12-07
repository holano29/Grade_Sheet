import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { AttendancePage } from './pages/AttendancePage';
import { CategoryComponentsPage } from './pages/CategoryComponentsPage';
import { CategoryPage } from './pages/CategoryPage';
import { ClassSettingsPage } from './pages/ClassSettingsPage';
import { DashboardPage } from './pages/DashboardPage';
import { OverviewPage } from './pages/OverviewPage';
import { RecitationPage } from './pages/RecitationPage';
import { ReportsPage } from './pages/ReportsPage';
import { RosterPage } from './pages/RosterPage';
import { ArchivedPage } from './pages/ArchivedPage';
import { SettingsPage } from './pages/SettingsPage';
import { useGradeStore } from './store/useGradeStore';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="archived" element={<ArchivedPage />} />
          <Route path="class/:classId" element={<ClassGate />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<OverviewPage />} />
            <Route path="category/:categoryId" element={<CategoryPage />} />
            <Route path="category/:categoryId/components" element={<CategoryComponentsPage />} />
            <Route path="attendance" element={<AttendancePage />} />
            <Route path="recitation" element={<RecitationPage />} />
            <Route path="students" element={<RosterPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<ClassSettingsPage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

function ClassGate() {
  const { classId = '' } = useParams();
  const ready = useGradeStore((state) => state.ready);
  const activeClassId = useGradeStore((state) => state.activeClassId);
  const openClass = useGradeStore((state) => state.openClass);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready || !classId || classId === activeClassId) return;
    let cancelled = false;
    setFailed(false);
    void openClass(classId).then(() => {
      if (!cancelled && useGradeStore.getState().activeClassId !== classId) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, classId, activeClassId, openClass]);

  if (failed) {
    return (
      <p className="p-6">
        That class is not in this grade book. <a className="underline" href="/">Back to classes</a>
      </p>
    );
  }
  if (!ready || activeClassId !== classId) {
    return <p className="p-6 text-sm text-muted">Opening class…</p>;
  }
  return <Outlet />;
}
