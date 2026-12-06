import { useState, type FormEvent } from 'react';
import { contributionCheck, componentsOf } from '../engine/gradeCalculator';
import { evenPercents, formatPercent } from '../lib/format';
import { useGradeStore } from '../store/useGradeStore';
import type { ComponentGroup, ContributionMode } from '../types';
import { Badge, Button, Field, controlClass } from './ui';

const MODES: { id: ContributionMode; title: string; detail: string }[] = [
  {
    id: 'EQUAL',
    title: 'Average the components',
    detail: 'Every recorded component counts equally toward this group’s 100%.',
  },
  {
    id: 'CUSTOM',
    title: 'Percentage per component',
    detail: 'Set each component’s percentage of this group. They must add up to 100%.',
  },
  {
    id: 'GROUPS',
    title: 'Percentage per sub-group',
    detail: 'Average the components in a sub-group, then combine the sub-groups by the percentages you set. Those percentages must add up to 100%.',
  },
];

export function ContributionControls({ categoryId }: { categoryId: string }) {
  const nodes = useGradeStore((state) => state.nodes);
  const groups = useGradeStore((state) => state.componentGroups);
  const setContributionMode = useGradeStore((state) => state.setContributionMode);
  const category = nodes.find((node) => node.id === categoryId);
  if (!category) return null;
  const mode = category.contribution_mode ?? 'CUSTOM';
  const check = contributionCheck(nodes, category.class_id, categoryId, groups);
  const items = componentsOf(nodes, category.class_id, categoryId);
  const shares = evenPercents(items.length);

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-2xl">How equivalents count</h3>
          <p className="max-w-3xl text-sm text-muted">
            This component group is 100% of itself. Average its components, or split that 100% across sub-groups and average the components inside each sub-group.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge ok={check.valid}>{check.label}</Badge>
          <Button onClick={() => void setContributionMode(categoryId, 'EQUAL')}>Distribute equally</Button>
        </div>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {MODES.map((option) => (
          <label
            key={option.id}
            className={`cursor-pointer rounded-xl border p-3 ${mode === option.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <input
                type="radio"
                name={`contribution-${categoryId}`}
                checked={mode === option.id}
                onChange={() => void setContributionMode(categoryId, option.id)}
              />
              {option.title}
            </span>
            <span className="mt-1 block text-sm text-muted">{option.detail}</span>
          </label>
        ))}
      </div>
      {mode === 'EQUAL' && items.length > 0 ? (
        <p className="text-sm text-muted">
          {items.map((item, index) => `${item.title} ${formatPercent(shares[index] ?? 0)}`).join(' · ')}
        </p>
      ) : null}
      {mode === 'GROUPS' ? <GroupEditor categoryId={categoryId} /> : null}
    </section>
  );
}

function GroupEditor({ categoryId }: { categoryId: string }) {
  const componentGroups = useGradeStore((state) => state.componentGroups);
  const groups = componentGroups.filter((group) => group.category_id === categoryId);
  const addComponentGroup = useGradeStore((state) => state.addComponentGroup);
  const [title, setTitle] = useState('');

  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    void addComponentGroup(categoryId, title.trim());
    setTitle('');
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Group percentages, plus the percentage of any component left out of a group, must add up to 100%. A component with no group keeps its own percentage.
      </p>
      {groups.map((group) => <GroupRow key={group.id} group={group} />)}
      <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
        <Field label="New group">
          <input className={controlClass} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Quizzes" />
        </Field>
        <Button variant="primary" type="submit">Add group</Button>
      </form>
    </div>
  );
}

function GroupRow({ group }: { group: ComponentGroup }) {
  const saveComponentGroup = useGradeStore((state) => state.saveComponentGroup);
  const removeComponentGroup = useGradeStore((state) => state.removeComponentGroup);
  const [title, setTitle] = useState(group.title);
  const [weight, setWeight] = useState(String(group.weight_percentage));

  return (
    <div className="grid gap-2 md:grid-cols-[1fr_8rem_auto] md:items-end">
      <Field label="Group">
        <input className={controlClass} aria-label="Group name" value={title} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Field label="Percentage">
        <input className={controlClass} aria-label="Group percentage" type="number" min={0} max={100} value={weight} onChange={(event) => setWeight(event.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button onClick={() => void saveComponentGroup({ ...group, title, weight_percentage: Number(weight) || 0 })}>Save</Button>
        <Button variant="danger" onClick={() => void removeComponentGroup(group.id)}>Delete</Button>
      </div>
    </div>
  );
}
