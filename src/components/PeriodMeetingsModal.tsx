import { weekLabel, weekdayLabel } from '../engine/scheduleGenerator';
import { todayIso } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { Modal } from './ui';

export function PeriodMeetingsModal({ open, onClose, extras = false }: { open: boolean; onClose: () => void; extras?: boolean }) {
  const state = useGradeStore();
  const setMeetingPeriods = useGradeStore((store) => store.setMeetingPeriods);
  const setExtraColumnPeriods = useGradeStore((store) => store.setExtraColumnPeriods);
  const renameExtraColumn = useGradeStore((store) => store.renameExtraColumn);
  const start = state.classRecord?.start_date ?? todayIso();
  const sessions = [...state.sessions].sort((a, b) => a.session_date.localeCompare(b.session_date) || (a.session_type === 'REGULAR' ? -1 : 1));
  const columns = [...state.recitationColumns].sort((a, b) => a.order_index - b.order_index);
  const weeks: { label: string; sessions: typeof sessions }[] = [];
  for (const session of sessions) {
    const label = weekLabel(start, session.session_date);
    const found = weeks.find((week) => week.label === label);
    if (found) found.sessions.push(session);
    else weeks.push({ label, sessions: [session] });
  }
  const periodName = new Map(state.periods.map((period) => [period.id, period.name]));

  return (
    <Modal open={open} title="Meetings counted in each grading period" onClose={onClose} wide>
      <p className="text-sm text-muted">
        The attendance and recitation sheets keep every week of the semester, and they use the same meetings.
        Check a week or a meeting here and both sheets follow it. A meeting counts in one period. A meeting marked not held stays on both sheets and is left out of the grade.
      </p>
      {extras ? (
        <p className="mt-2 text-sm text-muted">
          Additional point columns are not class meetings. They are extra recitation scores. Check a column under the grading period its points should be added to. Attendance does not use these columns.
        </p>
      ) : null}
      <div className="mt-4 space-y-4">
        {state.periods.map((period) => (
          <section key={period.id} className="rounded-xl border border-line p-3">
            <h3 className="text-lg font-semibold">{period.name} <span className="text-sm font-medium text-muted">{period.weight_percentage}%</span></h3>
            {weeks.length ? (
              <div className="mt-2 space-y-3">
                {weeks.map((week) => {
                  const included = week.sessions.filter((session) => session.grading_period_id === period.id);
                  return (
                    <div key={week.label}>
                      <label className="flex items-center gap-2 text-base font-semibold">
                        <input
                          type="checkbox"
                          checked={included.length === week.sessions.length}
                          ref={(node) => {
                            if (node) node.indeterminate = included.length > 0 && included.length < week.sessions.length;
                          }}
                          onChange={(event) => {
                            const ids = event.target.checked
                              ? week.sessions.map((session) => session.id)
                              : week.sessions.filter((session) => session.grading_period_id === period.id).map((session) => session.id);
                            void setMeetingPeriods(ids, event.target.checked ? period.id : null);
                          }}
                        />
                        {week.label}
                      </label>
                      <div className="mt-1 grid gap-1 pl-6 sm:grid-cols-2">
                        {week.sessions.map((session) => {
                          const owner = session.grading_period_id && session.grading_period_id !== period.id ? periodName.get(session.grading_period_id) : '';
                          const reason = state.cancellationReasons.find((item) => item.id === session.cancellation_reason_id);
                          const when = session.start_time && session.end_time ? `${session.start_time}–${session.end_time}` : 'Time not set';
                          return (
                            <label key={session.id} className="flex items-start gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="mt-1"
                                checked={session.grading_period_id === period.id}
                                onChange={(event) => void setMeetingPeriods([session.id], event.target.checked ? period.id : null)}
                              />
                              <span>
                                {weekdayLabel(session.session_date)} · {when} · {session.hours}h
                                {session.session_type === 'MAKE_UP' ? ' · Make-up' : ''}
                                {reason ? ` · No class: ${reason.label}` : ''}
                                {owner ? <span className="text-muted"> · Counted in {owner}</span> : null}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <p className="mt-2 text-sm text-muted">This class has no meetings yet.</p>}
            {extras ? (
              <div className="mt-3 border-t border-line pt-3">
                <h4 className="text-sm font-semibold">Additional points</h4>
                {columns.length ? (
                  <div className="mt-2 space-y-2">
                    {columns.map((column) => {
                      const owner = column.grading_period_id && column.grading_period_id !== period.id ? periodName.get(column.grading_period_id) : '';
                      return (
                        <div key={column.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={column.grading_period_id === period.id}
                              onChange={(event) => void setExtraColumnPeriods([column.id], event.target.checked ? period.id : null)}
                            />
                            <span>{column.title}{owner ? <span className="text-muted"> · Counted in {owner}</span> : null}</span>
                          </label>
                          <input
                            className="w-40 rounded-md border border-line bg-surface px-2 py-1 text-sm"
                            aria-label={`Name of ${column.title}`}
                            defaultValue={column.title}
                            onBlur={(event) => {
                              if (event.target.value.trim() && event.target.value.trim() !== column.title) void renameExtraColumn(column.id, event.target.value);
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : <p className="mt-1 text-sm text-muted">Add a points column on the recitation sheet. It is not tied to a class meeting.</p>}
              </div>
            ) : null}
          </section>
        ))}
      </div>
    </Modal>
  );
}
