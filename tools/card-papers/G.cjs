// 包石纸。正面是摊开的纸包：外纸、衬纸、底下翻上来的折盖；背面是合上的纸包，封口盖着工坊的印。
module.exports = async function parcel(kit, tone, back) {
  const k = await kit(back ? 4101 : 4177), { S, ctx, random, noise, light, height, each, path, mask, raise } = k, dark = tone === 'dark';
  const c = dark ? { desk:'#11151b', sheet:'#2d343f', edge:'#525d6d', flap:'#323a46', liner:'#4d6679', shadow:'#000000b8', soft:'#00000070', seal:'#c98f7c' }
    : { desk:'#93a3a9', sheet:'#ebe4d5', edge:'#fbf7ec', flap:'#eee7d9', liner:'#c5d8e2', shadow:'#39434a99', soft:'#4a586455', seal:'#9c4a3b' };

  // 手裁的纸边，走着走着偏一点
  function cut(corners) {
    const out = [];
    corners.forEach(([x,y],i) => {
      const [u,v] = corners[(i+1)%corners.length], n = 26, long = Math.hypot(u-x,v-y);
      let w = 0;
      for (let j=0; j<n; j++) { w = w*.8+(random()-.5)*.22; const t = j/n; out.push([x+(u-x)*t-(v-y)/long*w,y+(v-y)*t+(u-x)/long*w]); }
    });
    return path(out);
  }
  // 一张纸：远影、贴边的影、纸，再给受光的边描一道厚度
  function lay(shape, colour, far, near) {
    ctx.save(); ctx.fillStyle = colour;
    for (const [blur,dx,dy,shade] of [far,near]) { ctx.shadowColor = shade; ctx.shadowBlur = blur*S; ctx.shadowOffsetX = dx*S; ctx.shadowOffsetY = dy*S; ctx.fill(shape); }
    ctx.restore();
    ctx.save(); ctx.clip(shape); ctx.strokeStyle = c.edge; ctx.lineWidth = 1.5; ctx.globalAlpha = dark ? .75 : .95; ctx.stroke(shape); ctx.restore();
  }

  ctx.fillStyle = c.desk; ctx.fillRect(0,0,400,500);
  const sheet = cut([[11,12],[389,11],[389.5,488.5],[10.5,489]]);
  const flap = back ? cut([[11,11.5],[389,11.5],[384.5,130],[15,132.5]]) : cut([[14.5,347.5],[385,345],[389.5,488.5],[10.5,489]]);
  const liner = path([[28,27.5],[351,26],[373,48.5],[372.5,372],[27,372]]), ear = path([[351,26],[373,48.5],[352.5,47]]);
  lay(sheet,c.sheet,[9,1.5,4,c.soft],[1.6,.5,1,c.shadow]);
  if (!back) {
    // 薄衬纸压在外纸上，底下的纸色透上来一点；右上角折过一下
    ctx.save(); ctx.globalAlpha = dark ? .9 : .92; lay(liner,c.liner,[4,.6,1.6,c.soft],[1,.2,.4,c.soft]); ctx.restore();
    lay(ear,dark ? '#5d7789' : '#d3e3ec',[3,-1,1.6,c.soft],[1,-.3,.5,c.soft]);
  }
  const inFlap = mask(l => l.fill(flap)), inSheet = mask(l => l.fill(sheet)), inLiner = back ? null : mask(l => l.fill(liner));
  lay(flap,c.flap,back ? [10,1,4,c.soft] : [9,0,-1.5,c.soft],back ? [2,.3,1.2,c.shadow] : [1.8,0,-.4,c.shadow]);

  // 折痕：两边的纸面朝向不同，明暗在这一线上断开，离远了慢慢放平
  const wobble = noise(300), rough = noise(7), fine = noise(3);
  const fold = (x,y,at,upright,flip,amp) => {
    const d = (upright ? x-at*S : y-at*S)+wobble(x,y)*3.4, far = Math.abs(d)/S;
    if (far > 60) return 0;
    const side = (d > 0) === flip ? -1 : 1;
    let s = side*amp*(.62*Math.exp(-far/2.6)+.38*Math.exp(-far/17));
    if (far < .55) s += amp*(dark ? .7 : .9)*(1+rough(x,y)*1.7)*(1-far/.55);   // 折断的纤维发白
    return s;
  };
  const folds = back ? [[92,true,false],[309,true,true],[366,false,false]] : [[92,true,false],[309,true,true],[112,false,true]];
  const deep = dark ? .56 : .15;   // 深纸本来就暗，明暗要拉开得多，折痕才跟浅纸一样读得出
  // 薄纸揉过的褶：几条乱折线，一侧翘一点
  const crumple = Array.from({length:15},() => { const a = random()*Math.PI, px = 40+random()*320, py = 30+random()*330; return { nx:Math.cos(a), ny:Math.sin(a), px, py, reach:26+random()*70, amp:(random()-.5)*(dark ? .16 : .085) }; });
  const pool = back ? [200,240,360] : [196,214,250];
  each((x,y,i) => {
    const u = x/S, v = y/S, f = inFlap[i], s = inSheet[i];
    if (!s) return;
    let l = 0;
    if (f < 1) {
      const g = inLiner?.[i] ?? 0, amp = deep*(1-g*.34);
      for (const [at,upright,flip] of folds) l += fold(x,y,at,upright,flip,amp);
      // 每一格纸面朝向差一点
      l += (dark ? 2.6 : 1)*((u < 92 ? -.05 : u > 309 ? .025 : 0)+(back ? (v > 366 ? -.035 : 0) : (v < 112 ? .03 : 0)));
      if (g) for (const r of crumple) {
        const d = (u-r.px)*r.nx+(v-r.py)*r.ny, along = Math.abs((v-r.py)*r.nx-(u-r.px)*r.ny);
        if (along < r.reach && Math.abs(d) < 24) l += g*(d > 0 ? 1 : -.7)*r.amp*Math.exp(-Math.abs(d)/6)*(1-(along/r.reach)**2);
      }
      l *= 1-f;
    }
    if (f) {
      let m = (fold(x,y,92,true,true,deep*.5)+fold(x,y,309,true,false,deep*.5));
      // 折盖鼓起来一点，折边转下去
      if (back) m += .035-.13*Math.exp(-(v-11)/3.4)+.03*Math.exp(-(131-v)/16);
      else m += .035-.17*Math.exp(-(489-v)/3.6)+.05*Math.exp(-(v-346)/13);
      l += m*f*(dark ? 1.7 : 1);
    }
    l += .06*Math.exp(-((u-pool[0])**2+(v-pool[1])**2)/(pool[2]**2/3))-.03;
    light[i] += l;
  });
  // 纸面：细绒、压过的云头纹、长纤维；衬纸薄而滑
  const wove = noise(15), pulp = noise(5.5);
  each((x,y,i) => {
    const s = inSheet[i], g = (inLiner?.[i] ?? 0)*(1-inFlap[i]);
    height[i] += s ? (fine(x,y)*.5+pulp(x,y)*.8+wove(x,y)*1.5)*(1-g*.72) : fine(x,y)*1.2+pulp(x,y)*1.6;
  });
  raise(l => k.fibres(l,2600,9,.22),.8);
  k.relief(dark ? .13 : .052,dark ? .1 : .035);

  // 工坊的小圆印
  k.ink(l => {
    l.translate(...(back ? [334,131] : [61,69])); l.rotate(back ? -.2 : -.14); l.strokeStyle = l.fillStyle = c.seal;
    l.lineWidth = 1.5; l.beginPath(); l.arc(0,0,28,0,7); l.stroke();
    l.lineWidth = .8; star(l,14.5);
    l.font = '600 8.4px "Atelier Roman"'; k.arc(l,'GEMSTONE',19.2,0,2);
    l.font = '8.4px "Gem Serif"'; k.arc(l,'宝石花工坊',25,0,2.6,false);
  },.62,dark ? 'source-over' : 'multiply');
  function star(l, r) { l.lineJoin = 'round'; k.star(l,r); }
  // 商人在克拉数底下顺手带的一笔
  if (!back) k.ink(l => {
    l.fillStyle = dark ? '#c3cedd' : '#33404d';
    l.beginPath(); l.moveTo(279,417.5); l.bezierCurveTo(302,412.6,334,411.6,368,413.2); l.bezierCurveTo(338,413.4,306,414.6,290,419.4); l.bezierCurveTo(306,417.6,320,417.4,333,418.4); l.bezierCurveTo(314,418.4,296,420,284,422.2); l.bezierCurveTo(286,419.6,292,417,300,415.6); l.bezierCurveTo(292,416,285,417,279,417.5); l.fill();
  },.25);
  return k.encode();
};
