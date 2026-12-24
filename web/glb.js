// 裸石导出成 glTF 2.0 二进制模型（.glb）：单位米、+Y 朝上、腰心在原点、腰长轴沿 X。
// 刻面与凹面切工照原网格导出；蛋面、糖塔、葡萄状、珍珠在着色器里才有真形或需要高细分无缝封口，用同一套常数在 JS 里铺成流形网格。
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { CUTN, absorb, lin, depthAt, nameAt, cauchy, own } from './gems.js';
import { SUGAR } from './cabochon.js';
import { measure, carats } from './carat.js';

// KHR_materials_dispersion 要的是阿贝数 V_d = (n_d − 1)/(n_F − n_C)（587.6、486.1、656.3 nm），dispersion = 20/V_d：
// 三个折射率照着色器那把柯西式取（gems.js 的 cauchy：钠黄光 589.3 nm 是库里的 n，B–G 两线差是 disp）
const abbe = (n, disp) => { const c = cauchy(n, disp); return (c(587.6) - 1) / (c(486.1) - c(656.3)); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const unit = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

// 通用穹顶 + 平底封口网格：顶极单点、rings 圈 × seg 段，底边按硬棱拆出平底法线 (0,0,-1)，几何位置重合保证流形封口
function loftCap(rings, seg, topPt, evalPt, evalNor) {
  const pos = [...topPt], nor = [0, 0, 1], idx = [];
  for (let i = 1; i <= rings; i++) {
    const u = i / rings;
    for (let j = 0; j < seg; j++) {
      const p = evalPt(u, 2 * Math.PI * j / seg);
      pos.push(...p); nor.push(...evalNor(p, u, 2 * Math.PI * j / seg));
    }
  }
  for (let j = 0; j < seg; j++) idx.push(0, 1 + j, 1 + (j + 1) % seg);
  for (let i = 0; i < rings - 1; i++) {
    const r0 = 1 + i * seg, r1 = r0 + seg;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; idx.push(r0 + j, r1 + j, r1 + j1, r0 + j, r1 + j1, r0 + j1); }
  }
  const rim0 = 1 + (rings - 1) * seg, baseStart = pos.length / 3;
  for (let j = 0; j < seg; j++) { pos.push(pos[(rim0 + j) * 3], pos[(rim0 + j) * 3 + 1], pos[(rim0 + j) * 3 + 2]); nor.push(0, 0, -1); }
  const center = pos.length / 3;
  pos.push(0, 0, 0); nor.push(0, 0, -1);
  for (let j = 0; j < seg; j++) idx.push(center, baseStart + (j + 1) % seg, baseStart + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

// 无缝高细分球体（珍珠）：两极单顶点、无退化三角，每条边正好两个三角形共用
function sphereGeo(r, seg = 192, rings = 96) {
  const pos = [0, 0, r], nor = [0, 0, 1], idx = [];
  for (let i = 1; i < rings; i++) {
    const th = Math.PI * i / rings, s = Math.sin(th), c = Math.cos(th);
    for (let j = 0; j < seg; j++) { const a = 2 * Math.PI * j / seg; pos.push(r * s * Math.cos(a), r * s * Math.sin(a), r * c); nor.push(s * Math.cos(a), s * Math.sin(a), c); }
  }
  const bot = pos.length / 3;
  pos.push(0, 0, -r); nor.push(0, 0, -1);
  for (let j = 0; j < seg; j++) idx.push(0, 1 + j, 1 + (j + 1) % seg);
  for (let i = 0; i < rings - 2; i++) {
    const r0 = 1 + i * seg, r1 = r0 + seg;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; idx.push(r0 + j, r1 + j, r1 + j1, r0 + j, r1 + j1, r0 + j1); }
  }
  const last = 1 + (rings - 2) * seg;
  for (let j = 0; j < seg; j++) idx.push(bot, last + (j + 1) % seg, last + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

function buildLocalGeo(mesh) {
  const u = mesh.material.uniforms ?? {}, d = mesh.material.defines ?? {};
  if (u.radius) { if (!mesh.geometry.userData.pearl) return sphereGeo(u.radius.value); const g = mesh.geometry.clone(); g.deleteAttribute('bend'); return g; }   // 不是正圆的珍珠：长出来的那张网格本来就是闭合的
  if (d.SHAPE >= 4) return mesh.geometry.clone();
  if (u.R) {
    const { x: rx, y: ry, z: rz } = u.R.value;
    if (d.SHAPE === 1) {
      const { sq: SQ, pc: PC } = SUGAR, T = +(d.TIP ?? 0);
      // 写 body 的顶抛圆，跟画面一样（着色器 BODY 那段的 sOf：s = √((1 + ρ²)·u^(2PC) − ρ²)·R，u = 1 − z/H，ρ = TIP）：顶在 u0 那里，比尖的矮一点。
      //   圆头那截半径随 u 涨得快，各圈按 v² 往顶上挤；透明的 T 是 0，照旧尖顶
      const u0 = (T * T / (1 + T * T)) ** (1 / (2 * PC)), su = T ? v => { const u = u0 + (1 - u0) * v * v; return [u, rx * Math.sqrt(Math.max((1 + T * T) * u ** (2 * PC) - T * T, 0))]; } : v => [v, rx * v ** PC];
      const pt = (v, a) => { const [u, s] = su(v), c = Math.cos(a), sn = Math.sin(a); return [s * Math.sign(c) * Math.abs(c) ** (2 / SQ), s * Math.sign(sn) * Math.abs(sn) ** (2 / SQ), rz * (1 - u)]; };
      const nz = (u, S) => T ? rx * rx * (1 + T * T) * PC * u ** (2 * PC - 1) / (rz * Math.max(S, 1e-4 * rx)) : rx * PC / rz * u ** (PC - 1);   // 法线的 z：−ds/dz（圆头那段按上面的 s 求导）
      const nor = p => { const ax = Math.abs(p[0]) + 1e-7, ay = Math.abs(p[1]) + 1e-7, S = (ax ** SQ + ay ** SQ) ** (1 / SQ); return unit(Math.sign(p[0]) * ax ** (SQ - 1) * S ** (1 - SQ), Math.sign(p[1]) * ay ** (SQ - 1) * S ** (1 - SQ), nz(Math.max(1 - p[2] / rz, 1e-3), S)); };
      return loftCap(64, 320, [0, 0, rz * (1 - u0)], pt, nor);
    }
    if (d.SHAPE === 2) {
      const B = u.gB.value.slice(0, u.nB.value), k = u.gK.value.x, h = u.gK.value.y;
      const F = (x, y, z) => {
        let f = (Math.hypot(x / rx, y / ry, z / (rz * h)) - 1) * rz * h;
        for (const q of B) f = smin(f, Math.hypot(x - q.x, y - q.y, z - q.z) - q.w, k);
        return -smin(-f, -(Math.hypot(x / rx, y / ry, z / rz) - 1) * rz, 0.5 * k);
      };
      const shoot = (dx, dy, dz) => { let lo = 0, hi = 1.05; for (let i = 0; i < 22; i++) { const m = 0.5 * (lo + hi); if (F(dx * m, dy * m, dz * m) < 0) lo = m; else hi = m; } const t = 0.5 * (lo + hi); return [dx * t, dy * t, dz * t]; };
      const nor = p => { const e = 2e-4; return unit(F(p[0] + e, p[1], p[2]) - F(p[0] - e, p[1], p[2]), F(p[0], p[1] + e, p[2]) - F(p[0], p[1] - e, p[2]), F(p[0], p[1], p[2] + e) - F(p[0], p[1], p[2] - e)); };
      return loftCap(96, 192, shoot(0, 0, rz), (v, a) => { const th = v * Math.PI / 2; return shoot(rx * Math.sin(th) * Math.cos(a), ry * Math.sin(th) * Math.sin(a), rz * Math.cos(th)); }, nor);
    }
    return loftCap(96, 192, [0, 0, rz], (v, a) => { const th = v * Math.PI / 2; return [rx * Math.sin(th) * Math.cos(a), ry * Math.sin(th) * Math.sin(a), rz * Math.cos(th)]; }, p => unit(p[0] / (rx * rx), p[1] / (ry * ry), p[2] / (rz * rz)));
  }
  if (!u.planes) {   // 占位蛋面几何没有底，按包围盒铺成封口半椭球
    mesh.geometry.computeBoundingBox();
    const s = mesh.geometry.boundingBox.getSize(new THREE.Vector3()), [rx, ry, rz] = [s.x / 2, s.y / 2, s.z];
    return loftCap(96, 192, [0, 0, rz], (v, a) => { const th = v * Math.PI / 2; return [rx * Math.sin(th) * Math.cos(a), ry * Math.sin(th) * Math.sin(a), rz * Math.cos(th)]; }, p => unit(p[0] / (rx * rx), p[1] / (ry * ry), p[2] / (rz * rz)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', mesh.geometry.attributes.position.clone());
  geo.setAttribute('normal', mesh.geometry.attributes.normal.clone());
  if (mesh.geometry.index) geo.setIndex(mesh.geometry.index.clone());
  return geo;
}

// 转成 glTF 右手坐标系（+Y 朝上、腰最长方向沿 X）并缩放到米
function orientAndScale(geo, scaleM) {
  geo.computeBoundingBox();
  const sz = geo.boundingBox.getSize(new THREE.Vector3()), swap = sz.y > sz.x + 1e-6;
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (swap) pos.setXYZ(i, y * scaleM, z * scaleM, x * scaleM);
    else pos.setXYZ(i, x * scaleM, z * scaleM, -y * scaleM);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const [rx, ry, rz] = swap ? unit(ny, nz, nx) : unit(nx, nz, -ny);
    nor.setXYZ(i, rx, ry, rz);
  }
  pos.needsUpdate = nor.needsUpdate = true;
  geo.computeBoundingBox();
  return geo.boundingBox.getSize(new THREE.Vector3());
}

export async function toGLB(mesh, gem, parsed, line) {
  const [L, W, ct] = carats(mesh, gem, parsed.mm), [Lm] = measure(mesh), s = L / (10 * Lm), k = depthAt(gem, parsed.t);
  const geo = buildLocalGeo(mesh), box = orientAndScale(geo, 0.01 * s), H = box.y;
  const biref = +[gem.biref ?? 0].flat().at(-1);
  const ior = Array.isArray(gem.ior) ? (gem.ior[0] + gem.ior[1]) / 2 : (gem.ior ?? 1.5);
  const iors = Array.isArray(gem.ior) ? [...gem.ior] : biref > 0 && gem.ior != null ? [+(ior - biref / 2).toFixed(4), +(ior + biref / 2).toFixed(4)] : null;
  const opaque = gem.kind === 'pearl' || !!gem.opaque || (parsed.body ?? 0) >= 1;
  // 用绘制这颗石头时的膜厚。extras.gem 保留原参数和编号，按配方重建时只取一次范围。
  const film = gem.coat && own(gem).coat;
  const coat = film ? { iridescence: 1, iridescenceIOR: film.n, iridescenceThicknessMinimum: film.nm[0], iridescenceThicknessMaximum: film.nm[1] } : {};
  let mat;
  if (opaque) {
    const rgb = lin(gem.body ?? gem.color ?? gem.pleo?.[(3 - 'xyz'.indexOf(gem.axis ?? 'x') + (gem.faceK ? 1 : 0)) % 3] ?? '#FFFFFF');   // 多色性取落在 x 上那一色（pleo 第一个落在光轴上，见 gems.js 的 tint）；c 躺在台面里的（写 faceK 的锂辉石）x 上是近无色那束，取台面里 y 上那一色
    const c = gem.metal ? gem.metal.f0.map(v => v ** k) : gem.kind === 'pearl' ? rgb.map(v => v ** k) : rgb;   // 金属的底色就是它的反射率
    mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace), metalness: gem.metal ? 1 : 0, roughness: gem.kind === 'pearl' ? 0.25 : 0.1, transmission: 0, ior, ...coat });
  } else {
    const u = mesh.material.uniforms ?? {};
    let sigma;
    if (u.sigX) sigma = [0, 1, 2].map(i => (u.sigX.value.getComponent(i) + u.sigY.value.getComponent(i) + u.sigZ.value.getComponent(i)) / 3 / (gem.faceK ?? 1));   // 不分方向取平均；faceK 只补刻面正着看的那份（见 gems.js 的 tint）
    else if (u.sigA) { const f = (mesh.material.userData.deep ?? 1) * s; sigma = [0, 1, 2].map(i => u.sigA.value.getComponent(i) / f); }
    else sigma = (gem.sig ?? absorb(gem.color ?? '#FFFFFF', gem.path)).map(v => v * k);
    const att = sigma.map(v => Math.exp(-v * H * 100));
    const disp = +[gem.disp ?? 0].flat().at(-1), dispersion = disp > 0 && ior > 1 ? 20 / abbe(ior, disp) : 0;
    mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, ior, dispersion, thickness: H, attenuationDistance: H, attenuationColor: new THREE.Color().setRGB(...att, THREE.LinearSRGBColorSpace), ...coat });
  }
  const out = new THREE.Mesh(geo, mat);
  out.name = `${nameAt(gem, k)}-${CUTN[gem.cut] ?? '珍珠'}`;
  out.userData = { recipe: line, gem: JSON.parse(JSON.stringify(gem)), mm: [+L.toFixed(3), +W.toFixed(3), +(H * 1000).toFixed(3)], carats: +ct.toFixed(4), generator: '宝石花工坊', ...(iors ? { iors } : {}) };
  const buf = await new GLTFExporter().parseAsync(out, { binary: true });
  geo.dispose(); mat.dispose();
  return new Blob([buf], { type: 'model/gltf-binary' });
}
