import { drawPlan } from './facets.js';
import { halves, span } from './title.js';
import { section, drawSection } from './ray.js';

// 一小方平行线底子：线的粗细就是明暗，当中留白
function ruled(ctx, x, y, w, h, colour, dark) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = colour; ctx.globalAlpha = dark ? .42 : .5;
  for (let v=y+2; v<y+h-1; v+=1.7) {
    ctx.beginPath();
    const edge = [];
    for (let u=x+1.4; u<=x+w-1.4+.01; u+=(w-2.8)/28) {
      const d = Math.hypot((u-x-w/2)/w,(v-y-h/2)/h)*2, t = Math.min(1,Math.max(0,(d-.72)/.6));
      edge.push([u,.9*t*t*(3-2*t)/2]);
    }
    edge.forEach(([u,k],i) => ctx[i?'lineTo':'moveTo'](u,v-k)); edge.reverse().forEach(([u,k]) => ctx.lineTo(u,v+k));
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = .8; ctx.lineWidth = .8; ctx.strokeRect(x,y,w,h); ctx.restore();
}
// 剖面只勾轮廓，排几道斜线
function outline(ctx, figure, x, y, colour) {
  const ys = figure.outline.map(p=>p[1]), high = Math.max(...ys), low = Math.min(...ys), k = Math.min(48,34/(high-low));
  const at = ([a,b]) => [x+a*k,y+((high+low)/2-b)*k];
  ctx.save(); ctx.strokeStyle = colour; ctx.lineJoin = 'miter';
  ctx.beginPath(); figure.outline.map(at).forEach((p,i) => ctx[i?'lineTo':'moveTo'](...p)); ctx.closePath();
  ctx.save(); ctx.clip(); ctx.beginPath();
  for (let u=-60; u<60; u+=2.6) { ctx.moveTo(x+u+30,y-30); ctx.lineTo(x+u-30,y+30); }
  ctx.globalAlpha = .45; ctx.lineWidth = .45; ctx.stroke(); ctx.restore();
  ctx.lineWidth = 1.2; ctx.beginPath(); figure.outline.map(at).forEach((p,i) => ctx[i?'lineTo':'moveTo'](...p)); ctx.closePath(); ctx.stroke();
  ctx.restore();
}

// 光路图：照十九世纪光学书的图版排。Fig. 1 是石头，Fig. 2 是一束光在它里面走的路，背面是这页图版的说明。
export const treatise = {
  name:'光路图', dark:['墨褐','#30271f'], light:['书页','#eee3cb'], center:123, size:178,
  inks:{ dark:['#eadcc0','#b59f79','#eadcc0'], light:['#33271d','#7d6245','#33271d'] },
  shade:{ dark:[['#080402c0',8,1.6,4.5],['#08040290',1.8,.4,1]], light:[['#3a261470',8,1.6,4.5],['#3a261466',1.8,.4,1]] },
  glow:[47,200], glyphs:'图版说明入射角反临界全色带散张放大倍白光红紫切磨花瓣石工坊绘金件',
  paint({ ctx, data, dark, back, ink, sub, labels, text, palette }) {
    const { flower, values:v, optic } = data;
    const figure = optic && section(optic);
    const degree = a => a.toFixed(1)+'°';
    const rule = (x1,x2,y,w,colour=ink) => { ctx.fillStyle = colour; ctx.fillRect(x1,y-w/2,x2-x1,w); };
    // 小型大写：词首大一号，其余的大写缩小
    const caps = (value,x,y,px,align,colour,tracking=1.6) => {
      ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = colour; ctx.letterSpacing = tracking+'px';
      const parts = value.split(/(?<=\s)|(?=\s)/).flatMap(w => w.trim() ? [[w[0].toUpperCase(),px],[w.slice(1).toUpperCase(),px*.78]] : [[w,px]]).filter(p=>p[0]);
      const face = n => { ctx.font = n+'px "Atelier Roman", "Gem Serif", serif'; };
      const wide = parts.map(([s,n]) => { face(n); return ctx.measureText(s).width; }), all = wide.reduce((a,b)=>a+b,0)-tracking;
      const fit = Math.min(1,330/all);
      ctx.translate(x-(align==='center' ? all/2 : align==='right' ? all : 0)*fit,y+px*.32*fit); ctx.scale(fit,fit);
      let at = 0; parts.forEach(([s,n],i) => { face(n); ctx.fillText(s,at,0); at += wide[i]; });
      ctx.restore();
    };
    if (!back) {
      caps('Optical Mineralogy',28,27,12.5,'left',sub);
      caps('Plate '+data.no,372,27,12.5,'right',sub);
      text('宝石花工坊绘',28,474.5,10.5,120,'left',sub,1.4);
      text(data.date,372,474.5,11.5,120,'right',sub,.6);
      text('Fig. 1.',36,213,14.5,60,'left',ink,.2,'italic');
      text(flower ? data.flowerRows[1][1]+'  ·  '+data.flowerRows[2][1] : v[2]+'  ·  '+v[3],364,213,14,250,'right',ink,.3,'italic');
      if (figure) {
        // 珍珠是整圆、折射率低的石头亭部深，都按高度收住，不压到品名
        const heights = figure.outline.map(p=>p[1]), high = Math.max(...heights)-Math.min(...heights);
        const wide = Math.min(figure.path ? 190 : 138,(figure.path ? 116 : 104)/high);
        drawSection(ctx,figure,{ x:200, y:figure.path?277:284, width:wide, line:ink, faint:sub, beam:ink, dark, text, tint:data.swatches[1] ?? data.swatches[0] });
        // 图例沿着亭部两侧空出来的角排
        const key = figure.path ? [['A','入射'],['B  C','全反射'],['D','色散']] : [['A','入射'],['B','反射']];
        text('Fig. 2.',36,389-key.length*13-3,14.5,60,'left',ink,.2,'italic');
        key.forEach(([sign,word],i) => { const y = 390-(key.length-1-i)*13; text(sign,36,y,12,24,'left',ink,0,'italic'); text(word,63,y,11.5,60,'left',sub,1); });
        const side = [];
        if (optic.n) side.push(['折射率','n = '+optic.n.toFixed(3)]);
        if (figure.path) side.push(['临界角',degree(figure.critical)]);
        if (figure.path && figure.gain > 1) side.push(['色带张角','× '+figure.gain]);
        if (!figure.path) side.push(['入射角','= 反射角']);
        side.forEach(([label,value],i) => {
          const y = 389-(side.length-1-i)*16;
          text(label,276,y,11.5,44,'left',sub,.4); /角/.test(value) ? text(value,364,y,11.5,60,'right',ink,.2) : text(value,364,y,14,60,'right',ink,.1,'italic');
        });
      }
      text(data.name,200,424,32,300,'center',ink,10);
      caps(data.latin,200,449,13.5,'center',sub,2);
      return;
    }
    caps('Explanation of the Plate',34,33,12.5,'left',sub);
    caps('Plate '+data.no,366,33,12.5,'right',sub);
    const plan = !flower && optic?.geometry, shown = plan || figure;
    text(data.name,34,77,34,shown ? 226 : 326,'left',ink,6);
    text(data.latin,35,107,18,shown ? 226 : 326,'left',sub,.2,'italic');
    if (shown) {
      // 跟 Fig. 1 一样的平行线底子，图周围留亮；花没有单独的一颗石头，画瓣石的剖面
      ruled(ctx,296,54.5,70,58,ink,dark);
      if (plan) drawPlan(ctx,optic,331,83.5,24,ink,.7);
      else outline(ctx,figure,331,83.5,ink);
      text('Fig. 3.',331,122,12,40,'center',sub,.2,'italic');
    }
    // 中间一栏照教科书标记号：色散是 B 线到 G 线的折射率差
    const signs = { 4:'n', 5:'B – G', 6:'S. G.', 7:'Mohs' };
    const rows = labels.slice(0,9).map((label,i) => [label,v[i],signs[i]]);
    // 花卡头四行换成用料，底下的数目是瓣石的，紧跟在花瓣后面
    if (flower) rows.splice(0,4,data.flowerRows[0],data.flowerRows[2],['金件',data.metal],data.flowerRows[1]);
    if (figure?.path) rows.splice(5,0,['临界角',degree(figure.critical),'arcsin (1/n)']);
    if (!flower) rows.push([data.color[0],null]);
    if (data.origin) rows.push(['产地',data.origin]);
    // 三线表：头尾两道粗线，品名底下一道细线
    const gap = 230/rows.length, first = 131+gap/2+1, last = first+(rows.length-1)*gap;
    rule(34,366,131,1.6); rule(34,366,first+gap/2+1,.6); rule(34,366,last+gap/2+4,1.6);
    rows.forEach(([label,value,sign],i) => {
      const y = first + i*gap + (i?3:0);
      text(label,36,y,14,80,'left',sub,1.4);
      text(sign,158,y,14.5,100,'left',sub,.2,'italic');
      if (value) text(value,364,y,i?16.5:17,i?230:250,'right',ink,.4);
      else palette(364,y,230,true,dark ? '#ece3c970' : '#3f302240');
    });
    // 夹在页脚的便条：赠言和署名
    ctx.save(); ctx.translate(200,430); ctx.rotate(-.008); ctx.translate(-200,-430);
    const parts = data.lines.length > 1 && [...data.msg].length <= 13 && !data.msg.includes('\n') ? [data.msg] : data.lines;
    const most = Math.max(1,...parts.map(s=>[...s].length)), px = Math.min(18,308/most);
    const signed = '切磨  '+data.by, folded = data.by && span(ctx,signed,'13.5px "Atelier Roman", "Gem Serif", "Songti SC", serif') > 300;
    parts.forEach((part,i) => text(part,200,(folded ? 409.5 : data.by ? 419 : 430)+(i-(parts.length-1)/2)*(folded ? 21 : 24),px,310,'center',ink,Math.min(1.2,308/most-px)));
    if (folded) halves(data.by).forEach((part,i) => text(i ? part : '切磨  '+part,352,444.5+i*17.5,14,300,'right',sub,1));
    else if (data.by) text(signed,352,460,13.5,300,'right',sub,1);
    ctx.restore();
  },
};
