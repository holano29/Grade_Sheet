import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type {
  GradeScale,
  GradeScaleRange,
  TableKind,
  TransmutationEntry,
  TransmutationMethod,
  TransmutationRange,
  TransmutationTable,
} from '../types';

export interface GroupTableFile {
  name: string;
  tableKind: TableKind;
  pointSize: number | null;
  method: TransmutationMethod;
  passingBase: number;
  entries: { input: string; output: number }[];
  ranges: { min: number; max: number; value: number }[];
}

export interface GroupFile {
  kind: 'transmutation-group';
  name: string;
  tables: GroupTableFile[];
}

export interface ScaleFile {
  kind: 'grade-representation';
  name: string;
  bands: { min: number; max: number; display: string; remark: string; passing: boolean }[];
}

const COLUMNS = ['table', 'kind', 'point_size', 'method', 'passing_base', 'input', 'output', 'min', 'max'] as const;

export function groupFile(
  name: string,
  tables: TransmutationTable[],
  entries: TransmutationEntry[],
  ranges: TransmutationRange[],
): GroupFile {
  return {
    kind: 'transmutation-group',
    name,
    tables: tables.map((table) => ({
      name: table.name,
      tableKind: table.kind,
      pointSize: table.point_size,
      method: table.method,
      passingBase: table.passing_base,
      entries: entries
        .filter((entry) => entry.table_id === table.id)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((entry) => ({ input: entry.input_key, output: entry.output_value })),
      ranges: ranges
        .filter((range) => range.table_id === table.id)
        .map((range) => ({ min: range.min_percentage, max: range.max_percentage, value: range.transmuted_value })),
    })),
  };
}

export function scaleFile(scale: GradeScale, ranges: GradeScaleRange[]): ScaleFile {
  return {
    kind: 'grade-representation',
    name: scale.name,
    bands: ranges.map((range) => ({
      min: range.min_grade,
      max: range.max_grade,
      display: range.display_value,
      remark: range.remark,
      passing: range.is_passing,
    })),
  };
}

export function groupToCsv(file: GroupFile): string {
  const rows: Record<string, string | number>[] = [];
  for (const table of file.tables) {
    const base = {
      table: table.name,
      kind: table.tableKind,
      point_size: table.pointSize ?? '',
      method: table.method,
      passing_base: table.passingBase,
    };
    if (!table.entries.length && !table.ranges.length) rows.push({ ...base, input: '', output: '', min: '', max: '' });
    for (const entry of table.entries) rows.push({ ...base, input: entry.input, output: entry.output, min: '', max: '' });
    for (const range of table.ranges) rows.push({ ...base, input: '', output: range.value, min: range.min, max: range.max });
  }
  return Papa.unparse({ fields: [...COLUMNS], data: rows });
}

export function groupFromCsv(csv: string, name: string): GroupFile {
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return rowsToGroup(name, parsed.data);
}

export function groupToJson(file: GroupFile): string {
  return JSON.stringify(file, null, 2);
}

export function groupFromJson(text: string): GroupFile {
  const parsed = JSON.parse(text) as Partial<GroupFile>;
  if (!parsed || !Array.isArray(parsed.tables)) throw new Error('This JSON file is not a transmutation group.');
  return {
    kind: 'transmutation-group',
    name: String(parsed.name ?? 'Imported group'),
    tables: parsed.tables.map(normalizeTable),
  };
}

export async function groupToExcel(file: GroupFile): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Transmutation');
  sheet.addRow([...COLUMNS]);
  for (const table of file.tables) {
    const base = [table.name, table.tableKind, table.pointSize ?? '', table.method, table.passingBase];
    if (!table.entries.length && !table.ranges.length) sheet.addRow([...base, '', '', '', '']);
    for (const entry of table.entries) sheet.addRow([...base, entry.input, entry.output, '', '']);
    for (const range of table.ranges) sheet.addRow([...base, '', range.value, range.min, range.max]);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function groupFromExcel(bytes: Uint8Array, name: string): Promise<GroupFile> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('The workbook has no sheets.');
  const header = sheet.getRow(1).values;
  const labels = Array.isArray(header) ? header.slice(1).map((cell) => String(cell ?? '').trim().toLowerCase()) : [];
  const records: Record<string, string>[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const record: Record<string, string> = {};
    labels.forEach((label, column) => {
      record[label] = cellText(row.getCell(column + 1).value);
    });
    records.push(record);
  });
  return rowsToGroup(name, records);
}

export function scaleToCsv(file: ScaleFile): string {
  return Papa.unparse({
    fields: ['min', 'max', 'display', 'remark', 'passing'],
    data: file.bands.map((band) => ({ ...band, passing: band.passing ? 'yes' : 'no' })),
  });
}

export function scaleFromCsv(csv: string, name: string): ScaleFile {
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  return {
    kind: 'grade-representation',
    name,
    bands: parsed.data.map(normalizeBand).filter((band) => band.display || band.remark),
  };
}

export function scaleToJson(file: ScaleFile): string {
  return JSON.stringify(file, null, 2);
}

export function scaleFromJson(text: string): ScaleFile {
  const parsed = JSON.parse(text) as Partial<ScaleFile>;
  if (!parsed || !Array.isArray(parsed.bands)) throw new Error('This JSON file is not a grade representation.');
  return {
    kind: 'grade-representation',
    name: String(parsed.name ?? 'Imported representation'),
    bands: parsed.bands.map((band) => normalizeBand(band as unknown as Record<string, string>)),
  };
}

export async function scaleToExcel(file: ScaleFile): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Representation');
  sheet.addRow(['min', 'max', 'display', 'remark', 'passing']);
  for (const band of file.bands) sheet.addRow([band.min, band.max, band.display, band.remark, band.passing ? 'yes' : 'no']);
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export async function scaleFromExcel(bytes: Uint8Array, name: string): Promise<ScaleFile> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('The workbook has no sheets.');
  const bands: ScaleFile['bands'] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    bands.push(normalizeBand({
      min: cellText(row.getCell(1).value),
      max: cellText(row.getCell(2).value),
      display: cellText(row.getCell(3).value),
      remark: cellText(row.getCell(4).value),
      passing: cellText(row.getCell(5).value),
    }));
  });
  return { kind: 'grade-representation', name, bands: bands.filter((band) => band.display || band.remark) };
}

function rowsToGroup(name: string, records: Record<string, string>[]): GroupFile {
  const tables = new Map<string, GroupTableFile>();
  for (const record of records) {
    const tableName = pick(record, ['table', 'name']) || 'Table';
    const current = tables.get(tableName) ?? {
      name: tableName,
      tableKind: kindOf(pick(record, ['kind', 'table_kind'])),
      pointSize: numberOrNull(pick(record, ['point_size', 'points'])),
      method: pick(record, ['method']).toUpperCase() === 'LINEAR_FORMULA' ? 'LINEAR_FORMULA' : 'LOOKUP_TABLE',
      passingBase: numberOr(pick(record, ['passing_base', 'base']), 60),
      entries: [],
      ranges: [],
    };
    const input = pick(record, ['input', 'input_key', 'key', 'score']);
    const output = pick(record, ['output', 'output_value', 'value', 'equivalent']);
    const min = pick(record, ['min', 'min_percentage']);
    const max = pick(record, ['max', 'max_percentage']);
    if (input) current.entries.push({ input, output: numberOr(output, 0) });
    else if (min || max) current.ranges.push({ min: numberOr(min, 0), max: numberOr(max, 100), value: numberOr(output, 0) });
    tables.set(tableName, current);
  }
  if (!tables.size) throw new Error('The file has no transmutation rows.');
  return { kind: 'transmutation-group', name, tables: [...tables.values()] };
}

function normalizeTable(table: Partial<GroupTableFile>): GroupTableFile {
  return {
    name: String(table.name ?? 'Table'),
    tableKind: kindOf(String(table.tableKind ?? '')),
    pointSize: table.pointSize == null || table.pointSize === ('' as unknown) ? null : Number(table.pointSize),
    method: table.method === 'LINEAR_FORMULA' ? 'LINEAR_FORMULA' : 'LOOKUP_TABLE',
    passingBase: Number.isFinite(Number(table.passingBase)) ? Number(table.passingBase) : 60,
    entries: Array.isArray(table.entries) ? table.entries.map((entry) => ({ input: String(entry.input ?? ''), output: Number(entry.output) || 0 })).filter((entry) => entry.input) : [],
    ranges: Array.isArray(table.ranges) ? table.ranges.map((range) => ({ min: Number(range.min) || 0, max: Number(range.max) || 0, value: Number(range.value) || 0 })) : [],
  };
}

function normalizeBand(row: Record<string, string>): ScaleFile['bands'][number] {
  const passing = String(row.passing ?? row.is_passing ?? 'yes').toLowerCase();
  return {
    min: numberOr(String(row.min ?? row.min_grade ?? ''), 0),
    max: numberOr(String(row.max ?? row.max_grade ?? ''), 100),
    display: String(row.display ?? row.display_value ?? ''),
    remark: String(row.remark ?? ''),
    passing: !['no', 'false', '0', 'fail', 'failed'].includes(passing),
  };
}

function kindOf(value: string): TableKind {
  const kind = value.trim().toUpperCase();
  if (kind === 'SCORE' || kind === 'ATTENDANCE') return kind;
  return 'PERCENT';
}

function pick(record: Record<string, string>, keys: string[]): string {
  for (const key of keys) {
    const found = Object.entries(record).find(([label]) => label.trim().toLowerCase() === key);
    if (found?.[1]?.trim()) return found[1].trim();
  }
  return '';
}

function numberOr(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (typeof value === 'object' && 'text' in value) return String(value.text ?? '');
  if (typeof value === 'object' && 'result' in value) return String(value.result ?? '');
  return String(value);
}
