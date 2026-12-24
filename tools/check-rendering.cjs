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
    p.on('pageerror', e => failures.push(new URL(p.url()).pathname+' '+e.message));
    p.on('console', e => {
      if (e.type()!=='error') return;
      const {url,lineNumber} = e.location();
      failures.push(new URL(url || p.url(),root).pathname+':'+(lineNumber+1)+' '+e.text().slice(0,300));
    });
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
    // 整颗雕的花瓣那组 uniform 以前跟珠母光泽（pearl.js）、羽状纹、曜石晕彩的底色同名，雕成花就编不过或直接抛错；
    // 花册和纪念卡平时都用预览画法，带 ?shot 拍照时才用整颗雕的真画法，所以这里走 shot
    await go('flowers.html?k=rose&shot&aa=1&st='+encodeURIComponent('金蝶贝,蓝彼得石,金曜石'));
    await p.waitForFunction(()=>document.title.includes('ready') || document.querySelector('#err').textContent);
    assert.equal(await p.textContent('#err'),'');
    console.log('珠母、羽状纹、曜石晕彩的石头雕成玫瑰通过');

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
    assert.match(new URL(await p.getAttribute('#makecard','href'),root).searchParams.get('r'),/黑曜石/);
    // 只有一个颜色的品种不出切换箭头；从数据里现找一个，免得哪天它也添了颜色。
    const [solo, { colors }] = Object.entries(require('../web/gems.json'))
      .find(([, s]) => Object.keys(s.colors).length === 1 && !Object.values(s.colors)[0].todo);
    await go(`book.html?p=${solo}&sel=${Object.keys(colors)[0]}&aa=1`);
    await p.waitForSelector('#take:enabled');
    assert(!await p.isVisible('#next-gem'));
    console.log('窄屏预览、切换保留深浅、返回色样和黑曜石制卡链接通过');

    // 在同一标签页返回要保留设置，打开另一条链接要尊重新选的石头。
    await go('book.html?p=chalcedony&sel=dendritic-agate&seed=42&aa=1');
    const selectedRecipe = async () => {
      await p.waitForSelector('#take:enabled');
      return new URL(await p.getAttribute('#makecard','href'),root).searchParams.get('r');
    };
    await p.waitForSelector('#take:enabled');
    await p.locator('#depth').press('End');
    await p.click('#op-next');
    const chosen = await selectedRecipe();
    assert.match(chosen,/树枝玛瑙.*种子\d+/);
    assert.doesNotMatch(chosen,/种子42(?!\d)/);
    await p.click('#take');
    await finish();
    await p.click('#back');
    assert.equal(await selectedRecipe(),chosen);
    assert.equal(await p.inputValue('#depth'),'1');
    await p.click('#take');
    await finish();
    await go('book.html?p=pectolite&sel=larimar&seed=77&aa=1');
    assert.match(await selectedRecipe(),/海纹石.*种子77(?!\d)/);
    console.log('回宝石册保留调色和编号，同一标签页打开新链接以新选择为准');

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
    console.log('玻璃体正面与斜视、奶油体、白钻亮暗、蓝钻迎灯和彩光开关通过');

    for (const [name,key] of [['黄铁矿','pyrite'],['白铁矿','marcasite'],['坦桑石','tanzanite']]) {
      await go('stone.html?r='+encodeURIComponent(name+'，长春花形，7毫米'));
      await finish();
      const state=()=>p.evaluate(()=>{
        const stone=document.querySelector('gem-stone');
        return [stone.parsed.key,stone.parsed.cut,stone.dimmed];
      });
      const expected=[key,'vinca',key==='tanzanite'];
      assert.deepEqual(await state(),expected);
      await p.click('#makecard');
      await p.waitForSelector('#save-front:enabled');
      assert.deepEqual(await state(),expected);
      assert((await sample()).visible>1000,name+'长春花形制卡应能画出宝石');
    }
    console.log('金属和透光长春花形的裸石与制卡通过');

    // 四样表面效果各拍一颗，跟关掉这样效果的同一颗比
    await go('index.html');
    const skins=await p.evaluate(async()=>{
      const { bookView, dispose }=await import('./book-view.js'), { GEMS }=await import('./gems.js');
      const v=bookView(), tile=document.createElement('canvas'); tile.width=tile.height=192;
      const shot=async(key,edits,rx=0)=>{
        const g={...GEMS[key],...edits}, m=await v.create(key,GEMS[key],edits,3);
        v.color(m,g,.5,0,null); m.rotateX(rx); v.draw(m,tile,0); dispose(m);
        const d=tile.getContext('2d').getImageData(0,0,192,192).data, r={lit:0,warm:0,pink:0,green:0,fine:0};
        for (let i=0;i<d.length;i+=4) {
          const [a,b,c]=[d[i],d[i+1],d[i+2]];
          if (a+b+c>90) r.lit++;
          if (a>c*1.35 && a>60) r.warm++;
          if (a>b+8 && b>50) r.pink++;
          if (b>a+4 && b>50) r.green++;
          if (i>=768 && b>30 && Math.abs(2*b-d[i-767]-d[i+769])>10) r.fine++;
        }
        return r;
      };
      const silk=async rx=>{   // 丝光亮在哪几格：石面分 12×12 格，跟关掉丝光的同一个角度比，多亮出来的才算
        const n=Array(144).fill(0);
        for (const s of [1,-1]) {
          await shot('seraphinite',s>0?{}:{plume:{...GEMS.seraphinite.plume,gain:0}},rx);
          const d=tile.getContext('2d').getImageData(0,0,192,192).data;
          for (let i=0;i<d.length;i+=4) if (d[i+1]>110) n[(i/4%192/16|0)+12*(i/4/192/16|0)]+=s;
        }
        return n.map(x=>x>40?1:0).join('');
      };
      const { etch, ...plain }=GEMS['iron-meteorite'].metal, veil=GEMS['golden-obsidian'].veil;
      return { pyrite:await shot('pyrite'), etched:await shot('iron-meteorite'), plain:await shot('iron-meteorite',{metal:plain}),
        shell:await shot('white-lip-shell'), dull:await shot('white-lip-shell',{pearly:{...GEMS['white-lip-shell'].pearly,orient:0}}),
        gold:await shot('golden-obsidian'), away:await shot('golden-obsidian',{},0.7), off:await shot('golden-obsidian',{veil:{...veil,gain:0}}),
        flame:await shot('conch'), smooth:await shot('conch',{flame:null}),
        plume:await silk(0), turned:await silk(0.5) };
    });
    const seen=JSON.stringify(skins);
    // 长在石头里的：细毛、苔、枝晶、两种纹，关掉以后画面要明显不同
    const inner=await p.evaluate(async()=>{
      const { bookView, dispose }=await import('./book-view.js'), { GEMS }=await import('./gems.js');
      const v=bookView(), tile=document.createElement('canvas'), out={}; tile.width=tile.height=192;
      const shot=async(key,edits)=>{
        const m=await v.create(key,GEMS[key],edits,3); v.color(m,{...GEMS[key],...edits},.5,0,null); v.draw(m,tile,0); dispose(m);
        return tile.getContext('2d').getImageData(0,0,192,192).data;
      };
      const off={ 'strawberry-quartz':g=>({hair:{...g.hair,fill:0}}), 'rabbit-hair-quartz':g=>({rutile:{...g.rutile,n:0}}), 'moss-agate':g=>({flora:{...g.flora,gain:0}}),
        'dendritic-agate':g=>({flora:{...g.flora,gain:0}}), larimar:()=>({vein:null}), 'veined-rhodonite':()=>({vein:null}), chiastolite:()=>({vein:null}), 'trapiche-emerald':()=>({vein:null}), 'fire-agate':g=>({veil:{...g.veil,gain:0}}), specularite:g=>({metal:{...g.metal,etch:undefined}}) };
      for (const [key,f] of Object.entries(off)) {
        const a=await shot(key,{}), b=await shot(key,f(GEMS[key])); let n=0;
        for (let i=0;i<a.length;i+=4) n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30;
        out[key]=n;
      }
      { const g=GEMS['trapiche-emerald'], a=await shot('trapiche-emerald',{}), b=await shot('trapiche-emerald',{vein:{...g.vein,arms:undefined}}); let n=0;   // 六条臂跟十字要画得不一样
        for (let i=0;i<a.length;i+=4) n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30;
        out['六臂对十字']=n; }
      { const g=GEMS['rainbow-garnet'], a=await shot('rainbow-garnet',{}), b=await shot('rainbow-garnet',{veil:{...g.veil,bands:{...g.veil.bands,sect:undefined}}}); let n=0;   // 分了生长区跟没分要画得不一样
        for (let i=0;i<a.length;i+=4) n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30;
        out['分区对不分区']=n; }
      return out;
    });
    for (const [key,n] of Object.entries(inner)) assert(n>400,key+' 里面的东西没画出来 '+JSON.stringify(inner));   // 黑脉只是几道细线，占的像素少（七百多）；真没画出来是 0
    console.log('细毛、苔、枝晶、水波光、墨脉、十字、六条臂、弧形彩带、分区和小镜面通过 '+JSON.stringify(inner));
    assert(skins.pyrite.warm>3500 && skins.etched.fine>1.5*skins.plain.fine+300,'金属应有自己的颜色，铁陨石应有条带 '+seen);
    assert(skins.shell.pink>1500 && skins.shell.green>900 && skins.dull.green<skins.shell.green/2,'珠母应同时有粉有绿 '+seen);
    assert(skins.gold.warm>3*skins.off.warm+1500 && Math.abs(skins.gold.warm-skins.away.warm)>1000,'金曜石应有金光，转动时光要移动 '+seen);
    assert(skins.flame.fine>1.5*skins.smooth.fine+100,'孔克珠应有火焰纹 '+seen);
    const lit=[...skins.plume].filter(x=>x==='1').length, moved=[...skins.plume].filter((x,i)=>x==='1' && skins.turned[i]==='0').length;
    assert(lit>=8 && moved>=lit/3,'绿龙晶应有一片片丝光，转动时亮的地方要换 '+seen);
    console.log('金属光泽、珠母柔彩、曜石晕彩、火焰纹和成片丝光通过');

    // 每颗自己的号：两个号画出来明显不同，同一个号画两次一样，不写号就是标准样
    const {out:own,jumps}=await p.evaluate(async()=>{
      const { bookView, dispose }=await import('./book-view.js'), { GEMS }=await import('./gems.js');
      const { parse, toEdits }=await import('./loose.js');
      const v=bookView(), tile=document.createElement('canvas'); tile.width=tile.height=192;
      const shot=async (key,edits,shift=0)=>{
        const g={...GEMS[key],...edits}, m=await v.create(key,g,edits,0);
        if (shift) {
          const u=m.material.uniforms;
          u.oM.value.x+=shift*u.R.value.z;
        }
        v.color(m,g,.5,0,null); for(let n=0;n<4;n++) v.draw(m,tile,n); dispose(m);
        return tile.getContext('2d').getImageData(0,0,192,192).data;
      };
      const apart=(a,b)=>{ let n=0; for(let i=0;i<a.length;i+=4) n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24; return n; };
      const out={};
      for (const key of ['moonstone','labradorite','white-opal']) {
        const plain=await shot(key,undefined), read=await shot(key,toEdits(parse(GEMS[key].from+GEMS[key].cn)));
        const a=await shot(key,{seed:12}), again=await shot(key,{seed:12}), b=await shot(key,{seed:77});
        out[key]={ standard:apart(plain,read), again:apart(a,again), other:apart(a,b), moved:apart(a,plain) };
      }
      // 黑欧泊色样重拍应一致，显式编号仍能换出另一颗。
      const sample = await shot('black-opal');
      const standard = await shot('black-opal', toEdits(parse('黑欧泊')));
      const another = await shot('black-opal', {seed:77});
      out['black-opal'] = { standard:apart(sample,standard), again:apart(sample,await shot('black-opal')),
        other:apart(standard,another), moved:apart(another,sample) };
      // 拱顶圆环来自两个色层的硬切换。分界挪千分之一拱高，颜色应当连续。
      const jumps={};
      for (const [key,seed] of [['boulder-opal',8],['white-opal',89]]) {
        const lo=await shot(key,{seed},-0.0005), hi=await shot(key,{seed},0.0005);
        let peak=0;
        for (let i=0;i<lo.length;i++) peak=Math.max(peak,Math.abs(lo[i]-hi[i]));
        jumps[key]=peak;
      }
      return { out, jumps };
    });
    for (const [key,d] of Object.entries(own)) assert(d.standard===0 && d.again===0 && d.other>1500 && d.moved>1500, key+' 的号不对 '+JSON.stringify(own));
    console.log('每颗自己的号通过 '+JSON.stringify(own));
    for (const [key,peak] of Object.entries(jumps)) assert(peak<=3,key+' 拱顶色层切换突变 '+peak);
    console.log('欧泊拱顶色层过渡通过 '+JSON.stringify(jumps));

    // 没写号的链接：开两次是同一颗，换署名换一颗；定了号再改赠言不换；写了号的不动；模型里的配方带着号
    const card=async (r,by,msg)=>{
      await go('card.html?'+new URLSearchParams({r,by,msg}));
      // 配方行早于底纸和照片就绪。等图像解码完成再导航，以免打断上一张卡的绘制。
      await p.waitForSelector('#save-front:enabled');
      return p.textContent('#recipe-label');
    };
    const no=t=>t.match(/种子(\d+)/)?.[1], first=await card('月光石','甲','你好');
    assert(no(first),'没写号的卡片链接应定一个号 '+first);
    await p.fill('#in-msg','换一句话');
    await p.waitForFunction(()=>new URL(location.href).searchParams.get('msg')==='换一句话');
    assert.equal(no(new URL(p.url()).searchParams.get('r')),no(first),'定了号，改赠言不该换石头');
    await p.reload();
    await p.waitForSelector('#save-front:enabled');
    assert.equal(no(await p.textContent('#recipe-label')),no(first),'改过赠言再打开还是同一颗');
    assert.equal(no(await card('月光石','甲','你好')),no(first),'同一条链接应是同一颗');
    assert.notEqual(no(await card('月光石','乙','你好')),no(first),'换署名应换一颗');
    assert.equal(no(await card('月光石，种子5','乙','你好')),'5','写了号的不许覆盖');
    await go('stone.html?'+new URLSearchParams({r:'月光石',by:'甲',msg:'你好'}));
    await finish();
    assert.equal(no(new URL(p.url()).searchParams.get('r')),no(first),'同样的配方、署名、赠言，裸石页和卡片应是同一颗');
    const toCard=await p.getAttribute('#makecard','href');
    assert(/[?&]by=/.test(toCard) && /[?&]msg=/.test(toCard) && no(decodeURIComponent(toCard))===no(first),'裸石页去做卡要接着带号、署名和赠言 '+toCard);
    await go('stone.html?r='+encodeURIComponent('月光石，种子5'));
    await finish();
    assert.equal(await p.evaluate(async()=>{
      const b=new DataView(await (await document.querySelector('gem-stone').toGLB()).arrayBuffer()), n=b.getUint32(12,true);
      return JSON.parse(new TextDecoder().decode(new Uint8Array(b.buffer,20,n))).nodes[0].extras.recipe.match(/种子(\d+)/)?.[1];
    }),'5');
    assert(await p.locator('#reseed').isVisible());
    console.log('没写号的链接定号、改赠言不换、模型带号通过');

    // 导出的干涉膜厚与实际着色器对齐。只核配方会漏掉误用库里默认厚度的问题。
    await go('stone.html?r='+encodeURIComponent('镀金铂水晶，种子42'));
    await finish();
    const film=await p.evaluate(async()=>{
      const el=document.querySelector('gem-stone'), {x,y}=el.mesh.material.uniforms.cD.value;
      const b=new DataView(await (await el.toGLB()).arrayBuffer());
      const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(b.buffer,20,b.getUint32(12,true))));
      const layer=gltf.materials[0].extensions.KHR_materials_iridescence;
      return { drawn:[x-y,x+y], exported:[layer.iridescenceThicknessMinimum,layer.iridescenceThicknessMaximum],
        recipe:gltf.nodes[0].extras.recipe };
    });
    assert.match(film.recipe,/种子42(?!\d)/);
    assert(film.drawn.every((x,i)=>Math.abs(x-film.exported[i])<1e-4),JSON.stringify(film));
    console.log('镀膜宝石的 GLB 材质膜厚与画面一致');

    // 只在测试页模拟缺测，日后补齐星光尖晶石的读数也能覆盖这条路径。
    await p.route('**/gems.json',async route=>{
      const response=await route.fetch(), data=await response.json();
      data.spinel.colors['star-spinel'].uv=null;
      data.spinel.colors['pink-spinel'].uv=['惰性',null];
      const colors=data.tourmaline.colors;
      colors.watermelon.uv=null;
      colors.watermelon.zones.colors.forEach((key,i)=>{ colors[key].uv=[i?'惰性':'极弱红紫',null]; });
      await route.fulfill({response,json:data});
    });
    await go('book.html?p=spinel&uv=lw&aa=1');
    const uvText=name=>p.locator('#stage .tag').filter({hasText:name}).locator('i').first().textContent();
    assert.equal(await uvText('星光尖晶石'),'长波 未记录');
    assert.equal(await uvText('粉尖晶'),'长波 惰性');
    await p.click('#uv [data-m=sw]');
    assert.equal(await uvText('粉尖晶'),'短波 未记录');
    await go('book.html?p=tourmaline&uv=lw&aa=1');
    assert.equal(await uvText('西瓜碧玺'),'长波 极弱红紫／惰性');
    assert.deepEqual(failures,[]);
    console.log('紫外灯缺测、惰性和分色读数通过');
  } finally { await browser.close(); }
}
run().catch(err=>{ console.error(err); process.exitCode=1; });
