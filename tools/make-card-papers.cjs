// 纪念卡底纸：纸的颗粒、折痕、栏线全用代码画，导出成 web/cards/ 里 2160 × 2700 的 WebP。
// 跟 check-cards.cjs 一样，先用静态服务器提供 web/，再在有 playwright 和 Chromium 的环境运行
// node tools/make-card-papers.cjs http://localhost:8000/ [G H I J small]
// small 按 print.js 的登记顺序重拼 small.webp；加了款式、摘了款式都要重拼。
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path');
const cards = path.join(__dirname, '..', 'web', 'cards');

// 在网页里跑
async function small() {
  const { designs, papers } = await import('/cards/print.js');
  const ids = Object.keys(designs), canvas = document.createElement('canvas');
  canvas.width = ids.length*160; canvas.height = 400;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  for (const [i,id] of ids.entries()) for (const tone of ['dark','light']) {
    const [front] = await papers(id,tone);
    ctx.drawImage(front,i*160,tone === 'dark' ? 0 : 200,160,200);
  }
  const blob = await new Promise(ok => canvas.toBlob(ok,'image/webp',.92));
  return [...new Uint8Array(await blob.arrayBuffer())];
}

async function run() {
  const [root = 'http://localhost:8000/', ...only] = process.argv.slice(2);
  const wants = id => !only.length || only.includes(id);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  try {
    const page = await browser.newPage();
    await page.goto(new URL('show.html',root).href);
    const write = (name, bytes) => { fs.writeFileSync(path.join(cards,name),Buffer.from(bytes)); console.log(name,bytes.length); };
    // 包石纸和明信片的纸画法长，各自一份文件，共用 card-papers/kit.cjs 的斜光和油墨
    for (const id of ['G','H']) if (wants(id)) for (const tone of ['dark','light']) for (const side of ['front','back']) write(`${id}-${tone}-${side}.webp`,await page.evaluate(`(${require('./card-papers/'+id+'.cjs')})(${require('./card-papers/kit.cjs')},'${tone}',${side === 'back'})`));
    // 花笺和光路图也各自一份，共用 card-papers/press-ij.cjs
    for (const id of ['I','J']) if (wants(id)) await require(`./card-papers/${id}.cjs`)(page,write);
    if (wants('small')) write('small.webp',await page.evaluate(`(${small})()`));
  } finally { await browser.close(); }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
