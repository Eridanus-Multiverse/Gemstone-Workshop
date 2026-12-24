// 金属：抛光的金和铂，还有花上用的金件：一根根金丝、米粒边。
// 颜色是正对着看的反射率 f0（线性 RGB）：玫瑰金掺铜偏粉，白色 K 金出厂都镀铑，铂金更灰、带一点暖。
// 各页的色调映射是 Neutral（颜色到高光才往白里收），反射率照实测写，不再为胶片曲线加浓。出处：Real-Time Rendering 第 4 版表 9.2（Hoffman 的实测，线性 sRGB）：
//   黄金取纯金 Au 1、.782、.344，铂金就是表里的铂；白金是镀铑的面，铑在可见光里反七成五到八成、几乎不带色。
//   18K 合金本身更淡：ISO 8654:2018/Amd 1:2019 的标准色（D65、10° 观察者）黄 3N 换成线性是 .967、.706、.458，红 5N .944、.649、.471。
//   照它们画，一块金只反一回棚，读成米黄、黄铜灰（试过）；真金面互相映、凹处反好几回，颜色一回比一回浓，
//   这里只算了一回，取纯金的反射率，金读着跟真金照片一样是暖黄。
// 玫瑰金：ISO 8654:2017 表 2 的标称值（2° 观察者）4N L*88.9 a*6.13 b*21.23、5N 87.7/8.32/18.58、6N 86.3/10.13/15.57，照 D65 换成线性是
//   .959/.701/.475、.948/.668/.486、.925/.634/.497：换算没错，真的 18K 红金一回反射就是淡桃色（sRGB 色相 22–26°），纯铜（16°）都比它粉。
//   纯铜那个数照出来是发白的肉粉，跟黄金并排分得出、读不成玫瑰。这里的数不是实测，是在照金那间棚里比着定的（跟黄金取纯金一样，一回反射补映几回的浓度）：
//   红留满，绿压到五成多，蓝贴着绿（蓝绿比 .95，sRGB 色相约 5°），读成带粉的玫瑰色；蓝再低（.47、.36）就往三文鱼、铜的橙褐走，绿再高（.60）回到肉色
// 同一种金的件最后并成一块，一次画完。
import * as THREE from 'three';

const METALS = {
  yellow: { cn: '18K黄金', f0: [1, 0.782, 0.344] },
  rose: { cn: '18K玫瑰金', f0: [0.95, 0.55, 0.52] },
  white: { cn: '18K白金', f0: [0.8, 0.79, 0.77] },
  platinum: { cn: '铂金', f0: [0.67, 0.64, 0.59] },
};
export function metalMat(key) {
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...METALS[key].f0), metalness: 1, roughness: 0.07 });
}

// ---------------- 金属光泽的石头（gems.json 里写 metal 的：赤铁矿、黄铁矿、铁陨石）
// 跟上面金件同一个道理：光进不去，看见的全是表面映出来的环境，乘上反射率（metal.f0，正对着看，线性 RGB）。掠射按 Schlick 趋白，
//   edge 是掠射那圈另染的颜色（赤铁矿的条痕是红的，斜着看带一点暗红）。
// etch 是铁陨石酸洗出来的维斯台登纹：镍铁晶体沿八面体面长成一片片，切开是互成 60° 的三组直条。照八面体的一个面切：
//   另外三组面的法线离切面只抬 19.5°，圆顶上条带跟着弧面微微错开。每组条带铺两层，一段段有长有短；同一组条带的蚀面朝同一边歪，转着看一组亮、一组暗。
// etch.flake 是镜铁矿：赤铁矿长成一片片细小的镜面挤在一起，各朝各的方向歪一点。映到灯的那几片亮，别的暗着，石头一转就换一批。
export const METAL_GLSL = /* glsl */`
uniform vec3 mF, mE;
vec3 metalF(float c) { return (mF + (1.0 - mF) * pow(1.0 - c, 5.0)) * mix(vec3(1.0), mE, pow(1.0 - c, 1.5)); }
// 拍金属要在四周围白卡：光滑的金属自己没有颜色可看，只看得见映在上面的东西，棚里留黑的地方它就是一块黑玻璃。
//   头顶一片往下渐暗的天、斜前方一张大柔光卡，都是软边；两样中间留一道暗的，弧面上才有金属那种亮暗亮的过渡。w 是世界里的反射方向
vec3 metalCards(vec3 w) {
  float a = dot(w.xy, vec2(0.81, -0.58));   // 一整条弯过去的宽卡，不是一块圆的：圆的映在蛋面正中像只眼睛
  return vec3(0.30 * smoothstep(0.1, 1.0, w.z) + 0.55 * smoothstep(0.08, 0.8, a) * smoothstep(-0.3, 0.3, w.z) + 0.10 * (1.0 - smoothstep(-0.6, 0.1, w.z)));
}
`;
export const ETCH_GLSL = /* glsl */`
uniform vec4 eP;   // 条带宽、长（厘米），蚀面歪多少（弧度），纹朝哪转（弧度）
float eH(vec4 p) { p = fract(p * vec4(0.1031, 0.1030, 0.0973, 0.1099)); p += dot(p, p.wzxy + 33.33); return fract((p.x + p.y) * (p.z + p.w)); }
vec4 etch(vec3 p, float px) {   // xy：法线往哪歪；z：这一处蚀得多亮；w：条带边上那道亮线（镍多的镍纹石不吃酸）
#ifdef EFLAKE
  vec3 q = p / eP.x + 17.0 * eP.w, c = floor(q - 0.5), id = c;   // 片心在格子正中附近晃，离这一点最近的片心只会在周围八格里
  float best = 9.0;
  for (int i = 0; i < 8; i++) {
    vec3 n = c + vec3(mod(float(i), 2.0), mod(floor(float(i) / 2.0), 2.0), floor(float(i) / 4.0));
    vec3 d = q - n - 0.5 - 0.5 * (vec3(eH(vec4(n, 1.0)), eH(vec4(n, 2.0)), eH(vec4(n, 3.0))) - 0.5);
    if (dot(d, d) < best) { best = dot(d, d); id = n; }
  }
  float a = 6.2831853 * eH(vec4(id, 5.0)), k = 1.0 - smoothstep(0.3, 1.2, px / eP.x);   // 片比一个像素还小的时候各片的歪法平均掉，不闪成噪点
  return vec4(k * eP.z * sqrt(eH(vec4(id, 6.0))) * vec2(cos(a), sin(a)), mix(0.86, 0.72 + 0.3 * eH(vec4(id, 7.0)), k), 0.0);
#else
  float pw = max(px / eP.x, 0.02);
  vec4 s = vec4(0.0, 0.0, 0.34 + 0.16 * eH(vec4(floor(p.xy / (0.12 * eP.x)), 3.0, 1.0)) * (1.0 - smoothstep(0.03, 0.12, pw)), 0.0);   // 条带之间的合纹石：极细的混晶，吃酸最深、最暗
  for (int i = 0; i < 9; i++) {
    float k = mod(float(i), 3.0), j = floor(float(i) / 3.0), a = eP.w + 1.0471976 * k, ca = cos(a), sa = sin(a);
    float u = dot(p, vec3(0.9426 * ca, 0.9426 * sa, 0.3338)) / eP.x + 0.37 * j + 0.21 * k + 40.0, id = floor(u);
    float h = eH(vec4(id, k, j, 7.0)), v = (ca * p.y - sa * p.x) / eP.y + 9.0 * h + 20.0, sg = floor(v), f = fract(v);
    float r = eH(vec4(id, sg, k + 3.0 * j, 2.0)), g = eH(vec4(id, sg, k + 3.0 * j, 5.0));
    float e = (0.26 + 0.2 * g) * min(1.0, 14.0 * min(f, 1.0 - f)) - abs(fract(u) - 0.5);   // 离条带的边还有多远（带宽的几成），两头收尖
    float in_ = smoothstep(-pw, pw, e) * step(r, 0.74), rim = in_ * (1.0 - smoothstep(0.03, 0.03 + 2.0 * pw, e - 0.02));
    float side = (k - 1.0) * 0.9 + 0.5 * (g - 0.5);
    s = mix(s, vec4(vec2(ca, sa) * side * eP.z, 0.72 + 0.24 * k + 0.3 * g, 0.0), in_);
    s.w = max(s.w * (1.0 - in_), rim);
  }
  return s;
#endif
}`;
export const etchOf = q => new THREE.Vector4(q.w, q.len ?? q.w, (q.tilt ?? 8) * Math.PI / 180, (q.turn ?? 0) * Math.PI / 180);
// 切刻面的（黄铁矿）：一个平面映一块环境。上下两面都不透，直接按每个面的法线取
export function metalFaces(g, env, tail) {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform samplerCube env;
varying vec3 vW;
${METAL_GLSL}
void main() {
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW))), V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 col = metalF(clamp(dot(N, V), 0.0, 1.0)) * (textureLod(env, reflect(-V, N), 0.0).rgb + metalCards(reflect(-V, N)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
${tail}
}`,
    uniforms: { planes: { value: [] },   // 着色器不用；glb.js 凭它认出这是刻面，照网格原样导出
      env: { value: env.sharp }, mF: { value: new THREE.Vector3(...g.metal.f0) }, mE: { value: new THREE.Vector3(...(g.metal.edge ?? [1, 1, 1])) } },
  });
}

const UP = new THREE.Vector3(0, 0, 1);
// 沿一串点扫一根金丝。截面是椭圆：w 宽、h 厚（每个点一个数），压扁的那面朝上（+z）。
// 两头收成圆头：金丝剪断以后都会磨圆。
export function sweep(pts, w, h, seg = 12) {
  const n = pts.length, pos = [], nor = [], idx = [];
  const T = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const ring = (c, t, a, b) => {   // 在 c 点、朝 t 的一圈；a、b 是两个半轴
    B.crossVectors(t, UP);
    if (B.lengthSq() < 1e-10) B.crossVectors(t, Math.abs(t.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    B.normalize();
    N.crossVectors(B, t);
    for (let j = 0; j < seg; j++) {
      const ph = 2 * Math.PI * j / seg, cs = Math.cos(ph), sn = Math.sin(ph);
      p.copy(c).addScaledVector(B, a * cs).addScaledVector(N, b * sn);
      q.copy(B).multiplyScalar(cs / Math.max(a, 1e-4)).addScaledVector(N, sn / Math.max(b, 1e-4)).normalize();
      pos.push(p.x, p.y, p.z); nor.push(q.x, q.y, q.z);
    }
  };
  const tan = i => T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize().clone();
  const CAP = 5, rings = [];
  // 头上的圆头：沿着丝往外再收几圈，截面按四分之一圆缩到零
  const cap = (i, dir) => {
    const t = tan(i), a = w[i] / 2, b = h[i] / 2, L = Math.min(a, b);
    for (let k = CAP; k >= 1; k--) {
      const al = Math.PI / 2 * k / CAP, c = Math.cos(al);
      rings.push([pts[i].clone().addScaledVector(t, dir * L * Math.sin(al)), t, Math.max(a * c, 1e-4), Math.max(b * c, 1e-4)]);
    }
  };
  cap(0, -1);
  for (let i = 0; i < n; i++) rings.push([pts[i], tan(i), w[i] / 2, h[i] / 2]);
  const tail = rings.length;
  cap(n - 1, 1);
  rings.splice(tail, CAP, ...rings.slice(tail).reverse());   // 尾巴那几圈从大到小
  for (const r of rings) ring(...r);
  const m = rings.length;
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg;
    idx.push(a, c, b, b, c, d);   // 逆时针朝外
  }
  // 两个尖上封口
  pos.push(...pts[0].clone().addScaledVector(tan(0), -Math.min(w[0], h[0]) / 2).toArray()); nor.push(...tan(0).negate().toArray());
  pos.push(...pts[n - 1].clone().addScaledVector(tan(n - 1), Math.min(w[n - 1], h[n - 1]) / 2).toArray()); nor.push(...tan(n - 1).toArray());
  const s0 = m * seg, s1 = s0 + 1, last = (m - 1) * seg;
  for (let j = 0; j < seg; j++) { idx.push(s0, j, (j + 1) % seg); idx.push(s1, last + (j + 1) % seg, last + j); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
export const wire = (pts, r, seg = 10) => sweep(pts, pts.map(() => 2 * r), pts.map(() => 2 * r), seg);

// 米粒边：一圈细金珠，沿着一圈点（带高低）压一圈（millegrain）
export function grains(loop, r = 0.0075) {
  const seg = i => loop[i].distanceTo(loop[(i + 1) % loop.length]), n0 = loop.length;
  let L = 0;
  for (let i = 0; i < n0; i++) L += seg(i);
  const g = [], n = Math.max(6, Math.round(L / (2.3 * r)));
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const want = k * L / n;
    while (acc + seg(i) < want) { acc += seg(i); i++; }
    const a = loop[i], b = loop[(i + 1) % n0], p = a.clone().lerp(b, (want - acc) / a.distanceTo(b));
    g.push(new THREE.IcosahedronGeometry(r, 0).translate(p.x, p.y, p.z));
  }
  return g;
}
// 几块并成一块（都转成带索引的，只留位置和法线）
export function merge(geos) {
  let n = 0;
  const pos = [], nor = [], idx = [];
  for (const g0 of geos) {
    const g = g0;   // 没索引的（小金珠）下面按顺序补
    const P = g.attributes.position.array, Nn = g.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(Nn[i]); }
    if (g.index) for (const i of g.index.array) idx.push(i + n);
    else for (let i = 0; i < P.length / 3; i++) idx.push(i + n);
    n += P.length / 3;
    g0.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
