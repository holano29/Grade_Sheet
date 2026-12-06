import { create } from 'zustand';
import { temporal } from 'zundo';
import { createDemoClass } from '../db/demo';
import {
  addGradingPeriod,
  addSession,
  addStudent,
  addTerm,
  addTransmutationGroup,
  applyGradingPeriodTemplate,
  createClass,
  createYear,
  deleteClass,
  deleteComponentGroup,
  deleteGradingPeriod,
  deleteGradeNode,
  deleteScale,
  deleteRecitationColumn,
  deleteSession,
  deleteTerm,
  deleteTransmutation,
  deleteYear,
  exportBackup,
  healSessions,
  importBackup,
  importRoster,
  initDatabase,
  insertComponentGroup,
  insertRecitationColumn,
  insertGradeNode,
  loadClassBundle,
  loadReference,
  removeEnrollment,
  renameRecitationColumn,
  replaceClassSlice,
  replaceDerivedScores,
  replaceLegends,
  replaceTerms,
  saveScale,
  saveTransmutation,
  setActiveYear,
  setClassArchived,
  setEnrollment,
  setNodeLocks,
  setRecitationColumnPeriods,
  setRecordLock,
  setSessionLock,
  setSessionPeriods,
  setSetting,
  setYearArchived,
  siblingClassIds,
  transaction,
  updateClass,
  updateComponentGroup,
  updateGradingPeriod,
  updateGradeNode,
  updateStudent,
  updateTerm,
  writeAttendance,
  writeExtraRecitation,
  writeRecitation,
  writeScore,
  type BackupFile,
} from '../db/database';
import {
  applyGradeTemplate,
  deleteCourse,
  deleteInstructor,
  deleteProgram,
  deleteTemplate,
  deleteTransmutationGroup,
  deleteYearSection,
  importGradeRepresentation,
  importTransmutationGroup,
  renameTransmutationGroup,
  replaceTemplate,
  saveCourse,
  saveInstructor,
  saveProgram,
  saveStructureTemplate,
  saveYearSection,
} from '../db/offerings';
import { buildExport, type ExportBundle, type ThemeName } from '../engine/exportEngine';
import {
  categoriesOf,
  computeClass,
  descendants,
  syncDerivedScores,
  weightCheck,
} from '../engine/gradeCalculator';
import { hoursBetween, scheduleLabel, weekLabel } from '../engine/scheduleGenerator';
import {
  groupFile,
  groupFromCsv,
  groupFromExcel,
  groupFromJson,
  groupToCsv,
  groupToExcel,
  groupToJson,
  scaleFile,
  scaleFromCsv,
  scaleFromExcel,
  scaleFromJson,
  scaleToCsv,
  scaleToExcel,
  scaleToJson,
} from '../engine/tableExchange';
import { saveBytes, pickBytes, pickTextFile } from '../lib/files';
import { evenPercents, slug, uid } from '../lib/format';
import type {
  AcademicTerm,
  AcademicYear,
  AttendanceRecord,
  AttendanceLegend,
  AttendanceStatus,
  ClassRecord,
  ClassSession,
  ComponentGroup,
  ContributionMode,
  Course,
  GradeNode,
  GradingPeriod,
  GradeScale,
  GradeScaleRange,
  GradeTemplate,
  GradeTemplateNode,
  Instructor,
  Program,
  NewClassInput,
  ReferenceData,
  RecitationColumn,
  RecitationExtraPoint,
  RecitationRecord,
  RosterEntry,
  Student,
  StudentScore,
  TransmutationEntry,
  TransmutationRange,
  TransmutationTable,
  YearSection,
} from '../types';

interface ConfirmRequest {
  message: string;
  confirmLabel: string;
  resolve: (accepted: boolean) => void;
}

interface HistorySlice {
  nodes: GradeNode[];
  componentGroups: ComponentGroup[];
  scores: StudentScore[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  recitation: RecitationRecord[];
  recitationColumns: RecitationColumn[];
  recitationExtras: RecitationExtraPoint[];
  attendanceLocks: { session_id: string; student_id: string }[];
  recitationLocks: { session_id: string; student_id: string }[];
  extraLocks: { column_id: string; student_id: string }[];
  legends: AttendanceLegend[];
}

interface GradeState extends ReferenceData {
  ready: boolean;
  booting: boolean;
  bootError: string | null;
  flash: string | null;
  confirm: ConfirmRequest | null;
  activeClassId: string | null;
  classRecord: ClassRecord | null;
  term: AcademicTerm | null;
  year: AcademicYear | null;
  roster: RosterEntry[];
  nodes: GradeNode[];
  componentGroups: ComponentGroup[];
  periods: GradingPeriod[];
  scores: StudentScore[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  recitation: RecitationRecord[];
  recitationColumns: RecitationColumn[];
  recitationExtras: RecitationExtraPoint[];
  attendanceLocks: { session_id: string; student_id: string }[];
  recitationLocks: { session_id: string; student_id: string }[];
  extraLocks: { column_id: string; student_id: string }[];
  legends: AttendanceLegend[];
  init: () => Promise<void>;
  answer: (accepted: boolean) => void;
  dismissFlash: () => void;
  openClass: (classId: string) => Promise<void>;
  createYear: (name: string) => Promise<void>;
  deleteYear: (id: string) => Promise<void>;
  archiveYear: (id: string) => Promise<void>;
  restoreYear: (id: string) => Promise<void>;
  activateYear: (id: string) => Promise<void>;
  applyTermPreset: (yearId: string, preset: 'single' | 'semesters' | 'trimesters' | 'quarters') => Promise<void>;
  addBlankTerm: (yearId: string, name: string) => Promise<void>;
  editTerm: (id: string, name: string, weight: number) => Promise<void>;
  removeTerm: (id: string) => Promise<void>;
  createClass: (input: NewClassInput) => Promise<string | null>;
  editClass: (input: ClassRecord) => Promise<void>;
  removeClass: (id: string) => Promise<void>;
  archiveClass: (id: string) => Promise<void>;
  restoreClass: (id: string) => Promise<void>;
  loadDemo: () => Promise<string | null>;
  addRosterStudent: (input: Pick<Student, 'student_number' | 'last_name' | 'first_name' | 'middle_name'>) => Promise<void>;
  importRosterRows: (people: Pick<Student, 'student_number' | 'last_name' | 'first_name' | 'middle_name'>[]) => Promise<void>;
  editStudent: (student: Student) => Promise<boolean>;
  setStudentStatus: (studentId: string, status: 'ACTIVE' | 'DROPPED') => Promise<void>;
  removeStudent: (studentId: string) => Promise<void>;
  addCategory: (title: string, periodId?: string) => Promise<void>;
  applyPeriodTemplate: (count: 1 | 2 | 3 | 4) => Promise<void>;
  addPeriod: (name: string) => Promise<void>;
  editPeriod: (id: string, name: string, weight: number) => Promise<void>;
  removePeriod: (id: string) => Promise<void>;
  addComponent: (categoryId: string, title: string, subtype: GradeNode['component_subtype'], maxScore: number) => Promise<void>;
  editNode: (node: GradeNode) => Promise<void>;
  removeNode: (id: string) => Promise<void>;
  moveNode: (id: string, direction: -1 | 1) => Promise<void>;
  reparent: (componentId: string, categoryId: string) => Promise<void>;
  toggleLock: (id: string) => Promise<void>;
  distribute: (parentId: string | null) => Promise<void>;
  setContributionMode: (categoryId: string, mode: ContributionMode) => Promise<void>;
  addComponentGroup: (categoryId: string, title: string) => Promise<void>;
  saveComponentGroup: (group: ComponentGroup) => Promise<void>;
  removeComponentGroup: (id: string) => Promise<void>;
  setScore: (studentId: string, nodeId: string, raw: number | null, mark?: string) => Promise<void>;
  setScores: (updates: { studentId: string; nodeId: string; raw: number | null; mark?: string }[]) => Promise<number>;
  setRecitations: (updates: { sessionId: string; studentId: string; points: number | null }[], extras?: { columnId: string; studentId: string; points: number | null }[]) => Promise<number>;
  setAttendance: (sessionId: string, studentId: string, status: AttendanceStatus | null) => Promise<void>;
  setRecitation: (sessionId: string, studentId: string, points: number | null) => Promise<void>;
  setExtraRecitation: (columnId: string, studentId: string, points: number | null) => Promise<void>;
  addRecitationColumn: (title: string, periodId: string | null) => Promise<void>;
  renameExtraColumn: (id: string, title: string) => Promise<void>;
  removeRecitationColumn: (id: string) => Promise<void>;
  setExtraColumnPeriods: (columnIds: string[], periodId: string | null) => Promise<void>;
  toggleAttendanceLock: (sessionId: string, studentId: string) => Promise<void>;
  toggleRecitationLock: (sessionId: string, studentId: string) => Promise<void>;
  toggleExtraLock: (columnId: string, studentId: string) => Promise<void>;
  saveLegends: (legends: AttendanceLegend[]) => Promise<boolean>;
  addMakeup: (date: string, note: string, start: string, end: string, room: string) => Promise<void>;
  setMeetingPeriods: (sessionIds: string[], periodId: string | null) => Promise<void>;
  removeSession: (id: string) => Promise<void>;
  toggleSessionLock: (id: string) => Promise<void>;
  saveTable: (table: TransmutationTable, ranges: TransmutationRange[], entries?: TransmutationEntry[]) => Promise<void>;
  removeTable: (id: string) => Promise<void>;
  addGroup: (name: string) => Promise<void>;
  saveGradeScale: (scale: GradeScale, ranges: GradeScaleRange[]) => Promise<void>;
  removeGradeScale: (id: string) => Promise<void>;
  saveProfile: (schoolName: string, teacherName: string) => Promise<void>;
  saveLogos: (logoLeft: string, logoRight: string) => Promise<void>;
  saveDefaults: (groupId: string, scaleId: string, templateId: string) => Promise<void>;
  saveProgram: (program: Program) => Promise<void>;
  removeProgram: (id: string) => Promise<void>;
  saveCourse: (course: Course) => Promise<void>;
  removeCourse: (id: string) => Promise<void>;
  saveYearSection: (section: YearSection) => Promise<void>;
  removeYearSection: (id: string) => Promise<void>;
  saveInstructor: (instructor: Instructor) => Promise<void>;
  removeInstructor: (id: string) => Promise<void>;
  renameGroup: (id: string, name: string) => Promise<void>;
  removeGroup: (id: string) => Promise<void>;
  exportGroup: (id: string, format: 'csv' | 'json' | 'xlsx') => Promise<void>;
  importGroup: (format: 'csv' | 'json' | 'xlsx') => Promise<void>;
  exportScale: (id: string, format: 'csv' | 'json' | 'xlsx') => Promise<void>;
  importScale: (format: 'csv' | 'json' | 'xlsx') => Promise<void>;
  saveTemplate: (template: GradeTemplate, nodes: GradeTemplateNode[]) => Promise<void>;
  removeTemplate: (id: string) => Promise<void>;
  applyTemplate: (templateId: string) => Promise<void>;
  saveCurrentTemplate: (name: string) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  downloadBackup: () => Promise<void>;
  restoreBackup: () => Promise<void>;
  exportGrades: (options: { scope: 'term' | 'year'; format: 'xlsx' | 'pdf'; theme: ThemeName }) => Promise<boolean>;
}

const emptyReference: ReferenceData = {
  schoolName: '',
  teacherName: '',
  logoLeft: '',
  logoRight: '',
  defaultGroupId: '',
  defaultScaleId: '',
  defaultTemplateId: '',
  years: [],
  terms: [],
  classes: [],
  programs: [],
  courses: [],
  yearSections: [],
  instructors: [],
  groups: [],
  tables: [],
  ranges: [],
  entries: [],
  scales: [],
  scaleRanges: [],
  templates: [],
  templateNodes: [],
};

let booting = false;
let flashTimer = 0;

function flash(message: string) {
  useGradeStore.setState({ flash: message });
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    if (useGradeStore.getState().flash === message) useGradeStore.setState({ flash: null });
  }, 4200);
}

function ask(
  set: (partial: Partial<GradeState>) => void,
  message: string,
  confirmLabel = 'Continue',
): Promise<boolean> {
  return new Promise((resolve) => {
    set({
      confirm: {
        message,
        confirmLabel,
        resolve: (accepted) => {
          set({ confirm: null });
          resolve(accepted);
        },
      },
    });
  });
}

function nodeById(nodes: GradeNode[], id: string) {
  return nodes.find((node) => node.id === id);
}

function lockMessage(nodes: GradeNode[], id: string): string | null {
  const node = nodeById(nodes, id);
  if (!node) return 'That item is no longer in this class.';
  if (node.is_locked) return `"${node.title}" is locked.`;
  if (node.parent_id) {
    const parent = nodeById(nodes, node.parent_id);
    if (parent?.is_locked) return `"${parent.title}" is locked. Unlock the category before editing this item.`;
  }
  return null;
}

function scoreSignature(scores: StudentScore[]): string {
  return scores
    .map((score) => `${score.student_id}|${score.node_id}|${score.raw_score}|${score.raw_mark ?? ''}`)
    .sort()
    .join(';');
}

function clearClass(): Pick<GradeState, 'activeClassId' | 'classRecord' | 'term' | 'year' | 'roster' | 'nodes' | 'componentGroups' | 'periods' | 'scores' | 'sessions' | 'attendance' | 'recitation' | 'recitationColumns' | 'recitationExtras' | 'attendanceLocks' | 'recitationLocks' | 'extraLocks' | 'legends'> {
  return {
    activeClassId: null,
    classRecord: null,
    term: null,
    year: null,
    roster: [],
    nodes: [],
    componentGroups: [],
    periods: [],
    scores: [],
    sessions: [],
    attendance: [],
    recitation: [],
    recitationColumns: [],
    recitationExtras: [],
    attendanceLocks: [],
    recitationLocks: [],
    extraLocks: [],
    legends: [],
  };
}

async function refreshReference(set: (partial: Partial<GradeState>) => void) {
  set(await loadReference());
}

function historyApi() {
  return useGradeStore.temporal.getState();
}

function pauseAndClear(update: () => void) {
  const temporal = historyApi();
  temporal.pause();
  update();
  temporal.clear();
  temporal.resume();
}

function derivedScores(
  state: Pick<GradeState, 'roster' | 'nodes' | 'attendance' | 'recitation' | 'scores' | 'sessions' | 'legends' | 'recitationColumns' | 'recitationExtras'>,
  patch: Partial<Pick<GradeState, 'nodes' | 'attendance' | 'recitation' | 'scores' | 'sessions' | 'legends' | 'recitationColumns' | 'recitationExtras'>> = {},
): StudentScore[] {
  return syncDerivedScores(
    state.roster,
    patch.nodes ?? state.nodes,
    patch.attendance ?? state.attendance,
    patch.recitation ?? state.recitation,
    patch.scores ?? state.scores,
    patch.sessions ?? state.sessions,
    patch.legends ?? state.legends,
    patch.recitationColumns ?? state.recitationColumns,
    patch.recitationExtras ?? state.recitationExtras,
  );
}

async function persistHistory() {
  const state = useGradeStore.getState();
  if (!state.activeClassId) return;
  await replaceClassSlice(state.activeClassId, {
    nodes: state.nodes,
    componentGroups: state.componentGroups,
    scores: state.scores,
    sessions: state.sessions,
    attendance: state.attendance,
    recitation: state.recitation,
    recitationColumns: state.recitationColumns,
    recitationExtras: state.recitationExtras,
    attendanceLocks: state.attendanceLocks,
    recitationLocks: state.recitationLocks,
    extraLocks: state.extraLocks,
    legends: state.legends,
  });
}

function makeBundle(state: GradeState, classId: string, bundle: {
  cls: ClassRecord;
  term: AcademicTerm;
  year: AcademicYear;
  roster: RosterEntry[];
  nodes: GradeNode[];
  componentGroups: ComponentGroup[];
  periods: GradingPeriod[];
  scores: StudentScore[];
  sessions: ClassSession[];
  attendance: AttendanceRecord[];
  legends: AttendanceLegend[];
}): ExportBundle {
  const scaleRanges = state.scaleRanges.filter((range) => range.scale_id === bundle.cls.active_grade_scale_id);
  const students = bundle.roster.filter((student) => student.status === 'ACTIVE');
  return {
    yearName: bundle.year.name,
    termName: bundle.term.name,
    termWeight: bundle.term.weight_percentage,
    termOrder: bundle.term.order_index,
    subjectCode: bundle.cls.subject_code,
    subjectTitle: bundle.cls.subject_title,
    section: bundle.cls.section,
    schedule: scheduleLabel(bundle.cls.slots),
    schoolName: state.schoolName,
    teacherName: state.instructors.find((item) => item.id === bundle.cls.instructor_id)?.name || state.teacherName,
    programName: state.programs.find((item) => item.id === bundle.cls.program_id)?.name ?? '',
    periods: [...bundle.periods].sort((a, b) => a.order_index - b.order_index),
    signatories: bundle.cls.signatories ?? [],
    classId,
    students,
    nodes: bundle.nodes,
    sessions: bundle.sessions,
    attendance: bundle.attendance,
    legends: bundle.legends,
    scaleRanges,
    results: computeClass(students, classId, bundle.nodes, bundle.scores, state.tables, state.ranges, scaleRanges, {
      entries: state.entries,
      groupId: bundle.cls.transmutation_group_id,
      periods: bundle.periods,
      componentGroups: bundle.componentGroups,
    }),
  };
}

const presets = {
  single: [{ name: 'Semester', weight: 100 }],
  semesters: [
    { name: '1st Semester', weight: 50 },
    { name: '2nd Semester', weight: 50 },
  ],
  trimesters: ['1st Trimester', '2nd Trimester', '3rd Trimester'].map((name, index) => ({
    name,
    weight: evenPercents(3)[index] ?? 0,
  })),
  quarters: ['Quarter 1', 'Quarter 2', 'Quarter 3', 'Quarter 4'].map((name, index) => ({
    name,
    weight: evenPercents(4)[index] ?? 0,
  })),
};

export const useGradeStore = create<GradeState>()(
  temporal(
    (set, get) => ({
      ...emptyReference,
      ready: false,
      booting: false,
      bootError: null,
      flash: null,
      confirm: null,
      ...clearClass(),
      init: async () => {
        if (get().ready || booting) return;
        booting = true;
        set({ booting: true, bootError: null });
        try {
          await initDatabase();
          set({ ...(await loadReference()), ready: true, booting: false });
        } catch (error) {
          booting = false;
          set({
            booting: false,
            ready: false,
            bootError: error instanceof Error ? error.message : 'The grade book could not be opened.',
          });
        }
      },
      answer: (accepted) => get().confirm?.resolve(accepted),
      dismissFlash: () => set({ flash: null }),
      openClass: async (classId) => {
        try {
          await healSessions(classId);
          const loaded = await loadClassBundle(classId);
          if (!loaded) {
            flash('That class could not be opened.');
            return;
          }
          const derived = syncDerivedScores(
            loaded.roster,
            loaded.nodes,
            loaded.attendance,
            loaded.recitation,
            loaded.scores,
            loaded.sessions,
            loaded.legends,
            loaded.recitationColumns,
            loaded.recitationExtras,
          );
          const bundle = scoreSignature(derived) === scoreSignature(loaded.scores) ? loaded : { ...loaded, scores: derived };
          if (bundle !== loaded) await replaceDerivedScores(bundle.nodes, bundle.scores);
          pauseAndClear(() =>
            set({
              activeClassId: classId,
              classRecord: bundle.cls,
              term: bundle.term,
              year: bundle.year,
              roster: bundle.roster,
              nodes: bundle.nodes,
              componentGroups: bundle.componentGroups,
              periods: bundle.periods,
              scores: bundle.scores,
              sessions: bundle.sessions,
              attendance: bundle.attendance,
              recitation: bundle.recitation,
              recitationColumns: bundle.recitationColumns,
              recitationExtras: bundle.recitationExtras,
              attendanceLocks: bundle.attendanceLocks,
              recitationLocks: bundle.recitationLocks,
              extraLocks: bundle.extraLocks,
              legends: bundle.legends,
            }),
          );
        } catch (error) {
          flash(error instanceof Error ? error.message : 'That class could not be opened.');
        }
      },
      createYear: async (name) => {
        await createYear(name.trim());
        await refreshReference(set);
      },
      deleteYear: async (id) => {
        const year = get().years.find((item) => item.id === id);
        const accepted = await ask(set, `Delete ${year?.name ?? 'this year'} and every class inside it?`, 'Delete year');
        if (!accepted) return;
        await deleteYear(id);
        if (get().year?.id === id) pauseAndClear(() => set(clearClass()));
        await refreshReference(set);
      },
      archiveYear: async (id) => {
        const year = get().years.find((item) => item.id === id);
        const accepted = await ask(set, `Archive ${year?.name ?? 'this year'}? Its classes stay saved, and the year can be restored from Archived classes.`, 'Archive year');
        if (!accepted) return;
        await setYearArchived(id, true);
        const openTerm = get().term;
        if (openTerm?.academic_year_id === id) pauseAndClear(() => set(clearClass()));
        await refreshReference(set);
        flash(`Archived ${year?.name ?? 'the year'}.`);
      },
      restoreYear: async (id) => {
        const year = get().years.find((item) => item.id === id);
        await setYearArchived(id, false);
        await refreshReference(set);
        flash(`Restored ${year?.name ?? 'the year'}.`);
      },
      activateYear: async (id) => {
        await setActiveYear(id);
        await refreshReference(set);
      },
      applyTermPreset: async (yearId, preset) => {
        try {
          await replaceTerms(yearId, presets[preset]);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The semesters could not be changed.');
        }
      },
      addBlankTerm: async (yearId, name) => {
        await addTerm(yearId, name.trim());
        await refreshReference(set);
      },
      editTerm: async (id, name, weight) => {
        await updateTerm(id, name.trim(), weight);
        await refreshReference(set);
        if (get().term?.id === id) set({ term: get().terms.find((term) => term.id === id) ?? get().term });
      },
      removeTerm: async (id) => {
        const term = get().terms.find((item) => item.id === id);
        const occupied = get().classes.some((cls) => cls.term_id === id);
        if (occupied) {
          const accepted = await ask(set, `Delete ${term?.name ?? 'this term'} and its classes?`, 'Delete term');
          if (!accepted) return;
        }
        await deleteTerm(id);
        if (get().term?.id === id) pauseAndClear(() => set(clearClass()));
        await refreshReference(set);
      },
      applyPeriodTemplate: async (count) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const accepted = await ask(set, 'Use this grading-period template? Categories in a period you remove move to the first period. Scores stay.', 'Apply template');
        if (!accepted) return;
        await applyGradingPeriodTemplate(classId, count);
        await get().openClass(classId);
      },
      addPeriod: async (name) => {
        const classId = get().activeClassId;
        if (!classId || !name.trim()) return;
        const period = await addGradingPeriod(classId, name);
        set({ periods: [...get().periods, period] });
      },
      editPeriod: async (id, name, weight) => {
        await updateGradingPeriod(id, name, weight);
        set({
          periods: get().periods.map((period) => (period.id === id ? { ...period, name: name.trim() || period.name, weight_percentage: weight } : period)),
        });
      },
      removePeriod: async (id) => {
        const classId = get().activeClassId;
        if (!classId) return;
        try {
          await deleteGradingPeriod(id);
          const loaded = await loadClassBundle(classId);
          if (loaded) {
            const scores = syncDerivedScores(
              loaded.roster,
              loaded.nodes,
              loaded.attendance,
              loaded.recitation,
              loaded.scores,
              loaded.sessions,
              loaded.legends,
              loaded.recitationColumns,
              loaded.recitationExtras,
            );
            await replaceDerivedScores(loaded.nodes, scores);
            set({
              periods: loaded.periods,
              nodes: loaded.nodes,
              componentGroups: loaded.componentGroups,
              sessions: loaded.sessions,
              recitationColumns: loaded.recitationColumns,
              scores,
            });
          }
        } catch (error) {
          flash(error instanceof Error ? error.message : 'That grading period could not be removed.');
        }
      },
      createClass: async (input) => {
        try {
          const inGroup = get().tables.filter((item) => item.group_id === input.transmutation_group_id);
          const table = inGroup.find((item) => item.kind === 'PERCENT')
            ?? (input.transmutation_group_id ? undefined : get().tables.find((item) => item.name === 'DepEd 60-to-75 Base') ?? get().tables[0]);
          const id = await createClass(input, table?.id ?? null);
          await refreshReference(set);
          return id;
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The class could not be created.');
          return null;
        }
      },
      editClass: async (input) => {
        await updateClass(input);
        await refreshReference(set);
        if (get().activeClassId === input.id) await get().openClass(input.id);
      },
      removeClass: async (id) => {
        const cls = get().classes.find((item) => item.id === id);
        const accepted = await ask(set, `Delete ${cls?.subject_code ?? 'this class'} ${cls?.section ?? ''}?`, 'Delete class');
        if (!accepted) return;
        await deleteClass(id);
        if (get().activeClassId === id) pauseAndClear(() => set(clearClass()));
        await refreshReference(set);
      },
      archiveClass: async (id) => {
        const cls = get().classes.find((item) => item.id === id);
        const label = `${cls?.subject_code ?? 'This class'} ${cls?.section ?? ''}`.trim();
        const accepted = await ask(set, `Archive ${label}? The grade record stays saved and can be restored from Archived classes.`, 'Archive class');
        if (!accepted) return;
        await setClassArchived(id, true);
        if (get().activeClassId === id) pauseAndClear(() => set(clearClass()));
        await refreshReference(set);
        flash(`Archived ${label}.`);
      },
      restoreClass: async (id) => {
        const cls = get().classes.find((item) => item.id === id);
        const label = `${cls?.subject_code ?? 'The class'} ${cls?.section ?? ''}`.trim();
        await setClassArchived(id, false);
        await refreshReference(set);
        flash(`Restored ${label}.`);
      },
      loadDemo: async () => {
        try {
          const id = await createDemoClass();
          await refreshReference(set);
          return id;
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The demo class could not be created.');
          return null;
        }
      },
      addRosterStudent: async (input) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const result = await addStudent(classId, input);
        if ('duplicate' in result) {
          flash(`${input.student_number} is already on this roster.`);
          return;
        }
        set({ roster: [...get().roster, result.entry] });
      },
      importRosterRows: async (people) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const result = await importRoster(classId, people);
        const bundle = await loadClassBundle(classId);
        if (bundle) set({ roster: bundle.roster });
        flash(`Added ${result.created}, enrolled ${result.enrolled} existing, skipped ${result.skipped}.`);
      },
      editStudent: async (student) => {
        try {
          await updateStudent(student);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The student could not be saved.');
          return false;
        }
        set({
          roster: get().roster.map((entry) => (entry.id === student.id ? { ...entry, ...student } : entry)),
        });
        return true;
      },
      setStudentStatus: async (studentId, status) => {
        const classId = get().activeClassId;
        if (!classId) return;
        await setEnrollment(classId, studentId, status);
        set({
          roster: get().roster.map((entry) => (entry.id === studentId ? { ...entry, status } : entry)),
        });
      },
      removeStudent: async (studentId) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const student = get().roster.find((entry) => entry.id === studentId);
        const accepted = await ask(set, `Remove ${student ? student.last_name : 'this student'} from the class?`, 'Remove');
        if (!accepted) return;
        await removeEnrollment(classId, studentId);
        set({ roster: get().roster.filter((entry) => entry.id !== studentId) });
      },
      addCategory: async (title, periodId) => {
        const state = get();
        if (!state.activeClassId) return;
        const siblings = categoriesOf(state.nodes, state.activeClassId).filter((node) => !periodId || node.grading_period_id === periodId);
        const used = Math.round(siblings.reduce((sum, node) => sum + node.weight_percentage, 0) * 100) / 100;
        const table = siblings.find((node) => node.transmutation_table_id)?.transmutation_table_id
          ?? categoriesOf(state.nodes, state.activeClassId).find((node) => node.transmutation_table_id)?.transmutation_table_id
          ?? state.tables[0]?.id
          ?? null;
        const node: GradeNode = {
          id: uid(),
          class_id: state.activeClassId,
          parent_id: null,
          node_type: 'CATEGORY',
          component_subtype: 'GENERAL',
          title: title.trim(),
          weight_percentage: Math.max(0, Math.round((100 - used) * 100) / 100),
          max_score: 100,
          computation_mode: 'SUM_THEN_TRANSMUTE',
          transmutation_table_id: table,
          is_locked: false,
          order_index: siblings.length,
          grading_period_id: periodId || state.periods[0]?.id || null,
          contribution_mode: 'CUSTOM',
          group_id: null,
        };
        await insertGradeNode(node);
        set({ nodes: [...state.nodes, node] });
      },
      addComponent: async (categoryId, title, subtype, maxScore) => {
        const state = get();
        const blocked = lockMessage(state.nodes, categoryId);
        if (blocked) {
          flash(blocked);
          return;
        }
        const category = nodeById(state.nodes, categoryId);
        if (!category || !state.activeClassId) return;
        const siblings = state.nodes.filter((node) => node.parent_id === categoryId);
        const check = weightCheck(state.nodes, state.activeClassId, categoryId);
        const node: GradeNode = {
          id: uid(),
          class_id: state.activeClassId,
          parent_id: categoryId,
          node_type: 'COMPONENT',
          component_subtype: subtype,
          title: title.trim(),
          weight_percentage: Math.max(0, check.remaining),
          max_score: maxScore,
          computation_mode: category.computation_mode,
          transmutation_table_id: null,
          is_locked: false,
          order_index: siblings.length,
          contribution_mode: 'CUSTOM',
          group_id: null,
        };
        await insertGradeNode(node);
        set({ nodes: [...get().nodes, node] });
        if (category.contribution_mode === 'EQUAL') await get().distribute(categoryId);
      },
      editNode: async (node) => {
        const blocked = lockMessage(get().nodes, node.id);
        if (blocked) {
          flash(blocked);
          return;
        }
        await updateGradeNode(node);
        set({ nodes: get().nodes.map((item) => (item.id === node.id ? node : item)) });
      },
      removeNode: async (id) => {
        const state = get();
        const blocked = lockMessage(state.nodes, id);
        if (blocked) {
          flash(blocked);
          return;
        }
        const node = nodeById(state.nodes, id);
        if (!node) return;
        const kids = descendants(state.nodes, id);
        if (kids.some((child) => child.is_locked)) {
          flash('Unlock the items inside this category before deleting it.');
          return;
        }
        const accepted = await ask(set, `Delete "${node.title}"? Recorded scores on it will be removed.`, 'Delete');
        if (!accepted) return;
        await deleteGradeNode(id);
        const removed = new Set([id, ...kids.map((child) => child.id)]);
        set({
          nodes: get().nodes.filter((item) => !removed.has(item.id)),
          scores: get().scores.filter((score) => !removed.has(score.node_id)),
          componentGroups: node.node_type === 'CATEGORY'
            ? get().componentGroups.filter((group) => group.category_id !== id)
            : get().componentGroups,
        });
        if (node.parent_id && nodeById(get().nodes, node.parent_id)?.contribution_mode === 'EQUAL') {
          await get().distribute(node.parent_id);
        }
      },
      moveNode: async (id, direction) => {
        const state = get();
        const node = nodeById(state.nodes, id);
        if (!node) return;
        if (node.is_locked) {
          flash(`"${node.title}" is locked.`);
          return;
        }
        const siblings = state.nodes
          .filter((item) => item.class_id === node.class_id && item.parent_id === node.parent_id)
          .sort((a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title));
        const index = siblings.findIndex((item) => item.id === id);
        const target = index + direction;
        if (target < 0 || target >= siblings.length) return;
        if (siblings[target]?.is_locked) {
          flash(`"${siblings[target].title}" is locked.`);
          return;
        }
        const next = siblings.slice();
        const [moved] = next.splice(index, 1);
        if (!moved) return;
        next.splice(target, 0, moved);
        const updated = next.map((item, order) => ({ ...item, order_index: order }));
        await transaction(async () => {
          for (const item of updated) await updateGradeNode(item);
        });
        const byId = new Map(updated.map((item) => [item.id, item]));
        set({ nodes: get().nodes.map((item) => byId.get(item.id) ?? item) });
      },
      reparent: async (componentId, categoryId) => {
        const state = get();
        const blocked = lockMessage(state.nodes, componentId);
        if (blocked) {
          flash(blocked);
          return;
        }
        const component = nodeById(state.nodes, componentId);
        const category = nodeById(state.nodes, categoryId);
        if (!component || component.node_type !== 'COMPONENT' || !category || category.node_type !== 'CATEGORY') return;
        if (category.is_locked) {
          flash(`"${category.title}" is locked.`);
          return;
        }
        if (component.parent_id === categoryId) return;
        const order = state.nodes.filter((node) => node.parent_id === categoryId).length;
        const next = { ...component, parent_id: categoryId, order_index: order, group_id: null };
        await updateGradeNode(next);
        set({ nodes: get().nodes.map((node) => (node.id === componentId ? next : node)) });
        flash(`Moved ${component.title} to ${category.title}.`);
      },
      toggleLock: async (id) => {
        const state = get();
        const node = nodeById(state.nodes, id);
        if (!node) return;
        if (node.is_locked) {
          if (node.parent_id) {
            const parent = nodeById(state.nodes, node.parent_id);
            if (parent?.is_locked) {
              const accepted = await ask(
                set,
                `Unlock "${parent.title}" so "${node.title}" can be edited? Other locked items stay locked.`,
                'Unlock',
              );
              if (!accepted) return;
              await setNodeLocks([parent.id, node.id], false);
              set({
                nodes: get().nodes.map((item) =>
                  item.id === parent.id || item.id === node.id ? { ...item, is_locked: false } : item,
                ),
              });
              return;
            }
          }
          const kids = node.node_type === 'CATEGORY' ? descendants(state.nodes, node.id) : [];
          if (kids.length) {
            const accepted = await ask(set, `Unlock "${node.title}" and everything inside it?`, 'Unlock');
            if (!accepted) return;
          }
          const ids = [node.id, ...kids.map((child) => child.id)];
          await setNodeLocks(ids, false);
          set({ nodes: get().nodes.map((item) => (ids.includes(item.id) ? { ...item, is_locked: false } : item)) });
          return;
        }
        const ids = [node.id, ...descendants(state.nodes, node.id).map((child) => child.id)];
        await setNodeLocks(ids, true);
        set({ nodes: get().nodes.map((item) => (ids.includes(item.id) ? { ...item, is_locked: true } : item)) });
      },
      distribute: async (parentId) => {
        const state = get();
        if (!state.activeClassId) return;
        if (parentId) {
          const parent = nodeById(state.nodes, parentId);
          if (parent?.is_locked) {
            flash(`"${parent.title}" is locked.`);
            return;
          }
        }
        const groups = parentId || !state.periods.length
          ? [state.nodes.filter((node) => node.class_id === state.activeClassId && node.parent_id === parentId)]
          : state.periods.map((period, index) => state.nodes.filter((node) => {
            if (node.class_id !== state.activeClassId || node.parent_id !== null) return false;
            return node.grading_period_id ? node.grading_period_id === period.id : index === 0;
          }));
        const updated: GradeNode[] = [];
        for (const siblings of groups) {
          const locked = siblings.filter((node) => node.is_locked);
          const open = siblings.filter((node) => !node.is_locked);
          const used = locked.reduce((sum, node) => sum + node.weight_percentage, 0);
          if (!open.length) continue;
          if (used > 100) {
            flash('Locked items already add up to more than 100%.');
            return;
          }
          const shares = evenPercents(open.length, Math.round((100 - used) * 100) / 100);
          updated.push(...open.map((node, index) => ({ ...node, weight_percentage: shares[index] ?? 0 })));
        }
        if (!updated.length) {
          flash('Every item in this group is locked.');
          return;
        }
        await transaction(async () => {
          for (const node of updated) await updateGradeNode(node);
        });
        const byId = new Map(updated.map((node) => [node.id, node]));
        set({ nodes: get().nodes.map((node) => byId.get(node.id) ?? node) });
      },
      setContributionMode: async (categoryId, mode) => {
        const state = get();
        const blocked = lockMessage(state.nodes, categoryId);
        if (blocked) {
          flash(blocked);
          return;
        }
        const category = nodeById(state.nodes, categoryId);
        if (!category || category.node_type !== 'CATEGORY') return;
        const next = { ...category, contribution_mode: mode };
        await updateGradeNode(next);
        set({ nodes: get().nodes.map((node) => (node.id === categoryId ? next : node)) });
        if (mode === 'EQUAL') await get().distribute(categoryId);
      },
      addComponentGroup: async (categoryId, title) => {
        const state = get();
        const blocked = lockMessage(state.nodes, categoryId);
        if (blocked) {
          flash(blocked);
          return;
        }
        const name = title.trim();
        if (!name) return;
        const siblings = state.componentGroups.filter((group) => group.category_id === categoryId);
        const used = Math.round(siblings.reduce((sum, group) => sum + group.weight_percentage, 0) * 100) / 100;
        const group: ComponentGroup = {
          id: uid(),
          category_id: categoryId,
          title: name,
          weight_percentage: Math.max(0, Math.round((100 - used) * 100) / 100),
          order_index: siblings.length,
        };
        await insertComponentGroup(group);
        set({ componentGroups: [...get().componentGroups, group] });
      },
      saveComponentGroup: async (group) => {
        const category = nodeById(get().nodes, group.category_id);
        if (category?.is_locked) {
          flash(`"${category.title}" is locked.`);
          return;
        }
        const next = {
          ...group,
          title: group.title.trim() || 'Group',
          weight_percentage: Number.isFinite(group.weight_percentage) ? group.weight_percentage : 0,
        };
        await updateComponentGroup(next);
        set({ componentGroups: get().componentGroups.map((item) => (item.id === group.id ? next : item)) });
      },
      removeComponentGroup: async (id) => {
        const state = get();
        const group = state.componentGroups.find((item) => item.id === id);
        if (!group) return;
        const blocked = lockMessage(state.nodes, group.category_id);
        if (blocked) {
          flash(blocked);
          return;
        }
        const accepted = await ask(set, `Delete the group "${group.title}"? Its components stay in the category and are no longer averaged together.`, 'Delete group');
        if (!accepted) return;
        await deleteComponentGroup(id);
        set({
          componentGroups: get().componentGroups.filter((item) => item.id !== id),
          nodes: get().nodes.map((node) => (node.group_id === id ? { ...node, group_id: null } : node)),
        });
      },
      setScore: async (studentId, nodeId, raw, mark = '') => {
        const blocked = lockMessage(get().nodes, nodeId);
        if (blocked) {
          flash(blocked);
          return;
        }
        const node = nodeById(get().nodes, nodeId);
        if (node?.component_subtype === 'ATTENDANCE') {
          flash('Attendance is recorded on the Attendance page.');
          return;
        }
        if (node?.component_subtype === 'RECITATION') {
          flash('Recitation is recorded on the Recitation page.');
          return;
        }
        await writeScore(studentId, nodeId, raw, mark);
        const scores = get().scores.filter((score) => !(score.student_id === studentId && score.node_id === nodeId));
        if (raw !== null || mark.trim()) scores.push({ student_id: studentId, node_id: nodeId, raw_score: raw, raw_mark: mark.trim() });
        set({ scores });
      },
      setScores: async (updates) => {
        const accepted = updates.filter((update) => {
          if (lockMessage(get().nodes, update.nodeId)) return false;
          const node = nodeById(get().nodes, update.nodeId);
          return Boolean(node) && node?.component_subtype !== 'ATTENDANCE' && node?.component_subtype !== 'RECITATION';
        });
        if (!accepted.length) {
          flash('Those scores stay on their own page, or the component is locked.');
          return 0;
        }
        await transaction(async () => {
          for (const update of accepted) await writeScore(update.studentId, update.nodeId, update.raw, update.mark ?? '');
        });
        let scores = get().scores;
        for (const update of accepted) {
          const mark = (update.mark ?? '').trim();
          scores = scores.filter((score) => !(score.student_id === update.studentId && score.node_id === update.nodeId));
          if (update.raw !== null || mark) scores.push({ student_id: update.studentId, node_id: update.nodeId, raw_score: update.raw, raw_mark: mark });
        }
        set({ scores });
        flash(`Recorded ${accepted.length} score${accepted.length === 1 ? '' : 's'}.`);
        return accepted.length;
      },
      setRecitations: async (updates, extras = []) => {
        const accepted = updates.filter((update) => {
          const session = get().sessions.find((item) => item.id === update.sessionId);
          const lockedRecord = get().recitationLocks.some((lock) => lock.session_id === update.sessionId && lock.student_id === update.studentId);
          return session && !session.is_locked && !lockedRecord;
        });
        const extraAccepted = extras.filter((update) => {
          const column = get().recitationColumns.some((item) => item.id === update.columnId);
          const lockedRecord = get().extraLocks.some((lock) => lock.column_id === update.columnId && lock.student_id === update.studentId);
          return column && !lockedRecord;
        });
        if (!accepted.length && !extraAccepted.length) {
          flash(updates.length ? 'Those meetings or records are locked.' : 'Those columns or records are locked.');
          return 0;
        }
        await transaction(async () => {
          for (const update of accepted) await writeRecitation(update.sessionId, update.studentId, update.points);
          for (const update of extraAccepted) await writeExtraRecitation(update.columnId, update.studentId, update.points);
        });
        let recitation = get().recitation;
        for (const update of accepted) {
          recitation = recitation.filter((record) => !(record.session_id === update.sessionId && record.student_id === update.studentId));
          if (update.points !== null) recitation.push({ session_id: update.sessionId, student_id: update.studentId, points: update.points });
        }
        let recitationExtras = get().recitationExtras;
        for (const update of extraAccepted) {
          recitationExtras = recitationExtras.filter((point) => !(point.column_id === update.columnId && point.student_id === update.studentId));
          if (update.points !== null) recitationExtras.push({ column_id: update.columnId, student_id: update.studentId, points: update.points });
        }
        const recorded = accepted.length + extraAccepted.length;
        const scores = derivedScores(get(), { recitation, recitationExtras });
        await replaceDerivedScores(get().nodes, scores);
        set({ recitation, recitationExtras, scores });
        flash(`Recorded ${recorded} score${recorded === 1 ? '' : 's'}.`);
        return recorded;
      },
      setAttendance: async (sessionId, studentId, status) => {
        const session = get().sessions.find((item) => item.id === sessionId);
        if (session?.is_locked) {
          flash('This meeting is locked.');
          return;
        }
        if (get().attendanceLocks.some((lock) => lock.session_id === sessionId && lock.student_id === studentId)) {
          flash('This attendance record is locked.');
          return;
        }
        await writeAttendance(sessionId, studentId, status);
        const attendance = get().attendance.filter((record) => !(record.session_id === sessionId && record.student_id === studentId));
        if (status) attendance.push({ session_id: sessionId, student_id: studentId, status });
        const scores = derivedScores(get(), { attendance });
        await replaceDerivedScores(get().nodes, scores);
        set({ attendance, scores });
      },
      setRecitation: async (sessionId, studentId, points) => {
        const session = get().sessions.find((item) => item.id === sessionId);
        if (session?.is_locked) {
          flash('This meeting is locked.');
          return;
        }
        if (get().recitationLocks.some((lock) => lock.session_id === sessionId && lock.student_id === studentId)) {
          flash('This recitation record is locked.');
          return;
        }
        await writeRecitation(sessionId, studentId, points);
        const recitation = get().recitation.filter((record) => !(record.session_id === sessionId && record.student_id === studentId));
        if (points !== null) recitation.push({ session_id: sessionId, student_id: studentId, points });
        const scores = derivedScores(get(), { recitation });
        await replaceDerivedScores(get().nodes, scores);
        set({ recitation, scores });
      },
      setExtraRecitation: async (columnId, studentId, points) => {
        if (!get().recitationColumns.some((column) => column.id === columnId)) return;
        if (get().extraLocks.some((lock) => lock.column_id === columnId && lock.student_id === studentId)) {
          flash('This recitation record is locked.');
          return;
        }
        await writeExtraRecitation(columnId, studentId, points);
        const recitationExtras = get().recitationExtras.filter((point) => !(point.column_id === columnId && point.student_id === studentId));
        if (points !== null) recitationExtras.push({ column_id: columnId, student_id: studentId, points });
        const scores = derivedScores(get(), { recitationExtras });
        await replaceDerivedScores(get().nodes, scores);
        set({ recitationExtras, scores });
      },
      addRecitationColumn: async (title, periodId) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const name = title.trim() || 'Additional points';
        const period = periodId || (get().periods.length === 1 ? get().periods[0]?.id ?? null : null);
        const column = {
          id: uid(),
          class_id: classId,
          title: name,
          grading_period_id: period,
          order_index: get().recitationColumns.length,
        };
        await insertRecitationColumn(column);
        set({ recitationColumns: [...get().recitationColumns, column] });
      },
      renameExtraColumn: async (id, title) => {
        const name = title.trim();
        if (!name) return;
        await renameRecitationColumn(id, name);
        set({ recitationColumns: get().recitationColumns.map((column) => (column.id === id ? { ...column, title: name } : column)) });
      },
      removeRecitationColumn: async (id) => {
        const column = get().recitationColumns.find((item) => item.id === id);
        if (!column) return;
        const used = get().recitationExtras.some((point) => point.column_id === id);
        if (used) {
          const accepted = await ask(set, `Remove “${column.title}” and the points recorded in it?`, 'Remove column');
          if (!accepted) return;
        }
        await deleteRecitationColumn(id);
        const recitationColumns = get().recitationColumns.filter((item) => item.id !== id);
        const recitationExtras = get().recitationExtras.filter((point) => point.column_id !== id);
        const extraLocks = get().extraLocks.filter((lock) => lock.column_id !== id);
        const scores = derivedScores(get(), { recitationColumns, recitationExtras });
        await replaceDerivedScores(get().nodes, scores);
        set({ recitationColumns, recitationExtras, extraLocks, scores });
      },
      setExtraColumnPeriods: async (columnIds, periodId) => {
        const wanted = new Set(columnIds);
        const updates = get().recitationColumns
          .filter((column) => wanted.has(column.id) && column.grading_period_id !== periodId)
          .map((column) => ({ id: column.id, grading_period_id: periodId }));
        if (!updates.length) return;
        await setRecitationColumnPeriods(updates);
        const recitationColumns = get().recitationColumns.map((column) => (wanted.has(column.id) ? { ...column, grading_period_id: periodId } : column));
        const scores = derivedScores(get(), { recitationColumns });
        await replaceDerivedScores(get().nodes, scores);
        set({ recitationColumns, scores });
      },
      addMakeup: async (date, note, start, end, room) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const hours = hoursBetween(start, end);
        if (hours <= 0) {
          flash('The make-up class needs an end time after its start time.');
          return;
        }
        const record = get().classRecord;
        const label = weekLabel(record?.start_date ?? date, date);
        const sibling = get().sessions.find((item) => item.grading_period_id && weekLabel(record?.start_date ?? date, item.session_date) === label);
        const session: ClassSession = {
          id: uid(),
          class_id: classId,
          session_date: date,
          session_type: 'MAKE_UP',
          topic_note: note.trim(),
          is_locked: false,
          start_time: start,
          end_time: end,
          room: room.trim(),
          hours,
          grading_period_id: sibling?.grading_period_id ?? (get().periods.length === 1 ? get().periods[0]?.id ?? null : null),
        };
        await addSession(session);
        set({ sessions: [...get().sessions, session] });
      },
      setMeetingPeriods: async (sessionIds, periodId) => {
        const wanted = new Set(sessionIds);
        const updates = get().sessions
          .filter((session) => wanted.has(session.id) && session.grading_period_id !== periodId)
          .map((session) => ({ id: session.id, grading_period_id: periodId }));
        if (!updates.length) return;
        await setSessionPeriods(updates);
        const sessions = get().sessions.map((session) => (wanted.has(session.id) ? { ...session, grading_period_id: periodId } : session));
        const scores = derivedScores(get(), { sessions });
        await replaceDerivedScores(get().nodes, scores);
        set({ sessions, scores });
      },
      saveLegends: async (legends) => {
        const classId = get().activeClassId;
        if (!classId) return false;
        const previous = get().legends;
        const removed = previous.filter((legend) => !legends.some((item) => item.id === legend.id));
        const used = removed.filter((legend) => get().attendance.some((record) => record.status === legend.code));
        if (used.length) {
          flash(`${used.map((legend) => legend.code).join(', ')} is still on the sheet. Clear those marks or rename the code.`);
          return false;
        }
        const codes = legends.map((legend) => legend.code.trim().toUpperCase());
        if (codes.some((code) => !/^[A-Z][A-Z0-9]{0,3}$/.test(code)) || new Set(codes).size !== codes.length) {
          flash('Each mark needs its own code, up to four letters or digits, starting with a letter.');
          return false;
        }
        const next = legends.map((legend, index) => ({
          ...legend,
          class_id: classId,
          code: codes[index] ?? legend.code,
          label: legend.label.trim() || (codes[index] ?? legend.code),
          sort_order: index,
        }));
        await replaceLegends(classId, next, previous);
        let attendance = get().attendance;
        const renamed: { token: string; code: string }[] = [];
        for (const legend of next) {
          const prior = previous.find((item) => item.id === legend.id);
          if (!prior || prior.code === legend.code) continue;
          const token = `__legend_${legend.id}`;
          renamed.push({ token, code: legend.code });
          attendance = attendance.map((record) => (record.status === prior.code ? { ...record, status: token } : record));
        }
        for (const change of renamed) {
          attendance = attendance.map((record) => (record.status === change.token ? { ...record, status: change.code } : record));
        }
        const scores = derivedScores(get(), { attendance, legends: next });
        await replaceDerivedScores(get().nodes, scores);
        set({ legends: next, attendance, scores });
        return true;
      },
      removeSession: async (id) => {
        const session = get().sessions.find((item) => item.id === id);
        if (!session) return;
        if (session.is_locked) {
          flash('This session is locked.');
          return;
        }
        const used = get().attendance.some((record) => record.session_id === id) || get().recitation.some((record) => record.session_id === id);
        if (used) {
          const accepted = await ask(set, 'Delete this session and its attendance and recitation marks?', 'Delete session');
          if (!accepted) return;
        }
        await deleteSession(id);
        const attendance = get().attendance.filter((record) => record.session_id !== id);
        const recitation = get().recitation.filter((record) => record.session_id !== id);
        const scores = derivedScores(get(), { attendance, recitation });
        await replaceDerivedScores(get().nodes, scores);
        set({
          sessions: get().sessions.filter((item) => item.id !== id),
          attendance,
          recitation,
          attendanceLocks: get().attendanceLocks.filter((lock) => lock.session_id !== id),
          recitationLocks: get().recitationLocks.filter((lock) => lock.session_id !== id),
          scores,
        });
      },
      toggleAttendanceLock: async (sessionId, studentId) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const locked = !get().attendanceLocks.some((lock) => lock.session_id === sessionId && lock.student_id === studentId);
        await setRecordLock(classId, 'attendance', sessionId, studentId, locked);
        const attendanceLocks = get().attendanceLocks.filter((lock) => !(lock.session_id === sessionId && lock.student_id === studentId));
        if (locked) attendanceLocks.push({ session_id: sessionId, student_id: studentId });
        set({ attendanceLocks });
      },
      toggleRecitationLock: async (sessionId, studentId) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const locked = !get().recitationLocks.some((lock) => lock.session_id === sessionId && lock.student_id === studentId);
        await setRecordLock(classId, 'recitation', sessionId, studentId, locked);
        const recitationLocks = get().recitationLocks.filter((lock) => !(lock.session_id === sessionId && lock.student_id === studentId));
        if (locked) recitationLocks.push({ session_id: sessionId, student_id: studentId });
        set({ recitationLocks });
      },
      toggleExtraLock: async (columnId, studentId) => {
        const classId = get().activeClassId;
        if (!classId) return;
        const locked = !get().extraLocks.some((lock) => lock.column_id === columnId && lock.student_id === studentId);
        await setRecordLock(classId, 'extra', columnId, studentId, locked);
        const extraLocks = get().extraLocks.filter((lock) => !(lock.column_id === columnId && lock.student_id === studentId));
        if (locked) extraLocks.push({ column_id: columnId, student_id: studentId });
        set({ extraLocks });
      },
      toggleSessionLock: async (id) => {
        const session = get().sessions.find((item) => item.id === id);
        if (!session) return;
        await setSessionLock(id, !session.is_locked);
        set({
          sessions: get().sessions.map((item) => (item.id === id ? { ...item, is_locked: !item.is_locked } : item)),
        });
      },
      saveTable: async (table, ranges, entries = []) => {
        await saveTransmutation(table, ranges, entries);
        await refreshReference(set);
      },
      removeTable: async (id) => {
        const table = get().tables.find((item) => item.id === id);
        if (table?.is_builtin) return;
        const accepted = await ask(set, `Delete the transmutation "${table?.name ?? ''}"?`, 'Delete');
        if (!accepted) return;
        await deleteTransmutation(id);
        await refreshReference(set);
      },
      addGroup: async (name) => {
        await addTransmutationGroup(name.trim());
        await refreshReference(set);
      },
      saveGradeScale: async (scale, ranges) => {
        await saveScale(scale, ranges);
        await refreshReference(set);
      },
      removeGradeScale: async (id) => {
        const scale = get().scales.find((item) => item.id === id);
        if (scale?.is_builtin) return;
        const accepted = await ask(set, `Delete the scale "${scale?.name ?? ''}"?`, 'Delete');
        if (!accepted) return;
        await deleteScale(id);
        await refreshReference(set);
        const record = get().classRecord;
        if (record?.active_grade_scale_id === id) {
          set({ classRecord: { ...record, active_grade_scale_id: null } });
        }
      },
      saveProfile: async (schoolName, teacherName) => {
        await setSetting('school_name', schoolName.trim());
        await setSetting('teacher_name', teacherName.trim());
        set({ schoolName: schoolName.trim(), teacherName: teacherName.trim() });
      },
      saveLogos: async (logoLeft, logoRight) => {
        await setSetting('logo_left', logoLeft);
        await setSetting('logo_right', logoRight);
        set({ logoLeft, logoRight });
      },
      saveDefaults: async (groupId, scaleId, templateId) => {
        await setSetting('default_transmutation_group_id', groupId);
        await setSetting('default_grade_scale_id', scaleId);
        await setSetting('default_template_id', templateId);
        set({ defaultGroupId: groupId, defaultScaleId: scaleId, defaultTemplateId: templateId });
      },
      saveProgram: async (program) => {
        await saveProgram(program);
        await refreshReference(set);
      },
      removeProgram: async (id) => {
        try {
          await deleteProgram(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The program could not be deleted.');
        }
      },
      saveCourse: async (course) => {
        await saveCourse(course);
        await refreshReference(set);
        const record = get().classRecord;
        if (record?.course_id === course.id) {
          set({ classRecord: { ...record, subject_code: course.code, subject_title: course.title } });
        }
      },
      removeCourse: async (id) => {
        try {
          await deleteCourse(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The course could not be deleted.');
        }
      },
      saveYearSection: async (section) => {
        await saveYearSection(section);
        await refreshReference(set);
      },
      removeYearSection: async (id) => {
        try {
          await deleteYearSection(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The year and section could not be deleted.');
        }
      },
      saveInstructor: async (instructor) => {
        await saveInstructor(instructor);
        await refreshReference(set);
      },
      removeInstructor: async (id) => {
        try {
          await deleteInstructor(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The instructor could not be deleted.');
        }
      },
      renameGroup: async (id, name) => {
        await renameTransmutationGroup(id, name.trim());
        await refreshReference(set);
      },
      removeGroup: async (id) => {
        const group = get().groups.find((item) => item.id === id);
        const accepted = await ask(set, `Delete the transmutation group "${group?.name ?? ''}"?`, 'Delete');
        if (!accepted) return;
        try {
          await deleteTransmutationGroup(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The group could not be deleted.');
        }
      },
      exportGroup: async (id, format) => {
        const group = get().groups.find((item) => item.id === id);
        if (!group) return;
        const file = groupFile(group.name, get().tables.filter((table) => table.group_id === id), get().entries, get().ranges);
        const base = slug(group.name) || 'transmutation';
        if (format === 'json') {
          await saveBytes(`${base}.json`, new TextEncoder().encode(groupToJson(file)), 'application/json', 'json');
        } else if (format === 'csv') {
          await saveBytes(`${base}.csv`, new TextEncoder().encode(groupToCsv(file)), 'text/csv', 'csv');
        } else {
          await saveBytes(`${base}.xlsx`, await groupToExcel(file), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
        }
      },
      importGroup: async (format) => {
        try {
          const file = format === 'xlsx'
            ? await (async () => {
              const bytes = await pickBytes('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
              return bytes ? groupFromExcel(bytes, 'Imported group') : null;
            })()
            : format === 'json'
              ? await (async () => {
                const text = await pickTextFile('.json,application/json');
                return text ? groupFromJson(text) : null;
              })()
              : await (async () => {
                const text = await pickTextFile('.csv,text/csv');
                return text ? groupFromCsv(text, 'Imported group') : null;
              })();
          if (!file || !file.tables.length) return;
          await importTransmutationGroup(file);
          await refreshReference(set);
          flash(`Imported ${file.name}.`);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The transmutation file could not be imported.');
        }
      },
      exportScale: async (id, format) => {
        const scale = get().scales.find((item) => item.id === id);
        if (!scale) return;
        const file = scaleFile(scale, get().scaleRanges.filter((range) => range.scale_id === id));
        const base = slug(scale.name) || 'representation';
        if (format === 'json') await saveBytes(`${base}.json`, new TextEncoder().encode(scaleToJson(file)), 'application/json', 'json');
        else if (format === 'csv') await saveBytes(`${base}.csv`, new TextEncoder().encode(scaleToCsv(file)), 'text/csv', 'csv');
        else await saveBytes(`${base}.xlsx`, await scaleToExcel(file), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx');
      },
      importScale: async (format) => {
        try {
          const file = format === 'xlsx'
            ? await (async () => {
              const bytes = await pickBytes('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
              return bytes ? scaleFromExcel(bytes, 'Imported representation') : null;
            })()
            : format === 'json'
              ? await (async () => {
                const text = await pickTextFile('.json,application/json');
                return text ? scaleFromJson(text) : null;
              })()
              : await (async () => {
                const text = await pickTextFile('.csv,text/csv');
                return text ? scaleFromCsv(text, 'Imported representation') : null;
              })();
          if (!file || !file.bands.length) return;
          await importGradeRepresentation(file);
          await refreshReference(set);
          flash(`Imported ${file.name}.`);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The representation file could not be imported.');
        }
      },
      saveTemplate: async (template, nodes) => {
        try {
          await replaceTemplate(template, nodes);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The template could not be saved.');
        }
      },
      removeTemplate: async (id) => {
        try {
          await deleteTemplate(id);
          await refreshReference(set);
        } catch (error) {
          flash(error instanceof Error ? error.message : 'The template could not be deleted.');
        }
      },
      applyTemplate: async (templateId) => {
        const classId = get().activeClassId;
        const template = get().templates.find((item) => item.id === templateId);
        if (!classId || !template) return;
        const accepted = await ask(set, `Replace this class's grade components with "${template.name}"? Scores on the current components will be removed.`, 'Apply template');
        if (!accepted) return;
        const groupId = get().classRecord?.transmutation_group_id;
        const table = get().tables.find((item) => item.group_id === groupId && item.kind === 'PERCENT');
        await applyGradeTemplate(classId, templateId, table?.id ?? null);
        await get().openClass(classId);
      },
      saveCurrentTemplate: async (name) => {
        const classId = get().activeClassId;
        if (!classId || !name.trim()) return;
        await saveStructureTemplate(name.trim(), get().nodes.filter((node) => node.class_id === classId));
        await refreshReference(set);
        flash(`Saved template "${name.trim()}".`);
      },
      undo: async () => {
        if (!historyApi().pastStates.length) return;
        historyApi().undo();
        await persistHistory();
      },
      redo: async () => {
        if (!historyApi().futureStates.length) return;
        historyApi().redo();
        await persistHistory();
      },
      downloadBackup: async () => {
        const backup = await exportBackup();
        const bytes = new TextEncoder().encode(JSON.stringify(backup, null, 2));
        await saveBytes(`grade-sheet-${slug(new Date().toISOString().slice(0, 10))}.json`, bytes, 'application/json', 'json');
      },
      restoreBackup: async () => {
        const accepted = await ask(set, 'Restore a backup? Everything currently saved on this device will be replaced.', 'Restore');
        if (!accepted) return;
        const text = await pickTextFile('.json,application/json');
        if (!text) return;
        const backup = JSON.parse(text) as BackupFile;
        await importBackup(backup);
        const reference = await loadReference();
        pauseAndClear(() => set({ ...reference, ...clearClass() }));
        flash('Backup restored.');
      },
      exportGrades: async (options) => {
        const state = get();
        if (!state.activeClassId || !state.classRecord || !state.term || !state.year) return false;
        const ids = options.scope === 'year' ? await siblingClassIds(state.activeClassId) : [state.activeClassId];
        const bundles: ExportBundle[] = [];
        for (const classId of ids) {
          if (classId === state.activeClassId) {
            bundles.push(makeBundle(get(), classId, {
              cls: state.classRecord,
              term: state.term,
              year: state.year,
              roster: state.roster,
              nodes: state.nodes,
              componentGroups: state.componentGroups,
              periods: state.periods,
              scores: state.scores,
              sessions: state.sessions,
              attendance: state.attendance,
              legends: state.legends,
            }));
          } else {
            const loaded = await loadClassBundle(classId);
            if (loaded) bundles.push(makeBundle(get(), classId, loaded));
          }
        }
        const file = await buildExport({
          bundles,
          format: options.format,
          theme: options.theme,
          scope: options.scope,
          logos: { left: get().logoLeft, right: get().logoRight },
        });
        return saveBytes(file.filename, file.bytes, file.mime, options.format === 'pdf' ? 'pdf' : 'xlsx');
      },
    }),
    {
      limit: 80,
      partialize: (state): HistorySlice => ({
        nodes: state.nodes,
        componentGroups: state.componentGroups,
        scores: state.scores,
        sessions: state.sessions,
        attendance: state.attendance,
        recitation: state.recitation,
        recitationColumns: state.recitationColumns,
        recitationExtras: state.recitationExtras,
        attendanceLocks: state.attendanceLocks,
        recitationLocks: state.recitationLocks,
        extraLocks: state.extraLocks,
        legends: state.legends,
      }),
      equality: (past, current) => JSON.stringify(past) === JSON.stringify(current),
    },
  ),
);
