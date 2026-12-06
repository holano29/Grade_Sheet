import { useState } from 'react';
import { uid } from '../../lib/format';
import { useGradeStore } from '../../store/useGradeStore';
import type { ComponentSubtype, GradeTemplateNode } from '../../types';
import { Button, Field, controlClass } from '../ui';

export function TemplateEditor() {
  const state = useGradeStore();
  const [selectedId, setSelectedId] = useState(state.templates[0]?.id ?? '');
  const [name, setName] = useState('');
  const selected = state.templates.find((template) => template.id === selectedId) ?? state.templates[0];
  const nodes = state.templateNodes.filter((node) => node.template_id === selected?.id);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="font-display text-2xl">Grade templates</h3>
      <p className="mt-1 text-sm text-muted">A template is a set of categories and the components inside them. A class can start from a template or from a custom setup.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-[240px_1fr]">
        <div className="space-y-2">
          {state.templates.map((template) => (
            <button key={template.id} className={`block w-full rounded-md px-2 py-1.5 text-left text-sm ${template.id === selected?.id ? 'bg-accent text-on-accent' : 'hover:bg-paper'}`} onClick={() => setSelectedId(template.id)}>
              {template.name}
            </button>
          ))}
          <form className="flex gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            const id = uid();
            void state.saveTemplate({ id, name: name.trim(), is_builtin: false }, []);
            setSelectedId(id);
            setName('');
          }}>
            <input className={controlClass} placeholder="New template" value={name} onChange={(event) => setName(event.target.value)} />
            <Button type="submit">Add</Button>
          </form>
          {selected ? <Button onClick={() => {
            const id = uid();
            const copy = nodes.map((node) => ({ ...node, id: uid(), template_id: id, parent_id: node.parent_id }));
            const idMap = new Map(nodes.map((node, index) => [node.id, copy[index]?.id ?? node.id]));
            void state.saveTemplate(
              { id, name: `${selected.name} copy`, is_builtin: false },
              copy.map((node) => ({ ...node, parent_id: node.parent_id ? idMap.get(node.parent_id) ?? null : null })),
            );
            setSelectedId(id);
          }}>Duplicate selected</Button> : null}
        </div>
        {selected ? <TemplateForm key={selected.id} templateId={selected.id} builtin={selected.is_builtin} name={selected.name} nodes={nodes} /> : null}
      </div>
    </section>
  );
}

function TemplateForm({
  templateId,
  builtin,
  name,
  nodes,
}: {
  templateId: string;
  builtin: boolean;
  name: string;
  nodes: GradeTemplateNode[];
}) {
  const saveTemplate = useGradeStore((state) => state.saveTemplate);
  const removeTemplate = useGradeStore((state) => state.removeTemplate);
  const [title, setTitle] = useState(name);
  const [rows, setRows] = useState(nodes);
  const categories = rows.filter((node) => node.node_type === 'CATEGORY');
  return (
    <div className="space-y-3">
      <Field label="Name"><input className={controlClass} value={title} disabled={builtin} onChange={(event) => setTitle(event.target.value)} /></Field>
      {categories.map((category) => (
        <div key={category.id} className="rounded-xl bg-band p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_6rem_auto]">
            <input className={controlClass} aria-label="Category" value={category.title} disabled={builtin} onChange={(event) => patch(category.id, { title: event.target.value })} />
            <input className={controlClass} aria-label="Category weight" type="number" value={category.weight_percentage} disabled={builtin} onChange={(event) => patch(category.id, { weight_percentage: Number(event.target.value) })} />
            {builtin ? null : <Button onClick={() => setRows(rows.filter((node) => node.id !== category.id && node.parent_id !== category.id))}>Remove</Button>}
          </div>
          <div className="mt-2 space-y-2">
            {rows.filter((node) => node.parent_id === category.id).map((component) => (
              <div key={component.id} className="grid gap-2 sm:grid-cols-[1fr_5rem_5rem_8rem_auto]">
                <input className={controlClass} aria-label="Component" value={component.title} disabled={builtin} onChange={(event) => patch(component.id, { title: event.target.value })} />
                <input className={controlClass} aria-label="Component weight" type="number" value={component.weight_percentage} disabled={builtin} onChange={(event) => patch(component.id, { weight_percentage: Number(event.target.value) })} />
                <input className={controlClass} aria-label="Maximum points" type="number" value={component.max_score} disabled={builtin} onChange={(event) => patch(component.id, { max_score: Number(event.target.value) })} />
                <select className={controlClass} aria-label="Component type" value={component.component_subtype} disabled={builtin} onChange={(event) => patch(component.id, { component_subtype: event.target.value as ComponentSubtype })}>
                  <option value="GENERAL">Score</option>
                  <option value="ATTENDANCE">Attendance</option>
                  <option value="RECITATION">Recitation</option>
                  <option value="DEPORTMENT">Deportment</option>
                </select>
                {builtin ? null : <Button onClick={() => setRows(rows.filter((node) => node.id !== component.id))}>Remove</Button>}
              </div>
            ))}
          </div>
          {builtin ? null : <Button className="mt-2" onClick={() => setRows([...rows, component(category.id, rows.filter((node) => node.parent_id === category.id).length)])}>Add component</Button>}
        </div>
      ))}
      {builtin ? <p className="text-sm text-muted">Duplicate this template to change its categories.</p> : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setRows([...rows, category(categories.length)])}>Add category</Button>
          <Button variant="primary" onClick={() => void saveTemplate({ id: templateId, name: title.trim() || name, is_builtin: false }, rows)}>Save template</Button>
          <Button variant="danger" onClick={() => void removeTemplate(templateId)}>Delete</Button>
        </div>
      )}
    </div>
  );

  function patch(id: string, next: Partial<GradeTemplateNode>) {
    setRows(rows.map((node) => node.id === id ? { ...node, ...next } : node));
  }

  function category(order: number): GradeTemplateNode {
    return {
      id: uid(),
      template_id: templateId,
      parent_id: null,
      node_type: 'CATEGORY',
      component_subtype: 'GENERAL',
      title: 'New category',
      weight_percentage: 0,
      max_score: 100,
      computation_mode: 'SUM_THEN_TRANSMUTE',
      order_index: order,
    };
  }

  function component(parentId: string, order: number): GradeTemplateNode {
    return {
      id: uid(),
      template_id: templateId,
      parent_id: parentId,
      node_type: 'COMPONENT',
      component_subtype: 'GENERAL',
      title: 'New component',
      weight_percentage: 0,
      max_score: 100,
      computation_mode: 'SUM_THEN_TRANSMUTE',
      order_index: order,
    };
  }
}
