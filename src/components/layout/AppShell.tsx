import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { useStore } from 'zustand';
import { Archive, BookOpen, CalendarCheck, MessageSquare, Redo2, Settings, SlidersHorizontal, Table2, Undo2, Users } from 'lucide-react';
import { storageLabel } from '../../db/database';
import { categoriesInPeriod, categoriesOf } from '../../engine/gradeCalculator';
import { useGradeStore } from '../../store/useGradeStore';
import { CategoryIcon } from '../CategoryIcon';
import { Button } from '../ui';
import { DarkModeToggle } from '../AppearanceControls';
import { ExportModal } from './ExportModal';

const PERIOD_MARKS = ['#9dc8ff', '#f3c56b', '#8ee0c2', '#f3a8c4', '#cbb8ff', '#8fd4ea'];

export function AppShell() {
  const navigate = useNavigate();
  const match = useMatch('/class/:classId/*');
  const classId = match?.params.classId;
  const state = useGradeStore();
  const past = useStore(useGradeStore.temporal, (temporal) => temporal.pastStates.length);
  const future = useStore(useGradeStore.temporal, (temporal) => temporal.futureStates.length);
  const [navOpen, setNavOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const categories = classId ? categoriesOf(state.nodes, classId) : [];

  useEffect(() => {
    void state.init();
  }, [state.init]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select') && !target.closest('[data-grid]')) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        void state.undo();
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        void state.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.undo, state.redo]);

  if (!state.ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper px-6">
        <div className="max-w-md text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brass">Grade Sheet</p>
          <h1 className="mt-2 font-display text-4xl">{state.bootError ? 'The grade book did not open' : 'Opening the grade book'}</h1>
          <p className="mt-3 text-sm text-muted">{state.bootError ?? 'Setting up the local record…'}</p>
          {state.bootError ? <Button className="mt-4" variant="primary" onClick={() => void state.init()}>Try again</Button> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-paper text-ink">
      {navOpen ? <button className="fixed inset-0 z-20 bg-ink/40 lg:hidden" aria-label="Close navigation" onClick={() => setNavOpen(false)} /> : null}
      <aside className={`${navOpen ? 'translate-x-0' : '-translate-x-full'} fixed z-30 flex h-full w-[272px] flex-col bg-sidebar text-sidebar-ink transition lg:static lg:translate-x-0`}>
        <div className="border-b border-white/10 px-5 py-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-sidebar-muted">Local grade book</p>
          <h1 className="font-display text-3xl leading-none">Grade Sheet</h1>
        </div>
        <nav className="min-h-0 flex-1 space-y-1 overflow-auto px-3 py-4" onClick={() => setNavOpen(false)}>
          <SideLink to="/" icon={<BookOpen size={18} />} label="Classes" />
          {classId && state.classRecord ? (
            <>
              <p className="px-3 pb-1 pt-4 text-[11px] uppercase tracking-[0.14em] text-sidebar-muted">
                {state.classRecord.subject_code} · {state.classRecord.section}
              </p>
              <SideLink to={`/class/${classId}/overview`} icon={<Table2 size={18} />} label="Overview" />
              {state.periods.length ? state.periods.map((period, index) => {
                const homeId = state.periods[0]?.id ?? period.id;
                const groups = categoriesInPeriod(state.nodes, classId, period.id, homeId);
                const mark = PERIOD_MARKS[index % PERIOD_MARKS.length];
                return (
                  <section key={period.id} className="mt-3 rounded-lg bg-white/[0.06] px-2 py-2" style={{ boxShadow: `inset 4px 0 0 ${mark}` }}>
                    <div className="flex items-center gap-2 px-1.5 py-1">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: mark }} />
                      <span className="min-w-0 flex-1 truncate text-lg font-semibold leading-tight" style={{ color: mark }}>{period.name}</span>
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: mark, color: '#102033' }}>{period.weight_percentage}%</span>
                    </div>
                    <div className="ml-3 mt-1 space-y-0.5 border-l-2 pl-1.5" style={{ borderColor: mark }}>
                      {groups.length ? groups.map((category) => (
                        <SideLink
                          key={category.id}
                          to={`/class/${classId}/category/${category.id}`}
                          label={category.title}
                          end
                          icon={<CategoryIcon name={category.icon} title={category.title} />}
                        />
                      )) : <p className="px-3 py-1.5 text-sm text-sidebar-muted">No component groups</p>}
                    </div>
                  </section>
                );
              }) : categories.map((category) => (
                <SideLink
                  key={category.id}
                  to={`/class/${classId}/category/${category.id}`}
                  label={category.title}
                  end
                  icon={<CategoryIcon name={category.icon} title={category.title} />}
                />
              ))}
              <SideLink to={`/class/${classId}/attendance`} icon={<CalendarCheck size={18} />} label="Attendance" />
              <SideLink to={`/class/${classId}/recitation`} icon={<MessageSquare size={18} />} label="Recitation" />
              <SideLink to={`/class/${classId}/students`} icon={<Users size={18} />} label="Students" />
              <SideLink to={`/class/${classId}/settings`} icon={<SlidersHorizontal size={18} />} label="Class settings" />
            </>
          ) : (
            <div className="px-3 pt-4">
              {state.classes.filter((cls) => {
                if (cls.archived) return false;
                const term = state.terms.find((item) => item.id === cls.term_id);
                const year = state.years.find((item) => item.id === term?.academic_year_id);
                return !year?.archived;
              }).slice(0, 8).map((cls) => (
                <button key={cls.id} className="block w-full truncate rounded-md px-2 py-1.5 text-left text-sm text-sidebar-ink hover:bg-white/10" onClick={() => navigate(`/class/${cls.id}/overview`)}>
                  {cls.subject_code} · {cls.section}
                </button>
              ))}
            </div>
          )}
        </nav>
        <div className="shrink-0 border-t border-white/10 px-3 py-3" onClick={() => setNavOpen(false)}>
          <SideLink to="/archived" icon={<Archive size={18} />} label="Archived classes" />
          <SideLink to="/settings" icon={<Settings size={18} />} label="Settings" />
          <p className="px-3 pt-3 text-xs text-sidebar-muted">{storageLabel()}</p>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 border-b border-line bg-surface px-3">
          <Button className="lg:hidden" onClick={() => setNavOpen(true)}>Menu</Button>
          <div className="min-w-0 flex-1 truncate text-base text-muted">
            {state.classRecord ? `${state.classRecord.subject_title} · ${state.term?.name ?? ''}` : state.schoolName || 'Classes'}
          </div>
          <Button aria-label="Undo" disabled={!past} onClick={() => void state.undo()}><Undo2 size={16} /> Undo</Button>
          <Button aria-label="Redo" disabled={!future} onClick={() => void state.redo()}><Redo2 size={16} /> Redo</Button>
          <DarkModeToggle compact />
          <Button variant="primary" disabled={!state.classRecord} onClick={() => setExportOpen(true)}>Export</Button>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
      {state.flash ? (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl bg-accent px-4 py-3 text-sm text-on-accent shadow-card">
          {state.flash}
        </div>
      ) : null}
      {state.confirm ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4">
          <div role="dialog" className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-card">
            <p className="text-sm leading-6">{state.confirm.message}</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button onClick={() => state.answer(false)}>Cancel</Button>
              <Button variant="primary" onClick={() => state.answer(true)}>{state.confirm.confirmLabel}</Button>
            </div>
          </div>
        </div>
      ) : null}
      <ExportModal open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}

function SideLink({ to, label, icon, end = false }: { to: string; label: string; icon?: ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end || to === '/'}
      className={({ isActive }) => `flex items-center gap-2 rounded-md px-3 py-2 text-base ${isActive ? 'bg-white/10 text-white' : 'text-sidebar-ink hover:bg-white/10'}`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </NavLink>
  );
}
