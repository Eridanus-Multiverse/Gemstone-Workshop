// 镀膜（COAT）：神秘托帕石那种。照 Azotic 的专利 US5853826（1998）实例：亭部先溅射一层约 100 埃（10 纳米）半透明的钛，再镀一层约四分之一波长的二氧化钛。
// 库里写 coat: { ti: 钛多厚, n: 二氧化钛在 550 纳米的折射率, nm: [最薄, 最厚] }（纳米）。
// 专利原话是「约一个光波长的四分之一那么厚」，没写哪个波长，说的是奇数倍。按光学厚度读（45–75 纳米）只有灰绿青一种色、饱和度两成，对不上实例；
// 取四分之三波长那一级：二氧化钛 165–225 纳米（光学厚度 370–510 纳米）。真货正着看以绿为主，歪着出蓝、紫、橙粉：
// 亭部面在全反射里的颜色跟着厚度走，入射 40–50° 时 120–150 纳米是紫、蓝（反回来的最少，一次只剩三成），165–175 是青蓝，190–210 是绿，220 以上转黄、橙粉；
// 坡跨这一段，正着看大半是绿，薄的那头带青蓝，歪着入射角一变各段挪开，出蓝、粉、紫。
// 台面暗多少全看钛：只镀二氧化钛不带钛，全反射照旧反 100%，台面跟没镀一样亮；带 10 纳米钛，台面进来的光在亭部碰两次才出去，一次反 R 就剩 R²，
// 落在紫蓝那段（R 0.3）台面只剩一成、成一块深色的方块，落在绿那段（R 0.42–0.46）剩两成。只镀亭部（法线朝下的面），冠部、腰不镀。
// 两层照传输矩阵（Abelès 特征矩阵）算，复数：钛是 n + ik；s、p 两个偏振各算一遍取平均，给反射 R 和透射 T，钛吃掉的是 1 − R − T。
// 过了全反射的路也照算：石头那边 n sinθ 大过 1，空气里那一项是虚的（倏逝），透射是 0；膜不吸光时 R 正好是 1，有钛就小于 1、随波长起伏，
// 真货在全反射的亭部面上也出颜色就靠这层钛（专利说单层氧化钛只有粉彩）。厚度都设 0 时回到裸面的 Fresnel。
// 三色不各取一个波长：400–700 纳米取 COATN 个波长各算一遍，按 CIE 1931 配色函数 × D65 换到线性 sRGB 的三色里，三色的权重各自加起来是 1。
// 每个波长用托帕石那一色自己的折射率（那条光路就是按它折的），膜用那个波长的常数。
// 着色器这段不靠别的；gems.js 的 trace 里两处（进门那一下、碰到亭部那一下）换成 coatRT。
import * as THREE from 'three';

export const COATN = 24;
const DEG = Math.PI / 180;

// CIE 1931 2° 配色函数：Wyman、Sloan、Shirley 2013（JCGT 2(2)）的分段高斯拟合
const gs = (x, m, s1, s2) => Math.exp(-0.5 * ((x - m) / (x < m ? s1 : s2)) ** 2);
const cmf = l => [1.056 * gs(l, 599.8, 37.9, 31.0) + 0.362 * gs(l, 442.0, 16.0, 26.7) - 0.065 * gs(l, 501.1, 20.4, 26.2),
  0.821 * gs(l, 568.8, 46.9, 40.5) + 0.286 * gs(l, 530.9, 16.3, 31.1), 1.217 * gs(l, 437.0, 11.8, 36.0) + 0.681 * gs(l, 459.0, 26.0, 13.8)];
// D65 相对光谱功率，400–700 纳米每 10 纳米（CIE 15:2004 表）
const D65 = [82.75, 91.49, 93.43, 86.68, 104.86, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.80, 104.79, 107.69, 104.41, 104.05,
  100.00, 96.33, 95.79, 88.69, 90.01, 89.60, 87.70, 83.29, 83.70, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61];
// 二氧化钛薄膜的色散，400–700 纳米每 50 纳米：Sarkar 等 2019（ACS Appl. Mater. Interfaces 11, 13752，refractiveindex.info 收的那份）。
// 那份膜在 550 纳米是 2.16，偏疏；溅射、加热基底蒸镀的是 2.25–2.40（Umicore 蒸镀料手册；电子束蒸镀量到 2.21–2.39，Opt. Eng. 55(9) 095102），整条平移到库里写的那个数
const TIO2 = [2.337928, 2.247783, 2.197043, 2.164358, 2.141661, 2.125097, 2.112561];
// 钛的复折射率 [纳米, n, k]：Johnson & Christy 1974（Phys. Rev. B 9, 5056），室温
const TI = [[397, 2.08, 2.95], [413, 2.14, 2.98], [431, 2.21, 3.01], [451, 2.27, 3.04], [471, 2.32, 3.10], [496, 2.36, 3.19],
  [521, 2.44, 3.30], [549, 2.54, 3.43], [582, 2.60, 3.58], [617, 2.67, 3.72], [659, 2.76, 3.84], [704, 2.86, 3.96]];
const XYZ2RGB = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]];
const lerp = (t, l, step) => { const x = (l - 400) / step, i = Math.min(t.length - 2, Math.floor(x)); return t[i] + (t[i + 1] - t[i]) * (x - i); };
const tiAt = l => { let i = 0; while (i < TI.length - 2 && TI[i + 1][0] < l) i++; const [a, ...p] = TI[i], [b, ...q] = TI[i + 1], f = (l - a) / (b - a); return p.map((v, k) => v + (q[k] - v) * f); };

// 二氧化钛的厚度沿亭部缓缓变：镀膜机里石头在夹具上离源有远有近、有偏，一颗石头上朝着源那边厚、背着的薄，一阶就是一个斜着的线性坡。
// 坡朝斜下、偏着放（不绕中轴对称：绕底尖一圈圈同厚会映成套着的环），从腰的一边到另一边走完 nm 那一段。钛只有 10 纳米、半透，按一样厚算
const SLOPE = new THREE.Vector3(Math.cos(25 * DEG) * Math.cos(35 * DEG), Math.cos(25 * DEG) * Math.sin(35 * DEG), -Math.sin(25 * DEG));

export function coats(c, box) {
  const h = box.getSize(new THREE.Vector3()).multiplyScalar(0.5), mid = box.getCenter(new THREE.Vector3()), R = Math.max(h.x, h.y);
  const S = [], M = [];
  for (let j = 0; j < COATN; j++) {
    const l = 400 + 300 * (j + 0.5) / COATN, x = cmf(l).map(v => v * lerp(D65, l, 10));
    S.push(new THREE.Vector4(...XYZ2RGB.map(r => r[0] * x[0] + r[1] * x[1] + r[2] * x[2]), l));
    M.push(new THREE.Vector3(c.n + lerp(TIO2, l, 50) - TIO2[3], ...tiAt(l)));
  }
  const sum = ['x', 'y', 'z'].map(a => S.reduce((s, v) => s + v[a], 0));
  S.forEach(v => { v.x /= sum[0]; v.y /= sum[1]; v.z /= sum[2]; });
  const g = SLOPE.clone().divideScalar(R);
  return { cS: { value: S }, cM: { value: M }, cG: { value: new THREE.Vector4(g.x, g.y, g.z, -g.dot(mid)) },
    cD: { value: new THREE.Vector3((c.nm[0] + c.nm[1]) / 2, (c.nm[1] - c.nm[0]) / 2, c.ti ?? 0) } };
}

export const COAT_GLSL = /* glsl */`
uniform vec4 cS[COAT];    // 每个波长：三色的权重、波长（纳米）
uniform vec3 cM[COAT];    // 这个波长：二氧化钛的 n、钛的 n、k
uniform vec4 cG;          // 二氧化钛厚度的坡：方向除以腰半径、常数项（石头中心在坡正中）
uniform vec3 cD;          // 二氧化钛厚度正中、往两边各变多少，钛多厚（纳米）
#define PAV -0.02         // 法线朝下过这么多算亭部（腰是竖的，不镀）
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 cnj(vec2 a) { return vec2(a.y, -a.x); }   // 乘 −i
// 开方取虚部 ≥ 0 的那支：吸光的往里衰减，全反射那边是倏逝的
vec2 csq(vec2 z) { float r = length(z); vec2 w = vec2(sqrt(max(0.0, 0.5 * (r + z.x))), sqrt(max(0.0, 0.5 * (r - z.x)))); if (z.y < 0.0) w.y = -w.y; return w.y < 0.0 ? -w : w; }
// 一个波长：n0（实）那边以 c0 进来，过 A、B 两层（复折射率、厚，A 挨着 n0），到 ns（实）。给回 R、T（两偏振平均）
vec2 stack2(float n0, vec2 NA, float dA, vec2 NB, float dB, float ns, float c0, float lam) {
  float s2 = n0 * n0 * (1.0 - c0 * c0), k0 = 6.2831853 / lam, u0 = n0 * c0;
  vec2 NA2 = cmul(NA, NA), NB2 = cmul(NB, NB), uA = csq(NA2 - vec2(s2, 0.0)), uB = csq(NB2 - vec2(s2, 0.0)), us = csq(vec2(ns * ns - s2, 0.0));
  vec2 a = k0 * dA * uA, b = k0 * dB * uB;   // 相位厚度（复）
  vec2 cA = vec2(cos(a.x) * cosh(a.y), -sin(a.x) * sinh(a.y)), sA = vec2(sin(a.x) * cosh(a.y), cos(a.x) * sinh(a.y));
  vec2 cB = vec2(cos(b.x) * cosh(b.y), -sin(b.x) * sinh(b.y)), sB = vec2(sin(b.x) * cosh(b.y), cos(b.x) * sinh(b.y));
  vec2 RT = vec2(0.0);
  for (int p = 0; p < 2; p++) {   // s 用 q = u，p 用 q = u / N²（磁场那套，两种偏振一个式子）
    float q0 = p == 0 ? u0 : u0 / (n0 * n0);
    vec2 qs = p == 0 ? us : us / (ns * ns), qA = p == 0 ? uA : cdiv(uA, NA2), qB = p == 0 ? uB : cdiv(uB, NB2);
    vec2 a12 = cnj(cdiv(sA, qA)), a21 = cnj(cmul(qA, sA)), b12 = cnj(cdiv(sB, qB)), b21 = cnj(cmul(qB, sB));
    vec2 m11 = cmul(cA, cB) + cmul(a12, b21), m12 = cmul(cA, b12) + cmul(a12, cB), m21 = cmul(a21, cB) + cmul(cA, b21), m22 = cmul(a21, b12) + cmul(cA, cB);
    vec2 X = q0 * (m11 + cmul(qs, m12)), Y = m21 + cmul(qs, m22), D = X + Y;
    RT += 0.5 * vec2(dot(X - Y, X - Y), 4.0 * q0 * qs.x) / dot(D, D);   // |r|²；T = Re(qs)/q0 · |2 q0 / D|²
  }
  return RT;
}
// 第 k 色在亭部 p 点上，从 n0 那边以 c0 打过来：膜反几成、透几成。石头里往外是 钛、二氧化钛、空气；外面往里倒过来
vec2 coatRT(vec3 p, float n0, float ns, float c0, int k) {
  float d = cD.x + cD.y * clamp(dot(p, cG.xyz) + cG.w, -1.0, 1.0);
  vec2 RT = vec2(0.0);
  for (int j = 0; j < COAT; j++) {
    vec2 ti = cM[j].yz, ox = vec2(cM[j].x, 0.0);
    RT += cS[j][k] * (n0 > ns ? stack2(n0, ti, cD.z, ox, d, ns, c0, cS[j].w) : stack2(n0, ox, d, ti, cD.z, ns, c0, cS[j].w));
  }
  return clamp(RT, 0.0, 1.0);
}
`;
