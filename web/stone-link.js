// 配方描述石头本身。拍照用的灯和朝向另传，不改配方或编号。
export function stoneLink(page, line, light, uv, stone) {
  const p = new URLSearchParams({ r: line });
  if (light > 0 && light <= 1) p.set('light', light);
  if (uv === 'lw' || uv === 'sw') p.set('uv', uv);
  if (stone) p.set('pose', stone.mesh.quaternion.toArray().join(','));
  return page + '?' + p;
}

export function setLight(stone, params) {
  const light = +params.get('light'), uv = params.get('uv');
  if (light > 0 && light <= 1) stone.setAttribute('light', light);
  if (uv === 'lw' || uv === 'sw') stone.setAttribute('uv', uv);
}

// 朝向相对于默认台面。还原以后仍能拖动、双点归正。
export function setPose(stone, params) {
  const q = params.get('pose')?.split(',').map(Number);
  if (q?.length !== 4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > 1e-5) return;
  const m = stone.mesh.quaternion;
  stone.turn.q.fromArray(q).normalize().multiply(m.clone().invert());
  m.fromArray(q).normalize();
  if (stone.mesh.userData.mid) stone.mesh.position.set(0, 0, -stone.mesh.userData.mid).applyQuaternion(m);
  stone.dirty = true;
  stone.samples = 0;
}
