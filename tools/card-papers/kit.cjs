// 画纸的家伙什：纸面高低、斜光、油墨。整个函数搬进网页里跑，坐标跟 print.js 一样用 400 × 500。
module.exports = async function kit(seed) {
  const W = 2160, H = 2700, S = W/400;
  if (!document.querySelector('#card-type')) {
    // 宋体在 serif.css，衬线和花体在 studio.css
    await Promise.all(['/fonts/serif.css','/cards/studio.css'].map(href => new Promise((ok,no) => {
      const css = document.createElement('link');
      css.id = 'card-type'; css.rel = 'stylesheet'; css.href = href; css.onload = ok; css.onerror = no; document.head.append(css);
    })));
  }
  for (const font of ['16px "Gem Serif"','600 22px "Atelier Roman"','italic 16px "Atelier Roman"','48px "Atelier Script"'])
    if (!(await document.fonts.load(font,'宝石花工坊明信片 Post Card')).length) throw new Error('字体没装上：'+font);

  const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed>>>15, 1|seed); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14)>>>0)/4294967296; };
  // 平滑噪声，cell 是一格多少像素；返回 -1 到 1
  function noise(cell) {
    const nx = Math.ceil(W/cell)+2, ny = Math.ceil(H/cell)+2, grid = Float32Array.from({length:nx*ny},() => random()*2-1);
    const ease = t => t*t*(3-2*t);
    return (x,y) => {
      const u = x/cell, v = y/cell, i = u|0, j = v|0, a = ease(u-i), b = ease(v-j), k = j*nx+i;
      return (grid[k]*(1-a)+grid[k+1]*a)*(1-b) + (grid[k+nx]*(1-a)+grid[k+nx+1]*a)*b;
    };
  }
  const layer = () => {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.scale(S,S);
    return { canvas, ctx };
  };
  const { canvas, ctx } = layer();
  const height = new Float32Array(W*H), light = new Float32Array(W*H);
  const each = fn => { for (let y=0,i=0; y<H; y++) for (let x=0; x<W; x++,i++) fn(x,y,i); };
  const path = points => { const p = new Path2D(); points.forEach(([x,y],i) => p[i?'lineTo':'moveTo'](x,y)); p.closePath(); return p; };
  // 画一笔，拿回每个像素盖住了多少，0 到 1
  function mask(draw) {
    const l = layer(), out = new Float32Array(W*H);
    l.ctx.fillStyle = l.ctx.strokeStyle = '#fff';
    draw(l.ctx);
    const p = l.ctx.getImageData(0,0,W,H).data;
    for (let i=0; i<out.length; i++) out[i] = p[i*4+3]/255;
    return out;
  }
  const raise = (draw, depth) => { const m = mask(draw); for (let i=0; i<m.length; i++) height[i] += m[i]*depth; return m; };
  // 纸浆里的长纤维
  function fibres(c, count, length, width) {
    c.lineCap = 'round';
    for (let i=0; i<count; i++) {
      const x = random()*400, y = random()*500, a = random()*Math.PI*2, l = length*(.3+random()), bend = (random()-.5)*length*.8;
      c.lineWidth = width*(.6+random()*.8);
      c.beginPath(); c.moveTo(x,y);
      c.quadraticCurveTo(x+Math.cos(a)*l/2-Math.sin(a)*bend,y+Math.sin(a)*l/2+Math.cos(a)*bend,x+Math.cos(a)*l,y+Math.sin(a)*l);
      c.stroke();
    }
  }
  // 斜光从左上打过来：高低变成明暗，再乘到颜色上
  function relief(depth, cloud=0) {
    const image = ctx.getImageData(0,0,W,H), p = image.data, a = noise(190), b = noise(640);
    each((x,y,i) => {
      const l = x ? i-1 : i, r = x<W-1 ? i+1 : i, u = y ? i-W : i, d = y<H-1 ? i+W : i;
      const s = light[i] + depth*((height[r]-height[l])*.55+(height[d]-height[u])*.83) + cloud*(a(x,y)*.45+b(x,y)*.7);
      for (let k=i*4,e=k+3; k<e; k++) p[k] = Math.min(250,s < 0 ? p[k]*Math.max(.2,1+s) : p[k]*(1+s*.75)+34*s);
    });
    ctx.putImageData(image,0,0);
  }
  // 盖上去的印：油墨吃得有深有浅，几处没沾上
  function ink(draw, wear=.5, blend='source-over') {
    const l = layer(), a = noise(9), b = noise(46), c = noise(3);
    draw(l.ctx);
    const image = l.ctx.getImageData(0,0,W,H), p = image.data;
    each((x,y,i) => {
      if (!p[i*4+3]) return;
      const v = .74+a(x,y)*.34*wear+b(x,y)*.95*wear+c(x,y)*.4*wear;
      p[i*4+3] *= Math.max(0,Math.min(1,v));
    });
    l.ctx.putImageData(image,0,0);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalCompositeOperation = blend; ctx.drawImage(l.canvas,0,0); ctx.restore();
  }
  // 字沿圆弧排开，mid 是这行字正中的角度，up 为 false 时字头朝圆心
  function arc(c, words, r, mid, tracking, up=true) {
    const wide = [...words].map(ch => c.measureText(ch).width+tracking), all = wide.reduce((s,w) => s+w,0)-tracking;
    let at = -all/2;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    [...words].forEach((ch,i) => {
      const turn = (at+(wide[i]-tracking)/2)/r; at += wide[i];
      c.save(); c.rotate(up ? mid+turn : mid-turn); c.translate(0,up ? -r : r); c.fillText(ch,0,0); c.restore();
    });
    c.restore();
  }
  // 工坊徽记：六角星连着棱
  function star(c, r) {
    const at = (a,k) => [Math.sin(a*Math.PI/6)*r*k,-Math.cos(a*Math.PI/6)*r*k];
    const rim = Array.from({length:12},(_,i) => at(i,i%2 ? .56 : 1));
    c.beginPath();
    rim.forEach(([x,y],i) => c[i?'lineTo':'moveTo'](x,y)); c.closePath();
    for (let i=0; i<12; i++) { c.moveTo(0,0); c.lineTo(...rim[i]); }
    for (let i=1; i<12; i+=2) { c.moveTo(...rim[i]); c.lineTo(...rim[(i+4)%12]); }
    c.stroke();
  }
  async function encode() {
    for (let q=.86; ; q-=.05) {
      const blob = await new Promise(ok => canvas.toBlob(ok,'image/webp',q));
      if (blob.size < 455000 || q < .3) return [...new Uint8Array(await blob.arrayBuffer())];
    }
  }
  return { W, H, S, ctx, random, noise, layer, height, light, each, path, mask, raise, fibres, relief, ink, arc, star, encode };
};
