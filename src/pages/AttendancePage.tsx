import { useEffect, useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Trash2 } from 'lucide-react';
import { tallyAttendance } from '../engine/gradeCalculator';
import { hoursBetween, SCHEDULE_DAYS, slotForDate, sortSlots, weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { studentLabel, todayIso, uid } from '../lib/format';
import { attendanceStatus } from '../store/sheetIndex';
import { useGradeStore } from '../store/useGradeStore';
import { DataGrid } from '../components/grids/DataGrid';
import { StatusCell } from '../components/grids/cells';
import { NoClassSelect } from '../components/NoClassSelect';
import { Button, Field, Modal, controlClass } from '../components/ui';
import { PeriodMeetingsModal } from '../components/PeriodMeetingsModal';
import type { AttendanceLegend, CancellationReason, RosterEntry, ScheduleSlot } from '../types';

function rosterId(row: RosterEntry) {
  return row.id;
}

export function AttendancePage() {
  const roster = useGradeStore((store) => store.roster);
  const sessions = useGradeStore((store) => store.sessions);
  const legends = useGradeStore((store) => store.legends);
  const startDate = useGradeStore((store) => store.classRecord?.start_date);
  const [showDropped, setShowDropped] = useState(false);
  const [open, setOpen] = useState(false);
  const [addingDay, setAddingDay] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [editingLegends, setEditingLegends] = useState(false);
  const [editingReasons, setEditingReasons] = useState(false);
  const [editingPeriods, setEditingPeriods] = useState(false);
  const students = useMemo(
    () => [...roster].filter((student) => showDropped || student.status === 'ACTIVE').sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))),
    [roster, showDropped],
  );
  const orderedSessions = useMemo(
    () => [...sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1)),
    [sessions],
  );
  const orderedLegends = useMemo(
    () => [...legends].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code)),
    [legends],
  );
  const start = startDate ?? orderedSessions[0]?.session_date ?? todayIso();

  const columns = useMemo<ColumnDef<RosterEntry, unknown>[]>(() => {
    const groups = new Map<string, typeof orderedSessions>();
    for (const session of orderedSessions) {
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
        header: () => (
          <div className="flex items-center justify-center gap-2">
            <span>{label}</span>
            <button type="button" className="delete-meeting" aria-label={`Remove ${label}`} title={`Remove ${label}`} onClick={() => void useGradeStore.getState().removeWeek(weekSessions.map((session) => session.id))}><Trash2 size={14} /></button>
          </div>
        ),
        columns: weekSessions.map((session) => {
          const columnIndex = col;
          col += 1;
          const when = session.start_time && session.end_time ? `${session.start_time}–${session.end_time}` : 'Time not set';
          const cancelled = Boolean(session.cancellation_reason_id);
          return {
            id: session.id,
            header: () => (
              <div>
                <div>{weekdayLabel(session.session_date)}</div>
                <div className="font-normal">{when} · {session.hours}h</div>
                <div className="font-normal">{session.room || 'No room'}{session.session_type === 'MAKE_UP' ? ` · Make-up${session.topic_note ? ` · ${session.topic_note}` : ''}` : ''}</div>
                <NoClassSelect sessionId={session.id} reasonId={session.cancellation_reason_id} locked={session.is_locked} />
                <div className="meeting-actions">
                  <button type="button" className="lock-toggle" aria-label={session.is_locked ? 'Unlock meeting' : 'Lock meeting'} aria-pressed={session.is_locked} onClick={() => void useGradeStore.getState().toggleSessionLock(session.id)}>{session.is_locked ? '🔒' : '🔓'}</button>
                  <span className="meeting-action-sep" aria-hidden="true" />
                  <button type="button" className="delete-meeting" aria-label="Remove class day" title="Remove class day" onClick={() => void useGradeStore.getState().removeSession(session.id)}><Trash2 size={14} /></button>
                </div>
              </div>
            ),
            cell: ({ row }: { row: { original: RosterEntry; index: number } }) => (
              <AttendanceMark sessionId={session.id} studentId={row.original.id} row={row.index} col={columnIndex} hours={session.hours} readOnly={session.is_locked || cancelled} legends={orderedLegends} />
            ),
          };
        }),
      });
    }
    grouped.push({
      id: 'summary',
      header: 'Hour totals',
      columns: [
        ...orderedLegends.map((legend) => ({
          id: `sum-${legend.code}`,
          header: legend.code,
          cell: ({ row }: { row: { original: RosterEntry } }) => <HourCount studentId={row.original.id} code={legend.code} />,
        })),
        {
          id: 'hours',
          header: 'Hours',
          cell: ({ row }: { row: { original: RosterEntry } }) => <HourTotal studentId={row.original.id} />,
        },
        {
          id: 'percent',
          header: '%',
          cell: ({ row }: { row: { original: RosterEntry } }) => <HourPercent studentId={row.original.id} />,
        },
      ],
    });
    return grouped;
  }, [orderedSessions, start, orderedLegends]);

  return (
    <div className="space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-4xl">Attendance</h2>
          <p className="max-w-3xl text-sm text-muted">
            Each meeting is worth its scheduled hours. Add or remove a week, or a single class day, and the recitation sheet follows the same meetings.
            If a scheduled class was not held, choose the reason on that day. Add, rename, or delete those reasons with No-class reasons. A meeting that was not held is left out of the hours.
            Click a cell to cycle marks, or press P, L, A, E, or 1–9 for L1–L9.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showDropped} onChange={(event) => setShowDropped(event.target.checked)} /> Dropped</label>
          <Button onClick={() => setEditingPeriods(true)}>Period meetings</Button>
          <Button onClick={() => setEditingSchedule(true)}>Meeting times</Button>
          <Button onClick={() => setEditingLegends(true)}>Edit marks</Button>
          <Button onClick={() => setEditingReasons(true)}>No-class reasons</Button>
          <Button onClick={() => void useGradeStore.getState().addClassWeek()}>Add week</Button>
          <Button onClick={() => setAddingDay(true)}>Add class day</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>+ Add make-up / special class</Button>
        </div>
      </div>
      <DataGrid data={students} columns={columns} getRowId={rosterId} empty="Add students, then mark the sessions." />
      <MakeupModal open={open} onClose={() => setOpen(false)} />
      <ClassDayModal open={addingDay} onClose={() => setAddingDay(false)} />
      <ScheduleModal open={editingSchedule} onClose={() => setEditingSchedule(false)} />
      <LegendModal open={editingLegends} onClose={() => setEditingLegends(false)} />
      <ReasonsModal open={editingReasons} onClose={() => setEditingReasons(false)} />
      <PeriodMeetingsModal open={editingPeriods} onClose={() => setEditingPeriods(false)} />
    </div>
  );
}

function AttendanceMark({ sessionId, studentId, row, col, hours, readOnly, legends }: {
  sessionId: string;
  studentId: string;
  row: number;
  col: number;
  hours: number;
  readOnly: boolean;
  legends: AttendanceLegend[];
}) {
  const status = useGradeStore((store) => attendanceStatus(store.attendance, sessionId, studentId));
  return (
    <StatusCell
      row={row}
      col={col}
      legends={legends}
      hours={hours}
      readOnly={readOnly}
      status={status}
      onChange={(next) => void useGradeStore.getState().setAttendance(sessionId, studentId, next)}
    />
  );
}

function HourCount({ studentId, code }: { studentId: string; code: string }) {
  const count = useGradeStore((store) => tallyAttendance(
    store.attendance.filter((record) => record.student_id === studentId),
    store.sessions,
    store.legends,
  ).counts[code] ?? 0);
  return count;
}

function HourTotal({ studentId }: { studentId: string }) {
  const label = useGradeStore((store) => {
    const tally = tallyAttendance(
      store.attendance.filter((record) => record.student_id === studentId),
      store.sessions,
      store.legends,
    );
    return tally.percent === null ? '—' : `${tally.earned}/${tally.possible || '—'}`;
  });
  return label;
}

function HourPercent({ studentId }: { studentId: string }) {
  const label = useGradeStore((store) => {
    const tally = tallyAttendance(
      store.attendance.filter((record) => record.student_id === studentId),
      store.sessions,
      store.legends,
    );
    return tally.percent === null ? '—' : `${tally.percent.toFixed(0)}%`;
  });
  return label;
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
  const record = useGradeStore((store) => store.classRecord);
  const editClass = useGradeStore((store) => store.editClass);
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
        void editClass({ ...record, slots: next, schedule_days: next.map((slot) => slot.day) });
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

function ClassDayModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const slots = useGradeStore((store) => store.classRecord?.slots ?? []);
  const addClassDay = useGradeStore((store) => store.addClassDay);
  const [date, setDate] = useState(todayIso());
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('09:00');
  const [room, setRoom] = useState('');

  function applyDate(next: string, source = slots) {
    setDate(next);
    const slot = slotForDate(source, next);
    if (!slot) return;
    setStart(slot.start_time);
    setEnd(slot.end_time);
    setRoom(slot.room);
  }

  useEffect(() => {
    if (open) applyDate(todayIso());
  }, [open]);

  return (
    <Modal open={open} title="Add a class day" onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void addClassDay(date, start, end, room);
        onClose();
      }}>
        <p className="text-sm text-muted">The day is added to attendance and recitation. A weekday on the weekly schedule uses that meeting’s time and room.</p>
        <Field label="Date">
          <input className={controlClass} type="date" value={date} onChange={(event) => applyDate(event.target.value)} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start"><input className={controlClass} type="time" value={start} onChange={(event) => setStart(event.target.value)} required /></Field>
          <Field label="End"><input className={controlClass} type="time" value={end} onChange={(event) => setEnd(event.target.value)} required /></Field>
        </div>
        <Field label="Room"><input className={controlClass} value={room} onChange={(event) => setRoom(event.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">Add day</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReasonsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reasons = useGradeStore((store) => store.cancellationReasons);
  const classId = useGradeStore((store) => store.activeClassId ?? '');
  const saveCancellationReasons = useGradeStore((store) => store.saveCancellationReasons);
  const [draft, setDraft] = useState<CancellationReason[]>(reasons);
  useEffect(() => {
    if (open) setDraft([...reasons].sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label)));
  }, [open, reasons]);

  return (
    <Modal open={open} title="Reasons a class was not held" onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void saveCancellationReasons(draft).then((saved) => { if (saved) onClose(); });
      }}>
        <p className="text-sm text-muted">These choices appear on every scheduled day in attendance and recitation. Edit a reason, add one, or delete one that is no longer used. Class held means the meeting took place.</p>
        <div className="space-y-2">
          {draft.map((reason) => (
            <div key={reason.id} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label="Reason">
                  <input className={controlClass} value={reason.label} onChange={(event) => setDraft(draft.map((item) => item.id === reason.id ? { ...item, label: event.target.value } : item))} required />
                </Field>
              </div>
              <button type="button" className="delete-meeting mb-1" aria-label={`Delete ${reason.label || 'reason'}`} title="Delete reason" onClick={() => setDraft(draft.filter((item) => item.id !== reason.id))}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <Button onClick={() => setDraft([...draft, { id: uid(), class_id: classId, label: '', sort_order: draft.length }])}>Add a reason</Button>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit">Save reasons</Button>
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
