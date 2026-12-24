// 发晶里的金红石针，刻面（gems.js）和蛋面（cabochon.js）共用：needles 按数据和种子摆一张针的清单，NEEDLE_GLSL 是一条光线擦过哪根针。
// 针怎么亮两边各算各的：光从哪儿进石头不一样（刻面从台面，蛋面从弧面），针四周看见的东西也不一样。
// 着色器里要先 #define RUTILE（最多几根，即 NEEDLES）。
import * as THREE from 'three';
import { rand } from './gems.js';

export const NEEDLE_GLSL = /* glsl */`uniform highp sampler2D rN;   // 针的清单：一根两格，第 0 行起点和半径、第 1 行方向和长短（厘米）
uniform int nR;               // 用前几根
uniform vec3 rCol;            // 金红石的金
uniform vec2 rGain;           // 反灯的光多亮、里头漫开的光多亮
// 沿 o → o + d·T 看擦过哪几根针，取最近那根：返回走了多远（厘米），没擦到是 −1。
// 比像素还细的针按占这个像素几成算（w），一根针在横截面上积起来总是它的直径，不闪成点。
// A 是那根针的方向；h 是擦在针身上哪儿（−1 到 1，从一边到另一边）、针有几个像素粗（x）、一个像素占针宽几成（y）。
float needle(vec3 o, vec3 d, float T, float px, out float w, out vec3 A, out vec3 h) {
  float best = 1e4;
  w = 0.0; A = vec3(0.0, 0.0, 1.0); h = vec3(0.0);
  for (int i = 0; i < RUTILE; i++) {
    if (i >= nR) break;
    vec4 P = texelFetch(rN, ivec2(i, 0), 0), Q = texelFetch(rN, ivec2(i, 1), 0);
    vec3 w0 = o - P.xyz;
    float b = dot(d, Q.xyz), e = dot(Q.xyz, w0), f = dot(d, w0), den = 1.0 - b * b;
    if (den < 1e-4) continue;   // 顺着针看过去只是一个点
    float t = (b * e - f) / den, s = (e - b * f) / den;
    if (t <= 0.0 || t >= min(T, best) || s < 0.0 || s > Q.w) continue;
    vec3 q = w0 + d * t - Q.xyz * s;
    float dist = length(q), rw = max(P.w, px);
    float c = min(1.0, P.w / px) * (1.0 - smoothstep(max(rw - px, 0.0), rw + px, dist));
    if (c > 0.0) {
      best = t; w = c; A = Q.xyz;
      h = vec3(clamp(dot(q, normalize(cross(d, A))) / P.w, -1.0, 1.0), P.w / px, px / P.w);
    }
  }
  return best < 1e4 ? best : -1.0;
}`;

// 发晶的针：按数据和种子摆一张清单，装进一张浮点贴图（一根两格）。几个随机的主方向，每个方向一小束略歪的针，
// 束里的针挤在一块地方；再掺几成独立的。粗细、长短都有大有小，细的多、长的多。清单打乱了排，拉多拉少都是各束都有。
// to：清单照 box 摆好，再按比例把各根的中点搬进 to 这个外框，方向、长短、粗细不变。发晶切蛋面时 box 是它刻面那颗的外框：
//   束里的针出了石头要重挑，外框一变，随机数就错开，后面各束的方向全变了；照刻面那颗摆，切刻面、切蛋面针的走向才一样
export const NEEDLES = 64;
export function needles(q, box, seed, to) {
  const next = rand(seed), gauss = () => (next() + next() + next() - 1.5) * 2;
  const c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const inside = p => ((p.x - c.x) / h.x) ** 2 + ((p.y - c.y) / h.y) ** 2 + ((p.z - c.z) / Math.max(h.z, 1e-4)) ** 2 < 0.8;
  const somewhere = () => { for (;;) { const p = new THREE.Vector3(2 * next() - 1, 2 * next() - 1, 2 * next() - 1).multiply(h).add(c); if (inside(p)) return p; } };
  const anyDir = () => { const z = 2 * next() - 1, a = 2 * Math.PI * next(), s = Math.sqrt(1 - z * z); return new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z); };
  const side = A => { const B = new THREE.Vector3(0, 0, 1).cross(A); if (B.lengthSq() < 1e-6) B.set(1, 0, 0); B.normalize(); return [B, A.clone().cross(B)]; };
  const long = () => (h.x >= h.y ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).add(new THREE.Vector3(0.07 * gauss(), 0.07 * gauss(), 0.03 * gauss())).normalize();   // 顺发：顺着石头的长边，略歪一点
  const move = to && (p => p.clone().sub(c).divide(h).multiply(to.getSize(new THREE.Vector3()).multiplyScalar(0.5)).add(to.getCenter(new THREE.Vector3())));
  const bundles = Array.from({ length: q.bundles }, () => ({ A: q.dir === 'long' ? long() : anyDir(), at: somewhere() }));
  const list = Array.from({ length: NEEDLES }, (_, i) => {
    const L = q.len[0] + (q.len[1] - q.len[0]) * next() ** 0.6, r = q.r[0] * (q.r[1] / q.r[0]) ** (next() ** 2.2);
    let A, p;
    if (next() < q.loose) { A = anyDir(); p = somewhere(); }
    else {
      const b = bundles[i % q.bundles], [B, C] = side(b.A), sp = q.spread * Math.PI / 180;
      A = b.A.clone().addScaledVector(B, sp * gauss()).addScaledVector(C, sp * gauss()).normalize();
      if (q.even) p = somewhere();   // 顺发：匀匀地铺满整颗，不挤成一束
      else for (let k = 0; k < 20; k++) {   // 挤在束的那块地方，出了石头就重挑
        p = b.at.clone().addScaledVector(B, q.width * gauss()).addScaledVector(C, q.width * gauss()).addScaledVector(A, 0.3 * L * gauss());
        if (inside(p)) break;
        p = b.at;
      }
    }
    if (move) p = move(p);
    return [...p.clone().addScaledVector(A, -L / 2).toArray(), r, ...A.toArray(), L];
  });
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const data = new Float32Array(NEEDLES * 8);
  list.forEach((n, i) => { data.set(n.slice(0, 4), 4 * i); data.set(n.slice(4), 4 * (NEEDLES + i)); });
  const tex = new THREE.DataTexture(data, NEEDLES, 2, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}

// 极细、极密的毛和针（gems.json 里写 hair，或者写在 rutile 里面）：草莓晶里的红针、兔毛水晶里的软毛。几千根，列不成清单，
// 照亮片那样（glitter.js）一格一格走：一格里 HAIR 根，各有各的方向、弯法和深浅，出了自己那格就断。一段段短的叠上好几层，看着是一片，近看还是一根根。
// 比像素细的按占几成淡下去，不闪。毛是半透的，后面的光透过来一部分，带上毛的颜色：衬着亮处是红的、褐的，不是黑线。
// 要用的着色器先有 hash13、hash33，再 #define HAIR（一格几根）。
export const HAIR_GLSL = /* glsl */`
uniform vec3 hC0, hC1;  // 毛的颜色从哪到哪，一根一个
uniform vec4 hP;        // 一格多大（厘米）、毛的半径（厘米）、弯多少、多密（0 到 1）
uniform vec4 hD;        // 大致朝哪；w 是各根自己歪多少（3 以上就是四面八方）
uniform vec4 hQ;        // 成团：一团多大（厘米）、疏密起伏多狠；毛势弯多少；透过来几成
uniform vec4 hO;        // 换一处料；w：几成是小片（短、宽几倍）
float hVal(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// 沿 o → o + d·T（厘米）：每碰到一根，加上它反回来的光（lit 是石头里四面来的光），后面的光挡掉一份
void hairs(vec3 o, vec3 d, float T, float px, vec3 sig, vec3 lit, inout vec3 acc, inout vec3 thr) {
  vec3 p = o / hP.x + hO.xyz, c = floor(p), sd = sign(d), inv = 1.0 / max(abs(d), vec3(1e-6));
  vec3 tMax = (sd * (c - p) + max(sd, 0.0)) * inv;
  float Tc = T / hP.x, r = hP.y / hP.x, pw = px / hP.x, t0 = 0.0;
  for (int i = 0; i < 48; i++) {
    float t1 = min(min(tMax.x, min(tMax.y, tMax.z)), Tc);
    float den = hP.w * mix(1.0, 2.0 * smoothstep(0.3, 0.7, hVal(c * hP.x / hQ.x + 17.3)), hQ.y);
    vec3 F = hD.xyz + hQ.z * sin(c.yzx * hP.x * 9.0 + c.zxy * hP.x * 5.0 + hO.zxy);   // 毛势：挨着的朝向差不多，一片一片慢慢转
    for (int j = 0; j < HAIR; j++) {
      vec3 cj = c + 41.0 * float(j);
      if (hash13(cj + 2.7) >= den) continue;
      vec3 h = hash33(cj + 7.31), k = hash33(cj + 19.7), A = normalize(F + hD.w * (2.0 * k - 1.0)), B = cross(A, normalize(h - 0.4971));
      vec3 w0 = p - c - 0.5 - 0.7 * (h - 0.5);
      float b = dot(d, A), q1 = 1.0 - b * b;
      if (q1 < 1e-3) continue;
      float s = (dot(A, w0) - b * dot(d, w0)) / q1, t = 0.0, bd = hP.z * (0.4 + 1.2 * k.z);
      vec3 q = vec3(1.0);
      for (int m = 0; m < 2; m++) {   // 毛是一段浅弧：先当直的找最近处，再照弧挪两回
        vec3 C = A * s + B * bd * s * s;
        t = dot(C - w0, d); q = w0 + d * t - C;
        s += dot(q, normalize(A + 2.0 * bd * s * B));
      }
      if (t < t0 || t >= t1 || abs(s) > 0.9) continue;
      float fl = step(hash13(cj + 5.9), hO.w);
      if (fl * abs(s) > 0.1) continue;
      float rj = r * (0.6 + 0.8 * h.z) * (1.0 + 3.0 * fl) * (1.0 - 0.5 * abs(s)), rw = max(rj, pw), dist = length(q);
      float w = min(rj / pw, 1.0) * (1.0 - smoothstep(max(rw - pw, 0.0), rw + pw, dist));
      if (w < 0.004) continue;
      vec3 col = mix(hC0, hC1, k.y);
      acc += thr * w * exp(-sig * t * hP.x) * col * lit * (0.55 + 0.6 * sqrt(q1));
      thr *= 1.0 - w * (1.0 - hQ.w * col);
    }
    if (t1 >= Tc) break;
    t0 = t1;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) { c.x += sd.x; tMax.x += inv.x; }
    else if (tMax.y <= tMax.z) { c.y += sd.y; tMax.y += inv.y; }
    else { c.z += sd.z; tMax.z += inv.z; }
  }
}
`;
export const HAIRS = 3;
// 写在 rutile 里面的（兔毛水晶）跟着「丝」那根线增减；单写的（草莓晶）就是库里那么密
export const hairOf = g => g.hair ?? (g.rutile?.hair && { ...g.rutile.hair, seed: g.rutile.seed, fill: g.rutile.hair.fill * g.rutile.n / g.rutile.max });
export function hairs(q, seed) {
  const next = rand(q.seed ?? seed), a = 2 * Math.PI * next(), v3 = (...x) => ({ value: new THREE.Vector3(...x) }), v4 = (...x) => ({ value: new THREE.Vector4(...x) });
  const [c0, c1] = q.color.map(c => new THREE.Color(c).toArray());
  return { hC0: v3(...c0), hC1: v3(...c1), hP: v4(q.cell, q.r, q.bend ?? 0, q.fill), hD: v4(Math.cos(a), Math.sin(a), 0.3 * (next() - 0.5), q.spread),
    hQ: v4(...(q.clump ?? [0.2, 0]), q.flow ?? 0, q.pass ?? 0.6), hO: v4(100 * next(), 100 * next(), 100 * next(), q.flake ?? 0), hG: { value: q.gain ?? 1 } };
}
