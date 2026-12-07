import { useState } from 'react';
import { EXPORT_THEMES, PAPER_CHOICES, type ExportPaper, type ExportReport, type PaperChoice, type ThemeName } from '../../engine/exportEngine';
import { useGradeStore } from '../../store/useGradeStore';
import { Button, Field, controlClass } from '../ui';

type ExportFormat = 'xlsx' | 'pdf' | 'csv';

export interface ExportFormOptions {
  scope: 'term' | 'year';
  format: ExportFormat;
  theme: ThemeName;
  report: ExportReport;
  includeNotes: boolean;
  paper: ExportPaper;
}

const REPORTS: { id: ExportReport; label: string; detail: string; formats: ExportFormat[] }[] = [
  {
    id: 'sheet',
    label: 'Lecture grade sheet',
    detail: 'The course grade, each grading period, each component group, and the attendance record.',
    formats: ['xlsx', 'pdf'],
  },
  {
    id: 'scores',
    label: 'Score spreadsheet',
    detail: 'Recorded points, with EX for an excused score and a blank where no score is entered. Calculated grades are marked read only.',
    formats: ['csv', 'xlsx'],
  },
  {
    id: 'summary',
    label: 'Class summary',
    detail: 'Mean, median, highest, lowest, and how many students sit in each grade descriptor.',
    formats: ['xlsx', 'pdf', 'csv'],
  },
  {
    id: 'missing',
    label: 'Missing work',
    detail: 'Components that still have neither a score nor an excuse.',
    formats: ['xlsx', 'pdf', 'csv'],
  },
  {
    id: 'progress',
    label: 'Student progress',
    detail: 'One report per student: each score, the group grade, and the course grade.',
    formats: ['xlsx', 'pdf', 'csv'],
  },
  {
    id: 'roster',
    label: 'Class roster',
    detail: 'Names and student numbers, with a blank notes column for a printed list.',
    formats: ['xlsx', 'pdf', 'csv'],
  },
];

const FORMAT_LABELS: Record<ExportFormat, string> = {
  xlsx: 'Excel workbook (.xlsx)',
  pdf: 'PDF report (.pdf)',
  csv: 'Spreadsheet (.csv)',
};

export function ExportPanel({ onPreview }: { onPreview: (options: ExportFormOptions) => Promise<void> }) {
  const classRecord = useGradeStore((state) => state.classRecord);
  const [scope, setScope] = useState<'term' | 'year'>('term');
  const [report, setReport] = useState<ExportReport>('sheet');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [theme, setTheme] = useState<ThemeName>('institutionalBlue');
  const [paperChoice, setPaperChoice] = useState<PaperChoice>('a4');
  const [orientation, setOrientation] = useState<ExportPaper['orientation']>('landscape');
  const [widthMm, setWidthMm] = useState('297');
  const [heightMm, setHeightMm] = useState('210');
  const [includeNotes, setIncludeNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const selected = REPORTS.find((item) => item.id === report) ?? REPORTS[0];

  return (
    <form
      className="space-y-4 rounded-2xl border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setMessage('');
        void onPreview({
          scope,
          format,
          theme,
          report,
          includeNotes,
          paper: { choice: paperChoice, orientation, widthMm: Number(widthMm), heightMm: Number(heightMm) },
        })
          .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'The preview could not be prepared.'))
          .finally(() => setBusy(false));
      }}
    >
      <div>
        <h3 className="font-display text-2xl">Export a file</h3>
        <p className="mt-1 text-sm text-muted">
          {classRecord ? `${classRecord.subject_code} · ${classRecord.section}` : 'Open a class first.'} {selected.detail} A preview opens before anything is saved. Logos come from General settings. Signatories come from Class settings.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Report">
          <select
            className={controlClass}
            value={report}
            onChange={(event) => {
              const next = event.target.value as ExportReport;
              const allowed = REPORTS.find((item) => item.id === next)?.formats ?? ['xlsx'];
              setReport(next);
              if (!allowed.includes(format)) setFormat(allowed[0]);
            }}
          >
            {REPORTS.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Scope">
          <select className={controlClass} value={scope} onChange={(event) => setScope(event.target.value as 'term' | 'year')}>
            <option value="term">Current semester only</option>
            <option value="year">All semesters in the academic year</option>
          </select>
        </Field>
        <Field label="Format">
          <select className={controlClass} value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
            {selected.formats.map((item) => (
              <option key={item} value={item}>{FORMAT_LABELS[item]}</option>
            ))}
          </select>
        </Field>
        {format === 'csv' ? null : (
          <>
            <Field label="Theme">
              <select className={controlClass} value={theme} onChange={(event) => setTheme(event.target.value as ThemeName)}>
                {Object.entries(EXPORT_THEMES).map(([id, item]) => (
                  <option key={id} value={id}>{item.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Paper">
              <select className={controlClass} value={paperChoice} onChange={(event) => setPaperChoice(event.target.value as PaperChoice)}>
                {Object.entries(PAPER_CHOICES).map(([id, item]) => (
                  <option key={id} value={id}>{item.name}</option>
                ))}
              </select>
            </Field>
            <Field label="Orientation">
              <select className={controlClass} value={orientation} onChange={(event) => setOrientation(event.target.value as ExportPaper['orientation'])}>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </Field>
          </>
        )}
      </div>
      {format !== 'csv' && paperChoice === 'custom' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Width (mm)">
            <input className={controlClass} inputMode="decimal" value={widthMm} onChange={(event) => setWidthMm(event.target.value)} />
          </Field>
          <Field label="Height (mm)">
            <input className={controlClass} inputMode="decimal" value={heightMm} onChange={(event) => setHeightMm(event.target.value)} />
          </Field>
        </div>
      ) : null}
      {report === 'progress' ? (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-1" checked={includeNotes} onChange={(event) => setIncludeNotes(event.target.checked)} />
          <span>Include private notes. Leave this off when the file will be shared.</span>
        </label>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      <div className="flex justify-end">
        <Button variant="primary" type="submit" disabled={busy || !classRecord}>{busy ? 'Preparing preview…' : 'Preview'}</Button>
      </div>
    </form>
  );
}
