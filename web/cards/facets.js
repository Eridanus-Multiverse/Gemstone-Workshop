// 这颗石头的线稿，直接从模型上量。明信片的邮票和光路图共用。
export const NO_TABLE = /cabochon|sugarloaf|pearl|rose|briolette|highpoint|point_rays/;

// 从侧面看的外轮廓。宽算 1，左右居中，最高点是 0，y 朝上。
const shapes = new WeakMap();
export function silhouette(geometry) {
  if (shapes.has(geometry)) return shapes.get(geometry);
  const pos = geometry.attributes.position, points = [];
  for (let i=0; i<pos.count; i++) points.push([pos.getX(i),pos.getZ(i)]);
  points.sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  const half = list => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a,b] = out.slice(-2);
        if ((b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0,-1);
  };
  const hull = [...half(points),...half(points.reverse())];
  const xs = hull.map(p=>p[0]), left = Math.min(...xs), wide = Math.max(...xs)-left;
  const top = Math.max(...hull.map(p=>p[1]));
  const shape = hull.map(([x,y]) => [(x-left)/wide-.5,(y-top)/wide]);
  shapes.set(geometry,shape);
  return shape;
}

// 从台面正上方看，冠部每一条真的棱
const plans = new WeakMap();

function plan(geometry) {
  if (plans.has(geometry)) return plans.get(geometry);
  const pos = geometry.attributes.position, index = geometry.index, edges = new Map();
  let size = 0;
  for (let i=0; i<pos.count; i++) size = Math.max(size,Math.abs(pos.getX(i)),Math.abs(pos.getY(i)));
  const count = index?.count ?? pos.count, key = p => p.map(v=>Math.round(v/size*2000)).join();
  for (let i=0; i<count; i+=3) {
    const [a,b,c] = [0,1,2].map(k => { const v = index ? index.getX(i+k) : i+k; return [pos.getX(v),pos.getY(v),pos.getZ(v)]; });
    const e = b.map((v,k)=>v-a[k]), f = c.map((v,k)=>v-a[k]);
    const n = [e[1]*f[2]-e[2]*f[1], e[2]*f[0]-e[0]*f[2], e[0]*f[1]-e[1]*f[0]], long = Math.hypot(...n);
    if (!long) continue;
    for (const [p,q] of [[a,b],[b,c],[c,a]]) {
      const ends = [key(p),key(q)].sort(), id = ends.join('|');
      if (ends[0] === ends[1]) continue;
      if (!edges.has(id)) edges.set(id,{ p, q, faces:[] });
      edges.get(id).faces.push(n.map(v=>v/long));
    }
  }
  const up = n => n[2] > .02, rim = [], ribs = [];
  for (const { p, q, faces } of edges.values()) {
    const seen = faces.filter(up);
    if (!seen.length) continue;
    const segment = [p[0]/size,p[1]/size,q[0]/size,q[1]/size];
    if (seen.length === 1) rim.push(segment);
    else if (seen[0].reduce((sum,v,k)=>sum+v*seen[1][k],0) < .9985) ribs.push(segment);
  }
  // 图案切的棱太密，只留外轮廓
  const lines = { rim, ribs:ribs.length > 140 ? [] : ribs };
  plans.set(geometry,lines);
  return lines;
}

export function drawPlan(ctx, { geometry, cut }, x, y, radius, colour, width=.6) {
  ctx.save();
  ctx.translate(x,y); ctx.beginPath();
  const { rim, ribs } = plan(geometry);
  if (!ribs.length && NO_TABLE.test(cut)) {
    // 弧面没有棱，俯视只剩一个空圈，改画侧面
    const shape = silhouette(geometry), low = Math.min(...shape.map(p=>p[1]));
    const wide = radius*2.2, trace = k => shape.filter(([a]) => a > -1e-3).forEach(([a,b],i) => ctx[i?'lineTo':'moveTo'](a*k*wide,(low/2-b)*wide));
    shape.forEach(([a,b],i) => ctx[i?'lineTo':'moveTo'](a*wide,(low/2-b)*wide));
    ctx.closePath();
    // 背光的半边顺着弧面排几根刻线，看得出是鼓的
    ctx.strokeStyle = colour; ctx.lineJoin = 'round'; ctx.lineWidth = width*1.7; ctx.stroke();
    ctx.beginPath(); for (const k of [.3,.46,.6,.72,.82,.91]) trace(k);
  } else {
    // 横着长的石头竖起来放
    if (Math.max(...rim.map(l=>Math.abs(l[1]))) < .97) ctx.rotate(-Math.PI/2);
    const draw = lines => { for (const [a,b,c,d] of lines) { ctx.moveTo(a*radius,-b*radius); ctx.lineTo(c*radius,-d*radius); } };
    // 外轮廓粗一档，里头的棱细
    draw(rim); ctx.strokeStyle = colour; ctx.lineCap = 'round'; ctx.lineWidth = width*1.7; ctx.stroke();
    ctx.beginPath(); draw(ribs);
  }
  ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.stroke();
  ctx.restore();
}
