import { useMemo, useState, type ReactNode } from 'react';
import { categoriesOf, classStats, componentsOf, numberStats, type StudentResult } from '../engine/gradeCalculator';
import { useClassResults } from '../engine/equivalentBridge';
import { formatGrade, studentLabel } from '../lib/format';
import { ClassGradeScheduler } from '../components/ClassGradeScheduler';
import { EquivalentValue } from '../components/EquivalentValue';
import { ExportPanel } from '../components/layout/ExportModal';
import { ExportPreview, type PreviewFile } from '../components/layout/ExportPreview';
import { useGradeStore } from '../store/useGradeStore';
import { NUMERIC_DISPLAY, type GradeNode, type GradeScaleRange, type RosterEntry } from '../types';

const TABS = [
  { id: 'class', label: 'Class' },
  { id: 'group', label: 'By group' },
  { id: 'student', label: 'Individual' },
  { id: 'export', label: 'Export' },
] as const;

type TabId = (typeof TABS)[number]['id'];

const BANDS = [
  { label: '90 and above', min: 90, color: 'rgb(var(--pass))' },
  { label: '85 to 89', min: 85, color: 'rgb(var(--pass) / 0.72)' },
  { label: '80 to 84', min: 80, color: 'rgb(var(--accent))' },
  { label: '75 to 79', min: 75, color: 'rgb(var(--warn))' },
  { label: 'Below 75', min: 0, color: 'rgb(var(--danger))' },
];

export function ReportsPage() {
  const classId = useGradeStore((state) => state.activeClassId ?? '');
  const roster = useGradeStore((state) => state.roster);
  const nodes = useGradeStore((state) => state.nodes);
  const periods = useGradeStore((state) => state.periods);
  const scaleRanges = useGradeStore((state) => state.scaleRanges);
  const classRecord = useGradeStore((state) => state.classRecord);
  const prepareExport = useGradeStore((state) => state.prepareExport);
  const results = useClassResults(classId);
  const [tab, setTab] = useState<TabId>('class');
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const active = useMemo(() => {
    const ids = new Set(roster.filter((student) => student.status === 'ACTIVE').map((student) => student.id));
    return results.filter((result) => ids.has(result.studentId));
  }, [results, roster]);
  const names = useMemo(() => new Map(roster.map((student) => [student.id, studentLabel(student)])), [roster]);
  const categories = useMemo(() => categoriesOf(nodes, classId), [nodes, classId]);
  const ranges = useMemo(
    () => scaleRanges
      .filter((range) => range.scale_id === classRecord?.active_grade_scale_id)
      .sort((left, right) => right.min_grade - left.min_grade),
    [scaleRanges, classRecord?.active_grade_scale_id],
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-6">
      <ClassGradeScheduler classId={classId} />
      <div>
        <h2 className="font-display text-4xl">Reports</h2>
        <p className="text-sm text-muted">
          {classRecord ? `${classRecord.subject_code} · ${classRecord.section}` : 'This class'} performance for active students, and the files you can export from it.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === item.id ? 'bg-accent text-on-accent' : 'bg-surface text-ink'}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {tab === 'class' ? <ClassReport results={active} names={names} ranges={ranges} periods={periods.length} /> : null}
      {tab === 'group' ? <GroupReport classId={classId} nodes={nodes} categories={categories} results={active} names={names} ranges={ranges} /> : null}
      {tab === 'student' ? <StudentReport roster={roster.filter((student) => student.status === 'ACTIVE')} results={active} nodes={nodes} /> : null}
      {tab === 'export' ? (
        <ExportPanel
          onPreview={async (options) => {
            const file = await prepareExport(options);
            if (!file) throw new Error('Open a class before exporting.');
            setPreview(file);
          }}
        />
      ) : null}
      <ExportPreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

function ClassReport({
  results,
  names,
  ranges,
  periods,
}: {
  results: StudentResult[];
  names: Map<string, string>;
  ranges: GradeScaleRange[];
  periods: number;
}) {
  if (!results.length) return <Empty />;
  const stats = classStats(results);
  const graded = results.filter((result) => result.numeric !== null);
  const standing = [
    { label: 'Passing', count: results.filter((result) => result.representation.risk === 'ok').length, color: 'rgb(var(--pass))' },
    { label: 'Watch', count: results.filter((result) => result.representation.risk === 'watch').length, color: 'rgb(var(--warn))' },
    { label: 'Failing', count: results.filter((result) => result.representation.risk === 'fail').length, color: 'rgb(var(--danger))' },
    { label: 'Incomplete', count: results.filter((result) => result.numeric === null).length, color: 'rgb(var(--line))' },
  ];
  const descriptors = ranges.map((range) => ({
    label: range.display_value,
    detail: range.remark,
    count: graded.filter((result) => result.representation.display === range.display_value).length,
  }));
  const bands = BANDS.map((band, index) => {
    const ceiling = index === 0 ? 101 : BANDS[index - 1].min;
    return {
      ...band,
      count: graded.filter((result) => {
        const value = result.numeric as number;
        return value >= band.min && value < ceiling;
      }).length,
    };
  });
  const ranked = [...results].sort((left, right) => (right.numeric ?? -1) - (left.numeric ?? -1));
  const periodMeans = periods > 1
    ? results[0]?.periods.map((period) => ({
      label: `${period.title} (${period.weight}%)`,
      value: numberStats(results.map((result) => result.periods.find((item) => item.periodId === period.periodId)?.numeric).filter((value): value is number => value != null)).mean,
    })) ?? []
    : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
        <Stat label="Mean" value={formatGrade(stats.mean)} />
        <Stat label="Median" value={formatGrade(stats.median)} />
        <Stat label="Highest" value={formatGrade(stats.highest)} />
        <Stat label="Lowest" value={formatGrade(stats.lowest)} />
        <Stat label="At risk" value={String(stats.atRisk)} />
        <Stat label="Failing" value={String(stats.failing)} />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card title="Standing" note={`${stats.graded} graded of ${results.length}`}>
          <Donut parts={standing} />
        </Card>
        <Card title="Descriptors" note="Graded students">
          <ColumnChart rows={descriptors.map((item) => ({
            label: item.label,
            title: item.detail ? `${item.label} · ${item.detail}` : item.label,
            value: item.count,
            color: rangeColor(ranges.find((range) => range.display_value === item.label)),
          }))} />
        </Card>
        <Card title="Numeric bands" note="Where course grades cluster">
          <ColumnChart rows={bands.map((band, index) => ({ label: ['90+', '85–89', '80–84', '75–79', '<75'][index] ?? band.label, title: band.label, value: band.count, color: band.color }))} />
        </Card>
        <Card title="Spread" note="Low to high, with the mean and median">
          <Spread low={stats.lowest} mean={stats.mean} median={stats.median} high={stats.highest} />
        </Card>
        {periodMeans.length ? (
          <Card title="Grading periods" note="Mean of students who have a grade in that period">
            <ColumnChart
              max={100}
              rows={periodMeans.map((item) => ({ label: item.label, value: item.value ?? 0, color: barColor(item.value), caption: formatGrade(item.value) }))}
            />
          </Card>
        ) : null}
      </div>
      <div>
        <h3 className="mb-3 font-display text-xl">Course grades</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {ranked.map((result) => (
            <GradeCard
              key={result.studentId}
              name={names.get(result.studentId) ?? 'Student'}
              value={result.numeric}
              note={result.numeric == null ? 'Incomplete' : result.representation.remark || result.representation.display}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function GroupReport({
  classId,
  nodes,
  categories,
  results,
  names,
  ranges,
}: {
  classId: string;
  nodes: GradeNode[];
  categories: GradeNode[];
  results: StudentResult[];
  names: Map<string, string>;
  ranges: GradeScaleRange[];
}) {
  const [groupId, setGroupId] = useState('');
  const category = categories.find((item) => item.id === groupId) ?? categories[0];
  if (!results.length) return <Empty />;
  if (!category) return <p className="text-sm text-muted">This class has no component groups yet.</p>;
  const components = componentsOf(nodes, classId, category.id);
  const grades = results.map((result) => result.categories.find((item) => item.nodeId === category.id)?.transmuted ?? null);
  const recorded = grades.filter((value): value is number => value != null);
  const summary = numberStats(recorded);
  const componentMeans = components.map((component) => {
    const values = results
      .map((result) => result.categories.find((item) => item.nodeId === category.id)?.components.find((score) => score.nodeId === component.id)?.transmuted)
      .filter((value): value is number => value != null);
    return { label: component.title, value: numberStats(values).mean, count: values.length };
  });
  const students = results
    .map((result, index) => ({ name: names.get(result.studentId) ?? 'Student', value: grades[index] ?? null }))
    .sort((left, right) => (right.value ?? -1) - (left.value ?? -1));
  const bandCounts = new Map<string, number>();
  for (const value of recorded) {
    const band = scaleBand(value, ranges);
    if (!band) continue;
    bandCounts.set(band.id, (bandCounts.get(band.id) ?? 0) + 1);
  }
  const descriptorParts = ranges.map((range) => ({
    id: range.id,
    label: bandLabel(range),
    count: bandCounts.get(range.id) ?? 0,
    color: rangeColor(range),
  }));

  return (
    <div className="space-y-4">
      <label className="block max-w-sm text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-muted">Component group</span>
        <select className="w-full rounded-md border border-line bg-surface px-3 py-2 text-base" value={category.id} onChange={(event) => setGroupId(event.target.value)}>
          {categories.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.weight_percentage}%</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Mean" value={formatGrade(summary.mean)} />
        <Stat label="Median" value={formatGrade(summary.median)} />
        <Stat label="Highest" value={formatGrade(summary.high)} />
        <Stat label="Lowest" value={formatGrade(summary.low)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Card title="Components" note="Mean equivalent. Blanks and excused marks are left out.">
          <ColumnChart
            max={100}
            rows={componentMeans.map((item) => ({ label: item.label, value: item.value ?? 0, color: barColor(item.value), caption: formatGrade(item.value) }))}
          />
        </Card>
        <Card title="Descriptors" note="Students with a group grade">
          <Donut parts={descriptorParts} />
        </Card>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {students.map((student, index) => (
          <GradeCard key={`${student.name}-${index}`} name={student.name} value={student.value} note={descriptorOf(student.value, ranges)} />
        ))}
      </div>
    </div>
  );
}

function StudentReport({
  roster,
  results,
  nodes,
}: {
  roster: RosterEntry[];
  results: StudentResult[];
  nodes: GradeNode[];
}) {
  const ordered = [...roster].sort((left, right) => studentLabel(left).localeCompare(studentLabel(right)));
  const [studentId, setStudentId] = useState('');
  const student = ordered.find((item) => item.id === studentId) ?? ordered[0];
  if (!student) return <Empty />;
  const result = results.find((item) => item.studentId === student.id);
  const titles = new Map(nodes.map((node) => [node.id, node.title]));
  const categoryRows = (result?.categories ?? []).map((category) => ({
    label: `${titles.get(category.nodeId) ?? category.title} · ${category.weight}%`,
    value: category.transmuted,
  }));

  return (
    <div className="space-y-4">
      <label className="block max-w-sm text-sm">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.12em] text-muted">Student</span>
        <select className="w-full rounded-md border border-line bg-surface px-3 py-2 text-base" value={student.id} onChange={(event) => setStudentId(event.target.value)}>
          {ordered.map((item) => <option key={item.id} value={item.id}>{studentLabel(item)}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Card title={studentLabel(student)} note={`${student.student_number || 'No student number'}${result?.representation.remark ? ` · ${result.representation.remark}` : ''}`}>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Course grade</p>
          <p className="mt-1 text-3xl"><EquivalentValue value={result?.numeric ?? null} /></p>
        </Card>
        <Card title="Component groups" note="Equivalent grade for each group">
          <ColumnChart
            max={100}
            rows={categoryRows.map((row) => ({ label: row.label.split(' · ')[0] ?? row.label, value: row.value ?? 0, color: barColor(row.value), caption: formatGrade(row.value) }))}
          />
        </Card>
        {result && result.periods.length > 1 ? (
          <Card title="Grading periods">
            <ColumnChart
              max={100}
              rows={result.periods.map((period) => ({ label: period.title, value: period.numeric ?? 0, color: barColor(period.numeric), caption: formatGrade(period.numeric) }))}
            />
          </Card>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {result?.categories.map((category) => (
          <Card key={category.nodeId} title={category.title}>
            <div className="mb-2 flex justify-end"><EquivalentValue value={category.transmuted} /></div>
            <ul className="space-y-2">
              {category.components.map((component) => (
                <li key={component.nodeId}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">{titles.get(component.nodeId) ?? 'Component'}</span>
                    <span className="shrink-0 tabular text-muted">{scoreText(component)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-paper">
                    <div className="h-full rounded-full" style={{ width: component.transmuted == null ? '0%' : `${Math.max(component.transmuted, 2)}%`, background: barColor(component.transmuted) }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

function scoreText(component: { raw: number | null; mark: string; max: number }): string {
  if (component.mark.trim()) return component.mark;
  if (component.raw == null) return '—';
  return `${component.raw} / ${component.max}`;
}

function Empty() {
  return <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">Add active students before this report can be drawn.</p>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3">
      <p className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-1 font-display text-2xl leading-none sm:text-3xl">{value}</p>
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface p-3">
      <h3 className="truncate font-display text-lg leading-none" title={title}>{title}</h3>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function GradeCard({ name, value, note }: { name: string; value: number | null; note: string }) {
  return (
    <article className="min-w-0 rounded-2xl border border-line bg-surface p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-semibold" title={name}>{name}</p>
        <EquivalentValue value={value} />
      </div>
      <p className="mt-1 truncate text-xs text-muted">{note}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper">
        <div className="h-full rounded-full" style={{ width: value == null ? '0%' : `${Math.max(value, 2)}%`, background: barColor(value) }} />
      </div>
    </article>
  );
}

function Donut({ parts }: { parts: { id?: string; label: string; count: number; color: string }[] }) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let cursor = 0;
  const slices = total === 0 ? [] : parts.filter((part) => part.count > 0).map((part) => {
    const length = (part.count / total) * circumference;
    const slice = { ...part, length, offset: cursor };
    cursor += length;
    return slice;
  });
  return (
    <div>
      <svg viewBox="0 0 100 100" className="mx-auto h-28 w-28" role="img" aria-label="Distribution">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="rgb(var(--paper))" strokeWidth="14" />
        {slices.map((slice) => (
          <circle
            key={slice.id ?? `${slice.label}-${slice.offset}`}
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth="14"
            strokeDasharray={`${slice.length} ${circumference - slice.length}`}
            strokeDashoffset={-slice.offset}
            transform="rotate(-90 50 50)"
          />
        ))}
        <text x="50" y="54" textAnchor="middle" fill="rgb(var(--ink))" fontSize="16" fontWeight="700">{total}</text>
      </svg>
      <ul className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
        {parts.map((part) => (
          <li key={part.id ?? part.label} className="flex min-w-0 items-center gap-1.5" title={`${part.label}: ${part.count}`}>
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: part.color }} />
            <span className="truncate">{part.label}</span>
            <span className="ml-auto tabular">{part.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ColumnChart({ rows, max }: { rows: { label: string; value: number; color: string; title?: string; caption?: string }[]; max?: number }) {
  if (!rows.length) return <p className="text-sm text-muted">Nothing is recorded here yet.</p>;
  const peak = max ?? Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="flex h-36 items-end gap-1">
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={row.title ?? row.label}>
          <span className="text-[11px] font-semibold tabular">{row.caption ?? row.value}</span>
          <div className="mt-1 flex h-24 w-full items-end justify-center">
            <div className="w-full rounded-t-md" style={{ height: `${row.value > 0 ? Math.max(8, (row.value / peak) * 100) : 0}%`, background: row.color }} />
          </div>
          <span className="mt-1 w-full truncate text-center text-[11px] text-muted">{row.label}</span>
        </div>
      ))}
    </div>
  );
}

function Spread({ low, mean, median, high }: { low: number | null; mean: number | null; median: number | null; high: number | null }) {
  const marks = [
    { label: 'Low', value: low },
    { label: 'Mean', value: mean },
    { label: 'Median', value: median },
    { label: 'High', value: high },
  ];
  const place = (value: number) => 8 + (Math.min(100, Math.max(0, value)) / 100) * 184;
  return (
    <div>
      <svg viewBox="0 0 200 48" className="h-12 w-full" role="img" aria-label="Grade spread">
        <line x1="8" y1="24" x2="192" y2="24" stroke="rgb(var(--paper))" strokeWidth="6" strokeLinecap="round" />
        {low != null && high != null ? <line x1={place(low)} y1="24" x2={place(high)} y2="24" stroke="rgb(var(--accent))" strokeWidth="6" strokeLinecap="round" /> : null}
        {marks.map((mark) => mark.value == null ? null : <circle key={mark.label} cx={place(mark.value)} cy="24" r="4.5" fill={barColor(mark.value)} />)}
      </svg>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {marks.map((mark) => (
          <li key={mark.label} className="flex items-center justify-between gap-2">
            <span className="text-muted">{mark.label}</span>
            <span className="font-semibold tabular">{formatGrade(mark.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function rangeColor(range: GradeScaleRange | undefined): string {
  if (!range) return 'rgb(var(--accent))';
  if (!range.is_passing) return 'rgb(var(--danger))';
  if (range.min_grade >= 90) return 'rgb(var(--pass))';
  if (range.min_grade >= 85) return 'rgb(var(--pass) / 0.72)';
  if (range.min_grade >= 80) return 'rgb(var(--accent))';
  return 'rgb(var(--warn))';
}

function scaleBand(value: number, ranges: GradeScaleRange[]): GradeScaleRange | undefined {
  const matches = ranges.filter((range) => value >= range.min_grade - 0.001 && value <= range.max_grade + 0.001);
  matches.sort((left, right) => left.max_grade - left.min_grade - (right.max_grade - right.min_grade));
  return matches[0];
}

function bandLabel(range: GradeScaleRange): string {
  return range.display_value === NUMERIC_DISPLAY ? range.remark || 'Grade' : range.display_value;
}

function descriptorOf(value: number | null, ranges: GradeScaleRange[]): string {
  if (value == null) return 'Incomplete';
  const match = scaleBand(value, ranges);
  if (!match) return '—';
  return match.remark || bandLabel(match);
}

function barColor(value: number | null): string {
  if (value == null) return 'rgb(var(--line))';
  if (value >= 90) return 'rgb(var(--pass))';
  if (value >= 85) return 'rgb(var(--pass) / 0.72)';
  if (value >= 80) return 'rgb(var(--accent))';
  if (value >= 75) return 'rgb(var(--warn))';
  return 'rgb(var(--danger))';
}
