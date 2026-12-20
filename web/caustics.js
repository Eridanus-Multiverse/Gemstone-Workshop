// Forward caustics. Work in camera space, with the receiving plane parallel
// to the print. Keep the cut and optical uniforms even after the photo rig is gone.
import { Vector3, Matrix4 } from 'three';
import { cauchy, RGBX } from './gems.js';

const clamp = x => Math.max(0, Math.min(1, x));
const frac = x => x - Math.floor(x);
const V = () => new Vector3();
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
    faces.push({ a, e, f, n, area });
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
  if (face >= 0) normal.fromArray(data, face);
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
    return { x: plane.x + point.x*plane.scale, y: plane.y - point.y*plane.scale, length, gain, path };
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
  const count = single && single.index(549) > 2 && single.faces.length <= 256 ? 1152 : 420;
  for (let i = 1; i <= count; i++) {
    const q = total*frac(i*0.61803398875), stone = stones.find(s => s.limit >= q);
    const f = stone.faces.find(f => f.area >= q-(stone.limit-stone.area)) ?? stone.faces.at(-1);
    const r = Math.sqrt(frac(i*0.754877666)), v = frac(i*0.569840291);
    const p = f.a.clone().addScaledVector(f.e, r*v).addScaledVector(f.f, r*(1-v));
    seeds.push({ stone, p, n: f.n });
  }
  return { seeds, stones, z: Math.min(...stones.map(s => s.bottom)), focal: camera.projectionMatrix.elements[5]/2 };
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
  // The slit sets a minimum print length. Compress long paths and keep
  // short ones legible without moving their anchor or changing the IOR.
  const scale = size/400;
  const length = scale*(11 + 10*fire + (19+32*fire)*(1-Math.exp(-span/(scale*19))));
  const causticWidth = Math.abs(seed.n.z*light.dot(seed.n));
  const width = Math.min(length*.28, scale*(6+6*causticWidth));
  const alpha = (.77+.19*fire)*Math.sqrt(strength)*(.62+.38*clamp(distance/(scale*6)))*(.5+.5*(b-a)/6);
  const mark = { seed, center, rays, a, b, fire, length, width, alpha, angle: Math.atan2(dy,dx), distance };
  // Score the actual transmitted colours, not the order in which we sampled
  // the facets. Keep the same winners during a drag and on release.
  let peak = 0;
  for (let i = a; i <= b; i++) {
    const { rgb: [red, green, blue], weight } = shade(mark, rays[i], wavelengths[i], (i-a)/(b-a));
    peak = Math.max(peak, weight * (.2126*red + .7152*green + .0722*blue)/255);
  }
  mark.peak = peak;
  return mark;
}

function shade(mark, h, nm, t) {
  const { fire, alpha, seed } = mark, { sigma } = seed.stone;
  const bell = (mid,range) => Math.exp(-.5*((nm-mid)/range)**2);
  const band = [bell(619,45)+.68*bell(425,19), 1.08*bell(546,47), 1.18*bell(463,41)];
  // The source has finite width. Where spectra overlap, light is paler,
  // with the colour of the remaining transmitted bands.
  const trans = [sigma.x, sigma.y, sigma.z].map(s => Math.exp(-.32*s*h.length));
  const white = Math.max(...trans), overlap = .58*clamp(1-2.7*fire);
  const rgb = band.map((value,k) => {
    const through = trans[k]*(1-overlap)+white*overlap;
    const intensity = 1-.89*fire*(1-clamp(value));
    return Math.round(250*through*intensity);
  });
  const weight = alpha * Math.sqrt(h.gain) * (.54+.46*Math.sqrt(Math.sin(Math.PI*t)));
  return { rgb, weight };
}

function paintTrace(ctx, mark, plane, detail) {
  const { seed, center, rays, a, b, angle, width, length, distance } = mark;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angle);
  ctx.scale(length, width);
  const grad = ctx.createLinearGradient(-.5,0,.5,0);
  const steps = detail ? 20 : 6;
  for (let i = 0; i <= steps; ++i) {
    const t = i/steps, u = a+t*(b-a), j = Math.floor(u), v = u-j;
    const nm = v ? wavelengths[j]*(1-v) + wavelengths[j+1]*v : wavelengths[j];
    const h = v ? trace(seed,nm,plane) : rays[j];
    if (h?.path !== center.path) continue;
    const pos = clamp(((h.x-rays[a].x)*Math.cos(angle)+(h.y-rays[a].y)*Math.sin(angle))/distance);
    const { rgb, weight } = shade(mark, h, nm, t);
    grad.addColorStop(.45*pos+.55*t, 'rgba('+rgb.join(',')+','+weight+')');
  }
  ctx.fillStyle = grad;
  // One sharp fold and a tapered falloff, entirely inside the footprint.
  // Draw only flat facets. No blur or shadows outside the edge.
  const skew = .24*seed.n.x, tilt = .22*seed.n.y;
  ctx.globalCompositeOperation = 'lighter';
  for (const [w,opacity] of [[1,.16],[.75,.22],[.54,.33],[.29,.29]]) {
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.moveTo(-.5,.06+tilt);
    ctx.lineTo(-.46+skew*.15,.06+tilt-w*(.64-skew));
    ctx.lineTo(.07+skew,-w);
    ctx.lineTo(.46,-tilt-w*(.45+skew));
    ctx.lineTo(.5,-tilt);
    ctx.lineTo(.04+skew,.035);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// Non-maximum suppression in print coordinates. Exclude close neighbours
// and the three reflected positions, even on opposite sides of the gem.
function conflicts(p, q, x, y, size) {
  const dx = Math.abs(p.x-q.x), dy = Math.abs(p.y-q.y);
  const mx = Math.abs(p.x+q.x-2*x), my = Math.abs(p.y+q.y-2*y);
  // A third of the full image square is slightly wider than a third of the gem.
  return dx*dx + dy*dy < (size*.34)**2 ||
    Math.min(dx,mx)**2 + Math.min(dy,my)**2 < (size*.205)**2;
}

export function caustics(canvas, frame) {
  const ctx = canvas.getContext('2d');
  const { x, y, size, left, top, width, height } = frame;
  let az = 2.46, elev = .72, held, model, raf = 0;
  function draw(detail = true) {
    if (!model) return;
    const plane = { x, y, z: model.z, scale: -size*model.focal/model.z };
    light.set(Math.cos(az)*Math.cos(elev), Math.sin(az)*Math.cos(elev), Math.sin(elev));
    ctx.save();
    ctx.beginPath(); ctx.rect(left,top,width,height); ctx.clip();
    const marks = [];
    for (const seed of model.seeds) {
      const ca = light.dot(seed.n);
      if (ca < .01) continue;
      const c = trace(seed, 549, plane);
      if (!c) continue;
      const edge = Math.min(c.x-left, left+width-c.x, c.y-top, top+height-c.y);
      const reach = clamp((Math.hypot(c.x-x,c.y-y)/size-.36)*12);
      const gain = reach * clamp(ca*2.2) * clamp((edge-15)/55) * c.gain;
      if (gain < .015) continue;
      if (model.stones.some(s => isFinite(hit(s.data, seed.p, light)))) continue;
      const mark = footprint(seed, c, plane, size, gain);
      if (mark && mark.peak > .049) marks.push(mark);
    }
    marks.sort((a,b) => b.peak-a.peak);
    const used = [];
    for (const m of marks) {
      if (used.some(q => conflicts(m.center,q,x,y,size))) continue;
      paintTrace(ctx,m,plane,detail);
      used.push(m.center);
      if (used.length >= 4+Math.round(4*m.fire)) break;
    }
    ctx.restore();
  }
  function paint(detail) {
    ctx.fillStyle = '#000'; ctx.fillRect(left,top,width,height);
    draw(detail);
    frame.photo(ctx);
  }
  canvas.addEventListener('pointerdown', e => {
    if (!model || held || !e.isPrimary || e.button !== 0) return;
    held = { id:e.pointerId, x:e.clientX, y:e.clientY, az, elev, scale: 1/canvas.clientWidth };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (held?.id !== e.pointerId) return;
    az = held.az + (e.clientX-held.x)*held.scale*3.6;
    elev = Math.min(1.4, Math.max(.23, held.elev+(held.y-e.clientY)*held.scale*1.45));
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
    draw,
  };
}
