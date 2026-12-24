import { tuneOpal } from './opal.js';
// 宝石：切工的点位（和 build/kit.py 同一套）、凸包成刻面、着色器。
// 尺寸按厘米；腰的中心是原点，台面朝 +z，r 是腰半径。
import * as THREE from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import SPECIES from './gems.json' with { type: 'json' };
import { cabochonMesh, tintPlume } from './cabochon.js';   // 月光石、拉长石这类蛋面（它也从这里拿 absorb，循环引用只在函数里用，不碍事）
import { PHANTOM_GLSL, phantoms, phantomOn } from './phantom.js';
import { NEEDLE_GLSL, NEEDLES, needles, HAIR_GLSL, HAIRS, hairs, hairOf } from './rutile.js';   // 发晶的针（蛋面也用这一份）
import { GLITTER_GLSL } from './glitter.js';
import { TUBE_GLSL, tubeMix } from './fluid.js';  // 透明的生长管：锂辉石、海蓝宝的雨（蛋面也用这一段）
import { FISS_GLSL, fissures, fissOn, fissOf, withOil } from './fissure.js';
import { SYNTH_GLSL, synthOf } from './synth.js';   // 焰熔法合成：弯曲生长纹、气泡
import { COAT_GLSL, COATN, coats } from './coat.js';
import { WHITE } from './studio.js';
import { pearlGeo, FLAME_GLSL } from './pearl.js'; import { metalFaces } from './metal.js';   // 珍珠的形状：正圆以外的照真长出来；金属切刻面
import { WEIGH } from './msaa.js';   // 画进合成器的靶时按亮度加权，解析多重采样时轮廓不成台阶
import lapidary from './cuts/lapidary.js';
import VINCA from './cuts/vinca.js';   // 照模型建的长春花形，凹的（见 meshFacets）
import snowflake from './cuts/snowflake.js'; import frosted_cherry from './cuts/frosted_cherry.js'; import portuguese from './cuts/portuguese.js'; import checkerboard from './cuts/checkerboard.js';
import opposed_bars from './cuts/opposed_bars.js'; import highpoint from './cuts/highpoint.js'; import briolette from './cuts/briolette.js'; import double_rose from './cuts/double_rose.js';
import crescent from './cuts/crescent.js'; import radiant from './cuts/radiant.js'; import mazarin from './cuts/mazarin.js'; import peruzzi from './cuts/peruzzi.js';
import old_european from './cuts/old_european.js'; import hex_blossom from './cuts/hex_blossom.js'; import point_rays from './cuts/point_rays.js'; import fan from './cuts/fan.js';
// 照模型建的特殊切工：凸的（convex）给一把点走凸包，凹的跟长春花形一样一面一面认（MESH）。不带亭部图案、不画棱；宝石册底下那排、配方能挑哪几颗看 stone.js 的 FACETED、cutsFor
export const MODELED = { snowflake, frosted_cherry, portuguese, checkerboard, opposed_bars, highpoint, briolette, double_rose, crescent, radiant, mazarin, peruzzi, old_european, hex_blossom, point_rays, fan, ...lapidary };
export { SPECIES };

// 颜色在库里写成一颗 6 毫米上下的石头正面看过去的颜色（sRGB）：光在里面大约走 0.6 厘米，
// 比尔-朗伯换成每厘米吸收 σ = −ln(线性透过率) / 0.6。石头大了光走得远，颜色自然更浓（真石头也这样）。
// 6 毫米就黑透了的（柱星叶石、辰砂），正面颜色装不下它的吸收，就写薄片看过去的颜色，path 是那片多厚（厘米）。
export const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export const absorb = (h, path = 0.6) => lin(h).map(c => -Math.log(Math.max(c, 1e-4)) / path);
// 不透明、半透明的石头（绿松石、玉、玉髓、煤精）不写 color，写 body：在亮棚里看过去身子是什么颜色（sRGB，照着实拍取色就行）。
// 倒着推三步：先倒着解色调映射（各页都用 Neutral，曝光 1），得出身子得反回多亮的光；除以亮棚里纯白身子反回的亮度（studio.js 的 WHITE），
// 是反照率该给多少；蛋面着色器里半无限厚的身子反回 a·e^(−q)/(1+q)（q = √(3(1−a))，a 是单次散射反照率，纯白是 1），二分出 a，σa = haze·(1−a)/a。
// 吸收只按库里那个 haze 算一次：拉「体」那根线只换雾的多少，致色还是那么多
// 色调映射：Khronos PBR Neutral（KhronosGroup/ToneMapping 的 PBR_Neutral，为商品图「颜色照真」定的），照 three.js r187 tonemapping_pars_fragment 里的
// NeutralToneMapping 一笔一笔抄：最暗那个通道在 0.08 以下减掉 x − 6.25x²、以上减 0.04（压黑底）；最亮的通道过了 0.76 才把它往 1 收，按收掉多少往白里退一点。
// 收之前色相、饱和度原样，所以亮棚里一颗红宝石照出来是浓红，不会像胶片那条曲线往粉、往白里推
const S0 = 0.76, D0 = 1 - S0, DESAT = 0.15;
export const neutral = c => {
  const x = Math.min(...c), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c = c.map(y => y - off);
  const p = Math.max(...c);
  if (p < S0) return c;
  const n = 1 - D0 * D0 / (p + D0 - S0), g = 1 - 1 / (DESAT * (p - n) + 1);
  return c.map(y => y * n / p * (1 - g) + n * g);
};
// 倒过来是解析的：映出来最亮那个通道就是收过的峰 n，峰一一对应，倒出原峰 p 和退白的 g，再倒缩放；最后补回减掉的那截（最暗的落在 0.04 以下走平方那段）。
// 映不出来的颜色（比 n·g 还低的通道，太艳了）贴到 0
export const unNeutral = t => {
  let c = [...t];
  const n = Math.min(Math.max(...t), 0.9999);
  if (n >= S0) {
    const p = D0 * D0 / (1 - n) - D0 + S0, g = 1 - 1 / (DESAT * (p - n) + 1);
    c = t.map(y => Math.max(0, (Math.min(y, n) - g * n) / (1 - g)) * p / n);
  }
  const m = Math.max(0, Math.min(...c)), off = m < 0.04 ? Math.sqrt(m / 6.25) - m : 0.04;
  return c.map(y => Math.max(1e-6, y + off));
};
// 半透明的（没写 opaque）不是半无限厚：钻得比石头还深的光走到磨砂的底上。着色器顺着视线取点只取到底面，
// 身子里散回来的只剩 1 − X（X = e^(−σt(1+q)H)，σt = haze/a；H 取册子里那颗蛋面正中的厚）；照到底上的光，磨砂面从里面反回去 BASE 那么多，
// 再穿过身子出来，是 BASE·X。看着这么深的颜色有一份是漏到丝绒里的、不全是被吃掉的，倒推时算上它，吸收就小，光在石头里走得远。
// 雾越轻漏得越多、越透；雾重的 X 几乎是零，跟半无限厚一样
const THICK = 0.25;
export const BASE = 0.35;   // 磨砂底从里面看反回去几成：散开的光在界面上内反射约六成（n≈1.55，Egan–Hilgeman）；主灯直着照下来的那份多半没过临界角、透到丝绒里，合起来三成多
// 半透明的，身子里的光按扩散近似分布（cabochon.js 里 TRANS 那段的 deep）：没散过的 (1−c)e^(−σt·s)、散开的 c·e^(−σE·s)，乘 n 调回半无限厚的总量；
// 顺着视线积到底 H：身子散回来的、底上反回来的，都按同一个式子积出来
const reflect = (a, hz) => {
  const q = Math.sqrt(3 * (1 - a));
  if (!hz) return a * Math.exp(-q) / (1 + q);
  const c = a > 2 / 3 ? Math.min(3 * a / (3 * a - 2), 3) : 0, n = 1 / (1 + q) / (0.5 + c * (1 / (1 + q) - 0.5));
  const T = Math.exp(-hz / a), E = Math.exp(-q * hz / a);   // 视线走到底：没散的剩几成、扩散的剩几成
  return Math.exp(-q) * n * ((1 - c) * a / 2 * (1 - T * T) + c * a / (1 + q) * (1 - T * E) + BASE * T * ((1 - c) * T + c * E));
};
const albedo = (r, hz = 0) => { let lo = 1e-3, hi = 1; for (let i = 0; i < 40; i++) { const a = (lo + hi) / 2; if (reflect(a, hz) < r) lo = a; else hi = a; } return lo; };
const bodySig = (h, haze, thick = 0) => unNeutral(lin(h)).map(L => { const a = albedo(Math.min(L / WHITE, 0.999), haze * thick); return haze * (1 - a) / a; });

// 宝石库按「种 → 这种石头现实里有的颜色」写；用的时候摊平成一颗颗：种的光学性质 + 这个颜色自己的
// （一家里光学不一样的，比如石榴石，颜色里写了就盖过种的）。
// treats：这颗能挑的处理，名字 → 换掉哪几个字段（头一个是默认，就是库里写的样子）。坦桑石「无烧」：烧掉的那一色换回褐黄，不再标加热；
// 以后红蓝宝石的丝、祖母绿的注油照这个样子写，换颜色、换包裹体都只是换字段。
export const GEMS = Object.fromEntries(Object.entries(SPECIES).flatMap(([sk, { colors, ...s }]) =>
  Object.entries(colors).map(([vk, v]) => {
    const g = withOil({ ...s, ...v, species: sk });   // 注油的：处理那行按裂隙量写轻、中、重
    if (g.body && g.kind !== 'pearl') g.sig = bodySig(g.body, g.bodyHaze ?? g.haze, g.opaque ? 0 : THICK);
    if (g.vein) g.vein = { ...g.vein, sig: g.vein.colors.map(c => c.color ? absorb(c.color) : bodySig(c.body, c.haze ?? g.haze, g.opaque ? 0 : THICK)) };   // 纹里另外几种身子：一样倒推；写 color 的（透光那间的蓝约翰）按刻面那套换吸收
    if (g.seed != null) { g.seed0 = g.seed; delete g.seed; }   // 库里写的是标准样挑的那个数；g.seed 只留给这颗自己的号（own）
    return [vk, g];
  })));

// 深浅 k：致色元素的浓度倍数，1（或库里写的 k）是这个颜色常见的好样子，放在正中间；depth 是现实里有的范围，
// t 从 0 到 1 走过去。从 0 起的那半段按直线走（白钻 D 到 G），别的按倍数走（浓一倍和淡一半看着差不多远）。
export const depthAt = (g, t) => {
  const k0 = g.k ?? 1, [a, b] = g.depth ?? [k0, k0], [lo, hi, u] = t < 0.5 ? [a, k0, 2 * t] : [k0, b, 2 * t - 1];
  return lo <= 0 ? lo + (hi - lo) * u : lo * (hi / lo) ** u;
};
const pick = (list = [], k) => list.reduce((n, [at, s]) => (k >= at - 1e-9 ? s : n), '');
export const nameAt = (g, k) => pick(g.names, k) || g.cn;   // 跨过界名字就换：粉色蓝宝石 → 红宝石，绿色绿柱石 → 祖母绿
export const gradeAt = (g, k) => pick(g.grades, k);         // 同一个名字底下的品级：D 色、淡彩、皇家蓝……

// 紫外灯下的荧光。读数照宝石学的写法：强度 + 颜色，「惰性」是不发光；uv: [长波 365nm, 短波 254nm]。phos 是短波关掉以后的磷光。
// 发光按体积算：石头里每厘米路程发 glow 这么多光（线性 RGB，最亮那个通道就是强度），跟着光路被体色吸收，所以红宝石的红光透得出来。
const FL_STRENGTH = { 极弱: 0.03, 极强: 0.9, 弱: 0.08, 中: 0.2, 强: 0.45 };
// 日光下铬的红荧光（gems.json 里 dayfl 写哪一档；见 tint）：吃掉一个绿、蓝光子吐出几个红光子。低铁取红宝石 R 线室温量子效率约 0.7（Maiman 等 1961，Phys. Rev. 123:1151；
//   淡红宝石颜料实测 0.83±0.10，Berdahl 等）。铁把它淬灭（GIA，G&G 2024 冬季号）；高铁没找到日光下的实测数，照紫外灯下读数「极强」到「弱」那一截（0.9 → 0.08）同比缩
const DAYFL = { 低铁: 0.7, 高铁: 0.06 };
const FL_COLOR = { 红: '#FF1A1A', 粉红: '#FF4D7A', 橙红: '#FF4A1F', 橙: '#FF8A1A', 粉橙: '#FF9060', 橙黄: '#FFB31A', 黄: '#FFE01A',
  黄绿: '#C8F02A', 绿黄: '#E0F03A', 绿: '#4CF060', 绿褐: '#A8A040', 白: '#F2F2FF', 蓝白: '#A8C8FF', 绿蓝: '#70D8E8', 天蓝: '#60B8FF',
  蓝: '#3C6CFF', 蓝紫: '#6B4DFF', 淡紫: '#C49AFF', 粉紫: '#E47AD8', 红紫: '#E0449E', 粉: '#FF86B8' };
export function glow(r) {
  if (!r || r === '惰性') return [0, 0, 0];
  const s = Object.keys(FL_STRENGTH).find(w => r.startsWith(w)), c = lin(FL_COLOR[r.slice(s.length)]), m = Math.max(...c);
  return c.map(x => x / m * FL_STRENGTH[s]);
}
export const reading = (g, uv) => uv ? g.uv?.[uv === 'sw' ? 1 : 0] : undefined;   // 灯关着就没有读数，石头不发光
// 会不会发光：自己有读数看自己；分色的看这种石头所有能拼进去的颜色（调色台随时能换）
export const canGlow = g => g.uv ? [...g.uv, g.phos].some(r => r && r !== '惰性')
  : !!g.zones && SPECIES[g.species].zoning.palette.some(k => canGlow(GEMS[k]));

const rad = d => d * Math.PI / 180;
const ring = (n, f) => Array.from({ length: n }, (_, k) => f(k));

// ---------------- 切工
export function brilliantPts(r, crown = 34.5, pav = 40.75, table = 0.57, girdle = 0.02) {
  const tc = Math.tan(rad(crown)), tp = Math.tan(rad(pav)), g = girdle * r, rs = r * 0.8, rp = r * 0.5;
  const at = (rr, deg, z) => [rr * Math.cos(rad(deg)), rr * Math.sin(rad(deg)), z];
  return [
    ...ring(8, k => at(r * table, 22.5 + 45 * k, g + (r - r * table) * tc)),
    ...ring(8, k => at(rs, 45 * k, g + (r - rs) * tc * 1.08)),
    ...ring(16, k => [at(r, 11.25 + 22.5 * k, g), at(r, 11.25 + 22.5 * k, -g)]).flat(),
    ...ring(8, k => at(rp, 22.5 + 45 * k, -g - (r - rp) * tp * 1.04)),
    [0, 0, -g - r * tp],
  ];
}

const toCushion = ([x, y, z]) => {   // 腰拉成圆角方
  const a = Math.atan2(y, x), f = 1 / (Math.abs(Math.cos(a)) ** 3 + Math.abs(Math.sin(a)) ** 3) ** (1 / 3);
  return [x * f * 0.92, y * f * 0.92, z];
};
export function cushionPts(r, crown = 37, pav = 43) {
  return brilliantPts(r, crown, pav).map(toCushion);
}

// 阶梯切（祖母绿切、阿斯切、长阶梯）照刻面机一刀刀切（carve）：每一层四边连同切角磨成同一个角度，每层往里收同样的距离。
//   长宽按比例缩的话长边方向收得多，那几面比别的平，平过临界角就成了窗，光从背面直漏出去。
//   亭部从腰往下 50°、45°、42°：最浅那层也高过石英的临界角（40.4°）；长方的收到底是一条龙骨（长减宽），方的收成一个点。冠部两三层也等距收到台面。
//   ratio 宽比长，corner 切角占半宽几成（45° 斜切），table 台面宽比腰宽，crown、pav 从腰往里每层几度（每层一样宽），腰厚照旧。
//   祖母绿切的数照 AGS 的判表（台面 61–69%、全深 61–67% 算最好一档）和行里常见的冠部 35°/28°/21°（美国专利 US11478052）
const STEPS = new Map();
export function stepPts(r, ratio = 0.74, corner = 0.22, table = 0.63, crown = [35, 28, 21], pav = [50, 45, 42], girdle = 0.02) {
  const key = [ratio, corner, table, crown, pav, girdle].join('/');
  if (!STEPS.has(key)) {
    const W = ratio, c = corner * W, s = Math.SQRT1_2, cuts = [];
    const tiers = (angs, span) => { let D = 0; return [angs.map((a, k) => { const t = [k * span / angs.length, D, rad(a)]; D += span / angs.length * Math.tan(rad(a)); return t; }), D]; };
    const [ct, ch] = tiers(crown, (1 - table) * W), [pt] = tiers(pav, W);
    for (const [ux, uy, h] of [[1, 0, 1], [0, 1, W], [-1, 0, 1], [0, -1, W], ...(c > 0 ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => [x * s, y * s, (1 + W - c) * s]) : [])]) {
      cuts.push([ux, uy, 0, h]);   // 腰
      for (const [tt, up] of [[ct, 1], [pt, -1]]) for (const [s0, D0, a] of tt)   // 第 k 层：离腰 s0 起，比腰低（高）D0 起，斜 a
        cuts.push([ux * Math.sin(a), uy * Math.sin(a), up * Math.cos(a), (h - s0) * Math.sin(a) + (girdle + D0) * Math.cos(a)]);
    }
    STEPS.set(key, carve([...cuts, [0, 0, 1, girdle + ch]]));
  }
  return STEPS.get(key).map(p => p.map(x => x * r));
}

// 花式切：圆明亮式的点按腰的轮廓往外推（梨形、马眼、三角、公主方，行里都是这样从明亮式改出来的），尖角上补腰的点。
// R(a)：腰在角度 a 上离中心多远（几成 r），轮廓要是凸的（心形、樱花形这些凹进去的在下面 flowerCut 里拼块切）。
function shaped(r, crown, pav, R, tips, shift = 0, s = 1) {
  const g = 0.02 * r, put = ([x, y, z]) => [(x - shift * r) * s, y * s, z];
  return [...brilliantPts(r, crown, pav).map(([x, y, z]) => { const f = R(Math.atan2(y, x)); return put([x * f, y * f, z]); }),
    ...tips.flatMap(a => [g, -g].map(z => put([R(a) * r * Math.cos(a), R(a) * r * Math.sin(a), z])))];
}
// 梨形：一头圆，一头是从圆上切出去的两条切线收成的尖（长宽比 1.5）
export function pearPts(r, crown, pav) {
  const L = 2, tt = Math.acos(1 / L), R = a => Math.abs(a) < tt ? 1 / Math.cos(Math.abs(a) - tt) : 1;
  return shaped(r, crown, pav, R, [0], (L - 1) / 2, 2 / (L + 1));
}
// 马眼：两段圆弧交成两个尖（长宽比 2）
export function marquisePts(r, crown, pav) {
  const w = 0.5, c = (1 - w * w) / (2 * w), rho = c + w, R = a => { const sn = Math.abs(Math.sin(a)); return -c * sn + Math.sqrt(c * c * sn * sn + rho * rho - c * c); };
  return shaped(r, crown, pav, R, [0, Math.PI]);
}
// 三角（trillion）：三条边微微鼓出来，角上略收
export function trillionPts(r, crown, pav) {
  const p = 0.82, R = a => { const u = ((a - Math.PI / 3) % (2 * Math.PI / 3) + 2 * Math.PI / 3) % (2 * Math.PI / 3) - Math.PI / 3; return Math.cos(u) ** -p / 2 ** p; };
  return shaped(r, crown, pav, R, [0, 2 * Math.PI / 3, -2 * Math.PI / 3]);
}
// 公主方：方形的明亮式，四个尖角
export function princessPts(r, crown, pav) {
  const R = a => Math.SQRT1_2 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  return shaped(r, crown, pav, R, [1, 3, 5, 7].map(k => k * Math.PI / 4));
}
// 老矿工：十九世纪的手工明亮式，枕形的腰、高冠、小台面，亭底留一个看得见的小底面
export function oldMinePts(r) {
  const z = -0.02 * r - r * Math.tan(rad(41.5)) * 0.94;
  return [...brilliantPts(r, 40, 41.5, 0.45).slice(0, -1).map(toCushion),
    ...ring(8, k => [0.07 * r * Math.cos(rad(22.5 + 45 * k)), 0.07 * r * Math.sin(rad(22.5 + 45 * k)), z])];
}

export function rosePts(r, h = 0.55) {
  return [...ring(12, k => { const a = 2 * Math.PI * k / 12; return [[r * Math.cos(a), r * Math.sin(a), 0], [r * Math.cos(a), r * Math.sin(a), -0.04 * r]]; }).flat(),
    ...ring(6, k => { const a = 2 * Math.PI * (k + 0.5) / 6; return [0.68 * r * Math.cos(a), 0.68 * r * Math.sin(a), 0.48 * h * r]; }),
    [0, 0, h * r]];
}

// 按刻面一刀刀切（樱花切用这套）：跟刻面机一样，每个刻面是一刀平面，石头是这些刀切剩下的那块。
// 一刀写成 [nx, ny, nz, d]：n 朝外，石头留在 n·x ≤ d 那边。角度是刻面跟腰平面的夹角，方位是刻面朝哪边（度）；冠部朝上，亭部朝下。
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const facing = (ang, az, up) => [Math.sin(rad(ang)) * Math.cos(rad(az)), Math.sin(rad(ang)) * Math.sin(rad(az)), (up ? 1 : -1) * Math.cos(rad(ang))];
const thru = (n, p) => [...n, dot3(n, p)];                                  // 朝 n、过 p 点的一刀
const thru3 = (a, b, c, out) => {                                           // 过三个点的一刀，n 朝 out 那边
  const n = cross3(b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])), k = Math.sign(dot3(n, out)) / Math.hypot(...n);
  return thru(n.map(x => x * k), a);
};
// 三刀交出一个角，落在所有刀里头的角就是石头的顶点
function carve(cuts) {
  const pts = [];
  for (let i = 0; i < cuts.length; i++) for (let j = i + 1; j < cuts.length; j++) for (let k = j + 1; k < cuts.length; k++) {
    const a = cuts[i], b = cuts[j], c = cuts[k], bc = cross3(b, c), det = dot3(a, bc);
    if (Math.abs(det) < 1e-9) continue;
    const ca = cross3(c, a), ab = cross3(a, b), p = [0, 1, 2].map(m => (a[3] * bc[m] + b[3] * ca[m] + c[3] * ab[m]) / det);
    if (cuts.every(q => dot3(q, p) <= q[3] + 1e-7) && !pts.some(q => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6)) pts.push(p);
  }
  return pts;
}

// 樱花切（11/27 我们自己画的）：圆的，冠部是十重的明亮式冠（十边形台面、十个风筝面、十个星刻面、二十个上腰面），腰二十面；
// 花切在亭部：十个主刻面从底尖放射出去，两个一瓣，是樱花家纹的样子（亭部那段细说）。
// 五重对称的石头正面看，反光是一瓣对一道缝两两配着回来的，台面里拼不出五瓣：正面看是一颗碎光很好的五重圆石，
// 花要翻过来、或者斜着从亭部看。整颗切成一朵樱花的是下面的樱花形。
// 方位都是 4.5° 的整数倍，刻面机换上 80 齿的分度盘就切得出来。
const SAKURA = new Map();
export function sakuraPts(r, crown = 34.5, pav = 40.75) {
  const key = `${crown}/${pav}`;
  if (!SAKURA.has(key)) {
    const g = 0.02, Rv = 1 / Math.cos(rad(9)), tc = Math.tan(rad(crown)), tp = Math.tan(rad(pav)), t = 0.62;
    const zc = g + Rv * tp, zt = g + (Rv - t) * tc, C = [0, 0, -zc];   // 主刻面正好碰到腰上的角
    const at = (rr, az, z) => [rr * Math.cos(rad(az)), rr * Math.sin(rad(az)), z], G = (az, z) => at(Rv, az, z);
    const cuts = [[0, 0, 1, zt]];
    for (let i = 0; i < 20; i++) cuts.push(thru(facing(90, 99 + 18 * i, true), at(1, 99 + 18 * i, 0)));   // 腰：角在 90° + 18° 的整数倍上
    for (let j = 0; j < 10; j++) {
      const b = 90 + 36 * j, m = b + 18, T = az => at(t, az, zt), star = at(0.8, m, g + tc * (Rv - 0.8 * Math.cos(rad(18))));
      cuts.push(thru(facing(crown, b, true), G(b, g)));                                   // 风筝面
      cuts.push(thru3(T(b), T(b + 36), star, at(1, m, 1)));                               // 星刻面
      for (const e of [b, b + 36]) cuts.push(thru3(star, G(m, g), G(e, g), at(1, (m + e) / 2, 0.5)));   // 上腰面
    }
    // 亭部：十个主刻面从底尖放射出去，两个一瓣（凸多面体的每个刻面都是凸的，带缺口的瓣切不成一个面；亭部的底也是凸的，
    // 瓣只能是从中心放出去的扇形，正好是家纹里樱花的样子）。相邻两个主刻面交出一道脊，十道脊上各切一个 V：
    // 瓣与瓣之间的 V 深，切到离中心四成半；瓣尖正中的 V 浅，只切到八成，是樱花瓣尖那道小口子。V 是一对比主刻面陡的刻面，过腰上的角。
    const vee = (ridge, rho) => { const b = Math.atan(tp * (Rv - rho * Math.cos(rad(18))) / ((Rv - rho) * Math.cos(rad(9)))) / rad(1);   // V 的尖正好落在脊上 rho 处
      return [-1, 1].map(s => thru(facing(b, ridge + 9 * s, false), G(ridge, -g))); };
    for (let k = 0; k < 5; k++) {
      const f = 90 + 72 * k;
      for (const s of [-1, 1]) cuts.push(thru(facing(pav, f + 18 * s, false), C));   // 主刻面（半片瓣）
      cuts.push(...vee(f, 0.8), ...vee(f + 36, 0.45));                                 // 瓣尖的小口子、瓣与瓣之间的缝
    }
    SAKURA.set(key, carve(cuts));
  }
  return SAKURA.get(key).map(p => p.map(x => x * r));
}

// 花形（樱花形、梅花形、四叶草、星形、心形）：轮廓有凹进去的地方（瓣与瓣之间的缝、瓣尖的口子、心顶那道凹），凸多面体切不出来。
// 就沿对称轴把石头分成一样的几块，每块是凸的（半片瓣、半颗心），块与块镜面对称地拼起来；只切第一块：
// 它夹在两面过 z 轴的竖镜中间，镜 A 是 yz 面、块在 x ≤ 0 那边，镜 B 在方位 90° + 180°/n 上（心形 n = 1，只有镜 A）。
// half 是这一块的轮廓（几成 r）：从镜 A 上那点起逆时针走，走到镜 B 上那点（心形走回镜 A 下面那点）。
// 刻面是阶梯切：同一张轮廓按比例往 z 轴缩，一圈圈台阶。crown、pav 每级写 [缩到几成, 多陡]：陡是对离轴 1 那段轮廓说的度数，
// 离轴近的那几段（瓣缝、瓣尖口子两边）跟着陡上去。冠部最后一级上去是台面；亭部最后一级缩到 0，就是底尖。
// 现实里凹的地方（缝、口子、心顶）要拿薄边的磨盘开，跟心形钻开心口一样。
// 樱花形、四叶草（11/28 减面重切）：冠、亭各只留一级，口子只开在腰上——notch 是从镜 A 起头几段轮廓（口子两壁），
// 冠亭各切一个陡的小刻面，离腰没多远就被两边吃掉；table 给了，台面是正多边形，每条边朝一道缝、离轴 table 成，
// 从边上放一个大斜面下来，落到腰那圈窄面上。大斜面在离缝最远的腰上也得高过腰，不然腰被切出刀口。
function flowerCut(half, n, crown, pav, mains, notch = 0, table, center) {
  const g = 0.02, mirrors = [[1, 0]];
  if (n > 1) mirrors.push([Math.cos(rad(180 + 180 / n)), Math.sin(rad(180 + 180 / n))]);
  const steps = (list, z0, up) => list.reduce((T, [s, ang]) => { const [s0, z] = T.at(-1); return [...T, [s, z + up * (s0 - s) * Math.tan(rad(ang))]]; }, [[1, z0]]);
  const C = steps(crown, g, 1), P = steps(pav, -g, -1), cuts = mirrors.map(m => [...m, 0, 0]);
  for (let i = 0; i + 1 < half.length; i++) {
    const [ax, ay] = half[i], [bx, by] = half[i + 1], o = [by - ay, ax - bx];   // 逆时针走，外面在右手边
    cuts.push(thru3([ax, ay, 0], [bx, by, 0], [ax, ay, 1], [...o, 0]));       // 腰
    if (i < notch) {   // 口子两壁：陡的小刻面，不跟轮廓缩，台面那张轮廓就没有口子
      for (const up of [1, -1]) cuts.push(thru(facing(70, Math.atan2(o[1], o[0]) / rad(1), up > 0), [ax, ay, up * g]));
      continue;
    }
    for (const [T, up] of [[C, 1], [P, -1]]) for (let j = 0; j + 1 < T.length - (up < 0 && mains ? 1 : 0); j++) {
      const [s0, z0] = T[j], [s1, z1] = T[j + 1];
      cuts.push(thru3([ax * s0, ay * s0, z0], [bx * s0, by * s0, z0], [ax * s1, ay * s1, z1], [...o, up]));
    }
  }
  // mains 给了，亭部最里那级不跟轮廓缩，换成几个从底尖放出去的大主刻面（朝 mains 那几个方位），正中不挤一圈细三角
  if (center) cuts.push(...center(P.at(-1)[1]));   // 亭部图案：底尖附近换成图案那几面（starCuts）
  else if (mains) for (const az of mains) cuts.push(thru(facing(pav.at(-1)[1], az, false), [0, 0, P.at(-1)[1]]));
  if (table) {   // 台面的边、大斜面：坡度取到离缝最远的那个腰角上还高出腰半个腰厚
    const az = 90 + 180 / n, u = [Math.cos(rad(az)), Math.sin(rad(az))], far = Math.max(...half.map(([x, y]) => x * u[0] + y * u[1])), zt = C.at(-1)[1];
    cuts.push(thru(facing(Math.atan((zt - 1.5 * g) / (far - table)) / rad(1), az, true), [table * u[0], table * u[1], zt]));
  }
  cuts.push([0, 0, 1, C.at(-1)[1]]);   // 台面
  return { pts: carve(cuts), mirrors, n, pat: !!center };
}
// n 重的花，轮廓写成 [离瓣中线几度, 离中心几成]
const polar = list => list.map(([psi, rr]) => [rr * Math.cos(rad(90 + psi)), rr * Math.sin(rad(90 + psi))]);
// 梅花瓣是圆的：瓣圆心在中线上离中心 c，半径 a，跟隔壁的瓣叠一点；从瓣尖沿圆走到跟隔壁那瓣交的地方（落在瓣缝线上）
const roundPetal = (n, c, a, k) => {
  const w = rad(180 / n), rg = c * Math.cos(w) + Math.sqrt(a * a - (c * Math.sin(w)) ** 2), G = [-rg * Math.sin(w), rg * Math.cos(w)];
  const end = Math.atan2(-G[0], G[1] - c);
  return Array.from({ length: k + 1 }, (_, i) => { const b = end * i / k; return [-a * Math.sin(b), c + a * Math.cos(b)]; });
};
// mains：亭部最里那级换成从底尖放出去的大主刻面，朝这几个方位（花是每块一个，朝半片瓣正中；心形四个，像明亮式的主刻面）
// 樱花形、四叶草的瓣（叶）外缘是一段圆弧，11/28 沿弧均匀重取了点（原来几个转角三四十度、四叶草的轮廓一截一截的），口子和缝没动。
const SHAPES = {
  'sakura-shape': { n: 5, mains: [108], notch: 2, half: polar([[0, 0.86], [3.5, 0.965], [8.16, 0.992], [15.16, 0.987], [21.8, 0.941], [27.33, 0.856], [30.68, 0.744], [36, 0.5]]) },
  plum: { n: 5, mains: [108], half: roundPetal(5, 0.62, 0.38, 5) },
  clover: { n: 4, mains: [112.5], notch: 2, half: polar([[0, 0.8], [5, 0.93], [11.77, 0.987], [17.76, 0.99], [23.52, 0.956], [28.45, 0.89], [39, 0.6], [45, 0.32]]) },
  star: { n: 5, mains: [108], half: polar([[0, 1], [36, 0.47]]) },
  heart: { n: 1, mains: [112.5, 157.5, 202.5, 247.5], half: [[0, 0.66], [-0.15, 0.85], [-0.32, 0.95], [-0.52, 0.97], [-0.74, 0.9], [-0.91, 0.74],
    [-1, 0.5], [-0.98, 0.25], [-0.86, -0.05], [-0.62, -0.42], [-0.33, -0.76], [0, -1.05]] },
};
SHAPES['heart-step'] = { ...SHAPES.heart, mains: null };   // 阶梯心形：亭部一级级缩到底尖
// 亭部图案（宝石册「亭部」那一行）：哪种外形能磨哪几种。外形不变，只换亭部
export const PATS = { plum: { star: '星' } };
// 亭部有图案（梅花形选了亭部星；照模型建的长春花形一直算）：页面上拖动的上限、台面朝人、展示时转多少都看 patterned，不看 pattern。棱线只给照描出来的（MIRRORS），只画亭部图案面上的；照模型建的（MESH）不画棱；宝石册的遮挡只给照描的（facetedMat 那行）。
// showRz：宝石册、裸石页展示时先绕 z 转多少（gemMesh 本身、花上的瓣石不转）：亭部有图案的都是五重的，镜面每 36° 一条，石头、棚灯、看的人的头都左右对称，镜面落在竖直上时闪光、暗块就左右成对（像一对眼睛、一张脸）；转 18°，离竖直最近的那条镜面也偏开 18°，对称就破了
// 透光的猫眼（一组丝、蛋面）：眼线顺着长边，长边横着时一道细缝横过椭圆，读成闭着的眼睛；竖着是一道竖条。rz 是本来要转的角度，
//   就近摆到长边斜 30° 或 150°，再跟灯一起把线推离中线（studio.js 的 SILKR.key）。统一加一个角不行：宝石册那排各颗差 60°，总有一颗转到竖直附近
const catEye = m => m.material.defines?.SILK === 1 && !m.material.defines.BODY && m.material.uniforms?.sK && m.material.uniforms.sP.value.z > 0;
const slant = rz => { const a = (rz % Math.PI + Math.PI) % Math.PI; return rad(a < Math.PI / 2 ? 30 : 150) - a; };
export const patterned = m => !!m.material.defines?.PAT, showRz = (m, rz = 0) => patterned(m) ? rad(18) : catEye(m) ? slant(rz) : m.material.userData.turn ?? 0;
// 镀了膜的（神秘托帕石）在宝石册台子上的姿势（度，绕 x、绕 y）：平放着从台面看进去，膜的彩顺着亭部主刻面放射，一圈绿辐条围着稍暗的心，像虹膜；
//   卖这种石头的照片多半歪着拍，膜在各面上的角度不一，彩一层层错开（蓝、绿、金）。斜着歪（两个轴都歪）不左右成镜像；朝相机歪回去又是那圈辐条
export const COATED = [-20, 20];
// 单给姿势的（度，绕 x、绕 y）：平放时棚里一盏小射灯透过石头、从贴着腰的一面出来被直接看见，轮廓边上一粒带晕的闪；
//   拍照的人看见这种贴边的闪会把石头转一点，让那束光出不了镜头
export const TURNED = { 'pink-fluorite': [-8, 8] };
// 亭部星（五重的花形，全抛光、平面，平的磨盘切得出）：照 Lone Star 那一路，星是亭部刻面角度差出来的明暗，不是磨砂。
// 每块（半片瓣）里：星臂面 S 过底尖、朝块正中、坡 pav − 1°（坦桑石 42°）；星尖 T 在瓣的中线上离轴 0.5，凹角 I 在瓣缝线上离轴 0.2（正五角星的比）。
// 往外每一面都是拿里面一面绕一条棱「折」陡一点：折线落在哪，哪就是一条棱。S 绕「中线上 0.25—星边中点 E」折成 S2（星臂里一道人字棱），
// 星外的 X、X2 绕星边 IE、ET 折出来（星边就是这两条棱）；X2 绕瓣中线上 0.62 那点斜出去的线、X 绕瓣缝线上 0.4 那点再折一回，
// 是瓣中线、瓣缝线两边的人字，像雪花的枝；只折一回，星外的网格大、线少，读起来是冰裂纹，不是一张细铁丝网。
// S、X、X2 面朝的方位不在镜面上，所以镜面上也是棱：星臂中间一道脊，星尖、凹角往外各一小截。A1、B1 的法线落在镜面里（flat），
// 跟自己的镜像共面，0.62、0.4 往外镜面上不起棱：星外的线不再全从星尖、凹角放射出去，星读成一颗五角星，外头是一圈人字。
// 外一圈顺着轮廓的陡面（pav + 33°）只留腰下窄窄一条。坡都在 42°–53°，比临界角 36° 高，不漏光。
// 星臂面坡 pav + 1° 时，台面朝人那一刻，光从台面进、X 反到 S、再从台面出去，正好对着棚里 48° 那圈小灯，上臂两边各映一大块月牙；
// 放到 pav − 1°，这条路偏开，转一整圈小灯的倒影都只剩几个像素的小闪点。
const hinge = (B, q, d, mu, to) => {   // 跟 B 交在过 q、朝 d 的那条线上，往 to 那边每走一成陡 mu
  const L = Math.hypot(...d), s = Math.sign((to[0] - q[0]) * -d[1] + (to[1] - q[1]) * d[0]) * mu / L;
  const g = [-B[0] / B[2] - s * d[1], -B[1] / B[2] + s * d[0]], z = (B[3] - B[0] * q[0] - B[1] * q[1]) / B[2], k = Math.hypot(g[0], g[1], 1);
  return [g[0] / k, g[1] / k, -1 / k, (g[0] * q[0] + g[1] * q[1] - z) / k];
};
const pol = (r, az) => [r * Math.cos(rad(az)), r * Math.sin(rad(az))];
const flat = (B, q, d, az) => {   // 跟 B 交在过 q、朝 d 的那条线上，法线落在方位 az 那面镜里
  const z = ([x, y]) => (B[3] - B[0] * x - B[1] * y) / B[2], a = [...q, z(q)], b = [q[0] + d[0], q[1] + d[1], z([q[0] + d[0], q[1] + d[1]])];
  return thru3(a, b, [a[0] - Math.sin(rad(az)), a[1] + Math.cos(rad(az)), a[2]], [0, 0, -1]);
};
const starCuts = aS => zc => {
  const S = thru(facing(aS, 108, false), [0, 0, zc]), T = [0, 0.5], I = pol(0.2, 126), E = [T[0] + (I[0] - T[0]) / 2, T[1] + (I[1] - T[1]) / 2], out = pol(1, 119);
  const S2 = hinge(S, [0, 0.25], [E[0], E[1] - 0.25], 0.12, T), X = hinge(S, I, [E[0] - I[0], E[1] - I[1]], 0.4, out), X2 = hinge(S2, E, [T[0] - E[0], T[1] - E[1]], 0.4, out);
  const A1 = flat(X2, [0, 0.62], pol(1, 125), 90), B1 = flat(X, pol(0.4, 126), pol(1, 91), 126);
  return [S, S2, X, X2, A1, B1];
};
const FLOWER = new Map();
export function flowerPts(r, shape, crown = 34.5, pav = 40.75, pat) {
  const key = `${shape}/${crown}/${pav}/${PATS[shape]?.[pat] ? pat : ''}`;
  if (!FLOWER.has(key)) { const S = SHAPES[shape]; FLOWER.set(key, S.notch ? flowerCut(S.half, S.n, [[0.7, crown]], [[0.85, pav + 8], [0, pav - 1]], S.mains, S.notch, 0.5)
    : key.endsWith('/star') ? flowerCut(S.half, S.n, [[0.79, crown + 5], [0.6, crown - 7]], [[0.95, pav + 33], [0, pav]], S.mains, 0, undefined, starCuts(pav - 1))   // 亭部星：梅花形瓣瘦，底尖照 pav 切就好看
    : flowerCut(S.half, S.n, [[0.79, crown + 5], [0.6, crown - 7]], [[0.7, pav + 8], [0.38, pav + 3], [0, pav - 1]], S.mains)); }
  const f = FLOWER.get(key);
  return { ...f, pts: f.pts.map(p => p.map(x => x * r)) };
}

// 花瓣（照最开始那几版勿忘我的瓣石）：外缘一段大圆弧，往花心收成一个小尖；上面三圈刻面、下面两圈，圈与圈错半格。
// L 是瓣长；x 从花心往外，小尖在 0.09L。给了 rnd，每个点上下抖一点：手磨的，片片不一样。thin 是厚薄的几成。
export function petalPts(L, rnd, thin = 1) {
  const rr = 0.446 * L, T = 0.268 * L * thin, cx = L - rr, pts = [];
  const ring = (s, z, ph, cnt, inner = true) => {
    const xy = Array.from({ length: cnt }, (_, i) => { const a = (-118 + 236 * (i + ph) / (cnt - 1)) * Math.PI / 180; return [cx + rr * Math.cos(a), rr * Math.sin(a)]; });
    if (inner) xy.push([0.089 * L, 0.054 * L], [0.089 * L, -0.054 * L]);
    for (const [x, y] of xy) pts.push([cx + (x - cx) * s, y * s, z + (rnd ? (rnd() * 2 - 1) * 0.06 * T : 0)]);
  };
  ring(1, 0, 0, 16); ring(0.76, 0.5 * T, 0.5, 14); ring(0.46, 0.86 * T, 0, 10); ring(0.16, T, 0.5, 4, false);
  ring(0.64, -0.42 * T, 0.5, 12); ring(0.22, -0.66 * T, 0, 3, false);
  return pts;
}

// 切工的中文名（宝石册、切工试样都用这一份）
export const CUTN = { brilliant: '圆形', oval: '椭圆', cushion: '垫形', pear: '梨形', marquise: '马眼', trillion: '三角', princess: '公主方', emerald: '祖母绿',
  asscher: '阿斯切', baguette: '长阶梯', rose: '玫瑰切', sakura: '樱花切',
  'sakura-shape': '樱花形', plum: '梅花形', vinca: '长春花形', clover: '四叶草', star: '星形', heart: '心形', 'heart-step': '阶梯心形', oldmine: '老矿工', cabochon: '蛋面', 'round-cabochon': '圆蛋面', 'botryoidal-cabochon': '葡萄状', sugarloaf: '糖塔',
  snowflake: '亭部雪花', frosted_cherry: '磨砂图案', portuguese: '葡萄牙切', checkerboard: '棋盘格', opposed_bars: '对向条', highpoint: '尖顶无台面', briolette: '水滴珠', double_rose: '双面玫瑰',
  crescent: '半月切', radiant: '雷地恩', mazarin: '马萨林', peruzzi: '佩鲁齐', old_european: '老欧式', hex_blossom: '六角花', point_rays: '无台面放射', fan: '扇形',
  shield: '盾形', kite: '风筝形', hexagon: '六边形', octagon: '八边形', lozenge: '菱形', trapezoid: '梯方', bullet: '子弹形',
  table_cut: '桌形切', french: '法式切', single: '单翻', swiss: '瑞士切', zircon_cut: '锆石切', ceylon: '锡兰切', barion: '巴里恩', scissors: '剪刀切',
  faceted_bead: '刻面圆珠', rondelle: '算盘珠',
  'pear-cabochon': '水滴蛋面', 'marquise-cabochon': '马眼蛋面', 'cushion-cabochon': '垫形蛋面', 'double-cabochon': '双凸蛋面', 'buff-cabochon': '磨顶' };

// 照轮廓切的瓣石（樱花瓣、紫罗兰下瓣这些瓣尖带口子的）：跟勿忘我瓣石一样一圈圈刻面——上面三圈、下面两圈，
// 同一张轮廓往原点缩，圈与圈错半格；口子凹进去，就切成左右两半镜面拼起来（flowerCut 那套）。
// half 是半边轮廓：瓣顺着 y，瓣尖在上；从中线上的瓣尖（或口子底）起逆时针绕到中线上的瓣根，x ≤ 0，长按 2 算（y 从 −1 到 1）。
// thin 是厚薄的几成（1 跟勿忘我瓣石一样厚）。rnd 给了，每个点上下抖一点：手磨的，片片不一样。出来瓣根在 y = −L/2、瓣尖在 L/2。
export function ringPetal(half, L, rnd, thin = 1) {
  const cum = [0];
  for (let i = 1; i < half.length; i++) cum.push(cum[i - 1] + Math.hypot(half[i][0] - half[i - 1][0], half[i][1] - half[i - 1][1]));
  const at = u => {
    const d = u * cum.at(-1);
    let i = 1;
    while (i < half.length - 1 && cum[i] < d) i++;
    const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1]), a = half[i - 1], b = half[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const T = 0.536 * thin, k = L / 2, pts = [];
  const ring = (s, z, ph, cnt) => {
    for (const u of [0, 1, ...Array.from({ length: cnt }, (_, i) => (i + ph) / cnt).filter(u => u > 1e-6 && u < 1 - 1e-6)]) {
      const [x, y] = at(u);
      pts.push([x * s * k, y * s * k, (z + (rnd ? (rnd() * 2 - 1) * 0.06 * T : 0)) * k]);
    }
  };
  ring(1, 0, 0, 10); ring(0.76, 0.5 * T, 0.5, 8); ring(0.46, 0.86 * T, 0, 6); ring(0.16, T, 0.5, 2);
  ring(0.64, -0.42 * T, 0.5, 7); ring(0.22, -0.66 * T, 0, 2);
  return { pts, mirrors: [[1, 0]], n: 1 };
}

// 照模型建的切工按折射率 1.695 设计；折射率更高的石头，亭部两面都在 45° 上下的那几处对起来是个直角槽，光进去全反射两回原路回来，
// 正着看花心映的就是镜头和它四周那圈黑卡，花心一块暗、外面一圈浅。切石的老办法正切比（tangent ratio）：亭部沿 z 压扁，各面 tan(角) 一起乘 k，
// 交点不乱、腰还是竖的；槽角离开 45°，回来的光偏到黑卡外头的亮布上。只给折射率高过设计值的用：低的本来就合适，再压平会漏光
//   k 按颗在蓝宝石（1.766）上挑：只看朝主灯歪着放，花心映镜头加黑卡和透出底两样加起来最少、刻面明暗碎开的那个；再平台面就整片透成灰白的窗。别的切工 k 都是 1
const TAN = { crescent: 0.85, hex_blossom: 0.8, snowflake: 0.84 };
// 刻面石台面正对着人的时候，对称的切工把镜头和它外面那圈黑卡映成一整圈暗环、深方块、领结、轮子；歪开几度对称一破，就读成刻面。
// 静止姿势（度，绕 x、绕 y，从台面朝人算起），裸石页和宝石册小图都从这拿：刻面石朝主灯歪约 7°（LEAN，台面正对着时一圈低处的暗映成整圈暗环），
//   无台面放射斜 32°（正着看是轮子），水滴珠尖朝上挂着（台面朝人只看见一个圆点）；
//   不带星光猫眼的光滑圆顶（DOME，只裸石页用）跟刻面石同一个方向歪 15°：正上方看，弧面映的棚和腰那圈同心，一圈套一圈；歪开腰那圈偏到一边、露出一弯侧面，看得出鼓起来，也不左右成镜像
export const POSE = { point_rays: [-21.6, -23.6], briolette: [-90, 0], rondelle: [-54, -12], faceted_bead: [-24, -17], 'buff-cabochon': [-18, -13], 'double-cabochon': [-27, -14] }, LEAN = [-4.72, -5.17], DOME = LEAN.map(a => a * 15 / Math.hypot(...LEAN));
function flatten(m, k) {   // 凹的：点压完，亭部那几面（点全在腰下）的平面跟着换：n·x = w 压成 (nx, ny, nz/k)·x' = w 再归一
  const V = m.vertices.map(([x, y, z]) => [x, y, z < 0 ? z * k : z]);
  return { ...m, vertices: V, facets: m.facets.map(f => { if (f.v.some(i => m.vertices[i][2] > 0)) return f; const n = [f.n[0], f.n[1], f.n[2] / k], l = Math.hypot(...n); return { ...f, n: n.map(x => x / l), w: f.w / l }; }) };
}

// 亭角按折射率改：折射率低的切深一点，免得中间漏成暗窗（火欧泊 1.43 要切到 45°）
export function cutPts(key, size, cut = GEMS[key].cut, pat) {
  const r = size / 2, n = GEMS[key].ior ?? 1.55;
  const [crown, pav] = n > 2.2 ? [34.5, 40.75] : n > 1.85 ? [36, 41.5] : n > 1.5 ? [37, 43] : [40, 45];
  return {
    brilliant: () => brilliantPts(r, crown, pav),
    oval: () => brilliantPts(r, crown, pav).map(([x, y, z]) => [x, y * 0.78, z]),
    cushion: () => cushionPts(r, crown, pav),
    emerald: () => stepPts(r),
    asscher: () => stepPts(r, 1, 0.3, 0.58, [38, 31, 24], [52, 46, 42]),   // 台面小、冠高、亭深，台面里看得见四角切面拼的风车（台面 55–68%、冠高约一成到一成半，各家说法不一）
    baguette: () => stepPts(r, 0.38, 0, 0.7, [35, 25]),   // 窄长条：台面大，冠部两层
    pear: () => pearPts(r, crown, pav),
    marquise: () => marquisePts(r, crown, pav),
    trillion: () => trillionPts(r, crown, pav),
    princess: () => princessPts(r, crown, pav),
    oldmine: () => oldMinePts(r),
    rose: () => rosePts(r),
    sakura: () => sakuraPts(r, crown, pav),
    ...Object.fromEntries(Object.keys(SHAPES).map(s => [s, () => flowerPts(r, s, crown, pav, pat)])),
    vinca: () => ({ cut: VINCA, r }),   // 照模型建的那颗，亭部本来就磨着星
    ...Object.fromEntries(Object.entries(MODELED).map(([c, m]) => [c, (k = n > 1.695 ? TAN[c] ?? 1 : 1) => m.convex ? m.vertices.map(([x, y, z]) => [x * r, y * r, z * r * (z < 0 ? k : 1)]) : { cut: k === 1 ? m : flatten(m, k), r }])),
    petal: () => petalPts(size).map(([x, y, z]) => [x - r, y, z]),
  }[cut]();
}

// 一把点 → 凸包。几何体每个三角带自己刻面的法线；刻面平面（n·x = w，n 朝外）另装进一张浮点贴图给着色器用。
export function facets(pts) {
  const hull = new ConvexHull().setFromPoints(pts.map(p => new THREE.Vector3(...p)));
  const pos = [], nor = [], planes = [];
  for (const f of hull.faces) {
    let e = f.edge;
    do { const p = e.head().point; pos.push(p.x, p.y, p.z); nor.push(f.normal.x, f.normal.y, f.normal.z); e = e.next; } while (e !== f.edge);
    if (!planes.some(q => q[0] * f.normal.x + q[1] * f.normal.y + q[2] * f.normal.z > 1 - 1e-7 && Math.abs(q[3] - f.constant) < 1e-6))
      planes.push([f.normal.x, f.normal.y, f.normal.z, f.constant]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const tex = new THREE.DataTexture(new Float32Array(planes.flat()), planes.length, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return { geo, planes: tex, count: planes.length };
}

// 花形石头：第一块的凸包去掉镜面上那几面（块与块的分界在石头里头），按对称转 n 份、每份再翻一面，铺成整颗；
// 刻面平面只装第一块的，着色器里光碰到镜面就翻进隔壁那块接着走。
function foldedFacets({ pts, mirrors, n, pat }) {
  const hull = new ConvexHull().setFromPoints(pts.map(p => new THREE.Vector3(...p)));
  const tris = [], planes = [];
  for (const f of hull.faces) {
    const N = f.normal;
    if (mirrors.some(([mx, my]) => N.x * mx + N.y * my > 1 - 1e-6 && Math.abs(f.constant) < 1e-6)) continue;
    const v = [];
    let e = f.edge;
    do { v.push(e.head().point); e = e.next; } while (e !== f.edge);
    tris.push([v, N]);
    if (!planes.some(q => q[0] * N.x + q[1] * N.y + q[2] * N.z > 1 - 1e-7 && Math.abs(q[3] - f.constant) < 1e-6)) planes.push([N.x, N.y, N.z, f.constant]);
  }
  const pos = [], nor = [];
  for (let k = 0; k < n; k++) {
    const c = Math.cos(2 * Math.PI * k / n), s = Math.sin(2 * Math.PI * k / n);
    for (const [m, flip] of [[[c, -s, s, c], false], [[-c, -s, -s, c], true]]) {   // 转一份；先把 x 翻成 −x 再转
      const X = p => [m[0] * p.x + m[1] * p.y, m[2] * p.x + m[3] * p.y, p.z];
      for (const [v, N] of tris) for (const p of flip ? [v[0], v[2], v[1]] : v) { pos.push(...X(p)); nor.push(...X(N)); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const tex = new THREE.DataTexture(new Float32Array(planes.flat()), planes.length, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return { geo, planes: tex, count: planes.length, mirrors, pat };
}

// 照模型建的凹的刻面石（刻面都是凸多边形）：几何体照存的三角铺，每个三角带自己刻面的法线，凹的面靠深度测试自己对。
// 着色器一面一面试（MESH）：planes 第 0 行刻面平面、第 1 行这面的边从第几条起、几条、是不是磨砂面；
// mesh 第 0 行每条边的边面（过这条边、跟刻面垂直、法线朝多边形外，m·x = c）：交点落没落在这块多边形里、离棱多远；第 1 行棱那头的刻面号（棱宽看两面夹角）。fid：每个顶点是第几个刻面（从外面看的棱）。
function meshFacets({ cut, r }) {
  const V = cut.vertices.map(p => new THREE.Vector3(...p).multiplyScalar(r)), F = cut.facets, pos = [], nor = [], fid = [], rows = [], E = [], nb = [];
  const other = new Map(cut.edges.flatMap(([a, b, L, R]) => [[`${a},${b}`, R], [`${b},${a}`, L]]));   // a→b 在左刻面里，那头是右刻面
  for (const [a, b, c, fi] of cut.triangles) for (const i of [a, b, c]) { pos.push(...V[i]); nor.push(...F[fi].n); fid.push(fi); }
  for (const { n, v, frosted } of F) {
    rows.push(E.length / 4, v.length, frosted ? 1 : 0, 0);
    v.forEach((i, j) => {   // 从外面看逆时针走，边 × 法线朝多边形外
      const k = v[(j + 1) % v.length], m = V[k].clone().sub(V[i]).cross(new THREE.Vector3(...n)).normalize();
      E.push(m.x, m.y, m.z, m.dot(V[i])); nb.push(other.get(`${i},${k}`), 0, 0, 0);
    });
  }
  const tex = (a, w, h) => Object.assign(new THREE.DataTexture(new Float32Array(a), w, h, THREE.RGBAFormat, THREE.FloatType), { needsUpdate: true });
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('fid', new THREE.Float32BufferAttribute(fid, 1));
  return { geo, planes: tex([...F.flatMap(f => [...f.n, f.w * r]), ...rows], F.length, 2), count: F.length, mesh: tex([...E, ...nb], E.length / 4, 2), pat: cut === VINCA, frost: F.some(f => f.frosted) };   // 亭部图案（管姿势）只给长春花形
}

// ---------------- 刻面石的着色器
// 石头是凸多面体，光进去以后在里面怎么弹、从哪个刻面出来，拿刻面平面直接算（Guy & Soler 2004 的路子，不用 BVH）。
// 花形、心形这些凹的，是几块一样的凸块镜面对称拼起来的（MIRRORS）：只算第一块，光走到块与块的分界就翻进隔壁那块。
// 红绿蓝三束各用自己的折射率一起走，出射时分开就是火彩；每到一个刻面按菲涅耳分一份折出去取环境光，剩下的反回来接着走，
// 全反射就整束反回来。颜色走比尔-朗伯吸收，和 Blender 那边的体积吸收同一套数。
// 双折射大的（≥ BIREF_AT，碧玺往上）每束再劈成寻常光、非常光两束各走一遍，各占一半；小的看不出来，不花这份力气。
// 寻常光各向同性，折射率 n_o。非常光照一轴晶走（见 eWave、rayDir）：它的折射率跟着在晶体里的方向变，能量走的方向（光线）
// 跟波法线不在一条线上，光轴斜着时就算正着进去也偏开几度（走离），透过台面看底下的棱就是两套——锆石和钻石一眼分开靠的就是这个。
// 库里 ior 是 n_o、n_e 的平均，biref 是差的绝对值，sign 是光性：+1 正光性 n_e > n_o（锆石、金红石），−1 负光性（方解石、碧玺）。
// 光轴往哪是 axis（"x"、"y"、"z"，不写是 x），多色性和双影读的是同一根。
// 二轴晶（橄榄石、榍石、透辉石、白铅矿、水铝石……）按一轴晶近似：光轴取锐角等分线，正负照它自己的光性。正光性 n_β 挨着 n_α，
// 就当 n_o ≈ n_α ≈ n_β、n_e = n_γ；负光性 n_β 挨着 n_γ，反过来。
// ponytail: 2V 小的（白铅矿 8–9°、榍石 17–40°）几乎就是一轴晶；2V 近 90° 的（橄榄石 82–90°、水铝石 84–86°）n_β 夹在正中，
// 两束都偏开，这里只偏一束，偏多少差不多、往哪偏不对。要真的做得按 n_α、n_β、n_γ 解双轴的波法线面（Born & Wolf §15.3），库里先补这三个数；
// 带多色性的二轴晶，pleo 第一个当成沿锐角等分线的也是近似
// 多色性（坦桑石、堇青石、红柱石、紫锂辉石、方柱石、蓝锥矿）：振动方向沿石头 x、y、z 三根轴的光各有各的吸收；一束光往 d 走，
// 振动在跟 d 垂直的平面里，吸收取两个垂直方向的平均 ½Σσᵢ(1−dᵢ²)。光在石头里往哪走，颜色就偏哪边，转着看会变。
// 一轴晶 pleo 写成 [沿 c 的, 垂直 c 的, 垂直 c 的]，第一个落在 axis 那根轴上，后两个顺着轮下去。c 轴默认放在 x 上（台面跟 c 轴平行，切的人这样取色）；
// 照切工行的惯例改了的：莫桑石、锆石台面垂直光轴（压双影），浅色碧玺台面垂直光轴（取颜色深的寻常光），西瓜碧玺是横切 c 轴的片，
// 锂辉石照默认 c 在 x 上，躺在台面里：生长管顺 c 长，真料里看得见管子的都是顺长条横着切的，颜色跟管子同一根轴。
//   近 c 振动的那束几乎无色（pleo 第一个），正着看只剩一半颜色、长条两头最浓，这是真的；正面淡的那份用 faceK 补：刻面三根振动方向的吸收一起乘它，比例不动。
//   不分振动方向的（蛋面的 sigA、导出模型）取三根轴平均，不乘它，跟 c 竖着时一样。
// 分色（双色三色碧玺、西瓜碧玺、紫黄晶、彩虹萤石……）：石头里分几块颜色，一段直路走过几块，就把每块里走的长度乘那块的吸收加起来。
// 条带沿 x 排（对半、三段、条纹），芯皮是绕 z 的一圈圈；分界可以利落，也可以晕开（分界两边一段斜坡，积分照样算得出来）。
// 半透明（日长石）：走过一段路，有一份光被细小的包体散开，换成棚顶照进来、走过一段体色的光。
// 包体：日长石里铺着铜片、赤铁矿片，每一小格里随机放一片，片子几乎互相平行，转到镜面方向就一齐闪；
// 锂辉石里顺着 c 轴的透明生长管就是「拉丝」：管壁把光反到一圈锥面上，锥面扫过棚里的灯，一条条细线跟着亮暗（见 tube）。
// 包体只跟着绿那一束走前三段，省力气。
// 发晶里的金红石针（RUTILE）不一样：每根自己的方向，长得能穿过整颗石头，不能一格一根。开页时摆好一张针的清单（最多 64 根），
// 光在石头里每走一段（倒影里那几段也算）都看擦过哪根；针也把光反到一圈锥面上，锥面扫过灯的那几根亮成金线。
// 幽灵水晶的影子（PHANTOM）在 phantom.js，跟蛋面共用。
const VERT = /* glsl */`
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vCam;
#ifdef MESH
attribute float fid; varying float vF;
#endif
void main() {
  vPos = position;
  vNormal = normal;
#ifdef MESH
  vF = fid;
#endif
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */`
uniform mat4 modelMatrix;
uniform highp sampler2D planes;
uniform int nPlanes;
uniform samplerCube env;
#ifdef PHOTO_GLARE
uniform float paperFill;
#endif
uniform vec3 iors;
#ifdef SPLIT
uniform vec3 iorS[SPLIT];   // 火彩分份：第 s 份的红绿蓝三个折射率（见 bands）
#endif
uniform float biref;   // n_e − n_o，带正负（光性）
#ifdef BIREF
// 非常光（一轴晶）。K 是波矢，以真空波数为单位（|K| 就是顺着它那个方向的折射率）。非常波那一支的波法线面：
// (K·c)²/n_o² + (|K|² − (K·c)²)/n_e² = 1，写成 KᵀAK = 1，A = I/n_e² + (1/n_o² − 1/n_e²) c cᵀ（c 是光轴）。
// 顺着光轴 |K| = n_o，垂直光轴 |K| = n_e。光线（能量、群速度）沿这张面的法线：S ∝ ∇(KᵀAK) ∝ AK。
// 出处：Born & Wolf《光学原理》第 7 版第 15 章（§15.2 波法线面与光线面、§15.3 一轴晶）；Yariv & Yeh《Optical Waves in Crystals》第 4 章。
// 过一个面（进石头、在刻面上反射）切向分量连续：K = k_t + q·m，m 是新那束去的那一侧的单位法线。代进去是 q 的一元二次
// a·q² + 2b·q + c = 0，a = mᵀAm，b = k_tᵀAm，c = k_tᵀAk_t − 1。S·m ∝ b + a·q，光线往 m 那侧走的是 + 号那个根：
// 进石头 m 朝里，取到折进去的那束；刻面上反射 m 也朝里（−M），− 号那个根就是打过来的那束自己。
uniform vec3 cAx;
bool eRay = false;   // trace 这一遍走的是非常光
vec3 nE;             // 非常光的 n_e，红绿蓝各一个；n_o 照旧从 trace 的 n 进来
mat3 eA(float no, float ne) { return mat3(1.0 / (ne * ne)) + (1.0 / (no * no) - 1.0 / (ne * ne)) * outerProduct(cAx, cAx); }
vec3 eWave(vec3 kt, vec3 m, float no, float ne) {
  mat3 A = eA(no, ne); vec3 Am = A * m;
  float a = dot(m, Am), b = dot(kt, Am), c = dot(kt, A * kt) - 1.0;
  return kt + m * (-b + sqrt(max(b * b - a * c, 0.0))) / a;
}
vec3 rayDir(vec3 K, float no, float ne) { return normalize(eA(no, ne) * K); }
vec3 eLen(vec3 K, float no, float ne) { vec3 u = normalize(K); return u * inversesqrt(dot(u, eA(no, ne) * u)); }   // 同一个波法线方向，换一组 n_o、n_e 的波矢
// 三色走一条路的（PAT、MESH）：非常光也让红蓝两束跟着中间那束的波法线和光线走，各自的 |K| 留着，出去那一下照样各折各的
#define ESYNC if (eRay) { K[0] = eLen(K[1], n[0], nE[0]); K[2] = eLen(K[1], n[2], nE[2]); d[0] = d[1]; d[2] = d[1]; }
// 光在刻面 M（朝外）上反回来：寻常光镜面反射；非常光切向分量不变、换成往回走的那个根。
// ponytail: 反射时寻常光、非常光会互相转换（各分几成看振动方向跟面怎么摆），这里不做，各走各的一路到底；要做得每反一次劈成两束，弹 n 次就是 2^n 条路
#define BOUNCE(k, M) if (eRay) { K[k] = eWave(K[k] - dot(K[k], M) * M, -(M), n[k], nE[k]); d[k] = rayDir(K[k], n[k], nE[k]); } else d[k] = reflect(d[k], M)
#else
#define BOUNCE(k, M) d[k] = reflect(d[k], M)
#endif
uniform vec3 sigX, sigY, sigZ;   // 振动沿 x、y、z 的光每厘米吸收多少（红绿蓝各一份）
uniform float unit;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vCam;

vec3 toWorld(vec3 d) { return normalize(mat3(modelMatrix) * d); }
float sLod = 0.0;   // 四周的光取哪一级：平常取最锐那一级，碰过磨砂面取糊的（FROST）
#ifdef OBSTRUCT
// 遮挡（obstruction，head shadow）：台面朝人看石头时，从石头出来、朝着看的人那一片方向的光被人的头和相机挡住，那一片是暗的。
// 多大：人隔明视距离 25 厘米看，头宽 16 厘米，半角 18°；手机微距隔 8–10 厘米拍，机身宽 7.5 厘米，半角 21–25°，拿手机的手还在旁边。照手机微距取 25°，边上 22°–28° 慢慢过渡（棚顶那块灯离相机方向 3°–24°，整块挡住）
uniform float obC;
// OBW、OBK：交界宽多少（余弦）、挡着的那片还剩几成；宝石册给画线的亭部星开的是镜头孔那么大（见 facetedMat 那行）
float obs(vec3 t) { vec3 c = normalize(vCam - vPos);
#ifndef OBW
#define OBW 0.02
#define OBK 0.0
#endif
  return 1.0 - (1.0 - OBK) * smoothstep(obC - OBW, obC + OBW, dot(t, c));
}
#define SKY(t) (textureLod(env, toWorld(t), sLod) * obs(t))
#else
#define SKY(t) textureLod(env, toWorld(t), sLod)
#endif
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }

#ifdef ZONES
uniform vec3 zS[18];    // 每一块的吸收
uniform float zB[17];   // 分界：条带是 x 上的位置，芯皮是离 z 轴的半径（厘米）
uniform int nZ;         // 一共几块
uniform float zW;       // 分界晕开多宽（厘米）；0 是利落的一刀
float ramp(float x) {   // 晕开的台阶，从 −∞ 积到 x
  if (zW < 1e-5) return max(x, 0.0);
  float h = 0.5 * zW;
  return x <= -h ? 0.0 : x >= h ? x : (x + h) * (x + h) / (2.0 * zW);
}
#if ZONES == 1
float zoneDepth(vec3 o, vec3 d, float T, int k, vec3 Z[18]) {   // 条带：每块一个值（吸收或者发光），这段路上积起来有多少
  float s0 = o.x, v = d.x;
  if (abs(v) < 1e-4) {   // 顺着分界走：整段都在 s0 那一点的颜色里
    float s = Z[0][k];
    for (int i = 0; i < 17; i++) {
      if (i >= nZ - 1) break;
      s += (Z[i + 1][k] - Z[i][k]) * (zW < 1e-5 ? step(zB[i], s0) : clamp((s0 - zB[i]) / zW + 0.5, 0.0, 1.0));
    }
    return s * T;
  }
  float s1 = s0 + v * T, I = Z[0][k] * (s1 - s0);
  for (int i = 0; i < 17; i++) {
    if (i >= nZ - 1) break;
    I += (Z[i + 1][k] - Z[i][k]) * (ramp(s1 - zB[i]) - ramp(s0 - zB[i]));
  }
  return I / v;
}
#else
float chord(vec3 o, vec3 d, float T, float R) {   // 这段路有多长在离 z 轴 R 以内
  float a = dot(d.xy, d.xy), b = dot(o.xy, d.xy), c = dot(o.xy, o.xy) - R * R;
  if (a < 1e-8) return c < 0.0 ? T : 0.0;
  float h = b * b - a * c;
  if (h <= 0.0) return 0.0;
  h = sqrt(h);
  return max(0.0, min((-b + h) / a, T) - max((-b - h) / a, 0.0));
}
float zoneDepth(vec3 o, vec3 d, float T, int k, vec3 Z[18]) {   // 芯皮：第 0 块是芯，最后一块是皮
  float I = Z[nZ - 1][k] * T;
  for (int i = 0; i < 2; i++) {
    if (i >= nZ - 1) break;
    float L = zW < 1e-5 ? chord(o, d, T, zB[i])
      : (chord(o, d, T, zB[i] - 0.5 * zW) + chord(o, d, T, zB[i]) + chord(o, d, T, zB[i] + 0.5 * zW)) / 3.0;
    I += (Z[i][k] - Z[i + 1][k]) * L;
  }
  return I;
}
#endif
#endif

#ifdef FLUOR
#ifdef ZONES
uniform vec3 zF[18];    // 每一块每厘米发多少光
#else
uniform vec3 fl;        // 紫外灯下每厘米发多少光
#endif
#endif

#ifdef HAZE
uniform vec3 haze;      // 每厘米有几成光被散开（红绿蓝各一份：细片的瑞利散射蓝的散得多，透过去的光就偏橙黄）
uniform vec3 hazeL;     // 散开以后朝眼睛来的光：棚顶照进来的光，走过一段体色
#endif

#ifdef GLITTER
${GLITTER_GLSL}
#endif

#ifdef SILK
uniform vec4 sP;        // 一格多大（厘米）、管子半径（厘米）、几成的格里有管、一截多长（厘米）
uniform float sGain;    // 管子反光多亮
uniform float sDot;     // 1：高温烧过（刚玉），管子断成一串细点（断丝）；0：完整的针
uniform vec4 sO;        // 针挡住的那份光怎么走：镜反几成（照棚里的光，随角度闪）、折到大角度散开几成（乳光，见 facetedMat 的 silkOptics）、合起来挡掉几成；
                        // w：一根根的起伏留几成（见 trace 里丝那段）
// 断丝：高温下金红石溶回刚玉，没溶完的缩成一串小滴留在原来针的位置上。估：滴的直径是针径的七成，
// 滴距是滴径的四倍上下（每格各自挪一点），两成的位置上已经溶没了。一个像素里滴只占针长的两成、粗细七成，散光合起来约是完整的针的一成多：
// 丝绒那层柔光淡下去，石头更透。滴距比一个像素还细时，按占的几成算（平均），不然一闪一闪
float dotted(vec3 p, vec3 d, vec3 A, float px, float seed) {
  float rd = 0.7 * sP.y, L = 6.0 * sP.y;
  float x = dot(p, A) / L + seed, j = floor(x), ctr = j + 0.5 + 0.3 * (hash13(vec3(j, seed, 1.3)) - 0.5);
  float pa = px / max(sqrt(max(0.0, 1.0 - dot(d, A) * dot(d, A))), 0.2) / L;   // 一个像素顺着管子占几个粒距
  float one = step(hash13(vec3(j, seed, 4.7)), 0.8) * clamp((rd / L - abs(x - ctr)) / pa + 0.5, 0.0, 1.0);
  return 0.7 * mix(one, 0.8 * 2.0 * rd / L, smoothstep(0.5, 2.0, pa));
}
// 一组管子顺着台面里的 A =（cos θ, sin θ, 0）；在跟它垂直的平面上一格格走，一路上擦过的都算：返回第一根在哪（厘米），w 是这一路上
// 针占这个像素几成的总和（到 3 就不走了）。针比像素窄得多，一根只占一个像素的一两成，几根叠起来才看得出；只取第一根的话，像素大的小图里丝会少算。
// SILK 是有几组：金绿宝石这类一组（顺着 c 轴的管），石榴石两组，红蓝宝石的金红石丝三组，彼此差 60°
float silk(vec3 o, vec3 d, float T, float px, float th, out float w) {
  w = 0.0;
  if (sP.z <= 0.0) return -1.0;
  vec3 A = vec3(cos(th), sin(th), 0.0), B = vec3(-A.y, A.x, 0.0);
  vec2 p = vec2(dot(o, B), o.z) / sP.x, v = vec2(dot(d, B), d.z);
  if (dot(v, v) < 1e-6) return -1.0;
  vec2 c = floor(p), sd = sign(v), inv = 1.0 / max(abs(v), vec2(1e-6));
  vec2 tMax = (sd * (c - p) + max(sd, 0.0)) * inv;
  float Tc = T / sP.x, r = sP.y / sP.x, rw = max(r, 0.5 * px / sP.x), first = -1.0;
  for (int i = 0; i < 64; i++) {   // 刚玉的格 0.1 毫米，一段路六七毫米要走六十来格
    vec3 c3 = vec3(c, 0.5 + 3.7 * th);
    if (hash13(c3) < sP.z) {
      vec2 ctr = c + 0.25 + 0.5 * hash33(c3 + 5.1).xy;
      float t = dot(ctr - p, v) / dot(v, v);
      vec2 q = p + v * t - ctr;
      if (t > 0.0 && t < Tc && dot(q, q) < rw * rw) {
        float x = dot(o + d * (t * sP.x), A) / sP.w + 9.0 * hash13(c3 + 2.9), k = floor(x);   // 一根管子断成一截一截：一截里针占前面一段，长短各不一样
        if (hash13(vec3(c, k)) < 0.55 && x - k < 0.5 + 0.5 * hash13(vec3(c, k + 0.37))) {
          float wi = r / rw * (0.35 + 0.65 * hash13(c3 + 8.3));   // 粗细各不一样，亮的暗的都有
          if (sDot > 0.0) wi *= dotted(o + d * (t * sP.x), d, A, px, 17.0 * hash13(c3 + 3.3));   // 断丝：打在两滴之间就穿过去
          if (wi > 0.0) { w += wi; if (first < 0.0) first = t * sP.x; if (w >= 3.0) break; }
        }
      }
    }
    if (min(tMax.x, tMax.y) > Tc) break;
    if (tMax.x <= tMax.y) { c.x += sd.x; tMax.x += inv.x; } else { c.y += sd.y; tMax.y += inv.y; }
  }
  return first;
}
// 一段路（真的厘米）上针按占的几成平均下来是多少：投到跟针垂直的平面上，路扫过 2r 宽的一条，每格平均 fill 根管，
// 管里有针的那几截占 0.55 × 0.75，粗细平均 0.675；断丝再乘一滴滴占的那份（dotted 分不出一滴滴时的值）。跟像素多大无关
float silkMean(vec3 d, float T, float th) {
  float c = dot(d, vec3(cos(th), sin(th), 0.0));
  return sP.z * 2.0 * sP.y * T * sqrt(max(0.0, 1.0 - c * c)) / (sP.x * sP.x) * 0.55 * 0.75 * 0.675 * (sDot > 0.0 ? 0.7 * 0.8 * 1.4 / 6.0 : 1.0);
}
// 光照到圆管上，顺着管子的分量不变、横着的分量镜反，所以能反进眼睛的光，都来自跟视线和管子夹角一样的那一圈锥面
vec3 silkLight(vec3 d, float th) {
  vec3 A = vec3(cos(th), sin(th), 0.0), B = vec3(-A.y, A.x, 0.0);
  float ca = dot(d, A), sa = sqrt(max(0.0, 1.0 - ca * ca));
  vec3 L = vec3(0.0);
  for (int j = 0; j < 8; j++) {
    float ph = 0.7853982 * (float(j) + 0.5);
    L += textureLod(env, toWorld(ca * A + sa * (cos(ph) * B + sin(ph) * vec3(0.0, 0.0, 1.0))), 2.0).rgb;
  }
  return L / 8.0;
}
#ifdef TUBE
// 透明的生长管（锂辉石、海蓝宝的雨，见 fluid.js）。反回来的光直接取棚里那个方向（跟 silkLight 一样不再在刻面上折）
vec3 tubeSeen(vec3 x, vec3 r) { return textureLod(env, toWorld(r), 0.0).rgb; }
${TUBE_GLSL}
#endif
#endif

#ifdef RUTILE
${NEEDLE_GLSL}
// 圆柱反光：反进眼睛的光来自跟视线和针夹角一样的那一圈锥面。正对眼睛那一侧的柱面在像素里占得宽，
// 绕锥面离「原路反回去」那个方向 φ，柱面上对应的那条占 cos(φ/2) 那么宽。细针在一个像素里就是整圈的平均。
// 粗到几个像素的针，柱面上每一条只反锥面上的一个方向（偏离正中 ψ 的地方反 φ = 2ψ）：灯落在锥面哪儿，针身上那一条就亮，
// 是一根圆的金丝，不是一条扁带子。
// 灯一盏盏单算（从台面折进来，跟蛋面的丝一个算法）：锥面扫过哪盏灯，那根针就亮成一条金线；环境图糊开的灯画不出这么利落的明暗。
// 不对着灯的针，只被石头里四下乱跑的光照着（刻面石里头是亮的，不是外面那片黑），是暗暗的金褐。
uniform vec4 lt[18];   // 灯：方向（世界坐标）、角半径（弧度）
uniform vec3 lc[18];   // 灯的照度
uniform int nLt;
uniform float ior;
vec3 needleLight(vec3 d, vec3 A, vec3 h) {
  float ca = dot(d, A), sa = max(sqrt(max(0.0, 1.0 - ca * ca)), 0.15);
  vec3 B = -normalize(d - ca * A), C = cross(A, B);   // B：原路反回去；C 是 φ 增大的那边
  float thick = clamp(h.y - 1.0, 0.0, 1.0), ps = asin(h.x), cp = cos(ps), dp = 2.0 * h.z / max(cp, 0.2);   // 这个像素在柱面上占多大一段 φ
  vec3 L = vec3(0.0);
  mat3 toObj = transpose(mat3(modelMatrix));
  for (int i = 0; i < 18; i++) {
    if (i >= nLt) break;
    vec3 lo = normalize(toObj * lt[i].xyz);
    if (lo.z <= 0.0) continue;
    vec3 u = -refract(-lo, vec3(0.0, 0.0, 1.0), 1.0 / ior);   // 石头里朝灯的方向
    float s = sqrt(lt[i].w * lt[i].w + 0.0006), x = dot(u, A) - ca;   // 灯的大小，加上针不是正圆柱（约 1.4°）
    float ph = atan(dot(u, C), dot(u, B)), g = exp(-0.5 * x * x / (s * s));
    float avg = cos(0.5 * ph) / (1.2732 * 2.5066 * s * sa);
    float s2 = sqrt(s * s + sa * sa * dp * dp), y = sa * (ph - 2.0 * ps);
    float one = exp(-0.5 * y * y / (s2 * s2)) / (6.2832 * s * s2);
    L += lc[i] * g * mix(avg, one, thick);
  }
  // 棚里的光（棚顶那层柔光、几块柔光）也映在针上：沿反光那一圈锥面取几处环境，细针取平均，粗针按针身上的位置取一处。
  // 灯单里的灯上面已经算过，这里封顶，免得同一块柔光算两遍。朝上的针映到棚顶是亮金，朝下的映到黑丝绒是暗的，一根根才不一样。
  vec3 E = vec3(0.0); float ws = 0.0;
  for (int k = -2; k <= 2; k++) {
    float ph = mix(1.1 * float(k), 2.0 * ps, thick), wk = mix(cos(0.55 * float(k)), k == 0 ? 1.0 : 0.0, thick);
    E += wk * textureLod(env, toWorld(ca * A + sa * (cos(ph) * B + sin(ph) * C)), 3.0).rgb; ws += wk;
  }
  return rGain.x * L + 1.5 * min(E / ws, vec3(1.0)) + rGain.y * rCol * hazeL * mix(1.0, 1.2732 * cp, thick);   // hazeL 是石头里四下乱跑的光，圆针边上暗些
}
#endif

#ifdef PHANTOM
#ifndef RUTILE
uniform vec4 lt[18];
uniform vec3 lc[18];
uniform int nLt;
uniform float ior;
#endif
${PHANTOM_GLSL}
#endif

#ifdef HAIR
uniform float hG;   // 毛照着石头里四面来的光，多亮
${HAIR_GLSL}
#endif
#ifdef GLITTER
#if !defined(RUTILE) && !defined(PHANTOM)
uniform float ior;
#endif
// 片子是金属薄片，只镜反：反出去的方向从台面折出去看棚（环境图最清楚那级，灯、柔光布上透出的亮斑都画在里面），落在亮斑上的那几片才一下亮成金属色；
// 对着镜头孔、暗布的就是暗的，真日长石不对着灯时片子是暗的。片子几乎平行，视线在一片刻面里变得慢，亮的是一块一起亮，转着看这块跟着走。
// 朝下的、从台面出不去的（全反射）只映着棚里糊开的光，压暗
vec3 glitterLight(vec3 rd) {
  vec3 out_ = refract(rd, vec3(0.0, 0.0, -1.0), ior);
  if (rd.z > 0.0 && dot(out_, out_) > 0.0) return textureLod(env, toWorld(out_), 0.0).rgb;
  return 0.12 * min(textureLod(env, toWorld(rd), 3.0).rgb, vec3(1.0));
}
#endif

float fresnel(float ci, float ct, float n1, float n2) {
  float rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  float rp = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci);
  return 0.5 * (rs * rs + rp * rp);
}
#ifdef FISS
${FISS_GLSL}
#endif
#ifdef SYNTH
${SYNTH_GLSL}
#endif
#ifdef COAT
${COAT_GLSL}
#endif

#ifdef MIRRORS
// 花形石头只装了第一块的刻面；mir 是它的两面镜（过 z 轴的竖面，n 朝块外），心形只有一面。
// F 把石头里的一点翻回第一块；光在第一块里走，碰到镜面就是走进了隔壁那块：F 跟着翻一下，接着走，不反光不折光。
uniform vec2 mir[2];
uniform int nMir;
mat2 refl2(vec2 m) { return mat2(1.0) - 2.0 * outerProduct(m, m); }
mat2 fold(vec2 p) {
  mat2 F = mat2(1.0);
  for (int i = 0; i < 12; i++) {
    vec2 q = F * p;
    if (dot(q, mir[0]) > 1e-7) F = refl2(mir[0]) * F;
    else if (nMir > 1 && dot(q, mir[1]) > 1e-7) F = refl2(mir[1]) * F;
    else break;
  }
  return F;
}
// 从 o 往 d 走（都是整颗石头里的坐标），走多远碰到真的刻面；hn 是那个刻面朝外的法线
float exitT(vec3 o, vec3 d, inout mat2 F, out vec3 hn) {
  float T = 0.0;
  hn = vec3(0.0, 0.0, 1.0);
  for (int j = 0; j < 10; j++) {
    vec2 pxy = F * (o.xy + d.xy * T), vxy = F * d.xy;
    vec3 p = vec3(pxy, o.z + d.z * T), v = vec3(vxy, d.z);
    float tmin = 1e4;
    vec3 n = vec3(0.0, 0.0, 1.0);
    for (int i = 0; i < 1024; i++) {
      if (i >= nPlanes) break;
      vec4 P = texelFetch(planes, ivec2(i, 0), 0);
      float den = dot(P.xyz, v);
      if (den > 1e-6) { float t = max(P.w - dot(P.xyz, p), 0.0) / den; if (t < tmin) { tmin = t; n = P.xyz; } }
    }
    float tm = 1e4;
    int w = -1;
    for (int m = 0; m < 2; m++) {
      if (m >= nMir) break;
      float den = dot(mir[m], vxy);
      if (den > 1e-6) { float t = max(-dot(mir[m], pxy), 0.0) / den; if (t < tm) { tm = t; w = m; } }
    }
    if (w < 0 || tm >= tmin) { hn = vec3(transpose(F) * n.xy, n.z); return T + tmin; }
    T += tm;
    F = refl2(w == 0 ? mir[0] : mir[1]) * F;
  }
  return T;
}
#ifdef EDGE
// 亭部的棱：抛光把两面交的那道棱磨圆了一点，法线从这一面慢慢转到隔壁那一面。磨圆的半径各处差不多，棱宽就跟两面差的角度走：差得多的宽，几乎共面的细到看不见。p、n 是第一块里的点和那一面；
// 棱就是这一面跟别的图案面（连同隔着镜面翻过来的）交的线，给回线在像素里占几成、隔壁是哪一面（nb）；隔着凹口够不着的面不算。
// 跟腰下那圈陡面交的那道不画：它在腰底下，只隔着靠腰那圈陡的冠部看得到，每块冠部把它折到不同的地方，一道成了顺着轮廓的一圈圈环，几十微米的线这样斜着看早糊没了。
// px 是一个像素落在这一面上多宽：线在像素里占几成就亮几成（隔着陡的冠部看，一个像素盖住好几根线，按占的几成淡下去，不再一根根锯齿）
uniform float eW, eG;
float edgeCover(vec3 p, vec3 n, float px, out vec3 nb) {
  float best = 0.0;
  for (int i = 0; i < 1024; i++) {
    if (i >= nPlanes) break;
    vec4 P = texelFetch(planes, ivec2(i, 0), 0);
    for (int m = 0; m < 3; m++) {
      if (m > nMir) break;
      vec3 Q = m == 0 ? P.xyz : vec3(refl2(mir[m - 1]) * P.xy, P.z);
      float c = dot(Q, n), d = (P.w - dot(Q, p)) / sqrt(max(1.0 - c * c, 1e-8)), w = eW * clamp(acos(min(c, 1.0)) / 0.3, 0.3, 1.6), v = clamp((min(d + px, w) - max(d - px, -w)) / (2.0 * px), 0.0, 1.0);
      if (c < 1.0 - 1e-5 && d > -1e-5 && Q.z < -0.45 && v > best) { best = v; nb = Q; }
    }
  }
  return best;
}
#endif
#endif

#ifdef MESH
// 凹的刻面石（刻面都是凸多边形）一面一面认：光从 p 往 d 走，朝外的刻面都求交，交点落在这块多边形里头才算，取最近的。
// 落在里头：点在这面所有边面（mEdge）的里侧。
// 从瓣缝的凹口出去、还会钻进隔壁那瓣的光不管，当它出去了（跟镜面折叠一样）。
uniform highp sampler2D mEdge; varying float vF;
#ifdef FROST
#define FLOD 6.0   // 磨砂面：毛面把光往四下散，看见的是糊开的棚。512 见方的棚往下第 6 级（一格约十一度，再双线性糊一层），锐的倒影、灯的亮边都化开
float lod0() { return texelFetch(planes, ivec2(int(vF + 0.5), 1), 0).z * FLOD; }   // 这一像素落在磨砂面上：反的、透进去的都散开了
#endif
float meshHit(vec3 p, vec3 d, out int fi) {
  float tmin = 1e4, tb = 1e4; int fb = 0; fi = -1;
  for (int i = 0; i < 1024; i++) {
    if (i >= nPlanes) break;
    vec4 P = texelFetch(planes, ivec2(i, 0), 0);
    float den = dot(P.xyz, d), t = (P.w - dot(P.xyz, p)) / den;
    if (den <= 1e-6 || t <= 1e-5) continue;   // 背着走的、刚出发的那面不算
    if (t < tb) { tb = t; fb = i; }   // 擦着棱角过、数值上哪块都没落进去时的退路：最近那张平面
    if (t >= tmin) continue;
    vec3 q = p + d * t;
    vec2 r = texelFetch(planes, ivec2(i, 1), 0).xy;
    bool ok = true;
    for (int j = 0; j < 16; j++) { if (float(j) >= r.y) break; vec4 E = texelFetch(mEdge, ivec2(int(r.x) + j, 0), 0); if (dot(E.xyz, q) > E.w + 2e-6) { ok = false; break; } }   // 一面最多 16 条边（扇形的台面 15 条）
    if (ok) { tmin = t; fi = i; }
  }
  if (fi < 0) { fi = fb; tmin = tb; }
  return tmin;
}
#endif

vec3 trace(vec3 I, vec3 N, vec3 n, float px, out vec3 Fin) {
  vec3 o[3];
  vec3 d[3];
  vec3 thr, acc = vec3(0.0);
  float ci = -dot(I, N);
#ifdef COAT
  vec3 Tin;
#endif
#ifdef BIREF
  vec3 K[3];
#endif
  for (int k = 0; k < 3; k++) {
    d[k] = refract(I, N, 1.0 / n[k]);
    o[k] = vPos;
    Fin[k] = fresnel(ci, -dot(d[k], N), 1.0, n[k]);
#ifdef BIREF
    // ponytail: 非常光的菲涅耳拿 |K| 当等效折射率套各向同性的式子，不分振动方向；真的透过率跟偏振和光轴怎么摆有关，差几个百分点，只在掠射附近差得多
    if (eRay) { K[k] = eWave(I - dot(I, N) * N, -N, n[k], nE[k]); d[k] = rayDir(K[k], n[k], nE[k]); Fin[k] = fresnel(ci, -dot(K[k], N) / length(K[k]), 1.0, length(K[k])); }
#endif
#ifdef COAT
    if (N.z < PAV) { vec2 RT = coatRT(vPos, 1.0, n[k], ci, k); Fin[k] = RT.x; Tin[k] = RT.y; }   // 从外面看到镀了膜的亭部：反的、透进去的照膜算，钛吃掉剩下的
#endif
  }
  thr = 1.0 - Fin;
#ifdef COAT
  if (N.z < PAV) thr = Tin;
#endif
#ifdef FROST
  sLod = lod0();
#endif
#if defined(PAT) || defined(MESH)
  // 三色走中间那色的路（一面一面认的也是：交点只算一回），只在出去那一下各折各的（火彩留着）：进来那一下就分开的话，几次反射以后三色落到不同的刻面、映到棚里不同的地方，
  // 腰边细刻面多，一个像素只取一条光路，就成了一片红蓝白的碎点；真石头里一个像素里的光路连成片，看到的是成块的火彩
  d[0] = d[1]; d[2] = d[1];
#ifdef BIREF
  ESYNC;
#endif
#endif
#ifdef EDGE
  float eC = 0.0;   // 棱占几成（第一下碰到图案面时算）
#endif
#ifdef MIRRORS
  mat2 F[3];
  F[0] = fold(vPos.xy); F[1] = F[0]; F[2] = F[0];
#endif
  for (int b = 0; b < BOUNCES; b++) {
    if (max(thr.r, max(thr.g, thr.b)) < 0.01) break;
    vec3 tmin = vec3(1e4);
    vec3 hitN[3];
    hitN[0] = N; hitN[1] = N; hitN[2] = N;
#ifdef MIRRORS
    for (int k = 0; k < 3; k++) { mat2 Fk = F[k]; vec3 hn; tmin[k] = exitT(o[k], d[k], Fk, hn); F[k] = Fk; hitN[k] = hn; }
#elif defined(MESH)
    int hitF;   // 带着 PAT：三束走同一条路，交点算一回
    tmin = vec3(meshHit(o[1], d[1], hitF));
    hitN[1] = texelFetch(planes, ivec2(hitF, 0), 0).xyz; hitN[0] = hitN[1]; hitN[2] = hitN[1];
#ifdef FROST
    bool fr = texelFetch(planes, ivec2(hitF, 1), 0).z > 0.5;
#endif
#else
    for (int i = 0; i < 1024; i++) {
      if (i >= nPlanes) break;
      vec4 P = texelFetch(planes, ivec2(i, 0), 0);
      for (int k = 0; k < 3; k++) {
        float den = dot(P.xyz, d[k]);
        if (den > 1e-6) {
          float t = max(P.w - dot(P.xyz, o[k]), 0.0) / den;
          if (t < tmin[k]) { tmin[k] = t; hitN[k] = P.xyz; }
        }
      }
    }
#endif
#if defined(GLITTER) || defined(SILK)
    if (b < 3) {
      vec3 s0 = (sigX + sigY + sigZ) / 3.0;
#ifdef GLITTER
      { vec3 rd; float w; float th = glitter(o[1] * unit, d[1], tmin[1] * unit, px * unit, rd, w);   // 片子的大小是真的厘米
        if (th >= 0.0) {
          vec3 lit = glitterLight(rd);
#ifdef HAZE
          lit += 0.2 * min(haze.g, 1.0) * hazeL;   // 半透明的身子里，片子还映着四下散开的光：暗暗的红褐、铜褐，比身子暗
#endif
          // 封顶封在这个像素收到多少上：亮斑比布亮几百倍，不封就冲成白的，看不出金橙、铜粉；比像素小的片子对着灯也还是一粒亮点（远看、小图里就靠它读出是日长石）
          acc += thr * exp(-s0 * th) * gCol * min(w * lit, vec3(4.0));
          thr *= 1.0 - w;   // 金属片不透光，透光看是一片片暗影
        } }
#endif
#ifdef TUBE
      if (sP.z > 0.0) { vec3 lit = vec3(0.0); float pass = 1.0, ts = tube(o[1] * unit, d[1], tmin[1] * unit, px * unit, iors.y, lit, pass);
        if (ts >= 0.0) { acc += thr * exp(-s0 * ts) * lit; thr *= pass; } }   // 生长管是透明的：只加管壁反回来的光，挡掉的就是反走的那份
#elif defined(SILK)
      if (sP.z > 0.0) for (int j = 0; j < SILK; j++) {   // 针的大小都是真的厘米：走之前把模型里的路换成真的
        float a = 3.1415927 * float(j) / float(SILK), w, T = tmin[1] * unit, ts = silk(o[1] * unit, d[1], T, px * unit, a, w);
        // 一根针只占一个像素的一两成，而真看一颗石头时眼睛一下看到的那一小块比这里一个像素大得多，好几百根针混在一起：
        // 散开的那份按平均算（silkMean），一根根的只留 sO.w 那么多起伏，放大了才隐约看得出短针。镜反那份也一样，棚里的灯比棚顶亮得多，反着灯的那几根还是会闪一下。
        // 粗得眼睛看得见的管（绿柱石、碧玺的生长管，几十微米粗）sO.w 是 1，一根根照画
        float W = max(silkMean(d[1], T, a) + sO.w * (w - silkMean(d[1], T, a)), 0.0), ext = 1.0 - exp(-W);
        vec3 at = exp(-s0 * (ts >= 0.0 ? ts : 0.5 * T));
        acc += thr * at * ext * (sO.y * hazeL + sO.x * sGain * silkLight(d[1], a)); thr *= 1.0 - sO.z * ext;   // 散开的照石头里四下乱跑的光（跟「体」那层同一个），镜反的照锥面上的棚：棚顶匀匀的那片也一样抹匀，只有正反着灯的才亮得过平均，闪一下
      }
#endif
    }
#endif
#ifdef RUTILE
    { float w; vec3 A, h; float tn = needle(o[1], d[1], tmin[1], px, w, A, h);
      if (tn >= 0.0) {
        vec3 s0 = (sigX + sigY + sigZ) / 3.0;
        acc += thr * w * exp(-s0 * tn * unit) * rCol * needleLight(d[1], A, h);
        thr *= 1.0 - w;   // 针不透光
      } }
#endif
#ifdef HAIR
    if (b < 2) hairs(o[1] * unit, d[1], tmin[1] * unit, px * unit, (sigX + sigY + sigZ) / 3.0, hG * hazeL, acc, thr);   // 极细的毛：直接看见的和亭部映一回的
#endif
#ifdef PHANTOM
    phantom(o[1], d[1], tmin[1], px, (sigX + sigY + sigZ) / 3.0 * unit, hazeL, acc, thr);
#endif
#ifdef FISS
    fissure(o[1], d[1], tmin[1], px, n, (sigX + sigY + sigZ) / 3.0, acc, thr);   // 裂隙：交点走中间那色的路，反几成三色各按各的折射率
#endif
#ifdef SYNTH
    if (b < 2) bubbles(o[1], d[1], tmin[1], px, n, (sigX + sigY + sigZ) / 3.0, acc, thr);   // 气泡：跟裂隙一样一路上一个个算；只算直接看到的和亭部反一次的，再往后亭部把几个气泡映成满石头的小点
    float band = bandAvg(o[1], d[1], tmin[1], px);   // 弯曲生长纹：这段路上浓度平均是几倍，三色都照中间那色的路
#endif
    for (int k = 0; k < 3; k++) {
      vec3 M = hitN[k];
      float T = tmin[k];
#ifdef ZONES
      float tau = zoneDepth(o[k], d[k], T, k, zS) * unit;
#else
      vec3 dd = d[k] * d[k];
      float tau = 0.5 * (sigX[k] * (1.0 - dd.x) + sigY[k] * (1.0 - dd.y) + sigZ[k] * (1.0 - dd.z)) * T * unit;
#ifdef SYNTH
      tau *= band;
#endif
#endif
#ifdef FLUOR
      // 这段路上各处发的光，走到段头还剩多少：∫ e·e^{−σs} ds = e·L·(1 − e^{−τ})/τ
#ifdef ZONES
      float em = zoneDepth(o[k], d[k], T, k, zF) * unit;
#else
      float em = fl[k] * T * unit;
#ifdef SYNTH
      em *= band;   // 发光的是同一个铬，跟着浓淡走
#endif
#endif
      acc[k] += thr[k] * em * (tau > 1e-4 ? (1.0 - exp(-tau)) / tau : 1.0);
#endif
      thr[k] *= exp(-tau);
#ifdef HAZE
      float sc = 1.0 - exp(-haze[k] * T * unit);
      acc[k] += thr[k] * sc * hazeL[k];
      thr[k] *= 1.0 - sc;
#endif
#ifdef EDGE
      // 棱是石头里的一道实物，三色都照中间那色的路去找（光进来那一下还没走，从 vPos 起算）：各色各找，色散把一根线错成红蓝两根，腰边一片红蓝闪点
      if (b == 0) {   // 只画光第一下碰到的那面上的棱；反出来的棱一层叠一层，星就糊成一团放射线
#ifdef BIREF
#define D1 d[1]   // 进来那一下的路（这时还没走）：非常光走的是偏开的那条，图案的线跟着错成两套
#else
#define D1 refract(I, N, 1.0 / n[1])
#endif
        if (k == 0) { vec3 d1 = D1, q = vPos + d1 * tmin[1], nb;   // 三色同一条路，算一回
          // 磨圆的棱反光不朝一个方向，把石头里四下乱跑的光（hazeL）散出来一点：暗面上也是一道亮线，跟真石头照片里的网一样。只取那一把方向里看到的光的话，
          // 线跟着四周走，台面朝人时四周多半是亮布，线跟面一样亮就读不出来，遮挡底下又跟着暗成一块。eG 是散出来几成。
          // 视线跟台面法线差 10° 以内全画，24° 以外不画；隔着陡的冠部看，斜着折进去成像有像散，偏离竖直 9° 以内清楚，13° 以外二十来微米的线糊没了（台面朝人从靠腰那圈冠部看进去偏 17.5°、从挨着台面那圈 30° 的冠部看进去偏 13°，宝石册里小小一颗，那圈冠部里折出来的一截截线挤成腰边一排梳齿）
          if (hitN[1].z < -0.45) eC = edgeCover(vec3(F[1] * q.xy, q.z), vec3(F[1] * hitN[1].xy, hitN[1].z), px * abs(dot(d1, N)) / max(abs(dot(d1, hitN[1])), 0.1), nb) * smoothstep(0.9135, 0.9848, -I.z) * smoothstep(0.9744, 0.9877, -d1.z);   // 照描的：只画图案那几面（不到 63°，腰下那圈陡面不算）
        }
        acc[k] += thr[k] * eC * eG * hazeL[k]; thr[k] *= 1.0 - eC;
      }
#endif
      o[k] += d[k] * T;
#ifdef FROST
      // 磨砂面：出去的、反回来的光都散开，没有全反射。出去的那份是隔着毛面看见的四周（糊的、围着外法线）；反回来 FROST 那么多，接着在石头里走，往后看见的四周都是糊的
      if (fr) { sLod = FLOD; acc[k] += thr[k] * (1.0 - FROST) * SKY(M)[k]; thr[k] *= FROST; BOUNCE(k, M); continue; }
#endif
#ifdef BIREF
      // 出去照各向同性的斯涅尔：切向分量连续，非常光的切向分量取波矢的（|k_t| > 1 全反射），入射角和折射率取波法线和 |K|
      vec3 u = eRay ? normalize(K[k]) : d[k];
      float nk = eRay ? length(K[k]) : n[k];
      vec3 t = refract(u, -M, nk);
#else
      vec3 t = refract(d[k], -M, n[k]);
#endif
#ifdef COAT
      if (M.z < PAV) {   // 里面碰到镀了膜的亭部：过没过全反射都照膜算（全反射时透射是 0、反射有钛就小于 1），钛吃掉的不再走
        vec2 RT = coatRT(o[k], n[k], 1.0, dot(d[k], M), k);
        if (dot(t, t) > 0.0) acc[k] += thr[k] * RT.y * SKY(t)[k];
        thr[k] *= RT.x; BOUNCE(k, M); continue;
      }
#endif
      if (dot(t, t) > 0.0) {
#ifdef BIREF
        float F = fresnel(dot(u, M), dot(t, M), nk, 1.0);
#else
        float F = fresnel(dot(d[k], M), dot(t, M), n[k], 1.0);
#endif
        acc[k] += thr[k] * (1.0 - F) * SKY(t)[k];
        thr[k] *= F;
      }
      BOUNCE(k, M);
    }
#if defined(BIREF) && (defined(PAT) || defined(MESH))
    ESYNC;
#endif
  }
  for (int k = 0; k < 3; k++) acc[k] += thr[k] * SKY(d[k])[k];
  return acc;
}

#ifdef BIREF
// 自然光两个偏振各一半：寻常光（n_o = n − biref/2）、非常光（n_e = n + biref/2）各走一遍
vec3 both(vec3 I, vec3 N, vec3 n, float px, out vec3 F) {
  vec3 Fa, Fb, no = n - 0.5 * biref;
  eRay = false; vec3 c = trace(I, N, no, px, Fa);
  eRay = true; nE = n + 0.5 * biref; c += trace(I, N, no, px, Fb);
  F = 0.5 * (Fa + Fb);
  return 0.5 * c;
}
#endif

void main() {
  vec3 N = normalize(vNormal), I = normalize(vPos - vCam);
  float px = 0.5 * length(fwidth(vPos));   // 一个像素在石头上多宽（厘米）：比像素还细的片子和管子按占的几成算，免得一闪一闪
#if defined(SPLIT)
  // 每个通道在自己那段波长里分 SPLIT 份各走一遍，平均起来就是这个通道（每份权重一样，见 bands）；双折射的每份再走两遍
  vec3 col = vec3(0.0), Fin = vec3(0.0), Fs;
  for (int s = 0; s < SPLIT; s++) {
#ifdef BIREF
    col += both(I, N, iorS[s], px, Fs); Fin += Fs;
#else
    col += trace(I, N, iorS[s], px, Fs); Fin += Fs;
#endif
  }
  col /= float(SPLIT); Fin /= float(SPLIT);
#elif defined(BIREF)
  vec3 Fin;
  vec3 col = both(I, N, iors, px, Fin);
#else
  vec3 Fin;
  vec3 col = trace(I, N, iors, px, Fin);
#endif
#ifdef FROST
  sLod = lod0();   // 从外面反的：磨砂面上是糊的
#endif
  vec3 gloss = Fin * SKY(reflect(I, N)).rgb;
#ifdef DARK_GLOSS
  // 黑色刻面石的暗棚保留镜面层次。只收束灯带映满一整个刻面时的白峰。
  float peakGloss = max(gloss.r, max(gloss.g, gloss.b));
  float excessGloss = max(peakGloss - 0.32, 0.0);
  gloss *= (0.32 + excessGloss / (1.0 + 3.0 * excessGloss)) / max(0.32, peakGloss);
#endif
#ifdef PHOTO_GLARE
  // 表面映出的灯箱和经过宝石的折射光分开处理。避免整块台面因直射灯而泛白。
  float flare = max(gloss.r, max(gloss.g, gloss.b));
  gloss *= 0.48 / (1.0 + 6.0 * flare);
  // 半透明的浅色石头也会从内部映出亮棚。进入色调映射前柔化灰白的峰值，
  // 保留低亮度切面和色散的彩色亮点。三通道按同一比例缩放，不重染体色。
  float peak = max(col.r, max(col.g, col.b));
  float low = min(col.r, min(col.g, col.b));
  float chroma = smoothstep(0.08, 0.65, (peak - low) / max(peak, 0.0001));
  // 浅纸补光时放宽低彩度亮面的压缩，避免加了灯仍然灰。灯芯和有色火彩照旧。
  float knee = mix(mix(0.34, 0.68, paperFill), 0.85, chroma);
  float excess = max(peak - knee, 0.0);
  float rolled = excess / (1.0 + mix(mix(2.25, 0.92, paperFill), 0.24, chroma) * excess);
  // 只有小射灯的亮芯能再亮一档，让无色石头保留闪点。
  rolled += (1.0 - chroma) * 0.42 * smoothstep(1.0, 12.0, peak);
  col *= (knee + rolled) / max(peak, knee);
#endif
  col += gloss;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
${WEIGH}
}`;

const DEG = Math.PI / 180;
// 一根圆的细针（折射率 m，宿主 n）挡住的那份光（按几何截面算）往哪走：横截面上按入射点从中心到边一条条算 Fresnel（不分偏振取平均）。
// 反回来的平均几成；透进针里再出来的，在圆柱里折两回，偏了 2(θi − θt)，偏过 10° 的算散开（乳光），不到的当照直过去。
// 金红石（n ≈ 2.75，o 2.61、e 2.90 取中）在刚玉（1.766）里：反 7.6%（正入射 4.7%）、散开 64%、照直 22%。
// 衍射那份（跟几何截面一样大）都在几度以内往前走，看着还是后面的东西，不算
function silkOptics(n, m) {
  let R = 0, S = 0;
  const N = 256;
  for (let i = 0; i < N; i++) {
    const b = (i + 0.5) / N, ti = Math.asin(b), tt = Math.asin(b * n / m), ci = Math.cos(ti), ct = Math.cos(tt);
    const rs = (n * ci - m * ct) / (n * ci + m * ct), rp = (n * ct - m * ci) / (n * ct + m * ci), r = (rs * rs + rp * rp) / 2;
    R += r / N;
    if (2 * (ti - tt) > 10 * DEG) S += (1 - r) ** 2 / N;
  }
  return [R, S, R + S];
}
// 针多长：写了 lenMax 的（刚玉的金红石丝）跟着量走，量大的长：丝的多少拉到头是 lenMax，平方着长，少的时候多半是几十微米的短针
const silkLen = q => q.lenMax ? q.len + (q.lenMax - q.len) * (q.fill / q.max) ** 2 : q.len;
// 火彩分份。三束各取一个折射率，色散大了一个亮点裂成纯红、纯绿、纯蓝三份硬边，中间缺黄缺青；真石头是一片连着的彩虹。
// 色散大的让每个通道在自己那段波长里再走 S 份：每个通道对光谱的响应取 CIE 1931 2° 配色函数（Wyman、Sloan、Shirley 2013 的分段高斯拟合，
// JCGT 2(2)）换成线性 sRGB（IEC 61966-2-1 的矩阵），乘 D65（6504 K 黑体近似），只留正的那瓣；红通道在 400–450 nm 还有一小瓣（占红的 6%），
// 并进来会把红的一份拉到黄绿，舍掉。每个通道按响应等分成 S 份（份份权重一样，平均就是除 S），每份取 1/λ² 的加权平均：
// 柯西式 n(λ) = A + B/λ² 对 1/λ² 是直线，由库里两个数定：n 是宝石学通用的钠黄光 589.3 nm 折射率（双折射的取 n_o、n_e 平均），
// disp 是 B 线 686.7 nm 到 G 线 430.8 nm 的折射率差（GIA、Read《Gemmology》的写法）。所以 n(λ) = n + disp·(λ⁻² − 589.3⁻²)/(430.8⁻² − 686.7⁻²)（cauchy）。
// 出来的是第 s 份红绿蓝各比 n 多几倍 disp，每份就是它自己的物理折射率，不放大
const SPAN = 430.8 ** -2 - 686.7 ** -2;
export const cauchy = (n, disp) => l => n + disp * (l ** -2 - 589.3 ** -2) / SPAN;
function bands(S) {
  const g = (l, m, a, b) => Math.exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2), c0 = 589.3 ** -2, span = SPAN;
  const L = Array.from({ length: 801 }, (_, i) => 380 + 0.5 * i), R = L.map(l => {
    const X = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const Y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1), Z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
    const d65 = 1 / (l ** 5 * (Math.exp(1.4388e7 / (l * 6504)) - 1));
    return [l > 500 ? 3.2406 * X - 1.5372 * Y - 0.4986 * Z : 0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z].map(v => Math.max(v, 0) * d65);
  });
  const out = Array.from({ length: S }, () => [0, 0, 0]);
  for (let k = 0; k < 3; k++) {
    const tot = R.reduce((a, r) => a + r[k], 0), acc = Array.from({ length: S }, () => [0, 0]);
    let cum = 0;
    R.forEach((r, i) => { const b = Math.min(Math.floor(cum / tot * S), S - 1); acc[b][0] += r[k]; acc[b][1] += r[k] / L[i] ** 2; cum += r[k]; });
    acc.forEach(([w, u], s) => { out[s][k] = (u / w - c0) / span; });
  }
  return out;
}
// 不分份的三束：各通道按响应加权的平均折射率，−0.049、+0.179、+0.628 倍 disp（等效 606、537、450 nm），红蓝隔 0.68 倍 disp。
// 绿那束比钠黄光高，是因为通道的响应偏向 1/λ² 大的那头；分份的几份平均起来正好落回这三束。
// 黑体换成 CIE 的 D65 表，三束是 −0.049、+0.180、+0.617，只蓝那束差 0.011 倍 disp（钻石折射率差 0.0005），用不着表
export const RGBX = bands(1)[0];
// 门槛照裸石页量的（三束红蓝隔 0.68·disp）：同一颗无色立方氧化锆只换色散，分份前后相邻像素色度跳得多猛——0.044 差 1.7%、0.10 差 4.2%、0.13 差 4.7%、0.16 差 5.7%、0.19 差 6.0%；
// 双折射的莫桑石 0.06–0.3 都只差 1–4%。间距宽 1.48 倍那时裂得开的差 15–16%，现在一颗都到不了；看图 0.16 以上一块纯绿的闪分份后才看得出转青、过渡顺，
// 莫桑石 0.104 分不分只是彩点挪了位置。0.15 以上才开（闪锌矿、钛酸锶、合成金红石、辰砂）；莫桑石不分，一帧省一半。每通道 3 份：最大间距从 0.5 收到 0.24 倍 disp，再多分收得很慢（红绿之间那段黄本来就窄），
// 每帧的价钱却跟份数一样涨。双折射的每份本来就走两遍，只分 2 份（间距 0.34，好处剩六七成）：一帧 4 遍 trace，跟单折射分 3 份差不多
// 双折射劈成两束的门槛：碧玺 0.018 拿十倍放大镜看得出亭部棱的重影（宝石鉴定拿它跟单折射的仿品分开），往上都劈；
// 刚玉 0.008、石英 0.009、黝帘石 0.009 这些得用偏光镜才认得出，屏上看不出两套棱，不花这份力气
const BIREF_AT = 0.018, biOn = g => (g.biref ?? 0) >= BIREF_AT;
const axisOf = g => 'xyz'.indexOf(g.axis ?? 'x');   // 光轴是第几根轴（多色性、双影同一根）
export const SPLIT_AT = 0.15, splitN = g => biOn(g) ? 2 : 3;
function facetedMat(g, f, env, r, seed) {
  const n = g.ior, disp = g.disp ?? 0, v3 = () => ({ value: new THREE.Vector3() });
  // 折射率到三（辰砂）临界角不到二十度，光在里面全反射十几二十次才出得去，8 次弹不完剩下的会被当成直接出去、偏亮；32 次收敛
  // 带亭部图案的花形、照模型建的凹的（雪花这些）：腰边细刻面多，6 次弹完腰边三成像素还有三成以上的光在里面，被当成顺着里面的方向直接出去，一像素一个样，成了毛刺；16 次只剩百分之三
  const defines = { BOUNCES: n > 2.6 ? 32 : n > 2.2 ? 8 : f.pat || f.mesh ? 16 : 6 };
  const uniforms = {
    planes: { value: f.planes }, nPlanes: { value: f.count }, env: { value: env.sharp },
    iors: { value: new THREE.Vector3(...RGBX.map(x => n + disp * x)) }, biref: { value: g.biref ?? 0 },
    sigX: v3(), sigY: v3(), sigZ: v3(), unit: { value: 1 },
    paperFill: { value: 0 },
  };
  if (biOn(g)) {
    defines.BIREF = 1;
    uniforms.biref.value *= g.sign ?? 1;   // n_e − n_o
    uniforms.cAx = { value: new THREE.Vector3().setComponent(axisOf(g), 1) };
  }
  if (disp > SPLIT_AT) { defines.SPLIT = splitN(g); uniforms.iorS = { value: bands(defines.SPLIT).map(c => new THREE.Vector3(...c.map(x => n + disp * x))) }; }
  if (f.mirrors) {
    defines.MIRRORS = 1;
    Object.assign(uniforms, { mir: { value: [0, 1].map(i => new THREE.Vector2(...(f.mirrors[i] ?? [0, 0]))) }, nMir: { value: f.mirrors.length } });
  }
  if (f.mesh) { defines.MESH = 1; uniforms.mEdge = { value: f.mesh }; }
  if (f.frost) defines.FROST = BASE.toFixed(3);   // 磨砂面（见 trace）：从里面看反回去几成，跟蛋面的磨砂底同一个数
  if (f.pat) defines.PAT = 1;   // 亭部有图案：三色走一条路（见 trace）、展示时转 18°、拖动上限
  if (f.pat && !f.mesh) { defines.EDGE = 1; uniforms.eW = { value: 0.006 * r }; uniforms.eG = { value: 1 }; }   // 照模型建的不画棱：抛光的棱只有几微米，几毫米的石头在屏上一像素就有二三十微米，屏上看不见线，刻面靠相邻两面一明一暗分开，不靠描边。照描的亭部图案：棱宽各边 0.6%（照实拍量的：实拍里线宽约占石宽 1.3%，带着照片的糊，原来 1.2% 时画出来占 2.1%；跟石头一起放大）；散光 1 倍：柔光箱里线淡紫、比四周的面亮一截，不发白（2 倍起三成多线白成贴纸，实拍的线只有不到一成近白）
  if (env.obstruct === 'all') { defines.OBSTRUCT = 1; uniforms.obC = { value: Math.cos(25 * DEG) }; }   // 台面朝人的图：看的人挡住的那一片（见 SKY）
  else if (env.obstruct === 'pat' && defines.EDGE && !f.mesh) { const [a, b] = [9, 15].map(x => Math.cos(x * DEG)); Object.assign(defines, { OBSTRUCT: 1, OBW: ((a - b) / 2).toFixed(4), OBK: '0.1' }); uniforms.obC = { value: (a + b) / 2 }; }   // 宝石册里画线的（照描的亭部星）：宝石册的相机是一台相机，只挡镜头孔那么大（半角 12°、边上 9°–15° 过渡、孔里剩一成，跟裸石页柔光箱的 lens 一样）。原来按人坐在桌前开 28° 连头带肩，挡掉了花心照回来的那块顶灯，花心整块暗、配亮瓣像海星；花心照回来的布太匀时星线糊，靠的是宝石册那间相机四周的布暗一些（studio.js 的 BOOK.front）。照模型建的不画线、不开，成对的靠转 18° 破
  if (g.zones) {
    defines.ZONES = g.zones.type === 'core' ? 2 : 1;
    Object.assign(uniforms, { zS: { value: Array.from({ length: 18 }, () => new THREE.Vector3()) }, zB: { value: new Array(17).fill(99) },
      nZ: { value: 1 }, zW: { value: 0 } });
  }
  if (canGlow(g)) {
    defines.FLUOR = 1;
    if (g.zones) uniforms.zF = { value: Array.from({ length: 18 }, () => new THREE.Vector3()) };
    else uniforms.fl = v3();
  }
  defines.HAZE = 1;   // 体：调色台随时能把石头拉成冰体、奶油体，散射一直留着（0 就是玻璃体）
  Object.assign(uniforms, { haze: v3(), hazeL: v3() });
  if (g.glitter) {
    const q = g.glitter, [tilt, az] = (q.tilt ?? [0, 0]).map(a => a * DEG);
    defines.GLITTER = 1;
    Object.assign(uniforms, { gCol: { value: new THREE.Vector3(...lin(q.color)) },
      gN: { value: new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.sin(tilt) * Math.sin(az), Math.cos(tilt)) },
      gP: { value: new THREE.Vector4(q.cell, q.r, q.fill, q.spread ?? 0.2) }, gZ: { value: new THREE.Vector2(...(q.clump ?? [0.1, 0])) }, ior: { value: n } });
  }
  if (g.silk && !g.synth) {   // 合成的没有丝
    const q = g.silk;
    defines.SILK = q.dirs ?? 1;
    Object.assign(uniforms, { sP: { value: new THREE.Vector4(q.cell, q.r, q.fill, silkLen(q)) }, sGain: { value: q.gain ?? 1 }, sDot: { value: 0 },
      // 写了针的折射率的是看不见一根根的细针（刚玉的金红石丝）：一根根的起伏只留一成半。
      // ponytail: 一成半是固定的，不按屏幕上石头放大几倍算；要真的「眼睛多远看」再接上
      // 没写的是眼睛看得见的粗管：照旧整根反棚里的光、挡掉六成，一根根照画
      sO: { value: new THREE.Vector4(...(q.n ? [...silkOptics(n, q.n), 0.15] : [1, 0, 0.6, 1])) } });
    if (q.tube) { defines.TUBE = 1; uniforms.sAx = { value: new THREE.Vector3().setComponent(axisOf(g), 1) }; uniforms.tSd = { value: new THREE.Vector4(...tubeMix(g.seed, q.fluid ? 'beryl' : 'tube')) }; }   // 透明的生长管（锂辉石、海蓝宝）：顺着 c 轴，跟多色性、双影同一根；蛋面锂辉石照旧走猫眼那套，海蓝宝一根根画（cabochon.js）
  }
  if (hairOf(g)) { defines.HAIR = HAIRS; Object.assign(uniforms, hairs(hairOf(g), seed)); }
  else if (g.rutile) {
    const q = g.rutile;
    f.geo.computeBoundingBox();
    defines.RUTILE = NEEDLES;
    Object.assign(uniforms, { rN: { value: needles(q, f.geo.boundingBox, q.seed ?? seed) }, nR: { value: 0 },
      rCol: { value: new THREE.Vector3(...lin(q.color)) }, rGain: { value: new THREE.Vector2(...q.gain) }, ...lamps(env, n) });
  }
  if (g.coat) {   // 镀膜（见 coat.js）：没镀的整段不编
    f.geo.computeBoundingBox();
    defines.COAT = COATN;
    Object.assign(uniforms, coats(g.coat, f.geo.boundingBox));
  }
  if (fissOf(g) > 0 && !g.synth) {   // 裂隙：量是 0 的整段不编；拉到 0 又拉起来要重做石头（宝石册的 setEdit）。合成的没有
    f.geo.computeBoundingBox();
    defines.FISS = 1;
    Object.assign(uniforms, fissures(f.geo.boundingBox, seed));
  }
  if (g.synth) {   // 焰熔法合成：没选它整段不编
    f.geo.computeBoundingBox();
    defines.SYNTH = 1;
    Object.assign(uniforms, synthOf(f.geo.boundingBox, seed));
  }
  if (g.phantom) {
    const q = g.phantom;
    f.geo.computeBoundingBox();
    defines.PHANTOM = 1;
    Object.assign(uniforms, phantoms(q, f.geo.boundingBox, q.seed ?? seed), {
      phC0: { value: new THREE.Vector3(...lin(q.color[0])) }, phC1: { value: new THREE.Vector3(...lin(q.color[1])) },
      phG: { value: new THREE.Vector2(...q.gain) }, ...lamps(env, n) });
  }
  const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines, uniforms });
  // 半透明散开的光从棚顶来：四周的光收成的球谐系数，取朝上那一面的辐照度
  const up = new THREE.SphericalHarmonics3();
  up.coefficients = env.sh;
  m.userData = { r, up: up.getIrradianceAt(new THREE.Vector3(0, 0, 1), new THREE.Vector3()) };
  return m;
}

// 灯单：每盏灯的方向（世界坐标）、角半径、照度，针和影子拿来单算
const lamps = (env, n) => ({ ior: { value: n },
  lt: { value: Array.from({ length: 18 }, (_, i) => new THREE.Vector4(...(env.lights?.[i] ? [...env.lights[i].dir, env.lights[i].rad] : [0, 0, 1, 0]))) },
  lc: { value: Array.from({ length: 18 }, (_, i) => new THREE.Vector3(...(env.lights?.[i]?.I ?? [0, 0, 0]))) },
  nLt: { value: Math.min(env.lights?.length ?? 0, 18) } });

// 种子：颜色的键算一个；照点切的（花瓣一片片手磨的）再掺进第一个点，片片的针不一样
const hashOf = (s, h = 2166136261) => { for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// 分色的几块：颜色是同一种石头里现实有的那几个颜色（写的是颜色的名字），分界写成半径 r 的几成。
// 条纹（彩虹萤石）按种子排出宽窄不一的一条条，颜色轮着来。
const zoneSig = v => v.color ? absorb(v.color, v.path) : [0, 1, 2].map(c => v.pleo.reduce((s, h) => s + absorb(h, v.path)[c], 0) / v.pleo.length);
export function rand(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function zoneLayout(z) {
  if (z.type !== 'stripes') return { keys: z.colors, at: z.at };
  const next = rand(z.seed ?? 1), keys = [z.colors[0]], at = [];
  for (let x = -1.25; at.length < 17;) {
    x += z.width * (0.5 + next());
    if (x > 1.25) break;
    at.push(x);
    keys.push(z.colors[at.length % z.colors.length]);
  }
  return { keys, at };
}

// ---- 每颗自己的号 ----
// 哪些石头认「种子N」：带光学效应、花纹或包裹体的。纯净的透明刻面石不认（loose.js 把它列进 skipped）。
export const numbered = g => !!(g.phen || g.vein || g.plume || g.pearly || g.veil || g.flame || g.glitter || g.grain || g.zones || g.rutile || g.hair || g.flora || g.phantom || g.metal?.etch || g.garden || g.coat || g.silk?.tube || g.silk?.fill > 0);
// 照号换数：没有号的原样还回去（标准样）；有号的，下面每一类效应各挑几样在自己的范围里挪，只换传进着色器的数。
// 号和颜色的键一起算，同一个号在不同的石头上各是各的样子。黑欧泊照 tuneOpal，带管的（海蓝宝、锂辉石）照 fluid.js，珍珠的外形照 pearl.js，都直接吃 g.seed。
export function own(g) {
  if (g.seed == null || g.opalBlack || g.silk?.tube || !numbered(g)) return g;
  // 每一类效应用自己的一条随机数（品种、颜色、号、效应名一起算），不跟别的效应排队；一段里的数先抽好再用。
  // 这样以后加新效应、调某一类的范围、石头上别的字段被人拖动，别的效应画出来还是原来那颗。
  const draw = tag => { const next = rand(hashOf(`${g.species}|${g.cn}|${g.seed}|${tag}`)); return { next, U: (a, b) => a + (b - a) * next(), X: (a, b) => a * (b / a) ** next(), int: n => 1 + Math.floor(n * next()) }; };
  const o = { ...g, inside: hashOf(`${g.cn}|${g.seed}`) }, R3 = x => +x.toFixed(4), lean = (m, az) => [m * Math.cos(az * DEG), m * Math.sin(az * DEG)];
  // 片厚、球径在 [a, b] 里截一段：截到哪头，哪几种颜色就占上风
  const window = (U, [a, b], min, max = 1, from = 1) => { const w = U(min, max) * (b - a), s = a + U(0, Math.min(b - a - w, from * (b - a))); return [R3(s), R3(s + w)]; };   // from：这一段最晚从哪儿起（占全段几成）
  if (g.cut !== 'pearl') o.seed = g.picks ? g.picks[draw('seed').int(g.picks.length) - 1] : draw('seed').int(g.vein || g.mottle || g.grain ? 997 : 97);   // picks：纹路只从挑过的那几个图案号里出（蓝约翰的层起伏大，随手一个号会整颗发黑、或者绕出一圈圈）
  if (g.phen === 'adularescence') {
    // 猫眼、星光（quiet）：亮线是主角，片只轻轻换一处，用小的那一组
    const { U, X } = draw('adularescence'), quiet = +(g.silk?.fill > 0), s = U(0.95, 1.25), w = X(0.85, 1.25), az = U(0, 360), m = [U(1, 7), U(0, 1.5)], sc = [X(0.75, 1.7), U(0.85, 1.2)];
    const lobe = X(0.75, 1.15), wave = X(0.7, 1.6), grow = [U(0, 180), U(1, 2.4)], d = U(-4, 6), plate = X(0.5, 1.6);
    o.sheen = g.sheen * s; o.lean = lean(m[quiet], az); o.scale = g.scale * sc[quiet];
    if (!quiet) { o.lobe = g.lobe * lobe; o.wave = g.wave * wave; o.grow = grow; }
    if (g.stack) { o.lam = g.lam.map(x => x + d); o.width = g.width * w; o.sheen *= w ** -0.55; }   // 峰宽一点就淡一点，窄就是一道艳蓝；不许宽到发白（蓝光月光石、蓝珀要的就是蓝）
    else if (!quiet) o.plate = g.plate * plate;   // 片小的散得偏蓝，片大的偏白
  } else if (g.phen === 'labradorescence') {
    const { U, X, next } = draw('labradorescence'), [a, b] = g.lam;
    o.lam = window(U, [a - 0.03 * (b - a), b + 0.12 * (b - a)], 0.4, 0.95); o.bias = (g.bias ?? 1) * X(0.6, 1.6);
    o.lean = lean(U(0, 1.5), U(0, 360)); o.jitter = (g.jitter ?? 5) * X(0.65, 1); o.scale = g.scale * X(0.7, g.species === 'ammolite' ? 1.2 : 1.35); o.streak = g.streak * X(0.75, 1.35); o.grow = [U(-90, 90), 1];   // 朝向只挪一点：挪多了光转到看不见的角度，整颗发暗。斑彩石是碎格拼的，块不放大
    o.cover = Math.min(1, Math.max(g.cover, 0.85) * U(1, 1.18)); o.sheen = g.sheen * U(0.95, 1.2);
    const plain = next() < 0.35, tw = X(0.7, 1.9);
    if (g.kind === 'labradorite') o.twin = plain ? 0 : g.twin * tw;
  } else if (g.phen === 'opal') {
    const { U, X } = draw('opal'), [a, b] = g.lam;
    o.lam = window(U, [a + 0.06 * (b - a), b], 0.4, 1, 0.4); o.bias = X(0.6, 1.7);   // 这一段不许整个落在最红那头：只剩深红的彩斑在透明的身子上是暗的
    o.cover = Math.min(1, Math.max(g.cover, 0.9) * U(1, 1.1)); o.width = g.width * X(0.85, 1.4); o.sheen = g.sheen * U(0.9, 1.2);
    const bar = U(0.6, 1.5);
    if (g.bar) o.bar = g.bar * bar;
    // 彩斑多大、顺着拉长几倍、朝哪。排在这一段最后抽：前面几样的数不跟着变。彩斑只许比库里的大一点：一块占到石头三成宽，
    // 块里的颜色顺着弧面一圈圈变过去，成了一只同心的彩圈，像眼睛
    o.scale = g.scale * X(0.6, 1.1); o.streak = X(1, 2); o.grow = [U(0, 180), 1];
  }
  if (g.pearly) { const { U, X } = draw('pearly'), q = g.pearly, d = U(-0.03, 0.03); o.pearly = { ...q, lam: window(U, q.lam, 0.6).map(x => x + d), scale: q.scale * X(0.75, 1.4), streak: q.streak * X(0.8, 1.3), turn: (q.turn ?? 0) + U(-55, 55), orient: q.orient * U(0.9, 1.1) }; }
  if (g.veil) {
    const { U, X } = draw('veil'), q = g.veil, [t, z] = q.tilt;
    o.veil = { ...q, tilt: [t * U(0.9, 1.1), z + U(-12, 12)], wave: q.wave * X(0.8, 1.6), scale: q.scale * X(0.75, 1.5), lobe: q.lobe * X(0.8, 1.3), gain: q.gain * U(0.9, 1.15) };
    if (q.bands) o.veil.bands = { ...q.bands, w: q.bands.w * X(0.7, 1.6), lam: window(U, q.bands.lam, 0.5), turn: U(0, 180) };
  }
  if (g.plume) { const { U, X } = draw('plume'), q = g.plume; o.plume = { ...q, size: q.size * X(0.75, 1.45), curl: q.curl * U(0.75, 1.07), turn: (q.turn ?? 0) + U(-70, 70), tilt: q.tilt * U(0.85, 1.15), gain: q.gain * U(0.9, 1.2) }; }
  if (g.flame) { const { U, X } = draw('flame'); o.flame = { ...g.flame, gain: g.flame.gain * U(0.8, 1.15), freq: g.flame.freq * X(0.75, 1.3), turn: U(0, 180) }; }
  if (g.glitter) {
    const { U, X } = draw('glitter'), k = X(0.55, 1.6), c = X(0.88, 1.15), d = U(2, 14), az = U(0, 360), tm = U(0.7, 1.3), ta = U(-50, 50);
    const f = q => q && ({ ...q, ...(q.fill && { fill: Math.min(0.85, q.fill * k) }), ...(q.cell && { cell: q.cell * c }), ...(q.tilt && { tilt: q.tilt[0] ? [q.tilt[0] * tm, q.tilt[1] + ta] : [d, az] }) });
    o.glitter = f(g.glitter);
    if (g.cab?.glitter) o.cab = { ...g.cab, glitter: f(g.cab.glitter) };   // 蛋面那套亮片跟刻面的换同样的几样
  }
  if (g.zones) {
    const { U, X, int } = draw('zones'), z = g.zones, soft = z.soft * X(0.7, 1.7), s = U(0.8, 1.08);   // 芯只许大一点：再大绿边就出了石头
    o.zones = z.type === 'stripes' ? { ...z, soft, width: z.width * X(0.75, 1.3), seed: int(9973) } : { ...z, soft, at: z.at.map(x => z.type === 'core' ? x * s : x + (z.type === 'three' ? U(-0.12, 0.12) : U(-0.16, 0.16))) };
  }
  if (g.grain) { const { X } = draw('grain'); o.grain = { ...g.grain, cell: g.grain.cell * X(0.9, 1.12), fill: g.grain.fill * X(0.6, 1.5), clump: g.grain.clump * X(0.8, 1.4) }; }
  if (g.vein && !g.picks) {   // 挑过图案号的不再动带宽：挑的时候看的就是库里这组数
    const { U, X } = draw('vein'), v = g.vein, k = X(0.8, 1.2);
    o.vein = { ...v, ...(v.dir != null && { dir: v.dir + U(-9, 9) }), ...(v.band && { band: [v.band[0] * k, v.band[1] * U(0.75, 1.25), v.band[2] * U(0.75, 1.25), v.band[3]] }),
      ...(v.type !== 'layer' && v.type !== 'botryoid' && { x: [v.x[0] * k, ...v.x.slice(1)] }) };
  }
  if (g.metal?.etch) { const { U, X } = draw('etch'), e = g.metal.etch; o.metal = { ...g.metal, etch: { ...e, w: e.w * X(0.75, 1.4), len: (e.len ?? e.w) * U(0.8, 1.2), tilt: U(6, 14), turn: U(0, 180) } }; }
  if (g.coat) { const { U } = draw('coat'), [a, b] = g.coat.nm; o.coat = { ...g.coat, nm: window(U, g.coat.span ?? [a - 40, b + 30], 0.3, 0.6) }; }   // span：有号的膜厚只在这一段里取（镀金的再厚发黄绿，镀金铂的再薄成金褐，就不是它了）；不写是往薄 40、往厚 30 纳米
  if (g.rutile) o.rutile = { ...g.rutile, seed: o.inside, n: Math.max(4, g.rutile.n * draw('rutile').U(0.65, 1.3)) };
  if (g.phantom) o.phantom = { ...g.phantom, seed: o.inside };
  if (g.hair) { const { U, X } = draw('hair'), q = g.hair; o.hair = { ...q, seed: o.inside, fill: q.fill * U(0.75, 1.25), clump: [q.clump[0] * X(0.8, 1.4), q.clump[1]] }; }
  if (g.flora) { const { U, X } = draw('flora'), q = g.flora; o.flora = { ...q, n: q.n * U(0.9, 1.25), size: q.size * X(0.9, 1.2) }; }   // 长成什么样跟着图案号（o.seed）走
  if (g.silk?.fill > 0) {   // 星光、猫眼、虎眼的光带：粗细、长短、几道臂的强弱各不相同；星光的星线整个转一个角度（晶轴朝哪本来就随料）
    const { U, X } = draw('silk'), q = g.silk;
    o.silk = { ...q, gain: q.gain * U(0.85, 1.2), ...(q.cell && { cell: q.cell * X(0.92, 1.1) }), ...(q.len && { len: q.len * X(0.75, 1.3) }), ...(q.dirs > 1 && { w: Array.from({ length: Math.min(3, q.dirs) }, (_, i) => (q.w?.[i] ?? 1) * U(0.6, 1.12)), turn: U(-0.5, 0.5) * (q.ang ?? 180 / q.dirs) }), ...(!(q.dirs > 1) && !g.vein && !g.phen && { turn: U(-10, 10) }),
      ...(q.spread && { spread: q.spread * X(0.8, 1.3) }), ...(q.bend && { bend: q.bend * X(0.8, 1.35), bendLen: q.bendLen * X(0.8, 1.3) }) };
  }
  return o;
}

// 按深浅 k 上色；light 是从日光（0）到烛光（1）：变石这类按它挪颜色（眼睛会适应暖光，所以棚还是白的，只换石头的吸收）。
// uv 是紫外灯：null 关、'lw' 长波、'sw' 短波。
export function tint(mesh, g, k = g.k ?? 1, light = 0, uv = null) {
  const u = mesh.material.uniforms;
  if (!u) return;
  if (mesh.userData.seed != null) g = own({ ...g, seed: mesh.userData.seed });   // 有号的：照号换过的数上色
  u.fl?.value.set(...glow(reading(g, uv)));
  const h = g.haze ?? 0;   // 体：每厘米散开几成（一个数是白的，三个数是红绿蓝各一份）
  if (u.haze?.value.isVector3) u.haze.value.set(...(Array.isArray(h) ? h : [h, h, h]));
  else if (u.haze) u.haze.value = (Array.isArray(h) ? Math.max(...h) : h) * (mesh.material.userData.hazeK ?? 1);   // 蛋面另乘的（cabochon.js 的 g.cab.haze）
  if (u.sP) u.sP.value.z = !u.sO && g.silk?.cab != null && g.silk.auto !== false ? g.silk.cab : g.silk?.fill ?? 0;   // 丝：几成的格里有管。写了 cab 的（锂辉石）蛋面没人拉过时取猫眼料的量：刻面料多半眼净，切蛋面的是满是管子的料
  if (u.sheen && g.phen) u.sheen.value = g.sheen ?? 1;   // 游彩、晕彩：片反光多强（宝石册那根线拉到哪）；没有游彩的蛋面片不反光，不动
  if (u.opRange) tuneOpal(mesh.material, g);
  if (u.sO && g.silk) u.sP.value.w = silkLen(g.silk);   // 刻面石的针多长（蛋面那套不动）
  if (u.sDot) u.sDot.value = g.heated ? 1 : 0;   // 烧过的刚玉：断丝
  if (u.nR) u.nR.value = Math.min(NEEDLES, Math.round(g.rutile?.n ?? 0));   // 发晶：用前几根针
  if (u.hP) u.hP.value.w = hairOf(g).fill;   // 细毛：多密
  if (u.phP) phantomOn(u, g.phantom);
  if (u.fP) fissOn(u, g);   // 裂隙：开几片、多大、层里是什么
  if (u.mF) { u.mF.value.set(...g.metal.f0.map(c => c ** k)); return; }   // 金属：深浅就是反射率
  if (u.plC) tintPlume(u, g.plume, k);   // 成片的丝光：底色和几种丝一起深浅
  if (g.kind === 'pearl') { u.body.value.set(...lin(g.body).map(c => c ** k)); return; }
  const at = h => (g.sig ?? absorb(h, g.path)).map(s => s * k), day = g.pleo ?? [g.color ?? '#FFFFFF'];
  let axes = [0, 1, 2].map(i => {   // pleo 第一个（沿 c 的）落在光轴那根上，后两个顺着轮
    const s = at(day[(i - axisOf(g) + 3) % 3] ?? day[0]);
    if (!g.change) return s;
    const c = at(g.change);
    return s.map((x, j) => x + (c[j] - x) * light);
  });
  if (g.zones) {
    const { keys, at: cuts } = zoneLayout(g.zones), r = mesh.material.userData.r;
    const sig = keys.map(key => zoneSig(GEMS[key]).map(s => s * k));
    sig.forEach((s, i) => u.zS.value[i].set(...s));
    if (u.zF) keys.forEach((key, i) => u.zF.value[i].set(...glow(reading(g.uv ? g : GEMS[key], uv))));   // 自己有读数（双色蓝宝石整颗惰性）就整颗一样
    u.zB.value = Array.from({ length: 17 }, (_, i) => i < cuts.length ? cuts[i] * r : 99);
    u.nZ.value = sig.length;
    u.zW.value = (g.zones.soft ?? 0) * 0.8 * r;
    const mean = [0, 1, 2].map(c => sig.reduce((s, x) => s + x[c], 0) / sig.length);
    axes = [mean, mean, mean];
    if (u.sigA && u.fl && !g.uv) {   // 分色的蛋面：荧光取那几块的平均
      const gl = keys.map(key => glow(reading(GEMS[key], uv)));
      u.fl.value.set(...[0, 1, 2].map(c => gl.reduce((s, x) => s + x[c], 0) / gl.length));
    }
  }
  if (u.vS) g.vein.sig.forEach((s, i) => u.vS.value[i].set(...s.map(x => x * k)));
  if (u.sigA && g.cabColor) axes = [0, 1, 2].map(() => at(g.cabColor));   // 切蛋面的料另有颜色（紫锂辉石：刻面挑的是净的粉紫料，切猫眼的是满是管子、带灰的冷淡紫料）
  if (u.sigA) {   // 蛋面：不分振动方向，取平均；灯箱那间再按 deep 加深（cabochon.js）
    u.sigA.value.set(...[0, 1, 2].map(c => (axes[0][c] + axes[1][c] + axes[2][c]) / 3 * (mesh.material.userData.deep ?? 1)));
    if (u.opRange) {
      // N2 保留蓝黑底，N1 加深，N3、N4 逐级抬高底色。
      u.sigA.value.multiplyScalar([0, 2.7, 1, 0.37, 0.12][g.tone]);
    }
    // 日光荧光照刻面那套（见下面 hazeL）：蛋面没有 hazeL，四面八方来的平均亮度取棚的球谐朝上的照度 /π，同样按散开的光走 3 毫米体色打折
    if (!uv && u.fl && g.dayfl) {
      const sh = u.sh.value, s = u.sigA.value, E = sh[0].clone().multiplyScalar(0.886227).addScaledVector(sh[2], 1.023328).addScaledVector(sh[6], 0.495417), k = Math.exp(-(s.x + s.y + s.z) / 3 * 0.3) / Math.PI;
      u.fl.value.x += DAYFL[g.dayfl] * (0.025 * s.y * E.y * k + 0.020 * s.z * E.z * k);
    }
    return;
  }
  if (g.faceK) axes = axes.map(s => s.map(x => x * g.faceK));   // c 躺在台面里的多色性石（锂辉石）：补正面那份，见上面多色性那段
  ['sigX', 'sigY', 'sigZ'].forEach((n, i) => u[n].value.set(...axes[i]));
  if (u.hazeL) {   // 散开的光大约走 3 毫米体色
    const E = mesh.material.userData.up;
    u.hazeL.value.set(...[E.x, E.y, E.z].map((e, c) => e / Math.PI * Math.exp(-(axes[0][c] + axes[1][c] + axes[2][c]) / 3 * 0.3)));
    // 日光荧光：铬吃掉的绿、蓝光有一份换成 694 纳米的红光往四面八方吐（R 线）。石头里一处每厘米吃掉的是 σ̄·L̄（σ̄ 三个振动方向平均，
    //   L̄ 是那一处四面八方来的光的平均亮度，就是 hazeL），乘量子效率（DAYFL），就是这一处每厘米发的红光；各向同性，加进紫外灯那条路同一个 fl：
    //   着色器沿视线积它、照红的吸收走到出口，从哪面出得去、要不要先反几回都是光路自己算，不再另乘逃出的份数。
    //   通道换能量照 CIE 1931 色匹配函数：一份 549 纳米的光是线性 sRGB 的 G 1.446、465 纳米是 B 1.56，694 纳米只合 R 0.046（眼睛在这儿几乎看不见）；
    //   再乘光子能量比（549/694、465/694），吃掉一份 G 换回 R 0.025、一份 B 换回 0.020。亮处只添两三分，熄灭的暗处添的是一层红
    if (!uv && u.fl && g.dayfl) {
      const s = [1, 2].map(c => (axes[0][c] + axes[1][c] + axes[2][c]) / 3), L = u.hazeL.value;
      u.fl.value.x += DAYFL[g.dayfl] * (0.025 * s[0] * L.y + 0.020 * s[1] * L.z);
    }
  }
}

// ---------------- 珍珠
// 珍珠层是一叠极薄的霰石片（n≈1.68，每片零点几微米）夹着更薄的壳角蛋白（n≈1.43）。光照进来，一层层片子都反回来一点，
// 叠起来就是珍珠的光泽：表面那层亮光底下，还有一层从里面透出来的、有点糊的反光，所以看着像在发光，不像白漆球。
// 片与片之间来回一趟的光程凑满整数个波长，那个颜色就加强：这就是伴色（玫瑰、银绿……）；换个角度看，光在片里走得斜，
// 加强的颜色跟着挪，晕彩就会随着转动流。片的厚薄各处不一样，伴色也一块一块不一样。
// 剩下钻进去的光，被片间的有机质吃掉一点、散出来，是体色。
const PEARL_VERT = /* glsl */`
varying vec3 vW;
varying vec3 vN;
varying vec3 vL;
#ifdef BAROQUE
attribute float bend;
varying float vB;
#endif
#ifdef FLAME
varying vec3 vX;   // 珠子自己的两根轴在世界里朝哪：火焰纹顺着珠子走
varying vec3 vY;
#endif
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vL = position;
#ifdef BAROQUE
  vB = bend;
#endif
#ifdef FLAME
  vX = normalize(modelMatrix[0].xyz);
  vY = normalize(modelMatrix[1].xyz);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const PEARL_FRAG = /* glsl */`
uniform samplerCube env;
uniform vec3 sh[9];     // 环境光的球谐系数
uniform vec3 body;      // 体色
uniform vec2 nacre;     // 珍珠层一个周期的光程（霰石片 + 壳角蛋白，微米），各处在这个范围里起伏
uniform float orient;   // 伴色有多显
uniform float luster;   // 珍珠层反光糊到哪一级（越小越像镜子、光泽越强）
uniform float radius;
#ifdef FLUOR
uniform vec3 fl;
#endif
varying vec3 vW;
varying vec3 vN;
varying vec3 vL;
#ifdef BAROQUE
varying float vB;
#endif
#ifdef FLAME
varying vec3 vX;
varying vec3 vY;
#endif

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// 一个波长（微米）在光程 L 的珍珠层里反回来的强弱：来回一趟 2·L·cosθ 凑满整数个波长就最强
#ifdef FLAME
${FLAME_GLSL}
#endif
float bragg(float lambda, float L, float cosIn) { return 0.5 + 0.5 * cos(12.566371 * L * cosIn / lambda); }
vec3 irradiance(vec3 n) {   // 四周照到这一点的光（辐照度），由环境图收成的九个球谐系数还原，平滑不起斑
  vec3 r = sh[0] * 0.886227;
  r += 1.023328 * (sh[1] * n.y + sh[2] * n.z + sh[3] * n.x);
  r += 0.858086 * (sh[4] * n.x * n.y + sh[5] * n.y * n.z + sh[7] * n.x * n.z);
  r += sh[6] * (0.743125 * n.z * n.z - 0.247708) + sh[8] * 0.429043 * (n.x * n.x - n.y * n.y);
  return max(r, 0.0);
}
vec3 overtone(float L, float cosIn) {   // 红绿蓝各取三根波长平均，免得伴色变成一圈圈彩虹
  return vec3(bragg(0.60, L, cosIn) + bragg(0.64, L, cosIn) + bragg(0.68, L, cosIn),
              bragg(0.50, L, cosIn) + bragg(0.535, L, cosIn) + bragg(0.57, L, cosIn),
              bragg(0.43, L, cosIn) + bragg(0.46, L, cosIn) + bragg(0.49, L, cosIn)) / 3.0;
}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), R = reflect(-V, N);
  float c = clamp(dot(N, V), 1e-4, 1.0);
  float F = 0.043 + 0.957 * pow(1.0 - c, 5.0);                        // 最外面：抛光的霰石面（n≈1.53），倒影是锐的
  float sinIn = sqrt(1.0 - c * c) / 1.65, cosIn = sqrt(1.0 - sinIn * sinIn);
#ifdef BAROQUE
  // 不是正圆的：弯得急的地方珍珠层叠得歪、厚薄不匀，片间光程跟着弯处一段段换，伴色更显、换得更勤（vB：0 跟球一样弯，1 是急弯、平处、凹处）
  float L = mix(nacre.x, nacre.y, noise(vL / radius * 1.7 + 3.7 + vB * 1.6));
  vec3 Rn = 0.45 * mix(vec3(1.0), 2.0 * overtone(L, cosIn), min(1.0, orient * (1.0 + vB)));
#else
  float L = mix(nacre.x, nacre.y, noise(vL / radius * 1.7 + 3.7));
  vec3 Rn = 0.45 * mix(vec3(1.0), 2.0 * overtone(L, cosIn), orient);  // 珍珠层：四成多的光一层层反回来，染上伴色
#endif
  vec3 layered = textureLod(env, R, luster).rgb;
#ifdef FLAME
  // 火焰纹：每束霰石柱朝一边歪，漫的光、糊的反光都按歪过去的法线取
  float fs = flame(vL / radius);
  vec3 fT = normalize(cross(N, normalize(mat3(vX, vY, cross(vX, vY)) * vec3(flm.z, flm.w, 0.0)))), fN = normalize(N + 0.16 * flm.x * fs * fT);
  layered = mix(layered, textureLod(env, reflect(-V, fN), luster).rgb, 0.35);
  float fk = fs * (0.4 + 0.6 * smoothstep(-0.5, 0.7, dot(fT, normalize(V + vec3(0.0, 0.0, 0.6)))));   // 从这一侧看进去亮多少，转过去就淡
  vec3 diffuse = mix(body, vec3(1.0), 0.2 * flm.x * max(fk, 0.0)) * irradiance(fN) / 3.1415927 * (1.0 + 0.2 * flm.x * fk);
#else
  vec3 diffuse = body * irradiance(N) / 3.1415927;
#endif
  vec3 col = F * textureLod(env, R, 0.0).rgb + (1.0 - F) * (Rn * layered + 0.55 * diffuse);   // 深处散出来的光相位早乱了，不带伴色
#ifdef FLUOR
  col += fl * (0.4 + 0.6 * max(N.z, 0.0));   // 珍珠层表面那一薄层发光，灯在上面，顶上亮些
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
${WEIGH}
}`;

function pearlMat(g, env, r, shaped) {
  const glows = canGlow(g);
  return new THREE.ShaderMaterial({
    vertexShader: PEARL_VERT, fragmentShader: PEARL_FRAG, defines: { ...(glows ? { FLUOR: 1 } : {}), ...(shaped ? { BAROQUE: 1 } : {}), ...(g.flame ? { FLAME: 1 } : {}) },
    uniforms: { env: { value: env.sharp }, sh: { value: env.sh }, body: { value: new THREE.Vector3() }, nacre: { value: new THREE.Vector2(...g.nacre) },
      orient: { value: g.orient }, luster: { value: g.luster }, radius: { value: r }, ...(glows ? { fl: { value: new THREE.Vector3() } } : {}),
      ...(g.flame ? { flm: { value: new THREE.Vector4(g.flame.gain, g.flame.freq, Math.cos((g.flame.turn ?? 0) * DEG), Math.sin((g.flame.turn ?? 0) * DEG)) } } : {}) },
  });
}

// 发晶切蛋面（cabochon.js）：针的清单跟切刻面同一份，种子一样，照它刻面那颗（默认切工、一样大）的外框摆，再搬进蛋面（rutile.js 的 needles）。
// 花瓣（piece）一片一个种子，照自己那块摆
function cabNeedles(key, g, size) {
  if (g.piece != null) return { seed: hashOf(`${key}|${g.piece}`) };
  const c = cutPts(key, size, GEMS[key].cut, GEMS[key].pattern), f = Array.isArray(c) ? facets(c) : c.cut ? meshFacets(c) : foldedFacets(c);
  f.geo.computeBoundingBox();
  return { seed: hashOf(key), from: f.geo.boundingBox };
}
// 一颗石头：size 是腰的直径（厘米）；env 是摄影棚拍出来的那几样（studio() 给的）；over 盖在这颗的数据上（调色台改分色用）；
// pts 给了就用这把点切（花上一片片手磨的瓣石）。
export function gemMesh(key, size, env, cut = GEMS[key].cut, over, pts) {
  const raw = over ? withOil({ ...GEMS[key], ...GEMS[key].treats?.[over.treatment], ...over }) : GEMS[key], r = size / 2;   // 跟宝石册的 data() 一样先换上处理那几样：铅玻璃充填的裂隙下限要在编着色器之前知道
  const g = own(raw);
  let m;
  if (cut === 'pearl') { const geo = pearlGeo(r, g); m = new THREE.Mesh(geo ?? new THREE.SphereGeometry(r, 96, 64), pearlMat(g, env, r, !!geo)); }
  else if (/cabochon|sugarloaf/.test(cut)) m = cabochonMesh(cut === 'round-cabochon' ? { ...g, ratio: 1 } : cut === 'sugarloaf' ? { ...g, sugar: true } : cut === 'botryoidal-cabochon' ? { ...g, grape: true } : { ...g, cut }, size, env, g.rutile || g.piece != null ? cabNeedles(key, g, size) : { seed: hashOf(key) });   // 种子跟刻面那颗一样（裂隙也照它摆）
  else {
    const c = pts ?? cutPts(key, size, cut, g.pattern), f = Array.isArray(c) ? facets(c) : c.cut ? meshFacets(c) : foldedFacets(c);
    m = new THREE.Mesh(f.geo, g.metal ? metalFaces(g, env, WEIGH) : facetedMat(g, f, env, r, g.inside ?? hashOf(pts ? `${key}|${(Array.isArray(c) ? c : c.pts)[0]}` : key)));
  }
  if (g !== raw) m.userData.seed = raw.seed;
  tint(m, raw);
  return m;
}
