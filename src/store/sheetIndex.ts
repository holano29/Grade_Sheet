import type { AttendanceRecord, AttendanceStatus, RecitationExtraPoint, RecitationRecord } from '../types';

const attendanceMaps = new WeakMap<AttendanceRecord[], Map<string, string>>();
const recitationMaps = new WeakMap<RecitationRecord[], Map<string, number>>();
const extraMaps = new WeakMap<RecitationExtraPoint[], Map<string, number>>();

function key(left: string, right: string): string {
  return `${left}\0${right}`;
}

export function attendanceStatus(records: AttendanceRecord[], sessionId: string, studentId: string): AttendanceStatus | null {
  let map = attendanceMaps.get(records);
  if (!map) {
    map = new Map();
    for (const record of records) map.set(key(record.session_id, record.student_id), record.status);
    attendanceMaps.set(records, map);
  }
  return map.get(key(sessionId, studentId)) ?? null;
}

export function recitationPoints(records: RecitationRecord[], sessionId: string, studentId: string): number | null {
  let map = recitationMaps.get(records);
  if (!map) {
    map = new Map();
    for (const record of records) map.set(key(record.session_id, record.student_id), record.points);
    recitationMaps.set(records, map);
  }
  return map.get(key(sessionId, studentId)) ?? null;
}

export function extraPoints(records: RecitationExtraPoint[], columnId: string, studentId: string): number | null {
  let map = extraMaps.get(records);
  if (!map) {
    map = new Map();
    for (const record of records) map.set(key(record.column_id, record.student_id), record.points);
    extraMaps.set(records, map);
  }
  return map.get(key(columnId, studentId)) ?? null;
}
