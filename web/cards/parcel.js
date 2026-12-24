import { halves, span, titleLines, wrap, write } from './title.js';

// 包石纸：宝石商装裸石的折纸包。正面摊开，石头躺在衬纸里，品名和克拉数落笔在折盖上；背面合上，记规格和赠言。
const script = '"Atelier Script", cursive';

export const parcel = {
  name:'包石纸', dark:['墨纸','#2d343f'], light:['白纸','#ebe4d5'], center:225, size:232,
  inks:{ dark:['#e6e8ea','#a9b6c4','#d9a08e'], light:['#2b3850','#5f6d7e','#8f4436'] },
  shade:{ dark:[['#02060cb0',15,3,9],['#02060ccc',3.5,.8,2]], light:[['#1f3a5257',15,3,9],['#17304a80',3.5,.8,2]] },
  glow:[30,342], glyphs:'切磨金件',
  paint({ ctx, data, dark, back, ink, sub, accent, labels, text }) {
    const { flower, values:v } = data;
    if (!back) {
      const { lines, px } = titleLines(ctx,data.common,54,236);
      lines.forEach((line,i) => text(line,32,lines.length>1 ? 372+i*32 : 390,px,240,'left',ink,0,script));
      text(data.name,33,441,26,196,'left',ink,3.4);
      text(data.latin,34,467,15,196,'left',sub,.2,'italic');
      if (flower) data.flowerRows.slice(1,3).forEach(([,s],i) => text(s,367,i ? 440 : 400,i ? 15.5 : 17,i ? 130 : 92,'right',ink,.4));
      else {
        text(v[3],367,396,35,104,'right',ink,0,script);
        text(v[2],367,440,16.5,130,'right',ink,.3,'italic');
      }
      text('Nº '+data.no,367,467,14,110,'right',sub,.8);
      return;
    }
    text(data.name,35,56,31,206,'left',ink,3.6);
    text(data.latin,36,91,17.5,230,'left',sub,.2,'italic');
    text('Nº '+data.no,366,51,21,104,'right',ink,.6);
    text(data.date,366,79,14,104,'right',sub,.4);

    const hair = (x1,x2,y) => {
      ctx.beginPath(); ctx.moveTo(x1,y); ctx.lineTo(x2,y); ctx.strokeStyle = dark ? '#a9b6c43d' : '#4d7f9e52'; ctx.lineWidth = .7; ctx.stroke();
    };
    const pair = ([label,value],x,right,y) => {
      hair(x,right,y+13);
      write(ctx,label,x,y+5,13,54,{ fill:sub, tracking:1 });
      if (value) write(ctx,value,right,y+5.5,17,right-x-(label.length>2 ? 48 : 38),{ align:'right', fill:ink, tracking:.3 });
      else {
        data.swatches.forEach((hue,i) => { ctx.fillStyle = hue; const x = right-22*(data.swatches.length-i)+2; ctx.fillRect(x,y-6,20,12); ctx.strokeStyle = dark ? '#e6e8ea70' : '#2b385040'; ctx.lineWidth = .6; ctx.strokeRect(x,y-6,20,12); });
        const left = right-22*data.swatches.length-8;
        write(ctx,data.color[1],left,y+5.5,15,left-x-52,{ align:'right', fill:ink, tracking:.3 });
      }
    };
    // 行商的账：长的独占一行，数目两两并排
    const half = (...at) => at.map(i => [labels[i],v[i]]);
    const [title,petal,heart] = data.flowerRows;
    // 花卡的数目是瓣石的，紧跟在花瓣底下
    const rows = flower ? [[title],[heart],[['金件',data.metal]],[petal],half(4,5),half(6,7),half(8)]
      : [half(0),half(1),half(2,3),half(4,5),half(6,7),[...half(8),...(data.origin ? [['产地',data.origin]] : [])],[[data.color[0],null]]];
    rows.forEach((row,i) => {
      const y = 178+i*27.5, end = i ? 364 : 292;
      if (row.length === 1) pair(row[0],36,end,y);
      else { pair(row[0],36,190,y); pair(row[1],210,364,y); }
    });

    // 两行放得下就用公共的两行分法，再长就按停顿分成三行
    const message = data.lines.every(line => [...line].length <= 17) && [...data.msg].length > 17 ? data.lines : wrap(data.msg,18,3), tall = message.length > 2;
    // 署名缩到比表头的字还小，就折成两行，赠言往上让一点
    const signed = '切磨  '+data.by, folded = data.by && span(ctx,signed,'15.5px "Atelier Roman", "Gem Serif", "Songti SC", serif')*13.5/15.5 > 328;
    message.forEach((line,i) => text(line,200,(folded ? 403 : 410)+(i-(message.length-1)/2)*(tall ? folded ? 22 : 23 : 27),tall ? 18 : 20,328,'center',ink,1));
    if (folded) {
      const [a,b] = halves(data.by);
      text('切磨  '+a,364,452,14.5,328,'right',accent,.8); text(b,364,471,14.5,328,'right',accent,.8);
    } else if (data.by) text(signed,364,462,15.5,328,'right',accent,.8);
  },
};
