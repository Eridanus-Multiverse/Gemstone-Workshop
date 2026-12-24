import { GEMS, SPECIES, CUTN, PATS, depthAt, nameAt } from './gems.js';
import { carats } from './carat.js';
import { treatCard } from './loose.js';
import { SHAPEN } from './pearl.js';

function hashNo(line) {
  let h = 0x811c9dc5;
  for (let i = 0; i < line.length; i++) {
    h ^= line.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return 'No. ' + String(1 + ((h >>> 0) % 9999)).padStart(4, '0');
}

function titleKey(key) {
  return key.split('-').map(w => w ? w[0].toUpperCase() + w.slice(1) : '').join(' ');
}

function pleoHueName(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  if (s < 0.18 && l > 0.85) return '近无色';
  if (s < 0.25 && l > 0.78) return '米白';
  let h = 0;
  if (d) {
    h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4);
    h *= 60;
  }
  if (h < 18 || h >= 342) return s < 0.45 && l > 0.72 ? '粉红' : '红';
  if (h < 42) return l < 0.72 ? '褐黄' : '橙';
  if (h < 68) return '黄';
  if (h < 95) return '黄绿';
  if (h < 155) return '绿';
  if (h < 252) return l > 0.82 ? '浅蓝' : '蓝';
  if (h < 292) return '紫';
  return l > 0.78 ? '浅粉紫' : '品红';
}

function pleoEntry(g) {
  if (!g.pleo?.length) return null;
  const uniq = [...new Set(g.pleo)];
  if (uniq.length !== 2 && uniq.length !== 3) return null;
  const names = uniq.map(pleoHueName);
  return [uniq.length === 3 ? '三色性' : '二色性', names.join(' · ')];
}


async function stoneImage(stone) {
  const blob = await stone.toBlob(1440);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 光路图和切工线稿照这几样现画。写了 body 的石头不透亮，光进不去；花卡给的是花瓣那颗，没有单独的几何体
const optic = (g, cut, geometry) => ({ n: g.ior && [g.ior].flat().reduce((sum, x, _, all) => sum + x / all.length, 0),
  disp: g.disp, cut, clear: !g.body, geometry });

export function stoneCard(stone) {
  const g = stone.gem, s = stone.parsed, line = stone.line, k = depthAt(g, s.t);
  const sp = SPECIES[g.species] ?? {};
  const cnName = (g.synth ? '合成' : '') + nameAt(g, k);
  const [L, W, ct] = carats(stone.mesh, g, s.mm);
  const [treat] = treatCard(g);
  const sz = W / L > 0.995 ? L.toFixed(2) : `${L.toFixed(2)} × ${W.toFixed(2)}`;
  const span = v => [v].flat().join('–');
  const noStr = hashNo(line);
  const cutWord = CUTN[g.cut] ?? '珍珠';

  const variety = { '紫尖晶': 'Purple Spinel', '粉色蓝宝石': 'Pink Sapphire',
    '绿色绿柱石': 'Green Beryl', '干邑钻': 'Cognac Diamond', '粉碧玺': 'Pink Tourmaline',
    '茶晶': 'Smoky Quartz', '墨晶': 'Morion', '芬达石': 'Fanta Spessartine', '薄荷榴石': 'Mint Garnet',
    '阳绿': 'Green Jadeite', '白玉': 'White Jade', '樱桃欧泊': 'Cherry Opal', '肉红玉髓': 'Carnelian' }[cnName]
    ?? (s.key === 'paraiba' ? 'Paraíba' : titleKey(s.key));
  const family = sp.en ?? '';
  const enSub = !family || variety.toLowerCase().endsWith(family.toLowerCase()) ? variety : family + ' var. ' + variety;
  const common = ['watermelon', 'paraiba'].includes(s.key) ? variety + ' Tourmaline' : variety;
  const line1 = [cutWord, `${sz} 毫米`, `${ct.toFixed(2)} 克拉`, treat].filter(Boolean).join(' · ');
  const line2 = [g.ior != null && `折射率 ${span(g.ior)}`, g.disp != null && `色散 ${g.disp}`, g.sg != null && `比重 ${g.sg}`, g.hard != null && `硬度 ${span(g.hard)}`].filter(Boolean).join(' · ');
  const rows = [];
  rows.push(['品名', sp.cn && sp.cn !== cnName ? `${sp.cn} · ${cnName}` : cnName]);
  const pat = PATS[g.cut]?.[s.pattern];
  const cutText = [cutWord, SHAPEN[s.shape], pat && `亭部${pat}`].filter(Boolean).join(' · ');
  rows.push(['切工', cutText]);
  rows.push(['尺寸', `${sz} 毫米`]);
  rows.push(['重量', `${ct.toFixed(2)} 克拉`]);
  if (g.ior != null) rows.push(['折射率', span(g.ior)]);
  if (g.disp != null) rows.push(['色散', String(g.disp)]);
  if (g.sg != null) rows.push(['比重', String(g.sg)]);
  if (g.hard != null) rows.push(['硬度', span(g.hard)]);
  const pleo = pleoEntry(g);
  const axes = pleo ? [...new Set(g.pleo)] : null;
  if (pleo) rows.push(pleo);
  if (g.from) rows.push(['产地', g.from]);
  if (treat) rows.push(['处理', treat]);
  return { line, noStr, cnName, cutWord, L, enSub, family, variety, common, pleo, axes, line1, line2, rows, image: () => stoneImage(stone),
    optic: optic(g, g.cut, stone.mesh.geometry) };
}

// 只让拍花的卡加载花头与棚。没有独立心石的花按实物记金蕊、连雕或空心。
export async function flowerCard(kind, value, depth) {
  const { KINDS } = await import('./flower.js');
  if (!Object.hasOwn(KINDS, kind)) return null;
  const { petalColor, order } = await import('./flower-order.js');
  const { flowerShot } = await import('./flower-shot.js');
  const K = KINDS[kind], { petal, label, t, key, cut } = petalColor(kind, value, depth);
  const enSub = { sakura: 'Cherry Blossom', forgetmenot: 'Forget-me-not', daisy: 'Daisy', violet: 'Violet', rose: 'Rose',
    lily: 'Lily of the Valley', 'lily-pearl': 'Lily of the Valley', narcissus: 'Narcissus', platycodon: 'Balloon Flower',
    mume: 'Plum Blossom', hydrangea: 'Hydrangea', tulip: 'Tulip' }[kind];
  const center = K.stones.center ?? ({ rose: '同料连雕', mume: '金蕊', tulip: '金蕊' }[kind] ?? '无独立心石');
  const cnName = K.cn, line1 = '花瓣 · ' + label, line2 = '花心 · ' + center;
  // 两行用料之外，金件和瓣石的物性也照实记，卡背要用。金名跟 metal.js 的牌号一致
  const g = GEMS[key], [treat] = treatCard(g), gold = { yellow: '18K黄金' }[order(kind, value, depth).metal];
  const facts = [['金件', gold], ['折射率', g.ior && [g.ior].flat().join('–')], ['色散', g.disp], ['比重', g.sg], ['硬度', g.hard && [g.hard].flat().join('–')], ['处理', treat]]
    .filter(([, value]) => value != null).map(([label, value]) => [label, String(value)]);
  const line = [cnName, line1, '深浅' + (+t.toFixed(6)), line2].join('，');
  return { kind, petal, t, line, noStr: hashNo(line), cnName, cutWord: '宝石花', enSub, line1, line2,
    rows: [['花瓣', label], ['花心', center], ...facts], optic: optic(g, cut), image: () => flowerShot(kind, petal, 1280, t) };
}

const LEAD_PUNCT = /^[，。、；：！？,.!?;:）」』》】\)”’]/;
const TAIL_PUNCT = /[（《「『【\(“‘]$/;

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateISO(s) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) return { iso: s, y, m, d };
  }
  const iso = todayISO();
  const [y, m, d] = iso.split('-').map(Number);
  return { iso, y, m, d };
}

function splitDedication(raw) {
  const s = (raw ?? '').trim().replace(/\r\n?/g, '\n');
  if (!s) return [];
  if (s.includes('\n')) {
    const lines = s.split('\n').map(x => x.trim()).filter(Boolean);
    if (lines.length > 2) return splitDedication(lines.join(' '));
    if (lines.length === 2 && LEAD_PUNCT.test(lines[1])) {
      const m = lines[1].match(/^([，。、；：！？,.!?;:）」』》】\)”’]+)(.*)$/);
      if (m) return [lines[0] + m[1], m[2].trim()].filter(Boolean);
    }
    return lines;
  }
  const chars = [...s];
  if (chars.length <= 7) return [s];
  const mid = chars.length / 2;
  let best = -1, bestScore = Infinity;
  for (let i = 2; i <= chars.length - 2; i++) {
    if (LEAD_PUNCT.test(chars[i]) || TAIL_PUNCT.test(chars[i - 1])) continue;
    let score = Math.abs(i - mid);
    if (/[，。、；：！？,.!?;:]/.test(chars[i - 1])) score -= 2.5;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  if (best < 0) return [s];
  return [chars.slice(0, best).join('').trim(), chars.slice(best).join('').trim()].filter(Boolean);
}

// 只取作品照片上可见的颜色。色样是图像取色，和宝石学多色性分开处理。
export function samplePalette(image) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const c = canvas.getContext('2d');
  c.drawImage(image, 0, 0, 48, 48);
  const pixels = c.getImageData(0, 0, 48, 48).data, tones = [];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i+3] < 220) continue;
    const [r, g, b] = pixels.subarray(i, i + 3);
    tones.push({ y: r * .3 + g * .59 + b * .11, hex: '#' + (0x1000000 + r * 65536 + g * 256 + b).toString(16).slice(1) });
  }
  tones.sort((a,b) => a.y - b.y);
  return [.78, .5, .22].map(t => tones[Math.floor(tones.length*t)]?.hex).filter(Boolean)
    .map(hex => [hex, pleoHueName(hex)]);
}

export function cardFields(card, { by, msg, date, palette, photo, zoom }) {
  const { y, m, d, iso } = date;
  const row = Object.fromEntries(card.rows);
  const roman = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'][m - 1];
  const flower = !!card.kind;
  const name = card.cnName, family = card.family || 'Gemstone Flower';
  const variety = card.variety || card.enSub;
  const title = variety.endsWith(' ' + family) ? variety.slice(0, -family.length - 1) : variety;
  const swatches = card.axes || palette.map(([hex]) => hex);
  const hues = [...new Set(palette.map(([, label]) => label))].join('  /  ');
  const color = card.pleo || ['取色', hues];
  const values = [row.品名, row.切工, row.尺寸?.replace('毫米', 'mm'), row.重量?.replace('克拉', 'ct'),
    row.折射率, row.色散, row.比重, row.硬度, row.处理 || '未记录', by];
  return {
    name, family, title, latin: card.enSub, common: card.common || card.enSub,
    no: card.noStr.replace(/^No\. /, ''), date: `${d} · ${roman} · ${y}`, stamp: iso.replaceAll('-', '.'),
    longDate: `${y} 年 ${m} 月 ${d} 日`, by, msg, lines: splitDedication(msg), photo, zoom, flower,
    values: values.map(x => x || '—'), cut: row.切工, weight: row.重量, dims: row.尺寸,
    flowerRows: flower ? [['花名', name], ...card.rows.slice(0, 2), ['署名', by || '—']] : [], metal: row.金件,
    color, swatches, origin: row.产地, optic: card.optic,
  };
}
