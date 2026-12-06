import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import {
  applyNodeChanges,
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronDown, ChevronRight, Lock, Unlock } from 'lucide-react';
import { categoriesInPeriod, classComputationCheck, completion, componentsOf, weightCheck } from '../../engine/gradeCalculator';
import { formatPercent } from '../../lib/format';
import { useGradeStore } from '../../store/useGradeStore';
import type { GradeNode } from '../../types';
import { energy, relax, seedBodies, type ForceBody, type ForceLink } from './forceLayout';

const ACCENTS = ['#1d4e89', '#0f766e', '#7c3aed', '#c2410c', '#be123c', '#0369a1'];

type CardData = {
  kind: 'root' | 'period' | 'category' | 'component';
  title: string;
  detail: string;
  progress: number;
  progressLabel: string;
  locked: boolean;
  accent: string;
  parentId: string | null;
  weightOk: boolean;
  collapsible: boolean;
  collapsed: boolean;
  dim: boolean;
};

type CardNode = Node<CardData, 'grade'>;

const treeActions = {
  lock: (_id: string) => undefined as void,
  toggle: (_id: string) => undefined as void,
};

const KIND_LABEL = {
  root: 'Class',
  period: 'Grading period',
  category: 'Category',
  component: 'Component',
};

function GradeCard({ id, data }: NodeProps<CardNode>) {
  return (
    <div
      className={`w-[232px] rounded-2xl border bg-surface text-left shadow-card ${data.locked ? 'border-dashed' : ''}`}
      style={{ borderColor: 'rgb(var(--line))', borderLeftWidth: 4, borderLeftColor: data.accent }}
    >
      {data.kind !== 'root' ? <Handle type="target" position={Position.Top} /> : null}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-brass">{KIND_LABEL[data.kind]}</p>
            <h3 className="font-display text-lg leading-tight">{data.title}</h3>
          </div>
          <div className="flex items-center">
          {data.collapsible ? (
            <button
              type="button"
              className="nodrag nopan rounded-md p-1 hover:bg-paper"
              aria-label={data.collapsed ? `Expand ${data.title}` : `Collapse ${data.title}`}
              aria-expanded={!data.collapsed}
              onClick={(event) => {
                event.stopPropagation();
                treeActions.toggle(id);
              }}
            >
              {data.collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
          ) : null}
          {data.kind !== 'root' && data.kind !== 'period' ? (
            <button
              type="button"
              className="nodrag nopan rounded-md p-1 hover:bg-paper"
              aria-label={data.locked ? `Unlock ${data.title}` : `Lock ${data.title}`}
              onClick={(event) => {
                event.stopPropagation();
                treeActions.lock(id);
              }}
            >
              {data.locked ? <Lock size={16} /> : <Unlock size={16} />}
            </button>
          ) : null}
          </div>
        </div>
        <p className="mt-1 text-xs text-muted">{data.detail}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, data.progress * 100))}%`, background: data.accent }} />
        </div>
        <p className="mt-1 text-[11px] text-muted">{data.progressLabel}</p>
        {!data.weightOk && data.kind !== 'component' ? (
          <p className="mt-1 text-[11px] font-semibold text-warn">Weights do not add up to 100%</p>
        ) : null}
      </div>
      {data.kind !== 'component' ? <Handle type="source" position={Position.Bottom} /> : null}
    </div>
  );
}

const nodeTypes = { grade: GradeCard };

interface SimState {
  bodies: ForceBody[];
  links: ForceLink[];
  cards: { id: string; parent: string | null; data: CardData }[];
  edges: { id: string; source: string; target: string }[];
}

export interface GradeTreeHandle {
  organize: () => void;
}

export const GradeTree = forwardRef(function GradeTree({ onOpen }: { onOpen: (id: string) => void }, ref: Ref<GradeTreeHandle>) {
  const nodes = useGradeStore((state) => state.nodes);
  const periods = useGradeStore((state) => state.periods);
  const roster = useGradeStore((state) => state.roster);
  const scores = useGradeStore((state) => state.scores);
  const classRecord = useGradeStore((state) => state.classRecord);
  const toggleLock = useGradeStore((state) => state.toggleLock);
  const reparent = useGradeStore((state) => state.reparent);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const openClassId = classRecord?.id ?? '';
  useEffect(() => {
    setCollapsed([]);
  }, [openClassId]);
  const [flowNodes, setFlowNodes] = useState<CardNode[]>([]);
  const [flowEdges, setFlowEdges] = useState<Edge[]>([]);
  const instance = useRef<ReactFlowInstance<CardNode, Edge> | null>(null);
  const sim = useRef<SimState | null>(null);
  const raf = useRef(0);
  const play = useRef<(fit: boolean) => void>(() => undefined);
  play.current = (fit) => {
    cancelAnimationFrame(raf.current);
    let frame = 0;
    const step = () => {
      const current = sim.current;
      if (!current) return;
      relax(current.bodies, current.links, 1);
      frame += 1;
      const at = new Map(current.bodies.map((body) => [body.id, body]));
      setFlowNodes((existing) => existing.map((node) => {
        const body = at.get(node.id);
        if (!body || (node.position.x === body.x && node.position.y === body.y)) return node;
        return { ...node, position: { x: body.x, y: body.y } };
      }));
      if (frame < 140 && energy(current.bodies) > 0.4) raf.current = requestAnimationFrame(step);
      else if (fit) window.setTimeout(() => void instance.current?.fitView({ padding: 0.22, duration: 480 }), 40);
    };
    raf.current = requestAnimationFrame(step);
  };

  function organize() {
    const current = sim.current;
    if (!current) return;
    cancelAnimationFrame(raf.current);
    current.bodies = seedBodies(current.cards.map((card) => ({ id: card.id, parent: card.parent })));
    const at = new Map(current.bodies.map((body) => [body.id, body]));
    setFlowNodes((existing) => existing.map((node) => {
      const body = at.get(node.id);
      return body ? { ...node, position: { x: body.x, y: body.y } } : node;
    }));
    play.current(true);
  }

  useImperativeHandle(ref, () => ({ organize }), []);
  const [dot, setDot] = useState('rgb(210 223 236)');
  useEffect(() => {
    const sync = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue('--line').trim();
      if (raw) setDot(`rgb(${raw})`);
    };
    sync();
    window.addEventListener('gradesheet-appearance', sync);
    return () => window.removeEventListener('gradesheet-appearance', sync);
  }, []);
  treeActions.lock = (id) => void toggleLock(id);
  treeActions.toggle = (id) => {
    setCollapsed((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const signature = useMemo(() => {
    if (!classRecord) return '';
    const rootCheck = classComputationCheck(nodes, classRecord.id, periods);
    return [
      classRecord.id,
      classRecord.subject_code,
      rootCheck.label,
      collapsed.join(','),
      ...periods.map((period) => `${period.id}:${period.name}:${period.weight_percentage}:${period.order_index}`),
      ...nodes.map((node) => `${node.id}:${node.parent_id}:${node.grading_period_id}:${node.title}:${node.weight_percentage}:${node.is_locked}:${node.order_index}`),
      roster.map((student) => student.id + student.status).join(','),
      scores.map((score) => `${score.student_id}:${score.node_id}:${score.raw_score}`).join(','),
    ].join('|');
  }, [classRecord, collapsed, nodes, periods, roster, scores]);

  useEffect(() => {
    if (!classRecord) return;
    const rootCheck = classComputationCheck(nodes, classRecord.id, periods);
    const orderedPeriods = [...periods].sort((a, b) => a.order_index - b.order_index || a.name.localeCompare(b.name));
    const homePeriod = orderedPeriods[0]?.id ?? '';
    const categories = orderedPeriods.length
      ? orderedPeriods.flatMap((period) => categoriesInPeriod(nodes, classRecord.id, period.id, homePeriod))
      : nodes.filter((node) => node.class_id === classRecord.id && node.parent_id === null);
    const hidden = new Set(collapsed);
    const cards: { id: string; parent: string | null; data: CardData }[] = [
      {
        id: 'root',
        parent: null,
        data: {
          kind: 'root',
          title: classRecord.subject_code,
          detail: orderedPeriods.length
            ? orderedPeriods.map((period) => `${period.name} ${formatPercent(period.weight_percentage)}`).join(' · ')
            : rootCheck.label,
          progress: 1,
          progressLabel: classRecord.section,
          locked: false,
          accent: '#1d4e89',
          parentId: null,
          weightOk: rootCheck.valid,
          collapsible: orderedPeriods.length > 0 || categories.length > 0,
          collapsed: hidden.has('root'),
          dim: false,
        },
      },
    ];
    if (!hidden.has('root') && orderedPeriods.length === 0) {
      categories.forEach((category, index) => {
        const items = componentsOf(nodes, classRecord.id, category.id);
        const categoryDone = completion(roster, items.map((item) => item.id), scores);
        const check = weightCheck(nodes, classRecord.id, category.id);
        const accent = ACCENTS[index % ACCENTS.length] ?? '#1f6b4a';
        cards.push({
          id: category.id,
          parent: 'root',
          data: {
            ...cardData(category, 'category', formatPercent(category.weight_percentage), categoryDone, accent, check.valid),
            collapsible: items.length > 0,
            collapsed: hidden.has(category.id),
          },
        });
        if (hidden.has(category.id)) return;
        items.forEach((item) => {
          cards.push({
            id: item.id,
            parent: category.id,
            data: cardData(item, 'component', `${formatPercent(item.weight_percentage)} · max ${item.max_score}`, completion(roster, [item.id], scores), accent, true),
          });
        });
      });
    }
    if (!hidden.has('root') && orderedPeriods.length > 0) {
      orderedPeriods.forEach((period, periodIndex) => {
        const periodKey = `period:${period.id}`;
        const mine = categoriesInPeriod(nodes, classRecord.id, period.id, homePeriod);
        const componentIds = mine.flatMap((category) => componentsOf(nodes, classRecord.id, category.id).map((item) => item.id));
        const done = completion(roster, componentIds, scores);
        const sum = Math.round(mine.reduce((total, category) => total + category.weight_percentage, 0) * 100) / 100;
        const weightOk = mine.length > 0 && Math.abs(sum - 100) < 0.051;
        cards.push({
          id: periodKey,
          parent: 'root',
          data: {
            kind: 'period',
            title: period.name,
            detail: `${formatPercent(period.weight_percentage)} of the semester`,
            progress: done.total === 0 ? 0 : done.filled / done.total,
            progressLabel: `${mine.length} categories · ${done.filled}/${done.total} graded`,
            locked: false,
            accent: ACCENTS[periodIndex % ACCENTS.length] ?? '#1f6b4a',
            parentId: 'root',
            weightOk,
            collapsible: mine.length > 0,
            collapsed: hidden.has(periodKey),
            dim: false,
          },
        });
        if (hidden.has(periodKey)) return;
        mine.forEach((category, index) => {
          const items = componentsOf(nodes, classRecord.id, category.id);
          const categoryDone = completion(roster, items.map((item) => item.id), scores);
          const check = weightCheck(nodes, classRecord.id, category.id);
          const accent = ACCENTS[(periodIndex + index) % ACCENTS.length] ?? '#1f6b4a';
          cards.push({
            id: category.id,
            parent: periodKey,
            data: {
              ...cardData(category, 'category', formatPercent(category.weight_percentage), categoryDone, accent, check.valid),
              collapsible: items.length > 0,
              collapsed: hidden.has(category.id),
            },
          });
          if (hidden.has(category.id)) return;
          items.forEach((item) => {
            const itemDone = completion(roster, [item.id], scores);
            cards.push({
              id: item.id,
              parent: category.id,
              data: cardData(item, 'component', `${formatPercent(item.weight_percentage)} · max ${item.max_score}`, itemDone, accent, true),
            });
          });
        });
      });
    }
    const links: ForceLink[] = cards.filter((card) => card.parent).map((card) => ({ source: card.parent as string, target: card.id }));
    const edges = links.map((link) => ({ id: `${link.source}-${link.target}`, source: link.source, target: link.target }));
    const previous = sim.current;
    const sameShape = previous
      && previous.cards.length === cards.length
      && cards.every((card) => previous.bodies.some((body) => body.id === card.id));
    if (sameShape && previous) {
      sim.current = { bodies: previous.bodies, links, cards, edges };
      const at = new Map(previous.bodies.map((body) => [body.id, body]));
      setFlowNodes(cards.map((card) => ({
        id: card.id,
        type: 'grade' as const,
        position: { x: at.get(card.id)?.x ?? 0, y: at.get(card.id)?.y ?? 0 },
        data: card.data,
        draggable: true,
        sourcePosition: Position.Bottom,
        targetPosition: Position.Top,
      })));
      setFlowEdges(edges.map((edge) => ({
        ...edge,
        type: 'default' as const,
        style: { stroke: 'rgb(var(--accent) / 0.55)', strokeWidth: 1.6 },
      })));
      return;
    }
    const bodies = seedBodies(cards.map((card) => ({ id: card.id, parent: card.parent })));
    sim.current = { bodies, links, cards, edges };
    const at = new Map(bodies.map((body) => [body.id, body]));
    setFlowNodes(cards.map((card) => ({
      id: card.id,
      type: 'grade' as const,
      position: { x: at.get(card.id)?.x ?? 0, y: at.get(card.id)?.y ?? 0 },
      data: card.data,
      draggable: true,
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
    })));
    setFlowEdges(edges.map((edge) => ({
      ...edge,
      type: 'default' as const,
      style: { stroke: 'rgb(var(--accent) / 0.55)', strokeWidth: 1.6 },
    })));
    window.setTimeout(() => play.current(true), 30);
    return () => cancelAnimationFrame(raf.current);
  }, [signature, classRecord, collapsed, nodes, periods, roster, scores]);

  return (
    <div className="graph-canvas h-[min(820px,calc(100vh-220px))] min-h-[560px] overflow-hidden rounded-2xl border border-line bg-paper">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onInit={(value) => {
          instance.current = value;
        }}
        onNodesChange={(changes: NodeChange<CardNode>[]) => {
          setFlowNodes((existing) => applyNodeChanges(changes, existing));
          for (const change of changes) {
            if (change.type !== 'position' || !change.position) continue;
            const body = sim.current?.bodies.find((item) => item.id === change.id);
            if (!body) continue;
            body.x = change.position.x;
            body.y = change.position.y;
            body.vx = 0;
            body.vy = 0;
            body.pin = Boolean(change.dragging);
          }
        }}
        onNodeClick={(_, node) => {
          if (node.data.kind === 'period') {
            treeActions.toggle(node.id);
            return;
          }
          onOpen(node.id);
        }}
        onNodeDragStart={() => cancelAnimationFrame(raf.current)}
        onNodeDragStop={(_, node) => {
          const body = sim.current?.bodies.find((item) => item.id === node.id);
          if (body) {
            body.pin = false;
            body.x = node.position.x;
            body.y = node.position.y;
            body.vx = 0;
            body.vy = 0;
          }
          if (node.data.kind !== 'component' || node.data.locked) return;
          const hits = instance.current?.getIntersectingNodes(node) ?? [];
          const category = hits.find((hit) => hit.data.kind === 'category' && hit.id !== node.data.parentId);
          if (category) void reparent(node.id, category.id);
        }}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable={false}
        selectionOnDrag={false}
        panOnDrag
        autoPanOnNodeDrag={false}
        fitView
        minZoom={0.25}
        maxZoom={1.8}
        proOptions={{ hideAttribution: false }}
      >
        <Background color={dot} gap={22} size={1.2} />
        <MiniMap pannable zoomable maskColor={dot} nodeStrokeWidth={2} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
});

function cardData(
  node: GradeNode,
  kind: 'category' | 'component',
  detail: string,
  done: { filled: number; total: number },
  accent: string,
  weightOk: boolean,
): CardData {
  return {
    kind,
    title: node.title,
    detail,
    progress: done.total === 0 ? 0 : done.filled / done.total,
    progressLabel: `${done.filled}/${done.total} students graded`,
    locked: node.is_locked,
    accent,
    parentId: node.parent_id,
    weightOk,
    collapsible: false,
    collapsed: false,
    dim: false,
  };
}
