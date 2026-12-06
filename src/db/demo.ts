import { uid } from '../lib/format';
import type { AttendanceStatus } from '../types';
import { createClass, loadClassBundle, loadReference, refreshDerived, run, setSetting, transaction } from './database';

const PEOPLE: {
  number: string;
  last: string;
  first: string;
  middle: string;
  raw: number | null;
  marks: AttendanceStatus[];
  points: number[];
}[] = [
  { number: '2026-1001', last: 'Santos', first: 'Maria', middle: 'Lopez', raw: 100, marks: ['P', 'P', 'P', 'P', 'P'], points: [40, 30, 30] },
  { number: '2026-1002', last: 'Reyes', first: 'Juan', middle: 'Cruz', raw: 80, marks: ['P', 'P', 'P', 'P', 'A'], points: [30, 30, 20] },
  { number: '2026-1003', last: 'Dela Cruz', first: 'Ana', middle: 'Reyes', raw: 60, marks: ['P', 'P', 'P', 'A', 'A'], points: [20, 20, 20] },
  { number: '2026-1004', last: 'Garcia', first: 'Luis', middle: '', raw: 30, marks: ['P', 'L', 'A', 'A', 'A'], points: [10, 10, 10] },
  { number: '2026-1005', last: 'Flores', first: 'Bea', middle: 'Tan', raw: 90, marks: ['P', 'P', 'P', 'P', 'L'], points: [30, 30, 30] },
  { number: '2026-1006', last: 'Torres', first: 'Miguel', middle: 'Ong', raw: null, marks: [], points: [] },
];

export async function createDemoClass(): Promise<string> {
  const reference = await loadReference();
  const year = reference.years.find((item) => item.is_active) ?? reference.years[0];
  if (!year) throw new Error('Create an academic year before loading the demo.');
  const term = reference.terms
    .filter((item) => item.academic_year_id === year.id)
    .sort((a, b) => a.order_index - b.order_index)[0];
  if (!term) throw new Error('Add a term to this academic year first.');
  const scale = reference.scales.find((item) => item.name.startsWith('DepEd')) ?? reference.scales[0];
  const table = reference.tables.find((item) => item.name === 'DepEd 60-to-75 Base') ?? reference.tables[0];
  const demos = reference.classes.filter((item) => item.section.startsWith('DEMO')).length;
  const classId = await createClass(
    {
      term_id: term.id,
      subject_code: 'CS 101',
      subject_title: 'Introduction to Computing',
      section: demos === 0 ? 'DEMO' : `DEMO ${demos + 1}`,
      slots: [
        { day: 'MON', start_time: '09:00', end_time: '10:00', room: 'Computer Lab 1' },
        { day: 'WED', start_time: '09:00', end_time: '10:00', room: 'Computer Lab 1' },
        { day: 'FRI', start_time: '09:00', end_time: '10:00', room: 'Computer Lab 1' },
      ],
      start_date: '2026-11-16',
      end_date: '2026-12-04',
      active_grade_scale_id: scale?.id ?? null,
    },
    table?.id ?? null,
  );
  const bundle = await loadClassBundle(classId);
  if (!bundle) throw new Error('The demo class could not be read back.');
  const manual = bundle.nodes.filter(
    (node) => node.node_type === 'COMPONENT' && node.component_subtype !== 'ATTENDANCE' && node.component_subtype !== 'RECITATION',
  );
  const sessions = bundle.sessions
    .filter((session) => session.session_type === 'REGULAR')
    .sort((a, b) => a.session_date.localeCompare(b.session_date))
    .slice(0, 5);
  const now = new Date().toISOString();

  await transaction(async () => {
    for (const person of PEOPLE) {
      const studentId = uid();
      await run('INSERT INTO students (id, student_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?)', [
        studentId,
        person.number,
        person.last,
        person.first,
        person.middle,
      ]);
      await run('INSERT INTO class_enrollments (class_id, student_id, status) VALUES (?, ?, ?)', [classId, studentId, 'ACTIVE']);
      if (person.raw !== null) {
        for (const node of manual) {
          await run('INSERT INTO student_scores (student_id, node_id, raw_score, updated_at) VALUES (?, ?, ?, ?)', [
            studentId,
            node.id,
            person.raw,
            now,
          ]);
        }
      }
      for (let index = 0; index < person.marks.length; index += 1) {
        const session = sessions[index];
        if (!session) continue;
        await run('INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)', [
          session.id,
          studentId,
          person.marks[index],
        ]);
      }
      for (let index = 0; index < person.points.length; index += 1) {
        const session = sessions[index];
        if (!session) continue;
        await run('INSERT INTO recitation_records (session_id, student_id, points) VALUES (?, ?, ?)', [
          session.id,
          studentId,
          person.points[index],
        ]);
      }
    }
  });

  await refreshDerived(classId);
  if (!reference.schoolName) await setSetting('school_name', 'Rizal Institute');
  if (!reference.teacherName) await setSetting('teacher_name', 'A. Cruz');
  return classId;
}
