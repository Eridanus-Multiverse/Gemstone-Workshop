// 单独拍花册第三朵。光照和后处理与花册相同，成片只有花、没有绒布。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { resolvePass } from './msaa.js';
import { AccumPass } from './accum.js';
import { touchStudio, studio, rooms, flare } from './studio.js';
import { KINDS, rollHead, prepareHead, headMesh, rand } from './flower.js';
import { collectLight } from './caustics.js';
import { order } from './flower-order.js';

const ELEV = 62;
function frame(group) {
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 500);
  const e = ELEV * Math.PI / 180, axis = new THREE.Vector3(0, -Math.cos(e), Math.sin(e));
  camera.up.set(0, 0, 1);
  camera.position.copy(axis);
  camera.lookAt(0, 0, 0);
  // 以镜头为坐标量整个花头和金件，连偏在一边的梗也算进去。
  const box = new THREE.Box3(), p = new THREE.Vector3(), inv = camera.quaternion.clone().invert();
  group.updateMatrixWorld(true);
  group.traverse(m => {
    if (!m.isMesh || !m.visible) return;
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) box.expandByPoint(p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).applyQuaternion(inv));
  });
  const size = box.getSize(p);
  const dist = Math.max(size.x, size.y) / (1.6 * Math.tan(Math.PI / 18)) + size.z / 2;
  box.getCenter(camera.position).applyQuaternion(camera.quaternion).addScaledVector(axis, dist);
  camera.updateMatrixWorld();
  return camera;
}

export async function flowerShot(kind, petal, size = 900, t) {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const touch = touchStudio(r), shot = new URLSearchParams(location.search).has('shot');
  // 花瓣按最终像素尺寸采样。手机避免同时持有两张四倍多重采样的半浮点大图。
  const samples = shot ? 8 : 4;
  r.setSize(size, size, false);
  r.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), origin = new THREE.Vector3(0, 0, 0.3);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const mask = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  let composer;
  try {
    scene.environment = (await studio(r, origin, { metal: true, elev: 75, surfaceOnly:true })).soft;
    const envFor = rooms(r, origin, ELEV), K = KINDS[kind], scale = 1.3 / K.head;
    const materials = order(kind, petal, t);
    await prepareHead(envFor, materials);
    const { group } = headMesh({ ...rollHead(rand(1009 + 31 * 2), scale, kind),
      preview: !shot }, materials, envFor);
    group.position.z = K.drop * scale + 0.002;
    scene.add(group);
    const camera = frame(group);
    composer = new EffectComposer(r, new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: touch ? 0 : 4 }));
    const accum = new AccumPass();
    const bloom = flare(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0, 8), 16);
    for (const pass of [new RenderPass(scene, camera), resolvePass(), bloom, accum, new OutputPass()]) composer.addPass(pass);
    r.setClearColor(0, 1);
    while (accum.n < samples) {
      accum.step(composer, camera, samples);
      if (accum.n < samples) await new Promise(requestAnimationFrame);
    }
    ctx.drawImage(r.domElement, 0, 0);
    // resolvePass 用 alpha 存亮度权重，另用同一相机画出几何覆盖率，保留瓣间真正的空隙。
    scene.overrideMaterial = mask;
    r.setClearColor(0, 0);
    r.setRenderTarget(null);
    r.render(scene, camera);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(r.domElement, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    canvas.optics = collectLight(group, camera);
    return canvas;
  } finally {
    mask.dispose();
    scene.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
    for (const pass of composer?.passes ?? []) pass.dispose();
    composer?.dispose();
    r.dispose();
    r.forceContextLoss();
  }
}
