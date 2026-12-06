import { useGradeStore } from '../store/useGradeStore';

export function NoClassSelect({ sessionId, reasonId, locked }: { sessionId: string; reasonId: string | null; locked: boolean }) {
  const reasons = useGradeStore((store) => store.cancellationReasons);
  return (
    <select
      className="reason-select"
      aria-label="Reason class was not held"
      disabled={locked}
      value={reasonId ?? ''}
      onChange={(event) => void useGradeStore.getState().setMeetingCancellation(sessionId, event.target.value || null)}
    >
      <option value="">Class held</option>
      {reasons.map((reason) => (
        <option key={reason.id} value={reason.id}>{reason.label}</option>
      ))}
    </select>
  );
}
