import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { hoursBetween, sortSlots } from '../engine/scheduleGenerator';
import { yearSectionLabel } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { ScheduleFields } from '../components/ScheduleFields';
import { CategoryIcon } from '../components/CategoryIcon';
import { Button, Field, controlClass } from '../components/ui';
import { CATEGORY_ICON_OPTIONS, categoryIconId } from '../lib/categoryIcons';
import type { ClassRecord, GradeNode, GradingPeriod, Signatory } from '../types';

export function ClassSettingsPage() {
  const state = useGradeStore();
  const record = state.classRecord;
  if (!record) return null;
  return <ClassSettings key={record.id} record={record} />;
}

function ClassSettings({ record }: { record: ClassRecord }) {
  const navigate = useNavigate();
  const state = useGradeStore();
  const [termId, setTermId] = useState(record.term_id);
  const [courseId, setCourseId] = useState(record.course_id ?? '');
  const [programId, setProgramId] = useState(record.program_id ?? '');
  const [sectionId, setSectionId] = useState(record.year_section_id ?? '');
  const [instructorId, setInstructorId] = useState(record.instructor_id ?? '');
  const [groupId, setGroupId] = useState(record.transmutation_group_id ?? state.defaultGroupId);
  const [scaleId, setScaleId] = useState(record.active_grade_scale_id ?? state.defaultScaleId);
  const [slots, setSlots] = useState(record.slots);
  const [start, setStart] = useState(record.start_date);
  const [end, setEnd] = useState(record.end_date);
  const [error, setError] = useState('');
  const [templateId, setTemplateId] = useState(state.defaultTemplateId);
  const [templateName, setTemplateName] = useState('');
  const [periodName, setPeriodName] = useState('');
  const [signatories, setSignatories] = useState<Signatory[]>(record.signatories ?? []);
  const [categoryPeriodId, setCategoryPeriodId] = useState(state.periods[0]?.id ?? '');
  const sections = state.yearSections.filter((section) => !programId || section.program_id === programId || section.program_id === null);
  const categories = state.nodes.filter((node) => node.class_id === record.id && node.node_type === 'CATEGORY').sort((a, b) => a.order_index - b.order_index);

  function save(event: FormEvent) {
    event.preventDefault();
    const next = sortSlots(slots);
    if (!next.length) {
      setError('Choose at least one meeting day.');
      return;
    }
    if (next.some((slot) => hoursBetween(slot.start_time, slot.end_time) <= 0)) {
      setError('Each meeting needs an end time after its start time.');
      return;
    }
    const course = state.courses.find((item) => item.id === courseId);
    const section = state.yearSections.find((item) => item.id === sectionId);
    setError('');
    void state.editClass({
      ...record,
      term_id: termId,
      course_id: courseId || null,
      program_id: programId || null,
      year_section_id: sectionId || null,
      instructor_id: instructorId || null,
      transmutation_group_id: groupId || null,
      active_grade_scale_id: scaleId || null,
      subject_code: course?.code ?? record.subject_code,
      subject_title: course?.title ?? record.subject_title,
      section: section ? yearSectionLabel(section) : record.section,
      slots: next,
      schedule_days: next.map((slot) => slot.day),
      start_date: start,
      end_date: end,
      signatories: signatories
        .map((item) => ({ role: item.role.trim(), name: item.name.trim() }))
        .filter((item) => item.role || item.name),
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-6">
      <div>
        <h2 className="font-display text-4xl">Class settings</h2>
        <p className="text-sm text-muted">Course, program, year and section, instructor, and schedule belong to this class. Its transmutation group picks the score and attendance tables. Each category has a separate screen for its grade components.</p>
      </div>
      <form className="space-y-4 rounded-2xl border border-line bg-surface p-4" onSubmit={save}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Semester">
            <select className={controlClass} value={termId} onChange={(event) => setTermId(event.target.value)}>
              {state.terms.filter((term) => term.academic_year_id === state.year?.id).map((term) => <option key={term.id} value={term.id}>{term.name}</option>)}
            </select>
          </Field>
          <Field label="Course">
            <select className={controlClass} value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              {state.courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.title}</option>)}
            </select>
          </Field>
          <Field label="Program">
            <select className={controlClass} value={programId} onChange={(event) => setProgramId(event.target.value)}>
              <option value="">No program</option>
              {state.programs.map((program) => <option key={program.id} value={program.id}>{program.code} · {program.name}</option>)}
            </select>
          </Field>
          <Field label="Year and section">
            <select className={controlClass} value={sectionId} onChange={(event) => setSectionId(event.target.value)}>
              {sections.map((section) => <option key={section.id} value={section.id}>{yearSectionLabel(section)}</option>)}
            </select>
          </Field>
          <Field label="Instructor">
            <select className={controlClass} value={instructorId} onChange={(event) => setInstructorId(event.target.value)}>
              {state.instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.name}</option>)}
            </select>
          </Field>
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
        </div>
        <ScheduleFields slots={slots} onChange={setSlots} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start"><input className={controlClass} type="date" value={start} onChange={(event) => setStart(event.target.value)} required /></Field>
          <Field label="End"><input className={controlClass} type="date" value={end} onChange={(event) => setEnd(event.target.value)} required /></Field>
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="space-y-2 border-t border-line pt-3">
          <h3 className="font-display text-2xl">Signatories</h3>
          <p className="text-sm text-muted">These names are printed at the bottom of the exported Excel workbook and PDF. Leave this empty to sign the sheet with the instructor.</p>
          {signatories.map((item, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input className={controlClass} aria-label="Signatory role" placeholder="Role, such as Instructor" value={item.role} onChange={(event) => setSignatories(signatories.map((entry, entryIndex) => entryIndex === index ? { ...entry, role: event.target.value } : entry))} />
              <input className={controlClass} aria-label="Signatory name" placeholder="Name" value={item.name} onChange={(event) => setSignatories(signatories.map((entry, entryIndex) => entryIndex === index ? { ...entry, name: event.target.value } : entry))} />
              <Button onClick={() => setSignatories(signatories.filter((_, entryIndex) => entryIndex !== index))}>Remove</Button>
            </div>
          ))}
          <Button onClick={() => setSignatories([...signatories, { role: '', name: '' }])}>Add signatory</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" type="submit">Save class settings</Button>
          <Button type="button" onClick={() => void state.archiveClass(record.id).then(() => {
            if (useGradeStore.getState().classes.find((item) => item.id === record.id)?.archived) navigate('/');
          })}>Archive class</Button>
        </div>
      </form>
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-display text-2xl">Grading periods</h3>
        <p className="text-sm text-muted">Start from a template, or set a custom list. Each period has its own categories and components, and its percentage is its share of the semester grade.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void state.applyPeriodTemplate(1)}>1 period</Button>
          <Button onClick={() => void state.applyPeriodTemplate(2)}>2 periods</Button>
          <Button onClick={() => void state.applyPeriodTemplate(3)}>3 periods</Button>
          <Button onClick={() => void state.applyPeriodTemplate(4)}>4 periods</Button>
        </div>
        <div className="space-y-2">
          {state.periods.map((period) => (
            <PeriodRow key={period.id} period={period} />
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (!periodName.trim()) return;
          void state.addPeriod(periodName);
          setPeriodName('');
        }}>
          <input className={controlClass} placeholder="Custom grading period" value={periodName} onChange={(event) => setPeriodName(event.target.value)} />
          <Button type="submit">Add period</Button>
        </form>
      </section>
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-display text-2xl">Grade categories</h3>
        <p className="text-sm text-muted">Each category is a component group of one grading period. The groups in a period must add up to 100% of that period, and the periods must add up to 100% of the class.</p>
        {categories.map((category) => (
          <CategoryBlock key={category.id} category={category} />
        ))}
        <div className="flex flex-wrap items-end gap-2">
          {state.periods.length > 1 ? (
            <Field label="Add to period">
              <select className={controlClass} value={categoryPeriodId} onChange={(event) => setCategoryPeriodId(event.target.value)}>
                {state.periods.map((period) => <option key={period.id} value={period.id}>{period.name}</option>)}
              </select>
            </Field>
          ) : null}
          <Button onClick={() => void state.addCategory('New category', categoryPeriodId || state.periods[0]?.id)}>Add category</Button>
        </div>
        <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <Field label="Apply a template">
            <select className={controlClass} value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
              {state.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </select>
          </Field>
          <Button onClick={() => void state.applyTemplate(templateId)}>Apply</Button>
          <Field label="Save this setup as a template">
            <input className={controlClass} value={templateName} onChange={(event) => setTemplateName(event.target.value)} />
          </Field>
          <Button onClick={() => { void state.saveCurrentTemplate(templateName); setTemplateName(''); }}>Save template</Button>
        </div>
      </section>
    </div>
  );
}

function PeriodRow({ period }: { period: GradingPeriod }) {
  const editPeriod = useGradeStore((store) => store.editPeriod);
  const removePeriod = useGradeStore((store) => store.removePeriod);
  const [name, setName] = useState(period.name);
  const [weight, setWeight] = useState(String(period.weight_percentage));
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_6rem_auto_auto]">
      <input className={controlClass} aria-label="Grading period name" value={name} onChange={(event) => setName(event.target.value)} />
      <input className={controlClass} aria-label="Period percentage" type="number" value={weight} onChange={(event) => setWeight(event.target.value)} />
      <Button onClick={() => void editPeriod(period.id, name, Number(weight) || 0)}>Save</Button>
      <Button onClick={() => void removePeriod(period.id)}>Delete</Button>
    </div>
  );
}

function CategoryBlock({ category }: { category: GradeNode }) {
  const editNode = useGradeStore((store) => store.editNode);
  const removeNode = useGradeStore((store) => store.removeNode);
  const periods = useGradeStore((store) => store.periods);
  const [title, setTitle] = useState(category.title);
  const [weight, setWeight] = useState(String(category.weight_percentage));
  const [icon, setIcon] = useState(categoryIconId(category.icon, category.title));
  const [periodId, setPeriodId] = useState(category.grading_period_id ?? periods[0]?.id ?? '');

  function saveCategory(nextIcon = icon, nextPeriod = periodId) {
    void editNode({
      ...category,
      title: title.trim() || category.title,
      weight_percentage: Number(weight) || 0,
      icon: nextIcon,
      grading_period_id: nextPeriod || null,
    });
  }

  return (
    <div className="space-y-2 rounded-xl bg-band p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_6rem_auto_auto_auto]">
        <input className={controlClass} aria-label="Category title" value={title} onChange={(event) => setTitle(event.target.value)} />
        <input className={controlClass} aria-label="Category weight" type="number" value={weight} onChange={(event) => setWeight(event.target.value)} />
        <Button onClick={() => saveCategory()}>Save</Button>
        <Button onClick={() => void removeNode(category.id)}>Delete</Button>
        <Link className="inline-flex items-center justify-center rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-paper" to={`/class/${category.class_id}/category/${category.id}/components`}>
          Component settings
        </Link>
      </div>
      {periods.length > 1 ? (
        <Field label="Grading period">
          <select className={controlClass} value={periodId} onChange={(event) => {
            setPeriodId(event.target.value);
            saveCategory(icon, event.target.value);
          }}>
            {periods.map((period) => <option key={period.id} value={period.id}>{period.name}</option>)}
          </select>
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-1" role="group" aria-label="Category icon">
        {CATEGORY_ICON_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-label={option.label}
            title={option.label}
            className={`rounded-md border p-2 ${icon === option.id ? 'border-accent bg-accent text-on-accent' : 'border-line bg-surface text-ink'}`}
            onClick={() => {
              setIcon(option.id);
              saveCategory(option.id);
            }}
          >
            <CategoryIcon name={option.id} size={18} />
          </button>
        ))}
      </div>
    </div>
  );
}
