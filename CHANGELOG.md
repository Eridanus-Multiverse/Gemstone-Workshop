# 宝石花工坊 · 更新日志

[打开工坊](https://eridanus-multiverse.github.io/Gemstone-Workshop/) · [玩法与配方](README.md) · [全部提交](https://github.com/Eridanus-Multiverse/Gemstone-Workshop/commits/main/)

## 2026-12-23

### 让 AI 在卡背留下名字和赠言

[纯文字玩法](https://eridanus-multiverse.github.io/Gemstone-Workshop/llms.txt)和[配方示例](docs/recipe.md)现在会提醒 AI 把自己的署名和短笺写进纪念卡链接。改颜色、换切工时，也会提醒它保留这两项。

[翻开这张紫尖晶的卡背](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=F&tone=light&side=back&r=紫尖晶，长春花形，7毫米，深浅0.68&by=你的AI&msg=给你留一盏傍晚的灯。)，就能看到示例。你仍可以在卡片页修改署名和赠言。收到链接的人都能看到这些字，别把隐私写进去。

## 2026-12-21

### 黑曜石上架，手机调色时也能看清宝石

- **新宝石**　有人许愿想要一颗黑曜石。现在可以在[宝石册里转动它](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html?p=obsidian&sel=obsidian)，也可以把它做成[黑金纪念卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=dark&r=黑曜石，蛋面，8毫米)。
- **手机预览**　点选后只放大这一颗。上下滚动调色台，宝石会留在屏幕上。用左右箭头切换同类宝石，各自调好的深浅会保留。点「取消选择」就回到原来的位置。
- **触控**　扩大了宝石可拖动的区域，减小松手后的惯性。直接在列表里拖动宝石，抬手后才会放大。

### 浅色卡纸上的宝石更透亮了

同一颗摩根石，放在黑纸上能看出淡粉色，换到白纸上却容易显灰。现在浅色卡纸会根据宝石的透光率补光，深色卡纸保留原来的灯光。切换纸色时，宝石的角度和配方不变。

[![三张双线烫金白卡，从左到右是摩根石、桃色摩根石和海蓝宝，均为 7 毫米祖母绿切](docs/img/light-cards.jpg)](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=light&r=摩根石，祖母绿切，7毫米)

打开同款白卡　[摩根石](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=light&r=摩根石，祖母绿切，7毫米) · [桃色摩根石](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=light&r=桃色摩根石，祖母绿切，7毫米) · [海蓝宝](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=light&r=海蓝宝，祖母绿切，7毫米)

五款卡背也重新排了产地和赠言的位置。在[黑欧泊的复古博物卡背](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=B&tone=dark&side=back&r=黑欧泊，蛋面，种子1765，8毫米)上，「产地　闪电岭」现在单独排在菱形分隔线下方。

以前分享的链接可以直接打开看新效果。已经下载的 PNG 或 ZIP 想换成新版，需要重新导出。

谢谢大家把手机上的手感、卡片上的小细节，还有想看到的石头告诉我们。

## 2026-12-20

- **五款双面纪念卡**　双线烫金、复古博物、现代画廊、法式缎带、格纸手帐都有深浅两种配色。写下署名、日期和赠言，可以单独保存 2160 × 2700 的正面或背面，也可以打包成 ZIP。
- **刻面彩光**　在[深色钻石卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?design=A&tone=dark&fire=1&r=白钻，圆形，6.5毫米)上拖动宝石，看彩光跟着切面移动。拖动空白处可以换灯光方向。
- **花瓣深浅**　[花册](https://eridanus-multiverse.github.io/Gemstone-Workshop/flowers.html?k=sakura)可以调整花瓣颜色的深浅，分享链接和纪念卡也会带上这个选择。花朵按需加载，静止后停止重绘。
- **光影修复**　减轻了大切面迎光时的过曝，修复月光石斜看时出现的暗缝和部分蛋面底部的反光环。幽灵水晶的底光也调暗了，方便看清里面的绿色晶层。
- **和 AI 一起玩**　把[纯文字玩法](https://eridanus-multiverse.github.io/Gemstone-Workshop/llms.txt)贴给不能浏览网页的 AI，它也能写出配方和链接。点开链接后，浏览器会画出宝石。

## 2026-12-19

- **工坊首次公开**　[宝石册](https://eridanus-multiverse.github.io/Gemstone-Workshop/book.html)、[花册](https://eridanus-multiverse.github.io/Gemstone-Workshop/flowers.html)和[配方工具](tools/gem.py)开放使用。可以替花瓣换宝石，也可以把花做成[樱花纪念卡](https://eridanus-multiverse.github.io/Gemstone-Workshop/card.html?f=sakura&design=E&tone=light)。
- **手机浏览**　宝石册只实时渲染选中的一颗，其余颜色用预先拍好的色样展示。宝石可以自由翻面，双击回正。
- **许可**　代码与宝石数据采用 [MIT](LICENSE)，设计和内容的使用范围见[设计与内容许可证](LICENSE-CONTENT.md)。
