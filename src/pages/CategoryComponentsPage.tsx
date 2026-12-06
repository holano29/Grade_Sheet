import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { componentsOf } from '../engine/gradeCalculator';
import { evenPercents, formatPercent } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import { ContributionControls } from '../components/ContributionControls';
import { Button, Field, controlClass } from '../components/ui';
import type { ComponentGroup, ComponentSubtype, ComputationMode, ContributionMode, GradeNode } from '../types';

export function CategoryComponentsPage() {
  const { classId = '', categoryId = '' } = useParams();
  const state = useGradeStore();
  const category = state.nodes.find((node) => node.id === categoryId && node.node_type === 'CATEGORY');
  const items = componentsOf(state.nodes, classId, categoryId);
  const mode = category?.contribution_mode ?? 'CUSTOM';
  const groups = state.componentGroups.filter((group) => group.category_id === categoryId);
  const shares = evenPercents(items.length);
  const [title, setTitle] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [subtype, setSubtype] = useState<ComponentSubtype>('GENERAL');

  if (!category) return <p className="p-6">This category is not in the open class.</p>;

  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !category) return;
    void state.addComponent(category.id, title.trim(), subtype, Number(maxScore) || 100);
    setTitle('');
    setMaxScore('100');
    setSubtype('GENERAL');
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-5 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-brass">Component settings</p>
          <h2 className="font-display text-4xl">{category.title}</h2>
          <p className="text-sm text-muted">Add, edit, or remove the grade components in this category.</p>
        </div>
        <Link className="inline-flex items-center justify-center rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-paper" to={`/class/${classId}/category/${category.id}`}>
          Back to scores
        </Link>
      </div>
      <ComputationModeControl category={category} />
      <ContributionControls categoryId={category.id} />

      <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" onSubmit={add}>
        <h3 className="font-display text-2xl">Add a component</h3>
        <div className="grid gap-3 md:grid-cols-[1fr_8rem_8rem_auto]">
          <Field label="Title">
            <input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} required />
          </Field>
          <Field label="Maximum">
            <input className={controlClass} type="number" min={1} value={maxScore} onChange={(event) => setMaxScore(event.target.value)} />
          </Field>
          <Field label="Type">
            <select className={controlClass} value={subtype} onChange={(event) => setSubtype(event.target.value as ComponentSubtype)}>
              <option value="GENERAL">Score</option>
              <option value="ATTENDANCE">Attendance</option>
              <option value="RECITATION">Recitation</option>
              <option value="DEPORTMENT">Deportment</option>
            </select>
          </Field>
          <div className="flex items-end">
            <Button variant="primary" type="submit">Add</Button>
          </div>
        </div>
      </form>

      <section className="space-y-3">
        {items.length === 0 ? <p className="text-sm text-muted">This category has no components yet.</p> : null}
        {items.map((component, index) => (
          <ComponentEditor
            key={component.id}
            component={component}
            first={index === 0}
            last={index === items.length - 1}
            mode={mode}
            share={shares[index] ?? 0}
            groups={groups}
          />
        ))}
      </section>
    </div>
  );
}

const COMPUTATION_MODES: { id: ComputationMode; title: string; detail: string }[] = [
  {
    id: 'SUM_THEN_TRANSMUTE',
    title: 'Sum first, then transmute once',
    detail: 'Combine the component scores, then look up one equivalent for this group.',
  },
  {
    id: 'TRANSMUTE_THEN_AVERAGE',
    title: 'Transmute each component, then average',
    detail: 'Look up an equivalent for each component, then combine those equivalents.',
  },
];

function ComputationModeControl({ category }: { category: GradeNode }) {
  const editNode = useGradeStore((store) => store.editNode);
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div>
        <h3 className="font-display text-2xl">How the equivalent is computed</h3>
        <p className="max-w-3xl text-sm text-muted">Choose whether this group looks up one equivalent after the scores are combined, or looks up each component first.</p>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {COMPUTATION_MODES.map((option) => (
          <label
            key={option.id}
            className={`cursor-pointer rounded-xl border p-3 ${category.computation_mode === option.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <input
                type="radio"
                name={`computation-${category.id}`}
                checked={category.computation_mode === option.id}
                onChange={() => void editNode({ ...category, computation_mode: option.id })}
              />
              {option.title}
            </span>
            <span className="mt-1 block text-sm text-muted">{option.detail}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

function ComponentEditor({
  component,
  first,
  last,
  mode,
  share,
  groups,
}: {
  component: GradeNode;
  first: boolean;
  last: boolean;
  mode: ContributionMode;
  share: number;
  groups: ComponentGroup[];
}) {
  const editNode = useGradeStore((store) => store.editNode);
  const removeNode = useGradeStore((store) => store.removeNode);
  const moveNode = useGradeStore((store) => store.moveNode);
  const [title, setTitle] = useState(component.title);
  const [weight, setWeight] = useState(String(component.weight_percentage));
  const [maxScore, setMaxScore] = useState(String(component.max_score));
  const [subtype, setSubtype] = useState<ComponentSubtype>(component.component_subtype);
  useEffect(() => {
    setWeight(String(component.weight_percentage));
  }, [component.weight_percentage]);

  function save(event: FormEvent) {
    event.preventDefault();
    void editNode({
      ...component,
      title: title.trim() || component.title,
      weight_percentage: mode === 'EQUAL' ? component.weight_percentage : Number(weight) || 0,
      max_score: Number(maxScore) || component.max_score,
      component_subtype: subtype,
    });
  }

  return (
    <form className="space-y-3 rounded-2xl border border-line bg-surface p-4" onSubmit={save}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Title">
          <input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} required />
        </Field>
        <Field label="Type">
          <select className={controlClass} value={subtype} onChange={(event) => setSubtype(event.target.value as ComponentSubtype)}>
            <option value="GENERAL">Score</option>
            <option value="ATTENDANCE">Attendance</option>
            <option value="RECITATION">Recitation</option>
            <option value="DEPORTMENT">Deportment</option>
          </select>
        </Field>
        {mode === 'EQUAL' ? (
          <Field label="Equal share">
            <p className="rounded-md border border-line bg-paper px-3 py-2">{formatPercent(share)}</p>
          </Field>
        ) : null}
        {mode === 'CUSTOM' || (mode === 'GROUPS' && !groups.some((group) => group.id === component.group_id)) ? (
          <Field label="Percentage">
            <input className={controlClass} type="number" min={0} max={100} value={weight} onChange={(event) => setWeight(event.target.value)} />
          </Field>
        ) : null}
        {mode === 'GROUPS' ? (
          <Field label="Group">
            <select
              className={controlClass}
              value={component.group_id ?? ''}
              onChange={(event) => void editNode({ ...component, title: title.trim() || component.title, weight_percentage: Number(weight) || 0, max_score: Number(maxScore) || component.max_score, component_subtype: subtype, group_id: event.target.value || null })}
            >
              <option value="">No group — use its own percentage</option>
              {groups.map((group) => <option key={group.id} value={group.id}>{group.title} · averaged · {formatPercent(group.weight_percentage)}</option>)}
            </select>
          </Field>
        ) : null}
        <Field label="Maximum">
          <input className={controlClass} type="number" min={1} value={maxScore} onChange={(event) => setMaxScore(event.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" type="submit">Save</Button>
        <Button disabled={first} onClick={() => void moveNode(component.id, -1)}>Move up</Button>
        <Button disabled={last} onClick={() => void moveNode(component.id, 1)}>Move down</Button>
        <Button variant="danger" onClick={() => void removeNode(component.id)}>Delete</Button>
      </div>
    </form>
  );
}
