# 宝石花工坊

[打开工坊](https://eridanus-multiverse.github.io/Gemstone-Workshop/) · [更新日志](CHANGELOG.md) · [和 AI 一起玩](#和-ai-一起玩) · [做纪念卡](#做纪念卡) · [本地运行](#怎么跑起来)

[![宝石花工坊](docs/img/hero.png)](https://eridanus-multiverse.github.io/Gemstone-Workshop/)

> **12 月 24 日更新**　268 种宝石，736 个颜色，61 种切工，9 款纪念卡。打开[蓝光月光石](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html?p=moonstone&sel=moonstone)，点「换一颗」看看光落在哪里。挑到喜欢的那颗，复制完整配方就能留住它。旧链接有几处变化，见[要留意的地方](#要留意的地方)。[查看更新日志](CHANGELOG.md)

想送给一个人一颗宝石，你会选什么颜色？

- 🌷 **[自己玩](https://eridanus-multiverse.github.io/Gemstone-Workshop/)**　打开[宝石册](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html)挑颗宝石，逛逛[花册](https://eridanus-multiverse.github.io/Gemstone-Workshop/flowers.html)，或做一张[双面纪念卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html)。
- 🤖 **让 AI 送你一颗**　把[这个仓库的链接](https://github.com/Eridanus-Multiverse/Gemstone-Workshop)发给 AI，附上一句「请读 README，帮我选一颗宝石，挑好卡片款式和配色，把裸石和纪念卡的链接都发给我。」

**AI 打不开链接？** 在[工坊首页](https://eridanus-multiverse.github.io/Gemstone-Workshop/)底部点「复制玩法」，或把[纯文字玩法](https://eridanus-multiverse.github.io/Gemstone-Workshop/llms.txt)全文贴进聊天框。

从[这颗紫尖晶](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=紫尖晶，长春花形，7毫米，深浅0.68)开始，拖动看看石头转过光源时的颜色，再把它放进[雾紫格纸卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=F&tone=light&r=紫尖晶，长春花形，7毫米，深浅0.68)。也可以去花册挑一朵花。11 种花有 12 款造型，铃兰还可以用珍珠做花铃。换一换花瓣用的宝石，看它从花苞慢慢开到盛放。

工坊在支持 WebGL2 的现代浏览器里运行，手机和电脑都可以试，不用安装。喜欢的作品可以分享链接、下载透明 PNG 或双面纪念卡。裸石还可以导出 GLB 模型。

A browser-based gemstone customizer, flower gallery and keepsake card maker built with Three.js and WebGL2.

## 和 AI 一起玩

**AI 不用访问网站也能写出成品链接。** [纯文字玩法](https://eridanus-multiverse.github.io/Gemstone-Workshop/llms.txt)里有可选的宝石、切工、卡片款式和两个网址模板。把它贴给 AI，再说说你想收到什么。

> 想请你送我一颗像傍晚第一盏灯的宝石。材质、颜色深浅、切工、大小和卡片样式都由你定。给我一行中文配方、裸石和纪念卡的链接，在卡背署上你的名字，再写一句赠言。

比如 AI 选了 `紫尖晶，长春花形，7毫米，深浅0.68`，把配方填入 `r`，署名填入 `by`，赠言填入 `msg`。[裸石链接](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=紫尖晶，长春花形，7毫米，深浅0.68&by=你的AI&msg=给你留一盏傍晚的灯。)和[纪念卡链接](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=F&tone=light&r=紫尖晶，长春花形，7毫米，深浅0.68&by=你的AI&msg=给你留一盏傍晚的灯。)都带上相同的三项，卡片再用 `design=F` 和 `tone=light` 选好雾紫格纸。

如果配方里还没有编号，支持编号的宝石会根据这三项确定光彩和纹理。喜欢哪一颗，就在裸石页点「复制配方」，保留其中的「种子」和数字。分享链接时，拿到链接的人都能看到署名和赠言。

**你点开链接时，浏览器才会按配方画出 3D 宝石。** 如果你的设备也没联网，先存下配方和链接，等联网后再打开。想换颜色，接着告诉 AI「保留切工，把紫色调浅一点」就好。

- **用工具看成品**　能读取网页文字的工具可以查规则。要实际转动、预览或导出，还要有能运行 WebGL2 的浏览器和相应的操作权限。聊天窗口内的链接预览可能只显示站点封面。
- **分享配方**　用程序生成链接时对参数值做一次 URL 编码。切工选项因宝石而异，打开后可以核对页面读回的品种和未识别提示。

更多示例见[配方说明](docs/recipe.md)。使用 Linux、Python 3 和 Chrome 或 Chromium 的命令行 Agent 可参考 [tools/gem.py](tools/gem.py) 里的裸石、花朵截图示例。

## 能定制什么

用手机打开[宝石册](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html?p=beryl&sel=morganite)，选一颗宝石就能放大。滚动调色台时，预览一直可见。点左右箭头比较同一家族的颜色，切回来时，每颗石头都记得自己的设置。拖动宝石可以转动它，双击回正，点「取消选择」回到刚才浏览的位置。

- **种与颜色**　可选 **268 种宝石、736 个颜色**。从[黑曜石](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html?p=obsidian&sel=obsidian)的金色、银色和彩虹光泽，到[欧泊](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html?p=opal&sel=white-opal)随角度变化的彩斑，都可以转动细看。
- **配方里的名字**　「紫水晶」和「紫色水晶」都能认。写「欧泊」会选中带变彩的白欧泊，喜欢橙红色的那颗请写「火欧泊」。想试试不规则的珍珠，可以写 `巴洛克珍珠` 或 `南洋白珠，客旭`。
- **光彩和纹理**　其中 **214 个颜色**支持「换一颗」。比如[蓝光月光石](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=蓝光月光石，蛋面，种子2718)的光会落在不同位置，[海纹石](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=海纹石，蛋面，种子42)的水波纹也会变。
- **深浅与品级**：可在现实浓度区间内连续调节，跨界时自动切换品种名（如粉色蓝宝石 → 红宝石、绿色绿柱石 → 祖母绿）或商业品级（如 D 色、矢车菊蓝、皇家蓝、鸽血红；合成刚玉不显示商业品级）。
- **切工**　共 61 种，包括 47 种通用刻面、5 种钻石专用切工、7 种蛋面、葡萄状和磨顶。试着把同一颗海蓝宝切成[风筝形](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=海蓝宝，风筝形，8毫米)，再看看[磨顶](https://eridanus-multiverse.github.io/Gemstone-Workshop/stone.html?r=海蓝宝，磨顶，8毫米)的圆弧和亭部刻面。每种材料能选的切工不同，详见[切工词表](docs/recipe.md)。
- **大小**：按长边毫米数设定，克拉数根据真实三维几何体积 × 比重 ÷ 0.2 实时换算；石头在画面里保持构图大小，但内部光程按真实毫米数缩放，大石更浓、小石更淡。
- **处理**：支持坦桑石（有烧 / 无烧）、刚玉（红宝石支持有烧 / 无烧 / 铅玻璃充填 / 焰熔法合成，其余大部分刚玉支持有烧 / 无烧 / 焰熔法合成，双色蓝宝石支持有烧 / 无烧，星光红蓝宝石不可切换）、祖母绿（注油 轻/中/重 / 无油）、白钻（未处理 / 裂隙充填）与神秘托帕石（镀膜）。小卡按 AGTA 单字母代码标注（宝石册小图底下不写处理，只在挑选台与小卡上显示）。
- **包裹体与体色结构**：支持调节「体」（玻璃体 → 冰体 → 奶油体散射）、「丝」（无烧完整细短针 / 加热断丝、发晶金红石针数、幽灵水晶层数）、「裂隙」（刻面透明石可调，区分开放、注油、玻璃充填三种层折射率），以及焰熔法合成的弯曲生长纹与气泡、分色（条带、芯皮、条纹）、日长石闪片、青金石黄铁矿粒、玉石/玛瑙纹样等。
- **查看环境**（宝石册内）：支持长波（365 nm）/ 短波（254 nm）紫外灯荧光与磷光预览，以及变色宝石从烛光（1900K）到日光（6500K）的色温切换。

## 怎么跑起来

`web/` 是纯静态网页，无需打包或安装依赖，用任意静态文件服务器即可运行：

```bash
python3 -m http.server -d web
```

然后在浏览器打开：

- `http://localhost:8000/book.html` — **宝石册**：按种浏览全部宝石，挑选切工、处理、大小、体、丝与分色，点击「取出这颗」进入裸石页。
- `http://localhost:8000/stone.html?r=坦桑石，长春花形` — **裸石页**：放大查看单颗裸石、拖动倾斜观察、查看参数小卡、复制配方、导出透明底 PNG 或 GLB 模型。
- `http://localhost:8000/flowers.html` — **花册**：十一种宝石做的花，从花苞、半开到全开，点一朵它慢慢开。
- `http://localhost:8000/card.html?design=F&tone=light&r=紫尖晶，长春花形` — **纪念卡**，可换成 A、B、C、E、F、G、H、I、J 九种款式，配色可选 `dark` 或 `light`。
- `http://localhost:8000/embed.html` — **活石头示例**：展示 `<gem-stone>` 元素在普通网页里的多颗混排与静态缩略图用法。

> 需要支持 ES Import Maps、JSON Import Attributes（`with { type: 'json' }`）和 WebGL2 的现代浏览器。不要直接用 `file://` 双击打开。

## 做纪念卡

在首页、宝石册、裸石页或花册选择「做纪念卡」。可以拖动宝石或花朵，调整主体大小，填上署名、日期、赠言，再翻面或放大查看。正反面使用同一配色。可单独保存 2160 × 2700 的 PNG，或用一个 ZIP 打包两面。裸石仍可下载 GLB。复制的链接会带上署名和赠言。

浅色卡纸会为摩根石、海蓝宝等浅色刻面宝石补光，减少暗面发灰。试试同一颗摩根石的[黑卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=dark&r=摩根石，祖母绿切，7毫米)和[白卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=light&r=摩根石，祖母绿切，7毫米)。切换纸色会保留宝石的角度和配方。

| 款式 | 深色 | 浅色 |
| --- | --- | --- |
| A 双线烫金 | 黑金 | 白金 |
| B 复古博物 | 墨绿 | 羊皮纸 |
| C 现代画廊 | 深蓝 | 棉白 |
| E 法式缎带 | 黑樱桃 | 粉白 |
| F 格纸手帐 | 暮藤 | 雾紫 |
| G 包石纸 | 墨纸 | 白纸 |
| H 明信片 | 松烟 | 奶油 |
| I 花笺 | 磁青 | 宣纸 |
| J 光路图 | 墨褐 | 书页 |

例如 [西瓜碧玺 · 羊皮纸](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?r=西瓜碧玺，长阶梯&design=B&tone=light) 和 [樱花 · 雾紫](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?f=sakura&design=F&tone=light)。原有配方链接仍可用。未注明的处理方式显示为「未记录」。深色纸上的刻面彩光默认关闭，有可追踪的刻面时可开启，在空白处拖动换灯。

开发时，作品字段由 `web/card-data.js` 组装，`web/cards/print.js` 在 400 × 500 坐标中排版，`web/cards/studio.js` 管理预览、分享和导出。WebP 底图只包含纸纹与固定装饰，A、C 两面共用底图。字体 Cormorant Garamond 和 Great Vibes 的许可证在 `web/fonts/`。

## 挑完得到什么

1. **一行配方**：人和 AI 都可以写的中文配方。它记录宝石和切磨参数，角度和灯光等展示设置由分享链接另存，详见 [docs/recipe.md](docs/recipe.md)。
2. **裸石页**：带参数小卡（品种品级、切工、尺寸与克拉、处理及 AGTA 单字母代码、折射率/色散/双折射/硬度/比重/产地）的独立展示页 `web/stone.html?r=<配方>`。
3. **活石头组件**：自定义元素 `<gem-stone>`，把同一颗石头原样嵌进任何前端页面，详见 [docs/element.md](docs/element.md)。
4. **透明底 PNG**：在裸石页点「存图」或调用 `element.toBlob(1024)`，输出 1024×1024、石头占画面八成的透明底 PNG。
5. **三维模型文件（`.glb`）**：在裸石页点「存模型」或调用 `element.toGLB()`，导出单位为米的 glTF 2.0 二进制模型，带真实几何、折射率、色散、体积吸收（镀膜石另带 `KHR_materials_iridescence`），配方与整份宝石数据写入节点 `extras`，详见 [docs/element.md](docs/element.md#toglb)。

## 嵌进自己网页的最短写法

把 `web/` 里的相关模块与 `vendor/three/` 部署到你的静态目录后，引入 importmap 和 `gem-stone.js` 即可：

```html
<script type="importmap">
  { "imports": { "three": "./vendor/three/three.module.js", "three/addons/": "./vendor/three/addons/" } }
</script>
<script type="module" src="./gem-stone.js"></script>

<gem-stone recipe="坦桑石，长春花形" style="width: 320px; height: 320px"></gem-stone>
```

全页的 `<gem-stone>` 共用一个 WebGL 上下文。默认静止。可以拖着翻到背面，松手保留角度，快甩有惯性，双击回到正面。加 `spin` 才会自转，加 `still` 则只画一帧且不可拖动。更多属性、事件与导出方法见 [docs/element.md](docs/element.md)。

### 宝石册的色样

每页只有选中的一颗实时渲染。其余颜色从 `web/stills/` 加载，选过的石头留在最后的姿势和颜色。切工小图随配方按需拍摄。选中时深浅滑杆只改这一颗，取消选择后可调整整页。

色样取自 [web/book-view.js](web/book-view.js) 的默认日光画面。更新材质或灯光后，可以在本地服务器上运行 `node tools/check-rendering.cjs http://localhost:8000/` 与 `node tools/check-cards.cjs http://localhost:8000/` 检查渲染和出卡。两个检查脚本需要 Playwright 和 Chromium，可用 `CHROME_PATH` 指定浏览器路径。

## 配方例子

用逗号或空格分隔，词序随意：

```text
坦桑石，长春花形
矢车菊蓝蓝宝石，梅花形，亭部星，体0.4
皇家蓝蓝宝石，椭圆，深浅0.731，体0.4，丝0.6
祖母绿，无油，裂隙0.5
红宝石，铅玻璃充填
神秘托帕石
星光蓝宝石，蛋面，8 毫米
巴西亚历山大变石，祖母绿切，最浅
坦桑石，长春花形，无烧，6.26 毫米
```

完整词表、切工限制与报错行为见 [docs/recipe.md](docs/recipe.md)。

## 渲染画法

在普通日光下，制卡页和宝石册分别控制刻面上的灯箱倒影和内部折射光，减少迎灯时整块切面泛白。透明糖塔与幽灵水晶有独立的高光、底光处理。不同页面的棚灯和相机位置仍有差别。

- **刻面石**：在片元着色器里按真实多面体几何（含等距同角阶梯切与凹面模型切工）逐次追踪折射、全反射与菲涅耳反射，沿光程按比尔-朗伯定律做体色吸收与三轴多色性衰减；色散按柯西公式与 CIE/sRGB 有效 RGB 波长计算真实物理折射率，高色散宝石（`disp > 0.15`）自动分份追踪；双折射达到 `0.018` 以上时按单轴晶波法线面拆分寻常光与非常光两束；叠加日光下铬红荧光、裂隙薄层（开放 / 注油 / 充填）、针状丝（无烧细短针与加热断丝）、焰熔法合成弯曲生长纹与气泡，以及神秘托帕石亭部的钛 + 二氧化钛双层薄膜干涉。
- **蛋面与珍珠**：蛋面另有一套解析曲面着色器（半椭球、糖塔、葡萄状、水滴、马眼、垫形、双凸和磨顶），计算体散射、抛光底（配白底座）与磨砂底反射、月光石/拉长石的薄片干涉、猫眼/星光管状反射（含四射斜交星光与抗锯齿线宽）及内部纹样；珍珠另有基于珍珠层布拉格干涉与球谐辐照度的独立着色器。
- **相机、摄影棚与抗锯齿**：全站统一使用 **Khronos PBR Neutral** 色调映射（保留高饱和宝石色相），按宝石品类与页面分设多套摄影棚（含像素级柔光箱、阶梯切棚、条灯蛋面棚与宝石册暗石头变体），泛光按三通道最大值取亮，常规画面仅对超出门槛的部分施加总量 2% 的真镜头杂散光幂律权重（紫外荧光模式保留人眼眩光权重）；带后期合成器的页面采用亮度加权 MSAA 解析，宝石册和裸石拖动时自适应缩放，静止后按设备像素比逐帧抗锯齿（触屏最高 3 倍）。裸石累积 8 帧，宝石册在桌面累积 16 帧、触屏交互时累积 8 帧，完成后停止绘制。详见 [docs/studio.md](docs/studio.md) 与 [docs/element.md](docs/element.md)。

## 数据来源

宝石的光学常数（折射率、色散、双折射）、比重、硬度、荧光读数及现实颜色与深浅范围，均依据宝石学公开参考资料整理。已核出处与尚未逐条溯源的范围见 [docs/sources.md](docs/sources.md)。

数据结构与新增宝石的方法见 [docs/data.md](docs/data.md)。

## 要留意的地方

- **旧链接里有两个名字换了指向**　配方写「欧泊」现在选中带变彩的白欧泊，想要原来那颗橙红色的，写「火欧泊」或「火蛋白石」。「橙色尖晶石」现在选中火焰尖晶，想要原来的红色，写「红尖晶」。
- **没写编号的旧链接会变一次**　支持编号的宝石，旧链接的配方里如果没有「种子」，12 月 24 日更新后第一次打开时，光彩或花纹可能跟以前不一样。工坊会用配方、署名和赠言算出一个固定编号，写回地址栏，之后再打开都是同一颗。想留住眼前这颗，在裸石页点「复制配方」，连「种子」和数字一起存下。
- **署名和赠言谁都看得见**　纪念卡和裸石链接里带着署名和赠言，拿到链接的人都能读到，别写真名、地址、电话这类隐私。
- **刚更新时先刷新**　新版上线后的几分钟里，浏览器可能还留着旧文件。新石头、新切工或新卡片打不开时，刷新页面，或者等几分钟再试。

## 目前做不到的与还不像的地方

如实说明当前版本的边界，不夸大效果：

- **视觉与更多处理仍在完善**：透明光滑圆顶蛋面现采用抛光底配白底座、抠图置于黑底上，无色的白水晶透过去看见的是底座的白，会读成一颗干净的白珠子而非「无色透明」（要读出无色透明需页面上铺设与四周相连的真实底衬，属页面铺底范畴）；扩散、辐照切换等更多处理选项**待补**；数据里祖母绿的 `garden` 字段目前仍为预留（裂隙与注油已接入，完整花园晶体包体待补）。
- **三维模型导出的表达边界**：glTF 无法表达的雾（`haze`）、丝（`silk` / `rutile` / `phantom`）、裂隙（`fiss`）、合成生长纹与气泡、闪片（`glitter`）、星光、猫眼、月光/拉长石晕彩、变色、多色性、荧光只原样写入节点 `extras`，别家渲染器看不到；体积吸收按三轴均值导出；镀膜石仅导出二氧化钛层的 `KHR_materials_iridescence`，底层钛金属吸收层无法写入该扩展，因此外部渲染器里比网页里淡；Blender 5.2 的 Principled BSDF 导入器未接入 `KHR_materials_dispersion` 色散扩展。
- **部分切工与品级局限**：葡萄牙切（`portuguese`）因亭部反光结构问题暂未开放选用；品级名称目前仅取决于深浅浓度，暂未随尺寸变化联动。
- **一行配方未覆盖分色细节**：分色石头的纹样类型、各段配色、分界位置与晕开度可在宝石册调色台编辑，但目前还不写入一行配方。
- **光学模型的近似**：双折射在 `biref ≥ 0.018` 的刻面石上拆分为寻常光与非常光两束（二轴晶按单轴近似，反射时不发生两束互转，不模拟偏振态耦合）；发晶可以选刻面、蛋面或圆蛋面。裂隙的可用范围随材质和切工而变。
- **晶质欧泊的轮廓**：透明的晶质欧泊在黑底上几乎看不出石头的外形，只看得见彩斑，还在修。

## 文档

- [更新日志](CHANGELOG.md) — 按日期查看新宝石、玩法和修复记录
- [docs/recipe.md](docs/recipe.md) — 配方完整语法、词表与解析规则
- [docs/data.md](docs/data.md) — `web/gems.json` 字段说明与新增宝石指南
- [docs/element.md](docs/element.md) — `<gem-stone>` 自定义元素 API、抗锯齿、自适应分辨率与无障碍说明
- [docs/studio.md](docs/studio.md) — 摄影棚房间体系、色调映射、物理火彩与泛光说明
- [docs/sources.md](docs/sources.md) — 宝石学参数、切工、颜色与光学模型的数据出处清单

## 许可证

本仓库用两份许可证：

- 程序代码采用 [MIT 许可证](LICENSE)：渲染引擎、各个页面、命令行工具、构建脚本，以及宝石数据 `web/gems.json`。
- 设计和内容采用 [CC BY-NC-SA 4.0](LICENSE-CONTENT.md)：可以转载、可以改，但要署名、不能商用，改过的也要用同样的许可证分享。包括切工设计 `web/cuts/`，宝石花设计 `web/flower.js`、`web/lily.js`，纪念卡的设计和小饰 `web/card.html`、`web/svg/`，图片 `web/share/`、`docs/img/`，以及 `docs/` 下的文档文字。
- 内置的 [three.js](web/vendor/three/LICENSE) 采用 MIT 许可证。
- 网页里的中文字体切自 Noto Serif CJK（和思源宋体同源），采用 [SIL OFL 1.1](web/fonts/OFL.txt) 许可证。

Code is MIT. The designs and content listed in [LICENSE-CONTENT.md](LICENSE-CONTENT.md) are CC BY-NC-SA 4.0.
