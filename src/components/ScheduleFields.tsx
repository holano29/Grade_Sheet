import { hoursBetween, SCHEDULE_DAYS, sortSlots } from '../engine/scheduleGenerator';
import type { ScheduleSlot } from '../types';
import { Field, controlClass } from './ui';

export function ScheduleFields({ slots, onChange }: { slots: ScheduleSlot[]; onChange: (slots: ScheduleSlot[]) => void }) {
  function toggleDay(day: string) {
    onChange(slots.some((slot) => slot.day === day)
      ? slots.filter((slot) => slot.day !== day)
      : sortSlots([...slots, { day, start_time: '08:00', end_time: '10:00', room: slots[0]?.room ?? '' }]));
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Schedule</p>
        <p className="mb-2 text-sm text-muted">Attendance is counted from these hours. A student late for the whole meeting is absent.</p>
        <div className="flex flex-wrap gap-2">
          {SCHEDULE_DAYS.map((day) => {
            const on = slots.some((slot) => slot.day === day.id);
            return (
              <button key={day.id} type="button" className={`rounded-full px-3 py-1 text-sm ${on ? 'bg-accent text-on-accent' : 'bg-paper'}`} onClick={() => toggleDay(day.id)}>
                {day.label}
              </button>
            );
          })}
        </div>
      </div>
      {sortSlots(slots).map((slot) => (
        <div key={slot.day} className="grid items-end gap-2 sm:grid-cols-[4.5rem_1fr_1fr_1fr_auto]">
          <p className="pb-2 text-sm font-semibold">{SCHEDULE_DAYS.find((day) => day.id === slot.day)?.label}</p>
          <Field label="Start">
            <input className={controlClass} type="time" value={slot.start_time} onChange={(event) => onChange(slots.map((item) => item.day === slot.day ? { ...item, start_time: event.target.value } : item))} required />
          </Field>
          <Field label="End">
            <input className={controlClass} type="time" value={slot.end_time} onChange={(event) => onChange(slots.map((item) => item.day === slot.day ? { ...item, end_time: event.target.value } : item))} required />
          </Field>
          <Field label="Room">
            <input className={controlClass} value={slot.room} placeholder="Room 201" onChange={(event) => onChange(slots.map((item) => item.day === slot.day ? { ...item, room: event.target.value } : item))} />
          </Field>
          <p className="pb-2 text-sm text-muted">{hoursBetween(slot.start_time, slot.end_time) || 0}h</p>
        </div>
      ))}
    </div>
  );
}
