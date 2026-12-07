import { useEffect, useState } from 'react';
import { saveBytes } from '../../lib/files';
import { Button, Modal } from '../ui';

export interface PreviewFile {
  filename: string;
  bytes: Uint8Array;
  mime: string;
}

const ROW_LIMIT = 36;
const COLUMN_LIMIT = 16;

export function ExportPreview({ file, onClose }: { file: PreviewFile | null; onClose: () => void }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const extension = file ? extensionOf(file.filename) : '';
  const pageCount = file && extension === 'pdf' ? pdfPageCount(file.bytes) : 0;

  return (
    <Modal open={file !== null} title="Preview before export" onClose={onClose} preview>
      {file ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm text-muted">
              <span className="font-semibold text-ink">{file.filename}</span>
              {' · '}
              {formatSize(file.bytes.byteLength)}
              {extension === 'pdf' ? ` · ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}
              . Nothing is saved until you export.
            </p>
            <Button
              variant="primary"
              disabled={saving}
              onClick={() => {
                setSaving(true);
                setMessage('');
                void saveBytes(file.filename, file.bytes, file.mime, extension)
                  .then((saved) => setMessage(saved ? 'Export saved.' : 'Export cancelled.'))
                  .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Export failed.'))
                  .finally(() => setSaving(false));
              }}
            >
              {saving ? 'Exporting…' : 'Export file'}
            </Button>
          </div>
          {message ? <p className="text-sm">{message}</p> : null}
          <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-paper">
            {extension === 'pdf' ? <PdfFrame file={file} /> : null}
            {extension === 'xlsx' ? <WorkbookPreview file={file} /> : null}
            {extension === 'csv' ? <CsvPreview file={file} /> : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

function PdfFrame({ file }: { file: PreviewFile }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(new Blob([new Uint8Array(file.bytes)], { type: 'application/pdf' }));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!url) return null;
  return <iframe title={file.filename} src={url} className="h-full min-h-[60vh] w-full bg-white" />;
}

function WorkbookPreview({ file }: { file: PreviewFile }) {
  const [sheets, setSheets] = useState<{ name: string; rows: string[][]; truncated: boolean }[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    void import('exceljs').then(async (excel) => {
      const workbook = new excel.default.Workbook();
      const buffer = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer;
      await workbook.xlsx.load(buffer);
      const next = workbook.worksheets.map((sheet) => {
        const rows: string[][] = [];
        let truncated = false;
        const lastColumn = Math.min(sheet.columnCount || 1, COLUMN_LIMIT);
        if ((sheet.columnCount || 0) > COLUMN_LIMIT) truncated = true;
        sheet.eachRow({ includeEmpty: false }, (row, index) => {
          if (index > ROW_LIMIT) {
            truncated = true;
            return;
          }
          const cells: string[] = [];
          for (let column = 1; column <= lastColumn; column += 1) {
            const cell = row.getCell(column);
            const covered = Boolean(cell.isMerged && cell.address !== cell.master.address);
            cells.push(covered ? '' : cell.text || cellText(cell.value));
          }
          while (cells.length > 1 && cells[cells.length - 1] === '') cells.pop();
          if (cells.some((value) => value !== '')) rows.push(cells);
        });
        return { name: sheet.name, rows, truncated };
      });
      if (!cancelled) {
        setSheets(next);
        setActive(0);
      }
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'The workbook could not be read.');
    });
    return () => {
      cancelled = true;
    };
  }, [file]);

  if (error) return <p className="p-4 text-sm">{error}</p>;
  if (!sheets.length) return <p className="p-4 text-sm text-muted">Reading the workbook…</p>;
  const sheet = sheets[active] ?? sheets[0];
  return (
    <div className="p-3">
      <div className="mb-3 flex flex-wrap gap-2">
        {sheets.map((item, index) => (
          <button
            key={item.name}
            type="button"
            className={`rounded-full px-3 py-1 text-sm font-semibold ${index === active ? 'bg-accent text-on-accent' : 'bg-surface text-ink'}`}
            onClick={() => setActive(index)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <PreviewTable rows={sheet.rows} />
      {sheet.truncated ? <p className="mt-2 text-xs text-muted">Showing the first {ROW_LIMIT} rows and {COLUMN_LIMIT} columns of this sheet.</p> : null}
    </div>
  );
}

function CsvPreview({ file }: { file: PreviewFile }) {
  const text = new TextDecoder().decode(file.bytes).replace(/^\uFEFF/, '');
  const rows = parseCsv(text);
  const shown = rows.slice(0, ROW_LIMIT).map((row) => row.slice(0, COLUMN_LIMIT));
  const truncated = rows.length > ROW_LIMIT || rows.some((row) => row.length > COLUMN_LIMIT);
  return (
    <div className="p-3">
      <PreviewTable rows={shown} />
      {truncated ? <p className="mt-2 text-xs text-muted">Showing the first {ROW_LIMIT} rows and {COLUMN_LIMIT} columns.</p> : null}
    </div>
  );
}

function PreviewTable({ rows }: { rows: string[][] }) {
  if (!rows.length) return <p className="text-sm text-muted">This sheet is empty.</p>;
  const width = rows.reduce((count, row) => Math.max(count, row.length), 0);
  return (
    <div className="overflow-auto">
      <table className="min-w-full border-collapse text-left text-sm">
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className={index === 0 ? 'bg-surface font-semibold' : ''}>
              {Array.from({ length: width }, (_, column) => (
                <td key={column} className="border border-line px-2 py-1 align-top">{row[column] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function cellText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toLocaleDateString();
  if (typeof value === 'object') {
    const record = value as { richText?: { text: string }[]; text?: string; result?: unknown; formula?: string };
    if (record.richText) return record.richText.map((part) => part.text).join('');
    if (record.result != null) return cellText(record.result);
    if (typeof record.text === 'string') return record.text;
  }
  return '';
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') field += char;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((item) => item.some((cell) => cell.trim() !== ''));
}

function pdfPageCount(bytes: Uint8Array): number {
  const text = new TextDecoder('latin1').decode(bytes);
  return text.match(/\/Type\s*\/Page(?![s])/g)?.length ?? 0;
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
