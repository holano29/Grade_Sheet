# Software Specification Sheet: Dynamic & Adaptable Class Grade Recording System

**Document Purpose:** Complete technical architecture, functional specification, database schema, setup guide, and phased build plan designed for direct ingestion by **Cursor AI** (`@SPEC.md`).

---

## 1. Executive Summary & Core Vision

A local-first, cross-platform desktop and mobile application for educators to record, manage, visualize, and export student grades. The system is engineered around a **decoupled rules-engine architecture**: raw student scores are stored independently from grading structures, transmutation formulas, term configurations, and final grade display representations.

### Target Platforms (Single Codebase)
* **Desktop:** Windows (`.exe`/`.msi`), macOS (`.dmg`/`.app`), Linux (`.AppImage`/`.deb`)
* **Mobile:** Android (`.apk`/`.aab`), iOS (`.ipa`)

---

## 2. Technology Stack

| Layer | Technology / Library | Version / Package | Role & Rationale |
| :--- | :--- | :--- | :--- |
| **App Shell** | **Tauri v2** | `@tauri-apps/api` v2 | Native cross-platform wrapper (Desktop + Mobile) using OS webviews and Rust plugins. |
| **Frontend Core** | **React + TypeScript + Vite** | React 18+, TS 5+ | Fast SPA architecture with strict type safety for grade calculations. |
| **Routing** | **React Router** | `react-router-dom` v6+ | Client-side multi-page workspace navigation. |
| **State & History** | **Zustand + Zundo** | `zustand`, `zundo` | Reactive global state store syncing Tree Canvas and Grids in real time, plus `Ctrl+Z` undo/redo. |
| **Interactive Tree** | **React Flow + ELKjs** | `@xyflow/react` v12, `elkjs` | Node-based interactive canvas for visualizing grade categories, weights, statuses, and locks. |
| **Data Grids** | **TanStack Table** | `@tanstack/react-table` v8 | High-performance spreadsheet-like matrices for grade entry, attendance, and recitation. |
| **Styling & Motion**| **Tailwind CSS + Framer Motion** | `tailwindcss`, `framer-motion`, `lucide-react` | Modern, fluid, responsive UI with smooth drawer transitions and micro-interactions. |
| **Local Database** | **SQLite (Tauri SQL Plugin)** | `@tauri-apps/plugin-sql` | 100% offline relational database accessible directly from TypeScript. |
| **Export Engine** | **ExcelJS + jsPDF** | `exceljs`, `jspdf`, `jspdf-autotable` | Multi-sheet themed `.xlsx` workbooks and paginated landscape `.pdf` reports. |
| **Roster Import** | **PapaParse** | `papaparse` | Fast CSV parsing for bulk student roster imports. |
| **Native File I/O** | **Tauri Dialog & FS Plugins** | `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs` | Cross-platform native save dialogs and mobile share-sheet exports. |

---

## 3. Functional Requirements & Page Architecture

### 3.1 Hierarchical Organization
* **Academic Year (`academic_years`):** Top-level container (e.g., `2026-2027`).
* **Flexible Terms (`academic_terms`):** Dynamic term configuration per Academic Year. Users can choose presets (**2 Semesters**, **3 Trimesters**, **4 Quarters**) or add custom terms (e.g., *Summer / Midyear*). Each term may have an optional weight if combined into a Final Year Grade, or act independently.
* **Classes / Sections (`classes`):** Belongs to an Academic Term (e.g., `CS 101 - BSCS 1A`).

### 3.2 Dynamic Grade Structure & Re-Parenting
* **Grade Component Categories:** Top-level grading pillars (Default template: *a. Attendance and Deportment*, *b. Major Exams*, *c. Class Standing*, *d. Summative Outputs*). Users can rename, add, delete, or reorder categories freely.
* **100% Weight Enforcement:** Direct children of the Class root (Categories)—and weighted items inside a category—must sum to `100%`. The UI displays live validation badges (`Valid: 100%` in green vs. `Invalid: 85% — 15% remaining` in amber/red) and provides a **"1-Click Auto-Distribute"** button to split weights evenly across unlocked nodes.
* **Grade Components (Items):** Individual gradable items (*Attendance, Deportment, Quizzes, Seatwork, Assignments, Activities, Projects, Long Tests, Summative Tests, Laboratory Tasks, Recitation, etc.*).
* **Before-or-After Dynamic Re-Parenting:** Users can assign or move any component to any category **before or after** scores have been recorded (via drag-and-drop on the React Flow canvas or via a dropdown in the component inspector). Because only raw scores are stored, re-parenting triggers an instant in-memory recalculation across all affected categories and semester grades.

### 3.3 Toggle Lock System (Cascading Protection)
* **Granular Locking:** Every Category, Grade Component, and Class Session has an `is_locked` boolean flag.
* **Cascading Behavior:** Locking a parent Category automatically locks all child Components underneath it. Unlocking a child requires unlocking its parent first (or unlocking with confirmation).
* **Strict Enforcement:**
  * **Visual Tree:** Displays a lock/unlock toggle button directly on every node card; locked nodes render with a muted border and padlock badge.
  * **Data Grids:** Input cells belonging to locked components or sessions become strictly read-only.
  * **Store Guard:** Zustand mutation actions reject edits, deletions, weight changes, or re-parenting involving locked nodes.

### 3.4 Transmutation & Calculation Engine
* **Grouped Custom Transmutations:** Users can select from built-in presets (e.g., *DepEd 60-to-75 Base*, *CHED 50% Passing Base*, *Raw Percentage*) or build custom transmutation tables/formulas. Each transmutation has a **Name** and belongs to a **Group** (e.g., *DepEd K-12*, *University Standard*, *Custom*).
* **Dual Aggregation Modes (Per Category):** Each Category has a configurable `computation_mode`:
  1. **`SUM_THEN_TRANSMUTE` (Sum First):** Sums all student raw scores and all max scores within the category first, computes the percentage $\left(rac{\sum 	ext{Raw}}{\sum 	ext{Max}} 	imes 100ight)$, and applies transmutation once.
  2. **`TRANSMUTE_THEN_AVERAGE` (Per-Component Equivalent):** Transmutes each individual component's score into its equivalent grade first, then computes the mean (or weighted average) of those equivalents.

### 3.5 Custom Final Grade Representation
* Separates the **Computed Numeric Grade** (e.g., `92.40`) from the **Registrar Display Representation** via customizable `grade_scales` templates:
  * **Templates Included:** *1.00 – 5.00 University Scale*, *A+ to F Letter Scale*, *DepEd Descriptors (O, VS, S, FS, D)*, and *Numeric Percentage*.
  * **Custom Scale Builder:** Users can define custom numeric brackets (`min_score` to `max_score`), display labels (`1.25`, `A`, `Passed`), remarks (`Very Satisfactory`), and pass/fail status flags.

### 3.6 Multi-Page Workspace Structure

#### Page 1: Semester Grade Overview (`/class/:classId/overview`)
* **Executive Summary Table:** Displays Student ID, Student Name, computed grade per Major Category (showing category weight in headers), Computed Final Numeric Grade, Final Grade Representation, and Pass/Fail Remarks.
* **Interactive React Flow Tree Canvas:** Accessible as a split view or full-canvas toggle on this page. Shows the live clickable tree of Categories and Components with:
  * Completion progress bar (e.g., `38/40 students graded`)
  * Category weight percentage & live `100%` sum indicator
  * Quick toggle lock icon (`Lock` / `Unlock`)
  * Drag-and-drop node re-parenting & click-to-open slide-over Inspector Drawer.

#### Page 2: Dynamic Component Category Pages (`/class/:classId/category/:categoryId`)
* Dynamically listed in the left navigation sidebar for every Category in the active class.
* **Show / Hide Equivalents Toggle:** Prominent toolbar switch:
  * **OFF (Clean Recording Mode):** Displays a streamlined grid of raw score inputs (`Score / Max`) for rapid data entry.
  * **ON (Audit Mode):** Expands each component column into dual sub-columns: `Raw` and `Transmuted Equivalent`, alongside the running Category Average.
* **Quick Component Actions:** Add new component (Quiz, Lab, Project, etc.), edit max score, toggle component lock, or reassign component to another category.

#### Page 3: Attendance Page (`/class/:classId/attendance`)
* **Schedule-Driven Weekly Grid:** Automatically generates columns grouped by week (`Week 1`, `Week 2`, ...) based on the class's recurring schedule (e.g., `MWF` or `TTh`) between semester start and end dates.
* **Make-Up & Off-Schedule Sessions:** Includes an **"+ Add Make-Up / Special Class"** button allowing the teacher to insert any off-schedule date (tagged as `MAKE_UP` with an optional topic note) into the chronological timeline.
* **Rapid Status Entry:** Click-to-cycle or keyboard-shortcut (`P` = Present, `L` = Late, `A` = Absent, `E` = Excused) cells. Automatically calculates attendance score/percentage and feeds into the linked Attendance component.

#### Page 4: Recitation & Participation Page (`/class/:classId/recitation`)
* Synchronized automatically with the exact same `class_sessions` (regular + make-up dates) as the Attendance page.
* Supports quick `+1` increment buttons or direct numeric score entry per session, automatically aggregating into the student's Recitation component score.

### 3.7 Value-Added Professional Enhancements
1. **Student Performance Analytics & At-Risk Alerts:** Highlights students falling below passing thresholds in amber/red on the Overview page and shows class mean, median, highest, and lowest scores per component.
2. **CSV Roster Import & Student Management:** One-click CSV import (Last Name, First Name, Middle Name, Student ID) with duplicate detection and manual add/drop student support.
3. **JSON Backup & Restore:** Full database export/import as a portable `.json` backup file so teachers can safely archive or transfer their records between devices.
4. **Undo / Redo & Audit Log:** Powered by `zundo` middleware so accidental bulk score edits or weight changes can be undone immediately (`Ctrl+Z`).
5. **Keyboard-First Spreadsheet Navigation:** Arrow keys, `Enter`, and `Tab` move smoothly across cells in all grading, attendance, and recitation grids.

---

## 4. Multi-Sheet & Themed Export Engine

Triggered via an **Export Modal** from the top toolbar:
* **Scope Selector:** `Current Semester Only` vs. `All Semesters in Academic Year`
* **Format Selector:** `Formatted Excel Workbook (.xlsx)` vs. `Printable PDF Report (.pdf)`
* **Theme Presets:** *Institutional Blue*, *Emerald Green*, *Classic Crimson*, *Monochrome Print*

### Export Sheet / Section Structure
1. **Sheet 1 — `Semester Grade Summary`:** School/Teacher/Subject metadata header, full student roster, grade per Major Component Category (with weights), Final Numeric Grade, Final Representation, and Remarks.
2. **Sheets 2..N — `[Category Name]` (One sheet per Category):** Detailed breakdown of every component inside that category, showing both Raw Scores and Transmuted Equivalents plus Category Totals.
3. **Final Sheet — `Attendance & Sessions`:** Complete chronological grid of scheduled dates and tagged `MAKE_UP` dates, daily attendance statuses (`P/L/A/E`), and summary counts (Total Present, Late, Absent, Excused).
4. **Multi-Semester Handling:** When `All Semesters` is selected, Excel generates prefixed tabs per semester (e.g., `1st Sem - Summary`, `1st Sem - Class Standing`, `2nd Sem - Summary`, etc.) plus an optional `Academic Year Consolidated` sheet. PDF inserts clean section cover dividers between semesters.

---

## 5. Complete SQLite Database Schema (`schema.sql`)

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS academic_years (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS academic_terms (
  id TEXT PRIMARY KEY,
  academic_year_id TEXT NOT NULL,
  name TEXT NOT NULL, -- e.g., '1st Semester', '2nd Trimester', 'Quarter 1'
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
  schedule_days TEXT NOT NULL DEFAULT '[]', -- JSON array e.g. '["MON","WED","FRI"]'
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  active_grade_scale_id TEXT,
  FOREIGN KEY (term_id) REFERENCES academic_terms(id) ON DELETE CASCADE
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
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'DROPPED'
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
  method TEXT NOT NULL DEFAULT 'LOOKUP_TABLE', -- 'LOOKUP_TABLE' or 'LINEAR_FORMULA'
  passing_base REAL DEFAULT 60.0,
  FOREIGN KEY (group_id) REFERENCES transmutation_groups(id) ON DELETE CASCADE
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
  display_value TEXT NOT NULL, -- e.g. '1.25', 'A', 'Outstanding'
  remark TEXT NOT NULL,        -- e.g. 'Very Good', 'Passed', 'Failed'
  is_passing INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (scale_id) REFERENCES grade_scales(id) ON DELETE CASCADE
);

-- Unified recursive table for Categories and Grade Components
CREATE TABLE IF NOT EXISTS grade_nodes (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  parent_id TEXT, -- NULL for top-level Category; Category ID for Grade Component
  node_type TEXT NOT NULL, -- 'CATEGORY' or 'COMPONENT'
  component_subtype TEXT DEFAULT 'GENERAL', -- 'GENERAL', 'ATTENDANCE', 'RECITATION', 'DEPORTMENT'
  title TEXT NOT NULL,
  weight_percentage REAL NOT NULL DEFAULT 0,
  max_score REAL DEFAULT 100,
  computation_mode TEXT NOT NULL DEFAULT 'SUM_THEN_TRANSMUTE', -- 'SUM_THEN_TRANSMUTE' | 'TRANSMUTE_THEN_AVERAGE'
  transmutation_table_id TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES grade_nodes(id) ON DELETE CASCADE,
  FOREIGN KEY (transmutation_table_id) REFERENCES transmutation_tables(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS student_scores (
  student_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  raw_score REAL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (student_id, node_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  FOREIGN KEY (node_id) REFERENCES grade_nodes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS class_sessions (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL,
  session_date TEXT NOT NULL, -- YYYY-MM-DD
  session_type TEXT NOT NULL DEFAULT 'REGULAR', -- 'REGULAR' or 'MAKE_UP'
  topic_note TEXT DEFAULT '',
  is_locked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance_records (
  session_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'P', -- 'P' (Present), 'L' (Late), 'A' (Absent), 'E' (Excused)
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
```

---

## 6. Project Setup Instructions (WSL / Linux / Desktop / Mobile)

### Step 1: System Prerequisites (Ubuntu / WSL2)
Keep your repository inside the native Linux filesystem (`~/projects/`) for optimal Rust and Node build performance:
```bash
sudo apt update && sudo apt install -y   libwebkit2gtk-4.1-dev build-essential curl wget file   libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev

# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

# Install Node.js (via nvm)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source "$HOME/.bashrc"
nvm install 22
```

### Step 2: Scaffold Tauri v2 + React + TypeScript Project
```bash
mkdir -p ~/projects && cd ~/projects
npm create tauri-app@latest grade-master -- --template react-ts --manager npm
cd grade-master

# Install Core Frontend & Data Dependencies
npm install react-router-dom zustand zundo @xyflow/react elkjs @tanstack/react-table   lucide-react framer-motion exceljs jspdf jspdf-autotable papaparse

# Install Tailwind CSS
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p

# Add Tauri v2 Official Plugins (SQLite, File System, Dialog)
npm run tauri add sql -- --features sqlite
npm run tauri add fs
npm run tauri add dialog
```

### Step 3: Initialize Mobile Targets (Optional When Ready)
```bash
# Initialize Android & iOS native wrappers (requires Android SDK / Xcode on macOS)
npm run tauri android init
npm run tauri ios init
```

### Step 4: Recommended Directory Structure
```text
grade-master/
├── .cursorrules                 # AI architecture guardrails
├── SPEC.md                      # This specification document
├── src/
│   ├── db/
│   │   ├── schema.sql           # SQLite DDL
│   │   ├── database.ts          # Tauri SQL connection & migrations
│   │   └── seeds.ts             # Built-in transmutation tables, grade scales & default categories
│   ├── store/
│   │   └── useGradeStore.ts     # Zustand store + Zundo undo/redo + lock guards
│   ├── engine/
│   │   ├── gradeCalculator.ts   # Recursive tree evaluator & dual aggregation modes
│   │   ├── scheduleGenerator.ts # Weekly date generator & make-up session merger
│   │   └── exportEngine.ts      # Multi-sheet ExcelJS & landscape jsPDF generator
│   ├── components/
│   │   ├── layout/              # Sidebar, Term/Class Switcher, Export Modal
│   │   ├── tree/                # React Flow Canvas, Custom Lockable Nodes, Inspector Drawer
│   │   ├── grids/               # Reusable TanStack Table spreadsheet components
│   │   └── settings/            # Transmutation Builder & Grade Scale Editor
│   └── pages/
│       ├── OverviewPage.tsx     # Semester Grade Summary + Interactive Tree View
│       ├── CategoryPage.tsx     # Dynamic Component Grid + Show/Hide Equivalents Toggle
│       ├── AttendancePage.tsx   # Weekly Schedule Grid + Add Make-Up Class Modal
│       └── RecitationPage.tsx   # Synced Session Recitation Tracker
└── src-tauri/                   # Tauri v2 Rust configuration & mobile targets
```

---

## 7. Phased Build Plan for Cursor AI

Instruct Cursor to execute these phases sequentially, verifying compilation after each milestone:

* **Phase 1 — Foundation & Database:** Initialize SQLite via `@tauri-apps/plugin-sql`, execute `schema.sql`, and seed default Academic Year, flexible Terms, built-in Transmutation Groups/Tables, Grade Scales, and the 4-category default template.
* **Phase 2 — Calculation Engine & Store:** Implement `gradeCalculator.ts` and `useGradeStore.ts` supporting recursive node evaluation, `100%` weight validation, cascading `is_locked` enforcement, dynamic re-parenting, and dual aggregation modes (`SUM_THEN_TRANSMUTE` vs. `TRANSMUTE_THEN_AVERAGE`).
* **Phase 3 — Interactive React Flow Tree:** Build the custom node cards (showing title, weight, completion progress, lock toggle button, and validation alerts) with ELKjs auto-layout and drag-and-drop re-parenting.
* **Phase 4 — Multi-Page Grids & Schedule Engine:** Build the Overview Page, dynamic Category Pages (with the *Show/Hide Equivalents* toggle), Attendance Page (with weekly schedule generator + *Add Make-Up Class* modal), and synced Recitation Page.
* **Phase 5 — Custom Builders & Multi-Sheet Exports:** Build the Transmutation Table Builder, Grade Scale Customizer, CSV Roster Importer, and the `exportEngine.ts` supporting themed multi-sheet `.xlsx` and `.pdf` exports (`Current Semester` vs. `All Semesters`).
