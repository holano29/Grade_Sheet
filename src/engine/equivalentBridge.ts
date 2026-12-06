import { useSyncExternalStore } from 'react';
import type { GradeContext, StudentResult } from './gradeCalculator';
import type { GradeNode, GradeScaleRange, StudentScore, TransmutationRange, TransmutationTable } from '../types';

export interface GradeBits {
  transmuted: number | null;
  share: number | null;
  contribution: number | null;
}

export interface EquivalentRequest {
  kind: 'equivalents';
  id: number;
  categoryId: string;
  classId: string;
  studentIds: string[];
  nodes: GradeNode[];
  scores: StudentScore[];
  tables: TransmutationTable[];
  ranges: TransmutationRange[];
  scaleRanges: GradeScaleRange[];
  context: GradeContext;
}

interface EquivalentReply {
  kind: 'equivalents';
  id: number;
  categoryId: string;
  grades: { studentId: string; category: number | null; components: Record<string, GradeBits> }[];
}

export interface ClassJob {
  kind: 'class';
  id: number;
  publish: boolean;
  classId: string;
  studentIds: string[];
  nodes: GradeNode[];
  scores: StudentScore[];
  tables: TransmutationTable[];
  ranges: TransmutationRange[];
  scaleRanges: GradeScaleRange[];
  context: GradeContext;
  part: number;
  parts: number;
}

interface ClassReply {
  kind: 'class';
  id: number;
  publish: boolean;
  classId: string;
  part: number;
  parts: number;
  results: StudentResult[];
}

type ClassPayload = Omit<ClassJob, 'kind' | 'id' | 'publish' | 'part' | 'parts'>;

const EMPTY: GradeBits = { transmuted: null, share: null, contribution: null };
const NO_RESULTS: StudentResult[] = [];

let sheet = {
  category: new Map<string, number | null>(),
  components: new Map<string, GradeBits>(),
};
let classView: { classId: string; results: StudentResult[] } = { classId: '', results: NO_RESULTS };
const listeners = new Set<() => void>();
const classListeners = new Set<() => void>();
const pool: Worker[] = [];
const partials = new Map<number, StudentResult[][]>();
const classWaiters = new Map<number, { resolve: (results: StudentResult[]) => void; job: ClassPayload }>();
let requestId = 0;
let jobId = 0;
let classViewId = 0;
let timer = 0;
let classTimer = 0;
let latest: Omit<EquivalentRequest, 'kind' | 'id'> | null = null;
let viewJob: ClassPayload | null = null;
let failed = false;

function key(left: string, right: string): string {
  return `${left}\0${right}`;
}

function publish(reply: EquivalentReply) {
  if (reply.kind !== 'equivalents' || reply.id !== requestId) return;
  const category = new Map<string, number | null>();
  const components = new Map<string, GradeBits>();
  for (const row of reply.grades) {
    category.set(key(row.studentId, reply.categoryId), row.category);
    for (const [nodeId, bits] of Object.entries(row.components)) components.set(key(row.studentId, nodeId), bits);
  }
  sheet = { category, components };
  listeners.forEach((listener) => listener());
}

function onClass(reply: ClassReply) {
  let group = partials.get(reply.id);
  if (!group) {
    group = new Array(reply.parts);
    partials.set(reply.id, group);
  }
  group[reply.part] = reply.results;
  for (let index = 0; index < reply.parts; index += 1) if (!group[index]) return;
  partials.delete(reply.id);
  const results = group.flat();
  const waiter = classWaiters.get(reply.id);
  if (waiter) {
    classWaiters.delete(reply.id);
    waiter.resolve(results);
  }
  if (reply.publish && reply.id === classViewId) {
    classView = { classId: reply.classId, results };
    classListeners.forEach((listener) => listener());
  }
}

function createWorker(): Worker {
  failed = false;
  const next = new Worker(new URL('./equivalentWorker.ts', import.meta.url), { type: 'module' });
  next.onmessage = (event: MessageEvent<EquivalentReply | ClassReply>) => {
    if (event.data.kind === 'class') onClass(event.data);
    else publish(event.data);
  };
  next.onerror = () => failWorkers();
  return next;
}

function failWorkers() {
  if (failed) return;
  failed = true;
  const dead = pool.splice(0, pool.length);
  dead.forEach((item) => item.terminate());
  partials.clear();
  const pending = [...classWaiters.entries()];
  classWaiters.clear();
  for (const [id, waiter] of pending) {
    classWaiters.set(id, waiter);
    void computeClassLocally({ kind: 'class', ...waiter.job, id, publish: false, part: 0, parts: 1 });
  }
  if (latest) void computeLocally({ kind: 'equivalents', ...latest, id: requestId });
  if (viewJob) void computeClassLocally({ kind: 'class', ...viewJob, id: classViewId, publish: true, part: 0, parts: 1 });
}

function workersFor(studentCount: number): Worker[] {
  const want = studentCount >= 20 && (navigator.hardwareConcurrency || 1) > 1 ? 2 : 1;
  while (pool.length < want) pool.push(createWorker());
  return pool.slice(0, want);
}

function postClass(job: ClassJob) {
  const targets = workersFor(job.studentIds.length);
  const pieces = targets.length > 1 ? [job.studentIds.slice(0, Math.ceil(job.studentIds.length / 2)), job.studentIds.slice(Math.ceil(job.studentIds.length / 2))] : [job.studentIds];
  pieces.forEach((studentIds, part) => {
    targets[part].postMessage({ ...job, studentIds, part, parts: pieces.length });
  });
}

async function computeLocally(message: EquivalentRequest) {
  const { computeStudent } = await import('./gradeCalculator');
  const grades = message.studentIds.map((studentId) => {
    const result = computeStudent(studentId, message.classId, message.nodes, message.scores, message.tables, message.ranges, message.scaleRanges, message.context);
    const category = result.categories.find((entry) => entry.nodeId === message.categoryId);
    const components: Record<string, GradeBits> = {};
    for (const component of category?.components ?? []) {
      components[component.nodeId] = { transmuted: component.transmuted, share: component.share, contribution: component.contribution };
    }
    return { studentId, category: category?.transmuted ?? null, components };
  });
  publish({ kind: 'equivalents', id: message.id, categoryId: message.categoryId, grades });
}

async function computeClassLocally(message: ClassJob) {
  const { computeStudent } = await import('./gradeCalculator');
  const results = message.studentIds.map((studentId) => computeStudent(
    studentId,
    message.classId,
    message.nodes,
    message.scores,
    message.tables,
    message.ranges,
    message.scaleRanges,
    message.context,
  ));
  onClass({ kind: 'class', id: message.id, publish: message.publish, classId: message.classId, part: message.part, parts: message.parts, results });
}

export function requestEquivalents(payload: Omit<EquivalentRequest, 'kind' | 'id'>) {
  latest = payload;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    const body = latest;
    if (!body) return;
    const message: EquivalentRequest = { kind: 'equivalents', ...body, id: ++requestId };
    try {
      workersFor(1)[0].postMessage(message);
    } catch {
      void computeLocally(message);
    }
  }, 16);
}

export function requestClassGrades(payload: ClassPayload) {
  viewJob = payload;
  window.clearTimeout(classTimer);
  classTimer = window.setTimeout(() => {
    const body = viewJob;
    if (!body) return;
    const id = ++jobId;
    classViewId = id;
    const message: ClassJob = { kind: 'class', ...body, id, publish: true, part: 0, parts: 1 };
    try {
      postClass(message);
    } catch {
      void computeClassLocally(message);
    }
  }, 16);
}

export function classResultsOnce(payload: ClassPayload): Promise<StudentResult[]> {
  const id = ++jobId;
  const message: ClassJob = { kind: 'class', ...payload, id, publish: false, part: 0, parts: 1 };
  return new Promise((resolve) => {
    classWaiters.set(id, { resolve, job: payload });
    try {
      postClass(message);
    } catch {
      void computeClassLocally(message);
    }
  });
}

export function subscribeEquivalents(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeClassResults(listener: () => void) {
  classListeners.add(listener);
  return () => classListeners.delete(listener);
}

export function componentGrade(studentId: string, nodeId: string): GradeBits {
  return sheet.components.get(key(studentId, nodeId)) ?? EMPTY;
}

export function categoryGrade(studentId: string, categoryId: string): number | null {
  return sheet.category.get(key(studentId, categoryId)) ?? null;
}

export function useComponentGrade(studentId: string, nodeId: string): GradeBits {
  return useSyncExternalStore(subscribeEquivalents, () => componentGrade(studentId, nodeId));
}

export function useCategoryGrade(studentId: string, categoryId: string): number | null {
  return useSyncExternalStore(subscribeEquivalents, () => categoryGrade(studentId, categoryId));
}

export function useClassResults(classId: string): StudentResult[] {
  return useSyncExternalStore(subscribeClassResults, () => (classView.classId === classId ? classView.results : NO_RESULTS));
}
