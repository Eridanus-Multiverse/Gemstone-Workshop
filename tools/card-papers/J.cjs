// 光路图的底纸：旧光学书里的一页图版。正面有铜版的压痕、双线版框和 Fig. 1 的平行线底子，背面是图版说明，夹一张便条。
const { make } = require('./press-ij.cjs');

function paint({ S, dark, random, between, noise, layer, paper, height, print, line, frame, sheet, fibres }, side) {
  const front = side === 'front';
  const tone = dark ? { base:'#30271f', ink:'#d9c7a3', fibre:'#d9c39a14', fox:'150,112,66', slip:'#43372b', gutter:'8,5,3' }
    : { base:'#eee3cb', ink:'#3a2c20', fibre:'#7a5c341c', fox:'150,96,44', slip:'#f4ead3', gutter:'92,62,32' };
  paper.fillStyle = tone.base; paper.fillRect(0,0,400,500);
  fibres(110,tone.fibre,8);
  // 旧书的斑：多数小而淡，几处聚在一起
  for (let i=0; i<(dark ? 60 : 85); i++) {
    const near = i%3 === 0, x = near ? 360+between(-46,34) : random()*400, y = near ? 456+between(-60,40) : random()*500, r = between(.5,2.2)*(random() > .9 ? 2.4 : 1);
    const g = paper.createRadialGradient(x,y,0,x,y,r), a = between(.05,.24)*(dark ? 1.1 : 1);
    g.addColorStop(0,`rgba(${tone.fox},${a})`); g.addColorStop(.55,`rgba(${tone.fox},${a*.6})`); g.addColorStop(1,`rgba(${tone.fox},0)`);
    paper.fillStyle = g; paper.fillRect(x-r,y-r,r*2,r*2);
  }
  // 靠装订的那一侧往里弯下去
  const g = front ? paper.createLinearGradient(0,0,30,0) : paper.createLinearGradient(400,0,370,0);
  [.34,.16,.06,0].forEach((a,i) => g.addColorStop(i/3,`rgba(${tone.gutter},${a*(dark ? 1.5 : .8)})`));
  paper.fillStyle = g; paper.fillRect(0,0,400,500);

  const ink = layer();
  if (front) {
    // 铜版压进纸里的痕
    height.save(); height.filter = `blur(${.7*S}px)`; height.fillStyle = '#4c4c4c'; height.fillRect(13,12,374,476); height.restore();
    paper.strokeStyle = `rgba(${tone.gutter},${dark ? .3 : .1})`; paper.lineWidth = .8; paper.strokeRect(13.4,12.4,373.2,475.2);
    frame(ink,26,38,348,424,2,tone.ink,.08); frame(ink,29.6,41.6,340.8,416.8,.55,tone.ink,.1);
    // 平行线底子：线的粗细就是明暗，石头周围留出一圈亮
    const wob = noise(90);
    for (let y=47.4; y<200; y+=1.5) {
      const top = [], low = [];
      for (let x=35; x<=365; x+=2.5) {
        const d = Math.hypot((x-200)/172,(y-121)/92), t = Math.min(1,Math.max(0,(d-.34)/.8));
        const shade = dark ? .74-.62*Math.min(1,t*1.15) : .16+.62*t*t*(3-2*t);
        const w = Math.max(.1,(shade+.05*wob(x*S,y*S)))*(dark ? .82 : .86);
        top.push([x,y-w/2]); low.unshift([x,y+w/2]);
      }
      ink.beginPath(); [...top,...low].forEach((p,i) => ink[i?'lineTo':'moveTo'](...p)); ink.closePath();
      ink.globalAlpha = dark ? .5 : .55; ink.fillStyle = tone.ink; ink.fill(); ink.globalAlpha = 1;
    }
    frame(ink,34,46,332,154.6,.8,tone.ink,.1);
    line(ink,30,402,370,402,.6,tone.ink,.1);
  } else {
    // 说明页：页眉下面一粗一细，便条夹在页脚
    line(ink,34,45,366,45,1.7,tone.ink,.08); line(ink,34,48.6,366,48.6,.5,tone.ink,.1);
  }
  print(ink,{ alpha:dark ? .82 : .86, dry:.3 });
  if (!front) sheet(32,386,336,88,tone.slip,{ turn:-.008, torn:.3 });
  return { tooth:dark ? .085 : .034, press:.9, cloud:dark ? .16 : .04, edge:dark ? .4 : .34, edgeColour:dark ? [90,72,56] : [186,134,78] };
}
module.exports = (page, write) => make(page,write,'J',paint);
