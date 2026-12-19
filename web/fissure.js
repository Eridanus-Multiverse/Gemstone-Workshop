// 裂隙（FISS）：刻面石里几片不规则的薄面，夹在两块同种料中间的一层；层里是空气（开着）、油（注油）或玻璃（充填）。
// fissures 按种子摆好一整套（最多 FISS 片），量（0–1）只改开几片、多大，册子里的线一拉就改，不用重做石头。
// FISS_GLSL 是光在石头里打到这些层的那段：三色各按自己的折射率算反射，透过去的照旧往前走，反回来的估一把棚里的光。
// 着色器里要先有 env、toWorld、fresnel、unit、hazeL。蛋面（cabochon.js）定义 FISS_LIGHT、自己给 fissLight：反回来的光从圆顶折出去，不从台面。
// fissMouth 是裂伸到表面的那道口子，蛋面用。蛋面还定义 FISS_WAVE、给 fissWave：裂面起伏，法线歪几度，和 fissGap：开着的裂缝宽各处不一，按薄层算反射（刻面不定义，照平面、厚层算）
import * as THREE from 'three';
import { rand, RGBX } from './gems.js';

export const FISS = 7;
const DEG = Math.PI / 180;

// 量：库里写的 fiss，处理要求的下限（铅玻璃充填的红宝石都是裂得多的料）取大的
export const fissOf = g => Math.max(g.fiss ?? 0, g.fissMin ?? 0);
// 注油的程度照化验单的三档（minor / moderate / significant）按量分
export const oilTreat = g => `注油 ${fissOf(g) < 0.34 ? '轻' : fissOf(g) < 0.67 ? '中' : '重'}`;
// 有 rim 的层是注油（外沿一圈油进不去）：处理那行字跟着量走
export const withOil = g => g.fill?.rim ? { ...g, treat: oilTreat(g) } : g;

// 层里三色的折射率：跟石头同一把柯西式、同三束（gems.js 的 RGBX，n + disp·x）。只给了 n_d 和阿贝数的，
// 照 Cauchy 式 n = A + B/λ²：n_F − n_C = (n_d − 1)/V，B 线到 G 线的差是它的 1.710 倍（钻石 0.044 对 1.417/55 正是这个比）。
// n_d（587.6 nm）当钠黄光 589.3 nm 用，差 0.005 倍 disp
export function fillIors(fill) {
  if (!fill) return [1, 1, 1];
  const d = fill.abbe ? 1.710 * (fill.n - 1) / fill.abbe : 0;
  return RGBX.map(x => fill.n + d * x);
}

// 一整套裂隙：每片一块平面，外形是长圆（长宽比 1.5–3），边上几条谐波加两条细碎的；朝向乱，但跟台面至少差 20°
// （平躺着的一片从台面看下去是一块圆斑），中心离中轴至少腰半径的 15%（台面正中一块亮斑像瞳孔），片和片的中心隔开一点（挤成一簇像从一点放射出去）。
// 大小从大到小排，量小的时候只开前几片、整体缩小。一片五格：中心和半长轴、法线和半短轴、长轴方向、两组谐波（幅、相）。
export function fissures(box, seed) {
  const next = rand(seed ^ 0x5f15), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const R = Math.sqrt(h.x * h.y);   // 腰半径（椭圆、长的取几何平均）
  const list = [];
  for (let i = 0; i < FISS; i++) {
    let p;
    for (let k = 0; k < 60; k++) {
      p = new THREE.Vector3((2 * next() - 1) * 0.62 * h.x, (2 * next() - 1) * 0.62 * h.y, (next() - 0.6) * 0.8 * h.z).add(c);
      const ax = Math.hypot((p.x - c.x) / h.x, (p.y - c.y) / h.y), far = list.every(f => f.p.distanceTo(p) > 0.35 * R);
      if (ax > 0.15 && (far || k > 40)) break;
    }
    const z = (2 * next() - 1) * Math.cos(20 * DEG), a = 2 * Math.PI * next(), s = Math.sqrt(1 - z * z);
    const n = new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z);
    const B = new THREE.Vector3(0, 0, 1).cross(n).normalize(), C = n.clone().cross(B), b = 2 * Math.PI * next();
    const u = B.multiplyScalar(Math.cos(b)).addScaledVector(C, Math.sin(b));
    const size = 0.5 * R * (i ? 0.4 + 0.5 * next() : 1), asp = 1.5 + 1.5 * next();
    const H = [0.06 + 0.08 * next(), 2 * Math.PI * next(), 0.05 + 0.07 * next(), 2 * Math.PI * next(),
      0.03 + 0.05 * next(), 2 * Math.PI * next(), 0.025 + 0.02 * next(), 2 * Math.PI * next()];
    list.push({ p, rows: [[...p.toArray(), size], [...n.toArray(), size / asp], [...u.toArray(), 0], H.slice(0, 4), H.slice(4)] });
  }
  list.sort((x, y) => y.rows[0][3] - x.rows[0][3]);
  const data = new Float32Array(FISS * 5 * 4);
  list.forEach((f, i) => f.rows.forEach((r, j) => data.set(r, 4 * (j * FISS + i))));
  const tex = new THREE.DataTexture(data, FISS, 5, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return { fT: { value: tex }, fP: { value: new THREE.Vector3() }, fN: { value: new THREE.Vector3(1, 1, 1) } };
}

// 量 q：开几片（1.5 + 5.5q，带小数的那片按比例小一圈，拉线时一片片长出来）、整体多大（q = 1 时最大那片的长轴是腰径一半）；外沿平均空着几成；层里的折射率。
// 大小按 q² 走：化验单的轻、中、重分的是裂隙多大多显眼，轻度注油的肉眼看不出、十倍放大镜下才见，裂得小；
// 按直线走时轻那档（0.3）最大一片的长轴还有腰径三成，油对祖母绿的临界角只有 74.6°，掠着看过去照样全反射成一块淡白
export function fissOn(u, g) {
  const q = fissOf(g);
  u.fP.value.set(q > 0 ? 1.5 + 5.5 * q : 0, 0.2 + 0.8 * q * q, g.fill?.rim ?? 0);
  u.fN.value.set(...fillIors(g.fill));
}

export const FISS_GLSL = /* glsl */`
uniform highp sampler2D fT;   // 一片五格，见 fissures
uniform vec3 fP;              // 开几片（带小数）、大小倍数、外沿空着几成（注油）
uniform vec3 fN;              // 层里三色的折射率（开着是 1）
// 边：长圆上几条谐波、两条细碎的；ph 是在长圆里的极角
float fissEdge(vec4 H1, vec4 H2, float ph) {
  return 1.0 + H1.x * cos(2.0 * ph + H1.y) + H1.z * cos(3.0 * ph + H1.w) + H2.x * cos(5.0 * ph + H2.y) + H2.z * (cos(11.0 * ph + H2.w) + 0.6 * cos(17.0 * ph + 1.7 * H2.w));
}
// 从石头打到这层，一面反几成（Fresnel，不分偏振取平均；层里折射率小、过了临界角就全反射），两面、厚过波长不算干涉：R2 = 2R/(1+R)
vec3 fissR(float ci, vec3 n, vec3 nf) {
  vec3 R;
  float si = sqrt(max(0.0, 1.0 - ci * ci));
  for (int k = 0; k < 3; k++) {
    float st = n[k] / nf[k] * si;
    float r = st >= 1.0 ? 1.0 : fresnel(ci, sqrt(1.0 - st * st), n[k], nf[k]);
    R[k] = 2.0 * r / (1.0 + r);
  }
  return R;
}
// 反回来的那一路不再追，照针的办法估：往上的从台面折出去，取那边棚里的光；往下的进亭部，切得好的亭部把它全反射上来，当成照镜子翻上去；
// 到台面又全反射的，取石头里那个方向糊开的棚。裂隙面不是光学平面，取糊一点的那一级。
// 再加上石头里四下乱跑的光（hazeL，针也映着它）：刻面石里头是亮的，镜子朝哪边都映得到，不会照出一块黑
#ifndef FISS_LIGHT
vec3 fissLight(vec3 x, vec3 r, float n) {
  r.z = abs(r.z);
  vec3 t = refract(r, vec3(0.0, 0.0, -1.0), n);
  return (dot(t, t) > 0.0 ? textureLod(env, toWorld(t), 3.0).rgb : textureLod(env, toWorld(r), 3.0).rgb) + hazeL;
}
#endif
// 沿 o → o + d·T 走，打到哪几片按远近一片片算：反回来的加进 acc，透过去的乘 1 − R2 接着走（两边同种料，方向不变）
void fissure(vec3 o, vec3 d, float T, float px, vec3 n, vec3 s0, inout vec3 acc, inout vec3 thr) {
  float ts[${FISS}]; vec3 Rs[${FISS}]; vec3 Ns[${FISS}];
  int m = 0;
  for (int i = 0; i < ${FISS}; i++) {
    float on = clamp(fP.x - float(i), 0.0, 1.0);
    if (on <= 0.0) break;
    vec4 C = texelFetch(fT, ivec2(i, 0), 0), Nn = texelFetch(fT, ivec2(i, 1), 0);
    float den = dot(d, Nn.xyz);
    if (abs(den) < 1e-4) continue;
    float t = dot(C.xyz - o, Nn.xyz) / den;
    if (t <= 1e-5 || t >= T) continue;
    vec3 U = texelFetch(fT, ivec2(i, 2), 0).xyz, V = cross(Nn.xyz, U), q = o + d * t - C.xyz;
    vec2 xy = vec2(dot(q, U), dot(q, V));
    float sc = fP.y * (0.6 + 0.4 * on);
    vec2 p = xy / (vec2(C.w, Nn.w) * sc);
    float rho = length(p);
    if (rho > 1.6) continue;
    vec4 H1 = texelFetch(fT, ivec2(i, 3), 0);
    float ph = atan(p.y, p.x), e = fissEdge(H1, texelFetch(fT, ivec2(i, 4), 0), ph);
    float k = length(xy) / max(rho, 1e-4), pw = px / max(abs(den), 0.2);   // 极角这条线上 ρ 每走 1 是多少厘米；一个像素斜着落在这片上多宽
    float c = clamp(k * (e - rho) / pw + 0.5, 0.0, 1.0);
    if (c <= 0.0) continue;
    // 注油：油从通到表面的地方渗进去，进得深浅不匀，外沿空着的那条宽窄不一：最宽 fP.z，有的地方油一直进到边上。
    // 空着的是空气，祖母绿对空气过了 39.6° 就全反射，这条边是整片裂隙里最白的；宽了、宽窄起伏大了，顺着长圆的谐波边就打成一圈圈白卷，读成贴着的白毛，不是石头里的一道裂
    // 空着的边断成几段弧，不连成一整圈（整圈的白线在阶梯切里映成一对一对的小圈）
    float rw = fP.z * clamp(1.5 * (0.7 * sin(2.0 * ph + 1.7 * H1.y) + 0.5 * sin(3.0 * ph + 1.3 * H1.w)), 0.0, 1.0);
    float oc = rw > 0.0 ? c * clamp(k * (rho - (1.0 - rw) * e) / pw + 0.5, 0.0, 1.0) : 0.0;
#ifdef FISS_WAVE
    vec3 Nw = fissWave(Nn.xyz, U, V, p, H1);
    float cw = abs(dot(d, Nw));
    ts[m] = t; Ns[m] = Nw;
    Rs[m] = fN.y < 1.001 ? c * fissGap(cw, n, p, rho / e, H1, float(i)) : oc * fissR(cw, n, vec3(1.0)) + (c - oc) * fissR(cw, n, fN);   // 开着的：缝宽各处不一，见 fissGap
#else
    ts[m] = t; Ns[m] = Nn.xyz;
    Rs[m] = oc * fissR(abs(den), n, vec3(1.0)) + (c - oc) * fissR(abs(den), n, fN);
#endif
    m++;
  }
  for (int j = 0; j < ${FISS}; j++) {
    if (j >= m) break;
    int b = 0; float tb = 1e9;
    for (int i = 0; i < ${FISS}; i++) if (i < m && ts[i] < tb) { tb = ts[i]; b = i; }
    ts[b] = 1e9;
    acc += thr * Rs[b] * exp(-s0 * tb * unit) * fissLight(o + d * tb, reflect(d, Ns[b]), n[1]);
    thr *= 1.0 - Rs[b];
  }
}
// 表面上 x 这一点落在裂口上几成（N 是那儿的外法线）：裂隙面切过表面是一道线，x 离它多远按两面的夹角放宽；
// 口子算 16 微米宽（裂口两边抛光时崩掉的一点，十倍放大镜下看得见的那道），比像素细的按占几成算，只算长圆外沿以内的那段
float fissMouth(vec3 x, vec3 N, float px) {
  float m = 0.0;
  for (int i = 0; i < ${FISS}; i++) {
    float on = clamp(fP.x - float(i), 0.0, 1.0);
    if (on <= 0.0) break;
    vec4 C = texelFetch(fT, ivec2(i, 0), 0), Nn = texelFetch(fT, ivec2(i, 1), 0);
    vec3 U = texelFetch(fT, ivec2(i, 2), 0).xyz, V = cross(Nn.xyz, U), q = x - C.xyz;
    float dist = abs(dot(q, Nn.xyz)) / max(length(cross(Nn.xyz, N)), 0.2), hw = 0.0008, rw = max(hw, px);
    float c = min(1.0, hw / px) * (1.0 - smoothstep(max(rw - px, 0.0), rw + px, dist));
    if (c <= 0.0) continue;
    vec2 xy = vec2(dot(q, U), dot(q, V)), p = xy / (vec2(C.w, Nn.w) * fP.y * (0.6 + 0.4 * on));
    float rho = length(p), k = length(xy) / max(rho, 1e-4);
    m = max(m, c * clamp(k * (fissEdge(texelFetch(fT, ivec2(i, 3), 0), texelFetch(fT, ivec2(i, 4), 0), atan(p.y, p.x)) - rho) / px + 0.5, 0.0, 1.0));
  }
  return m;
}
`;
