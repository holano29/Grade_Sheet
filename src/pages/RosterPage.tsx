import { useState } from 'react';
import Papa from 'papaparse';
import { studentLabel } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { Button, Field, controlClass } from '../components/ui';
import { StudentDossier } from './StudentDossier';

export function RosterPage() {
  const state = useGradeStore();
  const [number, setNumber] = useState('');
  const [last, setLast] = useState('');
  const [first, setFirst] = useState('');
  const [middle, setMiddle] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const roster = [...state.roster]
    .filter((student) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return studentLabel(student).toLowerCase().includes(needle) || student.student_number.toLowerCase().includes(needle);
    })
    .sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  if (openId) return <StudentDossier studentId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 py-6">
      <div>
        <h2 className="font-display text-4xl">Students</h2>
        <p className="text-sm text-muted">Import a CSV with Student ID, Last Name, First Name, and Middle Name. Matching student numbers are enrolled instead of duplicated.</p>
      </div>
      <form className="grid gap-3 rounded-2xl border border-line bg-surface p-4 md:grid-cols-5" onSubmit={(event) => {
        event.preventDefault();
        void state.addRosterStudent({ student_number: number.trim(), last_name: last.trim(), first_name: first.trim(), middle_name: middle.trim() });
        setNumber(''); setLast(''); setFirst(''); setMiddle('');
      }}>
        <Field label="Student ID"><input className={controlClass} value={number} onChange={(event) => setNumber(event.target.value)} required /></Field>
        <Field label="Last name"><input className={controlClass} value={last} onChange={(event) => setLast(event.target.value)} required /></Field>
        <Field label="First name"><input className={controlClass} value={first} onChange={(event) => setFirst(event.target.value)} required /></Field>
        <Field label="Middle name"><input className={controlClass} value={middle} onChange={(event) => setMiddle(event.target.value)} /></Field>
        <div className="flex items-end"><Button variant="primary" type="submit">Add student</Button></div>
      </form>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex cursor-pointer items-center">
          <input className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            Papa.parse<Record<string, string>>(file, {
              header: true,
              skipEmptyLines: true,
              complete: (result) => {
                const people = result.data.map((row) => ({
                  student_number: pick(row, ['student id', 'student_id', 'student number', 'student_number', 'id', 'lrn']),
                  last_name: pick(row, ['last name', 'lastname', 'last_name', 'surname']),
                  first_name: pick(row, ['first name', 'firstname', 'first_name', 'given name']),
                  middle_name: pick(row, ['middle name', 'middlename', 'middle_name', 'middle']),
                }));
                void state.importRosterRows(people);
              },
            });
          }} />
          <span className="rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold">Import CSV</span>
        </label>
        <Button onClick={() => downloadTemplate()}>Download CSV template</Button>
      </div>
      <input
        className="h-10 w-full max-w-sm rounded-md border border-line bg-surface px-3 text-sm"
        value={query}
        placeholder="Find by name or student ID"
        aria-label="Find a student"
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-band text-left">
            <tr>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {roster.map((student) => (
              <tr key={student.id} className="border-t border-line">
                <td className="px-3 py-2 tabular">{student.student_number}</td>
                <td className="px-3 py-2">{studentLabel(student)}</td>
                <td className="px-3 py-2">{student.status === 'ACTIVE' ? 'Active' : 'Dropped'}</td>
                <td className="px-3 py-2 text-right">
                  <Button variant="primary" onClick={() => setOpenId(student.id)}>Open</Button>
                  <Button className="ml-2" onClick={() => void state.setStudentStatus(student.id, student.status === 'ACTIVE' ? 'DROPPED' : 'ACTIVE')}>
                    {student.status === 'ACTIVE' ? 'Drop' : 'Restore'}
                  </Button>
                  <Button className="ml-2" onClick={() => void state.removeStudent(student.id)}>Remove</Button>
                </td>
              </tr>
            ))}
            {!roster.length ? <tr><td className="px-3 py-6 text-muted" colSpan={4}>{query.trim() ? 'No student matches that search.' : 'The roster is empty.'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function pick(row: Record<string, string>, keys: string[]): string {
  const entries = Object.entries(row);
  for (const key of keys) {
    const found = entries.find(([label]) => label.trim().toLowerCase() === key);
    if (found?.[1]?.trim()) return found[1].trim();
  }
  return '';
}

function downloadTemplate() {
  const csv = 'Student ID,Last Name,First Name,Middle Name\n2026-0001,Santos,Maria,Lopez\n';
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'roster-template.csv';
  link.click();
  URL.revokeObjectURL(url);
}
