import * as THREE from 'three';

export const OPAL_GLSL = /* glsl */ `
// 硅球直径 D，(111) 面间距约 0.8165 D。沿视线对每层求布拉格反射。
// 黑欧泊先从大斑取球径和取向，再用弯边碎片分配亮度。其他欧泊采两层变彩。
uniform vec4 oP, oM;
uniform vec3 oB;
uniform float oT2;
uniform float oT;
const float oG = 0.05, oDn = 0.06, oF = 0.0;
const vec3 oK = vec3(0.0, 3.0, 1.0), oV = vec3(0.06981317, 1.2, 0.12);
const vec2 oL = vec2(0.436332313, 2.0);
#ifdef FLAKE
uniform vec3 oLay, oBx;
uniform vec4 oFl, oFn, oFs;
uniform float opRange, oRow;
vec3 opalFloor;
uniform vec4 oFb, oFp;
uniform vec3 oTx, oFg;
uniform vec2 oPk, oPa;
uniform float oSp, oEf, oFt;
#endif
float lamPx;
vec3 n2, spec2;

float oRimB;       // 光带的弯在靠边那圈收掉：掠射时一块被压成很窄的一条，几道光带挤成密线
vec3 oNs, oT1, oT2v, oVi;   // 这一点上方拱面的法线和两条切线；往外的视线
// 一块畴就是一小片斜放的 (111) 晶格：法线从拱面法线偏开一点，球径定颜色。
// 布拉格那一下是镜面式的：视线照块法线镜反，折出石头，那个方向上是什么光这块就亮多少。色层看两样灯：欧泊自己那间的大柔光（envL，lobeEnv 取），
// 加上表面映的那扇小窗（domeWindow 的窗心和裙边）。小窗那间屋里的渐变不进色层：它把灭着的块也托成一层蓝紫的雾。颜色 λ = 2·n·d·cosθ，偏得多往蓝里走
vec2 h22(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec2 n22(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h22(i), h22(i + vec2(1.0, 0.0)), f.x), mix(h22(i + vec2(0.0, 1.0)), h22(i + vec2(1.0, 1.0)), f.x), f.y); }
vec3 opalSpec(float L, float c) {
  float lm = 2.0 * ior * L * c;
  vec3 s = vec3(0.0);
  for (int i = 0; i < NL; i++) {
    float x = (400.0 + 20.0 * float(i) - lm) / (width * lm);
    s += exp(-0.5 * x * x) * cmf[i];
  }
  return max(s + 0.35 * max(-min(s.r, min(s.g, s.b)), 0.0), 0.0);   // 窄峰出了 sRGB 的负分量托回三成多一点：保住纯色，不截成灯珠那种原色
}
#ifndef FLAKE
void opalCell(vec3 c, vec3 q, vec3 d, vec2 rl, out vec3 n, out vec3 spec) {
  vec4 h = hash4(c.xy + 17.0 + 13.7 * c.z), h2 = hash4(c.xy + 41.0 + 7.3 * c.z);
  vec2 gd = vec2(cos(6.2831853 * h.y), sin(6.2831853 * h.y));
  float D = mix(lam.x, lam.y, pow(h.x, bias)) * (1.0 + oG * dot(rl, gd) + oDn * (noise(q * 0.5 + 5.0 + c) - 0.5));
  // 块法线：从拱面法线偏开 0 到 oL.x，偏得小的多（幂 oL.y），方位随机
  float t = oL.x * pow(h2.y, oL.y), a = 6.2831853 * h2.x;
  vec2 td = vec2(cos(a), sin(a));
  // 块里的格子顺一个方向起伏地弯：歪着看时半角只在弯对了的那一两道上落进瓣，块里是一到三道顺着同一方向的柔光带，一拖就滑过去
  vec2 bd = vec2(cos(6.2831853 * h2.z), sin(6.2831853 * h2.z));
  float bend = oRimB * oV.x * sin(6.2831853 * ((0.6 + oV.y * h2.w) * dot(q.xy, bd) / max(oK.y, 1.0) + h.z));   // 光带顺没扭过的 q 走：rl 带着撕纸边那层细扭，光带边被扭成一缕缕烟
  vec3 b0 = normalize(mix(oNs, lamN, oF)), b1 = normalize(cross(b0, oT2v)), b2 = cross(b0, b1);   // 块从哪个面偏开：色层的平面（lamN，oF=1）还是这一点的拱面（oF=0）
  n = normalize(b0 + tan(t) * (td.x * b1 + td.y * b2) + bend * (bd.x * b1 + bd.y * b2));
  float bb = cover > h.w ? (0.72 + 0.28 * h.z) * (1.0 + oV.z * (n22(q.xy * 0.45 + c.xy * 0.7).x - 0.5) * 2.0) : 0.0;   // 块和块亮度不同，块里很低对比的起伏
  spec = sheen * bb * opalSpec(0.8165 * D, max(dot(oVi, n), 0.05));
}
#else
// 碎片（默认黑欧泊）：几块柔边的宽闪，每块里是一粒粒乱向的小碎片（像揉皱的锡纸）。不排行、不画格线。
// 格子按 1 个单位撒点，每粒碎片绕自己的心拉长（长宽比 1 到 oFl.y），朝向 = 这一块的主方向 ± oFb.x；
// 用各自拉长的距离取最近的那粒，所以碎片的边是乱的小台阶，不是一格一格的细胞。
// 块：低频场在碎片心取值 → 包络（中心亮、往边上暗、边上的碎片也稀）；大尺度看边是软的，小尺度看是碎台阶。
float flakeDir(vec2 c) { return oFl.x + 1.2 * (n22(c * oFl.z + 21.7).x - 0.5); }   // 碎片的主方向，跟着块的尺度慢慢变（块心那套要查九格，太贵，这里用低频场近似）
// 最近和次近的两粒：id、心
void flakeNear(vec2 p, out vec2 i1, out vec2 c1, out vec2 i2, out vec2 c2, out float d1, out float d2) {
  p += oFt * (n22(p * 1.1 + 3.3) - 0.5);   // 查之前把点扭一扭：片和片的交界成弯弯曲曲的撕边，不是直边多边形
  vec2 b = floor(p);
  float dir = flakeDir(p);   // 方向场是低频的，九个候选共用这一点上的值
  d1 = 1e9; d2 = 1e9;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = b + vec2(i, j), h = h22(g + 0.71), c = g + 0.05 + 0.9 * h;   // 心几乎满格乱撒：不排成蜂窝
    vec2 h2 = h22(g * 1.37 + 5.3);
    float an = dir + oFb.x * (2.0 * h2.x - 1.0), as = sqrt(1.0 + (oFl.y - 1.0) * h2.y), sz = 1.0 + oFb.w * (2.0 * fract(h2.x * 7.31 + h2.y * 3.17) - 1.0);   // 每粒大小不一
    vec2 u = vec2(cos(an), sin(an)), v = p - c;
    float dd = length(vec2(dot(v, u) / as, dot(v, vec2(-u.y, u.x)) * as)) / sz;   // 距离按各自大小除：交界是弯的弧，片有大有小，不是一格一格的六边形
    if (dd < d1) { d2 = d1; i2 = i1; c2 = c1; d1 = dd; i1 = g; c1 = c; }
    else if (dd < d2) { d2 = dd; i2 = g; c2 = c; }
  }
}
// 大斑的球径与取向在交界柔混。用连续位置算包络，底光和沟不跟着小片心跳格。
float patchAt(vec2 c, out vec2 tb, out float diameter, out float ax) {
  float Pz = 1.0 / oFl.z, ws = 0.0, es = 0.0;
  vec2 cw = c + 0.46 * Pz * (n22(c * oFl.z * 1.7 + 3.7) - 0.5), b = floor(cw / Pz);
  tb = vec2(0.0); diameter = 0.0; ax = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = b + vec2(i, j);
    vec4 h = hash4(g + 13.7);
    if (h.x > oFp.x) continue;
    vec2 pc = (g + 0.2 + 0.6 * h.yz) * Pz, v = cw - pc;
    if (dot(v,v) > 1.3225 * Pz * Pz) continue;
    vec4 hp = hash4(g + 41.3);
    // 球径偏向短波，长波斑更小。范围拉到最暖时才让较多的斑出红橙。
    float z = 1.0 - hp.z;
    float rank = mix(z * (0.38 + 0.62 * z), z, smoothstep(0.72, 1.0, opRange));
    float D = mix(lam.x, lam.y, rank);
    float an = oFl.x + oSp * (h.w - 0.5), as = oPa.x + oPa.y * fract(h.y * 7.3);
    float r0 = Pz * oFp.y * (0.6 + 0.7 * fract(h.z * 5.1)) * (1.0 - 0.19 * smoothstep(233.0, 264.0, D));
    vec2 uu = vec2(cos(an), sin(an));
    float a = dot(v, uu) / (r0 * sqrt(as)), o = dot(v, vec2(-uu.y, uu.x)) * sqrt(as) / r0;
    float e = (1.0 - smoothstep(0.35, 1.0, length(vec2(a, o)))) * (1.0 - smoothstep(0.85 * Pz, 1.15 * Pz, length(v)));
    if (e <= 0.0) continue;
    float w = e * e;
    tb += w * (oFn.x * (hp.xy * 2.0 - 1.0) + oFb.y * clamp(a, -1.0, 1.0) * vec2(0.0, sign(uu.y + 1e-3)));
    diameter += w * D;
    ax += w * clamp(a, -1.0, 1.0);
    ws += w; es += e;
  }
  float inv = 1.0 / max(ws, 1e-7);
  tb *= inv; diameter *= inv; ax *= inv;
  return min(es, 1.0);
}
// 同一斑的晶格有共同倾角。偏出布拉格峰的片沉入暗部，转动后换一组片接光。
vec3 flakeSpec(vec2 id, float sv, float env, vec2 t0, float mot, float D0, out vec3 n) {
  vec4 hf = hash4(id + 0.37);
  float live = smoothstep(0.0, 0.23, env - oFg.z * hf.x);
  vec2 t = t0 + oFn.z * (hf.yz * 2.0 - 1.0);
  vec3 b0 = normalize(mix(oNs, oLay, oFp.w)), b1 = normalize(cross(b0, oT2v)), b2 = cross(b0, b1);
  n = normalize(b0 + t.x * b1 + t.y * b2);
  vec3 tin = refract(-oBx, oNs, 1.0 / 1.45);
  float dist2 = max(0.0, 2.0 - 2.0 * dot(reflect(-oVi, n), -tin));
  float pk = mix(1.0 - oPk.x, 1.0, exp(-dist2 / (oPk.y * oPk.y)));
  float tx = 1.0 + oTx.x * (0.65 * (2.0 * hf.w - 1.0) + 0.35 * (2.0 * sv - 1.0));
  // 极接近镜反方向时有短促的亮峰。相邻小片倾角不同，只有少数小片能同时对上。
  pk *= 1.0 + (2.6 + 5.6 * smoothstep(0.87, 1.0, hf.w)) * pow(pk, 11.0);
  float bb = live * smoothstep(0.0, oEf, env) * mot * pk * tx;
  return sheen * bb * opalSpec(0.8165 * D0, max(dot(oVi, n), 0.05));
}
#endif
void lamella(vec3 p, vec3 d, out vec3 n, out vec3 spec) {
  n = lamN; spec = vec3(0.0); spec2 = vec3(0.0);
#ifdef FLAKE
  opalFloor = vec3(0.0);
#endif
  float zb = oP.z + oB.x * 2.0 * (noise(vec3(p.xy / oB.y, 3.3) + seed * 7.1) - 0.5);
  float bar = smoothstep(zb - oB.z, zb + oB.z, p.z);
  if (bar <= 0.0) return;
  vec2 e = p.xy / R.xy;
  float er = dot(e, e), dz = max(R.z * sqrt(max(1.0 - er, 0.0)) - p.z, 0.0), deep = step(oM.x, dz), sc = scale * mix(1.0, oM.y, deep);
  if (dz > oT2) return;   // 色层是贴着拱面底下的一层壳，再深是 potch，不查块

  // 这一点上方拱面的法线和切线（块法线从它偏开）
  oNs = normalize(vec3(p.xy, R.z * sqrt(max(1.0 - er, 0.0))) / (R * R));
  oT1 = normalize(vec3(oNs.z, 0.0, -oNs.x)); oT2v = cross(oNs, oT1);
  oVi = -d;
  oRimB = 1.0 - smoothstep(0.45, 0.85, er);
  // 浅层：顺着折射光线退回到离拱面 oT 深的那一层取点（几个深度上看到同一条边，边利；跟表面的小窗差一截深度，有视差）
  float rate = max(dot(d, -oNs), 0.25);
  vec2 pxy = deep > 0.5 ? p.xy : p.xy - d.xy * (dz - oT) / rate;
#ifdef OWN
  pxy = turned(vec3(pxy, 0.0)).xy;
#endif
  vec3 q = vec3(pxy / sc, p.z / (oP.y * sc)) + seed * vec3(17.31, 9.17, 5.3) + deep * vec3(31.7, 47.3, 0.0);
#ifdef FLAKE
    vec2 qs = q.xy - seed * vec2(17.31, 9.17), i1, c1, i2, c2;
    q.y += oRow;
    float d1, d2;
    float rim = 1.0 - smoothstep(0.90, 0.975, er), ew = 1.5 * lamPx / sc, dim = bar * rim * (1.0 - smoothstep(0.4 * oT2, oT2, dz));   // 壳底慢慢淡掉：硬切的话，落进壳里的取样数在一圈上从 k 跳到 k+1，石头中间显出一个圆
    vec2 sn = vec2(-sin(oFn.w), cos(oFn.w)), st = vec2(sn.y, -sn.x);
    float along = dot(qs, st), sd = dot(qs, sn) - oFs.x + oFs.w * along * along + 3.5 * (n22(qs * 0.03 + 7.7).x - 0.5) + 0.8 * (n22(qs * 0.12 + 2.1).x - 0.5);   // 弯一点、走得不直
    float wid = oFl.w * (0.55 + 0.9 * n22(vec2(along * 0.06, 1.9)).y);
    float seam = 1.0 - oFs.z * (1.0 - smoothstep(0.1 * wid, 1.3 * wid, abs(sd))) * (1.0 - smoothstep(0.6 * oFs.y, oFs.y, abs(along - oFs.x * 0.3)));
    vec2 sb = n22(q.xy * 0.035 + 50.1) * 2.0 - 1.0;
    // 底层的漫衍射独立于片、斑和峰色。只随低频起伏，缝和边缘保留原来的暗度。
    opalFloor = sheen * oFg.x * dim * seam * (1.0 + oFg.y * sb.y)
      * mix(vec3(0.015, 0.055, 0.36), vec3(0.005, 0.24, 0.28), opRange * (0.5 + 0.45 * sb.x));
    vec2 tb; float D, ax;
    float env = patchAt(q.xy, tb, D, ax);
    if (env < 0.025) return;
    flakeNear(q.xy, i1, c1, i2, c2, d1, d2);
    float aa = 0.5 + 0.5 * min(0.5 * (d2 - d1) / ew, 1.0);
    vec2 t0 = tb + oFp.z * (sb + 0.5 * (n22(q.xy * 0.09 + 61.3) * 2.0 - 1.0));   // 亚块：几十到上百像素一片，各偏几度
    float mx = 0.65 * n22(q.xy * 0.05 + 3.9).x + 0.35 * n22(q.xy * 0.13 + 8.3).y, mot = 1.0 - oTx.z + 4.6 * oTx.z * mx * mx * mx;   // 斑驳带长尾：块里大半是中等亮，只有几小处冲到顶（对称的起伏会被色调映射的肩压平）   // 斑驳：块里亮暗起伏的尺度几十像素
    float D0 = D * (1.0 + 0.01 * ax + oTx.y * sb.x);   // 色域收到底时大多宝蓝，一两块偏紫；块里色相跟着亚块的朝向（同一个场）往紫或往青滑
    vec2 du = vec2(cos(oFl.x), sin(oFl.x));
    float sv = n22(vec2(dot(c1, du) * 0.12, dot(c1, vec2(-du.y, du.x)) * 0.6) + 71.3).x;   // 条理：顺块的主方向拉长五倍的低频，几粒一条一起亮暗（在最近那粒的心上取，交界那粒借用）
    spec = flakeSpec(i1, sv, env, t0, mot, D0, n) * aa * dim * seam;
    if (aa < 1.0) { spec2 = flakeSpec(i2, sv, env, t0, mot, D0, n2) * (1.0 - aa) * dim * seam; }
#else
  vec2 qx = q.xy + deep * 17.0 * floor(q.z * 0.5);   // 扭块边只看 xy：浅层几个取样深度不同，q.z 跟着变，边就在几个深度上各错一点、叠成糊边
  vec3 u = q + oP.w * vec3(n22(qx * 0.45 + 3.1) - 0.5 + 0.35 * (n22(qx * 1.7 + 5.7) - 0.5), 0.0);   // 低频把块扭歪，中频让边本身不直
  u.x /= streak;
  u.z = 0.5 + deep * floor(q.z * 0.5);

  vec3 cell = floor(u), f = fract(u), c1 = cell, c2 = cell, r1 = vec3(0.0), r2 = r1;
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), 0.0), cc = cell + g;
    vec4 hh = hash4(cc.xy + 3.7 * cc.z);
    vec3 r = g + vec3(0.5 + mix(1.0, oK.z, 1.0 - deep) * (hh.xy - 0.5), 0.0) - f;
    r.z = 0.0;
    float dd = dot(r, r);
    if (dd < d1) { d2 = d1; c2 = c1; r2 = r1; d1 = dd; c1 = cc; r1 = r; } else if (dd < d2) { d2 = dd; c2 = cc; r2 = r; }
  }
  // 贴着外形平滑收边：腰边一圈颜色慢慢淡下去，轮廓不带毛边；深层在边上收得更早（斜着看进去几个深度叠成重影）
  float rim = 1.0 - smoothstep(mix(0.90, 0.55, deep), mix(0.975, 0.85, deep), er);   // 腰边只在最外一圈淡出（0.80 起淡时，靠边的块被切成一弯暗的、还发糊）
  float dd = sqrt(d2) - sqrt(d1), fp = length(vec2(LSTEP.x / streak, LSTEP.y)) / sc, ew = deep > 0.5 ? max(max(0.05 + oM.w * dz, 1.5 * lamPx / sc), fp) : 1.5 * lamPx / sc, dim = bar * rim * exp(-oM.z * dz) * (1.0 - smoothstep(0.4 * oT2, oT2, dz));
  // 两层各有一套彩斑。采样点跨过分界时先把这一层的贡献淡到零，避免拱顶显出硬边圆环。
  dim *= smoothstep(0.0, 0.2 * oT2, abs(dz - oM.x));
  float aa = 0.5 + 0.5 * min(dd / ew, 1.0);
  opalCell(c1, q, d, -r1.xy, n, spec);
  spec *= aa * dim;
  if (aa < 1.0) { opalCell(c2, q, d, -r2.xy, n2, spec2); spec2 *= (1.0 - aa) * dim; }
#endif
}
`;

export const newSeed = (old = 0) => (old + Math.floor(Math.random() * (old ? 9998 : 9999))) % 9999 + 1;
const rad = Math.PI / 180;
export function opalLayer(m, g, env) {
  const mat = m.material, u = mat.uniforms, rz = u.R.value.z, flake = g.opalBlack, welo = g.opalDigit;
  mat.defines.OPAL = 1;
  u.oP = { value: new THREE.Vector4(0, welo ? 3 : 2.2, (g.bar ?? 0) * rz, welo ? 1 : 0.45) };
  u.oB = { value: new THREE.Vector3(g.body && !flake ? 0.4 * rz : 0, 0.14, 0.004) };
  u.oM = { value: new THREE.Vector4((flake ? 9 : 0.35) * rz, 0.6, 35, 1.2) };
  u.oT = { value: 0.05 };
  u.oT2 = { value: (flake ? 0.25 : 0.45) * rz };
  if (u.kE) mat.defines.CLEAN_DOME = 1;
  if (!flake) return;
  mat.defines.FLAKE = 1;
  mat.userData.opalSeed = g.seed ?? newSeed();
  mat.defines.S = 5;
  const key = (env.opKey ?? new THREE.Vector3(-3, 8, 38)).clone().normalize(), inv = new THREE.Quaternion();
  const half = new THREE.Vector3(-3, 8, 38).normalize().add(new THREE.Vector3(0, 0, 1)).normalize()
    .applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(-8 * rad, -10 * rad, Math.PI / 2)).invert());
  u.oLay = { value: new THREE.Vector3(0, 0, 1).lerp(half, 1 / 1.45).normalize() };
  u.oBx = { value: new THREE.Vector3() };
  u.oFl = { value: new THREE.Vector4() };
  u.oFn = { value: new THREE.Vector4() };
  u.oFs = { value: new THREE.Vector4() };
  u.windowHalo = { value: 0.4 };
  u.oFb = { value: new THREE.Vector4(30 * rad, 10 * rad, 1, 0.35) };
  u.oFp = { value: new THREE.Vector4(0.95, 0.724, 4.6 * rad, 0.825) };
  u.oTx = { value: new THREE.Vector3(0.81, 0.017, 0.84) };
  u.oFg = { value: new THREE.Vector3(0.011, 0.34, 0.29) };
  u.oPk = { value: new THREE.Vector2(0.959, 10.5 * rad) };
  u.oPa = { value: new THREE.Vector2(1.4, 0.8) };
  u.oSp = { value: 130 * rad };
  u.oEf = { value: 0.9 };
  u.oFt = { value: 0.8 };
  u.opRange = { value: 0 };
  u.oRow = { value: 0 };
  m.onBeforeRender = () => { m.getWorldQuaternion(inv); u.oBx.value.copy(key).applyQuaternion(inv.invert()); };
}

export function tuneOpal(mat, g) {
  const u = mat.uniforms;
  // 配方里的种子只在创建时抽一次。把坐标控制在单精度仍能分清小片的范围。
  const s = g.seed ?? mat.userData.opalSeed, a = Math.sin(s * 12.37), b = Math.sin(s * 4.35);
  // 把 9999 颗铺成 100 列。若把种子挤到一条线上，一批里很容易看到同一组斑换了个位置。
  u.seed.value = 1 + (s - 1) % 100;
  u.oRow.value = ((Math.floor((s - 1) / 100) * 37) % 101) * 41;
  const size = Math.pow(9, g.patch - 0.68);
  u.scale.value = 0.008 * Math.sqrt(size);
  u.oFl.value.set((65 + 38 * a) * rad, 2, 0.062 / Math.sqrt(size), 2.4);
  u.oFn.value.set(6.2 * rad, 0, 1.45 * rad, (-125 + 22 * b) * rad);
  u.oFs.value.set(-4 + 10 * a, 18, 0.85, 0.004);
  u.opRange.value = g.spectrum;
  u.lam.value.set(178 + 9 * g.spectrum, 192 + 96 * g.spectrum);
  u.sheen.value = g.sheen * [0, 0.12, 0.32, 0.62, 1, 1.6][g.brightness];
}
