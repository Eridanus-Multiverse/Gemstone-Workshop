import { drawPlan } from './facets.js';
import { span, titleLines, wrap, write } from './title.js';

// 明信片：正面是白边画片，底边花体题名；背面分栏，左边写信，石头的规格写在右边地址线上，票面刻着切工线稿。
const script = '"Atelier Script", cursive';
const petals = ['M18.4 16.6C15.2 12.2 11.8 6.8 15.4 3.8C18.2 2 21.8 2 24.6 3.8C28.2 6.8 24.8 12.2 21.6 16.6',
  'M22.74 17.43C25.93 13.02 30.02 8.12 33.99 10.62C36.56 12.73 37.68 16.15 36.83 19.37C35.09 23.72 28.9 22.15 23.73 20.47',
  'M23.29 21.81C28.47 23.49 34.39 25.86 33.24 30.4C32.04 33.5 29.12 35.62 25.8 35.81C21.12 35.5 20.7 29.13 20.7 23.69',
  'M19.3 23.69C19.3 29.13 18.88 35.5 14.2 35.81C10.88 35.62 7.96 33.5 6.76 30.4C5.61 25.86 11.53 23.49 16.71 21.81',
  'M16.27 20.47C11.1 22.15 4.91 23.72 3.17 19.37C2.32 16.15 3.44 12.73 6.01 10.62C9.98 8.12 14.07 13.02 17.26 17.43'];

export const postcard = {
  name:'明信片', dark:['松烟','#28342f'], light:['奶油','#efe3ca'], center:190, size:262,
  inks:{ dark:['#ece3c9','#aeb59c','#dd9a82'], light:['#3f3022','#75634b','#a34634'] },
  shade:{ dark:[['#050b08b8',17,3,11],['#050b08d0',4,.8,2.4]], light:[['#23392c66',17,3,11],['#1f33288c',4,.8,2.4]] },
  glow:[34,384], glyphs:'明信片宝石花工坊切磨',
  paint({ ctx, data, dark, back, ink, sub, accent, labels, text }) {
    const { flower, values:v } = data;
    if (!back) {
      const { lines, px, wide } = titleLines(ctx,data.common,60,[...data.name].length > 5 ? 176 : 214), rest = 326-wide;
      const serif = '"Atelier Roman", "Gem Serif", "Songti SC", serif';
      const size = (value,px) => span(ctx,value,px+'px '+serif), latin = px => size(data.latin,'italic '+px);
      // 花体、中文名、学名并排要都放得下；放不下，花体就独占一行，另两样挪到它底下。画框底边在 y=396
      if (lines.length > 1 || px < 36 || size(data.name,26*.73) > rest || latin(15*.73) > 325-wide) {
        const left = 324-Math.min(214,size(data.name,21)+[...data.name].length*2), low = latin(15*.8) > left;   // 学名还是太长，就三行居中
        const title = Math.min(low ? 35 : 44,60*338/span(ctx,data.common,'60px '+script));
        if (low) {
          text(data.common,200,422,title,342,'center',ink,0,script);
          text(data.name,200,456.5,20,240,'center',ink,2);
          text(data.latin,200,478.5,14,338,'center',sub,.1,'italic');
        } else {
          text(data.common,30,430,title,342,'left',ink,0,script);
          text(data.name,32,473,21,214,'left',ink,2);
          text(data.latin,370,473,15,left,'right',sub,.1,'italic');
        }
        return;
      }
      text(lines[0],30,443,px,218,'left',ink,0,script);
      text(data.name,372.5,433,26,rest,'right',ink,2.6);
      text(data.latin,370,463,15,Math.min(325-wide,Math.max(rest,132)),'right',sub,.1,'italic');
      return;
    }
    // 票面：切工线稿，面值写克拉数
    const print = dark ? '#2b4438' : '#40594a', pale = dark ? '#d8d0b4' : '#eee6cd';
    ctx.save(); ctx.translate(337,71); ctx.rotate(.035);
    if (flower) {
      ctx.save(); ctx.translate(-20,-21); ctx.strokeStyle = print; ctx.lineWidth = .9; ctx.stroke(new Path2D(petals.join(''))); ctx.restore();
    } else drawPlan(ctx,data.optic,0,-1,19,print,.62);
    text(flower ? '宝石花' : v[3],0,31,flower ? 10 : 14.5,54,'center',pale,flower ? 2 : .3);
    ctx.restore();
    // 日戳
    ctx.save(); ctx.translate(260,83); ctx.rotate(-.17); ctx.globalAlpha = .86;
    text(data.date.replaceAll(' · ',' '),0,0,13,55,'center',accent,.2);
    ctx.restore();

    const message = wrap(data.msg,8,7), step = message.length > 5 ? 27 : 31;
    message.forEach((line,i) => text(line,28,172+i*step,18.5,148,'left',ink,.4));
    if (data.by) {
      const name = [...data.by], half = Math.ceil(name.length/2), parts = name.length > 10 ? [name.slice(0,half),name.slice(half)] : [name];
      text('切磨',28,460-parts.length*21,13,60,'left',sub,1.4);
      parts.forEach((part,i) => text(part.join(''),28,461+(i-parts.length+1)*21,18,148,'left',ink,.6));
    }

    // 地址线。头一行写品名，像收信人
    const rule = dark ? '#aeb59c70' : '#75634b80', left = 203, right = 372;
    const two = (a,b) => [[labels[a],v[a]],[labels[b],v[b]]];
    const [title,petal,heart] = data.flowerRows;   // 花卡：花名、花心、金件、花瓣，瓣石的物性跟在花瓣后面，七条线正好写满
    const rows = flower ? [[title],[heart],...(data.metal ? [[['金件',data.metal]]] : []),[petal],two(4,5),two(6,7),[[labels[8],v[8]]]]
      : [[[null,v[0]]],[[labels[1],v[1]]],two(2,3),two(4,5),two(6,7),
      [[labels[8],v[8]],...(data.origin ? [['产地',data.origin]] : [])],[[data.color[0],null]]];
    for (let i=0; i<7; i++) {
      const y = 168+i*39;
      ctx.beginPath(); ctx.moveTo(left,y+14); ctx.lineTo(right,y+14); ctx.strokeStyle = rule; ctx.lineWidth = .8; ctx.stroke();
      const row = rows[i] ?? [], big = !i && !flower, bare = i === 2 && !flower, tight = i === 5 && !flower;   // 尺寸和重量带着单位，不写项目名
      row.forEach(([label,value],j) => {
        const from = j ? left+(bare ? 108 : tight ? 88 : 98) : left, to = row.length > 1 && !j ? left+(bare ? 104 : tight ? 84 : 94) : right;
        const gap = label ? label.length*12+5 : 0;
        if (label && !bare) write(ctx,label,from,y+7,12,40,{ fill:sub });
        const x = bare ? from : from+gap;
        if (value) write(ctx,value,x,y+7,big ? 21 : 16.5,to-x,{ fill:ink, tracking:big ? 1 : .2 });
        else {
          data.swatches.forEach((hue,n) => { ctx.fillStyle = hue; ctx.fillRect(x+n*21,y-4.5,19,12); ctx.strokeStyle = dark ? '#ece3c970' : '#3f302240'; ctx.lineWidth = .6; ctx.strokeRect(x+n*21,y-4.5,19,12); });
          const at = x+data.swatches.length*21+5; write(ctx,data.color[1],at,y+7,14.5,right-at,{ fill:ink, tracking:.2 });
        }
      });
    }
    text('Nº '+data.no,right,461,17,110,'right',sub,.8);
  },
};
