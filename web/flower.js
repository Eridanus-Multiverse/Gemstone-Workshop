// 花头：照真花长的宝石花。勿忘我、樱花、雏菊、紫罗兰、玫瑰在这里（铃兰的铃在 lily.js）。
// 照我们最开始那几版勿忘我的做法（out/fmn-v1…v8、out/archive/forgetmenot-v8-specimen.py）：每片瓣是一整颗切成瓣的刻面石，
// 正面只看得见石头；背后一只小金杯，每片瓣底下一根金片托着，杯底一截短管。
// 会开花（11/27）：每片瓣装在杯沿的一个铰链上，跟机关花一样；bloom 从 0（花苞）到 1（全开），铰链转着把瓣合拢、张开。
// 托瓣的金片、花蕊、真的萼片跟着自己的铰链走，杯和花心不动；外圈先开、里圈后开，合的时候反过来。
// 尺寸照真的量（厘米），s 是这朵放大几倍。
import * as THREE from 'three';
import { GEMS, gemMesh, tint, petalPts, ringPetal } from './gems.js';
import { sweep, wire, merge, metalMat, grains } from './metal.js';
import { cabochonMesh, setRose as bakeRose } from './cabochon.js';
import { petalPreview } from './petal-preview.js';

function setRose(stone, petals) {
  if (stone.userData.posePetals) stone.userData.posePetals(petals);
  else bakeRose(stone, petals);
}
import { LILY, LILY_PEARL } from './lily.js';

const DEG = Math.PI / 180, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), XA = V3(1, 0, 0), Y = V3(0, 1, 0), Z = V3(0, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const qa = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
const SEED = rnd => rnd() * 4294967296 >>> 0;

export function rand(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 勿忘我：s = 1 时瓣石 4.4 毫米长、花心 2 毫米、花头 9 毫米上下
const PL = 0.44, HEART = 0.2, ZB = -0.16;
const HEAD = 0.86;          // s = 1 时勿忘我的花头多宽（瓣翘起来以后）
const DROP = 0.07 - ZB;     // s = 1 时花头中心到杯底短管尖有多深：花头要架在金架上面这么高

// 小石头挑颜色浓一点的料：正面看过去要跟宝石册里那颗 6 毫米的同一个颜色（名字、品级是按正面颜色叫的）
export function stoneMesh(st, size, envFor) {
  const g = GEMS[st.key], m = gemMesh(st.key, size, envFor(g, st.cut), st.cut);
  tint(m, g, st.k);
  if (m.material.uniforms?.unit) m.material.uniforms.unit.value = 0.6 / size;
  return m;
}

// 在花头自己的坐标里量高低：从上往下（或从下往上）打一根线，碰到的第一处多高
const ray = new THREE.Raycaster(), DOWN = V3(0, 0, -1);
const hitZ = (objs, x, y, down) => { ray.set(V3(x, y, down ? 5 : -5), down ? DOWN : Z); return ray.intersectObjects(objs, false)[0]?.point.z ?? null; };

// ---------------- 瓣石
// 一片瓣石，摆在这片瓣自己的坐标里：瓣根在原点，顺着 +x 长出去，正面朝 +z。
// half 给了就照轮廓切（瓣尖带口子的，gems.js 的 ringPetal）；不然是勿忘我那种外缘一段圆弧、往瓣根收成小尖的瓣，
// wid 是宽的几成，clip 把伸过分界的点压回去（拼起来的勿忘我瓣石；照轮廓切的梅花、绣球瓣也这样压）。thin 是厚薄的几成。
// pts 给了就照它切（换掉 petalPts，点位摆法一样）。
// 游彩、星光这些只切蛋面的切成椭圆蛋面瓣；珍珠是一颗颗圆珠。
function petalStone(st, L, seed, envFor, { half, wid = 1, thin = 1, clip, pts: cut = petalPts } = {}) {
  const g = GEMS[st.key], env = envFor(g, st.cut);
  let m, at = L / 2, unit;
  if (st.cut === 'petal') {
    if (half) {
      const P = ringPetal(half.map(([x, y]) => [x * wid, y]), L, rand(seed), thin);
      if (clip) for (const p of P.pts) { const v = V3(p[1] + L / 2, -p[0], p[2]); clip(v); p.splice(0, 3, -v.y, v.x - L / 2, v.z); }   // 倒到瓣自己的坐标里压，再倒回来
      m = gemMesh(st.key, L, env, 'petal', undefined, P);
      m.rotation.z = -Math.PI / 2;   // 轮廓是顺着 y 切的，转成顺着 x
    } else {
      const pts = cut(L, rand(seed), thin).map(([x, y, z]) => { const v = V3(x, y * wid, z); clip?.(v); return [v.x - L / 2, v.y, v.z]; });
      m = gemMesh(st.key, L, env, 'petal', undefined, pts);
    }
    unit = 0.6 / (1.66 * 0.268 * thin * L / 0.6);   // 瓣上下一共 1.66 × 0.268L 厚，正面看过去走的路跟同样深的圆钻差不多
  } else if (st.cut === 'cabochon') {
    m = gemMesh(st.key, 0.8 * L, env, 'cabochon', { ratio: 0.64 * wid, dome: 0.4, piece: seed });   // piece：瓣是从一大块料里各切一小块（幽灵水晶按它挑这瓣截到晶体哪儿）
    at = 0.56 * L;
    unit = 0.6 / (0.8 * L);
  } else {
    m = gemMesh(st.key, 0.62 * L * Math.min(1, wid), env, 'pearl');
    m.userData.bead = 0.31 * L * Math.min(1, wid);   // 珠子的半径：托它的金片照这个收（underStrip）
    at = 0.56 * L;
  }
  m.userData.petalTint = k => tint(m, g, k);
  m.userData.petalTint(st.k);
  if (unit && m.material.uniforms?.unit) m.material.uniforms.unit.value = unit;
  m.position.x = at;
  return m;
}
// 照轮廓切的瓣（半边，瓣尖在上，长按 2 算；见 ringPetal）
// 樱花瓣：倒卵形，最宽在上半截，瓣尖正中一道 V 口子（深一成多），往下收成窄窄的瓣爪
const SAKURA_PETAL = [[0, 0.78], [-0.1, 0.93], [-0.26, 1], [-0.46, 0.98], [-0.64, 0.86], [-0.76, 0.64], [-0.78, 0.4], [-0.72, 0.12],
  [-0.58, -0.22], [-0.38, -0.56], [-0.18, -0.84], [0, -1]];
// 梅花瓣：近圆，圆头不带口子，最宽在正中略上，往下收成一小截瓣爪
const MUME_PETAL = [[0, 1], [-0.32, 0.94], [-0.6, 0.76], [-0.79, 0.49], [-0.86, 0.17], [-0.81, -0.15], [-0.66, -0.41], [-0.46, -0.59], [-0.27, -0.68],
  [-0.12, -0.86], [0, -1]];
// 绣球的萼片：宽卵形到圆菱形，宽是长的九成多，最宽在正中略下，瓣尖圆里带一点尖
const HYDRANGEA_SEPAL = [[0, 1], [-0.21, 0.93], [-0.44, 0.8], [-0.64, 0.6], [-0.81, 0.38], [-0.94, 0.12], [-0.96, -0.08], [-0.88, -0.3], [-0.73, -0.55],
  [-0.5, -0.78], [-0.23, -0.94], [0, -1]];
// 紫罗兰的下瓣：最大最宽，瓣尖微微凹一点
const VIOLET_LIP = [[0, 0.9], [-0.12, 0.98], [-0.34, 1], [-0.56, 0.93], [-0.74, 0.76], [-0.84, 0.52], [-0.84, 0.24], [-0.74, -0.08],
  [-0.54, -0.44], [-0.3, -0.76], [0, -1]];

// ---------------- 铰链
// 一片瓣（一根花蕊、一片萼）装在一个铰链上。base 是全开时瓣根在哪 [离轴多远, 多高]，az 朝哪；铰链在瓣根往外 d0
// （勿忘我的瓣根伸到花心底下，铰链挪到花心外沿，合拢时瓣根往下沉，不顶花心）。
// open、shut 是全开、花苞时的 [翘起多少, 绕自己长轴扭多少]（扭了才能一片压一片地合拢，像真花苞那样旋着包）；
// lag 是晚开多少：bloom 走过 lag 才开始动。objs、metal 都摆在瓣自己的坐标里（瓣根在原点，顺着 +x）。
const turn = (sl, tilt, tw) => qa(Z, sl.az).multiply(qa(Y, -tilt)).multiply(qa(XA, tw));
const baseAt = sl => V3(sl.base[0] * Math.cos(sl.az), sl.base[0] * Math.sin(sl.az), sl.base[1]);
const hingeAt = sl => baseAt(sl).add(V3(sl.d0 ?? 0, 0, 0).applyQuaternion(turn(sl, ...sl.open)));
const prog = (sl, b) => { const lag = sl.lag ?? 0; return Math.min(1, Math.max(0, (b - lag) / (1 - lag))); };
function poseAt(sl, b) {
  const u = prog(sl, b);
  return turn(sl, lerp(sl.shut[0], sl.open[0], u), lerp(sl.shut[1], sl.open[1], u));
}
// 量高低用：把一个铰链上的石头摆到全开的位置（花头坐标）；local 是摆在瓣自己的坐标里
function atOpen(sl) {
  const M = new THREE.Matrix4().compose(baseAt(sl), turn(sl, ...sl.open), V3(1, 1, 1));
  for (const m of sl.objs) { m.updateMatrix(); m.matrixWorld.multiplyMatrices(M, m.matrix); }
  return sl.objs;
}
const local = m => { m.updateMatrix(); m.matrixWorld.copy(m.matrix); return m; };

// ---------------- 金件
// 托瓣的金片：一条直的扁金片，顺着瓣从 x0 伸到 x1，整条压到瓣背底下、离瓣背一丝（在瓣自己的坐标里量）。
function underStrip(stone, x0, x1, s, w = 0.065) {
  // 珍珠是圆珠，粘在珠底正中：一根平平的金臂从花心底下伸到珠底，梢头收在珠子正底下（从上面看被珠子挡着）。
  // 照瓣石那样贴着石头背面走，金片只有珠子底下那一小截：珠子悬在半空，梢头还从珠底戳出一根尖
  if (stone.userData.bead) {
    const r = stone.userData.bead, z = stone.position.z - r - 0.012 * s;
    const P = Array.from({ length: 7 }, (_, i) => V3(x0 + (stone.position.x - x0) * i / 6, 0, z));
    return sweep(P, P.map((_, i) => w * s * (1 - 0.6 * (i / 6) ** 2)), P.map(() => Math.max(0.02, 0.028 * s)));
  }
  local(stone);
  const S = Array.from({ length: 7 }, (_, i) => x0 + (x1 - x0) * i / 6).map(x => [x, hitZ([stone], x, 0, false)]).filter(([, z]) => z !== null);
  if (S.length < 2) return null;
  const [r0, z0] = S[0], [r1, z1] = S.at(-1), line = r => z0 + (z1 - z0) * (r - r0) / (r1 - r0);
  const drop = Math.max(...S.map(([r, z]) => line(r) - (z - 0.03 * s)));
  const P = S.map(([r]) => V3(r, 0, line(r) - drop));
  return sweep(P, P.map((_, i) => w * s * (1 - 0.82 * (i / (P.length - 1)) ** 2)), P.map(() => Math.max(0.02, 0.028 * s)));
}
// 金杯：圆头朝上（顶在 top），往下收成短管那么细，杯底一截短管（0.07 s）焊到金架上。
function cupGeo(top, rTop, s, bottom = ZB * s) {
  const C = Array.from({ length: 9 }, (_, i) => V3(0, 0, lerp(top - 0.94 * rTop, bottom, i / 8)));
  const cr = i => 2 * lerp(rTop, 0.035 * s, smooth(0, 1, i / 8));
  const cup = sweep(C, C.map((_, i) => cr(i)), C.map((_, i) => cr(i)));
  return [cup, wire([V3(0, 0, bottom), V3(0, 0, bottom - 0.07 * s)], 0.035 * s)];
}
// 杯口：比花心附近的瓣背再低一丝
function cupTop(petals, s, rs = [0.03, 0.06, 0.085]) {
  let top = Infinity;
  for (let k = 0; k < 10; k++) for (const r of rs) {
    const z = hitZ(petals, r * s * Math.cos(k * Math.PI / 5), r * s * Math.sin(k * Math.PI / 5), false);
    if (z !== null) top = Math.min(top, z);
  }
  return (top === Infinity ? -0.03 * s : top) - 0.012 * s;
}
// 一片尖金片（萼片）：顺着 +x 长 len，最宽 wid 在三成处，梢头收尖，中间微微拱起
function blade(len, wid, s) {
  const P = Array.from({ length: 9 }, (_, i) => V3(len * i / 8, 0, 0.08 * len * Math.sin(Math.PI * i / 8)));
  const w = P.map((_, i) => { const t = i / 8; return Math.max(0.006 * s, wid * (t < 0.3 ? 0.6 + 0.4 * t / 0.3 : (1 - (t - 0.3) / 0.7) ** 0.8)); });
  return sweep(P, w, P.map(() => 0.014 * s));
}
// 水仙的金盏（副冠）：一只往外撇口的小金杯，杯底在原点。下面收、上面撇开，撇开的那截朝上接得住顶光
// （贴身朝侧面的抛光金从花册的机位看是黑的，映的是脚下的黑丝绒）；壁有一点厚，杯底通到底下的管口。
// 口沿微微起波（十二个浅浪），压一圈米粒；杯壁顺着浪打十二道浅棱（里外一起往外鼓，越往杯底越浅；真花的副冠也带浅褶），
// 抛光的金一道朝光一道背光，读成一明一暗，不是一片暗镜面。r 是杯口半径，hh 是高；v 成高处杯外壁（棱和棱之间）的半径是 r × (0.34 + 0.66 v^2.6)
function corona(r, hh, s) {
  const t = 0.012 * s, wave = (a, v) => 0.008 * s * Math.cos(12 * a) * v ** 3, rib = (a, v) => 0.009 * s * (1 + Math.cos(12 * a)) / 2 * v ** 1.5;
  const O = Array.from({ length: 13 }, (_, i) => new THREE.Vector2(r * (0.34 + 0.66 * (i / 12) ** 2.6), hh * i / 12));
  const I = O.map((p, i) => { const d = O[Math.min(i + 1, 12)].clone().sub(O[Math.max(i - 1, 0)]).normalize(); return p.clone().add(new THREE.Vector2(-d.y, d.x).multiplyScalar(t)); });
  const lip = O[12].clone().add(I[12]).multiplyScalar(0.5).add(new THREE.Vector2(0, t / 2));
  const g = new THREE.LatheGeometry([...O, lip, ...I.reverse()], 96).rotateX(Math.PI / 2), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), a = Math.atan2(y, x), v = Math.max(0, P.getZ(i) / hh), k = 1 + rib(a, v) / Math.hypot(x, y);
    P.setXYZ(i, k * x, k * y, P.getZ(i) + wave(a, v));
  }
  g.computeVertexNormals();   // 棱要照出明暗，法线得跟着重算
  const loop = Array.from({ length: 96 }, (_, k) => { const a = 2 * Math.PI * k / 96; const rr = r - 0.4 * t + rib(a, 1); return V3(rr * Math.cos(a), rr * Math.sin(a), hh + 0.6 * t + wave(a, 1)); });
  return [g, ...grains(loop, 0.0075 * s)];
}
// 水仙的刻面瓣：宽卵形，最宽在四成多处，往前是圆圆的肩，再收成尖拱：两条微鼓的边在瓣尖交成 100° 上下的角（瓣石是凸包，做不出凹的小尖）。点位跟 petalPts 一样摆，x 从 0.16L 到 0.96L，wid 再乘宽。
// 面少而大（花形切工刻面太多，看着乱）：腰一圈十三个点（瓣根平平的一截，苞里外三片的根才合得拢），冠、亭各一道脊、脊两边各两个点，
// 没有台面（平台面在黑丝绒上是一扇黑窗）；一共四十六个面。上下一共 0.165L 厚（开足的花头一成不到）
function narcPts(L, rnd, thin = 1) {
  const x0 = 0.16 * L, len = 0.8 * L, hw = 0.3 * len, T = 0.165 * L * thin, pts = [], j = () => rnd ? (rnd() * 2 - 1) * 0.04 * T : 0;
  const half = u => Math.min(hw * (u < 0.44 ? 0.4 + 0.6 * Math.sin(Math.PI / 2 * u / 0.44) : (1 - ((u - 0.44) / 0.52) ** 2.4) ** (1 / 2.4)),
    len * (1 - u) * (1.25 - 0.5 * (1 - u)));   // 尖拱的边：尖上斜 1.25（半角 51°），往后微微鼓出来，七成多处接上圆肩
  for (const u of [0, 0.16, 0.44, 0.7, 0.86, 0.94]) for (const sd of [1, -1]) pts.push([x0 + len * u, sd * half(u), j()]);
  pts.push([x0 + len, 0, j()]);   // 瓣尖
  for (const [u, z] of [[0.12, 0.37], [0.82, 0.37], [0.18, -0.63], [0.76, -0.63]]) pts.push([x0 + len * u, 0, z * T + j()]);   // 冠、亭各一道脊
  for (const [u, z] of [[0.3, -0.4], [0.62, -0.4], [0.3, 0.25], [0.62, 0.25]]) for (const sd of [1, -1]) pts.push([x0 + len * u, sd * 0.55 * half(u), z * T + j()]);   // 冠、亭上各再一圈四个点
  return pts;
}

// 一根微微往上拱的细丝（花蕊）：顺着 +x 长 len
const bow = (len, k) => Array.from({ length: 6 }, (_, i) => V3(len * i / 5, 0, k * len * Math.sin(Math.PI * i / 5)));
const ball = (p, r) => new THREE.SphereGeometry(r, 10, 8).translate(p.x, p.y, p.z);

// 花心石坐进瓣围出的浅窝：在它底下几圈半径上量瓣面多高、石头底多低，取最紧的那处，再留一丝缝（正中那个小孔，石头尖可以落进去）
function seat(c, petals, size, spin = 0, x0 = 0, y0 = 0) {
  c.rotation.z = spin;
  c.position.set(x0, y0, 0);
  c.updateMatrixWorld(true);
  let need = 0;
  for (const f of [0.2, 0.4, 0.6, 0.8, 0.95]) for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, x = x0 + f * size / 2 * Math.cos(a), y = y0 + f * size / 2 * Math.sin(a);
    const top = hitZ(petals, x, y, true), bot = hitZ([c], x, y, false);
    if (top !== null && bot !== null) need = Math.max(need, top - bot);
  }
  c.position.z = need + 0.004;
  return c;
}

// ---------------- 玫瑰的花苞
// 花苞四圈各自 [翘, 扭, 横着兜, 梢头卷, 瓣根多高, 长, 宽, 厚, 瓣根离轴多远]（度、度、几成、几成、厘米 ×5；卷是负的＝往里收；里圈瓣根抬高，摞在外圈上面收成顶上的旋）。
// 苞里的瓣窄、短、薄，边开边长回开足的大小（真玫瑰也是）：抛物线兜要裹住半径 r 的苞，半宽得小于 0.85 r，不然两边像翅膀支出去、兜深了瓣缘从对面戳出来；表的盒子（s = 1）
const BUD = [[75, 18, 0.5, -0.28, -0.08, 0.40, 0.25, 0.075, 0.03], [83, 24, 0.6, -0.2, -0.06, 0.36, 0.18, 0.07, 0.015], [88, 28, 0.7, -0.12, 0.05, 0.27, 0.13, 0.07, 0.02], [90, 30, 0.9, -0.05, 0.11, 0.23, 0.09, 0.07, 0.01]];
const BOX = [[-0.43, -0.42, -0.12], [0.43, 0.45, 0.5]];   // 25 颗种子、苞到开足的瓣（带抖动）外框是 ±0.40 × −0.39..0.42 × −0.09..0.47（苞的瓣根沉进金杯），四周再留 0.03
const PLATY_BOX = [[-0.42, -0.36, -0.05], [0.42, 0.44, 0.65]];   // 桔梗：苞到开足（三个姿势之间每 0.05 取一档）网格的角都在 ±0.39 × −0.33..0.41 × −0.02..0.62 里，四周再留 0.03
const TULIP_BOX = [[-0.43, -0.1, -0.08], [0.43, 0.61, 0.66]];   // 郁金香（往后仰过 50° 以后）：苞到开足（三个姿势之间每 0.05 取一档）六片网格的角都在 ±0.4 × −0.07..0.58 × −0.05..0.63 里，四周再留 0.03

// ---------------- 各种花
// 每种花：roll 掷这一朵的样子（瓣长短、转角各差一点：手做的），build 搭出来：
// slots 是一个个铰链（瓣、萼、花蕊），still 是不动的石头（花心），metal 是不动的金件（杯、雌蕊）。
// head 是 s = 1 时花头多宽，drop 是花头中心到杯底短管尖多深；stones 是这种花默认配的石头（宝石册里的名字）。
const S36 = Math.sin(36 * DEG), C36 = Math.cos(36 * DEG);
export const KINDS = {
  // 勿忘我：天蓝五瓣，黄心。瓣石边挨边拼成一朵，外缘微微翘起成浅杯；合拢时五片旋着包（紫草科的花苞是旋转着叠的）
  forgetmenot: {
    cn: '勿忘我', head: HEAD, drop: DROP, stones: { petal: '矢车菊蓝蓝宝石', center: '黄色蓝宝石' },
    roll: (rnd, s) => ({
      cup: (13 + 4 * rnd()) * DEG,   // 瓣翘成浅杯，最开始那几版是 15° 上下
      petals: Array.from({ length: 5 }, () => ({ L: PL * s * (1 + (rnd() - 0.5) * 0.06), seed: SEED(rnd) })),
      heart: { size: HEART * s * (1 + (rnd() - 0.5) * 0.05), spin: rnd() * 6.3 },
    }),
    build(h, o, envFor) {
      // 伸过两瓣分界的那点压回分界那道竖面上（拼起来的瓣石就是这样磨的，两片中间只留一丝缝）
      const s = h.s, cs = Math.cos(h.cup), sn = Math.sin(h.cup), sides = [V3(-S36 * cs, C36, S36 * sn), V3(-S36 * cs, -C36, S36 * sn)];
      const clip = v => { for (let k = 0; k < 4; k++) for (const n of sides) { const d = v.dot(n) + 0.0015; if (d > 0) v.addScaledVector(n, -d); } };
      const slots = h.petals.map((p, j) => {
        const m = petalStone(o.petal, p.L, p.seed, envFor, { clip });
        return { petal: true, az: Math.PI / 2 + 2 * Math.PI * j / 5, base: [0, 0], d0: 0.1 * s, open: [h.cup, 0], shut: [58 * DEG, 16 * DEG],
          objs: [m], metal: [underStrip(m, 0.06 * s / cs, 0.3 * s / cs, s)] };
      });
      const petals = slots.flatMap(atOpen), c = seat(stoneMesh(o.center, h.heart.size, envFor), petals, h.heart.size, h.heart.spin);
      return { slots, still: [c], metal: cupGeo(cupTop(petals, s), 0.085 * s, s) };
    },
  },
  // 樱花（染井吉野）：五瓣，倒卵形，瓣尖一道 V 口子（梅花瓣是圆的，没有口子）；花蕊二三十根，花丝白、花药黄，
  // 雌蕊一根比花蕊高一点；萼片五片，开了往下反卷。宝石做：瓣是照轮廓切的瓣石，花丝是细金丝、花药一粒小黄石，
  // 萼片是五片尖金片，长在两瓣之间：合着的时候把花苞兜住，开了往下卷
  sakura: {
    cn: '樱花', head: 1.36, drop: 0.23, stones: { petal: '粉色蓝宝石', center: '黄色蓝宝石' },
    roll: (rnd, s) => ({
      cup: (10 + 4 * rnd()) * DEG,
      petals: Array.from({ length: 5 }, () => ({ L: 0.62 * s * (1 + (rnd() - 0.5) * 0.06), seed: SEED(rnd), da: (rnd() - 0.5) * 5 * DEG, dt: (rnd() - 0.5) * 5 * DEG })),
      stamens: Array.from({ length: 20 }, (_, k) => ({ az: 2 * Math.PI * (k + 0.6 * rnd()) / 20, len: s * (0.24 + 0.1 * rnd()) * (k % 2 ? 0.86 : 1), tilt: ((k % 2 ? 52 : 36) + 8 * rnd()) * DEG })),
    }),
    build(h, o, envFor) {
      const s = h.s, slots = h.petals.map((p, j) => {
        const m = petalStone(o.petal, p.L, p.seed, envFor, { half: SAKURA_PETAL });
        return { petal: true, az: Math.PI / 2 + 2 * Math.PI * j / 5 + p.da, base: [0.075 * s, 0], open: [h.cup + p.dt, 0], shut: [70 * DEG, 22 * DEG],
          objs: [m], metal: [underStrip(m, 0.04 * s, 0.3 * s, s, 0.08)] };
      });
      const petals = slots.flatMap(atOpen);
      for (let j = 0; j < 5; j++) slots.push({ az: Math.PI / 2 + 2 * Math.PI * (j + 0.5) / 5, base: [0.1 * s, -0.03 * s], open: [-48 * DEG, 0], shut: [50 * DEG, 0],
        objs: [], metal: [blade(0.24 * s, 0.075 * s, s)] });
      for (const st of h.stamens) {
        const a = stoneMesh(o.center, 0.05 * s, envFor);
        a.position.set(st.len, 0, 0);
        slots.push({ az: st.az, base: [0.045 * s, 0.02 * s], open: [st.tilt, 0], shut: [84 * DEG, 0], lag: 0.35, objs: [a], metal: [wire(bow(st.len, 0.03), 0.011 * s)] });
      }
      const pistil = [wire([V3(0, 0, 0), V3(0, 0, 0.27 * s)], 0.014 * s), ball(V3(0, 0, 0.27 * s), 0.022 * s)];
      return { slots, still: [], metal: [...cupGeo(cupTop(petals, s, [0.06, 0.08, 0.1]), 0.1 * s, s), ...pistil] };
    },
  },
  // 雏菊：一圈细长白瓣（舌状花）围着一大颗黄心（管状花挤成的圆盘）。舌状花常是 21 片（斐波那契数，菊科里很常见）；
  // 黄心是一大颗圆明亮式（玫瑰切平底漏光，坐在金杯上发暗）。雏菊夜里会合上、早上再开（英文名 day's eye 就是这么来的）
  daisy: {
    cn: '雏菊', head: 1.6, drop: 0.35, stones: { petal: '白钻', center: '黄色蓝宝石' },
    roll: (rnd, s) => ({
      rays: Array.from({ length: 21 }, (_, k) => ({ az: 2 * Math.PI * (k + (rnd() - 0.5) * 0.3) / 21, L: 0.6 * s * (1 + (rnd() - 0.5) * 0.1), tilt: (4 + 6 * rnd()) * DEG, seed: SEED(rnd) })),
      disc: { size: 0.44 * s, spin: rnd() * 6.3 },
    }),
    build(h, o, envFor) {
      const s = h.s, slots = h.rays.map((r, k) => {
        const m = petalStone(o.petal, r.L, r.seed, envFor, { wid: 0.28, thin: 0.7 });
        return { petal: true, az: r.az, base: [0.17 * s, (k % 2 ? 0.016 : 0) * s], open: [r.tilt, 0], shut: [68 * DEG, 10 * DEG], objs: [m], metal: [underStrip(m, 0.03 * s, 0.26 * s, s, 0.035)] };
      });
      const petals = slots.flatMap(atOpen), disc = o.center;
      const c = seat(stoneMesh(disc, h.disc.size, envFor), petals, h.disc.size, h.disc.spin);
      return { slots, still: [c], metal: cupGeo(cupTop(petals, s, [0.1, 0.14, 0.18]), 0.2 * s, s, -0.28 * s) };
    },
  },
  // 紫罗兰（香堇菜）照真花长：脸朝前，五瓣不一样，瓣都圆圆饱满（11/27：瓣瘦了不像）——两片上瓣微微往后仰，叠在最底下；两片侧瓣朝两边略往下，压着上瓣的边；
  // 下瓣最宽、朝下，盖在最上面。默认坦桑石：紫罗兰那种蓝紫（坦桑石三色，转着看在蓝和紫之间走）。
  // 脸的正中：一粒小黄石是花心，三粒小白钻围在它下面和两边，是喉部那一块白和侧瓣根上的白须。
  // 下瓣后面伸出一截金距（紫罗兰下瓣往后的那截空管），五片细金萼往后反卷
  violet: {
    cn: '紫罗兰', head: 1.1, drop: 0.23, stones: { petal: '坦桑石深浅0.72', center: '黄色蓝宝石' },
    roll: (rnd, s) => ({ jit: Array.from({ length: 5 }, () => ({ seed: SEED(rnd), da: (rnd() - 0.5) * 4 * DEG, dl: 1 + (rnd() - 0.5) * 0.06 })), heart: { size: 0.08 * s, spin: rnd() * 6.3 } }),
    build(h, o, envFor) {
      const s = h.s, P = [
        { az: 117, L: 0.48, wid: 0.92, z: -0.075, tilt: -8 }, { az: 63, L: 0.48, wid: 0.92, z: -0.04, tilt: -4 },   // 上瓣（一片压一片）
        { az: 196, L: 0.46, wid: 0.9, z: 0, tilt: 5 }, { az: -16, L: 0.46, wid: 0.9, z: 0, tilt: 5 },               // 侧瓣
        { az: 270, L: 0.53, wid: 1.1, z: 0.05, tilt: 3, lip: true },                                             // 下瓣
      ];
      const slots = P.map((p, j) => {
        const jt = h.jit[j], m = petalStone(o.petal, p.L * s * jt.dl, jt.seed, envFor, { wid: p.wid, thin: 0.72 });
        return { petal: true, az: p.az * DEG + jt.da, base: [0.04 * s, p.z * s], open: [p.tilt * DEG, 0], shut: [58 * DEG, 8 * DEG], lag: p.lip ? 0.15 : 0,
          objs: [m], metal: [underStrip(m, 0.04 * s, 0.24 * s, s, 0.05)] };
      });
      const petals = slots.flatMap(atOpen), c = seat(stoneMesh(o.center, h.heart.size, envFor), petals, h.heart.size, h.heart.spin);
      const white = { key: 'diamond', k: GEMS.diamond.k ?? 1, cut: 'brilliant' }, eye = [[0, -0.075], [-0.068, -0.02], [0.068, -0.02]]
        .map(([x, y], i) => seat(stoneMesh(white, 0.055 * s, envFor), petals, 0.055 * s, i, x * s, y * s));
      for (let j = 0; j < 5; j++) slots.push({ az: (90 + 36 + 72 * j) * DEG, base: [0.1 * s, -0.05 * s], open: [-32 * DEG, 0], shut: [42 * DEG, 0], objs: [], metal: [blade(0.22 * s, 0.045 * s, s)] });
      const spur = wire([V3(0, -0.04 * s, -0.06 * s), V3(0, -0.13 * s, -0.12 * s), V3(0, -0.2 * s, -0.1 * s)], 0.03 * s);
      return { slots, still: [c, ...eye], metal: [...cupGeo(cupTop(petals, s), 0.08 * s, s), spur] };
    },
  },
  // 玫瑰（照 11/27 的两张参考：一把压出来的粉玫瑰珠、一把带金箔的树脂玫瑰）：整颗石头雕成一朵玫瑰——
  // 十五片厚瓣连成一块，整体一只扁圆的穹顶，正中裹着一个旋；瓣面切成平的刻面，棱和瓣缝利落（cabochon.js 的整颗雕的玫瑰）。
  // 默认粉色蓝宝石。参考里金箔那种闪，宝石里是日长石：长石里一片片铜片，转到镜面方向一齐闪，日长石雕成玫瑰就是那样。
  // 开花：瓣跟别的花一样从合拢转到张开，石头的样子跟着变；底下一只小金杯（原来还有五片往下反卷的金萼，12/01 不好看拿掉了，原样存在 parts/1201-rose-sepals/）
  rose: {
    cn: '玫瑰', head: 0.78, drop: 0.33, stones: { petal: '粉色蓝宝石' },
    roll: rnd => ({ petals: Array.from({ length: 15 }, () => ({ da: (rnd() - 0.5) * 16 * DEG, dl: 1 + (rnd() - 0.5) * 0.18, dt: (rnd() - 0.5) * 10 * DEG })) }),   // 片片长短、转角、翘得不一样，外圈才不是一只五边形
    mesh(h, o, envFor) {
      // 开足就是 11/28 以前的「半开」（原来开足那个形态不好看）：倾角、扭角、每片抖动 dt 的几成都按那时 b = 0.5 折算，跟原来逐像素一样。
      // 花苞照真玫瑰刚露色那种：瓣几乎立直、拧着一片压一片，横着兜得深（裹住苞）、梢头往里收（顶上尖），瓣窄短薄（见 BUD）
      const s = h.s, RINGS = [   // 一圈几片、长、宽、厚、横着兜、梢头卷、瓣根离轴多远、多高、开足翘、扭、抖动几成、苞里翘、扭、兜、卷，转开几度、刻面顺着瓣几段 × 横着几段（瓣越小段越少，刻面差不多大，瓣心不碎；只用偶数：试过奇数，表跟解析的面对不上、出一片片麻点，没查清为什么）
        { n: 5, L: 0.44, W: 0.52, T: 0.11, cup: 0.42, curl: 0.06, r: 0.07, z: 0, tilt: 55, tw: 12.5, dk: 1 / 2, bud: BUD[0], off: 0, cuts: [6, 6] },
        { n: 5, L: 0.36, W: 0.44, T: 0.1, cup: 0.55, curl: 0.03, r: 0.055, z: 0.06, tilt: 68, tw: 250 / 17, dk: 7 / 17, bud: BUD[1], off: 36, cuts: [4, 4] },
        { n: 3, L: 0.28, W: 0.36, T: 0.09, cup: 0.8, curl: 0, r: 0.035, z: 0.11, tilt: 552 / 7, tw: 145 / 7, dk: 2 / 7, bud: BUD[2], off: 20, cuts: [4, 4] },
        { n: 2, L: 0.22, W: 0.28, T: 0.08, cup: 1.1, curl: 0, r: 0.015, z: 0.14, tilt: 940 / 11, tw: 290 / 11, dk: 1 / 11, bud: BUD[3], off: 70, cuts: [2, 4] },
      ];
      let k = 0;
      const P = RINGS.flatMap((R, ri) => Array.from({ length: R.n }, (_, j) => {
        const p = h.petals[k++];
        return { az: Math.PI / 2 + (R.off + 360 * j / R.n) * DEG + p.da, base: [R.r * s, R.z * s], open: [R.tilt * DEG + p.dt * R.dk, R.tw * DEG],
          shut: [R.bud[0] * DEG, R.bud[1] * DEG], cupB: R.bud[2], curlB: R.bud[3], zB: R.bud[4] * s, rB: R.bud[8] * s, LB: R.bud[5] * s * p.dl, WB: R.bud[6] * s * p.dl, TB: R.bud[7] * s, lag: 0.18 * ri, L: R.L * s * p.dl, W: R.W * s * p.dl, T: R.T * s, cup: R.cup, curl: R.curl, cuts: R.cuts };
      }));
      // 料是透的，只留一丝雾（每厘米散开 0.4：瓣心那几片小瓣里光走不出去的地方，不至于一个个黑洞）；石头底下封底衬箔（cabochon.js 的 outEnv），
      // 往下漏的光被箔反回来，不靠雾也透着自己的颜色。瓣只一两毫米厚，颜色取料的一倍二。
      // 这两个数（雾 0.4、颜色一倍二）当初是在 head 1.12 的尺寸上调的，定下来的是那时的粉；head 改成量出来的真宽 0.78 以后花册把它画大了 1.12 / 0.78 倍，
      // 光在石头里走的路跟着长，颜色就偏红。所以两个都乘 0.78 / 1.12，走过的总吸收、总散射跟原来一样
      const sc = 0.78 / 1.12, g = new THREE.Group(), gem = { ...GEMS[o.petal.key], haze: Math.max(GEMS[o.petal.key].haze ?? 0, 0.4 * sc) }, M4 = new THREE.Matrix4();
      const stone = h.preview ? petalPreview(gem, envFor(gem, 'rose'), 0.6*s) : cabochonMesh({ ...gem, rose: { lo: BOX[0].map(v => v * s), hi: BOX[1].map(v => v * s), blend: 0.003 * s } }, 1.2 * s, envFor(gem, 'rose'));   // 雕件进打火彩的那间：四周亮一些，透明的料才有光
      stone.userData.petalTint = k => tint(stone, gem, 1.2 * sc * k);
      stone.userData.petalTint(o.petal.k);
      const cup = cupGeo(-0.02 * s, 0.09 * s, s, -0.26 * s);   // 金杯坐在外圈瓣根底下
      const setBloom = b => {
        const ps = P.map(p => { const u = prog(p, b); return { ...p, L: lerp(p.LB, p.L, u), W: lerp(p.WB, p.W, u), T: lerp(p.TB, p.T, u), cup: lerp(p.cupB, p.cup, u), curl: lerp(p.curlB, p.curl, u), R: new THREE.Matrix3().setFromMatrix4(M4.makeRotationFromQuaternion(poseAt(p, b))).transpose(), B: baseAt({ ...p, base: [lerp(p.rB, p.base[0], u), lerp(p.zB, p.base[1], u)] }) }; });
        setRose(stone, ps);
      };
      setBloom(h.bloom ?? 1);
      g.add(stone);
      g.add(new THREE.Mesh(merge(cup), metalMat(o.metal)));
      return { group: g, setBloom };
    },
  },
  lily: LILY,   // 铃兰是一枝，搭法不一样（lily.js）
  'lily-pearl': LILY_PEARL,
  // 水仙（中国水仙，单瓣的那种叫「金盏银台」）：六片白色花被片分两轮，外三片稍宽、稍低，瓣尖一个小尖；内三片压在上面。
  // 正中一只金黄的浅杯是副冠：高约花被片的三分之一、口径约花径的三分之一，口沿微微起波；六枚雄蕊藏在杯底的管口。
  // 宝石做：瓣默认白钻，切成面少而大的刻面瓣（narcPts），跟雏菊的白瓣一个路子。
  // 金盏是一只撇口的小金杯，杯里坐一颗黄色蓝宝石，台面低于杯口；六粒小金珠镶住它，既是爪，也是六枚花药。
  // 花苞时外三片合成一颗三面的小尖苞，内三片和金盏小小地藏在里面（真花的副冠也是边开边长），开的时候一起长回来
  narcissus: {
    cn: '水仙', head: 1.02, drop: 0.23, stones: { petal: '白钻', center: '黄色蓝宝石' },
    roll: (rnd, s) => ({
      petals: Array.from({ length: 6 }, () => ({ seed: SEED(rnd), da: (rnd() - 0.5) * 6 * DEG, dl: 1 + (rnd() - 0.5) * 0.05, dt: (rnd() - 0.5) * 3 * DEG })),
      heart: { spin: rnd() * 6.3 },
    }),
    build(h, o, envFor) {
      // 外轮（j 双数）、内轮：瓣长（petalStone 的 L：瓣石长是它的八成）、宽几成、铰链离轴多远、多高、瓣根伸到铰链里面多少、开足翘几度、
      // 苞里翘、扭（度）、苞里多大（等比例缩，石头里的光路才对；铰链不跟着缩）、晚开多少
      // 开足翘的角度（外 −3.5°、内 −0.5°）是挑过的：差个半度一度，花册三处开足格里就有一整面瓣正好把一盏小射灯反进镜头，泛一大团光晕或一颗带色晕的火彩
      const s = h.s, RW = [{ L: 0.575, wid: 1, r: 0.08, z: 0, in: 0.04, tilt: -3.5, shut: [103, 0], grow: 0.5, lag: 0 }, { L: 0.525, wid: 0.94, r: 0.05, z: 0.07, in: 0, tilt: -0.5, shut: [92, 0], grow: 0.12, lag: 0 }];
      const slots = h.petals.map((p, j) => {
        const R = RW[j % 2], L = R.L * s * p.dl, m = petalStone(o.petal, L, p.seed, envFor, { pts: narcPts, wid: R.wid });
        m.position.x -= 0.16 * L + R.in * s;
        return { petal: true, az: -Math.PI / 2 + j * Math.PI / 3 + p.da, base: [R.r * s, R.z * s], open: [R.tilt * DEG + p.dt, 0], shut: R.shut.map(a => a * DEG),
          grow: R.grow, objs: [m] };   // 不垫金片：瓣根压在杯口上，苞里垫的金片露在苞外面
      });
      const petals = slots.flatMap(atOpen);
      // 金盏：口径 0.33、高 0.15，杯底坐在内轮瓣根那一圈里，比内轮的铰链高一丝（不压着内轮的瓣根）；石头的腰坐在杯里壁比它宽一丝的那一圈上（杯壁的式子倒过来解）；
      // 黄石直径 0.166：台面比杯口的浪谷低 0.015，坐进杯里（原来 0.18 那颗台面只比浪谷低 0.007；杯往下收得快，石头要坐低就得小一点）
      const rc = 0.165 * s, hh = 0.15 * s, rs = 0.083 * s, zg = hh * (((rs + 0.004 * s + 0.015 * s) / rc - 0.34) / 0.66) ** (1 / 2.6);
      const c = stoneMesh(o.center, 2 * rs, envFor);
      c.rotation.z = h.heart.spin;
      c.position.z = zg;
      const beads = Array.from({ length: 6 }, (_, j) => { const a = Math.PI / 2 + j * Math.PI / 3; return ball(V3(0.96 * rs * Math.cos(a), 0.96 * rs * Math.sin(a), zg + 0.012 * s), 0.02 * s); });
      // 金盏连石头、金珠装在一个不转的铰链上：苞里只有 0.04 大（再大，从外瓣之间的缝里看得见金），从一开始就跟着瓣长
      slots.push({ az: 0, base: [0, (RW[1].z + 0.01) * s], open: [0, 0], shut: [0, 0], grow: 0.04, objs: [c], metal: [...corona(rc, hh, s), ...beads] });
      return { slots, still: [], metal: cupGeo(cupTop(petals, s), 0.045 * s, s) };
    },
  },
  // 桔梗：跟玫瑰一样整颗雕（cabochon.js 的整颗雕），花冠合生，五片裂片并成一颗坦桑石，下半截一片叠着一片，读成合生的那只碗；上半截各自收成尖。
  // 裂片最宽在瓣长三成半处，开足是尖头（尖角八十多度），刻面横着切双数段，中线上正好一道棱当中脉。三个姿势都靠翘和沿瓣长弯摆，瓣不缩放：
  // 苞是瓣根斜着往外、上半截往里弯过 140°，五个瓣尖在顶上碰头，合成一只鼓鼓的小气球（宽 0.46、高 0.5，是开足宽的六成）；
  // 苞里瓣尖是圆头、横着兜得深，五片在缝上才叠得住（尖头的话上半截叠不上，缝里看得见花心），缝是一道浅沟。开足是碗口往外弯过 75°、梢头微微往后卷。
  // 一个瓣尖朝后（画面里朝上）。底下照玫瑰衬箔。花心一根短金花柱，顶上一颗白钻小星是五裂的柱头；底下一只小金托，五片短金萼跟裂片错开
  platycodon: {
    cn: '桔梗', head: 0.78, drop: 0.23, stones: { petal: '坦桑石', center: '白钻' },
    roll: () => ({}),
    mesh(h, o, envFor) {
      // 苞、半开、开足三个姿势，中间两段各自线性插（苞到开足直接插的话，半开那格瓣尖还往里勾着）：[翘, 沿瓣长弯（度，负的往瓣面、往里弯）, 长, 宽, 厚, 横着兜, 梢头卷, 瓣根离轴, 瓣根高, 瓣尖多尖]
      const s = h.s, KEY = [[46, -140, 0.64, 0.36, 0.09, 0.6, 0, 0.03, 0, 0], [68, 0, 0.64, 0.36, 0.09, 0.35, 0.06, 0.03, 0, 0.6], [75, 75, 0.64, 0.38, 0.09, 0.2, 0.06, 0.03, 0, 1]];
      const pose = b => { const k = b < 0.5 ? 0 : 1, t = b < 0.5 ? 2 * b : 2 * b - 1; return KEY[k].map((v, i) => lerp(v, KEY[k + 1][i], t)); };
      const g = new THREE.Group(), gem = GEMS[o.petal.key], M4 = new THREE.Matrix4();
      const stone = h.preview ? petalPreview(gem, envFor(gem, 'rose'), 0.6*s) : cabochonMesh({ ...gem, rose: { lo: PLATY_BOX[0].map(v => v * s), hi: PLATY_BOX[1].map(v => v * s), blend: 0.003 * s } }, 1.2 * s, envFor(gem, 'rose'));
      stone.userData.petalTint = k => tint(stone, gem, 2.2 * k);
      stone.userData.petalTint(o.petal.k);   // 瓣 0.9 毫米厚（玫瑰外圈 1.1），颜色取料的两倍二、不加雾（加 0.25 的雾反倒暗一点、灰一点），花册里是浓的坦桑石蓝紫，又不发黑。
      // 厚 0.6 毫米时苞上一整面刻面正把灯反进镜头，亮成一团光晕；加到 0.9 那面挪开了，改厚要回头看苞
      // 花心：一根短金花柱，顶上一颗白钻小星（五个角对着两片裂片之间），花柱根上五粒小金珠是花药
      const rs = 0.05 * s, zs = 0.24 * s, star = stoneMesh({ ...o.center, cut: 'star' }, 2 * rs, envFor);
      star.rotation.z = Math.PI / 5;
      star.geometry.computeBoundingBox();
      star.position.z = zs - star.geometry.boundingBox.min.z;
      const heart = [wire([V3(0, 0, 0.02 * s), V3(0, 0, zs + 0.004 * s)], 0.012 * s),
        ...Array.from({ length: 5 }, (_, j) => { const a = Math.PI / 2 + 2 * Math.PI * j / 5; return ball(V3(0.026 * s * Math.cos(a), 0.026 * s * Math.sin(a), 0.035 * s), 0.012 * s); })];
      // 金萼：五片短而宽、近乎平着略上翘，长在两片裂片之间，朝上的面接得住顶光
      const sepals = Array.from({ length: 5 }, (_, j) => { const az = (90 + 36 + 72 * j) * DEG; return blade(0.1 * s, 0.1 * s, s).rotateY(-10 * DEG).rotateZ(az).translate(0.03 * s * Math.cos(az), 0.03 * s * Math.sin(az), -0.02 * s); });
      const cup = cupGeo(-0.01 * s, 0.05 * s, s, -0.16 * s);
      const setBloom = b => {
        const [tilt, bend, L, W, T, cp, curl, r, z, tip] = pose(b);
        setRose(stone, Array.from({ length: 5 }, (_, j) => {
          const sl = { az: Math.PI / 2 + 2 * Math.PI * j / 5 };
          return { R: new THREE.Matrix3().setFromMatrix4(M4.makeRotationFromQuaternion(turn(sl, tilt * DEG, 0))).transpose(), B: V3(r * s * Math.cos(sl.az), r * s * Math.sin(sl.az), z * s),
            L: L * s, W: W * s, T: T * s, cup: cp, curl, bend: bend * DEG, cuts: [6, 6], wide: 0.35, tip };
        }));
      };
      setBloom(h.bloom ?? 1);
      g.add(stone, star);
      const fixed = [...cup, ...sepals, ...heart];
      g.add(new THREE.Mesh(merge(fixed), metalMat(o.metal)));
      return { group: g, setBloom };
    },
  },
  // 梅花（红梅）：五片近圆的瓣，圆头，没有樱花瓣尖那道口子，微微兜着；花蕊多，放射着，顶上小小的黄花药。
  // 宝石做：照樱花那段搭，瓣是照轮廓切的圆瓣石，相邻两片在最宽处挨着；十六根短金丝一高一低放射着，每根顶一粒小金珠当花药，
  // 正中一根短花柱；五片短金萼长在两瓣之间。花苞是一颗圆的小红宝石（苞石）坐在五片缩小的瓣里，五片瓣斜着抱住它
  mume: {
    cn: '梅花', head: 1.45, drop: 0.23, stones: { petal: '红宝石' },
    roll: (rnd, s) => ({
      cup: (14 + 3 * rnd()) * DEG,   // 开足翘 14–17° 是挑过的：12–15° 时三格页开足那朵右瓣把一盏小射灯反进镜头，泛一团红光晕
      petals: Array.from({ length: 5 }, () => ({ L: 0.56 * s * (1 + (rnd() - 0.5) * 0.04), seed: SEED(rnd), dt: (rnd() - 0.5) * 3 * DEG })),
    }),
    build(h, o, envFor) {
      // 花苞：瓣翘 85°、等比例缩到三成半（铰链不缩），五片斜着抱住苞心一颗圆的小红宝石（苞石）；花蕊、花柱缩得更小，藏在苞石底下。
      // 85° 是原来那条开合路（95° 到开足）上 L 那一格的翘角：瓣在苞里停到 L 才动，往后翘角跟原来一样，半开、开足的每一面都照原来的角度反光，只是半开的瓣小半成
      // 圆瓣宽，五片平的瓣石合不成一颗封顶的球（要合拢就得把瓣两边磨窄），所以顶上不合，由苞石把口填满；铰链离轴 0.12，开的一路上瓣两边只磨掉一丝（宽从长的 0.84 磨到 0.81）。
      // 磨瓣两边照的还是原来翘 95° 那条路（SHUT）：苞里翘得比它小，同一个翘角时瓣更小，那条路的分界管得住
      // 两瓣分界是过轴的竖面。瓣从花苞开到开足（翘角、大小一起走），一路上取十一档，把那一档的分界倒回瓣自己的坐标里，哪一档都不许伸过去（照勿忘我只留一丝缝）
      const s = h.s, r0 = 0.12 * s, SHUT = [95 * DEG, 0.35], L = 0.12;
      const clipFor = open => {
        const seams = Array.from({ length: 11 }, (_, i) => i / 10).flatMap(u => {
          const q = qa(Y, -lerp(SHUT[0], open, u)).invert(), k = lerp(SHUT[1], 1, u);
          return [V3(-S36, C36, 0), V3(-S36, -C36, 0)].map(n => [n.clone().applyQuaternion(q), (S36 * r0 - 0.0015) / k]);
        });
        return v => { for (let i = 0; i < 8; i++) for (const [m, w] of seams) { const d = v.dot(m) - w; if (d > 0) v.addScaledVector(m, -d); } };
      };
      const slots = h.petals.map((p, j) => {
        const m = petalStone(o.petal, p.L, p.seed, envFor, { half: MUME_PETAL, clip: clipFor(h.cup + p.dt) });
        return { petal: true, az: Math.PI / 2 + 2 * Math.PI * j / 5, base: [r0, 0], open: [h.cup + p.dt, 0], shut: [lerp(SHUT[0], h.cup + p.dt, L), 0], grow: SHUT[1], lag: L,
          objs: [m], metal: [underStrip(m, 0.04 * s, 0.3 * s, s, 0.08)] };
      });
      const petals = slots.flatMap(atOpen);
      for (let j = 0; j < 5; j++) slots.push({ az: Math.PI / 2 + 2 * Math.PI * (j + 0.5) / 5, base: [0.1 * s, -0.03 * s], open: [-48 * DEG, 0], shut: [50 * DEG, 0], grow: 0.45,
        objs: [], metal: [blade(0.18 * s, 0.07 * s, s)] });
      for (let k = 0; k < 16; k++) {   // 一高一低两圈，长短、翘角整整齐齐
        const len = (k % 2 ? 0.16 : 0.2) * s;
        slots.push({ az: Math.PI / 2 + 2 * Math.PI * (k + 0.5) / 16, base: [0.035 * s, 0.02 * s], open: [(k % 2 ? 60 : 48) * DEG, 0], shut: [84 * DEG, 0], lag: 0.35, grow: 0.1,
          objs: [], metal: [wire(bow(len, 0.03), 0.01 * s), ball(V3(len, 0, 0), 0.02 * s)] });
      }
      slots.push({ az: 0, base: [0, 0], open: [0, 0], shut: [0, 0], lag: 0.35, grow: 0.1, objs: [], metal: [wire([V3(0, 0, 0), V3(0, 0, 0.17 * s)], 0.012 * s), ball(V3(0, 0, 0.17 * s), 0.016 * s)] });   // 花柱
      // 苞石：跟瓣同一种料，圆形明亮式，台面朝上，直径 0.17（再大腰就碰着瓣），台面跟瓣梢齐，把苞口填满；
      // 底尖坐在轴上 ZC 高（花柱尖、花蕊顶的上面），开的时候朝底尖缩，一边缩一边往花心里沉，开到五成没了
      const BR = 0.17 * s, ZC = 0.08 * s, bud = stoneMesh(o.petal.cut === 'petal' ? { ...o.petal, cut: 'brilliant' } : o.center, BR, envFor);
      if (o.petal.cut === 'petal') bud.userData.petalTint = k => tint(bud, GEMS[o.petal.key], k);
      bud.geometry.computeBoundingBox();
      bud.position.z = -bud.geometry.boundingBox.min.z;
      slots.push({ az: 0, base: [0, ZC], open: [0, 0], shut: [0, 0], grow: b => 1 - smooth(0, 0.5, b), objs: [bud] });
      return { slots, still: [], metal: cupGeo(cupTop(petals, s, [0.13, 0.15, 0.17]), 0.12 * s, s) };
    },
  },
  // 绣球：一朵小花好看的是四片萼片，宽宽的、圆里带一点尖，近乎平铺，相邻略叠；正中一粒小小的圆珠。颜色淡蓝到粉紫。
  // 宝石做：四片照轮廓切的瓣石隔 90° 平铺，相邻两片只留一丝缝；正中一颗小圆珍珠坐在一只很浅的小金碟里，底下一只小金托。
  // 料是淡的蓝宝石（海蓝宝折射率低，平铺的薄瓣在黑丝绒上发灰、瓣心一块块暗；蓝锆石亮，可火彩太多，开足格躲不开光晕）。
  // 花苞时四片缩小、斜着立起来，从下面、四周抱住缩到八成的珍珠，苞顶露出来的是珍珠；开的时候瓣长开，珍珠长回原大
  hydrangea: {
    cn: '绣球', head: 1.21, drop: 0.23, stones: { petal: '蓝宝石深浅0.2', center: 'Akoya' },
    roll: (rnd, s) => ({
      cup: (5 + 1.25 * rnd()) * DEG,   // 开足翘 5–6.25°、四片从对角线转开 3.7°（下面 az 的 −0.065）是挑过的：差个半度、转角差 0.3°，三处开足格就有一整面瓣把小射灯反进镜头
      petals: Array.from({ length: 4 }, () => ({ L: 0.5 * s * (1 + (rnd() - 0.5) * 0.04), seed: SEED(rnd), dt: (rnd() - 0.5) * 2 * DEG })),
    }),
    build(h, o, envFor) {
      // 花苞：瓣翘 85°、等比例缩到三成半（铰链不缩），四片斜着从下面、四周抱住珍珠；珍珠和金碟缩到八成，开的时候长回原大。
      // 85° 照梅花取原来那条开合路（100° 到开足）上 L 那一格，往后翘角跟原来一样：苞里翘小了而一路线性插的话，半开、四分之三开的瓣平几度，就有一片把小射灯反进镜头泛一团光晕。
      // 分界照梅花，四片隔 90°，分界是过轴、跟瓣差 45° 的竖面；
      // 铰链离轴 0.095，开的一路上瓣两边只磨掉一丝（宽从长的 0.95 磨到 0.91 上下）。磨瓣两边照的还是原来翘 100° 那条路（SHUT），跟梅花一样管得住苞里翘得小的这条
      const s = h.s, r0 = 0.095 * s, SHUT = [100 * DEG, 0.35], L = 0.16, S45 = Math.SQRT1_2;
      const clipFor = open => {
        const seams = Array.from({ length: 11 }, (_, i) => i / 10).flatMap(u => {
          const q = qa(Y, -lerp(SHUT[0], open, u)).invert(), k = lerp(SHUT[1], 1, u);
          return [V3(-S45, S45, 0), V3(-S45, -S45, 0)].map(n => [n.clone().applyQuaternion(q), (S45 * r0 - 0.0015) / k]);
        });
        return v => { for (let i = 0; i < 8; i++) for (const [m, w] of seams) { const d = v.dot(m) - w; if (d > 0) v.addScaledVector(m, -d); } };
      };
      const slots = h.petals.map((p, j) => ({ petal: true, az: Math.PI / 4 - 0.065 + j * Math.PI / 2, base: [r0, 0], open: [h.cup + p.dt, 0], shut: [lerp(SHUT[0], h.cup + p.dt, L), 0], grow: SHUT[1], lag: L,
        objs: [petalStone(o.petal, p.L, p.seed, envFor, { half: HYDRANGEA_SEPAL, clip: clipFor(h.cup + p.dt) })] }));
      const petals = slots.flatMap(atOpen);
      // 金托的杯口在瓣根底下，金碟坐在杯口上；珍珠直径 0.2，坐在碟口上。
      // 金碟连珍珠挂在碟上面 UP 高的铰链上：苞里缩到八成，往铰链那边抬上去，腰跟四片小瓣的瓣梢差不多高；开的时候长回原大、落回杯口。
      // 晚开 0.15：瓣停到 0.16 才张开，珍珠早落会擦着瓣
      const top = cupTop(petals, s, [0.1, 0.12, 0.14]), rp = 0.1 * s, UP = 0.65 * s, pearl = stoneMesh(o.center, 2 * rp, envFor);
      pearl.position.z = 0.016 * s + Math.sqrt(rp * rp - 0.056 * 0.056 * s * s) - UP;
      const dish = new THREE.LatheGeometry([[0.004, -0.012], [0.04, -0.012], [0.062, 0.014], [0.056, 0.016], [0.04, 0], [0.004, -0.004]].map(([r, z]) => new THREE.Vector2(r * s, z * s)), 48).rotateX(Math.PI / 2).translate(0, 0, -UP);
      slots.push({ az: 0, base: [0, top + 0.012 * s + UP], open: [0, 0], shut: [0, 0], lag: 0.3, grow: 0.8, objs: [pearl], metal: [dish] });
      return { slots, still: [], metal: cupGeo(top, 0.1 * s, s) };
    },
  },
  // 郁金香：照桔梗整颗雕，六片花被片外三内三并成一颗帕帕拉恰。瓣是倒卵形，最宽在瓣长五成多，圆头带一点尖，横着兜得深，相邻两片在杯身上叠住。
  // 三个姿势都靠翘和沿瓣长弯摆，瓣不缩放：苞是瓣根斜着往外、上半截往里弯过 120°，六个瓣尖在顶上叠住，合成一颗蛋；
  // 半开是一只杯，瓣立着、梢头不再往里勾，口沿六个圆尖一高一低；开足是一只敞口的杯，瓣往外张、梢头微微往外翻。没有萼片。
  // 底下照玫瑰、桔梗衬箔。花心六枚短金蕊围一圈（对着六片瓣），顶上一粒小金珠是花药；正中一根短金花柱，顶上三粒小金珠并成三裂的柱头；底下一只小金托。
  // 平放着从上往下看，苞是一颗圆球、开足是一只大碗，认不出郁金香：它好认靠的是侧面那只杯。所以整朵往后仰着摆（一支斜放着的郁金香），
  // 一片外瓣正对镜头；小金托底下接一截弯的金梗，往镜头这边、往下伸出来，梢头一粒小金珠
  tulip: {
    cn: '郁金香', head: 0.93, drop: 0.19, stones: { petal: '帕帕拉恰' },
    roll: () => ({}),
    mesh(h, o, envFor) {
      // 外三片、内三片各三个姿势（苞、半开、开足），中间两段各自线性插：[翘, 沿瓣长弯（度，负的往瓣面、往里弯）, 长, 宽, 厚, 横着兜, 梢头卷, 瓣根离轴, 瓣根高, 瓣尖多尖]
      // 内三片短一点、瓣根靠里靠上，开足比外三片立得高（60° 对 54°）。开足不再往开里张：仰着摆的时候镜头要越过前面那片瓣的口沿看见金蕊，
      // 瓣得倒到 44° 上下、整朵还得少仰十几度，那样从斜前侧看六片瓣摊得又宽又平，读不出杯。苞外三片翘 61°：59° 时三格页左边那朵的左侧一面刻面把灯反进镜头，泛一团光晕
      const s = h.s, KEY = [
        [[61, -120, 0.6, 0.42, 0.09, 0.55, 0, 0.04, 0, 0.4], [62, -26, 0.6, 0.42, 0.09, 0.5, 0, 0.04, 0, 0.3], [54, 4, 0.6, 0.42, 0.09, 0.4, 0.05, 0.04, 0, 0.4]],
        [[60, -125, 0.54, 0.38, 0.09, 0.55, 0, 0.02, 0.03, 0.4], [65, -20, 0.54, 0.38, 0.09, 0.5, 0, 0.02, 0.03, 0.3], [60, 0, 0.54, 0.38, 0.09, 0.4, 0.05, 0.02, 0.03, 0.4]]];
      const pose = (K, b) => { const k = b < 0.5 ? 0 : 1, t = b < 0.5 ? 2 * b : 2 * b - 1; return K[k].map((v, i) => lerp(v, K[k + 1][i], t)); };
      // 花顶往远离镜头那边（+y）仰 50°，镜头就从斜前侧看见杯的侧影。照雕鸢尾的做法，仰角摆进每片瓣和金件里，花自己的 z 还朝上：
      // 箔照花的 z 反光，整组转过去的话，箔把脚下的黑丝绒反进镜头，瓣上一大片灰黑
      const UP = qa(XA, -50 * DEG), g = new THREE.Group(), gem = GEMS[o.petal.key], M4 = new THREE.Matrix4();
      const stone = h.preview ? petalPreview(gem, envFor(gem, 'rose'), 0.6*s) : cabochonMesh({ ...gem, rose: { lo: TULIP_BOX[0].map(v => v * s), hi: TULIP_BOX[1].map(v => v * s), blend: 0.003 * s } }, 1.2 * s, envFor(gem, 'rose'));
      stone.userData.petalTint = k => tint(stone, gem, 1.4 * k);
      stone.userData.petalTint(o.petal.k);   // 瓣 0.9 毫米厚，颜色取料的一倍四：亮度跟玫瑰那页差不多（一倍七时更浓、更红）
      // 花心：六枚金蕊从花心斜着往外，顶上一粒金珠是花药（侧着的金棒从花册的机位看是黑的）；花柱顶上三粒金珠
      const heart = [wire([V3(0, 0, 0.02 * s), V3(0, 0, 0.14 * s)], 0.016 * s),
        ...Array.from({ length: 3 }, (_, j) => { const a = Math.PI / 2 + 2 * Math.PI * j / 3; return ball(V3(0.017 * s * Math.cos(a), 0.017 * s * Math.sin(a), 0.15 * s), 0.017 * s); }),
        ...Array.from({ length: 6 }, (_, j) => { const a = Math.PI / 6 + Math.PI * j / 3, c = Math.cos(a), d = Math.sin(a);
          return [wire([V3(0.02 * s * c, 0.02 * s * d, 0.03 * s), V3(0.046 * s * c, 0.046 * s * d, 0.12 * s)], 0.007 * s), ball(V3(0.048 * s * c, 0.048 * s * d, 0.128 * s), 0.016 * s)]; }).flat()];
      // 小金托短短的一截；金梗从托底出来，先顺着花轴往镜头这边、往下，再往一侧弯开、渐渐放平，长约花高的三成半，半径 0.017 收到 0.014，梢头一粒小金珠。
      // 朝上的面接得住顶光，从机位看是一截亮的弯梗
      const [cup] = cupGeo(-0.01 * s, 0.06 * s, s, -0.12 * s);
      const stalk = new THREE.CatmullRomCurve3([V3(0, 0, -0.11).applyQuaternion(UP), V3(0, -0.138, -0.116), V3(0.02, -0.198, -0.146), V3(0.05, -0.253, -0.161)].map(p => p.multiplyScalar(s))).getPoints(20);
      const sw = stalk.map((_, i) => 2 * s * lerp(0.017, 0.014, i / 20));
      const setBloom = b => {
        setRose(stone, KEY.flatMap((K, ri) => { const [tilt, bend, L, W, T, cp, curl, r, z, tip] = pose(K, b);
          return Array.from({ length: 3 }, (_, j) => {
            const sl = { az: (ri ? -30 : -90) * DEG + 2 * Math.PI * j / 3 };   // 外瓣 −90°（正对镜头）、30°、150°，内瓣夹在中间
            return { R: new THREE.Matrix3().setFromMatrix4(M4.makeRotationFromQuaternion(UP.clone().multiply(turn(sl, tilt * DEG, 0)))).transpose(), B: V3(r * s * Math.cos(sl.az), r * s * Math.sin(sl.az), z * s).applyQuaternion(UP),
              L: L * s, W: W * s, T: T * s, cup: cp, curl, bend: bend * DEG, cuts: [6, 4], wide: 0.52, tip };
          }); }));
      };
      setBloom(h.bloom ?? 1);
      g.add(stone);
      const fixed = [cup, ...heart].map(q => q.applyQuaternion(UP)).concat([sweep(stalk, sw, sw), ball(stalk[20], 0.022 * s)]);
      g.add(new THREE.Mesh(merge(fixed), metalMat(o.metal)));
      return { group: g, setBloom };
    },
  },
};

// 一朵花的样子：kind 是哪种花，s 放大几倍，bloom 开到几成（1 全开）
export const rollHead = (rnd, s = 1, kind = 'forgetmenot') => ({ kind, s, bloom: 1, ...KINDS[kind].roll(rnd, s) });

// 搭一朵：石头一颗颗是自己的网格（各走各的光追），金件一块块跟着铰链走，给回 setBloom(b)（花册里点着开花）。
// 花心和花瓣独立选料。雕花、紫罗兰的小白钻还会用普通刻面棚。
export async function prepareHead(envFor, o) {
  await envFor.prepare(GEMS.diamond, 'brilliant');
  for (const { key, cut } of [o.petal, o.center]) await envFor.prepare(GEMS[key], cut);
}

export function headMesh(h, o, envFor) {
  const K = KINDS[h.kind ?? 'forgetmenot'];
  if (K.mesh) return K.mesh(h, o, envFor);
  const { slots, still, metal: fixed } = K.build(h, o, envFor);
  if (h.shut) for (const sl of slots) if (sl.petal) sl.shut = h.shut.map(a => a * DEG);   // 试合拢的姿势用（花册 ?try=）
  const g = new THREE.Group(), mat = metalMat(o.metal), moving = [];
  for (const sl of slots) {
    const piv = new THREE.Group(), d0 = sl.d0 ?? 0, geos = (sl.metal ?? []).filter(Boolean).map(q => q.translate(-d0, 0, 0));
    piv.position.copy(hingeAt(sl));
    for (const m of sl.objs) { m.position.x -= d0; piv.add(m); }
    if (geos.length) piv.add(new THREE.Mesh(merge(geos), mat));
    g.add(piv);
    moving.push({ piv, sl });
  }
  if (still.length) g.add(...still);
  // grow：苞里小几成，开的时候长回来（水仙）；也可以是 b 的函数，给 0 就收起来（梅花的苞石越开越小，开到五成没了）
  const setBloom = b => { for (const { piv, sl } of moving) {
    piv.quaternion.copy(poseAt(sl, b));
    const g = sl.grow?.call ? sl.grow(b) : sl.grow && lerp(sl.grow, 1, prog(sl, b));
    if (g) piv.scale.setScalar(g);
    piv.visible = g !== 0;
  } };
  setBloom(h.bloom ?? 1);
  if (fixed.length) g.add(new THREE.Mesh(merge(fixed), mat));
  return { group: g, setBloom };
}
