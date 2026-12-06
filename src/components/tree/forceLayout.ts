export interface ForceBody {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  depth: number;
  pin: boolean;
}

export interface ForceLink {
  source: string;
  target: string;
}

const LEVEL = 236;

export function seedBodies(cards: { id: string; parent: string | null }[]): ForceBody[] {
  const children = new Map<string, string[]>();
  for (const card of cards) {
    const key = card.parent ?? '';
    children.set(key, [...(children.get(key) ?? []), card.id]);
  }
  const depth = new Map<string, number>();
  const walk = (id: string, level: number) => {
    depth.set(id, level);
    for (const child of children.get(id) ?? []) walk(child, level + 1);
  };
  for (const root of children.get('') ?? []) walk(root, 0);
  const rows = new Map<number, string[]>();
  for (const card of cards) {
    const level = depth.get(card.id) ?? 0;
    rows.set(level, [...(rows.get(level) ?? []), card.id]);
  }
  return cards.map((card) => {
    const level = depth.get(card.id) ?? 0;
    const row = rows.get(level) ?? [card.id];
    const index = Math.max(0, row.indexOf(card.id));
    const spread = 270;
    return {
      id: card.id,
      x: (index - (row.length - 1) / 2) * spread + (Math.random() - 0.5) * 36,
      y: level * LEVEL + (Math.random() - 0.5) * 28,
      vx: 0,
      vy: 0,
      depth: level,
      pin: false,
    };
  });
}

export function relax(bodies: ForceBody[], links: ForceLink[], steps: number) {
  const index = new Map(bodies.map((body, position) => [body.id, position]));
  for (let step = 0; step < steps; step += 1) {
    for (let left = 0; left < bodies.length; left += 1) {
      for (let right = left + 1; right < bodies.length; right += 1) {
        const a = bodies[left];
        const b = bodies[right];
        if (!a || !b) continue;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const sameLevel = a.depth === b.depth;
        const clearance = sameLevel ? 292 : 248;
        if (dist < clearance) {
          const push = ((clearance - dist) / dist) * 0.06;
          dx *= push;
          dy *= push;
          if (!a.pin) {
            a.vx += dx;
            a.vy += dy;
          }
          if (!b.pin) {
            b.vx -= dx;
            b.vy -= dy;
          }
        }
        if (!sameLevel && Math.abs(a.y - b.y) < 168) {
          const down = a.depth > b.depth ? 1 : -1;
          if (!a.pin) a.vy += down * 0.45;
          if (!b.pin) b.vy -= down * 0.45;
        }
      }
    }
    for (const link of links) {
      const a = bodies[index.get(link.source) ?? -1];
      const b = bodies[index.get(link.target) ?? -1];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const pull = ((dist - 250) / dist) * 0.012;
      if (!a.pin) {
        a.vx += dx * pull;
        a.vy += dy * pull;
      }
      if (!b.pin) {
        b.vx -= dx * pull;
        b.vy -= dy * pull;
      }
    }
    for (const body of bodies) {
      if (body.pin) {
        body.vx = 0;
        body.vy = 0;
        continue;
      }
      body.vy += (body.depth * LEVEL - body.y) * 0.012;
      body.vx *= 0.78;
      body.vy *= 0.78;
      body.x += body.vx;
      body.y += body.vy;
    }
  }
}

export function energy(bodies: ForceBody[]): number {
  return bodies.reduce((sum, body) => sum + Math.abs(body.vx) + Math.abs(body.vy), 0);
}
