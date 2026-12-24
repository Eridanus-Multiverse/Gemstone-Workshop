// 认石头：一段字里认出宝石册里的哪一颗、多深、切成什么；这颗石头放在花的哪个位置上该切成什么。
// 裸石配方（loose.js）、花册、宝石册都要用，单独放一个文件，谁要谁拿。
import { SPECIES, GEMS, depthAt } from './gems.js';

export const CUTW = { 玫瑰切: 'rose', 老矿工: 'oldmine', 圆蛋面: 'round-cabochon', 明亮式: 'brilliant', 蛋面: 'cabochon', 刻面: 'petal', 祖母绿切: 'emerald' };   // 「圆蛋面」要排在「蛋面」前头；祖母绿是石头的名字，切工写「祖母绿切」

// 一颗石头能切成哪些（宝石册底下那排小裸石；配方 loose.js 的 parse 也照这一份认）：
// 刻面的都能切成这些（照模型建的见 gems.js 的 MODELED），也都能切蛋面、糖塔（有丝的丝拉满就出猫眼、星光）；游彩、晕彩只在蛋面和糖塔上
// 钻石不切蛋面，多老矿工和照钻石角度建的四颗（OLD）：亭部角度是按钻石的折射率排的，别的石头切出来漏光
// 葡萄牙切不在里头：亭部五层压哪一档都有两层对成直角槽（见 parts/1215-portuguese）
export const GEOMETRIC = ['shield', 'kite', 'hexagon', 'octagon', 'lozenge', 'trapezoid', 'bullet'];
export const HISTORIC = ['table_cut', 'french', 'single', 'swiss'];
export const VARIANTS = ['zircon_cut', 'ceylon', 'barion', 'scissors'];
export const BEADS = ['faceted_bead', 'rondelle'];
export const FACETED = ['brilliant', 'oval', 'cushion', 'pear', 'marquise', 'trillion', 'princess', 'emerald', 'asscher', 'baguette', 'rose', 'sakura',
  'sakura-shape', 'plum', 'vinca', 'clover', 'star', 'heart', 'heart-step',
  'radiant', 'frosted_cherry', 'hex_blossom', 'snowflake', 'double_rose', 'checkerboard', 'opposed_bars', 'point_rays', 'crescent', 'fan', 'briolette', ...GEOMETRIC, ...HISTORIC, ...VARIANTS, ...BEADS];
const OLD = ['oldmine', 'old_european', 'mazarin', 'peruzzi', 'highpoint'];
const CLASSIC_CABS = ['cabochon', 'round-cabochon', 'sugarloaf'];   // 糖塔：圆角方底、四面鼓起收成尖顶的蛋面
export const DOMES = ['cabochon', 'round-cabochon'];   // 幽灵水晶不切糖塔：四个斜面把影子来回反成一片乱影，读不出山。发晶也不切：四个斜面把针反成一团乱线
export const CABS = [...CLASSIC_CABS, 'pear-cabochon', 'marquise-cabochon', 'cushion-cabochon', 'double-cabochon'];
// 磨顶的亭部要能切刻面。游彩、晕彩等仍保留原来的光学轮廓。
// 幽灵水晶只切蛋面：刻面里到处是倒影，影子被搅成一层层纱，读不出小山
// 镀膜的（神秘托帕石）只切刻面：膜镀在亭部那几面上，蛋面没有亭部
// 不透明、半透明的（写 body 的）现实里多半只磨蛋面、糖塔、雕件（装饰艺术时期的黑玛瑙、珊瑚、绿松石糖塔很常见）；也切刻面的（红玉髓、煤精的老首饰）写 facet: true
export function cutsFor(g) {
  if (g.cut === 'pearl') return [];
  if (g.phen === 'opal') return DOMES;
  if (g.phen) return CLASSIC_CABS;
  if (g.phantom || g.flora) return DOMES;
  if (g.coat) return FACETED;
  if (g.body) return g.facet ? [...FACETED, ...CABS] : CABS;
  const extra = g.species === 'diamond' ? OLD : g.rutile ? DOMES : [...CABS, 'buff-cabochon'];
  return [...FACETED, ...extra, ...(g.bumps ? ['botryoidal-cabochon'] : [])];
}   // bumps：葡萄状的壳（天蓝异极矿），多一种葡萄状
// 切工面板上的说明字：按 cutsFor 同样顺序判，只写石头本身的道理，不写画法暂未实现的原因
export const whyNot = g => g.cut === 'pearl' ? '珍珠是贝里长出来的，不切不磨。'
  : g.phen ? '这层光要圆顶才托得住，切成刻面就碎了。'
  : g.phantom ? '刻面的倒影会把里面那座小山搅花。'
  : g.coat ? '那层彩是镀在底下那几个刻面上的，蛋面没有这些面可镀。'
  : g.body && !g.facet ? (g.silk ? '那道亮光要圆顶才聚成一条。' : '这种料不透亮，刻面闪不起来，向来磨圆顶。')
  : g.species === 'diamond' ? '钻石切来就是为了闪，磨成圆顶火彩就没了。' : '';

// 宝石册底下那根深浅（0–1）↔ k，depthAt 倒过来
export function tAt(g, k) {
  const k0 = g.k ?? 1, [a, b] = g.depth ?? [k0, k0];
  if (k === k0) return 0.5;
  const t = k <= k0 ? (k0 <= a ? 0 : 0.5 * (a <= 0 ? (k - a) / (k0 - a) : Math.log(k / a) / Math.log(k0 / a)))
    : (b <= k0 ? 1 : 0.5 + 0.5 * Math.log(k / k0) / Math.log(b / k0));
  return Math.min(1, Math.max(0, t));
}

// 精确等于某个 todo 颜色的名字、别名或英文键（findStone 和 loose.js 的 parse 共用，不落到种名也不跟后词连起来）
export const isTodo = text => Object.entries(GEMS).some(([k, g]) => g.todo && (text === g.cn || (g.names ?? []).some(([, n]) => n && n === text) || (g.aka ?? []).includes(text) || text.toLowerCase() === k));

// 「合成翡翠」「合成祖母绿」「合成水晶」这样写：册子里有名字以它收尾的那一颗（合成翡翠、水热法合成祖母绿、水热法合成水晶的头一色）就是它，
// 不摘掉「合成」落到天然的那颗。册子里没有的（合成红宝石）回空，照旧走 loose.js 里摘「合成」那条路
export const labKey = text => !text.startsWith('合成') ? undefined
  : Object.keys(GEMS).find(k => !GEMS[k].todo && [GEMS[k].cn, ...(GEMS[k].aka ?? [])].some(n => n.endsWith(text)))
    ?? Object.values(SPECIES).filter(sp => sp.cn.endsWith(text)).map(sp => Object.keys(sp.colors).find(k => !GEMS[k].todo)).find(Boolean);

// 颜色后面的「色」字写不写都认：粉色钻石就是粉钻，紫色水晶就是紫水晶，黄蓝宝就是黄色蓝宝石。比名字的时候，写的字和册子里的名字两边都先把这个字摘掉
const HUE = /([红橙黄绿青蓝紫粉白黑灰棕褐金银茶])色/g, hue = s => s.replace(HUE, '$1');

// 一段字里认一颗石头：名字最长的算（「黄色蓝宝石」先于「蓝宝石」）；只写了种名（钻石、珍珠）取那一种的第一个颜色。
// 名字跨深浅换（粉色蓝宝石 ↔ 红宝石）、品级（矢车菊蓝、H 色）各管一段深浅，两段交起来取正中。
export function findStone(text) {
  let best = null;
  // 一样长的：原样写在字里的先于摘了「色」才对上的（「蓝色水晶」里的「水晶」先于「蓝水」）；都是原样写着的，写在后头的先
  // （产地、颜色写在前，石头的名字收尾：「广东绿玉髓」里的「绿玉髓」先于广绿玉的别名「广东绿」）；同名的几颗（几个产地的亚历山大变石），字里写了产地的那颗先
  const take = (key, n, band) => { const f = !!GEMS[key].from && text.includes(GEMS[key].from), raw = text.includes(n), len = hue(n).length, at = raw ? text.lastIndexOf(n) : 0, end = raw ? at + n.length : 0;
    if (!best || len > best.len || len === best.len && (raw && !best.raw || raw === best.raw && (end > best.end || end === best.end && f && !best.f))) best = { key, len, band, f, raw, at, end }; };
  // 先看精确等于能用颜色的名字、别名或英文键；若没命中但精确等于 todo 颜色的，直接不认，不落到种名兜底
  // 「色」字：整句比的时候两边都摘；找字里含着的名字时先照原样找，传了 ok（原样找到的是哪些种）再摘了找一遍，只认这些种里的
  const scan = (exact, t = text, ok) => {
    const h = hue(t);
    for (const [key, g] of Object.entries(GEMS)) {
      if (g.todo) continue;
      const names = g.names ?? [], hit = n => exact ? h === hue(n) : ok ? ok.has(g.species) && h.includes(hue(n)) : t.includes(n);
      names.forEach(([at, n], i) => { if (n && hit(n)) take(key, n, [at, names[i + 1]?.[0] ?? Infinity]); });
      if (hit(g.cn) && !names.some(([, n]) => n === g.cn)) take(key, g.cn, null);
      if (t.toLowerCase() === key) take(key, key, null);
      (g.aka ?? []).forEach(n => { if (hit(n)) take(key, n, null); });   // 别名：朱砂就是辰砂，金红石发晶不说顺散就是散发晶
    }
  };
  // 种名：认到这个种头一颗能用的颜色上
  const kind = (exact, t = text) => {
    for (const s of Object.values(SPECIES)) {
      const key = Object.keys(s.colors).find(k => !GEMS[k].todo);
      if (key && (exact ? t === s.cn : t.includes(s.cn))) take(key, s.cn, null);
    }
  };
  scan(true);
  if (!best && isTodo(text)) return null;
  if (!best) { const k = labKey(text); if (k) take(k, text, null); }
  if (!best) kind(true);   // 整句正好是种名的先认种，免得被里头含着的短别名接走（「赛黄晶」里的「黄晶」）
  if (!best) {
    // 字里含着的名字。先照原样找，颜色一层、种名一层各挑最长的；再把「色」摘了找一遍颜色，只认原样找到的那几个种里的
    // （粉色钻石：字里有「钻石」，「粉钻」才算数；「蓝色水滴形」里的「蓝水」、「青色玉髓」里的「青玉」都不算）。
    // 颜色和种名是同一种的认颜色；不是同一种的谁长认谁（「蓝水铝石」认水铝石，不被翡翠的别名「蓝水」接走；「赛黄晶戒面」认赛黄晶，不被「黄晶」接走），一样长的认写在后头的（「红宝石色尖晶石」认尖晶石，「青玉髓」认玉髓），还分不出照旧认颜色；
    // 两个名字咬着同一个字、种名收在后头的，短也认种（「印度玉髓」认玉髓，不被东陵石的别名「印度玉」接走）
    scan(false); const c0 = best; best = null; kind(false); const s = best;
    best = c0; const ok = new Set([c0, s].filter(Boolean).map(b => GEMS[b.key].species));
    if (ok.size) scan(false, text, ok);
    const c = best;
    const bite = c && s && c.raw && s.raw && s.at < c.end && s.end > c.end;
    best = !c || !s || GEMS[c.key].species === GEMS[s.key].species || !bite && (c.len > s.len || c.len === s.len && c.end >= s.end) ? c ?? s : s;
  }
  // 顺口少说一个「石」字的（红宝、坦桑、托帕、月光、虎眼）：补上正好是谁的名字、别名或种名才认。
  // 这样认出来的带 short：前一个词是产地时（巴西 亚历山大变石，「巴西」补上石是巴西石），拼词的地方看见它照旧先试着跟后一个词连
  const short = !best && text.length > 1 && !text.endsWith('石');
  if (short) { scan(true, text + '石'); if (!best) kind(true, text + '石'); }
  if (!best) return null;
  const g = GEMS[best.key], k0 = g.k ?? 1, [a, b] = g.depth ?? [k0, k0], dm = text.match(/深浅\s*([01](?:\.\d+)?)/);
  let k = k0;
  if (dm) k = depthAt(g, Math.min(1, Math.max(0, +dm[1])));
  else {
    let lo = a, hi = b, banded = false;
    const clip = band => { if (!band) return; const l = Math.max(lo, band[0]), h = Math.min(hi, band[1]); if (l <= h) { lo = l; hi = h; banded = true; } };
    clip(best.band);
    const gr = g.grades ?? [], flat = text.replace(/\s/g, '');
    let gb = null, gn = '';
    gr.forEach(([at, n], i) => { const m = n.replace(/\s/g, ''); if (m && flat.includes(m) && m.length > gn.length) { gn = m; gb = [at, gr[i + 1]?.[0] ?? Infinity]; } });
    clip(gb);
    // 这段里有常见的好样子就取它，没有才取正中
    if (banded) k = k0 >= lo && k0 <= hi ? k0 : lo > 0 ? Math.sqrt(lo * hi) : (lo + hi) / 2;
  }
  return { key: best.key, k, cut: Object.entries(CUTW).find(([w]) => text.includes(w))?.[1] ?? null, ...(short && { short }) };
}

// 这颗石头在花上切成什么：珍珠是珠；游彩、晕彩只在蛋面上；钻石不切蛋面。
// 花瓣：切成花瓣的刻面石（petal），平时切蛋面的石头切椭圆蛋面瓣（cabochon）；宝石册里挑的别的刻面切工都当刻面瓣。
// 花心：老矿工只给钻石；钻石花心默认老矿工（那个年代的花心就是它）
export function cutFor(role, key, cut) {
  const g = GEMS[key], cab = /cabochon|sugarloaf/.test(g.cut);
  if (g.cut === 'pearl') return 'pearl';
  if (role === 'petal') return g.phen || (g.species !== 'diamond' && (cut ? /cabochon|sugarloaf/.test(cut) : cab)) ? 'cabochon' : 'petal';
  if (g.phen) return 'round-cabochon';
  if (cut === 'petal') cut = null;
  if (cut === 'cabochon') cut = 'round-cabochon';
  if (cut === 'oldmine' && g.species !== 'diamond') cut = null;
  if (cut === 'round-cabochon' && g.species === 'diamond') cut = null;
  return cut ?? (cab ? 'round-cabochon' : role === 'center' && g.species === 'diamond' ? 'oldmine' : 'brilliant');
}
