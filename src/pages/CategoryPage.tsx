import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { componentsOf, computeStudent, numberStats } from '../engine/gradeCalculator';
import { evenPercents, formatGrade, formatPercent, studentLabel } from '../lib/format';
import { EquivalentValue } from '../components/EquivalentValue';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { NumberCell } from '../components/grids/cells';
import type { ComponentGroup, ContributionMode, GradeNode, RosterEntry } from '../types';

export function CategoryPage() {
  const { categoryId = '' } = useParams();
  const state = useGradeStore();
  const [equivalents, setEquivalents] = useState(false);
  const [showDropped, setShowDropped] = useState(false);
  const category = state.nodes.find((node) => node.id === categoryId);
  const classId = state.activeClassId ?? '';
  const items = componentsOf(state.nodes, classId, categoryId);
  const scaleRanges = state.scaleRanges.filter((range) => range.scale_id === state.classRecord?.active_grade_scale_id);
  const gradeContext = { entries: state.entries, groupId: state.classRecord?.transmutation_group_id ?? null, periods: state.periods, componentGroups: state.componentGroups };
  const students = [...state.roster]
    .filter((student) => showDropped || student.status === 'ACTIVE')
    .sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  const mode = category?.contribution_mode ?? 'CUSTOM';
  const groups = state.componentGroups.filter((group) => group.category_id === categoryId);
  const shares = evenPercents(items.length);

  const columns = useMemo<ColumnDef<RosterEntry, unknown>[]>(() => {
    const base: ColumnDef<RosterEntry, unknown>[] = [
      {
        id: 'student',
        header: 'Student',
        meta: { sticky: true },
        cell: ({ row }) => studentLabel(row.original),
      },
    ];
    items.forEach((item, index) => {
      const raws = state.roster
        .filter((student) => student.status === 'ACTIVE')
        .map((student) => state.scores.find((score) => score.student_id === student.id && score.node_id === item.id)?.raw_score ?? null)
        .filter((value): value is number => value !== null && value !== undefined);
      const stats = numberStats(raws);
      const derived = item.component_subtype === 'ATTENDANCE' || item.component_subtype === 'RECITATION';
      base.push({
        id: item.id,
        header: () => (
          <div>
            <div className="flex items-center justify-center gap-1">
              {item.title}
              <button type="button" aria-label={item.is_locked ? 'Unlock component' : 'Lock component'} onClick={() => void state.toggleLock(item.id)}>{item.is_locked ? '🔒' : '🔓'}</button>
            </div>
            <div className="font-normal">max {item.max_score} · {shareLabel(item, index, items.length, shares, mode, state.componentGroups)}</div>
            <div className="font-normal text-muted">μ {formatGrade(stats.mean)} · ↑ {formatGrade(stats.high)} · ↓ {formatGrade(stats.low)}</div>
          </div>
        ),
        cell: ({ row }) => {
          const score = state.scores.find((itemScore) => itemScore.student_id === row.original.id && itemScore.node_id === item.id);
          const raw = score?.raw_score ?? null;
          return (
            <NumberCell
              row={row.index}
              col={index}
              value={raw}
              mark={score?.raw_mark ?? ''}
              readOnly={item.is_locked || derived || Boolean(state.nodes.find((node) => node.id === item.parent_id)?.is_locked)}
              over={raw !== null && raw > item.max_score}
              onCommit={(value, mark) => void state.setScore(row.original.id, item.id, value, mark)}
            />
          );
        },
      });
      if (equivalents) {
        base.push({
          id: `${item.id}-eq`,
          header: 'Equivalent',
          cell: ({ row }) => {
            const result = computeStudent(row.original.id, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, gradeContext);
            const score = result.categories.find((entry) => entry.nodeId === categoryId)?.components.find((component) => component.nodeId === item.id);
            return (
              <div className="space-y-1 text-center">
                <EquivalentValue value={score?.transmuted} />
                {score?.share != null ? <div className="text-[11px] text-muted">{formatPercent(score.share)} · adds {formatGrade(score.contribution)}</div> : null}
              </div>
            );
          },
        });
      }
    });
    if (equivalents) {
      base.push({
        id: 'average',
        header: 'Category average',
        cell: ({ row }) => {
          const result = computeStudent(row.original.id, classId, state.nodes, state.scores, state.tables, state.ranges, scaleRanges, gradeContext);
          return <EquivalentValue value={result.categories.find((entry) => entry.nodeId === categoryId)?.transmuted} />;
        },
      });
    }
    return base;
  }, [items, equivalents, state, classId, scaleRanges, categoryId]);

  if (!category) return <p className="p-6">This category is not in the open class.</p>;

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">{category.title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link className="inline-flex items-center justify-center rounded-md bg-accent px-3 py-2 text-sm font-semibold text-on-accent hover:bg-accent-strong" to={`/class/${classId}/category/${category.id}/components`}>
            Component settings
          </Link>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={equivalents} onChange={(event) => setEquivalents(event.target.checked)} />
            Show equivalents
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} />
            Dropped
          </label>
        </div>
      </div>
      {mode === 'GROUPS' && groups.length > 0 ? (
        <section className="grid gap-2 sm:grid-cols-2">
          {groups.map((group) => {
            const members = items.filter((item) => item.group_id === group.id);
            return (
              <div key={group.id} className="rounded-xl border border-line bg-surface px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-semibold">{group.title}</h3>
                  <span className="text-sm text-muted">{formatPercent(group.weight_percentage)}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{members.length ? members.map((item) => item.title).join(', ') : 'No components in this sub-group.'}</p>
              </div>
            );
          })}
        </section>
      ) : null}
      <p className="text-xs text-muted">Arrow keys, Enter, and Tab move across cells. Attendance and recitation columns are filled from their own pages.</p>
      <DataGrid data={students} columns={columns} getRowId={(row) => row.id} empty="Add students before entering scores." rowClassName={(row) => row.status === 'DROPPED' ? 'row-dropped' : ''} />
    </div>
  );
}

function shareLabel(
  item: GradeNode,
  index: number,
  count: number,
  shares: number[],
  mode: ContributionMode,
  groups: ComponentGroup[],
): string {
  if (mode === 'EQUAL') return formatPercent(shares[index] ?? (count ? 100 / count : 0));
  if (mode === 'GROUPS') {
    const group = groups.find((entry) => entry.id === item.group_id);
    if (group) return `${group.title} avg ${formatPercent(group.weight_percentage)}`;
  }
  return formatPercent(item.weight_percentage);
}
