import { useEffect, useState } from 'react';
import { meetingCredit } from '../../engine/gradeCalculator';
import { parseScoreTable } from '../../lib/scoreClipboard';
import type { AttendanceLegend, AttendanceStatus } from '../../types';
import { focusNeighbor } from './DataGrid';

export function NumberCell({
  value,
  mark = '',
  row,
  col,
  readOnly,
  over,
  onCommit,
  onPasteBlock,
  onCopyBlock,
}: {
  value: number | null;
  mark?: string;
  row: number;
  col: number;
  readOnly?: boolean;
  over?: boolean;
  onCommit: (value: number | null, mark?: string) => void;
  onPasteBlock?: (table: string[][]) => void;
  onCopyBlock?: () => string;
}) {
  const shown = mark || (value === null ? '' : String(value));
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);

  function commit(nextDraft = draft) {
    const trimmed = nextDraft.trim();
    if (!trimmed) {
      if (value !== null || mark) onCommit(null, '');
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      const rounded = Math.round(parsed * 100) / 100;
      if (rounded !== value || mark) onCommit(rounded, '');
      return;
    }
    if (trimmed !== mark) onCommit(null, trimmed);
  }

  return (
    <input
      data-cell={`${row}:${col}`}
      className={`cell-input ${over ? 'text-danger' : ''}`}
      inputMode="decimal"
      readOnly={readOnly}
      aria-label="Score"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => commit()}
      onPaste={(event) => {
        if (readOnly || !onPasteBlock) return;
        const text = event.clipboardData.getData('text/plain');
        const table = parseScoreTable(text);
        const block = table.length > 1 || (table[0]?.length ?? 0) > 1;
        if (!block) return;
        event.preventDefault();
        onPasteBlock(table);
      }}
      onCopy={(event) => {
        if (!onCopyBlock) return;
        const input = event.currentTarget;
        const partial = input.selectionStart !== input.selectionEnd
          && !(input.selectionStart === 0 && input.selectionEnd === input.value.length);
        if (partial) return;
        event.preventDefault();
        event.clipboardData.setData('text/plain', onCopyBlock());
      }}
      onKeyDown={(event) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(event.key)) return;
        commit();
        const moved = focusNeighbor(event.currentTarget, event.key, event.shiftKey);
        if (moved) event.preventDefault();
      }}
    />
  );
}

function toneOf(status: string | null, legends: AttendanceLegend[], hours: number): string {
  if (!status) return 'empty';
  const legend = legends.find((item) => item.code === status);
  if (!legend) return 'absent';
  if (legend.excused || legend.role === 'excused') return 'excused';
  const credit = meetingCredit(hours, legend);
  if (!credit || credit.earned <= 0) return 'absent';
  if (credit.earned < credit.possible) return 'late';
  return 'present';
}

export function StatusCell({
  status,
  legends,
  hours,
  row,
  col,
  readOnly,
  recordLocked = false,
  onChange,
  onToggleLock,
}: {
  status: AttendanceStatus | null;
  legends: AttendanceLegend[];
  hours: number;
  row: number;
  col: number;
  readOnly?: boolean;
  recordLocked?: boolean;
  onChange: (status: AttendanceStatus | null) => void;
  onToggleLock?: () => void;
}) {
  const ordered = [...legends].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code));
  const legend = ordered.find((item) => item.code === status);
  const credit = legend ? meetingCredit(hours, legend) : null;
  const clearsMeeting = Boolean(credit && credit.possible > 0 && credit.earned <= 0 && legend && legend.role !== 'absent' && !legend.excused);
  const title = !legend
    ? 'Unmarked'
    : legend.excused
      ? `${legend.label}: left out of the total`
      : clearsMeeting
        ? `${legend.label}: removes the whole ${hours}h meeting, so this counts as absent`
        : legend.hours_deducted < 0
          ? `${legend.label}: the whole meeting is missed`
          : `${legend.label}: removes ${legend.hours_deducted}h from ${hours}h`;
  const locked = Boolean(readOnly || recordLocked);
  return (
    <div className="flex items-center gap-1 pr-1">
      <button
        type="button"
        data-cell={`${row}:${col}`}
        title={title}
        className={`status-cell status-${toneOf(status, ordered, hours)}`}
        aria-label={status ? `Attendance ${status}` : 'Unmarked attendance'}
        onClick={() => {
          if (locked || ordered.length === 0) return;
          const index = status ? ordered.findIndex((item) => item.code === status) : -1;
          onChange(ordered[(index + 1) % ordered.length]?.code ?? 'P');
        }}
        onKeyDown={(event) => {
          if (locked) {
            if (focusNeighbor(event.currentTarget, event.key, event.shiftKey)) event.preventDefault();
            return;
          }
          const key = event.key.toUpperCase();
          const exact = ordered.find((item) => item.code === key);
          const numbered = /^[1-9]$/.test(event.key) ? ordered.find((item) => item.code === `L${event.key}`) : undefined;
          const chosen = exact ?? numbered;
          if (chosen) {
            event.preventDefault();
            onChange(chosen.code);
            focusNeighbor(event.currentTarget, 'ArrowDown', false);
            return;
          }
          if (event.key === 'Backspace' || event.key === 'Delete') {
            event.preventDefault();
            onChange(null);
            return;
          }
          if (focusNeighbor(event.currentTarget, event.key, event.shiftKey)) event.preventDefault();
        }}
      >
        {status ?? '·'}
      </button>
      <select
        className="legend-select"
        aria-label="Attendance legend"
        value={status ?? ''}
        disabled={locked}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">Unmarked</option>
        {ordered.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.label}</option>)}
      </select>
      <button
        type="button"
        className="lock-toggle"
        aria-label={recordLocked ? 'Unlock attendance record' : 'Lock attendance record'}
        aria-pressed={recordLocked}
        disabled={readOnly}
        onClick={onToggleLock}
      >
        {recordLocked ? '🔒' : '🔓'}
      </button>
    </div>
  );
}
