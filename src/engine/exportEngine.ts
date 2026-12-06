import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { attendanceBucket, categoriesInPeriod, describeGrade, tallyAttendance, type StudentResult } from './gradeCalculator';
import { round2, slug, studentLabel } from '../lib/format';
import type {
  AttendanceLegend,
  AttendanceRecord,
  ClassSession,
  GradeNode,
  GradeScaleRange,
  GradingPeriod,
  RosterEntry,
  Signatory,
} from '../types';

export const EXPORT_THEMES = {
  institutionalBlue: { name: 'Institutional Blue', header: '1B4F72', accent: '2471A3', band: 'D6E6F2', ink: '1C2833', pass: '1F6B4A', fail: '9F1239' },
  emeraldGreen: { name: 'Emerald Green', header: '0E6655', accent: '148F77', band: 'D8F3E8', ink: '145A32', pass: '0E6655', fail: '9F1239' },
  classicCrimson: { name: 'Classic Crimson', header: '7B241C', accent: 'A93226', band: 'F8DDD9', ink: '4A1C16', pass: '1F6B4A', fail: '7B241C' },
  monochrome: { name: 'Monochrome Print', header: '1C1C1C', accent: '4A4A4A', band: 'F0F0F0', ink: '111111', pass: '111111', fail: '111111' },
} as const;

export type ThemeName = keyof typeof EXPORT_THEMES;
type Theme = (typeof EXPORT_THEMES)[ThemeName];

export interface ExportBundle {
  classId: string;
  yearName: string;
  termName: string;
  termWeight: number;
  termOrder: number;
  subjectCode: string;
  subjectTitle: string;
  section: string;
  schedule: string;
  schoolName: string;
  teacherName: string;
  programName?: string;
  periods: GradingPeriod[];
  signatories: Signatory[];
  students: RosterEntry[];
  nodes: GradeNode[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  legends: AttendanceLegend[];
  results: StudentResult[];
  scaleRanges: GradeScaleRange[];
}

export interface ExportLogos {
  left: string;
  right: string;
}

export interface ExportRequest {
  bundles: ExportBundle[];
  format: 'xlsx' | 'pdf';
  theme: ThemeName;
  scope: 'term' | 'year';
  logos?: ExportLogos;
}

interface GradeColumn {
  section: string;
  header: string;
  weight: string;
  width: number;
  remark: boolean;
  value: (result: StudentResult | undefined) => string | number | null;
}

interface ImagePart {
  base64: string;
  extension: 'png' | 'jpeg';
}

const thin = { style: 'thin' as const, color: { argb: 'FFB7A99A' } };
const grid = { top: thin, left: thin, bottom: thin, right: thin };

function categories(nodes: GradeNode[]): GradeNode[] {
  return nodes.filter((node) => node.node_type === 'CATEGORY').sort((a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title));
}

function components(nodes: GradeNode[], categoryId: string): GradeNode[] {
  return nodes.filter((node) => node.parent_id === categoryId).sort((a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title));
}

function sheetName(value: string): string {
  return value.replace(/[\\/*?:[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet';
}

function hex(value: string): string {
  return `FF${value}`;
}

function rgb(value: string): [number, number, number] {
  const parsed = Number.parseInt(value, 16);
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

function resultFor(bundle: ExportBundle, studentId: string): StudentResult | undefined {
  return bundle.results.find((result) => result.studentId === studentId);
}

function activeStudents(bundle: ExportBundle): RosterEntry[] {
  return bundle.students
    .filter((student) => student.status === 'ACTIVE')
    .sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
}

const MIN_SHEET_ROWS = 40;

function sheetRoster(students: RosterEntry[]): (RosterEntry | null)[] {
  const rows: (RosterEntry | null)[] = [...students];
  while (rows.length < MIN_SHEET_ROWS) rows.push(null);
  return rows;
}

function orderedPeriods(bundle: ExportBundle): GradingPeriod[] {
  if (bundle.periods.length) return [...bundle.periods].sort((a, b) => a.order_index - b.order_index || a.name.localeCompare(b.name));
  return [{ id: '', class_id: bundle.classId, name: 'Semester', order_index: 0, weight_percentage: 100 }];
}

function groupsInPeriod(bundle: ExportBundle, periodId: string): GradeNode[] {
  const periods = orderedPeriods(bundle);
  if (!bundle.periods.length) return categories(bundle.nodes);
  const home = periods[0]?.id ?? '';
  return categoriesInPeriod(bundle.nodes, bundle.classId, periodId || home, home);
}

function identityLines(bundle: ExportBundle): string[] {
  const section = bundle.programName ? `${bundle.programName} ${bundle.section}`.trim() : bundle.section;
  return [
    bundle.schoolName || 'Grade Sheet',
    `Semester: ${bundle.termName}, AY: ${bundle.yearName}`,
    `Course: ${bundle.subjectCode} - ${bundle.subjectTitle}`,
    `Prog, Yr, Sect: ${section}`,
    bundle.teacherName ? `Instructor: ${bundle.teacherName}` : 'Instructor:',
    bundle.schedule ? `Schedule: ${bundle.schedule}` : '',
  ].filter(Boolean);
}

function printedSignatories(bundle: ExportBundle): Signatory[] {
  const saved = (bundle.signatories ?? []).filter((item) => item.role.trim() || item.name.trim());
  if (saved.length) return saved;
  return [{ role: "Instructor's signature", name: bundle.teacherName }];
}

function imagePart(dataUrl: string): ImagePart | null {
  const match = /^data:image\/(png|jpeg|jpg);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  return { extension: match[1].toLowerCase() === 'png' ? 'png' : 'jpeg', base64: match[2].replace(/\s/g, '') };
}

function shareOf(value: number | null | undefined, weight: number): number | null {
  if (value === null || value === undefined) return null;
  return round2((value * weight) / 100);
}

function gradeColumns(bundle: ExportBundle): GradeColumn[] {
  const columns: GradeColumn[] = [
    {
      section: 'COURSE GRADE COMPUTATION',
      header: 'Course grade',
      weight: '100%',
      width: 14,
      remark: false,
      value: (result) => result?.numeric ?? null,
    },
    {
      section: 'COURSE GRADE COMPUTATION',
      header: 'Equivalence',
      weight: '',
      width: 14,
      remark: false,
      value: (result) => result?.representation.display ?? '',
    },
    {
      section: 'COURSE GRADE COMPUTATION',
      header: 'Remarks',
      weight: '',
      width: 24,
      remark: true,
      value: (result) => result?.representation.remark || (result?.numeric == null ? 'Incomplete' : ''),
    },
  ];
  for (const period of orderedPeriods(bundle)) {
    const section = `${period.name.toUpperCase()} GRADE COMPUTATION`;
    columns.push({
      section,
      header: 'Period grade',
      weight: `${period.weight_percentage}%`,
      width: 14,
      remark: false,
      value: (result) => result?.periods.find((item) => item.periodId === period.id)?.numeric ?? null,
    });
    columns.push({
      section,
      header: 'Remarks',
      weight: '',
      width: 16,
      remark: false,
      value: (result) => describeGrade(result?.periods.find((item) => item.periodId === period.id)?.numeric ?? null, bundle.scaleRanges).remark,
    });
    for (const group of groupsInPeriod(bundle, period.id)) {
      columns.push({
        section,
        header: group.title,
        weight: `${group.weight_percentage}%`,
        width: Math.min(22, Math.max(14, group.title.length + 2)),
        remark: false,
        value: (result) => shareOf(result?.categories.find((item) => item.nodeId === group.id)?.transmuted, group.weight_percentage),
      });
    }
  }
  return columns;
}

function takeSheetName(used: Set<string>, raw: string): string {
  const base = sheetName(raw);
  let name = base;
  let count = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` ${count}`;
    name = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    count += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function bytesFrom(buffer: ArrayBuffer | Uint8Array): Uint8Array {
  if (buffer instanceof Uint8Array) return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  return new Uint8Array(buffer);
}

export async function buildExport(request: ExportRequest): Promise<{ filename: string; bytes: Uint8Array; mime: string }> {
  const bundles = [...request.bundles].sort((a, b) => a.termOrder - b.termOrder);
  const first = bundles[0];
  if (!first) throw new Error('Nothing to export.');
  const logos = request.logos ?? { left: '', right: '' };
  const base = `${slug(first.subjectCode)}-${slug(first.section)}`;
  if (request.format === 'pdf') {
    const bytes = buildPdf(bundles, request.theme, request.scope === 'year', logos);
    return { filename: `${base}-grades.pdf`, bytes, mime: 'application/pdf' };
  }
  const bytes = await buildWorkbook(bundles, request.theme, request.scope === 'year', logos);
  return {
    filename: `${base}-grades.xlsx`,
    bytes,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

async function buildWorkbook(bundles: ExportBundle[], themeName: ThemeName, yearScope: boolean, logos: ExportLogos): Promise<Uint8Array> {
  const theme = EXPORT_THEMES[themeName];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grade Sheet';
  const used = new Set<string>();
  const multiple = yearScope && bundles.length > 1;
  for (const bundle of bundles) {
    const prefix = multiple ? `${bundle.termName} ` : '';
    addGradeSheet(workbook, bundle, theme, logos, takeSheetName(used, `${prefix}GRADE COMPUTATION`));
    for (const period of orderedPeriods(bundle)) {
      for (const group of groupsInPeriod(bundle, period.id)) {
        addGroupSheet(workbook, bundle, period, group, theme, logos, takeSheetName(used, `${prefix}${period.name} ${group.title}`));
      }
    }
    if (bundle.sessions.length) addAttendanceSheet(workbook, bundle, theme, logos, takeSheetName(used, `${prefix}ATTENDANCE`));
  }
  if (yearScope) addConsolidatedSheet(workbook, bundles, theme, logos, takeSheetName(used, 'YEAR CONSOLIDATED'));
  const buffer = await workbook.xlsx.writeBuffer();
  return bytesFrom(buffer as ArrayBuffer | Uint8Array);
}

function styleCell(
  cell: ExcelJS.Cell,
  options: { bold?: boolean; size?: number; color?: string; fill?: string; align?: 'left' | 'center'; wrap?: boolean },
) {
  cell.font = { name: 'Calibri', size: options.size ?? 11, bold: options.bold ?? false, color: { argb: hex(options.color ?? '1C1915') } };
  cell.alignment = { vertical: 'middle', horizontal: options.align ?? 'left', wrapText: options.wrap ?? false };
  if (options.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(options.fill) } };
  cell.border = grid;
}

function writeLetterhead(sheet: ExcelJS.Worksheet, bundle: ExportBundle, theme: Theme, logos: ExportLogos, title: string, width: number): number {
  const span = Math.max(width, 6);
  const hasLogo = Boolean(imagePart(logos.left) || imagePart(logos.right));
  const titleStart = hasLogo ? 2 : 1;
  const titleEnd = hasLogo && span > 3 ? span - 1 : span;
  sheet.getRow(1).height = hasLogo ? 58 : 22;
  sheet.mergeCells(1, titleStart, 1, titleEnd);
  const school = sheet.getCell(1, titleStart);
  school.value = identityLines(bundle)[0];
  styleCell(school, { bold: true, size: 16, color: 'FFFFFF', fill: theme.header, align: 'center' });
  if (hasLogo) {
    styleCell(sheet.getCell(1, 1), { fill: theme.header });
    if (titleEnd < span) styleCell(sheet.getCell(1, span), { fill: theme.header });
  }
  const details = identityLines(bundle).slice(1);
  details.forEach((line, index) => {
    const row = index + 2;
    sheet.mergeCells(row, 1, row, span);
    const cell = sheet.getCell(row, 1);
    cell.value = line;
    styleCell(cell, { size: 11, fill: index % 2 === 0 ? 'FFFDF8' : theme.band });
    sheet.getRow(row).height = 18;
  });
  const titleRow = details.length + 2;
  sheet.mergeCells(titleRow, 1, titleRow, span);
  const titleCell = sheet.getCell(titleRow, 1);
  titleCell.value = title;
  styleCell(titleCell, { bold: true, size: 13, color: 'FFFFFF', fill: theme.accent, align: 'center' });
  sheet.getRow(titleRow).height = 22;
  placeLogos(sheet, logos, span);
  return titleRow + 1;
}

function placeLogos(sheet: ExcelJS.Worksheet, logos: ExportLogos, width: number) {
  const workbook = sheet.workbook;
  const left = imagePart(logos.left);
  const right = imagePart(logos.right);
  if (left) {
    const id = workbook.addImage({ base64: left.base64, extension: left.extension });
    sheet.addImage(id, { tl: { col: 0.15, row: 0.15 }, ext: { width: 64, height: 64 }, editAs: 'oneCell' });
  }
  if (right) {
    const id = workbook.addImage({ base64: right.base64, extension: right.extension });
    sheet.addImage(id, { tl: { col: Math.max(width - 1.2, 1), row: 0.15 }, ext: { width: 64, height: 64 }, editAs: 'oneCell' });
  }
}

function writeSignatories(sheet: ExcelJS.Worksheet, bundle: ExportBundle, startRow: number, width: number) {
  const people = printedSignatories(bundle);
  const row = startRow + 2;
  people.forEach((person, index) => {
    const column = 2 + index * 3;
    if (column > width) return;
    const name = sheet.getCell(row, column);
    name.value = person.name || ' ';
    styleCell(name, { bold: true, align: 'center' });
    name.border = { ...grid, top: { style: 'medium', color: { argb: 'FF1C1915' } } };
    const role = sheet.getCell(row + 1, column);
    role.value = person.role || 'Signatory';
    styleCell(role, { size: 10, align: 'center', color: '5C564C' });
    sheet.getColumn(column).width = Math.max(sheet.getColumn(column).width ?? 14, 24);
  });
}

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

function addGradeSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, logos: ExportLogos, name: string) {
  const students = activeStudents(bundle);
  const columns = gradeColumns(bundle);
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...columns.map((column) => column.header)];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  const width = headers.length;
  let rowNumber = writeLetterhead(sheet, bundle, theme, logos, 'GRADE COMPUTATION', width);
  const note = sheet.getCell(rowNumber, 1);
  sheet.mergeCells(rowNumber, 1, rowNumber, width);
  note.value = 'The class grade is the sum of each grading period’s share. A period is the sum of its component groups. Each group column below is that group’s share of the period.';
  styleCell(note, { size: 10, color: '5C564C', wrap: true });
  sheet.getRow(rowNumber).height = 28;
  rowNumber += 1;

  const sectionRow = sheet.getRow(rowNumber);
  sectionRow.getCell(1).value = '';
  sectionRow.getCell(2).value = '';
  sectionRow.getCell(3).value = '';
  let cursor = 4;
  const sections = new Map<string, number>();
  for (const column of columns) sections.set(column.section, (sections.get(column.section) ?? 0) + 1);
  for (const [section, count] of sections) {
    sheet.mergeCells(rowNumber, cursor, rowNumber, cursor + count - 1);
    const cell = sectionRow.getCell(cursor);
    cell.value = section;
    styleCell(cell, { bold: true, color: 'FFFFFF', fill: theme.header, align: 'center' });
    cursor += count;
  }
  for (let column = 1; column <= 3; column += 1) {
    sectionRow.getCell(column).value = '';
    styleCell(sectionRow.getCell(column), { fill: theme.header });
  }
  sectionRow.height = 20;
  rowNumber += 1;

  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 10, fill: theme.band, align: 'center', wrap: true });
  });
  headerRow.height = 32;
  rowNumber += 1;

  const weightRow = sheet.getRow(rowNumber);
  ['', '', ''].forEach((value, index) => {
    weightRow.getCell(index + 1).value = value;
    styleCell(weightRow.getCell(index + 1), { size: 10, align: 'center', fill: 'FFF7EE' });
  });
  columns.forEach((column, index) => {
    const cell = weightRow.getCell(index + 4);
    cell.value = column.weight;
    styleCell(cell, { bold: true, size: 10, align: 'center', fill: 'FFF7EE' });
  });
  rowNumber += 1;
  const freezeAt = rowNumber;

  sheetRoster(students).forEach((student, index) => {
    const result = student ? resultFor(bundle, student.id) : undefined;
    const row = sheet.getRow(rowNumber);
    const values: (string | number | null)[] = student
      ? [index + 1, studentLabel(student), student.student_number, ...columns.map((column) => column.value(result))]
      : [index + 1, '', '', ...columns.map(() => '')];
    values.forEach((value, cellIndex) => {
      const cell = row.getCell(cellIndex + 1);
      cell.value = value === null ? '' : value;
      const column = columns[cellIndex - 3];
      styleCell(cell, { align: cellIndex === 1 ? 'left' : 'center', size: 11 });
      if (column?.remark && result?.representation.passing === false) cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: hex(theme.fail) } };
      else if (column?.remark && result?.representation.passing) cell.font = { name: 'Calibri', size: 11, color: { argb: hex(theme.pass) } };
      if (typeof value === 'number') cell.numFmt = Number.isInteger(value) ? '0' : '0.00';
    });
    rowNumber += 1;
  });

  writeSignatories(sheet, bundle, rowNumber, width);
  setWidths(sheet, [6, 32, 18, ...columns.map((column) => column.width)]);
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
  sheet.pageSetup.printTitlesRow = `${freezeAt - 3}:${freezeAt - 1}`;
}

function addGroupSheet(
  workbook: ExcelJS.Workbook,
  bundle: ExportBundle,
  period: GradingPeriod,
  group: GradeNode,
  theme: Theme,
  logos: ExportLogos,
  name: string,
) {
  const items = components(bundle.nodes, group.id);
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER'];
  items.forEach((item) => {
    headers.push(`${item.title} raw`, `${item.title} eq.`);
  });
  headers.push('Group grade', 'Share of period');
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  let rowNumber = writeLetterhead(
    sheet,
    bundle,
    theme,
    logos,
    `${period.name.toUpperCase()} · ${group.title.toUpperCase()} · ${group.weight_percentage}% OF THE PERIOD`,
    headers.length,
  );
  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 10, fill: theme.band, align: 'center', wrap: true });
  });
  headerRow.height = 30;
  rowNumber += 1;
  const freezeAt = rowNumber;
  sheetRoster(activeStudents(bundle)).forEach((student, index) => {
    const categoryScore = student ? resultFor(bundle, student.id)?.categories.find((item) => item.nodeId === group.id) : undefined;
    const values: (string | number | null)[] = student
      ? [index + 1, studentLabel(student), student.student_number]
      : [index + 1, '', ''];
    for (const item of items) {
      const score = categoryScore?.components.find((component) => component.nodeId === item.id);
      values.push(student ? score?.raw ?? null : '', student ? score?.transmuted ?? null : '');
    }
    values.push(student ? categoryScore?.transmuted ?? null : '', student ? shareOf(categoryScore?.transmuted, group.weight_percentage) : '');
    const row = sheet.getRow(rowNumber);
    values.forEach((value, cellIndex) => {
      const cell = row.getCell(cellIndex + 1);
      cell.value = value === null ? '' : value;
      styleCell(cell, { align: cellIndex === 1 ? 'left' : 'center' });
      if (typeof value === 'number' && cellIndex > 2) cell.numFmt = '0.00';
    });
    rowNumber += 1;
  });
  writeSignatories(sheet, bundle, rowNumber, headers.length);
  setWidths(sheet, headers.map((header, index) => (index === 1 ? 32 : index === 2 ? 18 : Math.min(18, Math.max(12, header.length + 1)))));
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
}

function sessionHeading(session: ClassSession): string {
  const when = session.start_time && session.end_time ? `${session.start_time}–${session.end_time}` : '';
  const detail = [when, session.hours ? `${session.hours}h` : '', session.room].filter(Boolean).join(' ');
  return detail ? `${session.session_date}\n${detail}` : session.session_date;
}

function attendanceCounts(bundle: ExportBundle, studentId: string, sessions: ClassSession[]) {
  const counts = { P: 0, L: 0, A: 0, E: 0 };
  for (const session of sessions) {
    const record = bundle.attendance.find((item) => item.session_id === session.id && item.student_id === studentId);
    if (!record) continue;
    counts[attendanceBucket(record.status, session.hours, bundle.legends)] += 1;
  }
  const tally = tallyAttendance(
    bundle.attendance.filter((record) => record.student_id === studentId),
    sessions,
    bundle.legends,
  );
  return { counts, hours: tally.percent === null ? '' : `${tally.earned}/${tally.possible}` };
}

function addAttendanceSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, logos: ExportLogos, name: string) {
  const sessions = [...bundle.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_type.localeCompare(b.session_type));
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...sessions.map(sessionHeading), 'Present', 'Late', 'Absent', 'Excused', 'Hours'];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  let rowNumber = writeLetterhead(sheet, bundle, theme, logos, 'ATTENDANCE RECORD', headers.length);
  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 9, fill: theme.band, align: 'center', wrap: true });
  });
  headerRow.height = 36;
  rowNumber += 1;
  const freezeAt = rowNumber;
  sheetRoster(activeStudents(bundle)).forEach((student, index) => {
    const summary = student ? attendanceCounts(bundle, student.id, sessions) : null;
    const marks = sessions.map((session) => student ? bundle.attendance.find((item) => item.session_id === session.id && item.student_id === student.id)?.status ?? '' : '');
    const values: (string | number)[] = student && summary
      ? [index + 1, studentLabel(student), student.student_number, ...marks, summary.counts.P, summary.counts.L, summary.counts.A, summary.counts.E, summary.hours]
      : [index + 1, '', '', ...sessions.map(() => ''), '', '', '', '', ''];
    const row = sheet.getRow(rowNumber);
    values.forEach((value, cellIndex) => {
      const cell = row.getCell(cellIndex + 1);
      cell.value = value;
      styleCell(cell, { align: cellIndex === 1 ? 'left' : 'center', size: 10 });
    });
    rowNumber += 1;
  });
  writeSignatories(sheet, bundle, rowNumber, headers.length);
  setWidths(sheet, headers.map((_, index) => (index === 1 ? 32 : index === 2 ? 18 : index < 3 ? 6 : 12)));
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
}

function addConsolidatedSheet(workbook: ExcelJS.Workbook, bundles: ExportBundle[], theme: Theme, logos: ExportLogos, name: string) {
  const first = bundles[0];
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...bundles.map((bundle) => bundle.termName), 'Year grade', 'Equivalence', 'Remarks'];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  let rowNumber = writeLetterhead(sheet, first, theme, logos, `${first.yearName.toUpperCase()} CONSOLIDATED`, headers.length);
  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 10, fill: theme.band, align: 'center', wrap: true });
  });
  rowNumber += 1;
  const students = new Map<string, RosterEntry>();
  for (const bundle of bundles) for (const student of activeStudents(bundle)) students.set(student.id, student);
  let number = 1;
  const listed = [...students.values()].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  for (const student of sheetRoster(listed)) {
    const grades = student ? bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null) : bundles.map(() => null);
    const numeric = student ? combine(bundles.map((bundle, index) => ({ weight: bundle.termWeight, numeric: grades[index] ?? null }))) : null;
    const representation = student ? describeGrade(numeric, first.scaleRanges) : null;
    const values: (string | number | null)[] = student
      ? [number, studentLabel(student), student.student_number, ...grades, numeric, representation?.display ?? '', representation?.remark ?? '']
      : [number, '', '', ...bundles.map(() => ''), '', '', ''];
    const row = sheet.getRow(rowNumber);
    values.forEach((value, cellIndex) => {
      const cell = row.getCell(cellIndex + 1);
      cell.value = value === null ? '' : value;
      styleCell(cell, { align: cellIndex === 1 ? 'left' : 'center' });
    });
    number += 1;
    rowNumber += 1;
  }
  writeSignatories(sheet, first, rowNumber, headers.length);
  setWidths(sheet, headers.map((_, index) => (index === 1 ? 32 : index === 2 ? 18 : 16)));
}

function combine(items: { weight: number; numeric: number | null }[]): number | null {
  const present = items.filter((item) => item.numeric !== null);
  if (!present.length) return null;
  const weight = present.reduce((sum, item) => sum + item.weight, 0);
  if (weight <= 0) return round2(present.reduce((sum, item) => sum + (item.numeric ?? 0), 0) / present.length);
  return round2(present.reduce((sum, item) => sum + (item.numeric ?? 0) * item.weight, 0) / weight);
}

function buildPdf(bundles: ExportBundle[], themeName: ThemeName, yearScope: boolean, logos: ExportLogos): Uint8Array {
  const theme = EXPORT_THEMES[themeName];
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const multiple = yearScope && bundles.length > 1;
  bundles.forEach((bundle, index) => {
    if (index > 0) doc.addPage();
    const term = multiple ? `${bundle.termName} · ` : '';
    let cursor = drawLetterhead(doc, bundle, theme, logos, `${term}COURSE GRADE COMPUTATION`);
    summaryTable(doc, bundle, theme, cursor);
    drawSignatories(doc, bundle, tableEnd(doc, cursor) + 28);
    for (const period of orderedPeriods(bundle)) {
      for (const group of groupsInPeriod(bundle, period.id)) {
        doc.addPage();
        cursor = drawLetterhead(doc, bundle, theme, logos, `${period.name} · ${group.title} · ${group.weight_percentage}% of the period`);
        groupTable(doc, bundle, group, theme, cursor);
        drawSignatories(doc, bundle, tableEnd(doc, cursor) + 28);
      }
    }
    if (bundle.sessions.length) {
      doc.addPage();
      cursor = drawLetterhead(doc, bundle, theme, logos, 'ATTENDANCE RECORD');
      attendanceTable(doc, bundle, theme, cursor);
      drawSignatories(doc, bundle, tableEnd(doc, cursor) + 28);
    }
  });
  if (yearScope && bundles[0]) {
    doc.addPage();
    const cursor = drawLetterhead(doc, bundles[0], theme, logos, `${bundles[0].yearName} consolidated`);
    consolidatedTable(doc, bundles, theme, cursor);
    drawSignatories(doc, bundles[0], tableEnd(doc, cursor) + 28);
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(...rgb(theme.ink));
    doc.text(`Grade Sheet · ${page} / ${pages}`, doc.internal.pageSize.getWidth() - 110, doc.internal.pageSize.getHeight() - 18);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

function drawLetterhead(doc: jsPDF, bundle: ExportBundle, theme: Theme, logos: ExportLogos, title: string): number {
  const width = doc.internal.pageSize.getWidth();
  const left = imagePart(logos.left);
  const right = imagePart(logos.right);
  if (left) {
    try { doc.addImage(logos.left, left.extension === 'png' ? 'PNG' : 'JPEG', 28, 16, 42, 42); } catch { /* a bad image should not stop the export */ }
  }
  if (right) {
    try { doc.addImage(logos.right, right.extension === 'png' ? 'PNG' : 'JPEG', width - 70, 16, 42, 42); } catch { /* a bad image should not stop the export */ }
  }
  doc.setTextColor(...rgb(theme.header));
  doc.setFont('times', 'bold');
  doc.setFontSize(14);
  doc.text(identityLines(bundle)[0] ?? 'Grade Sheet', width / 2, left || right ? 28 : 32, { align: 'center' });
  doc.setFont('times', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...rgb(theme.ink));
  let y = left || right ? 62 : 48;
  identityLines(bundle).slice(1).forEach((line) => {
    doc.text(line, width / 2, y, { align: 'center' });
    y += 12;
  });
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...rgb(theme.header));
  doc.text(title, width / 2, y + 6, { align: 'center' });
  return y + 16;
}

function drawSignatories(doc: jsPDF, bundle: ExportBundle, y: number) {
  const people = printedSignatories(bundle);
  const height = doc.internal.pageSize.getHeight();
  let top = y;
  if (top > height - 70) {
    doc.addPage();
    top = 48;
  }
  const gap = Math.min(190, (doc.internal.pageSize.getWidth() - 56) / people.length);
  people.forEach((person, index) => {
    const x = 36 + index * gap;
    doc.setDrawColor(28, 25, 21);
    doc.line(x, top, x + Math.min(150, gap - 16), top);
    doc.setFont('times', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(28, 25, 21);
    doc.text(person.name || ' ', x, top + 14);
    doc.setFont('times', 'italic');
    doc.setFontSize(9);
    doc.text(person.role || 'Signatory', x, top + 26);
  });
}

function tableEnd(doc: jsPDF, fallback: number): number {
  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  return finalY ?? fallback;
}

function summaryTable(doc: jsPDF, bundle: ExportBundle, theme: Theme, startY: number) {
  const columns = gradeColumns(bundle);
  const sections = new Map<string, number>();
  for (const column of columns) sections.set(column.section, (sections.get(column.section) ?? 0) + 1);
  const top: { content: string; colSpan?: number; rowSpan?: number }[] = [
    { content: 'No', rowSpan: 2 },
    { content: 'Full name', rowSpan: 2 },
    { content: 'Student number', rowSpan: 2 },
  ];
  for (const [section, count] of sections) top.push({ content: section, colSpan: count });
  autoTable(doc, {
    startY,
    head: [top, columns.map((column) => column.weight ? `${column.header}\n${column.weight}` : column.header)],
    body: sheetRoster(activeStudents(bundle)).map((student, index) => {
      if (!student) return [String(index + 1), '', '', ...columns.map(() => '')];
      const result = resultFor(bundle, student.id);
      return [String(index + 1), studentLabel(student), student.student_number, ...columns.map((column) => formatCell(column.value(result)))];
    }),
    styles: { font: 'times', fontSize: 7, textColor: rgb(theme.ink), cellPadding: 3, lineColor: rgb('B7A99A'), lineWidth: 0.2 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 1: { halign: 'left' } },
    margin: { left: 24, right: 24 },
  });
}

function groupTable(doc: jsPDF, bundle: ExportBundle, group: GradeNode, theme: Theme, startY: number) {
  const items = components(bundle.nodes, group.id);
  const head = ['No', 'Full name', ...items.flatMap((item) => [`${item.title} raw`, `${item.title} eq.`]), 'Group grade', 'Share'];
  autoTable(doc, {
    startY,
    head: [head],
    body: sheetRoster(activeStudents(bundle)).map((student, index) => {
      if (!student) return [String(index + 1), '', ...items.flatMap(() => ['', '']), '', ''];
      const categoryScore = resultFor(bundle, student.id)?.categories.find((item) => item.nodeId === group.id);
      return [
        String(index + 1),
        studentLabel(student),
        ...items.flatMap((item) => {
          const score = categoryScore?.components.find((component) => component.nodeId === item.id);
          return [formatCell(score?.raw), formatCell(score?.transmuted)];
        }),
        formatCell(categoryScore?.transmuted),
        formatCell(shareOf(categoryScore?.transmuted, group.weight_percentage)),
      ];
    }),
    styles: { font: 'times', fontSize: 7, textColor: rgb(theme.ink), lineColor: rgb('B7A99A'), lineWidth: 0.2 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 1: { halign: 'left' } },
    margin: { left: 24, right: 24 },
  });
}

function attendanceTable(doc: jsPDF, bundle: ExportBundle, theme: Theme, startY: number) {
  const sessions = [...bundle.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
  const chunk = 10;
  for (let offset = 0; offset < Math.max(sessions.length, 1); offset += chunk) {
    const slice = sessions.slice(offset, offset + chunk);
    if (offset > 0) doc.addPage();
    const y = offset === 0 ? startY : drawLetterhead(doc, bundle, theme, { left: '', right: '' }, 'ATTENDANCE RECORD');
    autoTable(doc, {
      startY: y,
      head: [['No', 'Full name', ...slice.map((session) => sessionHeading(session).replace('\n', ' ')), 'P', 'L', 'A', 'E', 'Hours']],
      body: sheetRoster(activeStudents(bundle)).map((student, index) => {
        if (!student) return [String(index + 1), '', ...slice.map(() => ''), '', '', '', '', ''];
        const summary = attendanceCounts(bundle, student.id, sessions);
        const marks = slice.map((session) => bundle.attendance.find((item) => item.session_id === session.id && item.student_id === student.id)?.status ?? '');
        return [String(index + 1), studentLabel(student), ...marks, summary.counts.P, summary.counts.L, summary.counts.A, summary.counts.E, summary.hours];
      }),
      styles: { font: 'times', fontSize: 7, halign: 'center', textColor: rgb(theme.ink), lineColor: rgb('B7A99A'), lineWidth: 0.2 },
      columnStyles: { 1: { halign: 'left' } },
      headStyles: { fillColor: rgb(theme.header), textColor: 255 },
      margin: { left: 24, right: 24 },
    });
  }
}

function consolidatedTable(doc: jsPDF, bundles: ExportBundle[], theme: Theme, startY: number) {
  const students = new Map<string, RosterEntry>();
  for (const bundle of bundles) for (const student of activeStudents(bundle)) students.set(student.id, student);
  autoTable(doc, {
    startY,
    head: [['No', 'Full name', ...bundles.map((bundle) => bundle.termName), 'Year', 'Equivalence', 'Remarks']],
    body: sheetRoster([...students.values()].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)))).map((student, index) => {
      if (!student) return [String(index + 1), '', ...bundles.map(() => ''), '', '', ''];
      const grades = bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null);
      const numeric = combine(bundles.map((bundle, gradeIndex) => ({ weight: bundle.termWeight, numeric: grades[gradeIndex] })));
      const representation = describeGrade(numeric, bundles[0].scaleRanges);
      return [String(index + 1), studentLabel(student), ...grades.map((grade) => formatCell(grade)), formatCell(numeric), representation.display, representation.remark];
    }),
    styles: { font: 'times', fontSize: 8, textColor: rgb(theme.ink), lineColor: rgb('B7A99A'), lineWidth: 0.2 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255 },
    margin: { left: 24, right: 24 },
  });
}

function formatCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : round2(value).toFixed(2);
  return value;
}
