# `<gem-stone>` 活石头组件说明

`web/gem-stone.js` 注册了一个自定义 HTML 元素 `<gem-stone>`，把裸石页里那颗实时渲染、可拖动观察的宝石封装成一个可直接嵌进任何网页的组件：同一套柔光箱/暗屋/蛋面摄影棚、同样的默认静止姿势、自由转动和双击复位。需要慢速自转时写 `<gem-stone spin>`。

可打开 `web/embed.html` 查看多颗活石头与静态缩略图的完整示例。

---

## 引入与最短用法

`web/gem-stone.js` 是标准 ES Module，依赖 `three` 和 `three/addons/`（内部模块用到 `ConvexHull.js` 与 `LightProbeGenerator.js`，调用 `toGLB()` 时才按需加载 `GLTFExporter.js`），并通过 JSON Import Attributes 加载 `web/gems.json`。

在静态网页中通过 `importmap` 引入：

```html
<script type="importmap">
  {
    "imports": {
      "three": "./vendor/three/three.module.js",
      "three/addons/": "./vendor/three/addons/"
    }
  }
</script>
<script type="module" src="./gem-stone.js"></script>

<gem-stone
  recipe="坦桑石，长春花形"
  style="width: 320px; height: 320px"
></gem-stone>
```

> 须在 HTTP 静态服务下运行，且浏览器需支持 Import Maps、JSON Import Attributes 与 WebGL2。

### 默认样式与无障碍

- 组件使用开放式 Shadow DOM，默认 `:host` 为 `display: block; position: relative; width: 300px; height: 300px; touch-action: none;`；设置 `still` 时 `touch-action` 切回 `auto`，不拦截页面滚动。
- 可直接用外部 CSS 控制宽高，`ResizeObserver` 会自动跟随重绘，静止时使用设备像素比，触屏设备（`pointer: coarse`）最高为 `3`。
- 挂载时若未手动写 `role`，会自动补充 `role="img"`；宝石建好后会自动写入 `aria-label`（如 `"坦桑石，长春花形"`）。

---

## HTML 属性

组件监听以下 6 个属性（`observedAttributes`），运行时修改均会生效：

| 属性 | 类型 / 格式 | 默认值 | 说明 |
|---|---|---|---|
| `recipe` | 一行配方字符串（见 [recipe.md](recipe.md)） | 空（取宝石库第一颗，当前为白钻） | 指定宝石品种、切工、大小、深浅、处理、体、丝。修改会异步重建宝石，新石头就绪前保留旧画面不闪烁 |
| `background` | CSS 颜色字符串（凡 `THREE.Color` 接受的写法，如 `#000`、`#010204`） | 不写或空串（**透明底**） | 设置画布背景色；留空时保持透明底，可直接叠在任意页面背景上 |
| `spin` | 布尔属性（存在即生效） | 未设置 | 默认静止可拖。加上后慢速自转，拖动时暂停。设置 `still` 或系统要求减少动态时停转 |
| `still` | 布尔属性（存在即生效） | 未设置 | 静态模式：只画一帧就停，不自转、不可拖动；仅在尺寸或属性变化时重画。适合列表和小图 |
| `eager` | 布尔属性 | 未设置 | 在元素有尺寸、标签页可见时，即使元素在视口外也绘制首帧并触发 `load`。适用于纪念卡等需要首帧才能工作的页面。之后仍按可见性调度 |
| `tilt` | `"rx,ry"`（单位度，逗号分隔，如 `"0,0"` 或 `"-5,-5"`） | 该切工的默认静止姿势 `REST` | 相对台面朝人（正上方）的初始倾斜角。省略时普通刻面石朝左上主灯歪约 7°、无台面放射歪 32°、水滴珠尖朝上竖挂（`-90,0`）、无星光猫眼的光滑圆顶蛋面歪 15°、其余正放 |
| `turn` | 数字字符串（单位度，如 `"30"`） | `"0"` | 在默认方位角基础上绕 z 轴再转多少度（带亭部图案的石头会先叠加 `18°` 以破除镜面对称） |

---

## 实例属性（只读建议）

在 `load` 事件触发之后，可直接从 DOM 元素上读取：

| 属性 | 类型 | 说明 |
|---|---|---|
| `el.gem` | `object` | 合并了种层、颜色层、所选处理与调色覆盖后的完整宝石数据对象 |
| `el.parsed` | `object` | `loose.js` 的 `parse()` 返回值（`{ key, cut, pattern, mm, t, treatment, body, silk, fiss, skipped }`），可读取 `el.parsed.skipped` 检查未识别词 |
| `el.line` | `string` | `loose.js` 的 `format()` 规整后的标准配方字符串 |
| `el.mesh` | `THREE.Mesh \| null` | 当前渲染的 Three.js 网格对象 |
| `el.spin` | `boolean` | 是否设置了 `spin` 属性，实际转动还受 `still` 和减少动态设置约束 |
| `el.still` | `boolean` | getter，返回是否设置了 `still` 属性 |

---

## 事件

### `load`

每次宝石构建完成并绘制出第一帧时触发一次（普通 `Event('load')`）；动态修改 `recipe` 并重建完成后会再次触发。

```js
const stone = document.querySelector('gem-stone');
stone.addEventListener('load', () => {
  console.log('规整配方：', stone.line);
  if (stone.parsed.skipped.length) {
    console.warn('未识别词：', stone.parsed.skipped);
  }
});
```

---

## 方法

### `toBlob(size = 1024)`

```js
const blob = await stone.toBlob(1024);
```

- **返回值**：`Promise<Blob | null>`（石头尚未建好时返回 `null`）。
- **输出内容**：`size × size` 的**透明底 PNG**（`image/png`），石头直径占画布短边的 80%，完整保留调用那一刻的旋转与倾斜姿势。
- 导出时会临时把场景背景置空并在完成后恢复，不影响页面上正在显示的 `background`。

### `toGLB()`

```js
const blob = await stone.toGLB();
```

- **返回值**：`Promise<Blob | null>`（石头尚未建好时返回 `null`；就绪时返回 MIME 类型为 `model/gltf-binary` 的 glTF 2.0 二进制 `Blob`）。
- **按需加载**：调用 `toGLB()` 时才动态 `import('./glb.js')` 及 `GLTFExporter.js`，不导出的页面不加载导出器。
- **坐标系与单位**：一颗石头导出为单一节点、单一网格、单一材质，不受 `<gem-stone>` 当前展示倾斜或旋转姿势影响。单位为**米**（与 `carat.js` 的毫米尺寸和克拉换算使用同一缩放比，如 6.26 毫米对应 `0.00626` 米）；glTF 右手坐标系 **`+Y` 朝上**（台面、穹顶或水滴珠尖朝 `+Y`）、**腰心在原点**（腰或蛋面平底在 `y = 0`）、**腰最长的方向顺着 `X`**。
- **几何**：
  - 刻面与凹面切工（含凸包刻面、折叠花形与长春花形、水滴珠等模型切工）：保留按面拆开的顶点与平面法线，仅导出 `position` 与 `normal`。
  - 水滴蛋面、马眼蛋面、垫形蛋面、双凸蛋面和磨顶沿用显示时的闭合网格，保留轮廓、底面和亭部。
  - 蛋面、糖塔、葡萄状、珍珠：用着色器同一套常数在 JS 中铺成闭合流形网格（每条边正好两个三角形共用、外法线朝外、体积为正）。蛋面/圆蛋面与无底占位蛋面按半轴铺 `96 × 192` 精确半椭球加平底封口（底边拆开保留硬棱法线）；糖塔按 `SUGAR`（`sq: 6, pc: 0.86, h: 1.6`）铺 `64 × 320` 超椭圆网格加平底封口；葡萄状按着色器距离场参数（`R`、`gB`、`nB`、`gK`）沿射线二分铺 `96 × 192` 网格加平底封口；珍珠铺 `96 × 192` 无缝球体（两极单顶点、无退化三角）。
- **材质与扩展**（基于 `THREE.MeshPhysicalMaterial` 导出）：
  - **透明与半透宝石**（非珍珠、非 `opaque`、且配方未将 `body` 拉满到 `1`）：`color` 为纯白、`metalness = 0`、`roughness = 0`（不拿表面粗糙度假装内部雾散射），写出四个扩展：
    - `KHR_materials_transmission`：`transmissionFactor = 1`。
    - `KHR_materials_ior`：`ior` 取该宝石的折射率（`gem.ior` 为数组时取均值，标量双折射石种本身为均值；默认 `1.5` 时 glTF 省略扩展）。
    - `KHR_materials_dispersion`：当 `gem.disp > 0` 且 `ior > 1` 时，`dispersion = 20 / V`，其中阿贝数 $V = (n_d - 1) / (n_F - n_C)$ 由宝石学 B–G 色散（`gem.disp`，686.7–430.8 nm）按 Cauchy 色散公式 $n(\lambda) = A + B/\lambda^2$ 换算到 F–C 间隔（486.1–656.3 nm）：$n_F - n_C = \text{disp} \cdot (486.1^{-2} - 656.3^{-2}) / (430.8^{-2} - 686.7^{-2})$。
    - `KHR_materials_volume`：`thicknessFactor` 与 `attenuationDistance` 均取导出网格全深 $H$（米）；`attenuationColor` 取线性 RGB 透射率 $\exp(-\sigma \cdot H \cdot 100)$（不转 sRGB），其中每厘米吸收系数 $\sigma$ 取着色器当前深浅档的吸收（刻面取 `sigX/sigY/sigZ` 三轴均值，蛋面由 `sigA` 扣除灯箱系数 `deep` 与缩放倍率还原，其余由 `gem.sig` 或 `absorb()` 乘深浅系数 `k` 计算）。
    - `KHR_materials_iridescence` 用于神秘托帕石、镀膜水晶和北极光水钻。材质的 `iridescenceFactor` 为 1，`iridescenceIor` 等于 `coat.n`。两个厚度字段 `iridescenceThicknessMinimum` 和 `iridescenceThicknessMaximum` 以纳米为单位。带编号时，导出材质使用这颗石头在网页上的膜厚范围。标准样使用库里的 `coat.nm`。节点的 `extras.gem` 保留原参数和编号。**注意**：模型里的镀膜只有二氧化钛那层的干涉色，底层的半透钛金属层这个扩展写不了，所以比网页里淡。另注：内置 Three.js r187 的 `GLTFExporter` 在写出该扩展时仍读取已在 r184 标记弃用的 `iridescenceThicknessRange`，导出镀膜石时控制台会出现一条无害弃用警告，不影响导出的 `.glb` 文件内容。
  - **身子不透的宝石**（珍珠、`gem.opaque` 为真、或配方 `body >= 1`）：`transmission = 0`、`metalness = 0`，抛光面 `roughness = 0.1`、珍珠 `roughness = 0.25`；`color` 取色样（`gem.body ?? gem.color ?? gem.pleo?.[0] ?? '#FFFFFF'`）转线性 RGB（珍珠另按深浅做 `c ** k`）写入 `baseColorFactor`；金属光泽的石头（写了 `metal` 的，如黄铁矿、铁陨石）`metalness = 1`，`color` 直接取 `metal.f0`（本来就是线性 RGB，同样按深浅做 `c ** k`），铁陨石的蚀纹不随文件导出；折射率不为 `1.5` 时同样带 `KHR_materials_ior`（若带 `coat` 亦附带 `KHR_materials_iridescence`）。
- **节点 `extras` 字段**（由导出网格节点的 `userData` 写入 glTF `nodes[0].extras`）：
  - `recipe`：规整后的标准配方字符串（同 `el.line`）
  - `gem`：合并后的完整宝石数据对象（雾、丝、闪片、晕彩、变色、多色性、荧光等 glTF 无法直接表达的光学属性原样保留于此）
  - `mm`：`[长, 宽, 高]`（毫米，保留 3 位小数；长宽口径同 `carats()`，高为导出网格 Y 轴全深）
  - `carats`：克拉数（保留 4 位小数）
  - `generator`：`'宝石花工坊'`
  - `iors`（仅双折射或数组 `ior` 时写入）：`[nLo, nHi]` 两个折射率
- **下载为 `.glb` 文件示例**：

```js
const stone = document.querySelector('gem-stone');
stone.addEventListener('load', async () => {
  const blob = await stone.toGLB();
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: 'tanzanite-vinca.glb' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
```

---

## 拖动和复位

没有设置 `still` 时，手指或鼠标可以向任意方向连续转动石头。横着拖过约一个石头的宽度会转半圈，可以翻到亭部和底面。摄影棚固定在世界坐标里。

- 慢拖后松手，保留当前角度。快甩后短暂继续转动，再逐渐停下。双击或双点让正面朝向镜头。
- `tilt` 和 `turn` 给出初始姿势。显式开启 `spin` 后松手会继续自转。
- 组件捕获当前指针。触控时从石头区域拖动转石头，从区域外竖滑页面。

---

## 完整示例：动态切换配方与导出 PNG

```html
<gem-stone id="demo" recipe="红宝石，椭圆" background="#010204" style="width: 280px; height: 280px"></gem-stone>
<button id="swap">换坦桑石</button>
<button id="save">存透明 PNG</button>

<script type="importmap">
  { "imports": { "three": "./vendor/three/three.module.js", "three/addons/": "./vendor/three/addons/" } }
</script>
<script type="module">
  import './gem-stone.js';

  const el = document.querySelector('#demo');
  el.addEventListener('load', () => {
    console.log('已就绪：', el.line);
  });

  document.querySelector('#swap').onclick = () => {
    el.setAttribute('recipe', '坦桑石，长春花形');
  };

  document.querySelector('#save').onclick = async () => {
    const blob = await el.toBlob(1024);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: 'gem.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
</script>
```

---

## 性能机制与显存释放

`<gem-stone>` 在设计上可以直接在一页中放多颗石头，不会耗尽浏览器的 WebGL 上下文配额：

1. **全页共用一个 WebGL 上下文与中性色调映射**：
   - 无论页面上有多少个 `<gem-stone>`，全局只创建一个 `THREE.WebGLRenderer`（开启抗锯齿、透明底与 `NeutralToneMapping`，曝光为 `1`，关闭 `preserveDrawingBuffer`）。全站统一采用 Khronos PBR Neutral 色调映射，避免胶片曲线（AgX）将高饱和红宝石、蓝宝石往浅粉与白里推。
   - 共用渲染器始终保持可见元素中的最大画布尺寸；每个元素内部只持有一张轻量 2D `<canvas>`。绘制某颗石头时，通过 `setViewport` + `setScissor` 渲染到共用画布的左上角，首帧覆盖元素自己的 2D 画布。后续样本按比例平均颜色和透明度，透明边缘不会越叠越厚。
2. **摄影棚环境贴图复用**：
   - 柔光箱（`SOFT` / `photo`）、阶梯切棚（`STEP`）、暗屋（`DIM`）与蛋面/暗场棚（`rooms`）按共用渲染器缓存，同类只搭建一次并串行排队初始化；棚贴图记入公共集合，释放单颗石头时不会误删（各棚细节见 [studio.md](studio.md)）。
3. **按需渲染与自适应分辨率（`web/dpr.js`）**：
   - 全局只跑一个 `requestAnimationFrame` 循环。
   - 页面切到后台（`document.hidden`）或元素滚出视口（`IntersectionObserver` 监听）时暂停绘制；`still` 元素平时不消耗绘制帧。
   - 动态转动或拖动时，`<gem-stone>` 与宝石册（`book.html`）均接入 `web/dpr.js` 的 `Scaler`，在 5 档分辨率系数 **`1 → 0.79 → 0.63 → 0.5 → 0.4`** 之间自动调节（每降一档像素数减约 40%，下限 `0.4`）：
     - 帧预算取 **`max(观测到的最短有效帧间隔, 16.67 ms)`**，既不让 120 Hz 高刷屏为了追 120 fps 无故降清，也兼容 30 Hz 低功耗模式；
     - 平滑后的帧间隔超过 `1.5 × 预算` 时降一档；低于 `1.15 × 预算` 且距上次降档满冷却时间（初始 2 秒，若短时间内再次降档则冷却翻倍、上限 32 秒，防来回抖动）时升一档；
     - 运动时触屏组件按长边 540 像素估算像素比上限，范围为 1.25 到 2 倍，宝石册的单颗画布最多 540 像素，再按帧耗时降档。静止时恢复设备像素比，触屏最多 3 倍。降档只影响当前渲染器的运动画面，换页重新测量。
4. **整站抗锯齿策略（`web/msaa.js` 与 `web/accum.js`）**：
   - **亮度加权 MSAA 解析（`web/msaa.js`）**：带 `EffectComposer` 的 5 个页面（宝石册、花册、宝石盘、蛋面与切工测试页）使用 4x MSAA 线性 HDR 渲染目标。掠射刻面亮度常超 10，硬件直接平均 4 个样本会让高亮样本独占像素造成轮廓台阶。按 Karis (2013) 思路，石头片元输出时对亮度超过 `1` 的像素乘以 2 的负整数次幂权重 `exp2(-min(ceil(log2(m)), 14))` 并写入 alpha，MSAA 解析后紧接 `resolvePass()` 除以 `max(a, 1e-6)` 还原（4 个样本一致的像素因 2 的次幂只改浮点指数而无损）。`<gem-stone>` 直接输出到屏幕并开启 `#ifdef TONE_MAPPING`，自动跳过该加权。
   - **静止时逐帧累积**。每个刷新帧只取一个样本，按 Halton(2, 3) 序列将相机错开不到一个像素，姿态一变就重新开始。`<gem-stone>` 在已有的透明画布上累积 8 帧，`still` 只画 1 帧。宝石册在泛光后、色调映射前使用 `AccumPass`，桌面 16 帧，触屏交互页 8 帧，可用 `?aa=1` 关闭。攒够样本后停止绘制。
5. **移除节点时自动放干净**：
   - 在 `disconnectedCallback` 中通过 `queueMicrotask` 延迟检查 `this.isConnected`：如果只是把元素在 DOM 里挪动位置（先删后插），不会销毁和重建。
   - 确认真正离开 DOM 后，立即释放该石头的几何体、材质、私有纹理（刻面表、棱表、发晶针表等）及雕刻玫瑰烘焙器（如有）。
   - 当全页最后一颗 `<gem-stone>` 也移除并静置 **1 秒**后，自动销毁所有共用棚贴图，调用 `renderer.dispose()`、`renderer.forceContextLoss()`，并将离屏画布宽高归零，帮助 WebKit 等引擎归还显存。

---

## 减少动态（`prefers-reduced-motion`）

组件通过 `matchMedia('(prefers-reduced-motion: reduce)')` 响应操作系统的「减少动态」设置：

- 开启「减少动态」后，即使写了 `spin` 也不会自转。
- 用户仍然可以用鼠标或手指拖动倾斜观察石头，松手即停，双击复位。
