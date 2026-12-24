// 珍珠的形状。分法照 GIA：正圆、近圆、椭圆、扁圆、水滴、半巴洛克、巴洛克（带圈是另加的一条：沟和棱绕满一圈）。
// 正圆不走这里，还是原来那只球。别的形状照真的「长」出来：先有一颗核，外面一层层包珍珠层。
//   每层顺着法线往外长一点；凹处（周围的点比它鼓出去）额外往外推，所以越包越圆润，尖和缝都被填成软的。
//   带圈：珍珠在珍珠囊里绕一根轴慢慢转着长，转得一边快一边慢的那几段长得少，沿轴一圈圈成了沟。
//   巴洛克的核按模板长：随形、带圈、凯西（没有核，一团扁的组织，长成花瓣样）、水滴巴洛克、火球（淡水，圆身子拖一条扁尾）、舒芙蕾（淡水，鼓，带几道软褶）。
// 同一个模板换个种子长出另一颗；种子进配方，读回来还是这一颗。
// 摆法：长的那根轴沿 x，最薄的那根沿 z（躺在台面上就是最稳的那面朝下）；带圈的转轴沿 x，台面上转到哪儿都是侧着看圈。
import * as THREE from 'three';

export const SHAPEN = { round: '正圆', 'near-round': '近圆', oval: '椭圆', button: '扁圆', drop: '水滴', 'semi-baroque': '半巴洛克', baroque: '巴洛克' };
export const TPLN = { free: '随形', circled: '带圈', keshi: '凯西', 'drop-baroque': '水滴巴洛克', fireball: '火球', souffle: '舒芙蕾' };
// 每种珍珠现实里有的巴洛克：海水的（Akoya、南洋、大溪地）都有随形和凯西；带圈、水滴巴洛克多在南洋和大溪地；
//   淡水的多是无核（组织片）养的，随形最多，带圈、水滴、火球、舒芙蕾都是淡水的；「凯西」这个名字行里只给海水珠
const SEA = ['free', 'circled', 'keshi', 'drop-baroque'], FRESH = ['free', 'circled', 'drop-baroque', 'fireball', 'souffle'];
const TPLS = { akoya: ['free', 'keshi'], 'south-sea-white': SEA, 'south-sea-gold': SEA, tahitian: SEA, 'freshwater-pink': FRESH, 'freshwater-lavender': FRESH };
export const shapesFor = key => TPLS[key] ? Object.keys(SHAPEN) : [];
export const tplsFor = key => TPLS[key] ?? [];
const RANDOM = new Set(['semi-baroque', 'baroque']);
export const seeded = shape => RANDOM.has(shape);
// 一颗珍珠的形状（g 是合好的宝石数据）：正圆（不写）给 null
// 没写种子用哪颗（配方不写种子就是它）：凯西种子 1 长成一颗心，两瓣顶上各映一块亮，并排像一对眼；种子 2 是腰豆样，来回摆到哪都只映一整条亮。
//   舒芙蕾种子 1 顶上一道褶两边各一条斜亮、底下一弯暗褶，像一张脸；种子 7 只几道软褶、一块亮。别的样子是 1
const SEED0 = { keshi: 2, souffle: 7 };
export const shapeOf = g => { if (!g.shape || g.shape === 'round' || !SHAPEN[g.shape]) return null; const tpl = g.shape === 'baroque' ? (TPLN[g.tpl] ? g.tpl : 'free') : null;
  return { shape: g.shape, tpl, seed: RANDOM.has(g.shape) ? Math.max(1, Math.round(+g.seed || SEED0[tpl] || 1)) : 1 }; };
// 慢转怎么转（裸石页、宝石册共用）：带圈的绕自己的转轴转（'roll'，圈的方向一直停在默认那一帧；绕台面转到侧着看沟竖起来，沟两边两道棱各映一条灯，是一对竖着的眼睛）；
//   别的巴洛克（随形、凯西、水滴巴洛克、火球、舒芙蕾）在默认那一帧左右 SWAY 来回摆（'sway'），最快跟那页的慢转一样快，灯不动；别的绕台面转满一圈（null）。
//   巴洛克鼓包多，每个鼓包各映一块灯，转满一圈总有角度两块并排、底下再一块，成了两眼一嘴。换灯治不住：灯放宽，鼓包之间凹下去那块空成黑洞，更像眼窝；
//   灯跟着转，默认那一帧的三块亮转到某个方向照样是两眼一嘴。所以只出默认那一帧附近的样子
export const SWAY = 15 * Math.PI / 180;
// 带圈的转轴绕台面转到这个角：转轴朝里、沟横着（条灯在后上方，一道沟只映一条）；斜着、竖着时沟两边两道棱各映一条，并排成一对。两页都摆在这儿，不跟着页上别的石头错开
export const RING = Math.PI / 2;
export const spinOf = g => { const s = g.cut === 'pearl' && shapeOf(g); return s?.tpl === 'circled' ? 'roll' : s?.shape === 'baroque' ? 'sway' : null; };

// ---------------- 底子：一万个点的二十面体细分球（各处一样密，没有极点），邻居表
let ICO = null;
function ico() {
  if (ICO) return ICO;
  const t = (1 + Math.sqrt(5)) / 2, v = [], nrm = p => { const l = Math.hypot(...p); return p.map(x => x / l); };
  for (const p of [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]) v.push(nrm(p));
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < 5; d++) {
    const mid = new Map(), m = (a, b) => { const k = Math.min(a, b) * 1e6 + Math.max(a, b); let i = mid.get(k); if (i === undefined) { i = v.length; v.push(nrm(v[a].map((x, j) => x + v[b][j]))); mid.set(k, i); } return i; };
    f = f.flatMap(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  const nb = v.map(() => new Set());
  for (const [a, b, c] of f) { nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); }
  return ICO = { dirs: v, faces: Uint32Array.from(f.flat()), nb: nb.map(s => Int32Array.from(s)) };
}

// 面积加权的顶点法线
function normals(P, F) {
  const N = new Float64Array(P.length);
  for (let i = 0; i < F.length; i += 3) {
    const a = 3 * F[i], b = 3 * F[i + 1], c = 3 * F[i + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
// 每个点：邻居平均减自己（伞形拉普拉斯）、到邻居的平均距离平方
function umbrella(P, nb, i) {
  const n = nb[i]; let x = 0, y = 0, z = 0, e = 0;
  for (const j of n) { x += P[3 * j]; y += P[3 * j + 1]; z += P[3 * j + 2]; e += (P[3 * j] - P[3 * i]) ** 2 + (P[3 * j + 1] - P[3 * i + 1]) ** 2 + (P[3 * j + 2] - P[3 * i + 2]) ** 2; }
  return [x / n.length - P[3 * i], y / n.length - P[3 * i + 1], z / n.length - P[3 * i + 2], e / n.length];
}

// 包珍珠层：layers 层、总厚 thick；fill 是凹处多长的那份；rate(x, y, z) 给了就是各处长得快慢（带圈用）
function nacre(P, { faces: F, nb }, layers, thick, fill, rate) {
  const h = thick / layers;
  for (let it = 0; it < layers; it++) {
    const N = normals(P, F), Q = new Float64Array(P.length);
    for (let i = 0; i < nb.length; i++) {
      const [lx, ly, lz] = umbrella(P, nb, i), o = 3 * i, nx = N[o], ny = N[o + 1], nz = N[o + 2], ln = lx * nx + ly * ny + lz * nz;
      const out = h * (rate ? rate(P[o], P[o + 1], P[o + 2]) : 1) + fill * Math.max(ln, 0);   // 凹处 ln > 0：周围鼓出去，多长一点
      Q[o] = P[o] + nx * out + 0.5 * (lx - nx * ln);   // 后一项只顺着面挪，把点摊匀，不改形状
      Q[o + 1] = P[o + 1] + ny * out + 0.5 * (ly - ny * ln);
      Q[o + 2] = P[o + 2] + nz * out + 0.5 * (lz - nz * ln);
    }
    P.set(Q);
  }
}

// 种子 → 0..1 的一串数（mulberry32）
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dirOf = R => { const z = 2 * R() - 1, a = 2 * Math.PI * R(), s = Math.sqrt(1 - z * z); return [s * Math.cos(a), s * Math.sin(a), z]; };
// 几个软的大鼓包（负的是凹）：A 高低、w 宽（弧度上下）。角宽不到三成弧度的不给，不出一簇小圆包
const bumps = (R, n, amp, w0 = 0.5) => Array.from({ length: n }, () => ({ d: dirOf(R), A: (R() < 0.3 ? -0.5 : 1) * amp * (0.5 + 0.5 * R()), w: w0 + 0.35 * R() }));
const swell = (u, bs) => Math.max(0.6, 1 + bs.reduce((s, b) => s + b.A * Math.exp(-(1 - (u[0] * b.d[0] + u[1] * b.d[1] + u[2] * b.d[2])) / (b.w * b.w)), 0));   // 几个凹叠在一处也不凹过四成：再深长着长着就折出褶
const ell = (u, a, b, c) => 1 / Math.hypot(u[0] / a, u[1] / b, u[2] / c);   // 椭球在 u 方向上的半径
// 水滴：绕 x 转出来，尖朝 +x；k 收多少
const drop = (u, k = 0.42, L = 1.3) => [L * u[0], u[1] * (1 - k * smooth(-0.2, 1, u[0])), u[2] * (1 - k * smooth(-0.2, 1, u[0]))];

// 各形状的核：u 是方向，给一个点；外加包几层、多厚、凹处多长、各处快慢
function core(sh, R) {
  const { shape, tpl } = sh, f = R;
  if (shape === 'near-round') { const a = [1, 0.975, 0.955]; return { at: u => u.map((x, i) => x * a[i]), layers: 12, thick: 0.1, fill: 0.5 }; }
  if (shape === 'oval') return { at: u => [1.24 * u[0], u[1], 0.97 * u[2]], layers: 12, thick: 0.1, fill: 0.5 };
  if (shape === 'button') return { at: u => [u[0], u[1], u[2] * (u[2] > 0 ? 0.74 : 0.5)], layers: 20, thick: 0.14, fill: 0.5 };   // 一面平些：平的那面朝下
  if (shape === 'drop') return { at: u => drop(u), layers: 24, thick: 0.16, fill: 0.5 };
  if (shape === 'semi-baroque') {   // 看着还对称，细看有一两处鼓、一处歪
    const base = f() < 0.5, bs = bumps(f, 2 + Math.floor(2 * f()), 0.09, 0.6);
    return { at: u => { const s = swell(u, bs), p = base ? drop(u, 0.3, 1.2) : [1.18 * u[0], u[1], 0.96 * u[2]]; return p.map(x => x * s); }, layers: 20, thick: 0.14, fill: 0.5 };
  }
  // ---- 巴洛克
  if (tpl === 'circled') {   // 转轴沿 x；多是椭圆、水滴的底子，二到五道沟，深浅、间距各不一样
    const ax = 1.05 + 0.45 * f(), dropy = f() < 0.45, bs = bumps(f, 2, 0.08, 0.7);
    const n = 2 + Math.floor(4 * f()), grooves = [];
    for (let i = 0; i < n; i++) grooves.push({ s: -0.75 + 1.5 * f(), w: 0.11 + 0.09 * f(), d: 0.22 + 0.28 * f(), tilt: 0.12 * (f() - 0.5) });
    const X0 = ax;
    return { at: u => { const p = dropy ? drop(u, 0.22, ax) : [ax * u[0], u[1], 0.95 * u[2]], s = swell(u, bs); return p.map(x => x * s); },
      layers: 40, thick: 0.34, fill: 0.45,
      rate: (x, y) => Math.max(0.25, 1 - grooves.reduce((s, g) => s + g.d * Math.exp(-((((x + g.tilt * y) / X0 - g.s) / g.w) ** 2)), 0)) };
  }
  if (tpl === 'keshi') {   // 一团扁的组织：轮廓几瓣，顺着一个方向微微卷、略扭（不弯成圆碗：碗心映黑、碗沿一弯亮，像眼窝）
    const a2 = 0.16 + 0.1 * f(), a3 = 0.08 + 0.1 * f(), p2 = 6.3 * f(), p3 = 6.3 * f(), cup = 0.18 + 0.2 * f(), tw = 0.2 * (f() - 0.5), th = 0.3 + 0.1 * f();
    return { at: u => { const ph = Math.atan2(u[1], u[0]), r = 1 + a2 * Math.cos(2 * ph + p2) + a3 * Math.cos(3 * ph + p3), x = r * u[0], y = r * u[1] * 0.85;
      return [x, y, th * u[2] + cup * x * x + tw * x * y]; }, layers: 22, thick: 0.09, fill: 0.6 };
  }
  if (tpl === 'drop-baroque') {   // 水滴底子上几个鼓包，尖往一边偏
    const bs = bumps(f, 2 + Math.floor(3 * f()), 0.22, 0.5), bend = 0.35 * (f() - 0.5);
    return { at: u => { const s = swell(u, bs), p = drop(u, 0.38, 1.25).map(x => x * s); p[1] += bend * Math.max(0, p[0]) ** 2; return p; }, layers: 28, thick: 0.18, fill: 0.5 };
  }
  if (tpl === 'fireball') {   // 圆身子拖一条扁尾，尾巴往一边弯
    const a = 0.5 * (f() - 0.5), d = [Math.cos(a), Math.sin(a), 0], T = 1.4 + 0.6 * f(), w = 0.26 + 0.06 * f(), bend = 0.7 * (f() - 0.5), bs = bumps(f, 2, 0.1, 0.6);
    return { at: u => { const c = u[0] * d[0] + u[1] * d[1], r = (1 + T * Math.exp(-(1 - c) / (w * w))) * swell(u, bs), p = [r * u[0], r * u[1], 0.88 * r * u[2]];
      const t = smooth(0.6, 2.4, p[0]); p[2] *= 1 - 0.6 * t; p[1] += bend * Math.max(0, p[0] - 0.6) ** 2; return p; }, layers: 26, thick: 0.13, fill: 0.5 };
  }
  if (tpl === 'souffle') {   // 鼓鼓的一颗，几道软褶：几列平面波叠起来的零线弯弯曲曲走过去，那儿往里收
    const W = Array.from({ length: 3 }, () => ({ d: dirOf(f), k: 2.4 + 1.2 * f(), p: 6.3 * f(), a: 0.6 + 0.4 * f() })), dep = 0.09 + 0.04 * f();
    return { at: u => { const n = W.reduce((s, q) => s + q.a * Math.sin(q.k * (u[0] * q.d[0] + u[1] * q.d[1] + u[2] * q.d[2]) + q.p), 0), r = ell(u, 1, 0.93, 0.86) * (1 - dep * Math.exp(-((n / 0.4) ** 2))); return u.map(x => x * r); },
      layers: 45, thick: 0.09, fill: 0.45 };
  }
  // 随形：疙疙瘩瘩的一团，四到七个大软包、一两处凹；有的圆墩墩，有的拉长；珍珠层包得薄，疙瘩留得住
  const b = 0.65 + 0.3 * f(), c = 0.6 + 0.25 * f(), bs = bumps(f, 5 + Math.floor(4 * f()), 0.5, 0.28);
  return { at: u => { const r = ell(u, 1, b, c) * swell(u, bs); return u.map(x => x * r); }, layers: 36, thick: 0.1, fill: 0.5 };
}

// 长一颗：返回点（展平）、三角、长宽（降序的三根）、体积，都是最长那边为 2 的单位
export function growPearl(sh) {
  const I = ico(), R = rng(Math.imul(sh.seed, 2654435761) ^ (Object.keys(TPLN).indexOf(sh.tpl) + 1) * 40503 ^ Object.keys(SHAPEN).indexOf(sh.shape) * 9973);
  const c = core(sh, R), P = new Float64Array(3 * I.dirs.length);
  I.dirs.forEach((u, i) => P.set(c.at(u), 3 * i));
  nacre(P, I, c.layers, c.thick, c.fill, c.rate);
  // 摆正：外框居中；最薄的那根轴转到 z（转，不翻：三角朝外不变）
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const ext = hi.map((h, i) => h - lo[i]), mid = hi.map((h, i) => (h + lo[i]) / 2), thin = ext.indexOf(Math.min(...ext)), s = 2 / Math.max(...ext);
  for (let i = 0; i < P.length; i += 3) {
    let x = (P[i] - mid[0]) * s, y = (P[i + 1] - mid[1]) * s, z = (P[i + 2] - mid[2]) * s;
    if (thin === 0) [x, z] = [z, -x]; else if (thin === 1) [y, z] = [-z, y];
    P[i] = x; P[i + 1] = y; P[i + 2] = z;
  }
  let V = 0;
  const F = I.faces;
  for (let i = 0; i < F.length; i += 3) {
    const a = 3 * F[i], b = 3 * F[i + 1], d = 3 * F[i + 2];
    V += P[a] * (P[b + 1] * P[d + 2] - P[b + 2] * P[d + 1]) + P[a + 1] * (P[b + 2] * P[d] - P[b] * P[d + 2]) + P[a + 2] * (P[b] * P[d + 1] - P[b + 1] * P[d]);
  }
  return { P, F, ext: ext.map(e => e * s).sort((a, b) => b - a), V: V / 6 };
}

// 弯得多厉害：平均曲率乘半个长边，跟同样大的球比（0 跟球一样，1 是急弯、平处、凹处）；跟邻居抹两回，不起碎点
function bends(P, I) {
  const N = normals(P, I.faces), b = new Float32Array(I.nb.length);
  for (let i = 0; i < b.length; i++) { const [lx, ly, lz, e] = umbrella(P, I.nb, i), H = -2 * (lx * N[3 * i] + ly * N[3 * i + 1] + lz * N[3 * i + 2]) / e; b[i] = Math.min(1, 0.5 * Math.abs(H - 1)); }
  for (let k = 0; k < 2; k++) { const c = b.slice(); for (let i = 0; i < b.length; i++) { let s = c[i]; for (const j of I.nb[i]) s += c[j]; b[i] = s / (I.nb[i].length + 1); } }
  return b;
}

// 珍珠的网格：r 是最长那边的一半（跟正圆的半径一样大）。正圆给 null（照旧用球）
const CACHE = new Map();
export function pearlGeo(r, g) {
  const sh = shapeOf(g);
  if (!sh) return null;
  const id = `${sh.shape}|${sh.tpl}|${sh.seed}`;
  if (!CACHE.has(id)) { const p = growPearl(sh); CACHE.set(id, { ...p, B: bends(p.P, ico()) }); if (CACHE.size > 24) CACHE.delete(CACHE.keys().next().value); }
  const { P, F, ext, V, B } = CACHE.get(id), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P.map(x => x * r), 3));
  geo.setAttribute('bend', new THREE.Float32BufferAttribute(B, 1));
  geo.setIndex(new THREE.BufferAttribute(F, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.userData.pearl = [ext[0] * r, ext[1] * r, V * r ** 3];   // 长、宽、体积（carat.js 的 measure 照这个算）
  return geo;
}

// ---------------- 珠母：贝壳内层（gems.json 里写 pearly 的）。霰石片一层层叠着，跟珍珠层是同一样东西，只是铺成平平一大片。
// 片间光程在石头上慢慢变（scale 一团多大、streak 顺着纹拉长几倍），反回来的光就一大片粉、一大片绿地渐变；视线斜一点，凑齐的波长变短，颜色跟着游走。
//   silk 是生长线：极细的、顺着纹的起伏，把光拉出丝绢似的细条。seam 是鲍贝层间夹的深色壳角蛋白线：线跟着纹走、只起伏不回头，不绕成圈。
// 要 noise()、fbm()、irradiance()、blurEnv()、toWorld()（cabochon.js 里有）。
export const PEARLY_GLSL = /* glsl */`
uniform vec4 pL;   // 光程范围（微米）、伴色多显、反光糊几度（弧度）
uniform vec4 pS;   // 一团多大（厘米）、拉长几倍、生长线多重、深色线多重
uniform vec3 pR;   // 纹的方向（cos、sin）、环境图取哪一级
uniform vec3 pB;   // 底色
uniform float pG;   // 这层彩多亮：黑蝶贝的珠母层薄而暗，写小于 1
float pBragg(float l, float L, float c) { return 0.5 + 0.5 * cos(12.566371 * L * c / l); }
vec3 pTone(float L, float c) {   // 红绿蓝各取两根波长平均
  return vec3(pBragg(0.605, L, c) + pBragg(0.655, L, c), pBragg(0.52, L, c) + pBragg(0.56, L, c), pBragg(0.44, L, c) + pBragg(0.475, L, c)) / 2.0;
}
vec3 pearly(vec3 p, vec3 N, vec3 I, float px) {
  vec3 q = vec3(pR.x * p.x + pR.y * p.y, pR.x * p.y - pR.y * p.x, p.z), x = q / pS.x * vec3(1.0 / pS.y, 1.0, 1.0) + seed * vec3(0.731, 0.377, 0.533);
  float w = fbm(x), w2 = noise(x * 1.7 + 31.0);
  // 生长线：跟着大的起伏一起弯，比像素细就淡掉
  float ph = (q.y + 0.35 * pS.x * (w - 0.5) * 2.0) / 0.011;
  float fine = (noise(vec3(q.x * 7.0, ph, 3.0)) - 0.5 + 0.6 * (noise(vec3(q.x * 11.0, ph * 2.3, 9.0)) - 0.5)) * (1.0 - smoothstep(0.2, 0.9, px / 0.011)) * pS.z;
  vec3 T = vec3(-pR.y, pR.x, 0.0);
  vec3 n = normalize(N + T * (0.5 * fine + 0.35 * (w2 - 0.5)));
  float c = clamp(-dot(I, N), 1e-3, 1.0), s = sqrt(1.0 - c * c) / 1.62, ci = sqrt(1.0 - s * s);
  float F = 0.045 + 0.955 * pow(1.0 - c, 5.0), L, dark = 0.0;
#ifdef SEAM
  float g = q.y / pS.x + 1.3 * (noise(x * 0.6 + 5.0) - 0.5) + 0.25 * (w - 0.5);   // 一层层铺过去的坐标：q.y 那项压着起伏，线不回头
  L = mix(pL.x, pL.y, smoothstep(0.15, 0.85, 0.7 * noise(vec3(x.x * 0.35, g * 2.1, 11.0)) + 0.3 * w)) + 0.03 * fine;   // 颜色只跟着层走，顺着层几乎不变：不收口成一圈套一圈
  float r = floor(g * 2.6), lw = 0.05 + 0.1 * noise(vec3(q.x * 5.0, r * 3.7, 2.0)), d1 = abs(fract(g * 2.6) - 0.5);
  dark = pS.w * (1.0 - smoothstep(lw * 0.4, lw + 0.06, d1)) * smoothstep(0.2, 0.5, noise(vec3(q.x * 4.0, r * 1.9, 5.0)));
#else
  L = mix(pL.x, pL.y, smoothstep(0.22, 0.78, w)) + 0.04 * fine;
#endif
  vec3 R = reflect(I, n), hue = mix(vec3(1.0), 2.0 * pTone(L, ci), pL.z);
  // 层里反回来的光：一份是糊开的反光，一份摊得很开（片子铺得不平），所以整面都看得见颜色，不是只有灯底下那块
  vec3 lay = 0.45 * blurEnv(env, toWorld(R), pL.w, pR.z) + 0.75 * irradiance(normalize(n + 0.6 * R)) / 3.1415927;
  vec3 col = (0.42 * pG * hue * lay * (0.8 + 0.9 * fine) + 0.6 * pB * irradiance(n) / 3.1415927) * (1.0 - 0.85 * dark);
  return F * textureLod(env, toWorld(reflect(I, N)), 0.0).rgb + (1.0 - F) * col;
}`;
export const pearlyOf = q => ({ pL: { value: new THREE.Vector4(...q.lam, q.orient, (q.blur ?? 14) * Math.PI / 180) }, pS: { value: new THREE.Vector4(q.scale, q.streak ?? 2, q.silk ?? 0.5, q.seam ?? 0) },
  pR: { value: new THREE.Vector3(Math.cos((q.turn ?? 0) * Math.PI / 180), Math.sin((q.turn ?? 0) * Math.PI / 180), 0) }, pG: { value: q.gain ?? 1 } });

// 火焰纹（gems.json 里珍珠写 flame 的：孔克珠、美乐珠）。这类珠不是一层层的珍珠层，是一束束交错叠着的霰石细柱（交错纹片结构）：
//   相邻两束的柱子一左一右斜着，光从一边来，一束亮、隔壁一束暗，转过去就反过来。束是细长的、两头尖，大致顺一个方向，看着像一簇簇火苗。
// s 是这一点在哪边的束里（-1 到 1），法线照它左右歪，亮暗自己跟着灯走；pale 是束里本来就白一点的那几分。
export const FLAME_GLSL = /* glsl */`
uniform vec4 flm;   // 多显、绕一圈的疏密、纹的方向（cos、sin）
float flame(vec3 p) {
  vec3 q = vec3(flm.z * p.x + flm.w * p.y, flm.z * p.y - flm.w * p.x, p.z);
  q.yz += 0.16 * (vec2(noise(q * vec3(1.6, 2.2, 2.2) + 7.0), noise(q * vec3(1.6, 2.2, 2.2) + 19.0)) - 0.5);   // 顺着走，微微弯
  float rr = max(length(q.yz), 1e-3);
  vec2 u = q.yz / rr * flm.y;   // 绕着这根轴一圈分成多少束：束跟经线一样往两头收细，两头淡掉，不在头上切出一堆圆点
  float a = noise(vec3(q.x * 3.2, u)), b = noise(vec3(q.x * 5.0 + 13.0, u * 2.3));
  return clamp((0.62 * a + 0.38 * b - 0.5) / 0.2, -1.0, 1.0) * smoothstep(0.12, 0.5, rr) * (1.0 - smoothstep(0.5, 1.6, 2.0 * flm.y * length(fwidth(p)) / rr));
}`;
