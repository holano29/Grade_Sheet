import { useState } from 'react';
import { uid } from '../../lib/format';
import { useGradeStore } from '../../store/useGradeStore';
import type { GradeScale, GradeScaleRange } from '../../types';
import { NUMERIC_DISPLAY } from '../../types';
import { Button, Field, controlClass } from '../ui';

export function GradeScaleEditor() {
  const state = useGradeStore();
  const [selectedId, setSelectedId] = useState(state.scales[0]?.id ?? '');
  const selected = state.scales.find((scale) => scale.id === selectedId) ?? state.scales[0];
  const ranges = state.scaleRanges.filter((range) => range.scale_id === selected?.id).sort((a, b) => b.min_grade - a.min_grade);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl">Grade representations</h3>
          <p className="mt-1 text-sm text-muted">The computed numeric grade stays separate from the label a registrar sees. A class chooses one representation.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void state.importScale('csv')}>Import CSV</Button>
          <Button onClick={() => void state.importScale('xlsx')}>Import Excel</Button>
          <Button onClick={() => void state.importScale('json')}>Import JSON</Button>
        </div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
        <div className="space-y-1">
          {state.scales.map((scale) => (
            <button key={scale.id} className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${scale.id === selected?.id ? 'bg-accent text-on-accent' : 'hover:bg-paper'}`} onClick={() => setSelectedId(scale.id)}>
              {scale.name}
            </button>
          ))}
          {selected ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => void state.exportScale(selected.id, 'csv')}>CSV</Button>
              <Button onClick={() => void state.exportScale(selected.id, 'xlsx')}>Excel</Button>
              <Button onClick={() => void state.exportScale(selected.id, 'json')}>JSON</Button>
            </div>
          ) : null}
          <Button className="mt-3" onClick={() => {
            if (!selected) return;
            const id = uid();
            const copy: GradeScale = { id, name: `${selected.name} copy`, is_builtin: false };
            void state.saveGradeScale(copy, ranges.map((range) => ({ ...range, id: uid(), scale_id: id })));
            setSelectedId(id);
          }}>Duplicate selected</Button>
        </div>
        {selected ? <ScaleForm key={selected.id} scale={selected} ranges={ranges} /> : null}
      </div>
    </section>
  );
}

function ScaleForm({ scale, ranges }: { scale: GradeScale; ranges: GradeScaleRange[] }) {
  const saveGradeScale = useGradeStore((state) => state.saveGradeScale);
  const removeGradeScale = useGradeStore((state) => state.removeGradeScale);
  const [name, setName] = useState(scale.name);
  const [rows, setRows] = useState(ranges);
  return (
    <div className="space-y-3">
      <Field label="Name"><input className={controlClass} value={name} onChange={(event) => setName(event.target.value)} /></Field>
      <div className="space-y-2">
        {rows.map((range) => (
          <div key={range.id} className="grid gap-2 md:grid-cols-6">
            <input className={controlClass} type="number" aria-label="Minimum" value={range.min_grade} onChange={(event) => patch(range.id, { min_grade: Number(event.target.value) })} />
            <input className={controlClass} type="number" aria-label="Maximum" value={range.max_grade} onChange={(event) => patch(range.id, { max_grade: Number(event.target.value) })} />
            <input className={controlClass} aria-label="Display" value={range.display_value === NUMERIC_DISPLAY ? 'Number' : range.display_value} onChange={(event) => patch(range.id, { display_value: event.target.value === 'Number' ? NUMERIC_DISPLAY : event.target.value })} />
            <input className={controlClass} aria-label="Remark" value={range.remark} onChange={(event) => patch(range.id, { remark: event.target.value })} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={range.is_passing} onChange={(event) => patch(range.id, { is_passing: event.target.checked })} /> Pass</label>
            <Button onClick={() => setRows(rows.filter((item) => item.id !== range.id))}>Remove</Button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => setRows([...rows, { id: uid(), scale_id: scale.id, min_grade: 0, max_grade: 100, display_value: 'P', remark: 'Passed', is_passing: true }])}>Add bracket</Button>
        <Button variant="primary" onClick={() => void saveGradeScale({ ...scale, name }, rows.map((range) => ({ ...range, display_value: range.display_value === 'Number' ? NUMERIC_DISPLAY : range.display_value })))}>Save</Button>
        {scale.is_builtin ? null : <Button variant="danger" onClick={() => void removeGradeScale(scale.id)}>Delete</Button>}
      </div>
    </div>
  );

  function patch(id: string, next: Partial<GradeScaleRange>) {
    setRows(rows.map((range) => range.id === id ? { ...range, ...next } : range));
  }
}
