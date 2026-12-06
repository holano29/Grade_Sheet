import { yearSectionLabel } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { Button } from '../components/ui';

export function ArchivedPage() {
  const state = useGradeStore();
  const years = state.years.filter((year) => year.archived);
  const classes = state.classes.filter((cls) => cls.archived);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-5 py-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brass">Records</p>
        <h2 className="font-display text-4xl">Archived classes</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">Archived years and classes stay in the grade book. Restore one to put it back on the classes page.</p>
      </div>

      <section className="space-y-3">
        <h3 className="font-display text-2xl">Classes</h3>
        {classes.length ? classes.map((cls) => {
          const term = state.terms.find((item) => item.id === cls.term_id);
          const year = state.years.find((item) => item.id === term?.academic_year_id);
          const section = state.yearSections.find((item) => item.id === cls.year_section_id);
          return (
            <article key={cls.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
              <div>
                <p className="text-[11px] uppercase tracking-[0.14em] text-brass">{[year?.name, term?.name].filter(Boolean).join(' · ')}</p>
                <h4 className="font-display text-2xl">{cls.subject_code}</h4>
                <p className="text-sm">{cls.subject_title}</p>
                <p className="mt-1 text-xs text-muted">{section ? yearSectionLabel(section) : cls.section}</p>
              </div>
              <Button variant="primary" onClick={() => void state.restoreClass(cls.id)}>Restore</Button>
            </article>
          );
        }) : <p className="text-sm text-muted">No archived classes.</p>}
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-2xl">Years</h3>
        {years.length ? years.map((year) => {
          const termIds = new Set(state.terms.filter((term) => term.academic_year_id === year.id).map((term) => term.id));
          const count = state.classes.filter((cls) => termIds.has(cls.term_id) && !cls.archived).length;
          return (
            <article key={year.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
              <div>
                <h4 className="font-display text-2xl">{year.name}</h4>
                <p className="text-sm text-muted">{count} class{count === 1 ? '' : 'es'} return with this year.</p>
              </div>
              <Button variant="primary" onClick={() => void state.restoreYear(year.id)}>Restore</Button>
            </article>
          );
        }) : <p className="text-sm text-muted">No archived years.</p>}
      </section>
    </div>
  );
}
