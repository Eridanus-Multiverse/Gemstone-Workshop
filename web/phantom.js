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

// 石头里长的苔和枝晶（gems.json 里写 flora）：苔纹玛瑙的绿丝团、树枝玛瑙的黑褐枝晶。形状在这儿按种子长出来，画进一叠图：
// moss 是一团团缠着的细丝，三维里长，按深浅切成 8 片；tree 是一丛丛分叉的枝晶，贴在两层顺着弧面的壳上。着色器沿视线一片片查过去，
// 片在石头里有自己的深浅，所以转着看前后错开，深处的隔着半透的身子淡下去。只给写 body、半透明（没写 opaque）的蛋面。
// 着色器里要先 #define FLORA（几片）；枝晶再 #define FSHELL，要有弧面的半轴 R。
export const FLORA_GLSL = /* glsl */`
uniform highp sampler2DArray fT;   // 每片一张：这一点盖住几成
uniform vec4 fN[FLORA];   // 各片的平面：法线、离原点多远（厘米），高的在前。FSHELL 只看 w：这层壳是弧面缩到几成，外头的在前
uniform vec4 fM;          // 厘米换成图上的位置（xy）、图上一格多大（厘米）、多浓
uniform vec3 fC0, fC1;    // 稀处、浓处的颜色
// 视线 o → o + d·T 依次穿过的各片：离多远（ts）、挡住几成（as）
void flora(vec3 o, vec3 d, float T, float px, out float ts[FLORA], out float as[FLORA]) {
  for (int i = 0; i < FLORA; i++) {
    int k = d.z < 0.0 ? i : FLORA - 1 - i;
#ifdef FSHELL
    // 枝晶不贴在平面上：平的一片在鼓的弧面底下中间深、边上浅，深处被身子盖住，只剩贴着石面的一圈，围成一个环。壳处处一样深，没有这一圈
    vec3 q = o / (R * fN[k].w), e = d / (R * fN[k].w);
    float a = dot(e, e), b = dot(q, e), c = dot(q, q) - 1.0, h = b * b - a * c, t = h < 0.0 ? -1.0 : (-b + (c > 0.0 ? -1.0 : 1.0) * sqrt(max(h, 0.0))) / a, edge = 1.0;   // 从外往里取进去那一回，在壳里头取出去那一回
    // 图是从壳底往上照的球极投影（壳顶在图心，腰在离图心 0.49 处）：从正上方直贴下去，贴到腰上陡的地方枝会被拉成一道道梳齿，这样贴哪儿都不变形。
    // 图上一格在壳顶是腰上的两倍大（cell），枝越靠腰越小一点
    vec3 n = q + e * t;
    float up = 1.0 + max(n.z, 0.0), cell = fM.z * fN[k].w * up;
    vec2 uv = 0.49 * n.xy / up;
#else
    float dn = dot(fN[k].xyz, d), t = (fN[k].w - dot(fN[k].xyz, o)) / (abs(dn) < 1e-3 ? 1e-3 : dn), edge = smoothstep(0.0, 0.035, t), cell = fM.z;   // 贴着石面 0.035 厘米以内淡出去：片被弧面截断的地方不留一圈边
    vec2 uv = (o + d * t).xy * fM.xy;
#endif
    ts[i] = t; as[i] = 0.0;
    if (t <= 0.0 || t >= T) continue;
    as[i] = edge * min(fM.w * textureLod(fT, vec3(uv + 0.5, float(k)), log2(max(2.0 * px / cell, 1.0))).r, 0.97);
  }
}
`;
export const FLORA = { moss: 8, tree: 2 };
export function floras(q, [rx, ry, rz], seed, fine = 1) {   // high：苔长到多高（高的几成）。糖塔的斜面陡，长高了每片都截在面上，一圈套一圈，所以压在下半截
  const next = rand(seed * 7907 + 11), gauss = () => (next() + next() + next() - 1.5) * 2, K = FLORA[q.form];
  const W = Math.round((q.form === 'moss' ? 512 : 1024) * fine), H = Math.round(W * ry / rx), cm = 2.04 * rx / W, buf = new Float32Array(W * H * K);
  // 一个软边的圆点，点挨着点就是一根丝
  const dot = (x, y, k, r, a) => {
    const e = r + 0.5, i0 = Math.max(0, Math.ceil(x - e)), i1 = Math.min(W - 1, Math.floor(x + e)), j1 = Math.min(H - 1, Math.floor(y + e));
    for (let j = Math.max(0, Math.ceil(y - e)); j <= j1; j++) for (let i = i0, n = (k * H + j) * W + i0; i <= i1; i++, n++) {
      const c = a * Math.min(e - Math.sqrt((i - x) * (i - x) + (j - y) * (j - y)), 1);
      if (c > buf[n]) buf[n] = c;
    }
  };
  const planes = [];
  if (q.form === 'moss') {
    // 一团：从团心附近发出一大把细丝，边长边拐、随处分叉；越往外越稀。丝都很细，靠多成团
    const high = 0.86, R = q.size / cm, dome = (x, y) => Math.sqrt(Math.max(1 - (2 * x / W - 1) ** 2 - (2 * y / H - 1) ** 2, 0));
    for (let m = 0; m < Math.round(q.n); m++) {
      const a = 2 * Math.PI * next(), u = Math.sqrt((m + 0.5) / q.n) * 0.92, cx = W / 2 * (1 + u * Math.cos(a)), cy = H / 2 * (1 + u * Math.sin(a)), cz = high * (0.12 + 0.72 * next()), big = 0.55 + 0.9 * next();
      const st = Array.from({ length: Math.round(q.dense * big * big) }, () => ({ x: cx + 0.42 * R * big * gauss(), y: cy + 0.42 * R * big * gauss(), z: cz + 0.05 * gauss(), a: 2 * Math.PI * next(), l: R * big * (0.2 + 0.9 * next() ** 2), w: 0 }));
      let left = 60000;
      while (st.length && left > 0) {
        const s = st.pop(), th = (0.35 + 0.55 * next()) * fine * q.w / 0.002, vz = 0.012 * gauss();
        let turn = 0;
        for (let i = 0; i < s.l; i++, left--) {
          turn = 0.8 * turn + 0.09 * gauss(); s.a += turn;
          s.x += Math.cos(s.a); s.y += Math.sin(s.a); s.z += vz * 4 / R;
          const top = high * dome(s.x, s.y);
          if (s.z > top || s.z < 0.03) break;
          dot(s.x, s.y, K - 1 - Math.min(K - 1, Math.floor(s.z / high * K)), th * (1 - 0.5 * i / s.l), 0.55 + 0.45 * (1 - i / s.l));
          if (next() < 0.03 && s.l - i > 6) st.push({ ...s, a: s.a + (next() < 0.5 ? -1 : 1) * (0.5 + 0.6 * next()), l: (s.l - i) * 0.6 });
        }
      }
    }
    // 细得一根根分不出的那层：丝团四周一片绿烟
    const b = Math.max(2, Math.round(0.02 / cm)), tmp = new Float32Array(W * H);
    for (let k = 0; k < K; k++) {
      const L = buf.subarray(k * W * H, (k + 1) * W * H), S = Float32Array.from(L);
      for (let pass = 0; pass < 2; pass++) for (const [n1, n2, d1, d2] of [[H, W, W, 1], [W, H, 1, W]]) {
        for (let j = 0; j < n1; j++) { let s = 0; for (let i = -b; i < n2; i++) { if (i + b < n2) s += S[j * d1 + (i + b) * d2]; if (i - b - 1 >= 0) s -= S[j * d1 + (i - b - 1) * d2]; if (i >= 0) tmp[j * d1 + i * d2] = s / (2 * b + 1); } }
        S.set(tmp);
      }
      for (let i = 0; i < L.length; i++) L[i] = 1 - (1 - L[i]) * (1 - Math.min(q.smoke * S[i], 0.6));
      planes.push(new THREE.Vector4(0, 0, 1, rz * high * (K - 0.5 - k) / K));
    }
  } else {
    // 枝晶：一根主干两边一根根岔出去，岔上再岔，越分越细、越短；枝是直的，只微微弯。一片上先长完所有主干，再长它们的岔，一层层往下。
    // 枝晶是往空处长的：长到别的枝跟前就停，枝和枝不交叉（交叉了就是一团乱线）
    const taken = (x, y, k) => { const i = Math.round(x), j = Math.round(y); return i >= 0 && i < W && j >= 0 && j < H && buf[(k * H + j) * W + i] > 0.3; };
    const grow = (todo, k, far) => {   // far：图上离中心这么远以外不长
      for (let n = 0; n < todo.length; n++) {
        let [x, y, a, l, w, deep] = todo[n];
        const gap = Math.max(3, l * 0.085), bend = 0.5 * gauss() / l;
        let side = next() < 0.5 ? -1 : 1, at = gap * (1 + 2 * next());
        for (let i = 0; i < l; i++) {
          a += bend + 0.02 * gauss(); x += Math.cos(a); y += Math.sin(a);
          const r = Math.max(w * (1 - 0.65 * i / l), 0.4);
          if (i > 2 * w + 4 && taken(x + (r + 2.5) * Math.cos(a), y + (r + 2.5) * Math.sin(a), k)) break;   // 刚从母枝上岔出来那几步不看：脚下就是母枝
          if ((x / W - 0.5) ** 2 + (y / H - 0.5) ** 2 > far * far) break;
          dot(x, y, k, r, 1);
          if (i > at && deep < 4) {
            const m = (l - i) * (0.45 + 0.4 * next()) * (deep ? 0.8 : 1);
            if (m > 3) todo.push([x, y, a + side * (0.55 + 0.5 * next()), m, w * 0.65, deep + 1]);
            if (next() < 0.8) side = -side;
            at = i + gap * (0.5 + next());
          }
        }
      }
    };
    const side = q.turn != null ? q.turn * DEG : 2 * Math.PI * next();
    for (let k = 0; k < K; k++) {
      const f = k ? 0.7 : 0.96, unit = 1.5 * f * cm;   // 外头那层贴着石面（磨的时候就是照着枝晶那层磨下去的）：身子的奶白只盖得住薄薄一点，枝是黑的；里头那层隔着奶白，淡成灰影   // 这层壳是弧面缩到几成（里头那层深，隔着身子淡一档）。图是球极投影（见 FLORA_GLSL），一格在壳顶 2f·cm、在腰上 f·cm，长短粗细按中间算
      const a = side + (k ? 2.2 + 1.6 * next() : 0), n = Math.max(2, Math.round(q.n * (k ? 0.5 : 1))), c = Math.cos(a), s = Math.sin(a), todo = [];
      for (let i = 0; i < n; i++) {   // 沿一侧靠腰站一排，高高矮矮，朝着对面长
        const v = ((i + 0.5 + 0.7 * (next() - 0.5)) / n * 2 - 1) * 0.7, u = Math.sqrt(1 - v * v);
        todo.push([W * (0.5 + 0.4 * (u * c - v * s)), H * (0.5 + 0.4 * (u * s + v * c)), a + Math.PI + 0.35 * v + 0.2 * gauss(), q.size / unit * (0.55 + 0.55 * next()) * (k ? 0.85 : 1), q.w / unit, 0]);   // 排在两头的往中间偏一点：贴着边长出去的只剩一小截，孤零零一截像只小虫
      }
      grow(todo, k, 0.47);
      planes.push(new THREE.Vector4(0, 0, 1, f));
    }
  }
  const px = new Uint8Array(buf.length);
  for (let i = 0; i < px.length; i++) px[i] = 255 * buf[i];
  const tex = new THREE.DataArrayTexture(px, W, H, K);
  Object.assign(tex, { format: THREE.RedFormat, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  const [c0, c1] = q.color.map(c => new THREE.Vector3(...new THREE.Color(c).toArray()));
  return { fT: { value: tex }, fN: { value: planes }, fM: { value: new THREE.Vector4(1 / (W * cm), 1 / (H * cm), cm, q.gain) }, fC0: { value: c0 }, fC1: { value: c1 } };
}
