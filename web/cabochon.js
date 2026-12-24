import { PROFILES, domeGeometry, DOME_GLSL } from './cuts/domes.js';
import { OPAL_GLSL, opalLayer } from './opal.js';
// 长石蛋面：月光石的游彩（adularescence）和拉长石的晕彩（labradorescence）。
// 形状是半个椭球（半轴 rx = 长/2、ry = 宽/2、rz = 高）被抛光的平底 z = 0 切开，底在 z = 0、弧面朝 +z，厘米。
// 光栅化一个同样形状的网格只为找到像素；石头里面每个像素解析地走：椭球和底面求交、折射进去、菲涅耳、全反射、
// 弧面和底面之间弹几次，出去取 studio 的环境图（env.sharp）。颜色和 gems.js 同一套：absorb(hex) 是 6 毫米石头正面的颜色，k 乘吸收。
//
// 两种现象都是石头里一叠薄片把光镜面地反回来，只是片的排法不一样：
// · 月光石：正长石里析出的钠长石薄片（隐纹长石），厚薄不一、彼此不成周期。每片是一层薄膜，反射率 sin²(2π n d cosθ / λ)，
//   对一段厚度均匀地平均。片薄（几十纳米）只有短波反得动 → 蓝光；片厚，平均下来各波长都一半 → 白光。
//   片子有点起伏，光斑就是软的一团；片的多少各处不一样，光就一团团涌。
// · 拉长石：两种成分的斜长石片周期地叠（周期 Λ 一两百纳米），是一叠干涉膜：λₘ = 2·n·Λ·cosθ / m 那个颜色加强，
//   一级为主、二级弱一些（片厚占周期约 0.35，二级约一级的 1/5）。Λ 一块块不一样（畴），每块的片也各歪一点；
//   聚片双晶让相邻条带的片再交错歪一点，所以颜色一条一条。只有接近片的镜面方向才亮（±几度），转着看一块块地闪。
// 两种都只在第一段直路上沿深度取几个点：在那点按片的法线把视线镜面反过去，走到弧面折射出去，取环境图（按光斑宽度模糊），
// 来回路上都按体色吸收。乳白的石头另加体散射：每厘米 haze 的各向同性散射，散进来的是头顶照进石头的光，越深越暗、越染体色。
import * as THREE from 'three';
import { absorb, canGlow, BASE, rand, RGBX, SPLIT_AT } from './gems.js';
import { PHANTOM_GLSL, phantoms, phantomOn, FLORA_GLSL, FLORA, floras } from './phantom.js';
import { NEEDLE_GLSL, NEEDLES, needles, HAIR_GLSL, HAIRS, hairs, hairOf } from './rutile.js';   // 发晶的针（跟刻面同一张清单）
import { FISS_GLSL, fissures, fissOf } from './fissure.js';   // 裂隙（跟刻面同一套）
import { GLITTER_GLSL } from './glitter.js';
import { TUBE_GLSL, DROP_GLSL, drops, tubeMix } from './fluid.js';   // 海蓝宝的雨、指纹、两相包体
import { dome, plainDome } from './studio.js';
import { METAL_GLSL, ETCH_GLSL, etchOf } from './metal.js';
import { PEARLY_GLSL, pearlyOf } from './pearl.js';
import { WEIGH } from './msaa.js';   // 画进合成器的靶时按亮度加权（见 msaa.js）

// 400–700 nm 每 20 nm 一根：CIE 1931 配色函数（Wyman–Sloan–Shirley 2013 的拟合）→ 线性 sRGB，
// 每个通道归一到总和 1，于是平的反射谱（各波长一样）就是白光 (1,1,1)。
const NL = 16;
const lobeG = (l, m, s1, s2) => Math.exp(-0.5 * ((l - m) / (l < m ? s1 : s2)) ** 2);
const CMF = Array.from({ length: NL }, (_, i) => {
  const l = 400 + 20 * i;
  const X = 1.056 * lobeG(l, 599.8, 37.9, 31.0) + 0.362 * lobeG(l, 442.0, 16.0, 26.7) - 0.065 * lobeG(l, 501.1, 20.4, 26.2);
  const Y = 0.821 * lobeG(l, 568.8, 46.9, 40.5) + 0.286 * lobeG(l, 530.9, 16.3, 31.1);
  const Z = 1.217 * lobeG(l, 437.0, 11.8, 36.0) + 0.681 * lobeG(l, 459.0, 26.0, 13.8);
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z];
});
const SUM = [0, 1, 2].map(c => CMF.reduce((a, v) => a + v[c], 0));
const cmf = CMF.map(v => new THREE.Vector3(v[0] / SUM[0], v[1] / SUM[1], v[2] / SUM[2]));

const VERT = /* glsl */`
varying vec3 vPos;
varying vec3 vCam;
#if SHAPE >= 4
varying vec3 vDomeN;
#endif
void main() {
#if SHAPE >= 4
  vDomeN = normal;
#endif
  vPos = position;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// 整颗雕的玫瑰的一片瓣（烤表和光追共用）
const PETAL = /* glsl */`
uniform mat3 rsR[16];
uniform vec3 rsO[16];
uniform vec4 rsD[16];   // 长、宽、厚、横着兜多深
uniform vec4 rsC[16];   // 梢头往后卷多深、顺着瓣切几段、横着切几段、沿瓣长弯多少
uniform vec2 rsS[16];   // 轮廓：最宽在瓣长几成（0 是不给轮廓）、瓣尖多尖（0 圆头，1 尖头）
uniform int rsN;
// 瓣面是刻面（11/27：光滑的瓣面发腻，不像宝石）：顺着瓣几段、横着几段一张网格（小瓣段少，刻面跟外圈的差不多大，不碎），每格沿对角线劈成两个平的三角刻面
// （相邻格对角线换方向，跟棋盘切一样），刻面之间一道利落的棱；轮廓也是一段段直的，越往瓣尖段越密，瓣尖才是圆的。上面、背面各切一层
// 半宽：瓣根往上鼓着长到最宽（prof.x 成处；鼓的那段是 0.6 次方，一上来就宽），再往瓣尖收；圆头收成椭圆弧，尖头收成抛物线（瓣尖带个角），中间按 prof.y 掺。
// 不给轮廓（玫瑰）就是原来那一种：最宽在六成二、圆头。原式单留一支：试过把 0.62、0.38 换成传进来的数一起算，玫瑰那页差了二十来个像素
float wAt(float u, float W, vec2 prof) {
  u = clamp(u, 0.0, 1.0);
  if (prof.x == 0.0) return 0.5 * W * (u < 0.62 ? pow(u / 0.62, 0.6) : sqrt(max(1.0 - pow((u - 0.62) / 0.38, 2.0), 0.0)));
  if (u < prof.x) return 0.5 * W * pow(u / prof.x, 0.6);
  float e = pow((u - prof.x) / (1.0 - prof.x), 2.0);
  return 0.5 * W * mix(sqrt(max(1.0 - e, 0.0)), 1.0 - e, prof.y);
}
float uAt(int i, float n) { return sin(1.5707963 * float(i) / n); }   // 第 i 道网格线在瓣的几成处（越往瓣尖越密）
// 网格上的一个角（在瓣长 u 成处、那儿半宽 w、横着第 j 个）：光滑的瓣面在那儿的 x、y、中面多高、多厚
vec4 nodeP(float u, float w, int j, vec4 D, vec4 C) {
  float s = -1.0 + 2.0 * float(j) / C.z, y = s * w, vv = y / (0.5 * D.y), ww = max(u - 0.55, 0.0) / 0.45;
  return vec4(u * D.x, y, D.w * 0.5 * D.y * vv * vv - C.x * D.x * ww * ww, D.z * (0.3 + 0.7 * sqrt(max(1.0 - s * s, 0.0))));
}
// 沿瓣长弯（C.w 弧度，正的往背面弯、跟卷一个方向；桔梗用，玫瑰是 0、不走这里）：瓣根到三成长是直的（瓣爪），往后到瓣尖顺着一段圆弧弯过 C.w。
// 网格的角先在直的瓣上算好再弯过去（bendP），三个角围成的刻面还是平的；量一点落在哪一格，倒过来把它掰直了量（unbend）
#define BEND0 0.3
vec3 bendP(vec3 p, vec4 D, vec4 C) {
  if (abs(C.w) < 1e-3 || p.x <= BEND0 * D.x) return p;   // 弯得极小（开合当中弯过零）就当直的：半径太大，单精度算不准
  float x0 = BEND0 * D.x, R = (1.0 - BEND0) * D.x / C.w, a = (p.x - x0) / R;
  return vec3(x0 + (R + p.z) * sin(a), p.y, (R + p.z) * cos(a) - R);
}
// 弯了的瓣上的一点掰直了在哪；cs 是那儿弯过的角的 cos、sin，和顺着瓣量的长短要乘几（弧的里侧短、外侧长）
vec3 unbend(vec3 q, vec4 D, vec4 C, out vec3 cs) {
  float x0 = BEND0 * D.x, R = (1.0 - BEND0) * D.x / C.w, sR = sign(R);
  vec2 r = vec2(q.x - x0, q.z + R);
  float a = atan(sR * r.x, sR * r.y), rho = length(r);
  cs = vec3(cos(a), sin(a), rho / abs(R));
  return vec3(x0 + R * a, q.y, sR * rho - R);
}
// 三个角围成的那块三角刻面（side 1 上面、−1 背面；up 是瓣在那儿的上）：离它多远（外面是正的）、外法线
float facet(vec3 q, vec4 a, vec4 b, vec4 c, float side, vec3 up, vec4 D, vec4 C, out vec3 n) {
  vec3 P0 = bendP(vec3(a.xy, a.z + 0.5 * side * a.w), D, C), P1 = bendP(vec3(b.xy, b.z + 0.5 * side * b.w), D, C), P2 = bendP(vec3(c.xy, c.z + 0.5 * side * c.w), D, C);
  n = cross(P1 - P0, P2 - P0);
  float s = dot(n, up);
  n = abs(s) < 1e-12 ? up * side : normalize(n) * sign(s) * side;
  return dot(n, q - P0);
}
// 一片瓣：几块平面取最外的那块（上下两层刻面、两边一段段直的侧面、瓣根、瓣尖），n 是那块平面的外法线
float petalF(vec3 q, vec4 D, vec4 C, vec2 prof, out vec3 n) {
  vec3 cs = vec3(1.0, 0.0, 1.0), p = q;   // 弯过的瓣（C.w）：p 是掰直了在哪，量格子用
  if (abs(C.w) >= 1e-3 && q.x > BEND0 * D.x) p = unbend(q, D, C, cs);
  float u = clamp(p.x / D.x, 0.0, 0.9999);
  int i = min(int(floor(asin(u) / 1.5707963 * C.y)), int(C.y) - 1);
  float u0 = uAt(i, C.y), u1 = uAt(i + 1, C.y), w0 = wAt(u0, D.y, prof), w1 = wAt(u1, D.y, prof), wl = mix(w0, w1, (u - u0) / (u1 - u0)), dw = (w1 - w0) / ((u1 - u0) * D.x);
  int j = int(floor((clamp(p.y / max(wl, 1e-5), -1.0, 0.9999) + 1.0) * 0.5 * C.z));
  vec4 A = nodeP(u0, w0, j, D, C), B = nodeP(u1, w1, j, D, C), G = nodeP(u0, w0, j + 1, D, C), E = nodeP(u1, w1, j + 1, D, C), P0, P1, P2;
  if (((i + j) & 1) == 0) { vec2 e = E.xy - A.xy, r = p.xy - A.xy; if (e.x * r.y - e.y * r.x < 0.0) { P0 = A; P1 = B; P2 = E; } else { P0 = A; P1 = E; P2 = G; } }
  else { vec2 e = G.xy - B.xy, r = p.xy - B.xy; if (e.x * r.y - e.y * r.x < 0.0) { P0 = B; P1 = E; P2 = G; } else { P0 = B; P1 = G; P2 = A; } }
  vec3 nt, nb, up = vec3(cs.y, 0.0, cs.x);
  float top = facet(q, P0, P1, P2, 1.0, up, D, C, nt), bot = facet(q, P0, P1, P2, -1.0, up, D, C, nb), k = inversesqrt(1.0 + dw * dw), f = (abs(q.y) - wl) * k;
  n = vec3(-dw * k * cs.x, q.y < 0.0 ? -k : k, dw * k * cs.y);
  if (top > f) { f = top; n = nt; }
  if (bot > f) { f = bot; n = nb; }
  if (-q.x > f) { f = -q.x; n = vec3(-1.0, 0.0, 0.0); }
  if ((p.x - D.x) * cs.z > f) { f = (p.x - D.x) * cs.z; n = vec3(cs.x, 0.0, -cs.y); }
  return f;
}
`;
const FRAG = /* glsl */`
uniform mat4 modelMatrix;
uniform samplerCube env;
uniform samplerCube envL;   // 片反回来的游彩、晕彩取这张（交叉偏振那间是环形灯那间的图，见 studio.js 的 pol；别的棚就是 env）
uniform vec3 sh[9];
uniform vec3 cmf[NL];
uniform vec3 R;          // 半轴 rx, ry, rz（厘米）
uniform float ior;
uniform vec3 sigA;       // 体色吸收，每厘米
uniform float haze;      // 体散射，每厘米
uniform vec3 lamN;       // 片的平均法线（石头坐标）
uniform vec2 lam;        // 月光石：片厚范围；拉长石：周期范围（纳米）
uniform float sheen;     // 片反光的强度，每厘米
uniform float lobe;      // 光斑宽度（弧度，高斯 σ，出了石头量）
uniform float lobeMip;
uniform float wave;      // 月光石：片起伏（弧度）
uniform float scale;     // 月光石：一团光的大小；拉长石：畴的大小（厘米）
uniform float streak;    // 拉长石：畴沿 x 拉长几倍
uniform float cover;     // 拉长石：有晕彩的畴占几成
uniform float jitter;    // 拉长石：每块畴的片各歪多少（弧度）
uniform float width;     // 拉长石：干涉峰的相对宽度
uniform float bias;      // 拉长石：周期在范围里偏向短的一头（>1 偏蓝）
uniform float twin;      // 拉长石：聚片双晶条带宽（厘米，0 不要）
uniform float plate;     // 月光石：片的横向大小（纳米）
uniform float seed;      // 换一颗：花纹整体挪开
#ifdef FLUOR
uniform vec3 fl;         // 紫外灯下每厘米发多少光（gems.js 的 glow）
#endif
#if defined(BODY) || defined(FROST) || defined(KEYIN) || defined(CBASE)
uniform vec3 kDir;     // 棚里那盏主灯在哪个方向（世界坐标）、照度：写 body 的身子、乳白的月光石（KEYIN）单拿出来照，透光的身子才看得出光从哪边进来
uniform vec3 kE;
#endif
#ifdef KEYIN
uniform vec3 kAmb;       // 头顶匀光压暗后剩几成（studio.js 的 keyIn）
#endif
#if defined(FROST) || defined(KEYIN) || defined(CBASE)
uniform float kR;      // 主灯的角半径（弧度）
#endif
#ifdef CBASE
uniform float rho;       // 白底座的反照率（见 CBASE）
#endif
#ifdef CSPLIT
uniform vec3 iorK;       // 色散大的劈成红绿蓝三束（见 main）：三束各自的折射率；ior 换成这一遍的那个
float iorC;
#define ior iorC
#endif
#ifdef MOTTLE
uniform vec3 mot;        // 不匀：多强、一团多大（厘米）、色根顺着 x 拉长几倍（STAIN：顺着细裂拉长几倍）
#ifdef STAIN
uniform vec4 stn;        // 次生色：浓淡朝哪边过渡（单位向量）、每厘米深几成
uniform vec4 stA;        // 细裂顺着的方向（单位向量，近乎竖着）、挨着裂深几成
#endif
#endif
#ifdef GLOSS
uniform vec3 gloss;      // 光泽：表面反光糊开多宽（弧度）、取环境图哪一级、反多少（见 GLOSS）
#endif
#if SHAPE == 1
// 糖塔：四个斜面陡，相机在高处，斜面反回去的方向全落在地平线以下，亮棚那里是黑的，不透光的四面哑成一块塑料，透光的边往黑底里化开、四面没有窗光。
//   透光的弧面反光另取低处打光那间（envS），身子照旧吃原来那间（env）
#ifndef BODY
uniform samplerCube envS;
#define ENVR envS
#endif
//   拍这种石头要在台面四周低处立几块白卡：每块在方向上是横的一条（方位、仰角、半宽、半高，弧度；方位从 x 轴起，相机在 −90°），亮度 cB（跟着棚走，见 studio.js 的 DARKB.sugar）
uniform vec4 cW[6];
uniform float cB[6];
float card1(float d, float h, float s) { float m = min(h, s); return m / s * smoothstep(0.0, 1.0, clamp((h + s - abs(d)) / (2.0 * m), 0.0, 1.0)); }   // 半宽 h 的一条被 s 糊开：边软 s，糊得比条宽就按摊开的几成淡下去
vec3 cards(vec3 w, float s) {   // w：世界里的反射方向；s：糊开多宽（光泽、一个像素扫过多宽取大的）
  float el = asin(clamp(w.z, -1.0, 1.0)), az = atan(w.y, w.x), L = 0.0;
  for (int i = 0; i < 6; i++) {
    float da = mod(az - cW[i].x + 3.1415927, 6.2831853) - 3.1415927;
    L += cB[i] * card1(da * cos(el), cW[i].z, s) * card1(el - cW[i].y, cW[i].w, s);
  }
  return vec3(L);
}
#endif
varying vec3 vPos;
varying vec3 vCam;

vec3 toWorld(vec3 d) { return normalize(mat3(modelMatrix) * d); }

float fresnel(float ci, float ct, float n1, float n2) {
  float rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  float rp = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci);
  return 0.5 * (rs * rs + rp * rp);
}

// ---- 形状
vec2 hitEllipsoid(vec3 o, vec3 d) {
  vec3 oo = o / R, dd = d / R;
  float a = dot(dd, dd), b = dot(oo, dd), c = dot(oo, oo) - 1.0, h = b * b - a * c;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h);
  return vec2((-b - h) / a, (-b + h) / a);
}
vec3 domeN(vec3 p) { return normalize(p / (R * R)); }
#if SHAPE >= 4
${DOME_GLSL}
#elif SHAPE == 1
// 糖塔：底是圆角方（超椭圆，指数 SQ），往上收成四面微鼓的尖顶，高 z 处半宽 s(z) = R.x·(1 − z/H)^PC，H = R.z。SQ、PC 从 JS 的 SUGAR 来。
// 光滑的弧面没有解析交点：沿光线一小步一小步走，碰到里外变了再二分。
#ifdef BODY
// 不透光的料磨糖塔，顶是抛圆的：顶上那段照 √(s² + ρ²) 收成圆头，ρ = TIP·R.x（顶比尖的矮一点）。
//   PC 小于 1 的轮廓贴着顶才变平，看着是四条棱扎成的一个针尖，透光的身子里看不出，不透光的表面全露在外面。
//   截面不往上变圆：指数跟着高度变，棱沿高度方向就凹进去，压出一道暗折痕
float sOf(float z) { float r2 = R.x * R.x * (1.0 + TIP * TIP); return sqrt(max(r2 * pow(max(1.0 - z / R.z, 0.0), 2.0 * PC) - TIP * TIP * R.x * R.x, 0.0)); }
float Sxy(vec2 q) { vec2 a = abs(q) + 1e-7; return pow(pow(a.x, SQ) + pow(a.y, SQ), 1.0 / SQ); }
float F(vec3 p) { return Sxy(p.xy) - sOf(p.z); }
bool inside(vec3 p) { return p.z >= 0.0 && p.z <= R.z && F(p) < 0.0; }
vec3 shapeN(vec3 p) {   // 外法线：F 的梯度，圆头那段没有简单的式子，按差分取
  vec2 h = vec2(1e-3 * R.x, 0.0);
  return normalize(vec3(F(p + h.xyy) - F(p - h.xyy), F(p + h.yxy) - F(p - h.yxy), F(p + h.yyx) - F(p - h.yyx)));
}
#else
float sOf(float z) { return R.x * pow(max(1.0 - z / R.z, 0.0), PC); }
float Sxy(vec2 q) { vec2 a = abs(q) + 1e-7; return pow(pow(a.x, SQ) + pow(a.y, SQ), 1.0 / SQ); }
float F(vec3 p) { return Sxy(p.xy) - sOf(p.z); }
bool inside(vec3 p) { return p.z >= 0.0 && p.z <= R.z && F(p) < 0.0; }
vec3 shapeN(vec3 p) {   // 外法线：F 的梯度
  vec2 a = abs(p.xy) + 1e-7;
  vec2 g = sign(p.xy) * pow(a, vec2(SQ - 1.0)) * pow(Sxy(p.xy), 1.0 - SQ);
  return normalize(vec3(g, R.x * PC / R.z * pow(max(1.0 - p.z / R.z, 1e-3), PC - 1.0)));
}
#endif
// 轮廓边上擦过去的只是一薄片，48 步一步跨过去就漏了，边上一圈针眼：透明的也一样，外沿发毛、像没对上焦
#define HS 160
#define HSF 160.0
float hitShape(vec3 o, vec3 d) {   // 从外面进来：先跟包围盒求出那一段，再一步步走
  vec3 dd = mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6))), t0 = (vec3(-R.x, -R.x, 0.0) - o) / dd, t1 = (vec3(R.x, R.x, R.z) - o) / dd;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.0)), b = min(min(tf.x, tf.y), tf.z);
  if (a >= b) return 1e9;
  float dt = (b - a) / HSF, l = a;
  for (int i = 1; i <= HS; i++) {
    float t = a + dt * float(i);
    if (inside(o + d * t)) {
      float h = t;
      for (int k = 0; k < 12; k++) { float m = 0.5 * (l + h); if (inside(o + d * m)) h = m; else l = m; }
      return h;
    }
    l = t;
  }
  // 最外一列像素擦着侧壁最底下那一薄片，壁矮过一步，只有最后一步正落在底面上那一下碰得着：z 舍成 +0 还是 −0 看运气，一行打中一行漏掉，轮廓发毛。
  //   走到底还没打中、从底面出去的那一点又在底的范围里，这条视线一定穿过了石头，在最后一步里二分
  vec3 pb = o + d * b;
  if (d.z < 0.0 && abs(pb.z) < 1e-3 * R.z && F(vec3(pb.xy, 0.0)) < 0.0) {
    float h = b; l = b - dt;
    for (int k = 0; k < 12; k++) { float m = 0.5 * (l + h); if (inside(o + d * m)) h = m; else l = m; }
    return h;
  }
  return 1e9;
}
float exitShape(vec3 o, vec3 d, out vec3 M) {
  float tb = d.z < -1e-6 ? -o.z / d.z : 1e9, dt = 2.2 * max(R.x, R.z) / 40.0, l = 0.0;
  for (int i = 1; i <= 40; i++) {
    float t = dt * float(i);
    if (t >= tb) break;
    vec3 q = o + d * t;
    if (F(q) > 0.0 || q.z > R.z) {
      float h = t;
      for (int k = 0; k < 12; k++) { float m = 0.5 * (l + h); vec3 r = o + d * m; if (F(r) > 0.0 || r.z > R.z) h = m; else l = m; }
      M = shapeN(o + d * h);
      return h;
    }
    l = t;
  }
  M = vec3(0.0, 0.0, -1.0);
  return max(min(tb, dt * 40.0), 0.0);
}
#elif SHAPE == 2
// 葡萄状（天蓝异极矿）：底还是平的椭圆，顶面是一粒粒鼓包挤在一起。每粒是一个球（gB：球心、半径），几粒和垫底的一只矮椭球
// 按光滑的并（smin，gK.x 多圆）连成一块，包和包之间是一道圆缓的沟，没有尖棱；再按光滑的交收进蛋面那只椭球里，靠边慢慢落到腰上。
// 球、椭球的距离只是近似的，只拿来分里外和求法线：没有解析交点，跟糖塔一样沿光线一小步一小步走，碰到里外变了再二分
uniform vec4 gB[12];
uniform int nB;
uniform vec2 gK;         // 沟多圆（厘米）、垫底那只椭球多高（蛋面高的几成）
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float F(vec3 p) {
  float f = (length(p / (R * vec3(1.0, 1.0, gK.y))) - 1.0) * R.z * gK.y;
  for (int i = 0; i < 12; i++) { if (i >= nB) break; f = smin(f, length(p - gB[i].xyz) - gB[i].w, gK.x); }
  return -smin(-f, -(length(p / R) - 1.0) * R.z, 0.5 * gK.x);
}
bool inside(vec3 p) { return p.z >= 0.0 && F(p) < 0.0; }
// 沟里暗一些：沟底四周被邻粒挡着，棚顶照进来的光、映出来的屋子都少一截。顺着法线往外探几步，看离石头面多远（离得比探出去的还近，就是旁边有粒挡着），
// 按挡了多少打折（Quilez 那套用距离场估遮挡的办法）。只算一回，乘在这一点往里看见的光上
float groove(vec3 p, vec3 n) {
  float o = 0.0, w = 1.0, s = gK.x * 3.0;
  for (int i = 1; i <= 5; i++) { float h = s * float(i) / 5.0; o += w * (h - F(p + n * h)); w *= 0.7; }
  return clamp(1.0 - 0.9 * o / s, 0.35, 1.0);
}
vec3 shapeN(vec3 p) {   // 外法线：F 的梯度（中心差分）；落在底上的是底的法线
  if (p.z < 1e-4) return vec3(0.0, 0.0, -1.0);
  vec2 e = vec2(2e-4, 0.0);
  return normalize(vec3(F(p + e.xyy) - F(p - e.xyy), F(p + e.yxy) - F(p - e.yxy), F(p + e.yyx) - F(p - e.yyx)));
}
float hitShape(vec3 o, vec3 d) {   // 从外面进来：先跟包围盒求出那一段，再一步步走
  vec3 dd = mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6))), t0 = (vec3(-R.x, -R.y, 0.0) - o) / dd, t1 = (R - o) / dd;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.0)), b = min(min(tf.x, tf.y), tf.z);
  if (a >= b) return 1e9;
  float dt = (b - a) / 64.0, l = a;
  for (int i = 1; i <= 64; i++) {
    float t = a + dt * float(i);
    if (inside(o + d * t)) {
      float h = t;
      for (int k = 0; k < 12; k++) { float m = 0.5 * (l + h); if (inside(o + d * m)) h = m; else l = m; }
      return h;
    }
    l = t;
  }
  return 1e9;
}
float exitShape(vec3 o, vec3 d, out vec3 M) {
  float tb = d.z < -1e-6 ? -o.z / d.z : 1e9, dt = 2.2 * max(R.x, R.z) / 48.0, l = 0.0;
  for (int i = 1; i <= 48; i++) {
    float t = dt * float(i);
    if (t >= tb) break;
    if (F(o + d * t) > 0.0) {
      float h = t;
      for (int k = 0; k < 12; k++) { float m = 0.5 * (l + h); if (F(o + d * m) > 0.0) h = m; else l = m; }
      M = shapeN(o + d * h);
      return h;
    }
    l = t;
  }
  M = vec3(0.0, 0.0, -1.0);
  return max(min(tb, dt * 48.0), 0.0);
}
#elif SHAPE == 3
// 整颗雕的玫瑰（11/27 照的参考：压出来的玫瑰珠、带金箔的树脂玫瑰）：一颗石头雕出一层层厚厚的瓣，瓣跟瓣连成一块，
// 整体是一只扁圆的穹顶，正中裹着一个旋。形状先在显卡上烤成一张三维的「离石头面多远」表（ROSE_BAKE，开花时每帧重烤），
// 光追按表里离面多远迈步子找进出的地方（每一步都算十五片瓣的话，软件渲染的浏览器一帧要十几秒、会断）。
uniform highp sampler3D sdf;
uniform mat4 mvpR;   // 石头坐标到裁剪空间（每帧在 onBeforeRender 里填），写交点的深度用
uniform vec3 bLo, bHi;   // 表盖住的那个盒子（开足、合拢都装得下）
${PETAL}
float F(vec3 p) {
  vec3 u = (p - bLo) / (bHi - bLo);
  if (any(lessThan(u, vec3(0.0))) || any(greaterThan(u, vec3(1.0)))) return 0.02 * (bHi.x - bLo.x) + length(max(max(bLo - p, p - bHi), 0.0));
  return texture(sdf, u).r;
}
bool inside(vec3 p) { return all(greaterThan(p, bLo)) && all(lessThan(p, bHi)) && F(p) < 0.0; }
// 交点和法线不从表里来：表是半精度、三线性插值的，差分出来的法线在平刻面上抖（满面细纹、网点），交点在棱上、轮廓上一级级台阶。
// 表只管找到交点附近；最后只对这一格最近的两片瓣（烤表时记下的）解析地算：刻面是平的，沿光线往那块平面上牛顿走一步就落准，法线就是那块平面的
float nearF(vec3 p, out vec3 n) {
  ivec3 c = ivec3(clamp((p - bLo) / (bHi - bLo), 0.0, 0.9999) * vec3(textureSize(sdf, 0)));
  int id = int(texelFetch(sdf, c, 0).g + 0.5), a = id / 16, b = id - 16 * a;
  vec3 na, nb;
  float fa = petalF(rsR[a] * (p - rsO[a]), rsD[a], rsC[a], rsS[a], na), fb = petalF(rsR[b] * (p - rsO[b]), rsD[b], rsC[b], rsS[b], nb);
  n = fa < fb ? na * rsR[a] : nb * rsR[b];   // n * R = Rᵀn：法线从瓣里转回花头坐标
  return min(fa, fb);
}
vec3 shapeN(vec3 p) { vec3 n; nearF(p, n); return n; }
float snap(vec3 o, vec3 d, float t, out vec3 n) {   // 走两步：头一步可能量的是隔壁那块刻面（表在棱上差一格），第二步落到自己那块上
  float cl = 0.01 * (bHi.x - bLo.x);
  for (int k = 0; k < 2; k++) {
    float f = nearF(o + d * t, n), s = dot(d, n);
    if (abs(s) > 0.02) t -= clamp(f / s, -cl, cl);
  }
  return t;
}
float hitShape(vec3 o, vec3 d) {
  vec3 dd = mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6))), t0 = (bLo - o) / dd, t1 = (bHi - o) / dd, tn = min(t0, t1), tf = max(t0, t1);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.0)), b = min(min(tf.x, tf.y), tf.z);
  if (a >= b) return 1e9;
  float mn = 0.002 * (bHi.x - bLo.x), t = a, l = a;   // 按离石头面多远迈步子（打七折，免得迈过薄边），最小一小步
  for (int i = 0; i < 80; i++) {
    float f = F(o + d * t);
    if (f < 0.0) {
      float h = t;
      vec3 n;
      for (int k = 0; k < 6; k++) { float m = 0.5 * (l + h); if (F(o + d * m) < 0.0) h = m; else l = m; }
      return snap(o, d, h, n);
    }
    l = t;
    t += max(0.7 * f, mn);
    if (t > b) break;
  }
  return 1e9;
}
// 从石头里面走出去：只查表（体散射只要知道走多远）。起点常落在石头面上（交点已经解析地落准，表在棱边上可能差一格、说是「外面」），
// 先在表里走进去了才算数，不然光当场又从进来（或刚反回来）的那面出去，满面麻点、瓣边一圈白渣。
float exitLen(vec3 o, vec3 d) {
  float mn = 0.003 * (bHi.x - bLo.x), t = mn, l = 0.0;
  bool in_ = false;
  for (int i = 0; i < 60; i++) {
    vec3 q = o + d * t;
    if (inside(q)) in_ = true;
    else if (in_ && inside(q + d * (5.0 * mn))) { t += 5.0 * mn; l = t; continue; }   // 瓣跟瓣之间不到两格半（两丝上下）的缝当实心：一块石头雕不出那么细的缝，表也分辨不清
    else if (in_) {
      for (int k = 0; k < 6; k++) { float m = 0.5 * (l + t); if (inside(o + d * m)) l = m; else t = m; }
      return t;
    } else if (t > 4.0 * mn) return 0.0;   // 走了两格还没进去：真是从薄边上擦出去
    l = t;
    t += in_ ? max(-0.7 * F(q), mn) : mn;
  }
  return t;
}
float exitShape(vec3 o, vec3 d, out vec3 M) { return snap(o, d, exitLen(o, d), M); }
#endif
// 从石头里面往 d 走，多远出去、出口的外法线
float exitT(vec3 o, vec3 d, out vec3 M) {
#if SHAPE >= 1
  return exitShape(o, d, M);
#else
  float t = hitEllipsoid(o, d).y;
  M = domeN(o + d * t);
  if (d.z < -1e-6) { float tp = -o.z / d.z; if (tp < t) { t = tp; M = vec3(0.0, 0.0, -1.0); } }
  return max(t, 0.0);
#endif
}
#if SHAPE != 3
float exitLen(vec3 o, vec3 d) { vec3 M; return exitT(o, d, M); }
#endif

#if defined(FROST) || defined(KEYIN) || defined(CBASE)
// 亮棚里写 color 的半透明蛋面：光真的在身子里走，平底是磨砂的。主灯的光从弧面折进来，弧面是一只透镜，把光往里收拢。
// x 这一点的光从弧面哪儿进来：先当平顶折进来，倒着走到弧面上，按那儿的法线重折一回，迭代三回就落准。
// 返回照到过 x 的水平面上的照度，按平顶时正着照的照度 kE 算几成：菲涅耳透过 × 弧面那块朝灯多少 ÷ 落到这层上铺开多大（往里收拢，铺得小就亮）
vec2 land(vec2 q, vec3 k, float z) {   // 弧面上 (q, 弧面高) 那点折进来的光落到高 z 的那层水平面上哪儿
  vec3 Q = vec3(q, R.z * sqrt(max(1.0 - dot(q / R.xy, q / R.xy), 0.0))), t = refract(-k, domeN(Q), 1.0 / ior);
  return (Q + t * (z - Q.z) / min(t.z, -1e-3)).xy;
}
float lensIn(vec3 x, vec3 k, out float L, out vec3 u) {
  vec3 P, N;
  u = refract(-k, vec3(0.0, 0.0, 1.0), 1.0 / ior);
  L = 0.0;
  for (int i = 0; i < 3; i++) {
    P = x - u * hitEllipsoid(x, -u).y;
    N = domeN(P);
    if (dot(N, k) < 0.02) return 0.0;   // 那块弧面背着灯：这一点在弧面投下的影子里
    u = refract(-k, N, 1.0 / ior);
  }
  P = x - u * hitEllipsoid(x, -u).y;
  L = length(x - P);
  float h = 0.01 * R.x;
  vec2 f0 = land(P.xy, k, x.z), fx = land(P.xy + vec2(h, 0.0), k, x.z) - f0, fy = land(P.xy + vec2(0.0, h), k, x.z) - f0;
  float c = dot(N, k), T = 1.0 - fresnel(c, -dot(u, N), 1.0, ior);
  // ponytail: 焦散的尖峰封在六倍（这么高的弧顶焦点在底下面，落不到石头里，封顶只防贴边那圈数值抖）
  return min(T * c / max(N.z, 1e-3) / max(abs(fx.x * fy.y - fx.y * fy.x) / (h * h), 1e-3), 6.0);
}
// 主灯照到 x 有几成（乘 kE）。没散过的那束（ed）：灯是一大块，取灯面中心和一圈四个方向，各按透镜收拢、按 σt 减，平均；
// edp 是这束光在 x 散一回、正好散向 v 的几成（按散成漫射光那样算是 1）。翡翠、玉髓的晶粒比波长大，光多半往前散（Henyey–Greenstein，g = HG）：
// 灯在石头后上方，往前散的光不朝相机，没散过的那束在身子里几乎看不见，看得见的是它落到底上的那一汪，和散过一两回、成了漫射的那份。
// 散过的那份（返回值）往前按扩散的 σE 减，减去没散的那份。它多半还往前走，透镜收拢的样子留着；散过几回、走过一段输运自由程 1/((1−g)σs)，
// 方向就忘了，透镜的收拢、弧面边上的影子都被抹平，按平顶折进来算
#define HG 0.5
vec3 keyAt(vec3 x, vec3 kO, vec3 sE, vec3 sT, vec3 v, out vec3 ed, out vec3 edp) {
  vec3 t1 = normalize(cross(abs(kO.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), kO)), t2 = cross(kO, t1), u, ef = vec3(0.0);
  ed = edp = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float a = 1.5707963 * float(i), L;
    vec3 k = i == 0 ? kO : normalize(kO + 0.6 * kR * (cos(a) * t1 + sin(a) * t2));
    float G = lensIn(x, k, L, u), ph = (1.0 - HG * HG) / (4.0 * pow(1.0 + HG * HG - 2.0 * HG * dot(u, v), 1.5));
    // 主灯降到腰线以下时，弧顶聚光逐渐消失，避免把底面背光算成细亮纹。
    G *= smoothstep(-0.16, 0.12, k.z);
    vec3 dir = G * exp(-sT * L);
    ef += G * max(exp(-min(sE, sT) * L) - exp(-sT * L), 0.0);
    ed += dir;
    edp += dir * ph;
  }
  ed *= 0.2; edp *= 0.2;
  vec3 u0 = refract(-kO, vec3(0.0, 0.0, 1.0), 1.0 / ior);
  // 扩散近似把弧顶当平面。灯转到底面一侧时，顶面直射为零。
  // 负入射余弦会让菲涅耳分母过零，整块石头突然过曝。真实弧面仍由上面的五束光计算。
  float cosTop = max(kO.z, 0.0);
  float Ls = exitLen(x, -u0), G0 = (1.0 - fresnel(cosTop, -u0.z, 1.0, ior)) * cosTop;
  vec3 sS = max(sT - sE * sE / (3.0 * max(sT, vec3(1e-4))), 0.0);   // 散射系数（σE² = 3σa·σt 倒回去）
  return mix(0.2 * ef, G0 * max(exp(-min(sE, sT) * Ls) - exp(-sT * Ls), 0.0), 1.0 - exp(-(1.0 - HG) * sS * Ls));
}
#endif
#ifdef CBASE
// 白底座上贴着平底 x 这一点照到多少光（照度）：都是穿过石头下来的。主灯经弧面这只透镜收拢、按路上的吸收减（keyAt 的 ed，乘 kE）；
// 棚顶的匀光（Eup，主灯已拆出去，照 FROST）往上走到弧面那段减。玻璃体的体色、雾都可能是零：这里只有乘、指数，没有除
vec3 standE(vec3 x, vec3 kO, vec3 Eup, vec3 up) {
  vec3 sT = sigA + haze, ed, edp;
  keyAt(x, kO, sqrt(3.0 * sigA * sT), sT, vec3(0.0, 0.0, 1.0), ed, edp);
  return kE * ed + Eup * exp(-sT * exitLen(x, up));
}
#endif
#ifdef FROST
// 身子里 x 这一点散向 v 的光（乘 hz、乘路长）：主灯没散过的那束按相函数散一回，散过的、棚顶的匀光按漫射算（棚顶的光四面来，平均下来是各向同性的四分之一）
vec3 frostVol(vec3 x, vec3 kO, vec3 Eamb, vec3 Ek, vec3 alb, vec3 sE, vec3 sT, vec3 up, vec3 v) {
  vec3 ed, edp, es = keyAt(x, kO, sE, sT, v, ed, edp);
  float lu = exitLen(x, up);
  vec3 ad = exp(-sT * lu), a = exp(-min(sE, sT) * lu);
  return Ek * (edp + alb * es) + Eamb * (0.25 * ad + max(a - ad, 0.0));
}
// 磨砂底从里面看反回去多少：散开的光撞到底上，过了临界角的那六成在界面上内反射，按 FROST 那么多算；
// 从空气里折进来、一路没散的光都在临界角里面，撞到毛面多半透出去落进丝绒，只背散回来一小份。蛋面底是细磨的，散射瓣窄、多半往前，
// 背散的比粗磨的毛玻璃（百分之四五）少得多，取 BACK。再多，冰种底上就是一层灰白，像磨砂玻璃
#define BACK 0.008
vec3 frostBase(vec3 x, vec3 kO, vec3 Eamb, vec3 Ek, vec3 alb, vec3 sE, vec3 up, vec3 sT) {
  vec3 ed, edp, es = keyAt(x, kO, sE, sT, vec3(0.0, 0.0, 1.0), ed, edp);
  float lu = exitLen(x, up);
  vec3 ad = exp(-sT * lu), a = exp(-min(sE, sT) * lu);
  return Ek * (BACK * ed + FROST * alb * es) + Eamb * (BACK * ad + FROST * max(a - ad, 0.0));
}
#endif

// ---- 噪声
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }

#ifdef ZONES
// 分色（和 gems.js 刻面那份一样）：条带沿 x 排，芯皮绕 z 轴一圈圈（西瓜碧玺切成蛋面，从顶上看就是粉芯绿皮）
uniform vec3 zS[18];
uniform float zB[17];
uniform int nZ;
uniform float zW;
float ramp(float x) {
  if (zW < 1e-5) return max(x, 0.0);
  float h = 0.5 * zW;
  return x <= -h ? 0.0 : x >= h ? x : (x + h) * (x + h) / (2.0 * zW);
}
#if ZONES == 1
float zoneDepth(vec3 o, vec3 d, float T, int k) {
  float s0 = o.x, v = d.x;
  if (abs(v) < 1e-4) {
    float s = zS[0][k];
    for (int i = 0; i < 17; i++) {
      if (i >= nZ - 1) break;
      s += (zS[i + 1][k] - zS[i][k]) * (zW < 1e-5 ? step(zB[i], s0) : clamp((s0 - zB[i]) / zW + 0.5, 0.0, 1.0));
    }
    return s * T;
  }
  float s1 = s0 + v * T, I = zS[0][k] * (s1 - s0);
  for (int i = 0; i < 17; i++) {
    if (i >= nZ - 1) break;
    I += (zS[i + 1][k] - zS[i][k]) * (ramp(s1 - zB[i]) - ramp(s0 - zB[i]));
  }
  return I / v;
}
#else
float chord(vec3 o, vec3 d, float T, float Rr) {
  float a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), c = dot(o.xy, o.xy) - Rr * Rr;
  if (a < 1e-8) return c < 0.0 ? T : 0.0;
  float h = b * b - a * c;
  if (h <= 0.0) return 0.0;
  h = sqrt(h);
  return max(0.0, min((-b + h) / a, T) - max((-b - h) / a, 0.0));
}
float zoneDepth(vec3 o, vec3 d, float T, int k) {
  float I = zS[nZ - 1][k] * T;
  for (int i = 0; i < 2; i++) {
    if (i >= nZ - 1) break;
    float L = zW < 1e-5 ? chord(o, d, T, zB[i])
      : (chord(o, d, T, zB[i] - 0.5 * zW) + chord(o, d, T, zB[i]) + chord(o, d, T, zB[i] + 0.5 * zW)) / 3.0;
    I += (zS[i][k] - zS[i + 1][k]) * L;
  }
  return I;
}
#endif
vec3 zoneTau(vec3 o, vec3 d, float T) { return vec3(zoneDepth(o, d, T, 0), zoneDepth(o, d, T, 1), zoneDepth(o, d, T, 2)); }
#endif

#ifdef GLITTER
// 片子（和 gems.js 刻面那份同一段，见 glitter.js）：日长石切成蛋面，赤铁矿、铜片照样一片片对着灯闪
${GLITTER_GLSL}
#ifdef GBLUR
uniform vec2 gB;        // 片面不是镜面（片子小、面上起伏）：反光糊开几弧度、取环境图第几级
#endif
#endif

#ifdef SILK
// 丝：猫眼、星光那种极细极密的平行针，一根根看不清，合起来像一层介质（躺在底面里，组和组差 180°/SILK）。
// 光打到针上，顺着针的分量不变、横着的镜反：视线 d 和灯照进石头的方向 t 满足 (d + t)·A = 0 才反得进眼睛，
// 弧面把各处的视线弯得不一样，满足的点连起来就是一道亮线：一组针是猫眼，三组交成六道星线。几盏灯就有几颗星。
uniform vec4 sP;         // 一格多大、针的半径、几成的格里有针、一截多长（厘米）
uniform vec4 sD;         // 相邻两组针差几度（弧度；三组 60°、两组 90°，透辉石这种单斜的两组斜交 73°）、各组针有多少（倍）
uniform float sGain;
uniform float sTurn;      // 这颗的星线整个转多少（弧度；标准样是 0，gems.js 的 own 按号给）
uniform vec3 sK;         // 丝散回四周光那层按哪间的照度：带丝的那间身子照 ring、这层照 star（studio.js 的 silkOf），别的间是 1
uniform vec4 lt[18];     // 灯：方向（世界坐标）、角半径（弧度）
uniform vec3 lc[18];     // 灯在这个方向上的照度
uniform int nLt;
#ifdef BODY
uniform vec3 sW;         // 虎眼石：纤维弯多少（弧度）、一弯多长（厘米）、排得多乱（弧度）
#endif
#ifndef KW
#define KW 0.25   // 灯面投到一个方向上的 σ 是角半径的一半；silk.lamp 写小，亮带照一盏小灯算（和田玉猫眼）
#endif
vec3 silkBandA(vec3 d, vec3 N, vec3 A, float kw, float sp, float soft) {
  vec3 L = vec3(0.0);
  mat3 toObj = transpose(mat3(modelMatrix));
  float da = dot(d, A), sa = sqrt(max(1.0 - da * da, 0.0));
  for (int i = 0; i < 18; i++) {
    if (i >= nLt) break;
    vec3 lo = normalize(toObj * lt[i].xyz);
    if (dot(lo, N) <= 0.0) continue;
    vec3 t = refract(-lo, N, 1.0 / ior);
    float s = sqrt(kw * lt[i].w * lt[i].w + sp), x = dot(d + t, A);   // 灯的大小，加上针排得不齐（约 1.4°）
    L += 0.5 * lc[i] * exp(-0.5 * x * x / (s * s)) / (2.5066 * s * max(sa, 0.15)) * (soft > 0.0 ? smoothstep(0.0, soft, dot(lo, N)) : 1.0);   // soft：弧面快背着灯的那圈慢慢暗下去（菲涅耳透得少），不一刀切
  }
  return L;
}
#ifndef BODY
// 透光、半透明身子里的丝（星光、猫眼）：x 这一点的针把灯反到视线 d 上多少。
// 灯从哪儿进来：先从 x 朝灯直着找到弧面，按那儿的法线折进来，再顺着折进来的方向倒回去找一回。照到 x 的光从朝灯的那片弧面进来，
//   不是从视线进来那一点（那一点背着灯也照得到：星线伸到腰边，不在弧面背灯的地方齐齐截断）；路上按身子和丝吃掉的减（ext）。
// 亮带宽窄：灯面投到一个方向上的 σ 是角半径的一半，折进石头再小 n 倍；针排得不齐（约 0.7°：金红石针顺着晶格长，排得很齐）；一个像素在视线上扫过多宽（silkAA，免得细线起锯齿）。
// 镜面的细圆柱在跟针垂直的那个面里往回散得多：偏折 θ 的光按 sin(θ/2) 分（原路弹回最多，擦边往前几乎没有）。
// 除了齐齐镜反成星线、眼线的那份，还有一份（sMis）在针和针之间、歪着的针上弹过几回，方向乱了：
//   猫眼（一组针）：歪着的针照样是细圆柱，顺着针的那个分量不变，只是针的取向散开约 20°（SMW）。所以这份是眼线两侧一条宽而柔的丝光，
//   猫眼的丝极密，这份光在针之间弹的不止一回，单弹一回的估计偏少，乘 MILK（照侧光下远灯那半饱和压到四成以下、靠灯那半留六成量的；再亮宽带漫过靠灯那半，两半一样白），
//   中心就在眼线上：正光时眼线在正中，宽带左右一样；灯打在一侧时，光顺着针往远灯那边走，眼线连同宽带被推到远灯那半，
//   那半边一片乳白，靠灯那半丝不往眼睛里反，只剩身子散出来的蜜色（牛奶和蜂蜜，转过来就换边；Skyjems 宝石百科、PriceScope 拿手电照的教程都是这个方向）。
//   星光（三组、两组）不这么算，照旧当四下散开，往回散得多（灯光进来和视线回去夹角 θ，sin(θ/2)）：几组宽带叠起来是细星底下又一颗软的大星，读成一块星形的光斑
float silkAA;
const float sMis = 0.6, SMW = 0.35, MILK = 3.0;
// 进光的方向在这段路的平均深度 xm 上找一回，整段都用它；各点只按自己进来那截路吃掉多少。各点各找一回的话，弧面这只透镜把深浅不同的点
//   折成差一点的方向，三个取样点各成一条线，眼线劈成两三道（真石头里是连着的，只把线展宽一点）
float silkWeight(int j) {
#if SILK == 6
  return 1.0;   // 两套各三个方向，权重相同
#else
  return sD[j + 1];
#endif
}
vec3 silkLit(vec3 x, vec3 xm, vec3 d, vec3 ext) {
  vec3 L = vec3(0.0);
  mat3 toObj = transpose(mat3(modelMatrix));
  for (int i = 0; i < 18; i++) {
    if (i >= nLt) break;
    vec3 lo = normalize(toObj * lt[i].xyz), M, M2, t = -lo;
#if defined(SATIN_BASE) && SHAPE == 0
    // 先在完整椭球上求入射点，再按灯落在腰边的覆盖率衰减。迭代中途切换到平底法线
    // 会把斜看的猫眼光带截断，留下一道直缝。
    for (int k = 0; k < 2; k++) {
      M = domeN(xm - t * hitEllipsoid(xm, -t).y);
      t = refract(-lo, M, 1.0 / ior);
    }
    float ci = dot(lo, M), l = hitEllipsoid(x, -t).y;
    float coverLight = smoothstep(-0.10, 0.15, (x.z - t.z * l) / R.z);
    if (ci <= 0.0 || coverLight <= 0.0) continue;
#else
    for (int k = 0; k < 2; k++) { exitT(xm, -t, M); t = refract(-lo, M, 1.0 / ior); }
    float ci = dot(lo, M), l = exitT(x, -t, M2);
    if (M.z < -0.9 || M2.z < -0.9 || ci <= 0.0) continue;   // 磨砂的底挡着、灯在这片弧面背后
    float coverLight = 1.0;
#endif
    vec3 E = lc[i] * coverLight * (1.0 - fresnel(ci, -dot(t, M), 1.0, ior)) * exp(-ext * l);
    float s2 = 0.25 * lt[i].w * lt[i].w / (ior * ior) + 0.00015 + silkAA * silkAA, wS = 0.0;
#ifdef STAR_FALLOFF
    // 两束折射光在针所在的平面里越接近反向，越靠近星心。离开交点，星线往两端衰减。
    vec2 delta = d.xy + t.xy;
    float dev = dot(delta, delta);
    float falloff = 0.31 + 2.10 / (1.0 + 16.0 * dev);
    // 同一对折射方向同时满足各组丝的条件，交点聚光，外面留散射晕。
    L += E * (440.0 * exp(-1450.0 * dev) + 8.0 * exp(-80.0 * dev));
    s2 *= 0.46;
#if SILK != 6
    E *= exp(-0.115 * (ext - min(ext.r, min(ext.g, ext.b))));
#endif
#endif
    for (int j = 0; j < SILK; j++) {
      float th = 1.5707963 + sTurn + float(j) * sD.x;
      vec3 A = vec3(cos(th), sin(th), 0.0), tp = t - A * dot(t, A), rp = -d + A * dot(d, A);
      float da = dot(d, A), xx = dot(d + t, A);
      float back = sqrt(max(0.5 - 0.5 * dot(tp, rp) / max(length(tp) * length(rp), 1e-4), 0.0));
      vec3 starLight = E;
      float variance = s2;
#if SILK == 6
      // 泰国黑星蓝宝的双星：银白、浅金各六射，交错 30°。
      starLight *= 1.65;
      starLight *= j % 2 == 0 ? vec3(0.92, 0.96, 1.0) : vec3(1.0, 0.78, 0.44);
#elif defined(EYE) && SILK == 2
      if (j == 1) variance *= 3.5;   // 月光石第二组宽些，按展宽后的分布归一
#endif
      float dist2 = xx * xx / variance, line = exp(-0.5 * dist2);
#ifdef STAR_FALLOFF
      // 少量方向稍散的针给锐线一层软边。按展宽后的面积分配亮度。
      line = falloff * (0.84 * line + 0.065 * exp(-0.04 * dist2));
#endif
      L += starLight * (silkWeight(j) * (1.0 - sMis) * back * 0.5 * line * inversesqrt(variance) / (2.5066 * max(sqrt(max(1.0 - da * da, 0.0)), 0.15)));
#if SILK == 1
      L += E * (MILK * silkWeight(j) * sMis * back * 0.5 * exp(-0.5 * xx * xx / (SMW * SMW)) / (2.5066 * SMW * max(sqrt(max(1.0 - da * da, 0.0)), 0.15)));   // 乱针那份：同一条眼线，宽 SMW
#endif
      wS += silkWeight(j);
    }
#if SILK != 1
    L += E * (wS * sMis * sqrt(max(0.5 + 0.5 * dot(t, d), 0.0)) / 3.1415927);   // 散开的那份：t·(−d) = −1 是原路弹回
#endif
  }
  return L;
}
#endif
#endif
#ifdef PHANTOM
// 幽灵水晶的影子（和 gems.js 刻面那段同一份）：隔着光滑的弧面直接看进去，一座座叠着的小山
#ifndef SILK
uniform vec4 lt[18];
uniform vec3 lc[18];
uniform int nLt;
#endif
${PHANTOM_GLSL}
#endif
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 x) { return 0.55 * noise(x) + 0.3 * noise(x * 2.03 + 5.1) + 0.15 * noise(x * 4.1 + 9.7); }
#if defined(LABRADOR) || (defined(VEIN) && defined(FROST))
// 顺着视线取的那几个点，每个点管一截路（fStep：这截路的方向和长）。纹、畴在这截路上扫过多宽，边就软开多宽（盒式平均），
// 几个点各自的边首尾接成一道渐变；不软开的话斜着看进去，几个点的边错开成一级级台阶。取样循环外是 0
vec3 fStep = vec3(0.0);
#endif
#ifdef TRANS
vec3 sT, cT, nT;   // 见 main 里 TRANS 那段
vec3 deep(float l, vec3 sE) { return nT * ((1.0 - cT) * exp(-sT * l) + cT * exp(-sE * l)); }   // 顺着光走进去 l 深，这儿的光有入射的几成
#if defined(VLAYER) || defined(STAIN)
// 带纹的（VLAYER）：deep 的三个数换成这一层自己的（式子跟 main 里按本色算的那三行一样）。按本色算的话，本色红光反照率高（cT 是 3、1 − cT 是 −2），
// 吸收多的亮层、暗层衰减得比本色快，3e^(−σE·l) − 2e^(−σT·l) 走几百微米就成了负数，红光被减没了，粉底上的白带、红带都渲成青蓝
void prof(vec3 sA, float hz) {
  sT = sA + hz;
  vec3 a = hz / max(sT, vec3(1e-4)), q = sqrt(3.0 * (1.0 - a));
  cT = mix(vec3(0.0), min(3.0 * a / max(3.0 * a - 2.0, 1e-4), vec3(3.0)), step(0.6667, a));
  nT = (1.0 / (1.0 + q)) / (0.5 + cT * (1.0 / (1.0 + q) - 0.5));
}
#endif
#endif
#ifdef MOTTLE
// 半透明的身子不是一块平涂：致色的离子和散光的棉絮（晶粒间的缝、细小包体）各处多一点少一点，翡翠里还顺着一个方向拉成丝（色根）。
// 两层慢慢变的噪声：一层管这一点的吸收乘几（颜色浓淡），一层管雾乘几（棉多棉少）；seed 挪开，每颗不一样
#ifdef STAIN
// 次生色（红翡）：红是赤铁矿后来顺着晶粒边界和细裂渗进去的，一片片云雾样，挨着细裂深一点，整块还朝原石风化皮那边慢慢变浓。
// 纹定在料里：云顺着细裂的方向（近乎竖着）拉长，浓淡朝一个近乎水平的方向过渡。云要是在竖直方向起伏得跟横里一样快，
// 糖塔四个陡斜面上同一高度那一圈就取到同一段云，俯看切出一圈圈套着的方框（跟等高线一个道理）
vec2 mottle(vec3 p) {
  vec3 r = p + seed * vec3(0.71, 0.37, 0.53);
  vec3 h = normalize(vec3(-stA.y, stA.x, 0.0));   // 裂面里横着的那个方向：云顺着裂面摊成一片片，裂面内横里再拉长一倍（只顺着 stA 拉长的话，俯看切出一团团圆斑）
  vec3 q = (r - stA.xyz * dot(r, stA.xyz) * (1.0 - 1.0 / mot.z) - h * dot(r, h) * 0.5) / mot.y;
  float n = noise(q * 0.5 + 3.3), crk = pow(1.0 - abs(2.0 * n - 1.0), 8.0);   // 细裂：噪声过 0.5 的那层面，顺着裂拉长，成一片片近乎竖着、弯弯曲曲的面
  float c = 2.0 * mot.x * (2.0 * fbm(q) - 1.0 + stn.w * dot(p, stn.xyz) + stA.w * (crk - 0.15));
  // 浓淡软收在 0.55–1.65 倍之间：浓处是深红褐，不往黑里沉；淡处光钻得深、从底下漏掉，再淡就发灰，真红翡淡处是发白发黄的底子
  c = 0.6 * tanh(min(c, 0.0) / 0.6) + 0.5 * tanh(max(c, 0.0) / 0.5);
  return exp(vec2(c, mot.x * 1.4 * (2.0 * fbm(q * 1.3 + 7.7) - 1.0)));
}
#else
vec2 mottle(vec3 p) {
  vec3 q = (p + seed * vec3(0.71, 0.37, 0.53)) / mot.y * vec3(1.0 / mot.z, 1.0, 1.0);
  return exp(mot.x * vec2(2.0 * fbm(q) - 1.0, 2.0 * fbm(q * 1.3 + 7.7) - 1.0) * vec2(2.0, 1.4));
}
#endif
#endif
#ifdef VEIN
// 纹：石头是一层层、一团团长出来的，纹长在石头里面（三维的），弧面切到哪儿就露出哪儿，条带顺着弧面弯过去。
// 每一点先按纹算出是哪种身子：本色（sigA、haze）之外另有三种（vS、vH：亮的、暗的、第三种），按几成掺，再交给 mottle 起伏
uniform vec3 vS[3];
uniform vec3 vH;
uniform vec4 vB;       // 带：一条多宽（厘米）、几成是亮带、几成是暗带、带边最软多少（一条带宽的几成）
uniform vec4 vD[6];    // 葡萄状：核在哪、先长了多少（厘米）；层状：[0] 层的法线和挪开多少、[1] 顺着层的方向；斑、条纹：[0] 拉长的方向
uniform int nV;        // 葡萄状：几个核
uniform vec4 vX;       // 各型自己的几个数（见各型）
uniform vec4 vG;       // 紫外灯下本色和那三种各发几成光（青金石只有方解石发光）
#ifndef VFINE
#define VFINE 1.0
#endif
float lev(float i) {   // 第 i 条带：亮（1 上下）、暗（0 上下）还是本色（0.5 上下）
  float h = hash13(vec3(i, seed, 3.1)), k = hash13(vec3(i, seed, 8.7));
  return h < vB.y ? 0.75 + 0.25 * k : h < vB.y + vB.z ? 0.25 * k : 0.4 + 0.2 * k;
}
// 长到 u（厘米）那一层：切成一条条宽窄不一的带，相邻两条之间的边有的利、有的晕（最利也有一个半像素宽，免得起锯齿）。返回亮的、暗的各掺几成
vec2 bands(float u, float px) {
  float x = u / vB.x;
  x += 1.2 * (noise(vec3(x * 0.21, seed, 0.5)) - 0.5);   // 带宽不一：有的地方挤、有的地方松
  float i = floor(x), f = fract(x), e = min(max(vB.w * hash13(vec3(i, seed, 5.3)), 1.5 * px / vB.x), 0.9);
  float v = mix(lev(i), lev(i + 1.0), smoothstep(1.0 - e, 1.0, f));
  float fl = fract(x * 4.0 + 0.3 * i);   // 一条带里还有一丝丝更细的纹（孔雀石、玛瑙都是一薄层一薄层地长）：细到一个像素以下就不画
  v += VFINE * vB.w * 0.2 * (smoothstep(0.0, 0.5, fl) - smoothstep(0.5, 1.0, fl) - 0.5) * (1.0 - smoothstep(0.5, 1.0, 4.0 * px / vB.x));
  v = clamp(v, 0.0, 1.0);
  return vec2(max(2.0 * v - 1.0, 0.0), max(1.0 - 2.0 * v, 0.0));
}
float line(float e, float wd, float px) { float r = max(wd, 0.5 * px); return min(wd / r, 1.0) * (1.0 - smoothstep(r - 0.5 * px, r + 0.5 * px, e)); }   // 离线心 e、半宽 wd 的一道线盖住几成（边上软一个像素；比像素还细就按占几成淡下去）
vec3 warp(vec3 p, float s) { return vec3(noise(p / s), noise(p / s + 11.0), noise(p / s + 23.0)) - 0.5; }
#if VEIN == 3 || VEIN == 6
// 三维 Voronoi：这一点离最近的格壁多远（格的单位）、在哪一格。先找最近的点，再量到它跟每个邻居之间那面中垂面的距离
float cellEdge(vec3 x, out vec3 id) {
  vec3 n = floor(x), f = fract(x), mg = vec3(0.0), mr = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k)), r = g + 0.1 + 0.8 * hash33(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  id = n + mg;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = mg + vec3(float(i), float(j), float(k)), r = g + 0.1 + 0.8 * hash33(n + g) - f;
    if (dot(r - mr, r - mr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return md;
}
#endif
vec3 veinW(vec3 p, float px) {   // 亮的、暗的、第三种各掺几成
  p += seed * vec3(0.731, 0.377, 0.533);
#if VEIN == 1
  // 葡萄状（孔雀石）：几个核排在石头一侧的外面，壳一层层往外包；离最近那个核多远就是长到第几层，两个核的壳碰头的地方挤出尖角。
  // 切料顺着生长方向下刀（垂直于壳），带子最多：壳面竖着穿过石头，只随横里的位置变。壳要是斜着躺，弧面总有一处跟壳相切，
  // 那儿切出一圈圈闭合的椭圆，像眼睛；竖着的壳只在底边相切，石头上只有一段段弧。壳面慢慢起伏（vX.x 多深、vX.y 一团多大），
  // 壳的厚薄一大片一大片地变（vX.z 多少、vX.w 一片多大）：起伏都比带子本身缓，挤不出闭合的圈
  vec2 q = p.xy + vX.x * warp(vec3(p.xy, 0.0), vX.y).xy;
  float f = 1e3;
  for (int i = 0; i < 6; i++) { if (i >= nV) break; f = min(f, (length(q - vD[i].xy) - vD[i].w) * vD[i].z); }   // z：这个核长得快慢（带子宽窄跟着变）
  return vec3(bands(f + vX.z * (fbm(vec3(p.xy, 0.0) / vX.w) - 0.5), px), 0.0);
#elif VEIN == 2
  // 层状（缟玛瑙、菱锰矿）：一层层大致平行（法线 vD[0]），层面慢慢起伏（vX.z 多深、vX.w 一团多大）；
  // 菱锰矿的层还顺着 vD[1] 打成锯齿（vX.x 齿多深、vX.y 一个齿多长），一层层跟着同一个齿形走，齿的深浅慢慢变
  float s = dot(p, vD[1].xyz) / vX.y + 1.6 * fbm(p / vX.y * 0.35 + 2.0), z = abs(fract(s) - 0.5) * 2.0;
  float u = dot(p, vD[0].xyz) + vD[0].w + vX.x * z * (0.3 + 1.4 * fbm(p / (3.0 * vX.y) + 4.0)) + vX.z * (fbm(p / vX.w + 9.0) - 0.5);
#ifdef FROST
  // 透光的：这个取样点管的那截路走过几层（层面起伏大，按两头的层号差量，不按法线投影），带边至少软开这么宽
  vec3 p2 = p + fStep;
  float s2 = dot(p2, vD[1].xyz) / vX.y + 1.6 * fbm(p2 / vX.y * 0.35 + 2.0), z2 = abs(fract(s2) - 0.5) * 2.0;
  float u2 = dot(p2, vD[0].xyz) + vD[0].w + vX.x * z2 * (0.3 + 1.4 * fbm(p2 / (3.0 * vX.y) + 4.0)) + vX.z * (fbm(p2 / vX.w + 9.0) - 0.5);
  px = max(px, abs(u2 - u) / 1.5);
#endif
  return vec3(bands(u, px), 0.0);
#elif VEIN == 3
  // 网（铁线绿松石）：绿松石是一颗颗小团结在一起的，团跟团的缝里填着褐铁矿：三维的格子，离格壁近的是网。
  // 格子大小不一（vX.x 一格多大，有的大格里再分一回）；线宽顺着一团慢慢变的噪声粗粗细细（vX.y 线宽，vX.z 粗细一段多长），粗处连成一小块；
  // 网边上一圈褐铁矿洇开的浅褐（vX.w 多宽）
  vec3 q = p / vX.x;
  q += 0.22 * warp(q, 0.8);
  vec3 id;
  float g = fbm(p / vX.z), wd = vX.y * (0.2 + 3.2 * g * g * g), e = cellEdge(q, id) * vX.x;
  float m = line(e, wd, px), h = (1.0 - smoothstep(wd, wd + vX.w * g, e)) * smoothstep(0.5, 2.0, wd / vX.y);   // 洇开的那圈只在粗线边上
  if (hash13(id + 4.1) < 0.4) m = max(m, line(cellEdge(q * 2.2 + 5.0, id) * vX.x / 2.2, wd * 0.6, px));   // 有的大格里再分一回：细线到大格的壁上为止，网是闭的，不留伸出去的线头
  return vec3(0.0, m, 0.5 * h * (1.0 - m));
#elif VEIN == 4
  // 斑（青金石里的方解石）：白的一丝丝、一片片，顺着 vD[0] 拉长 vX.y 倍；vX.x 一片多大，vX.z 门槛（越高白越少），vX.w 边多软
  vec3 q = p / vX.x, a = vD[0].xyz;
  q -= a * dot(q, a) * (1.0 - 1.0 / vX.y);
  q += 0.6 * warp(q, 1.5);
  float b = fbm(q * 0.45 + 3.0) + 0.25 * fbm(q * 2.3);
  return vec3(smoothstep(vX.z, vX.z + vX.w, b), 0.0, 0.0);
#elif VEIN == 6
  // 水波光（海纹石）：底是蓝的，白网是一道道软边的光，像太阳照在池底。格子先揉一回再量离格壁多远，壁弯弯绕绕；
  // vX.x 一格多大、vX.y 光带多宽（格的几成）、vX.z 揉得多狠、vX.w 断多少。带子有宽有窄，窄到没有就断开，网不闭合；外头再罩一层淡的白雾
  vec3 q = p / vX.x, id;
  q += vX.z * warp(q, 1.1) + 0.35 * vX.z * warp(q, 0.4);
  float e = cellEdge(q, id), g = fbm(q * 0.6 + 31.0), wd = vX.y * max(3.2 * (g - vX.w), 0.0);
  float m = exp(-e * e / max(wd * wd, 1e-4)) * smoothstep(0.0, 0.35 * vX.y, wd);
  return vec3(clamp(0.92 * m + 0.22 * smoothstep(0.45, 0.8, fbm(q * 0.9 + 7.0)), 0.0, 1.0), 0.0, 0.0);
#elif VEIN == 7
  // 墨脉（黑脉蔷薇辉石）：氧化锰顺着一道道裂隙渗进去。裂隙是几张立着的面（vD[i]：法线和挪开多少，veinOf 排好），慢慢地弯（vX.x 一道弯多大）；
  // 前几道是主脉，末两道细，斜着穿过去。粗细顺着脉一段段变（vX.y 最粗、vX.z 一段多长），细到没有就断开；vX.w 粗脉边上洇开的褐多宽。
  // 面都立着、都穿过石头的底，切在蛋面上是从腰走到腰的长线：围不成小圈，也鼓不成带尾巴的墨块（拿格壁当脉这两样都会出）
  vec3 q = p - seed * vec3(0.731, 0.377, 0.533) + vX.x * (0.5 * warp(p, 1.6 * vX.x) + 0.07 * warp(p, 0.35 * vX.x));   // 面定在石头上：把开头按号挪开的那一下减回去，噪声照旧用挪过的
  float m = 0.0, s = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= nV) break;
    float e = abs(dot(q, vD[i].xyz) + vD[i].w), g = smoothstep(0.3, 0.75, fbm(p / vX.z + 7.3 * float(i)));
    float w = (i < nV - 2 ? 1.0 : 0.45) * vX.y * smoothstep(0.0, 0.3, g) * (0.3 + 0.7 * g * g);
    m = max(m, line(e, w, px));
    s = max(s, (1.0 - smoothstep(w, w + vX.w * (0.3 + g), e)) * smoothstep(0.3, 0.8, g));
  }
  return vec3(0.0, m, 0.7 * s * (1.0 - m));
#elif VEIN == 8
  // 十字（空晶石）：红柱石长的时候把炭质往四条棱上推，横截面上留下一个黑十字。两张立着的面穿过石头的轴、互相垂直（vD[0]、vD[1]，w 里是石头的半长），
  // 稍稍弯一点（vX.x，厘米）；臂在正中 vX.y 宽（厘米），到石头边上是正中的 vX.z 倍，一路粗粗细细；vX.w 臂边上洇开的那圈多宽（厘米）。只有两张面，围不成圈
  vec3 q = p - seed * vec3(0.731, 0.377, 0.533) + vX.x * warp(p, 0.3);
  vec2 uv = vec2(dot(q, vD[0].xyz), dot(q, vD[1].xyz));
  float wd = vX.y * mix(1.0, vX.z, smoothstep(0.0, 1.0, length(uv) / vD[0].w)) * (0.75 + 0.5 * fbm(p / 0.08)), e = min(abs(uv.x), abs(uv.y));
  float m = max(line(e, wd, px), 1.0 - smoothstep(-0.5 * px, 0.5 * px, 0.7071 * (abs(uv.x) + abs(uv.y)) - 2.2 * vX.y));   // 正中一小块菱形的黑心，四个角顺着臂
#ifdef VARMS
  e = min(abs(uv.x), min(abs(0.5 * uv.x + 0.8660254 * uv.y), abs(0.5 * uv.x - 0.8660254 * uv.y)));   // 达碧兹：面换成三张、互成 60 度，六条臂在正中碰头，不另画黑心
  m = line(e, wd, px);
#endif
  return vec3(0.0, m, 0.7 * (1.0 - smoothstep(wd, wd + vX.w, e)) * (1.0 - m));
#else
  // 条纹长石（天河石）：微斜长石里析出的钠长石，一道道薄薄的透镜，大致平行（法线 vD[0]），顺着 vD[1] 断断续续。
  // vX.x 两道隔多远、vX.y 最宽多宽、vX.z 一段多长；比一个像素还细的按占几成淡下去
  vec3 q = p + 0.004 * warp(p, 0.03), b = cross(vD[0].xyz, vD[1].xyz);
  float u = dot(q, vD[0].xyz) / vX.x, i = floor(u), c = 0.2 + 0.6 * hash13(vec3(i, seed, 1.0));
  float m = smoothstep(0.55, 0.72, fbm(vec3(dot(q, vD[1].xyz) / vX.z, i * 1.37, dot(q, b) / vX.z)));
  return vec3(line(abs(fract(u) - c) * vX.x, vX.y * (0.3 + 0.7 * hash13(vec3(i, seed, 2.0))) * m, px), 0.0, 0.0);
#endif
}
// 几种身子掺在一起：纹的边、比像素还细的线，是一个像素里几种身子各占几成，看过去是各自的颜色按面积掺（不能把吸收直接掺：
// 天蓝掺褐，红光、蓝光都被吃掉，掺出来是绿的）。所以按各自反回多少光（跟 gems.js 倒推颜色同一个式子）掺，再倒回吸收
vec3 albR(vec3 a) { vec3 q = sqrt(3.0 * (1.0 - a)); return a * exp(-q) / (1.0 + q); }
vec3 bodyR(vec3 sA, float hz) { return albR(hz / max(sA + hz, vec3(1e-4))); }
void vein(vec3 p, float px, inout vec3 sA, inout float hz) {
  vec3 w = veinW(p, px);
  float b = 1.0 - w.x - w.y - w.z, h = hz * b + dot(vH, w);
  if (b > 0.999) return;
  vec3 R = b * bodyR(sA, hz) + w.x * bodyR(vS[0], vH.x) + w.y * bodyR(vS[1], vH.y) + w.z * bodyR(vS[2], vH.z), lo = vec3(1e-3), hi = vec3(1.0);
  for (int i = 0; i < 14; i++) { vec3 m = 0.5 * (lo + hi), up = step(albR(m), R); lo = mix(lo, m, up); hi = mix(m, hi, up); }
  sA = h * (1.0 - lo) / lo;
  hz = h;
}
#endif
#ifdef GRAIN
// 不透光的颗粒（青金石里的黄铁矿、碧玉里的铬铁矿）：石头里一格一格，有的格里有一粒小球；粒多粒少跟着一团慢慢变的噪声，多的地方聚成一小撮。
// 弧面磨过去，切开的那几粒跟身子一起抛平，是一面面小镜子：金属的反光，grC 是正着看反几成（各色），斜着看按 Schlick 往全反走；
// 硬的粒磨得比身子慢，抛完略凸出来一点，面是圆鼓的，每粒还各歪一点：一粒上总有一小处对着灯，转着看一粒粒轮流亮。
// 埋在身子里的粒挡住后面的光，半透明的身子里是一个个暗点
uniform vec3 grC;
uniform vec4 grP;      // 一格多大（厘米）、粒多大（格的几成）、几成的格有粒、一撮多大（厘米）
uniform vec4 grT;      // 每粒歪多少（弧度）、凸多少（粒边上法线歪多少）、反光糊开多宽、取环境图哪一级
uniform float grR;     // 粒面多毛：几成的光是四下照来的光漫反回来的
vec3 gq;               // 切开的那粒：这一点离粒心多远（粒半径的几成）
bool grainIn(vec3 c, out vec3 ctr, out float r) {
  float k = smoothstep(0.45, 0.8, noise(c * grP.x / grP.w + seed * vec3(0.37, 0.91, 0.53)));
  r = grP.y * (0.35 + 0.65 * hash13(c + 2.71));
  ctr = c + 0.5 + (0.5 - r) * (2.0 * hash33(c + 9.31) - 1.0);   // 整粒落在自己这一格里
  return hash13(c + 5.17) < grP.z * (0.15 + 4.0 * k);
}
// 视线从 o 往 d 走 T 那么远碰到的第一粒：多深（o 就在粒里是 0，没碰到是 −1）、占这个像素几成、哪一格。比像素小的粒按占几成算（跟亮片一样）
float grain(vec3 o, vec3 d, float T, float px, out float w, out vec3 id) {
  w = 0.0; id = vec3(0.0);
  vec3 p = o / grP.x, c = floor(p), sd = sign(d), inv = 1.0 / max(abs(d), vec3(1e-6));
  vec3 tMax = (sd * (c - p) + max(sd, 0.0)) * inv;
  float Tc = T / grP.x, pw = 0.5 * px / grP.x;
  for (int i = 0; i < 40; i++) {
    vec3 ctr;
    float r;
    if (grainIn(c, ctr, r)) {
      vec3 q = p - ctr;
      float rw = max(r, pw), lq = length(q), tc = -dot(q, d), b2 = dot(q, q) - tc * tc;
      float rs = rw * (0.75 + 0.5 * noise(q / rw * 1.6 + c * 7.3));   // 切开的粒不是正圆：粒是一块块有棱的晶粒，边歪歪扭扭
      if (lq < rs + pw) { w = r * r / (rw * rw) * clamp((rs - lq) / (2.0 * pw) + 0.5, 0.0, 1.0); id = c; gq = q / rs; return 0.0; }
      if (tc > 0.0 && b2 < rw * rw && tc - sqrt(rw * rw - b2) < Tc) { w = r * r / (rw * rw); id = c; return (tc - sqrt(rw * rw - b2)) * grP.x; }
    }
    if (min(tMax.x, min(tMax.y, tMax.z)) > Tc) break;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) { c.x += sd.x; tMax.x += inv.x; }
    else if (tMax.y <= tMax.z) { c.y += sd.y; tMax.y += inv.y; }
    else { c.z += sd.z; tMax.z += inv.z; }
  }
  return -1.0;
}
#endif
vec4 hash4(vec2 p) {
  return fract(sin(vec4(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)), dot(p, vec2(87.3, 231.1)))) * 43758.5453);
}

// ---- 环境光
vec3 irradiance(vec3 n) {
  vec3 r = sh[0] * 0.886227;
  r += 1.023328 * (sh[1] * n.y + sh[2] * n.z + sh[3] * n.x);
  r += 0.858086 * (sh[4] * n.x * n.y + sh[5] * n.y * n.z + sh[7] * n.x * n.z);
  r += sh[6] * (0.743125 * n.z * n.z - 0.247708) + sh[8] * 0.429043 * (n.x * n.x - n.y * n.y);
  return max(r, 0.0);
}
// 环境图在 o 方向附近按高斯 σ 模糊（中间一点 + 一圈六点，取在糊一点的 mip 上）
vec3 blurEnv(samplerCube E, vec3 o, float sigma, float mip) {
  vec3 t1 = normalize(cross(abs(o.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), o)), t2 = cross(o, t1);
  vec3 s = textureLod(E, o, mip).rgb;
  float a = tan(sigma * 0.8);
  for (int k = 0; k < 6; k++) {
    float p = 1.0471976 * float(k) + 0.5;
    s += 0.5 * textureLod(E, normalize(o + a * (cos(p) * t1 + sin(p) * t2)), mip).rgb;
  }
  return s * 0.25;
}
vec3 lobeEnv(vec3 o) { return blurEnv(envL, o, lobe, lobeMip); }   // 片反回来的光斑，宽 lobe

// 片反回来的光从弧面出去：片的朝向本来就散开一点（光斑宽 lobe），所以透过率在 θ ± lobe/n 上平均，
// 刚过临界角的那部分也还有一点光出得去，光斑边上不会被全反射切出一道硬线。出射方向超过临界角就按贴着临界角出去算。
float softExit(vec3 dm, vec3 M, out vec3 outDir) {
  float ci = clamp(dot(dm, M), 0.0, 1.0), th = acos(ci), dl = lobe / ior, T = 0.0;
  for (int k = -1; k <= 1; k++) {
    float a = clamp(th + float(k) * dl, 0.0, 1.5707), st = ior * sin(a);
    if (st < 1.0) T += 1.0 - fresnel(cos(a), sqrt(1.0 - st * st), ior, 1.0);
  }
  vec3 tg = dm - ci * M;
  float lt = length(tg), st = min(ior * lt, 0.999);
  outDir = lt > 1e-5 ? M * sqrt(1.0 - st * st) + tg / lt * st : M;
  return T / 3.0;
}
#ifdef CBASE
#ifdef DROP
uniform vec4 dP;   // 海蓝宝背后那片亮：白卡底下垫一片柔光（像对着窗、隔着海水往下看），中心（底面里，厘米）、多大（厘米）、多亮（棚顶照度的几成）
// 那片亮不是正圆：按中心落在哪（种子定的）取一个相位，把坐标顺两个方向波一波，成一块边软、形状不规整的亮，圆顶放大了也不成一只靶子
vec3 padLit(vec2 p) {
  vec2 q = (p - dP.xy) / dP.z;
  float s = 900.0 * dP.x + 1300.0 * dP.y;
  q += 0.12 * vec2(sin(1.3 * q.y + s), sin(1.1 * q.x + 1.6 * s));
  // 光不是匀的一团：斜着拉长、再被低频噪声扭弯的噪声，成一缕缕淡雾（斜的：横着成一道道眼皮线，竖着跟雨叠成正中竖条）；光团顺着长边长一点
  float c = 0.6 + 0.35 * sin(s);
  vec2 w = mat2(cos(c), -sin(c), sin(c), cos(c)) * q;
  float z = fract(s * 0.137) * 40.0;
  float m = fbm(vec3(0.3 * w.x, 1.1 * w.y + 1.2 * noise(vec3(0.35 * q, z + 7.0)), z));
  float r2 = 0.8 * w.x * w.x + w.y * w.y;
  // 尾巴比高斯长：交界是软的，圆顶放大了不成一刀边
  return dP.w * (0.55 + 0.9 * m) / ((1.0 + r2) * (1.0 + r2)) * irradiance(vec3(0.0, 0.0, 1.0)) / 3.1415927;
}
#else
vec3 padLit(vec2 p) { return vec3(0.0); }
#endif
#endif
#if defined(TUBE) || defined(RUTILE) || defined(FISS) || defined(HAIR)
// 海蓝宝的雨、指纹、两相包体（见 fluid.js）：管壁、腔壁反出去的光先从弧面折出去再取棚（跟片子一样），出不去的就暗着。发晶的针、裂隙也照这几样看四周。
// 坐在白底座上的（CBASE）：往下走落到底上的那份，看见的是被穿过石头的光照亮的那块白卡（跟主循环里视线落到底上一样算）；
//   在弧面上反回来、出不去的那份关在圆顶和底之间来回弹：里头一半是从顶上进来往下走的匀光（跟主循环的 Eamb 一样算），一半是这一点正下方白卡漫反上来的，各算一半。
//   不这样，朝下反的、被弧面关住的都成了黑的，管子、腔边一根根一圈圈描成黑线。现在朝下反的跟背景一样亮，管子平时近透明；
//   贴着水平反出去的那一窄条（管子两边、泡的那一圈）关在圆顶里，比背景亮一点，是银白的；反到灯的那一下最亮
#ifndef SILK
uniform vec4 sP;   // 丝那段已经有了（带丝的蛋面也能有裂隙）
#endif
#ifdef CBASE
vec3 padAt(vec3 p) {   // 底上 p 这一点的白卡多亮
  vec3 cK = normalize(transpose(mat3(modelMatrix)) * kDir), cUp = max(irradiance(vec3(0.0, 0.0, 1.0)) - kE * max(normalize(kDir).z, 0.0), 0.0);
  return rho / 3.1415927 * standE(p, cK, cUp, normalize(vec3(modelMatrix[0][2], modelMatrix[1][2], modelMatrix[2][2]))) + padLit(p.xy);
}
// 身子里 x 这一点四面来的光：一半从顶上进来往下走，一半是正下方白卡漫反上来的（管壁毛糙、比像素小得多的一片液滴，都把它漫散回来）
vec3 inGlow(vec3 x) { return 0.5 * (padAt(vec3(x.xy, 0.0)) + irradiance(vec3(0.0, 0.0, 1.0)) * (0.92 / 3.1415927)); }
#else
vec3 inGlow(vec3 x) { return irradiance(vec3(0.0, 0.0, 1.0)) * (0.92 / 3.1415927); }
#endif
vec3 tubeSeen(vec3 x, vec3 r) {
  vec3 M, tr;
  float t = exitT(x, r, M);
#ifdef CBASE
  vec3 ab = exp(-(sigA + haze) * t);
#ifdef CFROST
  // 磨砂底（见主循环 CFROST）：落到底上的哪个方向都是这一处卡上的光漫进来，没有临界角。照抛光底算的话，纱、雨斜着反到底上的那份成了全反射、只剩暗的 inGlow，亮团前面描出暗缝
  if (M.z < -0.9) return ab * CFROST * padAt(x + r * t);
#endif
  // 落到底上的：底是抛光的，跟白卡之间隔一层空气，斜过临界角的在底上全反射、关回身子里（取 inGlow），陡着下去的才看见白卡
  if (M.z < -0.9) { float cb = sqrt(1.0 - 1.0 / (ior * ior)); return ab * mix(inGlow(x), padAt(x + r * t), smoothstep(cb - 0.04, cb + 0.04, -r.z)); }
  float Tx = softExit(r, M, tr);
  return ab * (Tx * textureLod(env, toWorld(tr), 0.0).rgb + (1.0 - Tx) * inGlow(x));
#else
  float Tx = softExit(r, M, tr);
  return Tx * textureLod(env, toWorld(tr), 0.0).rgb;
#endif
}
#endif
#ifdef TUBE
#define RAIN   // 雨照蛋面那样画（见 fluid.js 的 tube）：成束、长短不一、两头收细、深的软
${TUBE_GLSL}
#ifdef DROP
${DROP_GLSL}
#endif
#endif
#ifdef HAIR
uniform float hG;
${HAIR_GLSL}
#endif
#ifdef FLORA
${FLORA_GLSL}
#endif
#ifdef RUTILE
// 发晶的金红石针（清单跟刻面那颗同一张，见 rutile.js）。针不透光，圆柱反光照 gems.js 刻面那套（needleLight）：
//   灯落在反光那一圈锥面上的那几根亮成一道金线，粗到几个像素的，针身上一条亮。
// 跟刻面不一样的是灯从弧面进来：从针上这一点朝灯找到弧面、按那儿的法线折进来（跟丝的 silkLit 一样找两回）。弧面是透镜，各处的针看见的灯偏得不一样；平底挡灯。
// 锥面上别处看见什么照管子那套（tubeSeen）：往上的折出弧面看棚，关在圆顶里出不去的、往下落到底上的照身子里的光、白卡。
// 不对着灯的针还照着身子里四面来的光（inGlow）：暗暗的金褐，不是一道黑线
#if !defined(SILK) && !defined(PHANTOM)
uniform vec4 lt[18];
uniform vec3 lc[18];
uniform int nLt;
#endif
${NEEDLE_GLSL}
// 金红石是金属光泽：只有对着灯那一截亮成金线，别处暗成暗金、铜褐。颜色跟着粗细走：细的金黄（rCol），粗的透光少、偏红褐铜色（DEEP），里头漫开的光也只剩三分之一。
//   不对着灯的那份只乘一次本色：乘两回金（金色的平方）蓝通道没了，每根都是一样饱的橙。反灯那一截都偏金。
//   发晶那间（studio.js 的 DARKB.rut）比冰种那间暗得多，身子里的光小，那份的倍数跟着大。最后按最亮的那个通道封顶：顺发整排对着灯时还是金的，不褪成白
uniform vec2 rR;   // 针最细、最粗（厘米，数据里的 r）
const vec3 DEEP = vec3(0.40, 0.115, 0.032);
vec3 needleLight(vec3 x, vec3 d, vec3 A, vec3 h, float r) {
  float tk = smoothstep(0.2, 1.0, clamp(log(r / rR.x) / log(rR.y / rR.x), 0.0, 1.0));
  vec3 nc = mix(rCol, DEEP, tk);
  float ca = dot(d, A), sa = max(sqrt(max(0.0, 1.0 - ca * ca)), 0.15);
  vec3 B = -normalize(d - ca * A), C = cross(A, B);   // B：原路反回去；C 是 φ 增大的那边
  float thick = clamp(h.y - 1.0, 0.0, 1.0), ps = asin(h.x), cp = cos(ps), dp = 2.0 * h.z / max(cp, 0.2);
  vec3 L = vec3(0.0);
  mat3 toObj = transpose(mat3(modelMatrix));
  for (int i = 0; i < 18; i++) {
    if (i >= nLt) break;
    vec3 lo = normalize(toObj * lt[i].xyz), M, t = -lo;
    float l = 0.0;
    for (int k = 0; k < 2; k++) { l = exitT(x, -t, M); t = refract(-lo, M, 1.0 / ior); }
    float ci = dot(lo, M);
    if (M.z < -0.9 || ci <= 0.0 || dot(t, t) < 0.5) continue;
    vec3 u = -t;   // 石头里朝灯的方向
    float s = sqrt(lt[i].w * lt[i].w + 0.0006), xx = dot(u, A) - ca;   // 灯的大小，加上针不是正圆柱（约 1.4°）
    float ph = atan(dot(u, C), dot(u, B)), g = exp(-0.5 * xx * xx / (s * s));
    float avg = cos(0.5 * ph) / (1.2732 * 2.5066 * s * sa);
    float s2 = sqrt(s * s + sa * sa * dp * dp), y = sa * (ph - 2.0 * ps);
    float one = exp(-0.5 * y * y / (s2 * s2)) / (6.2832 * s * s2);
    L += lc[i] * (1.0 - fresnel(ci, -dot(t, M), 1.0, ior)) * exp(-(sigA + haze) * l) * g * mix(avg, one, thick);
  }
  vec3 E = vec3(0.0); float ws = 0.0;
  for (int k = -2; k <= 2; k++) {
    float ph = mix(1.1 * float(k), 2.0 * ps, thick), wk = mix(cos(0.55 * float(k)), k == 0 ? 1.0 : 0.0, thick);
    E += wk * tubeSeen(x, ca * A + sa * (cos(ph) * B + sin(ph) * C)); ws += wk;
  }
  vec3 v = mix(rCol, nc, 0.3) * rGain.x * L + nc * (0.8 * min(E / ws, vec3(1.0)) + rGain.y * mix(9.0, 3.0, tk) * inGlow(x) * mix(1.0, 1.2732 * cp, thick));   // 反灯那一截都偏金；棚里的光封顶，免得灯单里的灯算两遍；圆针边上暗些
  return v * min(1.0, 1.2 / max(max(v.r, v.g), max(v.b, 1e-4)));
}
#endif
#ifdef FISS
// 裂隙：跟刻面同一段（fissure.js），同一套片、同一个种子。不同的是反回来的光从圆顶出去：顺着反射方向走到石头面上，
//   往上没过临界角的从弧面折出去看棚（裂隙面不是光学平面，取糊一点的那级，跟刻面一样），过了的关在圆顶里，取身子里四面来的光（inGlow）；
//   往下落到底上的照管子那套：坐在白底座上的陡着下去看见被照亮的白卡、斜的在底上全反射回来，别的底只剩 inGlow。
//   所以开着的裂对着灯是一片白闪，别的角度只映着跟背景差不多亮的光，淡成一层纱。三色按石头自己的折射率（fI）算，层里的见 fissOn
uniform vec3 fI;
#define FISS_LIGHT
vec3 fissLight(vec3 x, vec3 r, float n) {
  vec3 M, tr;
  float t = exitT(x, r, M);
  vec3 ab = exp(-(sigA + haze) * t), gl = inGlow(x);
  if (M.z < -0.9) {
#ifdef CBASE
    float cb = sqrt(1.0 - 1.0 / (ior * ior));
    return ab * mix(gl, padAt(x + r * t), smoothstep(cb - 0.04, cb + 0.04, -r.z));
#else
    return ab * gl;
#endif
  }
  float Tx = softExit(r, M, tr);
  return ab * (Tx * textureLod(env, toWorld(tr), 3.0).rgb + (1.0 - Tx) * gl);
}
// 真的裂面不平：断口一道道起伏，法线歪开几度。平面只在几乎侧对着时掠射（玻璃对刚玉要过 82° 才全反射红那束，闪色只剩一道线），
//   起伏把这个窄窗扫成一条条带子，转着看才一闪蓝、一闪橙；开着的裂也不再是匀匀一张剪纸。
//   只顺一个方向起伏（一道道平行的棱，像断口上的波纹）：两个方向叠起来有鼓包，鼓包映成一个小暗点套一圈亮，像瞳孔
#define FISS_WAVE
vec3 fissWave(vec3 N, vec3 U, vec3 V, vec2 p, vec4 H) {
  vec2 g = vec2(cos(H.y), sin(H.y));   // 起伏顺着哪个方向（每片按自己的谐波相位取）
  float s = dot(p, g);
  return normalize(N + (0.14 * sin(4.0 * s + H.w) + 0.06 * sin(9.0 * s + 2.0 * H.w)) * (g.x * U + g.y * V));
}
// 开着的裂不是一张匀匀的空气片：两壁有的地方贴着，有的地方张开，缝宽从零到几微米。
//   缝比波长薄得多的地方光直接穿过去（过了临界角也一样：受抑全反射，倏逝波隔着缝漏到对面），看不见；
//   几百纳米的地方两面反回来的光干涉，带一点一级的薄膜彩；一微米以上照两面厚层算，没过临界角反一成上下，过了就全反射，对着灯那一下亮成银白。
//   缝宽往裂尖收到零，外沿越来越淡、散开，不是一刀剪齐；面上张开的是顺着断口波纹拉长的一缕缕、一块块，像羽毛、像指纹。
//   对称薄层的透过率（三束各算，s、p 两种偏振取平均）：T = 1 / (1 + ¼(X − 1/X)² sin²δ)，δ = k₀q₂h；过了临界角 q₂ = iκ，换成 1 / (1 + ¼(X + 1/X)² sinh²(k₀κh))。
//   q = n cosθ（层里 n = 1），X 是两边的导纳比：s 光 q₁/q₂，p 光 n₁²q₂/q₁。三束各是一百来纳米宽的一段，高级次的干涉色互相抹掉：
//   光程差过了 0.7–1.4 微米就换成两面不相干的平均 1/√(1 + ¼(X − 1/X)²)，只留一级的彩（黄、橙、红、紫，0.35–0.65 微米那段），
//   几级彩一圈圈套着就成了牛顿环、靶心
vec3 fissGap(float ci, vec3 n, vec2 p, float r, vec4 H, float id) {
  vec2 g = vec2(cos(H.y), sin(H.y)), a = vec2(dot(p, g), dot(p, vec2(-g.y, g.x)));   // a.x 横过断口波纹，a.y 顺着波纹
  float sp = smoothstep(0.0, 0.9, 1.0 - r);   // 离裂尖多远：中间 1，外沿 0
  float b = fbm(vec3(a * vec2(3.0, 1.4) + id * 3.7, 2.0 + H.y)), w = fbm(vec3(a.x * 10.0 + 3.0 * b, a.y * 2.2, id * 5.3 + H.w));   // 一缕缕顺着块的起伏拐弯，不是一排直丝
  float t0 = 0.46 + 0.14 * (1.0 - sp), open = smoothstep(t0 - 0.1, t0 + 0.1, 0.6 * w + 0.4 * b);   // 张开的：中间多，越往外越只剩一缕缕
  float h = 2.0 * (0.4 + 1.2 * b) * open * open * sp * sqrt(sp);   // 缝宽（微米）：贴着的地方慢慢张开，不是一步跳到全反射
  vec3 L = vec3(0.61, 0.545, 0.465);   // 三束大约的波长（微米）
  float s2 = 1.0 - ci * ci;
  vec3 R;
  for (int k = 0; k < 3; k++) {
    float q1 = max(n[k] * ci, 1e-3), u = 1.0 - n[k] * n[k] * s2, kh = 6.2831853 * h / L[k], T = 0.0;
    for (int j = 0; j < 2; j++) {
      if (u >= 0.0) {
        float q2 = max(sqrt(u), 1e-3), X = j == 0 ? q1 / q2 : n[k] * n[k] * q2 / q1, F = 0.25 * (X - 1.0 / X) * (X - 1.0 / X), sd = sin(kh * q2);
        T += mix(1.0 / sqrt(1.0 + F), 1.0 / (1.0 + F * sd * sd), 1.0 - smoothstep(0.7, 1.4, 2.0 * q2 * h));
      } else {
        float kp = max(sqrt(-u), 1e-3), X = j == 0 ? q1 / kp : n[k] * n[k] * kp / q1, sn = sinh(min(kh * kp, 10.0));
        T += 1.0 / (1.0 + 0.25 * (X + 1.0 / X) * (X + 1.0 / X) * sn * sn);
      }
    }
    R[k] = 1.0 - 0.5 * T;
  }
  return R;
}
#define unit 1.0   // 蛋面这边的坐标就是厘米；只给裂隙那段用
${FISS_GLSL}
#undef unit
#endif

// 光出了石头往哪儿看。整颗雕的玫瑰是封底镶、底下衬箔（乔治、维多利亚时期的老做法：浅色、薄的石头坐在封死的金托里，托里垫一层箔，
// 箔染成跟石头一个颜色）。刻面的角度不像明亮式那样算好了把光反回来，往下漏出去的光在黑丝绒上就没了，整朵发黑；
// 有了箔，往下出去的光落在箔上反回来（箔揉过，糊一点），再穿一遍石头（back：刚走过那段路的吸收）。箔反九成，染的色是石头三毫米厚的颜色
#if SHAPE == 3
// 箔垫在花自己的底下：「往下」是花自己的下（石头的 z 轴换到世界里），不是世界的下（整朵倾着摆的花也对）
vec3 foil(vec3 w, vec3 back) { return 0.9 * exp(-sigA * 0.3) * back * textureLod(env, reflect(w, modelMatrix[2].xyz), 3.0).rgb; }
// 正面往下的反光：沿反射方向在表里探四步（一共探到盒子宽的一成），又进了石头，就是撞上了隔壁的瓣
bool nextPetal(vec3 o, vec3 r) {
  for (int k = 1; k <= 4; k++) if (F(o + r * (0.025 * float(k) * (bHi.x - bLo.x))) < 0.0) return true;
  return false;
}
#define OCC 0.3   // 瓣缝里光少，映出来的隔壁那片瓣压到三成（0.5 也试过：黑缝一样没了，整朵的粉却亮出去一截，偏了定下来的那个粉）
#endif
#if defined(CLEAN_DOME) || defined(STAR_WINDOW) || defined(LIT_PAD)
// 镜头左上挂一扇柔窗。在反射方向上量到窗中心的角距，弧面一转，窗影也跟着变形。
float windowShape(vec3 reflected, float halo, out float room) {
  vec3 w = mat3(viewMatrix) * reflected;
  vec3 L = normalize(vec3(-0.72, 0.70, 0.12)), U = normalize(vec3(0.70, 0.72, 0.0));
  vec2 q = vec2(dot(w, U), dot(w, cross(L, U))) / vec2(0.34, 0.32);
  vec2 q2 = q * q;
  room = halo * 0.45 * smoothstep(-0.7, 0.9, dot(w, L));
  return smoothstep(0.5, 0.9, dot(w, L)) * (0.72 * exp(-3.0 * dot(q2, q2)) + halo * 0.28 * exp(-0.7 * dot(q, q)));
}
#ifdef FLAKE
uniform float windowHalo;
#endif
vec3 domeWindow(vec3 reflected, vec3 light) {
#ifdef FLAKE
  float halo = windowHalo;
#else
  const float halo = 1.0;
#endif
  float room, win = windowShape(reflected, halo, room);
  return light * (room + 16.0 * win);
}
#endif
vec3 outEnv(vec3 w, vec3 back) {
#if defined(CLEAN_DOME) || defined(LIT_PAD) || (defined(PHANTOM) && defined(SATIN_BASE))
  // 内部折出去只取周围漫射的光，不让同一盏灯在身子里再成一次像。
  return irradiance(w) / 3.1415927;
#else
#if SHAPE == 3
  if (dot(w, modelMatrix[2].xyz) < 0.0) return foil(w, back);
#endif
  return textureLod(env, w, 0.0).rgb;
#endif
}
// ---- 片：法线、强度、反射谱
// 一束在石头里和片法线夹角 θ 的光，周期 Λ 的那叠片反回来的谱（一级 + 二级）：拉长石的晕彩，也是好月光石那道很艳的蓝光
vec3 lamStack(float L, float c) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    float l = 400.0 + 20.0 * float(i), r = 0.0;
    for (int m = 1; m <= 2; m++) {
      float lm = 2.0 * ior * L * c / float(m), x = (l - lm) / (width * lm);
      r += (m == 1 ? 1.0 : 0.21) * exp(-0.5 * x * x);
    }
    s += r * cmf[i];
  }
  return max(s, 0.0);
}
vec3 layerLight(vec3 w) {
#if defined(OPAL) && defined(CLEAN_DOME)
  float room;
  return lobeEnv(w) + vec3(windowShape(w, 1.0, room));
#else
  return lobeEnv(w);
#endif
}
// 有号的那颗（gems.js 的 own）：纹在石头里另朝一个方向、顺着拉长几倍。标准样不编这段
#ifdef OWN
uniform vec3 grow;   // 朝哪（cos、sin）、拉长几倍（只有月光石那种一团团的光用）
vec3 turned(vec3 p) { return vec3(grow.x * p.x + grow.y * p.y, grow.x * p.y - grow.y * p.x, p.z); }
#define LSTEP turned(fStep)
#else
#define LSTEP fStep
#endif
#ifdef OPAL
${OPAL_GLSL}
#elif defined(LABRADOR)
// 这一点属于哪块畴：畴是片面里的 Voronoi 格子（边界拿噪声扭过，沿 x 拉长），一块一个周期、一个歪法
// 畴边那道暗缝、双晶条带换边的地方都至少软开一个半像素（lamPx：一个像素在石头上多宽）：比像素还窄的硬边，相邻两块颜色一翻，斜着走的边成一级级台阶
float lamPx;
vec3 n2, spec2;   // 交界另一边那块（这截路有一段在它里头）
// 一块畴的片：法线、反回来的谱（edge：畴边那道暗缝压几成）
void lamCell(vec2 c, vec3 q, vec3 p, vec3 d, float edge, out vec3 n, out vec3 spec) {
  vec4 h = hash4(c + 17.0);
  float on = step(h.w, cover) * edge * (0.55 + 0.45 * h.z);
  float L = mix(lam.x, lam.y, pow(h.x, bias)) + 0.18 * (lam.y - lam.x) * (noise(q * 2.2 + 31.0) - 0.5);
  vec4 h2 = hash4(c + 41.0);
  n = lamN + jitter * vec3(2.0 * h2.x - 1.0, 2.0 * h2.y - 1.0, 0.0);
#ifdef OWN
#define TWIN_N n.xy += vec2(-grow.y, grow.x) *
#else
#define TWIN_N n.y +=
#endif
  if (twin > 0.0) TWIN_N 0.045 * clamp((abs(fract((p.y + 0.4 * twin * noise(q * 3.0)) / twin + 0.25) - 0.5) - 0.25) * twin / max(max(lamPx, abs(LSTEP.y)), 1e-5), -1.0, 1.0);   // 双晶条带：相邻两条的片交错约 ±2.6°，换边处软开一个像素，或者这截路横着走过的那么宽
  n = normalize(n);
  spec = sheen * on * lamStack(L, abs(dot(d, n)));
}
void lamella(vec3 p, vec3 d, out vec3 n, out vec3 spec) {
#ifdef OWN
  p = turned(p);
#endif
  // 畴是竖着的柱（只跟片面里的位置有关，深一点浅一点基本是同一块），边界只随深度慢慢扭一点
  vec3 q = vec3(p.xy / scale, p.z / (8.0 * scale)) + seed * vec3(17.31, 9.17, 0.0);
  // 细的那层扭动一格只有 scale/4.3：缩小到一格不到六个像素时按占几成淡掉，值噪声的格点在像素尺度上一折一折，畴边成一级级台阶；大图上乘的是 1，不变
  float fine = smoothstep(2.0, 6.0, scale / 4.3 / max(lamPx, 1e-6));
  vec2 uv = q.xy + 0.55 * vec2(noise(q * 1.7 + 3.1) - 0.5, noise(q * 1.7 + 8.3) - 0.5) + fine * (0.25 * vec2(noise(q * 4.3), noise(q * 4.3 + 2.0))) - 0.12 * fine;
  uv.x /= streak;
  vec2 cell = floor(uv), f = fract(uv), c1 = vec2(0.0), c2 = c1;
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), r = g + hash4(cell + g).xy - f;
    float dd = dot(r, r);
    if (dd < d1) { d2 = d1; c2 = c1; d1 = dd; c1 = cell + g; } else if (dd < d2) { d2 = dd; c2 = cell + g; }
  }
  // 格子里的距离按 y 的单位量（x 拉长过，取窄的那边）。这截路横着扫过 fp 格：交界两边按这截路在各边的几成掺（盒式平均），
  // 暗缝摊到这么宽、按比例变浅（缝里的暗总量不变）；fp 比缝窄时跟只看一点一样
  float dd = sqrt(d2) - sqrt(d1), ew0 = max(0.07, 1.5 * lamPx / scale), fp = length(vec2(LSTEP.x / streak, LSTEP.y)) / scale, ew = max(ew0, fp);
  float edge = 1.0 - ew0 / ew * (1.0 - smoothstep(0.0, ew, dd)), a = 0.5 + 0.5 * min(dd / max(fp, 1e-6), 1.0);
  lamCell(c1, q, p, d, edge, n, spec);
  spec *= a;
  spec2 = vec3(0.0);
  if (a < 1.0) { lamCell(c2, q, p, d, edge, n2, spec2); spec2 *= 1.0 - a; }
}
#else
// 片厚在 [a, b] 里均匀：⟨sin²(k d)⟩ = ½ − (sin 2kb − sin 2ka) / (4k(b − a))，再乘 2 让厚片（白）是 1。
// 片的横向也不大（plate，纳米）：比波长小时按 Rayleigh–Gans 再多一个 1/(1 + (λ/plate)²)，蓝月光的蓝主要靠它加深
vec3 lamSpec(float c) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    float l = 400.0 + 20.0 * float(i), k = 6.2831853 * ior * c / l, a = l / plate;
    s += (1.0 - (sin(2.0 * k * lam.y) - sin(2.0 * k * lam.x)) / (2.0 * k * (lam.y - lam.x))) / (1.0 + a * a) * cmf[i];
  }
  return max(s, 0.0);
}
void lamella(vec3 p, vec3 d, out vec3 n, out vec3 spec) {
#ifdef OWN
  p = turned(p) * vec3(1.0 / grow.z, 1.0, 1.0);
#endif
  vec3 q = p / scale + seed * vec3(17.31, 9.17, 3.7);
#ifdef EYE
  // 猫眼月光石：片跟针一样顺着一个方向长（针顺 y），片的起伏主要是绕着针轴转（法线在 xz 面里散开 ±EYEW），顺着针的方向只歪 wave。
  //   法线垂直于针轴的面，反出去的方向跟针一样落在同一个圆锥上（r·A = d·A），所以游彩只能落在眼线上，顺着眼线一团团铺开，眼线两侧靠 wave 和 lobe 软开；
  //   石头一转，针和片一起转，游彩跟着眼线走。片看的灯挂在主灯那里（studio.js 的 rooms），游彩的中心就在眼上
  const float EYEW = 0.45;
  n = normalize(lamN + 2.0 * vec3(EYEW * (noise(q * 0.5 + 11.0) - 0.5), 0.3 * wave * (noise(q * 0.9 + 23.0) - 0.5), 0.0));
#else
  n = normalize(lamN + wave * 2.0 * vec3(noise(q * 0.9 + 11.0) - 0.5, noise(q * 0.9 + 23.0) - 0.5, 0.0));
#endif
  float m = 0.35 + 1.2 * smoothstep(0.28, 0.78, fbm(q));
#ifdef STACK
  // 片排得很齐（周期一百三四十纳米）：干涉出一道很艳的蓝；周期在石头里慢慢变，颜色一团团地过渡，斜着看往短波那头挪
  float L = mix(lam.x, lam.y, smoothstep(0.2, 0.8, fbm(q * 0.6 + 7.7)));
#ifdef OWN
  m = 0.5 + 1.12 * smoothstep(0.36, 0.74, fbm(q * 0.8 + 2.1));
#else
  m = 0.12 + 1.5 * smoothstep(0.36, 0.74, fbm(q * 0.8 + 2.1));   // 好料的光是一团团浮着的：亮的地方很亮，中间透得见底
#endif
  spec = sheen * m * lamStack(L, abs(dot(d, n)));
#else
  spec = sheen * m * lamSpec(abs(dot(d, n)));
#endif
}
#endif

#ifdef SKIN
// 只看一层皮的石头：金属（SKIN 1）、珠母（2）、曜石晕彩（3）、成片的纤维丝光（4）。身子不透光，光不往里走，下面 main 里那一整段光追都不编
#if SHAPE != 1
#define skinCards(w) vec3(0.0)
#else
#define skinCards(w) cards(w, max(length(fwidth(w)), 0.012))
#endif
#if SKIN == 1
${METAL_GLSL}
#ifdef ETCH
uniform float eMip;
${ETCH_GLSL}
#endif
vec3 skin(vec3 p, vec3 N, vec3 I, float px) {
  float c = clamp(-dot(I, N), 0.0, 1.0);
#ifdef ETCH
  // 蚀过的面：条带里有一道道极细的蚀纹，映出来的环境糊开；抛过光的底子还留一层清楚的倒影
  vec4 e = etch(p, px);
  vec3 n = normalize(N + vec3(e.xy, 0.0));
  vec3 rn = toWorld(reflect(I, n)), rw = toWorld(reflect(I, N));
  vec3 lit = 0.16 * blurEnv(env, rn, 0.16, eMip) + 0.9 * metalCards(rn) + 0.16 * irradiance(n) / 3.1415927;
  return metalF(c) * (lit * e.z + 0.05 * textureLod(env, rw, 0.0).rgb + e.w * (0.22 + 0.5 * metalCards(rw)));
#else
  vec3 rw = toWorld(reflect(I, N));
  return metalF(c) * (textureLod(env, rw, 0.0).rgb + metalCards(rw) + skinCards(rw));
#endif
}
#elif SKIN == 2
${PEARLY_GLSL}
vec3 skin(vec3 p, vec3 N, vec3 I, float px) {
  vec3 rw = toWorld(reflect(I, N));
  return pearly(p, N, I, px) + 0.045 * skinCards(rw);
}
#elif SKIN == 4
// 成片的纤维丝光：绿龙晶的羽片（FORM 1）、查罗石拧着流的纤维束（2）、彼得石碎开又胶结的纤维团（3）、铁虎眼的条带（4）。
// 石面分成一片片，每片里的纤维朝自己的方向、各抬各的头。亮的道理跟猫眼一样（silkBandA）：视线加灯的方向跟纤维垂直才反得进眼睛，
//   各片方向不同，亮的就不是同一处；石头一转，这片暗下去、那片亮起来。片里一根根纤维又差一点点，光带里看得见丝。
// 每一点只在附近九格里找最上面压着的那一片，光只算一回
uniform vec4 plP;    // 一片多大（厘米）、长是宽的几倍、扇开多少、弯多少
uniform vec4 plQ;    // 各片方向乱多少、抬头多少、大势朝哪、大势弯多少（弧度）
uniform vec4 plR;    // 光带多宽（弧度）、多亮、一根根差多少（弧度）、一根多粗（厘米）
uniform vec3 plC[3]; // 丝光的三种颜色
uniform vec3 pB;     // 底色
#ifdef BITS
uniform vec3 plB;    // 夹的东西各多少：白团块、黑短针、橙褐小片（0–1）
#endif
vec3 skin(vec3 p, vec3 N, vec3 I, float px) {
  float c = clamp(-dot(I, N), 0.0, 1.0), sz = plP.x, top = -9.0, ctop = 0.0;
  vec3 d = refract(I, N, 1.0 / ior), sd = seed * vec3(7.31, 3.77, 5.33), who = vec3(0.0);
  float F = fresnel(c, -dot(d, N), 1.0, ior);
  vec2 q = p.xy * (1.35 - 0.35 * p.z / R.z), dir = vec2(1.0, 0.0), lo = vec2(0.0), cell = floor(q / sz);
#if FORM == 2
  // 一处处漩涡：离涡心越近，转得越多，出了圈就不转。直的丝被这样拧过去，只会弯成 S 形，不会接成一圈套一圈。
  // 每根丝记作 y 不变的那条线；丝朝哪，从拧之前的 y 往哪边变得最快推出来
  vec2 w0 = q, gr = vec2(0.0, 1.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = cell + vec2(float(i), float(j));
    vec3 h = hash33(vec3(g, 1.0) + sd);
    vec2 v = q - (g + 0.5 + 0.5 * (h.xy - 0.5)) * sz;
    float R2 = sz * sz * 0.65, m = 1.0 - dot(v, v) / R2;
    if (m <= 0.0) continue;
    float T = plP.w * (h.z > 0.5 ? 1.0 : -1.0) * (0.6 + 0.4 * h.x), a = T * m * m, ca = cos(a), sa = sin(a);
    vec2 da = -4.0 * T * m / R2 * v;   // 转角往哪边变
    w0 += vec2(ca * v.x - sa * v.y, sa * v.x + ca * v.y) - v;
    gr += vec2(sa, ca - 1.0) + (ca * v.x - sa * v.y) * da;
  }
  float gl = max(length(gr), 0.2);
  dir = vec2(gr.y, -gr.x) / gl; lo = w0;
  who = vec3(floor(w0.y / (sz * 0.09) + 2.2 * noise(vec3(w0 / sz * vec2(1.6, 1.2), 3.0) + sd)), 1.0, 2.0) * 0.37;   // 一股一股，挨着的两股抬头不一样，边是利落的
#elif FORM == 4
  // 铁虎眼：一层层的条带，微微起伏；虎眼石那几层的纤维横着跨过条带
  vec2 u = vec2(cos(plQ.z), sin(plQ.z)), l = vec2(dot(q, u), dot(q, vec2(-u.y, u.x)));
  l.y += plP.w * sz * (noise(vec3(l.x / sz * 0.7, l.y / sz * 0.5, 3.0) + sd) - 0.5) + 0.12 * plP.w * sz * noise(vec3(l.x / sz * 3.0, l.y / sz, 5.0) + sd);
  dir = vec2(-u.y, u.x); lo = l.yx; who = vec3(1.7, 2.3, 3.1);
#else
#if FORM == 1
#define WARP 0.22
#else
#define WARP 0.10   // 再大，丝会弯得收口成圈
#endif
  q += sz * WARP * (vec2(noise(vec3(q / sz * 1.6, 1.0) + sd), noise(vec3(q / sz * 1.6, 9.0) + sd)) - 0.5);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = cell + vec2(float(i), float(j));
    vec3 h = hash33(vec3(g, 1.0) + sd);
    vec2 o = q - (g + 0.5 + 0.7 * (h.xy - 0.5)) * sz;
    float a = plQ.z + plQ.w * 2.0 * (noise(vec3(g * 0.45, 4.0) + sd) - 0.5) + plQ.x * (h.z - 0.5);
    vec2 u = vec2(cos(a), sin(a)), l = vec2(dot(o, u), dot(o, vec2(-u.y, u.x)));
    float cv = plP.w * (h.x > 0.5 ? 1.0 : -1.0) / sz;
    l.y -= cv * l.x * l.x;
#if FORM == 1
    // 羽片：从一个尖上散开的一把，左右各不过 50°；梢头一根根长短不齐，压在后面那片的根上
    vec2 v = l + vec2(0.62 * sz, 0.0);
    v /= 0.7 + 0.45 * h.y;   // 有长有短
    float r = length(v), an = atan(v.y, v.x), rag = noise(vec3(an * 30.0, h.xy * 40.0)) * 0.5 + noise(vec3(an * 90.0, h.yz * 40.0)) * 0.5;
    float edge = min(0.8 + 0.65 * rag - r / sz, (plP.z * (0.75 + 0.5 * h.z) - 0.3 * rag * plP.z - abs(an)) * 1.6);
    float z = edge > 0.0 ? r / sz * 0.7 + 0.5 * h.y : edge - 1.0;
#else
    l.y += 0.16 * sz * (noise(vec3(l.x / sz * 2.0, h.xy * 40.0)) - 0.5);   // 丝自己也有点波
    float r = length(l / vec2(plP.y, 1.0)) / sz;
    float z = 1.0 - r + 0.6 * h.y + 0.07 * (noise(vec3(l.x / sz * 3.0, l.y / plR.w * 0.3, h.x * 40.0)) - 0.5)
      + 0.34 * (noise(vec3(q / sz * 1.7, h.z * 40.0) + sd) - 0.5);   // 碎块的边是撕出来的，不走直线
#endif
    if (z > top) {
      ctop = z - top; top = z; who = h + vec3(g, 0.0) * 0.37;
#if FORM == 1
      dir = v / max(r, 1e-4); lo = vec2(r, an * sz * 0.8); ctop = edge;
#else
      dir = normalize(vec2(1.0, 2.0 * cv * l.x + plP.z * l.y / sz)); lo = vec2(l.x, l.y / (1.0 + plP.z * l.x / sz * 0.7));
#endif
      dir = vec2(u.x * dir.x - u.y * dir.y, u.y * dir.x + u.x * dir.y);
    } else ctop = min(ctop, top - z);
  }
#endif
  vec3 id = fract(sin(who * vec3(91.7, 47.3, 71.9)) * 437.585);
  // 一根根的丝：横着密、顺着长；比像素细就淡掉
  float w = plR.w, pw = px;
#if FORM == 2
  pw *= gl;   // 拧紧的地方丝挤得密
#endif
  float k1 = 1.0 - smoothstep(0.3, 1.0, pw / w), k2 = 1.0 - smoothstep(0.3, 1.0, pw / (3.0 * w));
  float f1 = noise(vec3(lo.x * 14.0, lo.y / w, id.x * 50.0)) - 0.5, f2 = noise(vec3(lo.x * 9.0, lo.y / (3.0 * w), id.y * 50.0)) - 0.5;
  float f = 0.5 * f1 * k1 + 0.8 * f2 * k2;
  float ti = plQ.y * 2.0 * (id.z - 0.5) + plR.z * 2.0 * f;
  vec3 E = irradiance(N) / 3.1415927, tint, base = pB;
#if FORM == 1
  float on = smoothstep(0.0, 0.3, ctop) * step(-0.5, top), al = clamp(lo.x / sz, 0.0, 1.4);   // 梢头淡下去，根上暗
  tint = mix(plC[1], plC[0], clamp(0.5 + 1.2 * f + 0.6 * (id.x - 0.5), 0.0, 1.0)) * on * (0.1 + 0.9 * smoothstep(0.1, 0.8, al));
  base = mix(pB, plC[2], clamp(0.3 + 1.5 * f, 0.0, 1.0) * (0.25 + 0.75 * on * smoothstep(0.1, 0.8, al)));
#elif FORM == 2
  float bd = 0.6 * noise(vec3(lo.x / sz * 1.3, lo.y / sz * 5.0, 7.0) + sd) + 0.4 * noise(vec3(lo.x / sz * 4.0, lo.y / sz * 26.0, 17.0) + sd);   // 一股股：深紫、浅紫轮着
  ti = plQ.y * 2.0 * (noise(vec3(lo.x / sz * 1.1, lo.y / sz * 5.0, 2.0) + sd) - 0.5) * 1.3 + plQ.y * 1.1 * (id.z - 0.5) + plR.z * 2.0 * f;
  tint = mix(plC[1], plC[0], smoothstep(0.2, 0.9, bd + 1.2 * f));
  float dp = smoothstep(0.25, 0.7, noise(vec3(q / sz * 1.1, 27.0) + sd));   // 一片深、一片浅
  base = mix(pB, plC[2], smoothstep(0.05, 1.05, bd + 2.2 * f + 0.25 * (id.x - 0.5))) * (0.35 + 0.75 * dp); tint *= 0.5 + 0.6 * dp;
#elif FORM == 3
  // 颜色顺着纤维一缕缕地换，一块里两三种搅着；块和块之间一道细细的暗缝，是后来胶结的石英
  float pk = 0.55 * id.x + 0.75 * noise(vec3(lo.x / sz * 0.2, lo.y / sz * 8.0, id.y * 30.0)) + 0.5 * f - 0.15, seam = smoothstep(0.0, 0.03, ctop);
  tint = mix(mix(plC[0], plC[1], smoothstep(0.5, 0.62, pk)), plC[2], smoothstep(0.82, 0.92, pk)) * (0.55 + 0.45 * seam);
  base = mix(pB, tint * (0.06 + 0.26 * tint), clamp(0.4 + 2.4 * f, 0.0, 1.0));
#endif
#if FORM == 4
  // 条带：赤铁矿挨着虎眼石，虎眼石挨着红碧玉，宽窄不一
  float by = lo.x / sz, bn = 0.65 * noise(vec3(by * 2.6, lo.y / sz * 0.12, 11.0) + sd) + 0.35 * noise(vec3(by * 8.0, lo.y / sz * 0.3, 13.0) + sd), e = 0.012 + 3.0 * px / sz;
  float me = 1.0 - smoothstep(0.42 - e, 0.42 + e, bn), ja = smoothstep(0.56 - e, 0.56 + e, bn);
  f *= 0.6; ti = plQ.y * (noise(vec3(lo.y / sz * 1.5, by * 3.0, 6.0) + sd) - 0.5) + plR.z * 2.0 * f;
  tint = plC[0] * (1.0 - me) * (1.0 - ja);
  base = mix(mix(pB, plC[0] * plC[0] * 0.3, clamp(0.5 + 2.0 * f, 0.0, 1.0)), plC[1] * (0.8 + 0.5 * f), ja); base = mix(base, plC[2] * 0.09, me);
  F = mix(F, plC[2].g, me);   // 赤铁矿那几层是金属光泽
#endif
#ifdef BITS
  float wh = smoothstep(0.70, 0.80, 0.6 * noise(vec3(q / 0.11, 21.0) + sd) + 0.4 * noise(vec3(lo.x / 0.09, lo.y / 0.022, 23.0) + sd) + 0.3 * f + 0.12 * (plB.x - 0.5));
  base = mix(base, vec3(0.72, 0.68, 0.74), wh); tint = mix(tint, vec3(0.8), wh * 0.7);
  vec2 oc = q / 0.085 + 0.35 * (vec2(noise(vec3(q / 0.03, 41.0)), noise(vec3(q / 0.03, 47.0))) - 0.5); vec3 oh = hash33(vec3(floor(oc), 37.0) + sd);
  vec2 oo = fract(oc) - 0.5 - 0.4 * (oh.xy - 0.5); oo = vec2(dot(oo, dir), dot(oo, vec2(-dir.y, dir.x)) * 2.2);   // 小片子顺着纤维躺
  float og = step(oh.z, plB.z) * (1.0 - smoothstep(0.14, 0.2, length(oo) + 0.1 * f));
  base = mix(base, vec3(0.2, 0.07, 0.02), og); tint *= 1.0 - 0.85 * og;
  vec2 nc = q / 0.075, ni = floor(nc); vec3 nh = hash33(vec3(ni, 31.0) + sd);
  if (nh.z < plB.y) {
    vec2 no = (fract(nc) - 0.5 - 0.3 * (nh.xy - 0.5)) * 0.075; float na = nh.x * 40.0, ln = 0.012 + 0.014 * nh.y;
    vec2 nd = vec2(cos(na), sin(na)); float al = abs(dot(no, nd)), ac = abs(dot(no, vec2(-nd.y, nd.x)));
    float bk = (1.0 - smoothstep(-px, px, ac - 0.0032 * sqrt(max(1.0 - al / ln, 0.0)))) * step(al, ln);
    base *= 1.0 - 0.95 * bk; tint *= 1.0 - 0.9 * bk;
  }
#endif
  tint *= clamp(0.6 + 3.0 * f, 0.06, 2.4);   // 光带里一根亮一根暗
  vec3 band = silkBandA(d, N, normalize(vec3(dir * cos(ti), sin(ti))), 0.08 / (ior * ior), plR.x * plR.x, 0.35);   // 灯照小一点算：照整扇柔光窗，光带糊成一片
  vec3 rw = toWorld(reflect(I, N));
  vec3 col = F * (textureLod(env, rw, 0.0).rgb + skinCards(rw)) + (1.0 - F) * (base * E + plR.y * tint * band);
#if FORM == 4
  col += 0.5 * me * plC[2] * textureLod(env, rw, 5.0).rgb;   // 赤铁矿磨得没那么镜面，再映一层糊的
#endif
#ifdef FLUOR
  col += (1.0 - F) * (0.6 + 0.8 * id.y) * fl * 0.2;   // 紫外灯下：发光的是纤维之间半透明的玉髓，皮下两毫米的光出得来，一块块强弱不一
#endif
  return col;
}
#else
// 曜石晕彩：火山玻璃流动时，拉长的极小气泡、玻璃小片（金曜石、银曜石）或辉石细棒（彩虹曜石，薄膜干涉出彩）排成一层层，每层像一面糊镜子。视线折进去，在层上镜反，再折出来，
//   照到灯的那片就亮；石头一转，亮的那片从石面上扫过去。层微微起伏，光的边是软的。
//   彩虹的层一层层厚薄不同，各反一种颜色。层立得陡，切到弧面上是一条条顺着走的带子（层平躺的话，圆顶上切出来是一圈圈同心环，不做）
uniform vec3 vC;   // 反光的颜色
uniform vec4 vP;   // 多亮、起伏（弧度）、起伏多大一团（厘米）、反光糊几度（弧度）
uniform vec4 vL;   // 层的法线（石头坐标）、环境图取哪一级
uniform vec3 pB;   // 底色
#ifdef BANDS
float eB(float i) { return fract(sin(i * 12.9898) * 43758.547); }
uniform vec4 bP;   // 一条彩带多宽（厘米）、光程范围（微米）、带子的方向（弧度）
#if defined(BARC) || defined(BSECT)
uniform float bR;   // 石头的半长（厘米）
#endif
#endif
vec3 skin(vec3 p, vec3 N, vec3 I, float px) {
  float c = clamp(-dot(I, N), 0.0, 1.0);
  vec3 d = refract(I, N, 1.0 / ior), q = p / vP.z + seed * vec3(0.731, 0.377, 0.533);
  float F = fresnel(c, -dot(d, N), 1.0, ior);
  vec2 g = vec2(noise(q), noise(q + 17.0)) - 0.5;
  vec3 l = vL.xyz;
#ifdef BSECT
  // 彩虹石榴石：晶体一个面底下一个生长区，区跟区之间是直的界线；每区的薄层平行于自己那个面，朝向各差 60°，带子的走向也跟着换。
  // 转着看一区亮起来、别的区露着褐色的身子
  vec2 sa = vec2(cos(bP.w + 0.9), sin(bP.w + 0.9));
  float sr = 1.0471976 * (floor(3.0 * eB(floor(dot(p.xy, sa) / (0.55 * bR) + 5.0 * eB(seed + 2.0)) + 7.0 * seed)) - 1.0);
  mat2 sm = mat2(cos(sr), sin(sr), -sin(sr), cos(sr));
  l.xy = sm * l.xy;
#endif
  vec3 n = normalize(l + vec3(2.0 * vP.y * g, 0.0)), o = reflect(I, normalize(mix(N, n, 0.72)));   // 折进去、层上镜反、再从弧面别处折出来：合起来像一面比弧面平得多的镜子，直接照那面镜子取，省两回折射，也没有全反射的断口
  float up = smoothstep(0.0, 0.3, dot(o, N));
  vec3 tint = vC;
#ifdef BANDS
  vec2 a = vec2(cos(bP.w), sin(bP.w));
#ifdef BSECT
  a = sm * a;
#endif
#ifdef BARC
  // 火玛瑙：出彩的是一层层葡萄状的壳。核排在石头一侧的外面（bP.w 那一侧，跟孔雀石的摆法一样），壳竖着穿过石头，切到弧面上是一段段弧，
  // 两个核的壳碰头的地方挤出尖角。核全在石头这一侧的外边：往另一侧走，离每个核都越来越远，石头里没有最高点也没有最低点，围不成圈
  vec2 b = vec2(-a.y, a.x), w = p.xy + 0.05 * bR * (vec2(noise(vec3(p.xy / (0.6 * bR), seed)), noise(vec3(p.xy / (0.6 * bR), seed + 9.0))) - 0.5);
  float h = 1e3;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 kc = a * bR * (1.5 + 0.35 * eB(fi + 3.1 * seed)) + b * bR * 1.7 * ((fi + 0.5) / 4.0 * 2.0 - 1.0 + 0.3 * (eB(fi + 5.7 * seed + 2.0) - 0.5));   // 核离石头的尖至少半个半长：切进来的弧都敞着口，不会贴着腰边套出半个靶子
    h = min(h, length(w - kc) * (0.8 + 0.4 * eB(fi + 1.3 * seed + 4.0)));   // 每个核长得快慢不一样，带子宽窄跟着变
  }
  h = h / bP.x + 30.0;
#else
  float h = dot(p.xy, a) / bP.x + 0.8 * (noise(vec3(dot(p.xy, vec2(-a.y, a.x)) * 2.2, p.z * 1.2, seed)) - 0.5) + 30.0;   // 层竖着：正面看是一条条直的，两头通到腰边，不收口
#endif
  h += 0.3 * sin(1.9 * h + seed);   // 有宽有窄
  float id = floor(h), f = fract(h), r = eB(id);
  float L = mix(bP.y, bP.z, fract(0.38 * id + 0.3 * f + 0.15 * r));   // 一条带里颜色从一头渐到另一头
  vec3 t = vec3(0.5) + 0.5 * cos(12.566371 * L * -dot(d, n) / vec3(0.62, 0.535, 0.45));
  tint *= mix(vec3(0.5), t, 0.85) * t * smoothstep(0.0, 0.4, f) * (1.0 - smoothstep(0.5, 1.0, f)) * (0.5 + 0.7 * r);
#ifdef BARC
  tint *= smoothstep(0.3, 0.52, noise(vec3(w / (0.6 * bR), seed + 21.0)));   // 出彩的壳只长了一部分，别处露着玉髓本来的褐色：正对着光也不会整颗发亮
#endif
#else
  tint *= 0.55 + 0.9 * smoothstep(0.25, 0.75, fbm(q * vec3(0.8, 2.4, 1.0) + 5.0));   // 层里气泡疏密不匀，顺着流纹拉长
#endif
  vec3 rw = toWorld(reflect(I, N));
  return F * (textureLod(env, rw, 0.0).rgb + skinCards(rw)) + (1.0 - F) * (vP.x * tint * up * blurEnv(envL, toWorld(o), vP.w, vL.w) + pB * irradiance(N) / 3.1415927);
}
#endif
#endif
void main() {
  vec3 I = normalize(vPos - vCam);
  float px = 0.5 * length(fwidth(vPos));   // 一个像素在石头上多宽：比像素还小的亮片按占的几成算
#ifdef LABRADOR
  lamPx = 2.0 * px;
#endif
  // 进石头：弧面（z ≥ 0 那半）或者从下面进底面
  float t = 1e9;
  vec3 N = vec3(0.0, 0.0, 1.0);
#if SHAPE >= 4
  t = length(vPos-vCam);
  N = normalize(vDomeN);
#elif SHAPE == 1
  float th = hitShape(vCam, I);
  // 从上往下擦着侧壁最底下那一点进来的，二分落在 z < 1e-4 里也是侧壁，不是底面：底面的法线翻过来朝上，会映出棚顶，底边一圈出亮点
  if (th < 1e8) { t = th; vec3 p = vCam + I * t; N = p.z < 1e-4 && I.z > 0.0 ? vec3(0.0, 0.0, -1.0) : shapeN(p); }
#elif SHAPE >= 2
  float th = hitShape(vCam, I);
  if (th < 1e8) { t = th; N = shapeN(vCam + I * t); }
#else
  vec2 te = hitEllipsoid(vCam, I);
  if (te.x < te.y && te.x > 0.0 && vCam.z + I.z * te.x >= 0.0) { t = te.x; N = domeN(vCam + I * t); }
  if (vCam.z < 0.0 && I.z > 1e-6) {
    float tp = -vCam.z / I.z;
    vec2 b = (vCam.xy + I.xy * tp) / R.xy;
    if (dot(b, b) <= 1.0 && tp < t) { t = tp; N = vec3(0.0, 0.0, -1.0); }
  }
#endif
  if (t > 1e8) discard;
#if SHAPE == 3
  { vec4 c = mvpR * vec4(vCam + I * t, 1.0); gl_FragDepth = 0.5 + 0.5 * c.z / c.w; }   // 深度记在交点上，不记在盒子面上：贴着苞的金萼在石头前面，不被盒子挡掉
#endif
  if (dot(I, N) > 0.0) N = -N;   // 法线一律朝着光来的那边（玫瑰：表在这一格记的两片瓣偶尔不是交点那片）
#if DBG == 3
  gl_FragColor = vec4(0.5 + 0.5 * N, 1.0); return;   // 调试：看法线
#endif
#ifdef SKIN
  vec3 col = skin(vCam + I * t, N, I, px);
#else
#ifdef CSPLIT
  // 色散大的（disp 过了 gems.js 的 SPLIT_AT）照刻面石劈成红绿蓝三束：从这儿往下整段按三束各自的折射率各走一遍，各取自己那个通道。
  //   临界角那圈、腰边那一点彩边就是三束的临界角、出射方向不一样
  vec3 colK = vec3(0.0);
  for (int ch = 0; ch < 3; ch++) {
  iorC = iorK[ch];
#endif

  vec3 upO = normalize(vec3(modelMatrix[0][2], modelMatrix[1][2], modelMatrix[2][2]));   // 世界的上，换到石头里
  vec3 Eamb = irradiance(vec3(0.0, 0.0, 1.0)) * (0.92 / 3.1415927);
  vec3 sigT = sigA + haze;
  // 体散射的多次散射：光往深处衰减 σ_eff = √(3σa·σt)（扩散近似）；单次散射的估计再乘 e^{−√(3(1−a))}（a 是反照率），
  // 半无限厚时总漫反射就落在 Jensen 2001 偶极子公式上（a = 0.55 时约 0.08，0.99 时约 0.65，1 时是 1）
  vec3 sigE = sqrt(3.0 * sigA * sigT);
  Eamb = Eamb * exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4))));
#ifdef BODY
  // 主灯从头顶那份光里拆出来：顺着它折进石头的方向走到石头面上，路越长越暗（扩散的 σ_eff）。不透光的身子就是背着灯那面暗一点；
  // 半透明的，红光这种吸收少的走得深，背光那半边留下一汪浓色，朝灯那边薄处亮
  vec3 kO = normalize(transpose(mat3(modelMatrix)) * kDir), kIn = -refract(-kO, vec3(0.0, 0.0, 1.0), 1.0 / ior);
  vec3 Ek = kE * max(kO.z, 0.0) * (0.92 / 3.1415927) * exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4))));
  Eamb = max(Eamb - Ek, 0.0);
  float kLam = max(dot(N, kO), 0.0) / max(kO.z, 0.05);   // 看进去那一点的弧面朝灯多少（顶上是 1）
#endif
#if defined(SILK) && !defined(BODY)
  // 星光、猫眼（带丝、透光的）：主灯那份也从头顶的匀光里拆出来（照 BODY 那段），顺着它折进石头的方向照身子，路越长越暗。
  //   靠灯那边路短，散回来的光白而亮；离灯远的那边光走了长路，被身子吃得只剩体色（深、浓）。灯打在一侧时，这就是猫眼那半边乳白、半边蜜黄的底子；
  //   灯在正后上方时，是一层跟着灯走的深浅。没有丝（sP.z 是 0）的蛋面不拆，跟原来一样
  vec3 sO = normalize(transpose(mat3(modelMatrix)) * lt[0].xyz), sIn = -refract(-sO, vec3(0.0, 0.0, 1.0), 1.0 / ior);
  vec3 sEk = (sP.z > 0.0 && nLt > 0 ? 1.0 : 0.0) * lc[0] * max(sO.z, 0.0) * (0.92 / 3.1415927) * exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4))));
  Eamb = max(Eamb - sEk, 0.0);
#ifdef STAR_FALLOFF
  sEk *= 0.42 + 0.85 * max(dot(sO, N), 0.0);   // 圆顶朝灯的一边更亮，背光侧只留下散射
#endif
#endif
#ifdef KEYIN
  // 乳白的月光石（studio.js 的 keyIn）：头顶那层匀光压暗（kAmb），侧面那条主灯单按透镜（keyAt）照，跟 FROST 同一套：
  //   没散过的那束按 σt 减、按相函数散一回；散过的按扩散减，多次散射的反照率折扣（alb）只给它；落到磨砂底上的那份见底下 KEYIN 那段
  vec3 kO = normalize(transpose(mat3(modelMatrix)) * kDir), alb = exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4)))), Ek = kE * (0.92 / 3.1415927);
  Eamb *= kAmb;
#endif
#ifdef FROST
  // 主灯从头顶那份光里拆出来，单按透镜（keyAt）照；剩下的棚顶那层匀光照旧从头顶往下穿
  // 多次散射的反照率折扣（alb）只给散开的那份：没散的那束一路按 σt 减过了，再乘一回就把颜色吃了两回，又暗又灰
  vec3 kO = normalize(transpose(mat3(modelMatrix)) * kDir), alb = exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4)))), Ek = kE * (0.92 / 3.1415927);
  Eamb = max(Eamb - Ek * alb * max(kO.z, 0.0), 0.0);
#ifdef VEIN
  vec3 Eamb0 = Eamb / max(alb, vec3(1e-4));   // 带了纹的：棚顶的匀光先不按本色打折，到了哪一层再按那一层的折扣（不然奶黄的层也被染成紫的）
#endif
#endif
#ifdef TRANS
  // 半透明的身子里，光照进去以后哪儿最亮（扩散近似，平行光照进半无限厚的散射体）：没散过的那份按 e^(−σt·l) 减，
  // 散开的那份 c·(e^(−σE·l) − e^(−σt·l)) 先涨后落，c = 3a/(3a−2)（a 是反照率，散得多吃得少的颜色 c 大，封顶 3）。
  // 所以最亮的一层不在表皮上，在里面一个自由程深的地方，往深处按 σE 慢慢暗：光是含在身子里的。
  // 乘 nT 把半无限厚时散回来的总量调回原来那么多（gems.js 倒推颜色用的是同一个式子），只挪光在身子里的分布，不多出光来
  sT = sigT;
  vec3 aT = haze / max(sigT, vec3(1e-4)), qT = sqrt(3.0 * (1.0 - aT));
  cT = mix(vec3(0.0), min(3.0 * aT / max(3.0 * aT - 2.0, 1e-4), vec3(3.0)), step(0.6667, aT));
  nT = (1.0 / (1.0 + qT)) / (0.5 + cT * (1.0 / (1.0 + qT) - 0.5));
#if defined(VLAYER) || defined(STAIN)
  vec3 albB = max(exp(-sqrt(3.0 * sigA / max(sigT, vec3(1e-4)))), vec3(1e-4)), Eamb0 = Eamb / albB, Ek0 = Ek / albB;   // 棚的光先不按本色打折，到了哪一层再按那一层的折扣（FROST 那段同一个道理）
#endif
#endif
#ifdef CBASE
  // 白底座那份（见 CBASE）：主灯换到石头里；棚顶的匀光把主灯那份拆出去（照 FROST），剩下的从头顶往下穿
  vec3 cK = normalize(transpose(mat3(modelMatrix)) * kDir), cUp = max(irradiance(vec3(0.0, 0.0, 1.0)) - kE * max(normalize(kDir).z, 0.0), 0.0);
#endif

  vec3 o = vCam + I * t;
  float ci = -dot(I, N);
  vec3 d = refract(I, N, 1.0 / ior);
#if defined(SILK) && !defined(BODY)
  silkAA = 0.3 * length(fwidth(d));   // 一个像素里视线扫过多宽（盒子滤波的 σ 约宽的三成）
#endif
  float F = fresnel(ci, -dot(d, N), 1.0, ior);
#ifdef SATIN_BASE
  bool fromBase = vCam.z < 0.0 && N.z < -0.9999;
  // 底面朝相机时取宽反射瓣，掠射的镜光也被磨面散开。
  if (fromBase) F = mix(0.045, F, 0.20);
#endif
  vec3 rw = toWorld(reflect(I, N));
#ifndef ENVR
#define ENVR env
#endif
#ifdef LIT_PAD
  vec3 col = F * domeWindow(rw, vec3(0.96));
#elif defined(CLEAN_DOME)
  vec3 col = F * domeWindow(rw, min(kE, vec3(0.66)));
#elif defined(STAR_FALLOFF)
  float room;
  float win = windowShape(rw, 0.52, room);
  vec3 surface = vec3(F * (0.90 * room + 7.2 * win));
  vec3 col = vec3(0.0);
#elif defined(STAR_WINDOW)
  // 只把表面映出的那份摊到柔窗上。丝仍吃原来那盏小灯，灯的位置、角宽和照度都不动。
  vec3 col = F * domeWindow(rw, 0.08 * lc[0]);
#elif defined(GLOSS)
  vec3 col = F * gloss.z * blurEnv(ENVR, rw, gloss.x, gloss.y);   // 蜡状、油脂、树脂光泽：抛光面上满是极细的起伏，棚里的灯映出来是一块糊开的光
#else
  vec3 col = F * textureLod(ENVR, rw, 0.0).rgb;
#endif
#ifdef SATIN_BASE
  if (fromBase) {
    col = vec3(F * (0.09 + 0.22 * max(dot(toWorld(N), normalize(vec3(-0.45, 0.45, 0.77))), 0.0)));
#ifdef STAR_FALLOFF
    surface = vec3(0.0);
#endif
  }
#endif
#if SHAPE == 1
#ifdef GLOSS
  col += F * gloss.z * cards(rw, max(max(gloss.x, length(fwidth(rw))), 0.012));
#else
  col += F * cards(rw, max(length(fwidth(rw)), 0.012));
#endif
#endif
#if SHAPE == 3
  // 陡瓣壁往下的反光，真花里马上撞上隔壁的瓣：镜子里是那片粉的石头（按衬箔反回来的光算，瓣缝里光少再压暗），不是脚下的黑丝绒；一路没碰到石头的照旧映屋子
  if (dot(rw, modelMatrix[2].xyz) < 0.0 && nextPetal(o, reflect(I, N))) col = F * OCC * foil(rw, vec3(1.0));
#endif
#ifdef MOON_GLASS
  // 「体」滑杆实时改雾。玻璃体在细磨底透光，体雾增大后逐渐交给漫射底。
  float clearBody = 1.0 - smoothstep(0.0, 0.70, haze);
  float seeThrough = 0.0;
#endif
  vec3 thr = vec3(1.0 - F), sh_ = vec3(0.0);
#ifdef FISS
  // 裂伸到圆顶表面的那道口子（fissMouth）：那一窄条不照镜子，把四周的光漫散回来一点，往里透的少一截；灌了油、玻璃的口子淡一半
  { float m = fissMouth(o, N, px) * (fN.y > 1.01 ? 0.5 : 1.0);
    col = mix(col, 0.3 * irradiance(toWorld(N)) / 3.1415927, m); thr *= 1.0 - 0.5 * m; }
#endif
#if SHAPE == 2
  if (o.z > 1e-4) { float gv = groove(o, N); thr *= gv; col *= mix(1.0, gv, 0.6); }   // 葡萄状：沟里照进去的光少，映出来的也少（映的多半是隔壁那粒）
#endif
#ifdef GRAIN
  // 颗粒：弧面上这一点是切开的一粒，就换成那粒的镜面反光；不是，就记下视线进去碰到的第一粒多深（只找到光还走得回来的深度）
  float gw;
  vec3 gid;
  float gt = grain(o, d, min(exitLen(o, d), 3.0 / max(min(sigT.r, min(sigT.g, sigT.b)), 0.3)), px, gw, gid);
  if (gt == 0.0) {
    vec3 nG = normalize(N + grT.x * (2.0 * hash33(gid + 1.7) - 1.0) + grT.y * (gq - N * dot(gq, N)));
    float cG = clamp(-dot(I, nG), 0.0, 1.0);
    vec3 FG = grC + (1.0 - grC) * pow(1.0 - cG, 5.0), wn = toWorld(nG);
    // 粒面磨不到镜面那么光（黄铁矿抛光常带麻点）：一份是照四周的光，麻点里的光多半要在金属面上弹两回才出来，颜色乘两回，比镜面那份黄
    col = mix(col, (1.0 - grR) * FG * blurEnv(env, toWorld(reflect(I, nG)), grT.z, grT.w) + grR * 1.6 * grC * grC * irradiance(wn) / 3.1415927, gw);
    thr *= 1.0 - gw;
    gt = -1.0;
  }
#endif
#if defined(VEIN) && defined(FLUOR)
  vec3 vw0 = veinW(o, px);
  float vgl = vG.x * (1.0 - vw0.x - vw0.y - vw0.z) + dot(vG.yzw, vw0);   // 紫外灯下：表皮这一点是哪种身子，发几成光
#endif

#if defined(VEIN) && (defined(FROST) || defined(VLAYER))
  vec3 tauF = vec3(0.0);
#endif
  for (int b = 0; b < BOUNCES; b++) {
    vec3 M;
    float tt = exitT(o, d, M);
    if (b == 0) {
      // 第一段：沿深度按平均衰减重要性取 S 个点，片反光和体散射都在这几个点上算
#ifdef BODY
      float sb = max(min(sigT.r, min(sigT.g, sigT.b)), 0.3);   // 写 body 的身子三色吸收差得远（绿松石红光每厘米几万、绿光几十）：按最透的那色取点，不然那色几乎取不着、身子发灰发暗
#else
      float sb = max(dot(sigT, vec3(1.0 / 3.0)), 0.3);
#endif
      float span = 1.0 - exp(-sb * tt);
#ifdef VEIN
      vec3 tauV = vec3(0.0);
      float sV = 0.0;
#if !defined(TRANS) && !defined(FROST)
      vec3 sAo = sigA;
      float hzo = haze;
      vein(o, px, sAo, hzo);
#endif
#endif
      // 每个点取在自己那一截的正中，深度固定：拉长石的畴边、带纹透光的层边斜着看进去不成台阶，靠的是 fStep 那截路上的盒式平均，
      // 不靠每个像素错开深度（那样错开的花样每帧一样，裸石页只画一帧，册子攒多少帧也平不掉，成一层纱窗、棋盘似的细网点）
      float sj = 0.5;
#ifdef FLORA
      float fs[FLORA], fa[FLORA];   // 苔、枝晶的各片在多深、挡几成
      flora(o, d, tt, px, fs, fa);
#endif
      for (int i = 0; i < S; i++) {
        float s = -log(1.0 - (float(i) + sj) / float(S) * span) / sb;
#if defined(LABRADOR) || (defined(VEIN) && defined(FROST))
        fStep = d * (log(1.0 - float(i) / float(S) * span) - log(1.0 - float(i + 1) / float(S) * span)) / sb;
#endif
        vec3 w = thr * exp(-(sigT - sb) * s) * (span / (sb * float(S))), M2;
#ifdef GRAIN
        if (gt > 0.0 && s > gt) w *= 1.0 - gw;   // 前头挡着一粒
#endif
#ifdef FLORA
        { float s0 = -log(1.0 - float(i) / float(S) * span) / sb, s1 = -log(1.0 - float(i + 1) / float(S) * span) / sb;   // 这个点管的一截路有几成在这片后头，就挡掉几成
          for (int k = 0; k < FLORA; k++) w *= 1.0 - fa[k] * clamp((s1 - fs[k]) / (s1 - s0), 0.0, 1.0); }
#endif
#if defined(VEIN)
#if defined(TRANS) || defined(FROST)
        vec3 sAm = sigA;
        float hz = haze;
        vein(o + d * s, px, sAm, hz);   // 这一点是哪种身子（透光的：光走得深，每个取样点各按自己那层算）
#else
        vec3 sAm = sAo;   // 不透光的：光只在表皮下一两个自由程里散，纹就按弧面切到的那一处算（按各取样点的深度各算一回，斜着的纹墙会错开几道虚影）
        float hz = hzo;
#endif
        // 走到这一点的路上吃掉多少按路过的身子累加（不按本色一路算：青金石里一片白方解石，红光不该被蓝的身子吃掉）
        tauV += (sAm + hz) * (s - sV);
        sV = s;
        w = thr * exp(sb * s - tauV) * (span / (sb * float(S)));
#ifdef GRAIN
        if (gt > 0.0 && s > gt) w *= 1.0 - gw;
#endif
#ifdef MOTTLE
        vec2 mt = mottle(o + d * s);
        sAm *= mt.x;
        hz *= mt.y;
#endif
        vec3 sE = sqrt(3.0 * sAm * (sAm + hz));
#elif defined(MOTTLE)
        vec2 mt = mottle(o + d * s);   // 这一点的吸收、雾各乘几：光照到这儿走的那段路按这里的浓淡算
        vec3 sAm = sigA * mt.x;
        float hz = haze * mt.y;
        vec3 sE = sqrt(3.0 * sAm * (sAm + hz));
#else
        float hz = haze;
        vec3 sE = sigE;
#endif
#ifdef TRANS
#if defined(VLAYER) || defined(STAIN)
        prof(sAm, hz);   // 这一点在哪一层（次生色：这一点多浓），光照进来就按它扩散、按它的反照率打折
        vec3 albm = exp(-sqrt(3.0 * sAm / max(sT, vec3(1e-4))));
        col += w * hz * Eamb0 * albm * deep(exitLen(o + d * s, upO), sE);
        col += w * hz * Ek0 * albm * max(kLam * deep(exitLen(o + d * s, upO), sE), deep(exitLen(o + d * s, kIn), sE));
#else
        col += w * hz * Eamb * deep(exitLen(o + d * s, upO), sE);
        col += w * hz * Ek * max(kLam * deep(exitLen(o + d * s, upO), sE), deep(exitLen(o + d * s, kIn), sE));
#endif
#elif defined(FROST)
#if defined(MOTTLE) || defined(VEIN)
        vec3 sTm = sAm + hz;
#else
        vec3 sTm = sigT;
#endif
#ifdef VEIN
        vec3 albm = exp(-sqrt(3.0 * sAm / max(sTm, vec3(1e-4))));   // 带了纹的：这一层自己的反照率折扣。层差不多竖着，灯从上面照进这一点，一路多半走在同一层里
#else
        vec3 albm = alb;
#endif
#ifdef VEIN
        col += w * hz * frostVol(o + d * s, kO, Eamb0 * albm, Ek, albm, sE, sTm, upO, -d);
#else
        col += w * hz * frostVol(o + d * s, kO, Eamb, Ek, albm, sE, sTm, upO, -d);
#endif
#else
        col += w * hz * Eamb * exp(-sE * exitLen(o + d * s, upO));
#if defined(SILK) && !defined(BODY)
        col += w * hz * sEk * exp(-sE * exitLen(o + d * s, sIn));
#endif
#ifdef KEYIN
        { vec3 ed, edp, es = keyAt(o + d * s, kO, sE, sigT, -d, ed, edp); col += w * hz * Ek * (edp + alb * es); }
#endif
#ifdef BODY
        // 两条路取亮的那条：不透光的身子光只在表皮里散，照多少看那一点的弧面朝不朝灯（颜色不变）；透光的，光还能穿过身子走过来
        col += w * hz * Ek * max(kLam * exp(-sE * exitLen(o + d * s, upO)), exp(-sE * exitLen(o + d * s, kIn)));
#endif
#endif
        vec3 x = o + d * s, n, spec = vec3(0.0);
#ifndef NOLAM
        lamella(x, d, n, spec);
#ifdef FLAKE
        sh_ += w * opalFloor;
#endif
#endif
        if (max(spec.r, max(spec.g, spec.b)) > 1e-4) {
          vec3 dm = reflect(d, n);
          float t2 = exitT(x, dm, M2);
          vec3 tr;
          float T = softExit(dm, M2, tr);
          if (T > 1e-3) sh_ += w * spec * exp(-sigT * t2) * T * layerLight(toWorld(tr));
        }
#ifdef LABRADOR
        if (max(spec2.r, max(spec2.g, spec2.b)) > 1e-4) {   // 交界另一边那块：片歪法不一样，反出去的方向、看见的灯也不一样
          vec3 dm = reflect(d, n2);
          float t2 = exitT(x, dm, M2);
          vec3 tr;
          float T = softExit(dm, M2, tr);
          if (T > 1e-3) sh_ += w * spec2 * exp(-sigT * t2) * T * layerLight(toWorld(tr));
        }
#endif
      }
#if defined(LABRADOR) || (defined(VEIN) && defined(FROST))
      fStep = vec3(0.0);
#endif
#ifdef FLORA
      // 苔、枝晶是哑的，照走到它那儿的光（跟身子里散光的那几个点一个算法），反回来的路上又被身子遮掉一层：越深越淡
#if defined(VLAYER) || defined(STAIN)
      prof(sigA, haze);   // 上面按各点的浓淡换过，换回本色
#endif
      for (int k = 0; k < FLORA; k++) {
        if (fa[k] < 0.004) continue;
        vec3 x = o + d * fs[k];
        vec3 E = Eamb * deep(exitLen(x, upO), sigE) + Ek * max(kLam * deep(exitLen(x, upO), sigE), deep(exitLen(x, kIn), sigE));
        col += thr * exp(-sigT * fs[k]) * fa[k] * mix(fC0, fC1, smoothstep(0.1, 0.8, fa[k])) * E;
        thr *= 1.0 - fa[k];
      }
#endif
#if defined(VEIN) && (defined(FROST) || defined(VLAYER))
      { vec3 sAe = sigA; float hze = haze; vein(o + d * tt, px, sAe, hze); tauF = tauV + (sAe + hze) * (tt - sV); }   // 最后一个取样点到出口那截按出口那层算
#endif
#if defined(SILK) && defined(BODY)
      // 不透光的身子里的丝（虎眼石：石英交代了青石棉，纤维一根根还在，整块都是）：光在身子里散开、被吃掉，最后一回碰到纤维，
      // 顺着纤维的那份不变、横着的镜反，才朝眼睛来。所以亮带的颜色就是身子在这一处散回来的颜色（金带亮金、褐带暗褐），只是全挤在灯的那个方向上。
      // 身子反回多少照 gems.js 倒推颜色那个式子；sP.z 是纤维占几成（调色台那根线）。
      // 亮带宽窄：灯面是一块圆，投到一个方向上的 σ 是半径的一半，折进石头再小 n 倍；纤维排得比金绿宝石里的针乱（sW.z）。
      // 纤维不全是直的，一层层各弯各的（sW；顺着亮带那个方向变得慢、横着变得快）：亮带落在每层上的地方差一点，边是起伏的，转着看一层层轮流亮
      {
#if defined(VEIN) && !defined(TRANS)
        vec3 aS = hzo / max(sAo + hzo, vec3(1e-4));   // 弧面这一处是金带还是褐带
#else
        vec3 aS = haze / max(sigT, vec3(1e-4));
#endif
        vec3 qS = sqrt(3.0 * (1.0 - aS)), Fb = sP.z * aS * exp(-qS) / (1.0 + qS), q = (o + seed * vec3(0.731, 0.377, 0.533)) / sW.y * vec3(0.25, 1.0, 1.0);
        for (int j = 0; j < SILK; j++) {
          float th = 3.1415927 * (float(j) / float(SILK) + 0.5) + sTurn;
          col += thr * Fb * sGain * silkBandA(d, N, normalize(vec3(cos(th), sin(th), sW.x * (2.0 * fbm(q + float(j) * 3.7) - 1.0))), KW / (ior * ior), sW.z * sW.z, 0.35);
        }
      }
#elif defined(SILK)
      // 这一段路上的针：每厘米每组反走几成（针的截面 2r、每格一根、几成的格有），按深度取三个点（跟体散射一样按衰减取），
      // 每点照到的灯光、四周的光都按走到那儿的路被身子和丝吃掉一些，再从那儿反回眼里的路上又吃掉一些：浅处的丝亮、白，深处的暗、带身子的颜色；
      // 腰边视线斜着走、路长，丝光淡下去，身子的颜色浓。四周的光被针散回来那层按 star 那间的照度（sK）。针横着长边排，眼就顺着长边
      if (sP.z > 0.0) {
        float rho = sP.z * 2.0 * sP.y / (sP.x * sP.x), wS = 0.0;
#ifdef FIBER
        // 锂辉石猫眼：丝是极密的生长管，不是匀的一层，顺着管一缕缕密、一缕缕疏（横着细、顺着长）：眼线和两边的丝光都跟着成一缕缕，读成丝绢。种子挪开整片
        rho *= 0.55 + 0.9 * smoothstep(0.3, 0.7, fbm((o + d * min(0.5 * tt, 0.08) + 5.0 * fract(seed * vec3(0.1731, 0.2377, 0.3533))) * vec3(220.0, 5.0, 12.0)));
#endif
        for (int j = 0; j < SILK; j++) wS += silkWeight(j);
        vec3 ext = sigT + 0.6 * rho * wS, acc = vec3(0.0);
        float se = max(dot(ext, vec3(1.0 / 3.0)), 0.3), sp_ = 1.0 - exp(-se * tt);
        vec3 xm = o + d * clamp(1.0 / se - tt * (1.0 - sp_) / max(sp_, 1e-6), 0.0, 0.5 * tt);   // 按衰减加权的平均深度
        for (int k = 0; k < 3; k++) {
          float s = -log(1.0 - (float(k) + 0.5) / 3.0 * sp_) / se;
          vec3 x = o + d * s;
          acc += exp(-(ext - se) * s) * (sp_ / (3.0 * se)) * (silkLit(x, xm, d, ext) + 0.5 * wS * sK * Eamb * exp(-sigE * exitLen(x, upO)));
        }
#ifdef SATIN_BASE
        if (fromBase) acc *= 0.08;
#endif
        col += thr * rho * sGain * acc;
        thr *= exp(-0.6 * rho * wS * tt);
      }
#endif
#ifdef TUBE
      // 雨（一根根透明的管）和裂隙里的液滴：只加壁上反回来的光，挡掉的就是反走的那份
      if (sP.z > 0.0) { vec3 lit = vec3(0.0); float pass = 1.0, ts = tube(o, d, tt, px, ior, lit, pass);
        if (ts >= 0.0) { col += thr * exp(-sigT * ts) * lit; thr *= pass; } }
#ifdef DROP
      if (sP.z > 0.0) { vec3 lit = vec3(0.0); float pass = 1.0, ts = drops(o, d, tt, px, ior, lit, pass);
        if (ts >= 0.0) { col += thr * exp(-sigT * ts) * lit; thr *= pass; } }
#endif
#endif
#ifdef GRAIN
      if (gt > 0.0) thr *= 1.0 - gw;
#endif
#ifdef GLITTER
      { vec3 rd; float w; float tg = glitter(o, d, tt, px, rd, w);
        if (tg >= 0.0) {   // 金属片只镜反：反出去的光穿出弧面去看棚，落在灯上的那几片才亮成金属色；弧面把各处的方向弯得不一样，亮的那块跟着转。
          vec3 x = o + d * tg, M2, tr;   // 别的只映着暗棚和身子里散开的光，暗暗的红褐、铜褐；片子不透光
          float t2 = exitT(x, rd, M2), Tx = softExit(rd, M2, tr);
#ifdef GBLUR
          vec3 gE = blurEnv(env, toWorld(tr), gB.x, gB.y);
#else
          vec3 gE = textureLod(env, toWorld(tr), 0.0).rgb;
#endif
#ifdef FROST
          // 透光那间：身子里散开的那汪光四面照着片子，片子镜反的是 rd 那个方向身子里散过来的光（雾够厚时约 雾/σt 倍的源），背着灯的片子是暗铜色，不是黑点
          // ponytail: 按片子跟前那一点的源算、再打五折（片子挡着自己身后那半边、赤铁矿镜反不全）；要准得沿 rd 积一段
          vec3 gA = 0.5 * haze / max(sigT, vec3(1e-4)) * frostVol(x, kO, Eamb, Ek, alb, sigE, sigT, upO, -rd);
#else
          vec3 gA = 0.25 * min(haze, 1.0) * Eamb;
#endif
          col += thr * exp(-sigT * tg) * gCol * min(w * (Tx * exp(-sigT * t2) * gE + gA), vec3(4.0));   // 封顶同刻面那份：封在像素收到多少上
          thr *= 1.0 - w; } }
#endif
    } else {
#ifdef FROST
      vec3 xm = o + d * (0.5 * tt);
      col += thr * haze / max(sigT, vec3(1e-4)) * (1.0 - exp(-sigT * tt)) * frostVol(xm, kO, Eamb, Ek, alb, sigE, sigT, upO, -d);
#else
      col += thr * haze / max(sigT, vec3(1e-4)) * (1.0 - exp(-sigT * tt)) * Eamb * exp(-sigE * exitLen(o + d * (0.5 * tt), upO));
#ifdef KEYIN
      { vec3 xm = o + d * (0.5 * tt), ed, edp, es = keyAt(xm, kO, sigE, sigT, -d, ed, edp); col += thr * haze / max(sigT, vec3(1e-4)) * (1.0 - exp(-sigT * tt)) * Ek * (edp + alb * es); }
#endif
#endif   // 玻璃体（体色、雾都是零）不能零除零：坏数会被泛光抹满整张
    }
#ifdef PHANTOM
    if (b == 0) phantom(o, d, tt, px, sigT, Eamb, col, thr);   // 只画直接看进去的那一眼：平底全反射会把朝上那几面粉映成一大片灰影，盖住山形（真蛋面的底也多半不抛光）
#endif
#ifdef HAIR
    if (b == 0) hairs(o, d, tt, px, sigT, hG * inGlow(o + d * (0.4 * tt)), col, thr);   // 极细的毛，只画直接看进去的那一眼
#endif
#ifdef RUTILE
    // 每一段都查：抛光的平底全反射回来的那段里也看得见针，有的地方成双（真的发晶蛋面就这样）
    { float w; vec3 A, h; float tn = needle(o, d, tt, px, w, A, h);
      if (tn >= 0.0) { col += thr * w * exp(-sigT * tn) * needleLight(o + d * tn, d, A, h, h.y * px); thr *= 1.0 - w; } }
#endif
#ifdef FISS
    fissure(o, d, tt, px, fI, sigT, col, thr);   // 裂隙：每一段都算，平底全反射回来的那段里也映着一份
#endif
#ifdef FLUOR
#ifdef VEIN
    col += thr * fl * vgl * (1.0 - exp(-sigT * tt)) / max(sigT, vec3(1e-4));
#else
    col += thr * fl * (1.0 - exp(-sigT * tt)) / max(sigT, vec3(1e-4));   // 这段路上各处发的光，走到段头还剩的
#endif
#endif
#ifdef ZONES
    thr *= exp(-zoneTau(o, d, tt) - haze * tt);   // 分色的：吸收按走过的那几块颜色积
#elif defined(VEIN) && (defined(FROST) || defined(VLAYER))
    thr *= exp(b == 0 ? -tauF : -sigT * tt);   // 带了纹、透光的：第一段按路过的那几层积（底上那汪光透过哪几层出来）；往后弹的按本色
#else
    thr *= exp(-sigT * tt);
#endif
    o += d * tt;
#ifdef SATIN_BASE
    // 从底面看进圆顶，保留首段实际穿过的颜色、纹理和包体。底面把后续方向打散，
    // 用宽窗的平均透光代替单根镜面光线反复全反射，避免把灯拍成一圈圈白环。
    if (fromBase) {
      vec2 q = (vCam.xy + I.xy * t) / R.xy;
      float lamp = 0.10 + 0.24 * max(dot(toWorld(M), normalize(vec3(-0.40, 0.46, -0.79))), 0.0);
#ifdef RUTILE
      lamp *= 0.04;   // 发晶背后是黑绒，保留金红石针的反差
#elif defined(LABRADOR)
      lamp *= 0.32;   // 暗棚的透射补光也随棚压低
#endif
      col += thr * lamp * (1.0 - 0.38 * dot(q, q));
      sh_ *= 0.20;
#ifdef MOON_GLASS
      seeThrough = 0.46 * clearBody * dot(thr, vec3(0.33333));
#endif
      thr = vec3(0.0);
      break;
    }
#endif
#ifdef MOON_GLASS
    if (clearBody > 0.0 && b == 0) {
      // 细磨底把出射光散到一束方向。用圆顶折入的方向估计光束中心，保留实际路径的吸收。
      // 不按单根光线在平底是否全反射切换颜色和透明度，否则斜看会出现一道硬月牙。
      vec3 inside = mat3(viewMatrix) * toWorld(d);
      // 近正面按平底折射。偏转时让有效法线渐向观察轴靠拢，临界角附近连续展宽。
      vec3 axis = mat3(viewMatrix) * toWorld(vec3(0.0, 0.0, -1.0));
      vec3 base = normalize(mix(vec3(0.0, 0.0, -1.0), axis, 0.32 * smoothstep(0.0, 1.0, -axis.z)));
      vec3 tangent = ior * (inside - dot(inside, base) * base);
      float k = 1.0 - dot(tangent, tangent);
      vec3 w = normalize(tangent + sqrt(0.5 * (k + sqrt(k*k + 0.016))) * base);
      float pass = 0.94 * smoothstep(0.0, 0.55, ci);
      float key = max(dot(w, normalize(vec3(-0.50,0.55,-0.63))), 0.0);
      float fill = max(dot(w, normalize(vec3(0.80,-0.48,-0.27))), 0.0);
      float rim = max(dot(w, normalize(vec3(-0.66,-0.69,-0.23))), 0.0);
      vec3 light = vec3(0.05,0.058,0.074) + vec3(0.84,0.92,1.0) * (0.28*pow(key,5.0) + 0.88*pow(key,32.0))
        + vec3(1.0,0.96,0.91) * (0.58*pow(fill,14.0) + 0.25*pow(rim,30.0));
      vec3 through = thr * clearBody;
      // 光束靠近边缘时收窄，底部保留一弯柔和的折光。
      float arc = dot(w, normalize(vec3(-0.30,0.85,-0.43)));
      light += vec3(0.36,0.50,0.68) * exp(-250.0 * (k-0.24)*(k-0.24)) * pow(max(arc,0.0),4.0);
      col += through * light;
      seeThrough += 0.52 * pass * dot(through, vec3(0.33333));
      thr *= 1.0 - clearBody;
      if (clearBody >= 1.0) break;
    }
#endif
#ifdef LIT_PAD
    // 斜视时光束中心会从底面移到弧面。磨砂底的光在腰边连续衰减，
    // 避免光束刚越过底边就在圆顶里切出一块深色半圆。
    float pad = M.z < -0.9 ? 1.0 : 1.0 - smoothstep(0.0, 0.60, o.z / R.z);
    if (pad > 0.0) {
      vec2 q = o.xy / R.xy - vec2(0.23, -0.30);
      float light = 0.065 + 1.04 * exp(-1.75 * dot(q, q));
      // 入射光穿过圆顶的距离 L，出射的实际段长 tt 已计入 thr。散开的光在逃逸锥外会折回，再穿一次身子到达底面。
      // 用余弦加权半球的平均斜程（2 倍厚度）估计每次往返，按通道累加内反射。
      float L = exitLen(o, upO);
      float escape = 1.0 / (ior * ior);
      vec3 incoming = exp(-sigT * L);
      vec3 bounce = exp(-min(sigE, sigT) * (4.0 * exitLen(o, vec3(0.0, 0.0, 1.0))));
#ifdef FROST
      // 棚光在磨砂底的散射仍由透镜计算，灯板只补透光。
      col += thr * pad * frostBase(o, kO, Eamb, Ek, alb, sigE, upO, sigT);
#endif
      col += thr * pad * light * incoming * escape / (1.0 - (1.0 - escape) * bounce);
      thr *= 1.0 - pad;
      if (pad >= 1.0) break;
    }
#endif
    if (dot(d, M) < 0.0) M = -M;   // 出口的外法线一律顺着光走的方向
#ifdef KEYIN
    // 乳白的月光石，磨砂的底（真蛋面多半只抛弧面）：主灯经弧面这只透镜收拢、落到底上的光，从里面漫反回去 KEYIN 那么多（照 frostBase，没散过的只背散回一小份）。
    //   离灯远的那半边收得最紧，身子里透着亮。棚顶的匀光照旧不落底（GROUND）；视线照旧往下走，底上的全反射、透出去那份不动
    if (M.z < -0.9) { vec3 ed, edp, es = keyAt(o, kO, sigE, sigT, vec3(0.0, 0.0, 1.0), ed, edp); col += thr * Ek * (0.008 * ed + KEYIN * alb * es); }
#endif
    // 抛光的底（PBASE，冰种）：好料的底也抛光，光从底透出去落进黑丝绒，身子不再罩一层底上反上来的灰白，看得进去、像冰。
    //   过了临界角的那份照旧当磨砂底（GROUND）不弹回圆顶：真全反射回去，68° 看下去前缘一弯亮月牙
#if defined(FROST) && !defined(PBASE) && !defined(CBASE)
    // 透光料把体雾调到零时也会进 CBASE，白卡接管平底，别让这里的黑绒底提前截住光。
    // 磨砂的平底：视线落到底上，看见的是这一处被照亮的漫光，不是灯的倒影。照到这儿的是棚顶的匀光往下穿过这么厚的身子、
    // 主灯的光经弧面这只透镜收拢过来（离灯远的那半边收得最紧、最亮），各按路上的吸收、雾减；从里面漫反回去 FROST 那么多，再穿身子出来（thr 里）。
    // 透出底去的光落在黑丝绒上没了，全反射也没有：视线到此为止
#ifdef VEIN
    // 带了纹的：底上这一处在哪一层，照下来的光就按那一层算（层差不多竖着，从弧面一路下来多半是同一层）
    if (M.z < -0.9) { vec3 sAf = sigA; float hzf = haze; vein(o, px, sAf, hzf); vec3 sTf = sAf + hzf;
      vec3 albf = exp(-sqrt(3.0 * sAf / max(sTf, vec3(1e-4))));
      col += thr * frostBase(o, kO, Eamb0 * albf, Ek, albf, sqrt(3.0 * sAf * sTf), upO, sTf); thr = vec3(0.0); break; }
#else
    if (M.z < -0.9) { col += thr * frostBase(o, kO, Eamb, Ek, alb, sigE, upO, sigA + haze); thr = vec3(0.0); break; }
#endif
#endif
#ifdef TRANS
    // 半透明的身子，光一路走到磨砂的底上：底是一块毛玻璃，从里面看把照到它的光漫反回去 BASE 那么多（gems.js 倒推颜色时也算了这份）。
    // 照到底上这一点的，是棚顶的光往下穿过这儿那么厚的身子、主灯的光顺着灯的方向穿过来那段路，各按扩散衰减；
    // 离灯远的那半边，光穿的身子长，红这种吸收少的颜色剩得多：背着灯那边底上亮着一汪更浓、更暖的光，薄的边上隔得近、透得亮
    // 不管视线是直接看到底，还是先在弧面里面反了一下再落到底上（靠边那一圈），都看得见这块底：不然中间和边上一圈明暗断开，像套了个壳
#ifdef VLAYER
    if (M.z < -0.9) { vec3 sAf = sigA; float hzf = haze; vein(o, px, sAf, hzf); prof(sAf, hzf); vec3 sEf = sqrt(3.0 * sAf * sT);   // 底上这一处在哪一层，就按那一层算
      col += thr * TRANS * exp(-sqrt(3.0 * sAf / max(sT, vec3(1e-4)))) * (Eamb0 * deep(exitLen(o, upO), sEf) + Ek0 * deep(exitLen(o, kIn), sEf)); }
#elif defined(STAIN)
    if (M.z < -0.9) { vec2 mt = mottle(o); vec3 sAf = sigA * mt.x; prof(sAf, haze * mt.y); vec3 sEf = sqrt(3.0 * sAf * sT);   // 底上这一处多浓，就按它算
      col += thr * TRANS * exp(-sqrt(3.0 * sAf / max(sT, vec3(1e-4)))) * (Eamb0 * deep(exitLen(o, upO), sEf) + Ek0 * deep(exitLen(o, kIn), sEf)); }
#else
    if (M.z < -0.9) col += thr * TRANS * (Eamb * deep(exitLen(o, upO), sigE) + Ek * deep(exitLen(o, kIn), sigE));
#endif
#endif
#ifdef CBASE
    // 抛光的平底，石头坐在跟底一样大的白底座上（真拍透明蛋面就是这样：贴着台面坐，拍完抠图；页面上看不见底座，棚的环境图不动）。
    //   视线落到底上按菲涅耳分：没过临界角的那份 1 − F 透下去，看见的是被穿过石头的光照亮的那块纸，亮 = 反照率 × 照度 / π，跟往哪个方向看没关系，
    //   正中透过去是亮的，临界角那儿 T 往 0、F 往 1，圈里圈外连着，不一刀切；反回来的那份 F（过了临界角是全部）接着在圆顶里弹，跟弧面一样。
    //   不垫底座、透出去按方向取环境图（石头悬空）不行：透出去那片是底下半个棚的鱼眼图，临界角那圈正落在地平线上，圆顶里套出一只明暗分开的盘，像虹膜
#ifdef CFROST
    // 底细磨不抛（g.cab.frost，海蓝宝）：贴着白卡的毛玻璃，从里面看哪个方向都是这一处卡上的光漫进来 CFROST 那么多，没有临界角。
    //   抛光底斜着看，过了临界角那边全反射看见上面暗的棚、没过的透下去看见亮卡，一刀横线；磨砂底亮暗跟着卡一路慢慢变
    if (M.z < -0.9) { col += thr * CFROST * padAt(vec3(o.xy, 0.0)); thr = vec3(0.0); break; }
#endif
    if (M.z < -0.9) {
#ifdef CLEAN_DOME
      // 干净的圆顶按细磨底与白卡贴合来算，避免全反射在腰边切出暗月牙。
      col += thr * rho / 3.1415927 * standE(o, cK, cUp, upO);
      thr = vec3(0.0);
      break;
#else
      vec3 tb = refract(d, -M, ior);
      float Fb = dot(tb, tb) > 0.0 ? clamp(fresnel(dot(d, M), dot(tb, M), ior, 1.0), 0.0, 1.0) : 1.0;
      col += thr * (1.0 - Fb) * rho / 3.1415927 * standE(o, cK, cUp, upO) + thr * (1.0 - Fb) * padLit(o.xy);
      thr *= Fb;
      d = reflect(d, M);
      if (max(thr.r, max(thr.g, thr.b)) < 0.01) break;
      continue;
#endif
    }
#endif
#ifdef GBASE
    // 细磨的平底（幽灵水晶、带丝的、分色的用，各自的道理见 cabochonMesh）：落到底上看见的是底下那半个棚透过磨砂面漫进来的匀光，透过的约八成五，到此为止。
    //   身子里这层匀光托着幻影；换成抛光底加白底座，亮底把幻影洗淡
    if (M.z < -0.9) {
      vec3 pad = 0.85 * irradiance(toWorld(vec3(0.0, 0.0, -1.0))) / 3.1415927;
#if defined(PHANTOM) && !defined(PIECE)
      // 幽灵水晶本身无色，斜向亮棚时磨砂底会透成白板。收住底光，保留晶内的层次。
      pad /= 1.0 + 1.7 * max(pad.r, max(pad.g, pad.b));
      pad *= 0.15;   // 只减弱平底的匀光，保留弧面高光和绿幽灵的层次。
#endif
      col += thr * pad;
      thr = vec3(0.0);
      break;
    }
#endif
    vec3 tr = refract(d, -M, ior);
    if (dot(tr, tr) > 0.0) {
      float Fo = clamp(fresnel(dot(d, M), dot(tr, M), ior, 1.0), 0.0, 1.0);
      col += thr * (1.0 - Fo) * outEnv(toWorld(tr), exp(-sigT * tt));
      thr *= Fo;
      if (M.z < -0.9) break;   // 平底当不抛光的（真蛋面的底多半不抛光）：没到全反射的那部分光不再照镜子。不然主灯在底面上再映出一个小亮点，跟弧面外面映的那个竖着成一对；环形灯也在底上再映一圈，套在外面那圈外头
    }
#if defined(BODY) || defined(GROUND)
    if (M.z < -0.9) break;   // 不透明、半透明的蛋面（写 body 的）底是磨砂的，连全反射也没有：不然亮棚那盏灯在底上反上来，身子里浮出一块边缘利落的亮斑
    // 带雾、带片、带丝的（GROUND）底也是磨砂的：真蛋面多半只抛弧面。抛光的平底在腰边一圈全反射，映出棚里的光，
    //   68° 看下去圆顶底下浮出一弯浅灰的边，像坐在一只白碟子里；身子里看得见一圈底的轮廓，套在圆顶里像个虹膜。磨砂的底那圈只剩身子的颜色
#endif
    d = reflect(d, M);
    if (max(thr.r, max(thr.g, thr.b)) < 0.01) break;
  }
  col += thr * outEnv(toWorld(d), vec3(1.0));
#if DBG == 1
  col = sh_;
#elif DBG == 2
#else
#ifdef OPAL
  float peak = max(sh_.r, max(sh_.g, sh_.b));
#ifdef FLAKE
  // 先等比例压峰，避免后面的色调映射把整片亮色洗白。仅给极小的峰尖留白。
  sh_ *= (1.0 + 0.064 * peak) / (1.0 + 0.82 * peak);
  sh_ += 0.18 * smoothstep(2.1, 4.9, peak);
#else
  sh_ += 0.12 * smoothstep(0.9, 2.5, peak) * (peak - sh_);
#endif
#endif
#ifdef MOON_GLASS
  // 片层游彩仍跟灯走，玻璃体的高光保留颜色，不让正面饱和成一整片白。
  float peak = max(sh_.r, max(sh_.g, sh_.b));
  // 白色晕彩保留中心到边缘的渐变，蓝色和彩虹色的片层沿用原来的强度。
  float neutral = smoothstep(0.68, 0.94, min(sh_.r, min(sh_.g, sh_.b)) / max(peak, 1e-4));
  float high = max(peak - 0.35, 0.0);
  float whiteRoll = (0.35 + high / (1.0 + 1.9 * high)) / max(0.35, peak);
  sh_ *= mix(mix(1.0, whiteRoll, neutral), 0.74 / (1.0 + 0.78 * peak), clearBody);
#endif
  col += sh_;
#ifdef STAR_FALLOFF
  // 斜视穿过更长的有色层。窗在抛光表面，不与内部透光一同衰减。
  vec3 entry = vCam + I * t;
  float slant = max(1.0 / max(ci, 0.1) - 1.0, 0.0);
  // 针束疏密略有变化，沿石头局部坐标取样，缩小时渐隐。
  vec3 threads = entry * vec3(220.0, 60.0, 78.0);
  float fine = 1.0 - smoothstep(0.65, 2.8, length(fwidth(threads)));
  col *= 1.0 + 0.105 * fine * (noise(threads) - 0.5);
  vec3 trans = 0.055 + 0.945 * exp(-(1.22 + 0.135 * sigA) * slant);
#if SILK == 6
  col *= 0.51;
  col += vec3(0.015, 0.021, 0.03) * max(dot(N, sO), 0.0);
#else
  vec3 winDir = normalize(transpose(mat3(viewMatrix) * mat3(modelMatrix)) * vec3(-0.72, 0.70, 0.12));
  // 窗的透射亮部落在远侧，沿主灯方向移动。深色料里只剩下透过有色层的窄带。
  vec2 focus = (entry.xy / R.xy - 0.86 * sO.xy + 0.55 * winDir.xy) * vec2(1.74, 2.48);
  float pool = exp(-dot(focus, focus));
  vec3 deep = exp(-0.48 * sigA);
  vec3 warm = mix(vec3(1.0, 0.96, 0.90), vec3(1.65, 0.78, 0.71), smoothstep(0.1, 1.7, sigA.g));
  col = col * 0.56 + pool * deep * warm;
#endif
  col = surface + trans * col;
#if defined(STAR_MILK) && SILK != 6
  // 月光石和芙蓉石在腰部也能透出散射光。只补有色层的光，保留抛光窗和星心。
  vec3 milk = STAR_MILK * (Eamb + sEk) * deep;
  col += (1.0 - 0.67 * trans) * (1.0 - 0.45 * F) * milk;
#endif
#endif
#endif
#ifdef CSPLIT
  colK[ch] = col[ch];
  }
  vec3 col = colK;
#endif
#ifdef CLEAR_SUGAR
  // 透明糖塔的四块宽面会把整扇柔窗送进相机。保留背光一侧和细小的色差。
  float peakLight = max(col.r, max(col.g, col.b));
  float over = max(peakLight - 0.48, 0.0);
  col *= (0.48 + over / (1.0 + 2.5 * over)) / max(peakLight, 0.48);
#endif
#endif   // SKIN
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#if defined(MOON_GLASS) && defined(TONE_MAPPING)
  // 直接画到透明画布时留出透纸的份额。预乘输出保留反光，不能压暗亮窗和星线。
  float glossPeak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
  gl_FragColor.a = max(glossPeak, 1.0 - clamp(seeThrough, 0.0, 0.48));
#endif
${WEIGH}
}`;

const rad = d => d * Math.PI / 180;
// 透明圆顶的白底座（见着色器 CBASE）是贴着平底坐的一张白卡。STAND_RHO 它的反照率：扫过 0.45–0.85 量出来的那档，浅色的石头跟原来细磨底时差不多一样亮
//   （白纸 0.85 亮三十上下、锆石里浮出一只淡内圆；再低皇家蓝发暗，到灰卡圆顶里成虹膜）。STAND_DK 料按几成深：原来的 deep 按光只穿一回倒推，
//   垫了底座正中那份光下去、上来走两趟，料按一半深脸面才是颜色名那个颜色
const STAND_RHO = 0.55, STAND_DK = 0.5;
// 透光棚的灯板也按圆蛋面标定浓度，取正上方灯箱 GLASS.top 的双程档。实际大小仍按每段厘米数计算。
const PAD_DEEP = 1.6;
const envMip = a => Math.max(0, Math.log2(a / (Math.PI / 2 / 512))) + 0.2;   // 糊开 a 弧度，取 512 的环境图第几级

// 光泽（gems.json 里写 gloss）：表面反光糊开几度（高斯 σ）、反多少。没写的是镜面，跟刻面一样利。
// 玻璃光泽抛得像镜子；蜡状（绿松石、玉髓）高光宽而柔；油脂（羊脂玉）更散，一片油光；树脂（煤精、琥珀）介于两者，带点绒感
const GLOSS = { vitreous: [1.5, 1], subvitreous: [4, 0.95], waxy: [10, 0.9], greasy: [18, 0.85], resinous: [7, 0.95] };

// 网格只管覆盖像素：半球 + 底面圆片，略放大一点，免得解析的轮廓被多边形切掉一丝
function shape(rx, ry, rz) {
  const dome = new THREE.SphereGeometry(1, 72, 24, 0, 2 * Math.PI, 0, Math.PI / 2).rotateX(Math.PI / 2).toNonIndexed();
  const base = new THREE.CircleGeometry(1, 72).rotateX(Math.PI).toNonIndexed();
  const pos = new Float32Array([...dome.attributes.position.array, ...base.attributes.position.array]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.scale(rx * 1.015, ry * 1.015, rz * 1.015);
  geo.computeBoundingSphere();
  return geo;
}

// g：摊平的一颗（种的光学 + 颜色自己的）；size：腰的长径（厘米）；env：studio() 给的。
// g.dbg 调试用：1 只看片反回来的光，2 不要片反光（只看体色和表面）
// 糖塔的样子：方底四个角收得紧（sq 越大越方），四面只微微鼓（pc 越接近 1 越像直的金字塔）；高是宽的 0.8
export const SUGAR = { sq: 6, pc: 0.86, h: 1.6,
  // 写 body 的（不透光、半透光）糖塔顶抛圆多大（R 的几成，见着色器 SHAPE 1 的 BODY 那段）。低处的白卡跟着棚走（studio.js 的 DARKB.sugar）
  tip: 0.12 };
// 糖塔外面套一层稍大的网格，只管覆盖像素（形状在着色器里算）
function sugarGeo(r, h) {
  const SQ = SUGAR.sq, PC = SUGAR.pc, rings = 28, seg = 96, pos = [], idx = [];
  const at = (u, a) => { const s = r * (1 - u) ** PC * 1.03 + 0.002, c = Math.cos(a), sn = Math.sin(a);
    return [s * Math.sign(c) * Math.abs(c) ** (2 / SQ), s * Math.sign(sn) * Math.abs(sn) ** (2 / SQ), h * u * 1.01]; };
  for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) pos.push(...at(i / rings, 2 * Math.PI * j / seg));
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, b, b + seg, a, b + seg, a + seg); }
  const c = pos.length / 3;
  pos.push(0, 0, 0);
  for (let j = 0; j < seg; j++) idx.push(c, (j + 1) % seg, j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}
// g.sugar：切成糖塔（见 SUGAR）；
// g.rose：整颗雕成一朵玫瑰 { lo, hi 包围盒, blend 交接圆角 }，每片瓣的位置用 setRose(mesh, petals) 填（开花时每帧填，画之前重烤）
// 玫瑰的形状烤成三维表：一层一层画，每个格子算「离石头面多远」（里面是负的），第二个通道记最近的两片瓣是哪两片（交点上解析地算法线用）。
// 每片瓣顺着 x 长 L、最宽 W、中线最厚 T，横着兜起来（两边翘多高是半宽的 cup 成）、梢头往后卷（卷多深是长的 curl 成），
// 摆在自己的位置上（rsR 把花头坐标转进这片瓣，rsO 是瓣根），几片并成一块，交接处一道利落的缝
const ROSE_BAKE = /* glsl */`
${PETAL}
uniform vec3 bLo, bHi, cells;
uniform float slice, blend;
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
void main() {
  vec3 p = bLo + vec3(gl_FragCoord.xy, slice + 0.5) / cells * (bHi - bLo), n;
  float f = 1e3, f1 = 1e3, f2 = 1e3;
  int i1 = 0, i2 = 0;
  for (int i = 0; i < 16; i++) {
    if (i >= rsN) break;
    float g = petalF(rsR[i] * (p - rsO[i]), rsD[i], rsC[i], rsS[i], n);
    if (g < f1) { f2 = f1; i2 = i1; f1 = g; i1 = i; } else if (g < f2) { f2 = g; i2 = i; }
    f = smin(f, g, blend);
  }
  gl_FragColor = vec4(f, float(i1 * 16 + i2), 0.0, 1.0);
}`;
const QUAD_VERT = /* glsl */`void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
function roseBaker(g) {
  const [lo, hi] = [g.rose.lo, g.rose.hi], size = hi.map((h, i) => h - lo[i]), cell = Math.max(...size) / 160;
  const cells = size.map(x => Math.max(8, Math.round(x / cell)));
  const rt = new THREE.WebGL3DRenderTarget(cells[0], cells[1], cells[2], { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const mat = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader: ROSE_BAKE, depthTest: false, depthWrite: false, uniforms: {
    rsR: { value: Array.from({ length: 16 }, () => new THREE.Matrix3()) }, rsO: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) },
    rsD: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, rsC: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) }, rsS: { value: Array.from({ length: 16 }, () => new THREE.Vector2()) }, rsN: { value: 0 },
    bLo: { value: new THREE.Vector3(...lo) }, bHi: { value: new THREE.Vector3(...hi) }, cells: { value: new THREE.Vector3(...cells) },
    slice: { value: 0 }, blend: { value: g.rose.blend } } });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return { rt, mat, scene, cam, cells, dirty: true };
}
// 开花时每帧改瓣的摆法：只记下来、标脏，下一次画这颗石头之前在显卡上重烤（three.js 的 Reflector 也是在 onBeforeRender 里另画一张）
export function setRose(m, petals) {
  const k = m.userData.baker, u = k.mat.uniforms;
  petals.forEach((p, i) => { u.rsR.value[i].copy(p.R); u.rsO.value[i].copy(p.B); u.rsD.value[i].set(p.L, p.W, p.T, p.cup); u.rsC.value[i].set(p.curl, ...p.cuts, p.bend ?? 0); u.rsS.value[i].set(p.wide ?? 0, p.tip ?? 0); });
  u.rsN.value = petals.length;
  k.dirty = true;
}
function bakeRose(renderer, k) {
  const prev = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
  for (let z = 0; z < k.cells[2]; z++) { k.mat.uniforms.slice.value = z; renderer.setRenderTarget(k.rt, z); renderer.render(k.scene, k.cam); }
  renderer.setRenderTarget(prev, face, mip);
  k.dirty = false;
}
export function cabochonMesh(g, size, env, ru = {}) {   // ru：发晶的针照哪个种子、哪个外框摆（gems.js 的 cabNeedles）
  const profile = PROFILES[g.cut], rx = size / 2;
  const ry = rx * (profile ? profile[1] : g.sugar ? 1 : g.ratio ?? 0.78);
  const rz = profile ? rx * profile[2] : g.sugar ? SUGAR.h * rx : 2 * ry * (g.dome ?? 0.5);
  const lab = g.phen === 'labradorescence' || g.phen === 'opal', lobe = rad(g.lobe ?? (lab ? 6 : 8)), tilt = rad(g.tilt ?? 0);
  // 取点：带纹、透光的（蓝约翰）看得深，竖着的层斜着看过去，取点少了会错开成一级级虚影，多取一倍
  const extra = {}, defines = { NL, S: g.rose ? 2 : lab ? 8 : g.vein && !g.sig ? 10 : 5, BOUNCES: g.rose ? 3 : 4, ...(g.phen ? {} : { NOLAM: 1 }), DBG: g.dbg ?? 0, ...(!g.sig && (g.phen || g.haze && !g.autoHaze || g.silk?.fill > 0 && !g.silk.fluid) ? { GROUND: 1 } : {}), ...(lab ? { LABRADOR: 1 } : {}), ...(canGlow(g) ? { FLUOR: 1 } : {}), ...(g.silk ? g.silk.fluid ? { TUBE: 1, DROP: g.silk.fluid.sheets } : { SILK: g.silk.dirs ?? 1 } : {}), ...(g.silk?.tube && !g.silk.fluid ? { FIBER: 1 } : {}), ...(g.stack && !lab ? { STACK: 1 } : {}), ...(g.phen && !lab && g.silk?.fill > 0 ? { EYE: 1 } : {}), ...(g.sig ? { BODY: 1 } : {}), SHAPE: profile ? profile[0] : g.rose ? 3 : g.sugar ? 1 : g.grape ? 2 : 0, SQ: SUGAR.sq.toFixed(2), PC: SUGAR.pc.toFixed(2) };
  const ior = [g.ior ?? 1.53].flat().reduce((a, b, _, l) => a + b / l.length, 0);   // 集合体点测是一段（孔雀石、菱锰矿）：取中间
  // 透明光滑的圆顶坐在白底座上（见着色器 CBASE）。糖塔不在这儿，留原来的抛光底、透出去看棚：四面不是椭球，主灯走不了圆顶这只透镜，垫了底座只是整颗发浅、像冰糖。
  // 写了 book: "ice" 的（发晶）进暗场那间（studio.js 的 ice），抛光底不垫底座，透出去落进黑绒：无色的身子垫了白卡是一块灰白的奶玻璃
  if (dome(g) === 'glass' && !g.rose && !g.sugar && !profile && g.book !== 'ice') {
    if (g.phantom || g.silk?.fill > 0 && !g.silk.fluid || g.zones) defines.GBASE = 1;   // 幽灵水晶留细磨底：幻影要身子里那层匀光托着，垫了亮底座幻影被洗淡。带丝的（星光、猫眼）也留：真的这类石头底多半留粗、留厚保重量。分色的（双色、西瓜）也留：白底座那份光按整颗一个体色算，照不准分色的料，绿那半被染灰；分界在抛光底上全反射又折出一道
    else {
      const L = env.lights?.[0];
      defines.CBASE = 1;
      Object.assign(extra, { kDir: { value: new THREE.Vector3(...(L?.dir ?? [0, 0, 1])) }, kE: { value: new THREE.Vector3(...(L?.I ?? [0, 0, 0])) }, kR: { value: L?.rad ?? 0 }, rho: { value: STAND_RHO } });
      if ((g.disp ?? 0) > SPLIT_AT) { defines.CSPLIT = 1; extra.iorK = { value: new THREE.Vector3(...RGBX.map(x => ior + g.disp * x)) }; }   // 色散大的照刻面石的门槛劈三束
    }
  }
  if (g.zones) {   // 分色：数在 gems.js 的 tint 里填
    defines.ZONES = g.zones.type === 'core' ? 2 : 1;
    Object.assign(extra, { zS: { value: Array.from({ length: 18 }, () => new THREE.Vector3()) }, zB: { value: new Array(17).fill(99) }, nZ: { value: 1 }, zW: { value: 0 } });
  }
  const frost = !g.sig && g.room === 'clear';   // 进亮棚透光那半边、写 color（不写 body）的：雾轻、看得进去的半透明蛋面，光真的在身子里走，平底磨砂（见 FROST）
  if (plainDome(g) && (frost || g.phen === 'adularescence') && !env.uv) defines.LIT_PAD = 1;
  if (defines.SHAPE === 0 && (!g.sig || lab && !g.opaque) && !env.uv && g.piece == null) defines.SATIN_BASE = 1;
  if (g.species === 'moonstone' && g.phen && defines.SHAPE === 0 && !env.uv) defines.MOON_GLASS = 1;
  if (g.sig || frost) {   // 主灯：棚的灯单里第一盏
    const L = env.lights?.[0];
    Object.assign(extra, { kDir: { value: new THREE.Vector3(...(L?.dir ?? [0, 0, 1])) }, kE: { value: new THREE.Vector3(...(L?.I ?? [0, 0, 0])) } });
    if (frost) { defines.FROST = BASE.toFixed(3); extra.kR = { value: L?.rad ?? 0 }; }
    if (frost && g.polished) defines.PBASE = 1;   // 底也抛光的（见着色器 PBASE）
  }
  if (env.key && !g.sig && !frost && (g.haze || defines.LIT_PAD) && !g.autoHaze) {   // 只写 haze 的乳白石头进 pol 那间：身子从侧面那条主灯照进来（studio.js 的 keyIn）
    defines.KEYIN = BASE.toFixed(3);   // 值是磨砂底反回去几成
    Object.assign(extra, { kDir: { value: new THREE.Vector3(...env.key.dir) }, kE: { value: new THREE.Vector3(...env.key.I) }, kR: { value: env.key.rad }, kAmb: { value: new THREE.Vector3(...env.key.amb) } });
  }
  if (g.sig && !g.opaque) defines.TRANS = BASE.toFixed(3);   // 半透明的（没写 opaque）：光走得到底，底上那汪光；值是磨砂底反回去几成
  if (g.mottle || (g.sig || frost) && (g.vein || g.grain)) extra.seed = { value: g.seed ?? (g.sugar ? g.sugarSeed : undefined) ?? g.seed0 ?? [...g.cn].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 997, 7) };   // 没给种子的按名字取一个，每颗不一样；sugarSeed：糖塔从原石别处切（花纹定在料里，换一处料）
  if (g.mottle) {   // 不匀：一团约 1.5 毫米（只写 color 的雾身子也认：紫锂辉石猫眼料的颜色一块块深浅）
    defines.MOTTLE = 1;
    if (g.stain) defines.STAIN = 1;
    extra.mot = { value: new THREE.Vector3(g.mottle, 0.15, g.streak ?? 1) };
    if (g.stain) {   // 次生色：细裂离竖直偏 20°，浓淡朝一个离水平只抬 15° 的方向过渡，两个方位按种子取
      const a = extra.seed.value * 2.39996, b = a + 1.9, t = rad(20), e = rad(15);
      extra.stA = { value: new THREE.Vector4(Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t), g.stain[1]) };
      extra.stn = { value: new THREE.Vector4(Math.cos(e) * Math.cos(b), Math.cos(e) * Math.sin(b), Math.sin(e), g.stain[0]) };
    }
  }
  if ((g.sig || frost) && g.vein) Object.assign(extra, veinOf(g, rx, rz, defines));
  if (g.flora && defines.TRANS && !g.rose) {   // 苔、枝晶（phantom.js）：图照这颗的外框长
    defines.FLORA = FLORA[g.flora.form];
    if (g.flora.form === 'tree') defines.FSHELL = 1;
    Object.assign(extra, floras(g.flora, [rx, ry, rz], g.piece ?? g.seed ?? g.seed0 ?? 1, g.piece == null ? 1 : 0.5));   // 花瓣小，图减半
  }
  if (g.sig && g.grain) {
    const q = g.grain, b = rad(q.blur ?? 1);
    defines.GRAIN = 1;
    Object.assign(extra, { grC: { value: new THREE.Vector3(...q.f0) }, grP: { value: new THREE.Vector4(q.cell, q.r, q.fill, q.clump) },
      grT: { value: new THREE.Vector4(rad(q.tilt ?? 0), q.relief ?? 0, b, envMip(b)) }, grR: { value: q.rough ?? 0 } });
  }
  if (g.metal || g.pearly || g.veil || g.plume) skinOf(g, defines, extra);
  if (g.veil?.bands?.sect) { defines.BSECT = 1; extra.bR = { value: rx }; }   // 彩虹石榴石：薄层按生长区分片
  if (g.veil?.bands?.arc) { defines.BARC = 1; extra.bR = { value: rx }; }   // 火玛瑙：彩带走葡萄状的弧
  if (g.sig && g.silk?.lamp) defines.KW = (0.25 * g.silk.lamp ** 2).toFixed(5);
  if (g.gloss) {
    const [a, k] = GLOSS[g.gloss];
    defines.GLOSS = 1;
    extra.gloss = { value: new THREE.Vector3(rad(a), envMip(rad(a)), k) };
  }
  if (g.sugar) {   // 糖塔：低处的白卡跟着棚走（studio.js 的 DARKB.sugar，sugarOf 给 env.cards），别的棚里不摆；不透光的顶抛圆（SUGAR），透光的弧面反光另取低处那间（env.surf）
    const C = env.cards ?? [];
    if (g.sig) defines.TIP = SUGAR.tip.toFixed(3);
    else {
      // 斜面映低处的柔窗。所有透光糖塔都需要 envS，包括启用压峰的浅色料。
      extra.envS = { value: env.surf ?? env.sharp };
      if (!env.uv) {
        defines.CLEAR_SUGAR = 1;
        if (g.phen && g.piece == null) defines.SATIN_BASE = 1;
      }
    }
    extra.cW = { value: [0, 1, 2, 3, 4, 5].map(i => new THREE.Vector4(...(C[i] ?? [0, 0, 1, 1]).slice(0, 4).map(rad))) };
    extra.cB = { value: [0, 1, 2, 3, 4, 5].map(i => C[i]?.[4] ?? 0) };
  }
  if (g.glitter) {
    const q = { ...g.glitter, ...g.cab?.glitter }, [tl, az] = (q.tilt ?? [0, 0]).map(rad);   // 切蛋面的料另给的片子（g.cab，见 userData 那段）
    defines.GLITTER = 1;
    Object.assign(extra, { gCol: { value: new THREE.Vector3(...new THREE.Color(q.color).toArray()) },
      gN: { value: new THREE.Vector3(Math.sin(tl) * Math.cos(az), Math.sin(tl) * Math.sin(az), Math.cos(tl)) },
      gP: { value: new THREE.Vector4(q.cell, q.r, q.fill, q.spread ?? 0.2) }, gZ: { value: new THREE.Vector2(...(q.clump ?? [0.1, 0])) } });
    if (q.blur) { defines.GBLUR = 1; extra.gB = { value: new THREE.Vector2(rad(q.blur), envMip(rad(q.blur))) }; }   // 片面糊开几度
  }
  if (g.phantom) {   // 幽灵：晶轴放平、顺着长边，轴心在弧顶一半高（各层怎么摆在 phantom.js）。种子挑过：三层山尖错开，凑不出脸
    const q = g.phantom;
    defines.PHANTOM = 1;
    if (g.piece != null) defines.PIECE = (q.pieceDust ?? 1).toFixed(2);   // 瓣上的粉另按几成画（见 phantom.js 的 film）
    const box = new THREE.Box3(new THREE.Vector3(-rx, -ry, rz / 2), new THREE.Vector3(rx, ry, rz / 2));   // 花瓣（g.piece 是这瓣的种子）：从一大颗晶体里各切一块，见 phantom.js
    Object.assign(extra, g.piece == null ? phantoms(q, box, q.seed ?? 3) : phantoms(q, box, g.piece, q.piece), {
      phC0: { value: new THREE.Vector3(...new THREE.Color(q.color[0]).toArray()) }, phC1: { value: new THREE.Vector3(...new THREE.Color(q.color[1]).toArray()) },
      phG: { value: new THREE.Vector2(...q.gain) } });
    phantomOn(extra, q);
  }
  if (g.silk?.fluid) {   // 海蓝宝：雨顺着 c 轴平躺在底面里、横着长边（跟猫眼的针一个方向），裂隙、柔光、腔、纱各多少按种子配（见 fluid.js）
    const q = drops(g.silk.fluid, g.silk.cab ?? g.silk.max, rx, ry, rz, rand(g.seed ?? 7), g.seed != null), v4 = a => a.map(x => new THREE.Vector4(...x));
    Object.assign(extra, { sAx: { value: new THREE.Vector3(0, 1, 0) }, dS: { value: v4(q.S) }, dN: { value: v4(q.N) }, dU: { value: v4(q.U) }, dQ: { value: new THREE.Vector4(...q.Q) },
      dM: { value: new THREE.Vector4(...q.M) }, dG: { value: new THREE.Vector4(...q.G) } });
    // g.cab.pad：白卡按几成亮；背后那片亮多亮（棚顶照度的几成）、多大（半长轴的几成）、中心落在柔光中心往石心收几成（见着色器 padLit）
    const P = g.cab?.pad ?? [1, 0, 1, 0];
    if (extra.rho) extra.rho.value *= P[0];
    // g.cab.frost：底细磨不抛，从里面看卡上的光透进来几成（见着色器 CFROST）
    if (g.cab?.frost && defines.CBASE) defines.CFROST = g.cab.frost.toFixed(3);
    extra.dP = { value: new THREE.Vector4(P[3] * q.G[0], P[3] * q.G[1], P[2] * rx, P[1] * (1 - 1.2 * Math.max(0, q.M[3] - 0.5))) };   // 雨为主的那几颗背后那片亮收到四成：亮是雨自己散出来的一带银，底下太亮就白上加白看不出
  }
  if (g.silk?.fluid) extra.tSd = { value: new THREE.Vector4(...tubeMix(g.seed, 'rain', extra.dM?.value.w ?? 1)) };   // 雨（fluid.js 的 tube）：种子挪开哪片、成束的样子；雨占几成跟 drops 按种子配的那份（dM.w）
  if (hairOf(g) && !g.rose) { defines.HAIR = HAIRS; Object.assign(extra, hairs(hairOf(g), ru.seed ?? 1)); }
  else if (g.rutile && !g.rose) {   // 发晶：针的清单跟切刻面同一份，照刻面那颗的外框摆好，按比例搬进这颗蛋面（rutile.js）；用前几根在 gems.js 的 tint 里填。雕件不画
    const q = g.rutile, box = new THREE.Box3(new THREE.Vector3(-rx, -ry, 0), new THREE.Vector3(rx, ry, rz));
    defines.RUTILE = NEEDLES;
    Object.assign(extra, { rN: { value: needles(q, ru.from ?? box, q.seed ?? ru.seed ?? 1, box) }, nR: { value: 0 },
      rCol: { value: new THREE.Vector3(...new THREE.Color(q.color).toArray()) }, rGain: { value: new THREE.Vector2(...q.gain) }, rR: { value: new THREE.Vector2(...q.r) } });
  }
  // 裂隙（fissure.js）：跟刻面同一个种子（ru.seed）、同一套片，照这颗的外框摆：切刻面、切蛋面裂在石头里同一处。开几片、多大、层里是什么在 gems.js 的 tint 里填。
  //   量是 0 的、合成的整段不编；写 body 的、不透光的、星光猫眼（片、丝那套）、雕件、葡萄状不画（宝石册那行跟着 loose.js 的 fissOK）
  if (fissOf(g) > 0 && !g.synth && !g.body && !g.opaque && !g.phen && !(g.silk?.fill > 0 && !g.silk.fluid && !g.silk.tube) && !g.rose && !g.grape) {
    defines.FISS = 1;
    Object.assign(extra, fissures(new THREE.Box3(new THREE.Vector3(-rx, -ry, 0), new THREE.Vector3(rx, ry, rz)), g.inside ?? ru.seed ?? 1),
      { fI: { value: new THREE.Vector3(...RGBX.map(x => ior + (g.disp ?? 0) * x)) } });
  }
  // 裂隙留自己的反射和折射，外层和白底跟无裂的圆顶共用柔窗。管和发针留原棚。
  if (defines.CBASE && !defines.TUBE && !defines.RUTILE) defines.CLEAN_DOME = 1;
  if (defines.SHAPE === 0 && defines.SILK > 1 && g.silk.fill > 0 && !defines.BODY) defines.STAR_WINDOW = 1;
  if (g.grape) Object.assign(extra, grapeOf(g, rx, ry, rz));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, defines, side: g.sugar || g.rose ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: { ...extra,
      env: { value: env.sharp }, envL: { value: env.lam ?? env.sharp }, sh: { value: env.sh }, cmf: { value: cmf },
      R: { value: new THREE.Vector3(rx, ry, rz) }, ior: { value: ior },
      bLo: { value: new THREE.Vector3(...(g.rose?.lo ?? [0, 0, 0])) }, bHi: { value: new THREE.Vector3(...(g.rose?.hi ?? [0, 0, 0])) }, sdf: { value: null }, mvpR: { value: new THREE.Matrix4() },
      sigA: { value: new THREE.Vector3() }, haze: { value: (g.haze ?? 0) * (g.cab?.haze ?? 1) },
      lamN: { value: g.lean ? new THREE.Vector3(Math.tan(rad(g.lean[0])), Math.tan(rad(g.lean[1])) + Math.tan(tilt), 1).normalize() : new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt)) },
      lam: { value: new THREE.Vector2(...(g.lam ?? (lab ? [150, 205] : [250, 1200]))) },
      sheen: { value: g.phen ? g.sheen ?? 1 : 0 }, lobe: { value: lobe },   // 没有游彩、晕彩的石头切成蛋面：片不反光
      lobeMip: { value: envMip(lobe) },
      wave: { value: rad(g.wave ?? 4) }, scale: { value: g.scale ?? (lab ? 0.08 : 0.13) },
      streak: { value: g.streak ?? 2.5 }, cover: { value: g.cover ?? 0.8 }, jitter: { value: rad(g.jitter ?? 5) },
      width: { value: g.width ?? 0.07 }, plate: { value: g.plate ?? 1e5 }, seed: extra.seed ?? { value: g.seed ?? g.seed0 ?? 0 }, bias: { value: g.bias ?? 1 }, twin: { value: g.twin ?? 0 },
      fl: { value: new THREE.Vector3() },
      sP: { value: new THREE.Vector4(...(g.silk ? [g.silk.cell, g.silk.r, g.silk.fill, g.silk.len] : [1, 0, 0, 1])) }, sD: { value: new THREE.Vector4(rad(g.silk?.ang ?? 180 / (g.silk?.dirs ?? 1)), ...[0, 1, 2].map(j => g.silk?.w?.[j] ?? 1)) }, sGain: { value: g.silk?.gain ?? 1 }, sTurn: { value: rad(g.silk?.turn ?? 0) }, sK: { value: new THREE.Vector3(...(env.sK ?? [1, 1, 1])) }, sW: { value: new THREE.Vector3(rad(g.silk?.bend ?? 0), g.silk?.bendLen ?? 1, rad(g.silk?.spread ?? 0)) },
      lt: { value: Array.from({ length: 18 }, (_, i) => new THREE.Vector4(...(env.lights?.[i] ? [...env.lights[i].dir, env.lights[i].rad] : [0, 0, 1, 0]))) },
      lc: { value: Array.from({ length: 18 }, (_, i) => new THREE.Vector3(...(env.lights?.[i]?.I ?? [0, 0, 0]))) },
      nLt: { value: Math.min(env.lights?.length ?? 0, 18) },
    },
  });
  // 星光蛋面的棚灯一起调曝光，光线方向和角宽不变。只在这颗的副本上调，以免改动公用的棚。
  if (defines.STAR_WINDOW && g.cab?.light) {
    defines.STAR_FALLOFF = 1;
    if (g.cab.milk) defines.STAR_MILK = g.cab.milk.toFixed(3);
    mat.uniforms.sh.value = env.sh.map(v => v.clone().multiplyScalar(g.cab.light));
    for (const c of mat.uniforms.lc.value) c.multiplyScalar(g.cab.light);
  }
  const deep = defines.LIT_PAD && frost ? PAD_DEEP : env.deep && dome(g) === 'glass' ? env.deep * (defines.CBASE ? STAND_DK : 1) : 0;
  mat.userData = { turn: rad(g.cab?.turn ?? 0), r: rx, deep: (g.cab?.deep ?? 1) * (deep ? deep * rx / rz : 1), hazeK: g.cab?.haze ?? 1 };   // 灯箱那间（studio.js 的 GLASS.deep）：脸面上的颜色按圆蛋面定，矮的蛋面光穿的路短，按高换算，蛋面、圆蛋面一样深
  // g.cab：切蛋面的料跟刻面料不是一档，另乘的吸收（deep）、雾（haze，gems.js 的 tint 也乘它），另给的片子（glitter）。印度日长石：刻面挑片少、干净的料，
  //   颜色名说的是台面上的金橙；磨蛋面的是片多、裂多的那档，红褐的身子是片子和裂把光散开、在身子里走出来的，片子也排得乱
  const box = g.rose && new THREE.BoxGeometry(...[0, 1, 2].map(i => g.rose.hi[i] - g.rose.lo[i])).translate(...[0, 1, 2].map(i => (g.rose.hi[i] + g.rose.lo[i]) / 2));
  const m = new THREE.Mesh(profile ? domeGeometry(profile[0],rx,ry,rz) : g.rose ? box : g.sugar ? sugarGeo(rx, rz) : shape(rx, ry, rz), mat);
  if (g.rose) {
    const k = m.userData.baker = roseBaker(g);
    mat.uniforms.sdf.value = k.rt.texture;
    for (const n of ['rsR', 'rsO', 'rsD', 'rsC', 'rsS', 'rsN']) mat.uniforms[n] = k.mat.uniforms[n];   // 瓣的摆法跟烤表那份同一份：交点上解析地算法线
    m.onBeforeRender = (renderer, scene, cam) => { if (k.dirty) bakeRose(renderer, k); mat.uniforms.mvpR.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(m.matrixWorld); };
  }
  if (g.grow) { defines.OWN = 1; mat.uniforms.grow = { value: new THREE.Vector3(Math.cos(rad(g.grow[0])), Math.sin(rad(g.grow[0])), g.grow[1]) }; }   // 这颗的纹朝哪、拉长几倍（gems.js 的 own）
  if (g.phen === 'opal') opalLayer(m, g, env);
  tintCabochon(m, g);
  return m;
}

// 只看一层皮的石头（着色器 SKIN）：四样各自的数
function skinOf(g, defines, extra) {
  const v3 = a => ({ value: new THREE.Vector3(...a) }), q = g.metal ?? g.pearly ?? g.veil;
  defines.SKIN = g.metal ? 1 : g.pearly ? 2 : g.plume ? 4 : 3;
  extra.seed = { value: g.seed ?? g.seed0 ?? [...g.cn].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 97, 7) };
  if (g.metal) {
    Object.assign(extra, { mF: v3(q.f0), mE: v3(q.edge ?? [1, 1, 1]) });
    if (q.etch?.flake) defines.EFLAKE = 1;
    if (q.etch) { defines.ETCH = 1; Object.assign(extra, { eP: { value: etchOf(q.etch) }, eMip: { value: envMip(0.16) } }); }
    return;
  }
  extra.pB = v3([0, 0, 0]);
  if (g.plume) return plumeOf(g.plume, defines, extra);
  if (g.pearly) {
    Object.assign(extra, pearlyOf(q));
    extra.pR.value.z = envMip(extra.pL.value.w);
    if (q.seam) defines.SEAM = 1;
    return;
  }
  const [tl, az] = (q.tilt ?? [0, 0]).map(rad), lobe = rad(q.lobe ?? 12);
  Object.assign(extra, { vC: v3(new THREE.Color(q.color).toArray()), vP: { value: new THREE.Vector4(q.gain, rad(q.wave ?? 4), q.scale ?? 0.3, lobe) },
    vL: { value: new THREE.Vector4(Math.sin(tl) * Math.cos(az), Math.sin(tl) * Math.sin(az), Math.cos(tl), envMip(lobe)) } });
  if (q.bands) { defines.BANDS = 1; extra.bP = { value: new THREE.Vector4(q.bands.w, ...q.bands.lam, rad(q.bands.turn ?? 0)) }; }
}
const PLUMES = { feather: 1, swirl: 2, block: 3, band: 4 };
// 成片的纤维丝光（gems.json 里写 plume）：取光用现成的 silkBandA，所以 SILK 也开着（1，只编那个函数；身子追光那段在 SKIN 里不编）
function plumeOf(q, defines, extra) {
  defines.FORM = PLUMES[q.form]; defines.SILK = 1;
  Object.assign(extra, { plP: { value: new THREE.Vector4(q.size, q.long ?? 1, q.fan ?? 0.3, q.curl ?? 0) }, plQ: { value: new THREE.Vector4(rad(q.jit ?? 60), rad(q.tilt ?? 15), rad(q.turn ?? 0), rad(q.flow ?? 40)) },
    plR: { value: new THREE.Vector4(rad(q.spread ?? 7), q.gain ?? 1, rad(q.fray ?? 5), q.fine ?? 0.0035) }, plC: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) } });
  if (q.bits) { defines.BITS = 1; extra.plB = { value: new THREE.Vector3(...q.bits) }; }
}
export function tintPlume(u, q, k) {
  const at = c => new THREE.Color(c).toArray().map(x => x ** k);
  u.pB.value.set(...at(q.base)); q.colors.forEach((c, i) => u.plC.value[i].set(...at(c)));
}
export function tintCabochon(mesh, g, k = g.k ?? 1) {
  mesh.material.uniforms.sigA.value.set(...(g.sig ?? absorb(g.color || '#FFFFFF')).map(s => s * k * mesh.material.userData.deep));
  if (g.metal) mesh.material.uniforms.mF.value.set(...g.metal.f0.map(c => c ** k));
  if (g.pearly || g.veil) mesh.material.uniforms.pB.value.set(...new THREE.Color(g.body).toArray().map(c => c ** k));
  if (g.plume) tintPlume(mesh.material.uniforms, g.plume, k);
  g.vein?.sig.forEach((s, i) => mesh.material.uniforms.vS.value[i].set(...s.map(x => x * k)));
}

// 葡萄状（切工 botryoidal-cabochon，见着色器 SHAPE 2）：几粒鼓包、多大、摆在哪，按种子长。g.bumps 是几粒的范围。
// 照葡萄状是怎么长出来的摆：底上散着一些核，每个核往四面八方一样快地长，长成一个个差不多一样大的球，挤在一起，露在外面的就是一粒粒鼓包、碰头的地方是沟。
// 核有深有浅：浅的那粒顶得高、露得多，看着大；深的只露个顶，矮矮小小地夹在大粒中间（不会小粒高高冒在大粒的鼓面上，像泡上套泡，四周一圈沟像只眼睛）。
// 核摆得匀（每粒试几十个点，留离已摆的最远的那个），不排成行；一粒最浅的先摆，偏开正中（摆正中、两边各一粒对称，就凑出一张脸），是主；
// 别的深浅随手给，大小自然有主有次。球顶都在蛋面那只椭球底下（靠边的就矮），球半径是核距的六成上下，沟有核距的三成深，沟底圆一点（gK.x）
function grapeOf(g, rx, ry, rz) {
  const next = rand(Math.round(g.seed ?? g.seed0 ?? [...g.cn].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 997, 7)) * 6271 + 3), [lo, hi] = g.bumps ?? [7, 12];
  const n = lo + Math.floor((hi - lo + 1) * next()), sp = Math.sqrt(Math.PI * rx * ry / n), placed = [];
  const env = (x, y) => rz * Math.sqrt(Math.max(1 - (x / rx) ** 2 - (y / ry) ** 2, 0));
  for (let i = 0; i < n; i++) {
    let best = null, bd = -1;
    for (let k = 0; k < 48; k++) {
      const a = 2 * Math.PI * next(), u = i ? Math.sqrt(next()) * 0.85 : 0.4 + 0.2 * next(), x = Math.cos(a) * u * rx, y = Math.sin(a) * u * ry;
      const d = Math.min(9, ...placed.map(b => Math.hypot(x - b[0], y - b[1])));
      if (d > bd) { bd = d; best = [x, y]; }
    }
    placed.push(best);
  }
  const B = Array.from({ length: 12 }, () => new THREE.Vector4());
  placed.forEach(([x, y], i) => {
    const R = sp * (i ? 0.52 + 0.14 * next() : 0.72), top = env(x, y) * (i ? 0.8 + 0.15 * next() : 0.98);
    B[i].set(x, y, top - R, R);
  });
  return { gB: { value: B }, nB: { value: n }, gK: { value: new THREE.Vector2(0.14 * sp, 0.6) } };
}

// 纹（gems.json 里写 vein）：几种身子在石头里怎么排，按种子长，颗颗不一样。
// type：botryoid 葡萄状（孔雀石）、layer 层状（缟玛瑙、菱锰矿）、web 网（铁线绿松石）、streak 斑（青金石的方解石）、perthite 条纹长石（天河石）。
// colors 是本色以外的几种身子（亮的、暗的、第三种，各写 body、haze，gems.js 倒推吸收），band 是 [带宽、亮带几成、暗带几成、带边最软]，x 是各型自己的数。
// own：半透明的（TRANS）每一层按自己的身子照：光在这一层里怎么扩散、棚的光按这一层的反照率打折、底上那汪光按底上那一层（着色器 VLAYER）。
//   菱锰矿、缟玛瑙、天河石已开；没写 own 的照旧整颗按本色照，带子只换吸收
// fine：一条带里那一丝丝细纹留几成（着色器 VFINE，不写是 1）。翡翠不是一薄层一薄层长的，福禄寿写 0，只剩一片片色
const VEINS = { botryoid: 1, layer: 2, web: 3, streak: 4, perthite: 5, ripple: 6, ink: 7, cross: 8 };
function veinOf(g, rx, rz, defines) {
  const v = g.vein, T = VEINS[v.type], next = rand(Math.round(g.seed ?? g.seed0 ?? [...g.cn].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 997, 7)) * 7919 + 1);
  const a0 = 2 * Math.PI * next(), a = v.dir != null ? rad(v.dir) : a0;   // dir：层的法线朝哪（度，底面里从长边量）；不写按种子转
  const D = Array.from({ length: 6 }, () => new THREE.Vector4()), u = [Math.cos(a), Math.sin(a)];
  let n = 0;
  defines.VEIN = T;
  if (v.own && defines.TRANS) defines.VLAYER = 1;
  if (v.fine != null) defines.VFINE = v.fine.toFixed(2);
  if (T === 1) {   // 核排在石头一侧外面差不多一条线上，核和核隔开一点，壳碰头的尖角落在石头里（三个核围出的圈心在石头外面，不会凑出一圈圈的鼓包）
    n = 4 + Math.floor(3 * next());
    const ry = rx * (g.ratio ?? 0.78), rim = 1 / Math.hypot(u[0] / rx, u[1] / ry);   // 那一侧石头边离中心多远
    for (let i = 0; i < n; i++) {
      const along = ((i + 0.5) / n * 2 - 1 + 0.3 * (next() - 0.5)) * 1.7 * rx, out = rim * (1.02 + 0.25 * next());
      D[i].set(u[0] * out - u[1] * along, u[1] * out + u[0] * along, 0.75 + 0.5 * next(), 0.25 * rx * next());
    }
  } else if (T === 2 || T === 5) {   // 层的法线大致躺在底面里，往上翘 tilt 度上下；顺着层的那个方向也躺在底面里
    const t = rad(v.tilt[0] + (v.tilt[1] - v.tilt[0]) * next());
    D[0].set(u[0] * Math.cos(t), u[1] * Math.cos(t), Math.sin(t), 10 * next());
    D[1].set(-u[1], u[0], 0, 0);
  } else if (T === 4) D[0].set(u[0], u[1], 0.3 * (next() - 0.5), 0).normalize();
  else if (T === 7) {   // 两三道主脉差不多一个朝向、匀着排开，再斜着穿两道细的。法线躺在底面里，翘不过十度；挪开的量不到石头边，面一定穿过底
    const ry = rx * (g.ratio ?? 0.78), M = 2 + Math.floor(2 * next());
    n = M + 2;
    for (let i = 0; i < n; i++) {
      const b = a + (i < M ? 0.5 * (next() - 0.5) : (next() < 0.5 ? 1 : -1) * (0.8 + 0.5 * next())), t = 0.35 * (next() - 0.5), c = Math.cos(b), s = Math.sin(b);
      const at = i < M ? (i + 0.5 + 0.6 * (next() - 0.5)) / M * 2 - 1 : 1.6 * (next() - 0.5);
      D[i].set(c * Math.cos(t), s * Math.cos(t), Math.sin(t), -0.8 * at / Math.hypot(c / rx, s / ry));
    }
  } else if (T === 8) { n = 2; if (v.arms === 3) defines.VARMS = 1; D[0].set(u[0], u[1], 0, rx); D[1].set(-u[1], u[0], 0, rx); }   // 十字：两张面都立着、都穿过石头的轴；w 里带石头的半长，着色器拿它算臂到边上多宽
  return { vS: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) }, vH: { value: new THREE.Vector3(...[0, 1, 2].map(i => v.colors[i]?.haze ?? g.haze)) },
    vB: { value: new THREE.Vector4(...(v.band ?? [1, 0, 0, 0])) }, vD: { value: D }, nV: { value: n }, vX: { value: new THREE.Vector4(...(v.x ?? [1, 1, 1, 1])) },
    vG: { value: new THREE.Vector4(...(v.glow ?? [1, 1, 1, 1])) } };
}
