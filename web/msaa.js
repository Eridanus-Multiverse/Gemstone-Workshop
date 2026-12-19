// 多重采样按亮度加权解析（Karis 2013 讲色调映射时那一招）。
// 合成器的靶是线性 HDR，硬件解析把一个像素的四个样本直接平均：掠射的刻面边亮到十几，四个样本里只占一个，平均下来还是过曝，轮廓发亮成台阶。
// 石头的着色器画进靶时把颜色乘上 w（约等于 1/最亮那一路），w 写进 alpha；硬件平均完，rgb 是 c·w 的平均、alpha 是 w 的平均，
// 合成器第一步把 rgb 除以 alpha，就是按 w 加权的平均：亮样本不再独占整个像素，轮廓上贴着黑底的过曝点少了、暗了。
// 它只管亮度台阶；轮廓上的红蓝碎点是色散每个像素只追一条光、一个像素内取不同样本的事，靠停下来以后累积（accum.js）抹平。
// w 取 2 的整数次幂，乘上、除回在浮点里都不丢位：四个样本一样的像素（轮廓、刻面交界以外）一位不差；亮不过 1 的不加权。
// 直接画屏的（着色器里就做色调映射，TONE_MAPPING 有定义）不加权：屏幕本来就在映射之后解析。
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const WEIGH = `
#ifndef TONE_MAPPING
  { float m = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)), w = m > 1.0 ? exp2(-min(ceil(log2(m)), 14.0)) : 1.0;
    gl_FragColor = vec4(gl_FragColor.rgb * w, w); }
#endif`;

// 紧跟在 RenderPass 后面：除回去，alpha 还回 1（丝绒、背景本来就是 1，除 1 不变）
export const resolvePass = () => new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv;\nvoid main() { vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(c.rgb / max(c.a, 1e-6), 1.0); }',
});
