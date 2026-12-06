import { useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { componentPeriodId } from '../engine/gradeCalculator';
import { studentLabel, todayIso } from '../lib/format';
import { parseScoreTable, scoreGridText, scoreToken, writeClipboard } from '../lib/scoreClipboard';
import { extraPoints, recitationPoints } from '../store/sheetIndex';
import { useGradeStore } from '../store/useGradeStore';
import { NoClassSelect } from '../components/NoClassSelect';
import { PeriodMeetingsModal } from '../components/PeriodMeetingsModal';
import { DataGrid } from '../components/grids/DataGrid';
import { NumberCell } from '../components/grids/cells';
import { Button, Field, Modal, controlClass } from '../components/ui';
import type { ClassSession, RecitationColumn, RosterEntry } from '../types';

type SheetColumn = { kind: 'session'; session: ClassSession } | { kind: 'extra'; column: RecitationColumn };

function rosterId(row: RosterEntry) {
  return row.id;
}

export function RecitationPage() {
  const roster = useGradeStore((store) => store.roster);
  const sessions = useGradeStore((store) => store.sessions);
  const extraColumns = useGradeStore((store) => store.recitationColumns);
  const periods = useGradeStore((store) => store.periods);
  const nodes = useGradeStore((store) => store.nodes);
  const startDate = useGradeStore((store) => store.classRecord?.start_date);
  const [showDropped, setShowDropped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editingPeriods, setEditingPeriods] = useState(false);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const students = useMemo(
    () => [...roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))),
    [roster, showDropped],
  );
  const orderedSessions = useMemo(
    () => [...sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1)),
    [sessions],
  );
  const orderedExtras = useMemo(
    () => [...extraColumns].sort((a, b) => a.order_index - b.order_index),
    [extraColumns],
  );
  const start = startDate ?? todayIso();
  const hasComponent = nodes.some((node) => node.component_subtype === 'RECITATION');
  const periodTargets = periods.map((period) => {
    const component = nodes.find((node) => node.node_type === 'COMPONENT' && node.component_subtype === 'RECITATION' && componentPeriodId(node, nodes) === period.id);
    const category = component ? nodes.find((node) => node.id === component.parent_id) : undefined;
    return { period, category };
  });
  const groups = useMemo(() => {
    const next = new Map<string, ClassSession[]>();
    for (const session of orderedSessions) {
      const label = weekLabel(start, session.session_date);
      next.set(label, [...(next.get(label) ?? []), session]);
    }
    return next;
  }, [orderedSessions, start]);
  const sheetColumns: SheetColumn[] = useMemo(() => [
    ...[...groups.values()].flat().map((session) => ({ kind: 'session' as const, session })),
    ...orderedExtras.map((column) => ({ kind: 'extra' as const, column })),
  ], [groups, orderedExtras]);

  function pointsText(studentId: string, column: SheetColumn): string {
    const state = useGradeStore.getState();
    if (column.kind === 'session') {
      const points = recitationPoints(state.recitation, column.session.id, studentId);
      return points == null ? '' : String(points);
    }
    const points = extraPoints(state.recitationExtras, column.column.id, studentId);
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
          if (column.session.is_locked || column.session.cancellation_reason_id) return;
          meetings.push({ sessionId: column.session.id, studentId: student.id, points });
        } else if (!column.column.is_locked) {
          extras.push({ columnId: column.column.id, studentId: student.id, points });
        }
      });
    });
    if (meetings.length || extras.length) await useGradeStore.getState().setRecitations(meetings, extras);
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
          const periodName = periods.find((period) => period.id === session.grading_period_id)?.name ?? 'Not counted';
          const cancelled = Boolean(session.cancellation_reason_id);
          return {
            id: session.id,
            header: () => (
              <div>
                <div>{weekdayLabel(session.session_date)}</div>
                <div className="font-normal">{session.session_type === 'MAKE_UP' ? 'Make-up' : 'Class'}</div>
                <div className="font-normal text-muted">{periodName}</div>
                <NoClassSelect sessionId={session.id} reasonId={session.cancellation_reason_id} locked={session.is_locked} />
                <button type="button" className="lock-toggle" aria-label={session.is_locked ? 'Unlock meeting' : 'Lock meeting'} aria-pressed={session.is_locked} onClick={() => void useGradeStore.getState().toggleSessionLock(session.id)}>{session.is_locked ? '🔒' : '🔓'}</button>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => (
              <RecitationMark sessionId={session.id} studentId={row.original.id} row={row.index} col={columnIndex} readOnly={session.is_locked || cancelled} onPaste={(table) => void pastePoints(row.index, columnIndex, table)} onCopy={() => copyPoints(row.index, columnIndex)} />
            ),
          };
        }),
      });
    }
    if (orderedExtras.length) {
      grouped.push({
        id: 'additional-points',
        header: 'Additional points',
        columns: orderedExtras.map((column) => {
          const columnIndex = col;
          col += 1;
          const periodName = periods.find((period) => period.id === column.grading_period_id)?.name ?? 'Not counted';
          return {
            id: column.id,
            header: () => (
              <div>
                <div>{column.title}</div>
                <div className="font-normal text-muted">{periodName}</div>
                <div className="mt-1 flex justify-center gap-1">
                  <button type="button" className="lock-toggle" aria-label={column.is_locked ? 'Unlock column' : 'Lock column'} aria-pressed={column.is_locked} onClick={() => void useGradeStore.getState().toggleExtraColumnLock(column.id)}>{column.is_locked ? '🔒' : '🔓'}</button>
                  <button type="button" className="font-normal text-danger" onClick={() => void useGradeStore.getState().removeRecitationColumn(column.id)}>Remove</button>
                </div>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => (
              <ExtraMark columnId={column.id} studentId={row.original.id} row={row.index} col={columnIndex} readOnly={column.is_locked} onPaste={(table) => void pastePoints(row.index, columnIndex, table)} onCopy={() => copyPoints(row.index, columnIndex)} />
            ),
          };
        }),
      });
    }
    grouped.push({
      id: 'total',
      header: 'Total',
      cell: ({ row }) => <RecitationTotal studentId={row.original.id} />,
    });
    return grouped;
  }, [groups, orderedExtras, periods, students, sheetColumns]);

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">Recitation</h2>
          <p className="max-w-3xl text-sm text-muted">
            The sheet lists the same weeks and class days as attendance, including a meeting marked not held. A class that was not held is left out of the points. The meetings counted in each grading period are the same ones chosen for attendance.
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
      <DataGrid data={students} columns={columns} getRowId={rosterId} empty="Add students to record participation." />
      <PeriodMeetingsModal open={editingPeriods} onClose={() => setEditingPeriods(false)} extras />
      <AddColumnModal open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function RecitationMark({ sessionId, studentId, row, col, readOnly, onPaste, onCopy }: {
  sessionId: string;
  studentId: string;
  row: number;
  col: number;
  readOnly: boolean;
  onPaste: (table: string[][]) => void;
  onCopy: () => string;
}) {
  const points = useGradeStore((store) => recitationPoints(store.recitation, sessionId, studentId));
  return (
    <div className="score-entry">
      <NumberCell
        row={row}
        col={col}
        value={points}
        readOnly={readOnly}
        onCommit={(value) => void useGradeStore.getState().setRecitation(sessionId, studentId, value)}
        onPasteBlock={onPaste}
        onCopyBlock={onCopy}
      />
      <div className="step-stack">
        <button type="button" aria-label="Add 1 point" disabled={readOnly} onClick={() => void useGradeStore.getState().setRecitation(sessionId, studentId, (points ?? 0) + 1)}>+1</button>
        <button type="button" aria-label="Subtract 1 point" disabled={readOnly || points == null || points <= 0} onClick={() => { if (points == null || points <= 0) return; void useGradeStore.getState().setRecitation(sessionId, studentId, Math.round((points - 1) * 100) / 100); }}>−1</button>
      </div>
    </div>
  );
}

function ExtraMark({ columnId, studentId, row, col, readOnly, onPaste, onCopy }: {
  columnId: string;
  studentId: string;
  row: number;
  col: number;
  readOnly: boolean;
  onPaste: (table: string[][]) => void;
  onCopy: () => string;
}) {
  const points = useGradeStore((store) => extraPoints(store.recitationExtras, columnId, studentId));
  return (
    <NumberCell
      row={row}
      col={col}
      value={points}
      readOnly={readOnly}
      onCommit={(value) => void useGradeStore.getState().setExtraRecitation(columnId, studentId, value)}
      onPasteBlock={onPaste}
      onCopyBlock={onCopy}
    />
  );
}

function RecitationTotal({ studentId }: { studentId: string }) {
  const total = useGradeStore((store) => {
    const held = new Set(store.sessions.filter((session) => !session.cancellation_reason_id).map((session) => session.id));
    const meetings = store.recitation.filter((record) => record.student_id === studentId && held.has(record.session_id)).reduce((sum, record) => sum + record.points, 0);
    const added = store.recitationExtras.filter((point) => point.student_id === studentId).reduce((sum, point) => sum + point.points, 0);
    const sum = meetings + added;
    return sum ? String(sum) : '—';
  });
  return total;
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
