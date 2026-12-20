// 铃兰的花：一只铃，跟别的花一样只做一朵。
// 铃两种（两样都做出来比）：
// · 贝母铃：贝母车的钟（珍珠层的光泽），上面圆顶、腰微收，铃口裂成六片短短圆圆的小裂片往外翻、往上卷——
//   六片花被长成一只钟，小尖是裂片；
// · 珍珠铃：一颗圆珍珠，顶上一粒压扁的小金帽接着花梗（老铃兰胸针最常见的做法）。
// 铃挂在一小截弯过来的金花梗上，口朝前、略朝下，看得见铃口。开花：苞是一粒小圆珠，开了长成钟（珍珠铃是小一号的珠长到整颗）。
import * as THREE from 'three';
import { GEMS, gemMesh, tint } from './gems.js';
import { sweep, merge, metalMat } from './metal.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Z = V3(0, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 一只贝母铃：顶在原点，顺着 −z 挂下去。e 是开到几成：0 是一粒小圆苞，1 是钟——圆顶到六成最宽、腰微收，
// 铃口一圈六片短短圆圆的三角小裂片往外翻、往上卷，片与片之间的凹口浅一截。网格在铃口不挤不拉（裂片只改那一圈的半径和高低），边才干净。
// 壁有一点厚，从铃口看得见里面。铃顶留着一个小孔（花梗从这里穿进去）
function bellGeo(R, H, e, seg = 96, rows = 30) {
  const Rb = 0.45 * R, pos = [], idx = [];
  const at = (v, a, inner) => {
    const lobe = (0.5 + 0.5 * Math.cos(6 * a)) ** 2.2, t = smooth(0.8, 1, v) ** 2 * e;
    const br = Rb * Math.sin(Math.PI * v), bz = -Rb * (1 - Math.cos(Math.PI * v));                                    // 苞
    const dome = Math.sin(Math.min(1, v / 0.6) * Math.PI / 2) ** 0.8, waist = 1 - 0.06 * Math.sin(Math.PI * smooth(0.6, 0.92, v));
    let r = lerp(br, R * (0.1 + 0.9 * dome) * waist, e) + R * t * (0.04 + 0.2 * lobe);
    let z = lerp(bz, -H * v, e) + H * t * (0.02 + 0.34 * lobe) + H * 0.07 * (1 - lobe) * t;
    if (inner) { const th = 0.06 * R * (1 - smooth(0.9, 1, v)); r = Math.max(0, r - th); z -= th; }
    return [r * Math.cos(a), r * Math.sin(a), z];
  };
  const ring = [];
  for (let i = 0; i <= rows; i++) ring.push([i / rows, false]);
  for (let i = rows; i >= 0; i--) ring.push([i / rows, true]);
  for (const [v, inner] of ring) for (let j = 0; j < seg; j++) pos.push(...at(v, 2 * Math.PI * j / seg, inner));
  const n = ring.length;
  for (let k = 0; k < n; k++) for (let j = 0; j < seg; j++) {   // 最后一圈接回第一圈：外顶和里顶封上
    const a = k * seg + j, b = k * seg + (j + 1) % seg, c = ((k + 1) % n) * seg + j, d = ((k + 1) % n) * seg + (j + 1) % seg;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 原配的珠和贝母保留原来的车法。换刻面料时，圆铃磨成刻面珠，钟口分成六片相接的瓣石。
function cutBell(st, R, H, round, envFor) {
  const group = new THREE.Group(), gem = GEMS[st.key], env = envFor(gem, 'petal');
  const points = [];
  if (round) {
    for (let i = 0; i <= 8; i++) {
      const t = i * Math.PI / 8;
      for (let j = 0; j < (i === 0 || i === 8 ? 1 : 12); j++) {
        const a = (j + (i % 2) / 2) * Math.PI / 6;
        points.push([R * Math.sin(t) * Math.cos(a), R * Math.sin(t) * Math.sin(a), R * Math.cos(t)]);
      }
    }
  } else {
    for (const [v, radius] of [[0, .12], [.12, .62], [.36, .94], [.62, 1], [.84, 1], [1, 1.19]]) {
      for (let j = -2; j <= 2; j++) {
        const a = j * Math.PI / 12, tip = v === 1 ? Math.cos(3 * a) : 0;
        const r = R * (radius - .16 * tip);
        points.push([r * Math.cos(a), r * Math.sin(a), H * (.29 * tip - v)]);
      }
    }
    points.push([.58 * R, 0, -.55 * H]);
  }
  const m = gemMesh(st.key, 2 * R, env, 'petal', undefined, points);
  m.userData.petalTint = k => tint(m, gem, k);
  m.userData.petalTint(st.k);
  if (m.material.uniforms.unit) m.material.uniforms.unit.value = .6 / (round ? 2 * R : .64 * R);
  for (let i = 0; i < (round ? 1 : 6); i++) {
    const part = i ? m.clone() : m;
    part.rotation.z = i * Math.PI / 3;
    group.add(part);
  }
  return group;
}

function lilyKind(bells) {
  const pearlBells = bells === 'pearl';
  return {
    cn: pearlBells ? '铃兰·珍珠铃' : '铃兰·贝母铃', head: 0.95, drop: 0, stones: { petal: pearlBells ? 'Akoya' : '南洋白珠' },
    roll: rnd => ({ spin: rnd() * 6.3, tilt: (rnd() - 0.5) * 0.2 }),
    mesh(h, o, envFor) {
      const s = h.s, g = new THREE.Group(), R = (pearlBells ? 0.17 : 0.2) * s, H = 0.34 * s;
      const dir = V3(h.tilt, -1, -0.3).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, -1), dir).multiply(new THREE.Quaternion().setFromAxisAngle(Z, h.spin));
      const A = V3(0, 0.1 * s, (pearlBells ? 0.36 : 0.34) * s);   // 铃顶挂在 A，口朝前、略朝下
      const stalk = new THREE.CatmullRomCurve3([A, A.clone().add(V3(0, 0.05 * s, 0.07 * s)), A.clone().add(V3(0.06 * s, 0.12 * s, 0.09 * s)), A.clone().add(V3(0.15 * s, 0.14 * s, 0.08 * s))]).getPoints(20);
      const sw = stalk.map((_, i) => 2 * s * lerp(0.02, 0.014, i / 20));   // 一小截弯过来的花梗
      const geos = [sweep(stalk, sw, sw)];
      const st = o.petal, gem = GEMS[st.key], faceted = st.cut === 'petal';
      const pearl = gem.kind === 'pearl' ? st : { key: 'akoya', k: 1 };
      const m = faceted ? cutBell(st, R, H, pearlBells, envFor)
        : gemMesh(pearl.key, 2 * R, envFor(GEMS[pearl.key], 'pearl'), 'pearl');
      if (!faceted) {
        m.userData.petalTint = k => tint(m, GEMS[pearl.key], pearlBells ? k : 0.4 * k);
        m.userData.petalTint(pearl.k);
      }
      m.quaternion.copy(turn);
      // 珍珠铃顶上一粒压扁的小金帽，接着花梗
      if (pearlBells) { const c = A.clone().addScaledVector(dir, 0.04 * R); geos.push(new THREE.SphereGeometry(0.3 * R, 14, 10).scale(1, 1, 0.5).applyQuaternion(turn).translate(c.x, c.y, c.z)); }
      if (!pearlBells) m.position.copy(A);
      g.add(m);
      let now = -1;
      const setBloom = b => {
        const e = smooth(0, 1, b);
        if (Math.abs(e - now) < 1e-4) return;
        now = e;
        if (pearlBells) { const sc = 0.6 + 0.4 * e; m.scale.setScalar(sc); m.position.copy(A).addScaledVector(dir, R * sc + 0.02 * R); }
        else if (faceted) {
          const width = .42 + .58 * e;
          m.scale.set(width, width, .56 + .44 * e);
        }
        else { m.geometry.dispose(); m.geometry = bellGeo(R, H, e); }
      };
      setBloom(h.bloom ?? 1);
      g.add(new THREE.Mesh(merge(geos), metalMat(o.metal)));
      return { group: g, setBloom };
    },
  };
}
export const LILY = lilyKind('bell'), LILY_PEARL = lilyKind('pearl');
