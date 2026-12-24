// 大小：一颗石头多长多宽、多少克拉。克拉 = 体积（立方厘米）× 比重 ÷ 0.2（1 克拉是 0.2 克）。
// 体积照这颗石头真的几何算，不套行里按切工给的估重系数（那些系数本是从常见比例拟出来的，自检拿它们来对）：
// 刻面石的网格就是石头本身（凸包，或者花形那样几块镜面拼起来，块与块的分界面过原点），按散度定理把每个三角跟原点围成的四面体加起来，
// 分界面上的三角跟原点围出来本来就是零，拼块的也照样对；
// 蛋面这一家的网格只是套在外面、略大一圈的壳，真的形状在着色器里（cabochon.js），照那个形状求：蛋面是半个椭球 ⅔π·a·b·c；
// 糖塔是圆角方（超椭圆，指数 SQ）的底往上收，半宽 s(z) = a(1 − z/H)^PC，截面积跟 s² 走，积出来 A₀·H/(2PC + 1)；
// 葡萄状没有式子，在包住它的那半只椭球里撒格点，照着色器里那个 F 数落在里头的有几成。珍珠是球。
import * as THREE from 'three';
import { GEMS, gemMesh } from './gems.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
// 模型里的长、宽（厘米，长的那边在前）和体积（立方厘米）；算一回记在这颗石头身上
export function measure(mesh) {
  if (mesh.userData.size) return mesh.userData.size;
  const u = mesh.material.uniforms ?? {}, d = mesh.material.defines ?? {}, geo = mesh.geometry;
  let L, W, V = 0;
  if (u.radius) [L, W, V] = geo.userData.pearl ?? [2 * u.radius.value, 2 * u.radius.value, Math.PI / 6 * (2 * u.radius.value) ** 3];   // 珍珠：正圆是球；别的形状长出来时量好了（pearl.js：长、宽是外框最长的两边，体积按散度定理）
  else if (d.SHAPE >= 4) {
    // 成形蛋面的网格即成品。按每个三角面的有向体积称重，磨顶的亭部也算在内。
    const p = geo.attributes.position, I = geo.index.array;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i=0; i<I.length; i+=3) {
      a.fromBufferAttribute(p,I[i]); b.fromBufferAttribute(p,I[i+1]); c.fromBufferAttribute(p,I[i+2]);
      V += a.dot(b.cross(c));
    }
    V = Math.abs(V)/6;
    L = 2*u.R.value.x; W = 2*u.R.value.y;
  } else if (u.R) {
    const { x: a, y: b, z: c } = u.R.value;
    [L, W] = [2 * Math.max(a, b), 2 * Math.min(a, b)];
    if (d.SHAPE === 1) {   // 糖塔：超椭圆面积 4a²∫₀¹(1 − xⁿ)^(1/n)dx，数值积
      const n = +d.SQ, m = 400;
      V = 4 * a * a * Array.from({ length: m }, (_, i) => (1 - ((i + 0.5) / m) ** n) ** (1 / n)).reduce((s, x) => s + x) / m * c / (2 * +d.PC + 1);
      if (d.TIP) {   // 写 body 的顶抛圆（cabochon.js 的 SUGAR.tip）：截面积跟 (1 + ρ²)(1 − z/H)^(2PC) − ρ² 走，积到它为零的地方（1 − z/H = w）
        const p = 2 * +d.PC + 1, r2 = (+d.TIP) ** 2, w = (r2 / (1 + r2)) ** (1 / (p - 1));
        V *= (1 + r2) * (1 - w ** p) - p * r2 * (1 - w);
      }
    } else if (d.SHAPE === 2) {   // 葡萄状：40³ 个格点，差不多百分之一的准头
      const B = u.gB.value.slice(0, u.nB.value), k = u.gK.value.x, h = u.gK.value.y, N = 40;
      let hit = 0;
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let l = 0; l < N; l++) {
        const x = a * (2 * (i + 0.5) / N - 1), y = b * (2 * (j + 0.5) / N - 1), z = c * (l + 0.5) / N;
        let f = (Math.hypot(x / a, y / b, z / (c * h)) - 1) * c * h;
        for (const q of B) f = smin(f, Math.hypot(x - q.x, y - q.y, z - q.z) - q.w, k);
        if (-smin(-f, -(Math.hypot(x / a, y / b, z / c) - 1) * c, 0.5 * k) < 0) hit++;
      }
      V = 4 * a * b * c * hit / N ** 3;
    } else V = 2 / 3 * Math.PI * a * b * c;
  } else {
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(new THREE.Vector3()), p = geo.attributes.position.array;
    [L, W] = [Math.max(s.x, s.y), Math.min(s.x, s.y)];
    if (!u.planes) V = Math.PI / 6 * s.x * s.y * s.z;   // 欧泊还占着位的蛋面：网格就是那半个椭球（没有底）
    else {
      let R = 0;
      for (let i = 0; i < p.length; i += 9) V += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) + p[i + 1] * (p[i + 5] * p[i + 6] - p[i + 3] * p[i + 8]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
      for (let i = 0; i < p.length; i += 3) R = Math.max(R, Math.hypot(p[i], p[i + 1]));
      V = Math.abs(V) / 6;
      // 腰是一圈多边形、轴上正好没有顶点的（明亮式十六个腰点在 11.25° 起），真石头的腰是穿过这些顶点的圆滑曲线：长取最远的顶点，宽照同样的比例
      if (2 * R <= L * 1.03) [L, W] = [2 * R, W * 2 * R / L];
      if (s.z > L) [L, W] = [s.z, L];   // 比宽还高的只有水滴珠：长轴竖着，珠宝行写长（尖到底）× 宽（腰）
    }
  }
  return (mesh.userData.size = [L, W, V]);
}

// 长的那边 mm 毫米时这颗多大多重：[长, 宽（毫米）, 克拉]。mm 不给就是模型本来那么大（模型里 1 厘米当 10 毫米）
export function carats(mesh, g, mm) {
  const [L, W, V] = measure(mesh), s = (mm ?? 10 * L) / (10 * L);
  return [10 * L * s, 10 * W * s, V * s ** 3 * g.sg / 0.2];
}

// 石头在屏幕上不变，光在里面走的路照真的大小变长变短（比尔-朗伯）：f 是真的大小比模型大几倍。
// 刻面石的着色器本来留着 unit（模型里走 1 厘米算几厘米）；蛋面的没有，就把每厘米的吸收、散射一起乘 f，跟路程乘 f 是一回事。
// tint 每回都会重写这几个数，这一步跟在 tint 后面
export function grow(mesh, f) {
  const u = mesh.material.uniforms;
  if (u?.unit) u.unit.value = f;
  else if (u?.sigA) { u.sigA.value.multiplyScalar(f); u.haze.value *= f; for (const v of [...(u.zS?.value ?? []), ...(u.vS?.value ?? [])]) v.multiplyScalar(f); }
}

// 大小自检（stone.html?rt）：拿现实里大家认的数来对。只量几何、不画，棚给一个空的
const NOENV = { sh: Array.from({ length: 9 }, () => new THREE.Vector3()) };
const weigh = (key, cut, mm) => { const m = gemMesh(key, 0.62, NOENV, cut); return [...carats(m, GEMS[key], mm), m]; };
const dims = ([L, W]) => (W / L > 0.97 ? `${L.toFixed(2)}` : `${L.toFixed(2)}×${W.toFixed(2)}`) + 'mm';
export function sizeCheck() {
  const rows = [], notes = [];
  const near = (line, got, want, tol, how) => rows.push({ line, note: `${how}${got.toFixed(3)}，对 ${want}（±${Math.round(tol * 100)}%）`, bad: Math.abs(got / want - 1) > tol ? '差太多' : '' });
  // 圆明亮式 1 克拉的钻石约 6.4–6.5 毫米（全深 59–63%）
  const dia = weigh('diamond', 'brilliant', 6.5);
  near('白钻 圆形明亮式 6.5 毫米约 1 克拉', dia[2], 1, 0.1, `${dims(dia)} → `);
  // 圆形蓝宝石 1 克拉约 6 毫米（比重 4.0，比钻石沉，同样重小一圈）
  const sap = weigh('sapphire', 'brilliant', 6);
  near('蓝宝石 圆形 6 毫米约 1 克拉', sap[2], 1, 0.15, `${dims(sap)} → `);
  // 同样的祖母绿切、同样大：几何一样，轻重只差比重
  const em = weigh('emerald', 'emerald', 8), es = weigh('sapphire', 'emerald', 8), want = GEMS.emerald.sg / GEMS.sapphire.sg;
  near('祖母绿切 8 毫米：祖母绿比蓝宝石轻，比是比重之比', em[2] / es[2], +want.toFixed(4), 0.01,
    `${dims(em)} 祖母绿 ${em[2].toFixed(2)} 克拉、蓝宝石 ${es[2].toFixed(2)} 克拉，比 `);
  // 行里的祖母绿切估重式：长 × 宽 × 深 × 比重 × 0.0025（毫米；方的写 0.0023、长条 0.0026）。台阶照真的等距收，体积就落在式子里；
  //   真石头亭部常略鼓，式子本身偏重一点，我们平面的台阶轻个几个百分点算对上。台阶按比例缩、亭部浅的那种轻了近一成
  const D = em[3].geometry.boundingBox.getSize(new THREE.Vector3()).z * em[0] / measure(em[3])[0];
  near('祖母绿 祖母绿切 8 毫米，对行里的祖母绿切估重式', em[2], +(em[0] * em[1] * D * GEMS.emerald.sg * 0.0025).toFixed(3), 0.05, `${dims(em)} 深 ${D.toFixed(2)}mm → `);
  // 蛋面：行里估重 长 × 宽 × 高 × 比重 × 0.0026（毫米）
  const cab = weigh('star-sapphire', 'cabochon', 8), H = cab[3].material.uniforms.R.value.z * cab[0] / measure(cab[3])[0];
  near('星光蓝宝石 蛋面 8 毫米，对行里的蛋面估重式', cab[2], +(cab[0] * cab[1] * H * GEMS['star-sapphire'].sg * 0.0026).toFixed(3), 0.05,
    `${dims(cab)} 高 ${H.toFixed(2)}mm → `);
  // 葡萄状收在同样大的蛋面那只椭球里，轻过它，又不至于只剩一半
  const bo = weigh('blue-hemimorphite', 'botryoidal-cabochon', 8), bc = weigh('blue-hemimorphite', 'cabochon', 8);
  rows.push({ line: '葡萄状比同样大的蛋面轻', note: `${bo[2].toFixed(2)} 对 ${bc[2].toFixed(2)} 克拉`, bad: bo[2] < bc[2] && bo[2] > 0.5 * bc[2] ? '' : '不在蛋面的五成到十成之间' });
  // 珍珠：正圆 10 毫米 0.524 立方厘米 × 比重 2.73 ≈ 1.43 克、7.15 克拉；长出来的形状按网格算：近圆跟同样长的球差不到一成，扁圆轻些，扁的凯西轻一半上下
  const pw = sh => { const m = gemMesh('akoya', 0.62, NOENV, 'pearl', sh); return [...carats(m, GEMS.akoya, 10), m]; }, [pr, pn, pb, pk] = [undefined, { shape: 'near-round' }, { shape: 'button' }, { shape: 'baroque', tpl: 'keshi' }].map(pw);
  rows.push({ line: '珍珠 10 毫米：正圆约 7.15 克拉；近圆差不到一成，扁圆轻些，凯西轻一半上下', note: [pr, pn, pb, pk].map(p => `${dims(p)} ${p[2].toFixed(2)}`).join('；'),
    bad: Math.abs(pr[2] / 7.15 - 1) < 0.01 && pn[2] / pr[2] > 0.9 && pn[2] < pr[2] && pb[2] / pr[2] > 0.55 && pb[2] / pr[2] < 0.9 && pk[2] / pr[2] > 0.2 && pk[2] / pr[2] < 0.6 ? '' : '不对' });
  const su = weigh('madagascar-moonstone', 'sugarloaf', 8);
  notes.push(`糖塔 月光石 ${dims(su)} → ${su[2].toFixed(2)} 克拉`);
  // 还没有那款切工（五瓣花形、亭部切星）：拿梅花形、同样大小的坦桑石算一个，跟现实那颗摆在一起，不求对上
  const tz = weigh('tanzanite', 'plum', 6.26);
  notes.push(`坦桑石 梅花形 ${dims(tz)} → ${tz[2].toFixed(2)} 克拉｜现实那颗五瓣花形、亭部切星：6.22×6.26mm 1.13 克拉`);
  return { rows, notes, pass: rows.filter(r => !r.bad).length, total: rows.length };
}

// 亭部图案、处理自检（stone.html?rt）：长春花形照模型建的那颗（亭部本来就磨着星），克拉对得上现实那颗（6.22×6.26mm 1.13 克拉）；
// 梅花形亭部选「无」还是原来那颗（体积、刻面数是加这一项之前量的）；有烧、无烧只差多色性里的一色
export function cutCheck() {
  const rows = [], row = (line, bad, note) => rows.push({ line, bad, note });
  const st = gemMesh('tanzanite', 0.62, NOENV, 'vinca'), [L, W, ct] = carats(st, GEMS.tanzanite, 6.26), H = st.geometry.boundingBox.getSize(new THREE.Vector3()).z;
  row('坦桑石 长春花形 6.26 毫米约 1.13 克拉', Math.abs(ct / 1.13 - 1) > 0.05 ? '差太多' : '',
    `${dims([L, W])} 全深 ${(H / measure(st)[0] * 100).toFixed(0)}% → ${ct.toFixed(3)}，对 1.13（±5%）`);
  for (const over of [undefined, { pattern: '' }]) {
    const m = gemMesh('tanzanite', 0.62, NOENV, 'plum', over), V = measure(m)[2], n = m.material.uniforms.nPlanes.value;
    row(`梅花形 亭部${over ? '选「无」' : '不写'}：体积、刻面数跟原来一样`, Math.abs(V / 0.04635254 - 1) > 1e-5 || n !== 27 ? '变了' : '', `体积 ${V.toFixed(7)} 立方厘米（原来 0.0463525），刻面 ${n}（原来 27）`);
  }
  const t = GEMS.tanzanite, [hot, raw] = Object.values(t.treats).map(o => ({ ...t, ...o }));
  const diff = [...new Set([...Object.keys(t), ...Object.keys(raw)])].filter(k => JSON.stringify(t[k]) !== JSON.stringify(raw[k])), axes = [0, 1, 2].filter(i => t.pleo[i] !== raw.pleo[i]);
  row('坦桑石 有烧就是库里那颗', JSON.stringify(hot) === JSON.stringify(t) ? '' : '变了', `有烧 ${hot.treat}`);
  row('坦桑石 无烧只换多色性的一色、不再标加热', diff.join() === 'pleo,treat' && axes.length === 1 && !raw.treat ? '' : '换多了',
    `换的字段 ${diff.join('、')}；第 ${axes.map(i => i + 1)} 色 ${t.pleo[axes[0]]} → ${raw.pleo[axes[0]]}`);
  return { rows, pass: rows.filter(r => !r.bad).length, total: rows.length };
}
