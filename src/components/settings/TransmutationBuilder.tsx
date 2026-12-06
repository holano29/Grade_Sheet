import { useMemo, useState } from 'react';
import { lookupEntry } from '../../engine/gradeCalculator';
import { uid } from '../../lib/format';
import { useGradeStore } from '../../store/useGradeStore';
import type { TableKind, TransmutationEntry, TransmutationMethod, TransmutationTable } from '../../types';
import { Button, Field, controlClass } from '../ui';

export function TransmutationBuilder() {
  const state = useGradeStore();
  const [groupId, setGroupId] = useState(state.groups[0]?.id ?? '');
  const [tableId, setTableId] = useState('');
  const [groupName, setGroupName] = useState('');
  const group = state.groups.find((item) => item.id === groupId) ?? state.groups[0];
  const tables = state.tables.filter((table) => table.group_id === group?.id);
  const selected = tables.find((table) => table.id === tableId) ?? tables[0];

  const grouped = useMemo(() => state.groups.map((item) => ({
    item,
    count: state.tables.filter((table) => table.group_id === item.id).length,
  })), [state.groups, state.tables]);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl">Transmutation groups</h3>
          <p className="mt-1 max-w-3xl text-sm text-muted">A group holds the score tables a class can use: 5 pts, 10 pts, and so on, plus an attendance table. Each row is a lookup, the same way Excel matches a cell to the largest key that is not above it. A text key such as INC matches only that exact mark.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void state.importGroup('csv')}>Import CSV</Button>
          <Button onClick={() => void state.importGroup('xlsx')}>Import Excel</Button>
          <Button onClick={() => void state.importGroup('json')}>Import JSON</Button>
        </div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
        <div className="space-y-2">
          {grouped.map(({ item, count }) => (
            <button key={item.id} className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${item.id === group?.id ? 'bg-accent text-on-accent' : 'hover:bg-paper'}`} onClick={() => { setGroupId(item.id); setTableId(''); }}>
              {item.name}
              <span className="ml-2 text-xs opacity-70">{count}</span>
            </button>
          ))}
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (!groupName.trim()) return; void state.addGroup(groupName); setGroupName(''); }}>
            <input className={controlClass} placeholder="New group" value={groupName} onChange={(event) => setGroupName(event.target.value)} />
            <Button type="submit">Add</Button>
          </form>
        </div>
        {group ? (
          <div className="space-y-4">
            <GroupBar groupId={group.id} name={group.name} builtin={group.is_builtin} />
            <div className="flex flex-wrap gap-2">
              {tables.map((table) => (
                <button key={table.id} className={`rounded-full px-3 py-1 text-sm ${table.id === selected?.id ? 'bg-accent text-on-accent' : 'bg-paper'}`} onClick={() => setTableId(table.id)}>
                  {table.name}
                </button>
              ))}
              <AddTable groupId={group.id} onCreated={setTableId} />
            </div>
            {selected ? <TableEditor key={selected.id} table={selected} /> : <p className="text-sm text-muted">Add a score table or an attendance table to this group.</p>}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function GroupBar({ groupId, name, builtin }: { groupId: string; name: string; builtin: boolean }) {
  const state = useGradeStore();
  const [draft, setDraft] = useState(name);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Group name"><input className={controlClass} value={draft} onChange={(event) => setDraft(event.target.value)} /></Field>
      <Button onClick={() => void state.renameGroup(groupId, draft)}>Rename</Button>
      <Button onClick={() => void state.exportGroup(groupId, 'csv')}>CSV</Button>
      <Button onClick={() => void state.exportGroup(groupId, 'xlsx')}>Excel</Button>
      <Button onClick={() => void state.exportGroup(groupId, 'json')}>JSON</Button>
      {builtin ? null : <Button variant="danger" onClick={() => void state.removeGroup(groupId)}>Delete group</Button>}
    </div>
  );
}

function AddTable({ groupId, onCreated }: { groupId: string; onCreated: (id: string) => void }) {
  const saveTable = useGradeStore((state) => state.saveTable);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('5 pts');
  const [kind, setKind] = useState<TableKind>('SCORE');
  const [points, setPoints] = useState('5');
  if (!open) return <Button onClick={() => setOpen(true)}>Add table</Button>;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      const id = uid();
      const table: TransmutationTable = {
        id,
        group_id: groupId,
        name: name.trim() || 'Table',
        method: 'LOOKUP_TABLE',
        passing_base: 60,
        is_builtin: false,
        kind,
        point_size: kind === 'SCORE' ? Number(points) || null : null,
      };
      void saveTable(table, [], [{ id: uid(), table_id: id, input_key: kind === 'ATTENDANCE' ? '100' : points || '5', output_value: 100, sort_order: 0 }]);
      onCreated(id);
      setOpen(false);
    }}>
      <input className={controlClass} aria-label="Table name" value={name} onChange={(event) => setName(event.target.value)} />
      <select className={controlClass} aria-label="Table kind" value={kind} onChange={(event) => setKind(event.target.value as TableKind)}>
        <option value="SCORE">Score table</option>
        <option value="ATTENDANCE">Attendance table</option>
        <option value="PERCENT">Percentage table</option>
      </select>
      {kind === 'SCORE' ? <input className={controlClass} aria-label="Point size" type="number" value={points} onChange={(event) => setPoints(event.target.value)} /> : null}
      <Button variant="primary" type="submit">Create</Button>
    </form>
  );
}

function TableEditor({ table }: { table: TransmutationTable }) {
  const state = useGradeStore();
  const [name, setName] = useState(table.name);
  const [method, setMethod] = useState<TransmutationMethod>(table.method);
  const [base, setBase] = useState(table.passing_base);
  const [kind, setKind] = useState<TableKind>(table.kind);
  const [points, setPoints] = useState(table.point_size == null ? '' : String(table.point_size));
  const [entries, setEntries] = useState<TransmutationEntry[]>(
    state.entries.filter((entry) => entry.table_id === table.id).sort((a, b) => a.sort_order - b.sort_order),
  );
  const [ranges, setRanges] = useState(state.ranges.filter((range) => range.table_id === table.id));
  const preview = entries.slice(0, 8).map((entry) => `${entry.input_key} → ${entry.output_value}`);
  const sample = lookupEntry(Number(points) || 5, '', entries);

  return (
    <div className="space-y-3 rounded-xl bg-band p-3">
      <p className="text-sm text-muted">{preview.join(' · ') || 'No lookup rows yet.'}{sample !== null ? ` Sample ${points || 5} → ${sample}.` : ''}</p>
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Name"><input className={controlClass} value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Kind">
          <select className={controlClass} value={kind} onChange={(event) => setKind(event.target.value as TableKind)}>
            <option value="SCORE">Score</option>
            <option value="ATTENDANCE">Attendance</option>
            <option value="PERCENT">Percentage</option>
          </select>
        </Field>
        <Field label="Point size"><input className={controlClass} type="number" value={points} disabled={kind !== 'SCORE'} onChange={(event) => setPoints(event.target.value)} /></Field>
        <Field label="Method">
          <select className={controlClass} value={method} onChange={(event) => setMethod(event.target.value as TransmutationMethod)}>
            <option value="LOOKUP_TABLE">Lookup</option>
            <option value="LINEAR_FORMULA">Linear formula</option>
          </select>
        </Field>
      </div>
      {method === 'LINEAR_FORMULA' ? (
        <Field label="Passing base"><input className={controlClass} type="number" value={base} onChange={(event) => setBase(Number(event.target.value))} /></Field>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-[11px] uppercase tracking-[0.14em] text-brass">
            <span>Input</span><span>Equivalent</span><span />
          </div>
          {entries.map((entry) => (
            <div key={entry.id} className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <input className={controlClass} aria-label="Lookup input" value={entry.input_key} onChange={(event) => setEntries(entries.map((item) => item.id === entry.id ? { ...item, input_key: event.target.value } : item))} />
              <input className={controlClass} aria-label="Equivalent value" type="number" value={entry.output_value} onChange={(event) => setEntries(entries.map((item) => item.id === entry.id ? { ...item, output_value: Number(event.target.value) } : item))} />
              <Button onClick={() => setEntries(entries.filter((item) => item.id !== entry.id))}>Remove</Button>
            </div>
          ))}
          <Button onClick={() => setEntries([...entries, { id: uid(), table_id: table.id, input_key: '', output_value: 75, sort_order: entries.length }])}>Add lookup row</Button>
          {kind === 'PERCENT' ? (
            <div className="space-y-2 pt-2">
              <p className="text-sm text-muted">Percentage brackets are used when this table has no lookup rows.</p>
              {ranges.map((range) => (
                <div key={range.id} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                  <input className={controlClass} aria-label="Minimum percentage" type="number" value={range.min_percentage} onChange={(event) => setRanges(ranges.map((item) => item.id === range.id ? { ...item, min_percentage: Number(event.target.value) } : item))} />
                  <input className={controlClass} aria-label="Maximum percentage" type="number" value={range.max_percentage} onChange={(event) => setRanges(ranges.map((item) => item.id === range.id ? { ...item, max_percentage: Number(event.target.value) } : item))} />
                  <input className={controlClass} aria-label="Transmuted value" type="number" value={range.transmuted_value} onChange={(event) => setRanges(ranges.map((item) => item.id === range.id ? { ...item, transmuted_value: Number(event.target.value) } : item))} />
                  <Button onClick={() => setRanges(ranges.filter((item) => item.id !== range.id))}>Remove</Button>
                </div>
              ))}
              <Button onClick={() => setRanges([...ranges, { id: uid(), table_id: table.id, min_percentage: 0, max_percentage: 100, transmuted_value: 75 }])}>Add bracket</Button>
            </div>
          ) : null}
        </div>
      )}
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void state.saveTable({
          ...table,
          name,
          method,
          passing_base: base,
          kind,
          point_size: kind === 'SCORE' && points !== '' ? Number(points) : null,
        }, method === 'LOOKUP_TABLE' ? ranges : [], entries.filter((entry) => entry.input_key.trim()).map((entry, index) => ({ ...entry, input_key: entry.input_key.trim(), sort_order: index })))}>Save table</Button>
        {table.is_builtin ? null : <Button variant="danger" onClick={() => void state.removeTable(table.id)}>Delete table</Button>}
      </div>
    </div>
  );
}
