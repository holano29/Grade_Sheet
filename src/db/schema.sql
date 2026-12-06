PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS academic_years (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS academic_terms (
  id TEXT PRIMARY KEY,
  academic_year_id TEXT NOT NULL,
  name TEXT NOT NULL,
  order_index INTEGER NOT NULL,
  weight_percentage REAL NOT NULL DEFAULT 0,
  FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS classes (
  id TEXT PRIMARY KEY,
  term_id TEXT NOT NULL,
  subject_code TEXT NOT NULL,
  subject_title TEXT NOT NULL,
  section TEXT NOT NULL,
  schedule_days TEXT NOT NULL DEFAULT '[]',
  schedule_slots TEXT NOT NULL DEFAULT '[]',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  active_grade_scale_id TEXT,
  course_id TEXT,
  program_id TEXT,
  year_section_id TEXT,
  instructor_id TEXT,
  transmutation_group_id TEXT,
  signatories TEXT NOT NULL DEFAULT '[]',
  session_periods_ready INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  units REAL NOT NULL DEFAULT 3
);

CREATE TABLE IF NOT EXISTS year_sections (
  id TEXT PRIMARY KEY,
  program_id TEXT,
  year_level TEXT NOT NULL DEFAULT '',
  section TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS instructors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  student_number TEXT NOT NULL,
  last_name TEXT NOT NULL,
  first_name TEXT NOT NULL,
  middle_name TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  class_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  PRIMARY KEY (class_id, student_id),
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transmutation_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transmutation_tables (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  name TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'LOOKUP_TABLE',
  passing_base REAL DEFAULT 60.0,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'PERCENT',
  point_size REAL,
  FOREIGN KEY (group_id) REFERENCES transmutation_groups(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transmutation_entries (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  input_key TEXT NOT NULL,
  output_value REAL NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (table_id) REFERENCES transmutation_tables(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transmutation_ranges (
  id TEXT PRIMARY KEY,
  table_id TEXT NOT NULL,
  min_percentage REAL NOT NULL,
  max_percentage REAL NOT NULL,
  transmuted_value REAL NOT NULL,
  FOREIGN KEY (table_id) REFERENCES transmutation_tables(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grade_scales (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS grade_scale_ranges (
  id TEXT PRIMARY KEY,
  scale_id TEXT NOT NULL,
  min_grade REAL NOT NULL,
  max_grade REAL NOT NULL,
  display_value TEXT NOT NULL,
  remark TEXT NOT NULL,
  is_passing INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (scale_id) REFERENCES grade_scales(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grade_nodes (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  parent_id TEXT,
  node_type TEXT NOT NULL,
  component_subtype TEXT DEFAULT 'GENERAL',
  title TEXT NOT NULL,
  weight_percentage REAL NOT NULL DEFAULT 0,
  max_score REAL DEFAULT 100,
  computation_mode TEXT NOT NULL DEFAULT 'SUM_THEN_TRANSMUTE',
  transmutation_table_id TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  icon TEXT NOT NULL DEFAULT '',
  grading_period_id TEXT,
  contribution_mode TEXT NOT NULL DEFAULT 'CUSTOM',
  group_id TEXT,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES grade_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (transmutation_table_id) REFERENCES transmutation_tables(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS component_groups (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL,
  title TEXT NOT NULL,
  weight_percentage REAL NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES grade_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grading_periods (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  name TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  weight_percentage REAL NOT NULL DEFAULT 100,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS student_scores (
  student_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  raw_score REAL,
  raw_mark TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (student_id, node_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (node_id) REFERENCES grade_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS class_sessions (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  session_date TEXT NOT NULL,
  session_type TEXT NOT NULL DEFAULT 'REGULAR',
  topic_note TEXT DEFAULT '',
  is_locked INTEGER NOT NULL DEFAULT 0,
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  room TEXT NOT NULL DEFAULT '',
  hours REAL NOT NULL DEFAULT 1,
  grading_period_id TEXT,
  cancellation_reason_id TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cancellation_reasons (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS session_omissions (
  class_id TEXT NOT NULL,
  session_date TEXT NOT NULL,
  PRIMARY KEY (class_id, session_date),
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_legends (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  hours_deducted REAL NOT NULL DEFAULT 0,
  excused INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'deduct',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_records (
  session_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'P',
  PRIMARY KEY (session_id, student_id),
  FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS recitation_records (
  session_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  points REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, student_id),
  FOREIGN KEY (session_id) REFERENCES class_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- Extra recitation scores that are not a class meeting. They still count in one grading period.
CREATE TABLE IF NOT EXISTS recitation_columns (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  title TEXT NOT NULL,
  grading_period_id TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_locked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS recitation_extra_points (
  column_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  points REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (column_id, student_id),
  FOREIGN KEY (column_id) REFERENCES recitation_columns(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

-- A locked attendance mark, recitation score, or extra points cell. record_id is the meeting or the extra column.
CREATE TABLE IF NOT EXISTS record_locks (
  class_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  record_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  PRIMARY KEY (kind, record_id, student_id),
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS student_notes (
  class_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (class_id, student_id),
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grade_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS grade_template_nodes (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  parent_id TEXT,
  node_type TEXT NOT NULL,
  component_subtype TEXT DEFAULT 'GENERAL',
  title TEXT NOT NULL,
  weight_percentage REAL NOT NULL DEFAULT 0,
  max_score REAL DEFAULT 100,
  computation_mode TEXT NOT NULL DEFAULT 'SUM_THEN_TRANSMUTE',
  order_index INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (template_id) REFERENCES grade_templates(id) ON DELETE CASCADE
);

-- School profile and the defaults a new class starts from.
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
