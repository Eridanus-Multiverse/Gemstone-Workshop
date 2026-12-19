// 停稳后逐帧累积抗锯齿（Sketchfab、Blender 视口、three 的 TAARenderPass 同一个办法）：画面不动时每帧把相机错开不到一个像素，一帧帧取平均。
// 刻面石头里看到的背面刻面、后面几层瓣比一个像素还细，一个像素只算一条光就是满瓣碎渣；靶上的 MSAA 只管网格的边，管不到着色器里面。
// 放在光晕之后、OutputPass 之前，线性 HDR 下平均：每个样本各自起光晕再平均，星芒跟一帧帧看到的一样；先平均再起光晕，小亮点压到阈值以下星芒就没了
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
const V = new THREE.Vector2();

export class AccumPass extends Pass {
  constructor() {
    super();
    this.n = 0;   // 攒了几个样本；有东西动了页面把它清零，换尺寸（setSize）也清零
    this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { cur: { value: null }, acc: { value: null }, w: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D cur; uniform sampler2D acc; uniform float w; varying vec2 vUv;\nvoid main() { vec4 c = texture2D(cur, vUv); gl_FragColor = w >= 1.0 ? c : mix(texture2D(acc, vUv), c, w); }',
      depthTest: false, depthWrite: false
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w, h) { for (const r of this.rt) r.setSize(w, h); this.n = 0; }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.mat.uniforms, [a, b] = this.rt;
    u.cur.value = readBuffer.texture; u.acc.value = a.texture; u.w.value = 1 / (this.n + 1);   // 滑动平均：acc = mix(acc, cur, 1/(n+1))
    renderer.setRenderTarget(b); this.quad.render(renderer);
    u.cur.value = b.texture; u.w.value = 1;   // 攒好的那张原样交给下一道
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
    this.rt.reverse();
  }
  // 画一个样本：第 n 个错开 Halton(2,3) − 0.5 个缓冲像素（n = 0 不错开，动着的时候跟不累积一模一样），画完撤掉，不碍着点选和名字标签。攒够 N 个就不画了
  step(composer, camera, N) {
    if (this.n >= N) return;
    if (this.n) { composer.renderer.getDrawingBufferSize(V); camera.setViewOffset(V.x, V.y, halton(this.n, 2) - 0.5, halton(this.n, 3) - 0.5, V.x, V.y); }
    composer.render();
    camera.clearViewOffset();
    this.n++;
  }
}
