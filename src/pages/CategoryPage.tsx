import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { componentsOf, componentPeriodId, numberStats } from '../engine/gradeCalculator';
import { requestEquivalents, useCategoryGrade, useComponentGrade } from '../engine/equivalentBridge';
import { evenPercents, formatGrade, formatPercent, studentLabel } from '../lib/format';
import { parseScoreTable, scoreGridText, scoreToken, writeClipboard } from '../lib/scoreClipboard';
import { EquivalentValue } from '../components/EquivalentValue';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { NumberCell } from '../components/grids/cells';
import { Button } from '../components/ui';
import type { ComponentGroup, ContributionMode, GradeNode, RosterEntry } from '../types';

export function CategoryPage() {
  const { categoryId = '' } = useParams();
  const nodes = useGradeStore((state) => state.nodes);
  const roster = useGradeStore((state) => state.roster);
  const classId = useGradeStore((state) => state.activeClassId ?? '');
  const componentGroups = useGradeStore((state) => state.componentGroups);
  const periods = useGradeStore((state) => state.periods);
  const [equivalents, setEquivalents] = useState(false);
  const [showDropped, setShowDropped] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const category = nodes.find((node) => node.id === categoryId);
  const items = useMemo(() => componentsOf(nodes, classId, categoryId), [nodes, classId, categoryId]);
  const students = useMemo(
    () => [...roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))),
    [roster, showDropped],
  );
  const mode = category?.contribution_mode ?? 'CUSTOM';
  const groups = useMemo(() => componentGroups.filter((group) => group.category_id === categoryId), [componentGroups, categoryId]);
  const categoryLocked = Boolean(category?.is_locked);
  const needsGrades = equivalents || items.some((item) => item.component_subtype === 'RECITATION');

  async function copySheet() {
    const header = ['Student', ...items.map((item) => item.title)];
    const rows = students.map((student) => [studentLabel(student), ...items.map((item) => shownScore(student.id, item.id))]);
    try {
      await writeClipboard(scoreGridText([header, ...rows]));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  async function pasteFile(file: File) {
    const table = parseScoreTable(await file.text());
    const startCol = Math.max(items.findIndex((item) => canEditScore(item, nodes)), 0);
    await pasteScores(students, items, nodes, 0, startCol, table);
  }

  const columns = useMemo<ColumnDef<RosterEntry, unknown>[]>(() => {
    const shares = evenPercents(items.length);
    const base: ColumnDef<RosterEntry, unknown>[] = [
      {
        id: 'student',
        header: 'Student',
        meta: { sticky: true },
        cell: ({ row }) => studentLabel(row.original),
      },
    ];
    items.forEach((item, index) => {
      const derived = item.component_subtype === 'ATTENDANCE' || item.component_subtype === 'RECITATION';
      const recitation = item.component_subtype === 'RECITATION';
      const readOnly = item.is_locked || derived || categoryLocked;
      const periodId = componentPeriodId(item, nodes);
      const periodName = periods.find((period) => period.id === periodId)?.name ?? '';
      base.push({
        id: item.id,
        header: () => (
          <div>
            <div className="flex items-center justify-center gap-1">
              {item.title}
              <button type="button" aria-label={item.is_locked ? 'Unlock component' : 'Lock component'} onClick={() => void useGradeStore.getState().toggleLock(item.id)}>{item.is_locked ? '🔒' : '🔓'}</button>
            </div>
            <div className="font-normal">max {item.max_score} · {shareLabel(item, index, items.length, shares, mode, groups)}</div>
            {recitation && periodName ? <div className="font-normal">{periodName}</div> : null}
            {recitation ? <div className="font-normal text-muted">Points and grade are computed</div> : <ColumnStats nodeId={item.id} />}
          </div>
        ),
        cell: ({ row }) => {
          const field = (
            <ScoreCell
              studentId={row.original.id}
              nodeId={item.id}
              row={row.index}
              col={index}
              readOnly={readOnly}
              maxScore={item.max_score}
              onPasteBlock={(table) => void pasteScores(students, items, nodes, row.index, index, table)}
              onCopyBlock={() => scoreGridText(students.slice(row.index).map((student) => items.slice(index).map((column) => shownScore(student.id, column.id))))}
            />
          );
          if (!recitation) return field;
          return (
            <div className="space-y-1 py-1 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Points</div>
              {field}
              <div className="text-[11px] text-muted">Grade <RecitationGrade studentId={row.original.id} nodeId={item.id} /></div>
            </div>
          );
        },
      });
      if (equivalents) {
        base.push({
          id: `${item.id}-eq`,
          header: 'Equivalent',
          cell: ({ row }) => <ComponentEquivalent studentId={row.original.id} nodeId={item.id} />,
        });
      }
    });
    if (equivalents) {
      base.push({
        id: 'average',
        header: 'Category average',
        cell: ({ row }) => <CategoryEquivalent studentId={row.original.id} categoryId={categoryId} />,
      });
    }
    return base;
  }, [items, equivalents, categoryLocked, categoryId, nodes, periods, mode, groups, students]);

  if (!category) return <p className="p-6">This category is not in the open class.</p>;

  return (
    <div className="space-y-4 px-5 py-5">
      {needsGrades ? <EquivalentScheduler categoryId={categoryId} classId={classId} /> : null}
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
          <Button onClick={() => void copySheet()}>{copied ? 'Copied' : 'Copy scores'}</Button>
          <Button onClick={() => fileRef.current?.click()}>Paste from file</Button>
          <input
            ref={fileRef}
            className="hidden"
            type="file"
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void pasteFile(file);
            }}
          />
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
      <p className="text-xs text-muted">
        Type X in an unlocked score to excuse it. The score stays on the sheet and is left out of the grade, the same way a blank score is.
      </p>
      <p className="text-xs text-muted">
        {items.some((item) => item.component_subtype === 'RECITATION')
          ? 'Recitation points are the total for this grading period, from the meetings included for the period and any additional point columns. The grade under each total is computed from those points and counts in this category. Other scores can be pasted from Excel, a CSV, or a text file.'
          : 'Arrow keys, Enter, and Tab move across cells. Paste a column from Excel, a CSV, or a text file with one score on each line, starting at the selected cell. Copy scores sends the sheet to the clipboard. Attendance and recitation columns are filled from their own pages.'}
      </p>
      <DataGrid data={students} columns={columns} getRowId={(row) => row.id} empty="Add students before entering scores." rowClassName={(row) => row.status === 'DROPPED' ? 'row-dropped' : ''} />
    </div>
  );
}

function EquivalentScheduler({ categoryId, classId }: { categoryId: string; classId: string }) {
  const scores = useGradeStore((state) => state.scores);
  const nodes = useGradeStore((state) => state.nodes);
  const tables = useGradeStore((state) => state.tables);
  const ranges = useGradeStore((state) => state.ranges);
  const entries = useGradeStore((state) => state.entries);
  const periods = useGradeStore((state) => state.periods);
  const componentGroups = useGradeStore((state) => state.componentGroups);
  const classRecord = useGradeStore((state) => state.classRecord);
  const scaleRanges = useGradeStore((state) => state.scaleRanges);
  const roster = useGradeStore((state) => state.roster);
  useEffect(() => {
    const scaleId = classRecord?.active_grade_scale_id;
    requestEquivalents({
      categoryId,
      classId,
      studentIds: roster.map((student) => student.id),
      nodes,
      scores,
      tables,
      ranges,
      scaleRanges: scaleRanges.filter((range) => range.scale_id === scaleId),
      context: {
        entries,
        groupId: classRecord?.transmutation_group_id ?? null,
        periods,
        componentGroups,
      },
    });
  }, [categoryId, classId, scores, nodes, tables, ranges, entries, periods, componentGroups, classRecord, scaleRanges, roster]);
  return null;
}

function ScoreCell({
  studentId,
  nodeId,
  row,
  col,
  readOnly,
  maxScore,
  onPasteBlock,
  onCopyBlock,
}: {
  studentId: string;
  nodeId: string;
  row: number;
  col: number;
  readOnly: boolean;
  maxScore: number;
  onPasteBlock: (table: string[][]) => void;
  onCopyBlock: () => string;
}) {
  const shown = useGradeStore((state) => {
    const score = state.scores.find((item) => item.student_id === studentId && item.node_id === nodeId);
    return `${score?.raw_score ?? ''}\0${score?.raw_mark ?? ''}`;
  });
  const split = shown.indexOf('\0');
  const rawText = shown.slice(0, split);
  const mark = shown.slice(split + 1);
  const raw = rawText === '' ? null : Number(rawText);
  return (
    <NumberCell
      row={row}
      col={col}
      value={raw !== null && Number.isFinite(raw) ? raw : null}
      mark={mark}
      readOnly={readOnly}
      over={raw !== null && raw > maxScore}
      onCommit={(value, nextMark) => void useGradeStore.getState().setScore(studentId, nodeId, value, nextMark)}
      onPasteBlock={onPasteBlock}
      onCopyBlock={onCopyBlock}
    />
  );
}

function ColumnStats({ nodeId }: { nodeId: string }) {
  const label = useGradeStore((state) => {
    const raws: number[] = [];
    for (const student of state.roster) {
      if (student.status !== 'ACTIVE') continue;
      const score = state.scores.find((item) => item.student_id === student.id && item.node_id === nodeId);
      if (score?.raw_score != null) raws.push(score.raw_score);
    }
    const stats = numberStats(raws);
    return `μ ${formatGrade(stats.mean)} · ↑ ${formatGrade(stats.high)} · ↓ ${formatGrade(stats.low)}`;
  });
  return <div className="font-normal text-muted">{label}</div>;
}

function RecitationGrade({ studentId, nodeId }: { studentId: string; nodeId: string }) {
  const grade = useComponentGrade(studentId, nodeId);
  return <EquivalentValue value={grade.transmuted} />;
}

function ComponentEquivalent({ studentId, nodeId }: { studentId: string; nodeId: string }) {
  const grade = useComponentGrade(studentId, nodeId);
  return (
    <div className="space-y-1 text-center">
      <EquivalentValue value={grade.transmuted} />
      {grade.share != null ? <div className="text-[11px] text-muted">{formatPercent(grade.share)} · adds {formatGrade(grade.contribution)}</div> : null}
    </div>
  );
}

function CategoryEquivalent({ studentId, categoryId }: { studentId: string; categoryId: string }) {
  const value = useCategoryGrade(studentId, categoryId);
  return <EquivalentValue value={value} />;
}

function shownScore(studentId: string, nodeId: string): string {
  const score = useGradeStore.getState().scores.find((item) => item.student_id === studentId && item.node_id === nodeId);
  return scoreText(score?.raw_score, score?.raw_mark);
}

async function pasteScores(students: RosterEntry[], items: GradeNode[], nodes: GradeNode[], startRow: number, startCol: number, table: string[][]) {
  const updates: { studentId: string; nodeId: string; raw: number | null; mark: string }[] = [];
  table.forEach((line, rowOffset) => {
    const student = students[startRow + rowOffset];
    if (!student) return;
    line.forEach((token, colOffset) => {
      const item = items[startCol + colOffset];
      if (!item || !canEditScore(item, nodes)) return;
      const score = scoreToken(token);
      updates.push({ studentId: student.id, nodeId: item.id, raw: score.raw, mark: score.mark });
    });
  });
  if (updates.length) await useGradeStore.getState().setScores(updates);
}

function scoreText(raw: number | null | undefined, mark: string | undefined): string {
  if (mark) return mark;
  return raw == null ? '' : String(raw);
}

function canEditScore(item: GradeNode, nodes: GradeNode[]): boolean {
  if (item.component_subtype === 'ATTENDANCE' || item.component_subtype === 'RECITATION' || item.is_locked) return false;
  return !nodes.find((node) => node.id === item.parent_id)?.is_locked;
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
