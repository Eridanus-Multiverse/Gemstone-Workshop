// 焰熔法（维尔纳叶法）合成的刚玉：氧化铝粉撒进氢氧焰，熔成一滴滴落在长着的梨晶顶上，顶是一面鼓起的球冠。
// 粉和火一阵阵不匀，进去的铬（蓝的是铁、钛）一层多一层少，留下一组同心的弯面：弯曲生长纹。熔滴裹进去的气没跑掉，是气泡。
// 天然刚玉里的金红石丝、裂隙它没有：gems.js 里合成的那两段不编。
// SYNTH_GLSL：bandAvg 给一段路上体色浓度的平均倍数（trace 里乘在吸收上），bubbles 是光在石头里打到气泡那段。
// 着色器里要先有 env、toWorld、fresnel、unit、hazeL。
import * as THREE from 'three';
import { rand } from './gems.js';

export const BUBS = 12;
const DEG = Math.PI / 180;

// 生长纹的弯面是以 C 为心的一层层球面。梨晶直径两三厘米，顶上是一面平缓的穹顶，曲率半径取 2–2.8 厘米，C 离腰的中心就这么远（真厘米，
// 石头放大了照样是这个数，大石头里看到的弧弯得多些）。弯得再急的话，一条视线贴着弯面也只走得了一两毫米就横穿一整条纹，平均下去就看不见了。石头多半顺着梨晶的长轴切（台面跟长轴平行），C 就在旁边、大致在腰的平面上（仰俯 15° 以内）：
// 从台面看进去是一组平缓的弧；C 落在中轴上才会看见一圈圈套着的环，这里不会。
// 纹距：十倍放大镜下一条条数得清，取 0.2–0.3 毫米，再叠一组 1.618 倍的（不成整数比），宽窄浓淡就不齐，不像唱片那样一圈圈一样宽。
// 幅度：致色元素多一层少一层，浓度起伏几成（两组 ±30%、±20%，焰熔法蓝宝石里钛的分带向来明显）；顺着视线积起来平掉大半，只在视线贴着弯面走的地方读得出一条条，
// 台面朝人时很淡，歪过来从亭部、侧面看才清楚（跟真的一样，鉴定时也是浸油、侧光去找）。
// 气泡：真石头里多半是几十微米，大的到零点一毫米以上很少见；这里最大一个直径 56 微米，别的是它的两成到六成（小的跟大的差几倍）。
// 六到十个，三成拉长（长短比 1.5–2.4，方向各不一样）。摆法：在石头里头、离外面有一段（不贴着刻面）；离中轴至少腰半径的三成（台面正中一颗像瞳孔）；
// 两两隔开腰半径的四成（挤成一簇、排成一串都像活物）；也躲开已有那颗对着两个对称面的镜像位置（左右对称的一对像一双眼睛）。
export function synthOf(box, seed) {
  const next = rand(seed ^ 0x51a7), c = box.getCenter(new THREE.Vector3()), h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const R = Math.sqrt(h.x * h.y), az = 2 * Math.PI * next(), el = (2 * next() - 1) * 15 * DEG, D = 2 + 0.8 * next();
  const l1 = 0.02 + 0.01 * next(), C = new THREE.Vector4(D * Math.cos(el) * Math.cos(az), D * Math.cos(el) * Math.sin(az), D * Math.sin(el), 2 * Math.PI * next());
  const W = new THREE.Vector4(2 * Math.PI / l1, 2 * Math.PI / (1.618 * l1), 0.3, 0.2);
  const inside = p => ((p.x - c.x) / h.x) ** 2 + ((p.y - c.y) / h.y) ** 2 + ((p.z - c.z) / h.z) ** 2 < 0.55;
  const mirrors = p => [new THREE.Vector3(2 * c.x - p.x, p.y, p.z), new THREE.Vector3(p.x, 2 * c.y - p.y, p.z), new THREE.Vector3(2 * c.x - p.x, 2 * c.y - p.y, p.z)];
  const list = [], n = 6 + Math.floor(5 * next()), RMAX = 0.0028;
  for (let i = 0; i < n; i++) {
    let p = null;
    for (let k = 0; k < 120 && !p; k++) {
      const q = new THREE.Vector3((2 * next() - 1) * h.x, (2 * next() - 1) * h.y, (2 * next() - 1) * h.z).add(c);
      const ax = Math.hypot((q.x - c.x) / h.x, (q.y - c.y) / h.y);
      const far = list.every(b => b.p.distanceTo(q) > 0.4 * R && mirrors(q).every(m => m.distanceTo(b.p) > 0.2 * R));
      if (inside(q) && ax > 0.3 && (far || k > 100)) p = q;
    }
    if (!p) continue;
    const z = 2 * next() - 1, a = 2 * Math.PI * next(), s = Math.sqrt(1 - z * z), long = next() < 0.3;
    list.push({ p, r: i ? RMAX * (0.2 + 0.4 * next() ** 1.5) : RMAX, A: long ? [s * Math.cos(a), s * Math.sin(a), z] : [0, 0, 1], asp: long ? 1.5 + 0.9 * next() : 1 });
  }
  const data = new Float32Array(BUBS * 2 * 4);
  list.forEach((b, i) => { data.set([...b.p.toArray(), b.r], 4 * i); data.set([...b.A, b.asp], 4 * (BUBS + i)); });
  const tex = new THREE.DataTexture(data, BUBS, 2, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return { yB: { value: tex }, yN: { value: list.length }, yC: { value: C }, yW: { value: W } };
}

export const SYNTH_GLSL = /* glsl */`
uniform highp sampler2D yB;   // 气泡：一个两格，第 0 行中心（模型坐标）和半径（真厘米）、第 1 行拉长的方向和长短比
uniform int yN;
uniform vec4 yC;              // 生长纹的球心（真厘米，从腰的中心量）、相位
uniform vec4 yW;              // 两组纹的波数（每厘米几弧度）、幅度
float sinc(float x) { return abs(x) < 1e-3 ? 1.0 : sin(x) / x; }
// 一段路 o → o + d·T 上浓度的平均倍数：ρ 是到球心多远；路分 8 小段，每段里 ρ 当直线走（球心远，一小段里弯出去不到纹距的几十分之一），
// sin 在一段上的平均是 sin(k·中点)·sinc(k·半差)，不用一点点取。纹距不到三个像素的那组渐渐不画，免得小图里出摩尔纹
float bandAvg(vec3 o, vec3 d, float T, float px) {
  float L = T / 8.0, s = 0.0, r0 = length(o * unit - yC.xyz), pc = px * unit;
  float a1 = yW.z * smoothstep(2.0, 4.0, 6.2832 / yW.x / pc), a2 = yW.w * smoothstep(2.0, 4.0, 6.2832 / yW.y / pc);
  for (int i = 1; i <= 8; i++) {
    float r1 = length((o + d * (L * float(i))) * unit - yC.xyz), m = 0.5 * (r0 + r1), hh = 0.5 * (r1 - r0);
    s += a1 * sin(yW.x * m + yC.w) * sinc(yW.x * hh) + a2 * sin(yW.y * m + 1.7 * yC.w) * sinc(yW.y * hh);
    r0 = r1;
  }
  return 1.0 + s / 8.0;
}
// 从刚玉打进气泡（里面是空气，n = 1）：一面反几成照 Fresnel，过了临界角（刚玉 34°）全反射；球是对称的，出去那一面的入射角跟进来一样，
// 两面合起来跟裂隙一样 R2 = 2R/(1+R)。真气泡外面那一圈（打得斜的，占面积将近七成）是全反射，中间一小块透过去
vec3 bubR(float ci, vec3 n) {
  vec3 R;
  float si = sqrt(max(0.0, 1.0 - ci * ci));
  for (int k = 0; k < 3; k++) {
    float st = n[k] * si;
    float r = st >= 1.0 ? 1.0 : fresnel(ci, sqrt(1.0 - st * st), n[k], 1.0);
    R[k] = 2.0 * r / (1.0 + r);
  }
  return R;
}
// 反回来的光跟裂隙一样估：往上的从台面折出去取棚里的光，往下的当亭部照镜子翻上去，加上石头里四下乱跑的光
vec3 bubLight(vec3 r, float n) {
  r.z = abs(r.z);
  vec3 t = refract(r, vec3(0.0, 0.0, -1.0), n);
  return (dot(t, t) > 0.0 ? textureLod(env, toWorld(t), 3.0).rgb : textureLod(env, toWorld(r), 3.0).rgb) + hazeL;
}
// 沿 o → o + d·T 走，打到哪个气泡就算哪个：反回来的加进 acc，透过去的乘 1 − R2 照直往前走（气泡只有几个像素，透过它看见的东西弯一点看不出）。
// 拉长的气泡沿它的方向压回成球再算；比像素还小的按占这个像素几成算（面积比），打在糊开的那圈里哪儿就取哪儿的入射角，积起来是整个球面的平均。
// ponytail: 按编号一个个算、不排远近；气泡小又散开，一个像素里叠两个几乎碰不到
void bubbles(vec3 o, vec3 d, float T, float px, vec3 n, vec3 s0, inout vec3 acc, inout vec3 thr) {
  for (int i = 0; i < ${BUBS}; i++) {
    if (i >= yN) break;
    vec4 P = texelFetch(yB, ivec2(i, 0), 0), Q = texelFetch(yB, ivec2(i, 1), 0);
    float r = P.w / unit, kq = 1.0 / Q.w - 1.0;
    vec3 q = o - P.xyz, qs = q + kq * dot(q, Q.xyz) * Q.xyz, ds = d + kq * dot(d, Q.xyz) * Q.xyz;
    float t = -dot(qs, ds) / dot(ds, ds);
    if (t <= 0.0 || t >= T) continue;
    vec3 v = qs + ds * t;
    float dl = length(v), rw = max(r, px);
    float c = (r / rw) * (r / rw) * clamp((rw - dl) / px + 0.5, 0.0, 1.0);
    if (c <= 0.0) continue;
    float b = min(dl / rw, 1.0), ci = sqrt(1.0 - b * b);
    vec3 ns = (dl > 1e-9 ? v / dl * b : vec3(0.0)) - normalize(ds) * ci;   // 球的坐标里打到那点的外法线
    vec3 N = normalize(ns + kq * dot(ns, Q.xyz) * Q.xyz);                  // 压扁是对称的线性变换，法线照它乘回去
    vec3 R = c * bubR(abs(dot(d, N)), n);
    acc += thr * R * exp(-s0 * t * unit) * bubLight(reflect(d, N), n[1]);
    thr *= 1.0 - R;
  }
}
`;
