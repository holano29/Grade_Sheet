import type { ScheduleSlot } from '../types';

const DAY_INDEX: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

export const SCHEDULE_DAYS = [
  { id: 'MON', label: 'Mon' },
  { id: 'TUE', label: 'Tue' },
  { id: 'WED', label: 'Wed' },
  { id: 'THU', label: 'Thu' },
  { id: 'FRI', label: 'Fri' },
  { id: 'SAT', label: 'Sat' },
  { id: 'SUN', label: 'Sun' },
] as const;

export function parseDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function formatDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseSchedule(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((day): day is string => typeof day === 'string');
  } catch {
    return [];
  }
}

export function generateRegularDates(start: string, end: string, days: string[]): string[] {
  if (!start || !end || days.length === 0) return [];
  const wanted = new Set(days.map((day) => DAY_INDEX[day]).filter((day) => day !== undefined));
  const cursor = parseDate(start);
  const last = parseDate(end);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime()) || last < cursor) return [];
  const dates: string[] = [];
  for (let guard = 0; guard < 400 && cursor <= last; guard += 1) {
    if (wanted.has(cursor.getDay())) dates.push(formatDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

export function defaultPeriodForSessions(
  sessions: { id: string; session_date: string }[],
  periods: { id: string }[],
  startDate: string,
): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  if (!periods.length) {
    for (const session of sessions) result[session.id] = null;
    return result;
  }
  if (periods.length === 1) {
    for (const session of sessions) result[session.id] = periods[0].id;
    return result;
  }
  const weeks: string[] = [];
  const byWeek = new Map<string, { id: string; session_date: string }[]>();
  const ordered = [...sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
  for (const session of ordered) {
    const label = weekLabel(startDate, session.session_date);
    if (!byWeek.has(label)) {
      byWeek.set(label, []);
      weeks.push(label);
    }
    byWeek.get(label)?.push(session);
  }
  const base = Math.floor(weeks.length / periods.length);
  const extra = weeks.length % periods.length;
  let cursor = 0;
  periods.forEach((period, index) => {
    const count = base + (index < extra ? 1 : 0);
    for (const label of weeks.slice(cursor, cursor + count)) {
      for (const session of byWeek.get(label) ?? []) result[session.id] = period.id;
    }
    cursor += count;
  });
  return result;
}

export function weekLabel(start: string, date: string): string {
  const startDate = parseDate(start);
  const current = parseDate(date);
  if (current < startDate) return 'Before term';
  const diff = Math.floor((current.getTime() - startDate.getTime()) / 86_400_000);
  return `Week ${Math.floor(diff / 7) + 1}`;
}

export function weekdayLabel(iso: string): string {
  return parseDate(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

const WEEKDAY_IDS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function weekdayId(iso: string): string {
  return WEEKDAY_IDS[parseDate(iso).getDay()] ?? '';
}

export function hoursBetween(start: string, end: string): number {
  const [startHour, startMinute] = start.split(':').map(Number);
  const [endHour, endMinute] = end.split(':').map(Number);
  if (![startHour, startMinute, endHour, endMinute].every((part) => Number.isFinite(part))) return 0;
  const minutes = (endHour * 60 + endMinute) - (startHour * 60 + startMinute);
  if (minutes <= 0) return 0;
  return Math.round((minutes / 60) * 100) / 100;
}

export function sortSlots<T extends { day: string }>(slots: T[]): T[] {
  const order = new Map<string, number>(SCHEDULE_DAYS.map((day, index) => [day.id, index]));
  return [...slots].sort((a, b) => (order.get(a.day) ?? 9) - (order.get(b.day) ?? 9));
}

export function parseSlots(value: string, fallbackDays: string[] = []): ScheduleSlot[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) {
      const slots = parsed.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const row = item as Record<string, unknown>;
        const day = String(row.day ?? '');
        if (!(day in DAY_INDEX)) return [];
        return [{
          day,
          start_time: String(row.start_time ?? '08:00').slice(0, 5),
          end_time: String(row.end_time ?? '09:00').slice(0, 5),
          room: String(row.room ?? ''),
        }];
      });
      if (slots.length) return sortSlots(slots);
    }
  } catch {
    /* Older classes stored only the weekday list. */
  }
  return fallbackDays.map((day) => ({ day, start_time: '08:00', end_time: '09:00', room: '' }));
}

export function slotForDate(slots: ScheduleSlot[], iso: string): ScheduleSlot | undefined {
  const day = weekdayId(iso);
  return slots.find((slot) => slot.day === day);
}

export function slotTiming(slot: ScheduleSlot | undefined): { start_time: string; end_time: string; room: string; hours: number } {
  if (!slot) return { start_time: '', end_time: '', room: '', hours: 1 };
  const hours = hoursBetween(slot.start_time, slot.end_time);
  return {
    start_time: slot.start_time,
    end_time: slot.end_time,
    room: slot.room.trim(),
    hours: hours > 0 ? hours : 1,
  };
}

export function maxMeetingHours(slots: ScheduleSlot[]): number {
  const hours = slots.map((slot) => hoursBetween(slot.start_time, slot.end_time)).filter((hours) => hours > 0);
  return hours.length ? Math.max(...hours) : 1;
}

export function scheduleLabel(slots: ScheduleSlot[]): string {
  if (slots.length === 0) return 'No weekly schedule';
  return sortSlots(slots)
    .map((slot) => {
      const day = SCHEDULE_DAYS.find((item) => item.id === slot.day)?.label ?? slot.day;
      const room = slot.room.trim() ? ` · ${slot.room.trim()}` : '';
      return `${day} ${slot.start_time}–${slot.end_time}${room}`;
    })
    .join('  ·  ');
}
