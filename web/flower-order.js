// 花册和纪念卡共用同一份用料。原配可以含深浅、品级，花心始终从原设计取。
import { KINDS } from './flower.js';
import { GEMS, depthAt, nameAt } from './gems.js';
import { findStone, cutFor, cutsFor, FACETED, tAt } from './stone.js';

function eligible(g) {
  return !g.todo && !g.opaque && !g.body && !g.phen && g.cut !== 'pearl'
    && !(g.silk?.fill > 0 && !g.silk.fluid && !g.silk.tube)
    && cutsFor(g).some(c => FACETED.includes(c));
}

export const petals = new Map();
for (const [key, g] of Object.entries(GEMS)) {
  if (!eligible(g)) continue;
  for (const n of new Set([nameAt(g, g.k ?? 1), ...(g.names ?? []).map(pair => pair[1])])) {
    if (!n) continue;
    const label = g.from && findStone(n)?.key !== key ? g.from + n : n;
    const f = findStone(label);
    if (f?.key === key) petals.set(label, f);
  }
}

export function petalFor(kind, value) {
  const original = KINDS[kind].stones.petal;
  return value === original || petals.has(value) ? value : original;
}

export function petalColor(kind, choice, value) {
  const petal = petalFor(kind, choice);
  const p = petals.get(petal) ?? findStone(petal), g = GEMS[p.key];
  const adjustable = !!g.depth && g.depth[0] !== g.depth[1];
  const t = adjustable && value != null && String(value).trim() && Number.isFinite(+value)
    ? Math.max(0, Math.min(1, +value)) : tAt(g, p.k);
  const k = depthAt(g, t), name = nameAt(g, k);
  const label = g.from && findStone(name)?.key !== p.key ? g.from + name : name;
  const selected = g.names && petals.get(label)?.key === p.key ? label : petal;
  return { petal: selected, label, t, adjustable, key: p.key, k, cut: cutFor('petal', p.key, petals.has(petal) ? 'petal' : p.cut) };
}

export function order(kind, choice, value) {
  const d = KINDS[kind].stones, p = petalColor(kind, choice, value);
  const c = findStone(d.center ?? d.petal);
  return {
    petal: { key: p.key, k: p.k, cut: p.cut },
    center: { key: c.key, k: c.k, cut: cutFor('center', c.key, c.cut) },
    metal: 'yellow',
  };
}
