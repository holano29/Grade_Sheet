import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { studentLabel, todayIso } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { NumberCell } from '../components/grids/cells';
import { Button } from '../components/ui';
import type { RosterEntry } from '../types';

export function RecitationPage() {
  const state = useGradeStore();
  const [showDropped, setShowDropped] = useState(false);
  const students = [...state.roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  const sessions = [...state.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1));
  const start = state.classRecord?.start_date ?? todayIso();
  const hasComponent = state.nodes.some((node) => node.component_subtype === 'RECITATION');

  const columns = useMemo<ColumnDef<RosterEntry, unknown>[]>(() => {
    const groups = new Map<string, typeof sessions>();
    for (const session of sessions) {
      const label = weekLabel(start, session.session_date);
      groups.set(label, [...(groups.get(label) ?? []), session]);
    }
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
          return {
            id: session.id,
            header: () => (
              <div>
                <div>{weekdayLabel(session.session_date)}</div>
                <div className="font-normal">{session.session_type === 'MAKE_UP' ? 'Make-up' : 'Class'}</div>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => {
              const points = state.recitation.find((record) => record.session_id === session.id && record.student_id === row.original.id)?.points ?? null;
              return (
                <div className="flex items-center">
                  <NumberCell
                    row={row.index}
                    col={columnIndex}
                    value={points}
                    readOnly={session.is_locked}
                    onCommit={(value) => void state.setRecitation(session.id, row.original.id, value)}
                  />
                  <Button className="mr-1 px-2 py-1" disabled={session.is_locked} onClick={() => void state.setRecitation(session.id, row.original.id, (points ?? 0) + 1)}>+1</Button>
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
        const total = state.recitation.filter((record) => record.student_id === row.original.id).reduce((sum, record) => sum + record.points, 0);
        return total ? String(total) : '—';
      },
    });
    return grouped;
  }, [sessions, start, state]);

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">Recitation</h2>
          <p className="text-sm text-muted">Uses the same sessions as attendance. Points roll up into every Recitation component.</p>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} /> Dropped</label>
      </div>
      {!hasComponent ? <p className="rounded-xl bg-warn/15 px-4 py-3 text-sm text-warn">This class has no Recitation component yet. Add one under Class Standing if these points should affect the grade.</p> : null}
      <DataGrid data={students} columns={columns} getRowId={(row) => row.id} empty="Add students to record participation." />
    </div>
  );
}
