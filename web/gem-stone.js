// <gem-stone recipe="一行配方">：裸石页那颗活石头做成一个元素，放进哪页都是活的：一样的棚、姿势、慢转和自由转动。
// 属性：recipe（loose.js 的一行，不写取宝石册第一颗）、background（不透明的底色，不写是透明底）、still（不转、不能拖，画一回就停）、spin（默认静止可拖动，加上才慢转，still 优先）、
//   tilt="rx,ry"（度，离台面朝人歪多少，不写就是 REST）、turn="rz"（度，再转多少；亭部有图案的先转 showRz，见 gems.js；带圈珍珠绕它自己的转轴；别的巴洛克珍珠不转满一圈，绕 turn 来回摆）。
//   展示图用的（只在建这颗时读）：room="fire|darkfield"（火彩、暗场两间，studio.js 的 DARKB）、uv="lw|sw"（紫外灯）、light="0–1"（灯色，0 日光）、fill（石头占画面短边几成，不写 0.64）。
// 画好第一帧发 load；之后 gem（合好的宝石数据）、parsed（解析结果，认不出的词在 skipped）、line（规整过的配方）、mesh 都拿得到。toBlob(size) 存透明底的图，toGLB() 导出 glb 模型。
// 全页共用一个 WebGL 上下文（照 model-viewer）：各元素自己一块 2D 画布，轮到它就把它的场景画进共用渲染器左上一角，当场拷过去；
//   共用渲染器保持最大那个元素的尺寸，小的用 viewport、scissor 画一角（three.js 的 webgl_multiple_elements），不每帧改尺寸。棚每个上下文只搭一回。
import * as THREE from 'three';
import { GEMS, CUTN, gemMesh, showRz, tint, depthAt, nameAt, POSE, LEAN, DOME } from './gems.js';
import { touchStudio, photo, paperBox, rooms, studio, DIM, STEP, stepCut, DARKB } from './studio.js';
import { spinOf, SWAY, RING } from './pearl.js';
import { measure, grow } from './carat.js';
import { parse, format, toEdits } from './loose.js';
import { Turn, turnPad } from './turn.js';
import { Scaler } from './dpr.js';
import { halton } from './accum.js';

const DEG = Math.PI / 180, center = new THREE.Vector3(0, 0, 0.1), tv = Math.tan(10 * DEG);
const live = new Set(), calm = matchMedia('(prefers-reduced-motion: reduce)');   // 系统设了减少动态：不自己转，拖照样能拖
let gl = null, bye = 0, raf = 0, last = 0;   // gl：共用的那一套 { r 渲染器, sheds 搭好的棚, keep 棚的贴图, W, H, s 自适应分辨率现在的倍数 }
const scaler = new Scaler(), coarse = matchMedia('(pointer: coarse)');

function shared() {
  if (gl) return gl;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true });   // alpha：存图要透明底。不开 preserveDrawingBuffer：画完当场就拷走
  touchStudio(r);
  r.toneMapping = THREE.NeutralToneMapping;
  r.setScissorTest(true);
  r.debug.onShaderError = (c, prog, vs, fs) => console.error('着色器没编过：\n' + c.getShaderInfoLog(fs) + c.getShaderInfoLog(vs));
  return gl = { r, sheds: new Map(), line: Promise.resolve(), keep: new Set(), W: 0, H: 0, s: 1 };
}
// 棚按渲染器存：几颗进同一间只搭一回，后来的等同一个 promise；几间排着队一间一间搭（两间同时搭，WebGL 会报 glGetProgramiv 的警告）。
//   用过的棚的贴图记进 keep，放石头时不碰它们
const shed = (name, make) => { if (!gl.sheds.has(name)) gl.sheds.set(name, gl.line = gl.line.then(make)); return gl.sheds.get(name); };
const hold = env => { [env.sharp, env.soft, env.lam, env.surf].forEach(t => t && gl.keep.add(t)); return env; };
function overhead(env) {
  const sh = new THREE.SphericalHarmonics3();
  sh.coefficients = env.sh;
  return sh.getIrradianceAt(new THREE.Vector3(0, 0, 1), new THREE.Vector3());
}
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
  raf = 0;
  const ms = t - (last || t), dt = Math.min(ms / 1000, 0.05); last = t;
  if (document.hidden || !gl || !live.size) { last = 0; return; }
  // 纪念卡依赖首帧来拍照。手机在表单处刷新时，预览可能在视口上方。
  const els = [...live].filter(el => el.mesh && (el.seen ||
    (!el.shown && el.bw && el.bh && el.hasAttribute('eager'))));
  if (!els.length) { last = 0; return; }
  const W = Math.max(0, ...els.map(el => el.bw)), H = Math.max(0, ...els.map(el => el.bh));
  if (W !== gl.W || H !== gl.H) gl.r.setSize(gl.W = W, gl.H = H, false);
  // 只给活动帧降档。相机静止时不受别的石头或上一段拖动影响。
  gl.s = scaler.tick(ms, els.some(el => el.moving || el.held && el.dirty));
  for (const el of els) el.frame(dt);
  if (els.some(el => el.held && el.moving)) wake();
  if (!raf) last = 0;
}
const wake = () => { if (live.size && !document.hidden) raf ||= requestAnimationFrame(tick); };
document.addEventListener('visibilitychange', wake);
calm.addEventListener('change', wake);
window.addEventListener('resize', () => live.forEach(el => el.resize()));

class GemStone extends HTMLElement {
  static observedAttributes = ['recipe', 'background', 'still', 'spin', 'tilt', 'turn'];
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>:host { display: block; position: relative; width: 300px; height: 300px; } :host([still]) .turn-pad { display: none; } canvas { pointer-events: none; position: absolute; inset: 0; width: 100%; height: 100%; display: block; }</style><canvas></canvas>';
    this.canvas = root.querySelector('canvas'); this.ctx = this.canvas.getContext('2d');
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(20, 1, 0.1, 100);   // 相机从正上方往下看（近乎正交的长焦）
    Object.assign(this, { gen: 0, busy: 0, bw: 0, bh: 0, seen: false, mesh: null });
    new ResizeObserver(() => this.resize()).observe(this);
    new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; if (this.seen) wake(); }).observe(this);
    this.pad = turnPad(root);
    this.turn = new Turn(this.pad, () => this.diameter, kind => {
      if (kind === 'reset') {
        this.home.set(0, 0, this.z0);
        this.ph = 0;
      }
      if (kind !== 'pick' || this.moving) { this.dirty = true; wake(); }
    }, () => !!this.mesh && !this.still);
  }
  get held() { return this.turn.held; }
  get still() { return this.hasAttribute('still'); }
  get spin() { return this.hasAttribute('spin'); }
  resize() {
    const pr = coarse.matches ? Math.min(devicePixelRatio, 3) : devicePixelRatio;
    const w = Math.round(this.clientWidth * pr), h = Math.round(this.clientHeight * pr);
    this.diameter = (+this.getAttribute('fill') || 0.64) * Math.min(this.clientWidth, this.clientHeight);
    this.pad.style.width = this.pad.style.height = Math.ceil(this.diameter * (coarse.matches ? 1.22 : 1.06)) + 'px';
    if (w === this.bw && h === this.bh) return;
    Object.assign(this, { bw: w, bh: h, pr, dirty: true });
    wake();
  }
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
    if (n === 'still') { this.turn.held = null; this.turn.speed = 0; }
    this.dirty = true;
    wake();
  }
  async build() {
    const gen = this.busy = ++this.gen, mine = shared(), r = mine.r, stale = () => gen !== this.gen || gl !== mine;
    const s = parse(this.getAttribute('recipe') ?? ''), e = toEdits(s), line = format(s);
    const g = { ...GEMS[s.key], ...GEMS[s.key].treats?.[e.treatment], ...e }, k = depthAt(g, s.t);   // 跟宝石册的 data() 一样：先换上处理那几样，再盖调过的
    // 刻面石在柔光箱里拍（studio.js 的 photo：四周亮，只有镜头那个孔暗）；蛋面、珍珠、暗场的照宝石册的规矩进各自那间（刻面的月光石也进柔光箱，跟宝石册一样）
    const isFacet = !/cabochon|sugarloaf|pearl/.test(g.cut);
    const faceted = isFacet && g.room !== 'dark';
    // 展示图那页点名的棚（show.html）：uv=lw|sw 进紫外灯那间；room=fire|darkfield 进 DARKB 的火彩、暗场。点了名就不换暗屋
    const uv = this.getAttribute('uv'), room = ['fire', 'darkfield'].includes(this.getAttribute('room')) && this.getAttribute('room'), forced = uv || room;
    // 自定义灯和蛋面棚也在同一条队列里搭建。贴图归渲染器所有，过期请求不能把它挂在新上下文上。
    let lightSet;
    if (uv) lightSet = shed('uv' + uv, () => studio(r, center, { uv }));
    else if (room || g.cut === 'pearl') {
      const name = room || 'pearl';
      lightSet = shed(name, () => studio(r, center, { tent:'gloss', elev:90, book:{ gloss:DARKB[name] } }));
    } else if (faceted) {
      lightSet = stepCut(g.cut) ? shed('step', () => photo(r, center, STEP)) : shed('photo', () => photo(r, center));
    } else {
      const envFor = mine.envFor ??= rooms(r, center, 90);
      lightSet = mine.line = mine.line.then(() => envFor.prepare(g));
    }
    const env = await lightSet;
    if (stale()) return;
    hold(env);
    const mesh = gemMesh(s.key, 0.62, env, g.cut, e);   // 不另开遮挡：柔光箱里镜头那个孔就是挡着的那一片（25° 的遮挡普通的石头台面黑成一个洞，亭部星黑成一只海星）
    const light = +this.getAttribute('light') || 0;   // 灯色：0 日光，往 1 是越暖的灯（gems.js 的 tint，变色的石头往 change 那色走）
    tint(mesh, g, k, light, uv);
    if (s.mm) grow(mesh, s.mm / (GEMS[s.key].mm ?? (10 * measure(mesh)[0])));   // 光在里面走的路照真的大小
    // 长春花形带色的进暗屋（studio.js 的 DIM）：柔光箱里每一面都映着浅棚，整颗发雾、明暗一样匀。不带色的、照描的照旧在柔光箱里。
    //   身子里散开的光（hazeL）照这间重算：灯换成白光，不再偏粉
    // 金属刻面只反射棚光，没有用来判断透光颜色的三个吸收系数。
    const dimmed = !forced && faceted && !g.metal && g.cut === 'vinca' && Math.max(...['sigX', 'sigY', 'sigZ'].flatMap(n => mesh.material.uniforms[n].value.toArray())) > 0.5;   // 带色：最吃的那色走一厘米剩不到六成（白钻不到 0.1，坦桑石近 5）
    if (dimmed) {
      const dim = hold(await shed('dim', () => photo(r, center, DIM)));
      if (stale()) return free(mesh);
      mesh.material.uniforms.env.value = dim.sharp;
      mesh.material.userData.up = overhead(dim);
      tint(mesh, g, k, light);
    }
    this.dimmed = dimmed;
    // 常规灯、阶梯切和长春花的暗棚都要控反光。指定的火彩、暗场和紫外棚保留原灯效。
    if (isFacet && !forced) mesh.material.defines[faceted ? 'PHOTO_GLARE' : 'DARK_GLOSS'] = 1;
    const pos = mesh.geometry.attributes.position.array;
    let R = 0, z0 = 0, z1 = 0;   // 绕台面转一圈扫过的半径；z0、z1 是底和顶
    for (let i = 0; i < pos.length; i += 3) { R = Math.max(R, Math.hypot(pos[i], pos[i + 1])); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
    // 水滴珠长轴沿 z，台面朝人只看见一个圆点：横过来、尖朝上挂着（绕 x 转 −90°，长轴朝屏幕上方），上下居中；慢转绕它自己的长轴
    const hang = g.cut === 'briolette';
    // 带圈珍珠转轴竖着放（沟横着）：条灯在后上方，每道沟朝后那面亮、朝前那面暗，一道沟只映一条；转轴横着时沟竖着，沟两边两道棱各映一条，成一对竖条
    //   所以慢转绕它自己的转轴（网格的 x），圈一直横着：先绕 x 转（rotation.x），再整颗转 90° 把转轴立起来（Euler 顺序 ZYX，就是 Rz·Ry·Rx）
    const spin = spinOf(g), circled = spin === 'roll', RZ = circled ? RING : g.opalBlack ? Math.PI / 2 : 0;
    if (circled) mesh.rotation.order = 'ZYX';
    // 别的巴洛克不转满一圈，在默认那一帧左右 SWAY 来回慢慢摆（为什么见 pearl.js 的 spinOf）
    const sway = spin === 'sway', ax = circled ? 'x' : 'z';   // ax：慢转、turn 加在哪一个上
    if (hang) {
      R = Math.max(R, (z1 - z0) / 2);
      mesh.userData.mid = (z0 + z1) / 2;
    }
    // 刻面石朝柔光箱的主灯（左上）歪 7° 放着：台面正对镜头时五重对称的石头把棚里同一圈低处的暗（墙脚、绒布）映成整整一圈暗环，像虹膜；拍宝石也常朝灯歪一点
    const REST = (g.opalBlack ? [-8, -9] : POSE[g.cut] ?? (faceted ? LEAN : /^(round-)?cabochon$|botryoidal/.test(g.cut) && !(g.silk?.fill > 0 && !g.silk.fluid) ? DOME : [0, 0])).map(a => a * DEG);
    if (this.mesh) { free(this.mesh); this.scene.remove(this.mesh); }   // 换配方：旧的那颗到新的建好才放，中间不空一下
    this.scene.add(this.mesh = mesh);
    Object.assign(this, { R, pose: { REST, sway, RZ, ax }, gem: g, parsed: s, line, shown: false, dirty: true, busy: 0 });
    this.turnTo();
    this.setAttribute('aria-label', `${nameAt(g, k)}，${CUTN[g.cut] ?? '珍珠'}`);
    wake();
  }
  // 只在纪念卡第一次选浅纸时搭棚。复用同一个网格，转动、停帧和导出走相同的光路。
  async preparePaperLight() {
    const { mesh, gem:g, parsed:s, dimmed } = this;
    const mat = mesh.material, u = mat.uniforms;
    if (!mat.defines?.PHOTO_GLARE || g.species === 'diamond' || g.zones || g.phen || g.opaque) return null;
    // 用当前深浅、灯色下三个光轴的平均吸收估算 6 mm 透光率。浓色和完全无色的保留原棚。
    const sigma = [u.sigX,u.sigY,u.sigZ].flatMap(v => v.value.toArray()).reduce((a,b) => a+b,0) / 9;
    const amount = THREE.MathUtils.smoothstep(Math.exp(-0.6 * sigma), 0.55, 0.75);
    if (!sigma || !amount) return null;
    const normal = u.env.value, up = mat.userData.up, mine = gl;
    const box = paperBox(g.cut, dimmed, amount);
    const lit = await (mine.line = mine.line.then(() => photo(mine.r, center, box)));
    if (gl !== mine || this.mesh !== mesh) return null;
    hold(lit);
    const litUp = overhead(lit), light = +this.getAttribute('light') || 0;
    return enabled => {
      const next = enabled ? lit.sharp : normal;
      if (u.env.value === next) return;
      u.env.value = next;
      u.paperFill.value = enabled ? amount : 0;
      mat.userData.up = enabled ? litUp : up;
      tint(mesh, g, depthAt(g, s.t), light);
      this.dirty = true;
      wake();
    };
  }
  turnTo() {
    const t = this.getAttribute('tilt')?.split(',').map(a => a * DEG) ?? this.pose.REST;
    const z = showRz(this.mesh) + this.pose.RZ, a = (+this.getAttribute('turn') || 0) * DEG;
    if (this.pose.ax === 'x') this.mesh.rotation.set(t[0] + a, t[1] ?? 0, z);   // 带圈珍珠：turn 也绕它自己的转轴
    else this.mesh.rotation.set(t[0], t[1] ?? 0, z + a);
    this.turn.q.identity();
    this.turn.held = this.turn.tap = null;
    this.turn.speed = 0;
    this.home = this.mesh.rotation.clone();
    this.z0 = this.home.z; this.ph = 0;   // 别的巴洛克珍珠绕这儿来回摆
  }
  place(fill, aspect) {   // fill 是石头直径占画面短边几成
    const c = this.camera;
    c.aspect = aspect;
    c.position.set(0, 0, this.R / (fill * tv * Math.min(1, aspect)));
    c.lookAt(0, 0, 0); c.updateProjectionMatrix();
  }
  frame(dt) {
    if (!this.bw || !this.bh) return;
    const spin = this.spin && !calm.matches && !this.still;
    const { ax, sway } = this.pose;
    const coast = !this.still && this.turn.step(dt);
    if (spin && !this.held) {
      if (sway) this.home.z = this.z0 + SWAY * Math.sin(this.ph += dt * 0.25 / SWAY);
      else this.home[ax] += dt * 0.25;
    }
    const moving = !this.held && (spin || coast);
    const active = moving || !!this.held?.drag;
    if (moving || this.moving && !active) this.dirty = true;
    this.moving = active;
    if (this.dirty) {
      this.mesh.quaternion.setFromEuler(this.home).premultiply(this.turn.q);
      if (this.mesh.userData.mid) this.mesh.position.set(0, 0, -this.mesh.userData.mid).applyQuaternion(this.mesh.quaternion);
    }
    if (this.dirty) this.samples = 0;
    if (this.dirty || (!active && this.samples < this.aa)) this.draw();
    if (moving || (!active && this.samples < this.aa)) wake();
  }
  get aa() { return this.still ? 1 : 8; }
  draw() {
    const { r, H } = gl, { bw, bh, canvas: c, ctx } = this;
    this.dirty = false;
    // 小框可用 2 倍，放大看时按长边预算降档。静帧从第一张起就是原生尺寸。
    const cap = coarse.matches ? Math.min(2, Math.max(1.25, 540 * this.pr / Math.max(bw, bh))) : this.pr;
    const s = this.moving ? Math.min(1, cap / this.pr) * gl.s : 1;
    const w = Math.max(1, Math.round(bw * s)), h = Math.max(1, Math.round(bh * s));
    this.place(+this.getAttribute('fill') || 0.64, bw / bh);
    const n = this.samples;
    if (n) this.camera.setViewOffset(bw, bh, halton(n, 2) - 0.5, halton(n, 3) - 0.5, bw, bh);
    r.setViewport(0, H - h, w, h); r.setScissor(0, H - h, w, h);
    r.render(this.scene, this.camera);
    if (n) this.camera.clearViewOffset();
    if (c.width !== bw || c.height !== bh) [c.width, c.height] = [bw, bh];
    // 用已有的 2D 画布攒预乘颜色与透明度，不读回像素，不另开高清渲染靶。
    // 旧图留 n/(n+1)，本帧加 1/(n+1)。source-over 会让半透明边缘逐帧变厚。
    if (n) {
      ctx.globalAlpha = 1 / (n + 1);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(0, 0, bw, bh);
      ctx.globalCompositeOperation = 'lighter';
    } else ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(r.domElement, 0, 0, w, h, 0, 0, bw, bh);
    ctx.globalAlpha = 1;
    this.samples = n + 1;
    if (!n && this.shown) this.dispatchEvent(new Event('poseframe'));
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
    this.scene.background = bg; r.setSize(gl.W, gl.H, false);
    return blob;
  }
  async toGLB() {
    if (!this.mesh) return null;
    const { toGLB } = await import('./glb.js');
    return toGLB(this.mesh, this.gem, this.parsed, this.line);
  }
}
customElements.define('gem-stone', GemStone);
