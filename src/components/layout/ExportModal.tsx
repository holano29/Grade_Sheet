import { useState } from 'react';
import { EXPORT_THEMES, type ThemeName } from '../../engine/exportEngine';
import { useGradeStore } from '../../store/useGradeStore';
import { Button, Field, Modal, controlClass } from '../ui';

export function ExportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const exportGrades = useGradeStore((state) => state.exportGrades);
  const classRecord = useGradeStore((state) => state.classRecord);
  const [scope, setScope] = useState<'term' | 'year'>('term');
  const [format, setFormat] = useState<'xlsx' | 'pdf'>('xlsx');
  const [theme, setTheme] = useState<ThemeName>('institutionalBlue');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <Modal open={open} title="Export grades" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setMessage('');
          void exportGrades({ scope, format, theme })
            .then((saved) => setMessage(saved ? 'Export saved.' : 'Export cancelled.'))
            .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Export failed.'))
            .finally(() => setBusy(false));
        }}
      >
        <p className="text-sm text-muted">
          {classRecord ? `${classRecord.subject_code} · ${classRecord.section}` : 'Open a class first.'} The file is laid out like a lecture grade sheet: the course grade, then each grading period and its component groups. Logos come from General settings. Signatories come from Class settings.
        </p>
        <Field label="Scope">
          <select className={controlClass} value={scope} onChange={(event) => setScope(event.target.value as 'term' | 'year')}>
            <option value="term">Current semester only</option>
            <option value="year">All semesters in the academic year</option>
          </select>
        </Field>
        <Field label="Format">
          <select className={controlClass} value={format} onChange={(event) => setFormat(event.target.value as 'xlsx' | 'pdf')}>
            <option value="xlsx">Formatted Excel workbook (.xlsx)</option>
            <option value="pdf">Printable PDF report (.pdf)</option>
          </select>
        </Field>
        <Field label="Theme">
          <select className={controlClass} value={theme} onChange={(event) => setTheme(event.target.value as ThemeName)}>
            {Object.entries(EXPORT_THEMES).map(([id, item]) => (
              <option key={id} value={id}>{item.name}</option>
            ))}
          </select>
        </Field>
        {message ? <p className="text-sm">{message}</p> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={busy || !classRecord}>{busy ? 'Preparing…' : 'Export'}</Button>
        </div>
      </form>
    </Modal>
  );
}
