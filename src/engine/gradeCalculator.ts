import { round2, uid } from '../lib/format';
import { maxMeetingHours } from './scheduleGenerator';
import type { ScheduleSlot } from '../types';
import type {
  AttendanceLegend,
  AttendanceRecord,
  ClassSession,
  ComponentGroup,
  ComputationMode,
  ContributionMode,
  GradeNode,
  GradeScaleRange,
  RecitationColumn,
  RecitationExtraPoint,
  RecitationRecord,
  RosterEntry,
  StudentScore,
  TransmutationEntry,
  TransmutationRange,
  TransmutationTable,
} from '../types';
import { NUMERIC_DISPLAY } from '../types';

export interface WeightCheck {
  sum: number;
  remaining: number;
  valid: boolean;
  label: string;
}

export interface ComponentScore {
  nodeId: string;
  raw: number | null;
  mark: string;
  max: number;
  percentage: number | null;
  transmuted: number | null;
  lookedUp: boolean;
  share: number | null;
  contribution: number | null;
}

export interface GradeContext {
  entries?: TransmutationEntry[];
  groupId?: string | null;
  periods?: { id: string; name: string; weight_percentage: number }[];
  componentGroups?: ComponentGroup[];
}

export interface CategoryScore {
  nodeId: string;
  title: string;
  weight: number;
  mode: ComputationMode;
  percentage: number | null;
  transmuted: number | null;
  components: ComponentScore[];
}

export interface Representation {
  display: string;
  remark: string;
  passing: boolean | null;
  risk: 'none' | 'ok' | 'watch' | 'fail';
}

export interface StudentResult {
  studentId: string;
  categories: CategoryScore[];
  periods: { periodId: string; title: string; weight: number; numeric: number | null }[];
  numeric: number | null;
  representation: Representation;
}

export interface ClassStats {
  mean: number | null;
  median: number | null;
  highest: number | null;
  lowest: number | null;
  atRisk: number;
  failing: number;
  graded: number;
}

export interface NumberStats {
  mean: number | null;
  median: number | null;
  high: number | null;
  low: number | null;
}

function childNodes(nodes: GradeNode[], classId: string, parentId: string | null): GradeNode[] {
  return nodes
    .filter((node) => node.class_id === classId && node.parent_id === parentId)
    .sort((a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title));
}

function scoreOf(scores: StudentScore[], studentId: string, nodeId: string): StudentScore | undefined {
  return scores.find((score) => score.student_id === studentId && score.node_id === nodeId);
}

export function canonicalKey(value: number): string {
  const rounded = round2(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function lookupEntry(raw: number | null, mark: string, entries: TransmutationEntry[]): number | null {
  const token = mark.trim();
  const exactKey = token || (raw === null ? '' : canonicalKey(raw));
  if (exactKey) {
    const exact = entries.find((entry) => entry.input_key.trim().toLowerCase() === exactKey.toLowerCase());
    if (exact) return round2(exact.output_value);
    const asNumber = Number(exactKey);
    if (Number.isFinite(asNumber)) {
      const numericExact = entries.find((entry) => {
        const key = Number(entry.input_key.trim());
        return Number.isFinite(key) && Math.abs(key - asNumber) < 0.001;
      });
      if (numericExact) return round2(numericExact.output_value);
    }
  }
  const probe = token ? Number(token) : raw;
  if (probe === null || !Number.isFinite(probe)) return null;
  const numeric = entries
    .map((entry) => ({ key: Number(entry.input_key.trim()), value: entry.output_value }))
    .filter((entry) => Number.isFinite(entry.key))
    .sort((a, b) => a.key - b.key);
  if (!numeric.length || probe < numeric[0].key - 0.001) return null;
  let match = numeric[0];
  for (const entry of numeric) {
    if (entry.key <= probe + 0.001) match = entry;
  }
  return round2(match.value);
}

function tableForComponent(
  node: GradeNode,
  category: GradeNode,
  tables: TransmutationTable[],
  groupId: string | null,
): TransmutationTable | undefined {
  const groupTables = groupId ? tables.filter((table) => table.group_id === groupId) : [];
  if (node.component_subtype === 'ATTENDANCE') {
    const attendance = groupTables.find((table) => table.kind === 'ATTENDANCE');
    if (attendance) return attendance;
  } else {
    const sized = groupTables.find((table) => table.kind === 'SCORE' && table.point_size !== null && Math.abs(table.point_size - node.max_score) < 0.051);
    if (sized) return sized;
  }
  const explicitId = node.transmutation_table_id ?? category.transmutation_table_id;
  return tables.find((table) => table.id === explicitId) ?? groupTables.find((table) => table.kind === 'PERCENT');
}

function gradeComponent(
  raw: number | null,
  mark: string,
  max: number,
  table: TransmutationTable | undefined,
  entries: TransmutationEntry[],
  tables: TransmutationTable[],
  ranges: TransmutationRange[],
): Pick<ComponentScore, 'percentage' | 'transmuted' | 'lookedUp'> {
  const tableEntries = table ? entries.filter((entry) => entry.table_id === table.id) : [];
  if (tableEntries.length && (raw !== null || mark.trim())) {
    const found = lookupEntry(raw, mark, tableEntries);
    if (found !== null) return { percentage: found, transmuted: found, lookedUp: true };
    if (mark.trim() && raw === null) return { percentage: null, transmuted: null, lookedUp: true };
  }
  if (raw === null) return { percentage: null, transmuted: null, lookedUp: false };
  const percentage = max > 0 ? Math.min(100, (raw / max) * 100) : 0;
  return {
    percentage: round2(percentage),
    transmuted: applyTransmutation(percentage, table?.id ?? null, tables, ranges),
    lookedUp: false,
  };
}

export function applyTransmutation(
  percentage: number,
  tableId: string | null,
  tables: TransmutationTable[],
  ranges: TransmutationRange[],
): number {
  const pct = round2(Math.max(0, percentage));
  const table = tables.find((item) => item.id === tableId);
  if (!table || table.method === 'LINEAR_FORMULA') {
    const base = table?.passing_base ?? 0;
    if (base <= 0) return pct;
    return round2(base + (pct * (100 - base)) / 100);
  }
  const brackets = ranges
    .filter((range) => range.table_id === table.id)
    .sort((a, b) => a.min_percentage - b.min_percentage);
  const match = brackets.find((range) => pct >= range.min_percentage && pct <= range.max_percentage);
  if (match) return round2(match.transmuted_value);
  if (brackets.length === 0) return pct;
  const nearest = brackets.reduce((best, range) => {
    const mid = (range.min_percentage + range.max_percentage) / 2;
    const bestMid = (best.min_percentage + best.max_percentage) / 2;
    return Math.abs(mid - pct) < Math.abs(bestMid - pct) ? range : best;
  });
  return round2(nearest.transmuted_value);
}

export function previewTransmutation(
  table: TransmutationTable,
  ranges: TransmutationRange[],
  samples = [0, 50, 60, 75, 90, 100],
): { percentage: number; value: number }[] {
  return samples.map((percentage) => ({
    percentage,
    value: applyTransmutation(percentage, table.id, [table], ranges),
  }));
}

export function describeGrade(numeric: number | null, scaleRanges: GradeScaleRange[]): Representation {
  if (numeric === null) {
    return { display: '—', remark: 'Incomplete', passing: null, risk: 'none' };
  }
  if (scaleRanges.length === 0) {
    const passing = numeric >= 75;
    return {
      display: round2(numeric).toFixed(2),
      remark: passing ? 'Passed' : 'Failed',
      passing,
      risk: passing ? (numeric < 78 ? 'watch' : 'ok') : 'fail',
    };
  }
  const matches = scaleRanges.filter(
    (range) => numeric >= range.min_grade - 0.001 && numeric <= range.max_grade + 0.001,
  );
  matches.sort((a, b) => a.max_grade - a.min_grade - (b.max_grade - b.min_grade));
  const range = matches[0];
  if (!range) {
    return { display: round2(numeric).toFixed(2), remark: 'No scale match', passing: null, risk: 'watch' };
  }
  const passingFloors = scaleRanges.filter((item) => item.is_passing).map((item) => item.min_grade);
  const floor = passingFloors.length ? Math.min(...passingFloors) : 75;
  const passing = range.is_passing;
  return {
    display: range.display_value === NUMERIC_DISPLAY ? round2(numeric).toFixed(2) : range.display_value,
    remark: range.remark,
    passing,
    risk: !passing ? 'fail' : numeric < floor + 3 ? 'watch' : 'ok',
  };
}

function blend(
  pairs: { weight: number; value: number }[],
): number {
  const weightSum = pairs.reduce((sum, pair) => sum + pair.weight, 0);
  if (weightSum > 0) {
    return pairs.reduce((sum, pair) => sum + pair.weight * pair.value, 0) / weightSum;
  }
  return pairs.reduce((sum, pair) => sum + pair.value, 0) / pairs.length;
}

/** Stated percentage of a level: each child keeps its own share of 100, and a missing child is not given to the others. */
function statedShare(pairs: { weight: number; value: number }[]): number | null {
  if (!pairs.length) return null;
  return pairs.reduce((sum, pair) => sum + (pair.weight * pair.value) / 100, 0);
}

function wholeGrade(value: number): number {
  return Math.round(value);
}

interface BlendPiece {
  ids: string[];
  weight: number;
  percentage: number;
  lookupPercentage: number;
  transmuted: number;
}

function blendPieces(
  category: GradeNode,
  recorded: { component: ComponentScore; node: GradeNode }[],
  groups: ComponentGroup[],
): BlendPiece[] {
  const mode: ContributionMode = category.contribution_mode ?? 'CUSTOM';
  const asPiece = (members: { component: ComponentScore; node: GradeNode }[], weight: number): BlendPiece => {
    const count = members.length || 1;
    const average = (pick: (component: ComponentScore) => number) =>
      members.reduce((sum, pair) => sum + pick(pair.component), 0) / count;
    return {
      ids: members.map((pair) => pair.component.nodeId),
      weight,
      percentage: average((component) => component.percentage ?? 0),
      lookupPercentage: average((component) => component.percentage ?? component.transmuted ?? 0),
      transmuted: average((component) => component.transmuted ?? 0),
    };
  };
  if (mode !== 'GROUPS') {
    return recorded.map((pair) => asPiece([pair], mode === 'EQUAL' ? 1 : pair.node.weight_percentage));
  }
  const mine = groups.filter((group) => group.category_id === category.id);
  const buckets = new Map<string, { component: ComponentScore; node: GradeNode }[]>();
  const loose: { component: ComponentScore; node: GradeNode }[] = [];
  for (const pair of recorded) {
    const group = mine.find((item) => item.id === pair.node.group_id);
    if (!group) {
      loose.push(pair);
      continue;
    }
    const list = buckets.get(group.id) ?? [];
    list.push(pair);
    buckets.set(group.id, list);
  }
  const pieces = mine
    .filter((group) => (buckets.get(group.id)?.length ?? 0) > 0)
    .map((group) => asPiece(buckets.get(group.id) ?? [], group.weight_percentage));
  for (const pair of loose) pieces.push(asPiece([pair], pair.node.weight_percentage));
  return pieces;
}

function assignShares(pieces: BlendPiece[], shares: Map<string, number>, fixed: boolean) {
  const weightSum = pieces.reduce((sum, piece) => sum + piece.weight, 0);
  for (const piece of pieces) {
    const pieceShare = fixed ? piece.weight : weightSum > 0 ? (piece.weight / weightSum) * 100 : 100 / pieces.length;
    const each = piece.ids.length ? pieceShare / piece.ids.length : 0;
    for (const id of piece.ids) shares.set(id, each);
  }
}

export function isExcusedMark(mark: string): boolean {
  const token = mark.trim().toUpperCase();
  return token === 'X' || token === 'EX' || token === 'EXCUSED';
}

function leftOut(component: ComponentScore): boolean {
  return component.raw === null && isExcusedMark(component.mark) && component.percentage === null && component.transmuted === null;
}

export function computeStudent(
  studentId: string,
  classId: string,
  nodes: GradeNode[],
  scores: StudentScore[],
  tables: TransmutationTable[],
  ranges: TransmutationRange[],
  scaleRanges: GradeScaleRange[],
  context: GradeContext = {},
): StudentResult {
  const entries = context.entries ?? [];
  const groupId = context.groupId ?? null;
  const categories = childNodes(nodes, classId, null).map((category) => {
    const componentNodes = childNodes(nodes, classId, category.id);
    const components: ComponentScore[] = componentNodes.map((node) => {
      const score = scoreOf(scores, studentId, node.id);
      const raw = score ? score.raw_score : null;
      const mark = score?.raw_mark?.trim() ?? '';
      const graded = gradeComponent(raw, mark, node.max_score, tableForComponent(node, category, tables, groupId), entries, tables, ranges);
      return { nodeId: node.id, raw, mark, max: node.max_score, share: null, contribution: null, ...graded };
    });
    const recorded = components
      .map((component, index) => ({ component, node: componentNodes[index] }))
      .filter((pair): pair is { component: ComponentScore; node: GradeNode } => pair.node !== undefined && !leftOut(pair.component) && (pair.component.raw !== null || Boolean(pair.component.mark)));

    let percentage: number | null = null;
    let transmuted: number | null = null;
    const shares = new Map<string, number>();
    if (recorded.length > 0) {
      const pieces = blendPieces(category, recorded, context.componentGroups ?? []);
      const lookupUsed = recorded.some((pair) => pair.component.lookedUp);
      const weightSum = pieces.reduce((sum, piece) => sum + piece.weight, 0);
      const mode: ContributionMode = category.contribution_mode ?? 'CUSTOM';
      const custom = mode === 'CUSTOM';
      // A full set of stated percentages is combined on a 0–100 scale. A missing sub-group keeps its percentage unused.
      const fixedShare = mode !== 'EQUAL' && Math.abs(weightSum - 100) >= 0.051;
      const combine = (pairs: { weight: number; value: number }[]) => (fixedShare ? statedShare(pairs) ?? 0 : blend(pairs));
      if (lookupUsed) {
        percentage = combine(pieces.map((piece) => ({ weight: piece.weight, value: piece.lookupPercentage })));
        transmuted = combine(pieces.map((piece) => ({ weight: piece.weight, value: piece.transmuted })));
        assignShares(pieces, shares, fixedShare);
      } else if (category.computation_mode === 'SUM_THEN_TRANSMUTE') {
        if (custom && weightSum <= 0) {
          const rawSum = recorded.reduce((sum, pair) => sum + (pair.component.raw ?? 0), 0);
          const maxSum = recorded.reduce((sum, pair) => sum + pair.component.max, 0);
          percentage = maxSum > 0 ? (rawSum / maxSum) * 100 : 0;
          const each = maxSum > 0 ? null : 100 / recorded.length;
          for (const pair of recorded) {
            shares.set(pair.component.nodeId, each ?? (pair.component.max / maxSum) * 100);
          }
        } else {
          percentage = combine(pieces.map((piece) => ({ weight: piece.weight, value: piece.percentage })));
          assignShares(pieces, shares, fixedShare);
        }
        transmuted = applyTransmutation(percentage, category.transmutation_table_id, tables, ranges);
      } else {
        percentage = combine(pieces.map((piece) => ({ weight: piece.weight, value: piece.percentage })));
        transmuted = combine(pieces.map((piece) => ({ weight: piece.weight, value: piece.transmuted })));
        assignShares(pieces, shares, fixedShare);
      }
      percentage = round2(percentage);
      transmuted = round2(transmuted);
    }
    const scored = components.map((component) => {
      const share = shares.has(component.nodeId) ? round2(shares.get(component.nodeId) ?? 0) : null;
      const contribution = share !== null && transmuted !== null ? round2((transmuted * share) / 100) : null;
      return { ...component, share, contribution };
    });
    return {
      nodeId: category.id,
      title: category.title,
      weight: category.weight_percentage,
      mode: category.computation_mode,
      percentage,
      transmuted,
      components: scored,
    };
  });

  const periods = context.periods ?? [];
  const homePeriod = periods[0]?.id ?? '';
  const periodGrades = periods.map((period) => {
    const mine = categories.filter((category) => {
      const node = nodes.find((item) => item.id === category.nodeId);
      const periodId = node?.grading_period_id;
      return periodId ? periodId === period.id : period.id === homePeriod;
    });
    const graded = mine.filter((category) => category.transmuted !== null);
    const share = statedShare(graded.map((category) => ({ weight: category.weight, value: category.transmuted ?? 0 })));
    return {
      periodId: period.id,
      title: period.name,
      weight: period.weight_percentage,
      numeric: share === null ? null : wholeGrade(share),
    };
  });
  const present = categories.filter((category) => category.transmuted !== null);
  const gradedPeriods = periodGrades.filter((period) => period.numeric !== null);
  const fromPeriods = statedShare(gradedPeriods.map((period) => ({ weight: period.weight, value: period.numeric ?? 0 })));
  const fromCategories = statedShare(present.map((category) => ({ weight: category.weight, value: category.transmuted ?? 0 })));
  const numeric = periods.length
    ? fromPeriods === null ? null : wholeGrade(fromPeriods)
    : fromCategories === null ? null : wholeGrade(fromCategories);
  return {
    studentId,
    categories,
    periods: periodGrades,
    numeric,
    representation: describeGrade(numeric, scaleRanges),
  };
}

export function computeClass(
  students: RosterEntry[],
  classId: string,
  nodes: GradeNode[],
  scores: StudentScore[],
  tables: TransmutationTable[],
  ranges: TransmutationRange[],
  scaleRanges: GradeScaleRange[],
  context: GradeContext = {},
): StudentResult[] {
  return students.map((student) =>
    computeStudent(student.id, classId, nodes, scores, tables, ranges, scaleRanges, context),
  );
}

export function classStats(results: StudentResult[]): ClassStats {
  const graded = results.filter((result) => result.numeric !== null);
  const values = graded.map((result) => result.numeric as number);
  const summary = numberStats(values);
  return {
    mean: summary.mean,
    median: summary.median,
    highest: summary.high,
    lowest: summary.low,
    graded: graded.length,
    failing: results.filter((result) => result.representation.risk === 'fail').length,
    atRisk: results.filter((result) => result.representation.risk === 'watch' || result.representation.risk === 'fail').length,
  };
}

export function numberStats(values: number[]): NumberStats {
  if (values.length === 0) return { mean: null, median: null, high: null, low: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const sum = values.reduce((total, value) => total + value, 0);
  return {
    mean: round2(sum / values.length),
    median: round2(median),
    high: sorted[sorted.length - 1],
    low: sorted[0],
  };
}

export function categoriesInPeriod(
  nodes: GradeNode[],
  classId: string,
  periodId: string,
  homePeriodId: string,
): GradeNode[] {
  return categoriesOf(nodes, classId).filter((category) => (
    category.grading_period_id ? category.grading_period_id === periodId : periodId === homePeriodId
  ));
}

export function classComputationCheck(
  nodes: GradeNode[],
  classId: string,
  periods: { id: string; name: string; weight_percentage: number }[],
): WeightCheck {
  const periodSum = round2(periods.reduce((total, period) => total + period.weight_percentage, 0));
  const periodRemaining = round2(100 - periodSum);
  if (!periods.length || Math.abs(periodSum - 100) >= 0.051) {
    return {
      sum: periodSum,
      remaining: periodRemaining,
      valid: false,
      label: periods.length
        ? `Invalid: grading periods add up to ${periodSum}%`
        : 'Invalid: add a grading period',
    };
  }
  const home = periods[0]?.id ?? '';
  for (const period of periods) {
    const mine = categoriesInPeriod(nodes, classId, period.id, home);
    const sum = round2(mine.reduce((total, category) => total + category.weight_percentage, 0));
    if (!mine.length || Math.abs(sum - 100) >= 0.051) {
      return {
        sum,
        remaining: round2(100 - sum),
        valid: false,
        label: mine.length
          ? `Invalid: ${period.name} component groups add up to ${sum}%`
          : `Invalid: ${period.name} has no component groups`,
      };
    }
  }
  return { sum: 100, remaining: 0, valid: true, label: 'Valid: 100%' };
}

export function weightCheck(nodes: GradeNode[], classId: string, parentId: string | null): WeightCheck {
  const children = childNodes(nodes, classId, parentId);
  const sum = round2(children.reduce((total, node) => total + node.weight_percentage, 0));
  const remaining = round2(100 - sum);
  const valid = children.length > 0 && Math.abs(sum - 100) < 0.051;
  const label = children.length === 0
    ? 'Invalid: 0% — 100% remaining'
    : valid
      ? 'Valid: 100%'
      : remaining > 0
        ? `Invalid: ${sum}% — ${remaining}% remaining`
        : `Invalid: ${sum}% — ${Math.abs(remaining)}% over`;
  return { sum, remaining, valid, label };
}

function percentLabel(sum: number, remaining: number, valid: boolean, empty: string): string {
  if (empty) return empty;
  if (valid) return 'Valid: 100%';
  return remaining > 0
    ? `Invalid: ${sum}% — ${remaining}% remaining`
    : `Invalid: ${sum}% — ${Math.abs(remaining)}% over`;
}

export function contributionCheck(
  nodes: GradeNode[],
  classId: string,
  categoryId: string,
  groups: ComponentGroup[],
): WeightCheck {
  const category = nodes.find((node) => node.id === categoryId);
  const components = childNodes(nodes, classId, categoryId);
  const mode: ContributionMode = category?.contribution_mode ?? 'CUSTOM';
  if (mode === 'EQUAL') {
    const valid = components.length > 0;
    return {
      sum: valid ? 100 : 0,
      remaining: valid ? 0 : 100,
      valid,
      label: valid ? 'Valid: equal shares' : 'Invalid: add a component',
    };
  }
  if (mode === 'GROUPS') {
    const mine = groups.filter((group) => group.category_id === categoryId);
    const ungrouped = components.filter((node) => !mine.some((group) => group.id === node.group_id));
    const emptyGroups = mine.filter((group) => !components.some((node) => node.group_id === group.id));
    const values = [...mine.map((group) => group.weight_percentage), ...ungrouped.map((node) => node.weight_percentage)];
    const sum = round2(values.reduce((total, value) => total + value, 0));
    const remaining = round2(100 - sum);
    const outOfRange = values.some((value) => value < -0.001 || value > 100.001);
    const empty = components.length === 0
      ? 'Invalid: add a component'
      : mine.length === 0
        ? 'Invalid: add a group'
        : emptyGroups.length
          ? `Invalid: ${emptyGroups[0]?.title ?? 'A group'} has no components`
          : outOfRange
            ? 'Invalid: a percentage must be from 0 to 100'
            : '';
    const valid = !empty && Math.abs(sum - 100) < 0.051;
    const ungroupedNote = valid && ungrouped.length
      ? ` · ${ungrouped.length} not in a group`
      : '';
    return {
      sum,
      remaining,
      valid,
      label: `${percentLabel(sum, remaining, valid, empty)}${ungroupedNote}`,
    };
  }
  const values = components.map((node) => node.weight_percentage);
  const sum = round2(values.reduce((total, value) => total + value, 0));
  const remaining = round2(100 - sum);
  const outOfRange = values.some((value) => value < -0.001 || value > 100.001);
  const empty = components.length === 0
    ? 'Invalid: 0% — 100% remaining'
    : outOfRange
      ? 'Invalid: a percentage must be from 0 to 100'
      : '';
  const valid = !empty && Math.abs(sum - 100) < 0.051;
  return { sum, remaining, valid, label: percentLabel(sum, remaining, valid, empty) };
}

export function completion(
  students: RosterEntry[],
  nodeIds: string[],
  scores: StudentScore[],
): { filled: number; total: number } {
  const active = students.filter((student) => student.status === 'ACTIVE');
  if (nodeIds.length === 0) return { filled: 0, total: active.length };
  const filled = active.filter((student) =>
    nodeIds.every((nodeId) =>
      scores.some((score) => score.student_id === student.id && score.node_id === nodeId && score.raw_score !== null),
    ),
  ).length;
  return { filled, total: active.length };
}

export function defaultLegends(classId: string, maxHours: number): AttendanceLegend[] {
  const steps = Math.max(2, Math.ceil(Math.max(maxHours, 1)));
  const legends: AttendanceLegend[] = [
    { id: uid(), class_id: classId, code: 'P', label: 'Present', hours_deducted: 0, excused: false, role: 'present', sort_order: 0 },
    { id: uid(), class_id: classId, code: 'L', label: 'Late', hours_deducted: 0.5, excused: false, role: 'deduct', sort_order: 1 },
  ];
  for (let hour = 1; hour <= steps; hour += 1) {
    legends.push({
      id: uid(),
      class_id: classId,
      code: `L${hour}`,
      label: hour === 1 ? 'Late 1 hour' : `Late ${hour} hours`,
      hours_deducted: hour,
      excused: false,
      role: 'deduct',
      sort_order: 1 + hour,
    });
  }
  legends.push({ id: uid(), class_id: classId, code: 'A', label: 'Absent', hours_deducted: -1, excused: false, role: 'absent', sort_order: 80 });
  legends.push({ id: uid(), class_id: classId, code: 'E', label: 'Excused', hours_deducted: 0, excused: true, role: 'excused', sort_order: 81 });
  return legends;
}

export function legendsForSchedule(classId: string, slots: ScheduleSlot[]): AttendanceLegend[] {
  return defaultLegends(classId, maxMeetingHours(slots));
}

const BUILTIN_LEGENDS = defaultLegends('', 2);

export function findLegend(code: string, legends: AttendanceLegend[]): AttendanceLegend | undefined {
  const source = legends.length ? legends : BUILTIN_LEGENDS;
  return source.find((legend) => legend.code === code);
}

export function meetingCredit(hours: number, legend: AttendanceLegend | undefined): { earned: number; possible: number } | null {
  const span = round2(Math.max(0, hours));
  if (span === 0) return { earned: 0, possible: 0 };
  if (!legend) return { earned: 0, possible: span };
  if (legend.excused || legend.role === 'excused') return null;
  const deducted = legend.hours_deducted < 0 ? span : Math.max(0, legend.hours_deducted);
  return { earned: round2(Math.max(0, span - deducted)), possible: span };
}

export interface AttendanceTally {
  counts: Record<string, number>;
  earned: number;
  possible: number;
  percent: number | null;
}

export function tallyAttendance(
  records: Pick<AttendanceRecord, 'session_id' | 'status'>[],
  sessions: (Pick<ClassSession, 'id' | 'hours'> & { cancellation_reason_id?: string | null })[],
  legends: AttendanceLegend[],
): AttendanceTally {
  const counts: Record<string, number> = {};
  let earned = 0;
  let possible = 0;
  let held = 0;
  let excusedOnly = true;
  for (const record of records) {
    const session = sessions.find((item) => item.id === record.session_id);
    if (session?.cancellation_reason_id) continue;
    held += 1;
    counts[record.status] = (counts[record.status] ?? 0) + 1;
    const credit = meetingCredit(session?.hours ?? 1, findLegend(record.status, legends));
    if (!credit) continue;
    if (credit.possible === 0) continue;
    excusedOnly = false;
    earned += credit.earned;
    possible += credit.possible;
  }
  if (held === 0) return { counts, earned: 0, possible: 0, percent: null };
  if (excusedOnly) return { counts, earned: 0, possible: 0, percent: 100 };
  if (possible === 0) return { counts, earned: 0, possible: 0, percent: null };
  return { counts, earned: round2(earned), possible: round2(possible), percent: round2((earned / possible) * 100) };
}

export function attendanceBucket(status: string, hours: number, legends: AttendanceLegend[]): 'P' | 'L' | 'A' | 'E' {
  const credit = meetingCredit(hours, findLegend(status, legends));
  if (!credit) return 'E';
  if (credit.possible === 0 || credit.earned <= 0) return 'A';
  if (credit.earned < credit.possible) return 'L';
  return 'P';
}

export function attendanceRaw(
  records: Pick<AttendanceRecord, 'session_id' | 'status'>[],
  sessions: (Pick<ClassSession, 'id' | 'hours'> & { cancellation_reason_id?: string | null })[],
  legends: AttendanceLegend[],
  maxScore: number,
): number | null {
  const tally = tallyAttendance(records, sessions, legends);
  if (tally.percent === null) return null;
  return round2((tally.percent / 100) * maxScore);
}

export function componentPeriodId(node: GradeNode, nodes: GradeNode[]): string | null {
  if (node.grading_period_id) return node.grading_period_id;
  const parent = node.parent_id ? nodes.find((item) => item.id === node.parent_id) : undefined;
  return parent?.grading_period_id ?? null;
}

export function sessionsForPeriod<T extends { id: string; grading_period_id?: string | null }>(
  sessions: T[],
  periodId: string | null,
): T[] {
  if (!periodId) return sessions;
  return sessions.filter((session) => session.grading_period_id === periodId);
}

export function syncDerivedScores(
  roster: RosterEntry[],
  nodes: GradeNode[],
  attendance: AttendanceRecord[],
  recitation: RecitationRecord[],
  scores: StudentScore[],
  sessions: (Pick<ClassSession, 'id' | 'hours' | 'grading_period_id'> & { cancellation_reason_id?: string | null })[] = [],
  legends: AttendanceLegend[] = [],
  extraColumns: Pick<RecitationColumn, 'id' | 'grading_period_id'>[] = [],
  extraPoints: RecitationExtraPoint[] = [],
): StudentScore[] {
  const derivedIds = new Set(
    nodes
      .filter((node) => node.component_subtype === 'ATTENDANCE' || node.component_subtype === 'RECITATION')
      .map((node) => node.id),
  );
  const next = scores.filter((score) => !derivedIds.has(score.node_id));
  const attendanceNodes = nodes.filter((node) => node.node_type === 'COMPONENT' && node.component_subtype === 'ATTENDANCE');
  const recitationNodes = nodes.filter((node) => node.node_type === 'COMPONENT' && node.component_subtype === 'RECITATION');
  for (const student of roster) {
    const marks = attendance.filter((record) => record.student_id === student.id);
    const talks = recitation.filter((record) => record.student_id === student.id);
    for (const node of attendanceNodes) {
      const counted = sessionsForPeriod(sessions, componentPeriodId(node, nodes)).filter((session) => !session.cancellation_reason_id);
      const countedIds = new Set(counted.map((session) => session.id));
      const raw = attendanceRaw(marks.filter((record) => countedIds.has(record.session_id)), counted, legends, node.max_score);
      if (raw !== null) next.push({ student_id: student.id, node_id: node.id, raw_score: raw, raw_mark: '' });
    }
    for (const node of recitationNodes) {
      const periodId = componentPeriodId(node, nodes);
      const counted = sessionsForPeriod(sessions, periodId).filter((session) => !session.cancellation_reason_id);
      const countedIds = new Set(counted.map((session) => session.id));
      const columnIds = new Set((periodId ? extraColumns.filter((column) => column.grading_period_id === periodId) : extraColumns).map((column) => column.id));
      const periodTalks = talks.filter((record) => countedIds.has(record.session_id));
      const added = extraPoints.filter((point) => point.student_id === student.id && columnIds.has(point.column_id));
      if (!periodTalks.length && !added.length) continue;
      const raw = round2(periodTalks.reduce((sum, record) => sum + record.points, 0) + added.reduce((sum, point) => sum + point.points, 0));
      next.push({ student_id: student.id, node_id: node.id, raw_score: raw, raw_mark: '' });
    }
  }
  return next;
}

export function categoriesOf(nodes: GradeNode[], classId: string): GradeNode[] {
  return childNodes(nodes, classId, null);
}

export function componentsOf(nodes: GradeNode[], classId: string, categoryId: string): GradeNode[] {
  return childNodes(nodes, classId, categoryId);
}

export function descendants(nodes: GradeNode[], nodeId: string): GradeNode[] {
  const children = nodes.filter((node) => node.parent_id === nodeId);
  return children.flatMap((child) => [child, ...descendants(nodes, child.id)]);
}
