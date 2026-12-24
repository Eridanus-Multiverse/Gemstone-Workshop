// 宝石册和离线色样共用这一台相机。每次只放一颗石头，棚固定，镜头不跟手转。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { resolvePass } from './msaa.js';
import { AccumPass } from './accum.js';
import { GEMS, gemMesh, patterned, showRz, tint, depthAt, COATED, TURNED, POSE, MODELED, LEAN } from './gems.js';
import { touchStudio, opalRoom, studio, dome, useCabRoom, polOf, sideOf, sugarOf, STEPT, stepCut, flare, BOOK, DARKB } from './studio.js';
import { spinOf, RING } from './pearl.js';
import { measure, grow } from './carat.js';

const DEG = Math.PI / 180, ELEV = 68, SIZE = 0.62;
export const FILL = SIZE / 1.04;
export const touch = matchMedia('(pointer: coarse)').matches && !new URLSearchParams(location.search).has('shot');
export const ratio = () => touch ? Math.min(devicePixelRatio, 3) : devicePixelRatio;
export const cameraTilt = (90 - ELEV) * DEG;
const sizeOf = cut => cut === 'briolette' ? SIZE * 0.605 : SIZE;
const center = new THREE.Vector3(0, 0, 0.1);
const cab = cut => /cabochon|sugarloaf/.test(cut);
export function room(g, cut = g.cut) {
  if (!cab(cut)) return stepCut(cut) && g.room !== 'dark' ? 'step' : g.cut === 'pearl' ? 'pearl'
    : g.book === 'dark' ? g.room === 'dark' || g.opaque ? 'mirror' : 'gray' : g.room === 'dark' ? 'dark'
    : g.species === 'diamond' ? 'diamond' : 'book';
  const base = useCabRoom(g, cut) ? g.room : g.silk?.fill > 0 && !g.silk.fluid ? 'silk'
    : cut === 'sugarloaf' && dome(g, cut) === 'pol' ? 'ring' : dome(g, cut);
  if (g.book === 'ice' && ['clear', 'glass'].includes(base)) return g.rutile ? 'rut' : 'ice';
  return g.book === 'dark' && ['bright', 'silk', 'side', 'pol', 'clear'].includes(base) ? 'dark-' + base : base;
}

export function bookView() {
  const renderer = new THREE.WebGLRenderer();
  touchStudio(renderer);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const cache = new Map(), opal = opalRoom(renderer, center, ELEV);
  const make = opts => studio(renderer, center, { elev: ELEV, ...opts });
  const strip = gloss => make({ tent: 'gloss', book: { gloss } });
  const side = x => make({ tent: 'side', book: { side: x } });
  function get(name) {
    if (!cache.has(name)) cache.set(name, build(name));
    return cache.get(name);
  }
  async function build(name) {
    switch (name) {
      case 'lw': case 'sw': return make({ uv: name });
      case 'book': case 'diamond': {
        const book = name === 'diamond' ? { ...BOOK, cap: 0.34, front: [0.22, 12, 35] } : BOOK;
        return { ...await make({ book }), obstruct: location.search.includes('photo') ? 'all' : 'pat' };
      }
      case 'step': return make({ box: STEPT });
      case 'dark': case 'gray': case 'mirror':
        return make({ dark: name === 'dark' ? true : name === 'gray' ? 'clear' : name, book: { turn: BOOK.turn } });
      case 'rut': case 'ice': case 'pearl': case 'sugar': return strip(DARKB[name]);
      case 'pol': return polOf(await get('ring'), await get('fill'));
      case 'side': return sideOf(await make({ tent: 'side' }), await get('ring'));
      case 'moonLam': return side(DARKB.moonLam);
      case 'dark-bright': return make({ tent: 'gloss' });
      case 'dark-clear': return strip(DARKB.clear);
      case 'dark-pol': return { ...await strip(DARKB.moon), sh: (await get('ring')).sh, lam: (await get('moonLam')).sharp };
      case 'dark-silk': return { ...await make({ tent: 'silk', book: { silk: DARKB.silk } }), lam: (await get('moonLam')).sharp };
      case 'dark-side': return { ...sideOf(await side(DARKB.side), await get('ring')), lam: (await side(DARKB.lab)).sharp };
      default: return make({ tent: name });
    }
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(12, 1, 0.1, 50);
  camera.up.set(0, 0, 1);
  camera.position.set(0, -Math.sin(cameraTilt), Math.cos(cameraTilt)).multiplyScalar(0.52 / Math.tan(6 * DEG));
  camera.lookAt(0, 0, 0);
  scene.background = new THREE.Color(0x010204);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const bloom = flare(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0, 6.0), 16);
  const accum = new AccumPass();
  for (const pass of [new RenderPass(scene, camera), resolvePass(), bloom, accum, new OutputPass()]) composer.addPass(pass);
  async function create(key, g, edits, j, uv, cut = g.cut, thumb = false) {
    const name = room(g, cut);
    let env = await get(uv || (thumb && name === 'ring' ? 'fill' : name));
    if (!uv && cab(cut)) {
      if (g.phen === 'opal') env = opal(env);
      if (cut === 'sugarloaf') env = sugarOf(env, await get('sugar'), ELEV, !!g.body);
    }
    // 无号的黑欧泊色样固定用「黑欧泊」这三个字对应的 386 号。玩家选中后沿用自己的号。
    if (g.opalBlack && edits?.seed == null) edits = { ...edits, seed: g.seed ?? 386 };
    const m = gemMesh(key, sizeOf(cut), env, cut, edits);
    // 与裸石和制卡共用刻面高光处理；荧光、黑色镜面和蛋面用各自的材质。
    if (!uv && ['book', 'diamond', 'step', 'gray'].includes(name)) m.material.defines.PHOTO_GLARE = 1;
    if (!uv && (name === 'dark' || name === 'mirror')) m.material.defines.DARK_GLOSS = 1;
    m.userData.key = key;
    const roll = spinOf(g) === 'roll';
    const rz = g.opalBlack ? Math.PI / 2 : j * 2.1 + 33.75 * DEG;
    const pose = cut === 'briolette' ? [-90, 0] : patterned(m) ? [90 - ELEV, 0] : g.coat ? COATED : TURNED[key] ?? [0, 0];
    m.rotation.set(pose[0] * DEG, pose[1] * DEG, roll ? RING : rz + showRz(m, rz), roll ? 'ZYX' : 'XYZ');
    m.geometry.computeBoundingBox();
    m.userData.center = m.geometry.boundingBox.getCenter(new THREE.Vector3());
    m.userData.shared = new Set([env.sharp, env.lam, env.soft, env.surf]);
    return m;
  }
  function color(m, g, depth, warmth, uv) {
    tint(m, g, depthAt(g, depth), warmth, uv);
    if (g.mm) grow(m, g.mm / (GEMS[m.userData.key].mm ?? (10 * measure(m)[0])));
  }
  function draw(m, canvas, n, uv, scale = 1, moving = false) {
    const w = Math.max(1, Math.round(canvas.width * scale));
    if (renderer.domElement.width !== w) renderer.setSize(w, w, false);
    if (composer.readBuffer.width !== w) composer.setSize(w, w);
    Object.assign(bloom, uv ? { threshold: 2.4, strength: 0.3 } : { threshold: 6.0, strength: 0.18 });
    bloom.eye(!!uv);
    m.position.copy(m.userData.center).applyQuaternion(m.quaternion).negate();
    scene.add(m);
    // 手上转动时保留轮廓的 4 倍采样，跳过泛光和历史帧的两次全屏拷贝。
    bloom.enabled = !moving;
    accum.enabled = !moving;
    accum.n = n;
    accum.step(composer, camera, n + 1);
    scene.remove(m);
    canvas.getContext('2d').drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
  }
  // 切工小图只拍一次，留在各自的画布。用同一上下文的一角，不改主渲染靶。
  const small = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  small.up.set(0, 0, 1);
  small.position.set(0, -0.78, 1.36);
  small.lookAt(0, 0, 0.04);
  function thumbnail(m, c, cut) {
    const size = c.width, H = Math.max(renderer.domElement.height, size);
    if (renderer.domElement.width < size || renderer.domElement.height < size) renderer.setSize(H, H, false);
    const pose = POSE[cut] ?? ((MODELED[cut] || cut === 'vinca') && LEAN);
    if (pose) m.rotation.set(Math.atan2(0.78, 1.36) + pose[0] * DEG, pose[1] * DEG, 0.5 + showRz(m));
    else m.rotation.set(0, 0, 0.5);
    m.position.copy(m.userData.center).applyQuaternion(m.quaternion).negate();
    renderer.setViewport(0, 0, size, size);
    renderer.setScissor(0, 0, size, size);
    renderer.setScissorTest(true);
    scene.add(m);
    renderer.render(scene, small);
    scene.remove(m);
    c.getContext('2d').drawImage(renderer.domElement, 0, H - size, size, size, 0, 0, size, size);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.width, H);
  }
  return { renderer, create, draw, color, thumbnail };
}

export function dispose(m) {
  if (!m) return;
  m.geometry.dispose();
  m.material.dispose();
  for (const u of Object.values(m.material.uniforms)) if (u.value?.isTexture && !m.userData.shared.has(u.value)) u.value.dispose();
  const b = m.userData.baker;
  if (b) { b.rt.dispose(); b.mat.dispose(); b.scene.children.forEach(child => child.geometry.dispose()); }
}
