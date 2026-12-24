// 明信片。正面是白边画片，压出来的内框里印着一丛折枝花；背面是分栏的 POST CARD，贴票、盖戳。
module.exports = async function postcard(kit, tone, back) {
  const k = await kit(back ? 5209 : 5281), { S, ctx, random, noise, height, each, path, raise } = k, dark = tone === 'dark';
  const c = dark ? { card:'#28342f', worn:'#141b18', ink:'#d9cda9', soft:'#9fae98', red:'#d08a72', fox:'#0e1512',
      pool:'#5d7a6a', field:'#33483e', deep:'#1a2722', leaf:['#4d6b59','#7d9a80','#2a3d34'], petal:['#d9c9ae','#c08f7c','#7d5a4c'], stem:'#26362e', greet:'#e6dcbf',
      stamp:'#c9c0a2', print:'#3f5c4d', pale:'#d8d0b4', shadow:'#000000a0' }
    : { card:'#efe3ca', worn:'#a98a58', ink:'#4b3a28', soft:'#7f8f74', red:'#ab4b38', fox:'#a8763c',
      pool:'#d5dcc4', field:'#a9ba9f', deep:'#7a9180', leaf:['#5f7d68','#94ab88','#41594b'], petal:['#f6ead6','#d99c88','#a4604f'], stem:'#4d6250', greet:'#fbf3df',
      stamp:'#f6eeda', print:'#5a7665', pale:'#eee6cd', shadow:'#4a3a2466' };
  const line = (l,x1,y1,x2,y2,w) => { l.beginPath(); l.moveTo(x1,y1); l.lineTo(x2,y2); l.lineWidth = w; l.stroke(); };

  ctx.fillStyle = c.card; ctx.fillRect(0,0,400,500);

  // 一片叶：底色、受光的半边、主脉和几根侧脉
  function leaf(x, y, a, long, wide) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(a);
    const half = way => { ctx.beginPath(); ctx.moveTo(0,0); ctx.bezierCurveTo(long*.22,way*wide,long*.68,way*wide*.92,long,0); };
    ctx.beginPath(); ctx.moveTo(0,0); ctx.bezierCurveTo(long*.22,-wide,long*.68,-wide*.92,long,0); ctx.bezierCurveTo(long*.68,wide*.92,long*.22,wide,0,0);
    const g = ctx.createLinearGradient(0,0,long,0); g.addColorStop(0,c.leaf[2]); g.addColorStop(.35,c.leaf[0]); g.addColorStop(1,c.leaf[1]);
    ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 2.6*S; ctx.shadowOffsetX = .8*S; ctx.shadowOffsetY = 1.6*S; ctx.fillStyle = g; ctx.fill(); ctx.restore();
    half(Math.cos(a) > 0 ? -1 : 1); ctx.quadraticCurveTo(long*.5,wide*.08,0,0); ctx.globalAlpha = .36; ctx.fillStyle = c.leaf[1]; ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = c.leaf[2]; ctx.lineCap = 'round'; ctx.globalAlpha = .75;
    ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(long*.5,wide*.1,long*.96,0); ctx.lineWidth = .55; ctx.stroke();
    ctx.lineWidth = .3;
    for (let t=.2; t<.85; t+=.13) for (const way of [-1,1]) {
      const reach = wide*.62*Math.sin(Math.PI*Math.min(1,t+.06));
      ctx.beginPath(); ctx.moveTo(long*t,wide*.05); ctx.quadraticCurveTo(long*(t+.07),way*reach*.7,long*(t+.13),way*reach); ctx.stroke();
    }
    ctx.restore();
  }
  // 五瓣的折枝花。瓣边凹一下，瓣根染红，几根细蕊
  function bloom(x, y, r, a, tilt=1) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(a); ctx.scale(1,tilt);
    const petal = new Path2D(`M0 0C${-r*.3} ${-r*.2} ${-r*.66} ${-r*.62} ${-r*.4} ${-r*.92}C${-r*.27} ${-r*1.08} ${-r*.08} ${-r*1.02} 0 ${-r*.9}C${r*.08} ${-r*1.02} ${r*.27} ${-r*1.08} ${r*.4} ${-r*.92}C${r*.66} ${-r*.62} ${r*.3} ${-r*.2} 0 0Z`);
    for (const i of [0,2,4,1,3]) {
      ctx.save(); ctx.rotate(i*Math.PI*2/5+(random()-.5)*.14);
      const g = ctx.createRadialGradient(0,0,0,0,0,r);
      g.addColorStop(0,c.petal[2]); g.addColorStop(.2,c.petal[1]); g.addColorStop(.62,c.petal[0]); g.addColorStop(1,c.petal[0]);
      ctx.save(); ctx.shadowColor = c.shadow; ctx.shadowBlur = 1.8*S; ctx.shadowOffsetX = .4*S; ctx.shadowOffsetY = .9*S; ctx.fillStyle = g; ctx.fill(petal); ctx.restore();
      ctx.strokeStyle = c.petal[1]; ctx.globalAlpha = .7; ctx.lineWidth = .35; ctx.stroke(petal);
      ctx.globalAlpha = .5; ctx.lineWidth = .28;
      for (const v of [-.2,-.07,.07,.2]) { ctx.beginPath(); ctx.moveTo(0,-r*.24); ctx.quadraticCurveTo(v*r*.8,-r*.5,v*r*1.2,-r*(.8-Math.abs(v)*.3)); ctx.stroke(); }
      ctx.restore();
    }
    ctx.strokeStyle = ctx.fillStyle = c.petal[2]; ctx.lineWidth = .42; ctx.lineCap = 'round';
    for (let i=0; i<11; i++) {
      const t = i*Math.PI*2/11+random()*.3, l = r*(.24+random()*.16);
      ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(Math.cos(t)*l,Math.sin(t)*l); ctx.stroke();
      ctx.fillRect(Math.cos(t)*l-.55,Math.sin(t)*l-.55,1.1,1.1);
    }
    ctx.restore();
  }
  function bud(x, y, r, a) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(a);
    const g = ctx.createLinearGradient(0,0,r*2,0); g.addColorStop(0,c.petal[2]); g.addColorStop(.4,c.petal[1]); g.addColorStop(1,c.petal[0]);
    ctx.beginPath(); ctx.moveTo(0,0); ctx.bezierCurveTo(r*.4,-r,r*1.5,-r*.9,r*2,0); ctx.bezierCurveTo(r*1.5,r*.9,r*.4,r,0,0); ctx.fillStyle = g; ctx.fill();
    for (const way of [-1,1]) { ctx.beginPath(); ctx.moveTo(-r*.2,0); ctx.quadraticCurveTo(r*.35,way*r,r*1.15,way*r*.62); ctx.quadraticCurveTo(r*.6,way*r*.2,-r*.2,0); ctx.fillStyle = c.leaf[0]; ctx.fill(); }
    ctx.restore();
  }
  // 一枝：梗是三次曲线，叶子左右错着长，花压在叶上
  function spray(p, flip, { leaves, blooms, buds }) {
    ctx.save(); ctx.translate(flip ? 400 : 0,-13); if (flip) ctx.scale(-1,1);
    const at = t => [0,1].map(i => (1-t)**3*p[0][i]+3*(1-t)**2*t*p[1][i]+3*(1-t)*t*t*p[2][i]+t**3*p[3][i]);
    const turn = t => { const [a,b] = [at(t-.01),at(t+.01)]; return Math.atan2(b[1]-a[1],b[0]-a[0]); };
    ctx.strokeStyle = c.stem; ctx.lineCap = 'round';
    for (let t=0; t<1; t+=.02) { const [a,b] = [at(t),at(t+.021)]; line(ctx,...a,...b,2.5-1.7*t); }
    const twig = (t, way, reach, spread) => {
      const [x,y] = at(t), a = turn(t)+way*spread, end = [x+Math.cos(a)*reach,y+Math.sin(a)*reach];
      ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+Math.cos(turn(t))*reach*.5,y+Math.sin(turn(t))*reach*.5,...end); ctx.lineWidth = .9; ctx.stroke();
      return [...end,a];
    };
    for (const [t,way,long,spread=.8] of leaves) leaf(...at(t),turn(t)+way*spread,long*1.16,long*.31);
    for (const [t,way,reach,r] of buds) { const [x,y,a] = twig(t,way,reach,.62); bud(x,y,r,a); }
    for (const [t,way,reach,r,tilt] of blooms) { const [x,y,a] = twig(t,way,reach,.9); bloom(x,y,r,a,tilt); }
    ctx.restore();
  }

  if (!back) {
    const box = [22,22,356,374], frame = l => l.fillRect(...box);
    ctx.save(); ctx.beginPath(); ctx.rect(...box); ctx.clip();
    // 画片：石印的底色，当中亮、四角沉
    const g = ctx.createRadialGradient(196,176,20,200,200,285);
    g.addColorStop(0,c.pool); g.addColorStop(.36,c.pool); g.addColorStop(.72,c.field); g.addColorStop(1,c.deep);
    ctx.fillStyle = g; ctx.fillRect(...box);
    ctx.strokeStyle = c.greet; ctx.globalAlpha = dark ? .5 : .75; ctx.lineWidth = .9; ctx.strokeRect(30.5,30.5,339,357); ctx.globalAlpha = 1;
    spray([[232,372],[150,392],[70,372],[44,236]],false,{
      leaves:[[.05,-1,30],[.13,1,34],[.24,-1,36,.7],[.34,1,34],[.46,1,33],[.52,-1,32],[.64,1,28],[.7,-1,28],[.8,1,23],[.87,-1,21],[.97,1,17,.3],[.99,-1,14,.5]],
      blooms:[[.3,-1,8,21,.94],[.5,1,9,16,.86],[.7,-1,8,14.5,.9]], buds:[[.8,-1,20,4.6],[.9,1,16,4]] });
    spray([[176,372],[256,394],[332,378],[357,256]].map(([x,y]) => [400-x,y]),true,{
      leaves:[[.06,1,30],[.15,-1,33],[.27,1,34,.7],[.37,-1,34],[.5,1,32],[.57,-1,30],[.7,1,26],[.76,-1,24],[.88,1,20],[.98,-1,16,.4],[.99,1,14,.4]],
      blooms:[[.2,-1,9,18,.9],[.44,-1,7,19,.95],[.66,1,8,13.5,.85]], buds:[[.78,-1,18,4.4],[.9,-1,14,3.6]] });
    ctx.restore();
    ctx.fillStyle = c.greet; ctx.textAlign = 'center'; ctx.globalAlpha = .95;
    ctx.save(); ctx.shadowColor = dark ? '#00000080' : '#4d625090'; ctx.shadowBlur = 2.4*S; ctx.font = '25px "Atelier Script"'; ctx.fillText('Greetings from the Gemstone Workshop',200,60); ctx.restore();
    ctx.globalAlpha = 1;
    // 印版压进纸里，边上留一道坡
    raise(l => { l.filter = `blur(${.9*S}px)`; frame(l); },-34);
    ctx.strokeStyle = dark ? '#0d141199' : '#5b4a2e55'; ctx.lineWidth = .6; ctx.strokeRect(...box);
  } else {
    // 抬头：弧形的大字带一层错开的影线，底下一对卷草
    const title = l => { l.font = '600 30px "Atelier Roman"'; k.arc(l,'POST CARD',330,0,2.8); };
    ctx.save(); ctx.translate(120,395); ctx.lineJoin = 'round';
    ctx.fillStyle = c.soft; ctx.save(); ctx.translate(1.3,1.4); title(ctx); ctx.restore();
    ctx.restore();
    k.ink(l => {
      l.save(); l.translate(120,395); l.fillStyle = c.ink; title(l); l.restore();
      l.strokeStyle = l.fillStyle = c.ink; l.lineCap = 'round';
      for (const way of [-1,1]) {
        l.save(); l.translate(120,91); l.scale(way,1); l.lineWidth = .9;
        l.beginPath(); l.moveTo(33,1); l.bezierCurveTo(48,-5,62,7,82,0); l.bezierCurveTo(91,-3.4,90,-10,84.6,-9); l.bezierCurveTo(80.8,-8,82.4,-3.4,85.4,-4.8); l.stroke();
        for (const [x,y,a,s] of [[49,-.4,-.5,8],[58,2.6,.55,8],[69,2.6,-.55,7]]) { l.save(); l.translate(x,y); l.rotate(a); l.beginPath(); l.moveTo(0,0); l.quadraticCurveTo(s*.5,-2.6,s,0); l.quadraticCurveTo(s*.5,2,0,0); l.fill(); l.restore(); }
        l.restore();
      }
      l.textAlign = 'center'; l.font = '13.5px "Gem Serif"'; l.letterSpacing = '4px'; l.fillText('明信片',122,95.6);
      l.letterSpacing = '.4px'; l.font = 'italic 13px "Atelier Roman"'; l.fillStyle = dark ? '#b3b89f' : '#75634b';
      l.fillText('For Correspondence',101,136); l.fillText('For the Stone',287,136);
      // 中缝，工坊的落款竖着印在缝里
      l.letterSpacing = '1px'; l.font = '9.6px "Atelier Roman"'; l.strokeStyle = c.ink;
      const words = 'PUBLISHED BY THE GEMSTONE WORKSHOP', gap = l.measureText(words).width/2+7;
      line(l,188,128,188,299-gap,.9); line(l,188,299+gap,188,470,.9);
      l.translate(188,299); l.rotate(-Math.PI/2); l.fillText(words,0,2.8);
    },.13);
    // 邮票：先把齿孔从纸边上咬掉，再落影
    const w = 74, h = 92, stamp = k.layer().ctx;
    stamp.translate(337,71); stamp.rotate(.035); stamp.fillStyle = c.stamp; stamp.fillRect(-w/2,-h/2,w,h);
    stamp.globalCompositeOperation = 'destination-out';
    const bite = (x,y) => { stamp.beginPath(); stamp.arc(x,y,1.62,0,7); stamp.fill(); };
    for (let i=0; i<=14; i++) for (const y of [-h/2,h/2]) bite(-w/2+w*i/14,y);
    for (let i=1; i<18; i++) for (const x of [-w/2,w/2]) bite(x,-h/2+h*i/18);
    stamp.globalCompositeOperation = 'source-over';
    // 票面：细线刻的底，当中开一扇切角的窗
    const face = path([[-29,-38],[29,-38],[29,38],[-29,38]]), room = path([[-16,-24],[16,-24],[25,-15],[25,13],[16,22],[-16,22],[-25,13],[-25,-15]]);
    stamp.fillStyle = c.print; stamp.fill(face);
    stamp.save(); stamp.clip(face); stamp.strokeStyle = c.pale; stamp.globalAlpha = .3; for (let y=-38; y<38; y+=1.5) line(stamp,-29,y,29,y,.34); stamp.restore();
    stamp.fillStyle = c.pale; stamp.fill(room); stamp.strokeStyle = c.pale; stamp.lineWidth = .7; stamp.save(); stamp.scale(1.08,1.09); stamp.stroke(room); stamp.restore();
    stamp.fillStyle = c.pale; stamp.textAlign = 'center'; stamp.font = '8.6px "Gem Serif"'; stamp.letterSpacing = '1.3px'; stamp.fillText('宝石花工坊',.6,-29);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.shadowColor = c.shadow; ctx.shadowBlur = 2.4*S; ctx.shadowOffsetX = .6*S; ctx.shadowOffsetY = 1.3*S; ctx.drawImage(stamp.canvas,0,0); ctx.restore();
    for (let i=0,p=stamp.getImageData(0,0,k.W,k.H).data; i<height.length; i++) height[i] += p[i*4+3]/255*3;
  }

  // 卡纸：绵、有长纤维，边角磨旧，零星几点黄斑
  const fine = noise(2.7), pulp = noise(6.5), press = noise(21), old = noise(120), far = noise(420);
  each((x,y,i) => { height[i] += fine(x,y)*.7+pulp(x,y)*.9+press(x,y)*1.1; });
  raise(l => k.fibres(l,2200,8,.2),.8);
  const image = ctx.getImageData(0,0,k.W,k.H), p = image.data, tint = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)), worn = tint(c.worn);
  each((x,y,i) => {
    const rim = Math.min(x,y,k.W-1-x,k.H-1-y)/S, n = old(x,y)*.6+far(x,y)*.6;
    const m = Math.max(0,(dark ? .5 : .3)*Math.exp(-rim/(9+n*7))+Math.max(0,n-.1)*(dark ? .16 : .13));
    for (let j=0; j<3; j++) p[i*4+j] += (worn[j]-p[i*4+j])*m;
  });
  ctx.putImageData(image,0,0);
  ctx.save(); ctx.fillStyle = c.fox;
  for (let i=0; i<(dark ? 26 : 46); i++) { ctx.globalAlpha = .05+random()*.14; ctx.filter = `blur(${(.2+random()*.7)*S}px)`; ctx.beginPath(); ctx.ellipse(random()*400,random()*500,.3+random()*1.5,.3+random()*1.2,0,0,7); ctx.fill(); }
  ctx.restore();
  k.relief(dark ? .1 : .042,dark ? .07 : .03);

  // 邮戳压在票上，圈里两道横杠留给日期；油墨深浅不匀
  if (back) k.ink(l => {
    l.strokeStyle = l.fillStyle = c.red; l.lineCap = 'round';
    l.translate(260,83); l.rotate(-.17);
    l.lineWidth = 1.5; l.beginPath(); l.arc(0,0,31.5,0,7); l.stroke();
    l.font = '600 8.8px "Atelier Roman"'; k.arc(l,'GEMSTONE',22.3,0,.7); l.font = '9px "Gem Serif"'; k.arc(l,'宝石花工坊',28.6,0,.8,false);
    for (const y of [-8.5,8.5]) line(l,-Math.sqrt(31.5**2-y*y),y,Math.sqrt(31.5**2-y*y),y,.8);
    l.lineWidth = 1.15;
    for (let i=0; i<4; i++) { l.beginPath(); for (let x=36; x<=120; x+=1.5) l[x===36?'moveTo':'lineTo'](x,-15+i*10+Math.sin((x-36)/84*Math.PI*6)*2.3); l.stroke(); }
  },.8,dark ? 'source-over' : 'multiply');
  return k.encode();
};
