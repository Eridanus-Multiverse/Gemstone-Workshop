import { cauchy } from '../gems.js';
import { NO_TABLE, silhouette } from './facets.js';

// 光路图。光线按石头自己的折射率现算：垂直落进台面，在亭部走两次全反射，从冠部折出去。
// 剖面取圆钻式的比例，直径算 1，y 朝上。折射率低的石头照实际切磨的做法把亭部放陡，仍然两次都过临界角。
const DEG = Math.PI / 180, CROWN = 34.5, TABLE = .28, GIRDLE = .025;

function profile(pavilion) {
  const crown = (.5 - TABLE) * Math.tan(CROWN*DEG), depth = .5 * Math.tan(pavilion*DEG);
  return [[-TABLE,crown],[-.5,0],[-.5,-GIRDLE],[0,-GIRDLE-depth],[.5,-GIRDLE],[.5,0],[TABLE,crown]];
}

// 顶点逆时针，线段的外法线是 (dy, -dx)
function hit(outline, [px,py], [dx,dy]) {
  let best = null;
  outline.forEach(([ax,ay],i) => {
    const [bx,by] = outline[(i+1) % outline.length], ex = bx-ax, ey = by-ay, size = Math.hypot(ex,ey);
    const n = [ey/size,-ex/size], face = dx*n[0] + dy*n[1];
    if (face < 1e-9) return;
    const t = ((ax-px)*n[0] + (ay-py)*n[1]) / face, x = px+dx*t, y = py+dy*t;
    const along = ((x-ax)*ex + (y-ay)*ey) / (size*size);
    if (t > 1e-9 && along >= 0 && along <= 1 && (!best || t < best.t)) best = { t, at:[x,y], n, side:i, cos:face };
  });
  return best;
}

function trace(outline, x, n) {
  const path = [[x,outline[0][1]]], bounces = [];
  let dir = [0,-1];
  for (let i=0; i<6; i++) {
    const h = hit(outline,path.at(-1),dir);
    if (!h) return;
    path.push(h.at);
    const angle = Math.acos(Math.min(1,h.cos));
    if (Math.sin(angle)*n < 1) return { path, bounces, exit:{ ...h, angle, dir } };
    bounces.push({ ...h, angle });
    dir = [dir[0]-2*h.cos*h.n[0], dir[1]-2*h.cos*h.n[1]];
  }
}

export function lightPath(n, disp) {
  const critical = Math.asin(1/n) / DEG;
  const steep = (critical + (180-critical)/3) / 2;
  const margin = p => Math.min(p, 180-3*p) - critical;
  const pavilion = margin(40.75) > .5 ? 40.75 : steep, outline = profile(pavilion);
  let best;
  // 挑出口最靠冠部斜面正中的那一束。side 0 是左冠。
  for (let x=.02; x<TABLE; x+=.005) {
    const ray = trace(outline,x,n);
    if (ray?.bounces.length !== 2 || ray.exit.side !== 0) continue;
    const off = Math.abs(ray.exit.at[0] + (.5+TABLE)/2);
    if (!best || off < best.off) best = { ...ray, off };
  }
  if (!best) return null;
  const { angle, n:normal, dir } = best.exit, index = cauchy(n,disp), tilt = Math.atan2(normal[1],normal[0]);
  const turn = Math.sign(normal[0]*dir[1] - normal[1]*dir[0]) || 1;
  const out = nm => Math.asin(Math.min(1,index(nm)*Math.sin(angle)));
  // 真的张角多半不到一度，画出来只有一条线。放大到看得清，倍数印在图上。
  const mean = out(589.3), real = out(410) - out(670), gain = real > 0 ? Math.max(1,Math.round(20*DEG/real)) : 1;
  const fan = real > 0 ? [670,410].map(nm => tilt + turn*(mean + gain*(out(nm)-mean))) : [];
  return { ...best, outline, critical, gain, fan, out:tilt + turn*mean };
}

// 没有台面和亭部、或者不透明的石头：画它自己的侧影，光只在表面上反射一次。
// 花瓣没有单独的几何体可量，进不去光的就画一个标准的弧面
const DOME = Array.from({length:49},(_,i) => [Math.cos(i*Math.PI/48)/2,Math.sin(i*Math.PI/48)*.42-.42]);

export function section({ n, disp, cut, clear, geometry }) {
  if (clear && n && !NO_TABLE.test(cut)) {
    const ray = lightPath(n,disp ?? 0);
    if (ray) return ray;
  }
  const outline = geometry ? silhouette(geometry) : DOME;
  // 从正上方落到左肩上，找法线偏左二十四度上下的那一处
  let best;
  for (let x=-.42; x<-.06; x+=.004) {
    const h = hit(outline,[x,-9],[0,1]);   // 从底下往上找，碰到的就是上表面
    if (!h) continue;
    const off = Math.abs(Math.atan2(-h.n[0],h.n[1])/DEG - 24);
    if (!best || off < best.off) best = { at:h.at, n:h.n, off };
  }
  return { outline, mirror:best };
}

// 牛顿的七色，按水彩颜料压低了饱和度。红的折得最少，排第一。
const seven = { false:['#c04a3f','#d3803c','#dcb44a','#77a068','#4b93ac','#4c65a8','#785499'],
  true:['#d8776c','#e0a068','#e4ca78','#98bf8c','#7db8cc','#8799d0','#a68cc6'] };

// 色带像水彩淡染：颜色彼此洇开，出口处浓，越往外越淡
function wash(ctx, [x,y], from, to, first, last, colours) {
  const scale = Math.hypot(ctx.getTransform().a,ctx.getTransform().b), box = (to+10)*2, pad = document.createElement('canvas');
  pad.width = pad.height = Math.ceil(box*scale);
  const c = pad.getContext('2d'); c.scale(scale,scale); c.translate(box/2,box/2);
  const parts = colours.map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))), n = 84, turn = (last-first)/n;
  for (let i=0; i<n; i++) {
    const t = i/(n-1)*(parts.length-1), k = Math.min(parts.length-2,t|0), m = (t-k)*(t-k)*(3-2*(t-k)), a = first+turn*i;
    const edge = to*1.1;   // 比淡出的半径长一点，外沿交给下面的渐变
    c.beginPath(); c.moveTo(0,0); c.lineTo(Math.cos(a)*edge,-Math.sin(a)*edge); c.lineTo(Math.cos(a+turn*1.6)*edge,-Math.sin(a+turn*1.6)*edge); c.closePath();
    c.fillStyle = 'rgb('+parts[k].map((v,j)=>Math.round(v+(parts[k+1][j]-v)*m))+')'; c.fill();
  }
  c.globalCompositeOperation = 'destination-in';
  const g = c.createRadialGradient(0,0,0,0,0,to);
  [[0,.95],[.3,.86],[.62,.64],[.84,.36],[.95,.1],[1,0]].forEach(([s,a]) => g.addColorStop(s,'rgba(0,0,0,'+a+')'));
  c.fillStyle = g; c.fillRect(-box/2,-box/2,box,box);
  ctx.drawImage(pad,x-box/2,y-box/2,box,box);
}

// x、y 是剖面最高一条线的正中，width 是腰的直径。轮廓最粗，光线居中，辅助线最细
export function drawSection(ctx, figure, { x, y, width, line, faint, beam, dark, text, tint }) {
  const top = Math.max(...figure.outline.map(p=>p[1]));
  const at = ([a,b]) => [x+a*width, y+(top-b)*width];
  const trail = points => { ctx.beginPath(); points.forEach((p,i) => ctx[i?'lineTo':'moveTo'](...p)); };
  const stroke = (points, colour, w, dash=[]) => { trail(points); ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.stroke(); };
  // 光线底下先空出一道，排线不挤着它
  const ray = points => { ctx.save(); ctx.globalAlpha = .8; stroke(points,dark ? '#3a3027' : '#f1e8d4',4.4); ctx.restore(); stroke(points,beam,1.35); };
  const arrow = ([ax,ay],[bx,by],t=.55) => {
    const a = Math.atan2(by-ay,bx-ax), px = ax+(bx-ax)*t, py = ay+(by-ay)*t;
    trail([[px+3.6*Math.cos(a),py+3.6*Math.sin(a)],...[-1,1].map(s=>[px-4*Math.cos(a+s*.42),py-4*Math.sin(a+s*.42)])]); ctx.closePath(); ctx.fillStyle = beam; ctx.fill();
  };
  const upright = (p,n,inner,outer) => {
    const [a,b] = at(p);
    stroke([[a+n[0]*outer,b-n[1]*outer],[a-n[0]*inner,b+n[1]*inner]],faint,.6,[3,2.4]);
  };
  const letter = (sign,[a,b]) => text(sign,a,b,15,20,'center',line,0,'italic');
  const outline = figure.outline.map(at);
  // 剖面：先染一层石头自己的颜色，再排斜线，右边背光的轮廓里侧多排一遍
  const hatch = (gap,w,alpha) => {
    ctx.globalAlpha = alpha; ctx.beginPath();
    for (let k=-width; k<width*2; k+=gap) { ctx.moveTo(x-width/2+k,y-4); ctx.lineTo(x-width/2+k-width,y-4+width); }
    ctx.strokeStyle = line; ctx.lineWidth = w; ctx.setLineDash([]); ctx.stroke(); ctx.globalAlpha = 1;
  };
  ctx.save();
  ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
  ctx.save(); trail(outline); ctx.closePath(); ctx.clip();
  if (tint) { ctx.globalAlpha = dark ? .3 : .24; ctx.fillStyle = tint; ctx.fillRect(x-width/2,y-2,width,width*1.2); ctx.globalAlpha = 1; }
  hatch(3.4,.5,.42);
  trail([...outline,outline[0]]);
  outline.forEach(([a,b],i) => ctx[i?'lineTo':'moveTo'](a-width*.085,b-width*.035)); ctx.closePath(); ctx.clip('evenodd');
  ctx.translate(1.7,0); hatch(3.4,.5,.42);
  ctx.restore();
  stroke([...outline,outline[0],outline[1]],line,1.8);
  if (figure.path) {
    const [,l,g,,r,u] = figure.outline;
    stroke([at(l),at(u)],line,.6); stroke([at(g),at(r)],line,.6);
    const points = figure.path.map(at), start = [points[0][0],points[0][1]-44], end = points.at(-1);
    if (figure.fan.length) {
      const [first,last] = figure.fan, to = 76, tip = (a,r) => [end[0]+Math.cos(a)*r,end[1]-Math.sin(a)*r];
      wash(ctx,end,0,to,first,last,seven[dark]);
      const side = Math.sign(Math.cos(last)-Math.cos(first)) || 1;
      text('红',tip(first,to-6)[0]-side*9,tip(first,to-6)[1],11.5,14,'center',faint);
      text('紫',tip(last,to-6)[0]+side*9,tip(last,to-6)[1],11.5,14,'center',faint);
    }
    for (const b of figure.bounces) upright(b.at,b.n,24,12);
    ray(points);
    if (!figure.fan.length) ray([end,[end[0]+Math.cos(figure.out)*56,end[1]-Math.sin(figure.out)*56]]);
    ray([start,points[0]]);
    [[start,points[0]],...points.slice(1).map((p,i)=>[points[i],p])].forEach(([a,b])=>arrow(a,b));
    text('白光',start[0]+9,start[1]+7,12,40,'left',faint,1);
    letter('A',[points[0][0]+9,points[0][1]-8]);
    figure.bounces.forEach((b,i) => { const [a,c] = at(b.at); letter('BC'[i] ?? '',[a+b.n[0]*13+(i ? -6 : 8),c-b.n[1]*13+(i ? -5 : -4)]); });
    letter('D',[end[0]-13,end[1]+1]);
  } else if (figure.mirror) {
    const { at:spot, n } = figure.mirror, [px,py] = at(spot);
    const dir = [2*n[1]*n[0],2*n[1]*n[1]-1], from = [px,py-60], to = [px+dir[0]*66,py-dir[1]*66];
    upright(spot,n,14,46);
    ray([from,[px,py],to]);
    arrow(from,[px,py]); arrow([px,py],to,.62);
    text('白光',from[0]+9,from[1]+6,12,40,'left',faint,1);
    letter('A',[from[0]-10,from[1]+8]); letter('B',[to[0]-9,to[1]-2]);
  }
  ctx.restore();
}
