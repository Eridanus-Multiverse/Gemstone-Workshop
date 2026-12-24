// 花笺的底纸。浅色是宣纸朱丝栏，深色是磁青纸泥金栏；正面贴一张洒金斗方和一条题签，背面是写信的那面。
const { make } = require('./press-ij.cjs');

function paint({ S, dark, random, between, layer, paper, height, print, line, frame, sheet, fibres }, side) {
  const front = side === 'front', TAU = Math.PI*2;
  const tone = dark ? { base:'#1d2b43', fibre:'#c9b27d22', rule:'#bb9c60', seal:'#c4634c', bark:'#a98f63', petal:['#e2a493','#b06f62','#efcdb6'], leaf:'#7d9384', stamen:'#d8b873', bed:'#495b72', slip:'#cbb88f', slipInk:'#5b4326', gold:'#cda75e' }
    : { base:'#efe3ca', fibre:'#8a633526', rule:'#b4442f', seal:'#b23a28', bark:'#86705a', petal:['#dc8f88','#b9655f','#f0c9bd'], leaf:'#8fa07c', stamen:'#b98a3c', bed:'#f6eedc', slip:'#f7eed9', slipInk:'#6b4a35', gold:'#c79c4c' };
  paper.fillStyle = tone.base; paper.fillRect(0,0,400,500);
  fibres(dark ? 150 : 190,tone.fibre,11);

  // 折枝海棠。正面从右下角伸进来；背面缩小些，从左上角垂下来，让开下面的落款
  const flower = layer();
  if (!front) flower.transform(0,-.76,-.76,0,38+446*.76,42+378*.76);
  const wood = [];   // 枝上每一点，花和叶都从最近的一点长出来
  const near = (x,y) => wood.reduce((a,b) => Math.hypot(b[0]-x,b[1]-y) < Math.hypot(a[0]-x,a[1]-y) ? b : a);
  const branch = points => {
    const at = [], P = i => points[Math.max(0,Math.min(points.length-1,i))];
    for (let i=0; i<points.length-1; i++) for (let s=0; s<14; s++) {
      const t = s/14, [a,b,c,d] = [P(i-1),P(i),P(i+1),P(i+2)];
      at.push([0,1,2].map(k => .5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(3*b[k]-a[k]-3*c[k]+d[k])*t*t*t)));
    }
    wood.push(...at);
    const left = [], right = [];
    at.forEach(([x,y,w],i) => {
      const [u,v] = at[Math.min(i+1,at.length-1)], [r,q] = at[Math.max(i-1,0)], a = Math.atan2(v-q,u-r), knot = i%14 === 0 ? 1.25 : 1;
      left.push([x-Math.sin(a)*w/2*knot*between(.86,1.14),y+Math.cos(a)*w/2*knot*between(.86,1.14)]);
      right.unshift([x+Math.sin(a)*w/2*between(.8,1.1),y-Math.cos(a)*w/2*between(.8,1.1)]);
    });
    flower.beginPath(); [...left,...right].forEach((p,i) => flower[i?'lineTo':'moveTo'](...p)); flower.closePath();
    flower.fillStyle = tone.bark; flower.fill();
  };
  const petal = (l,w) => {
    flower.beginPath(); flower.moveTo(0,0);
    flower.bezierCurveTo(-w*.3,-l*.18,-w*.72,-l*.78,-w*.2,-l*.97);
    flower.quadraticCurveTo(-w*.04,-l*1.02,between(-.03,.03)*w,-l*.92);
    flower.quadraticCurveTo(w*.08,-l*1.03,w*.22,-l*.96);
    flower.bezierCurveTo(w*.72,-l*.76,w*.3,-l*.18,0,0);
    const g = flower.createRadialGradient(0,0,0,0,0,l);
    [[0,1],[.22,0],[.5,2],[1,0]].forEach(([s,c]) => g.addColorStop(s,tone.petal[c]));
    flower.fillStyle = g; flower.fill(); flower.strokeStyle = tone.petal[1]; flower.lineWidth = .55; flower.stroke();
    flower.beginPath(); for (const s of [-.16,0,.16]) { flower.moveTo(s*w*.4,-l*.34); flower.lineTo(s*w*1.5,-l*between(.66,.8)); }
    flower.lineWidth = .22; flower.stroke();
  };
  const bloom = (x,y,r,turn,tilt) => {
    flower.save(); flower.translate(x,y); flower.rotate(turn); flower.scale(1,tilt);
    for (const i of [0,2,4,1,3]) { flower.save(); flower.rotate(i*TAU/5+between(-.09,.09)); petal(r*between(.93,1.06),r*between(.86,.96)); flower.restore(); }
    // 花丝朝一侧散开，不排成一圈
    for (let i=0; i<11; i++) {
      const a = -Math.PI/2+between(-1.5,1.5), l = r*between(.24,.55);
      flower.beginPath(); flower.moveTo(0,0); flower.quadraticCurveTo(Math.cos(a)*l*.4,Math.sin(a)*l*.7,Math.cos(a)*l,Math.sin(a)*l);
      flower.strokeStyle = tone.petal[1]; flower.lineWidth = .28; flower.stroke();
      flower.fillStyle = tone.stamen; flower.fillRect(Math.cos(a)*l-.55,Math.sin(a)*l-.4,1.1,.85);
    }
    flower.restore();
  };
  const bud = (x,y,r,turn) => {
    flower.save(); flower.translate(x,y); flower.rotate(turn);
    flower.save(); flower.rotate(-.3); petal(r,r*.8); flower.restore(); flower.save(); flower.rotate(.3); petal(r,r*.8); flower.restore(); petal(r*1.08,r*.85);
    flower.beginPath(); flower.moveTo(0,r*.25); flower.quadraticCurveTo(-r*.5,-r*.05,-r*.3,-r*.45); flower.quadraticCurveTo(0,-r*.1,r*.3,-r*.45); flower.quadraticCurveTo(r*.5,-r*.05,0,r*.25);
    flower.fillStyle = tone.bark; flower.fill(); flower.restore();
  };
  const stalk = (x,y) => { const [u,v] = near(x,y); flower.beginPath(); flower.moveTo(u,v); flower.quadraticCurveTo((u+x)/2+2,(v+y)/2+1,x,y); flower.strokeStyle = tone.bark; flower.lineWidth = .8; flower.stroke(); };
  const leaf = (x,y,l,turn,w=.34) => {
    flower.save(); flower.translate(...near(x,y)); flower.rotate(turn);
    const g = flower.createLinearGradient(0,0,0,-l); g.addColorStop(0,tone.bark); g.addColorStop(.3,tone.leaf); g.addColorStop(1,tone.leaf);
    flower.beginPath(); flower.moveTo(0,0); flower.bezierCurveTo(-l*w,-l*.25,-l*w,-l*.7,l*.06,-l); flower.bezierCurveTo(l*w*.9,-l*.62,l*w*.9,-l*.25,0,0);
    flower.fillStyle = g; flower.fill();
    flower.beginPath(); flower.moveTo(0,0); flower.quadraticCurveTo(-l*.05,-l*.5,l*.05,-l*.94);
    for (const t of [.3,.48,.66]) { flower.moveTo(0,-l*t); flower.lineTo(-l*w*.55,-l*(t+.14)); flower.moveTo(0,-l*t); flower.lineTo(l*w*.52,-l*(t+.14)); }
    flower.strokeStyle = tone.base; flower.lineWidth = .35; flower.stroke(); flower.restore();
  };
  branch([[456,494,7],[404,456,6],[338,424,4.8],[300,428,4.2],[262,402,3.6],[214,406,3],[170,384,2.3],[128,392,1.6],[98,368,1]]);
  branch([[300,428,2.6],[276,442,1.9],[246,446,1.3],[222,438,.8]]);
  branch([[262,402,2.3],[252,372,1.8],[262,338,1.3],[250,300,.9]]);
  branch([[170,384,1.8],[150,354,1.4],[116,336,1.1],[94,302,.8],[88,262,.6]]);
  branch([[338,424,2],[330,396,1.4],[312,374,.9]]);
  branch([[128,392,1.1],[110,410,.8],[88,412,.6]]);
  for (const a of [[322,436,20,2.5],[282,400,19,-.9],[236,404,17,2.9],[192,392,18,-.2],[136,374,17,.9],[112,404,15,-2.4],[98,330,16,-1.3],[90,286,14,.8],[312,378,15,.5],[262,444,15,2.2],[346,426,16,.3],[156,392,14,2.6]]) leaf(...a);
  for (const a of [[214,402,20,.3,.9],[254,376,16,-.5,.72],[152,380,18,-.2,.86],[294,420,15,.7,.78],[114,346,14,-.7,.75],[244,442,12.5,.2,.62],[92,306,11,.5,.8],[184,420,12,2.7,.66]]) { stalk(a[0],a[1]); bloom(...a); }
  for (const a of [[97,364,8,-.7],[86,412,7,-1.5],[220,436,7,-1.2],[87,260,7,-.1],[311,372,8,-.4],[326,398,7,.6]]) { stalk(a[0],a[1]); bud(...a); }
  // 落下来的几瓣
  for (const [x,y,r,a] of [[150,436,8,1.9],[118,446,7,-2.2],[186,450,6.5,.8]]) { flower.save(); flower.translate(x,y); flower.rotate(a); flower.scale(1,.7); petal(r,r); flower.restore(); }
  print(flower,{ alpha:(dark ? .7 : .74)*(front ? 1 : .6), dry:.36, blend:dark ? 'source-over' : 'multiply' });

  // 朱丝栏：外粗内细两道边，中间七道栏线，角上接得不那么严
  const rule = layer();
  frame(rule,28,34,344,428,1.9,tone.rule); frame(rule,31.8,37.8,336.4,420.4,.62,tone.rule);
  for (let i=1; i<8; i++) line(rule,32+42*i,38,32+42*i,458,.72,tone.rule,.3);
  rule.fillStyle = tone.rule; rule.font = '8.2px "Gem Serif", serif'; rule.textAlign = 'center';
  [...'宝石花工坊制笺'].forEach((c,i) => rule.fillText(c,16.5,382+i*11.6));
  print(rule,{ alpha:dark ? .72 : .74, dry:.55, blend:dark ? 'source-over' : 'multiply' });

  if (front) {
    sheet(100,94,200,230,tone.bed,{ torn:.5 });
    // 洒金：大小不一的碎箔，边上密中间疏
    for (let i=0; i<420; i++) {
      const x = between(102,298), y = between(96,322), d = Math.hypot((x-200)/98,(y-209)/113);
      if (random() > d*d*.9) continue;
      const r = between(.3,1.05) * (random() > .84 ? 2.2 : 1), a = random()*TAU;
      paper.beginPath(); for (let k=0; k<5; k++) paper.lineTo(x+Math.cos(a+k*1.25)*r*between(.5,1.2),y+Math.sin(a+k*1.25)*r*between(.5,1.2));
      paper.closePath(); paper.globalAlpha = between(.35,.9); paper.fillStyle = tone.gold; paper.fill(); paper.globalAlpha = 1;
    }
    sheet(315,48,50,312,tone.slip,{ torn:.35 });
    const slip = layer(); frame(slip,319,52,42,304,.95,tone.slipInk,.18); frame(slip,321.4,54.4,37.2,299.2,.35,tone.slipInk,.2);
    print(slip,{ alpha:.75, dry:.4 });
  }

  // 朱文小印：线框里是线的字，右两字左三字
  const seal = layer(), cx = front ? 53 : 95, cy = 433;
  seal.translate(cx,cy); seal.rotate(-.02);
  frame(seal,-15,-15,30,30,1.5,tone.seal,.3);
  seal.fillStyle = seal.strokeStyle = tone.seal; seal.textAlign = 'center'; seal.lineWidth = .3; seal.lineJoin = 'round';
  const cut = (c,x,y,w,h) => { seal.save(); seal.translate(x,y); seal.font = '10px "Gem Serif", serif'; seal.scale(w/10,h/10); seal.fillText(c,0,3.7); seal.strokeText(c,0,3.7); seal.restore(); };
  [...'宝石'].forEach((c,i) => cut(c,6.8,-6.6+i*13.2,12.4,13)); [...'花工坊'].forEach((c,i) => cut(c,-6.8,-9+i*9,12.4,9.2));
  print(seal,{ alpha:.9, dry:.38 });
  return { tooth:dark ? .085 : .034, laid:dark ? .012 : .008, press:.35, cloud:dark ? .15 : .035, edge:dark ? .28 : .16, edgeColour:dark ? [90,95,110] : [196,150,96] };
}
module.exports = (page, write) => make(page,write,'I',paint);
