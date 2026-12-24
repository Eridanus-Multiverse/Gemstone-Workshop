// 花笺和光路图的底纸共用的纸坊。kit 在网页里跑：一张颜色、一张高低，最后按左上来光压成纸。坐标 400 × 500。
async function kit(name, dark) {
  const W = 2160, H = 2700, S = W/400;
  let seed = [...name].reduce((h,c) => Math.imul(h ^ c.charCodeAt(0),0x01000193),0x811c9dc5);
  const random = () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed>>>15, 1|seed); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14)>>>0)/4294967296; };
  const between = (a,b) => a+(b-a)*random();
  // 平滑噪声，cell 是一格多少像素；返回 -1 到 1
  function noise(cell) {
    const nx = Math.ceil(W/cell)+2, ny = Math.ceil(H/cell)+2, grid = Float32Array.from({length:nx*ny},() => random()*2-1);
    const ease = t => t*t*(3-2*t);
    return (x,y) => {
      const u = x/cell, v = y/cell, i = u|0, j = v|0, a = ease(u-i), b = ease(v-j), k = j*nx+i;
      return (grid[k]*(1-a)+grid[k+1]*a)*(1-b) + (grid[k+nx]*(1-a)+grid[k+nx+1]*a)*b;
    };
  }
  function layer() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d',{willReadFrequently:true}); x.scale(S,S); return x;
  }
  const paper = layer(), height = layer();
  height.fillStyle = '#808080'; height.fillRect(0,0,400,500);
  await Promise.all(['/fonts/serif.css','/cards/studio.css'].map(href => new Promise(ok => {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; link.onload = ok; document.head.append(link);
  })));
  await Promise.all(['16px "Gem Serif"','16px "Atelier Roman"','italic 16px "Atelier Roman"'].map(f => document.fonts.load(f,'宝石花工坊制笺')));

  // 一版墨印到纸上：dry 是缺墨的程度，越大越斑驳
  function print(ink, { alpha=1, dry=0, blend='source-over' } = {}) {
    if (dry) {
      const image = ink.getImageData(0,0,W,H), p = image.data, a = noise(4), b = noise(19), c = noise(120);
      for (let y=0,i=3; y<H; y++) for (let x=0; x<W; x++,i+=4) if (p[i])
        p[i] *= Math.max(0,Math.min(1,1 - dry*(.45 + a(x,y)*.5 + b(x,y)*.55 + c(x,y)*.5)));
      ink.putImageData(image,0,0);
    }
    paper.save(); paper.setTransform(1,0,0,1,0,0); paper.globalAlpha = alpha; paper.globalCompositeOperation = blend;
    paper.drawImage(ink.canvas,0,0); paper.restore();
  }
  // 手刻的版线：粗细缓缓地变，边上略毛
  function line(ctx, x1,y1,x2,y2, w, colour, rough=.22) {
    const n = Math.max(4,Math.round(Math.hypot(x2-x1,y2-y1)/3)), a = Math.atan2(y2-y1,x2-x1), nx = -Math.sin(a), ny = Math.cos(a);
    const f = between(.02,.05), g = between(0,6), left = [], right = [];
    for (let i=0; i<=n; i++) {
      const t = i/n, x = x1+(x2-x1)*t, y = y1+(y2-y1)*t, h = w/2*(1 + rough*Math.sin(g+i*f*7) + rough*(random()-.5));
      left.push([x+nx*h,y+ny*h]); right.unshift([x-nx*h,y-ny*h]);
    }
    ctx.beginPath(); [...left,...right].forEach((p,i) => ctx[i?'lineTo':'moveTo'](...p)); ctx.closePath();
    ctx.fillStyle = colour; ctx.fill();
  }
  const frame = (ctx,x,y,w,h,width,colour,rough) => {
    const o = width/2;
    line(ctx,x-o,y,x+w+o,y,width,colour,rough); line(ctx,x-o,y+h,x+w+o,y+h,width,colour,rough);
    line(ctx,x,y-o,x,y+h+o,width,colour,rough); line(ctx,x+w,y-o,x+w,y+h+o,width,colour,rough);
  };
  // 贴上去的一张纸：贴地一道窄影，外面一圈散影，受光的两边亮
  function sheet(x,y,w,h,colour,{ turn=0, torn=0, lift=1 } = {}) {
    const points = [];
    for (const [ax,ay,bx,by] of [[0,0,w,0],[w,0,w,h],[w,h,0,h],[0,h,0,0]]) {
      const n = Math.round(Math.hypot(bx-ax,by-ay)/1.6);
      for (let i=0; i<n; i++) points.push([x+ax+(bx-ax)*i/n+(random()-.5)*torn, y+ay+(by-ay)*i/n+(random()-.5)*torn]);
    }
    const path = () => { paper.beginPath(); points.forEach((p,i) => paper[i?'lineTo':'moveTo'](...p)); paper.closePath(); };
    paper.save();
    paper.translate(x+w/2,y+h/2); paper.rotate(turn); paper.translate(-x-w/2,-y-h/2);
    paper.fillStyle = colour;
    for (const [blur,dx,dy,a] of [[7,1.2,3,dark?.5:.2],[1.1,.35,.7,dark?.6:.34]]) {
      paper.shadowColor = dark ? `rgba(4,6,10,${a})` : `rgba(74,48,24,${a})`;
      paper.shadowBlur = blur*S*lift; paper.shadowOffsetX = dx*S*lift; paper.shadowOffsetY = dy*S*lift; path(); paper.fill();
    }
    paper.shadowColor = 'transparent'; path(); paper.clip();
    paper.lineWidth = .7; paper.strokeStyle = dark ? '#ffffff1c' : '#ffffffb0'; paper.translate(.35,.35); path(); paper.stroke();
    paper.strokeStyle = dark ? '#00000040' : '#6b4a2838'; paper.translate(-.7,-.7); path(); paper.stroke();
    paper.restore();
  }
  function fibres(count, colour, long=9) {
    paper.save(); paper.lineCap = 'round';
    for (let i=0; i<count; i++) {
      const x = random()*400, y = random()*500, a = random()*Math.PI*2, l = long*between(.4,1.5), bend = between(-4,4);
      for (const c of [paper,height]) {
        c.lineCap = 'round'; c.lineWidth = between(.14,.4); c.strokeStyle = c === paper ? colour : '#8d8d8d';
        c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(x+Math.cos(a)*l/2-Math.sin(a)*bend,y+Math.sin(a)*l/2+Math.cos(a)*bend,x+Math.cos(a)*l,y+Math.sin(a)*l); c.stroke();
      }
    }
    paper.restore();
  }
  // 收工：颗粒、帘纹、压痕当成高低一起打光，再加云斑和四边的旧色
  async function finish({ tooth=.05, laid=0, press=.6, cloud=.03, edge=0, edgeColour=[120,80,40] }) {
    const image = paper.getImageData(0,0,W,H), p = image.data, bump = height.getImageData(0,0,W,H).data, h = new Float32Array(W*H);
    const a = noise(2.4), b = noise(5.5), c = noise(15), d = noise(150), e = noise(560), f = noise(60);
    for (let y=0,i=0; y<H; y++) for (let x=0; x<W; x++,i++)
      h[i] = tooth*(a(x,y)*.5+b(x,y)*.8+c(x,y)*1.1) + laid*Math.sin(y*1.02+f(x,y)*.7) + laid*1.4*Math.exp(-(((x+26)%119-59)**2)/7) + press*(bump[i*4]-128)/127;
    const step = W+1;
    for (let y=0,i=0; y<H; y++) for (let x=0; x<W; x++,i++) {
      const lit = (h[Math.min(i+step,W*H-1)]-h[Math.max(i-step,0)]);
      const k = 1 + lit + cloud*(d(x,y)*.6+e(x,y)*.7+f(x,y)*.25);
      const far = Math.min(x,y,W-x,H-y)/S, old = edge*Math.exp(-far/(13+7*d(x,y)+5*f(x,y)))*(.8+.4*f(x,y));
      for (let q=0; q<3; q++) { const v = p[i*4+q]*k; p[i*4+q] = v + (v*edgeColour[q]/255-v)*Math.max(0,Math.min(1,old)); }
    }
    paper.putImageData(image,0,0);
    for (let q=.86; ; q-=.05) {
      const blob = await new Promise(ok => paper.canvas.toBlob(ok,'image/webp',q));
      if (blob.size < 455000 || q < .4) return [...new Uint8Array(await blob.arrayBuffer())];
    }
  }
  return { S, dark, random, between, noise, layer, paper, height, print, line, frame, sheet, fibres, finish };
}

// paint(k, side) 画完返回收工的参数
exports.make = async (page, write, id, paint) => {
  for (const tone of ['dark','light']) for (const side of ['front','back'])
    write(`${id}-${tone}-${side}.webp`,await page.evaluate(`(async () => { const k = await (${kit})('${id+side}',${tone === 'dark'}); return k.finish(await (${paint})(k,'${side}')); })()`));
};
