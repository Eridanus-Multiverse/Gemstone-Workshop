// 和 check-cards.cjs 使用同一台静态服务器。只量绘制次数和图像，不用机器相关的耗时做断言。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function run() {
  const root = process.argv[2] || 'http://localhost:8000/';
  const browser = await chromium.launch({
    executablePath:process.env.CHROME_PATH || undefined, args:['--enable-unsafe-swiftshader'],
  });
  try {
    const p = await browser.newPage({ viewport:{ width:1030, height:760 } });
    const failures = [];
    p.on('pageerror', e => failures.push(e.message));
    p.on('console', e => { if (e.type()==='error') failures.push(e.text().slice(0,300)); });
    p.setDefaultTimeout(90000);
    await p.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      window.counters = { readPixels:0, drawArrays:0, drawElements:0 };
      for (const key of Object.keys(counters)) {
        const orig = gl[key];
        gl[key] = function(...args) { counters[key]++; return orig.apply(this,args); };
      }
    });
    const go = page => p.goto(new URL(page,root).href);
    const finish = () => p.waitForFunction(()=>document.title.includes('ready'));
    await go('flowers.html?k=sakura');
    await finish();
    const count = () => p.evaluate(()=>counters.drawArrays+counters.drawElements);
    const still = await count();
    await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
    assert.equal(await count(),still);
    assert((await p.evaluate(()=>counters.readPixels)) <= 12, '打开一朵花时不应准备全部灯光');
    const ready = n => p.waitForFunction(n=>document.querySelectorAll('#stage .tag').length===n &&
      !document.querySelector('#stage').hasAttribute('aria-busy'),n);
    await p.evaluate(()=>{for(const k of ['all','rose','violet','tulip','rose']) document.querySelector('[data-k="'+k+'"]').click();});
    await ready(3);
    assert.equal(await p.textContent('#title'),'玫瑰');
    await p.selectOption('#petal',{label:'西瓜碧玺'});
    await ready(3);
    await p.click('#stage .tag');
    const tick = await count();
    await p.waitForFunction(n=>counters.drawArrays+counters.drawElements>n,tick);
    await p.setViewportSize({width:390,height:844});
    await p.locator('#shelf [data-k=all]').evaluate(el=>el.click());
    await ready(await p.locator('#shelf button').count()-1);
    await p.waitForFunction(()=>document.querySelector('#stage canvas').width<=390*2);
    assert.equal(await p.textContent('#err'),'');
    console.log('花册按需加载、静止停画、快速切换、雕花开合、分色和窄屏总览通过');

    await go('book.html?p=moonstone&sel=moonstone&aa=1');
    await p.waitForSelector('#take:enabled');
    const edit = async body => p.locator('#body').evaluate((el,v)=>{
      el.value=v;
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
    },body);
    await edit(0);
    await p.waitForFunction(()=>document.querySelector('#bodyname').textContent==='玻璃体' &&
      new URL(document.querySelector('#makecard').href).searchParams.get('r')?.includes('体0'));
    await p.click('#makecard');
    await p.waitForSelector('#save-front:enabled');
    const sample = () => p.evaluate(async()=>{
      const o = document.querySelector('gem-stone');
      o.setAttribute('tilt','0,0');
      const c=document.createElement('canvas');
      c.width=c.height=240;
      const ctx=c.getContext('2d');
      ctx.drawImage(await createImageBitmap(await o.toBlob(240)),0,0);
      const pixels=ctx.getImageData(70,70,100,100).data;
      let transparent=0, light=0, shadow=0;
      for(let i=0;i<pixels.length;i+=4) {
        if (pixels[i+3]>0 && pixels[i+3]<245) transparent++;
        if (Math.min(...pixels.slice(i,i+3))>234) light++;
        if (Math.max(...pixels.slice(i,i+3))<115) shadow++;
      }
      return {transparent,light,shadow};
    });
    assert((await sample()).transparent>1500,'月光石正面应透出底色');
    await go('stone.html?r='+encodeURIComponent('蓝光月光石，体1'));
    await finish();
    assert.equal((await sample()).transparent,0);
    await go('card.html?design=A&fire=1&r='+encodeURIComponent('白钻，圆形，6.5 毫米'));
    await p.waitForSelector('#save-front:enabled');
    const diamond=await sample();
    assert(diamond.light<4000 && diamond.shadow>300,'钻石需要亮暗切面');
    assert(await p.isChecked('#fire'));
    assert.deepEqual(failures,[]);
    console.log('玻璃体、奶油体、钻石亮暗和彩光开关通过');
  } finally { await browser.close(); }
}
run().catch(err=>{ console.error(err); process.exitCode=1; });
