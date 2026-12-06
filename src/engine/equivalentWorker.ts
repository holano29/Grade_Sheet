import { computeStudent } from './gradeCalculator';
import type { ClassJob, EquivalentRequest, GradeBits } from './equivalentBridge';

interface WorkerScope {
  onmessage: ((event: MessageEvent<EquivalentRequest | ClassJob>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const message = event.data;
  if (message.kind === 'class') {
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
    scope.postMessage({
      kind: 'class',
      id: message.id,
      publish: message.publish,
      classId: message.classId,
      part: message.part,
      parts: message.parts,
      results,
    });
    return;
  }
  const grades = message.studentIds.map((studentId) => {
    const result = computeStudent(
      studentId,
      message.classId,
      message.nodes,
      message.scores,
      message.tables,
      message.ranges,
      message.scaleRanges,
      message.context,
    );
    const category = result.categories.find((entry) => entry.nodeId === message.categoryId);
    const components: Record<string, GradeBits> = {};
    for (const component of category?.components ?? []) {
      components[component.nodeId] = { transmuted: component.transmuted, share: component.share, contribution: component.contribution };
    }
    return { studentId, category: category?.transmuted ?? null, components };
  });
  scope.postMessage({ kind: 'equivalents', id: message.id, categoryId: message.categoryId, grades });
};
