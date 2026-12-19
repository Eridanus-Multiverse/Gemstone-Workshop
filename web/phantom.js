// 幽灵水晶的影子，刻面（gems.js）和蛋面（cabochon.js）共用：phantoms 按种子摆各层，PHANTOM_GLSL 是光在石头里穿过各层的那段。
// 幽灵水晶的影子（PHANTOM）：水晶长到一半停过，表面落了一层细粉（多是绿泥石），后来接着长，把那层粉封在里面。
// 影子就是早先那颗小一号晶体的表面：六方的尖顶加一截六棱柱，停过几次就套几层。每层是凸的，一条线最多进一次出一次；
// 层层套着，先后次序是定的：外层进、里层进……里层出、外层出。每穿过一层粉，挡掉一份后面的光，加上这层粉被照亮的颜色。
// 着色器里要先有 hash13、modelMatrix、ior 和灯单（lt、lc、nLt）。
import * as THREE from 'three';
import { rand } from './gems.js';

const DEG = Math.PI / 180;

export const PHANTOM_GLSL = /* glsl */`
uniform vec3 phN[13];    // 一层十三个面朝外的法线：六个尖顶斜面、六个柱面、一个底；各层一样
uniform float phD[52];   // 每层每个面离原点多远（厘米）：第 k 层是 13k 起的十三个，外层在前
uniform float phT[4];    // 各层的尖顶在晶轴上的位置（厘米）
uniform float phW[4];    // 各层的粉各自多浓
uniform vec3 phA;        // 晶轴，朝尖顶
uniform vec3 phU;        // 长的时候哪边朝上：朝上的面落的粉多
uniform vec3 phO;        // 斑驳错开多少，一颗一个样
uniform vec4 phP;        // 粉多浓、开了几层（带小数的那层淡着）、斑块多大（厘米）、粉从尖顶往后淡下去的长短（厘米）
uniform vec3 phC0, phC1; // 薄处的灰绿、厚处的苔绿
uniform vec2 phG;        // 灯单里的灯照着多亮、石头里四下乱跑的光照着多亮
float vnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + 1.0), f.x), f.y), f.z);
}
// 第 k 层：从 o 往 d 这条线在哪进（a）、在哪出（b），进出各是哪个面；没穿到返回 false
bool hull(vec3 o, vec3 d, int k, out float a, out float b, out int fi, out int fo) {
  a = -1e4; b = 1e4; fi = 0; fo = 0;
  for (int i = 0; i < 13; i++) {
    vec3 n = phN[i];
    float den = dot(n, d), num = phD[k * 13 + i] - dot(n, o);
    if (abs(den) < 1e-6) { if (num < 0.0) return false; continue; }
    float t = num / den;
    if (den < 0.0) { if (t > a) { a = t; fi = i; } }
    else if (t < b) { b = t; fo = i; }
  }
  return a < b;
}
// 粉是哑的漫反射：灯从顶上折进来照着（顶当平的算，跟针一个近似），薄薄一层透光，两面都算；再加石头里四下乱跑的光（amb）
vec3 dustLight(vec3 nf, vec3 amb) {
  vec3 L = vec3(0.0);
  mat3 toObj = transpose(mat3(modelMatrix));
  for (int i = 0; i < 18; i++) {
    if (i >= nLt) break;
    vec3 lo = normalize(toObj * lt[i].xyz);
    if (lo.z <= 0.0) continue;
    vec3 u = -refract(-lo, vec3(0.0, 0.0, 1.0), 1.0 / ior);
    L += lc[i] * abs(dot(nf, u));
  }
  return phG.x * L / 3.1415927 + phG.y * amb;
}
// 光在 p 穿过第 k 层的一个面（朝外法线 nf）：浓淡按面分（当时朝上的浓），乘一层慢慢变的斑驳，离尖顶远了淡下去；
// 斜着穿过一层薄粉走得长，侧着看一层就是一道线。粉一面散光，一面像滤片：透过去的光偏绿。
void film(vec3 p, int f, vec3 d, int k, float px, vec3 lit, inout vec3 acc, inout vec3 thr) {
  vec3 nf = phN[f];
  float on = clamp(phP.y - float(k), 0.0, 1.0);
  if (on <= 0.0) return;
  vec3 q = p / phP.z + phO + 13.7 * float(k);
  float m = smoothstep(0.25, 0.8, 0.62 * vnoise(q) + 0.38 * vnoise(2.3 * q + 5.2));   // 一块浓一块淡
  float g = mix(1.0, 0.6 + 0.8 * vnoise(9.0 * q), clamp(phP.z / 9.0 / px - 1.0, 0.0, 1.0));   // 粉是一粒粒的，细过像素就不画
  float up = smoothstep(-0.35, 0.85, dot(nf, phU));
  float back = max(phT[k] - dot(p, phA), 0.0);
  float fade = phP.x * phW[k] * on * exp(-back / phP.w);
  // 离这个面的棱多远：别的面里最近的那个，按两面的夹角换成面上的距离；棱上积着一道粉，是一道清楚的细线
  float e = 1e4;
  for (int j = 0; j < 13; j++) {
    if (j == f) continue;
    float sn = length(cross(nf, phN[j]));
    if (sn > 0.05) e = min(e, (phD[k * 13 + j] - dot(phN[j], p)) / sn);
  }
  float ridge = 1.0 - smoothstep(0.0, max(1.2 * px, 0.03 * phP.z), e);
#ifdef PIECE
  // 瓣上截到的一小段：粉跟着斑驳一块有一块没有，棱上不另积一道线，侧着看那道线也压短（斜穿最多按五倍算）。
  // 瓣小，一道连着的利线截到尖顶就是一个对勾；断开、淡下去，剩一点绿雾
  float tau = PIECE * fade * mix(0.05, 1.0, up) * m * m * g, a = 1.0 - exp(-tau / max(abs(dot(d, nf)), 0.2));
#else
  float tau = fade * (mix(0.05, 1.0, up) * mix(0.05, 1.0, m * m) * g + 0.28 * ridge);
  float a = 1.0 - exp(-tau / max(abs(dot(d, nf)), 0.06));
#endif
  vec3 c = mix(phC0, phC1, m);
  acc += thr * a * c * lit;
  thr *= 1.0 - a + a * 0.7 * c / max(c.r, max(c.g, c.b));   // 透过粉的光吃掉红和蓝，剩下灰绿
}
// 一段直路（从 o 往 d 走 T）上穿过的各层，按先后算；sig 是体色每走一单位吃掉多少，amb 是石头里四下乱跑的光
void phantom(vec3 o, vec3 d, float T, float px, vec3 sig, vec3 amb, inout vec3 acc, inout vec3 thr) {
  float tOut[4]; int fOut[4]; int m = 0;
  for (int k = 0; k < 4; k++) {   // 外层先进
    if (float(k) >= phP.y) break;
    float a, e; int fi, fo;
    if (!hull(o, d, k, a, e, fi, fo)) break;   // 套着的：这层没穿到，里面的也穿不到
    tOut[k] = e; fOut[k] = fo; m = k + 1;
    if (a > 0.0 && a < T) film(o + d * a, fi, d, k, px, dustLight(phN[fi], amb) * exp(-sig * a), acc, thr);
  }
  for (int k = 3; k >= 0; k--) {   // 里层先出
    if (k >= m) continue;
    if (tOut[k] > 0.0 && tOut[k] < T) film(o + d * tOut[k], fOut[k], d, k, px, dustLight(phN[fOut[k]], amb) * exp(-sig * tOut[k]), acc, thr);
  }
}
`;

// 幽灵水晶的影子：晶轴顺着石头的长边（x）放平，尖顶朝一头，从上面看下去正是影子的侧面。
// 一层十三个面：六个尖顶斜面（石英的菱面跟晶轴夹 38.2°，所以法线跟晶轴差 51.8°，尖顶张开七十六度上下，是个尖山）、六个柱面、一个底（在石头外面）。
// 有一对柱面差不多竖着，侧着看就是山形的那道轮廓；转开一点，不正对。往里一层层缩：尖顶退得多、柱面退得少
// （石英的柱面长得最慢，晶体才是长条）。层距、每个面退多少（菱面有大有小，尖顶常是一小段棱）、哪边朝上、斑驳都从种子来。
export const PHANTOMS = 4;
// piece：瓣石不是整颗切成的，是从一大颗幽灵水晶里不同的地方各切一小块。晶体按瓣的 piece 倍大摆，瓣落在晶体里随种子挑的一处，
// 截到的是哪几层的哪一段（一角尖顶、几道斜着的柱面线、两层之间什么都没有）各瓣不一样；斑驳的大小还跟着瓣走
export function phantoms(q, box, seed, piece = 1) {
  const next = rand(seed), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5), cell = q.cell * h.x;
  if (piece > 1) { c.x += (2 * next() - 1) * (piece - 1) * h.x; c.y += (2 * next() - 1) * (piece - 1) * h.y; h.multiplyScalar(piece); }
  const s = (next() < 0.5 ? 1 : -1) * (q.flip ? -1 : 1), al = 51.8 * DEG, ps0 = (next() - 0.5) * 24 * DEG;
  const P = new THREE.Vector3(c.x + s * q.tip * h.x, c.y + (next() - 0.5) * 0.2 * h.y, c.z), A = new THREE.Vector3(s, 0, 0);
  const N = [];
  for (let i = 0; i < 6; i++) { const a = ps0 + i * Math.PI / 3; N.push(new THREE.Vector3(s * Math.cos(al), Math.sin(al) * Math.cos(a), Math.sin(al) * Math.sin(a))); }
  for (let i = 0; i < 6; i++) { const a = ps0 + i * Math.PI / 3; N.push(new THREE.Vector3(0, Math.cos(a), Math.sin(a))); }
  N.push(A.clone().negate());
  const D = N.map((n, i) => i < 6 ? n.dot(P) : i < 12 ? q.r * h.y + n.dot(P) : -s * (c.x - s * 2 * h.x));
  const w = Array.from({ length: PHANTOMS - 1 }, () => 0.35 + next()), sw = w.reduce((x, y) => x + y);
  const step = w.map(x => x / sw * q.span * h.x * Math.cos(al));   // 尖顶一共退 span 个半长，层距不均
  const phD = [...D], phT = [A.dot(P)];
  for (let k = 1; k < PHANTOMS; k++) {
    let back = 0;
    for (let i = 0; i < 12; i++) {
      const g = i < 6 ? step[k - 1] * (0.7 + 0.6 * next()) : step[k - 1] * q.side * (0.5 + next());
      D[i] -= g;
      if (i < 6) back += g / Math.cos(al) / 6;
    }
    phD.push(...D);
    phT.push(phT[k - 1] - back);
  }
  const b = (6 + 22 * next()) * DEG;   // 晶体是尖朝上长的，粉落在尖顶那几个斜面上，柱面是竖的、几乎不沾；晶体常长歪一点，所以一边浓些
  const u = 2 * Math.PI * next();
  const phW = Array.from({ length: PHANTOMS }, () => 0.55 + 0.7 * next()), phO = new THREE.Vector3(100 * next(), 100 * next(), 100 * next());
  const U = new THREE.Vector3(s * Math.cos(b), Math.sin(b) * Math.cos(u), Math.sin(b) * Math.sin(u));
  if (q.yaw) {   // 晶轴绕尖顶再歪一点：水平里最多 ±yaw 度，上下四分之一；面都跟着转，离原点的远近按尖顶挪
    const R = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (next() - 0.5) * 0.5 * q.yaw * DEG, (2 * next() - 1) * q.yaw * DEG));
    const M = N.map(n => n.clone().applyQuaternion(R)), A2 = A.clone().applyQuaternion(R);
    phD.forEach((x, i) => { phD[i] = x + M[i % 13].clone().sub(N[i % 13]).dot(P); });
    phT.forEach((x, k) => { phT[k] = x + A2.clone().sub(A).dot(P); });
    M.forEach((n, i) => N[i].copy(n));
    A.copy(A2);
    U.applyQuaternion(R);
  }
  return { phN: { value: N }, phD: { value: phD }, phT: { value: phT }, phW: { value: phW }, phA: { value: A }, phU: { value: U },
    phO: { value: phO }, phP: { value: new THREE.Vector4(0, 0, cell, q.fade * h.x) } };
}

// 开几层（带小数的那层淡着）、越多越浓：册子里的线一拉就改，不用重做石头
export function phantomOn(u, q) {
  u.phP.value.x = q.dust * (0.5 + 0.5 * q.n / q.max);
  u.phP.value.y = Math.min(PHANTOMS, q.n);
}
