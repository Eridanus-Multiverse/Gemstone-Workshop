// 摄影棚：黑丝绒；仰角 15° 往上罩一层暗白的柔光棚，再加几块柔光（白刻面、珍珠的柔亮都靠它），上半球再撒三圈珠宝店那种小射灯打火彩（灯越小越亮，拆出来的色越分得开）。
// 拍成环境图给石头、珍珠和金面去折、去反。z 朝上，厘米，和 Blender 那边一样。
import * as THREE from 'three';
import { LightProbeGenerator } from 'three/addons/lights/LightProbeGenerator.js';

const PANELS = [   // 宽, 高, 位置, 亮度
  [16, 16, [0, -6, 40], 6.0],     // 顶上
  [18, 18, [-20, -16, 20], 3.0],  // 左前主光
  [14, 22, [22, -8, 14], 1.4],    // 右边补光
  [26, 8, [0, -30, 12], 1.0],     // 正前一条
  [34, 5, [0, 28, 8], 2.0],       // 后面一条，压暗了
];
const SPARKS = [];  // 位置, 亮度：三圈十二盏，仰角 28°/48°/68°，中间那圈错开半格
for (const [elev, n, dist, s] of [[28, 6, 32, 130], [48, 4, 30, 110], [68, 2, 28, 90]])
  for (let k = 0; k < n; k++) {
    const a = (k + 0.5 * (elev === 48)) / n * 2 * Math.PI, e = elev * Math.PI / 180;
    SPARKS.push([[dist * Math.cos(a) * Math.cos(e), dist * Math.sin(a) * Math.cos(e), dist * Math.sin(e)], s]);
  }
// BOOK：宝石册台子上那间（相机从前面仰角 68° 往下看，石头平放在黑绒上）。还是这几块柔光、这三圈射灯，改三样（花册照旧用默认那间；暗场、无色那两间只跟着转射灯）：
//   cap：棚顶那层匀光（布）。量过金黄立方氧化锆：亮的刻面映的是柔光（拿掉柔光暗七成七），暗的那些映的是棚顶；棚顶 0.22 映出来是中亮的灰，
//   暗的黄就是橄榄，无色的石头发灰。真白棚里布亮到快白，黄石头是亮的金丝雀黄。提到 0.8：色相不动，饱和最多掉 .02（Neutral 到高光才往白里收）；1.2 起发平、成粉彩。
//   turn：三圈射灯整体绕竖轴转几度。原来每圈的方位都对称于相机所在的竖直面（0°/60°/120°…、45°/135°…、0°/180°），对称的切工正放时下沿左右各映一粒，成一对亮点
//   front：相机四周那片布暗下去（剩几成，离相机方向几度到几度恢复）。真的柔光棚，相机从棚前面的开口伸进来，灯打在顶上和两侧，前面这片布照到的少。
//   棚顶匀亮了以后，亭部画了星的梅花台面朝人，花心经亭部照回去的方向就在相机附近，几块星臂面角度只差一两度，映到的是一样亮的布，花心成一团淡白、星线糊了；
//   前面压暗，星臂一明一暗又分得出（花心明暗起伏 / 均值 .24 → .34，旧的 28° 人头遮挡是 .80，整块暗成一只海星）。再暗再宽星更清楚，可皇家蓝的饱和就掉出 .03
export const BOOK = { cap: 0.8, turn: 17, front: [0.25, 15, 40] };
export const WORLD = [0, 0, 0], VELVET = [0.004, 0.004, 0.005];
// 边缘晕开的柔光：中间亮，往外慢慢没（硬边的灯在弧面上映成白方块，一看就是电脑做的）
let edge = null;
function softEdge() {
  if (edge) return edge;
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = 128;
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  edge = new THREE.CanvasTexture(cv);
  edge.colorSpace = THREE.NoColorSpace;
  return edge;
}
// 侧光那间的灯面：方的，四边各留四成多慢慢晕开（窗形的柔光：高光读得出是一扇窗，不是一个圆亮点）。返回贴图和平均亮几成
//   f：从中线往外几成处开始晕（柔光布前面再挂一层柔光布、边上加羽化，f 小，亮只在正中，往四边一路淡下去）
const win = {};
function softWindow(f = 0.55) {
  if (win[f]) return win[f];
  const N = 128, d = new Uint8Array(N * N * 4), S = THREE.MathUtils.smoothstep;
  let m = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (1 - S(Math.abs(2 * x / (N - 1) - 1), f, 1)) * (1 - S(Math.abs(2 * y / (N - 1) - 1), f, 1));
    d.fill(255, 4 * (y * N + x), 4 * (y * N + x) + 3); d[4 * (y * N + x) + 3] = Math.round(255 * a); m += a;
  }
  const tex = new THREE.DataTexture(d, N, N); tex.needsUpdate = true;
  return win[f] = { tex, fill: m / (N * N) };
}
// 暗场里五块柔光的亮度倍数（顺序同 PANELS）：顶上那块压暗，它从台面直灌进去，辰砂台面中间就是一团橙粉的光；
// 别的四块调亮六倍：黑石头只反百分之七，原来的亮度映出来是灰块，不是白光。
const DARK = [0.3, 4.5, 1.5, 2, 0];   // 暗场里五块柔光各乘多少：只留左前那块很亮（一块白反光），别的压成深浅不同的灰，后面那条关掉；全都一样亮的话反光左右对称，小小一颗看着像张脸
const LOBE = [[-0.9, 0.2, 0.38], 1.8, 4];   // 暗场再罩一层偏在左边的光：朝向、最亮处多亮、往外黑下去多快
const LEAK = 3;   // 紫外灯管漏的紫光多亮：惰性的石头在黑里只剩刻面上几点紫

// tent：拍蛋面的那间。11/25 蛋面看着廉价，照几张实拍重调；照的是黑底上那罐马岛糖塔：身子透黑，光很艳，亮点只是几个小白点。
//   之前两版都不对：一盏小灯的黑屋子把石头照成黑玻璃、那团光又小又淡；整个上半球都亮的柔光棚，透明的弧面把棚反成一层灰，蓝光叠上去成了薰衣草紫。
//   第三版大柔光挂在后上方，弧面顶上又映出一大团白，把蓝光挤到边上。实拍里亮点都是几个小白点：灯不大，
//   那一大片蓝是石头里的片子有点起伏，把一盏小灯的光散开成的一大块。
//   这间：黑底，石头后上方（仰角 76°）一盏不大但很亮的灯：游彩、晕彩、星光、猫眼都靠它反进眼睛，弧面上只映一个小亮点；
//   前面一块很暗、边缘晕开的补光让身子的颜色透出来。只一盏主灯，星光就只一颗。
//   再照那张实拍里每颗石头上那圈小白点：镜头四周套一圈环形灯（拍珠宝常用），正面把乳的、带颜色的身子照亮，弧面上映一圈小亮点；
//   它只当补光，不进灯单（不然一圈灯就是一圈星）。elev 是相机仰角，环形灯套在相机方向上。
//   tent: 'ring' 带环形灯（糖塔）；tent: 'star' 不带（星光、猫眼：拍星光只用一盏灯，身子一亮星线就淡，环形灯还会在星线里映出乱弧）。
//   tent: 'fill' 只留前面那块暗补光、不套环形灯：宝石册小图里的糖塔用。小图那台相机仰角跟台子不同，一圈小灯在三十来像素的弧面上缩成一个点，跟主灯那个点竖着成一对。
//   tent: 'pol' 交叉偏振（拍珠宝、拍皮肤的老办法：灯前一片偏振片，镜头前一片转成正交）：光滑的圆顶用（见 rooms）。弧面上的镜面反光保持偏振，被滤掉，
//   所以反光（环境图、灯单）取不套环形灯的 fill；光进到身子里散过几回偏振就乱了，照样出来，所以身子的光（sh）取 ring：乳的、带颜色的身子照旧被环形灯托亮，弧面正中没有那圈小点。
//   片反回来的游彩、晕彩（lam）也取 ring：它在身子里走过一段，长石的双折射和雾把偏振打乱（偏光镜下双折射的石头正交也透光，是一个道理）。弧面里面全反射映出来的灯还是一面镜子，照 fill。
//   tent: 'bright' 亮棚，拍不透明、乳的身子（绿松石、玉、玉髓、煤精；gems.json 里写 room: "bright"）。暗棚里这种身子又暗又灰：
//   身子的颜色全靠照进去的光散回来，月光石那间底光才 0.05。照拍不透明石头的老办法：后上偏左斜挂一扇长条的灯窗当主光
//   （弧面上只映这一扇，边利落，没有第二个亮点，见 BRIGHT.win），整个棚顶再铺一层匀的暗白（BRIGHT），把身子照匀、照饱；
//   棚顶在弧面的边上斜着反一圈淡淡的光，看得出是抛过光的弧面。主光不能太大：身子的亮度跟灯的总光量走，亮点跟灯每处多亮走，
//   灯越大亮点越淡，蓝绿的石头上就看不出那块高光了。
// metal：照金那间（花上的金件用）。同样的柔光和小射灯，棚顶压到几乎全黑，镜面方向再挂一大块柔光：抛光的金要亮处很亮、暗处很暗才是金色。
// dark：暗场，拍黑的、反光强的刻面石（gems.json 里种上写 room: "dark"）。默认那间棚顶的暗白，透明亮石头的台面只反百分之几看不出，
//   黑石头、金属光泽的石头全身反的却都是它，蒙成一层灰。这间照摄影上拿黑卡挡反光的办法：棚顶压到几乎全黑，
//   柔光还在原处、换得更亮（顶上那块反倒压暗，见 DARK），亮的只剩少数对着灯的刻面；小射灯照旧，透进薄处打出颜色。
//   不挂 metal 那块镜面方向的大柔光。
// uv：紫外灯那间。屋里全黑，只剩灯管漏出来的一点可见紫光：长波灯是黑光管套伍德玻璃，短波灯是汞灯套滤片，都漏一点 405 纳米的紫，
//   短波的那点还偏蓝些。灯管手持在石头前上方。荧光是石头自己发的（gems.js 的 glow），不在这张图里。
//   透明的光滑圆顶在这间也按 glass 那间加深（deep，cabochon.js 只给透明的用）：开关紫外灯，同一颗的颜色不该一下变淡。
const BRIGHT = { cap: 0.2, key: [-12, 22, 34], win: [80, 50, 35, 0.15], b: 30.6 };   // 亮棚：棚顶多亮；主光的位置、灯窗（长、宽厘米、绕自己中线转几度、从几成处开始晕）、多亮
// BRIGHT.win：原来是一块 30 厘米、从正中一路晕到边的圆柔光，总光量折成四成五的面积。弧面上映出来是一粒白芯拖着一大圈慢慢淡下去的光晕，
//   蜡状、油脂光泽再糊开几度，圆顶上半罩一层乳白，红翡、菠菜绿、绿松石顶上一大团白；暗身子上一粒圆白点，像眼神光。
//   黑底上实拍的蛋面，高光是一扇边利落的灯窗，别处映的是暗处。换成一扇长条的窗，边只在最外一成半晕开，斜挂；面积按贴图平均折算，总光量、正中每处多亮都跟原来一样，
//   身子照到的光不变（WHITE 不用重新量），只是弧面上那圈光晕没了
//   那扇 34×16.5、亮 100 的窗：抛光弧面正对着反百分之四到七，反出来还有 4–7，过了白，玻璃光泽的石头（锂辉石、玉髓）上是一块边很硬的死白平行四边形。
//   拍宝石用大而暗的柔光箱：反光多亮看的是灯面每处多亮，身子多亮看的是总光量。窗放大到 80×50、从中线往外一成半就开始晕（灯面中间亮、往四边一路淡），
//   亮按总光量折回（贴图平均 × 面积 × 亮不变），每处只剩三成：反光成一大片软的亮，芯近白，边上透出身子的颜色；身子量过跟原来差不到一个色阶
// tent: 'clear' 亮棚里透光的那半边，拍雾轻、看得进去的半透明蛋面（冰种、玉髓；gems.json 里写 room: "clear"）。主光同一个位置、同一扇窗，
//   亮（b）按原来那块 21 厘米硬边圆灯（亮 85）的总光量折算：透光的身子是主光经弧面这只透镜收拢照亮的，靠总量。
//   原来那块硬边小圆灯在圆顶上映成一粒边利落的白椭圆，暗绿的帝王绿上像眼神光；高光亮过 6 就过了泛光的门槛，每颗石头顶上泛出一团雾（试过）
//   棚顶那层匀光压暗（cap），下沿不再一刀切在 15°，往下慢慢淡到没（fade，仰角几度到几度）：透光的身子中间发暗，弧面映的棚顶是盖在上面的一层灰，
//   颜色发灰、发褐；那道下沿还映成一圈椭圆，像碗里套了个碗。身子主要靠主光照，棚顶暗一些不碍事（拍透光的石头四周挂黑旗，也是这个道理）
// GLASS.top：相机在正上方（裸石页，仰角 90°）时的加深。正着往下看，视线穿圆顶最短、正对着灯箱最亮那块，同一个 deep 脸面比台子上（68°）淡一截。
// tent: 'side' 侧光：身子暗、靠晕彩的蛋面（拉长石、光谱石；gems.json 里写 room: "side"）。pol 那间弧面反的是一整片匀的暗棚顶，边上斜着反得多，映成整整一圈亮边，
//   身子又暗，正后上方那盏小灯的高光正落在圆顶中间，一圈亮边套暗心、中间一个白点，像一只眼睛。拍拉长石照的是一盏偏在一侧的大柔光：
//   棚顶压到几乎全黑（cap），左后上方挂一大块边缘晕开的柔光（key、size、b）：高光是偏在一边的一块柔的窗形光，弧面边上的反光只在这一侧；
//   拉长石的片朝一个方向才闪，片把这一大块灯反进眼睛，晕彩就在靠灯那一侧一大块地亮起来
const SIDE = { cap: 0.01, key: [-26, 18, 26], size: 40, b: 8, gain: 1.6 };
const CLEAR = { b: 19.4, cap: 0.08, fade: [5, 70] }, GLASS = { cap: 0.25, deep: 2.5, top: 3.2, key: [-16.4, 11.5, 34.6], strip: [56, 11, -35, 0.5], gain: 2.4, lobe: [2, 0.08, 35, 6, 30, 55] };   // tent: 'glass' 拍透明的光滑圆顶：棚顶压暗（cap），地平线以下是暗台面加一块偏在主窗那一侧的灯箱（lobe，见 glassFloor）。整间一样亮时弧面处处映着亮棚顶，颜色蒙一层灰白。
//   不挂前面那块补光：平底透下去看见的是对面方位地平线下那一圈，弧面映的是对面方位地平线上那一圈，补光挂在前面地平线上 20°，弧面那一侧映成一大弯白月牙。deep：光在圆顶里只穿一回，同一块料切蛋面比切刻面淡，颜色名说的是脸面上的颜色，料就得比刻面深（cabochon.js 按圆顶多高再换算，矮的多乘一些）
// GLASS.key、strip：这间的主灯是左后上方（跟侧光那间同一个方向）一条软条灯（strip：长、宽厘米、绕自己中线转几度、羽化），离石头 40 厘米；
//   总光量照原来那盏小灯，仰角低了照到顶上的少，按仰角折算回来（原来那盏 sin 是 0.97），头顶照下来的总量不变，身子的颜色不跟着动。
//   原来是正后上方 76° 一盏小圆灯：高光落在圆顶正中一个白点，透明的蓝圆顶成了一只眼珠；挪到一侧还是小圆灯的话，
//   透过石头又看见它一回，跟高光斜着成一对亮点。方窗的高光是一块小方光，暗的圆顶上还是像眼神光；拍抛光弧面的常规是长条柔光，
//   圆顶上映成一道顺着弯的短光带，读得出是抛光面。试过台面平铺白卡（看不出差）、从底下透光的灯台（磨砂底只让身子更亮更匀、像糖豆；抛光底一大块亮盖加下沿一弯月牙，像眼睛），都不收
// box：柔光箱（裸石页，相机在正上方往下看，画面的上是 +y）。拍宝石的老办法：石头坐在一个白布罩子里，灯在罩子外头打，罩子里四下都是柔柔的亮，
//   相机从罩顶一个孔往下看，只有镜头那一小片是暗的；罩子的底也是白的。四周、底下都亮，台面朝人时大半刻面映到的是亮布、亮底，跟在亮屋子里拿镊子夹着拍的一样（暗屋子里拍，
//   普通的石头台面黑成一个洞，像瞳孔；带亭部图案的星整片黑成一只海星）。这里只是环境图：页面上看得见的底是裸石页自己铺的深色，存图透明，等于在白棚里拍完抠出来。
//   布上的亮不匀：左上那边外面是主灯（key：方向，布上匀开那片多亮、往外暗得多快，隔着布透出来的亮斑多亮、多快暗下去），右边一盏弱的（fill，只有匀开的一片）；
//   两盏灯不成镜像，成对的亮块在一颗小石头上会读成一双眼睛。主灯是一盏卤素灯，离布约 30 厘米：布上透出一块亮斑，半宽（亮一半处）约 10°，中心比匀开那片最亮处亮七十来倍，
//   哪几块刻面映着它就闪白；灯是 3200K 的卤素灯，相机对着主灯平衡白（warm 取中性）：宝石是在日光当量的灯下比色的，
//   按日光平衡的话整间发暖，无色钻石读成香槟色。布缝里的小射灯（sparks）跟主灯同是卤素灯，平衡过来也是白的。
//   底（floor）是白纸：亮斑那束光窄，落在底上只是石头后面一小块，石头底下这片只吃到布上匀开的光，白纸反 0.85，约 0.8（亮斑也照满的话到 6，石头外圈映出一圈磨砂白边）。
//   白底把光反上去，布里头的底光（wall）跟着抬到三成五；墙脚离灯远，可正对着白底，剩五成（foot：地平那圈是仰角 50° 以上的几成）。镜头孔（lens：半角、边上晕开几度、孔里剩几成亮）：
//   100 毫米微距 1:1，镜头前端离石头约 15 厘米，镜筒连遮光罩约 6.5 厘米宽，半角 12°；孔里是镜头的黑玻璃，边上一圈镜筒还映着一点布的亮，取一成。再几颗小灯从布的缝里打火彩（sparks：方位角、仰角），也不成镜像。
//   射灯映不出来不是环境图糊了（512 见方一面一格 0.18°，一盏 0.95° 宽，刻面取最锐那级），是摆的地方石头不看：相机近乎平行光，石头上一块光路碎片只看得见棚里零点几度的一小窗，
//   正放的圆钻（朝主灯歪 7°）映得最多的是离正上方 10°–30° 那两圈，三盏射灯在离正上方 32°–66°，那几圈石头看得最少；挪到镜头边、放大、加亮也只多一两百个像素。
//   火彩来自亮暗交界被色散劈开（红蓝两路出石头时差零点几到一度多）。黑白交界在一片暗里最显：离正上方那片黑（镜头孔加开孔卡）正是钻石火彩的底子，整圈拆开火彩反倒少四成
// 白棚太匀，刻面全映到差不多亮的布，一片中亮的灰蓝；拍珠宝在棚里摆几张黑卡（cards：方位角、仰角、半宽、半高，度；黑卡面剩几成亮），刻面映到卡的就黑，有黑有白。
//   大小、高低各不同，不成镜像，都避开主灯：右前方立在底上一张 15×10 厘米（离石头 25 厘米），右上夹一张 10 厘米见方（30 厘米）；镜头外套一张开了孔的黑卡，13 厘米宽、离石头 15 厘米，
//   盖住孔外 12°–24° 那圈：石头朝主灯歪着放时（stone.html 的 REST），台面映的是孔边那圈布，台面上蒙一层灰白的反光，黑卡把它压掉（这张排在 cards 最后）
const BOX = { wall: 0.35, foot: 0.5, key: [[-0.55, 0.5, 0.67], 4, 4, 300, 45], fill: [[0.75, -0.2, 0.6], 1, 4], lens: [12, 3, 0.1], warm: [1, 1, 1], floor: 0.8, sparks: [[205, 32], [330, 58], [70, 24]], spark: 140,
  cards: [[300, 14, 17, 11, 0.04], [35, 42, 9.5, 9.5, 0.04], [0, 72, 999, 6, 0.04]] };
// SOFT：裸石页白石头真进的那间，BOX 加三样（暗屋、阶梯切几间照旧接着 BOX，射灯、镜头孔也接它的）。拍钻石的老办法：柔光棚给干净的白，再拿黑卡、黑旗做出亮暗交界，火彩才出得来。
//   布按像素算（见 cloth）：原来按 128×64 段的顶点插值，黑卡、孔边的交界糊开约 3°，比红蓝两路的间隔还宽，交界上劈不出颜色。只换这一样，正放圆钻的彩色像素 .038 → .050。
//   三条黑旗（植绒黑纸，反百分之二），离石头约 30 厘米，都在主灯以外、离正上方 28°–52°，宽窄、横竖各不同，不成镜像：左下方一条竖的 2×12 厘米（方位 250°、离正上方 40°），
//   左边一条横的 10×1.5 厘米（方位 175°、离正上方 28°），上方一条竖的 1.5×10 厘米（方位 95°、离正上方 52°）。
//   镜头外那张开孔黑卡上割八道弧形的槽（约一厘米宽、一两厘米到四厘米长，卡离石头 15 厘米），离正上方 14°–20°，长短、方位不一，透出后面的布（槽里的亮就是那块布本身，k 乘回 1）。
//   这圈钻石看得最多（全白时占钻石亮的一半，红宝石两成多、紫水晶一成半），黑底上一道道亮槽既是交界最多的地方，也把钻石中心那圈灰的辐条打散、提白；彩色石头看这圈少，颜色几乎不动。
//   台面朝主灯歪着时外表面反的是方位 138°、离正上方 14° 那一点，那一段（127°–173°）不开槽，台面照旧不蒙白。
//   量过不用的：整间提亮、主灯匀开那片加亮、底压暗都能让钻石白，但彩色石头的饱和跟着跑 .01–.08（亮了色调映射压饱和，底暗了浅色石头漏下去看见的白少了）；
//   开孔卡整圈拆开钻石更白，火彩掉四成；槽再多再宽只加白不加火彩
// 制卡和裸石共用一间棚。收窄主光，压低白布和地面的漫射亮度，留下主灯的亮芯和黑卡的亮暗交界。
const SOFT = { ...BOX, wall: 0.32, foot: 0.6, floor: 0.23,
  key: [BOX.key[0], 2.4, 4, 45, 160], fill: [BOX.fill[0], 0.75, 5],
  cards: [...BOX.cards.slice(0, -1), [250, 50, 4, 15, 0.02], [175, 62, 12, 3, 0.02], [95, 38, 2.5, 12, 0.02],
  ...[[100, 73, 8], [250, 70, 6], [10, 75, 5], [300, 74, 6], [190, 71, 5], [50, 76, 4], [345, 72, 4], [215, 75, 3]].map(([az, el, hw]) => [az, el, hw, 2, 25]), BOX.cards.at(-1)] };
// DIM：照模型建的带色刻面石（坦桑石这类）在裸石页进的暗屋（哪颗进，见 stone.html）。柔光箱四面亮，折射率高的石头每一面都映着一层浅浅的布，整颗发雾、明暗一样匀，体色显不出深浅。
//   这间布和墙脚压到快黑（wall、foot；主灯匀开那片剩一成、补光剩两成），映到布的刻面就深到快黑；主灯的亮芯加到三倍、灯换成白光，映着它的几块闪白，亮线压在深底子上才跳出来。
//   底压暗（0.15，像镊子夹着悬在屋里，底下没有亮纸；0.1 外圈瓣深过照片，再亮外圈就蒙灰，暖米色的底只给外圈添一层土褐，照片里粉、橙的闪不是它映上来的）：靠腰那圈冠部面陡过 45°，从上往下看正好斜着把离正下方 50°–80° 的底整片反上来（斜着反得多），
//   底一亮外圈瓣就蒙一层银白；花心隔着亭部看见的底也在离正下方 40°–70°，跟外圈反的那片叠着，没法只留正下方一块亮的。
//   开孔卡那圈换成两圈环形灯，中间（离镜头中线 16°–21°）空着：台面能歪 9°，把离中线 18° 上下 2.5° 那圈整片反回来，那圈亮着拖到上限台面就发白。
//   里圈 11°–16°（35 倍）：石头放着时花心隔着台面看见的几乎全是这圈，花心靠它亮；拖动经过 6°–8° 时台面闪一下。外圈 21°–26°（60 倍）：台面朝人时花心外那几圈靠它亮。
//   布按像素算（见 cloth）：原来按顶点插值，两圈灯的边糊开一两度，外圈瓣多吃到糊出去的那点光；按像素以后两圈各往外（背着中间那道空档）放宽半度，
//   明暗跟原来一样（放着明度均值 116 → 117、台面朝人 105 → 104），交界利了。只把外圈调亮找不回来：每亮一成只回来 0.4
//   镜头边上 8°–10° 那圈花心哪个姿势都看不见，挂小灯只照亮几块碎面。
//   里圈靠主灯那边挂一块小黑旗（方位 138°、仰角 76°）：石头朝主灯歪着放时（REST），台面外面反着的正是这一小块，亮着台面就蒙白。
export const DIM = { wall: 0.05, foot: 0.3, floor: 0.15, warm: [1, 1, 1], key: [BOX.key[0], 0.4, 4, 145, 90], fill: [BOX.fill[0], 0.2, 4],
  cards: [...BOX.cards.slice(0, -1), [138, 76, 6, 5, 0.04], [0, 76.5, 999, 2.5, 35], [0, 66.5, 999, 2.5, 60]], gain: 2 };
// 阶梯切（祖母绿切、阿斯切、长阶梯；几何见 gems.js 的 stepPts）：亭部 50°/45°/42° 四边一样，正上方看从台面进去的光全部两次全反射回到台面，
//   对面两级像屋脊棱镜：两级 45° 的那一圈原路回到相机，台面正中那块照的是离正上方约 19° 那一圈，冠部台阶照的是离正上方 63°–100°（地平线上下和底）。
//   从冠部斜面进来的光有两成从亭部出去，斜着看近相机那侧的亭部总会漏（要不漏得 58° 以上，台面就照不回来了），看见的是底。
//   它本身没有颜色上的花样，全看棚：照得太亮 AgX 把绿压成浅薄荷，相机附近整片暗台面就是一块暗团。照拍阶梯切的老办法：柔光的底子，
//   四周拿黑旗挡，侧面不对称地挂黑卡，台阶一级照亮、一级照暗，亮的是浓的体色、暗的是深的体色（镜厅）。
// STEP：裸石页（相机正上方，石头朝主灯歪 7°）。布 0.12、主灯匀开那片 0.6、补光 0.3：离正上方十几度靠主灯那边亮、背着主灯那边暗，台阶自己就一级明一级暗，而且不对称；
//   主灯亮芯照旧（台阶边上的白闪），换白光（暖光在绿上映成粉灰）。镜头孔缩到 7°、留四成：原路回来的那道长方环是深绿，不成黑；
//   孔外那圈黑卡拿掉（台面正中照的正是那圈，留着正中成一块暗心）。墙脚压到 0.15、底 0.08：冠部照的地平线上下成了四周的黑旗，不再蒙一层灰雾
export const STEP = { wall: 0.12, foot: 0.15, floor: 0.08, warm: [1, 1, 1], key: [BOX.key[0], 0.6, 4, 25, 100], fill: [BOX.fill[0], 0.3, 4], lens: [7, 2, 0.4], cards: BOX.cards.slice(0, -1), gain: 1.12 };
// STEPT：宝石册小图（相机在前上方，离法线约 30°）和台子上的阶梯切（约 22°），一间。镜头孔和孔外那圈黑卡不要（相机不在正上方）；
//   台面外表面映的是相机的镜像方向（后上方），偏开一点挂一块黑卡（方位 110°）压掉台面那层灰白；相机右侧（方位 300°）一块黑板，让一部分台阶照黑。
//   斜着看时两级台阶照回来的是相机那个仰角、方位绕石头的长轴或短轴翻过去，常落在主灯、补光那两片，布和灯跟裸石页一样压低（0.12、0.6、0.3，白光），身子才浓。
//   斜 30° 时小图上四到六成的地方主要是从近相机那侧亭部漏下去、看见底的，再加照墙脚的：底 0.3、墙脚 0.5，这些地方是深的体色，
//   底 0.2 时阿斯切小图八成多暗下去，布和底一起压暗（底 0.06）时台子上那颗也四分之三暗下去；底再亮，台子上那颗台面透成一扇浅薄荷窗
export const STEPT = { wall: 0.12, foot: 0.5, floor: 0.3, lens: [12, 3, 1], warm: [1, 1, 1], key: [BOX.key[0], 0.6, 4, 16, 115], fill: [BOX.fill[0], 0.3, 4], cards: [[110, 60, 20, 14, 0.04], [300, 40, 12, 15, 0.04]], gain: 1.4 };
export const stepCut = cut => /^(emerald|asscher|baguette|shield|kite|hexagon|octagon|lozenge|trapezoid|bullet|scissors)$/.test(cut);

// 白纸的反光从底部和四周补进来。保留原棚的灯位、镜头孔和黑旗，让暗面仍有层次。
export function paperBox(cut, dimmed, amount) {
  const base = dimmed ? DIM : stepCut(cut) ? STEP : SOFT;
  const [wall, foot, floor, gain] = base === STEP ? [0.42, 0.52, 0.36, 1.32]
    : base === DIM ? [0.19, 0.5, 0.3, 2] : [0.54, 0.76, 0.52, 1.1];
  const mix = (a,b) => a + (b - a) * amount;
  // 普通刻面棚里的黑旗也接到少量反光，避免浅色圆钻切的中心映出整片黑三角。
  const cards = base === SOFT ? base.cards.map(([az,el,w,h,k]) =>
    [az,el,w,h,k < 1 ? mix(k,0.18) : k]) : base.cards;
  return { ...base, cards, wall:mix(base.wall,wall), foot:mix(base.foot,foot),
    floor:mix(base.floor,floor), gain:mix(base.gain ?? 1,gain) };
}
export const WHITE = 4;   // 亮棚里纯白、不透光的身子反回来多亮（线性）：Neutral 映成 #FDFDFD。量过再定棚的灯，gems.js 按它把 body 的颜色倒推成吸收
export const sugarOf = (e, low, elev, body = true) => ({ ...e, ...(body && { sharp: low.sharp, soft: low.soft }), surf: low.sharp, lam: e.lam ?? e.sharp, cards: elev < 90 ? [...DARKB.sugar.cards, DARKB.sugar.slant] : DARKB.sugar.cards });   // 糖塔：反光、白卡取 DARKB.sugar 那间（相机斜着的多立一块 slant），身子、片看的灯照原来那间。
//   透光的（body false）光从身子里穿出去还要取原来那间的图（sharp 不换），只有弧面上的反光取低处那间（surf）
export const sideOf = (side, ring) => ({ ...side, sh: ring.sh });   // 侧光那间：反光、晕彩取侧光，身子散出来的光照 pol 取 ring（乳的身子照旧被托亮，只是弧面上没有那圈灯）
// WHITE_LAM：白、灰、黑、橘月光（片厚薄不齐，没有 stack）的游彩是宽谱的，整盏灯的光差不多都反回来，比蓝光那道窄的干涉峰亮好几倍；
//   裸石页这几颗的片看一间同样摆法、整体调暗这么多的环形灯（拍照的人对着白月光也是把灯拧小），正中那团不贴顶。宝石册有自己的 moonLam，不走这里
const WHITE_LAM = 0.35;
const EYE_LAM = { size: 22, feather: 0, b: 5 };   // 裸石页猫眼月光石的片看的那块软灯：挂在带丝那间的小主灯上（见 rooms），多大（厘米）、羽化、多亮
export const polOf = (ring, { side, ...fill }) => ({ ...fill, sh: ring.sh, lam: ring.sharp, key: keyIn(ring, fill, side) });   // 已经搭好了 ring、fill 的页面直接拼，不用再搭两回
// tent: 'silk' 带丝的蛋面（猫眼、星光）：满是丝的身子是半透的，光照进去在丝和身子里散开几回才出来，暗棚那点底光托不亮它，整颗发黑。
//   照 pol 的路子拆：眼和星是丝把那一盏主灯镜反回来的，要细要锐，灯单和反光照旧取 star；身子散出来的光（sh）取带环形灯的 ring，身子才看得出颜色、看得出半透。
//   丝把四周的光散回来那层（cabochon.js 里 0.5·Eamb 那份）也是丝反的光，照旧按 star 那么亮：sK 是两间头顶照度之比，着色器拿它把那层调回 star。
//   不调的话丝把环形灯也散回来，整颗蒙一层白，深色的星光刚玉成了粉彩。
const upIrr = sh => sh[0].clone().multiplyScalar(0.886227).addScaledVector(sh[2], 1.023328).addScaledVector(sh[6], 0.495417);   // cabochon.js 的 irradiance(0, 0, 1)
//   身子的照度里环形灯只留 RINGW 那么多（主灯那份不动）：真拍星光、猫眼是一盏强的小灯、补光很弱，身子跟着灯走出深浅；
//   环形灯全亮时它套在相机上从正面匀匀照，主灯从一侧打来的那点深浅（猫眼半边乳白、半边蜜黄）被抹平，整颗一片匀的颜色
const RINGW = 0.15, RING = 1.5;   // RING：环形灯、补光那两间的整间曝光（见 studio 里的 gain）
// 乳白的月光石（只写 haze、不写 body，进 pol 那间）：环形灯套在相机上从正面匀匀照，身子里处处一样亮，看不出光从哪进来、透不透，整颗一片匀的灰，像瓷。
//   真拍月光石是一盏偏在一侧的主灯、补光很弱：光从那一侧的弧面折进去，弧面是一只透镜，把光往对面收拢，落到磨砂的底上再漫回来，
//   离灯远的那半边身子里透着亮，腰边薄处透到黑。照 silkOf：身子的照度里环形灯只留 RINGW，原来那盏小主灯也拆出来（k0），
//   这些光挪给侧面那条灯（side，镜面里映的就是它），按透镜走（cabochon.js 的 KEYIN，跟亮棚透光那半边同一套 keyAt）。I 让平顶上照下来的总量跟原来一样；
//   按透镜走、没散就从另一边透出去落进丝绒的那份光没了，整颗暗约两成，主灯再开亮 KEYG 倍（照 gain 的规矩：换了灯，量到跟原来一样亮）
const KEYG = 2;
const keyIn = (ring, fill, side) => {
  const a = upIrr(ring.sh), [l] = fill.lights, k0 = new THREE.Vector3(...l.I).multiplyScalar(Math.max(l.dir[2], 0));
  const amb = upIrr(ring.sh.map((c, i) => fill.sh[i].clone().lerp(c, RINGW))).sub(k0).max(new THREE.Vector3()), I = a.clone().sub(amb).multiplyScalar(KEYG / Math.max(side.dir[2], 0.05));
  return { ...side, I: I.toArray(), amb: [amb.x / a.x, amb.y / a.y, amb.z / a.z] };
};
export const silkOf = (star, ring) => { const sh = ring.sh.map((c, i) => star.sh[i].clone().lerp(c, RINGW)), a = upIrr(star.sh), b = upIrr(sh); return { ...star, sh, sK: [a.x / b.x, a.y / b.y, a.z / b.z] }; };
// SILK：带丝那间自己的主灯和窗（star 那间幽灵水晶还在用，不动）。星线、眼线是丝把主灯镜反回来的，亮带的宽窄跟着灯的大小走：
//   真拍星光石用一盏小灯，星线细而利。灯收到角半径 1°（r，离石头 40 厘米），总光量跟原来那盏一样，灯面亮得多；再小星线在宝石册小图上就细过一个像素，
//   着色器按像素宽给它垫一点（cabochon.js 的 silkAA），线宽由这时针排得齐不齐（约 0.7°）定。
//   win：左后上方一块边缘晕开的方窗（跟侧光那间同一张贴图），只在弧面上映一块偏在一边的窗形反光，读得出是一块抛光的硬面；它不进灯单：进了就是第二颗星。
//   只靠主灯那个小亮点，暗的圆顶正中一个亮点、边上一圈反光，读成眼睛、准星。主灯自己也不映在镜面里（只进灯单和球谐）：
//   小灯的镜像是一粒白点，正落在星心上，几道线交在一粒亮点上就是准星；看得出是抛光面，靠的是那块窗。
//   fade：棚顶那层暗光下沿不一刀切在 15°，往下慢慢淡到没（仰角几度到几度）：一刀切时弧面上反射方向越过 15° 的那一圈是一道边，
//   里面映着暗灰的棚顶、外面映着黑，暗的星光石上浮出一块稍亮的椭圆，套在星后面（亮棚透光那半边同一个毛病，见 CLEAR）
// key：小主灯摆在哪（离石头 40 厘米，竖直面里，从身后量的仰角，过了 90° 就到了相机那边；按相机仰角在两点之间插）。丝是平躺的，星心落在
//   折进石头的视线和灯光横向分量相消的那一点：灯在哪边，星心就往反方向挪（圆顶是一只透镜）。所以相机斜着看时灯放在相机上方，星心反倒被推到远端上沿，
//   细线绕着圆顶走成经线；仰角 76° 在身后时，宝石册 68° 那台相机下星心也在轮廓上下的 0.44（小图 0.58）。照圆顶的折射算过：
//   相机 68° 时灯在身后 56°，星心落在轮廓正中往上 0.22（小图那台 60° 的落在 0.41）；相机在正上方时灯放到前面仰角 70°（离镜头 20°），星心在 0.23。
//   猫眼的眼线也过这一点、顺着长边，一起偏到中线上方一点。灯低了照到顶上的少，总光量按仰角折回去（跟原来 76° 那盏一样照身子）
const SILKR = { r: 0.7, key: [[68, 56], [90, 110]], win: [[-26, 18, 26], 32, 0.35], fade: [5, 70], gain: 2.3 };
// DARKB：宝石册给暗石头单开的几间（数据里写 book: "dark"，只宝石册认，跟无色托帕那间一个做法；宝石册的大棚、别的石头都不动）。
//   宝石册格子小，整本缩成一页一格时，暗圆顶上只剩一粒高光、一个叉、一块白窗配一块彩，暗刻面石只剩几片白，读成眼睛、准星、甲虫、碎玻璃。各照真拍这种石头的棚：
// gloss：亮面的黑蛋面（黑玛瑙、煤精）。真拍是头顶斜挂一条长的条灯（strip：中心、长、宽厘米、绕自己的中线转几度、多亮），黑圆顶上映成一条宽的柔光带、顺着圆顶弯；
//   条灯的布四边羽化（feather），带子边上是柔的。石头坐在黑绒上，绒掠着看有一层绒光（floor），圆顶贴边那圈几乎是掠射、反得多，映成一圈细亮边，往里反得少就没了。
//   棚顶压黑、下沿淡出（fade）：亮棚那间棚顶一刀切在 15°，黑圆顶里映出一圈稍亮的椭圆，套着一粒圆灯的高光就是一只眼睛
// silk：暗身子的星光石（星光透辉石）。小主灯从身后抬到快头顶（从身后量的仰角，宝石册那间是 56°），星心往远端挪，交在圆顶上半（轮廓正中往上约 0.55），
//   线从上头往下走成经线，不在正中交成准星。身子是黑的，星线是圆顶上唯一亮的东西，星心靠中间就是瞄准镜里那个叉；身子带色的刚玉星光石不用。
//   量过：压低到 30° 星心反倒落到下半、15° 出了圆顶；72° 在 0.4，85° 在 0.55
// side：暗身子靠晕彩的蛋面（拉长石、光谱石）。照交叉偏振（pol 那间）的路子：侧光那块柔光外圈贴一圈偏振膜、镜头前一片转成正交，弧面镜反的只剩正中没贴膜的一小块，
//   从中间往外一路淡下去（size、feather）：白窗小了、边柔了。晕彩是光进了长石、被片反回来的，双折射把偏振打乱，照旧看见整块灯（book.html 里 lam 取侧光那间），还是主角。
//   直接把灯收小不行：晕彩跟着一起缩，光谱石只剩一条绿。
//   正中没贴膜的那一小块在暗圆顶上映成孤零零一粒白，读成眼睛里的高光：侧光那块整块贴膜，镜反全灭；
//   另在头顶斜挂一条不贴膜的暗条灯（strip，跟黑蛋面那间同一条，亮只有它的二十五分之一），弧面上映一条顺着弯的淡光带，比晕彩弱，圆顶还读得出是抛光的
// mirror：黑的、不透的刻面石（黑钻；黑玛瑙、煤精切成刻面）。真拍黑钻，每个刻面是一面黑镜子，映着柔光箱成一块块深浅不同的灰白，切工的轮廓都读得出来；
//   暗场那间只留左前一块灯，大半刻面映着黑，黑底上只剩几片白，像碎玻璃。这间：棚顶匀匀一层灰布（cap），五块柔光都开（panels，各乘多少，顶上那块压暗免得台面一整块白），
//   左边那层斜光照暗场（lobe），绒掠着的那层绒光（floor）让贴腰那圈往下反的刻面也是深灰、不是黑洞
// lab：暗晕彩那间片看的那块灯（book.html 里 lam 取它，弧面镜反照旧是 side 那条暗条灯）。侧光那块 40 厘米的柔光偏在左后 39°，离片的镜面方向（相机翻到身后 68° 那边）三十多度，
//   只有圆顶一侧折出去的方向够得着它，晕彩是正中孤零零一块；每块畴的片各歪几度，灯边在每块上切的位置不一样，那块的边就成了一级级台阶。真拍拉长石把灯挪到片的镜面方向附近，
//   整面一块块亮起来、转着看整面变色。这里换成一大块很软的柔光（70 厘米，羽化 0.7）挂在左后上方 59°：各块畴都看得见它，只是亮暗、颜色各不同，畴边是畴本身的边
// moon：月光石（book: "dark"，进 pol 那几颗）。真拍是头顶一条长的条灯，圆顶上映成一条斜着弯过去的光带。原来反光取 fill 那间，暗圆顶正中映一粒白点；
//   换成跟黑蛋面同一种条灯以后，110×50 厘米的灯在圆顶上映成一块圆角方的白，所以拉成 150×24 的细长条。
//   条灯转 10°：长蛋竖着放时，圆顶顺长轴那边平，条灯的倒影顺长轴拉长，转 -30° 时成了正中一道细竖线（像竖瞳）；转 40° 时横放的蛋上光带横过圆顶中间。
//   绒光（floor）只开 0.03：圆顶贴边那圈掠射映的是往下陡着看的台面，近透明的也读得出一圈淡轮廓；开到 0.1，身子透过去整颗蒙灰，腰下还亮出一弯。
// moonLam：游彩看的那块灯（照拉长石那间交叉偏振的道理：片反回来的光在身子里走过一段，偏振乱了，照旧看见整块灯）。片平行于底，镜面方向在相机翻到身后仰 68° 那边，
//   灯挂在那附近：偏开三十来度时，圆顶像透镜把游彩推到对侧，成了一侧一个盘。横着往条灯那边偏十来度（x -6）：游彩一侧亮、另一侧淡下去，
//   真月光石对着光那一侧最亮；正对着时（x 8）银光匀匀铺满圆顶，灰月光、黑月光是亮心外面一圈暗边。
//   灯 80 厘米：50 的时候银光收在正中一团，黑月光是亮心外面套一圈暗，像眼睛；灯大，游彩、银光铺开大半个圆顶。
//   亮 0.45：0.27 时白、灰、黑月光的游彩只剩一层淡色，看不出；0.6 时白月光、灰月光整颗一片白；试过亮 3，灰月光、黑月光整颗成了白球
// pearl：珍珠。珍珠是一面球镜，宝石册大棚亮到快白的布整片映进去，正中一块粉的伴色、亮方窗是相机附近那块柔光：虹膜、瞳孔、眼神光。
//   真拍珍珠是黑屋子里一条长条灯或一大块柔光，映成一条顺着球弯的带子，伴色跟着高光走，暗面就是暗的。棚顶压到几乎黑（cap）、绒光不要：
//   掠射处菲涅耳近 1，哪怕一点匀的光也在轮廓上映成一整圈亮边，大溪地黑珠成了暗心亮圈
// clear：透光那间（蓝约翰、粉晶）。原来的灯是一块硬边小方窗，暗紫的圆上映成一粒硬边的白椭圆；换成一条软的条灯，转 40°：圆顶上半一扇斜的窗光。
//   转 -20° 时那条正落在中间竖着，暗的圆上正中一道竖条。总光量照原来那块（光走进身子里照亮粉晶、蓝约翰，靠的是总量）
// fire、darkfield：展示图那页点名才进（show.html 的 ?room=），宝石册、裸石页都不用。
// fire：拍火彩照珠宝柜台：天花板一片小射灯（spots：方位、仰角、角直径、多亮），墙和顶有一层亮（cap、一条柔光 strip、一团大柔光 soft）。
//   石头靠墙和柔光亮起来、透（全黑屋子里身子是灰黑的，彩点像黑碟子上撒亮片）；彩靠射灯：一盏灯折出去的红、绿、蓝落在不同的刻面上，才是一粒粒光谱色。
//   墙顶不能太亮：彩点只有一个通道照着灯，另两个通道是身子的亮，身子越亮彩点越粉；cap 0.06 时身子浅灰、彩点还饱和。
//   灯得比色散分开的角度小：钻石三束红蓝只隔 0.68·disp，一两度的灯一粒里三色叠着，多半是白的；0.3°–0.45°（卤素灯丝在两三米外的大小）才裂成单色。
//   灯小了每盏照中的刻面少，摆五百盏补；方位、仰角用 R2 低差异序列（0.7549、0.5698）撒开，不成镜像（对称摆，对称的切工上就成一对一对的亮点）。
//   黄金角配 i·0.618 那种摆法，两个小数部分正好相加为 1，灯全排在一条螺旋线上
// darkfield：宝石显微镜的暗场照明。灯是石头下面一圈，斜着往上照（floor：往下 15°–22° 亮起、38°–45° 暗下去，即离正下方 50°–70° 那圈），正上方、正下方、棚顶全黑。
//   身子里没东西的地方光直穿过去、照不进镜头，是暗的；包裹体（针、管、裂、气泡、片）把环的光散向四面，亮在黑里。
//   环摆在往下 50°–70°（离正下方 20°–40°）时，透明蛋面经圆顶和平底正看得见它：黑心外面一整圈白，像眼睛；压低到这里只有贴边那圈够得着，成一道亮轮廓
export const DARKB = { gloss: { cap: 0.03, fade: [0, 30], strip: [[-14, 22, 24], 130, 26, -20, 10], feather: 0.2, floor: [0.2, 10, 40] },
  silk: 85, side: { size: 20, feather: 0, strip: [[-14, 22, 24], 130, 26, -20, 0.4] }, mirror: { cap: 0.35, panels: [0.4, 1, 1, 1, 0.6], lobe: [[-0.9, 0.2, 0.38], 1.8, 2], floor: 0.15 },
  lab: { key: [-14, 18, 38], size: 70, feather: 0.7, b: 8 },
  moon: { cap: 0.03, fade: [0, 30], strip: [[-22, 20, 40], 150, 24, 10, 8], feather: 0.5, floor: [0.03, 10, 40] }, moonLam: { key: [-6, 15, 37], size: 80, feather: 0.7, b: 0.45 },
  pearl: { cap: 0.008, fade: [0, 30], strip: [[-14, 22, 24], 130, 45, -20, 8], feather: 0.6, floor: [0, 10, 40] },
  clear: { cap: 0.08, fade: [5, 70], strip: [[-12, 22, 34], 80, 28, 40, 18], feather: 0.6, floor: [0, 10, 40] },
  ice: { cap: 0.08, fade: [5, 70], strip: [[-20, 20, 32], 80, 10, 40, 50], feather: 0.6, floor: [0, 10, 40] },
  rut: { cap: 0.08, fade: [5, 70], strip: [[-26, -35, 5.5], 30, 2.5, 0, 150], feather: 0.15, floor: [0, 10, 40], soft: [[-0.95, 0.1, 0.25], 1.6, 3, -15, 0] },
  fire: { cap: 0.06, fade: [0, 30], strip: [[-14, 22, 24], 130, 40, -20, 0.6], feather: 0.6, floor: [0, 10, 40], soft: [[0.8, -0.3, 0.5], 0.15, 2, 10, 40], spots: Array.from({ length: 500 }, (_, i) => [360 * (i * 0.7549 % 1), 25 + 63 * (i * 0.5698 % 1), 0.3 + 0.15 * (i * 0.618 % 1), 160]) },
  darkfield: { cap: 0, fade: [0, 30], strip: null, floor: [4, 15, 22, 38, 45], under: true },
  sugar: { cap: 0, fade: [0, 30], strip: [[-6, -33, -21], 30, 7, 0, 5], feather: 0.5, floor: [0.3, 38, 52],
    cards: [[10, -28, 8, 3, 4], [70, -33, 8, 1.5, 2], [-155, -34, 6, 2, 2], [0, -42, 20, 3, 4], [105, -44, 20, 2.5, 3]], slant: [-100, -4, 22, 8, 2.5] } };
// ice：透光那间进暗场、圆顶看得进去的（冰种、印度日长石的蛋面；数据里写 book: "ice"）。透明的圆顶写了 book: "ice" 的（发晶）也进这间，抛光底不垫白卡：
//   灯箱那间白卡从无色的身子里透上来，整颗是一块灰白的奶玻璃，金针压在亮底上成一道道描黄的线；这间底下是黑绒，水晶清得见底，针被窄条灯和身子里的光照成一根根金丝。圆顶是暗的，clear 那条 28 厘米宽的灯在上面映成正中一大块方窗。
//   换成一条窄的（10 厘米，亮按面积折回，总光量照 clear），挪到左后：圆顶左上一道斜的细光带，主灯斜着打进去，透镜收拢的那汪光落在右下
// rut：发晶的蛋面另开一间（冰种、日长石还在 ice）。ice 那间黑底上无色的圆顶整个是黑的，只剩一道又宽又亮的条灯压在正中，读着像金针浮在虚空里，横条再交一根竖针就是准星。
//   真拍是弧面上映一大片柔光、从亮到暗顺着弧过渡，边上一线细亮：罩一层从左边亮起来的大柔光（soft：朝哪边、多亮、往外黑下去多快、仰角从几度到几度亮起来），
//   压到贴着地平线、往下延到 -15° 才淡完（绒布掠着的光）：圆顶靠边那圈映的正是地平线附近，左半从边上亮起、往里顺着弧暗下去；正下方陡着看还是黑的，身子照旧清透。
//   只开在 8° 以上时边上全黑，亮的缩成里头一团灰云，像水晶起了雾；开得太亮，平底全反射在右沿透出一弯白。
//   条灯收窄（2.5 厘米、边利落）、挪到左前方贴着台面（5.5 厘米高）：在圆顶左下映一道顺着弯的细弧，不横过正中。
//   裸石页相机在正上方，灯再低反光也只落到离中心三四成；挂在正左边时顺着长边躺的顺发够不着反光那一圈，几乎没有针亮，挂前方偏左才有
// sugar：写 body 的料磨的糖塔另开一间，只管表面反光（sugarOf：身子照旧吃原来那间的光，颜色、明暗不变）。
//   顶是抛圆的（cabochon.js 的 SUGAR.tip），圆头法线从竖直一路歪到斜面那么大，正上方的相机经它看得见从天顶到地平线往下十来度的一整圈：
//   那一圈里有一盏灯，俯看时就在四条棱正中闪一粒，像靶心、像眼睛。所以棚顶全黑（cap 0），灯全压到台面往下 25° 以下：
//   斜面九成的法线仰角在 28°–37°，俯看时反到往下 16°–34°。灯摆在这一段的下半截：摆在 −20° 上下，俯看时窗光映在靠顶那截，
//   转 45° 时顺着棱一路爬到正中成一道竖条；压低了只落在斜面靠底那截，转着看也只在角上亮一小下。
//   前面一条软条灯（strip，前方偏左、往下 32°）接前面；白卡（cards：方位、仰角、半宽、半高、多亮，着色器里按光泽糊开）前三块接右、后、左：
//   一面的法线方位几乎不变，卡对着面就是横过整面的一条，对着棱只亮棱边一线。右面一条亮的，后面一线细的，左面只落在前左角上一小块：
//   左右两面都横着一条时成一对括号，四面一样亮时棱成一道黑 X、像暗的星。后两块压到 −42°、−44°，俯看斜面够不着，
//   拖歪了才映在上沿、右沿成两道细亮线（抛光的棱）；台面从 −38° 往下亮起一层绒光（floor），斜看背着人那几面、黑石头的外沿读得出是抛光的。
//   宝石册这种相机本来斜着（elev < 90）的多立一块 slant（前面贴着地平线）：朝人那面反的正是地平线附近，不立它黑玛瑙融进黑底；俯看那间不立，立了映在圆头边上成一道弧。
//   68° 看下去朝人那面反到前方 −12° 到 +6°：slant 是盖住这一段的一块宽而淡的柔光，整面映一片淡灰，读得出是抛光的面（只一道窄亮线时这面大半映着黑）
// 透明圆顶那间地平线以下（GLASS.lobe：灯箱多亮、台面多亮、灯箱偏在主窗那一侧往下几度、从几度到几度淡到台面、台面从地平线往下几度由棚顶过渡下来）。
//   灯箱绕正下方对称时，腰边最外那圈弧面反出去看的正是正下方，从正上方看一定是一整圈白环；灯箱偏到主窗那一侧，亮弧只在窗那边，跟窗光读成同一盏灯。
//   别处是暗的台面：腰边映着它，边上自然收深。身子的亮靠平底（细磨的，见 cabochon.js 的 GBASE）把底下这半个棚的光漫进来，跟灯箱摆在哪没关系，灯箱只按总量补亮
//   灯箱不大、不亮（2，离窗那一侧往下 6° 起淡、30° 淡完）：亮到 3.8、宽到 52° 时腰边映出一道又宽又白的弧，身子也被托成一颗淡蓝的玻璃珠；
//   真的透明蛋面（皇家蓝）是浓深的身子，只在窗那边一道柔的亮。身子跟着暗是对的。
//   台面从地平线往下 55° 才慢慢暗到底（hz）：台面是亮的，越贴着地平线斜着看反的棚越多。原来 5° 就一刀切到暗台面，
//   从正上方看弧面坡到 45° 那一圈正映着这条地平线，圈里映灰的棚顶、圈外映暗台面，圆顶里套出一圈内圆（明度剖面在 0.76 半径处一个拐，6.8 → 0.8）
const glassFloor = (x, y, z, t) => {
  if (z >= 0) return t;
  const [box, table, dep, w0, w1, hz] = GLASS.lobe, az = Math.atan2(GLASS.key[1], GLASS.key[0]), e = dep * Math.PI / 180, S = THREE.MathUtils.smoothstep;
  const ang = Math.acos(Math.min(1, x * Math.cos(e) * Math.cos(az) + y * Math.cos(e) * Math.sin(az) - z * Math.sin(e))) * 180 / Math.PI, base = t + (table - t) * S(Math.asin(Math.min(1, -z)) * 180 / Math.PI, 0, hz);
  return base + (box - base) * S(w1 - ang, 0, w1 - w0);
};
// 黑蛋面那间地平线以下（DARKB.gloss.floor：绒光多亮、往下几度起亮、几度亮足）：只在往下陡着看的方向亮，圆顶贴边那圈掠射正映着它；
//   贴着地平线那段是黑的，跟淡出的棚顶接成一片黑，圆顶里没有一道分界（地平线上下一黑一亮时，圆顶半腰映出一圈套着的椭圆）
//   第四、五个数给了就在几度到几度又暗下去，成一圈环（DARKB.darkfield）；不给是 91°、92°，往下最多 90°，碰不到
const glossFloor = (d, [f, d0, d1, d2 = 91, d3 = 92] = DARKB.gloss.floor, a = Math.asin(Math.min(1, d)) * 180 / Math.PI) => f * THREE.MathUtils.smoothstep(a, d0, d1) * (1 - THREE.MathUtils.smoothstep(a, d2, d3));
const silkKey = (elev, at) => { const [[e0, a0], [e1, a1]] = SILKR.key, a = (at ?? a0 + (a1 - a0) * (elev - e0) / (e1 - e0)) * Math.PI / 180; return [0, 40 * Math.cos(a), 40 * Math.sin(a)]; };   // at：宝石册暗星光那间直接给仰角（DARKB.silk）
// 触屏和花册预览用小棚。刻面留 256，蛋面柔光用 128。专用截图保留原尺寸。
const compact = new WeakSet();
export function touchStudio(renderer, preview = false) {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (new URLSearchParams(location.search).has('shot')) return false;
  if (touch || preview) compact.add(renderer);
  return touch;
}

function studioCube(renderer, center = new THREE.Vector3(), { surfaceOnly, tent, uv, elev = 68, metal, dark, box, silk, book, dim = 1 } = {}) {
  const room = new THREE.Scene(), B = { ...BOX, ...box }, GL = { ...DARKB.gloss, ...book?.gloss };   // box 可以给一份要换的字段（DIM）；book.gloss：条灯那间换几样（DARKB 里月光石、珍珠、透光的几间）
  room.background = new THREE.Color(...WORLD);
  const glow = (s, c = [1, 1, 1]) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * s, c[1] * s, c[2] * s), side: THREE.DoubleSide });
  const cap = new THREE.SphereGeometry(100, 64, 32, 0, 2 * Math.PI, 0, (tent === 'glass' || tent === 'gloss' ? 180 : 75) * Math.PI / 180).rotateX(Math.PI / 2);
  {
    const t = uv || box ? 0 : tent === 'bright' ? BRIGHT.cap : tent === 'clear' ? CLEAR.cap : tent === 'side' ? SIDE.cap : tent === 'glass' ? GLASS.cap : tent === 'gloss' ? GL.cap : tent ? 0.05 : metal ? 0.015 : dark === 'mirror' ? DARKB.mirror.cap : dark ? 0.02 : book?.cap ?? 0.22;   // 拍蛋面那间底光很暗：透明的石头穿过去看见的是黑，颜色才深；乳的身子靠环形灯托
    if (tent === 'clear' || tent === 'glass' || tent === 'gloss' || silk) {   // 下沿淡出；透明圆顶那间是整个球，地平线以下照 glassFloor
      const gl = tent === 'glass', g = cap.clone(), pos = g.attributes.position, col = new Float32Array(pos.count * 3), [a, b] = (silk ? SILKR : tent === 'gloss' ? GL : CLEAR).fade.map(x => Math.sin(x * Math.PI / 180));
      for (let i = 0; i < pos.count; i++) { const s = Math.min(1, Math.max(0, (pos.getZ(i) / 100 - a) / (b - a))); col.fill(gl ? glassFloor(pos.getX(i) / 100, pos.getY(i) / 100, pos.getZ(i) / 100, t) : tent === 'gloss' && pos.getZ(i) < 0 ? glossFloor(-pos.getZ(i) / 100, GL.floor) : t * s * s * (3 - 2 * s), 3 * i, 3 * i + 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      room.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    } else if (book?.front && !dark) {   // 宝石册那间：相机四周那片布暗下去（见 BOOK.front）
      const [k, a0, a1] = book.front, e = elev * Math.PI / 180, C = new THREE.Vector3(0, -Math.cos(e), Math.sin(e)), g = cap.clone(), pos = g.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) col.fill(t * (k + (1 - k) * THREE.MathUtils.smoothstep(Math.acos(v.fromBufferAttribute(pos, i).normalize().dot(C)) * 180 / Math.PI, a0, a1)), 3 * i, 3 * i + 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      room.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    } else room.add(new THREE.Mesh(cap, new THREE.MeshBasicMaterial({ color: new THREE.Color(t, t, t), side: THREE.BackSide })));
  }
  if (dark) {   // 平的刻面一块只映一个方向：这层光从左边亮起来、往别处慢慢黑下去，各块刻面就映到深浅不同的一截，黑石头读得出是一颗刻面石，不只是黑底上两三块白板
    const [k, a, p] = dark === 'mirror' ? DARKB.mirror.lobe : LOBE, K = new THREE.Vector3(...k).normalize(), g = cap.clone().scale(0.98, 0.98, 0.98), pos = g.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) col.fill(a * Math.max(0, v.fromBufferAttribute(pos, i).normalize().dot(K)) ** p, 3 * i, 3 * i + 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    room.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  }
  // 灯单列一份（方向、角半径、照度）：猫眼、星光那道亮线要按每盏灯算，环境图里糊开的灯画不出那么细的线
  const lights = [], light = (p, omega, c) => {
    const v = new THREE.Vector3(...p).sub(center);
    lights.push({ dir: v.clone().normalize().toArray(), rad: Math.sqrt(omega / Math.PI), I: c.map(x => x * omega) });
  };
  if (uv) {
    const c = uv === 'lw' ? [0.55, 0.1, 1] : [0.4, 0.22, 1], m = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), glow(LEAK, c));
    m.position.set(0, -10, 24); m.up.set(0, 0, 1); m.lookAt(center); room.add(m);
    light([0, -10, 24], 16 * 2.5 / (100 + 576), c.map(x => x * LEAK));
  } else if (box) {
    room.add(cloth(B));   // 布按像素算（见 cloth）
    for (const [a, e] of B.sparks.map(x => x.map(y => y * Math.PI / 180))) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), glow(B.spark));
      m.position.set(30 * Math.cos(a) * Math.cos(e), 30 * Math.sin(a) * Math.cos(e), 30 * Math.sin(e)); room.add(m);
    }
  } else if (tent === 'bright' || tent === 'clear' || tent === 'side' && !book?.side?.strip) {
    const sd = tent === 'side', SD = { ...SIDE, ...book?.side }, key = sd ? SD.key : BRIGHT.key, cl = tent === 'clear', [w, h, roll] = sd ? [SD.size, SD.size, 0] : BRIGHT.win, lit = softWindow(sd ? SD.feather : BRIGHT.win[3]), b = cl ? CLEAR.b : sd ? SD.b : BRIGHT.b;   // book.side：宝石册暗晕彩那间（DARKB.side）
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: lit.tex, color: new THREE.Color(b, b, b),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pm.position.set(...key); pm.up.set(0, 0, 1); pm.lookAt(center); pm.rotateZ(roll * Math.PI / 180); room.add(pm);
    light(key, lit.fill * w * h / (key[0] ** 2 + key[1] ** 2 + key[2] ** 2), [b, b, b]);   // 晕开的边按贴图平均折算面积
  } else if (tent === 'gloss' || tent === 'side' && book?.side?.strip) {   // 宝石册黑蛋面那间：一条斜挂的条灯（DARKB.gloss）；暗晕彩那间换成一条暗的（DARKB.side）
    const { strip, feather } = tent === 'gloss' ? GL : book.side;   // 暗场那间不挂条灯（strip: null）
    if (strip) { const [key, w, h, roll, b] = strip, sw = softWindow(feather), pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: sw.tex, color: new THREE.Color(b, b, b),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pm.position.set(...key); pm.up.set(0, 0, 1); pm.lookAt(center); pm.rotateZ(roll * Math.PI / 180); room.add(pm);
    light(key, sw.fill * w * h / (key[0] ** 2 + key[1] ** 2 + key[2] ** 2), [b, b, b]); }
    for (const [az, el, deg, b] of tent === 'gloss' && GL.spots || []) {   // 火彩那间的小射灯（DARKB.fire.spots：方位、仰角、角直径几度、多亮），40 厘米外一个小球
      const a = az * Math.PI / 180, e = el * Math.PI / 180, p = [40 * Math.cos(a) * Math.cos(e), 40 * Math.sin(a) * Math.cos(e), 40 * Math.sin(e)], m = new THREE.Mesh(new THREE.SphereGeometry(40 * Math.tan(deg * Math.PI / 360), 16, 12), glow(b));
      m.position.set(...p); room.add(m);
      light(p, Math.PI * Math.tan(deg * Math.PI / 360) ** 2, [b, b, b]);
    }
    if (GL.soft) {   // 发晶那间再罩一层很大的柔光（见 DARKB.rut）：朝哪边最亮、最亮处多亮、往外黑下去多快、仰角从几度到几度亮起来
      const [k, a, p, e0, e1] = GL.soft, K = new THREE.Vector3(...k).normalize(), g = cap.clone().scale(0.98, 0.98, 0.98), pos = g.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).normalize(); col.fill(a * Math.max(0, v.dot(K)) ** p * THREE.MathUtils.smoothstep(Math.asin(v.z) * 180 / Math.PI, e0, e1), 3 * i, 3 * i + 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      room.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    }
  } else if (tent) {
    const gl = tent === 'glass', key = gl ? GLASS.key : silk ? silkKey(elev, book?.silk) : [0, 9.7, 38.8], kr = silk ? SILKR.r : 2.5, kb = 20 * (2.5 / kr) ** 2 * (silk ? 38.8 / Math.hypot(9.7, 38.8) / Math.sin(Math.atan2(key[2], Math.abs(key[1]))) : 1), P = Math.PI * (kr / 40) ** 2 * 0.97 / Math.sin(Math.atan2(key[2], Math.hypot(key[0], key[1])));
    if (gl) {   // 透明圆顶那间：主灯换成一条软条灯（GLASS.strip），总光量照原来那盏小灯按仰角折算（P）
      const [w, h, roll, fe] = GLASS.strip, sw = softWindow(fe), b = kb * P * 1600 / (sw.fill * w * h), pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: sw.tex, color: new THREE.Color(b, b, b),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      pm.position.set(...key); pm.up.set(0, 0, 1); pm.lookAt(center); pm.rotateZ(roll * Math.PI / 180); room.add(pm);
      light(key, sw.fill * w * h / 1600, [b, b, b]);
    } else {
      const m = new THREE.Mesh(new THREE.SphereGeometry(kr, 16, 12), glow(kb));
      m.position.set(...key); room.add(m); if (silk) m.name = 'silkKey'; if (tent === 'fill') m.name = 'polKey';
      light(key, Math.PI * (kr / Math.hypot(...key)) ** 2, [kb, kb, kb]);
    }
    if (silk) {
      const [p, w, b] = SILKR.win, pm = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ map: softWindow().tex, color: new THREE.Color(b, b, b),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      pm.position.set(...p); pm.up.set(0, 0, 1); pm.lookAt(center); room.add(pm);
    }
    const e = elev * Math.PI / 180, cdir = new THREE.Vector3(0, -Math.cos(e), Math.sin(e)), u = new THREE.Vector3(1, 0, 0), v = new THREE.Vector3().crossVectors(cdir, u);
    for (let k = 0; k < (tent === 'ring' ? 16 : 0); k++) {   // 环形灯：相机方向周围 7° 一圈 16 颗
      const a = 2 * Math.PI * k / 16, dir = cdir.clone().multiplyScalar(Math.cos(0.122)).addScaledVector(u, Math.sin(0.122) * Math.cos(a)).addScaledVector(v, Math.sin(0.122) * Math.sin(a));
      const r = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), glow(45));
      r.position.copy(dir.multiplyScalar(40)).add(center); room.add(r);
    }
    for (const [w, h, p, b, list] of tent === 'ring' || tent === 'fill' ? [[24, 10, [0, -30, 12], 0.9, false]] : []) {   // 前面的暗补光：边缘晕开（只给环形灯那间：一大片柔光会被糖塔整面反回来，像塑料糖）
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: softEdge(), color: new THREE.Color(b, b, b),
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      pm.position.set(...p); pm.up.set(0, 0, 1); pm.lookAt(center); room.add(pm);
      if (list) light(p, 0.45 * w * h / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2), [b, b, b]);
    }
  } else {
    if (metal) {   // 照金那间：镜面方向（相机的反射方向，后上方）挂一大块边缘晕开的柔光，朝上的金面、小桨才反得出金色
      const e = elev * Math.PI / 180, p = [0, 40 * Math.cos(e), 40 * Math.sin(e)], pm = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: softEdge(),
        color: new THREE.Color(2.4, 2.4, 2.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      pm.position.set(...p); pm.up.set(0, 0, 1); pm.lookAt(center); room.add(pm);
    }
    for (const [i, [w, h, p, s0]] of PANELS.entries()) {
      const s = dark === true ? s0 * DARK[i] : dark === 'mirror' ? s0 * DARKB.mirror.panels[i] : s0;   // dark: 'clear' 只压暗棚顶，柔光照旧（见 book.html 的 clearEnv）
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(s));
      m.position.set(...p); m.up.set(0, 0, 1); m.lookAt(center); room.add(m);
      light(p, w * h / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2), [s, s, s]);
    }
    for (const [p0, s] of SPARKS) {   // 宝石册那间整体转 BOOK.turn
      const a = (book?.turn ?? 0) * Math.PI / 180, p = a ? [p0[0] * Math.cos(a) - p0[1] * Math.sin(a), p0[0] * Math.sin(a) + p0[1] * Math.cos(a), p0[2]] : p0;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), glow(s));
      m.position.set(...p); room.add(m);
      light(p, Math.PI * 0.0625 / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2), [s, s, s]);
    }
  }
  if (tent !== 'glass' && tent !== 'gloss') room.add(new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: box ? new THREE.Color(B.floor, B.floor, B.floor) : (f => f ? new THREE.Color(f, f, f) : new THREE.Color(0.002, 0.002, 0.003))(dark === 'mirror' && DARKB.mirror.floor) })));   // 灯箱那间、黑蛋面那间的底在上面那个球里
  // 整间的曝光（gain）：棚里发光的件和灯单一起乘。色调映射是 Neutral，暗部不像胶片曲线那样往上抬，身子暗、靠深底子的几间
  //   （阶梯切、侧光、带丝、透明圆顶、蛋面的环形灯和补光、暗屋）照原样就比亮棚暗一截，各自把灯开亮，量到跟换映射之前一样亮；亮棚、柔光箱、照金那间不动（1）
  const gain = dim * (box ? B.gain ?? 1 : silk ? SILKR.gain : tent === 'side' ? SIDE.gain : tent === 'glass' ? GLASS.gain : tent === 'ring' || tent === 'fill' ? RING : 1);   // dim：同一间整体调暗（WHITE_LAM）
  if (gain !== 1) { room.traverse(o => o.material?.color.multiplyScalar(gain)); for (const l of lights) l.I = l.I.map(x => x * gain); }
  // 石头和珍珠用这张：刻面石只取最锐那一级（亮点要锐才打得出火彩），珍珠层的反光和体色取糊的几级
  if (surfaceOnly) return { room };
  const size = compact.has(renderer) ? (tent ? 128 : 256) : 512;
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cam = new THREE.CubeCamera(0.05, 500, rt);
  cam.position.copy(center); cam.update(renderer, room);
  return { room, lights, rt, cam, GL };
}

export async function studio(renderer, center = new THREE.Vector3(), options = {}) {
  const { tent, uv, elev = 68, silk, book } = options;
  if (tent === 'pol') return polOf(await studio(renderer, center, { tent: 'ring', elev }), await studio(renderer, center, { tent: 'fill', elev }));   // 交叉偏振：见上
  if (tent === 'silk') return silkOf(await studio(renderer, center, { tent: 'star', elev, silk: true, book }), await studio(renderer, center, { tent: 'ring', elev }));
  const { room, lights, rt, cam, GL } = studioCube(renderer, center, options);
  // 金面、布、珍珠用这张：预滤过的
  let soft;
  // 自写的宝石着色器只读 sharp 和球谐，只有台布、紫外灯下的台布和花托读 scene.environment。
  if (!options.sharpOnly && (!compact.has(renderer) || book === BOOK || uv || options.metal || options.surfaceOnly)) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    soft = pmrem.fromScene(room, 0, 0.05, 500).texture;
    pmrem.dispose();
  }
  if (options.surfaceOnly) return { soft };
  // 珍珠的体色用：把四周的光收成九个球谐系数
  const probe = await LightProbeGenerator.fromCubeRenderTarget(renderer, rt);
  if (silk) { room.getObjectByName('silkKey').visible = false; cam.update(renderer, room); }   // 带丝那间：小主灯只进灯单和球谐，镜面里不映（见 SILKR）
  // 交叉偏振那间（pol 的反光取 fill）：偏振片套在主灯上，弧面镜反的光保持偏振，被镜头前那片挡掉，镜面里不映主灯（漏进来就是圆顶正中一粒白点）；
  //   另挂一条不贴膜的条灯（跟宝石册暗月光石那条一样，DARKB.moon），弧面上一条斜着弯过去的光带，读得出是抛光面。它只进镜面，灯单、球谐照旧；
  //   乳白的身子照它从这一侧照进来（side：方向、按面积折成圆盘的角半径，见 keyIn）
  let side;
  if (tent === 'fill') {
    room.getObjectByName('polKey').visible = false;
    const { strip: [p, w, h, roll, b], feather } = DARKB.moon, sw = softWindow(feather), pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: sw.tex, color: new THREE.Color(b, b, b),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pm.position.set(...p); pm.up.set(0, 0, 1); pm.lookAt(center); pm.rotateZ(roll * Math.PI / 180); room.add(pm); cam.update(renderer, room);
    const v = new THREE.Vector3(...p).sub(center); side = { dir: v.clone().normalize().toArray(), rad: Math.sqrt(w * h / Math.PI) / v.length() };
  }
  // 暗场（GL.under）：石头里散开的光（gems.js 的 hazeL、蛋面的身子）都按「上面照进来」估，暗场的光全从下面那圈进来，照原样包裹体一片黑。
  //   交出去的球谐上下翻（z 的奇次项取反）：进了石头的光就是环的光，包裹体把它散上来；镜面反光照旧查环境图，环还在下面
  const sh = tent === 'gloss' && GL.under ? probe.sh.coefficients.map((c, i) => [2, 5, 7].includes(i) ? c.clone().negate() : c) : probe.sh.coefficients;
  return { sharp: rt.texture, soft, sh, lights, uv, ...((tent === 'glass' || uv) && { deep: elev >= 90 ? GLASS.top : GLASS.deep }), ...(side && { side }) };
}

// 柔光箱的布按像素算（墙脚、两盏灯、镜头孔、黑卡）：每个像素各算一回，黑卡、孔边的亮暗交界利落。原来按 128×64 段的顶点插值，交界糊开约 3°，比色散分开红蓝两路的角度还宽
function cloth(B) {
  const n = B.cards.length, dir = k => new THREE.Vector3(...k).normalize(), lobe = ([k, b, p, b2 = 0, p2 = 1]) => [dir(k), new THREE.Vector4(b, p, b2, p2)];
  const [kD, kL] = lobe(B.key), [fD, fL] = lobe(B.fill);
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, defines: { NC: n },
    uniforms: { tint: { value: new THREE.Color(1, 1, 1) }, warm: { value: new THREE.Vector3(...B.warm) }, wf: { value: new THREE.Vector2(B.wall, B.foot) },
      kD: { value: kD }, kL: { value: kL }, fD: { value: fD }, fL: { value: fL }, lens: { value: new THREE.Vector3(...B.lens) },
      cards: { value: B.cards.map(c => new THREE.Vector4(...c)) }, cardK: { value: B.cards.map(c => c[4]) } },
    vertexShader: 'varying vec3 vd; void main() { vd = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint, warm, kD, fD, lens; uniform vec2 wf; uniform vec4 kL, fL, cards[NC]; uniform float cardK[NC]; varying vec3 vd;
      float lobe(vec3 v, vec3 k, vec4 L) { float d = max(1e-6, dot(v, k)); return L.x * pow(d, L.y) + L.z * pow(d, L.w); }
      void main() {
        vec3 v = normalize(vd); float a = degrees(acos(clamp(v.z, -1.0, 1.0))), az = degrees(atan(v.y, v.x));
        float m = (wf.y + (1.0 - wf.y) * smoothstep(0.0, 50.0, 90.0 - a)) * (lens.z + (1.0 - lens.z) * smoothstep(lens.x - lens.y, lens.x + lens.y, a));
        for (int i = 0; i < NC; i++) { vec4 c = cards[i]; float dz = mod(az - c.x + 540.0, 360.0) - 180.0;
          m *= 1.0 - (1.0 - cardK[i]) * smoothstep(-1.0, 1.0, c.z - abs(dz) * sin(radians(a))) * smoothstep(-1.0, 1.0, c.w - abs(90.0 - a - c.y)); }
        gl_FragColor = vec4(tint * m * (wf.x + warm * lobe(v, kD, kL) + lobe(v, fD, fL)), 1.0);
      }` });
  mat.color = mat.uniforms.tint.value;   // 整间曝光（gain）照别的件一样乘在它上面
  return new THREE.Mesh(new THREE.SphereGeometry(99, 64, 32, 0, 2 * Math.PI, 0, Math.PI / 2).rotateX(Math.PI / 2), mat);
}

// 裸石页的拍照棚：柔光箱（box）。镜头那个孔就在棚里，不另开遮挡
export async function photo(renderer, center, room = SOFT) {
  return studio(renderer, center, { box: room, sharpOnly: true });
}

// 泛光取亮：UnrealBloomPass 原来按亮度（绿占七成权重）挑哪儿过门槛，色散劈开的一个灯点哪一色先过线就晕成哪一色的圈。
//   镜头里的眩光是整幅光一起散开，不挑颜色：三通道里最亮的那个过线（白光跟按亮度一样）。cap 给了，过亮的先按它压住，再亮也只晕一小圈、不成雾
// 晕多大照真镜头：衍射斑 1.22λN，f/11 约 7 微米，落在页面一个像素里，不用另加核；铺得开的只有杂散光，好的镀膜镜头总共 1.5%–3%
//   （ISO 9358 的 veiling glare；Kondo 1982，Opt. Eng. 21:343；SPIE 467，1984，35 mm 镜头 ≤1.5% 算很好）；
//   曝光到没有一处过曝时，杂光低于 8 位，看不见（Talvala 等 2007，SIGGRAPH，Veiling Glare in HDR Imaging）。
//   所以只有超出门槛的那一截晕（v − 门槛，色相照源），晕多大跟它多亮成正比、过门槛不跳：过线就整个像素放进去时，刚过门槛的一整片
//   跟远超门槛的一粒晕得一样多，成片饱和的晕彩、长光路里的橙红一过线就整片晕开。总量 2%，照幂律拖尾（约 r^−2.5，半径每大 3 倍能量剩 0.58）
//   分到五级（等效高斯半径约 4、14、40、104、257 个像素）。VEIL 是五级各晕出去源光的几成，除掉合成时乘的 3 和页面的 strength，各页同一只镜头
const VEIL = [0.009, 0.005, 0.003, 0.0017, 0.001];
// 紫外灯那两间（bloom.eye(true)）：照的是黑屋里人眼看荧光，眼睛自己的杂光比镜头大得多，晕照「眼里那圈晕」调：
//   过门槛就整个像素放进去，五级权重 EYE（一半在 5.5 像素内、九成在 18 像素内），门槛、强度页面上另给
const EYE = [1, 0.2, 0.03, 0.01, 0];
export function flare(bloom, cap) {
  const f = bloom.materialHighPassFilter, c = bloom.compositeMaterial, k = (cap ?? 1e4).toFixed(1);
  f.uniforms.eye = { value: 0 };
  f.fragmentShader = f.fragmentShader.replace('uniform float luminosityThreshold;', 'uniform float luminosityThreshold;\nuniform float eye;')
    .replace('float v = luminance( texel.xyz );', `float v = max( texel.r, max( texel.g, texel.b ) ); texel.rgb *= eye > 0.5 ? ${cap ? `min(1.0, ${k} / max(v, 1e-4))` : '1.0'} : max(0.0, min(v, ${k}) - luminosityThreshold) / max(v, 1e-4);`);
  c.fragmentShader = c.fragmentShader.replace('return mix( factor, mirrorFactor, bloomRadius );', 'return factor;');
  bloom.eye = on => { f.uniforms.eye.value = on ? 1 : 0; c.uniforms.bloomFactors.value = on ? EYE : VEIL.map(p => p / (3 * bloom.strength)); };
  bloom.eye(false);
  return bloom;
}
export function velvet(size = 60) {
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(...VELVET), roughness: 1, specularIntensity: 0, sheen: 0.3, sheenColor: new THREE.Color(0.06, 0.06, 0.07), sheenRoughness: 0.35 }));
}

// 和 kit.py 的 camera_fit 一样：从前下方 elev 度往下看，竖幅 4:5 装得下宽 wx、深 wy 的作品。
export function cameraFit(camera, wx, wy, targetZ, elev = 55, lens = 100, margin = [1.22, 1.3]) {
  const e = elev * Math.PI / 180, dist = Math.max(wx * margin[0] / 0.8, wy * Math.sin(e) * margin[1]) * lens / 36;
  camera.fov = 2 * Math.atan(18 / lens) * 180 / Math.PI;   // 竖幅：36mm 底片落在竖边上
  camera.up.set(0, 0, 1);
  camera.position.set(0, -Math.cos(e) * dist, targetZ + Math.sin(e) * dist);
  camera.lookAt(0, 0, targetZ);
  camera.updateProjectionMatrix();
  return new THREE.Vector3(0, 0, targetZ);
}

// 一页里把几间棚都搭好，给回 envFor(g, cut)：这颗石头进哪间。规矩照宝石册那一套，花册用，石头不管摆在哪页都进同一间：
//   蛋面：数据里写 room: bright / clear 的进亮棚 / 亮棚透光那半边；带星光猫眼丝的进 silk（眼和星取 star，身子取 ring），幽灵的跟别的透明圆顶一样垫灯箱（glass）；乳的糖塔进带环形灯那间（ring），透明的糖塔跟透明的圆顶一样底下垫灯箱（glass：暗棚里透过去是黑，小图上一团黑），
//   光滑的圆顶（蛋面、圆蛋面、葡萄状）进交叉偏振那间（pol）：环形灯套在相机方向上，在光滑圆顶上永远映在正中、跟主灯那个点叠成一对，石头歪也挪不开，偏振片把这圈反光滤掉、身子照旧被它托亮；糖塔的刻面把它打散成几个小白点。
//   刻面：room: dark 的进暗场；其余进打火彩的刻面棚（刻面的着色器不画月光，刻面的长石就是一颗透明的彩色石头）。
// elev 是相机仰角（环形灯套在相机方向上）。
// 普通蛋面把雾拉到零也不换棚。透光料和月光石保留照雾、游彩的灯，平底另垫漫射灯板。
// 其余透明圆顶始终在玻璃棚用白卡。特殊包体、星线、雕花和糖塔各走自己的光路。
export const plainDome = (g, cut = g.cut) => /^(round-)?cabochon$/.test(cut) && !g.body && !g.opaque &&
  !g.rose && !g.grape && !g.sugar && !g.zones && !g.phantom && !g.rutile && !g.vein &&
  !(g.silk?.fill > 0) && g.book !== 'ice' && (!g.phen || g.phen === 'adularescence');
export function dome(g, cut = g.cut) {
  if (plainDome(g, cut)) return g.room === 'clear' || g.phen ? 'pol' : 'glass';
  return g.body || g.phen || g.haze && !g.autoHaze ? 'pol' : 'glass';
}
export const useCabRoom = (g, cut) => g.room === 'clear' ? cut === 'sugarloaf' || dome(g, cut) !== 'glass' : g.room === 'bright' || g.room === 'side';
// 欧泊色层看一块长柔光。灯位相对镜头固定，册子的镜头比裸石低 22°。
export function opalRoom(renderer, center, elev) {
  const opKey = new THREE.Vector3(-3, 8, 38).applyAxisAngle(new THREE.Vector3(1, 0, 0), (90 - elev) * Math.PI / 180);
  const gloss = { cap: 0, fade: [0, 30], strip: [opKey.toArray(), 90, 200, 0, 1.2], feather: 0.9, floor: [0, 10, 40] };
  // 变彩只采原始环境图，省去预滤和球谐读回。第一次真用到欧泊才拍，换种子、拉杆都复用。
  const lit = new Map();
  let lam;
  return base => {
    if (!lit.has(base)) {
      lam ??= studioCube(renderer, center, { tent: 'gloss', elev, book: { gloss } }).rt.texture;
      lit.set(base, { ...base, opKey, lam });
    }
    return lit.get(base);
  };
}
// 先按用料准备灯光，建花头时同步取同一套贴图。共用的棚、依赖和正在制作的贴图都只建一次。
function roomName(g, cut) {
  if (!/cabochon|sugarloaf/.test(cut)) return g.room === 'dark' ? 'dark' : 'facet';
  const d = dome(g, cut);
  if (g.book === 'ice' && (g.room === 'clear' || d === 'glass')) return g.rutile ? 'rut' : 'ice';
  if (useCabRoom(g, cut)) return g.room;
  if (g.silk?.fill > 0 && !g.silk.fluid) return 'silk';
  if (d === 'pol' && cut === 'sugarloaf') return 'ring';
  return d === 'pol' && g.phen === 'adularescence' && !g.stack ? 'polw' : d;
}

export function rooms(renderer, center = new THREE.Vector3(), elev = 68) {
  const cache = new Map(), ready = new Map(), op = opalRoom(renderer, center, elev);
  const sug = [new Map(), new Map()];
  const make = options => studio(renderer, center, { ...options, sharpOnly: true });
  const tent = name => make({ tent: name, elev });
  async function build(name) {
    switch (name) {
      case 'facet': return make({});
      case 'dark': return make({ dark: true });
      case 'pol': return polOf(await get('ring'), await get('fill'));
      case 'polw': return { ...await get('pol'), lam: (await make({ tent:'ring', elev, dim:WHITE_LAM })).sharp };
      case 'silk': {
        const star = await make({ tent:'star', elev, silk:true });
        const side = await make({ tent:'side', elev, book:{ side:{ ...EYE_LAM, key:silkKey(elev) } } });
        return { ...silkOf(star, await get('ring')), lam: side.sharp };
      }
      case 'side': return sideOf(await tent('side'), await get('ring'));
      case 'ice': case 'rut': case 'sugar':
        return make({ tent:'gloss', elev, book:{ gloss:DARKB[name] } });
      default: return tent(name);
    }
  }
  function get(name) {
    if (!cache.has(name)) cache.set(name, build(name).then(env => {
      ready.set(name, env);
      return env;
    }, err => {
      cache.delete(name);
      throw err;
    }));
    return cache.get(name);
  }
  function envFor(g, cut = g.cut) {
    const e = ready.get(roomName(g, cut));
    if (!e) throw new Error('尚未准备光照 ' + cut);
    if (g.phen === 'opal') return op(e);
    if (cut !== 'sugarloaf') return e;
    const m = sug[+!!g.body];
    if (!m.has(e)) m.set(e, sugarOf(e, ready.get('sugar'), elev, !!g.body));
    return m.get(e);
  }
  envFor.prepare = async (g, cut = g.cut) => {
    await get(roomName(g, cut));
    if (cut === 'sugarloaf' && g.phen !== 'opal') await get('sugar');
    return envFor(g, cut);
  };
  return envFor;
}
