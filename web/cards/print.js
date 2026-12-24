import { drawCaustics } from '../caustics.js';
import { parcel } from './parcel.js';
import { postcard } from './postcard.js';
import { letter } from './letter.js';
import { treatise } from './treatise.js';

// 纸张、固定徽章和装饰来自排版器定稿。所有可变内容均由同一个 400 × 500 画板绘制。
// 堂内缩略图、翻面、放大、导出只改变分辨率，不从屏幕抓图。
export const designs = {
  A: { name: '双线烫金', dark: ['黑金','#101010'], light: ['白金','#f8f4ec'], center: 199.6, size: 182 },
  B: { name: '复古博物', dark: ['墨绿','#15372e'], light: ['羊皮纸','#edd7b7'], center: 165, size: 220 },
  C: { name: '现代画廊', dark: ['深蓝','#0b264c'], light: ['棉白','#f9f9f8'], center: 196, size: 200 },
  E: { name: '法式缎带', dark: ['黑樱桃','#761d2f'], light: ['粉白','#f9d9df'], center: 177, size: 190 },
  F: { name: '格纸手帐', dark: ['暮藤','#454270'], light: ['雾紫','#eae4f6'], center: 220, size: 218 },
  // 往后的款式一款一个文件，墨色、彩光范围和排版都在自己那份里。摘掉一款就删这一行、那份文件和它的底纸，再重拼缩略图。
  // 只有 facets.js 是 H 和 J 合用的，ray.js 只归 J。
  G: parcel,
  H: postcard,
  I: letter,
  J: treatise,
};

const serif = '"Atelier Roman", "Gem Serif", "Songti SC", serif';
const script = '"Edwardian Script ITC", "Atelier Script", cursive';
const sans = 'Arial, "Gem Serif", sans-serif';
const mono = 'Consolas, monospace';
const labels = ['品名', '切工', '尺寸', '重量', '折射率', '色散', '比重', '硬度', '处理', '切磨'];
const english = ['Mineral','Cut','Dimensions','Weight','Refractive index','Dispersion','Specific gravity','Mohs hardness','Treatment','Cutter'];

export function loadPlate(src) {
  const image = new Image();
  image.src = new URL(src, import.meta.url);
  return image.decode().then(() => image);
}

export async function papers(id, tone) {
  const front = loadPlate(`${id}-${tone}-front.webp`);
  const back = id === 'A' || id === 'C' ? front : loadPlate(`${id}-${tone}-back.webp`);
  return Promise.all([front, back]);
}

export function fonts(text) {
  return Promise.allSettled([
    document.fonts.load('16px "Gem Serif"', text + labels.join('') + '宝石花工坊未记录毫克拉取色花名花瓣花心署名年月日三二性产地' +
      Object.values(designs).map(d => d.glyphs ?? '').join('')),
    document.fonts.load('22px "Atelier Roman"'), document.fonts.load('italic 16px "Atelier Roman"'),
    document.fonts.load('48px "Atelier Script"'),
  ]);
}

export function draw(canvas, { id, tone, data, plate, back = false, thumb = false }) {
  const ctx = canvas.getContext('2d'), dark = tone === 'dark';
  const scale = canvas.width / 400;
  ctx.setTransform(scale,0,0,scale,0,0);
  ctx.imageSmoothingQuality = 'high';
  if (thumb) ctx.drawImage(plate, Object.keys(designs).indexOf(id)*160, dark?0:200, 160,200, 0,0,400,500);
  else ctx.drawImage(plate,0,0,400,500);
  const { name, no, date, photo, lines, msg, values: v, flower, color, swatches } = data;
  const [mineral, cut, size, ct, ri, disp, sg, mohs, treatment, by] = v;
  const maker = treatment + '  /  ' + by;
  const inks = {
    A: dark ? ['#f4e0ab','#bfa269','#e8cb8d'] : ['#553c18','#805e2d','#765021'],
    B: dark ? ['#f1dfb7','#e1c392','#f1dfb7'] : ['#291707','#382112','#291707'],
    C: dark ? ['#f4f9fb','#c4daea','#f4f9fb'] : ['#092d50','#385971','#092d50'],
    E: dark ? ['#f3e1d9','#dabeaf','#ffc0c5'] : ['#65444a','#8e515f','#a02d43'],
    F: dark ? ['#fff8fc','#e7dbfb','#ffcfdf'] : ['#493d65','#675679','#975981'],
  };
  const [ink, sub, accent] = designs[id].inks?.[tone] ?? inks[id];
  const foil = ctx.createLinearGradient(55,0,345,0);
  (dark ? ['#bd9052','#ffe9ad','#d3af6b','#fff0b8','#c89f60'] :
    ['#634012','#9d7333','#74531e','#956726','#634012']).forEach((c,i) => foil.addColorStop(i/4,c));

  // 先缩字距，再等比缩小。极长的自定义内容仍完整留在自己的栏宽内。
  function text(value, x, y, px, width, align = 'center', fill = ink, tracking = 0, face = serif) {
    if (!value) return;
    ctx.save();
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    function font(n) {
      ctx.font = (face === 'italic' ? 'italic ' : '') + n + 'px ' + (face === 'italic' ? serif : face);
    }
    font(px);
    ctx.letterSpacing = tracking + 'px';
    let w = ctx.measureText(value).width;
    if (w > width && tracking) {
      ctx.letterSpacing = '0px';
      w = ctx.measureText(value).width;
    }
    if (w > width) {
      px *= Math.max(.73, width/w);
      font(px);
    }
    const m = ctx.measureText(value);
    const middle = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    ctx.fillText(value, x, y + middle, width);
    ctx.restore();
  }
  function quote(x,y,px,width,spacing,tracking,align='center',fill=ink,oneLine=13) {
    const parts = [...msg].length <= oneLine && !msg.includes('\n') ? [msg] : lines;
    parts.forEach((part,i) => text(part,x,y+(i-(parts.length-1)/2)*spacing,px,width,align,fill,tracking));
  }
  function palette(x,y,width,box=false,edge=null) {
    const w = box ? 18 : 14;
    const wordWidth = width - swatches.length*(w+4)-10;
    ctx.save();
    ctx.font = '13px ' + serif;
    let left = x - Math.min(wordWidth, ctx.measureText(color[1]).width+8) - 12 - swatches.length*(w+4);
    for (const hue of swatches) {
      ctx.fillStyle = hue;
      if (box) {
        ctx.fillRect(left,y-5,w,10);
        if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = .6; ctx.strokeRect(left,y-5,w,10); }   // 深色底上的深色色样要一道细边才看得见
      } else {
        ctx.beginPath(); ctx.arc(left+w/2,y,6.6,0,Math.PI*2); ctx.fill();
      }
      left += w+4;
    }
    ctx.restore();
    text(color[1],x,y,13,wordWidth,'right',ink,.4);
  }
  function pair(i,x,y,right,value=v[i]) {
    text(labels[i],x,y,13,45,'left',sub,1.15);
    text(value,right,y,i<2||i===8?14.4:16,right-x-(i===4?48:36),'right',ink,.25);
  }
  function blossoms(start,gap,x=48,end=352) {
    data.flowerRows.forEach(([label,value],i) => {
      text(label,x,start+gap*i,15,60,'left',sub,2);
      text(value,end,start+gap*i,18,end-x-72,'right',ink,1);
    });
  }
  const origin = data.origin && '产地  ' + data.origin;
  const subject = flower ? data.flowerRows[1][1] + '  ·  ' + data.flowerRows[2][1] : null;
  if (!back) {
    const {center, size} = designs[id];
    const edge = size * data.zoom / 100;
    const { lightPose, optics } = data;
    if (optics && dark && !thumb) {
      const [top, bottom] = designs[id].glow ?? { A:[97,294], B:[24,292], C:[66,299], E:[57,265], F:[114,336] }[id];
      ctx.save();
      ctx.scale(1/2.7,1/2.7);
      lightPose.previous = drawCaustics(ctx, {
        x:540, y:center*2.7, size:edge*2.7, left:68, top:top*2.7, width:944, height:(bottom-top)*2.7,
      }, optics, lightPose, !data.moving);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(200,center);
    if (flower) ctx.rotate(lightPose.spin);
    // 款式给了 shade 才有影子：[颜色, 虚多少, 右移, 下移]，照石头自己的轮廓落在纸上
    for (const [colour,blur,dx,dy] of designs[id].shade?.[tone] ?? []) {
      ctx.save(); ctx.shadowColor = colour; ctx.shadowBlur = blur*scale; ctx.shadowOffsetX = dx*scale; ctx.shadowOffsetY = dy*scale;
      ctx.drawImage(photo,-edge/2,-edge/2,edge,edge); ctx.restore();
    }
    ctx.drawImage(photo,-edge/2,-edge/2,edge,edge);
    ctx.restore();
  }
  if (designs[id].paint) designs[id].paint({ ctx, data, dark, back, ink, sub, accent, labels, text, palette });
  else if (id === 'A') {
    text('Nº '+no,43,449,13,96,'left',accent,.85);
    text(date,357,449,13,104,'right',accent,.85);
    if (!back) {
      text(name,200,312,27,312,'center',foil,10);
      text(data.latin,200,353,39,316,'center',foil,.65,script);
      text(subject || cut+'   ·   '+data.weight,200,397,14,307,'center',ink,1.4);
    } else {
      text(flower?'Floral Record':'Gemological Record',200,123,33,300,'center',foil,0,script);
      if (flower) blossoms(177,44);
      else {
        const row = i => origin ? 163 + i*28 : 167 + i*31;
        for (let i=0;i<8;i++) pair(i,i%2?214:43,row(Math.floor(i/2)),i%2?357:186,i===3?data.weight:v[i]);
        text(color[0],43,row(4),13,64,'left',sub,1.1);
        text(color[1],357,row(4),14,236,'right',ink,.6);
        pair(8,43,row(5),186); pair(9,214,row(5),357);
        if (origin) {
          text('产地',43,row(6),13,64,'left',sub,1.1);
          text(data.origin,357,row(6),14,236,'right',ink,.6);
        }
      }
      quote(200,386,18.5,308,31,3,'center',foil,7);
    }
  } else if (id === 'B') {
    if (!back) {
      text(data.common,200,317,30,334,'center',ink,.18,'italic');
      text('Specimen No. '+no,50,361,20,300,'left');
      text(flower?'Flower':'Mineral',50,398,19,77,'left');
      text(name,134,397,20,218,'left',ink,2);
      text(flower?'Petals':'Size',50,434,19,77,'left');
      text(flower?data.flowerRows[1][1]:size+'  ·  '+ct,134,434,20,218,'left',ink,.22,'italic');
    } else {
      text(flower?'FLORAL RECORD':'MINERAL RECORD',243,78,12,196,'center',ink,1.8);
      text('No. '+no,146,102,13,70,'left',ink,1.2);
      text(date,342,102,13,118,'right',ink,1.2);
      if (flower) blossoms(163.2,46.4);
      else v.forEach((value,i)=>{
        const y = 140 + i*23.2;
        text(labels[i],49,y,15,65,'left',ink,2.4);
        text(english[i],120,y,15.5,90,'left',sub,0,'italic');
        text(i===0?name:value,351,y,i<2||i===8?16:17.5,i>=4&&i<8?134:158,'right',ink,.4);
      });
      text(color[0],49,372,15,65,'left',ink,2.4);
      palette(351,372,228,true);
      // 底纸上的菱形分隔线占到 y=399，产地和两行赠言都留在下方。
      text(origin,200,412,13,302,'center',sub,.5);
      quote(200,origin?448:435,22,313,30,1.1);
    }
  } else if (id === 'C') {
    if (!back) {
      text('GEMSTONE ATELIER',65,39,9.4,195,'left',ink,2.05,sans);
      text('Nº '+no,370,40,14,88,'right',ink,1.25);
      text(data.title,200,345,75.4,345,'center',ink,.5);
      text(name,203,397,22,329,'center',ink,6);
      text((data.family===data.title?'GEMSTONE':data.family).toUpperCase(),201,425,10,308,'center',sub,2.4,sans);
      text(flower?'花瓣':ct.toUpperCase(),30,463,10,134,'left',ink,1.25,sans);
      text(flower?data.flowerRows[1][1]:size.toUpperCase(),370,463,10,195,'right',ink,1.25,sans);
    } else {
      text('宝石花工坊',65,39,15,160,'left',ink,2.45);
      text(date,370,40,10,132,'right',ink,1.24,sans);
      text(name,30,105,28,248,'left',ink,2.2);
      text(data.latin,31,136,16.5,244,'left',ink,0,'italic');
      text('Nº '+no,370,119,21.5,90,'right',sub,1);
      if (flower) blossoms(190,48,31,370);
      else {
        [cut,size,ct,null,maker].forEach((s,i) => {
          const y = 176+27*i;
          text(['切工','尺寸','重量',color[0],'处理 / 切磨'][i],31,y,14,103,'left',sub,2.8);
          text(s,370,y,i===4?14:17,i===4?225:248,'right',ink,.55);
        });
        palette(370,257,242,true);
        [ri,disp,sg,mohs].forEach((s,i) => {
          const x = [55,150,246,346][i];
          text(labels[4+i],x,328,13,78,'center',sub,1.6);
          text(s,x,357,22,80);
        });
      }
      text(origin,370,382,12,300,'right',sub,.4);
      quote(200,origin?425:418,22,340,30,2.25);
    }
  } else if (id === 'E') {
    if (!back) {
      text('Nº '+no,32,34,13,72,'left',sub,1);
      text(date,166,34,12,118,'center',sub,1);
      text(data.title,197,298,58,329,'center',accent,0,script);
      text(name,203,353,23,316,'center',ink,5);
      text(subject || cut+'   ·   '+ct,200,377,13.5,316,'center',ink,.6);
      quote(202,410,[...msg].length>17?14:16.5,322,19,1,'center',ink,17);
    } else {
      text('Nº '+no,349,101,14,75,'right',sub,1);
      text(data.latin,90,125,15,origin?130:257,'left',ink,.5,'italic');
      text(origin,350,125,12,120,'right',sub,.4);
      if (flower) blossoms(171,43);
      else {
        [mineral,cut,data.dims,data.weight,ri+'  /  '+disp,sg+'  /  '+mohs,maker,null].forEach((s,i) => {
          const y = 163+27*i;
          text(['品名 · Species','切工 · Cut','尺寸 · Size','重量 · Carat','折射率 / 色散','比重 / 硬度','处理 / 切磨',color[0]+' · Palette'][i],50,y,13,107,'left',sub,.5);
          text(s,350,y,15.5,190,'right',ink,.4);
        });
        palette(350,352,191);
      }
      quote(51,401,18,217,25,1.25,'left',ink,8);
      text(data.longDate,292,472,12,169,'center',dark?'#ffccd2':'#a93247',1.4);
    }
  } else {
    text('No. '+no,369,41,13,96,'right',ink,.3,mono);
    if (!back) {
      ctx.save(); ctx.translate(335,325); ctx.rotate(-.22);
      text(data.stamp,0,0,10.6,62,'center',accent,0,mono);
      ctx.restore();
      text(name,33,404,33,198,'left',ink,4.5);
      text(data.common,34,449,23,198,'left',dark?'#ffdeed':'#735689',.3);
      if (flower) {
        data.flowerRows.slice(1,3).forEach(([k,s],i)=>{
          text(k,242,405+40*i,13,34,'left',sub);
          text(s,368,405+40*i,14,90,'right');
        });
      } else {
        pair(1,242,405,368); pair(3,242,445,368);
      }
    } else {
      if (flower) blossoms(138,39);
      else v.forEach((s,i) => pair(i,i%2?216:47,138+Math.floor(i/2)*39,i%2?353:188,i===0?name:s));
      text(color[0],47,333,13,55,'left',sub,1.2);
      palette(353,333,246);
      text(origin,350,368,12,300,'right',sub,.4);
      if (msg) {
        ctx.fillStyle = dark?'#f2a6c455':'#e589ae55';
        ctx.fillRect(47,lines.length===1?418:433,Math.min(306,[...lines.at(-1)].length*19+6),8);
      }
      quote(48,412,17,304,31,2,'left',ink,7);
    }
  }
}
