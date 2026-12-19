// 日长石里的片子：赤铁矿（印度、挪威的奥长石日长石）、自然铜（俄勒冈的拉长石日光石）的金属薄片。刻面石（gems.js）和蛋面（cabochon.js）共用这一段，
// 怎么照亮各自算。片子顺着长石的晶面长，几乎互相平行（gN，各自歪 gP.w）；形状是不规则的片和条，有大有小，小的多、大的少；
// 疏密不匀，一团团、一层层地聚，有的地方空着。真的片子大多零点一毫米上下，少数到零点五毫米以上，一片片分得出来。
// 要用的着色器先有 hash13、hash33。
export const GLITTER_GLSL = /* glsl */`
uniform vec3 gCol;      // 片子镜反的颜色：赤铁矿薄片偏红金，自然铜偏粉铜
uniform vec3 gN;        // 片子大致的法线
uniform vec4 gP;        // 一格多大（厘米）、多数小片的半宽（格）、几成的格里有片、片子各自歪多少
uniform vec2 gZ;        // 成团：一团多大（厘米）、疏密起伏多狠（0 匀，1 有的地方全空）
// 疏密：一张低频的值噪声，竖着压扁三倍，一团团是平躺的一层层（片子顺着晶面长，也顺着它聚）。平均下来还是 gP.z 那么多
float gDense(vec3 c) {
  vec3 x = c * gP.x / gZ.x * vec3(1.0, 1.0, 3.0) + 41.7, i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n = mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
                mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  return mix(1.0, 2.0 * smoothstep(0.3, 0.7, n), gZ.y);
}
// 沿 o → o + d·T 一格格走，碰到第一片就停：返回走了多远（厘米），没碰到是 −1；rd 是镜反出去的方向，w 是片子占这个像素几成。
// 一格最多一片，整片落在自己那格里（中心离格边至少 1.6 倍半宽），视线只在穿过的格里找，片子不会被格边截出直边。
// 形状：片子平面里三条方向（大致差 60°，各自错开十几度，宽窄各不一样）各截一个宽，交出来是歪的六边形、菱形；第一条截得窄就是长条。
// 比像素还窄的那一向按像素那么宽画、按占几成淡下去（不然远看一闪一闪）
float glitter(vec3 o, vec3 d, float T, float px, out vec3 rd, out float w) {
  rd = d; w = 0.0;
  vec3 p = o / gP.x, c = floor(p), sd = sign(d), inv = 1.0 / max(abs(d), vec3(1e-6));
  vec3 tMax = (sd * (c - p) + max(sd, 0.0)) * inv;
  float Tc = T / gP.x, pw = 0.5 * px / gP.x;
  for (int i = 0; i < 48; i++) {
    if (hash13(c) < gP.z * gDense(c)) {
      vec3 h = hash33(c + 7.31), k = hash33(c + 3.3);
      float r = min(gP.y * (0.6 + 3.0 * k.x * k.x * k.x * k.x), 0.3);   // 小片多、大片少：一半在 0.8 倍以下，六七片里一片过两倍
      vec3 ctr = c + 0.5 + vec3((0.5 - 1.6 * r) * (2.0 * h.xy - 1.0), 0.3 * (2.0 * h.z - 1.0));
      vec3 nn = normalize(gN + gP.w * (hash33(c + 19.7) - 0.5));
      float den = dot(d, nn), t = abs(den) > 1e-3 ? dot(ctr - p, nn) / den : -1.0;
      if (t > 0.0 && t < Tc) {
        vec3 q = p + d * t - ctr, U = normalize(cross(nn, abs(nn.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), V = cross(nn, U);
        vec2 q2 = vec2(dot(q, U), dot(q, V));
        float a = 6.2832 * k.y, e = 0.0, cov = 1.0;
        for (int j = 0; j < 3; j++) {
          float aj = a + 1.0472 * float(j) + 0.9 * (hash13(c + float(j) + 11.0) - 0.5);
          float wj = r * (j == 0 ? mix(0.3, 1.0, k.z) : 0.6 + 0.8 * hash13(c + float(j) + 23.0)), wp = max(wj, pw);
          e = max(e, abs(dot(q2, vec2(cos(aj), sin(aj)))) / wp);
          if (j < 2) cov *= wj / wp;
        }
        if (e < 1.0) { rd = reflect(d, nn); w = cov; return t * gP.x; }
      }
    }
    if (min(tMax.x, min(tMax.y, tMax.z)) > Tc) break;
    if (tMax.x <= tMax.y && tMax.x <= tMax.z) { c.x += sd.x; tMax.x += inv.x; }
    else if (tMax.y <= tMax.z) { c.y += sd.y; tMax.y += inv.y; }
    else { c.z += sd.z; tMax.z += inv.z; }
  }
  return -1.0;
}
`;
