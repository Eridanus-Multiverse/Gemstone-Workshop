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
