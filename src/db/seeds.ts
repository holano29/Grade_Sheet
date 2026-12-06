import { uid } from '../lib/format';
import type { ComponentSubtype } from '../types';

type SqlParam = string | number | null;

export interface SeedApi {
  select: <T>(sql: string, params?: SqlParam[]) => Promise<T[]>;
  run: (sql: string, params?: SqlParam[]) => Promise<void>;
  transaction: <T>(fn: () => Promise<T>) => Promise<T>;
}

let api: SeedApi;

export interface TemplateItem {
  title: string;
  weight: number;
  subtype: ComponentSubtype;
  max: number;
}

export interface TemplateCategory {
  title: string;
  weight: number;
  children: TemplateItem[];
}

export const DEFAULT_TEMPLATE: TemplateCategory[] = [
  {
    title: 'a. Attendance and Deportment',
    weight: 10,
    children: [
      { title: 'Attendance', weight: 50, subtype: 'ATTENDANCE', max: 100 },
      { title: 'Deportment', weight: 50, subtype: 'DEPORTMENT', max: 100 },
    ],
  },
  {
    title: 'b. Major Exams',
    weight: 30,
    children: [
      { title: 'Midterm Exam', weight: 50, subtype: 'GENERAL', max: 100 },
      { title: 'Final Exam', weight: 50, subtype: 'GENERAL', max: 100 },
    ],
  },
  {
    title: 'c. Class Standing',
    weight: 30,
    children: [
      { title: 'Quizzes', weight: 40, subtype: 'GENERAL', max: 100 },
      { title: 'Recitation', weight: 30, subtype: 'RECITATION', max: 100 },
      { title: 'Seatwork', weight: 30, subtype: 'GENERAL', max: 100 },
    ],
  },
  {
    title: 'd. Summative Outputs',
    weight: 30,
    children: [
      { title: 'Projects', weight: 50, subtype: 'GENERAL', max: 100 },
      { title: 'Laboratory Tasks', weight: 50, subtype: 'GENERAL', max: 100 },
    ],
  },
];

function depedRanges(): { min: number; max: number; value: number }[] {
  const rows: { min: number; max: number; value: number }[] = [{ min: 100, max: 100, value: 100 }];
  for (let index = 0; index < 25; index += 1) {
    const maxCents = 9999 - index * 160;
    rows.push({ min: (maxCents - 159) / 100, max: maxCents / 100, value: 99 - index });
  }
  for (let index = 0; index < 15; index += 1) {
    const maxCents = 5999 - index * 400;
    rows.push({
      min: index === 14 ? 0 : (maxCents - 399) / 100,
      max: maxCents / 100,
      value: 74 - index,
    });
  }
  return rows;
}

const UNIVERSITY_BANDS: [number, number, string, string, boolean][] = [
  [97, 100, '1.00', 'Excellent', true],
  [94, 96.99, '1.25', 'Excellent', true],
  [91, 93.99, '1.50', 'Very Good', true],
  [88, 90.99, '1.75', 'Very Good', true],
  [85, 87.99, '2.00', 'Good', true],
  [82, 84.99, '2.25', 'Good', true],
  [79, 81.99, '2.50', 'Satisfactory', true],
  [76, 78.99, '2.75', 'Satisfactory', true],
  [75, 75.99, '3.00', 'Passed', true],
  [0, 74.99, '5.00', 'Failed', false],
];

const LETTER_BANDS: [number, number, string, string, boolean][] = [
  [97, 100, 'A+', 'Passed', true],
  [93, 96.99, 'A', 'Passed', true],
  [90, 92.99, 'A-', 'Passed', true],
  [87, 89.99, 'B+', 'Passed', true],
  [83, 86.99, 'B', 'Passed', true],
  [80, 82.99, 'B-', 'Passed', true],
  [77, 79.99, 'C+', 'Passed', true],
  [73, 76.99, 'C', 'Passed', true],
  [70, 72.99, 'C-', 'Passed', true],
  [67, 69.99, 'D+', 'Passed', true],
  [60, 66.99, 'D', 'Passed', true],
  [0, 59.99, 'F', 'Failed', false],
];

const DEPED_BANDS: [number, number, string, string, boolean][] = [
  [90, 100, 'O', 'Outstanding', true],
  [85, 89.99, 'VS', 'Very Satisfactory', true],
  [80, 84.99, 'S', 'Satisfactory', true],
  [75, 79.99, 'FS', 'Fairly Satisfactory', true],
  [0, 74.99, 'D', 'Did Not Meet Expectations', false],
];

async function countOf(table: string): Promise<number> {
  const rows = await api.select<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table}`);
  return Number(rows[0]?.c ?? 0);
}

export async function seedIfEmpty(next: SeedApi): Promise<void> {
  api = next;
  if (await countOf('transmutation_groups') > 0) return;
  const groupDeped = 'group-deped';
  const groupUniv = 'group-university';
  const groupCustom = 'group-custom';
  const tableDeped = 'table-deped-60-75';
  const tableChed = 'table-ched-50';
  const tableRaw = 'table-raw';

  await api.transaction(async () => {
    if (await countOf('academic_years') === 0) {
      await api.run(
        `INSERT INTO academic_years (id, name, is_active, created_at) VALUES (?, ?, 1, ?)`,
        ['year-2026-2027', '2026-2027', new Date().toISOString()],
      );
      await api.run(
        `INSERT INTO academic_terms (id, academic_year_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)`,
        ['term-2026-1', 'year-2026-2027', '1st Semester', 0, 50],
      );
      await api.run(
        `INSERT INTO academic_terms (id, academic_year_id, name, order_index, weight_percentage) VALUES (?, ?, ?, ?, ?)`,
        ['term-2026-2', 'year-2026-2027', '2nd Semester', 1, 50],
      );
    }

    await api.run(`INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 1)`, [groupDeped, 'DepEd K-12']);
    await api.run(`INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 1)`, [groupUniv, 'University Standard']);
    await api.run(`INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 1)`, [groupCustom, 'Custom']);

    await api.run(
      `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin) VALUES (?, ?, ?, 'LOOKUP_TABLE', 60, 1)`,
      [tableDeped, groupDeped, 'DepEd 60-to-75 Base'],
    );
    await api.run(
      `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin) VALUES (?, ?, ?, 'LINEAR_FORMULA', 50, 1)`,
      [tableChed, groupUniv, 'CHED 50% Passing Base'],
    );
    await api.run(
      `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin) VALUES (?, ?, ?, 'LINEAR_FORMULA', 0, 1)`,
      [tableRaw, groupUniv, 'Raw Percentage'],
    );

    for (const range of depedRanges()) {
      await api.run(
        `INSERT INTO transmutation_ranges (id, table_id, min_percentage, max_percentage, transmuted_value) VALUES (?, ?, ?, ?, ?)`,
        [uid(), tableDeped, range.min, range.max, range.value],
      );
    }

    await insertScale('scale-univ-1-5', '1.00 – 5.00 University Scale', UNIVERSITY_BANDS);
    await insertScale('scale-letter', 'A+ to F Letter Scale', LETTER_BANDS);
    await insertScale('scale-deped-desc', 'DepEd Descriptors (O, VS, S, FS, D)', DEPED_BANDS);
    await insertScale('scale-numeric', 'Numeric Percentage', [
      [75, 100, '__NUMERIC__', 'Passed', true],
      [0, 74.99, '__NUMERIC__', 'Failed', false],
    ]);
  });
}

async function insertScale(
  id: string,
  name: string,
  bands: [number, number, string, string, boolean][],
): Promise<void> {
  await api.run(`INSERT INTO grade_scales (id, name, is_builtin) VALUES (?, ?, 1)`, [id, name]);
  for (const [min, max, display, remark, passing] of bands) {
    await api.run(
      `INSERT INTO grade_scale_ranges (id, scale_id, min_grade, max_grade, display_value, remark, is_passing) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uid(), id, min, max, display, remark, passing ? 1 : 0],
    );
  }
}
