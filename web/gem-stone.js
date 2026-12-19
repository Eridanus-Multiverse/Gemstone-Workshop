// <gem-stone recipe="一行配方">：裸石页那颗活石头做成一个元素，放进哪页都是活的：一样的棚、姿势、慢转、拖动和边、回弹。
// 属性：recipe（loose.js 的一行，不写取宝石册第一颗）、background（不透明的底色，不写是透明底）、still（不转、不能拖，画一回就停）、no-spin（静止时画清一帧就停，仍可拖动，松手回正再停）、
//   tilt="rx,ry"（度，离台面朝人歪多少，不写就是 REST）、turn="rz"（度，再转多少；亭部有图案的先转 showRz，见 gems.js；带圈珍珠绕它自己的转轴；别的巴洛克珍珠不转满一圈，绕 turn 来回摆）。
//   展示图用的（只在建这颗时读）：room="fire|darkfield"（火彩、暗场两间，studio.js 的 DARKB）、uv="lw|sw"（紫外灯）、light="0–1"（灯色，0 日光）、fill（石头占画面短边几成，不写 0.64）。
// 画好第一帧发 load；之后 gem（合好的宝石数据）、parsed（解析结果，认不出的词在 skipped）、line（规整过的配方）、mesh 都拿得到。toBlob(size) 存透明底的图，toGLB() 导出 glb 模型。
// 全页共用一个 WebGL 上下文（照 model-viewer）：各元素自己一块 2D 画布，轮到它就把它的场景画进共用渲染器左上一角，当场拷过去；
//   共用渲染器保持最大那个元素的尺寸，小的用 viewport、scissor 画一角（three.js 的 webgl_multiple_elements），不每帧改尺寸。棚每个上下文只搭一回。
import * as THREE from 'three';
import { GEMS, CUTN, gemMesh, patterned, showRz, tint, depthAt, nameAt, away, POSE, LEAN, DOME } from './gems.js';
import { photo, rooms, studio, DIM, STEP, stepCut, DARKB } from './studio.js';
import { spinOf, SWAY, RING } from './pearl.js';
import { measure, grow } from './carat.js';
import { parse, format, toEdits } from './loose.js';
import { Scaler } from './dpr.js';

const DEG = Math.PI / 180, center = new THREE.Vector3(0, 0, 0.1), tv = Math.tan(10 * DEG);
const live = new Set(), calm = matchMedia('(prefers-reduced-motion: reduce)');   // 系统设了减少动态：不自己转，拖照样能拖
let gl = null, bye = 0, raf = 0, last = 0;   // gl：共用的那一套 { r 渲染器, sheds 搭好的棚, keep 棚的贴图, W, H, s 自适应分辨率现在的倍数 }
const scaler = new Scaler(), coarse = matchMedia('(pointer: coarse)');

function shared() {
  if (gl) return gl;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });   // alpha：存图要透明底。不开 preserveDrawingBuffer：画完当场就拷走
  r.toneMapping = THREE.NeutralToneMapping;
  r.setScissorTest(true);
  r.debug.onShaderError = (c, prog, vs, fs) => console.error('着色器没编过：\n' + c.getShaderInfoLog(fs) + c.getShaderInfoLog(vs));
  return gl = { r, sheds: new Map(), line: Promise.resolve(), keep: new Set(), W: 0, H: 0, s: 1 };
}
// 棚按渲染器存：几颗进同一间只搭一回，后来的等同一个 promise；几间排着队一间一间搭（两间同时搭，WebGL 会报 glGetProgramiv 的警告）。
//   用过的棚的贴图记进 keep，放石头时不碰它们
const shed = (name, make) => { if (!gl.sheds.has(name)) gl.sheds.set(name, gl.line = gl.line.then(make)); return gl.sheds.get(name); };
const hold = env => { [env.sharp, env.soft, env.lam].forEach(t => t && gl.keep.add(t)); return env; };
// 一颗自己的：几何、材质、材质里自己建的贴图（刻面表、棱、发晶的针……），玫瑰那颗烤表的一套（cabochon.js 的 roseBaker）
function free(m) {
  m.geometry.dispose(); m.material.dispose();
  for (const u of Object.values(m.material.uniforms ?? {})) if (u.value?.isTexture && !gl?.keep.has(u.value)) u.value.dispose();
  const k = m.userData.baker; if (k) { k.rt.dispose(); k.mat.dispose(); k.scene.children.forEach(q => q.geometry.dispose()); }
}
// 全页一颗都不剩、过了约 1 秒才放棚和上下文：WebKit 把画布拿掉不还显存
function close() {
  if (live.size || !gl) return;
  gl.keep.forEach(t => t.dispose());
  gl.r.dispose(); gl.r.forceContextLoss(); gl.r.domElement.width = gl.r.domElement.height = 0;
  gl = null;
}
// 一个循环管所有元素：页面藏起来的、不在屏上的不画；still 的只在尺寸、配方、属性变了时画一回
function tick(t) {
  raf = live.size ? requestAnimationFrame(tick) : 0;
  const ms = t - (last || t), dt = Math.min(ms / 1000, 0.05); last = t;
  if (document.hidden || !gl) return;
  const els = [...live].filter(el => el.mesh && el.seen);
  const W = Math.max(0, ...els.map(el => el.bw)), H = Math.max(0, ...els.map(el => el.bh));
  if (W !== gl.W || H !== gl.H) gl.r.setSize(gl.W = W, gl.H = H, false);
  // 自适应分辨率（dpr.js）：有一颗在转、在拖就量帧时间，跟不上屏幕就把转着的那几颗画小一级再拉回原尺寸；倍数变了全部重画一回（停下来回到满的）
  const s = scaler.tick(ms, els.some(el => !el.still && (el.held || el.moving || (!el.noSpin && !calm.matches))));
  if (s !== gl.s) { gl.s = s; els.forEach(el => { el.dirty = true; }); }
  for (const el of els) el.frame(dt);
}
const wake = () => { raf ||= requestAnimationFrame(tick); };

class GemStone extends HTMLElement {
  static observedAttributes = ['recipe', 'background', 'still', 'no-spin', 'tilt', 'turn'];
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host { display: block; position: relative; width: 300px; height: 300px; touch-action: none; } :host([still]) { touch-action: auto; } canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }</style><canvas></canvas>';
    this.canvas = root.querySelector('canvas'); this.ctx = this.canvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.1, 100);   // 相机从正上方往下看（近乎正交的长焦）
    Object.assign(this, { gen: 0, busy: 0, bw: 0, bh: 0, seen: false, held: null, mesh: null });
    new ResizeObserver(() => {   // 大小跟着自己的框走，像素比最多 2
      const pr = Math.min(devicePixelRatio, 2);
      [this.bw, this.bh] = [Math.floor(this.clientWidth * pr), Math.floor(this.clientHeight * pr)];
      this.dirty = true;
    }).observe(this);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; }).observe(this);
    this.addEventListener('pointerdown', ev => {   // 按下时离朝人已经比上限远（正在收回来），上限就取那时的偏离；已经在那道边朝人那侧（tilt 摆的），边也取那时的：都不一下跳到边上
      const m = this.mesh, P = this.pose;
      if (!m || this.still) return;
      this.held = { x: ev.clientX, y: ev.clientY, rx: m.rotation.x, ry: m.rotation.y, rz: m.rotation[P.ax], lim: Math.max(P.LIM, Math.hypot(m.rotation.x, m.rotation.y)), m: Math.min(P.M, m.rotation.x * P.D[0] + m.rotation.y * P.D[1]) };
      this.setPointerCapture(ev.pointerId);
    });
    this.addEventListener('pointermove', ev => {   // 往下拖台面朝下歪，往右拖朝右歪，按半径限住
      const held = this.held, m = this.mesh, { roll, sway, ax, GAIN, LENS, pull, side } = this.pose ?? {};
      if (!held || !m) return;
      this.dirty = true;
      if (roll) { m.rotation[ax] = held.rz + (ev.clientX - held.x) * GAIN; return; }   // 水滴珠、带圈珍珠：左右拖绕长轴、转轴转
      // 别的巴洛克珍珠不歪：歪 15° 鼓包之间就能映出一圈亮围着一个暗坑、两瓣顶上各一弯亮，跟转满一圈一样出眼。左右拖只沿来回摆那条路走，限在 SWAY 里，松手从那儿接着摆
      if (sway) { const d = Math.max(-SWAY, Math.min(SWAY, held.rz - this.z0 + (ev.clientX - held.x) * GAIN)); m.rotation.z = this.z0 + d; this.ph = Math.asin(d / SWAY); return; }
      let p = [held.rx + (ev.clientY - held.y) * GAIN, held.ry + (ev.clientX - held.x) * GAIN];
      for (let i = 0; i < 4; i++) p = pull(side(LENS ? pull(p, ...LENS) : p, held.m), [0, 0], held.lim);   // 几样轮流投影，最后落在 LIM 圈里（先边后圈，拖出去顺着边滑到它跟圈的交点）
      [m.rotation.x, m.rotation.y] = p;
    });
    for (const t of ['pointerup', 'pointercancel']) this.addEventListener(t, () => { this.held = null; });
  }
  get still() { return this.hasAttribute('still'); }
  get noSpin() { return this.hasAttribute('no-spin'); }
  connectedCallback() {
    clearTimeout(bye);
    live.add(this);
    if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
    if (!this.mesh && !this.busy) this.build();
    wake();
  }
  disconnectedCallback() {
    live.delete(this);
    queueMicrotask(() => {   // 在 DOM 里挪个位置是先断开再接上：接上了就不放、不重建
      if (this.isConnected) return;
      this.gen++; this.busy = 0;
      if (this.mesh) { free(this.mesh); this.scene.remove(this.mesh); this.mesh = null; }
      if (!live.size) { clearTimeout(bye); bye = setTimeout(close, 1000); }
    });
  }
  attributeChangedCallback(n, was, v) {
    if (n === 'recipe') { if (this.isConnected && was !== v) this.build(); return; }
    if (n === 'background') this.scene.background = v ? new THREE.Color(v) : null;
    if ((n === 'tilt' || n === 'turn') && this.mesh) this.turnTo();
    this.dirty = true;
  }
  async build() {
    const gen = this.busy = ++this.gen, mine = shared(), r = mine.r, stale = () => gen !== this.gen || gl !== mine;
    const s = parse(this.getAttribute('recipe') ?? ''), e = toEdits(s), line = format(s);
    const g = { ...GEMS[s.key], ...GEMS[s.key].treats?.[e.treatment], ...e }, k = depthAt(g, s.t);   // 跟宝石册的 data() 一样：先换上处理那几样，再盖调过的
    // 刻面石在柔光箱里拍（studio.js 的 photo：四周亮，只有镜头那个孔暗）；蛋面、珍珠、暗场的照宝石册的规矩进各自那间（刻面的月光石也进柔光箱，跟宝石册一样）
    const faceted = !/cabochon|sugarloaf|pearl/.test(g.cut) && g.room !== 'dark';
    // 展示图那页点名的棚（show.html）：uv=lw|sw 进紫外灯那间；room=fire|darkfield 进 DARKB 的火彩、暗场。点了名就不换暗屋
    const uv = this.getAttribute('uv'), room = ['fire', 'darkfield'].includes(this.getAttribute('room')) && this.getAttribute('room'), forced = uv || room;
    const env = hold(uv ? await shed('uv' + uv, () => studio(r, center, { uv })) : room ? await shed(room, () => studio(r, center, { tent: 'gloss', elev: 90, book: { gloss: DARKB[room] } })) : faceted ? await (stepCut(g.cut) ? shed('step', () => photo(r, center, STEP)) : shed('photo', () => photo(r, center))) : g.cut === 'pearl' ? await shed('pearl', () => studio(r, center, { tent: 'gloss', elev: 90, book: { gloss: DARKB.pearl } })) : (await shed('rooms', () => rooms(r, center, 90)))(g));   // 相机在正上方：环形灯套在仰角 90° 上；阶梯切进自己那间（studio.js 的 STEP）
    //   珍珠（正圆也是）进宝石册那间珍珠屋（暗棚一条条灯，见 studio.js 的 DARKB.pearl），换形状不换棚、不一下变亮变暗。亮棚映进珍珠是一张脸：正圆正中一块粉方窗、上面一对射灯点、左右两块柔光；
    //   巴洛克每个鼓包、每节是一面小鱼眼镜，每节各映一份，带圈的浅沟两边两道棱各映一条顶灯，就是一对竖着的眼睛
    if (stale()) return;
    const mesh = gemMesh(s.key, 0.62, env, g.cut, e);   // 不另开遮挡：柔光箱里镜头那个孔就是挡着的那一片（25° 的遮挡普通的石头台面黑成一个洞，亭部星黑成一只海星）
    const light = +this.getAttribute('light') || 0;   // 灯色：0 日光，往 1 是越暖的灯（gems.js 的 tint，变色的石头往 change 那色走）
    tint(mesh, g, k, light, uv);
    if (s.mm) grow(mesh, s.mm / (GEMS[s.key].mm ?? (10 * measure(mesh)[0])));   // 光在里面走的路照真的大小
    // 长春花形带色的进暗屋（studio.js 的 DIM；这间和下面收拖动的那一瓣都是照它一颗量的，别的照模型建的切工先在柔光箱里）：柔光箱里每一面都映着浅棚，整颗发雾、明暗一样匀。不带色的、照描的照旧在柔光箱里。
    //   身子里散开的光（hazeL）照这间重算：灯换成白光，不再偏粉
    const dimmed = !forced && faceted && g.cut === 'vinca' && Math.max(...['sigX', 'sigY', 'sigZ'].flatMap(n => mesh.material.uniforms[n].value.toArray())) > 0.5;   // 带色：最吃的那色走一厘米剩不到六成（白钻不到 0.1，坦桑石近 5）
    if (dimmed) {
      const dim = hold(await shed('dim', () => photo(r, center, DIM))), sh = new THREE.SphericalHarmonics3(); sh.coefficients = dim.sh;   // ponytail: 先建石头才知道进哪间，柔光箱、暗屋都搭（棚是共用的，搭一回）
      if (stale()) return free(mesh);
      mesh.material.uniforms.env.value = dim.sharp;
      mesh.material.userData.up = sh.getIrradianceAt(new THREE.Vector3(0, 0, 1), new THREE.Vector3()); tint(mesh, g, k, light); }
    const pos = mesh.geometry.attributes.position.array;
    let R = 0, z0 = 0, z1 = 0;   // 绕台面转一圈扫过的半径；z0、z1 是底和顶
    for (let i = 0; i < pos.length; i += 3) { R = Math.max(R, Math.hypot(pos[i], pos[i + 1])); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
    // 水滴珠长轴沿 z，台面朝人只看见一个圆点：横过来、尖朝上挂着（绕 x 转 −90°，长轴朝屏幕上方），上下居中；慢转、拖动都绕它自己的长轴
    const hang = g.cut === 'briolette';
    // 带圈珍珠转轴竖着放（沟横着）：条灯在后上方，每道沟朝后那面亮、朝前那面暗，一道沟只映一条；转轴横着时沟竖着，沟两边两道棱各映一条，成一对竖条
    //   所以慢转、左右拖都绕它自己的转轴（网格的 x），圈一直横着：先绕 x 转（rotation.x），再整颗转 90° 把转轴立起来（Euler 顺序 ZYX，就是 Rz·Ry·Rx）
    const spin = spinOf(g), circled = spin === 'roll', RZ = circled ? RING : g.opalBlack ? Math.PI / 2 : 0;
    if (circled) mesh.rotation.order = 'ZYX';
    // 别的巴洛克不转满一圈，在默认那一帧左右 SWAY 来回慢慢摆（为什么见 pearl.js 的 spinOf）
    const sway = spin === 'sway', ax = circled ? 'x' : 'z';   // ax：慢转、turn、左右拖加在哪一个上
    if (hang) { R = Math.max(R, (z1 - z0) / 2); mesh.position.y = -(z0 + z1) / 2; }
    // 刻面石朝柔光箱的主灯（左上）歪 7° 放着：台面正对镜头时五重对称的石头把棚里同一圈低处的暗（墙脚、绒布）映成整整一圈暗环，像虹膜；拍宝石也常朝灯歪一点
    // 暗屋里的石头只拖得动 REST 这一瓣：离台面朝人不到 6.5°，花心隔着亭部看见一片暗，成了花心深、外面一圈浅；离 6°–8° 的别的方位，台面整片反着里圈环形灯发白。
    //   只有朝主灯（小黑旗那边）这一瓣两样都躲开：REST 方向上 9.5° 为心、3° 为半径的圈跟 LIM 圈取交（凸的，往里投影拖着不跳），最正那一下离台面朝人 6.5°；
    //   能歪的只剩以前的四分之一上下，拖的快慢跟着放到 0.15°/像素，手上走的路跟以前差不多
    // 光滑的圆顶（星光、猫眼除外，它们照旧正着）也朝同一边歪着放，见 gems.js 的 DOME；拖动的边照旧只给刻面石
    // 无台面放射顶上一个尖：正着看是一个亮点四周放射，像只轮子；尖顶的石头平时斜着拍，朝主灯那边歪 32°，看得出冠部是个矮尖塔，拖动的上限跟着放到 45°
    const spire = g.cut === 'point_rays';
    const REST = (g.opalBlack ? [-8, -9] : POSE[g.cut] ?? (faceted ? LEAN : /^(round-)?cabochon$|botryoidal/.test(g.cut) && !(g.silk?.fill > 0 && !g.silk.fluid) ? DOME : [0, 0])).map(a => a * DEG), LIM = (patterned(mesh) ? 9 : spire ? 45 : 35) * DEG;   // 亭部图案只在台面朝人十来度以内认得清，再歪星臂面就漏光
    const LENS = dimmed && [REST.map(a => a * 9.5 / 7), 3 * DEG], GAIN = (dimmed ? 0.15 : 0.6) * DEG, pull = ([x, y], [cx, cy], r, f = Math.min(1, r / Math.hypot(x - cx, y - cy))) => [cx + (x - cx) * f, cy + (y - cy) * f];
    // 不朝人的那道边：沿 REST 方向（单位向量 D）的分量至少 M，往 REST 反方向歪的那一侧背着主灯本来就暗，挡掉不可惜。半平面跟 LIM 圈取交还是凸的，轮流投影拖着不跳
    //   暗屋那颗有自己那一瓣（LENS），水滴珠只绕长轴转，蛋面这些不朝镜头映黑卡，都不加（M 取负无穷，D 为零也不出 NaN）
    const D = REST.map(a => a / (Math.hypot(...REST) || 1)), M = faceted && !hang && !LENS ? away(g.cut) * DEG : -Infinity;
    const side = ([x, y], m, f = Math.max(0, m - x * D[0] - y * D[1])) => [x + f * D[0], y + f * D[1]];
    if (this.mesh) { free(this.mesh); this.scene.remove(this.mesh); }   // 换配方：旧的那颗到新的建好才放，中间不空一下
    this.scene.add(this.mesh = mesh);
    Object.assign(this, { R, pose: { REST, LIM, LENS, GAIN, D, M, roll: hang || circled, sway, pull, side, RZ, ax }, gem: g, parsed: s, line, held: null, shown: false, dirty: true, busy: 0 });
    this.turnTo();
    this.setAttribute('aria-label', `${nameAt(g, k)}，${CUTN[g.cut] ?? '珍珠'}`);
    wake();
  }
  turnTo() {
    const t = this.getAttribute('tilt')?.split(',').map(a => a * DEG) ?? this.pose.REST;
    const z = showRz(this.mesh) + this.pose.RZ, a = (+this.getAttribute('turn') || 0) * DEG;
    if (this.pose.ax === 'x') this.mesh.rotation.set(t[0] + a, t[1] ?? 0, z);   // 带圈珍珠：turn 也绕它自己的转轴
    else this.mesh.rotation.set(t[0], t[1] ?? 0, z + a);
    this.z0 = this.mesh.rotation.z; this.ph = 0;   // 别的巴洛克珍珠绕这儿来回摆
  }
  place(fill, aspect) {   // fill 是石头直径占画面短边几成
    const c = this.camera;
    c.aspect = aspect;
    c.position.set(0, 0, this.R / (fill * tv * Math.min(1, aspect)));
    c.lookAt(0, 0, 0); c.updateProjectionMatrix();
  }
  frame(dt) {
    const m = this.mesh, [x0, y0] = this.pose.REST, { ax, sway } = this.pose;
    const spin = !calm.matches && !this.noSpin;
    let moving = !this.still && (!!this.held || spin);
    if (!this.still && !this.held) {   // 慢慢转；松手以后指数地收回原位，不过冲（带圈珍珠 x 是转的那根，不收）
      const back = Math.exp(-dt / 0.35), dx = ax === 'x' ? 0 : m.rotation.x - x0, dy = m.rotation.y - y0;
      if (spin) { if (sway) m.rotation.z = this.z0 + SWAY * Math.sin(this.ph += dt * 0.25 / SWAY); else m.rotation[ax] += dt * 0.25; }
      if (ax !== 'x') m.rotation.x = x0 + dx * back;
      m.rotation.y = y0 + dy * back;
      moving ||= Math.hypot(dx, dy) > 1e-6;
      this.dirty ||= moving;
    }
    if (this.moving && !moving) this.dirty = true;   // 停稳的最后一张补满分辨率
    this.moving = moving;
    if (this.dirty && this.seen && this.bw && this.bh) this.draw();
  }
  draw() {
    const { r, H } = gl, { bw, bh, canvas: c, ctx } = this;
    this.dirty = false;
    const cap = coarse.matches ? 1.5 / Math.min(2, devicePixelRatio) : 1;
    const s = this.moving ? Math.min(gl.s, cap) : 1, w = Math.max(1, Math.round(bw * s)), h = Math.max(1, Math.round(bh * s));   // 自适应分辨率：画小一块，拷的时候拉回原尺寸
    this.place(+this.getAttribute('fill') || 0.64, bw / bh);   // fill：石头占画面短边几成（展示图那页给 0.78）
    r.setViewport(0, H - h, w, h); r.setScissor(0, H - h, w, h);   // 共用画布左上一角（GL 的 y 从下往上数）
    r.render(this.scene, this.camera);
    if (c.width !== bw || c.height !== bh) [c.width, c.height] = [bw, bh];
    ctx.globalCompositeOperation = 'copy';   // 整块换掉：透明底不一帧帧叠上去
    ctx.drawImage(r.domElement, 0, 0, w, h, 0, 0, bw, bh);
    if (!this.shown) { this.shown = true; this.dispatchEvent(new Event('load')); }
  }
  // 存图那张：size 见方、透明底、石头占八成，就是这一刻的样子（不过泛光，屏上也不过）
  toBlob(size = 1024) {
    if (!this.mesh) return Promise.resolve(null);
    const r = gl.r, bg = this.scene.background;
    r.setSize(size, size, false); r.setScissor(0, 0, size, size);
    this.place(0.8, 1); this.scene.background = null;
    r.render(this.scene, this.camera);
    const blob = new Promise(ok => r.domElement.toBlob(ok, 'image/png'));   // 位图在调用这一刻就拷下了，后面改尺寸不碍事
    this.scene.background = bg; r.setSize(gl.W, gl.H, false); this.dirty = true;
    return blob;
  }
  async toGLB() {
    if (!this.mesh) return null;
    const { toGLB } = await import('./glb.js');
    return toGLB(this.mesh, this.gem, this.parsed, this.line);
  }
}
customElements.define('gem-stone', GemStone);
