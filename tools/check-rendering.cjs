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
    await go('index.html');
    await p.waitForSelector('#copy-ai:visible');
    const recipes = await p.evaluate(async()=>{
      const { GEMS } = await import('./gems.js');
      const { cutsFor } = await import('./stone.js');
      const { parse, format, looseCheck } = await import('./loose.js');
      const errors=looseCheck().rows.filter(r=>r.bad).map(r=>r.bad);
      const live=Object.entries(GEMS).filter(([,g])=>!g.todo);
      let cases=0;
      for (const [key,g] of live) {
        const cuts=cutsFor(g);
        for (const cut of cuts.length ? cuts : [g.cut]) {
          const line=format({key,cut,t:0.5}), read=parse(line);
          if (read.key!==key || read.cut!==cut || read.skipped.length || read.unusedCuts.length) errors.push(line);
          cases++;
        }
      }
      if (parse('海蓝宝石').key!=='aquamarine' || parse('蓝宝石').key!=='sapphire') errors.push('海蓝宝和蓝宝石');
      if (parseInt(document.querySelector('#stat-colors').textContent)!==live.length) errors.push('可用颜色数');
      return { cases, errors };
    });
    assert.deepEqual(recipes.errors,[]);
    console.log(recipes.cases+' 种宝石与切工组合的配方往返通过');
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

    await go('book.html?p=corundum&aa=1');
    const visible = p.locator('#stage .sample:visible');
    await visible.first().waitFor();
    const total = await visible.count();
    assert(total>1 && !await p.isVisible('#next-gem'));
    await p.locator('.turn-pad').first().click();
    await p.waitForSelector('#take:enabled');
    assert.equal(await visible.count(),1);
    const name = await p.textContent('#selected');
    await p.locator('.tools').evaluate(el=>el.scrollTop=el.scrollHeight);
    const stage = await p.locator('#stage').boundingBox();
    const slider = await p.locator('#depth').boundingBox();
    assert(stage.y>=0 && stage.y+stage.height<=slider.y && slider.y+slider.height<=844,
      '窄屏滚到深浅滑条时应同时看得到预览');
    await p.locator('#depth').press('End');
    await p.click('#next-gem');
    assert.notEqual(await p.textContent('#selected'),name);
    await p.click('#prev-gem');
    assert.equal(await p.inputValue('#depth'),'1');
    await p.click('#release');
    assert.equal(await visible.count(),total);
    await go('book.html?p=obsidian&sel=obsidian&aa=1');
    await p.waitForSelector('#take:enabled');
    assert(!await p.isVisible('#next-gem'));
    assert.match(new URL(await p.getAttribute('#makecard','href'),root).searchParams.get('r'),/黑曜石/);
    console.log('窄屏预览、切换保留深浅、返回色样和黑曜石制卡链接通过');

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
    const sample = (angles = null) => p.evaluate(async angles=>{
      const o = document.querySelector('gem-stone');
      o.setAttribute('tilt','0,0');
      // 同一颗石头转到灯映进台面、冠部或斜视平底的角度，再走制卡的透明 PNG 路径。
      if (angles) o.mesh.rotation.set(...angles.map(a=>a*Math.PI/180),'XYZ');
      const c=document.createElement('canvas');
      c.width=c.height=240;
      const ctx=c.getContext('2d');
      const image=await createImageBitmap(await o.toBlob(240));
      ctx.drawImage(image,0,0);
      image.close();
      const pixels=ctx.getImageData(70,70,100,100).data;
      let transparent=0, light=0, shadow=0, steps=0, blue=0, green=0, hardEdges=0, visible=0;
      for(let i=0;i<pixels.length;i+=4) {
        if (pixels[i+3]>100 && Math.max(pixels[i],pixels[i+1],pixels[i+2])>30) visible++;
        // 透明图叠在深底上测相邻像素的亮度变化，排除真正的外轮廓。
        if (i%400!==396 && pixels[i+3]>100 && pixels[i+7]>100 &&
          Math.abs(pixels[i+1]*pixels[i+3]-pixels[i+5]*pixels[i+7])>36*255) hardEdges++;
        if (pixels[i+3]>0 && pixels[i+3]<245) transparent++;
        if (i%400!==396 && pixels[i+3] && pixels[i+7] && Math.abs(pixels[i+3]-pixels[i+7])>24) steps++;
        if (pixels[i+2]>190 && pixels[i]<180) blue++;
        if (pixels[i+1]>100 && pixels[i+1]>pixels[i]+12 && pixels[i+1]>pixels[i+2]+18) green++;
        if (Math.min(...pixels.slice(i,i+3))>234) light++;
        if (Math.max(...pixels.slice(i,i+3))<115) shadow++;
      }
      return {transparent,light,shadow,steps,blue,green,hardEdges,visible};
    },angles);
    assert((await sample()).transparent>1500,'月光石正面应透出底色');
    const side=await sample([16,35,27]);
    assert(side.steps<15 && side.transparent>7000,'玻璃体斜视时不应在石头中央突然变成不透明');
    await go('stone.html?r='+encodeURIComponent('蓝光月光石，体1'));
    await finish();
    assert.equal((await sample()).transparent,0);
    // 分别看灯移到背后的过曝、斜视的暗月牙、从平底看进去的反射环和猫眼断带。
    for (const [line,angles,maxWhite,maxEdges] of [
      ['蓝约翰，蛋面',[0,112,27],300],
      ['冰种，蛋面',[0,91,15],400],
      ['粉晶，蛋面',[0,112,27],200,40],
      ['蓝光月光石，蛋面',[0,81,0],200,20],
      ['彩光月光石，蛋面',[23,147,30],100,35],
      ['月光石猫眼，蛋面',[0,108,0],300,70],
      ['白月光，糖塔',[5,174,10],500],
    ]) {
      await go('stone.html?shot=1&r='+encodeURIComponent(line));
      await finish();
      const shot=await sample(angles);
      const details=line+' '+angles+' '+JSON.stringify(shot);
      assert(shot.visible>1800 && shot.light<maxWhite,'侧背面应保留体色 '+details);
      if (maxEdges) assert(shot.hardEdges<maxEdges,'蛋面内部不应有突变或白环 '+details);
    }
    console.log('蛋面侧背光、平底反射环、月光石斜视和猫眼光带通过');
    await go('card.html?design=B&tone=dark&r='+encodeURIComponent('幽灵水晶，蛋面'));
    await p.waitForSelector('#save-front:enabled');
    const phantom=await sample([-12,-14,25]);
    assert(phantom.visible>9000 && phantom.shadow>3000 && phantom.green>1500,
      '幽灵水晶的底光应足够暗，同时保留绿色晶层 '+JSON.stringify(phantom));
    console.log('幽灵水晶制卡底光与绿色晶层通过');
    await go('card.html?design=A&fire=1&r='+encodeURIComponent('白钻，圆形，6.5 毫米'));
    await p.waitForSelector('#save-front:enabled');
    const diamond=await sample();
    assert(diamond.light<4000 && diamond.shadow>300,'钻石需要亮暗切面');
    assert(await p.isChecked('#fire'));
    await go('card.html?design=A&fire=1&r='+encodeURIComponent('中彩蓝钻，圆形，6.5 毫米'));
    await p.waitForSelector('#save-front:enabled');
    for (const angles of [[-51,-23,30],[-15,-17,25]]) {
      const shot=await sample(angles);
      assert(shot.light<500 && shot.blue>900,'蓝钻迎灯时应保留蓝色亮面，避免大面积泛白 '+angles);
    }
    for (const line of ['紫尖晶，长春花形，7毫米，深浅0.68','粉尖晶，垫形','紫尖晶，长阶梯','摩根石，祖母绿切']) {
      await go('stone.html?shot=1&r='+encodeURIComponent(line));
      await finish();
      const shot=await sample([-15,-17,25]);
      assert(shot.light<1000 && shot.light+shot.shadow<9900,'迎灯时需要保留内部切面 '+line);
    }
    assert.deepEqual(failures,[]);
    console.log('玻璃体正面与斜视、奶油体、白钻亮暗、蓝钻迎灯和彩光开关通过');
  } finally { await browser.close(); }
}
run().catch(err=>{ console.error(err); process.exitCode=1; });
