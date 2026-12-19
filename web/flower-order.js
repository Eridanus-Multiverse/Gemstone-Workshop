// 花册和纪念卡共用同一份用料。原配可以含深浅、品级，花心始终从原设计取。
import { KINDS } from './flower.js';
import { GEMS, nameAt } from './gems.js';
import { findStone, cutFor, cutsFor, FACETED } from './stone.js';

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

export function order(kind, choice) {
  const d = KINDS[kind].stones, name = petalFor(kind, choice);
  const p = petals.get(name) ?? findStone(name), c = findStone(d.center ?? d.petal);
  return {
    petal: { key: p.key, k: p.k, cut: cutFor('petal', p.key, petals.has(name) ? 'petal' : p.cut) },
    center: { key: c.key, k: c.k, cut: cutFor('center', c.key, c.cut) },
    metal: 'yellow',
  };
}
