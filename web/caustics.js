// Forward caustics. Work in camera space, with the receiving plane parallel
// to the print. Keep the cut and optical uniforms even after the photo rig is gone.
import { Vector3, Matrix4 } from 'three';
import { cauchy, RGBX } from './gems.js';

const clamp = x => Math.max(0, Math.min(1, x));
const frac = x => x - Math.floor(x);
const V = () => new Vector3();
let faceIndex;
const normal = V(), point = V(), dir = V(), light = V();

// Pack triangle plane and barycentric gradients. At an internal hit only
// outward faces count. Testing the edges also handles re-entrant cuts.
function cut(mesh, view) {
  const u = mesh.material.uniforms;
  if (!u?.planes || !u.iors || !u.sigX) return;
  const mat = new Matrix4().multiplyMatrices(view, mesh.matrixWorld);
  const geo = mesh.geometry, pos = geo.attributes.position;
  const vertex = i => V().fromBufferAttribute(pos, geo.index ? geo.index.getX(i) : i).applyMatrix4(mat);
  const faces = [], data = [];
  let area = 0, bottom = Infinity;
  for (let i = 0; i < (geo.index?.count ?? pos.count); i += 3) {
    const a = vertex(i), b = vertex(i+1), c = vertex(i+2);
    bottom = Math.min(bottom, a.z, b.z, c.z);
    const e = b.sub(a), f = c.sub(a), n = V().crossVectors(e, f);
    const twice = n.length();
    if (twice < 1e-13) continue;
    n.divideScalar(twice);
    const s = V().crossVectors(f, n).divideScalar(twice);
    const t = V().crossVectors(n, e).divideScalar(twice);
    data.push(...n, n.dot(a), ...s, s.dot(a), ...t, t.dot(a));
    area += twice / 2;
    faces.push({ a, e, f, n, area, span: Math.sqrt(twice) });
  }
  if (!area) return;
  const rgb = u.iors.value, disp = (rgb.z-rgb.x)/(RGBX[2]-RGBX[0]);
  const index = cauchy(rgb.x - disp * RGBX[0], disp);
  const sigma = u.sigX.value.clone().add(u.sigY.value).add(u.sigZ.value)
    .multiplyScalar(u.unit.value / (3 * mat.getMaxScaleOnAxis()));
  // Skip opaque cuts. Even the least absorbed band would transmit less
  // than 0.01% across a sliver only 2% of the characteristic size.
  const sliver = .02*Math.sqrt(area);
  if (Math.exp(-sliver*Math.min(sigma.x, sigma.y, sigma.z)) < .0001) return;
  return { data: new Float64Array(data), faces, area, bottom, index, disp, sigma };
}

function hit(data, p, d) {
  let best = Infinity, face = -1;
  for (let i = 0; i < data.length; i += 12) {
    const x = data[i], y = data[i+1], z = data[i+2];
    const den = x*d.x + y*d.y + z*d.z;
    if (den <= 1e-8) continue;
    const dist = (data[i+3] - x*p.x - y*p.y - z*p.z) / den;
    if (dist <= 1e-7 || dist >= best) continue;
    const a = p.x+d.x*dist, b = p.y+d.y*dist, c = p.z+d.z*dist;
    const u = a*data[i+4] + b*data[i+5] + c*data[i+6] - data[i+7];
    if (u < -1e-6 || u > 1.000001) continue;
    const v = a*data[i+8] + b*data[i+9] + c*data[i+10] - data[i+11];
    if (v < -1e-6 || u+v > 1.000001) continue;
    best = dist; face = i;
  }
  if (face >= 0) { normal.fromArray(data, face); faceIndex = face/12; }
  return best;
}

// light points towards the lamp. Snell on entry and exit, reflect until
// below the critical angle. Absorption is applied to the whole path.
function trace(seed, nm, plane) {
  const { stone, p, n } = seed, ior = stone.index(nm);
  const ca = light.dot(n), k = 1 - (1-ca*ca)/(ior*ior);
  if (k <= 0) return;
  point.copy(p);
  dir.copy(light).multiplyScalar(-1/ior).addScaledVector(n, ca/ior - Math.sqrt(k));
  let length = 0, path = 0;
  for (let j = 0; j < 16; ++j) {
    const t = hit(stone.data, point, dir);
    if (!isFinite(t)) return;
    // Adjacent triangles of the same planar facet share its normal.
    path = (Math.imul(path, 31) ^ Math.round(normal.x*500) ^
      (Math.round(normal.y*500) << 10) ^ (Math.round(normal.z*500) << 20));
    point.addScaledVector(dir, t);
    length += t;
    const cos = dir.dot(normal), out = 1 - ior*ior*(1-cos*cos);
    if (out <= 0) {
      dir.addScaledVector(normal, -2*cos);
      continue;
    }
    const exit = Math.sqrt(out);
    dir.multiplyScalar(ior).addScaledVector(normal, exit - ior*cos);
    if (dir.z >= -0.02) return;
    point.addScaledVector(dir, (plane.z - point.z)/dir.z);
    const gain = clamp(exit*4) * clamp(-dir.z*4);
    return { x: plane.x + point.x*plane.scale, y: plane.y - point.y*plane.scale, length, gain, path,
      face: stone.faces[faceIndex], dx: dir.x, dy: -dir.y, dz: -dir.z };
  }
}

export function collectLight(root, camera) {
  root.updateWorldMatrix(true, true);
  camera.updateMatrixWorld();
  const stones = [];
  root.traverseVisible(m => {
    if (!m.isMesh) return;
    const stone = cut(m, camera.matrixWorldInverse);
    if (stone) stones.push(stone);
  });
  if (!stones.length) return null; // Cabochons, pearls, metal
  let total = 0;
  for (const s of stones) s.limit = total += s.area;
  // Fixed low-discrepancy entry samples keep the same tiny bundles under the finger.
  const seeds = [];
  // At high index a much smaller fraction escapes towards the paper.
  const single = stones.length === 1 && stones[0];
  const count = single && single.faces.length <= 256
    ? (single.index(549) > 2 ? 1344 : 1216) : 480;
  // Reserve a second pass only for sparse poses.
  const max = count + Math.floor(count*.75);
  for (let i = 1; i <= max; i++) {
    const q = total*frac(i*0.61803398875), stone = stones.find(s => s.limit >= q);
    const f = stone.faces.find(f => f.area >= q-(stone.limit-stone.area)) ?? stone.faces.at(-1);
    const r = Math.sqrt(frac(i*0.754877666)), v = frac(i*0.569840291);
    const p = f.a.clone().addScaledVector(f.e, r*v).addScaledVector(f.f, r*(1-v));
    // A finite lamp subtends a small disk. Use a fixed sample on that
    // disk per bundle, including when refining the spectrum on release.
    const theta = i*2.39996323, rad = (i <= count ? .074 : .18)*Math.sqrt(frac(i*.41421356));
    seeds.push({ stone, p, n: f.n, u: rad*Math.cos(theta), v: rad*Math.sin(theta) });
  }
  return { seeds, stones, count, z: Math.min(...stones.map(s => s.bottom)), focal: camera.projectionMatrix.elements[5]/2 };
}

// A bundle can branch to another facet at the critical angle. Only join
// wavelengths with the same sequence of facet normals. Otherwise two remote
// landings would be connected by a line across the photograph.
const wavelengths = [655, 610, 581, 549, 503, 465, 429];
const spread = nm => (nm ** -2 - 655 ** -2) / (429 ** -2 - 655 ** -2);
function footprint(seed, center, plane, size, strength) {
  const rays = wavelengths.map(nm => nm === 549 ? center : trace(seed, nm, plane));
  let a = 3, b = 3;
  while (a && rays[a-1]?.path === center.path) --a;
  while (b < rays.length-1 && rays[b+1]?.path === center.path) ++b;
  if (a === b) return;
  const dx = rays[b].x-rays[a].x, dy = rays[b].y-rays[a].y;
  const distance = Math.hypot(dx,dy);
  if (distance < .01) return;
  const fire = clamp((seed.stone.disp-.009)/.035);
  const span = distance / (spread(wavelengths[b])-spread(wavelengths[a]));
  // Project the escaping bundle along its horizontal travel. Near the
  // girdle its footprint also inherits the radial offset of the exit point.
  const scale = size/400, { dx: ux, dy: uy, face } = center;
  const rx = center.x-plane.x, ry = center.y-plane.y, radius = Math.hypot(rx,ry);
  const angle = Math.atan2(.48*uy + ry/radius, .48*ux + rx/radius);
  const far = clamp((radius/size-.51)/.56);
  const aperture = face.span * plane.scale;
  // 在色散方向上拉开细长的光束。主色带的宽度受刻面投影和光源张角限制。
  const breadth = scale*(10 + 14*(1-Math.exp(-aperture/(55*scale))))*(1-.45*far);
  const length = scale * (58 + 33*(1-center.dz) + (31+52*fire)*(1-Math.exp(-span/(scale*32))))*(1-.32*far);
  const width = breadth*(.76+.28*Math.abs(face.n.z));
  const alpha = (1.02+.15*fire)*Math.sqrt(strength)*(.65+.35*(b-a)/6)*(1-.62*far);
  const mark = { seed, center, rays, a, b, fire, length, width, alpha, angle, distance };
  // Score the actual transmitted colours, not the order in which we sampled
  // the facets. Very brief paths also fade in under a moving light.
  let peak = 0;
  for (let i = a; i <= b; i++) {
    const { rgb: [red, green, blue], weight } = shade(mark, rays[i], wavelengths[i], (i-a)/(b-a));
    peak = Math.max(peak, weight * (.2126*red + .7152*green + .0722*blue)/255);
  }
  mark.peak = peak * (1-.48*far);
  return mark;
}

function shade(mark, h, nm, t) {
  const { fire, alpha, seed } = mark, { sigma } = seed.stone;
  const bell = (mid,range) => Math.exp(-.5*((nm-mid)/range)**2);
  const band = [bell(616,49)+.68*bell(425,19), 1.01*bell(546,45), 1.19*bell(467,46)];
  // The source has finite width. Where spectra overlap, light is paler,
  // with the colour of the remaining transmitted bands.
  const trans = [sigma.x, sigma.y, sigma.z].map(s => Math.exp(-.32*s*h.length));
  const white = Math.max(...trans), overlap = .19*clamp(1-2.7*fire);
  const rgb = band.map((value,k) => {
    const through = trans[k]*(1-overlap)+white*overlap;
    const intensity = 1-(.31+.48*fire)*(1-clamp(value));
    return Math.round(250*through*intensity);
  });
  const weight = clamp(alpha * Math.sqrt(h.gain)) * (.55+.45*Math.sin(Math.PI*(t*.8+.2)));
  return { rgb, weight };
}

function paintTrace(ctx, mark, plane, detail) {
  const { seed, center, rays, a, b, angle, width, length, distance } = mark;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.globalCompositeOperation = 'lighter';
  // 纸面接光处向宝石边缘渐隐，深色石头沿用自身透过的色带。
  const x = center.x-plane.x, y = center.y-plane.y;
  const span = Math.hypot(x,y) - .33*plane.size;
  const bands = [0,0,0];
  for (let i=a; i<=b; ++i) {
    const { rgb, weight } = shade(mark,rays[i],wavelengths[i],(i-a)/(b-a));
    for (let j=0; j<3; ++j) bands[j] += rgb[j]*weight/(b-a+1);
  }
  const tint = bands.map(Math.round).join(',');
  ctx.save();
  ctx.rotate(Math.atan2(y,x));
  // 把束心留在追迹算出的落点，只让外层几道柔光向内延伸。
  const reach = Math.min(span,length*1.55);
  const beam = ctx.createLinearGradient(-reach,0,length*.48,0);
  for(const [at,strength] of [[-reach,0],[-reach*.48,.23],[0,.52],[length*.48,0]]) {
    beam.addColorStop((at+reach)/(reach+length*.48), 'rgba('+tint+','+strength+')');
  }
  ctx.fillStyle = beam;
  const n = detail ? 8 : 4;
  for(let i=1; i<=n; ++i) {
    const spread = width * (.12 + .95*(i/n)**2);
    ctx.globalAlpha = 1/n;
    ctx.beginPath();
    ctx.moveTo(-reach,0);
    ctx.lineTo(.1*length,-spread);
    ctx.lineTo(.48*length,0);
    ctx.lineTo(.1*length,spread);
    ctx.fill();
  }
  ctx.restore();
  ctx.rotate(angle);
  ctx.scale(length, width);
  const grad = ctx.createLinearGradient(-.5,0,.5,0);
  // 颜色随真实落点的先后排列。光束两端淡出，中心保留窄亮线。
  const rx = rays[b].x-rays[a].x, ry = rays[b].y-rays[a].y;
  const reverse = rx*Math.cos(angle)+ry*Math.sin(angle) < 0;
  const steps = detail ? 14 : 6;
  for (let i=0; i<=steps; ++i) {
    const t = i/steps, u = a+t*(b-a), j = Math.floor(u), v = u-j;
    const nm = v ? wavelengths[j]*(1-v) + wavelengths[j+1]*v : wavelengths[j];
    const h = v ? trace(seed,nm,plane) : rays[j];
    if (h?.path !== center.path) continue;
    const pos = clamp(((h.x-rays[a].x)*rx + (h.y-rays[a].y)*ry)/(distance*distance));
    const { rgb, weight } = shade(mark,h,nm,t);
    const p = .5*pos+.5*t;
    const fade = Math.pow(Math.sin(Math.PI*t),.78);
    grad.addColorStop(reverse ? 1-p : p, 'rgba('+rgb.join(',')+','+weight*fade+')');
  }
  ctx.fillStyle = grad;
  // 横截面由窄到宽积分，避免整块不透明的三角形边缘。光源宽度随出射面角度变化。
  const skew = .24 * (center.face.n.x*Math.sin(angle)+center.face.n.y*Math.cos(angle));
  const fan = new Path2D();
  fan.moveTo(-.5,0);
  fan.lineTo(.16, -.46+skew);
  fan.lineTo(.5,skew);
  fan.lineTo(.02,.44+skew);
  fan.closePath();
  const layers = detail ? 8 : 4;
  for (let i=0; i<layers; i++) {
    const f = i/(layers-1);
    ctx.save();
    ctx.translate(0,skew*(1-f)*.3);
    ctx.scale(1,.16+1.8*f*f);
    ctx.globalAlpha = (1.64-1.07*f)/layers;
    ctx.fill(fan);
    ctx.restore();
  }
  ctx.restore();
}

// Non-maximum suppression in print coordinates. Exclude close neighbours
// and the three reflected positions, even on opposite sides of the gem.
function conflicts(p, q, x, y, size, spacing) {
  const dx = Math.abs(p.x-q.x), dy = Math.abs(p.y-q.y);
  const mx = Math.abs(p.x+q.x-2*x), my = Math.abs(p.y+q.y-2*y);
  return dx*dx + dy*dy < (size*spacing)**2 ||
    Math.min(dx,mx)**2 + Math.min(dy,my)**2 < (size*.205)**2;
}

// 预览和印刷共用追光算法。这里使用旧版的 1080 像素坐标，纸面由调用方绘制。
export function drawCaustics(ctx, frame, model, lightPose, detail = true) {
  const { x, y, size, left, top, width, height } = frame;
  const { spin, az, elev } = lightPose;
  let previous = lightPose.previous || [];
  if (!model) return;
  const plane = { x, y, size, z: model.z, scale: -size*model.focal/model.z };
  const caZ = Math.cos(az+spin), saZ = Math.sin(az+spin);
  const ce = Math.cos(elev), se = Math.sin(elev);
  function aim({u,v}) {
    light.set(caZ*(ce-v*se)-u*saZ, saZ*(ce-v*se)+u*caZ, se+v*ce).normalize();
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(left,top,width,height); ctx.clip();
  const marks = [];
  function sample(seed) {
    aim(seed);
    const ca = light.dot(seed.n);
    if (ca < .01) return;
    const c = trace(seed, 549, plane);
    if (!c) return;
    if (spin) {
      const cs = Math.cos(spin), sn = Math.sin(spin);
      const u = c.x-x, v = c.y-y;
      c.screen = { x: x+cs*u-sn*v, y: y+sn*u+cs*v };
    }
    const pos = c.screen || c;
    const edge = Math.min(pos.x-left, left+width-pos.x, pos.y-top, top+height-pos.y);
    const reach = clamp((Math.hypot(c.x-x,c.y-y)/size-.401)*15);
    const gain = reach * clamp(ca*2.2) * clamp((edge-31)/46) * c.gain;
    if (gain < .015) return;
    if (model.stones.some(s => isFinite(hit(s.data, seed.p, light)))) return;
    const mark = footprint(seed, c, plane, size, gain);
    if (!mark || mark.peak < .028) return;
    // A newly visible path should glint, not flash full white for one
    // frame. Keep only energy history, never draw a stale ray or position.
    let energy = 1;
    if (!detail) {
      energy = .29;
      for (const q of previous) {
        const d2 = (pos.x-q.x)**2 + (pos.y-q.y)**2;
        energy = Math.max(energy, .29+q.energy*clamp(1-d2/(.25*size)**2));
      }
      energy = clamp(energy);
      mark.alpha *= energy;
      mark.peak *= energy;
    }
    pos.energy = energy;
    marks.push(mark);
  }
  const used = [], selected = [];
  function select(first, limit, spacing, rim = false) {
    for (let i=first; i<limit; i++) {
      const seed = model.seeds[i];
      if (!rim) sample(seed);
      else {
        // A nearly dark pose can still catch light from the rim.
        const s = .18/Math.hypot(seed.u,seed.v);
        sample({ ...seed, u: -s*seed.u, v: -s*seed.v });
      }
    }
    marks.sort((a,b) => b.peak-a.peak);
    used.length = selected.length = 0;
    for (const m of marks) {
      const pos = m.center.screen || m.center;
      if (used.some(q => conflicts(pos,q,x,y,size,spacing))) continue;
      selected.push(m);
      used.push(pos);
      if (used.length >= 3+Math.round(2*m.fire)) break;
    }
  }
  select(0, model.count, .34);
  // Even a sparse cut must leave more than a third of the gem diameter
  // between bundles (the gem fills 80% of the square). Never invent hits.
  if (used.length < 3) select(model.count, model.seeds.length, .29);
  if (used.length < 3) select(0, Math.ceil(model.count/2), .29, true);
  ctx.translate(x,y); ctx.rotate(spin); ctx.translate(-x,-y);
  for (const m of selected) {
    aim(m.seed);
    paintTrace(ctx,m,plane,detail);
  }
  previous = used;
  ctx.restore();
  return previous;
}

// 保留原有单独调用的接口。
export function caustics(canvas, frame) {
  const ctx = canvas.getContext('2d');
  const { x, y, size, left, top, width, height } = frame;
  let previous = [], spin = 0, az = 2.46, elev = .72, held, model, raf = 0;
  function draw(detail = true) {
    previous = drawCaustics(ctx, frame, model, { spin, az, elev, previous }, detail) || [];
  }
  function paint(detail) {
    ctx.fillStyle = '#000'; ctx.fillRect(left,top,width,height);
    draw(detail);
    photo();
  }
  function photo() {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(spin);
    frame.photo(ctx);
    ctx.restore();
  }
  canvas.addEventListener('pointerdown', e => {
    if (!model || held || !e.isPrimary || e.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const turn = frame.flower && Math.hypot((e.clientX-box.left)*canvas.width/box.width-x,
      (e.clientY-box.top)*canvas.height/box.height-y) < size*.4;
    held = { turn, spin, id:e.pointerId, x:e.clientX, y:e.clientY, az, elev, scale: 1/canvas.clientWidth };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (held?.id !== e.pointerId) return;
    if (held.turn) {
      const dx = e.clientX-held.x, dy = e.clientY-held.y;
      if (!held.axis && Math.hypot(dx,dy)>2) held.axis = Math.abs(dx)>Math.abs(dy) ? 'x' : 'y';
      spin = held.spin + (held.axis === 'x' ? dx : dy)*held.scale*7;
    } else {
      az = held.az + (e.clientX-held.x)*held.scale*3.6;
      elev = Math.min(1.4, Math.max(.23, held.elev+(held.y-e.clientY)*held.scale*1.45));
    }
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(false); });
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type, e => {
    if (held?.id !== e.pointerId) return;
    held = null;
    cancelAnimationFrame(raf); raf = 0;
    paint(true);
  });
  return {
    set(data) {
      model = data;
      canvas.style.touchAction = model ? 'none' : '';
    },
    draw, paint, photo,
  };
}
