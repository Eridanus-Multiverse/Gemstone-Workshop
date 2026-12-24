import { halves } from './title.js';

// 花笺：八行朱丝栏，右起竖排。标点靠右上，数目和西文整段顺着栏横过来。
const TOP = 52, FOOT = 448;
const column = k => 368 - 42*(k+.5);
const digits = '〇一二三四五六七八九';
const han = n => n < 11 ? (n === 10 ? '十' : digits[n]) : (n >= 20 ? digits[Math.floor(n/10)] : '') + '十' + (n%10 ? digits[n%10] : '');
const each = s => [...String(s)].map(c => digits[c] ?? c).join('');
// 数目也照信上的写法落成汉字：1.762–1.770 写作一·七六二至一·七七〇
const numerals = s => s.replace(/(\d)\.(?=\d)/g,'$1·').replace(/(\d)\s*[–-]\s*(?=\d)/g,'$1至').replace(/(\d)\s+(?=[毫克])/g,'$1').replace(/\d/g,c=>digits[c]);
const cjk = '"Gem Serif", "Songti SC", serif', roman = '"Atelier Roman", "Gem Serif", serif';

const tokens = s => s.match(/[\u0020-\u007e\u00b0\u00ba\u00c0-\u024f\u2013]+|./gu)?.flatMap(t => {
  const word = t.trim();
  return word ? [word] : t.length ? [' '] : [];
}) ?? [];
const latin = t => /^[\u0021-\u007e\u00b0\u00ba\u00c0-\u024f\u2013]/.test(t);

function advance(ctx, t, px, tracking) {
  if (t === ' ') return px*.45;
  if (latin(t)) { ctx.font = px*1.08+'px '+roman; return ctx.measureText(t).width + px*.24 + tracking; }
  if (t === '·') return px*.6;
  return px + tracking;
}

function vertical(ctx, value, x, y, px, colour, { height = FOOT-TOP, end = false, tracking = 0 } = {}) {
  if (!value) return y;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = colour;
  ctx.letterSpacing = '0px'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const parts = tokens(value), length = () => parts.reduce((sum,t) => sum + advance(ctx,t,px,tracking),0);
  if (length() > height) tracking = 0;
  if (length() > height) px *= height/length();
  if (end) y -= length();
  for (const t of parts) {
    const step = advance(ctx,t,px,tracking);
    const ink = () => { const m = ctx.measureText(t); return [(m.actualBoundingBoxRight-m.actualBoundingBoxLeft)/2,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2]; };
    if (latin(t)) {
      ctx.save(); ctx.translate(x,y+step/2); ctx.rotate(Math.PI/2);
      ctx.fillText(t,0,ctx.measureText('0').actualBoundingBoxAscent/2); ctx.restore();
    } else if (t === '〇') {
      ctx.beginPath(); ctx.ellipse(x,y+px/2,px*.35,px*.37,0,0,Math.PI*2); ctx.lineWidth = px*.055; ctx.stroke();
    } else if (t !== ' ') {
      ctx.font = px+'px '+cjk;
      if (/[，。、]/.test(t)) { const [a,b] = ink(); ctx.fillText(t,x+px*.36-a,y+px*.2+b); }
      else if (/[；：！？·]/.test(t)) { const [a,b] = ink(); ctx.fillText(t,x-a,y+(t==='·'?px*.3:px*.42)+b); }
      else if (/[（）「」『』《》〈〉【】…—～]/.test(t)) { ctx.save(); ctx.translate(x,y+px/2); ctx.rotate(Math.PI/2); ctx.fillText(t,0,px*.36); ctx.restore(); }
      else ctx.fillText(t,x,y+px*.88);
    }
    y += step;
  }
  ctx.restore();
  return y;
}

export const letter = {
  name:'花笺', dark:['磁青','#1d2b43'], light:['宣纸','#efe3ca'], center:209, size:200,
  inks:{ dark:['#eadfc6','#c2a875','#d2b777'], light:['#2e2420','#96452f','#a8402f'] },
  shade:{ dark:[['#02060ec0',9,1.5,5],['#02060ea0',2,.4,1.2]], light:[['#5a3c2066',9,1.5,5],['#4a301a66',2,.4,1.2]] },
  glow:[44,456], glyphs:'第号零一二三四五六七八九十年月日切磨毫米克拉至重金件开',
  paint({ ctx, data, dark, back, ink, sub, labels }) {
    const { flower, values:v } = data;
    const write = (value,k,y,px,colour,options) => vertical(ctx,value,column(k),y,px,colour,options);
    const [year,month,day] = data.stamp.split('.');
    const date = each(+year)+'年'+han(+month)+'月'+han(+day)+'日', number = '第'+each(data.no)+'号';
    write(date,7,back ? FOOT : 408,14,sub,{ end:true, tracking:1.6 });
    if (!back) {
      // 题签：品名大字，底下两行小注。深色版的签条也是旧纸，字照旧用墨
      const [big,small] = dark ? ['#33271b','#6a5034'] : [ink,'#7d5038'];
      const notes = flower ? data.flowerRows.slice(1,3).map(r=>r[1]) : [data.cut,'重'+numerals(data.weight)];
      vertical(ctx,data.name,340,64,34,big,{ height:184, tracking:5 });
      notes.forEach((value,i) => vertical(ctx,value,i ? 331.5 : 348.5,347,13,small,{ end:true, height:88, tracking:.8 }));
      write(number,7,TOP,14,sub,{ tracking:1.6 });
      return;
    }
    write(data.name,0,TOP+2,30,ink,{ height:250, tracking:6 });
    write(number,0,FOOT,14,sub,{ end:true, height:110, tracking:1.6 });
    // 双行夹注：项目名齐头，数目也齐头
    const note = (label,value,x,y) => {
      vertical(ctx,label,x,y,12.4,sub,{ tracking:label.length > 2 ? 0 : 12.4 });
      vertical(ctx,numerals(value.replace(/\s*\/\s*/g,'、')),x,y+47,14.8,ink,{ height:143, tracking:.6 });
    };
    if (flower) {
      // 花卡字少，用料一栏一行写大些，上下两截；瓣石的物性还照双行夹注
      const [,petal,heart] = data.flowerRows, gold = data.metal.replace(/^(\d+)K/,(_,n) => han(+n)+'开');
      [heart,['金件',gold],petal,['处理',v[8]]].forEach(([label,value],i) => {
        const k = 1+Math.floor(i/2), y = i%2 ? 256 : TOP+2;
        write(value,k,write(label,k,y,14,sub,{ tracking:2 })+12,19,ink,{ height:146, tracking:3 });
      });
      [4,5,6,7].forEach((n,i) => note(labels[n],v[n],column(3)+(i%2 ? -9.4 : 9.4),i > 1 ? 256 : TOP+2));
    } else {
      // 配方照双行夹注写，一栏两行、上下两截。每截的项目名齐头，数目也齐头，先右后左
      const rows = [...labels.slice(0,9).map((label,i) => [label,i===2?data.dims:i===3?data.weight:v[i]]),data.color];
      if (data.origin) rows.push(['产地',data.origin]);
      rows.forEach(([label,value],i) => {
        note(label,value,column(1+Math.floor(i/4)) + (i%2 ? -9.4 : 9.4),i%4 > 1 ? 256 : TOP+2);
      });
    }
    const whole = [...data.msg].length <= 13 && !data.msg.includes('\n') ? [data.msg] : data.lines;
    // 两行字号一样大，照长的那行算
    const tall = FOOT-TOP-4, most = Math.max(1,...whole.map(s=>[...s].length)), px = Math.min(21,tall/most);
    whole.forEach((line,i) => write(line,4+i,TOP+2,px,ink,{ height:tall, tracking:Math.min(2.4,tall/most-px) }));
    if (data.by) {
      write('切磨',6,408,13,sub,{ end:true, tracking:2 });
      const long = tokens(data.by).reduce((sum,t) => sum + advance(ctx,t,19,0),0);
      // 一列要缩到十五以下，就折成两列，齐头，先右后左
      if (long*15/19 > 312) halves(data.by).forEach((part,i) => vertical(ctx,part,column(6)+(i ? -10 : 10),132,16.8,ink,{ height:236, tracking:1.8 }));
      else write(data.by,6,368,19,ink,{ end:true, height:312, tracking:2.4 });
    }
  },
};
