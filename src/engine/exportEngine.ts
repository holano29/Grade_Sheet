import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { attendanceBucket, categoriesInPeriod, classStats, describeGrade, isExcusedMark, tallyAttendance, type ComponentScore, type StudentResult } from './gradeCalculator';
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

interface ThemeColors {
  name: string;
  header: string;
  accent: string;
  band: string;
  ink: string;
  pass: string;
  fail: string;
  high: string;
  highFill: string;
  good: string;
  goodFill: string;
  mid: string;
  midFill: string;
  watch: string;
  watchFill: string;
  low: string;
  lowFill: string;
  excused: string;
  excusedFill: string;
}

const gradeBands = {
  high: '166534', highFill: 'DCFCE7',
  good: '1F6B4A', goodFill: 'E7F6EE',
  mid: '1D4E89', midFill: 'E3EEF8',
  watch: '92400E', watchFill: 'FEF3C7',
  low: '9F1239', lowFill: 'FDE8EE',
  excused: '57534E', excusedFill: 'F3F0EA',
};

export const EXPORT_THEMES = {
  institutionalBlue: { name: 'Institutional Blue', header: '1B4F72', accent: '2471A3', band: 'D6E6F2', ink: '1C2833', pass: '1F6B4A', fail: '9F1239', ...gradeBands },
  emeraldGreen: { name: 'Emerald Green', header: '0E6655', accent: '148F77', band: 'D8F3E8', ink: '145A32', pass: '0E6655', fail: '9F1239', ...gradeBands, mid: '0E6655', midFill: 'E5F6F2' },
  classicCrimson: { name: 'Classic Crimson', header: '7B241C', accent: 'A93226', band: 'F8DDD9', ink: '4A1C16', pass: '1F6B4A', fail: '7B241C', ...gradeBands },
  harbor: { name: 'Harbor', header: '1E3A4C', accent: '3D6F8A', band: 'D5E4EE', ink: '1C2830', pass: '1F6B4A', fail: '9F1239', ...gradeBands, mid: '1E3A4C', midFill: 'E4EEF4' },
  grove: { name: 'Grove', header: '1F4D3A', accent: '3E8F6A', band: 'DCEFE6', ink: '143028', pass: '1F6B4A', fail: '9F1239', ...gradeBands, mid: '1F4D3A', midFill: 'E5F4EC' },
  dusk: { name: 'Dusk', header: '3B2F5C', accent: '6D5A92', band: 'E6E0F2', ink: '2A2142', pass: '1F6B4A', fail: '9F1239', ...gradeBands, mid: '3B2F5C', midFill: 'EDE8F6' },
  sunrise: { name: 'Sunrise', header: '8A4B08', accent: 'C47B17', band: 'FDECC8', ink: '4A2E0A', pass: '1F6B4A', fail: '9F1239', ...gradeBands, mid: '8A4B08', midFill: 'FEF4E4' },
  slate: { name: 'Slate', header: '334155', accent: '64748B', band: 'E2E8F0', ink: '1E293B', pass: '1F6B4A', fail: '9F1239', ...gradeBands, mid: '334155', midFill: 'EEF2F6' },
  monochrome: {
    name: 'Monochrome Print', header: '1C1C1C', accent: '4A4A4A', band: 'F0F0F0', ink: '111111', pass: '111111', fail: '111111',
    high: '111111', highFill: 'D0D0D0', good: '111111', goodFill: 'DEDEDE', mid: '111111', midFill: 'EAEAEA',
    watch: '111111', watchFill: 'E4E4E4', low: '111111', lowFill: 'C4C4C4', excused: '555555', excusedFill: 'F2F2F2',
  },
} satisfies Record<string, ThemeColors>;

export type ThemeName = keyof typeof EXPORT_THEMES;
type Theme = ThemeColors;

export const PAPER_CHOICES = {
  a4: { name: 'A4', excel: 9, widthMm: 210, heightMm: 297 },
  letter: { name: 'Letter', excel: 1, widthMm: 215.9, heightMm: 279.4 },
  legal: { name: 'Legal', excel: 5, widthMm: 215.9, heightMm: 355.6 },
  tabloid: { name: 'Tabloid', excel: 3, widthMm: 279.4, heightMm: 431.8 },
  a3: { name: 'A3', excel: 8, widthMm: 297, heightMm: 420 },
  custom: { name: 'Custom', excel: 9, widthMm: 297, heightMm: 210 },
} as const;

export type PaperChoice = keyof typeof PAPER_CHOICES;

export interface ExportPaper {
  choice: PaperChoice;
  orientation: 'landscape' | 'portrait';
  widthMm?: number;
  heightMm?: number;
}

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
  notes?: { studentId: string; body: string }[];
}

export type ExportReport = 'sheet' | 'scores' | 'summary' | 'missing' | 'progress' | 'roster';

export interface ExportLogos {
  left: string;
  right: string;
}

export interface ExportRequest {
  bundles: ExportBundle[];
  format: 'xlsx' | 'pdf' | 'csv';
  theme: ThemeName;
  scope: 'term' | 'year';
  report?: ExportReport;
  includeNotes?: boolean;
  paper?: ExportPaper;
  logos?: ExportLogos;
}

const PDF_FONT = 'helvetica';
const SHEET_FONT = 'Calibri';
const COMPACT_COMPONENTS = 3;

interface ActivePaper {
  orientation: 'landscape' | 'portrait';
  widthPt: number;
  heightPt: number;
  excel: number;
  widthMm: number;
  heightMm: number;
}

function resolvePaper(paper?: ExportPaper): ActivePaper {
  const choice = paper?.choice && PAPER_CHOICES[paper.choice] ? paper.choice : 'a4';
  const preset = PAPER_CHOICES[choice];
  const orientation = paper?.orientation === 'portrait' ? 'portrait' : 'landscape';
  let widthMm = choice === 'custom' ? Number(paper?.widthMm) : preset.widthMm;
  let heightMm = choice === 'custom' ? Number(paper?.heightMm) : preset.heightMm;
  if (!Number.isFinite(widthMm)) widthMm = preset.widthMm;
  if (!Number.isFinite(heightMm)) heightMm = preset.heightMm;
  widthMm = Math.min(900, Math.max(100, widthMm));
  heightMm = Math.min(900, Math.max(100, heightMm));
  const excel = choice === 'custom' ? nearestExcelPaper(widthMm, heightMm) : preset.excel;
  if (orientation === 'landscape' && widthMm < heightMm) [widthMm, heightMm] = [heightMm, widthMm];
  if (orientation === 'portrait' && widthMm > heightMm) [widthMm, heightMm] = [heightMm, widthMm];
  const mmToPt = (mm: number) => (mm / 25.4) * 72;
  return { orientation, widthPt: mmToPt(widthMm), heightPt: mmToPt(heightMm), excel, widthMm, heightMm };
}

function nearestExcelPaper(widthMm: number, heightMm: number): number {
  const width = Math.min(widthMm, heightMm);
  const height = Math.max(widthMm, heightMm);
  const papers = [
    { code: 9, width: 210, height: 297 },
    { code: 1, width: 215.9, height: 279.4 },
    { code: 5, width: 215.9, height: 355.6 },
    { code: 8, width: 297, height: 420 },
    { code: 3, width: 279.4, height: 431.8 },
  ];
  return papers.reduce((best, paper) => {
    const distance = Math.hypot(paper.width - width, paper.height - height);
    return distance < best.distance ? { code: paper.code, distance } : best;
  }, { code: 9, distance: Infinity }).code;
}

let activePaper: ActivePaper = resolvePaper();

function openPdf(): jsPDF {
  const landscape = activePaper.widthPt >= activePaper.heightPt;
  return new jsPDF({
    unit: 'pt',
    format: [activePaper.widthPt, activePaper.heightPt],
    orientation: landscape ? 'landscape' : 'portrait',
  });
}

function applyPage(sheet: ExcelJS.Worksheet, columns: number, rows: number, singlePage = false) {
  const crowded = singlePage || rows > 28 || columns > 12;
  sheet.pageSetup.orientation = activePaper.orientation;
  sheet.pageSetup.paperSize = activePaper.excel as ExcelJS.PaperSize;
  sheet.pageSetup.fitToPage = crowded;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 1;
  sheet.pageSetup.horizontalCentered = true;
  if (crowded) delete sheet.pageSetup.scale;
  else sheet.pageSetup.scale = 100;
  sheet.pageSetup.margins = { left: 0.35, right: 0.35, top: 0.3, bottom: 0.35, header: 0.12, footer: 0.16 };
}

interface GradeColumn {
  section: string;
  header: string;
  weight: string;
  width: number;
  kind: 'grade' | 'label' | 'remark' | 'plain';
  tone: 'course' | 'period' | 'group';
  toneIndex: number;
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

function sheetRoster(students: RosterEntry[]): (RosterEntry | null)[] {
  return [...students];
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

interface Swatch {
  fill: string;
  ink: string;
}

const PERIOD_SWATCHES: Swatch[] = [
  { fill: '1B4F72', ink: 'FFFFFF' },
  { fill: '0E6655', ink: 'FFFFFF' },
  { fill: '6C3483', ink: 'FFFFFF' },
  { fill: '9A3412', ink: 'FFFFFF' },
  { fill: '1A5276', ink: 'FFFFFF' },
];

const GROUP_SWATCHES: Swatch[] = [
  { fill: 'D4E6F1', ink: '1B4F72' },
  { fill: 'D5F5E3', ink: '0E6655' },
  { fill: 'E8DAEF', ink: '6C3483' },
  { fill: 'FDEBD0', ink: '9A3412' },
  { fill: 'D6EAF8', ink: '1A5276' },
  { fill: 'FADBD8', ink: '7B241C' },
  { fill: 'D1F2EB', ink: '0B5345' },
  { fill: 'F5CBA7', ink: '6E2C00' },
];

function periodSwatch(index: number, theme: Theme): Swatch {
  if (theme.name === 'Monochrome Print') return { fill: index % 2 === 0 ? '2C2C2C' : '4A4A4A', ink: 'FFFFFF' };
  return PERIOD_SWATCHES[index % PERIOD_SWATCHES.length];
}

function groupSwatch(index: number, theme: Theme): Swatch {
  if (theme.name === 'Monochrome Print') {
    const fills = ['F2F2F2', 'E0E0E0', 'D4D4D4', 'E8E8E8'];
    return { fill: fills[index % fills.length], ink: '111111' };
  }
  return GROUP_SWATCHES[index % GROUP_SWATCHES.length];
}

function periodWash(index: number, theme: Theme): string {
  if (theme.name === 'Monochrome Print') return index % 2 === 0 ? 'F7F7F7' : 'EEEEEE';
  const washes = ['EAF2F8', 'E8F8F5', 'F5EEF8', 'FEF5E7', 'EBF5FB'];
  return washes[index % washes.length];
}

function programSection(bundle: ExportBundle): string {
  return bundle.programName ? `${bundle.programName} ${bundle.section}`.trim() : bundle.section;
}

function coverFields(bundle: ExportBundle, includeYear: boolean): { label: string; value: string }[] {
  const fields = [
    includeYear ? { label: 'Academic year', value: bundle.yearName } : null,
    { label: 'Semester', value: bundle.termName },
    { label: 'Program, year and section', value: programSection(bundle) },
    { label: 'Course', value: `${bundle.subjectCode} ${bundle.subjectTitle}`.trim() },
    { label: 'Instructor', value: bundle.teacherName },
    { label: 'Schedule', value: bundle.schedule },
  ];
  return fields.filter((field): field is { label: string; value: string } => Boolean(field?.value));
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
      kind: 'grade',
      tone: 'course',
      toneIndex: 0,
      value: (result) => result?.numeric ?? null,
    },
    {
      section: 'COURSE GRADE COMPUTATION',
      header: 'Equivalence',
      weight: '',
      width: 14,
      kind: 'label',
      tone: 'course',
      toneIndex: 0,
      value: (result) => result?.representation.display ?? '',
    },
    {
      section: 'COURSE GRADE COMPUTATION',
      header: 'Remarks',
      weight: '',
      width: 24,
      kind: 'remark',
      tone: 'course',
      toneIndex: 0,
      value: (result) => result?.representation.remark || (result?.numeric == null ? 'Incomplete' : ''),
    },
  ];
  let periodIndex = 0;
  let groupIndex = 0;
  for (const period of orderedPeriods(bundle)) {
    const section = `${period.name.toUpperCase()} GRADE COMPUTATION`;
    columns.push({
      section,
      header: 'Period grade',
      weight: `${period.weight_percentage}%`,
      width: 14,
      kind: 'grade',
      tone: 'period',
      toneIndex: periodIndex,
      value: (result) => result?.periods.find((item) => item.periodId === period.id)?.numeric ?? null,
    });
    columns.push({
      section,
      header: 'Remarks',
      weight: '',
      width: 16,
      kind: 'remark',
      tone: 'period',
      toneIndex: periodIndex,
      value: (result) => describeGrade(result?.periods.find((item) => item.periodId === period.id)?.numeric ?? null, bundle.scaleRanges).remark,
    });
    for (const group of groupsInPeriod(bundle, period.id)) {
      columns.push({
        section,
        header: group.title,
        weight: `${group.weight_percentage}%`,
        width: Math.min(22, Math.max(14, group.title.length + 2)),
        kind: 'grade',
        tone: 'group',
        toneIndex: groupIndex,
        value: (result) => shareOf(result?.categories.find((item) => item.nodeId === group.id)?.transmuted, group.weight_percentage),
      });
      groupIndex += 1;
    }
    periodIndex += 1;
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
  activePaper = resolvePaper(request.paper);
  const logos = request.logos ?? { left: '', right: '' };
  const report = request.report ?? 'sheet';
  const base = `${slug(first.subjectCode)}-${slug(first.section)}`;
  if (report === 'sheet') {
    if (request.format === 'csv') throw new Error('The lecture grade sheet is exported as Excel or PDF.');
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
  if (request.format === 'pdf' && report === 'scores') throw new Error('The score spreadsheet is exported as CSV or Excel.');
  const stamp = fileStamp();
  const suffix = reportSuffix(report);
  if (request.format === 'csv') {
    const text = buildReportCsv(bundles, report, Boolean(request.includeNotes));
    return { filename: `${base}-${suffix}-${stamp}.csv`, bytes: new TextEncoder().encode(`\uFEFF${text}`), mime: 'text/csv' };
  }
  if (request.format === 'pdf') {
    const bytes = buildReportPdf(bundles, request.theme, logos, report, Boolean(request.includeNotes), stamp);
    return { filename: `${base}-${suffix}-${stamp}.pdf`, bytes, mime: 'application/pdf' };
  }
  const bytes = await buildReportWorkbook(bundles, request.theme, logos, report, Boolean(request.includeNotes), stamp);
  return {
    filename: `${base}-${suffix}-${stamp}.xlsx`,
    bytes,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

function fileStamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function reportSuffix(report: ExportReport): string {
  if (report === 'scores') return 'scores';
  if (report === 'summary') return 'class-summary';
  if (report === 'missing') return 'missing-work';
  if (report === 'progress') return 'progress';
  return 'roster';
}

async function buildWorkbook(bundles: ExportBundle[], themeName: ThemeName, yearScope: boolean, logos: ExportLogos): Promise<Uint8Array> {
  const theme = EXPORT_THEMES[themeName];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grade Sheet';
  const used = new Set<string>();
  const multiple = yearScope && bundles.length > 1;
  if (bundles.length) addTitleSheet(workbook, bundles, theme, logos, takeSheetName(used, 'TITLE PAGE'));
  for (const bundle of bundles) {
    const prefix = multiple ? `${bundle.termName} ` : '';
    addGradeSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}GRADE COMPUTATION`));
    for (const [periodIndex, period] of orderedPeriods(bundle).entries()) {
      const groups = groupsInPeriod(bundle, period.id);
      const compact = groups.filter((group) => components(bundle.nodes, group.id).length <= COMPACT_COMPONENTS);
      const wide = groups.filter((group) => components(bundle.nodes, group.id).length > COMPACT_COMPONENTS);
      if (compact.length) {
        addPackedGroupSheet(workbook, bundle, period, compact, theme, takeSheetName(used, `${prefix}${period.name} groups`), periodIndex);
      }
      wide.forEach((group, index) => {
        addGroupSheet(workbook, bundle, period, group, theme, takeSheetName(used, `${prefix}${period.name} ${group.title}`), periodIndex, compact.length + index);
      });
    }
    if (bundle.sessions.length) addAttendanceSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}ATTENDANCE`));
  }
  if (yearScope) addConsolidatedSheet(workbook, bundles, theme, takeSheetName(used, 'YEAR CONSOLIDATED'));
  const buffer = await workbook.xlsx.writeBuffer();
  return bytesFrom(buffer as ArrayBuffer | Uint8Array);
}

function gradeTone(value: number, theme: Theme): { color: string; fill: string } {
  if (value >= 90) return { color: theme.high, fill: theme.highFill };
  if (value >= 85) return { color: theme.good, fill: theme.goodFill };
  if (value >= 80) return { color: theme.mid, fill: theme.midFill };
  if (value >= 75) return { color: theme.watch, fill: theme.watchFill };
  return { color: theme.low, fill: theme.lowFill };
}

function paintExcelGrade(cell: ExcelJS.Cell, value: number, theme: Theme) {
  const tone = gradeTone(value, theme);
  cell.font = { name: SHEET_FONT, size: cell.font?.size ?? 11, bold: true, color: { argb: hex(tone.color) } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(tone.fill) } };
}

function paintExcelExcuse(cell: ExcelJS.Cell, theme: Theme) {
  cell.font = { name: SHEET_FONT, size: cell.font?.size ?? 11, italic: true, color: { argb: hex(theme.excused) } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(theme.excusedFill) } };
}

function styleCell(
  cell: ExcelJS.Cell,
  options: { bold?: boolean; size?: number; color?: string; fill?: string; align?: 'left' | 'center'; wrap?: boolean },
) {
  cell.font = { name: SHEET_FONT, size: options.size ?? 11, bold: options.bold ?? false, color: { argb: hex(options.color ?? '1C1915') } };
  cell.alignment = { vertical: 'middle', horizontal: options.align ?? 'left', wrapText: options.wrap ?? false };
  if (options.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(options.fill) } };
  cell.border = grid;
}

function lockName(cell: ExcelJS.Cell) {
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false, shrinkToFit: true };
}

function nameWidth(labels: string[]): number {
  const longest = labels.reduce((max, label) => Math.max(max, label.length), 12);
  return Math.max(24, longest + 3);
}

const pdfNameColumn = { halign: 'left' as const, cellWidth: 'wrap' as const };

function writePageTitle(sheet: ExcelJS.Worksheet, theme: Theme, title: string, width: number, titleSwatch?: Swatch): number {
  const span = Math.max(width, 1);
  sheet.mergeCells(1, 1, 1, span);
  const swatch = titleSwatch ?? { fill: theme.accent, ink: 'FFFFFF' };
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = title;
  styleCell(titleCell, { bold: true, size: 12, color: swatch.ink, fill: swatch.fill, align: 'center' });
  sheet.getRow(1).height = 18;
  return 2;
}

function writeCoverField(sheet: ExcelJS.Worksheet, row: number, span: number, theme: Theme, label: string, value: string): number {
  const labelCell = sheet.getCell(row, 1);
  labelCell.value = label;
  styleCell(labelCell, { bold: true, size: 11, color: theme.ink, fill: theme.band });
  sheet.mergeCells(row, 2, row, span);
  const valueCell = sheet.getCell(row, 2);
  valueCell.value = value;
  styleCell(valueCell, { size: 12 });
  sheet.getRow(row).height = 20;
  return row + 1;
}

function addTitleSheet(workbook: ExcelJS.Workbook, bundles: ExportBundle[], theme: Theme, logos: ExportLogos, name: string) {
  const first = bundles[0];
  if (!first) return;
  const span = 6;
  const sheet = workbook.addWorksheet(name);
  const hasLogo = Boolean(imagePart(logos.left) || imagePart(logos.right));
  sheet.getRow(1).height = hasLogo ? 40 : 24;
  sheet.mergeCells(1, 1, 1, span);
  const school = sheet.getCell(1, 1);
  school.value = first.schoolName || 'Grade Sheet';
  styleCell(school, { bold: true, size: 18, color: 'FFFFFF', fill: theme.header, align: 'center' });
  placeLogos(sheet, logos, span, 32);
  setWidths(sheet, [28, 22, 24, 18, 24, 24]);
  let row = 3;
  const sharedYear = bundles.length > 1 && bundles.every((bundle) => bundle.yearName === first.yearName && bundle.schoolName === first.schoolName);
  if (sharedYear) row = writeCoverField(sheet, row, span, theme, 'Academic year', first.yearName) + 1;
  bundles.forEach((bundle, index) => {
    if (bundles.length > 1) {
      sheet.mergeCells(row, 1, row, span);
      const heading = sheet.getCell(row, 1);
      heading.value = `${bundle.subjectCode} ${bundle.section}`.trim();
      styleCell(heading, { bold: true, size: 12, color: 'FFFFFF', fill: theme.accent, align: 'center' });
      sheet.getRow(row).height = 18;
      row += 1;
    }
    for (const field of coverFields(bundle, !sharedYear)) row = writeCoverField(sheet, row, span, theme, field.label, field.value);
    row += 2;
    row = writeSignatories(sheet, bundle, row, span);
    if (index < bundles.length - 1) row += 1;
  });
  applyPage(sheet, span, row, true);
}

function placeLogos(sheet: ExcelJS.Worksheet, logos: ExportLogos, width: number, size = 22) {
  const workbook = sheet.workbook;
  const left = imagePart(logos.left);
  const right = imagePart(logos.right);
  if (left) {
    const id = workbook.addImage({ base64: left.base64, extension: left.extension });
    sheet.addImage(id, { tl: { col: 0.12, row: 0.08 }, ext: { width: size, height: size }, editAs: 'oneCell' });
  }
  if (right) {
    const id = workbook.addImage({ base64: right.base64, extension: right.extension });
    sheet.addImage(id, { tl: { col: Math.max(width - 1.05, 1), row: 0.08 }, ext: { width: size, height: size }, editAs: 'oneCell' });
  }
}

function writeSignatories(sheet: ExcelJS.Worksheet, bundle: ExportBundle, startRow: number, span: number): number {
  const people = printedSignatories(bundle);
  const perRow = Math.min(people.length, Math.max(1, Math.floor(span / 2)));
  let row = startRow;
  for (let offset = 0; offset < people.length; offset += perRow) {
    const group = people.slice(offset, offset + perRow);
    const width = Math.floor(span / group.length);
    const pad = Math.floor((span - width * group.length) / 2);
    group.forEach((person, index) => {
      const start = 1 + pad + index * width;
      const end = start + width - 1;
      const line = sheet.getRow(row);
      line.height = 12;
      for (let column = start; column <= end; column += 1) {
        line.getCell(column).border = { bottom: { style: 'medium', color: { argb: 'FF1C1915' } } };
      }
      sheet.mergeCells(row + 1, start, row + 1, end);
      const name = sheet.getCell(row + 1, start);
      name.value = person.name || ' ';
      styleCell(name, { bold: true, align: 'center' });
      name.border = {};
      sheet.mergeCells(row + 2, start, row + 2, end);
      const role = sheet.getCell(row + 2, start);
      role.value = person.role || 'Signatory';
      styleCell(role, { size: 10, align: 'center', color: '5C564C' });
      role.border = {};
    });
    row += 3;
  }
  return row;
}

function setWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

function addGradeSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string) {
  const students = activeStudents(bundle);
  const columns = gradeColumns(bundle);
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...columns.map((column) => column.header)];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  const width = headers.length;
  let rowNumber = writePageTitle(sheet, theme, 'GRADE COMPUTATION', width);

  const sectionRow = sheet.getRow(rowNumber);
  sectionRow.getCell(1).value = '';
  sectionRow.getCell(2).value = '';
  sectionRow.getCell(3).value = '';
  let cursor = 4;
  const sections = new Map<string, number>();
  for (const column of columns) sections.set(column.section, (sections.get(column.section) ?? 0) + 1);
  for (const [section, count] of sections) {
    sheet.mergeCells(rowNumber, cursor, rowNumber, cursor + count - 1);
    const sample = columns.find((column) => column.section === section);
    const swatch = sample && sample.tone !== 'course' ? periodSwatch(sample.toneIndex, theme) : { fill: theme.header, ink: 'FFFFFF' };
    const cell = sectionRow.getCell(cursor);
    cell.value = section;
    styleCell(cell, { bold: true, size: 9, color: swatch.ink, fill: swatch.fill, align: 'center' });
    for (let offset = 1; offset < count; offset += 1) styleCell(sectionRow.getCell(cursor + offset), { fill: swatch.fill, color: swatch.ink });
    cursor += count;
  }
  for (let column = 1; column <= 3; column += 1) {
    sectionRow.getCell(column).value = '';
    styleCell(sectionRow.getCell(column), { fill: theme.header });
  }
  sectionRow.height = 16;
  rowNumber += 1;

  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    const column = columns[index - 3];
    const swatch = !column
      ? { fill: theme.band, ink: theme.ink }
      : column.tone === 'group'
        ? groupSwatch(column.toneIndex, theme)
        : column.tone === 'period'
          ? periodSwatch(column.toneIndex, theme)
          : { fill: theme.band, ink: theme.ink };
    styleCell(cell, { bold: true, size: 8, color: swatch.ink, fill: swatch.fill, align: 'center', wrap: true });
  });
  headerRow.height = 20;
  rowNumber += 1;

  const weightRow = sheet.getRow(rowNumber);
  ['', '', ''].forEach((value, index) => {
    weightRow.getCell(index + 1).value = value;
    styleCell(weightRow.getCell(index + 1), { size: 8, align: 'center', fill: theme.band });
  });
  columns.forEach((column, index) => {
    const cell = weightRow.getCell(index + 4);
    cell.value = column.weight;
    const swatch = column.tone === 'group'
      ? groupSwatch(column.toneIndex, theme)
      : column.tone === 'period'
        ? periodSwatch(column.toneIndex, theme)
        : { fill: 'FFF7EE', ink: theme.ink };
    styleCell(cell, { bold: true, size: 8, color: swatch.ink, align: 'center', fill: swatch.fill });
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
      if (cellIndex === 1) lockName(cell);
      if (column?.tone === 'group') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(groupSwatch(column.toneIndex, theme).fill) } };
      else if (column?.tone === 'period') cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex(periodWash(column.toneIndex, theme)) } };
      if (column?.kind === 'grade' && typeof value === 'number') paintExcelGrade(cell, value, theme);
      else if (column?.kind === 'label' && result?.numeric != null) paintExcelGrade(cell, result.numeric, theme);
      else if (column?.kind === 'remark') {
        const previous = columns[cellIndex - 4];
        const source = previous?.kind === 'grade' ? previous.value(result) : result?.numeric;
        const passing = typeof source === 'number' ? describeGrade(source, bundle.scaleRanges).passing : null;
        if (passing === false) cell.font = { name: SHEET_FONT, size: 11, bold: true, color: { argb: hex(theme.fail) } };
        else if (passing) cell.font = { name: SHEET_FONT, size: 11, color: { argb: hex(theme.pass) } };
      }
      if (typeof value === 'number') cell.numFmt = Number.isInteger(value) ? '0' : '0.00';
    });
    rowNumber += 1;
  });

  setWidths(sheet, [6, nameWidth(students.map((student) => studentLabel(student))), 18, ...columns.map((column) => column.width)]);
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
  sheet.pageSetup.printTitlesRow = `${freezeAt - 3}:${freezeAt - 1}`;
  applyPage(sheet, width, students.length + 6, true);
}

function groupHeaders(bundle: ExportBundle, group: GradeNode): string[] {
  const items = components(bundle.nodes, group.id);
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER'];
  items.forEach((item) => {
    headers.push(`${item.title} raw`, `${item.title} eq.`);
  });
  headers.push('Group grade', 'Share of period');
  return headers;
}

function writeGroupBlock(sheet: ExcelJS.Worksheet, bundle: ExportBundle, group: GradeNode, theme: Theme, rowNumber: number, swatch: Swatch): number {
  const items = components(bundle.nodes, group.id);
  const headers = groupHeaders(bundle, group);
  const headerRow = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 8, fill: swatch.fill, color: swatch.ink, align: 'center', wrap: true });
  });
  headerRow.height = 18;
  rowNumber += 1;
  for (const [index, student] of sheetRoster(activeStudents(bundle)).entries()) {
    const categoryScore = student ? resultFor(bundle, student.id)?.categories.find((item) => item.nodeId === group.id) : undefined;
    const values: (string | number | null)[] = student
      ? [index + 1, studentLabel(student), student.student_number]
      : [index + 1, '', ''];
    for (const item of items) {
      const score = categoryScore?.components.find((component) => component.nodeId === item.id);
      const raw = student ? (score?.raw ?? (isExcusedMark(score?.mark ?? '') ? 'EX' : null)) : '';
      values.push(raw, student ? score?.transmuted ?? null : '');
    }
    values.push(student ? categoryScore?.transmuted ?? null : '', student ? shareOf(categoryScore?.transmuted, group.weight_percentage) : '');
    const row = sheet.getRow(rowNumber);
    values.forEach((value, cellIndex) => {
      const cell = row.getCell(cellIndex + 1);
      cell.value = value === null ? '' : value;
      styleCell(cell, { align: cellIndex === 1 ? 'left' : 'center' });
      if (cellIndex === 1) lockName(cell);
      const equivalent = cellIndex >= 3 && (cellIndex % 2 === 0 || cellIndex >= 3 + items.length * 2);
      if (value === 'EX') paintExcelExcuse(cell, theme);
      else if (equivalent && typeof value === 'number') paintExcelGrade(cell, value, theme);
      if (typeof value === 'number' && cellIndex > 2) cell.numFmt = '0.00';
    });
    rowNumber += 1;
  }
  return rowNumber;
}

function addGroupSheet(
  workbook: ExcelJS.Workbook,
  bundle: ExportBundle,
  period: GradingPeriod,
  group: GradeNode,
  theme: Theme,
  name: string,
  periodIndex: number,
  groupIndex: number,
) {
  const headers = groupHeaders(bundle, group);
  const sheet = workbook.addWorksheet(name);
  const periodColor = periodSwatch(periodIndex, theme);
  let rowNumber = writePageTitle(
    sheet,
    theme,
    `${period.name.toUpperCase()} · ${group.title.toUpperCase()} · ${group.weight_percentage}% OF THE PERIOD`,
    headers.length,
    periodColor,
  );
  const freezeAt = rowNumber + 1;
  rowNumber = writeGroupBlock(sheet, bundle, group, theme, rowNumber, groupSwatch(groupIndex, theme));
  setWidths(sheet, headers.map((header, index) => (index === 1 ? nameWidth(activeStudents(bundle).map((student) => studentLabel(student))) : index === 2 ? 18 : Math.min(18, Math.max(12, header.length + 1)))));
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
  applyPage(sheet, headers.length, activeStudents(bundle).length + 6, true);
}

function addPackedGroupSheet(
  workbook: ExcelJS.Workbook,
  bundle: ExportBundle,
  period: GradingPeriod,
  groups: GradeNode[],
  theme: Theme,
  name: string,
  periodIndex: number,
) {
  const widest = Math.max(...groups.map((group) => groupHeaders(bundle, group).length));
  const sheet = workbook.addWorksheet(name);
  let rowNumber = writePageTitle(sheet, theme, `${period.name.toUpperCase()} · COMPONENT GROUPS`, widest, periodSwatch(periodIndex, theme));
  groups.forEach((group, index) => {
    if (index > 0) rowNumber += 1;
    const swatch = groupSwatch(periodIndex * 8 + index, theme);
    sheet.mergeCells(rowNumber, 1, rowNumber, widest);
    const banner = sheet.getCell(rowNumber, 1);
    banner.value = `${group.title} · ${group.weight_percentage}% of the period`;
    styleCell(banner, { bold: true, size: 10, color: swatch.ink, fill: swatch.fill, align: 'left' });
    for (let column = 2; column <= widest; column += 1) styleCell(sheet.getCell(rowNumber, column), { fill: swatch.fill });
    sheet.getRow(rowNumber).height = 16;
    rowNumber += 1;
    rowNumber = writeGroupBlock(sheet, bundle, group, theme, rowNumber, swatch);
  });
  setWidths(sheet, Array.from({ length: widest }, (_, index) => (index === 1 ? nameWidth(activeStudents(bundle).map((student) => studentLabel(student))) : index === 2 ? 18 : 14)));
  applyPage(sheet, widest, activeStudents(bundle).length * groups.length + 8, true);
}

function sessionHeading(session: ClassSession): string {
  const when = session.start_time && session.end_time ? `${session.start_time}–${session.end_time}` : '';
  const detail = [when, session.hours ? `${session.hours}h` : '', session.room, session.cancellation_reason_id ? 'No class' : ''].filter(Boolean).join(' ');
  return detail ? `${session.session_date}\n${detail}` : session.session_date;
}

function attendanceCounts(bundle: ExportBundle, studentId: string, sessions: ClassSession[]) {
  const counts = { P: 0, L: 0, A: 0, E: 0 };
  for (const session of sessions) {
    if (session.cancellation_reason_id) continue;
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

function addAttendanceSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string) {
  const sessions = [...bundle.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || a.session_type.localeCompare(b.session_type));
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...sessions.map(sessionHeading), 'Present', 'Late', 'Absent', 'Excused', 'Hours'];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  let rowNumber = writePageTitle(sheet, theme, 'ATTENDANCE RECORD', headers.length);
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
      if (cellIndex === 1) lockName(cell);
    });
    rowNumber += 1;
  });
  setWidths(sheet, headers.map((_, index) => (index === 1 ? nameWidth(activeStudents(bundle).map((student) => studentLabel(student))) : index === 2 ? 18 : index < 3 ? 6 : 12)));
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1, xSplit: 3 }];
  applyPage(sheet, headers.length, activeStudents(bundle).length + 6, true);
}

function addConsolidatedSheet(workbook: ExcelJS.Workbook, bundles: ExportBundle[], theme: Theme, name: string) {
  const first = bundles[0];
  const headers = ['No', 'FULL NAME', 'STUDENT NUMBER', ...bundles.map((bundle) => bundle.termName), 'Year grade', 'Equivalence', 'Remarks'];
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  let rowNumber = writePageTitle(sheet, theme, `${first.yearName.toUpperCase()} CONSOLIDATED`, headers.length);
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
      if (cellIndex === 1) lockName(cell);
    });
    number += 1;
    rowNumber += 1;
  }
  setWidths(sheet, headers.map((_, index) => (index === 1 ? nameWidth(listed.map((student) => studentLabel(student))) : index === 2 ? 18 : 16)));
  applyPage(sheet, headers.length, listed.length + 8);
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
  const doc = openPdf();
  const multiple = yearScope && bundles.length > 1;
  drawTitlePage(doc, bundles, theme, logos);
  bundles.forEach((bundle) => {
    doc.addPage();
    const term = multiple ? `${bundle.termName} · ` : '';
    const students = activeStudents(bundle);
    let cursor = drawPageTitle(doc, theme, `${term}COURSE GRADE COMPUTATION`);
    const summaryFont = fitFont(students.length, contentBottom(doc) - cursor, 2);
    summaryTable(doc, bundle, theme, cursor, summaryFont);
    packGroupPages(doc, bundle, theme);
    if (bundle.sessions.length) {
      doc.addPage();
      cursor = drawPageTitle(doc, theme, 'ATTENDANCE RECORD');
      attendanceTable(doc, bundle, theme, cursor);
    }
  });
  if (yearScope && bundles[0]) {
    doc.addPage();
    const students = new Set<string>();
    for (const bundle of bundles) for (const student of activeStudents(bundle)) students.add(student.id);
    const cursor = drawPageTitle(doc, theme, `${bundles[0].yearName} consolidated`);
    consolidatedTable(doc, bundles, theme, cursor, fitFont(students.size, contentBottom(doc) - cursor, 1));
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont(PDF_FONT, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...rgb(theme.ink));
    doc.text(`Grade Sheet · ${page} / ${pages}`, doc.internal.pageSize.getWidth() - 120, doc.internal.pageSize.getHeight() - 18);
  }
  return new Uint8Array(doc.output('arraybuffer'));
}

function contentBottom(doc: jsPDF): number {
  return doc.internal.pageSize.getHeight() - 62;
}

function fitFont(rowCount: number, available: number, headLines: number): number {
  const room = Math.max(available, 80);
  for (let size = 9; size >= 6.5; size -= 0.5) {
    const row = size + 4;
    if (row * headLines + 6 + rowCount * row <= room) return size;
  }
  return 6.5;
}

function tableHeight(rowCount: number, fontSize: number, headLines: number): number {
  const row = fontSize + 4;
  return row * headLines + 8 + rowCount * row;
}

function packGroupPages(doc: jsPDF, bundle: ExportBundle, theme: Theme) {
  const students = activeStudents(bundle);
  let open = false;
  let cursor = 0;
  let pagePeriod = '';
  let groupSerial = 0;
  const close = () => {
    if (!open) return;
    open = false;
  };
  orderedPeriods(bundle).forEach((period, periodIndex) => {
    for (const group of groupsInPeriod(bundle, period.id)) {
      const wide = components(bundle.nodes, group.id).length > COMPACT_COMPONENTS;
      const swatch = groupSwatch(groupSerial, theme);
      const font = fitFont(students.length, contentBottom(doc) - 48, 1);
      const height = 28 + tableHeight(students.length, font, 1);
      if (wide || !open || cursor + height > contentBottom(doc)) {
        close();
        doc.addPage();
        cursor = drawPageTitle(
          doc,
          theme,
          wide ? `${period.name} · ${group.title} · ${group.weight_percentage}% of the period` : `${period.name} · component groups`,
          periodSwatch(periodIndex, theme),
        );
        open = true;
        pagePeriod = period.id;
      }
      if (!wide && pagePeriod !== period.id) {
        const periodColor = periodSwatch(periodIndex, theme);
        doc.setFillColor(...rgb(periodColor.fill));
        doc.rect(24, cursor - 2, doc.internal.pageSize.getWidth() - 48, 12, 'F');
        doc.setFont(PDF_FONT, 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...rgb(periodColor.ink));
        doc.text(period.name, 28, cursor + 6);
        cursor += 16;
        pagePeriod = period.id;
      }
      if (!wide) {
        doc.setFillColor(...rgb(swatch.fill));
        doc.rect(24, cursor - 2, doc.internal.pageSize.getWidth() - 48, 12, 'F');
        doc.setFont(PDF_FONT, 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...rgb(swatch.ink));
        doc.text(`${group.title} · ${group.weight_percentage}% of the period`, 28, cursor + 6);
        cursor += 14;
      }
      const fitted = fitFont(students.length, contentBottom(doc) - cursor, 1);
      groupTable(doc, bundle, group, theme, cursor, fitted, swatch);
      cursor = tableEnd(doc, cursor) + 10;
      groupSerial += 1;
    }
  });
  close();
}

function drawPageTitle(doc: jsPDF, theme: Theme, title: string, titleSwatch?: Swatch): number {
  const width = doc.internal.pageSize.getWidth();
  const swatch = titleSwatch ?? { fill: theme.accent, ink: 'FFFFFF' };
  doc.setFillColor(...rgb(swatch.fill));
  doc.rect(24, 16, width - 48, 16, 'F');
  doc.setTextColor(...rgb(swatch.ink));
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(12);
  doc.text(title, width / 2, 27, { align: 'center' });
  return 40;
}

function drawCoverField(doc: jsPDF, theme: Theme, y: number, label: string, value: string): number {
  const width = doc.internal.pageSize.getWidth();
  doc.setFont(PDF_FONT, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...rgb(theme.header));
  doc.text(label.toUpperCase(), width / 2, y, { align: 'center' });
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...rgb(theme.ink));
  const lines = doc.splitTextToSize(value, width - 160);
  doc.text(lines, width / 2, y + 16, { align: 'center' });
  return y + 16 + lines.length * 16 + 8;
}

function drawTitlePage(doc: jsPDF, bundles: ExportBundle[], theme: Theme, logos: ExportLogos) {
  const first = bundles[0];
  if (!first) return;
  const width = doc.internal.pageSize.getWidth();
  const left = imagePart(logos.left);
  const right = imagePart(logos.right);
  const logo = 46;
  if (left) {
    try { doc.addImage(logos.left, left.extension === 'png' ? 'PNG' : 'JPEG', 36, 28, logo, logo); } catch { /* a bad image should not stop the export */ }
  }
  if (right) {
    try { doc.addImage(logos.right, right.extension === 'png' ? 'PNG' : 'JPEG', width - 36 - logo, 28, logo, logo); } catch { /* a bad image should not stop the export */ }
  }
  const inset = left || right ? 96 : 36;
  doc.setFillColor(...rgb(theme.header));
  doc.rect(inset, 32, width - inset * 2, 38, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(18);
  doc.text(first.schoolName || 'Grade Sheet', width / 2, 56, { align: 'center' });
  let y = 108;
  const sharedYear = bundles.length > 1 && bundles.every((bundle) => bundle.yearName === first.yearName && bundle.schoolName === first.schoolName);
  if (sharedYear) {
    y = drawCoverField(doc, theme, y, 'Academic year', first.yearName);
    y += 6;
  }
  bundles.forEach((bundle, index) => {
    if (bundles.length > 1) {
      doc.setFont(PDF_FONT, 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...rgb(theme.header));
      doc.text(`${bundle.subjectCode} ${bundle.section}`.trim(), width / 2, y, { align: 'center' });
      y += 18;
    }
    for (const field of coverFields(bundle, !sharedYear)) y = drawCoverField(doc, theme, y, field.label, field.value);
    const height = doc.internal.pageSize.getHeight();
    const signatureY = bundles.length === 1 ? Math.min(Math.max(y + 28, height - 78), height - 48) : y + 16;
    y = drawSignatories(doc, bundle, signatureY);
    if (index < bundles.length - 1) y += 8;
  });
}

function drawSignatories(doc: jsPDF, bundle: ExportBundle, y: number): number {
  const people = printedSignatories(bundle);
  const pageWidth = doc.internal.pageSize.getWidth();
  const slot = (pageWidth - 96) / people.length;
  const lineWidth = Math.min(160, slot - 20);
  people.forEach((person, index) => {
    const center = 48 + slot * index + slot / 2;
    const x = center - lineWidth / 2;
    doc.setDrawColor(28, 25, 21);
    doc.line(x, y, x + lineWidth, y);
    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(28, 25, 21);
    doc.text(person.name || ' ', center, y + 14, { align: 'center' });
    doc.setFont(PDF_FONT, 'italic');
    doc.setFontSize(9);
    doc.text(person.role || 'Signatory', center, y + 26, { align: 'center' });
  });
  return y + 36;
}

function tableEnd(doc: jsPDF, fallback: number): number {
  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY;
  return finalY ?? fallback;
}

function paintPdfGrade(section: string, styles: { textColor?: unknown; fillColor?: unknown; fontStyle?: string }, theme: Theme, numeric: number | 'EX' | null) {
  if (section !== 'body' || numeric === null) return;
  if (numeric === 'EX') {
    styles.textColor = rgb(theme.excused);
    styles.fillColor = rgb(theme.excusedFill);
    styles.fontStyle = 'italic';
    return;
  }
  const tone = gradeTone(numeric, theme);
  styles.textColor = rgb(tone.color);
  styles.fillColor = rgb(tone.fill);
  styles.fontStyle = 'bold';
}

function summaryTable(doc: jsPDF, bundle: ExportBundle, theme: Theme, startY: number, fontSize: number) {
  const columns = gradeColumns(bundle);
  const sections = new Map<string, number>();
  for (const column of columns) sections.set(column.section, (sections.get(column.section) ?? 0) + 1);
  const top: { content: string; colSpan?: number; rowSpan?: number }[] = [
    { content: 'No', rowSpan: 2 },
    { content: 'Full name', rowSpan: 2 },
    { content: 'Student number', rowSpan: 2 },
  ];
  for (const [section, count] of sections) top.push({ content: section, colSpan: count });
  const students = activeStudents(bundle);
  autoTable(doc, {
    startY,
    head: [top, columns.map((column) => column.weight ? `${column.header}\n${column.weight}` : column.header)],
    body: students.map((student, index) => {
      const result = resultFor(bundle, student.id);
      return [String(index + 1), studentLabel(student), student.student_number, ...columns.map((column) => formatCell(column.value(result)))];
    }),
    styles: { font: PDF_FONT, fontSize, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), cellPadding: fontSize > 8 ? 3 : 1.6, lineColor: rgb('B7A99A'), lineWidth: 0.2, overflow: 'linebreak', minCellWidth: 44 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 1: pdfNameColumn },
    margin: { left: 24, right: 24 },
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      if (data.section === 'head') {
        const column = columns[data.column.index - 3];
        const swatch = !column
          ? data.row.index === 0 ? { fill: theme.header, ink: 'FFFFFF' } : { fill: theme.band, ink: theme.ink }
          : data.row.index === 0
            ? column.tone === 'course' ? { fill: theme.header, ink: 'FFFFFF' } : periodSwatch(column.toneIndex, theme)
            : column.tone === 'group'
              ? groupSwatch(column.toneIndex, theme)
              : column.tone === 'period'
                ? periodSwatch(column.toneIndex, theme)
                : { fill: theme.band, ink: theme.ink };
        data.cell.styles.fillColor = rgb(swatch.fill);
        data.cell.styles.textColor = rgb(swatch.ink);
        return;
      }
      const column = columns[data.column.index - 3];
      if (data.section === 'body' && column) {
        if (column.tone === 'group') data.cell.styles.fillColor = rgb(groupSwatch(column.toneIndex, theme).fill);
        else if (column.tone === 'period') data.cell.styles.fillColor = rgb(periodWash(column.toneIndex, theme));
      }
      if (!column || (column.kind !== 'grade' && column.kind !== 'label')) return;
      const student = students[data.row.index];
      const result = student ? resultFor(bundle, student.id) : undefined;
      const source = column.kind === 'grade' ? column.value(result) : result?.numeric;
      paintPdfGrade(data.section, data.cell.styles, theme, typeof source === 'number' ? source : null);
    },
  });
}

function groupTable(doc: jsPDF, bundle: ExportBundle, group: GradeNode, theme: Theme, startY: number, fontSize: number, swatch: Swatch) {
  const items = components(bundle.nodes, group.id);
  const head = ['No', 'Full name', ...items.flatMap((item) => [`${item.title} raw`, `${item.title} eq.`]), 'Group grade', 'Share'];
  const students = activeStudents(bundle);
  autoTable(doc, {
    startY,
    head: [head],
    body: students.map((student, index) => {
      const categoryScore = resultFor(bundle, student.id)?.categories.find((item) => item.nodeId === group.id);
      return [
        String(index + 1),
        studentLabel(student),
        ...items.flatMap((item) => {
          const score = categoryScore?.components.find((component) => component.nodeId === item.id);
          const raw = score?.raw ?? (isExcusedMark(score?.mark ?? '') ? 'EX' : null);
          return [formatCell(raw), formatCell(score?.transmuted)];
        }),
        formatCell(categoryScore?.transmuted),
        formatCell(shareOf(categoryScore?.transmuted, group.weight_percentage)),
      ];
    }),
    styles: { font: PDF_FONT, fontSize, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), cellPadding: fontSize > 8 ? 2.4 : 1.5, lineColor: rgb('B7A99A'), lineWidth: 0.2, minCellWidth: 44 },
    headStyles: { fillColor: rgb(swatch.fill), textColor: rgb(swatch.ink), fontStyle: 'bold', halign: 'center' },
    columnStyles: { 1: pdfNameColumn },
    margin: { left: 24, right: 24 },
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const text = String(data.cell.raw ?? '');
      const gradeIndex = data.column.index >= 3 + items.length * 2 || (data.column.index >= 3 && data.column.index % 2 === 0);
      if (text === 'EX') paintPdfGrade(data.section, data.cell.styles, theme, 'EX');
      else if (gradeIndex && text) {
        const value = Number(text);
        if (Number.isFinite(value)) paintPdfGrade(data.section, data.cell.styles, theme, value);
      }
    },
  });
}

function attendanceTable(doc: jsPDF, bundle: ExportBundle, theme: Theme, startY: number) {
  const sessions = [...bundle.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date));
  const students = activeStudents(bundle);
  const usable = doc.internal.pageSize.getWidth() - 48;
  const chunk = Math.max(6, Math.floor((usable - 280) / 42));
  const fontSize = fitFont(students.length, contentBottom(doc) - startY, 1);
  for (let offset = 0; offset < Math.max(sessions.length, 1); offset += chunk) {
    const slice = sessions.slice(offset, offset + chunk);
    if (offset > 0) doc.addPage();
    const y = offset === 0 ? startY : drawPageTitle(doc, theme, 'ATTENDANCE RECORD');
    autoTable(doc, {
      startY: y,
      head: [['No', 'Full name', ...slice.map((session) => sessionHeading(session).replace('\n', ' ')), 'P', 'L', 'A', 'E', 'Hours']],
      body: students.map((student, index) => {
        const summary = attendanceCounts(bundle, student.id, sessions);
        const marks = slice.map((session) => bundle.attendance.find((item) => item.session_id === session.id && item.student_id === student.id)?.status ?? '');
        return [String(index + 1), studentLabel(student), ...marks, summary.counts.P, summary.counts.L, summary.counts.A, summary.counts.E, summary.hours];
      }),
      styles: { font: PDF_FONT, fontSize, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), cellPadding: 1.6, lineColor: rgb('B7A99A'), lineWidth: 0.2 },
      columnStyles: { 1: pdfNameColumn },
      headStyles: { fillColor: rgb(theme.header), textColor: 255 },
      margin: { left: 24, right: 24 },
      pageBreak: 'avoid',
      rowPageBreak: 'avoid',
    });
  }
}

function consolidatedTable(doc: jsPDF, bundles: ExportBundle[], theme: Theme, startY: number, fontSize: number) {
  const students = new Map<string, RosterEntry>();
  for (const bundle of bundles) for (const student of activeStudents(bundle)) students.set(student.id, student);
  const listed = [...students.values()].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  autoTable(doc, {
    startY,
    head: [['No', 'Full name', ...bundles.map((bundle) => bundle.termName), 'Year', 'Equivalence', 'Remarks']],
    body: listed.map((student, index) => {
      const grades = bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null);
      const numeric = combine(bundles.map((bundle, gradeIndex) => ({ weight: bundle.termWeight, numeric: grades[gradeIndex] })));
      const representation = describeGrade(numeric, bundles[0].scaleRanges);
      return [String(index + 1), studentLabel(student), ...grades.map((grade) => formatCell(grade)), formatCell(numeric), representation.display, numeric == null ? 'Incomplete' : representation.remark];
    }),
    styles: { font: PDF_FONT, fontSize, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), lineColor: rgb('B7A99A'), lineWidth: 0.2, minCellWidth: 44 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 1: pdfNameColumn },
    margin: { left: 24, right: 24 },
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index < 2) return;
      const student = listed[data.row.index];
      if (!student) return;
      const grades = bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null);
      const year = combine(bundles.map((bundle, gradeIndex) => ({ weight: bundle.termWeight, numeric: grades[gradeIndex] })));
      const source = data.column.index === 2 + bundles.length || data.column.index === 3 + bundles.length
        ? year
        : grades[data.column.index - 2];
      if (typeof source === 'number') paintPdfGrade(data.section, data.cell.styles, theme, source);
    },
  });
}

function formatCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : round2(value).toFixed(2);
  return value;
}

interface ScoreColumn {
  header: string;
  points: string;
  calculated: boolean;
  value: (result: StudentResult | undefined) => string | number;
}

function printedScore(score: ComponentScore | undefined): string | number {
  if (!score || score.raw === null) {
    if (score && isExcusedMark(score.mark)) return 'EX';
    if (score?.mark.trim()) return score.mark.trim();
    return '';
  }
  return score.raw;
}

function isMissingScore(score: ComponentScore | undefined): boolean {
  if (!score) return true;
  if (score.raw !== null) return false;
  return !score.mark.trim();
}

function scoreColumns(bundle: ExportBundle): ScoreColumn[] {
  const columns: ScoreColumn[] = [];
  const severalPeriods = orderedPeriods(bundle).length > 1;
  for (const period of orderedPeriods(bundle)) {
    for (const group of groupsInPeriod(bundle, period.id)) {
      for (const item of components(bundle.nodes, group.id)) {
        const header = severalPeriods ? `${period.name} · ${group.title} · ${item.title}` : `${group.title} · ${item.title}`;
        columns.push({
          header,
          points: String(item.max_score),
          calculated: false,
          value: (result) => printedScore(result?.categories.find((category) => category.nodeId === group.id)?.components.find((component) => component.nodeId === item.id)),
        });
      }
      columns.push({
        header: severalPeriods ? `${period.name} · ${group.title} grade` : `${group.title} grade`,
        points: '(read only)',
        calculated: true,
        value: (result) => result?.categories.find((category) => category.nodeId === group.id)?.transmuted ?? '',
      });
    }
    if (severalPeriods) {
      columns.push({
        header: `${period.name} grade`,
        points: '(read only)',
        calculated: true,
        value: (result) => result?.periods.find((item) => item.periodId === period.id)?.numeric ?? '',
      });
    }
  }
  columns.push(
    { header: 'Course grade', points: '(read only)', calculated: true, value: (result) => result?.numeric ?? '' },
    { header: 'Equivalence', points: '(read only)', calculated: true, value: (result) => result?.representation.display ?? '' },
    { header: 'Remarks', points: '(read only)', calculated: true, value: (result) => result?.representation.remark || (result?.numeric == null ? 'Incomplete' : '') },
  );
  return columns;
}

function noteFor(bundle: ExportBundle, studentId: string, includeNotes: boolean): string {
  if (!includeNotes) return '';
  return bundle.notes?.find((note) => note.studentId === studentId)?.body.trim() ?? '';
}

function csvField(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function csvLine(values: (string | number)[]): string {
  return values.map(csvField).join(',');
}

function buildReportCsv(bundles: ExportBundle[], report: ExportReport, includeNotes: boolean): string {
  if (report === 'scores') return scoresCsv(bundles);
  if (report === 'summary') return summaryCsv(bundles);
  if (report === 'missing') return missingCsv(bundles);
  if (report === 'progress') return progressCsv(bundles, includeNotes);
  return rosterCsv(bundles);
}

function scoresCsv(bundles: ExportBundle[]): string {
  const lines: string[] = [];
  const several = bundles.length > 1;
  for (const bundle of bundles) {
    const columns = scoreColumns(bundle);
    const lead = several ? [bundle.termName] : [];
    lines.push(csvLine([...lead, 'Student', 'Student ID', ...columns.map((column) => column.header)]));
    lines.push(csvLine([...lead.map(() => ''), 'Points possible', '', ...columns.map((column) => column.points)]));
    for (const student of activeStudents(bundle)) {
      const result = resultFor(bundle, student.id);
      lines.push(csvLine([...lead, studentLabel(student), student.student_number, ...columns.map((column) => column.value(result))]));
    }
  }
  return lines.join('\r\n');
}

function summaryCsv(bundles: ExportBundle[]): string {
  const lines = [csvLine(['Semester', 'Student', 'Student ID', 'Course grade', 'Equivalence', 'Remarks'])];
  for (const bundle of bundles) {
    for (const student of activeStudents(bundle)) {
      const result = resultFor(bundle, student.id);
      lines.push(csvLine([
        bundle.termName,
        studentLabel(student),
        student.student_number,
        formatCell(result?.numeric),
        result?.representation.display ?? '',
        result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? '',
      ]));
    }
  }
  return lines.join('\r\n');
}

function missingCsv(bundles: ExportBundle[]): string {
  const lines = [csvLine(['Semester', 'Student', 'Student ID', 'Grading period', 'Component group', 'Component', 'Points possible'])];
  for (const bundle of bundles) {
    for (const row of missingRows(bundle)) lines.push(csvLine([bundle.termName, ...row]));
  }
  return lines.join('\r\n');
}

function progressCsv(bundles: ExportBundle[], includeNotes: boolean): string {
  const head = ['Semester', 'Student', 'Student ID', 'Grading period', 'Component group', 'Component', 'Score', 'Equivalent', 'Group grade', 'Course grade', 'Equivalence', 'Remarks'];
  if (includeNotes) head.push('Private note');
  const lines = [csvLine(head)];
  for (const bundle of bundles) {
    for (const student of activeStudents(bundle)) {
      const result = resultFor(bundle, student.id);
      const note = noteFor(bundle, student.id, includeNotes);
      for (const row of progressRows(bundle, result)) {
        const values = [bundle.termName, studentLabel(student), student.student_number, ...row, formatCell(result?.numeric), result?.representation.display ?? '', result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? ''];
        if (includeNotes) values.push(note);
        lines.push(csvLine(values));
      }
    }
  }
  return lines.join('\r\n');
}

function rosterCsv(bundles: ExportBundle[]): string {
  const lines = [csvLine(['Semester', 'No', 'Student', 'Student ID'])];
  for (const bundle of bundles) {
    activeStudents(bundle).forEach((student, index) => {
      lines.push(csvLine([bundle.termName, index + 1, studentLabel(student), student.student_number]));
    });
  }
  return lines.join('\r\n');
}

function missingRows(bundle: ExportBundle): string[][] {
  const rows: string[][] = [];
  for (const student of activeStudents(bundle)) {
    const result = resultFor(bundle, student.id);
    for (const period of orderedPeriods(bundle)) {
      for (const group of groupsInPeriod(bundle, period.id)) {
        for (const item of components(bundle.nodes, group.id)) {
          const score = result?.categories.find((category) => category.nodeId === group.id)?.components.find((component) => component.nodeId === item.id);
          if (!isMissingScore(score)) continue;
          rows.push([studentLabel(student), student.student_number, period.name, group.title, item.title, String(item.max_score)]);
        }
      }
    }
  }
  return rows;
}

function progressRows(bundle: ExportBundle, result: StudentResult | undefined): string[][] {
  const rows: string[][] = [];
  for (const period of orderedPeriods(bundle)) {
    for (const group of groupsInPeriod(bundle, period.id)) {
      const category = result?.categories.find((item) => item.nodeId === group.id);
      for (const item of components(bundle.nodes, group.id)) {
        const score = category?.components.find((component) => component.nodeId === item.id);
        rows.push([period.name, group.title, item.title, formatCell(printedScore(score)), formatCell(score?.transmuted), formatCell(category?.transmuted)]);
      }
    }
  }
  return rows;
}

function activeResults(bundle: ExportBundle): StudentResult[] {
  return activeStudents(bundle).flatMap((student) => {
    const result = resultFor(bundle, student.id);
    return result ? [result] : [];
  });
}

function distributionRows(bundle: ExportBundle): string[][] {
  const counts = new Map<string, number>();
  for (const result of activeResults(bundle)) {
    const label = result.numeric == null ? 'Incomplete' : result.representation.display || result.representation.remark || 'Graded';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const total = activeStudents(bundle).length;
  return [...counts.entries()].map(([label, count]) => [label, String(count), total ? `${round2((count / total) * 100).toFixed(2)}%` : '']);
}

async function buildReportWorkbook(
  bundles: ExportBundle[],
  themeName: ThemeName,
  logos: ExportLogos,
  report: ExportReport,
  includeNotes: boolean,
  stamp: string,
): Promise<Uint8Array> {
  const theme = EXPORT_THEMES[themeName];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Grade Sheet';
  const used = new Set<string>();
  const multiple = bundles.length > 1;
  if (bundles.length) addTitleSheet(workbook, bundles, theme, logos, takeSheetName(used, 'TITLE PAGE'));
  for (const bundle of bundles) {
    const prefix = multiple ? `${bundle.termName} ` : '';
    if (report === 'scores') addScoreSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}SCORES`), stamp);
    else if (report === 'summary') addSummarySheet(workbook, bundle, theme, takeSheetName(used, `${prefix}CLASS SUMMARY`), stamp);
    else if (report === 'missing') addMissingSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}MISSING WORK`), stamp);
    else if (report === 'progress') addProgressSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}PROGRESS`), stamp, includeNotes);
    else addRosterSheet(workbook, bundle, theme, takeSheetName(used, `${prefix}ROSTER`), stamp);
  }
  if (report === 'summary' && multiple) addYearSummarySheet(workbook, bundles, theme, takeSheetName(used, 'YEAR SUMMARY'), stamp);
  workbook.eachSheet((sheet) => applyPage(sheet, sheet.columnCount || 6, sheet.rowCount || 20));
  const buffer = await workbook.xlsx.writeBuffer();
  return bytesFrom(buffer as ArrayBuffer | Uint8Array);
}

function preparedRow(sheet: ExcelJS.Worksheet, rowNumber: number, width: number, stamp: string) {
  sheet.mergeCells(rowNumber, 1, rowNumber, Math.max(width, 1));
  const cell = sheet.getCell(rowNumber, 1);
  cell.value = `Prepared ${stamp.replace('T', ' ')}. Calculated columns are read from the grade book and are not a second grading pass.`;
  styleCell(cell, { size: 10, color: '5C564C', wrap: true });
  sheet.getRow(rowNumber).height = 28;
}

function writePlainRow(sheet: ExcelJS.Worksheet, rowNumber: number, values: (string | number)[], alignLeft = 1, nameIndex = -1) {
  const row = sheet.getRow(rowNumber);
  values.forEach((value, index) => {
    const cell = row.getCell(index + 1);
    cell.value = value;
    styleCell(cell, { align: index === alignLeft ? 'left' : 'center' });
    if (index === nameIndex) lockName(cell);
    if (typeof value === 'number') cell.numFmt = Number.isInteger(value) ? '0' : '0.00';
  });
}

function addScoreSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string, stamp: string) {
  const columns = scoreColumns(bundle);
  const headers = ['Student', 'Student ID', ...columns.map((column) => column.header)];
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  sheet.mergeCells(1, 1, 1, headers.length);
  const title = sheet.getCell(1, 1);
  title.value = 'SCORE SPREADSHEET';
  styleCell(title, { bold: true, color: 'FFFFFF', fill: theme.header });
  preparedRow(sheet, 2, headers.length, stamp);
  const headerRow = sheet.getRow(4);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, size: 10, fill: theme.band, align: 'center', wrap: true });
  });
  headerRow.height = 32;
  const points = sheet.getRow(5);
  writePlainRow(sheet, 5, ['Points possible', '', ...columns.map((column) => column.points)]);
  columns.forEach((column, index) => {
    if (!column.calculated) return;
    points.getCell(index + 3).font = { name: 'Calibri', size: 11, italic: true, color: { argb: hex('5C564C') } };
  });
  let rowNumber = 6;
  for (const student of activeStudents(bundle)) {
    const result = resultFor(bundle, student.id);
    writePlainRow(sheet, rowNumber, [studentLabel(student), student.student_number, ...columns.map((column) => column.value(result))], 1, 0);
    columns.forEach((column, index) => {
      if (!column.calculated) return;
      const cell = sheet.getRow(rowNumber).getCell(index + 3);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hex('F4F7FA') } };
    });
    rowNumber += 1;
  }
  setWidths(sheet, headers.map((header, index) => (index === 0 ? nameWidth(activeStudents(bundle).map((student) => studentLabel(student))) : index === 1 ? 18 : Math.min(22, Math.max(14, header.length + 2)))));
  sheet.views = [{ state: 'frozen', ySplit: 5, xSplit: 2 }];
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: headers.length } };
}

function addSummarySheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string, stamp: string) {
  const stats = classStats(activeResults(bundle));
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  let rowNumber = writePageTitle(sheet, theme, 'CLASS SUMMARY', 6);
  preparedRow(sheet, rowNumber, 6, stamp);
  rowNumber += 2;
  const measures: [string, string][] = [
    ['Students', String(activeStudents(bundle).length)],
    ['Graded', String(stats.graded)],
    ['Mean', formatCell(stats.mean)],
    ['Median', formatCell(stats.median)],
    ['Highest', formatCell(stats.highest)],
    ['Lowest', formatCell(stats.lowest)],
    ['At risk', String(stats.atRisk)],
    ['Failing', String(stats.failing)],
  ];
  measures.forEach(([label, value]) => {
    writePlainRow(sheet, rowNumber, [label, value], 0);
    rowNumber += 1;
  });
  rowNumber += 1;
  writePlainRow(sheet, rowNumber, ['Descriptor', 'Students', 'Share'], 0);
  styleCell(sheet.getRow(rowNumber).getCell(1), { bold: true, fill: theme.band, align: 'center' });
  styleCell(sheet.getRow(rowNumber).getCell(2), { bold: true, fill: theme.band, align: 'center' });
  styleCell(sheet.getRow(rowNumber).getCell(3), { bold: true, fill: theme.band, align: 'center' });
  rowNumber += 1;
  for (const row of distributionRows(bundle)) {
    writePlainRow(sheet, rowNumber, row, 0);
    rowNumber += 1;
  }
  rowNumber += 1;
  const listHead = sheet.getRow(rowNumber);
  ['No', 'Full name', 'Student number', 'Course grade', 'Equivalence', 'Remarks'].forEach((header, index) => {
    const cell = listHead.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, fill: theme.band, align: 'center' });
  });
  rowNumber += 1;
  activeStudents(bundle).forEach((student, index) => {
    const result = resultFor(bundle, student.id);
    writePlainRow(sheet, rowNumber, [
      index + 1,
      studentLabel(student),
      student.student_number,
      formatCell(result?.numeric),
      result?.representation.display ?? '',
      result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? '',
    ], 1, 1);
    rowNumber += 1;
  });
  setWidths(sheet, [16, nameWidth(activeStudents(bundle).map((student) => studentLabel(student))), 18, 16, 16, 28]);
}

function addYearSummarySheet(workbook: ExcelJS.Workbook, bundles: ExportBundle[], theme: Theme, name: string, stamp: string) {
  const first = bundles[0];
  const headers = ['No', 'Full name', 'Student number', ...bundles.map((bundle) => bundle.termName), 'Year grade', 'Equivalence', 'Remarks'];
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  let rowNumber = writePageTitle(sheet, theme, `${first.yearName.toUpperCase()} SUMMARY`, headers.length);
  preparedRow(sheet, rowNumber, headers.length, stamp);
  rowNumber += 2;
  const head = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, fill: theme.band, align: 'center', wrap: true });
  });
  rowNumber += 1;
  const students = new Map<string, RosterEntry>();
  for (const bundle of bundles) for (const student of activeStudents(bundle)) students.set(student.id, student);
  const listed = [...students.values()].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b)));
  const yearGrades: number[] = [];
  listed.forEach((student, index) => {
    const grades = bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null);
    const numeric = combine(bundles.map((bundle, gradeIndex) => ({ weight: bundle.termWeight, numeric: grades[gradeIndex] })));
    if (numeric !== null) yearGrades.push(numeric);
    const representation = describeGrade(numeric, first.scaleRanges);
    writePlainRow(sheet, rowNumber, [index + 1, studentLabel(student), student.student_number, ...grades.map((grade) => formatCell(grade)), formatCell(numeric), representation.display, numeric == null ? 'Incomplete' : representation.remark], 1, 1);
    rowNumber += 1;
  });
  const summary = numberStatsSafe(yearGrades);
  rowNumber += 1;
  writePlainRow(sheet, rowNumber, ['Year mean', formatCell(summary.mean)], 0);
  rowNumber += 1;
  writePlainRow(sheet, rowNumber, ['Year median', formatCell(summary.median)], 0);
  setWidths(sheet, headers.map((_, index) => (index === 1 ? nameWidth(listed.map((student) => studentLabel(student))) : index === 2 ? 18 : 16)));
}

function numberStatsSafe(values: number[]): { mean: number | null; median: number | null } {
  if (!values.length) return { mean: null, median: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return { mean: round2(values.reduce((sum, value) => sum + value, 0) / values.length), median: round2(median) };
}

function addMissingSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string, stamp: string) {
  const headers = ['Student', 'Student number', 'Grading period', 'Component group', 'Component', 'Points possible'];
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  let rowNumber = writePageTitle(sheet, theme, 'MISSING WORK', headers.length);
  preparedRow(sheet, rowNumber, headers.length, stamp);
  rowNumber += 2;
  const rows = missingRows(bundle);
  if (!rows.length) {
    sheet.mergeCells(rowNumber, 1, rowNumber, headers.length);
    const cell = sheet.getCell(rowNumber, 1);
    cell.value = 'Every component has a score or an excuse.';
    styleCell(cell, { align: 'left' });
    rowNumber += 1;
  } else {
    const head = sheet.getRow(rowNumber);
    headers.forEach((header, index) => {
      const cell = head.getCell(index + 1);
      cell.value = header;
      styleCell(cell, { bold: true, fill: theme.band, align: 'center' });
    });
    rowNumber += 1;
    for (const row of rows) {
      writePlainRow(sheet, rowNumber, row, 0, 0);
      rowNumber += 1;
    }
  }
  setWidths(sheet, [nameWidth(rows.map((row) => String(row[0]))), 18, 20, 22, 22, 16]);
}

function addProgressSheet(
  workbook: ExcelJS.Workbook,
  bundle: ExportBundle,
  theme: Theme,
  name: string,
  stamp: string,
  includeNotes: boolean,
) {
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  const width = 6;
  let rowNumber = writePageTitle(sheet, theme, 'STUDENT PROGRESS', width);
  sheet.pageSetup.printTitlesRow = '1:1';
  preparedRow(sheet, rowNumber, width, stamp);
  rowNumber += 2;
  activeStudents(bundle).forEach((student, index) => {
    if (index > 0) sheet.getRow(rowNumber).addPageBreak();
    const result = resultFor(bundle, student.id);
    sheet.mergeCells(rowNumber, 1, rowNumber, width);
    const banner = sheet.getCell(rowNumber, 1);
    banner.value = `${studentLabel(student)} · ${student.student_number}`;
    styleCell(banner, { bold: true, color: 'FFFFFF', fill: theme.accent });
    banner.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false, shrinkToFit: true };
    rowNumber += 1;
    writePlainRow(sheet, rowNumber, ['Course grade', formatCell(result?.numeric), 'Equivalence', result?.representation.display ?? '', 'Remarks', result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? ''], 0);
    rowNumber += 2;
    ['Grading period', 'Component group', 'Component', 'Score', 'Equivalent', 'Group grade'].forEach((header, column) => {
      const cell = sheet.getRow(rowNumber).getCell(column + 1);
      cell.value = header;
      styleCell(cell, { bold: true, fill: theme.band, align: 'center' });
    });
    rowNumber += 1;
    for (const row of progressRows(bundle, result)) {
      writePlainRow(sheet, rowNumber, row, 2);
      rowNumber += 1;
    }
    const note = noteFor(bundle, student.id, includeNotes);
    if (note) {
      rowNumber += 1;
      sheet.mergeCells(rowNumber, 1, rowNumber, width);
      const cell = sheet.getCell(rowNumber, 1);
      cell.value = `Private note: ${note}`;
      styleCell(cell, { wrap: true });
      sheet.getRow(rowNumber).height = 32;
      rowNumber += 1;
    }
    rowNumber += 2;
  });
  setWidths(sheet, [22, 24, 24, 14, 14, 16]);
}

function addRosterSheet(workbook: ExcelJS.Workbook, bundle: ExportBundle, theme: Theme, name: string, stamp: string) {
  const headers = ['No', 'Full name', 'Student number', 'Notes'];
  const sheet = workbook.addWorksheet(name, { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  let rowNumber = writePageTitle(sheet, theme, 'CLASS ROSTER', headers.length);
  preparedRow(sheet, rowNumber, headers.length, stamp);
  rowNumber += 2;
  const head = sheet.getRow(rowNumber);
  headers.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    styleCell(cell, { bold: true, fill: theme.band, align: 'center' });
  });
  rowNumber += 1;
  const freezeAt = rowNumber;
  activeStudents(bundle).forEach((student, index) => {
    writePlainRow(sheet, rowNumber, [index + 1, studentLabel(student), student.student_number, ''], 1, 1);
    sheet.getRow(rowNumber).height = 22;
    rowNumber += 1;
  });
  setWidths(sheet, [8, nameWidth(activeStudents(bundle).map((student) => studentLabel(student))), 18, 36]);
  sheet.views = [{ state: 'frozen', ySplit: freezeAt - 1 }];
}

function buildReportPdf(
  bundles: ExportBundle[],
  themeName: ThemeName,
  logos: ExportLogos,
  report: ExportReport,
  includeNotes: boolean,
  stamp: string,
): Uint8Array {
  const theme = EXPORT_THEMES[themeName];
  const doc = openPdf();
  const line = `Prepared ${stamp.replace('T', ' ')}.`;
  drawTitlePage(doc, bundles, theme, logos);
  if (bundles.length) doc.addPage();
  bundles.forEach((bundle, bundleIndex) => {
    if (bundleIndex > 0 && report !== 'progress') doc.addPage();
    if (report === 'summary') summaryPdf(doc, bundle, theme, line);
    else if (report === 'missing') missingPdf(doc, bundle, theme, line);
    else if (report === 'progress') progressPdf(doc, bundle, theme, line, includeNotes, bundleIndex > 0);
    else rosterPdf(doc, bundle, theme, line);
  });
  if (report === 'summary' && bundles.length > 1) {
    doc.addPage();
    yearSummaryPdf(doc, bundles, theme, line);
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

function summaryPdf(doc: jsPDF, bundle: ExportBundle, theme: Theme, prepared: string) {
  let cursor = drawPageTitle(doc, theme, 'CLASS SUMMARY');
  doc.setFont(PDF_FONT, 'italic');
  doc.setFontSize(9);
  doc.setTextColor(...rgb(theme.ink));
  doc.text(prepared, 28, cursor);
  const stats = classStats(activeResults(bundle));
  autoTable(doc, {
    startY: cursor + 10,
    head: [['Measure', 'Value']],
    body: [
      ['Students', String(activeStudents(bundle).length)],
      ['Graded', String(stats.graded)],
      ['Mean', formatCell(stats.mean)],
      ['Median', formatCell(stats.median)],
      ['Highest', formatCell(stats.highest)],
      ['Lowest', formatCell(stats.lowest)],
      ['At risk', String(stats.atRisk)],
      ['Failing', String(stats.failing)],
    ],
    styles: { font: PDF_FONT, fontSize: 10, textColor: rgb(theme.ink) },
    headStyles: { fillColor: rgb(theme.header), textColor: 255 },
    margin: { left: 28, right: 28 },
    tableWidth: 280,
  });
  autoTable(doc, {
    startY: tableEnd(doc, cursor) + 16,
    head: [['Descriptor', 'Students', 'Share']],
    body: distributionRows(bundle),
    styles: { font: PDF_FONT, fontSize: 10, textColor: rgb(theme.ink) },
    headStyles: { fillColor: rgb(theme.header), textColor: 255 },
    margin: { left: 28, right: 28 },
    tableWidth: 280,
  });
  autoTable(doc, {
    startY: tableEnd(doc, cursor) + 16,
    head: [['No', 'Full name', 'Student number', 'Course grade', 'Equivalence', 'Remarks']],
    body: activeStudents(bundle).map((student, index) => {
      const result = resultFor(bundle, student.id);
      return [String(index + 1), studentLabel(student), student.student_number, formatCell(result?.numeric), result?.representation.display ?? '', result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? ''];
    }),
    styles: { font: PDF_FONT, fontSize: 9, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), minCellWidth: 44 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 1: pdfNameColumn },
    margin: { left: 28, right: 28 },
  });
}

function yearSummaryPdf(doc: jsPDF, bundles: ExportBundle[], theme: Theme, prepared: string) {
  const first = bundles[0];
  const cursor = drawPageTitle(doc, theme, `${first.yearName} summary`);
  doc.setFont(PDF_FONT, 'italic');
  doc.setFontSize(9);
  doc.text(prepared, 28, cursor);
  const students = new Map<string, RosterEntry>();
  for (const bundle of bundles) for (const student of activeStudents(bundle)) students.set(student.id, student);
  autoTable(doc, {
    startY: cursor + 12,
    head: [['Full name', ...bundles.map((bundle) => bundle.termName), 'Year grade', 'Equivalence', 'Remarks']],
    body: [...students.values()].sort((a, b) => studentLabel(a).localeCompare(studentLabel(b))).map((student) => {
      const grades = bundles.map((bundle) => resultFor(bundle, student.id)?.numeric ?? null);
      const numeric = combine(bundles.map((bundle, index) => ({ weight: bundle.termWeight, numeric: grades[index] })));
      const representation = describeGrade(numeric, first.scaleRanges);
      return [studentLabel(student), ...grades.map((grade) => formatCell(grade)), formatCell(numeric), representation.display, numeric == null ? 'Incomplete' : representation.remark];
    }),
    styles: { font: PDF_FONT, fontSize: 8, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), minCellWidth: 44 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 0: pdfNameColumn },
    margin: { left: 28, right: 28 },
  });
}

function missingPdf(doc: jsPDF, bundle: ExportBundle, theme: Theme, prepared: string) {
  const cursor = drawPageTitle(doc, theme, 'MISSING WORK');
  doc.setFont(PDF_FONT, 'italic');
  doc.setFontSize(9);
  doc.text(prepared, 28, cursor);
  const rows = missingRows(bundle);
  autoTable(doc, {
    startY: cursor + 12,
    head: [['Student', 'Student number', 'Grading period', 'Component group', 'Component', 'Points possible']],
    body: rows.length ? rows : [['Every component has a score or an excuse.', '', '', '', '', '']],
    styles: { font: PDF_FONT, fontSize: 8, textColor: rgb(theme.ink) },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 0: pdfNameColumn, 5: { halign: 'center' } },
    margin: { left: 28, right: 28 },
  });
}

function progressPdf(doc: jsPDF, bundle: ExportBundle, theme: Theme, prepared: string, includeNotes: boolean, alreadyPaged: boolean) {
  activeStudents(bundle).forEach((student, index) => {
    if (index > 0 || alreadyPaged) doc.addPage();
    const result = resultFor(bundle, student.id);
    let cursor = drawPageTitle(doc, theme, `${studentLabel(student)} · progress`);
    doc.setFont(PDF_FONT, 'italic');
    doc.setFontSize(9);
    doc.setTextColor(...rgb(theme.ink));
    doc.text(`${prepared} ${student.student_number}`, 28, cursor);
    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(11);
    doc.text(`Course grade ${formatCell(result?.numeric) || 'Incomplete'} · ${result?.representation.display ?? ''} · ${result?.numeric == null ? 'Incomplete' : result?.representation.remark ?? ''}`, 28, cursor + 16);
    autoTable(doc, {
      startY: cursor + 28,
      head: [['Grading period', 'Component group', 'Component', 'Score', 'Equivalent', 'Group grade']],
      body: progressRows(bundle, result),
      styles: { font: PDF_FONT, fontSize: 8, textColor: rgb(theme.ink) },
      headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
      columnStyles: { 3: { halign: 'center' }, 4: { halign: 'center' }, 5: { halign: 'center' } },
      margin: { left: 28, right: 28 },
    });
    cursor = tableEnd(doc, cursor) + 18;
    const note = noteFor(bundle, student.id, includeNotes);
    if (note) {
      doc.setFont(PDF_FONT, 'italic');
      doc.setFontSize(9);
      const lines = doc.splitTextToSize(`Private note: ${note}`, doc.internal.pageSize.getWidth() - 56);
      doc.text(lines, 28, cursor);
      cursor += lines.length * 12 + 8;
    }
  });
}

function rosterPdf(doc: jsPDF, bundle: ExportBundle, theme: Theme, prepared: string) {
  const cursor = drawPageTitle(doc, theme, 'CLASS ROSTER');
  doc.setFont(PDF_FONT, 'italic');
  doc.setFontSize(9);
  doc.text(prepared, 28, cursor);
  autoTable(doc, {
    startY: cursor + 12,
    head: [['No', 'Full name', 'Student number', 'Notes']],
    body: activeStudents(bundle).map((student, index) => [String(index + 1), studentLabel(student), student.student_number, '']),
    styles: { font: PDF_FONT, fontSize: 10, halign: 'center', valign: 'middle', textColor: rgb(theme.ink), minCellHeight: 18 },
    headStyles: { fillColor: rgb(theme.header), textColor: 255, halign: 'center' },
    columnStyles: { 1: pdfNameColumn, 3: { cellWidth: 160 } },
    margin: { left: 28, right: 28 },
  });
}
