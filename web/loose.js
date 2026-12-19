import { newSeed } from './opal.js';
export { newSeed };
// 一颗裸石 ↔ 一行配方。宝石册里挑好的一颗写成一行人看得懂的字，读回来是同一颗；裸石页（stone.html?r=）照它摆出这颗。
// 写法：中文，逗号或空格隔开，次序随意。例：坦桑石，长春花形，6.26 毫米，最深，无烧（坦桑石 长春花形 6.26 毫米 最深 无烧 一样）
// · 名字：宝石册里的名字，带品级（矢车菊蓝蓝宝石）；几颗同名的前面写产地（巴西亚历山大变石）。名字和品级定下深浅的一段，不写深浅取正中
// · 切工：宝石册的名字；祖母绿是石头的名字，切工写「祖母绿切」。亭部图案：亭部星
// · 大小：长的那边多少毫米（水滴珠是尖到底那么长）。深浅：宝石册底下那根（0 最浅、1 最深），正中不写，两头写「最浅」「最深」，别处写「深浅0.42」
// · 处理：这颗能挑的那几样（有烧、无烧），默认的不写。镀过膜的是单独一颗（神秘托帕石）：写种名或无色那颗再写「镀膜」（托帕石，镀膜）也认成它，写出来是名字。体、丝、裂隙：宝石册那几根线拉到哪（0–1），调过才写：体0.6、丝0.8、裂隙0.4（裂隙只在透明的刻面石上）。月光石带游彩、晕彩的还有游彩：片反光是库里那么强的几倍（0–3），游彩1.5；拉长石、光谱石的叫晕彩，晕彩1.5
// · 珍珠的形状（pearl.js）：近圆、椭圆、扁圆、水滴、半巴洛克、巴洛克，正圆不写。巴洛克再写样子（随形、带圈……，只写样子也认成巴洛克），半巴洛克和巴洛克写种子（种子12，不写是 pearl.js 的默认那颗：凯西 2、舒芙蕾 7，别的 1）。
//   「椭圆」也是切工的名字：石头是珍珠就是形状，别的石头还是切工
// 认不出的词不吞，列进 skipped。分色石头的纹样、分界、纹理还不进配方。
import { Vector3 } from 'three';
import { GEMS, SPECIES, CUTN, PATS, MODELED, depthAt, nameAt, gradeAt, gemMesh } from './gems.js';
import { CUTW, findStone, isTodo, cutsFor, tAt } from './stone.js';
import { oilTreat } from './fissure.js';
import { SHAPEN, TPLN, shapesFor, tplsFor, seeded } from './pearl.js';
const SHAPE_OF = Object.fromEntries(Object.entries(SHAPEN).map(([k, n]) => [n, k])), TPL_OF = Object.fromEntries(Object.entries(TPLN).map(([k, n]) => [n, k]));

const CUT_OF = Object.fromEntries([...Object.entries(CUTN).filter(([c]) => c !== 'emerald').map(([c, n]) => [n, c]), ...Object.entries(CUTW).filter(([, c]) => c !== 'petal')]);
CUT_OF.椭圆蛋面 = 'cabochon';
const cutWord = c => c === 'emerald' ? '祖母绿切' : CUTN[c];
const n3 = x => +x.toFixed(3), cab = c => /cabochon|sugarloaf/.test(c), plain = g => Object.keys(g.treats ?? {})[0];
// 体、丝那两根线跟宝石册一样：体走 haze = 上限 × 位置^2.5；丝管丝（几成）、发晶管针数、幽灵管几层
const hazeOf = g => Math.max(0, ...[g.haze ?? 0].flat());
const hmax = g => g.body || g.room === 'clear' ? 3 * hazeOf(g) : 3.2;
// 合成的（焰熔法）没有丝、没有裂隙：这两样只看换上处理以后的那颗（withTreat）
const silkOf = g => g.synth ? null : g.silk ? ['silk', 'fill'] : g.rutile ? ['rutile', 'n'] : g.phantom ? ['phantom', 'n'] : null;
// 种子：半巴洛克、巴洛克的形状，还有带管的（海蓝宝、锂辉石：管、腔、纱、柔光各有多少按种子配，见 fluid.js）
const seedOK = (g, shape) => g.opalBlack || seeded(shape) || !!g.silk?.tube;
export const fissOK = (g, cut) => !g.synth && !g.opaque && !g.body && !g.phen && !(cab(cut) && g.silk?.fill > 0 && !g.silk.fluid && !g.silk.tube) && cut !== 'pearl' && cut !== 'botryoidal-cabochon';   // 裂隙在透明的石头里：刻面、蛋面、糖塔（葡萄状是一粒粒的集合体，不画）。蛋面上带丝的是星光、猫眼（不写 phen，靠丝认；雨、管不算），跟蛋面着色器同一条，不画；刻面的丝只是丝，照裂
const withTreat = (g, t) => ({ ...g, ...g.treats?.[t] });
// 游彩、晕彩：带片的几颗（月光石那页、拉长石那页），片反光是库里那么强的几倍（宝石册那根线，0 到 GLOW；1 不写）。
// 月光石那页叫游彩（彩光月光石的片也是拉长石的，可它在月光石页上、也叫月光石），拉长石那页叫晕彩；读的时候两个词都认
export const opalControls = [
  ['tone', '体色', 'N', 1, 4, 1, '黑', '浅'],
  ['brightness', '亮度', 'B', 1, 5, 1, '暗', '亮'],
  ['spectrum', '颜色范围', '', 0, 1, 0.01, '蓝紫', '满色带红'],
  ['patch', '块大小', '', 0, 1, 0.01, '针点', '大片'],
];
export const GLOW = 3, sheenOK = g => !!g.phen && !g.opalBlack, sheenWord = g => g.species === 'labradorite' ? '晕彩' : '游彩';

export function format(s) {
  const g = GEMS[s.key], t = n3(s.t ?? 0.5), k = depthAt(g, t), cut = s.cut ?? g.cut, name = gradeAt(g, k).replace(/\s/g, '') + nameAt(g, k);
  const out = [g.from && findStone(name)?.key !== s.key ? g.from + name : name];
  if (CUTN[cut]) out.push(cutWord(cut));
  if (PATS[cut]?.[s.pattern]) out.push(`亭部${PATS[cut][s.pattern]}`);
  if (s.shape) out.push(SHAPEN[s.shape]);
  if (s.tpl) out.push(TPLN[s.tpl]);
  if (s.seed != null) out.push(`种子${s.seed}`);
  if (s.mm != null) out.push(`${+s.mm.toFixed(2)} 毫米`);
  if (t !== 0.5) out.push(t === 0 ? '最浅' : t === 1 ? '最深' : `深浅${t}`);
  if (s.treatment && s.treatment !== plain(g)) out.push(s.treatment);
  if (s.body != null) out.push(`体${n3(s.body)}`);
  if (s.silk != null) out.push(`丝${n3(s.silk)}`);
  if (s.fiss != null) out.push(`裂隙${n3(s.fiss)}`);
  if (s.sheen != null) out.push(`${sheenWord(g)}${n3(s.sheen)}`);
  if (g.opalBlack) for (const [k, name, unit] of opalControls) out.push(name + unit + (s[k] ?? g[k]));
  return out.join('，');
}

// 读一行：先认出各个词，石头认出来以后再看切工、亭部、处理、体、丝这颗有没有；没写石头的取宝石册第一颗
export function parse(line) {
  const s = { key: null, cut: null, pattern: '', mm: null, t: 0.5, treatment: null, body: null, silk: null, fiss: null, sheen: null, shape: null, tpl: null, seed: null, skipped: [], unusedCuts: [] }, rest = [], cuts = [], said = {};
  // 空格也隔开词，先把该连着的连上：数和毫米、深浅体丝和后面的数、亭部和图案（「6.26 毫米」「深浅 0.5」还是一个词）
  const ws = String(line ?? '').replace(/(\d)\s+(?=毫米)|(深浅|裂隙|游彩|晕彩|[体丝])\s+(?=[\d.])|(亭部)\s+/g, '$1$2$3').split(/[，,、；;。\s]+/).filter(Boolean);
  for (let i = 0; i < ws.length; i++) {
    let w = ws[i], m;
    const hit = findStone(w);
    if (!hit && isTodo(w)) { rest.push(w); continue; }   // 没做的石头名字直接记认不出，不跟后面的词连起来兜底到种名
    const a = !hit && findStone(ws[i + 1] ?? ''), b = a && findStone(w + ws[i + 1]);   // 名字里隔了空格（矢车菊蓝 蓝宝石、巴西 亚历山大变石）：前一个词自己不是石头，添上它换了颜色、深浅或产地才连上
    if (b && (b.key !== a.key || b.k !== a.k)) w += ws[++i];
    if ((m = w.match(/^(\d+(?:\.\d+)?)毫米$/))) s.mm = +m[1];
    else if (w === '最浅' || w === '最深') s.t = +(w === '最深'), said.t = 1;
    else if ((m = w.match(/^深浅([01](?:\.\d+)?)$/))) s.t = n3(Math.min(1, +m[1])), said.t = 1;
    else if ((m = w.match(/^(体|丝|裂隙)([01](?:\.\d+)?)$/))) said[m[1]] = [w, Math.min(1, +m[2])];
    else if ((m = w.match(/^[游晕]彩(\d+(?:\.\d+)?)$/))) said.游彩 = [w, n3(Math.min(GLOW, +m[1]))];
    else if (Object.hasOwn(SHAPE_OF, w)) said.shape = [w, SHAPE_OF[w]];
    else if (Object.hasOwn(TPL_OF, w)) said.tpl = [w, TPL_OF[w]];
    else if ((m = w.match(/^种子(\d+)$/))) said.seed = [w, +m[1]];
    else if (Object.hasOwn(CUT_OF, w)) cuts.push(w);
    else if (w.startsWith('亭部')) said.pat = [w, w.slice(2)];
    else if (!s.key && w.startsWith('合成') && (m = findStone(w.slice(2)))) s.key = m.key, said.k = m.k, said.w = w.slice(2), rest.push('合成');   // 小卡上的名字（合成红宝石）：findStone 按包含认，要先摘掉
    else if (!s.key && (m = findStone(w))) s.key = m.key, said.k = m.k, said.w = w;
    else rest.push(w);
  }
  s.key ??= Object.keys(GEMS).find(k => !GEMS[k].todo);
  // 种名或基底那颗 + 它镀过的处理（托帕石，镀膜；无色托帕，镀膜）：就是镀过的那颗（库里写 base 的），深浅不跟着写的那颗走
  const via = Object.keys(GEMS).find(c => GEMS[c].base && GEMS[c].species === GEMS[s.key].species && rest.includes(GEMS[c].treat) && (s.key === GEMS[c].base || said.w === SPECIES[GEMS[c].species].cn));
  if (via) s.key = via, said.k = null;
  const g = GEMS[s.key], drop = w => s.skipped.push(w);
  if (said.k != null && !said.t && g.depth?.[0] !== g.depth?.[1]) s.t = n3(tAt(g, said.k));   // 没有深浅可挑的（无色、白的）照正中   // 没写深浅：取名字和品级那一段的正中
  // 椭圆在珍珠上是形状，其他石头上让明确写出的切工优先。普通蛋面本来就是椭圆。
  if (said.shape && g.cut !== 'pearl' && Object.hasOwn(CUT_OF, said.shape[0])) {
    cuts.unshift(said.shape[0]);
    said.shape = null;
  }
  // 珍珠的形状：这种珍珠有的才认；只写了样子（这种有的）就是巴洛克；巴洛克没写样子取这种的第一样；种子只跟半巴洛克、巴洛克
  const shape = said.shape?.[1] ?? (said.tpl && tplsFor(s.key).includes(said.tpl[1]) ? 'baroque' : null);
  if (shape && shapesFor(s.key).includes(shape)) s.shape = shape === 'round' ? null : shape; else if (said.shape) drop(said.shape[0]);
  if (s.shape === 'baroque') s.tpl = said.tpl && tplsFor(s.key).includes(said.tpl[1]) ? said.tpl[1] : (said.tpl && drop(said.tpl[0]), tplsFor(s.key)[0]);
  else if (said.tpl) drop(said.tpl[0]);
  if (said.seed) { if (seedOK(g, s.shape) && (!g.opalBlack || (said.seed[1] >= 1 && said.seed[1] <= 9999))) s.seed = said.seed[1]; else drop(said.seed[0]); }
  // 同行多个切工仍取最后一个；这颗切不了就用原切工。认得却没用的词单列。
  const chosen = CUT_OF[cuts.at(-1)];
  s.cut = cutsFor(g).includes(chosen) ? chosen : g.cut;
  s.unusedCuts = [...new Set(cuts)].filter(w => CUT_OF[w] !== s.cut && !(w === '椭圆' && chosen === 'cabochon'));
  if (said.pat) { const v = Object.keys(PATS[s.cut] ?? {}).find(p => PATS[s.cut][p] === said.pat[1]); if (v) s.pattern = v; else drop(said.pat[0]); }
  if (g.opalBlack) {
    s.seed ??= newSeed();
    s.mm ??= g.mm;
    for (const [k] of opalControls) s[k] = g[k];
  }
  for (let w of rest) {
    if (g.opalBlack) {
      const ctl = opalControls.find(([, name, unit]) => w.startsWith(name) || unit && w.startsWith(unit));
      if (ctl) {
        const [k, name, unit, min, max, step] = ctl;
        const val = w.replace(name, '').replace(unit, '');
        if (/^\d+(?:\.\d+)?$/.test(val) && +val >= min && +val <= max && (step < 1 || Number.isInteger(+val))) {
          s[k] = Math.round(+val / step) * step;
          s[k] = n3(s[k]);
          continue;
        }
      }
    }
    if (w === '合成' && g.treats?.焰熔法合成) w = '焰熔法合成';   // 「合成」就是焰熔法合成（刚玉能挑的合成只有这一种）
    if (g.treats && Object.hasOwn(g.treats, w) && !s.treatment) s.treatment = w === plain(g) ? null : w; else if (w !== g.treat) drop(w);   // 写了它本来就带的处理（神秘托帕石，镀膜；刚玉写「加热」）不报
  }
  const gt = withTreat(g, s.treatment);
  if (said.体) { if (g.cut !== 'pearl' && !g.opaque) s.body = said.体[1]; else drop(said.体[0]); }
  if (said.丝) { if (silkOf(gt)) s.silk = said.丝[1]; else drop(said.丝[0]); }
  if (said.裂隙) { if (fissOK(gt, s.cut)) s.fiss = said.裂隙[1]; else drop(said.裂隙[0]); }
  if (said.游彩) { if (sheenOK(gt)) s.sheen = said.游彩[1]; else drop(said.游彩[0]); }
  return s;
}
// 小卡上处理那一行：字和 AGTA 代码。能挑的（有烧、无烧）写挑的那种（g 是换上处理以后的），只写了 treat 的照写
const AGTA = { 加热: 'H', 未处理: 'N', 注油: 'O', 充填: 'F', 辐照: 'R', 扩散: 'U', 染: 'D', 镀膜: 'C', 漂白: 'B', 浸蜡: 'W', 激光: 'L' };
export const treatCard = g => { const treat = g.treats ? g.treat ?? '未处理' : g.treat; return [treat, treat && Object.entries(AGTA).find(([w]) => treat.includes(w))?.[1]]; };
// 宝石册里这颗（edits 那一格、深浅 t、长的那边几毫米）→ 一颗裸石。换蛋面时册子自己把透明的料落到冰体（autoHaze），那一下读回来会照样落，不算调过
export function take(key, e = {}, t = 0.5, mm = null) {
  const g = GEMS[key], cut = e.cut ?? g.cut, gt = withTreat(g, e.treatment), f = silkOf(gt);
  return { ...(g.opalBlack && Object.fromEntries(opalControls.map(([k]) => [k, e[k] ?? g[k]]))), key, cut, pattern: PATS[cut]?.[e.pattern] ? e.pattern : '', mm: mm == null ? g.mm ?? null : +mm.toFixed(2), t: n3(t), treatment: e.treatment && e.treatment !== plain(g) ? e.treatment : null,
    body: e.haze != null && !(e.autoHaze && cut !== g.cut) ? n3((e.haze / hmax(g)) ** 0.4) : null, silk: f && e[f[0]] && !e[f[0]].auto ? n3(e[f[0]][f[1]] / g[f[0]].max) : null,
    fiss: e.fiss != null && fissOK(gt, cut) ? n3(e.fiss) : null, sheen: e.sheen != null && sheenOK(gt) ? n3(e.sheen / g.sheen) : null,
    shape: e.shape && e.shape !== 'round' ? e.shape : null, tpl: e.shape === 'baroque' ? e.tpl ?? tplsFor(key)[0] : null, seed: seedOK(g, e.shape) && e.seed != null ? +e.seed : g.opalBlack ? newSeed() : null };
}
// 一颗裸石 → 宝石册 edits 那一格（gemMesh 的 over、tint 前合进数据的那几样）
export function toEdits(s) {
  const g = GEMS[s.key], e = { cut: s.cut ?? g.cut }, f = silkOf(withTreat(g, s.treatment));
  if (g.opalBlack) for (const [k] of opalControls) e[k] = s[k] ?? g[k];
  if (s.pattern) e.pattern = s.pattern;
  if (s.shape) Object.assign(e, { shape: s.shape }, s.tpl && { tpl: s.tpl });
  if (s.seed != null) e.seed = s.seed;
  if (s.treatment) e.treatment = s.treatment;
  if (s.body != null) e.haze = hmax(g) * s.body ** 2.5;
  else if (cab(e.cut) && e.cut !== g.cut && hazeOf(g) < 0.3 && !g.phantom && !g.rutile) Object.assign(e, { haze: 0.45, autoHaze: true });   // 跟宝石册换蛋面那一下一样
  if (s.silk != null && f) e[f[0]] = { ...g[f[0]], [f[1]]: f[0] === 'rutile' ? Math.round(s.silk * g[f[0]].max) : s.silk * g[f[0]].max, ...(g[f[0]].cab != null && { auto: false }) };   // 写了 cab 的：配方里写明的丝蛋面也照它（见 gems.js 的 tint）
  if (s.sheen != null) e.sheen = g.sheen * s.sheen;
  if (s.fiss != null) { e.fiss = s.fiss; const m = { ...g, ...g.treats?.[s.treatment], fiss: s.fiss }; if (m.fill?.rim) e.treat = oilTreat(m); }   // 注油的轻中重跟着量走：e 合在最后，裸石页的小卡照它写
  return e;
}

// 配方往返自检（stone.html?rt）：几颗写出来再读回去，读到的跟原来一样、再写一遍是同一行、没有认不出的词；再读一行带乱词的，乱词一个不落列出来
export function looseCheck() {
  const rows = [], KEYS = ['key', 'cut', 'pattern', 'mm', 't', 'treatment', 'body', 'silk', 'fiss', 'sheen', 'shape', 'tpl', 'seed', ...opalControls.map(([k]) => k)], flat = o => JSON.stringify(KEYS.map(x => o[x]));
  const one = (why, o) => { const s = { pattern: '', mm: null, t: 0.5, treatment: null, body: null, silk: null, fiss: null, sheen: null, shape: null, tpl: null, seed: null, ...o }, line = format(s), p = parse(line);
    rows.push({ line: why, note: line, bad: flat(p) !== flat(s) ? `读回来不一样：${flat(p)}` : format(p) !== line ? `再写变了：${format(p)}` : p.skipped.length ? `有认不出的：${p.skipped.join('、')}` : '' }); };
  one('黑欧泊四根拉杆、种子和尺寸', { key: 'black-opal', cut: 'cabochon', mm: 8, seed: 1219, tone: 3, brightness: 5, spectrum: 0.81, patch: 0.45 });
  const cool = parse('黑欧泊，颜色范围0'), op = parse('黑欧泊'), invalid = parse('黑欧泊，N5，B0，种子10000，块大小2，颜色范围1.1');
  rows.push({ line: '冷色也抽种子，拿出来再读保留种子和四根拉杆', note: format(op),
    bad: cool.seed >= 1 && cool.seed <= 9999 && cool.spectrum === 0 && cool.mm === 8 && op.seed >= 1 && op.seed <= 9999 && op.spectrum === GEMS[op.key].spectrum &&
      flat(op) === flat(parse(format(take(op.key, toEdits(op))))) && invalid.skipped.length === 5 ? '' : '黑欧泊配方不一致' });
  for (const key of ['black-star-sapphire', 'star-spinel', 'star-garnet', 'star-moonstone', 'star-rose-quartz']) one(GEMS[key].cn, { key, cut: 'cabochon' });
  one('默认坦桑石', { key: 'tanzanite', cut: GEMS.tanzanite.cut });
  one('坦桑石 长春花形 无烧 6.26 毫米 最深', { key: 'tanzanite', cut: 'vinca', treatment: '无烧', mm: 6.26, t: 1 });
  one('梅花形粉色蓝宝石', { key: 'ruby', cut: 'plum', t: 0.2 });
  one('蛋面（星光蓝宝石，本来就切蛋面）8 毫米', { key: 'star-sapphire', cut: 'cabochon', mm: 8 });
  one('换成蛋面的蓝宝石（册子自己落到冰体，不写）', { key: 'sapphire', cut: 'round-cabochon' });
  one('调过体和丝的蓝宝石', { key: 'sapphire', cut: 'oval', body: 0.4, silk: 0.6, t: 0.731 });
  one('同名的写产地：巴西亚历山大变石，祖母绿切', { key: 'alexandrite-brazil', cut: 'emerald', t: 0 });
  one('祖母绿，无油，裂隙0.5', { key: 'emerald', cut: GEMS.emerald.cut, treatment: '无油', fiss: 0.5 });
  one('红宝石，铅玻璃充填', { key: 'ruby', cut: GEMS.ruby.cut, treatment: '铅玻璃充填' });
  one('钻石，裂隙充填，裂隙0.3', { key: 'diamond', cut: GEMS.diamond.cut, treatment: '裂隙充填', fiss: 0.3 });
  one('祖母绿，蛋面，裂隙0.5', { key: 'emerald', cut: 'cabochon', fiss: 0.5 });
  one('红宝石，蛋面，铅玻璃充填，裂隙0.8', { key: 'ruby', cut: 'cabochon', treatment: '铅玻璃充填', fiss: 0.8 });
  one('神秘托帕石', { key: 'mystic-topaz', cut: GEMS['mystic-topaz'].cut });
  one('神秘托帕石 长春花形 8 毫米', { key: 'mystic-topaz', cut: 'vinca', mm: 8 });
  const ms = ['托帕石，镀膜', '无色托帕，镀膜', '神秘托帕石，镀膜'].map(parse), im = parse('帝王托帕，镀膜'), mc = parse('神秘托帕石，蛋面');
  rows.push({ line: '托帕石，镀膜／无色托帕，镀膜／神秘托帕石，镀膜都读成神秘托帕石；帝王托帕，镀膜报认不出；镀膜的不切蛋面', note: `${format(ms[0])}；${format(im)} 认不出：${im.skipped.join('、')}；未用切工：${mc.unusedCuts.join('、')}`,
    bad: ms.every(p => p.key === 'mystic-topaz' && p.t === 0.5 && !p.skipped.length) && im.key === 'imperial-topaz' && im.skipped.join() === '镀膜' && !mc.skipped.length && mc.unusedCuts.join() === '蛋面' ? '' : '不对' });
  for (const [line, cut, unused, unknown = ''] of [
    ['坦桑石，椭圆，蛋面', 'cabochon', ''], ['蛋面，椭圆，坦桑石', 'cabochon', ''], ['坦桑石，椭圆蛋面', 'cabochon', ''],
    ['坦桑石，椭圆，垫形', 'cushion', '椭圆'], ['坦桑石，垫形，梨形', 'pear', '垫形'], ['坦桑石，圆形，明亮式', 'brilliant', ''],
    ['未知石头，蛋面', null, null, '未知石头'],
  ]) {
    const p = parse(line);
    rows.push({ line, note: format(p), bad: p.skipped.join() === unknown && (cut ? p.cut === cut && p.unusedCuts.join() === unused : p.cut === 'cabochon' || p.unusedCuts.join() === '蛋面') ? '' : '切工归类不对' });
  }
  const cards = [GEMS['mystic-topaz'], { ...GEMS.ruby, ...GEMS.ruby.treats['铅玻璃充填'] }, { ...GEMS.tanzanite, ...GEMS.tanzanite.treats['无烧'] }].map(x => treatCard(x).join(' '));
  rows.push({ line: '小卡处理那行：神秘托帕石、铅玻璃充填的红宝石、无烧坦桑石', note: cards.join('；'), bad: cards.join() === '镀膜 C,充填 F,未处理 N' ? '' : '不对' });
  const oil = toEdits(parse('祖母绿，裂隙0.8')), cabF = parse('祖母绿，蛋面，裂隙0.5，注油'), starF = parse('星光蓝宝石，裂隙0.5');
  rows.push({ line: '注油的程度跟着量走，蛋面也一样；星光的（片、丝那套）报裂隙认不出', note: `${oil.treat}；蛋面 ${toEdits(cabF).treat}、认不出：${cabF.skipped.join('、') || '无'}；星光认不出：${starF.skipped.join('、')}`,
    bad: oil.treat === '注油 重' && cabF.fiss === 0.5 && !cabF.skipped.length && toEdits(cabF).treat === '注油 中' && starF.key === 'star-sapphire' && starF.skipped.join() === '裂隙0.5' ? '' : '不对' });
  const auto = toEdits(parse('蓝宝石，圆蛋面')), back = take('sapphire', auto, 0.5, null);
  rows.push({ line: '册子换蛋面自己落的冰体：读回来照样落，再取出来不写体', note: `haze ${auto.haze}、${format(back)}`, bad: auto.autoHaze && back.body == null ? '' : '不对' });
  const her = parse('坦桑石，长春花形，亭部星，6.26 毫米，最深');   // 旧写法：长春花形没有亭部星了，照读，亭部星丢掉、报出来
  rows.push({ line: '派工单那行：坦桑石，长春花形，6.26 毫米，最深（旧写法带亭部星照读，亭部星丢掉报出来）', note: `${format(her)}；认不出：${her.skipped.join('、')}`, bad: format(her) === '坦桑石，长春花形，6.26 毫米，最深' && her.skipped.join() === '亭部星' ? '' : '没读对' });
  const junk = parse('坦桑石，长春花形，亮晶晶，亭部月亮，无烧，烤过，丝0.5，9 毫米');
  rows.push({ line: '读不懂的词报出来：坦桑石，长春花形，亮晶晶，亭部月亮，无烧，烤过，丝0.5，9 毫米', note: `认不出：${junk.skipped.join('、')}；读成 ${format(junk)}`,
    bad: junk.skipped.join() === '亭部月亮,亮晶晶,烤过,丝0.5' && junk.treatment === '无烧' && junk.mm === 9 ? '' : '报得不对' });
  for (const [sp, cm] of [['坦桑石 长春花形 无烧 6.26 毫米 最深', '坦桑石，长春花形，无烧，6.26 毫米，最深'], ['皇家蓝蓝宝石 亭部雪花', '皇家蓝蓝宝石，亭部雪花'], ['矢车菊蓝 蓝宝石 梅花形 亭部 星 体 0.4', '矢车菊蓝蓝宝石，梅花形，亭部星，体0.4'],
      ['巴西 亚历山大变石 祖母绿切 深浅 0.3', '巴西亚历山大变石，祖母绿切，深浅0.3']]) {
    const p = parse(sp), want = format(parse(cm));
    rows.push({ line: `空格隔开：${sp}`, note: format(p), bad: format(p) !== want ? `跟逗号的不一样：${want}` : p.skipped.length ? `有认不出的：${p.skipped.join('、')}` : '' });
  }
  const dia = Object.keys(GEMS).find(k => GEMS[k].species === 'diamond' && !GEMS[k].todo), news = Object.keys(MODELED).filter(c => c !== 'portuguese');
  const lost = news.filter(c => { const key = cutsFor(GEMS.sapphire).includes(c) ? 'sapphire' : dia, l = format({ key, cut: c, t: 1 }), p = parse(l); return p.cut !== c || p.skipped.length || format(p) !== l; });
  rows.push({ line: `照模型建的十五颗写出来再读回去（钻石的四颗配钻石，别的配蓝宝石）`, note: news.map(c => CUTN[c]).join('、'), bad: lost.length ? `没读对：${lost.map(c => CUTN[c]).join('、')}` : '' });
  const no = ['老欧式', '马萨林', '佩鲁齐', '尖顶无台面', '葡萄牙切'].filter(w => { const p = parse(`皇家蓝蓝宝石 ${w}`); return p.cut !== GEMS.sapphire.cut || p.skipped.length || p.unusedCuts.join() !== w; });
  rows.push({ line: '钻石的四颗、葡萄牙切写在蓝宝石上：报未用切工，落回它本来的切工', note: `蓝宝石本来切${CUTN[GEMS.sapphire.cut]}`, bad: no.length ? `没拦住：${no.join('、')}` : '' });
  // 刚玉的有烧、无烧、焰熔法合成：往返；「加热」「合成」「合成红宝石」都认；合成的丝、裂隙报认不出；星光的不能挑；小卡代码；合成的着色器里没有丝和裂隙
  one('蓝宝石，无烧，丝0.6', { key: 'sapphire', cut: 'oval', treatment: '无烧', silk: 0.6 });
  one('红宝石，无烧', { key: 'ruby', cut: GEMS.ruby.cut, treatment: '无烧' });
  one('红宝石，焰熔法合成', { key: 'ruby', cut: GEMS.ruby.cut, treatment: '焰熔法合成' });
  one('蓝宝石，焰熔法合成，8 毫米，最深', { key: 'sapphire', cut: 'oval', treatment: '焰熔法合成', mm: 8, t: 1 });
  const al = ['皇家蓝蓝宝石，加热', '红宝石，合成', '合成红宝石，椭圆', '蓝宝石，合成，丝0.6，裂隙0.3', '星光蓝宝石，无烧'].map(parse);
  rows.push({ line: '加热不写也一样；合成＝焰熔法合成（合成红宝石也认）；合成的丝、裂隙报出来；星光的不能挑无烧',
    note: al.map(p => `${format(p)}${p.skipped.length ? `（认不出：${p.skipped.join('、')}）` : ''}`).join('；'),
    bad: !al[0].treatment && !al[0].skipped.length && al.slice(1, 3).every(p => p.key === 'ruby' && p.treatment === '焰熔法合成' && !p.skipped.length) && al[3].skipped.join() === '丝0.6,裂隙0.3' && al[4].skipped.join() === '无烧' ? '' : '不对' });
  const cc = [GEMS.sapphire, withTreat(GEMS.sapphire, '无烧'), withTreat(GEMS.ruby, '无烧'), withTreat(GEMS.ruby, '焰熔法合成'), GEMS['star-sapphire'], GEMS['parti-sapphire']].map(x => treatCard(x).filter(Boolean).join(' '));
  rows.push({ line: '小卡处理那行：蓝宝石（默认）、无烧蓝宝石、无烧红宝石、合成红宝石、星光蓝宝石、双色蓝宝石', note: cc.join('；'), bad: cc.join() === '加热 H,未处理 N,未处理 N,焰熔法,未处理 N,加热 H' ? '' : '不对' });
  const env = { sh: Array.from({ length: 9 }, () => new Vector3()) }, silk = { ...GEMS.sapphire.silk, fill: 0.3 };
  const df = t => gemMesh('sapphire', 0.6, env, 'oval', { treatment: t, silk, fiss: 0.5 }).material.defines, dn = df(null), dy = df('焰熔法合成');
  rows.push({ line: '拉了丝 0.3、裂隙 0.5 再挑焰熔法合成：着色器里没有丝和裂隙，有合成那段；有烧的照旧有丝和裂隙', note: `有烧 ${['SILK', 'FISS', 'SYNTH'].filter(k => dn[k]).join('、')}；合成 ${['SILK', 'FISS', 'SYNTH'].filter(k => dy[k]).join('、')}`,
    bad: dn.SILK && dn.FISS && !dn.SYNTH && !dy.SILK && !dy.FISS && dy.SYNTH ? '' : '不对' });
  one('辰砂，圆形，6.25 毫米', { key: 'cinnabar', cut: 'brilliant', mm: 6.25 });
  // 珍珠的形状：往返；「椭圆」在珍珠上是形状、在蓝宝石上是切工；这种没有的样子、不是珍珠写形状、不随机的写种子都报出来；只写样子是巴洛克
  one('大溪地黑珍珠，巴洛克，带圈，种子12', { key: 'tahitian', cut: 'pearl', shape: 'baroque', tpl: 'circled', seed: 12 });
  one('淡水粉珠，椭圆', { key: 'freshwater-pink', cut: 'pearl', shape: 'oval' });
  one('南洋金珠，半巴洛克，种子7，12 毫米', { key: 'south-sea-gold', cut: 'pearl', shape: 'semi-baroque', seed: 7, mm: 12 });
  one('海蓝宝，蛋面，种子23', { key: 'aquamarine', cut: 'cabochon', seed: 23 });   // 带管的石头也认种子（柔光、腔、纱各多少按它配）
  const pp = ['Akoya，带圈', '蓝宝石，椭圆', '蓝宝石，巴洛克，种子3', '淡水紫珠，火球', 'Akoya，扁圆，种子5', 'Akoya，正圆'].map(parse);
  rows.push({ line: '珍珠的形状：Akoya 没有带圈；蓝宝石的椭圆是切工；蓝宝石写巴洛克、种子报认不出；只写火球是巴洛克；扁圆不带种子；正圆不写', note: pp.map(p => `${format(p)}${p.skipped.length ? `（认不出：${p.skipped.join('、')}）` : ''}`).join('；'),
    bad: pp[0].skipped.join() === '带圈' && !pp[0].shape && pp[1].cut === 'oval' && !pp[1].skipped.length && pp[2].skipped.join() === '巴洛克,种子3' && pp[3].shape === 'baroque' && pp[3].tpl === 'fireball' && !pp[3].skipped.length
      && pp[4].shape === 'button' && pp[4].skipped.join() === '种子5' && !pp[5].shape && !pp[5].skipped.length && format(pp[5]) === 'Akoya' ? '' : '不对' });
  // 游彩：月光石带游彩、晕彩的往返；宝石册拉过的取出来照样写；没有游彩的（坦桑石、黄色正长石）报认不出；写过头收到 GLOW
  one('斯里兰卡蓝光月光石，游彩1.5', { key: 'moonstone', cut: GEMS.moonstone.cut, sheen: 1.5 });
  one('黑月光，圆蛋面，游彩0.4', { key: 'black-moonstone', cut: 'round-cabochon', sheen: 0.4 });
  one('马达加斯加彩光月光石，游彩2.2', { key: 'rainbow-moonstone-madagascar', cut: GEMS['rainbow-moonstone-madagascar'].cut, sheen: 2.2 });
  const sb = take('moonstone', toEdits(parse('斯里兰卡蓝光月光石，游彩2')), 0.5, null), sn = ['坦桑石，游彩1.5', '黄色正长石，游彩1.5', '紫光月光石，游彩9'].map(parse);
  rows.push({ line: '游彩：宝石册拉过的取出来照写；坦桑石、黄色正长石写游彩报认不出；游彩9 收到上限', note: `${format(sb)}；认不出：${sn.slice(0, 2).map(p => p.skipped.join('、')).join('／')}；${format(sn[2])}`,
    bad: sb.sheen === 2 && sn[0].skipped.join() === '游彩1.5' && sn[1].skipped.join() === '游彩1.5' && sn[2].sheen === GLOW && !sn[2].skipped.length ? '' : '不对' });
  // 晕彩：拉长石、光谱石往返；宝石册拉过的取出来写晕彩；写成游彩也认、写出来是晕彩；金色拉长石（刻面，没有片）报认不出
  one('拉长石，晕彩1.5', { key: 'labradorite', cut: GEMS.labradorite.cut, sheen: 1.5 });
  one('光谱石，圆蛋面，晕彩0.5', { key: 'spectrolite', cut: 'round-cabochon', sheen: 0.5 });
  const lb = take('spectrolite', toEdits(parse('光谱石，晕彩2.5')), 0.5, null), ln = ['光谱石，游彩2', '金色拉长石，晕彩1.5'].map(parse);
  rows.push({ line: '晕彩：宝石册拉过的取出来照写；光谱石写游彩也认；金色拉长石写晕彩报认不出', note: `${format(lb)}；${format(ln[0])}；认不出：${ln[1].skipped.join('、')}`,
    bad: lb.sheen === 2.5 && format(lb).endsWith('，晕彩2.5') && ln[0].sheen === 2 && format(ln[0]).endsWith('，晕彩2') && ln[1].skipped.join() === '晕彩1.5' ? '' : '不对' });
  // 没做的石头（标了 todo 的）：单独写、后接能用英文键或中文种名都记进 skipped，不落到种名也不吞后面的词；能用的欧泊、火欧泊和空格拼词照旧认
  const live = new Set(Object.entries(GEMS).filter(([, g]) => !g.todo).flatMap(([k, g]) => [k, g.cn, ...(g.names ?? []).map(([, n]) => n).filter(Boolean), ...(g.aka ?? [])]));
  const todos = Object.values(GEMS).filter(g => g.todo).flatMap(g => [g.cn, ...(g.names ?? []).map(([, n]) => n).filter(Boolean), ...(g.aka ?? [])]).filter(w => !live.has(w) && !live.has(w.toLowerCase()));
  const leak = todos.filter(w => { const a = parse(w), b = parse(`${w}，ruby`), c = parse(`${w}，珍珠`);
    return a.skipped.join() !== w || b.key !== 'ruby' || b.skipped.join() !== w || c.key !== 'akoya' || c.skipped.join() !== w; });
  const smp = [['黑欧泊，颜色范围0.32', 'black-opal', ''], ['白欧泊', 'white-opal', ''], ['黑欧泊，种子42，N2，B5，颜色范围1，块大小0.4', 'black-opal', ''], ['欧泊', 'fire-opal', ''], ['火欧泊', 'fire-opal', ''], ['矢车菊蓝 蓝宝石', 'sapphire', ''], ['巴西 亚历山大变石', 'alexandrite-brazil', '']].map(([s, key, sk]) => [s, key, sk, parse(s)]);
  const sbad = smp.filter(([s, key, sk, p]) => p.key !== key || p.skipped.join() !== sk || (s.startsWith('矢车菊蓝') && !format(p).startsWith('矢车菊蓝')));
  rows.push({ line: '标了 todo 的石头都报认不出且不吞后词；欧泊、火欧泊及空格拼词照旧认',
    note: `todo ${todos.length} 个全过；` + smp.map(([s, , , p]) => `${s} → ${p.key}（${format(p)}${p.skipped.length ? `；认不出：${p.skipped.join('、')}` : ''}）`).join('｜'),
    bad: !leak.length && !sbad.length ? '' : `没拦住或读错：${[...leak, ...sbad.map(([s]) => s)].join('、')}` });
  return { rows, pass: rows.filter(r => !r.bad).length, total: rows.length };
}
