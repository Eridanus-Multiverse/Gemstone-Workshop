// 伟晶岩里长的石头（锂辉石、海蓝宝）身子里带液的包体：顺着 c 轴的生长管（海蓝宝里一缕缕的叫「雨」），
// 愈合裂隙里排成指纹的小液滴，和带一粒气泡的两相包体。刻面石（gems.js）和蛋面（cabochon.js）共用这一段，反出去的光怎么走各自算：
// 用的着色器先有 hash13、hash33，再写一个 vec3 tubeSeen(vec3 x, vec3 r)：石头里 x 这一点顺着 r 看出去，看见多少光
// （刻面石直接取棚，蛋面先从弧面折出去）。宿主的折射率按参数给。

export const TUBE_GLSL = /* glsl */`
#ifdef RAIN
#define RAINW 0.7   // 管壁毛糙（蚀出来的，常带细屑），盖住的那几成漫散回来几成
// 雨漫散回来的光跟着这一点照到多少走：落在背后那片亮里（inGlow 比头顶的匀光亮几倍）的照满、亮成银，亮团外的淡到半成。
//   不这样，头顶匀光处处一样，雨满身一样亮，成一层匀的白细线、像划痕
float rainLit(vec3 x) {
  vec3 a = irradiance(vec3(0.0, 0.0, 1.0)) * (0.92 / 3.1415927);
  return mix(0.05, 1.0, smoothstep(0.8, 4.0, dot(inGlow(x), vec3(1.0)) / max(dot(a, vec3(1.0)), 1e-4)));
}
#else
#define TUBEW 0.45  // 刻面里的管：壁上蚀出来的毛糙、液膜，盖住的那几成漫散回来几成（各根再乘 0.4–1.6）
#endif
uniform vec4 tSd;       // 种子配的（tubeMix）：整片挪开几格（xy）；刻面是冰溜子、短管成排各占到几成（累计，余下是贯穿的细针），蛋面的雨是雨占几成、成束的样子
uniform vec3 sAx;      // 生长管顺着哪根轴：c 轴，跟多色性、双影读同一根（facetedMat 里按 axis 摆；蛋面平躺在底面里）
// 生长管、蚀管：顺着 c 轴的细玻璃管，空的（n 1）或带液（n 约 1.33），比宿主（锂辉石 1.665、绿柱石 1.577）低。
// 光从石头里打到管壁上：横截面里入射点离中心越远打得越斜，过了临界角（sin = n管/n石）就全反射，所以管子两条边是镜子，
// 中间那条透过去，进出两回各反几个百分点。反着灯的那条边亮一道细线，另一条边反着暗处就是一道暗边，管子本身几乎看不见；
// 转着看，反过来的方向在一圈锥面上扫过棚里的灯，一条条细线跟着亮暗。
// 横截面上一格格走（格子在跟 A 垂直的平面里）：一格最多一根。刻面五乘五格一片，一片是一样（种子配几样各几成，tSd.zw）：
//   冰溜子：一束从同一个面长出来（那一头齐），往一边长，长短、粗细不一，收成尖；粗的宽过几个像素，两道亮边夹着透的中间，读得出空心。
//   短管成排：两头尖的短管，顺着 A 一截截排，一格一排。贯穿的细针：又长又细，少，两头才收尖。
//   有几成的片成束（sP.z × 3），束里格子三成有管；别的片只零星几根。平均差不多还是 sP.z。
// 粗细、长短各格不一样，同一个数定：多数细短，少数粗长。深处的离焦：比 1 毫米深的按深多少抹开、淡下去。
// 像素比管子宽时，按管子盖住像素几成算（横截面上取四个点），不闪成点。
// 蛋面（宿主定义 RAIN）放大了看得见一根根，另走一套：成束更紧、一格里每段随手落（不连成虚线）、两头收细、深处抹开淡下去，管壁毛糙漫散一份（RAINW）。
// ponytail: 管子中间的透镜偏移不算，第二面反的那份算丢了
float tube(vec3 o, vec3 d, float T, float px, float nh, inout vec3 lit, inout float pass) {
  vec3 A = sAx, B = normalize(cross(A, abs(A.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), C = cross(A, B);
  vec2 p = vec2(dot(o, B), dot(o, C)) / sP.x, v = vec2(dot(d, B), dot(d, C));
  float vv = dot(v, v);
  if (vv < 1e-6) return -1.0;
  vec3 vh = normalize(d - dot(d, A) * A), side = cross(A, vh);   // 视线横着的那份、横截面里跟它垂直的那边
  float sv = sqrt(vv);
  vec2 c = floor(p), sd = sign(v), inv = 1.0 / max(abs(v), vec2(1e-6)), nv = vec2(-v.y, v.x) / sv;
  vec2 tMax = (sd * (c - p) + max(sd, 0.0)) * inv;
  float Tc = T / sP.x, first = -1.0;
  for (int i = 0; i < 64; i++) {
    vec2 cc = c + tSd.xy;   // 随机数照挪开的格取：换种子，整片换一组
    vec3 c3 = vec3(cc, 7.3);
#ifdef RAIN
    // 这一束：六乘六格一片，有几成的片成束（密），别的片只零星几根。成束的样子 tSd.w：0 散开的长丝、0.5 一束束（最紧）、1 断断续续的短段
    vec3 hp = hash33(vec3(floor(cc / 6.0), 2.1));
    float bd = 1.0 - abs(2.0 * tSd.w - 1.0), brk = smoothstep(0.5, 1.0, tSd.w), lng = 1.0 - smoothstep(0.0, 0.5, tSd.w);
    float pf = sP.z * tSd.z * (hp.z < 0.15 + 0.15 * bd ? 1.8 + 1.8 * bd : 0.25 + 0.5 * (1.0 - bd));
#else
    vec3 hp = hash33(vec3(floor(cc / 5.0), 2.1)), hb = hash33(vec3(floor(cc / 5.0), 4.7));   // 这一片：哪样、成不成束；那一束的起点、往哪边长、多长
    float st = hp.x < tSd.z ? 0.0 : hp.x < tSd.w ? 1.0 : 2.0, pf = hp.y < 3.0 * sP.z ? (st > 1.5 ? 0.08 : 0.3) : 0.1 * sP.z;
#endif
    if (hash13(c3) < pf) {
      vec2 ctr = c + 0.25 + 0.5 * hash33(c3 + 5.1).xy;
      float t = dot(ctr - p, v) / vv;
      vec2 q = p + v * t - ctr;
#ifdef RAIN
      // 蛋面里看得见一根根的长短：多数短、少数长，同一束的长短、起止差不多。顺着 A 每 P 厘米一格最多一根，落在格里随手哪段，不连成一串虚线。
      //   最短的也有一截（0.2）、管子细（rt 的 1.1）：又短又粗的几根落在弧边上，被弧面压得更短、映得更亮，读成抛光面上的划痕；细长的才读得出是一缕缕平行的丝
      //   雨为主、又是长丝那样的（lng）各根长短拉得更开：多数收短，少数（hs 的三次方）拉长，不是一样长的一挂
      float hs = hash13(c3 + 8.3), hs3 = hs * hs * hs, P = 1.6 * sP.w, Lf = min(sP.w * (0.2 + 0.6 * hp.x * hp.x * hp.x) * mix(0.6 + 0.8 * hs, 0.2 + 1.2 * hs3, lng * smoothstep(0.5, 1.0, tSd.z)) * (1.0 + 0.8 * lng - 0.5 * brk) / P, 0.9);
      float xa = dot(o + d * (t * sP.x), A), x = xa / P + 9.0 * hp.y + 0.15 * hash13(c3 + 4.4), k = floor(x);
      float u = (x - k - (1.0 - Lf) * hash13(vec3(floor(cc / 6.0) + vec2(17.0 * k, 0.0), 5.5))) / Lf;   // u：从这一头 0 到那一头 1
      if (t > 0.0 && t < Tc && u > 0.0 && u < 1.0 && hash13(vec3(cc, k + 0.37)) < 0.7) {
        // 顺着管子粗细起伏（一段段蚀开、夹着细屑），每 0.25 毫米换一回：粗的几段亮、细的几乎看不见，读成断断续续、一闪一闪的银丝，不是一道匀的刻痕
        float gx = xa / 0.025 + 31.0 * hs, gi = floor(gx), gn = mix(hash13(vec3(cc, gi + 0.5)), hash13(vec3(cc, gi + 1.5)), smoothstep(0.0, 1.0, gx - gi));
        float rt = 0.6 * sP.y / sP.x * (0.3 + 1.0 * hs3) * max(pow(sin(3.1415927 * u), 0.6), 0.05) * mix(0.2 + 1.1 * gn * gn, 0.05 + 1.3 * smoothstep(0.35, 0.75, gn), brk);   // 两头收细；蛋面看得见的那些比刻面里的粗（十几到几十微米）
        // 深处的被身子散得软、淡：走进去每厘米抹开 0.012 厘米（比管子粗得多时，盖住的几成跟着降），离弧顶越远越糊
        float bw = 0.012 * t / rt, ph = sqrt(0.25 * px * px / (sP.x * sP.x * rt * rt) + bw * bw), hq = dot(q, nv) / rt;
#else
      float hs = hash13(c3 + 8.3), hs3 = hs * hs * hs, xa = dot(o + d * (t * sP.x), A), u = -1.0, rt = sP.y / sP.x;   // xa：顺着 A 在哪（厘米）
      if (st < 0.5) {   // 冰溜子：起点那个面随束定（各根错开不到 0.15 毫米），长 1.5–5 毫米再乘 0.25–1，越长越粗；u 从齐的那头 0 到尖 1
        u = (hb.y < 0.5 ? -1.0 : 1.0) * (xa - 0.5 * (hb.x - 0.5) - 0.015 * (hash13(c3 + 1.7) - 0.5)) / ((0.15 + 0.35 * hb.z) * (0.25 + 0.75 * hs));
        rt *= (0.35 + 1.8 * hs3) * pow(max(1.0 - u, 0.0), 0.6) * sqrt(min(u / 0.03, 1.0));   // 齐的那头也不是刀切的平口，收一点圆
      } else if (st < 1.5) {   // 短管成排：每 0.4–0.9 毫米一截，一截占三成半到七成半、落在随手哪段，七成半的截有；两头尖
        float x = xa / (0.05 + 0.06 * hb.z) + 9.0 * hash13(c3 + 4.4), k = floor(x), l = 0.45 + 0.4 * hash13(vec3(cc, k + 1.9));
        u = hash13(vec3(cc, k + 0.37)) < 0.75 ? (x - k - (1.0 - l) * hash13(vec3(cc, k + 2.7))) / l : -1.0;
        rt *= (0.3 + 0.8 * hs * hs) * pow(max(sin(3.1415927 * u), 0.0), 0.7);
      } else {   // 贯穿的细针：5–11 毫米长，中间一样细，两头才收尖
        u = (xa - 0.4 * (hb.x - 0.5) - 0.2 * (hash13(c3 + 1.7) - 0.5)) / (0.5 + 0.6 * hs) + 0.5;
        rt *= (0.3 + 0.3 * hs) * pow(max(sin(3.1415927 * u), 0.0), 0.3);
      }
      if (t > 0.0 && t < Tc && u > 0.0 && u < 1.0) {
        rt = max(rt, 0.01 * sP.y / sP.x);
        // 离焦：比 1 毫米深的，每再深 1 厘米抹开 0.3 毫米（比管子粗得多时，盖住的几成跟着降，淡下去）
        float bw = 0.03 * max(t * sP.x - 0.1, 0.0) / (rt * sP.x), ph = sqrt(0.25 * px * px / (sP.x * sP.x * rt * rt) + bw * bw), hq = dot(q, nv) / rt;   // 像素半宽、擦在管子哪（都按管子半径算）
#endif
        if (abs(hq) < 1.0 + ph) {
          float m = mix(1.0, 1.33, step(0.5, hash13(c3 + 6.1))) / nh, blk = 0.0;
          vec3 L4 = vec3(0.0);
          float cov = 0.0, cw = 0.0;
          for (int s = 0; s < 4; s++) {
            float sk = 0.5 * float(s) - 0.75, h = ph < 1.0 ? hq + ph * sk : sk, wk = ph < 1.0 ? 0.25 : 0.25 / ph;
            if (abs(h) >= 1.0) continue;
            float ci = sqrt(1.0 - h * h) * sv, si = sqrt(max(0.0, 1.0 - ci * ci)), R = 1.0;
            if (si < m) {
              float ct = sqrt(1.0 - si * si / (m * m)), rs = (ci - m * ct) / (ci + m * ct), rp = (m * ci - ct) / (m * ci + ct);
              R = 0.5 * (rs * rs + rp * rp);
            }
            vec3 N = h * side - sqrt(1.0 - h * h) * vh;
            L4 += wk * R * tubeSeen(o + d * (t * sP.x), reflect(d, N));
            blk += wk * (1.0 - (1.0 - R) * (1.0 - R));
            cov += wk; cw += wk * 0.7 * inversesqrt(max(1.0 - h * h, 0.1));   // cw：擦着管壁看的两边穿过的壁厚，漫散得多（整根平均约 1），中间透的那条暗一点，读得出空心
          }
#ifdef RAIN
          // 管壁是蚀出来的、毛糙：盖住的那几成里有 RAINW 把身子里四面来的光漫散回来（宿主给 inGlow），一缕缕是淡白的丝，不是黑线
          float rl = rainLit(o + d * (t * sP.x));   // 背光处漫散得少，挡掉的也跟着少（近乎透明），不成黑线
          // 雨为主的（tSd.z 过 0.5）漫散的再亮五成：亮处细管勾出淡的明暗边，跟丝光的银带一起读
          L4 = (1.0 - RAINW) * L4 + RAINW * cov * rl * (1.0 + 0.5 * smoothstep(0.5, 1.0, tSd.z)) * inGlow(o + d * (t * sP.x)); blk = (1.0 - RAINW) * blk + RAINW * cov * rl;
#else
          // 刻面里的也一样毛糙：漫散回来的是石头里四下乱跑的光（刻面石的 hazeL），加顺着管子两头来的（管子像一根光纤，把两头的亮引过来，取糊开的棚），
          //   读成银灰的一根，不是一道线；各根多少不一。只有刻面石走这一支（蛋面定义 RAIN），所以直接取 gems.js 的 env、hazeL
          float tw = TUBEW * (0.4 + 1.2 * hash13(c3 + 3.9));
          vec3 D = 1.5 * hazeL + 0.5 * min(textureLod(env, toWorld(A), 3.0).rgb + textureLod(env, toWorld(-A), 3.0).rgb, vec3(2.0));
          // 顺着管子看（跟 A 夹不到 25°）时一根只剩一个小圆截面，离焦一抹开满眼一片小圆点：这几度里淡下去
          float fo = smoothstep(0.2, 0.45, sv) * (0.3 + 0.7 * hash13(c3 + 2.2));   // 各根深浅也不一：有的只是淡淡一道
          L4 = fo * ((1.0 - tw) * L4 + tw * cw * D); blk = fo * ((1.0 - tw) * blk + tw * min(cw, cov));
#endif
          lit += pass * L4; pass *= 1.0 - blk;
          if (first < 0.0) first = t * sP.x;
          if (pass < 0.05) break;
        }
      }
    }
    if (min(tMax.x, tMax.y) > Tc) break;
    if (tMax.x <= tMax.y) { c.x += sd.x; tMax.x += inv.x; } else { c.y += sd.y; tMax.y += inv.y; }
  }
  return first;
}
`;

// 种子配管子（tSd）：整片挪开几格，几样各几成。不写种子是默认那颗，写了照种子随手配：一样为主（六到八成半），另两样分剩下的。
// kind：'tube' 锂辉石刻面（默认冰溜子为主，带一点成排的短管、贯穿的细针）；'beryl' 海蓝宝刻面（默认细针为主）；
//   'rain' 海蓝宝蛋面的雨：z 是雨占几成（drops 按种子配的 dM.w），w 是成束的样子（默认 0.5 一束束，种子在 0–1 里随手取）
export function tubeMix(seed, kind, rain = 1) {
  const h = k => { let t = Math.imul((seed | 0) ^ Math.imul(k, 0x9E3779B1), 0x85EBCA6B); t ^= t >>> 13; t = Math.imul(t, 0xC2B2AE35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  if (seed == null) return [0, 0, ...(kind === 'rain' ? [rain, 0.5] : kind === 'beryl' ? [0.1, 0.25] : [0.75, 0.9])];
  const off = [Math.floor(h(1) * 512), Math.floor(h(2) * 512)];
  if (kind === 'rain') return [...off, rain, h(3)];
  const main = Math.floor(h(3) * 3), w = [0, 0, 0], a = 0.6 + 0.25 * h(4), b = h(5);
  w[main] = a; w[(main + 1) % 3] = (1 - a) * b; w[(main + 2) % 3] = (1 - a) * (1 - b);
  return [...off, w[0], w[0] + w[1]];
}

// 愈合裂隙里的液滴（G&G 2018 春 GNI 的海蓝宝：多相包体 20–300 微米，沿愈合裂面聚成「指纹」网；两相包体顺 c 轴拉长、横截面六边形，里面一粒圆气泡）。
// 一片裂隙是一张弯的纱（DROP 片，drops 摆）。面里的液滴比像素小得多，读不出一粒粒（一粒粒看得清的一片小圆点叫人发怵），只按盖住几成算一层纱：
//   排顺着弯走，疏密拉成一缕缕；整片的边是不齐的，碎成几块，里头也有空的地方。
// 两相包体不在裂隙上，稀稀地散在身子里不同深处：顺着 c 轴拉长的细腔（截面六边形，侧着看两边直、两头略收），一粒气泡贴着一头。
// 光学：腔照扁椭球算，看进去这一点离腔心越远面越斜，过了临界角（液 1.33 / 宿主）就全反射，所以腔边是两道镜子、腔心透；
// 裂隙斜着看时整片的液滴都全反射，转到对着灯那一下整片亮成银，平时淡。气泡在液里再算一回（气 1 / 液 1.33）。
// 身子里那团柔光：雨把光往前散成一团（见 drops 里那段）。柔光、腔、纱、雨各有多少按种子配（dM，见 drops()）。
// 反出去的方向交给 tubeSeen；比像素小的按盖住几成算（面里取四个点）。深处的被身子散开，按走进去多深抹开、淡下去（跟雨一样）。
// 腔、泡里透过去的光：贴着边那圈面斜，光穿过去被折偏，看见的是别处（多半是暗处），亮底上描出一道暗边（亮场显微镜里泡的那圈黑边）。
//   按离腔心多远扣掉一份；不扣的话亮底那间里腔边反回来的、透过去的都跟背景一样亮，腔整个看不见
// ponytail: 折偏的那份不追它去了哪、直接算丢；第二面反的那份算丢了；弯面求交只迭代两回，贴着面看的那几度不准
export const DROP_GLSL = /* glsl */`
uniform vec4 dS[DROP];   // 每片裂隙：中心（厘米）、半径
uniform vec4 dN[DROP];   // 法线、一排排隔多远（厘米）
uniform vec4 dU[DROP];   // 面里一根轴（排大致顺着跟它垂直的那根走）、弯多少（面往法线那边鼓，排跟着弯）
uniform vec4 dQ;         // 小液滴的半径（厘米）、两相包体那张格一格多大（厘米）、最长那个腔的半长（厘米）、滑条在默认那格时 sP.z 的倒数
uniform vec4 dM;         // 种子配的：柔光、腔、纱、雨各几成（1 是为主的那样）
uniform vec4 dG;         // 那团柔光：中心（底面里，厘米）、多大（厘米）；w 是腔落在哪的种子
#define BUBL 6          // 两相包体分几层深浅
struct DHit { float w, rho, F, brho, m; vec2 u, bu; };   // m：腔里装的是什么（液 1.33）
float dvn(vec2 x, float s) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash13(vec3(i, s)), hash13(vec3(i + vec2(1.0, 0.0), s)), f.x), mix(hash13(vec3(i + vec2(0.0, 1.0), s)), hash13(vec3(i + vec2(1.0, 1.0), s)), f.x), f.y);
}
// 从宿主打到折射率比 m 的腔上：反几成、反到哪
float dFace(vec3 d, vec3 N, float m, out vec3 rr) {
  float ci = clamp(-dot(d, N), 0.0, 1.0), si2 = 1.0 - ci * ci;
  rr = reflect(d, N);
  if (si2 >= m * m) return 1.0;
  float ct = sqrt(1.0 - si2 / (m * m)), rs = (ci - m * ct) / (ci + m * ct), rp = (m * ci - ct) / (m * ci + ct);
  return 0.5 * (rs * rs + rp * rp);
}
// 腔反回来的光、挡掉几成，攒进 L4、blk（四个取样点各占四分之一）。腔照扁椭球算（F 越大越扁），面朝着眼睛那边是 ns；泡在液里再算一回，泡是圆的。
// ws：比像素小得多、形状各不一样的一片液滴，合起来把身子里四面来的光漫散回来几成（宿主给 inGlow）；光滑的大腔、泡是 0
void dShade(DHit h, vec3 U, vec3 V, vec3 ns, vec3 x, vec3 d, float nh, float ws, inout vec3 L4, inout float blk) {
  vec3 r1, r2, N = normalize(h.rho * (h.u.x * U + h.u.y * V) + h.F * sqrt(max(1.0 - h.rho * h.rho, 0.0)) * ns);
  float R1 = dFace(d, N, h.m / nh, r1), r4 = h.rho * h.rho * h.rho * h.rho, tr = (1.0 - R1) * (1.0 - R1) * (1.0 - 0.7 * r4);   // 贴边那圈折偏、丢掉
  vec3 Lk = R1 * tubeSeen(x, r1);
  if (h.brho < 1.0) {
    vec3 Nb = normalize(h.brho * (h.bu.x * U + h.bu.y * V) + sqrt(max(1.0 - h.brho * h.brho, 0.0)) * ns);
    float R2 = dFace(d, Nb, 1.0 / 1.33, r2);
    Lk += (1.0 - R1) * R2 * tubeSeen(x, r2);
    tr *= (1.0 - R2) * (1.0 - R2) * (1.0 - 0.8 * h.brho * h.brho);   // 汽泡折得更狠（1 / 1.33）：圈宽
  }
  L4 += 0.25 * h.w * (ws * inGlow(x) + (1.0 - ws) * Lk); blk += 0.25 * h.w * (ws + (1.0 - ws) * (1.0 - tr));
}
// 纱：一片扁的小液滴贴着裂隙面躺，比像素小得多，按盖住几成 w 算。每粒是扁的透镜，面跟裂隙面差着几十度不等：
//   像素里四个取样点各取一个朝向（往面里四个方向各歪开一些），反回来的取四个的平均。过临界角是慢慢亮起来的一段，不是一刀；
//   只取裂隙面一个朝向的话，弯的纱上正好过临界角的那一条盖住九成、反着暗处，亮团前面拉出一道暗缝。转到有的朝向正好把灯反进眼里，整片亮成银。
//   液滴往前散得多、往回散得少：漫散那份加一层淡白的雾（身子里四面来的光），挡掉的只是往回散的三成，亮团前面不压暗。
//   纱为主的（vz）：面上的扁腔多带气（多相包体），气对绿柱石正对着就反 5%，是液的七倍，转到对着灯那一下才闪得出银；雾也浓些，平时看得出是一片
void dVeil(float w, float s, vec3 U, vec3 V, vec3 ns, vec3 x, vec3 d, float nh, inout vec3 L4, inout float blk) {
  float ph = 1.5708 * s + 0.7854, vz = smoothstep(0.5, 1.0, dM.z), ws = mix(0.17, 0.6, vz);
  vec3 r, rg, N = normalize(ns + 0.15 * (cos(ph) * U + sin(ph) * V));
  float R = mix(dFace(d, N, 1.33 / nh, r), dFace(d, N, 1.0 / nh, rg), vz);
  vec3 Lv = R * tubeSeen(x, r) + ws * inGlow(x);
  float bv = R + 0.3 * ws;
  // 纱为主的：一缕缕里扁腔叠了好几层，每粒的边往上弯、对气过了临界角（约 40°）就全反射，光在层间来回反几回才出来，
  //   出来的是四面来的光混在一起、走的路短：发白，不带身子的蓝，也不靠对着灯。盖住的那几成大半换成纱自己的光，平时就是一片银白；
  //   往前散的还留着背后三成（挡满的话纱比亮团暗，盖在亮团边上压出一块暗团）。腔心平的那份照旧，转到对着灯那一下叠上去更亮
  if (vz > 0.0) {
    Lv = mix(Lv, R * tubeSeen(x, r) + 2.6 * inGlow(x), vz);
    bv = mix(bv, 0.7, vz);
  }
  L4 += 0.25 * w * Lv;
  blk += 0.25 * w * bv;
}
// 两相包体：q 是第 i 层（平躺的一层）上的一点（厘米）。稀：2×2 格一块里至多一个腔，落在块里随手一格、随手一层（一块只一个深浅），
//   块间隔两格以上，凑不成一片小圆点、也不挨着成对；有几成的块有，按滑条和种子配的腔那份（dM.y）。
// 大小多数小、少数大（半长 dQ.z 厘米封顶）；顺着 c 轴（cA）拉长 3–8 倍（天然的是一根根细管，圆泡多见于合成的）。
// 截面六边形，侧着看两边直、两头略收（端面是斜的）；边有点不齐。一粒圆气泡占腔宽一半多，贴着一头：腔比泡长三倍以上，泡落不到正中，读成温度计的液柱，不是框里一只眼
DHit dTwo(vec2 q, float i, vec2 cA, float k, float pxs) {
  DHit h;
  h.w = 0.0; h.brho = 2.0; h.m = 1.33;
  vec2 cB = vec2(-cA.y, cA.x), p = vec2(dot(q, cA), dot(q, cB)) / dQ.y, c = floor(p), b2 = floor(0.5 * c);
  vec3 hb = hash33(vec3(b2, 41.0 + dG.w));   // dG.w：种子定的一个数，换种子腔落在别处
  if (hb.x >= 0.45 * k * dM.y || floor(hb.y * float(BUBL)) != i || any(notEqual(c, 2.0 * b2 + floor(2.0 * fract(hb.z * vec2(3.0, 7.0)))))) return h;
  vec3 c3 = vec3(c, 41.0), hh = hash33(c3 + 2.3), hj = hash33(c3 + 7.7);
  float a = dQ.z * (0.25 + 0.75 * hh.x * hh.x);
  vec2 ab = vec2(a, a / (3.0 + 5.0 * hh.y)), abe = max(ab, vec2(0.6 * pxs));   // 比像素小的：按像素那么大画，盖住的几成按面积降
  vec2 qq = (p - c - 0.5) * dQ.y - (0.5 * dQ.y - ab) * (2.0 * hj.xy - 1.0);   // 格里随手落，不出格（顺 c 轴、横着两个分量）
  vec2 e = abs(qq) / abe;
  float rho = max(e.y + 0.4 * e.x * e.x * e.x * e.x, e.x) * (0.95 + 0.1 * dvn(qq / abe.y * 0.7 + 7.1 * c3.xy, 2.0));
  if (rho >= 1.0) return h;
  vec2 u = normalize(qq / (abe * abe) + 1e-9);
  h.w = ab.x / abe.x * ab.y / abe.y; h.rho = rho; h.F = 2.4; h.u = u.x * cA + u.y * cB;
  float rb = abe.y * (0.5 + 0.3 * hh.z), s = hj.z < 0.5 ? -1.0 : 1.0;
  vec2 bq = qq - vec2(s * (0.82 * abe.x - rb), 0.0);
  h.brho = length(bq) / rb;
  vec2 bu = normalize(bq + 1e-9);
  h.bu = bu.x * cA + bu.y * cB;
  return h;
}
// 裂隙面里 uv（厘米）这一点落在哪粒液滴里：w 盖住几成，rho 离滴心多远（边上是 1），u 往外那个方向，F 多扁
DHit dFin(vec2 uv, float i, float R, float sp, float bend, float k, float pxs) {
  DHit h;
  h.w = 0.0; h.brho = 2.0; h.m = 1.33;
  float pr = length(uv) / R * (0.75 + 0.5 * dvn(uv / R * 2.5 + 3.1 * i, i));   // 边不齐
  // 里头一块块空着；纱为主的（dM.z 过 0.5）空得少，连成斜着的一大片
  float vz = smoothstep(0.5, 1.0, dM.z), pat = (1.0 - smoothstep(0.5, 1.0, pr)) * smoothstep(0.3 - 0.25 * vz, 0.6 - 0.2 * vz, dvn(uv / (0.3 * R), i + 0.5));
  // 纱为主的：照真的愈合裂隙铺成羽毛、蕾丝那样——一缕缕顺着一个方向拉长、连着（横 12 顺 2.2，再叠一层细的），坐标先轻轻扭一扭，不成格子；
  //   扭多了一缕缕成了粗的弯带子，像虫。底下垫一层淡的（三成，往边上收），读成一整片斜着的纱，缕是里头密的地方。
  //   缕间留着也拉长的空当（不是一个个圆洞，圆洞排开是一片小孔），往边上门槛抬高，只剩零碎的几缕散开收掉。不用一圈圈的纹（那是靶子）
  if (vz > 0.0) {
    vec2 p = uv / R, qw = p + 0.15 * (vec2(dvn(3.0 * p, i + 1.1), dvn(3.0 * p, i + 2.2)) - 0.5);
    float f = (dvn(vec2(12.0 * qw.x, 2.2 * qw.y), i + 3.3) + 0.6 * dvn(vec2(28.0 * qw.x, 5.0 * qw.y), i + 3.7) + 0.35 * dvn(vec2(70.0 * qw.x, 14.0 * qw.y), i + 3.9)) / 1.95;
    // 门槛窄：缕的边是一刀刀碎的（最细那层噪声把边咬出缺口），不是糊开的一抹
    float e = smoothstep(0.2, 1.0, pr), gap = smoothstep(0.25, 0.5, dvn(vec2(11.0 * qw.x, 3.0 * qw.y), i + 4.4));
    pat = mix(pat, (1.0 - smoothstep(0.75, 1.15, pr)) * (0.25 * (1.0 - e) + 0.75 * smoothstep(0.4 + 0.18 * e, 0.47 + 0.18 * e, f) * mix(1.0, gap, 0.7)), vz);
  }
  if (pat <= 0.0) return h;
  // 一层纱：盖住几成取平均（一粒粒画，放大了就是一片小圆点）。排顺着弯走，疏密横着细、顺着长，拉成一缕缕丝绸似的纹。
  //   液滴扁扁贴着面，朝向就是面的法线——平时几乎不反光，转到全反射那一下整片一起亮成银
  float g = uv.x + bend * uv.y * uv.y / R + 2.0 * sp * (dvn(uv / (0.25 * R), i + 0.25) - 0.5);
  float st = dvn(vec2(g / (3.0 * sp), uv.y / (30.0 * sp)), i + 0.75);
  h.w = min(0.9, 6.0 * (1.0 + vz) * dM.z * k * pat * (0.3 + 1.4 * st) * dQ.x * dQ.x / (sp * sp)); h.rho = 0.0; h.F = 2.0; h.u = vec2(1.0, 0.0);
  return h;
}
float drops(vec3 o, vec3 d, float T, float px, float nh, inout vec3 lit, inout float pass) {
  float k = sP.z * dQ.w, first = -1.0, last = 0.0;
  if (k <= 0.0) return -1.0;
  // 身子里那团柔光：雨是一根根顺 c 轴的细管，照到的光散出去落在绕 c 轴的圆锥上（跟猫眼一个道理）。反过来，看过去的一点收的是
  //   绕 c 轴把视线整圈转开的那些方向来的光（往前的多些）：透过底看见的白卡，还有弧面里映着的条灯——条灯落在这圈上的那一处亮起来。
  //   雨成一大团、不是满身匀的（dG 那块，边上带点噪声），所以亮的是一团，不是一层雾；雨有点波、不全平行，亮处是糊开的一团，不是猫眼那道线；
  //   转石头、换角度，圆锥跟着转，那团亮也挪。散出去多少照路长算，散走的那份从直透的光里扣掉
  // ponytail: 沿视线只取两点、绕轴六个方向；要更柔就多取几个方向
  if (dM.x > 0.0) {
    vec3 A = sAx, G = vec3(0.0);
    float cs = 0.0;
    for (int s = 0; s < 2; s++) {
      vec3 x = o + d * (T * (0.25 + 0.5 * float(s))), dx = x - vec3(dG.xy, x.z);
      float cl = exp(-dot(dx, dx) / (dG.z * dG.z)) * (0.6 + 0.8 * dvn(x.xy / (0.3 * dG.z), 61.0));
      vec3 Ad = cross(A, d);
      for (int j = 0; j < 6; j++) {
        float ph = 0.5236 + 1.0472 * float(j);
        G += cl * (1.0 + 0.6 * cos(ph)) / 6.0 * tubeSeen(x, normalize(d * cos(ph) + Ad * sin(ph) + A * dot(A, d) * (1.0 - cos(ph))));
      }
      cs += cl;
    }
    float sg = min(0.5, 5.0 * dM.x * k * 0.5 * T);   // 每厘米散走几成 × 每个取样点代表的路长；封顶，拉满不糊成一片白
    lit += pass * sg * G; pass *= 1.0 - min(0.8, sg * cs);
    if (sg * cs > 0.01) first = 0.5 * T;
  }
  // 丝光：雨多半比像素细得多、密得多（十几微米粗、几十微米一根），一根根分不出来，合起来是一片丝绢样的光。跟柔光一个道理（管壁把光反到绕 c 轴的圆锥上），
  //   只是多少不是一大团，是顺着 c 轴拉长的一缕缕：横着几十微米一根、顺着一毫米上下一段（断断续续、两头淡），几十根聚成一束、束间空着。
  //   圆锥扫到灯的那一带亮，转石头那一带跟着挪，丝顺着流。沿视线取四层，每层是不同深处的另一批雨，叠起来是丝绢，不是一根根线；
  //   比像素细的那份按像素多宽抹成平均（不闪成碎点）。绕轴取四个定的方向（每个像素随手转开的话，静帧里撞到灯的那几个像素闪成一片碎亮点）
  // ponytail: 四层、绕轴四个方向；丝全平行，只有横着一点点波
  if (dM.w > 0.0) {
    vec3 A = sAx, Ad = cross(A, d), Bx = normalize(cross(A, vec3(0.0, 0.0, 1.0))), Ls = vec3(0.0);
    float sw = 0.0, fc = clamp(0.003 / max(px, 1e-5), 0.0, 1.0), hv = smoothstep(0.5, 1.0, dM.w);
    // 雨多、又是长丝那样的（tSd.w 往 0）：不改的话一样长、一样直、匀匀排开，成一挂帘子。一束束、断断续续的那几样本来就不齐，不动
    float hl = hv * (1.0 - smoothstep(0.0, 0.5, tSd.w));
    for (int s = 0; s < 4; s++) {
      vec3 x = o + d * (T * (0.125 + 0.25 * float(s)));
      // 雨多的（hv）深处的抹开：走进去每厘米抹开 0.012 厘米（跟一根根的雨管一样），比丝粗了丝的明暗就淡，近的清楚、远的发虚
      float bw = 0.012 * T * (0.125 + 0.25 * float(s)), fd = fc * mix(1.0, 0.003 * inversesqrt(0.003 * 0.003 + bw * bw), hv);
      // 每层按取样序号换一批雨，不按深度切：按 z 切的话，弧顶下同一深度连成一圈，层和层的交界成一道道顺着弧顶的弧线
      float lz = float(s), a = dot(x, A) + 0.37 * tSd.y, u = dot(x, Bx) + 0.011 * tSd.x + 0.003 * (dvn(vec2(a / 0.2, lz), 74.0) - 0.5);
      // 雨多的长丝（hl）：一片片各自斜开一两度（斜率顺着横向慢慢变，四层共用），相邻两片斜得不一样，丝就往一块并；全平行、一样直的是帘子
      u += hl * 0.07 * (dvn(vec2(u / 0.25, a / 1.5), 78.0) - 0.5) * dot(x, A);
      // 一束束：束里密、束间空。顺着 c 轴的格子按横着走的一条低频噪声错开，各束、各根的两头不对齐成一横排（对齐了是一块块方的）
      //   雨多的长丝（hl）：束再断成三毫米上下的几截（断处淡下去；直接把束的格子收短会整颗抬亮），叠一块块疏密（四层共用同一张，密处层层都密）：
      //   真石头里雨是一丛丛的，这里密那里疏，不是满身匀匀排开
      float bun = smoothstep(0.3, 0.75, dvn(vec2(u / 0.06, a / 0.8 + 2.0 * dvn(vec2(u / 0.09, lz), 75.0)), 73.0 + lz)) * mix(1.0, (0.15 + 1.7 * smoothstep(0.3, 0.7, dvn(vec2(u / 0.12, a / 0.35), 79.0))) * (0.15 + 0.85 * smoothstep(0.3, 0.6, dvn(vec2(u / 0.06, a / 0.3), 82.0 + lz))), hl);
      if (bun <= 0.0) continue;
      // 一段多长：成束的样子 tSd.w 往 1 是断断续续的短段（跟一根根的雨管同一个数），一段从一毫米收到四成
      //   雨多的长丝（hl）：短的多、长的少——段收到跟断断续续那样一样短（0.4 毫米上下），另取一套四毫米上下的长段，只在横向一小撮里换上（两成上下；散开的长丝那样 tSd.w 往 0 的留五成）
      float thS = dvn(vec2(u / 0.003, a / (0.1 - 0.06 * max(smoothstep(0.5, 1.0, tSd.w), hl)) + 6.0 * dvn(vec2(u / 0.0045, lz), 76.0)), 71.0 + lz);
      float thL = dvn(vec2(u / 0.003, a / 0.4 + 6.0 * dvn(vec2(u / 0.0045, lz), 76.0)), 81.0 + lz), lt = 0.72 - 0.25 * smoothstep(0.8, 1.0, 1.0 - smoothstep(0.0, 0.5, tSd.w));
      float th = mix(thS, thL, hl * smoothstep(lt - 0.04, lt + 0.04, dvn(vec2(u / 0.006, a / 0.6), 80.0 + lz))), gr = dvn(vec2(u / 0.012, a / 0.4 + 3.0 * dvn(vec2(u / 0.018, lz), 77.0)), 72.0 + lz);
      // 断断续续的那样，丝的次方往上提：亮的段少、段间空开；长丝的不提（提了成一根根匀匀的亮线，像划痕）
      float tp = 3.0 + 3.0 * smoothstep(0.5, 1.0, tSd.w), pk = 3.0 * (0.3 + gr) * pow(th, tp) * (tp + 1.0) / 4.0;
      // 次方提高以后，偶尔几段连着都亮、比别的亮好几倍，落在亮团里就是正中一道竖条：雨多的、断断续续那样的，一段最亮封在 1（别的段多半不到 1，照旧）
      pk = mix(pk, min(pk, 1.0), hv * smoothstep(0.5, 1.0, tSd.w));
      float rs = bun * mix(0.45, pk, fd) * max(rainLit(x), 0.3 * hv);   // 照到多少光就亮多少（见 rainLit）：亮团里那一带成银，背光的淡下去
      for (int j = 0; j < 4; j++) {
        float ph = 1.5708 * (float(j) + 0.5);
        Ls += rs * (1.0 + 0.6 * cos(ph)) / 4.0 * tubeSeen(x, normalize(d * cos(ph) + Ad * sin(ph) + A * dot(A, d) * (1.0 - cos(ph))));
      }
      sw += rs;
    }
    float sg = min(0.25, 8.0 * dM.w * k * 0.25 * T);   // 每层代表四分之一的路长
    // 雨多的（hv）亮团外也留三成的光、往眼里散的再亮两倍：满身一眼看得见细银丝，亮的那片成一条条银带
    lit += pass * sg * 2.5 * (1.0 + 2.0 * hv) * Ls;   // 绕 c 轴那圈锥面兜着底下那片亮和条灯，往眼里散的比挡掉的多：亮处成一带银，不是跟身子一样亮的一层
    pass *= 1.0 - min(0.8, sg * sw);
    if (first < 0.0 && sg * sw > 0.01) first = 0.5 * T;
  }
  for (int it = 0; it < DROP; it++) {   // 裂隙一片片按远近走。面往法线那边鼓：离片心 r 处高 cv·r²，求交先当平面、再按那儿多高挪两回
    float tb = T;
    int ib = -1;
    for (int i = 0; i < DROP; i++) {
      vec3 n = dN[i].xyz, U = dU[i].xyz, V = cross(n, U);
      float den = dot(d, n), cv = 0.25 * dU[i].w / dS[i].w, t = abs(den) > 0.05 ? dot(dS[i].xyz - o, n) / den : -1.0;
      for (int j = 0; j < 2; j++) { vec3 q = o + d * t - dS[i].xyz; vec2 w = vec2(dot(q, U), dot(q, V)); t = abs(den) > 0.05 ? dot(dS[i].xyz + n * cv * dot(w, w) - o, n) / den : -1.0; }
      if (t > last && t < tb) { tb = t; ib = i; }
    }
    if (ib < 0) break;
    last = tb;
    vec3 n = dN[ib].xyz, U = dU[ib].xyz, V = cross(n, U), x = o + d * tb, q = x - dS[ib].xyz;
    vec2 uv = vec2(dot(q, U), dot(q, V));
    n = normalize(n - 2.0 * 0.25 * dU[ib].w / dS[ib].w * (uv.x * U + uv.y * V));   // 弯面这一处的法线：液滴扁扁地贴着面躺，跟着面转
    U = normalize(U - dot(U, n) * n); V = cross(n, U);
    // 取样点只在一个像素里撒；深处的抹开只拿来定「比它小的按它那么大画、淡下去」（撒开取样点不是糊，是一个亮点分成四个）
    float den = dot(d, n), bl = 0.024 * tb, pxs = px / max(abs(den), 0.3), blk = 0.0, pb = sqrt(pxs * pxs + bl * bl);
    vec3 ns = den < 0.0 ? n : -n, L4 = vec3(0.0);   // 腔朝着眼睛的那面
    for (int s = 0; s < 4; s++) {
      DHit h = dFin(uv + 0.5 * pxs * vec2(float(s & 1) - 0.5, float(s >> 1) - 0.5), float(ib), dS[ib].w, dN[ib].w, dU[ib].w, k, pb);
      // 液膜扁、贴得密，盖住的多（封顶 0.9）：平时是一层淡白的雾，转到全反射映着灯那一下整片亮成银（见 dVeil）
      if (h.w > 0.0) dVeil(h.w, float(s), U, V, ns, x, d, nh, L4, blk);
    }
    if (blk > 0.0) {
      lit += pass * L4; pass *= 1.0 - blk;
      if (first < 0.0) first = tb;
      if (pass < 0.05) return first;
    }
  }
  // 两相包体：BUBL 层平躺的面（跟底面平行），从弧顶往下 0.1–0.7 个弧高，层高随种子错一点。顺着视线由近到远走
  vec2 cA = dot(sAx.xy, sAx.xy) > 1e-4 ? normalize(sAx.xy) : vec2(1.0, 0.0);
  if (abs(d.z) < 1e-3) return first;
  for (int i = 0; i < BUBL; i++) {
    float j = d.z < 0.0 ? float(BUBL - 1 - i) : float(i), z = R.z * (0.1 + 0.6 * (j + 0.3 + 0.4 * hash13(vec3(j, 5.1, 2.9))) / float(BUBL)), t = (z - o.z) / d.z;
    if (t <= 0.0 || t >= T) continue;
    vec3 x = o + d * t, ns = vec3(0.0, 0.0, d.z < 0.0 ? 1.0 : -1.0), L4 = vec3(0.0);
    float bl = 0.024 * t, pxs = px / max(abs(d.z), 0.3), blk = 0.0, pb = sqrt(pxs * pxs + bl * bl);
    for (int s = 0; s < 4; s++) {
      DHit h = dTwo(x.xy + 0.5 * pxs * vec2(float(s & 1) - 0.5, float(s >> 1) - 0.5), j, cA, k, pb);
      if (h.w > 0.0) dShade(h, vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 0.0), ns, x, d, nh, 0.0, L4, blk);
    }
    if (blk > 0.0) {
      lit += pass * L4; pass *= 1.0 - blk;
      if (first < 0.0 || t < first) first = t;
      if (pass < 0.05) break;
    }
  }
  return first;
}
`;

// 摆裂隙：q 是 gems.json 里的 silk.fluid（sheets 几片、r 小液滴半径、row 排距、big 两相包体那张格、cav 最长那个腔的半长，都是厘米），
// rx、ry、rz 是蛋面的半轴，next 是种子定的随机数。片心落在圆顶里偏中的地方，方位随手。
// 一片大、别的小，不凑成一对；面跟底面斜 45–70°：从顶上看过去落在全反射角（液 1.33 / 绿柱石，约 57°）两边，弯面上一部分闪、转一转换一处闪；
//   正对着看液滴几乎不反光，侧成一条线又是一道灰带
// 种子配的几样（M：柔光、腔、纱、雨，照真照片的几种海蓝宝）：一颗里一两样为主（1），别的带一点（0.15–0.4）；雨那份给 tube 读。
// 没给种子（seeded 假）的是默认那颗：透蓝里一团柔光为主，带一点雨、一两个腔、一层淡纱。G：那团柔光的中心、多大，落在圆顶偏中
export function drops(q, cab, rx, ry, rz, next, seeded) {
  const n = q.sheets, S = [], N = [], U = [];
  let M = [1, 0.3, 0.3, 0.5];
  if (seeded) {
    M = M.map(() => 0.15 + 0.25 * next());
    const a = Math.floor(4 * next()); M[a] = 1;
    if (next() < 0.4) M[(a + 1 + Math.floor(3 * next())) % 4] = 0.8;
  }
  const G = [(2 * next() - 1) * 0.35 * rx, (2 * next() - 1) * 0.35 * ry, (0.45 + 0.25 * next()) * rx, Math.floor(97 * next())];
  for (let i = 0; i < n; i++) {
    let c;
    do c = [(2 * next() - 1) * 0.7 * rx, (2 * next() - 1) * 0.7 * ry, (0.15 + 0.5 * next()) * rz];
    while ((c[0] / rx) ** 2 + (c[1] / ry) ** 2 + (c[2] / rz) ** 2 > 0.6);
    const th = (45 + 25 * next()) * Math.PI / 180, a = 2 * Math.PI * next(), s = Math.sin(th), nn = [s * Math.cos(a), s * Math.sin(a), Math.cos(th)];
    const h = Math.abs(nn[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = norm(cross(nn, h)), v = cross(nn, u), b = 2 * Math.PI * next();
    S.push([...c, (i ? 0.25 + 0.1 * next() : 0.45 + 0.15 * next()) * rx]);
    N.push([...nn, q.row * (0.8 + 0.5 * next())]);
    U.push([0, 1, 2].map(k => u[k] * Math.cos(b) + v[k] * Math.sin(b)).concat((2 * next() - 1) * 1.5));
  }
  // 纱为主的：那片大的顺着它的短轴（法线在底面里的那个方向）从正中推开，长边不穿过亮团（穿过去正面是正中一道竖条），
  //   落在亮团旁边暗一些的地方，全反射那几度映着旁边的亮团，才闪得出银。推多了出圆顶就一档档往回收；不取随机数，别的种子不变
  if (M[2] > 0.5) {
    // 先放平一半（跟底面斜 22–35°）：正面看没过气的临界角（约 39°），不全反射着别处、不压暗；石头转二十来度，面正好把灯反进眼里
    // 方位挪到最近的那条斜线上（±45°，留 ±9° 的随手）：正面看这片落成一条斜带，不横在亮团上头成眼皮、不竖在正中成竖条
    const n0 = N[0], u0 = U[0], th = 0.5 * Math.acos(n0[2]), q4 = Math.atan2(n0[1], n0[0]) / (Math.PI / 2), az = (Math.floor(q4) + 0.5 + 0.1 * (q4 - Math.floor(q4) - 0.5)) * Math.PI / 2;
    n0[0] = Math.sin(th) * Math.cos(az); n0[1] = Math.sin(th) * Math.sin(az); n0[2] = Math.cos(th);
    // 一缕缕（dFin 里顺着面里的第二根轴 V 拉长）顺着这条斜带的长边走：V 取面里水平的那根，U = V × n
    const vv = norm(cross(n0, [0, 0, 1])), uu = cross(vv, n0);
    u0[0] = uu[0]; u0[1] = uu[1]; u0[2] = uu[2];
    const s = S[0], h =Math.hypot(N[0][0], N[0][1]), e = [N[0][0] / h, N[0][1] / h], k = Math.sign(s[0] * e[0] + s[1] * e[1]) || 1;
    for (let f = 0.45; f > 0; f -= 0.05) {
      const x = s[0] + k * f * rx * e[0], y = s[1] + k * f * rx * e[1];
      if ((x / rx) ** 2 + (y / ry) ** 2 + (s[2] / rz) ** 2 <= 0.6) { s[0] = x; s[1] = y; break; }
    }
    // 愈合裂隙多半是平的：弯得少，转到对着灯那一下整片一起闪；弯得多一次只有一条细带对得上，读成一道弧
    U[0][3] *= 0.2;
  }
  return { S, N, U, M, G, Q: [q.r, q.big, q.cav, 1 / cab] };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(x => x / l); };
