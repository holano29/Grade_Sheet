import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { categoriesOf, classComputationCheck, componentsOf, weightCheck } from '../../engine/gradeCalculator';
import { useGradeStore } from '../../store/useGradeStore';
import type { ComponentSubtype, ComputationMode, GradeNode } from '../../types';
import { Badge, Button, Field, controlClass } from '../ui';

export function InspectorDrawer({ nodeId, onClose }: { nodeId: string | null; onClose: () => void }) {
  const state = useGradeStore();
  const node = state.nodes.find((item) => item.id === nodeId) ?? null;
  const [draft, setDraft] = useState<GradeNode | null>(node);
  useEffect(() => setDraft(node), [node]);

  const classId = state.activeClassId;
  const check = classId && node
    ? weightCheck(state.nodes, classId, node.node_type === 'CATEGORY' ? node.id : node.parent_id)
    : classId
      ? classComputationCheck(state.nodes, classId, state.periods)
      : null;

  return (
    <AnimatePresence>
      {nodeId ? (
        <motion.aside
          initial={{ x: 28, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 28, opacity: 0 }}
          className="fixed bottom-0 right-0 top-0 z-40 w-full max-w-md overflow-auto border-l border-line bg-surface p-5 shadow-card"
        >
          <div className="mb-4 flex items-start justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brass">Inspector</p>
              <h2 className="font-display text-3xl">{node?.title ?? state.classRecord?.subject_code}</h2>
            </div>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
          {check ? <Badge ok={check.valid}>{check.label}</Badge> : null}

          {!node && classId ? (
            <CategoryCreator />
          ) : null}

          {draft && node ? (
            <div className="mt-4 space-y-3">
              <Field label="Title">
                <input className={controlClass} value={draft.title} disabled={node.is_locked} onChange={(event) => setDraft({ ...draft, title: event.target.value })} onBlur={() => void state.editNode(draft)} />
              </Field>
              <Field label="Weight %">
                <input className={controlClass} type="number" value={draft.weight_percentage} disabled={node.is_locked} onChange={(event) => setDraft({ ...draft, weight_percentage: Number(event.target.value) })} onBlur={() => void state.editNode(draft)} />
              </Field>
              {node.node_type === 'COMPONENT' ? (
                <>
                  <Field label="Max score">
                    <input className={controlClass} type="number" value={draft.max_score} disabled={node.is_locked} onChange={(event) => setDraft({ ...draft, max_score: Number(event.target.value) })} onBlur={() => void state.editNode(draft)} />
                  </Field>
                  <Field label="Kind">
                    <select className={controlClass} value={draft.component_subtype} disabled={node.is_locked} onChange={(event) => {
                      const next = { ...draft, component_subtype: event.target.value as ComponentSubtype };
                      setDraft(next);
                      void state.editNode(next);
                    }}>
                      <option value="GENERAL">General</option>
                      <option value="ATTENDANCE">Attendance</option>
                      <option value="DEPORTMENT">Deportment</option>
                      <option value="RECITATION">Recitation</option>
                    </select>
                  </Field>
                  <Field label="Move to category">
                    <select className={controlClass} value={node.parent_id ?? ''} disabled={node.is_locked} onChange={(event) => void state.reparent(node.id, event.target.value)}>
                      {categoriesOf(state.nodes, classId ?? '').map((category) => (
                        <option key={category.id} value={category.id}>{category.title}</option>
                      ))}
                    </select>
                  </Field>
                  {node.component_subtype === 'ATTENDANCE' ? <p className="text-sm text-muted">Scores come from the attendance grid. Present counts full, late counts half, excused is left out, and a blank cell is not yet counted.</p> : null}
                  {node.component_subtype === 'RECITATION' ? <p className="text-sm text-muted">The point total for this component’s grading period, and the grade computed from it, are filled in on the category page. They use the meetings included for that period, plus any additional point columns assigned to it.</p> : null}
                </>
              ) : (
                <>
                  <Field label="Computation">
                    <select className={controlClass} value={draft.computation_mode} disabled={node.is_locked} onChange={(event) => {
                      const next = { ...draft, computation_mode: event.target.value as ComputationMode };
                      setDraft(next);
                      void state.editNode(next);
                    }}>
                      <option value="SUM_THEN_TRANSMUTE">Sum first, then transmute once</option>
                      <option value="TRANSMUTE_THEN_AVERAGE">Transmute each item, then average</option>
                    </select>
                  </Field>
                  <Field label="Transmutation">
                    <select className={controlClass} value={draft.transmutation_table_id ?? ''} disabled={node.is_locked} onChange={(event) => {
                      const next = { ...draft, transmutation_table_id: event.target.value || null };
                      setDraft(next);
                      void state.editNode(next);
                    }}>
                      {state.tables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
                    </select>
                  </Field>
                  <Link className="inline-flex text-sm font-semibold text-accent underline" to={`/class/${classId}/category/${node.id}/components`}>
                    Open component settings
                  </Link>
                </>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <Button onClick={() => void state.toggleLock(node.id)}>{node.is_locked ? 'Unlock' : 'Lock'}</Button>
                <Button onClick={() => void state.moveNode(node.id, -1)}>Move up</Button>
                <Button onClick={() => void state.moveNode(node.id, 1)}>Move down</Button>
                <Button onClick={() => void state.distribute(node.node_type === 'CATEGORY' ? node.id : node.parent_id)}>Auto-distribute</Button>
                <Button variant="danger" onClick={() => void state.removeNode(node.id).then(onClose)}>Delete</Button>
              </div>
              {node.node_type === 'CATEGORY' ? (
                <p className="text-xs text-muted">{componentsOf(state.nodes, classId ?? '', node.id).length} components inside this category.</p>
              ) : null}
            </div>
          ) : null}
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

function CategoryCreator() {
  const addCategory = useGradeStore((state) => state.addCategory);
  const distribute = useGradeStore((state) => state.distribute);
  const [title, setTitle] = useState('');
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-muted">Category weights sit on the class and must total 100%.</p>
      <div className="flex gap-2">
        <input className={controlClass} placeholder="New category" value={title} onChange={(event) => setTitle(event.target.value)} />
        <Button variant="primary" onClick={() => {
          if (!title.trim()) return;
          void addCategory(title);
          setTitle('');
        }}>Add</Button>
      </div>
      <Button onClick={() => void distribute(null)}>1-click auto-distribute</Button>
    </div>
  );
}
