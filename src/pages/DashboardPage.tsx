import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hoursBetween, scheduleLabel, sortSlots } from '../engine/scheduleGenerator';
import { addDaysIso, todayIso, uid, yearSectionLabel } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { ScheduleFields } from '../components/ScheduleFields';
import { Badge, Button, Field, Modal, controlClass } from '../components/ui';

export function DashboardPage() {
  const navigate = useNavigate();
  const state = useGradeStore();
  const visibleYears = state.years.filter((year) => !year.archived);
  const active = visibleYears.find((year) => year.is_active) ?? visibleYears[0];
  const [yearId, setYearId] = useState(active?.id ?? '');
  const selected = visibleYears.some((year) => year.id === yearId) ? yearId : (active?.id ?? '');
  const terms = state.terms.filter((term) => term.academic_year_id === selected).sort((a, b) => a.order_index - b.order_index);
  const classes = state.classes.filter((cls) => !cls.archived && terms.some((term) => term.id === cls.term_id));
  const [yearName, setYearName] = useState('');
  const [termName, setTermName] = useState('');
  const [creating, setCreating] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const termWeight = useMemo(() => Math.round(terms.reduce((sum, term) => sum + term.weight_percentage, 0) * 100) / 100, [terms]);

  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brass">Academic years</p>
          <h2 className="font-display text-4xl">Academic year</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">A year holds semesters. Each semester holds its own courses, and each course holds grading periods, categories, and grade components.</p>
        </div>
        <Button
          variant="primary"
          disabled={demoBusy}
          onClick={() => {
            setDemoBusy(true);
            void state.loadDemo().then((id) => {
              setDemoBusy(false);
              if (id) navigate(`/class/${id}/overview`);
            });
          }}
        >
          {demoBusy ? 'Building demo…' : 'Load demo class'}
        </Button>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <Field label="Year">
          <select className={controlClass} value={selected} onChange={(event) => { setYearId(event.target.value); void state.activateYear(event.target.value); }}>
            {visibleYears.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
          </select>
        </Field>
        <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (!yearName.trim()) return; void state.createYear(yearName); setYearName(''); }}>
          <Field label="New year">
            <input className={controlClass} value={yearName} placeholder="2027-2028" onChange={(event) => setYearName(event.target.value)} />
          </Field>
          <Button type="submit" variant="primary">Add year</Button>
        </form>
        {selected ? <Button onClick={() => void state.archiveYear(selected)}>Archive year</Button> : null}
      </div>

      <section className="mt-8 grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl">Semesters</h3>
            <Badge ok={terms.length > 0 && (termWeight === 0 || Math.abs(termWeight - 100) < 0.05)}>
              {termWeight === 0 ? 'Independent' : `${termWeight}% combined`}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted">Choose 1, 2, or 3 semesters, or add your own and rename them. Weights matter only when semesters are combined into a year grade.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => selected && void state.applyTermPreset(selected, 'single')}>1 semester</Button>
            <Button onClick={() => selected && void state.applyTermPreset(selected, 'semesters')}>2 semesters</Button>
            <Button onClick={() => selected && void state.applyTermPreset(selected, 'trimesters')}>3 semesters</Button>
          </div>
          <div className="mt-4 space-y-2">
            {terms.map((term) => (
              <div key={term.id} className="grid grid-cols-[1fr_88px_auto] gap-2">
                <input className={controlClass} value={term.name} onChange={(event) => void state.editTerm(term.id, event.target.value, term.weight_percentage)} />
                <input className={controlClass} type="number" aria-label={`${term.name} weight`} value={term.weight_percentage} onChange={(event) => void state.editTerm(term.id, term.name, Number(event.target.value))} />
                <Button onClick={() => void state.removeTerm(term.id)}>Remove</Button>
              </div>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (!selected || !termName.trim()) return; void state.addBlankTerm(selected, termName); setTermName(''); }}>
            <input className={controlClass} placeholder="Summer / Midyear" value={termName} onChange={(event) => setTermName(event.target.value)} />
            <Button type="submit">Add semester</Button>
          </form>
        </div>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-2xl">Classes</h3>
            <Button variant="primary" disabled={!terms.length} onClick={() => setCreating(true)}>New class</Button>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {classes.map((cls) => {
              const term = terms.find((item) => item.id === cls.term_id);
              const program = state.programs.find((item) => item.id === cls.program_id);
              const section = state.yearSections.find((item) => item.id === cls.year_section_id);
              const instructor = state.instructors.find((item) => item.id === cls.instructor_id);
              return (
                <article key={cls.id} className="rounded-2xl border border-line bg-surface p-4 text-left shadow-card">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-brass">{[program?.code, term?.name].filter(Boolean).join(' · ')}</p>
                  <h4 className="font-display text-2xl">{cls.subject_code}</h4>
                  <p className="text-sm">{cls.subject_title}</p>
                  <p className="mt-2 text-xs text-muted">{section ? yearSectionLabel(section) : cls.section} · {instructor?.name ?? 'No instructor'}</p>
                  <p className="text-xs text-muted">{scheduleLabel(cls.slots)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="primary" onClick={() => navigate(`/class/${cls.id}/overview`)}>Open</Button>
                    <Button onClick={() => navigate(`/class/${cls.id}/settings`)}>Edit</Button>
                    <Button onClick={() => void state.archiveClass(cls.id)}>Archive</Button>
                  </div>
                </article>
              );
            })}
            {!classes.length ? <p className="text-sm text-muted">No classes in this year yet.</p> : null}
          </div>
        </div>
      </section>
      <ClassModal open={creating} terms={terms} onClose={() => setCreating(false)} onCreate={async (input) => {
        const id = await state.createClass(input);
        setCreating(false);
        if (id) navigate(`/class/${id}/overview`);
      }} />
    </div>
  );
}

function ClassModal({
  open,
  terms,
  onClose,
  onCreate,
}: {
  open: boolean;
  terms: { id: string; name: string }[];
  onClose: () => void;
  onCreate: (input: {
    term_id: string;
    subject_code: string;
    subject_title: string;
    section: string;
    slots: { day: string; start_time: string; end_time: string; room: string }[];
    start_date: string;
    end_date: string;
    active_grade_scale_id: string | null;
    course_id?: string | null;
    program_id?: string | null;
    year_section_id?: string | null;
    instructor_id?: string | null;
    transmutation_group_id?: string | null;
    template_id?: string | null;
    grading_period_count?: 1 | 2 | 3 | 4;
  }) => Promise<void>;
}) {
  const state = useGradeStore();
  const [termId, setTermId] = useState(terms[0]?.id ?? '');
  const [courseId, setCourseId] = useState(state.courses[0]?.id ?? 'new');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [programId, setProgramId] = useState(state.programs[0]?.id ?? '');
  const [sectionId, setSectionId] = useState(state.yearSections[0]?.id ?? 'new');
  const [yearLevel, setYearLevel] = useState('1');
  const [sectionName, setSectionName] = useState('A');
  const [instructorId, setInstructorId] = useState(state.instructors[0]?.id ?? 'new');
  const [instructorName, setInstructorName] = useState('');
  const [groupId, setGroupId] = useState(state.defaultGroupId || state.groups[0]?.id || '');
  const [scaleId, setScaleId] = useState(state.defaultScaleId || state.scales[0]?.id || '');
  const [templateId, setTemplateId] = useState(state.defaultTemplateId || 'template-standard');
  const [periodCount, setPeriodCount] = useState<1 | 2 | 3 | 4>(1);
  const [slots, setSlots] = useState([
    { day: 'MON', start_time: '08:00', end_time: '10:00', room: '' },
    { day: 'WED', start_time: '08:00', end_time: '10:00', room: '' },
    { day: 'FRI', start_time: '08:00', end_time: '10:00', room: '' },
  ]);
  const [start, setStart] = useState(todayIso());
  const [end, setEnd] = useState(addDaysIso(todayIso(), 120));
  const [error, setError] = useState('');
  const sections = state.yearSections.filter((section) => !programId || section.program_id === programId || !section.program_id);

  return (
    <Modal open={open} title="New class" onClose={onClose} wide>
      <form className="grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        const next = sortSlots(slots);
        if (!termId) return;
        if (!next.length) {
          setError('Choose at least one meeting day.');
          return;
        }
        if (next.some((slot) => hoursBetween(slot.start_time, slot.end_time) <= 0)) {
          setError('Each meeting needs an end time after its start time.');
          return;
        }
        const course = state.courses.find((item) => item.id === courseId);
        if (courseId === 'new' && (!code.trim() || !title.trim())) return;
        if (sectionId === 'new' && !sectionName.trim()) return;
        if (instructorId === 'new' && !instructorName.trim()) return;
        setError('');
        void (async () => {
          const nextCourse = course ?? { id: uid(), code: code.trim(), title: title.trim(), units: 3 };
          if (!course) await state.saveCourse(nextCourse);
          let nextSection = state.yearSections.find((item) => item.id === sectionId);
          if (!nextSection) {
            nextSection = { id: uid(), program_id: programId || null, year_level: yearLevel.trim(), section: sectionName.trim() };
            await state.saveYearSection(nextSection);
          }
          let nextInstructor = state.instructors.find((item) => item.id === instructorId);
          if (!nextInstructor) {
            nextInstructor = { id: uid(), name: instructorName.trim() };
            await state.saveInstructor(nextInstructor);
          }
          await onCreate({
            term_id: termId,
            subject_code: nextCourse.code,
            subject_title: nextCourse.title,
            section: yearSectionLabel(nextSection),
            slots: next,
            start_date: start,
            end_date: end,
            active_grade_scale_id: scaleId || null,
            course_id: nextCourse.id,
            program_id: programId || null,
            year_section_id: nextSection.id,
            instructor_id: nextInstructor.id,
            transmutation_group_id: groupId || null,
            template_id: templateId || null,
            grading_period_count: periodCount,
          });
        })();
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Semester">
            <select className={controlClass} value={termId} onChange={(event) => setTermId(event.target.value)}>
              {terms.map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
          </Field>
          <Field label="Course">
            <select className={controlClass} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="new">New course</option>
              {state.courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.title}</option>)}
            </select>
          </Field>
          {courseId === 'new' ? <Field label="Course code"><input className={controlClass} value={code} onChange={(event) => setCode(event.target.value)} required /></Field> : null}
          {courseId === 'new' ? <Field label="Course title"><input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field> : null}
          <Field label="Program">
            <select className={controlClass} value={programId} onChange={(event) => setProgramId(event.target.value)}>
              <option value="">No program</option>
              {state.programs.map((program) => <option key={program.id} value={program.id}>{program.code}</option>)}
            </select>
          </Field>
          <Field label="Year and section">
            <select className={controlClass} value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
              <option value="new">New year and section</option>
              {sections.map((section) => <option key={section.id} value={section.id}>{yearSectionLabel(section)}</option>)}
            </select>
          </Field>
          {sectionId === 'new' ? <Field label="Year"><input className={controlClass} value={yearLevel} onChange={(event) => setYearLevel(event.target.value)} /></Field> : null}
          {sectionId === 'new' ? <Field label="Section"><input className={controlClass} value={sectionName} onChange={(event) => setSectionName(event.target.value)} required /></Field> : null}
          <Field label="Instructor">
            <select className={controlClass} value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              <option value="new">New instructor</option>
              {state.instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}
            </select>
          </Field>
          {instructorId === 'new' ? <Field label="Instructor name"><input className={controlClass} value={instructorName} onChange={(event) => setInstructorName(event.target.value)} required /></Field> : null}
          <Field label="Transmutation group">
            <select className={controlClass} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
              {state.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </Field>
          <Field label="Grade representation">
            <select className={controlClass} value={scaleId} onChange={(event) => setScaleId(event.target.value)}>
              {state.scales.map((scale) => <option key={scale.id} value={scale.id}>{scale.name}</option>)}
            </select>
          </Field>
          <Field label="Grading periods">
            <select className={controlClass} value={periodCount} onChange={(event) => setPeriodCount(Number(event.target.value) as 1 | 2 | 3 | 4)}>
              <option value={1}>Template: whole semester</option>
              <option value={2}>Template: midterm and final</option>
              <option value={3}>Template: prelims, midterm, finals</option>
              <option value={4}>Template: four grading periods</option>
            </select>
          </Field>
          <Field label="Grade components">
            <select className={controlClass} value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
              <option value="custom">Custom setup</option>
              {state.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </Field>
        </div>
        <ScheduleFields slots={slots} onChange={setSlots} />
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start"><input className={controlClass} type="date" value={start} onChange={(event) => setStart(event.target.value)} required /></Field>
          <Field label="End"><input className={controlClass} type="date" value={end} onChange={(event) => setEnd(event.target.value)} required /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">Create class</Button>
        </div>
      </form>
    </Modal>
  );
}
