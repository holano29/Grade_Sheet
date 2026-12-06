import { useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { categoriesInPeriod, classComputationCheck, classStats } from '../engine/gradeCalculator';
import { useClassResults } from '../engine/equivalentBridge';
import { formatGrade, studentLabel } from '../lib/format';
import { ClassGradeScheduler } from '../components/ClassGradeScheduler';
import { EquivalentValue } from '../components/EquivalentValue';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { GradeTree, type GradeTreeHandle } from '../components/tree/GradeTree';
import { InspectorDrawer } from '../components/tree/InspectorDrawer';
import { Badge, Button } from '../components/ui';
import type { RosterEntry } from '../types';

type Row = RosterEntry & { risk: string };

const TABS = [
  { id: 'grades', label: 'Semester grade overview' },
  { id: 'graph', label: 'Graph view' },
] as const;

export function OverviewPage() {
  const nodes = useGradeStore((state) => state.nodes);
  const roster = useGradeStore((state) => state.roster);
  const periods = useGradeStore((state) => state.periods);
  const classId = useGradeStore((state) => state.activeClassId ?? '');
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('grades');
  const [showDropped, setShowDropped] = useState(false);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'all' | 'risk' | 'fail' | 'incomplete'>('all');
  const [inspector, setInspector] = useState<string | null>(null);
  const graphRef = useRef<GradeTreeHandle>(null);
  const active = useMemo(
    () => roster.filter((student) => student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))),
    [roster],
  );
  const results = useClassResults(classId);
  const stats = classStats(results.filter((result) => active.some((student) => student.id === result.studentId)));
  const categories = nodes.filter((node) => node.node_type === 'CATEGORY' && node.class_id === classId).sort((a, b) => a.order_index - b.order_index);
  const check = classId ? classComputationCheck(nodes, classId, periods) : null;
  const homePeriod = periods[0]?.id ?? '';
  const visible = showDropped ? [...roster].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))) : active;

  const columns = useMemo<ColumnDef<Row, unknown>[]>(() => {
    const byStudent = new Map(results.map((result) => [result.studentId, result]));
    return [
      {
        id: 'student',
        header: 'Student',
        meta: { sticky: true },
        cell: ({ row }) => (
          <div>
            <div className="font-semibold">{studentLabel(row.original)}</div>
            <div className="text-[11px] text-muted">{row.original.student_number}{row.original.status === 'DROPPED' ? ' · Dropped' : ''}</div>
          </div>
        ),
      },
      ...(periods.length > 1 ? periods.flatMap((period) => {
        const mine = categoriesInPeriod(nodes, classId, period.id, homePeriod);
        return [
          ...mine.map((category) => ({
            id: category.id,
            header: () => (
              <div>
                <div>{category.title}</div>
                <div className="font-normal text-brass">{period.name} · {category.weight_percentage}%</div>
              </div>
            ),
            cell: ({ row }: { row: { original: Row } }) => (
              <EquivalentValue value={byStudent.get(row.original.id)?.categories.find((item) => item.nodeId === category.id)?.transmuted} />
            ),
          })),
          {
            id: `period-${period.id}`,
            header: () => (
              <div>
                <div>{period.name}</div>
                <div className="font-normal text-brass">{period.weight_percentage}% of the class</div>
              </div>
            ),
            cell: ({ row }: { row: { original: Row } }) => (
              <EquivalentValue value={byStudent.get(row.original.id)?.periods.find((item) => item.periodId === period.id)?.numeric} />
            ),
          },
        ];
      }) : categories.map((category) => ({
        id: category.id,
        header: () => (
          <div>
            <div>{category.title}</div>
            <div className="font-normal text-brass">{category.weight_percentage}%</div>
          </div>
        ),
        cell: ({ row }: { row: { original: Row } }) => (
          <EquivalentValue value={byStudent.get(row.original.id)?.categories.find((item) => item.nodeId === category.id)?.transmuted} />
        ),
      }))),
      { id: 'numeric', header: 'Final numeric', cell: ({ row }) => <EquivalentValue value={byStudent.get(row.original.id)?.numeric} /> },
      {
        id: 'display',
        header: 'Representation',
        cell: ({ row }) => {
          const result = byStudent.get(row.original.id);
          return <EquivalentValue value={result?.numeric}>{result?.representation.display ?? '—'}</EquivalentValue>;
        },
      },
      { id: 'remark', header: 'Remarks', cell: ({ row }) => byStudent.get(row.original.id)?.representation.remark ?? 'Incomplete' },
    ];
  }, [categories, classId, homePeriod, nodes, periods, results]);

  const rows: Row[] = visible.filter((student) => {
    const result = results.find((item) => item.studentId === student.id);
    const risk = result?.representation.risk;
    if (view === 'risk' && risk !== 'watch' && risk !== 'fail') return false;
    if (view === 'fail' && risk !== 'fail') return false;
    if (view === 'incomplete' && (student.status === 'DROPPED' || result?.numeric != null)) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return studentLabel(student).toLowerCase().includes(needle) || student.student_number.toLowerCase().includes(needle);
  }).map((student) => ({
    ...student,
    risk: results.find((result) => result.studentId === student.id)?.representation.risk ?? (student.status === 'DROPPED' ? 'dropped' : 'none'),
  }));

  return (
    <div className="space-y-4 px-5 py-5">
      <ClassGradeScheduler classId={classId} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">{tab === 'grades' ? 'Semester grade overview' : 'Graph view'}</h2>
          <p className="text-sm text-muted">
            {tab === 'grades'
              ? 'The class is the sum of its grading periods. Each period is the sum of its component groups. A group is an average of its components, or sub-groups combined by the percentages you set.'
              : 'Drag any card to move it. Scroll to zoom. Organize layout lines the class up again. Drop a component onto a group to move it there.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {check ? <Badge ok={check.valid}>{check.label}</Badge> : null}
          {tab === 'grades' ? <span className="text-sm text-muted">{stats.graded} graded · {stats.failing} failing</span> : null}
          {tab === 'graph' ? <Button onClick={() => graphRef.current?.organize()}>Organize layout</Button> : null}
        </div>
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
      {tab === 'grades' ? (
        <>
          <div className="grid gap-3 sm:grid-cols-5">
            <Stat label="Mean" value={formatGrade(stats.mean)} />
            <Stat label="Median" value={formatGrade(stats.median)} />
            <Stat label="Highest" value={formatGrade(stats.highest)} />
            <Stat label="Lowest" value={formatGrade(stats.lowest)} />
            <Stat label="At risk" value={String(stats.atRisk)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="h-9 rounded-md border border-line bg-surface px-3 text-sm"
              value={query}
              placeholder="Find a student"
              aria-label="Find a student"
              onChange={(event) => setQuery(event.target.value)}
            />
            {([
              ['all', 'All'],
              ['risk', 'At risk'],
              ['fail', 'Failing'],
              ['incomplete', 'Incomplete'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`rounded-full px-3 py-1 text-sm font-semibold ${view === id ? 'bg-accent text-on-accent' : 'bg-surface text-ink'}`}
                onClick={() => setView(id)}
              >
                {label}
              </button>
            ))}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} />
              Show dropped students
            </label>
          </div>
          <DataGrid
            data={rows}
            columns={columns}
            getRowId={(row) => row.id}
            empty={query.trim() || view !== 'all' ? 'No students match this view.' : 'Add students to start recording grades.'}
            rowClassName={(row) => row.status === 'DROPPED' ? 'row-dropped' : row.risk === 'fail' ? 'row-fail' : row.risk === 'watch' ? 'row-watch' : ''}
          />
        </>
      ) : (
        <GradeTree ref={graphRef} onOpen={setInspector} />
      )}
      <InspectorDrawer nodeId={inspector} onClose={() => setInspector(null)} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card">
      <p className="text-[11px] uppercase tracking-[0.14em] text-brass">{label}</p>
      <p className="tabular font-display text-3xl">{value}</p>
    </div>
  );
}
