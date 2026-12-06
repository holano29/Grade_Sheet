import { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { tallyAttendance } from '../engine/gradeCalculator';
import { hoursBetween, SCHEDULE_DAYS, sortSlots, weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { studentLabel, todayIso, uid } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { StatusCell } from '../components/grids/cells';
import { Button, Field, Modal, controlClass } from '../components/ui';
import { PeriodMeetingsModal } from '../components/PeriodMeetingsModal';
import type { AttendanceLegend, RosterEntry, ScheduleSlot } from '../types';

export function AttendancePage() {
  const state = useGradeStore();
  const [showDropped, setShowDropped] = useState(false);
  const [open, setOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [editingLegends, setEditingLegends] = useState(false);
  const [editingPeriods, setEditingPeriods] = useState(false);
  const students = [...state.roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  const sessions = [...state.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1));
  const start = state.classRecord?.start_date ?? sessions[0]?.session_date ?? todayIso();
  const legends = [...state.legends].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));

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
          const when = session.start_time && session.end_time ? `${session.start_time}–${session.end_time}` : 'Time not set';
          return {
            id: session.id,
            header: () => (
              <div>
                <div>{weekdayLabel(session.session_date)}</div>
                <div className="font-normal">{when} · {session.hours}h</div>
                <div className="font-normal">{session.room || 'No room'}{session.session_type === 'MAKE_UP' ? ` · Make-up${session.topic_note ? ` · ${session.topic_note}` : ''}` : ''}</div>
                <div className="mt-1 flex justify-center">
                  <button type="button" className="lock-toggle" aria-label={session.is_locked ? 'Unlock meeting' : 'Lock meeting'} aria-pressed={session.is_locked} onClick={() => void state.toggleSessionLock(session.id)}>{session.is_locked ? '🔒' : '🔓'}</button>
                  {session.session_type === 'MAKE_UP' ? <button type="button" onClick={() => void state.removeSession(session.id)}>Remove</button> : null}
                </div>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => {
              const recordLocked = state.attendanceLocks.some((lock) => lock.session_id === session.id && lock.student_id === row.original.id);
              return (
                <StatusCell
                  row={row.index}
                  col={columnIndex}
                  legends={legends}
                  hours={session.hours}
                  readOnly={session.is_locked}
                  recordLocked={recordLocked}
                  status={state.attendance.find((record) => record.session_id === session.id && record.student_id === row.original.id)?.status ?? null}
                  onChange={(status) => void state.setAttendance(session.id, row.original.id, status)}
                  onToggleLock={() => void state.toggleAttendanceLock(session.id, row.original.id)}
                />
              );
            },
          };
        }),
      });
    }
    grouped.push({
      id: 'summary',
      header: 'Hour totals',
      columns: [
        ...legends.map((legend) => ({
          id: `sum-${legend.code}`,
          header: legend.code,
          cell: ({ row }: { row: { original: RosterEntry } }) => {
            const tally = tallyAttendance(
              state.attendance.filter((record) => record.student_id === row.original.id),
              sessions,
              legends,
            );
            return tally.counts[legend.code] ?? 0;
          },
        })),
        {
          id: 'hours',
          header: 'Hours',
          cell: ({ row }: { row: { original: RosterEntry } }) => {
            const tally = tallyAttendance(
              state.attendance.filter((record) => record.student_id === row.original.id),
              sessions,
              legends,
            );
            if (tally.percent === null) return '—';
            return `${tally.earned}/${tally.possible || '—'}`;
          },
        },
        {
          id: 'percent',
          header: '%',
          cell: ({ row }: { row: { original: RosterEntry } }) => {
            const tally = tallyAttendance(
              state.attendance.filter((record) => record.student_id === row.original.id),
              sessions,
              legends,
            );
            return tally.percent === null ? '—' : `${tally.percent.toFixed(0)}%`;
          },
        },
      ],
    });
    return grouped;
  }, [sessions, start, state, legends]);

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">Attendance</h2>
          <p className="max-w-3xl text-sm text-muted">
            Each meeting is worth its scheduled hours. Click a cell to cycle marks, or press P, L, A, E, or 1–9 for L1–L9.
            A mark that removes at least as many hours as the meeting lasts counts as absent. On a 2-hour class, L2 removes 2 hours.
            This sheet lists the whole semester. A grading period’s attendance and recitation use only the meetings included for that period.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} /> Dropped</label>
          <Button onClick={() => setEditingPeriods(true)}>Period meetings</Button>
          <Button onClick={() => setEditingSchedule(true)}>Meeting times</Button>
          <Button onClick={() => setEditingLegends(true)}>Edit marks</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>+ Add make-up / special class</Button>
        </div>
      </div>
      <DataGrid data={students} columns={columns} getRowId={(row) => row.id} empty="Add students, then mark the sessions." />
      <MakeupModal open={open} onClose={() => setOpen(false)} />
      <ScheduleModal open={editingSchedule} onClose={() => setEditingSchedule(false)} />
      <LegendModal open={editingLegends} onClose={() => setEditingLegends(false)} />
      <PeriodMeetingsModal open={editingPeriods} onClose={() => setEditingPeriods(false)} />
    </div>
  );
}

function MakeupModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const addMakeup = useGradeStore((store) => store.addMakeup);
  const [date, setDate] = useState(todayIso());
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('10:00');
  const [room, setRoom] = useState('');
  const [note, setNote] = useState('');
  const hours = hoursBetween(start, end);
  return (
    <Modal open={open} title="Add make-up class" onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void addMakeup(date, note, start, end, room);
        if (hours > 0) {
          onClose();
          setNote('');
        }
      }}>
        <Field label="Date"><input className={controlClass} type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start"><input className={controlClass} type="time" value={start} onChange={(event) => setStart(event.target.value)} required /></Field>
          <Field label="End"><input className={controlClass} type="time" value={end} onChange={(event) => setEnd(event.target.value)} required /></Field>
        </div>
        <p className="text-sm text-muted">{hours > 0 ? `${hours} hour${hours === 1 ? '' : 's'} count toward attendance.` : 'End time has to be after the start time.'}</p>
        <Field label="Room"><input className={controlClass} value={room} onChange={(event) => setRoom(event.target.value)} placeholder="Lab 2" /></Field>
        <Field label="Topic note"><input className={controlClass} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={hours <= 0}>Add session</Button>
        </div>
      </form>
    </Modal>
  );
}

function ScheduleModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useGradeStore();
  const record = state.classRecord;
  const [slots, setSlots] = useState<ScheduleSlot[]>(record?.slots ?? []);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setSlots(record?.slots ?? []);
      setError('');
    }
  }, [open, record]);

  function toggle(day: string) {
    setSlots((current) => current.some((slot) => slot.day === day)
      ? current.filter((slot) => slot.day !== day)
      : sortSlots([...current, { day, start_time: '08:00', end_time: '10:00', room: '' }]));
  }

  return (
    <Modal open={open} title="Meeting times and rooms" onClose={onClose} wide>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (!record) return;
        const next = sortSlots(slots);
        if (!next.length) {
          setError('Choose at least one meeting day.');
          return;
        }
        if (next.some((slot) => hoursBetween(slot.start_time, slot.end_time) <= 0)) {
          setError('Each meeting needs an end time after its start time.');
          return;
        }
        void state.editClass({ ...record, slots: next, schedule_days: next.map((slot) => slot.day) });
        onClose();
      }}>
        <p className="text-sm text-muted">These hours are the attendance total for that day. Changing them updates every regular meeting already on the sheet.</p>
        <div className="flex flex-wrap gap-2">
          {SCHEDULE_DAYS.map((day) => {
            const on = slots.some((slot) => slot.day === day.id);
            return (
              <button key={day.id} type="button" className={`rounded-full px-3 py-1 text-sm ${on ? 'bg-accent text-on-accent' : 'bg-paper'}`} onClick={() => toggle(day.id)}>
                {day.label}
              </button>
            );
          })}
        </div>
        {sortSlots(slots).map((slot) => (
          <div key={slot.day} className="grid items-end gap-2 sm:grid-cols-[4.5rem_1fr_1fr_1fr_auto]">
            <p className="pb-2 text-sm font-semibold">{SCHEDULE_DAYS.find((day) => day.id === slot.day)?.label}</p>
            <Field label="Start">
              <input className={controlClass} type="time" value={slot.start_time} onChange={(event) => setSlots(slots.map((item) => item.day === slot.day ? { ...item, start_time: event.target.value } : item))} required />
            </Field>
            <Field label="End">
              <input className={controlClass} type="time" value={slot.end_time} onChange={(event) => setSlots(slots.map((item) => item.day === slot.day ? { ...item, end_time: event.target.value } : item))} required />
            </Field>
            <Field label="Room">
              <input className={controlClass} value={slot.room} placeholder="Room 201" onChange={(event) => setSlots(slots.map((item) => item.day === slot.day ? { ...item, room: event.target.value } : item))} />
            </Field>
            <p className="pb-2 text-sm text-muted">{hoursBetween(slot.start_time, slot.end_time) || 0}h</p>
          </div>
        ))}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">Save schedule</Button>
        </div>
      </form>
    </Modal>
  );
}

function LegendModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const legends = useGradeStore((store) => store.legends);
  const saveLegends = useGradeStore((store) => store.saveLegends);
  const [draft, setDraft] = useState<AttendanceLegend[]>(legends);
  useEffect(() => {
    if (open) setDraft([...legends].sort((a, b) => a.sort_order - b.sort_order));
  }, [open, legends]);

  function update(id: string, patch: Partial<AttendanceLegend>) {
    setDraft((current) => current.map((legend) => (legend.id === id ? { ...legend, ...patch } : legend)));
  }

  function addLate() {
    const classId = draft[0]?.class_id ?? '';
    const numbers = draft.map((legend) => /^L(\d+)$/.exec(legend.code)?.[1]).filter((value): value is string => Boolean(value)).map(Number);
    const hour = (numbers.length ? Math.max(...numbers) : 0) + 1;
    setDraft((current) => [
      ...current.filter((legend) => legend.role !== 'absent' && legend.role !== 'excused'),
      {
        id: uid(),
        class_id: classId,
        code: `L${hour}`,
        label: hour === 1 ? 'Late 1 hour' : `Late ${hour} hours`,
        hours_deducted: hour,
        excused: false,
        role: 'deduct',
        sort_order: current.length,
      },
      ...current.filter((legend) => legend.role === 'absent' || legend.role === 'excused'),
    ]);
  }

  return (
    <Modal open={open} title="Attendance marks" onClose={onClose} wide>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void saveLegends(draft).then((saved) => { if (saved) onClose(); }); }}>
        <p className="text-sm text-muted">
          Hours removed are taken off that meeting. If the number is at least the meeting length, the student is absent for it.
          Absent can stay on “whole meeting,” which always clears every hour of that day. Excused marks are left out of the total.
        </p>
        <div className="space-y-2">
          {draft.map((legend) => (
            <div key={legend.id} className="grid items-end gap-2 sm:grid-cols-[5rem_1fr_9rem_auto]">
              <Field label="Code">
                <input className={controlClass} value={legend.code} maxLength={4} onChange={(event) => update(legend.id, { code: event.target.value.toUpperCase() })} required />
              </Field>
              <Field label="Meaning">
                <input className={controlClass} value={legend.label} onChange={(event) => update(legend.id, { label: event.target.value })} required />
              </Field>
              {legend.role === 'excused' ? (
                <p className="pb-2 text-sm text-muted">Not counted</p>
              ) : legend.role === 'absent' ? (
                <Field label="Hours removed">
                  <select
                    className={controlClass}
                    value={legend.hours_deducted < 0 ? 'all' : 'custom'}
                    onChange={(event) => update(legend.id, { hours_deducted: event.target.value === 'all' ? -1 : 1 })}
                  >
                    <option value="all">Whole meeting</option>
                    <option value="custom">A set number</option>
                  </select>
                </Field>
              ) : (
                <Field label="Hours removed">
                  <input className={controlClass} type="number" min={0} step={0.25} value={legend.hours_deducted} onChange={(event) => update(legend.id, { hours_deducted: Number(event.target.value) })} />
                </Field>
              )}
              {legend.role === 'deduct' ? (
                <Button onClick={() => setDraft(draft.filter((item) => item.id !== legend.id))}>Remove</Button>
              ) : legend.role === 'absent' && legend.hours_deducted >= 0 ? (
                <Field label="Number">
                  <input className={controlClass} type="number" min={0} step={0.25} value={legend.hours_deducted} onChange={(event) => update(legend.id, { hours_deducted: Number(event.target.value) })} />
                </Field>
              ) : <span />}
            </div>
          ))}
        </div>
        <Button onClick={addLate}>Add a late mark</Button>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">Save marks</Button>
        </div>
      </form>
    </Modal>
  );
}
