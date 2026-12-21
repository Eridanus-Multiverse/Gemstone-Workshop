// 可选回归检查。先用静态服务器提供 web/，再在有 playwright 和 Chromium 的环境运行
// node tools/check-cards.cjs http://localhost:8000/
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function run() {
  const root = process.argv[2] || 'http://localhost:8000/';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport:{width:1280,height:850} });
    const errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{ if (msg.type()==='error') console.error(msg.text().slice(0,250)); });
    const ready = async () => {
      await page.waitForSelector('#save-pair:enabled');
      console.log(await page.textContent('#subject'),await page.getAttribute('#stage','class'));
    };
    await page.goto(new URL('card.html',root).href);
    await ready();
    assert.equal(await page.locator('#designs button').count(),5);
    await page.fill('#in-by','Atelier');
    await page.fill('#in-msg','第一行\n第二行');
    await page.fill('#in-date','2026-05-10');
    await page.setViewportSize({width:360,height:800});
    for (const id of 'ABCEF') {
      for (const tone of ['dark','light']) {
        await page.click(`[data-id=${id}]`);
        await page.click(`[data-tone=${tone}]`);
        await ready();
        assert.equal(await page.evaluate(()=>document.body.scrollWidth),360);
        for (const side of ['front','back']) {
          await page.click(`[data-side=${side}]`);
          const corner = await page.locator('#'+side).evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3]);
          assert.equal(corner,255);
        }
      }
    }
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save-pair')]);
    assert.equal(await file.failure(),null);
    assert(file.suggestedFilename().endsWith('格纸手帐-雾紫.zip'));
    await page.waitForFunction(()=>new URLSearchParams(location.search).get('side')==='back');
    await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
    await page.reload();
    await ready();
    assert.equal(await page.inputValue('#in-by'),'Atelier');
    assert.equal(await page.inputValue('#in-msg'),'第一行\n第二行');
    assert.equal(await page.inputValue('#in-date'),'2026-05-10');
    assert.equal(await page.getAttribute('[data-id=F]','aria-pressed'),'true');
    assert.equal(await page.getAttribute('[data-tone=light]','aria-pressed'),'true');
    const [front] = await Promise.all([page.waitForEvent('download'), page.click('#save-front')]);
    const data = require('node:fs').readFileSync(await front.path());
    assert.equal(data.readUInt32BE(16),2160);
    assert.equal(data.readUInt32BE(20),2700);
    await page.goto(new URL('card.html?f=sakura&design=E&tone=light',root).href);
    await ready();
    assert.equal(await page.textContent('#subject'),'樱花');
    assert.equal(await page.locator('#save-glb').count(),0);
    // 量实际卡背的文字边界，防止产地压到复古博物的菱形或两行赠言。
    await page.addInitScript(()=>{
      window.lines = {};
      const fill = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(str,x,y,...args) {
        if (this.canvas.id==='back') {
          const m = this.measureText(str);
          window.lines[str.replace(/\s/g,'')] = [y-m.actualBoundingBoxAscent,y+m.actualBoundingBoxDescent];
        }
        return fill.call(this,str,x,y,...args);
      };
    });
    const q = new URLSearchParams({design:'B',side:'back',r:'黑欧泊，蛋面，7毫米',msg:'第一行\n第二行'});
    await page.goto(new URL('card.html?'+q,root).href);
    await ready();
    const lines = await page.evaluate(()=>window.lines);
    assert(lines.产地闪电岭[0]>399 && lines.产地闪电岭[1]<lines.第一行[0]);
    assert(lines.第一行[1]<lines.第二行[0] && lines.第二行[1]<500);
    await page.click('[data-id=A]');
    await page.waitForFunction(()=>window.lines.闪电岭);
    const gold = await page.evaluate(()=>window.lines);
    assert(gold.闪电岭[0]>gold.切磨[1] && gold.闪电岭[1]<gold.第一行[0]);
    console.log('闪电岭产地与装饰线、切磨栏和双行赠言间距通过');
    assert.deepEqual(errors,[]);
    console.log('五款深浅双面、直角、链接还原、ZIP、PNG 分辨率与花卡检查通过');
  } finally {
    await browser.close();
  }
}
run().catch(e=>{ console.error(e); process.exitCode=1; });
