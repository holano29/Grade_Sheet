import { useState, type ReactNode } from 'react';
import { uid, yearSectionLabel } from '../../lib/format';
import { useGradeStore } from '../../store/useGradeStore';
import { Button, Field, controlClass } from '../ui';

export function CatalogEditor() {
  const state = useGradeStore();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <List title="Programs" hint="A program such as BSCS or BSIT.">
        {state.programs.map((program) => (
          <Row key={program.id} label={`${program.code} · ${program.name}`} onDelete={() => void state.removeProgram(program.id)} />
        ))}
        <ProgramForm />
      </List>
      <List title="Courses" hint="The subject a class is offering.">
        {state.courses.map((course) => (
          <Row key={course.id} label={`${course.code} · ${course.title}`} onDelete={() => void state.removeCourse(course.id)} />
        ))}
        <CourseForm />
      </List>
      <List title="Year and section" hint="The cohort, such as 3-A.">
        {state.yearSections.map((section) => (
          <Row key={section.id} label={`${state.programs.find((program) => program.id === section.program_id)?.code ?? 'Any'} · ${yearSectionLabel(section)}`} onDelete={() => void state.removeYearSection(section.id)} />
        ))}
        <SectionForm />
      </List>
      <List title="Instructors" hint="The teacher assigned to a class.">
        {state.instructors.map((instructor) => (
          <Row key={instructor.id} label={instructor.name} onDelete={() => void state.removeInstructor(instructor.id)} />
        ))}
        <InstructorForm />
      </List>
    </div>
  );
}

function List({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="font-display text-2xl">{title}</h3>
      <p className="mb-3 text-sm text-muted">{hint}</p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function Row({ label, onDelete }: { label: string; onDelete: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-band px-3 py-2 text-sm">
      <span>{label}</span>
      <Button onClick={onDelete}>Delete</Button>
    </div>
  );
}

function ProgramForm() {
  const save = useGradeStore((state) => state.saveProgram);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  return (
    <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => {
      event.preventDefault();
      void save({ id: uid(), code: code.trim(), name: name.trim() });
      setCode('');
      setName('');
    }}>
      <Field label="Code"><input className={controlClass} value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
      <Field label="Name"><input className={controlClass} value={name} onChange={(event) => setName(event.target.value)} required /></Field>
      <div className="flex items-end"><Button variant="primary" type="submit">Add</Button></div>
    </form>
  );
}

function CourseForm() {
  const save = useGradeStore((state) => state.saveCourse);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  return (
    <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => {
      event.preventDefault();
      void save({ id: uid(), code: code.trim(), title: title.trim(), units: 3 });
      setCode('');
      setTitle('');
    }}>
      <Field label="Code"><input className={controlClass} value={code} onChange={(event) => setCode(event.target.value)} required /></Field>
      <Field label="Title"><input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>
      <div className="flex items-end"><Button variant="primary" type="submit">Add</Button></div>
    </form>
  );
}

function SectionForm() {
  const state = useGradeStore();
  const [programId, setProgramId] = useState(state.programs[0]?.id ?? '');
  const [year, setYear] = useState('1');
  const [section, setSection] = useState('A');
  return (
    <form className="grid gap-2 sm:grid-cols-4" onSubmit={(event) => {
      event.preventDefault();
      void state.saveYearSection({ id: uid(), program_id: programId || null, year_level: year.trim(), section: section.trim() });
    }}>
      <Field label="Program">
        <select className={controlClass} value={programId} onChange={(event) => setProgramId(event.target.value)}>
          <option value="">Any</option>
          {state.programs.map((program) => <option key={program.id} value={program.id}>{program.code}</option>)}
        </select>
      </Field>
      <Field label="Year"><input className={controlClass} value={year} onChange={(event) => setYear(event.target.value)} /></Field>
      <Field label="Section"><input className={controlClass} value={section} onChange={(event) => setSection(event.target.value)} required /></Field>
      <div className="flex items-end"><Button variant="primary" type="submit">Add</Button></div>
    </form>
  );
}

function InstructorForm() {
  const save = useGradeStore((state) => state.saveInstructor);
  const [name, setName] = useState('');
  return (
    <form className="flex gap-2" onSubmit={(event) => {
      event.preventDefault();
      void save({ id: uid(), name: name.trim() });
      setName('');
    }}>
      <input className={controlClass} aria-label="Instructor name" value={name} onChange={(event) => setName(event.target.value)} required />
      <Button variant="primary" type="submit">Add</Button>
    </form>
  );
}
