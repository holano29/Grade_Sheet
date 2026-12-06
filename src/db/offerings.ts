import { uid } from '../lib/format';
import { iconForTitle } from '../lib/categoryIcons';
import { DEFAULT_TEMPLATE } from './seeds';
import { run, select, setSetting, transaction } from './database';
import type {
  ComponentSubtype,
  ComputationMode,
  Course,
  GradeNode,
  GradeTemplate,
  GradeTemplateNode,
  Instructor,
  Program,
  YearSection,
} from '../types';
import type { GroupFile, ScaleFile } from '../engine/tableExchange';

type Row = Record<string, unknown>;

function text(value: unknown): string {
  return value == null ? '' : String(value);
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function rows(sql: string, params: (string | number | null)[] = []): Promise<Row[]> {
  return select<Row>(sql, params);
}

async function ensureColumn(table: string, column: string, statement: string): Promise<void> {
  const info = await select<{ name: string }>(`PRAGMA table_info(${table})`);
  if (info.some((row) => row.name === column)) return;
  await run(statement);
}

function pointGrade(score: number, size: number): number {
  if (score <= 0) return 60;
  return Math.round((60 + (score / size) * 40) * 100) / 100;
}

async function seedPointGroup(): Promise<void> {
  const existing = await rows('SELECT id FROM transmutation_groups WHERE id = ?', ['group-points']);
  if (existing[0]) return;
  const sizes = [5, 10, 15, 20, 25, 30, 40, 50, 100];
  await transaction(async () => {
    await run('INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 1)', ['group-points', 'Point lookup']);
    for (const size of sizes) {
      const tableId = `table-points-${size}`;
      await run(
        `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin, kind, point_size)
         VALUES (?, ?, ?, 'LOOKUP_TABLE', 60, 1, 'SCORE', ?)`,
        [tableId, 'group-points', `${size} pts`, size],
      );
      for (let score = 0; score <= size; score += 1) {
        await run(
          'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
          [uid(), tableId, String(score), pointGrade(score, size), score],
        );
      }
      await run(
        'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
        [uid(), tableId, 'INC', 0, size + 1],
      );
    }
    const attendanceId = 'table-points-attendance';
    await run(
      `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin, kind, point_size)
       VALUES (?, ?, 'Attendance', 'LOOKUP_TABLE', 60, 1, 'ATTENDANCE', NULL)`,
      [attendanceId, 'group-points'],
    );
    const attendance: [string, number][] = [['0', 60], ['50', 70], ['60', 75], ['75', 80], ['80', 85], ['90', 95], ['100', 100], ['P', 100], ['L', 90], ['A', 60], ['E', 100]];
    for (let index = 0; index < attendance.length; index += 1) {
      const [key, value] = attendance[index];
      await run(
        'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
        [uid(), attendanceId, key, value, index],
      );
    }
  });
}

async function seedStandardTemplate(): Promise<void> {
  const existing = await rows('SELECT id FROM grade_templates WHERE id = ?', ['template-standard']);
  if (existing[0]) return;
  await transaction(async () => {
    await run('INSERT INTO grade_templates (id, name, is_builtin) VALUES (?, ?, 1)', ['template-standard', 'Standard college']);
    for (let categoryIndex = 0; categoryIndex < DEFAULT_TEMPLATE.length; categoryIndex += 1) {
      const category = DEFAULT_TEMPLATE[categoryIndex];
      const categoryId = uid();
      await run(
        `INSERT INTO grade_template_nodes (
          id, template_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, order_index
        ) VALUES (?, ?, NULL, 'CATEGORY', 'GENERAL', ?, ?, 100, 'SUM_THEN_TRANSMUTE', ?)`,
        [categoryId, 'template-standard', category.title, category.weight, categoryIndex],
      );
      for (let itemIndex = 0; itemIndex < category.children.length; itemIndex += 1) {
        const item = category.children[itemIndex];
        await run(
          `INSERT INTO grade_template_nodes (
            id, template_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, order_index
          ) VALUES (?, ?, ?, 'COMPONENT', ?, ?, ?, ?, 'SUM_THEN_TRANSMUTE', ?)`,
          [uid(), 'template-standard', categoryId, item.subtype, item.title, item.weight, item.max, itemIndex],
        );
      }
    }
  });
}

async function settingValue(key: string): Promise<string> {
  const found = await rows('SELECT value FROM app_settings WHERE key = ?', [key]);
  return text(found[0]?.value);
}

async function backfillClasses(): Promise<void> {
  const classes = await rows('SELECT * FROM classes');
  if (!classes.length) return;
  let programId = text((await rows(`SELECT id FROM programs WHERE code = 'GEN'`))[0]?.id);
  if (!programId) {
    programId = uid();
    await run('INSERT INTO programs (id, code, name) VALUES (?, ?, ?)', [programId, 'GEN', 'General']);
  }
  const teacher = (await settingValue('teacher_name')) || 'Instructor';
  let instructorId = text((await rows('SELECT id FROM instructors WHERE name = ?', [teacher]))[0]?.id);
  if (!instructorId) {
    instructorId = uid();
    await run('INSERT INTO instructors (id, name) VALUES (?, ?)', [instructorId, teacher]);
  }
  for (const cls of classes) {
    const classId = text(cls.id);
    let courseId = text(cls.course_id);
    if (!courseId) {
      const code = text(cls.subject_code);
      courseId = text((await rows('SELECT id FROM courses WHERE code = ?', [code]))[0]?.id);
      if (!courseId) {
        courseId = uid();
        await run('INSERT INTO courses (id, code, title, units) VALUES (?, ?, ?, 3)', [courseId, code, text(cls.subject_title) || code]);
      }
    }
    const linkedProgram = text(cls.program_id) || programId;
    let sectionId = text(cls.year_section_id);
    if (!sectionId) {
      const section = text(cls.section);
      sectionId = text((await rows(
        'SELECT id FROM year_sections WHERE program_id = ? AND year_level = ? AND section = ?',
        [linkedProgram, '', section],
      ))[0]?.id);
      if (!sectionId) {
        sectionId = uid();
        await run(
          'INSERT INTO year_sections (id, program_id, year_level, section) VALUES (?, ?, ?, ?)',
          [sectionId, linkedProgram, '', section],
        );
      }
    }
    let groupId = text(cls.transmutation_group_id);
    if (!groupId) {
      const node = await rows(
        'SELECT transmutation_table_id FROM grade_nodes WHERE class_id = ? AND transmutation_table_id IS NOT NULL LIMIT 1',
        [classId],
      );
      const tableId = text(node[0]?.transmutation_table_id);
      if (tableId) {
        groupId = text((await rows('SELECT group_id FROM transmutation_tables WHERE id = ?', [tableId]))[0]?.group_id);
      }
      if (!groupId) groupId = 'group-deped';
    }
    await run(
      `UPDATE classes SET course_id = ?, program_id = ?, year_section_id = ?, instructor_id = ?, transmutation_group_id = ?
       WHERE id = ?`,
      [courseId, linkedProgram, sectionId, text(cls.instructor_id) || instructorId, groupId, classId],
    );
  }
}

async function seedDefaults(): Promise<void> {
  if (!(await settingValue('default_transmutation_group_id'))) await setSetting('default_transmutation_group_id', 'group-deped');
  if (!(await settingValue('default_grade_scale_id'))) await setSetting('default_grade_scale_id', 'scale-deped-desc');
  if (!(await settingValue('default_template_id'))) await setSetting('default_template_id', 'template-standard');
}

export async function migrateOfferings(): Promise<void> {
  await ensureColumn('classes', 'course_id', 'ALTER TABLE classes ADD COLUMN course_id TEXT');
  await ensureColumn('classes', 'program_id', 'ALTER TABLE classes ADD COLUMN program_id TEXT');
  await ensureColumn('classes', 'year_section_id', 'ALTER TABLE classes ADD COLUMN year_section_id TEXT');
  await ensureColumn('classes', 'instructor_id', 'ALTER TABLE classes ADD COLUMN instructor_id TEXT');
  await ensureColumn('classes', 'transmutation_group_id', 'ALTER TABLE classes ADD COLUMN transmutation_group_id TEXT');
  await ensureColumn('classes', 'signatories', `ALTER TABLE classes ADD COLUMN signatories TEXT NOT NULL DEFAULT '[]'`);
  await ensureColumn('transmutation_tables', 'kind', `ALTER TABLE transmutation_tables ADD COLUMN kind TEXT NOT NULL DEFAULT 'PERCENT'`);
  await ensureColumn('transmutation_tables', 'point_size', 'ALTER TABLE transmutation_tables ADD COLUMN point_size REAL');
  await ensureColumn('student_scores', 'raw_mark', `ALTER TABLE student_scores ADD COLUMN raw_mark TEXT NOT NULL DEFAULT ''`);
  await seedPointGroup();
  await seedStandardTemplate();
  await backfillClasses();
  await seedDefaults();
}

export async function saveProgram(program: Program): Promise<void> {
  const existing = await rows('SELECT id FROM programs WHERE id = ?', [program.id]);
  if (existing[0]) {
    await run('UPDATE programs SET code = ?, name = ? WHERE id = ?', [program.code, program.name, program.id]);
    return;
  }
  await run('INSERT INTO programs (id, code, name) VALUES (?, ?, ?)', [program.id, program.code, program.name]);
}

export async function deleteProgram(id: string): Promise<void> {
  const used = await rows('SELECT id FROM classes WHERE program_id = ? LIMIT 1', [id]);
  if (used[0]) throw new Error('A class still uses this program.');
  await run('UPDATE year_sections SET program_id = NULL WHERE program_id = ?', [id]);
  await run('DELETE FROM programs WHERE id = ?', [id]);
}

export async function saveCourse(course: Course): Promise<void> {
  const existing = await rows('SELECT id FROM courses WHERE id = ?', [course.id]);
  if (existing[0]) {
    await run('UPDATE courses SET code = ?, title = ?, units = ? WHERE id = ?', [course.code, course.title, course.units, course.id]);
    await run('UPDATE classes SET subject_code = ?, subject_title = ? WHERE course_id = ?', [course.code, course.title, course.id]);
    return;
  }
  await run('INSERT INTO courses (id, code, title, units) VALUES (?, ?, ?, ?)', [course.id, course.code, course.title, course.units]);
}

export async function deleteCourse(id: string): Promise<void> {
  const used = await rows('SELECT id FROM classes WHERE course_id = ? LIMIT 1', [id]);
  if (used[0]) throw new Error('A class still uses this course.');
  await run('DELETE FROM courses WHERE id = ?', [id]);
}

export async function saveYearSection(section: YearSection): Promise<void> {
  const existing = await rows('SELECT id FROM year_sections WHERE id = ?', [section.id]);
  if (existing[0]) {
    await run('UPDATE year_sections SET program_id = ?, year_level = ?, section = ? WHERE id = ?', [
      section.program_id,
      section.year_level,
      section.section,
      section.id,
    ]);
    return;
  }
  await run('INSERT INTO year_sections (id, program_id, year_level, section) VALUES (?, ?, ?, ?)', [
    section.id,
    section.program_id,
    section.year_level,
    section.section,
  ]);
}

export async function deleteYearSection(id: string): Promise<void> {
  const used = await rows('SELECT id FROM classes WHERE year_section_id = ? LIMIT 1', [id]);
  if (used[0]) throw new Error('A class still uses this year and section.');
  await run('DELETE FROM year_sections WHERE id = ?', [id]);
}

export async function saveInstructor(instructor: Instructor): Promise<void> {
  const existing = await rows('SELECT id FROM instructors WHERE id = ?', [instructor.id]);
  if (existing[0]) {
    await run('UPDATE instructors SET name = ? WHERE id = ?', [instructor.name, instructor.id]);
    return;
  }
  await run('INSERT INTO instructors (id, name) VALUES (?, ?)', [instructor.id, instructor.name]);
}

export async function deleteInstructor(id: string): Promise<void> {
  const used = await rows('SELECT id FROM classes WHERE instructor_id = ? LIMIT 1', [id]);
  if (used[0]) throw new Error('A class still uses this instructor.');
  await run('DELETE FROM instructors WHERE id = ?', [id]);
}

export async function renameTransmutationGroup(id: string, name: string): Promise<void> {
  await run('UPDATE transmutation_groups SET name = ? WHERE id = ?', [name, id]);
}

export async function deleteTransmutationGroup(id: string): Promise<void> {
  const group = await rows('SELECT is_builtin FROM transmutation_groups WHERE id = ?', [id]);
  if (!group[0]) return;
  if (Number(group[0].is_builtin) === 1) throw new Error('Built-in transmutation groups stay in the grade book. Duplicate one to change it, or edit its tables.');
  await run('UPDATE classes SET transmutation_group_id = NULL WHERE transmutation_group_id = ?', [id]);
  await run('DELETE FROM transmutation_entries WHERE table_id IN (SELECT id FROM transmutation_tables WHERE group_id = ?)', [id]);
  await run('DELETE FROM transmutation_ranges WHERE table_id IN (SELECT id FROM transmutation_tables WHERE group_id = ?)', [id]);
  await run('UPDATE grade_nodes SET transmutation_table_id = NULL WHERE transmutation_table_id IN (SELECT id FROM transmutation_tables WHERE group_id = ?)', [id]);
  await run('DELETE FROM transmutation_tables WHERE group_id = ?', [id]);
  await run('DELETE FROM transmutation_groups WHERE id = ?', [id]);
}

export async function importTransmutationGroup(file: GroupFile): Promise<void> {
  const groupId = uid();
  await transaction(async () => {
    await run('INSERT INTO transmutation_groups (id, name, is_builtin) VALUES (?, ?, 0)', [groupId, file.name.trim() || 'Imported group']);
    for (const table of file.tables) {
      const tableId = uid();
      await run(
        `INSERT INTO transmutation_tables (id, group_id, name, method, passing_base, is_builtin, kind, point_size)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
        [tableId, groupId, table.name, table.method, table.passingBase, table.tableKind, table.pointSize],
      );
      for (let index = 0; index < table.entries.length; index += 1) {
        const entry = table.entries[index];
        await run(
          'INSERT INTO transmutation_entries (id, table_id, input_key, output_value, sort_order) VALUES (?, ?, ?, ?, ?)',
          [uid(), tableId, entry.input, entry.output, index],
        );
      }
      for (const range of table.ranges) {
        await run(
          'INSERT INTO transmutation_ranges (id, table_id, min_percentage, max_percentage, transmuted_value) VALUES (?, ?, ?, ?, ?)',
          [uid(), tableId, range.min, range.max, range.value],
        );
      }
    }
  });
}

export async function importGradeRepresentation(file: ScaleFile): Promise<void> {
  const scaleId = uid();
  await transaction(async () => {
    await run('INSERT INTO grade_scales (id, name, is_builtin) VALUES (?, ?, 0)', [scaleId, file.name.trim() || 'Imported representation']);
    for (const band of file.bands) {
      await run(
        'INSERT INTO grade_scale_ranges (id, scale_id, min_grade, max_grade, display_value, remark, is_passing) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uid(), scaleId, band.min, band.max, band.display, band.remark, band.passing ? 1 : 0],
      );
    }
  });
}

function mapTemplateNode(row: Row): GradeTemplateNode {
  const subtype = text(row.component_subtype);
  const mode = text(row.computation_mode);
  return {
    id: text(row.id),
    template_id: text(row.template_id),
    parent_id: text(row.parent_id) || null,
    node_type: text(row.node_type) === 'CATEGORY' ? 'CATEGORY' : 'COMPONENT',
    component_subtype: subtype === 'ATTENDANCE' || subtype === 'RECITATION' || subtype === 'DEPORTMENT' ? subtype : 'GENERAL',
    title: text(row.title),
    weight_percentage: num(row.weight_percentage),
    max_score: num(row.max_score, 100),
    computation_mode: mode === 'TRANSMUTE_THEN_AVERAGE' ? 'TRANSMUTE_THEN_AVERAGE' : 'SUM_THEN_TRANSMUTE',
    order_index: num(row.order_index),
  };
}

export async function replaceTemplate(template: GradeTemplate, nodes: GradeTemplateNode[]): Promise<void> {
  if (template.is_builtin) throw new Error('Built-in templates stay as they are. Duplicate one to edit it.');
  await transaction(async () => {
    const existing = await rows('SELECT id FROM grade_templates WHERE id = ?', [template.id]);
    if (existing[0]) {
      await run('UPDATE grade_templates SET name = ? WHERE id = ?', [template.name, template.id]);
      await run('DELETE FROM grade_template_nodes WHERE template_id = ?', [template.id]);
    } else {
      await run('INSERT INTO grade_templates (id, name, is_builtin) VALUES (?, ?, 0)', [template.id, template.name]);
    }
    for (const node of nodes) {
      await run(
        `INSERT INTO grade_template_nodes (
          id, template_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, order_index
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          node.id,
          template.id,
          node.parent_id,
          node.node_type,
          node.component_subtype,
          node.title,
          node.weight_percentage,
          node.max_score,
          node.computation_mode,
          node.order_index,
        ],
      );
    }
  });
}

export async function deleteTemplate(id: string): Promise<void> {
  const template = await rows('SELECT is_builtin FROM grade_templates WHERE id = ?', [id]);
  if (Number(template[0]?.is_builtin) === 1) throw new Error('Built-in templates stay in the grade book.');
  await run('DELETE FROM grade_template_nodes WHERE template_id = ?', [id]);
  await run('DELETE FROM grade_templates WHERE id = ?', [id]);
}

export async function templateNodes(templateId: string): Promise<GradeTemplateNode[]> {
  return (await rows('SELECT * FROM grade_template_nodes WHERE template_id = ? ORDER BY order_index', [templateId])).map(mapTemplateNode);
}

export async function applyGradeTemplate(classId: string, templateId: string, tableId: string | null): Promise<void> {
  const nodes = await templateNodes(templateId);
  if (!nodes.length) throw new Error('That template has no components.');
  const idMap = new Map<string, string>();
  await transaction(async () => {
    await run('DELETE FROM component_groups WHERE category_id IN (SELECT id FROM grade_nodes WHERE class_id = ?)', [classId]);
    await run('DELETE FROM grade_nodes WHERE class_id = ? AND parent_id IS NOT NULL', [classId]);
    await run('DELETE FROM grade_nodes WHERE class_id = ?', [classId]);
    for (const node of nodes.filter((item) => item.node_type === 'CATEGORY')) {
      const id = uid();
      idMap.set(node.id, id);
      await insertCopiedNode(classId, id, null, node, tableId);
    }
    for (const node of nodes.filter((item) => item.node_type === 'COMPONENT')) {
      await insertCopiedNode(classId, uid(), idMap.get(node.parent_id ?? '') ?? null, node, null);
    }
  });
}

async function insertCopiedNode(
  classId: string,
  id: string,
  parentId: string | null,
  node: GradeTemplateNode,
  tableId: string | null,
): Promise<void> {
  await run(
    `INSERT INTO grade_nodes (
      id, class_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, transmutation_table_id, is_locked, order_index, icon
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      id,
      classId,
      parentId,
      node.node_type,
      node.component_subtype,
      node.title,
      node.weight_percentage,
      node.max_score,
      node.computation_mode,
      node.node_type === 'CATEGORY' ? tableId : null,
      node.order_index,
      node.node_type === 'CATEGORY' ? iconForTitle(node.title) : '',
    ],
  );
}

export async function saveStructureTemplate(name: string, nodes: GradeNode[]): Promise<string> {
  const templateId = uid();
  const idMap = new Map<string, string>();
  await transaction(async () => {
    await run('INSERT INTO grade_templates (id, name, is_builtin) VALUES (?, ?, 0)', [templateId, name]);
    for (const node of nodes.filter((item) => item.node_type === 'CATEGORY')) {
      const id = uid();
      idMap.set(node.id, id);
      await insertTemplateNode(templateId, id, null, node);
    }
    for (const node of nodes.filter((item) => item.node_type === 'COMPONENT')) {
      await insertTemplateNode(templateId, uid(), idMap.get(node.parent_id ?? '') ?? null, node);
    }
  });
  return templateId;
}

async function insertTemplateNode(templateId: string, id: string, parentId: string | null, node: GradeNode): Promise<void> {
  await run(
    `INSERT INTO grade_template_nodes (
      id, template_id, parent_id, node_type, component_subtype, title, weight_percentage, max_score, computation_mode, order_index
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, templateId, parentId, node.node_type, node.component_subtype, node.title, node.weight_percentage, node.max_score, node.computation_mode, node.order_index],
  );
}

export function subtypeOf(value: string): ComponentSubtype {
  return value === 'ATTENDANCE' || value === 'RECITATION' || value === 'DEPORTMENT' ? value : 'GENERAL';
}

export function modeOf(value: string): ComputationMode {
  return value === 'TRANSMUTE_THEN_AVERAGE' ? 'TRANSMUTE_THEN_AVERAGE' : 'SUM_THEN_TRANSMUTE';
}
