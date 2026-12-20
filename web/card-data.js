import { SPECIES, CUTN, PATS, depthAt, nameAt } from './gems.js';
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
  const blob = await stone.toBlob(900);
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

  const enSub = s.key === g.species ? (sp.en ?? titleKey(s.key)) : `${sp.en ?? ''} var. ${titleKey(s.key)}`.trim();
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
  if (pleo) rows.push(pleo);
  if (g.from) rows.push(['产地', g.from]);
  if (treat) rows.push(['处理', treat]);
  return { line, noStr, cnName, cutWord, L, enSub, line1, line2, rows, image: () => stoneImage(stone) };
}

// 只让拍花的卡加载花头与棚。没有独立心石的花按实物记金蕊、连雕或空心。
export async function flowerCard(kind, value, depth) {
  const { KINDS } = await import('./flower.js');
  if (!Object.hasOwn(KINDS, kind)) return null;
  const { petalColor } = await import('./flower-order.js');
  const { flowerShot } = await import('./flower-shot.js');
  const K = KINDS[kind], { petal, label, t } = petalColor(kind, value, depth);
  const enSub = { sakura: 'Cherry Blossom', forgetmenot: 'Forget-me-not', daisy: 'Daisy', violet: 'Violet', rose: 'Rose',
    lily: 'Lily of the Valley', 'lily-pearl': 'Lily of the Valley', narcissus: 'Narcissus', platycodon: 'Balloon Flower',
    mume: 'Plum Blossom', hydrangea: 'Hydrangea', tulip: 'Tulip' }[kind];
  const center = K.stones.center ?? ({ rose: '同料连雕', mume: '金蕊', tulip: '金蕊' }[kind] ?? '无独立心石');
  const cnName = K.cn, line1 = '花瓣 · ' + label, line2 = '花心 · ' + center;
  const line = [cnName, line1, '深浅' + (+t.toFixed(6)), line2].join('，');
  return { kind, petal, t, line, noStr: hashNo(line), cnName, cutWord: '宝石花', enSub, line1, line2,
    rows: [['花瓣', label], ['花心', center]], image: () => flowerShot(kind, petal, 900, t) };
}
