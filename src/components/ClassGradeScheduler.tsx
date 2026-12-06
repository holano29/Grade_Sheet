import { useEffect } from 'react';
import { requestClassGrades } from '../engine/equivalentBridge';
import { useGradeStore } from '../store/useGradeStore';

export function ClassGradeScheduler({ classId }: { classId: string }) {
  const scores = useGradeStore((state) => state.scores);
  const nodes = useGradeStore((state) => state.nodes);
  const roster = useGradeStore((state) => state.roster);
  const tables = useGradeStore((state) => state.tables);
  const ranges = useGradeStore((state) => state.ranges);
  const entries = useGradeStore((state) => state.entries);
  const periods = useGradeStore((state) => state.periods);
  const componentGroups = useGradeStore((state) => state.componentGroups);
  const classRecord = useGradeStore((state) => state.classRecord);
  const scaleRanges = useGradeStore((state) => state.scaleRanges);
  useEffect(() => {
    if (!classId) return;
    const scaleId = classRecord?.active_grade_scale_id;
    requestClassGrades({
      classId,
      studentIds: roster.map((student) => student.id),
      nodes,
      scores,
      tables,
      ranges,
      scaleRanges: scaleRanges.filter((range) => range.scale_id === scaleId),
      context: {
        entries,
        groupId: classRecord?.transmutation_group_id ?? null,
        periods,
        componentGroups,
      },
    });
  }, [classId, scores, nodes, roster, tables, ranges, entries, periods, componentGroups, classRecord, scaleRanges]);
  return null;
}
