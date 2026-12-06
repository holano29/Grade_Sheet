import { useMemo, useState } from 'react';
import { categoriesOf, classStats, computeClass, computeStudent, tallyAttendance } from '../engine/gradeCalculator';
import { weekdayLabel } from '../engine/scheduleGenerator';
import { formatGrade, formatPercent, studentLabel } from '../lib/format';
import { EquivalentValue } from '../components/EquivalentValue';
import { useGradeStore } from '../store/useGradeStore';
import { Button, Field, controlClass } from '../components/ui';
import type { RosterEntry } from '../types';

export function StudentDossier({ studentId, onBack }: { studentId: string; onBack: () => void }) {
  const state = useGradeStore();
  const student = state.roster.find((entry) => entry.id === studentId);
  const [tab, setTab] = useState<'record' | 'summary'>('record');
  const [editing, setEditing] = useState(false);
  const classId = state.activeClassId ?? '';
  const scaleRanges = state.scaleRanges.filter((range) => range.scale_id === state.classRecord?.active_grade_scale_id);
  const active = state.roster.filter((entry) => entry.status === 'ACTIVE');
  const results = useMemo(
    () => computeClass(active, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, {
      entries: state.entries,
      groupId: state.classRecord?.transmutation_group_id ?? null,
      periods: state.periods,
      componentGroups: state.componentGroups,
    }),
    [active, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, state.entries, state.classRecord?.transmutation_group_id, state.periods, state.componentGroups],
  );
  const stats = classStats(results);
  const result = useMemo(
    () => (student ? computeStudent(student.id, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, {
      entries: state.entries,
      groupId: state.classRecord?.transmutation_group_id ?? null,
      periods: state.periods,
      componentGroups: state.componentGroups,
    }) : null),
    [student, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, state.entries, state.classRecord?.transmutation_group_id, state.periods, state.componentGroups],
  );
  const categories = categoriesOf(state.nodes, classId);
  const sessions = [...state.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_type.localeCompare(b.session_type));
  const attendance = state.attendance.filter((record) => record.student_id === studentId);
  const tally = tallyAttendance(attendance, sessions, state.legends);
  const recitation = state.recitation.filter((record) => record.student_id === studentId);
  const recitationTotal = recitation.reduce((sum, record) => sum + record.points, 0);

  if (!student || !result) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-6">
        <Button onClick={onBack}>Back to roster</Button>
        <p className="mt-4 text-sm text-muted">That student is no longer on this roster.</p>
      </div>
    );
  }

  const graded = results.filter((item) => item.numeric !== null).sort((a, b) => (b.numeric ?? 0) - (a.numeric ?? 0));
  const place = graded.findIndex((item) => item.studentId === studentId);
  const rank = result.numeric === null || place < 0 ? null : place + 1;
  const meanGap = result.numeric !== null && stats.mean !== null ? Math.round((result.numeric - stats.mean) * 100) / 100 : null;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-5 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" className="text-sm text-muted underline" onClick={onBack}>Back to roster</button>
          <h2 className="mt-1 font-display text-5xl">{studentLabel(student)}</h2>
          <p className="text-sm text-muted">{student.student_number} · {student.status === 'ACTIVE' ? 'Active' : 'Dropped'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setEditing((open) => !open)}>{editing ? 'Close editor' : 'Edit details'}</Button>
          <Button onClick={() => void state.setStudentStatus(student.id, student.status === 'ACTIVE' ? 'DROPPED' : 'ACTIVE')}>
            {student.status === 'ACTIVE' ? 'Drop' : 'Restore'}
          </Button>
          <Button onClick={() => { void state.removeStudent(student.id).then(() => { if (!useGradeStore.getState().roster.some((entry) => entry.id === student.id)) onBack(); }); }}>Remove</Button>
        </div>
      </div>

      {editing ? <DetailForm student={student} onDone={() => setEditing(false)} /> : null}

      <div className="flex gap-2">
        <TabButton current={tab === 'record'} onClick={() => setTab('record')}>Grade record</TabButton>
        <TabButton current={tab === 'summary'} onClick={() => setTab('summary')}>Summary</TabButton>
      </div>

      {tab === 'record' ? (
        <div className="space-y-4">
          <FinalLine numeric={result.numeric} display={result.representation.display} remark={result.representation.remark} risk={result.representation.risk} />
          {state.periods.length > 1 ? (
            <div className="flex flex-wrap gap-3">
              {result.periods.map((period) => (
                <p key={period.periodId} className="rounded-xl border border-line bg-surface px-3 py-2 text-base">
                  {period.title} · {period.weight}% · <EquivalentValue value={period.numeric} />
                </p>
              ))}
            </div>
          ) : null}
          {(state.periods.length > 1 ? state.periods : [null]).map((period) => {
            const list = result.categories.filter((category) => {
              if (!period) return true;
              return categories.find((node) => node.id === category.nodeId)?.grading_period_id === period.id;
            });
            return (
              <div key={period?.id ?? 'all'} className="space-y-4">
                {period ? <h3 className="font-display text-3xl">{period.name} · {period.weight_percentage}%</h3> : null}
                {list.map((category) => {
            const items = categories.find((node) => node.id === category.nodeId);
            const components = state.nodes.filter((node) => node.parent_id === category.nodeId).sort((a, b) => a.order_index - b.order_index);
            return (
              <section key={category.nodeId} className="overflow-hidden rounded-2xl border border-line bg-surface">
                <header className="flex flex-wrap items-baseline justify-between gap-2 bg-band px-4 py-3">
                  <h3 className="font-display text-3xl">{items?.title ?? category.title}</h3>
                  <p className="text-base text-muted">{category.weight}% · <EquivalentValue value={category.transmuted} /></p>
                </header>
                <table className="w-full text-base">
                  <thead className="text-left text-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">Component</th>
                      <th className="px-4 py-3 font-medium">Raw</th>
                      <th className="px-4 py-3 font-medium">Percent</th>
                      <th className="px-4 py-3 font-medium">Equivalent</th>
                      <th className="px-4 py-3 font-medium">Contribution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {category.components.map((component) => {
                      const node = components.find((item) => item.id === component.nodeId);
                      return (
                        <tr key={component.nodeId} className="border-t border-line">
                          <td className="px-4 py-3">{node?.title ?? 'Component'}</td>
                          <td className="px-4 py-3 tabular">{component.raw === null ? '—' : `${component.raw} / ${component.max}`}</td>
                          <td className="px-4 py-3 tabular">{component.percentage === null ? '—' : `${component.percentage.toFixed(2)}%`}</td>
                          <td className="px-4 py-3"><EquivalentValue value={component.transmuted} /></td>
                          <td className="px-4 py-3 tabular">{component.contribution === null ? '—' : `${formatGrade(component.contribution)} · ${formatPercent(component.share ?? 0)}`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            );
          })}
              </div>
            );
          })}
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="font-display text-3xl">Attendance</h3>
            <p className="text-base text-muted">{tally.percent === null ? 'No marks yet.' : `${tally.earned} of ${tally.possible} hours · ${tally.percent.toFixed(0)}%`}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sessions.map((session) => {
                const mark = attendance.find((record) => record.session_id === session.id)?.status ?? '—';
                return (
                  <p key={session.id} className="rounded-lg bg-band px-3 py-2 text-base">
                    <span className="font-semibold">{mark}</span>
                    <span className="text-muted"> · {weekdayLabel(session.session_date)} · {session.hours}h{session.room ? ` · ${session.room}` : ''}</span>
                  </p>
                );
              })}
            </div>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="font-display text-3xl">Recitation</h3>
            <p className="text-base text-muted">{recitation.length ? `${recitationTotal} points across ${recitation.length} sessions` : 'No recitation points yet.'}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sessions.map((session) => {
                const points = recitation.find((record) => record.session_id === session.id)?.points;
                return (
                  <p key={session.id} className="rounded-lg bg-band px-3 py-2 text-base">
                    <span className="font-semibold tabular">{points ?? '—'}</span>
                    <span className="text-muted"> · {weekdayLabel(session.session_date)}</span>
                  </p>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <Summary
          student={student}
          numeric={result.numeric}
          display={result.representation.display}
          remark={result.representation.remark}
          risk={result.representation.risk}
          rank={rank}
          gradedCount={graded.length}
          mean={stats.mean}
          median={stats.median}
          highest={stats.highest}
          lowest={stats.lowest}
          meanGap={meanGap}
          categories={result.categories.map((category) => {
            const values = results
              .map((item) => item.categories.find((entry) => entry.nodeId === category.nodeId)?.transmuted)
              .filter((value): value is number => value !== null && value !== undefined);
            const classMean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
            return { title: category.title, student: category.transmuted, classMean };
          })}
          attendancePercent={tally.percent}
          classAttendance={averageAttendance(active.map((entry) => entry.id), state.attendance, sessions, state.legends)}
          recitationTotal={recitation.length ? recitationTotal : null}
          missing={result.categories.flatMap((category) => category.components.flatMap((component) => {
            if (component.raw !== null) return [];
            const node = state.nodes.find((item) => item.id === component.nodeId);
            return [node?.title ?? 'Component'];
          }))}
        />
      )}
    </div>
  );
}

function DetailForm({ student, onDone }: { student: RosterEntry; onDone: () => void }) {
  const editStudent = useGradeStore((store) => store.editStudent);
  const [number, setNumber] = useState(student.student_number);
  const [last, setLast] = useState(student.last_name);
  const [first, setFirst] = useState(student.first_name);
  const [middle, setMiddle] = useState(student.middle_name);
  return (
    <form className="grid gap-3 rounded-2xl border border-line bg-surface p-4 md:grid-cols-4" onSubmit={(event) => {
      event.preventDefault();
      void editStudent({
        id: student.id,
        student_number: number.trim(),
        last_name: last.trim(),
        first_name: first.trim(),
        middle_name: middle.trim(),
      }).then((saved) => { if (saved) onDone(); });
    }}>
      <Field label="Student ID"><input className={controlClass} value={number} onChange={(event) => setNumber(event.target.value)} required /></Field>
      <Field label="Last name"><input className={controlClass} value={last} onChange={(event) => setLast(event.target.value)} required /></Field>
      <Field label="First name"><input className={controlClass} value={first} onChange={(event) => setFirst(event.target.value)} required /></Field>
      <Field label="Middle name"><input className={controlClass} value={middle} onChange={(event) => setMiddle(event.target.value)} /></Field>
      <div className="flex gap-2 md:col-span-4">
        <Button variant="primary" type="submit">Save details</Button>
        <Button onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function Summary({
  student,
  numeric,
  display,
  remark,
  risk,
  rank,
  gradedCount,
  mean,
  median,
  highest,
  lowest,
  meanGap,
  categories,
  attendancePercent,
  classAttendance,
  recitationTotal,
  missing,
}: {
  student: RosterEntry;
  numeric: number | null;
  display: string;
  remark: string;
  risk: string;
  rank: number | null;
  gradedCount: number;
  mean: number | null;
  median: number | null;
  highest: number | null;
  lowest: number | null;
  meanGap: number | null;
  categories: { title: string; student: number | null; classMean: number | null }[];
  attendancePercent: number | null;
  classAttendance: number | null;
  recitationTotal: number | null;
  missing: string[];
}) {
  const standing = numeric === null
    ? `${student.first_name} still has an incomplete grade.`
    : rank === null
      ? `${student.first_name} has a grade of ${numeric.toFixed(2)}. Dropped students stay out of the class ranking.`
      : `${student.first_name} is ${ordinal(rank)} of ${gradedCount} graded students${meanGap === null ? '' : `, ${Math.abs(meanGap).toFixed(2)} ${meanGap >= 0 ? 'above' : 'below'} the class mean`}.`;
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-4">
        <FinalLine numeric={numeric} display={display} remark={remark} risk={risk} />
        <p className="mt-3 text-base text-muted">{standing}</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Class mean" value={formatGrade(mean)} />
        <Stat label="Median" value={formatGrade(median)} />
        <Stat label="Highest" value={formatGrade(highest)} />
        <Stat label="Lowest" value={formatGrade(lowest)} />
      </div>
      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-display text-3xl">Categories against the class</h3>
        <div className="mt-3 space-y-3">
          {categories.map((category) => (
            <div key={category.title}>
              <div className="flex justify-between text-base">
                <span>{category.title}</span>
                <span className="tabular text-muted"><EquivalentValue value={category.student} /> · class <EquivalentValue value={category.classMean} /></span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-paper">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(0, Math.min(100, category.student ?? 0))}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="Attendance" value={attendancePercent === null ? '—' : `${attendancePercent.toFixed(0)}%`} detail={classAttendance === null ? undefined : `Class average ${classAttendance.toFixed(0)}%`} />
        <Stat label="Recitation points" value={recitationTotal === null ? '—' : String(recitationTotal)} />
      </div>
      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-display text-3xl">Still blank</h3>
        <p className="mt-2 text-base text-muted">{missing.length ? missing.join(', ') : 'Every component has a score.'}</p>
      </section>
    </div>
  );
}

function FinalLine({ numeric, display, remark, risk }: { numeric: number | null; display: string; remark: string; risk: string }) {
  const tone = risk === 'fail' ? 'text-danger' : risk === 'watch' ? 'text-warn' : 'text-accent';
  return (
    <p className="flex flex-wrap items-baseline gap-x-3">
      <span className="font-display text-5xl tabular">{formatGrade(numeric)}</span>
      <span className={`text-2xl font-semibold ${tone}`}>{numeric === null ? 'Incomplete' : display}</span>
      <span className="text-base text-muted">{numeric === null ? 'Not enough scores for a final grade.' : remark}</span>
    </p>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brass">{label}</p>
      <p className="font-display text-4xl tabular">{value}</p>
      {detail ? <p className="text-sm text-muted">{detail}</p> : null}
    </div>
  );
}

function TabButton({ current, onClick, children }: { current: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" className={`rounded-full px-4 py-2 text-base font-semibold ${current ? 'bg-accent text-on-accent' : 'bg-surface text-ink'}`} onClick={onClick}>
      {children}
    </button>
  );
}

function averageAttendance(
  studentIds: string[],
  attendance: { student_id: string; session_id: string; status: string }[],
  sessions: { id: string; hours: number }[],
  legends: Parameters<typeof tallyAttendance>[2],
): number | null {
  const percents = studentIds
    .map((id) => tallyAttendance(attendance.filter((record) => record.student_id === id), sessions, legends).percent)
    .filter((value): value is number => value !== null);
  if (!percents.length) return null;
  return percents.reduce((sum, value) => sum + value, 0) / percents.length;
}

function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  if (value % 10 === 1) return `${value}st`;
  if (value % 10 === 2) return `${value}nd`;
  if (value % 10 === 3) return `${value}rd`;
  return `${value}th`;
}
