import schemaSql from './schema.sql?raw';
import { defaultLegends, syncDerivedScores } from '../engine/gradeCalculator';
import { defaultPeriodForSessions, generateRegularDates, maxMeetingHours, parseSchedule, parseSlots, slotForDate, slotTiming, sortSlots, weekLabel } from '../engine/scheduleGenerator';
import { evenPercents, uid } from '../lib/format';
import type {
  AcademicTerm,
  AcademicYear,
  AttendanceRecord,
  AttendanceStatus,
  AttendanceLegend,
  CancellationReason,
  ClassBundle,
  ClassRecord,
  ClassSession,
  ComponentGroup,
  GradingPeriod,
  GradeNode,
  GradeScale,
  GradeScaleRange,
  ImportResult,
  NewClassInput,
  RecitationColumn,
  RecitationExtraPoint,
  RecitationRecord,
  ReferenceData,
  RosterEntry,
  Signatory,
  Student,
  StudentNote,
  StudentScore,
  TransmutationGroup,
  TransmutationRange,
  TransmutationTable,
} from '../types';
import { migrateOfferings, templateNodes } from './offerings';
import { iconForTitle } from '../lib/categoryIcons';
import { DEFAULT_TEMPLATE, seedIfEmpty } from './seeds';

export type SqlParam = string | number | null;

interface SqlStatement {
  sql: string;
  params?: SqlParam[];
}

interface Adapter {
  tx: number;
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  runMany(statements: SqlStatement[]): Promise<void>;
  select<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  persist(): Promise<void>;
}

let depth = 0;
let chain: Promise<unknown> = Promise.resolve();
let adapterPromise: Promise<Adapter> | null = null;
let opening: Promise<void> | null = null;

function gate<T>(task: () => Promise<T>): Promise<T> {
  if (depth > 0) return task();
  const next = chain.then(async () => {
    depth += 1;
    try {
      return await task();
    } finally {
      depth -= 1;
    }
  }) as Promise<T>;
  chain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export function runningInTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function storageLabel(): string {
  return runningInTauri() ? 'SQLite on this device' : 'Saved in this browser';
}

function splitSql(script: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inString = false;
  for (let index = 0; index < script.length; index += 1) {
    const char = script[index];
    if (char === "'") {
      if (inString && script[index + 1] === "'") {
        current += "''";
        index += 1;
        continue;
      }
      inString = !inString;
    }
    if (char === ';' && !inString) {
      pushStatement(statements, current);
      current = '';
    } else {
      current += char;
    }
  }
  pushStatement(statements, current);
  return statements;
}

function pushStatement(statements: string[], raw: string) {
  const statement = raw.trim();
  if (!statement) return;
  const lines = statement.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.every((line) => line.startsWith('--'))) return;
  statements.push(statement);
}

class BrowserAdapter implements Adapter {
  tx = 0;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private idleHandle: number | null = null;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private raw: {
      run: (sql: string, params?: (string | number | null)[]) => unknown;
      prepare: (sql: string) => {
        bind: (params: (string | number | null)[]) => void;
        step: () => boolean;
        getAsObject: () => Record<string, unknown>;
        free: () => void;
      };
      export: () => Uint8Array;
    },
    private save: (bytes: Uint8Array) => Promise<void>,
  ) {}

  private apply(sql: string, params?: SqlParam[]) {
    if (params?.length) this.raw.run(sql, params);
    else this.raw.run(sql);
  }

  async exec(sql: string) {
    await this.runMany(splitSql(sql).map((statement) => ({ sql: statement })));
  }

  async run(sql: string, params: SqlParam[] = []) {
    this.apply(sql, params);
    if (this.tx === 0) await this.persist();
  }

  async runMany(statements: SqlStatement[]) {
    if (!statements.length) return;
    const nested = this.tx > 0;
    if (!nested) this.tx += 1;
    try {
      if (!nested) this.apply('BEGIN');
      for (let index = 0; index < statements.length; index += 1) {
        const statement = statements[index];
        this.apply(statement.sql, statement.params);
        if (!nested && statements.length > 48 && index > 0 && index % 24 === 0) {
          await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
        }
      }
      if (!nested) this.apply('COMMIT');
    } catch (error) {
      if (!nested) {
        try {
          this.apply('ROLLBACK');
        } catch {
          /* The transaction may already be closed. */
        }
      }
      throw error;
    } finally {
      if (!nested) this.tx -= 1;
    }
    if (this.tx === 0) await this.persist();
  }

  async select<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const statement = this.raw.prepare(sql);
    try {
      if (params.length) statement.bind(params);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      return rows;
    } finally {
      statement.free();
    }
  }

  private cancelPersist() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.idleHandle !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(this.idleHandle);
      this.idleHandle = null;
    }
  }

  async persist() {
    if (this.tx > 0) return;
    this.cancelPersist();
    const run = () => {
      this.saveTimer = null;
      this.idleHandle = null;
      this.saving = this.save(new Uint8Array(this.raw.export()));
    };
    if (typeof window.requestIdleCallback === 'function') this.idleHandle = window.requestIdleCallback(run, { timeout: 800 });
    else this.saveTimer = setTimeout(run, 300);
  }

  async flush() {
    if (this.tx > 0) return;
    const pending = this.saveTimer !== null || this.idleHandle !== null;
    this.cancelPersist();
    if (pending) this.saving = this.save(new Uint8Array(this.raw.export()));
    await this.saving;
  }
}

class TauriAdapter implements Adapter {
  tx = 0;

  async exec(sql: string) {
    await this.runMany(splitSql(sql).map((statement) => ({ sql: statement })));
  }

  async run(sql: string, params: SqlParam[] = []) {
    await this.runMany([{ sql, params }]);
  }

  async runMany(statements: SqlStatement[]) {
    if (!statements.length) return;
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('grade_db_batch', {
      statements: statements.map((statement) => ({ sql: statement.sql, params: statement.params ?? [] })),
    });
  }

  async select<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T[]>('grade_db_query', { sql, params });
  }

  async persist() {
    return undefined;
  }
}

function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('grade-sheet', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('files')) request.result.createObjectStore('files');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const operation = use(request.result.transaction('files', mode).objectStore('files'));
      operation.onsuccess = () => resolve(operation.result);
      operation.onerror = () => reject(operation.error);
    };
  });
}

async function idbGet(): Promise<Uint8Array | null> {
  const result = await withStore('readonly', (store) => store.get('sqlite'));
  if (!result) return null;
  return result instanceof Uint8Array ? result : new Uint8Array(result as ArrayBuffer);
}

async function idbSet(bytes: Uint8Array): Promise<void> {
  await withStore('readwrite', (store) => store.put(bytes, 'sqlite'));
}

async function getAdapter(): Promise<Adapter> {
  if (!adapterPromise) {
    adapterPromise = (runningInTauri() ? openTauri() : openBrowser()).catch((error) => {
      adapterPromise = null;
      throw error;
    });
  }
  return adapterPromise;
}

async function openBrowser(): Promise<Adapter> {
  const imported = await import('sql.js');
  const wasm = await import('sql.js/dist/sql-wasm.wasm?url');
  const initSqlJs = imported.default;
  const SQL = await initSqlJs({ locateFile: () => wasm.default });
  const saved = await idbGet();
  const raw = saved ? new SQL.Database(saved) : new SQL.Database();
  raw.run('PRAGMA foreign_keys = ON');
  const adapter = new BrowserAdapter(raw, idbSet);
  const flush = () => { void adapter.flush(); };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  return adapter;
}

async function openTauri(): Promise<Adapter> {
  return new TauriAdapter();
}

export function run(sql: string, params: SqlParam[] = []): Promise<void> {
  return gate(async () => (await getAdapter()).run(sql, params));
}

export function select<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
  return gate(async () => (await getAdapter()).select<T>(sql, params));
}

async function exec(sql: string): Promise<void> {
  await gate(async () => (await getAdapter()).exec(sql));
}

export function writeBatch(statements: SqlStatement[]): Promise<void> {
  if (!statements.length) return Promise.resolve();
  return gate(async () => {
    await (await getAdapter()).runMany(statements);
  });
}

export function transaction<T>(task: () => Promise<T>): Promise<T> {
  return gate(async () => {
    const adapter = await getAdapter();
    adapter.tx += 1;
    try {
      await adapter.run('BEGIN');
      const result = await task();
      await adapter.run('COMMIT');
      return result;
    } catch (error) {
      try {
        await adapter.run('ROLLBACK');
      } catch {
        /* The transaction may already be closed. */
      }
      throw error;
    } finally {
      adapter.tx -= 1;
      await adapter.persist();
    }
  });
}

async function ensureColumn(table: string, column: string, statement: string): Promise<void> {
  const info = await select<{ name: string }>(`PRAGMA table_info(${table})`);
  if (info.some((row) => row.name === column)) return;
  await run(statement);
}

async function migrateAttendanceModel(): Promise<void> {
  await ensureColumn('classes', 'schedule_slots', `ALTER TABLE classes ADD COLUMN schedule_slots TEXT NOT NULL DEFAULT '[]'`);
  await ensureColumn('class_sessions', 'start_time', `ALTER TABLE class_sessions ADD COLUMN start_time TEXT NOT NULL DEFAULT ''`);
  await ensureColumn('class_sessions', 'end_time', `ALTER TABLE class_sessions ADD COLUMN end_time TEXT NOT NULL DEFAULT ''`);
  await ensureColumn('class_sessions', 'room', `ALTER TABLE class_sessions ADD COLUMN room TEXT NOT NULL DEFAULT ''`);
  await ensureColumn('class_sessions', 'hours', `ALTER TABLE class_sessions ADD COLUMN hours REAL NOT NULL DEFAULT 1`);
  await ensureColumn('grade_nodes', 'icon', `ALTER TABLE grade_nodes ADD COLUMN icon TEXT NOT NULL DEFAULT ''`);
  await ensureColumn('grade_nodes', 'grading_period_id', 'ALTER TABLE grade_nodes ADD COLUMN grading_period_id TEXT');
  await ensureColumn('grade_nodes', 'contribution_mode', `ALTER TABLE grade_nodes ADD COLUMN contribution_mode TEXT NOT NULL DEFAULT 'CUSTOM'`);
  await ensureColumn('grade_nodes', 'group_id', 'ALTER TABLE grade_nodes ADD COLUMN group_id TEXT');
  await ensureColumn('classes', 'signatories', `ALTER TABLE classes ADD COLUMN signatories TEXT NOT NULL DEFAULT '[]'`);
  await ensureColumn('classes', 'session_periods_ready', 'ALTER TABLE classes ADD COLUMN session_periods_ready INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('academic_years', 'archived', 'ALTER TABLE academic_years ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('classes', 'archived', 'ALTER TABLE classes ADD COLUMN archived INTEGER NOT NULL DEFAULT 0');
  await ensureColumn('class_sessions', 'grading_period_id', 'ALTER TABLE class_sessions ADD COLUMN grading_period_id TEXT');
  await ensureColumn('class_sessions', 'cancellation_reason_id', 'ALTER TABLE class_sessions ADD COLUMN cancellation_reason_id TEXT');
  await ensureColumn('class_sessions', 'pinned', 'ALTER TABLE class_sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  await run(`CREATE TABLE IF NOT EXISTS student_notes (
    class_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (class_id, student_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )`);
  await run(`CREATE TABLE IF NOT EXISTS cancellation_reasons (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    label TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  )`);
  await run(`CREATE TABLE IF NOT EXISTS session_omissions (
    class_id TEXT NOT NULL,
    session_date TEXT NOT NULL,
    PRIMARY KEY (class_id, session_date),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  )`);
  await run(`CREATE TABLE IF NOT EXISTS recitation_columns (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL,
    title TEXT NOT NULL,
    grading_period_id TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    is_locked INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  )`);
  await ensureColumn('recitation_columns', 'is_locked', 'ALTER TABLE recitation_columns ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0');
  await run(`CREATE TABLE IF NOT EXISTS recitation_extra_points (
    column_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    points REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (column_id, student_id),
    FOREIGN KEY (column_id) REFERENCES recitation_columns(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )`);
  await run(`CREATE TABLE IF NOT EXISTS record_locks (
    class_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    record_id TEXT NOT NULL,
    student_id TEXT NOT NULL,
    PRIMARY KEY (kind, record_id, student_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  )`);
  await run(`CREATE TABLE IF NOT EXISTS component_groups (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL,
    title TEXT NOT NULL,
    weight_percentage REAL NOT NULL DEFAULT 0,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (category_id) REFERENCES grade_nodes(id) ON DELETE CASCADE
  )`);
  const classes = await rows('SELECT id FROM classes');
  for (const row of classes) await healSessions(text(row.id));
}

export function initDatabase(): Promise<void> {
  if (!opening) {
    opening = (async () => {
      await exec(schemaSql);
      await run('PRAGMA foreign_keys = ON');
      await migrateAttendanceModel();
      await seedIfEmpty({ select, run, transaction });
      await migrateOfferings();
      await ensureGradingPeriods();
      await assignUnsetSessionPeriods();
    })().catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

function text(value: unknown): string {
  return value == null ? '' : String(value);
}

function maybe(value: unknown): string | null {
  return value == null || value === '' ? null : String(value);
}

function flag(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function mapYear(row: Record<string, unknown>): AcademicYear {
  return {
    id: text(row.id),
    name: text(row.name),
    is_active: flag(row.is_active),
    archived: flag(row.archived),
    created_at: text(row.created_at),
  };
}

function mapTerm(row: Record<string, unknown>): AcademicTerm {
  return {
    id: text(row.id),
    academic_year_id: text(row.academic_year_id),
    name: text(row.name),
    order_index: num(row.order_index),
    weight_percentage: num(row.weight_percentage),
  };
}

function classSchedule(row: Record<string, unknown>): { schedule_days: string[]; slots: ClassRecord['slots'] } {
  const storedDays = parseSchedule(text(row.schedule_days));
  const slots = parseSlots(text(row.schedule_slots), storedDays);
  return { slots, schedule_days: slots.length ? slots.map((slot) => slot.day) : storedDays };
}

function mapClass(row: Record<string, unknown>): ClassRecord {
  return {
    id: text(row.id),
    term_id: text(row.term_id),
    subject_code: text(row.subject_code),
    subject_title: text(row.subject_title),
    section: text(row.section),
    ...classSchedule(row),
    start_date: text(row.start_date),
    end_date: text(row.end_date),
    active_grade_scale_id: maybe(row.active_grade_scale_id),
    course_id: maybe(row.course_id),
    program_id: maybe(row.program_id),
    year_section_id: maybe(row.year_section_id),
    instructor_id: maybe(row.instructor_id),
    transmutation_group_id: maybe(row.transmutation_group_id),
    signatories: parseSignatories(row.signatories),
    archived: flag(row.archived),
  };
}

function parseSignatories(value: unknown): Signatory[] {
  try {
    const parsed = JSON.parse(text(value) || '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const role = text((item as { role?: unknown }).role).trim();
      const name = text((item as { name?: unknown }).name).trim();
      return role || name ? [{ role, name }] : [];
    });
  } catch {
    return [];
  }
}

function mapScore(row: Record<string, unknown>): StudentScore {
  return {
    student_id: text(row.student_id),
    node_id: text(row.node_id),
    raw_score: row.raw_score == null || row.raw_score === '' ? null : num(row.raw_score),
    raw_mark: text(row.raw_mark),
  };
}

function tableKind(value: unknown): 'PERCENT' | 'SCORE' | 'ATTENDANCE' {
  const kind = text(value);
  return kind === 'SCORE' || kind === 'ATTENDANCE' ? kind : 'PERCENT';
}

function mapStudent(row: Record<string, unknown>): Student {
  return {
    id: text(row.id),
    student_number: text(row.student_number),
    last_name: text(row.last_name),
    first_name: text(row.first_name),
    middle_name: text(row.middle_name),
  };
}

function mapNode(row: Record<string, unknown>): GradeNode {
  const subtype = text(row.component_subtype);
  const mode = text(row.computation_mode);
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    parent_id: maybe(row.parent_id),
    node_type: text(row.node_type) === 'CATEGORY' ? 'CATEGORY' : 'COMPONENT',
    component_subtype: subtype === 'ATTENDANCE' || subtype === 'RECITATION' || subtype === 'DEPORTMENT' ? subtype : 'GENERAL',
    title: text(row.title),
    weight_percentage: num(row.weight_percentage),
    max_score: num(row.max_score, 100),
    computation_mode: mode === 'TRANSMUTE_THEN_AVERAGE' ? 'TRANSMUTE_THEN_AVERAGE' : 'SUM_THEN_TRANSMUTE',
    transmutation_table_id: maybe(row.transmutation_table_id),
    is_locked: flag(row.is_locked),
    order_index: num(row.order_index),
    icon: text(row.icon),
    grading_period_id: maybe(row.grading_period_id),
    contribution_mode: text(row.contribution_mode) === 'EQUAL' || text(row.contribution_mode) === 'GROUPS' ? text(row.contribution_mode) as 'EQUAL' | 'GROUPS' : 'CUSTOM',
    group_id: maybe(row.group_id),
  };
}

function mapComponentGroup(row: Record<string, unknown>): ComponentGroup {
  return {
    id: text(row.id),
    category_id: text(row.category_id),
    title: text(row.title),
    weight_percentage: num(row.weight_percentage),
    order_index: num(row.order_index),
  };
}

function mapSession(row: Record<string, unknown>): ClassSession {
  const roleHours = num(row.hours, 1);
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    session_date: text(row.session_date),
    session_type: text(row.session_type) === 'MAKE_UP' ? 'MAKE_UP' : 'REGULAR',
    topic_note: text(row.topic_note),
    is_locked: flag(row.is_locked),
    start_time: text(row.start_time),
    end_time: text(row.end_time),
    room: text(row.room),
    hours: roleHours > 0 ? roleHours : 1,
    grading_period_id: maybe(row.grading_period_id),
    cancellation_reason_id: maybe(row.cancellation_reason_id),
    pinned: flag(row.pinned),
  };
}

function mapStudentNote(row: Record<string, unknown>): StudentNote {
  return { class_id: text(row.class_id), student_id: text(row.student_id), body: text(row.body) };
}

function mapCancellationReason(row: Record<string, unknown>): CancellationReason {
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    label: text(row.label),
    sort_order: num(row.sort_order),
  };
}

function mapRecitationColumn(row: Record<string, unknown>): RecitationColumn {
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    title: text(row.title),
    grading_period_id: maybe(row.grading_period_id),
    order_index: num(row.order_index),
    is_locked: flag(row.is_locked),
  };
}

function mapLegend(row: Record<string, unknown>): AttendanceLegend {
  const role = text(row.role);
  const excused = flag(row.excused) || role === 'excused';
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    code: text(row.code),
    label: text(row.label),
    hours_deducted: num(row.hours_deducted),
    excused,
    role: role === 'present' || role === 'absent' || role === 'excused' || role === 'deduct' ? role : 'deduct',
    sort_order: num(row.sort_order),
  };
}

async function rows(sql: string, params: SqlParam[] = []): Promise<Record<string, unknown>[]> {
  return select<Record<string, unknown>>(sql, params);
}

async function setting(key: string): Promise<string> {
  const found = await rows('SELECT value FROM app_settings WHERE key = ?', [key]);
  return text(found[0]?.value);
}

export async function setSetting(key: string, value: string): Promise<void> {
  await run(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

export async function loadReference(): Promise<ReferenceData> {
  const [schoolName, teacherName, logoLeft, logoRight, defaultGroupId, defaultScaleId, defaultTemplateId, years, terms, classes, programs, courses, yearSections, instructors, groups, tables, ranges, entries, scales, scaleRanges, templates, templateNodeRows] = await Promise.all([
    setting('school_name'),
    setting('teacher_name'),
    setting('logo_left'),
    setting('logo_right'),
    setting('default_transmutation_group_id'),
    setting('default_grade_scale_id'),
    setting('default_template_id'),
    rows('SELECT * FROM academic_years ORDER BY name'),
    rows('SELECT * FROM academic_terms ORDER BY order_index'),
    rows('SELECT * FROM classes ORDER BY subject_code, section'),
    rows('SELECT * FROM programs ORDER BY code'),
    rows('SELECT * FROM courses ORDER BY code'),
    rows('SELECT * FROM year_sections ORDER BY year_level, section'),
    rows('SELECT * FROM instructors ORDER BY name'),
    rows('SELECT * FROM transmutation_groups ORDER BY name'),
    rows('SELECT * FROM transmutation_tables ORDER BY point_size, name'),
    rows('SELECT * FROM transmutation_ranges ORDER BY min_percentage'),
    rows('SELECT * FROM transmutation_entries ORDER BY sort_order, input_key'),
    rows('SELECT * FROM grade_scales ORDER BY name'),
    rows('SELECT * FROM grade_scale_ranges ORDER BY min_grade'),
    rows('SELECT * FROM grade_templates ORDER BY name'),
    rows('SELECT * FROM grade_template_nodes ORDER BY order_index'),
  ]);
  return {
    schoolName,
    teacherName,
    logoLeft,
    logoRight,
    defaultGroupId,
    defaultScaleId,
    defaultTemplateId,
    years: years.map(mapYear),
    terms: terms.map(mapTerm),
    classes: classes.map(mapClass),
    programs: programs.map((row) => ({ id: text(row.id), code: text(row.code), name: text(row.name) })),
    courses: courses.map((row) => ({ id: text(row.id), code: text(row.code), title: text(row.title), units: num(row.units, 3) })),
    yearSections: yearSections.map((row) => ({
      id: text(row.id),
      program_id: maybe(row.program_id),
      year_level: text(row.year_level),
      section: text(row.section),
    })),
    instructors: instructors.map((row) => ({ id: text(row.id), name: text(row.name) })),
    groups: groups.map((row) => ({ id: text(row.id), name: text(row.name), is_builtin: flag(row.is_builtin) })),
    tables: tables.map((row) => ({
      id: text(row.id),
      group_id: text(row.group_id),
      name: text(row.name),
      method: text(row.method) === 'LINEAR_FORMULA' ? 'LINEAR_FORMULA' : 'LOOKUP_TABLE',
      passing_base: num(row.passing_base),
      is_builtin: flag(row.is_builtin),
      kind: tableKind(row.kind),
      point_size: row.point_size == null || row.point_size === '' ? null : num(row.point_size),
    })),
    ranges: ranges.map((row) => ({
      id: text(row.id),
      table_id: text(row.table_id),
      min_percentage: num(row.min_percentage),
      max_percentage: num(row.max_percentage),
      transmuted_value: num(row.transmuted_value),
    })),
    scales: scales.map((row) => ({ id: text(row.id), name: text(row.name), is_builtin: flag(row.is_builtin) })),
    scaleRanges: scaleRanges.map((row) => ({
      id: text(row.id),
      scale_id: text(row.scale_id),
      min_grade: num(row.min_grade),
      max_grade: num(row.max_grade),
      display_value: text(row.display_value),
      remark: text(row.remark),
      is_passing: flag(row.is_passing),
    })),
    entries: entries.map((row) => ({
      id: text(row.id),
      table_id: text(row.table_id),
      input_key: text(row.input_key),
      output_value: num(row.output_value),
      sort_order: num(row.sort_order),
    })),
    templates: templates.map((row) => ({ id: text(row.id), name: text(row.name), is_builtin: flag(row.is_builtin) })),
    templateNodes: templateNodeRows.map((row) => ({
      id: text(row.id),
      template_id: text(row.template_id),
      parent_id: maybe(row.parent_id),
      node_type: text(row.node_type) === 'CATEGORY' ? 'CATEGORY' as const : 'COMPONENT' as const,
      component_subtype: text(row.component_subtype) === 'ATTENDANCE' || text(row.component_subtype) === 'RECITATION' || text(row.component_subtype) === 'DEPORTMENT' ? text(row.component_subtype) as 'ATTENDANCE' | 'RECITATION' | 'DEPORTMENT' : 'GENERAL',
      title: text(row.title),
      weight_percentage: num(row.weight_percentage),
      max_score: num(row.max_score, 100),
      computation_mode: text(row.computation_mode) === 'TRANSMUTE_THEN_AVERAGE' ? 'TRANSMUTE_THEN_AVERAGE' as const : 'SUM_THEN_TRANSMUTE' as const,
      order_index: num(row.order_index),
    })),
  };
}

export async function loadClassBundle(classId: string): Promise<ClassBundle | null> {
  const cls = await ensureClassSetup(classId);
  if (!cls) return null;
  await ensureGradingPeriods(classId);
  const termRows = await rows('SELECT * FROM academic_terms WHERE id = ?', [cls.term_id]);
  if (!termRows[0]) return null;
  const term = mapTerm(termRows[0]);
  const yearRows = await rows('SELECT * FROM academic_years WHERE id = ?', [term.academic_year_id]);
  if (!yearRows[0]) return null;
  const rosterRows = await rows(
    `SELECT students.*, class_enrollments.status AS status
     FROM class_enrollments JOIN students ON students.id = class_enrollments.student_id
     WHERE class_enrollments.class_id = ?`,
    [classId],
  );
  const nodeRows = await rows('SELECT * FROM grade_nodes WHERE class_id = ? ORDER BY order_index', [classId]);
  const periodRows = await rows('SELECT * FROM grading_periods WHERE class_id = ? ORDER BY order_index', [classId]);
  const scoreRows = await rows(
    `SELECT student_scores.* FROM student_scores
     JOIN grade_nodes ON grade_nodes.id = student_scores.node_id
     WHERE grade_nodes.class_id = ?`,
    [classId],
  );
  const sessionRows = await rows('SELECT * FROM class_sessions WHERE class_id = ? ORDER BY session_date', [classId]);
  const attendanceRows = await rows(
    `SELECT attendance_records.* FROM attendance_records
     JOIN class_sessions ON class_sessions.id = attendance_records.session_id
     WHERE class_sessions.class_id = ?`,
    [classId],
  );
  const recitationRows = await rows(
    `SELECT recitation_records.* FROM recitation_records
     JOIN class_sessions ON class_sessions.id = recitation_records.session_id
     WHERE class_sessions.class_id = ?`,
    [classId],
  );
  const legendRows = await rows('SELECT * FROM attendance_legends WHERE class_id = ? ORDER BY sort_order, code', [classId]);
  const columnRows = await rows('SELECT * FROM recitation_columns WHERE class_id = ? ORDER BY order_index', [classId]);
  const extraRows = await rows(
    `SELECT recitation_extra_points.* FROM recitation_extra_points
     JOIN recitation_columns ON recitation_columns.id = recitation_extra_points.column_id
     WHERE recitation_columns.class_id = ?`,
    [classId],
  );
  const lockRows = await rows('SELECT kind, record_id, student_id FROM record_locks WHERE class_id = ?', [classId]);
  return {
    cls,
    term,
    year: mapYear(yearRows[0]),
    roster: rosterRows.map((row) => ({
      ...mapStudent(row),
      status: text(row.status) === 'DROPPED' ? 'DROPPED' : 'ACTIVE',
    })),
    nodes: nodeRows.map(mapNode),
    componentGroups: (await rows(
      `SELECT component_groups.* FROM component_groups
       JOIN grade_nodes ON grade_nodes.id = component_groups.category_id
       WHERE grade_nodes.class_id = ?
       ORDER BY component_groups.order_index`,
      [classId],
    )).map(mapComponentGroup),
    periods: periodRows.map(mapPeriod),
    scores: scoreRows.map(mapScore),
    sessions: sessionRows.map(mapSession),
    attendance: attendanceRows.map((row) => ({
      session_id: text(row.session_id),
      student_id: text(row.student_id),
      status: text(row.status) as AttendanceStatus,
    })),
    recitation: recitationRows.map((row) => ({
      session_id: text(row.session_id),
      student_id: text(row.student_id),
      points: num(row.points),
    })),
    recitationColumns: columnRows.map(mapRecitationColumn),
    recitationExtras: extraRows.map((row) => ({
      column_id: text(row.column_id),
      student_id: text(row.student_id),
      points: num(row.points),
    })),
    attendanceLocks: lockRows.filter((row) => text(row.kind) === 'attendance').map((row) => ({ session_id: text(row.record_id), student_id: text(row.student_id) })),
    recitationLocks: lockRows.filter((row) => text(row.kind) === 'recitation').map((row) => ({ session_id: text(row.record_id), student_id: text(row.student_id) })),
    extraLocks: lockRows.filter((row) => text(row.kind) === 'extra').map((row) => ({ column_id: text(row.record_id), student_id: text(row.student_id) })),
    legends: legendRows.map(mapLegend),
    cancellationReasons: (await rows('SELECT * FROM cancellation_reasons WHERE class_id = ? ORDER BY sort_order, label', [classId])).map(mapCancellationReason),
    studentNotes: (await rows('SELECT class_id, student_id, body FROM student_notes WHERE class_id = ?', [classId])).map(mapStudentNote),
  };
}

async function insertNode(node: GradeNode): Promise<void> {
  await run(
    `INSERT INTO grade_nodes (
      id, class_id, parent_id, node_type, component_subtype, title, weight_percentage,
      max_score, computation_mode, transmutation_table_id, is_locked, order_index, icon, grading_period_id,
      contribution_mode, group_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      node.id,
      node.class_id,
      node.parent_id,
      node.node_type,
      node.component_subtype,
      node.title,
      node.weight_percentage,
      node.max_score,
      node.computation_mode,
      node.transmutation_table_id,
      node.is_locked ? 1 : 0,
      node.order_index,
      node.icon || (node.node_type === 'CATEGORY' ? iconForTitle(node.title) : ''),
      node.grading_period_id ?? null,
      node.contribution_mode ?? 'CUSTOM',
      node.group_id ?? null,
    ],
  );
}

async function insertSession(session: ClassSession): Promise<void> {
  await run(
    `INSERT INTO class_sessions (
      id, class_id, session_date, session_type, topic_note, is_locked, start_time, end_time, room, hours, grading_period_id,
      cancellation_reason_id, pinned
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      session.id,
      session.class_id,
      session.session_date,
      session.session_type,
      session.topic_note,
      session.is_locked ? 1 : 0,
      session.start_time || '',
      session.end_time || '',
      session.room || '',
      session.hours > 0 ? session.hours : 1,
      session.grading_period_id ?? null,
      session.cancellation_reason_id ?? null,
      session.pinned ? 1 : 0,
    ],
  );
}

async function insertLegend(legend: AttendanceLegend): Promise<void> {
  await run(
    `INSERT INTO attendance_legends (id, class_id, code, label, hours_deducted, excused, role, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [legend.id, legend.class_id, legend.code, legend.label, legend.hours_deducted, legend.excused ? 1 : 0, legend.role, legend.sort_order],
  );
}

async function ensureClassSetup(classId: string): Promise<ClassRecord | null> {
  const classRows = await rows('SELECT * FROM classes WHERE id = ?', [classId]);
  if (!classRows[0]) return null;
  let cls = mapClass(classRows[0]);
  if (!parseSlots(text(classRows[0].schedule_slots), []).length && cls.schedule_days.length) {
    cls = {
      ...cls,
      slots: cls.schedule_days.map((day) => ({ day, start_time: '08:00', end_time: '09:00', room: '' })),
    };
    await run('UPDATE classes SET schedule_slots = ?, schedule_days = ? WHERE id = ?', [
      JSON.stringify(cls.slots),
      JSON.stringify(cls.slots.map((slot) => slot.day)),
      classId,
    ]);
  }
  const legends = await rows('SELECT id FROM attendance_legends WHERE class_id = ?', [classId]);
  if (!legends.length) {
    for (const legend of defaultLegends(classId, maxMeetingHours(cls.slots))) await insertLegend(legend);
  }
  await ensureCancellationReasons(classId);
  return cls;
}

async function ensureCancellationReasons(classId: string): Promise<void> {
  const existing = await rows('SELECT id FROM cancellation_reasons WHERE class_id = ? LIMIT 1', [classId]);
  if (existing.length) return;
  const labels = ['Holiday', 'Suspension of classes', 'School activity', 'Instructor unavailable'];
  for (let index = 0; index < labels.length; index += 1) {
    await run('INSERT INTO cancellation_reasons (id, class_id, label, sort_order) VALUES (?, ?, ?, ?)', [
      uid(),
      classId,
      labels[index],
      index,
    ]);
  }
}

export async function healSessions(classId: string): Promise<void> {
  const cls = await ensureClassSetup(classId);
  if (!cls) return;
  const dates = generateRegularDates(cls.start_date, cls.end_date, cls.schedule_days);
  const dateSet = new Set(dates);
  const sessions = (await rows('SELECT * FROM class_sessions WHERE class_id = ?', [classId])).map(mapSession);
  const usedRows = await rows(
    `SELECT session_id FROM attendance_records WHERE session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)
     UNION SELECT session_id FROM recitation_records WHERE session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)`,
    [classId, classId],
  );
  const used = new Set(usedRows.map((row) => text(row.session_id)));
  const omitted = new Set((await rows('SELECT session_date FROM session_omissions WHERE class_id = ?', [classId])).map((row) => text(row.session_date)));
  const keepDates = new Set<string>();
  const deletions: string[] = [];
  const makeups: string[] = [];
  const timingUpdates: { id: string; start_time: string; end_time: string; room: string; hours: number }[] = [];
  for (const session of sessions) {
    if (session.session_type !== 'REGULAR') continue;
    if (session.pinned) {
      if (dateSet.has(session.session_date)) keepDates.add(session.session_date);
      continue;
    }
    if (!dateSet.has(session.session_date)) {
      if (used.has(session.id)) makeups.push(session.id);
      else deletions.push(session.id);
      continue;
    }
    keepDates.add(session.session_date);
    const timing = slotTiming(slotForDate(cls.slots, session.session_date));
    if (session.start_time !== timing.start_time || session.end_time !== timing.end_time || session.room !== timing.room || session.hours !== timing.hours) {
      timingUpdates.push({ id: session.id, ...timing });
    }
  }
  const additions = dates.filter((date) => !keepDates.has(date) && !omitted.has(date));
  if (!deletions.length && !makeups.length && !additions.length && !timingUpdates.length) return;
  await transaction(async () => {
    for (const id of deletions) await run('DELETE FROM class_sessions WHERE id = ?', [id]);
    for (const id of makeups) await run(`UPDATE class_sessions SET session_type = 'MAKE_UP' WHERE id = ?`, [id]);
    for (const update of timingUpdates) {
      await run('UPDATE class_sessions SET start_time = ?, end_time = ?, room = ?, hours = ? WHERE id = ?', [
        update.start_time,
        update.end_time,
        update.room,
        update.hours,
        update.id,
      ]);
    }
    const readyRow = await rows('SELECT session_periods_ready, start_date FROM classes WHERE id = ?', [classId]);
    const periodsReady = num(readyRow[0]?.session_periods_ready) === 1;
    for (const date of additions) {
      await insertSession({
        id: uid(),
        class_id: classId,
        session_date: date,
        session_type: 'REGULAR',
        topic_note: '',
        is_locked: false,
        pinned: false,
        cancellation_reason_id: null,
        grading_period_id: periodsReady ? await periodForNewMeeting(classId, text(readyRow[0]?.start_date), date) : null,
        ...slotTiming(slotForDate(cls.slots, date)),
      });
    }
  });
}

export async function refreshDerived(classId: string): Promise<void> {
  const bundle = await loadClassBundle(classId);
  if (!bundle) return;
  const scores = syncDerivedScores(
    bundle.roster,
    bundle.nodes,
    bundle.attendance,
    bundle.recitation,
    bundle.scores,
    bundle.sessions,
    bundle.legends,
    bundle.recitationColumns,
    bundle.recitationExtras,
  );
  await replaceDerivedScores(bundle.nodes, scores);
}

export function derivedScoreStatements(nodes: GradeNode[], scores: StudentScore[]): SqlStatement[] {
  const ids = nodes
    .filter((node) => node.component_subtype === 'ATTENDANCE' || node.component_subtype === 'RECITATION')
    .map((node) => node.id);
  if (!ids.length) return [];
  const derived = scores.filter((score) => ids.includes(score.node_id) && score.raw_score !== null);
  const stamp = new Date().toISOString();
  return [
    ...ids.map((id) => ({ sql: 'DELETE FROM student_scores WHERE node_id = ?', params: [id] })),
    ...derived.map((score) => ({
      sql: 'INSERT INTO student_scores (student_id, node_id, raw_score, updated_at) VALUES (?, ?, ?, ?)',
      params: [score.student_id, score.node_id, score.raw_score, stamp],
    })),
  ];
}

export async function replaceDerivedScores(nodes: GradeNode[], scores: StudentScore[]): Promise<void> {
  await writeBatch(derivedScoreStatements(nodes, scores));
}

export async function createYear(name: string): Promise<AcademicYear> {
  const count = await rows('SELECT COUNT(*) AS c FROM academic_years');
  const year: AcademicYear = {
    id: uid(),
    name,
    is_active: num(count[0]?.c) === 0,
    archived: false,
    created_at: new Date().toISOString(),
  };
  await run('INSERT INTO academic_years (id, name, is_active, created_at) VALUES (?, ?, ?, ?)', [
    year.id,
    year.name,
    year.is_active ? 1 : 0,
    year.created_at,
  ]);
  return year;
}

export async function deleteYear(id: string): Promise<void> {
  await run('DELETE FROM academic_years WHERE id = ?', [id]);
}

export async function setYearArchived(id: string, archived: boolean): Promise<void> {
  await transaction(async () => {
    await run('UPDATE academic_years SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
    if (archived) {
      const active = await rows('SELECT id FROM academic_years WHERE id = ? AND is_active = 1', [id]);
      if (!active.length) return;
      await run('UPDATE academic_years SET is_active = 0 WHERE id = ?', [id]);
      const next = await rows('SELECT id FROM academic_years WHERE archived = 0 ORDER BY name LIMIT 1');
      if (next[0]) await run('UPDATE academic_years SET is_active = 1 WHERE id = ?', [text(next[0].id)]);
      return;
    }
    const active = await rows('SELECT id FROM academic_years WHERE is_active = 1 AND archived = 0 LIMIT 1');
    if (!active.length) await run('UPDATE academic_years SET is_active = 1 WHERE id = ?', [id]);
  });
}

export async function setClassArchived(id: string, archived: boolean): Promise<void> {
  await run('UPDATE classes SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
}

export async function setActiveYear(id: string): Promise<void> {
  await transaction(async () => {
    await run('UPDATE academic_years SET is_active = 0');
    await run('UPDATE academic_years SET is_active = 1 WHERE id = ?', [id]);
  });
}

export async function replaceTerms(yearId: string, terms: { name: string; weight: number }[]): Promise<AcademicTerm[]> {
  const existing = (await rows('SELECT * FROM academic_terms WHERE academic_year_id = ? ORDER BY order_index', [yearId])).map(mapTerm);
  const created: AcademicTerm[] = [];
  await transaction(async () => {
    const keep = Math.min(existing.length, terms.length);
    for (let index = 0; index < keep; index += 1) {
      const current = existing[index];
      const next = terms[index];
      if (!current || !next) continue;
      await run('UPDATE academic_terms SET name = ?, weight_percentage = ?, order_index = ? WHERE id = ?', [
        next.name,
        next.weight,
        index,
        current.id,
      ]);
      created.push({ ...current, name: next.name, order_index: index, weight_percentage: next.weight });
    }
    for (let index = existing.length; index < terms.length; index += 1) {
      const next = terms[index];
      if (!next) continue;
      const term: AcademicTerm = {
        id: uid(),
        academic_year_id: yearId,
        name: next.name,
        order_index: index,
        weight_percentage: next.weight,
      };
      await run(
        'INSERT INTO academic_terms (id, academic_year_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
        [term.id, term.academic_year_id, term.name, term.order_index, term.weight_percentage],
      );
      created.push(term);
    }
    for (const extra of existing.slice(terms.length)) {
      const used = await rows('SELECT id FROM classes WHERE term_id = ?', [extra.id]);
      if (used.length) {
        throw new Error(`${extra.name} still has classes. Remove those classes before using fewer semesters.`);
      }
      await run('DELETE FROM academic_terms WHERE id = ?', [extra.id]);
    }
  });
  return created;
}

export async function addTerm(yearId: string, name: string): Promise<AcademicTerm> {
  const maxRow = await rows('SELECT COALESCE(MAX(order_index), -1) AS m FROM academic_terms WHERE academic_year_id = ?', [yearId]);
  const term: AcademicTerm = {
    id: uid(),
    academic_year_id: yearId,
    name,
    order_index: num(maxRow[0]?.m, -1) + 1,
    weight_percentage: 0,
  };
  await run(
    'INSERT INTO academic_terms (id, academic_year_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
    [term.id, term.academic_year_id, term.name, term.order_index, term.weight_percentage],
  );
  return term;
}

export async function updateTerm(id: string, name: string, weight: number): Promise<void> {
  await run('UPDATE academic_terms SET name = ?, weight_percentage = ? WHERE id = ?', [name, weight, id]);
}

export async function deleteTerm(id: string): Promise<void> {
  await transaction(async () => {
    const classRows = await rows('SELECT id FROM classes WHERE term_id = ?', [id]);
    for (const row of classRows) await purgeClass(text(row.id));
    await run('DELETE FROM academic_terms WHERE id = ?', [id]);
  });
}

export async function createClass(input: NewClassInput, tableId: string | null): Promise<string> {
  const classId = uid();
  const slots = sortSlots(input.slots);
  const days = slots.map((slot) => slot.day);
  await transaction(async () => {
    await run(
      `INSERT INTO classes (
        id, term_id, subject_code, subject_title, section, schedule_days, schedule_slots, start_date, end_date, active_grade_scale_id,
        course_id, program_id, year_section_id, instructor_id, transmutation_group_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        classId,
        input.term_id,
        input.subject_code,
        input.subject_title,
        input.section,
        JSON.stringify(days),
        JSON.stringify(slots),
        input.start_date,
        input.end_date,
        input.active_grade_scale_id,
        input.course_id ?? null,
        input.program_id ?? null,
        input.year_section_id ?? null,
        input.instructor_id ?? null,
        input.transmutation_group_id ?? null,
      ],
    );
    await insertClassStructure(classId, tableId, input.template_id);
    for (const date of generateRegularDates(input.start_date, input.end_date, days)) {
      await insertSession({
        id: uid(),
        class_id: classId,
        session_date: date,
        session_type: 'REGULAR',
        topic_note: '',
        is_locked: false,
        pinned: false,
        cancellation_reason_id: null,
        grading_period_id: null,
        ...slotTiming(slotForDate(slots, date)),
      });
    }
    for (const legend of defaultLegends(classId, maxMeetingHours(slots))) await insertLegend(legend);
  });
  await migrateOfferings();
  await ensureGradingPeriods(classId);
  if (input.grading_period_count && input.grading_period_count > 1) {
    await applyGradingPeriodTemplate(classId, input.grading_period_count);
    await copyCategoriesAcrossPeriods(classId);
  }
  await assignUnsetSessionPeriods(classId);
  return classId;
}

async function insertClassStructure(classId: string, tableId: string | null, templateId?: string | null): Promise<void> {
  if (templateId === 'custom') return;
  const nodes = templateId ? await templateNodes(templateId) : [];
  if (nodes.length) {
    const idMap = new Map<string, string>();
    for (const node of nodes.filter((item) => item.node_type === 'CATEGORY')) {
      const id = uid();
      idMap.set(node.id, id);
      await insertNode({
        id,
        class_id: classId,
        parent_id: null,
        node_type: 'CATEGORY',
        component_subtype: 'GENERAL',
        title: node.title,
        weight_percentage: node.weight_percentage,
        max_score: node.max_score,
        computation_mode: node.computation_mode,
        transmutation_table_id: tableId,
        is_locked: false,
        order_index: node.order_index,
        contribution_mode: 'CUSTOM',
        group_id: null,
      });
    }
    for (const node of nodes.filter((item) => item.node_type === 'COMPONENT')) {
      await insertNode({
        id: uid(),
        class_id: classId,
        parent_id: idMap.get(node.parent_id ?? '') ?? null,
        node_type: 'COMPONENT',
        component_subtype: node.component_subtype,
        title: node.title,
        weight_percentage: node.weight_percentage,
        max_score: node.max_score,
        computation_mode: node.computation_mode,
        transmutation_table_id: null,
        is_locked: false,
        order_index: node.order_index,
        contribution_mode: 'CUSTOM',
        group_id: null,
      });
    }
    return;
  }
  for (let categoryIndex = 0; categoryIndex < DEFAULT_TEMPLATE.length; categoryIndex += 1) {
    const category = DEFAULT_TEMPLATE[categoryIndex];
    const categoryId = uid();
    await insertNode({
      id: categoryId,
      class_id: classId,
      parent_id: null,
      node_type: 'CATEGORY',
      component_subtype: 'GENERAL',
      title: category.title,
      weight_percentage: category.weight,
      max_score: 100,
      computation_mode: 'SUM_THEN_TRANSMUTE',
      transmutation_table_id: tableId,
      is_locked: false,
      order_index: categoryIndex,
      contribution_mode: 'CUSTOM',
      group_id: null,
    });
    for (let itemIndex = 0; itemIndex < category.children.length; itemIndex += 1) {
      const item = category.children[itemIndex];
      await insertNode({
        id: uid(),
        class_id: classId,
        parent_id: categoryId,
        node_type: 'COMPONENT',
        component_subtype: item.subtype,
        title: item.title,
        weight_percentage: item.weight,
        max_score: item.max,
        computation_mode: 'SUM_THEN_TRANSMUTE',
        transmutation_table_id: null,
        is_locked: false,
        order_index: itemIndex,
        contribution_mode: 'CUSTOM',
        group_id: null,
      });
    }
  }
}

async function copyCategoriesAcrossPeriods(classId: string): Promise<void> {
  const periods = await listGradingPeriods(classId);
  if (periods.length < 2) return;
  const nodes = (await rows('SELECT * FROM grade_nodes WHERE class_id = ? ORDER BY order_index', [classId])).map(mapNode);
  const groups = (await rows(
    `SELECT component_groups.* FROM component_groups
     JOIN grade_nodes ON grade_nodes.id = component_groups.category_id
     WHERE grade_nodes.class_id = ?`,
    [classId],
  )).map(mapComponentGroup);
  const homeId = periods[0]?.id;
  const categories = nodes.filter((node) => node.node_type === 'CATEGORY' && node.grading_period_id === homeId);
  if (!categories.length) return;
  await transaction(async () => {
    for (const period of periods.slice(1)) {
      if (nodes.some((node) => node.node_type === 'CATEGORY' && node.grading_period_id === period.id)) continue;
      for (const category of categories) {
        const categoryId = uid();
        await insertNode({ ...category, id: categoryId, grading_period_id: period.id });
        const groupIds = new Map<string, string>();
        for (const group of groups.filter((item) => item.category_id === category.id)) {
          const groupId = uid();
          groupIds.set(group.id, groupId);
          await insertComponentGroup({ ...group, id: groupId, category_id: categoryId });
        }
        for (const component of nodes.filter((node) => node.parent_id === category.id)) {
          await insertNode({
            ...component,
            id: uid(),
            parent_id: categoryId,
            group_id: component.group_id ? groupIds.get(component.group_id) ?? null : null,
          });
        }
      }
    }
  });
}

export async function updateClass(cls: ClassRecord): Promise<void> {
  const slots = sortSlots(cls.slots);
  await run(
    `UPDATE classes SET term_id = ?, subject_code = ?, subject_title = ?, section = ?, schedule_days = ?, schedule_slots = ?, start_date = ?, end_date = ?, active_grade_scale_id = ?, course_id = ?, program_id = ?, year_section_id = ?, instructor_id = ?, transmutation_group_id = ?, signatories = ? WHERE id = ?`,
    [
      cls.term_id,
      cls.subject_code,
      cls.subject_title,
      cls.section,
      JSON.stringify(slots.map((slot) => slot.day)),
      JSON.stringify(slots),
      cls.start_date,
      cls.end_date,
      cls.active_grade_scale_id,
      cls.course_id,
      cls.program_id,
      cls.year_section_id,
      cls.instructor_id,
      cls.transmutation_group_id,
      JSON.stringify(cls.signatories ?? []),
      cls.id,
    ],
  );
  await healSessions(cls.id);
}

async function purgeClass(id: string): Promise<void> {
  await run('DELETE FROM record_locks WHERE class_id = ?', [id]);
  await run('DELETE FROM recitation_extra_points WHERE column_id IN (SELECT id FROM recitation_columns WHERE class_id = ?)', [id]);
  await run('DELETE FROM recitation_columns WHERE class_id = ?', [id]);
  await run('DELETE FROM attendance_records WHERE session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)', [id]);
  await run('DELETE FROM recitation_records WHERE session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)', [id]);
  await run('DELETE FROM class_sessions WHERE class_id = ?', [id]);
  await run('DELETE FROM student_scores WHERE node_id IN (SELECT id FROM grade_nodes WHERE class_id = ?)', [id]);
  await run('DELETE FROM grade_nodes WHERE class_id = ? AND parent_id IS NOT NULL', [id]);
  await run('DELETE FROM grade_nodes WHERE class_id = ?', [id]);
  await run('DELETE FROM student_notes WHERE class_id = ?', [id]);
  await run('DELETE FROM cancellation_reasons WHERE class_id = ?', [id]);
  await run('DELETE FROM session_omissions WHERE class_id = ?', [id]);
  await run('DELETE FROM attendance_legends WHERE class_id = ?', [id]);
  await run('DELETE FROM grading_periods WHERE class_id = ?', [id]);
  await run('DELETE FROM class_enrollments WHERE class_id = ?', [id]);
  await run('DELETE FROM classes WHERE id = ?', [id]);
}

export async function saveStudentNote(classId: string, studentId: string, body: string): Promise<void> {
  const trimmed = body.trim();
  if (!trimmed) {
    await run('DELETE FROM student_notes WHERE class_id = ? AND student_id = ?', [classId, studentId]);
    return;
  }
  await run(
    `INSERT INTO student_notes (class_id, student_id, body) VALUES (?, ?, ?)
     ON CONFLICT(class_id, student_id) DO UPDATE SET body = excluded.body`,
    [classId, studentId, trimmed],
  );
}

export async function deleteClass(id: string): Promise<void> {
  await transaction(async () => {
    await purgeClass(id);
  });
}

export async function addStudent(
  classId: string,
  input: Pick<Student, 'student_number' | 'last_name' | 'first_name' | 'middle_name'>,
): Promise<{ entry: RosterEntry; created: boolean } | { duplicate: true }> {
  return transaction(async () => {
    const existing = await rows('SELECT * FROM students WHERE student_number = ?', [input.student_number]);
    let student = existing[0] ? mapStudent(existing[0]) : null;
    let created = false;
    if (!student) {
      student = { id: uid(), ...input, middle_name: input.middle_name };
      await run(
        'INSERT INTO students (id, student_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?)',
        [student.id, student.student_number, student.last_name, student.first_name, student.middle_name],
      );
      created = true;
    }
    const enrolled = await rows('SELECT status FROM class_enrollments WHERE class_id = ? AND student_id = ?', [classId, student.id]);
    if (enrolled[0]) return { duplicate: true };
    await run('INSERT INTO class_enrollments (class_id, student_id, status) VALUES (?, ?, ?)', [classId, student.id, 'ACTIVE']);
    return { entry: { ...student, status: 'ACTIVE' }, created };
  });
}

export async function updateStudent(student: Student): Promise<void> {
  const taken = await rows('SELECT id FROM students WHERE student_number = ? AND id <> ?', [student.student_number, student.id]);
  if (taken[0]) throw new Error(`${student.student_number} belongs to another student.`);
  await run('UPDATE students SET student_number = ?, last_name = ?, first_name = ?, middle_name = ? WHERE id = ?', [
    student.student_number,
    student.last_name,
    student.first_name,
    student.middle_name,
    student.id,
  ]);
}

export async function setEnrollment(classId: string, studentId: string, status: 'ACTIVE' | 'DROPPED'): Promise<void> {
  await run('UPDATE class_enrollments SET status = ? WHERE class_id = ? AND student_id = ?', [status, classId, studentId]);
}

export async function removeEnrollment(classId: string, studentId: string): Promise<void> {
  await run('DELETE FROM record_locks WHERE class_id = ? AND student_id = ?', [classId, studentId]);
  await run('DELETE FROM class_enrollments WHERE class_id = ? AND student_id = ?', [classId, studentId]);
}

export async function importRoster(
  classId: string,
  people: Pick<Student, 'student_number' | 'last_name' | 'first_name' | 'middle_name'>[],
): Promise<ImportResult> {
  const result: ImportResult = { created: 0, enrolled: 0, skipped: 0, errors: [] };
  await transaction(async () => {
    for (const person of people) {
      if (!person.student_number || !person.last_name || !person.first_name) {
        result.skipped += 1;
        result.errors.push('A row is missing a student id, last name, or first name.');
        continue;
      }
      const existing = await rows('SELECT id FROM students WHERE student_number = ?', [person.student_number]);
      let studentId = text(existing[0]?.id);
      if (!studentId) {
        studentId = uid();
        await run(
          'INSERT INTO students (id, student_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?)',
          [studentId, person.student_number, person.last_name, person.first_name, person.middle_name],
        );
        result.created += 1;
      }
      const enrolled = await rows('SELECT status FROM class_enrollments WHERE class_id = ? AND student_id = ?', [classId, studentId]);
      if (enrolled[0]) {
        result.skipped += 1;
        continue;
      }
      await run('INSERT INTO class_enrollments (class_id, student_id, status) VALUES (?, ?, ?)', [classId, studentId, 'ACTIVE']);
      if (existing[0]) result.enrolled += 1;
    }
  });
  return result;
}

export async function writeScore(studentId: string, nodeId: string, raw: number | null, mark = ''): Promise<void> {
  const token = mark.trim();
  if (raw === null && !token) {
    await run('DELETE FROM student_scores WHERE student_id = ? AND node_id = ?', [studentId, nodeId]);
    return;
  }
  await run(
    `INSERT INTO student_scores (student_id, node_id, raw_score, raw_mark, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(student_id, node_id) DO UPDATE SET raw_score = excluded.raw_score, raw_mark = excluded.raw_mark, updated_at = excluded.updated_at`,
    [studentId, nodeId, raw, token, new Date().toISOString()],
  );
}

export async function insertGradeNode(node: GradeNode): Promise<void> {
  await insertNode(node);
}

export async function updateGradeNode(node: GradeNode): Promise<void> {
  await run(
    `UPDATE grade_nodes SET parent_id = ?, title = ?, weight_percentage = ?, max_score = ?, computation_mode = ?,
      transmutation_table_id = ?, is_locked = ?, order_index = ?, component_subtype = ?, icon = ?, grading_period_id = ?,
      contribution_mode = ?, group_id = ? WHERE id = ?`,
    [
      node.parent_id,
      node.title,
      node.weight_percentage,
      node.max_score,
      node.computation_mode,
      node.transmutation_table_id,
      node.is_locked ? 1 : 0,
      node.order_index,
      node.component_subtype,
      node.icon ?? '',
      node.grading_period_id ?? null,
      node.contribution_mode ?? 'CUSTOM',
      node.group_id ?? null,
      node.id,
    ],
  );
}

export async function insertComponentGroup(group: ComponentGroup): Promise<void> {
  await run(
    'INSERT INTO component_groups (id, category_id, title, weight_percentage, order_index) VALUES (?, ?, ?, ?, ?)',
    [group.id, group.category_id, group.title, group.weight_percentage, group.order_index],
  );
}

export async function updateComponentGroup(group: ComponentGroup): Promise<void> {
  await run(
    'UPDATE component_groups SET title = ?, weight_percentage = ?, order_index = ? WHERE id = ?',
    [group.title, group.weight_percentage, group.order_index, group.id],
  );
}

export async function deleteComponentGroup(id: string): Promise<void> {
  await transaction(async () => {
    await run('UPDATE grade_nodes SET group_id = NULL WHERE group_id = ?', [id]);
    await run('DELETE FROM component_groups WHERE id = ?', [id]);
  });
}

export async function deleteGradeNode(id: string): Promise<void> {
  await run('DELETE FROM grade_nodes WHERE id = ?', [id]);
}

const PERIOD_NAMES: Record<number, string[]> = {
  1: ['Whole semester'],
  2: ['Midterm', 'Final'],
  3: ['Prelims', 'Midterm', 'Finals'],
  4: ['Prelims', 'Midterm', 'Semi-finals', 'Finals'],
};

function mapPeriod(row: Record<string, unknown>): GradingPeriod {
  return {
    id: text(row.id),
    class_id: text(row.class_id),
    name: text(row.name),
    order_index: num(row.order_index),
    weight_percentage: num(row.weight_percentage, 100),
  };
}

export async function listGradingPeriods(classId: string): Promise<GradingPeriod[]> {
  return (await rows('SELECT * FROM grading_periods WHERE class_id = ? ORDER BY order_index', [classId])).map(mapPeriod);
}

async function periodForNewMeeting(classId: string, startDate: string, date: string): Promise<string | null> {
  const periods = await listGradingPeriods(classId);
  if (periods.length === 1) return periods[0]?.id ?? null;
  const label = weekLabel(startDate, date);
  const tagged = await rows('SELECT session_date, grading_period_id FROM class_sessions WHERE class_id = ? AND grading_period_id IS NOT NULL', [classId]);
  const match = tagged.find((row) => weekLabel(startDate, text(row.session_date)) === label);
  return match ? text(match.grading_period_id) : null;
}

export async function assignUnsetSessionPeriods(classId?: string): Promise<void> {
  const classes = classId
    ? await rows('SELECT id, start_date, session_periods_ready FROM classes WHERE id = ?', [classId])
    : await rows('SELECT id, start_date, session_periods_ready FROM classes');
  for (const row of classes) {
    if (num(row.session_periods_ready) === 1) continue;
    const currentId = text(row.id);
    const tagged = await rows('SELECT id FROM class_sessions WHERE class_id = ? AND grading_period_id IS NOT NULL LIMIT 1', [currentId]);
    if (tagged[0]) {
      await run('UPDATE classes SET session_periods_ready = 1 WHERE id = ?', [currentId]);
      continue;
    }
    const sessions = await rows('SELECT id, session_date FROM class_sessions WHERE class_id = ?', [currentId]);
    if (!sessions.length) {
      await run('UPDATE classes SET session_periods_ready = 1 WHERE id = ?', [currentId]);
      continue;
    }
    const periods = await listGradingPeriods(currentId);
    const plan = defaultPeriodForSessions(
      sessions.map((session) => ({ id: text(session.id), session_date: text(session.session_date) })),
      periods,
      text(row.start_date),
    );
    await transaction(async () => {
      for (const session of sessions) {
        await run('UPDATE class_sessions SET grading_period_id = ? WHERE id = ?', [plan[text(session.id)] ?? null, text(session.id)]);
      }
      await run('UPDATE classes SET session_periods_ready = 1 WHERE id = ?', [currentId]);
    });
    await refreshDerived(currentId);
  }
}

export async function ensureGradingPeriods(classId?: string): Promise<void> {
  const classes = classId ? [{ id: classId }] : await rows('SELECT id FROM classes');
  for (const cls of classes) {
    const classIdValue = text(cls.id);
    let periods = await rows('SELECT id FROM grading_periods WHERE class_id = ? ORDER BY order_index', [classIdValue]);
    if (!periods.length) {
      const id = uid();
      await run(
        'INSERT INTO grading_periods (id, class_id, name, order_index, weight_percentage) VALUES (?, ?, ?, 0, 100)',
        [id, classIdValue, 'Whole semester'],
      );
      periods = [{ id }];
    }
    await run(
      `UPDATE grade_nodes SET grading_period_id = ?
       WHERE class_id = ? AND parent_id IS NULL AND (grading_period_id IS NULL OR grading_period_id = '')`,
      [text(periods[0]?.id), classIdValue],
    );
  }
}

export async function applyGradingPeriodTemplate(classId: string, count: 1 | 2 | 3 | 4): Promise<void> {
  const names = PERIOD_NAMES[count];
  const weights = evenPercents(count);
  await ensureGradingPeriods(classId);
  const existing = await listGradingPeriods(classId);
  await transaction(async () => {
    const keep = Math.min(existing.length, names.length);
    for (let index = 0; index < keep; index += 1) {
      await run('UPDATE grading_periods SET name = ?, weight_percentage = ?, order_index = ? WHERE id = ?', [
        names[index],
        weights[index],
        index,
        existing[index]?.id,
      ]);
    }
    for (let index = existing.length; index < names.length; index += 1) {
      await run(
        'INSERT INTO grading_periods (id, class_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
        [uid(), classId, names[index], index, weights[index]],
      );
    }
    const home = existing[0]?.id;
    for (const period of existing.slice(names.length)) {
      if (home) await run('UPDATE grade_nodes SET grading_period_id = ? WHERE grading_period_id = ?', [home, period.id]);
      await run('DELETE FROM grading_periods WHERE id = ?', [period.id]);
    }
  });
}

export async function addGradingPeriod(classId: string, name: string): Promise<GradingPeriod> {
  await ensureGradingPeriods(classId);
  const existing = await listGradingPeriods(classId);
  const used = existing.reduce((sum, period) => sum + period.weight_percentage, 0);
  const period: GradingPeriod = {
    id: uid(),
    class_id: classId,
    name: name.trim() || 'Grading period',
    order_index: existing.length,
    weight_percentage: Math.max(0, Math.round((100 - used) * 100) / 100),
  };
  await run(
    'INSERT INTO grading_periods (id, class_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
    [period.id, period.class_id, period.name, period.order_index, period.weight_percentage],
  );
  return period;
}

export async function updateGradingPeriod(id: string, name: string, weight: number): Promise<void> {
  await run('UPDATE grading_periods SET name = ?, weight_percentage = ? WHERE id = ?', [name.trim() || 'Grading period', weight, id]);
}

export async function deleteGradingPeriod(id: string): Promise<void> {
  const found = await rows('SELECT class_id FROM grading_periods WHERE id = ?', [id]);
  const classId = text(found[0]?.class_id);
  if (!classId) return;
  const existing = await listGradingPeriods(classId);
  if (existing.length <= 1) throw new Error('A course keeps at least one grading period.');
  const home = existing.find((period) => period.id !== id) ?? existing[0];
  await transaction(async () => {
    await run('UPDATE grade_nodes SET grading_period_id = ? WHERE grading_period_id = ?', [home.id, id]);
    await run('UPDATE class_sessions SET grading_period_id = ? WHERE grading_period_id = ?', [home.id, id]);
    await run('UPDATE recitation_columns SET grading_period_id = ? WHERE grading_period_id = ?', [home.id, id]);
    await run('DELETE FROM grading_periods WHERE id = ?', [id]);
  });
}

export async function setNodeLocks(ids: string[], locked: boolean): Promise<void> {
  await transaction(async () => {
    for (const id of ids) await run('UPDATE grade_nodes SET is_locked = ? WHERE id = ?', [locked ? 1 : 0, id]);
  });
}

export async function writeAttendance(sessionId: string, studentId: string, status: AttendanceStatus | null): Promise<void> {
  if (status === null) {
    await run('DELETE FROM attendance_records WHERE session_id = ? AND student_id = ?', [sessionId, studentId]);
    return;
  }
  await run(
    `INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)
     ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status`,
    [sessionId, studentId, status],
  );
}

export async function writeRecitation(sessionId: string, studentId: string, points: number | null): Promise<void> {
  if (points === null) {
    await run('DELETE FROM recitation_records WHERE session_id = ? AND student_id = ?', [sessionId, studentId]);
    return;
  }
  await run(
    `INSERT INTO recitation_records (session_id, student_id, points) VALUES (?, ?, ?)
     ON CONFLICT(session_id, student_id) DO UPDATE SET points = excluded.points`,
    [sessionId, studentId, points],
  );
}

export async function insertRecitationColumn(column: RecitationColumn): Promise<void> {
  await run(
    'INSERT INTO recitation_columns (id, class_id, title, grading_period_id, order_index, is_locked) VALUES (?, ?, ?, ?, ?, ?)',
    [column.id, column.class_id, column.title, column.grading_period_id, column.order_index, column.is_locked ? 1 : 0],
  );
}

export async function renameRecitationColumn(id: string, title: string): Promise<void> {
  await run('UPDATE recitation_columns SET title = ? WHERE id = ?', [title, id]);
}

export async function deleteRecitationColumn(id: string): Promise<void> {
  await transaction(async () => {
    await run('DELETE FROM record_locks WHERE kind = ? AND record_id = ?', ['extra', id]);
    await run('DELETE FROM recitation_extra_points WHERE column_id = ?', [id]);
    await run('DELETE FROM recitation_columns WHERE id = ?', [id]);
  });
}

export async function setRecitationColumnPeriods(updates: { id: string; grading_period_id: string | null }[]): Promise<void> {
  await transaction(async () => {
    for (const update of updates) {
      await run('UPDATE recitation_columns SET grading_period_id = ? WHERE id = ?', [update.grading_period_id, update.id]);
    }
  });
}

export async function writeExtraRecitation(columnId: string, studentId: string, points: number | null): Promise<void> {
  if (points === null) {
    await run('DELETE FROM recitation_extra_points WHERE column_id = ? AND student_id = ?', [columnId, studentId]);
    return;
  }
  await run(
    `INSERT INTO recitation_extra_points (column_id, student_id, points) VALUES (?, ?, ?)
     ON CONFLICT(column_id, student_id) DO UPDATE SET points = excluded.points`,
    [columnId, studentId, points],
  );
}

export async function addSession(session: ClassSession): Promise<void> {
  await insertSession(session);
}

export async function deleteSession(id: string): Promise<void> {
  await run('DELETE FROM record_locks WHERE record_id = ? AND kind IN (?, ?)', [id, 'attendance', 'recitation']);
  await run('DELETE FROM class_sessions WHERE id = ?', [id]);
}

export async function addSessions(list: ClassSession[]): Promise<void> {
  await transaction(async () => {
    for (const session of list) await insertSession(session);
  });
}

export async function deleteSessions(ids: string[]): Promise<void> {
  await transaction(async () => {
    for (const id of ids) {
      await run('DELETE FROM record_locks WHERE record_id = ? AND kind IN (?, ?)', [id, 'attendance', 'recitation']);
      await run('DELETE FROM class_sessions WHERE id = ?', [id]);
    }
  });
}

export async function omitClassDates(classId: string, dates: string[]): Promise<void> {
  await transaction(async () => {
    for (const date of dates) {
      await run(
        'INSERT INTO session_omissions (class_id, session_date) VALUES (?, ?) ON CONFLICT(class_id, session_date) DO NOTHING',
        [classId, date],
      );
    }
  });
}

export async function clearOmissions(classId: string, dates: string[]): Promise<void> {
  await transaction(async () => {
    for (const date of dates) await run('DELETE FROM session_omissions WHERE class_id = ? AND session_date = ?', [classId, date]);
  });
}

export async function replaceCancellationReasons(classId: string, reasons: CancellationReason[]): Promise<void> {
  await transaction(async () => {
    await run('DELETE FROM cancellation_reasons WHERE class_id = ?', [classId]);
    for (const reason of reasons) {
      await run('INSERT INTO cancellation_reasons (id, class_id, label, sort_order) VALUES (?, ?, ?, ?)', [
        reason.id,
        classId,
        reason.label,
        reason.sort_order,
      ]);
    }
  });
}

export async function setRecordLock(classId: string, kind: 'attendance' | 'recitation' | 'extra', recordId: string, studentId: string, locked: boolean): Promise<void> {
  if (locked) {
    await run(
      `INSERT INTO record_locks (class_id, kind, record_id, student_id) VALUES (?, ?, ?, ?)
       ON CONFLICT(kind, record_id, student_id) DO NOTHING`,
      [classId, kind, recordId, studentId],
    );
    return;
  }
  await run('DELETE FROM record_locks WHERE kind = ? AND record_id = ? AND student_id = ?', [kind, recordId, studentId]);
}

export async function setSessionLock(id: string, locked: boolean): Promise<void> {
  await run('UPDATE class_sessions SET is_locked = ? WHERE id = ?', [locked ? 1 : 0, id]);
}

export async function setSessionPeriods(updates: { id: string; grading_period_id: string | null }[]): Promise<void> {
  await transaction(async () => {
    for (const update of updates) {
      await run('UPDATE class_sessions SET grading_period_id = ? WHERE id = ?', [update.grading_period_id, update.id]);
    }
  });
}

export async function replaceClassSlice(
  classId: string,
  slice: {
    nodes: GradeNode[];
    scores: StudentScore[];
    sessions: ClassSession[];
    attendance: AttendanceRecord[];
    recitation: RecitationRecord[];
    legends: AttendanceLegend[];
    componentGroups?: ComponentGroup[];
    recitationColumns?: RecitationColumn[];
    recitationExtras?: RecitationExtraPoint[];
    attendanceLocks?: { session_id: string; student_id: string }[];
    recitationLocks?: { session_id: string; student_id: string }[];
    extraLocks?: { column_id: string; student_id: string }[];
  },
): Promise<void> {
  const keptGroups = slice.componentGroups ?? (await rows(
    `SELECT component_groups.* FROM component_groups
     JOIN grade_nodes ON grade_nodes.id = component_groups.category_id
     WHERE grade_nodes.class_id = ?`,
    [classId],
  )).map(mapComponentGroup);
  const ordered = [
    ...slice.nodes.filter((node) => node.node_type === 'CATEGORY'),
    ...slice.nodes.filter((node) => node.node_type === 'COMPONENT'),
  ];
  await transaction(async () => {
    await run('DELETE FROM class_sessions WHERE class_id = ?', [classId]);
    await run(`DELETE FROM grade_nodes WHERE class_id = ? AND parent_id IS NOT NULL`, [classId]);
    await run('DELETE FROM grade_nodes WHERE class_id = ?', [classId]);
    for (const node of ordered) await insertNode(node);
    for (const group of keptGroups) {
      if (ordered.some((node) => node.id === group.category_id)) await insertComponentGroup(group);
    }
    for (const session of slice.sessions) await insertSession(session);
    for (const score of slice.scores) {
      if (score.raw_score === null && !score.raw_mark) continue;
      await run(
        'INSERT INTO student_scores (student_id, node_id, raw_score, raw_mark, updated_at) VALUES (?, ?, ?, ?, ?)',
        [score.student_id, score.node_id, score.raw_score, score.raw_mark ?? '', new Date().toISOString()],
      );
    }
    for (const record of slice.attendance) {
      await run('INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)', [
        record.session_id,
        record.student_id,
        record.status,
      ]);
    }
    for (const record of slice.recitation) {
      await run('INSERT INTO recitation_records (session_id, student_id, points) VALUES (?, ?, ?)', [
        record.session_id,
        record.student_id,
        record.points,
      ]);
    }
    if (slice.recitationColumns) {
      await run('DELETE FROM recitation_extra_points WHERE column_id IN (SELECT id FROM recitation_columns WHERE class_id = ?)', [classId]);
      await run('DELETE FROM recitation_columns WHERE class_id = ?', [classId]);
      for (const column of slice.recitationColumns) await insertRecitationColumn({ ...column, class_id: classId });
      for (const point of slice.recitationExtras ?? []) {
        await run('INSERT INTO recitation_extra_points (column_id, student_id, points) VALUES (?, ?, ?)', [
          point.column_id,
          point.student_id,
          point.points,
        ]);
      }
    }
    if (slice.attendanceLocks && slice.recitationLocks && slice.extraLocks) {
      await run('DELETE FROM record_locks WHERE class_id = ?', [classId]);
      for (const lock of slice.attendanceLocks) {
        await run('INSERT INTO record_locks (class_id, kind, record_id, student_id) VALUES (?, ?, ?, ?)', [classId, 'attendance', lock.session_id, lock.student_id]);
      }
      for (const lock of slice.recitationLocks) {
        await run('INSERT INTO record_locks (class_id, kind, record_id, student_id) VALUES (?, ?, ?, ?)', [classId, 'recitation', lock.session_id, lock.student_id]);
      }
      for (const lock of slice.extraLocks) {
        await run('INSERT INTO record_locks (class_id, kind, record_id, student_id) VALUES (?, ?, ?, ?)', [classId, 'extra', lock.column_id, lock.student_id]);
      }
    }
    await run('DELETE FROM attendance_legends WHERE class_id = ?', [classId]);
    for (const legend of slice.legends) await insertLegend({ ...legend, class_id: classId });
  });
}

export async function replaceLegends(classId: string, next: AttendanceLegend[], previous: AttendanceLegend[]): Promise<void> {
  const renamed = next.flatMap((legend) => {
    const prior = previous.find((item) => item.id === legend.id);
    return prior && prior.code !== legend.code ? [{ id: legend.id, from: prior.code, to: legend.code }] : [];
  });
  await transaction(async () => {
    for (const change of renamed) {
      await run(
        `UPDATE attendance_records SET status = ? WHERE status = ? AND session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)`,
        [`__legend_${change.id}`, change.from, classId],
      );
    }
    for (const change of renamed) {
      await run(
        `UPDATE attendance_records SET status = ? WHERE status = ? AND session_id IN (SELECT id FROM class_sessions WHERE class_id = ?)`,
        [change.to, `__legend_${change.id}`, classId],
      );
    }
    await run('DELETE FROM attendance_legends WHERE class_id = ?', [classId]);
    for (const legend of next) await insertLegend({ ...legend, class_id: classId });
  });
}

export async function saveTransmutation(
  table: TransmutationTable,
  ranges: TransmutationRange[],
  entries: { id: string; table_id: string; input_key: string; output_value: number; sort_order: number }[] = [],
): Promise<void> {
  await transaction(async () => {
    const existing = await rows('SELECT id FROM transmutation_tables WHERE id = ?', [table.id]);
    if (existing[0]) {
      await run(
        'UPDATE transmutation_tables SET group_id = ?, name = ?, method = ?, passing_base = ?, kind = ?, point_size = ? WHERE id = ?',
        [table.group_id, table.name, table.method, table.passing_base, table.kind, table.point_size, table.id],
      );
      await run('DELETE FROM transmutation_ranges WHERE table_id = ?', [table.id]);
      await run('DELETE FROM transmutation_entries WHERE table_id = ?', [table.id]);
    } else {
      await run(
        'INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin, kind, point_size) VALUES (?, ?, ?, ?, ?, 0, ?, ?)',
        [table.id, table.group_id, table.name, table.method, table.passing_base, table.kind, table.point_size],
      );
    }
    for (const range of ranges) {
      await run(
        'INSERT INTO transmutation_ranges (id, table_id, min_percentage, max_percentage, transmuted_value) VALUES (?, ?, ?, ?, ?)',
        [range.id, table.id, range.min_percentage, range.max_percentage, range.transmuted_value],
      );
    }
    for (const entry of entries) {
      await run(
        'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
        [entry.id, table.id, entry.input_key, entry.output_value, entry.sort_order],
      );
    }
  });
}

export async function deleteTransmutation(id: string): Promise<void> {
  await run('DELETE FROM transmutation_tables WHERE id = ? AND is_builtin = 0', [id]);
}

export async function addTransmutationGroup(name: string): Promise<TransmutationGroup> {
  const group = { id: uid(), name, is_builtin: false };
  await run('INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 0)', [group.id, group.name]);
  return group;
}

export async function saveScale(scale: GradeScale, ranges: GradeScaleRange[]): Promise<void> {
  await transaction(async () => {
    const existing = await rows('SELECT id FROM grade_scales WHERE id = ?', [scale.id]);
    if (existing[0]) {
      await run('UPDATE grade_scales SET name = ? WHERE id = ?', [scale.name, scale.id]);
      await run('DELETE FROM grade_scale_ranges WHERE scale_id = ?', [scale.id]);
    } else {
      await run('INSERT INTO grade_scales (id, name, is_builtin) VALUES (?, ?, 0)', [scale.id, scale.name]);
    }
    for (const range of ranges) {
      await run(
        `INSERT INTO grade_scale_ranges (id, scale_id, min_grade, max_grade, display_value, remark, is_passing)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [range.id, scale.id, range.min_grade, range.max_grade, range.display_value, range.remark, range.is_passing ? 1 : 0],
      );
    }
  });
}

export async function deleteScale(id: string): Promise<void> {
  await transaction(async () => {
    await run('UPDATE classes SET active_grade_scale_id = NULL WHERE active_grade_scale_id = ?', [id]);
    await run('DELETE FROM grade_scales WHERE id = ? AND is_builtin = 0', [id]);
  });
}

export async function siblingClassIds(classId: string): Promise<string[]> {
  const found = await rows(
    `SELECT other.id AS id
     FROM classes current
     JOIN academic_terms current_term ON current_term.id = current.term_id
     JOIN academic_terms other_term ON other_term.academic_year_id = current_term.academic_year_id
     JOIN classes other ON other.term_id = other_term.id
       AND other.subject_code = current.subject_code
       AND other.section = current.section
     WHERE current.id = ?
     ORDER BY other_term.order_index`,
    [classId],
  );
  return found.map((row) => text(row.id));
}

export interface BackupFile {
  version: 1;
  exported_at: string;
  reference: ReferenceData;
  students: Student[];
  enrollments: { class_id: string; student_id: string; status: 'ACTIVE' | 'DROPPED' }[];
  nodes: GradeNode[];
  scores: StudentScore[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  recitation: RecitationRecord[];
  recitationColumns?: RecitationColumn[];
  recitationExtras?: RecitationExtraPoint[];
  recordLocks?: { class_id: string; kind: 'attendance' | 'recitation' | 'extra'; record_id: string; student_id: string }[];
  legends?: AttendanceLegend[];
  cancellationReasons?: CancellationReason[];
  sessionOmissions?: { class_id: string; session_date: string }[];
  studentNotes?: StudentNote[];
  periods?: GradingPeriod[];
  componentGroups?: ComponentGroup[];
}

export async function exportBackup(): Promise<BackupFile> {
  const reference = await loadReference();
  const students = (await rows('SELECT * FROM students')).map(mapStudent);
  const enrollments = (await rows('SELECT * FROM class_enrollments')).map((row) => ({
    class_id: text(row.class_id),
    student_id: text(row.student_id),
    status: text(row.status) === 'DROPPED' ? 'DROPPED' as const : 'ACTIVE' as const,
  }));
  const nodes = (await rows('SELECT * FROM grade_nodes')).map(mapNode);
  const scores = (await rows('SELECT * FROM student_scores')).map(mapScore);
  const sessions = (await rows('SELECT * FROM class_sessions')).map(mapSession);
  const attendance = (await rows('SELECT * FROM attendance_records')).map((row) => ({
    session_id: text(row.session_id),
    student_id: text(row.student_id),
    status: text(row.status) as AttendanceStatus,
  }));
  const recitation = (await rows('SELECT * FROM recitation_records')).map((row) => ({
    session_id: text(row.session_id),
    student_id: text(row.student_id),
    points: num(row.points),
  }));
  const recitationColumns = (await rows('SELECT * FROM recitation_columns ORDER BY order_index')).map(mapRecitationColumn);
  const recitationExtras = (await rows('SELECT * FROM recitation_extra_points')).map((row) => ({
    column_id: text(row.column_id),
    student_id: text(row.student_id),
    points: num(row.points),
  }));
  const recordLocks = (await rows('SELECT * FROM record_locks')).map((row) => ({
    class_id: text(row.class_id),
    kind: text(row.kind) === 'recitation' || text(row.kind) === 'extra' ? text(row.kind) as 'recitation' | 'extra' : 'attendance' as const,
    record_id: text(row.record_id),
    student_id: text(row.student_id),
  }));
  const legends = (await rows('SELECT * FROM attendance_legends ORDER BY sort_order')).map(mapLegend);
  const cancellationReasons = (await rows('SELECT * FROM cancellation_reasons ORDER BY sort_order')).map(mapCancellationReason);
  const studentNotes = (await rows('SELECT class_id, student_id, body FROM student_notes')).map(mapStudentNote);
  const sessionOmissions = (await rows('SELECT class_id, session_date FROM session_omissions')).map((row) => ({
    class_id: text(row.class_id),
    session_date: text(row.session_date),
  }));
  const periods = (await rows('SELECT * FROM grading_periods ORDER BY order_index')).map(mapPeriod);
  const componentGroups = (await rows('SELECT * FROM component_groups ORDER BY order_index')).map(mapComponentGroup);
  return {
    version: 1,
    exported_at: new Date().toISOString(),
    reference,
    students,
    enrollments,
    nodes,
    scores,
    sessions,
    attendance,
    recitation,
    recitationColumns,
    recitationExtras,
    recordLocks,
    legends,
    cancellationReasons,
    studentNotes,
    sessionOmissions,
    periods,
    componentGroups,
  };
}

export async function importBackup(backup: BackupFile): Promise<void> {
  if (backup.version !== 1) throw new Error('This backup was made by a different version of Grade Sheet.');
  await run('PRAGMA foreign_keys = OFF');
  try {
    await transaction(async () => {
      for (const table of [
        'student_notes',
        'session_omissions',
        'cancellation_reasons',
        'record_locks',
        'recitation_extra_points',
        'recitation_columns',
        'recitation_records',
        'attendance_records',
        'attendance_legends',
        'student_scores',
        'class_sessions',
        'component_groups',
        'grade_nodes',
        'grading_periods',
        'class_enrollments',
        'students',
        'classes',
        'academic_terms',
        'academic_years',
        'transmutation_entries',
        'transmutation_ranges',
        'transmutation_tables',
        'transmutation_groups',
        'grade_scale_ranges',
        'grade_scales',
        'grade_template_nodes',
        'grade_templates',
        'year_sections',
        'courses',
        'programs',
        'instructors',
        'app_settings',
      ]) {
        await run(`DELETE FROM ${table}`);
      }
      await setSettingInside('school_name', backup.reference.schoolName);
      await setSettingInside('teacher_name', backup.reference.teacherName);
      await setSettingInside('logo_left', backup.reference.logoLeft ?? '');
      await setSettingInside('logo_right', backup.reference.logoRight ?? '');
      if (backup.reference.defaultGroupId) await setSettingInside('default_transmutation_group_id', backup.reference.defaultGroupId);
      if (backup.reference.defaultScaleId) await setSettingInside('default_grade_scale_id', backup.reference.defaultScaleId);
      if (backup.reference.defaultTemplateId) await setSettingInside('default_template_id', backup.reference.defaultTemplateId);
      for (const program of backup.reference.programs ?? []) {
        await run('INSERT INTO programs (id, code, name) VALUES (?, ?, ?)', [program.id, program.code, program.name]);
      }
      for (const course of backup.reference.courses ?? []) {
        await run('INSERT INTO courses (id, code, title, units) VALUES (?, ?, ?, ?)', [course.id, course.code, course.title, course.units]);
      }
      for (const section of backup.reference.yearSections ?? []) {
        await run('INSERT INTO year_sections (id, program_id, year_level, section) VALUES (?, ?, ?, ?)', [
          section.id,
          section.program_id,
          section.year_level,
          section.section,
        ]);
      }
      for (const instructor of backup.reference.instructors ?? []) {
        await run('INSERT INTO instructors (id, name) VALUES (?, ?)', [instructor.id, instructor.name]);
      }
      for (const year of backup.reference.years) {
        await run('INSERT INTO academic_years (id, name, is_active, archived, created_at) VALUES (?, ?, ?, ?, ?)', [
          year.id,
          year.name,
          year.is_active ? 1 : 0,
          year.archived ? 1 : 0,
          year.created_at || new Date().toISOString(),
        ]);
      }
      for (const term of backup.reference.terms) {
        await run(
          'INSERT INTO academic_terms (id, academic_year_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
          [term.id, term.academic_year_id, term.name, term.order_index, term.weight_percentage],
        );
      }
      for (const group of backup.reference.groups) {
        await run('INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, ?)', [
          group.id,
          group.name,
          group.is_builtin ? 1 : 0,
        ]);
      }
      for (const table of backup.reference.tables) {
        await run(
          'INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin, kind, point_size) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [table.id, table.group_id, table.name, table.method, table.passing_base, table.is_builtin ? 1 : 0, table.kind ?? 'PERCENT', table.point_size ?? null],
        );
      }
      for (const range of backup.reference.ranges) {
        await run(
          'INSERT INTO transmutation_ranges (id, table_id, min_percentage, max_percentage, transmuted_value) VALUES (?, ?, ?, ?, ?)',
          [range.id, range.table_id, range.min_percentage, range.max_percentage, range.transmuted_value],
        );
      }
      for (const entry of backup.reference.entries ?? []) {
        await run(
          'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
          [entry.id, entry.table_id, entry.input_key, entry.output_value, entry.sort_order],
        );
      }
      for (const template of backup.reference.templates ?? []) {
        await run('INSERT INTO grade_templates (id, name, is_builtin) VALUES (?, ?, ?)', [template.id, template.name, template.is_builtin ? 1 : 0]);
      }
      for (const node of backup.reference.templateNodes ?? []) {
        await run(
          `INSERT INTO grade_template_nodes (
            id, template_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, order_index
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [node.id, node.template_id, node.parent_id, node.node_type, node.component_subtype, node.title, node.weight_percentage, node.max_score, node.computation_mode, node.order_index],
        );
      }
      for (const scale of backup.reference.scales) {
        await run('INSERT INTO grade_scales (id, name, is_builtin) VALUES (?, ?, ?)', [scale.id, scale.name, scale.is_builtin ? 1 : 0]);
      }
      for (const range of backup.reference.scaleRanges) {
        await run(
          'INSERT INTO grade_scale_ranges (id, scale_id, min_grade, max_grade, display_value, remark, is_passing) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [range.id, range.scale_id, range.min_grade, range.max_grade, range.display_value, range.remark, range.is_passing ? 1 : 0],
        );
      }
      for (const student of backup.students) {
        await run('INSERT INTO students (id, student_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?)', [
          student.id,
          student.student_number,
          student.last_name,
          student.first_name,
          student.middle_name,
        ]);
      }
      for (const cls of backup.reference.classes) {
        await run(
          `INSERT INTO classes (
            id, term_id, subject_code, subject_title, section, schedule_days, schedule_slots, start_date, end_date, active_grade_scale_id,
            course_id, program_id, year_section_id, instructor_id, transmutation_group_id, signatories, archived
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cls.id,
            cls.term_id,
            cls.subject_code,
            cls.subject_title,
            cls.section,
            JSON.stringify(cls.slots?.length ? cls.slots.map((slot) => slot.day) : cls.schedule_days ?? []),
            JSON.stringify(cls.slots?.length ? cls.slots : parseSlots('[]', cls.schedule_days ?? [])),
            cls.start_date,
            cls.end_date,
            cls.active_grade_scale_id,
            cls.course_id ?? null,
            cls.program_id ?? null,
            cls.year_section_id ?? null,
            cls.instructor_id ?? null,
            cls.transmutation_group_id ?? null,
            JSON.stringify(cls.signatories ?? []),
            cls.archived ? 1 : 0,
          ],
        );
      }
      const importedLegends = backup.legends ?? [];
      if (importedLegends.length) {
        for (const legend of importedLegends) await insertLegend(legend);
      } else {
        for (const cls of backup.reference.classes) {
          const slots = cls.slots?.length ? sortSlots(cls.slots) : parseSlots('[]', cls.schedule_days ?? []);
          for (const legend of defaultLegends(cls.id, maxMeetingHours(slots))) await insertLegend(legend);
        }
      }
      for (const enrollment of backup.enrollments) {
        await run('INSERT INTO class_enrollments (class_id, student_id, status) VALUES (?, ?, ?)', [
          enrollment.class_id,
          enrollment.student_id,
          enrollment.status,
        ]);
      }
      for (const period of backup.periods ?? []) {
        await run(
          'INSERT INTO grading_periods (id, class_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)',
          [period.id, period.class_id, period.name, period.order_index, period.weight_percentage],
        );
      }
      for (const node of backup.nodes.filter((item) => item.parent_id === null)) await insertNode(node);
      for (const node of backup.nodes.filter((item) => item.parent_id !== null)) await insertNode(node);
      for (const group of backup.componentGroups ?? []) await insertComponentGroup(group);
      for (const session of backup.sessions) await insertSession(session);
      for (const note of backup.studentNotes ?? []) {
        await run(
          'INSERT INTO student_notes (class_id, student_id, body) VALUES (?, ?, ?)',
          [note.class_id, note.student_id, note.body],
        );
      }
      for (const reason of backup.cancellationReasons ?? []) {
        await run('INSERT INTO cancellation_reasons (id, class_id, label, sort_order) VALUES (?, ?, ?, ?)', [
          reason.id,
          reason.class_id,
          reason.label,
          reason.sort_order,
        ]);
      }
      for (const omission of backup.sessionOmissions ?? []) {
        await run('INSERT INTO session_omissions (class_id, session_date) VALUES (?, ?)', [omission.class_id, omission.session_date]);
      }
      for (const score of backup.scores) {
        if (score.raw_score === null && !score.raw_mark) continue;
        await run('INSERT INTO student_scores (student_id, node_id, raw_score, raw_mark, updated_at) VALUES (?, ?, ?, ?, ?)', [
          score.student_id,
          score.node_id,
          score.raw_score,
          score.raw_mark ?? '',
          new Date().toISOString(),
        ]);
      }
      for (const record of backup.attendance) {
        await run('INSERT INTO attendance_records (session_id, student_id, status) VALUES (?, ?, ?)', [
          record.session_id,
          record.student_id,
          record.status,
        ]);
      }
      for (const record of backup.recitation) {
        await run('INSERT INTO recitation_records (session_id, student_id, points) VALUES (?, ?, ?)', [
          record.session_id,
          record.student_id,
          record.points,
        ]);
      }
      for (const column of backup.recitationColumns ?? []) await insertRecitationColumn(column);
      for (const point of backup.recitationExtras ?? []) {
        await run('INSERT INTO recitation_extra_points (column_id, student_id, points) VALUES (?, ?, ?)', [
          point.column_id,
          point.student_id,
          point.points,
        ]);
      }
      for (const lock of backup.recordLocks ?? []) {
        await run('INSERT INTO record_locks (class_id, kind, record_id, student_id) VALUES (?, ?, ?, ?)', [
          lock.class_id,
          lock.kind,
          lock.record_id,
          lock.student_id,
        ]);
      }
    });
  } finally {
    await run('PRAGMA foreign_keys = ON');
  }
  await migrateOfferings();
  await ensureGradingPeriods();
  await assignUnsetSessionPeriods();
}

async function setSettingInside(key: string, value: string) {
  await run(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}
