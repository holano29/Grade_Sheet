export type ComputationMode = 'SUM_THEN_TRANSMUTE' | 'TRANSMUTE_THEN_AVERAGE';
export type ContributionMode = 'EQUAL' | 'CUSTOM' | 'GROUPS';
export type NodeType = 'CATEGORY' | 'COMPONENT';
export type ComponentSubtype = 'GENERAL' | 'ATTENDANCE' | 'RECITATION' | 'DEPORTMENT';
export type AttendanceStatus = string;
export type AttendanceRole = 'present' | 'deduct' | 'absent' | 'excused';
export type SessionType = 'REGULAR' | 'MAKE_UP';
export type EnrollmentStatus = 'ACTIVE' | 'DROPPED';
export type TransmutationMethod = 'LOOKUP_TABLE' | 'LINEAR_FORMULA';
export type TableKind = 'PERCENT' | 'SCORE' | 'ATTENDANCE';

export interface AcademicYear {
  id: string;
  name: string;
  is_active: boolean;
  archived: boolean;
  created_at: string;
}

export interface GradingPeriod {
  id: string;
  class_id: string;
  name: string;
  order_index: number;
  weight_percentage: number;
}

export interface AcademicTerm {
  id: string;
  academic_year_id: string;
  name: string;
  order_index: number;
  weight_percentage: number;
}

export interface ScheduleSlot {
  day: string;
  start_time: string;
  end_time: string;
  room: string;
}

export interface AttendanceLegend {
  id: string;
  class_id: string;
  code: string;
  label: string;
  hours_deducted: number;
  excused: boolean;
  role: AttendanceRole;
  sort_order: number;
}

export interface CancellationReason {
  id: string;
  class_id: string;
  label: string;
  sort_order: number;
}

export interface Program {
  id: string;
  code: string;
  name: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  units: number;
}

export interface YearSection {
  id: string;
  program_id: string | null;
  year_level: string;
  section: string;
}

export interface Instructor {
  id: string;
  name: string;
}

export interface Signatory {
  role: string;
  name: string;
}

export interface ClassRecord {
  id: string;
  term_id: string;
  subject_code: string;
  subject_title: string;
  section: string;
  schedule_days: string[];
  slots: ScheduleSlot[];
  start_date: string;
  end_date: string;
  active_grade_scale_id: string | null;
  course_id: string | null;
  program_id: string | null;
  year_section_id: string | null;
  instructor_id: string | null;
  transmutation_group_id: string | null;
  signatories: Signatory[];
  archived: boolean;
}

export interface Student {
  id: string;
  student_number: string;
  last_name: string;
  first_name: string;
  middle_name: string;
}

export interface RosterEntry extends Student {
  status: EnrollmentStatus;
}

export interface TransmutationGroup {
  id: string;
  name: string;
  is_builtin: boolean;
}

export interface TransmutationTable {
  id: string;
  group_id: string;
  name: string;
  method: TransmutationMethod;
  passing_base: number;
  is_builtin: boolean;
  kind: TableKind;
  point_size: number | null;
}

export interface TransmutationEntry {
  id: string;
  table_id: string;
  input_key: string;
  output_value: number;
  sort_order: number;
}

export interface TransmutationRange {
  id: string;
  table_id: string;
  min_percentage: number;
  max_percentage: number;
  transmuted_value: number;
}

export interface GradeScale {
  id: string;
  name: string;
  is_builtin: boolean;
}

export interface GradeScaleRange {
  id: string;
  scale_id: string;
  min_grade: number;
  max_grade: number;
  display_value: string;
  remark: string;
  is_passing: boolean;
}

export interface GradeNode {
  id: string;
  class_id: string;
  parent_id: string | null;
  node_type: NodeType;
  component_subtype: ComponentSubtype;
  title: string;
  weight_percentage: number;
  max_score: number;
  computation_mode: ComputationMode;
  transmutation_table_id: string | null;
  is_locked: boolean;
  order_index: number;
  icon?: string;
  grading_period_id?: string | null;
  contribution_mode: ContributionMode;
  group_id: string | null;
}

export interface ComponentGroup {
  id: string;
  category_id: string;
  title: string;
  weight_percentage: number;
  order_index: number;
}

export interface StudentScore {
  student_id: string;
  node_id: string;
  raw_score: number | null;
  raw_mark?: string;
}

export interface GradeTemplate {
  id: string;
  name: string;
  is_builtin: boolean;
}

export interface GradeTemplateNode {
  id: string;
  template_id: string;
  parent_id: string | null;
  node_type: NodeType;
  component_subtype: ComponentSubtype;
  title: string;
  weight_percentage: number;
  max_score: number;
  computation_mode: ComputationMode;
  order_index: number;
}

export interface ClassSession {
  id: string;
  class_id: string;
  session_date: string;
  session_type: SessionType;
  topic_note: string;
  is_locked: boolean;
  start_time: string;
  end_time: string;
  room: string;
  hours: number;
  grading_period_id: string | null;
  cancellation_reason_id: string | null;
  pinned: boolean;
}

export interface AttendanceRecord {
  session_id: string;
  student_id: string;
  status: AttendanceStatus;
}

export interface RecitationRecord {
  session_id: string;
  student_id: string;
  points: number;
}

export interface RecitationColumn {
  id: string;
  class_id: string;
  title: string;
  grading_period_id: string | null;
  order_index: number;
  is_locked: boolean;
}

export interface RecitationExtraPoint {
  column_id: string;
  student_id: string;
  points: number;
}

export interface NewClassInput {
  term_id: string;
  subject_code: string;
  subject_title: string;
  section: string;
  slots: ScheduleSlot[];
  start_date: string;
  end_date: string;
  active_grade_scale_id: string | null;
  course_id?: string | null;
  program_id?: string | null;
  year_section_id?: string | null;
  instructor_id?: string | null;
  transmutation_group_id?: string | null;
  template_id?: string | null;
  grading_period_count?: 1 | 2 | 3 | 4;
}

export interface ReferenceData {
  schoolName: string;
  teacherName: string;
  logoLeft: string;
  logoRight: string;
  defaultGroupId: string;
  defaultScaleId: string;
  defaultTemplateId: string;
  years: AcademicYear[];
  terms: AcademicTerm[];
  classes: ClassRecord[];
  programs: Program[];
  courses: Course[];
  yearSections: YearSection[];
  instructors: Instructor[];
  groups: TransmutationGroup[];
  tables: TransmutationTable[];
  ranges: TransmutationRange[];
  entries: TransmutationEntry[];
  scales: GradeScale[];
  scaleRanges: GradeScaleRange[];
  templates: GradeTemplate[];
  templateNodes: GradeTemplateNode[];
}

export interface StudentNote {
  class_id: string;
  student_id: string;
  body: string;
}

export interface ClassBundle {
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
  recitation: RecitationRecord[];
  recitationColumns: RecitationColumn[];
  recitationExtras: RecitationExtraPoint[];
  attendanceLocks: { session_id: string; student_id: string }[];
  recitationLocks: { session_id: string; student_id: string }[];
  extraLocks: { column_id: string; student_id: string }[];
  legends: AttendanceLegend[];
  cancellationReasons: CancellationReason[];
  studentNotes: StudentNote[];
}

export interface ImportResult {
  created: number;
  enrolled: number;
  skipped: number;
  errors: string[];
}

export const NUMERIC_DISPLAY = '__NUMERIC__';
