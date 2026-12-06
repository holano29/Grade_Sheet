import { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { componentPeriodId } from '../engine/gradeCalculator';
import { studentLabel, todayIso } from '../lib/format';
import { parseScoreTable, scoreGridText, scoreToken, writeClipboard } from '../lib/scoreClipboard';
import { useGradeStore } from '../store/useGradeStore';
import { PeriodMeetingsModal } from '../components/PeriodMeetingsModal';
import { DataGrid } from '../components/grids/DataGrid';
import { NumberCell } from '../components/grids/cells';
import { Button, Field, Modal, controlClass } from '../components/ui';
import type { ClassSession, RecitationColumn, RosterEntry } from '../types';

type SheetColumn = { kind: 'session'; session: ClassSession } | { kind: 'extra'; column: RecitationColumn };

export function RecitationPage() {
  const state = useGradeStore();
  const [showDropped, setShowDropped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editingPeriods, setEditingPeriods] = useState(false);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const students = [...state.roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  const sessions = [...state.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1));
  const extraColumns = [...state.recitationColumns].sort((a, b) => a.order_index - b.order_index);
  const start = state.classRecord?.start_date ?? todayIso();
  const hasComponent = state.nodes.some((node) => node.component_subtype === 'RECITATION');
  const periodTargets = state.periods.map((period) => {
    const component = state.nodes.find((node) => node.node_type === 'COMPONENT' && node.component_subtype === 'RECITATION' && componentPeriodId(node, state.nodes) === period.id);
    const category = component ? state.nodes.find((node) => node.id === component.parent_id) : undefined;
    return { period, category };
  });
  const groups = new Map<string, ClassSession[]>();
  for (const session of sessions) {
    const label = weekLabel(start, session.session_date);
    groups.set(label, [...(groups.get(label) ?? []), session]);
  }
  const sheetColumns: SheetColumn[] = [
    ...[...groups.values()].flat().map((session) => ({ kind: 'session' as const, session })),
    ...extraColumns.map((column) => ({ kind: 'extra' as const, column })),
  ];

  function pointsText(studentId: string, column: SheetColumn): string {
    if (column.kind === 'session') {
      const points = state.recitation.find((record) => record.session_id === column.session.id && record.student_id === studentId)?.points;
      return points == null ? '' : String(points);
    }
    const points = state.recitationExtras.find((point) => point.column_id === column.column.id && point.student_id === studentId)?.points;
    return points == null ? '' : String(points);
  }

  async function pastePoints(startRow: number, startCol: number, table: string[][]) {
    const meetings: { sessionId: string; studentId: string; points: number | null }[] = [];
    const extras: { columnId: string; studentId: string; points: number | null }[] = [];
    table.forEach((line, rowOffset) => {
      const student = students[startRow + rowOffset];
      if (!student) return;
      line.forEach((token, colOffset) => {
        const column = sheetColumns[startCol + colOffset];
        if (!column) return;
        const points = scoreToken(token).raw;
        if (column.kind === 'session') {
          if (column.session.is_locked) return;
          if (state.recitationLocks.some((lock) => lock.session_id === column.session.id && lock.student_id === student.id)) return;
          meetings.push({ sessionId: column.session.id, studentId: student.id, points });
        } else {
          if (state.extraLocks.some((lock) => lock.column_id === column.column.id && lock.student_id === student.id)) return;
          extras.push({ columnId: column.column.id, studentId: student.id, points });
        }
      });
    });
    if (meetings.length || extras.length) await state.setRecitations(meetings, extras);
  }

  function copyPoints(startRow: number, startCol: number): string {
    return scoreGridText(students.slice(startRow).map((student) => sheetColumns.slice(startCol).map((column) => pointsText(student.id, column))));
  }

  function columnHeading(column: SheetColumn): string {
    return column.kind === 'session' ? weekdayLabel(column.session.session_date) : column.column.title;
  }

  async function copySheet() {
    const header = ['Student', ...sheetColumns.map(columnHeading)];
    const rows = students.map((student) => [studentLabel(student), ...sheetColumns.map((column) => pointsText(student.id, column))]);
    try {
      await writeClipboard(scoreGridText([header, ...rows]));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const columns = useMemo<ColumnDef<RosterEntry, unknown>[]>(() => {
    let col = 0;
    const grouped: ColumnDef<RosterEntry, unknown>[] = [
      { id: 'student', header: 'Student', meta: { sticky: true }, cell: ({ row }) => studentLabel(row.original) },
    ];
    for (const [label, weekSessions] of groups) {
      grouped.push({
        id: label,
        header: label,
        columns: weekSessions.map((session) => {
          const columnIndex = col;
          col += 1;
          const periodName = state.periods.find((period) => period.id === session.grading_period_id)?.name ?? 'Not counted';
          return {
            id: session.id,
            header: () => (
              <div>
                <div>{weekdayLabel(session.session_date)}</div>
                <div className="font-normal">{session.session_type === 'MAKE_UP' ? 'Make-up' : 'Class'}</div>
                <div className="font-normal text-muted">{periodName}</div>
                <button type="button" className="lock-toggle" aria-label={session.is_locked ? 'Unlock meeting' : 'Lock meeting'} aria-pressed={session.is_locked} onClick={() => void state.toggleSessionLock(session.id)}>{session.is_locked ? '🔒' : '🔓'}</button>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => {
              const points = state.recitation.find((record) => record.session_id === session.id && record.student_id === row.original.id)?.points ?? null;
              const recordLocked = state.recitationLocks.some((lock) => lock.session_id === session.id && lock.student_id === row.original.id);
              const locked = session.is_locked || recordLocked;
              return (
                <div className="flex items-center gap-1 pr-1">
                  <NumberCell
                    row={row.index}
                    col={columnIndex}
                    value={points}
                    readOnly={locked}
                    onCommit={(value) => void state.setRecitation(session.id, row.original.id, value)}
                    onPasteBlock={(table) => void pastePoints(row.index, columnIndex, table)}
                    onCopyBlock={() => copyPoints(row.index, columnIndex)}
                  />
                  <div className="step-stack">
                    <button type="button" aria-label="Add 1 point" disabled={locked} onClick={() => void state.setRecitation(session.id, row.original.id, (points ?? 0) + 1)}>+1</button>
                    <button type="button" aria-label="Subtract 1 point" disabled={locked || points == null || points <= 0} onClick={() => { if (points == null || points <= 0) return; void state.setRecitation(session.id, row.original.id, Math.round((points - 1) * 100) / 100); }}>−1</button>
                    <button type="button" aria-label={recordLocked ? 'Unlock recitation record' : 'Lock recitation record'} aria-pressed={recordLocked} disabled={session.is_locked} onClick={() => void state.toggleRecitationLock(session.id, row.original.id)}>{recordLocked ? '🔒' : '🔓'}</button>
                  </div>
                </div>
              );
            },
          };
        }),
      });
    }
    if (extraColumns.length) {
      grouped.push({
        id: 'additional-points',
        header: 'Additional points',
        columns: extraColumns.map((column) => {
          const columnIndex = col;
          col += 1;
          const periodName = state.periods.find((period) => period.id === column.grading_period_id)?.name ?? 'Not counted';
          return {
            id: column.id,
            header: () => (
              <div>
                <div>{column.title}</div>
                <div className="font-normal text-muted">{periodName}</div>
                <button type="button" className="font-normal text-danger" onClick={() => void state.removeRecitationColumn(column.id)}>Remove</button>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => {
              const points = state.recitationExtras.find((point) => point.column_id === column.id && point.student_id === row.original.id)?.points ?? null;
              const recordLocked = state.extraLocks.some((lock) => lock.column_id === column.id && lock.student_id === row.original.id);
              return (
                <div className="flex items-center gap-1 pr-1">
                  <NumberCell
                    row={row.index}
                    col={columnIndex}
                    value={points}
                    readOnly={recordLocked}
                    onCommit={(value) => void state.setExtraRecitation(column.id, row.original.id, value)}
                    onPasteBlock={(table) => void pastePoints(row.index, columnIndex, table)}
                    onCopyBlock={() => copyPoints(row.index, columnIndex)}
                  />
                  <button type="button" className="lock-toggle" aria-label={recordLocked ? 'Unlock recitation record' : 'Lock recitation record'} aria-pressed={recordLocked} onClick={() => void state.toggleExtraLock(column.id, row.original.id)}>{recordLocked ? '🔒' : '🔓'}</button>
                </div>
              );
            },
          };
        }),
      });
    }
    grouped.push({
      id: 'total',
      header: 'Total',
      cell: ({ row }) => {
        const meetings = state.recitation.filter((record) => record.student_id === row.original.id).reduce((sum, record) => sum + record.points, 0);
        const added = state.recitationExtras.filter((point) => point.student_id === row.original.id).reduce((sum, point) => sum + point.points, 0);
        const total = meetings + added;
        return total ? String(total) : '—';
      },
    });
    return grouped;
  }, [state, students, groups, extraColumns]);

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">Recitation</h2>
          <p className="max-w-3xl text-sm text-muted">
            The sheet lists every meeting in the semester. The meetings counted in each grading period are the same ones chosen for attendance.
            Additional point columns are extra scores, not class meetings, and each one counts in the grading period you choose.
            Paste one score per line, or copy the sheet to the clipboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} /> Dropped</label>
          <Button onClick={() => setEditingPeriods(true)}>Period meetings</Button>
          <Button onClick={() => setAdding(true)}>Add points column</Button>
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
              if (!file) return;
              void file.text().then((text) => pastePoints(0, 0, parseScoreTable(text)));
            }}
          />
        </div>
      </div>
      {!hasComponent ? <p className="rounded-xl bg-warn/15 px-4 py-3 text-sm text-warn">This class has no Recitation component yet. Add one under the category that should receive the points and the grade.</p> : null}
      {periodTargets.length ? (
        <ul className="space-y-1 text-sm text-muted">
          {periodTargets.map(({ period, category }) => (
            <li key={period.id}>
              {category
                ? `${period.name}: the total points and the grade are computed in ${category.title}.`
                : `${period.name}: add a Recitation component to a category in this period so its points and grade are computed.`}
            </li>
          ))}
        </ul>
      ) : null}
      <DataGrid data={students} columns={columns} getRowId={(row) => row.id} empty="Add students to record participation." />
      <PeriodMeetingsModal open={editingPeriods} onClose={() => setEditingPeriods(false)} extras />
      <AddColumnModal open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function AddColumnModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const periods = useGradeStore((store) => store.periods);
  const addRecitationColumn = useGradeStore((store) => store.addRecitationColumn);
  const [title, setTitle] = useState('Additional points');
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? '');
  useEffect(() => {
    if (open) setPeriodId(periods[0]?.id ?? '');
  }, [open, periods]);
  return (
    <Modal open={open} title="Add recitation points column" onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void addRecitationColumn(title, periodId || null);
        onClose();
        setTitle('Additional points');
      }}>
        <p className="text-sm text-muted">This column is not a class meeting. Its points are added to the recitation total for the grading period you choose.</p>
        <Field label="Column name"><input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} required /></Field>
        {periods.length ? (
          <Field label="Grading period">
            <select className={controlClass} value={periodId} onChange={(event) => setPeriodId(event.target.value)}>
              {periods.map((period) => <option key={period.id} value={period.id}>{period.name}</option>)}
            </select>
          </Field>
        ) : null}
        <Button variant="primary" type="submit">Add column</Button>
      </form>
    </Modal>
  );
}
