import { stoneCard, flowerCard, cardFields, parseDateISO, samplePalette } from '../card-data.js';
import { collectLight } from '../caustics.js';
import { stoneLink, setLight, setPose } from '../stone-link.js';
import { toEdits } from '../loose.js';
import { copyText, download } from '../actions.js';
import { designs, loadPlate, papers, fonts, draw } from './print.js';
import { zip } from './pair.js';

const $ = selector => document.querySelector(selector);
const q = new URLSearchParams(location.search), start = performance.now();
const DEFAULT_RECIPE = '坦桑石，长春花形，6.26 毫米，深浅0.45';
const stage = $('#stage'), by = $('#in-by'), msg = $('#in-msg'), date = $('#in-date'), zoom = $('#zoom');
const flip = $('#flip'), panel = $('#controls'), progress = $('#progress');
let id = Object.hasOwn(designs,q.get('design')) ? q.get('design') : 'A';
let tone = q.get('tone') === 'light' ? 'light' : 'dark';
let side = q.get('side') === 'back' ? 'back' : 'front';
let stone, card, photo, palette, atlas, plates;
let paperLight, photoTone;
const fire = $('#fire');
const angle = (key, fallback) => q.has(key) && Number.isFinite(+q.get(key)) ? +q.get(key) % (2*Math.PI) : fallback;
const lightPose = { spin:0, az:angle('az',2.46), elev:Math.max(.23,Math.min(1.4,angle('elev',.72))) };
fire.checked = q.get('fire') === '1';
let optics, adjusting = false;
let rendering = true, exporting = false, turning = false, pendingPhoto = false;
let guard;
let paperSeq = 0, photoSeq = 0, typeSeq = 0, syncTimer, typeTimer;
const ready = () => !!plates && !adjusting && !rendering && !exporting && !turning && !pendingPhoto;
by.value = (q.get('by') || '').trim().slice(0,24);
msg.value = (q.get('msg') ?? '给你一小块会拐弯的光。').slice(0,40);
date.value = parseDateISO(q.get('d')).iso;
zoom.value = q.get('zoom') || 100;

let statusTimer;
function report(message) {
  clearTimeout(statusTimer);
  $('#status').textContent = message;
  statusTimer = setTimeout(() => { $('#status').textContent = ''; }, 4000);
}
function buttons() {
  for (const b of document.querySelectorAll('#downloads button,#save-glb,#copy-link,#enlarge')) b.disabled = !ready();
  panel.disabled = exporting || adjusting || turning || pendingPhoto || !photo;
  fire.disabled = exporting || turning || adjusting;
  for (const b of flip.children) b.disabled = exporting || turning || adjusting;
  $('.fire').hidden = !optics || tone !== 'dark';
  $('#front').style.touchAction = fire.checked && optics && tone === 'dark' ? 'none' : 'pan-y';
  $('#tip').textContent = side === 'back' ? '正反面共用同一种纸色' :
    fire.checked && optics && tone === 'dark' ? '拖动空白处调整光线，拖动主体旋转' :
    stone ? '拖动宝石调整角度，双击回正' : '左右拖动花朵调整角度';
  $('#slot')?.toggleAttribute('inert', exporting || rendering || side === 'back');
  stage.setAttribute('aria-busy',String(rendering));
  progress.hidden = !rendering;
}
function failure(err) {
  clearTimeout(guard);
  console.error(err);
  progress.hidden = false;
  progress.textContent = '暂时无法预览，请确认 WebGL 2 已开启或重新加载。';
  const reload = document.createElement('button');
  reload.textContent = '重试';
  reload.onclick = () => location.reload();
  progress.append(reload);
}
function contents() {
  const data = cardFields(card, {
    by: by.value.trim(), msg: msg.value.trim(), date: parseDateISO(date.value),
    photo, palette, zoom: Number(zoom.value),
  });
  return { ...data, lightPose, optics:fire.checked ? optics : null, moving:adjusting || turning };
}
function sync() {
  if (!card) return;
  clearTimeout(syncTimer);
  const url = new URL(location.href), p = url.searchParams;
  if (stone) {
    p.delete('f'); p.delete('petal');
    p.set('r',card.line);
    p.set('pose',stone.mesh.quaternion.toArray().join(','));
  } else {
    p.delete('r');
    p.set('f',card.kind); p.set('petal',card.petal); p.set('t',card.t);
  }
  for (const [k,v] of Object.entries({ design:id, tone, side, zoom:zoom.value,
    d:parseDateISO(date.value).iso, msg:msg.value.trim(), by:by.value.trim() })) {
    if (k === 'by' && !v) p.delete(k);
    else p.set(k,v);
  }
  if (card.kind) p.set('spin',lightPose.spin);
  if (fire.checked && optics) {
    p.set('fire','1'); p.set('az',lightPose.az); p.set('elev',lightPose.elev);
  } else { p.delete('fire'); p.delete('az'); p.delete('elev'); }
  history.replaceState(history.state,'',url);
  return url;
}
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync,200);
}
function preview(thumbnails = true) {
  if (!photo) return;
  const data = contents();
  $('#front').setAttribute('aria-label', [data.name,designs[id].name,designs[id][tone][0],'正面'].join('，'));
  $('#back').setAttribute('aria-label', [data.name,'背面',...card.rows.flat(),data.by,data.msg,data.date].filter(Boolean).join('，'));
  if (!rendering && plates) {
    draw($('#front'), { id,tone,data,plate:plates[0] });
    if (!turning) draw($('#back'), { id,tone,data,plate:plates[1],back:true });
  }
  if (atlas && thumbnails) {
    for (const thumb of $('#designs').children) {
      draw(thumb.firstElementChild, { id:thumb.dataset.id,tone,data,plate:atlas,thumb:true });
    }
  }
  $('#count').textContent = msg.value.length + ' / 40';
  $('output').value = zoom.value+'%';
}
function selectSide(next) {
  side = next;
  stage.classList.toggle('flipped', side==='back');
  for (const b of flip.children) {
    const active = b.dataset.side === side;
    b.setAttribute('aria-pressed',String(active));
    $('#'+b.dataset.side).setAttribute('aria-hidden',String(!active));
  }
  buttons();
  scheduleSync();
}

async function select(next,stock) {
  const seq = ++paperSeq;
  id = next; tone = stock;
  rendering = true;
  progress.textContent = '正在铺纸…';
  buttons();
  const template = designs[id];
  $('#slot')?.style.setProperty('--center', template.center / 5 + '%');
  $('#slot')?.style.setProperty('--size', template.size / 4 + '%');
  for (const b of $('#designs').children) b.setAttribute('aria-pressed',String(b.dataset.id===id));
  for (const b of $('#tones').children) {
    const key = b.dataset.tone;
    b.setAttribute('aria-pressed',String(tone===key));
    b.querySelector('span').textContent = template[key][0];
    b.querySelector('i').style.backgroundColor = template[key][1];
  }
  scheduleSync();
  try {
    if (stone && stock === 'light') paperLight ??= stone.preparePaperLight();
    const [current, relight] = await Promise.all([papers(next,stock), paperLight]);
    if (seq !== paperSeq) return;
    // 先同步切棚，再换照片。快速来回切时，晚到的纸张和拍摄结果都不能覆盖新选择。
    relight?.(stock === 'light');
    if (!photo || (relight && photoTone !== stock)) {
      const image = await card.image();
      if (seq !== paperSeq) return;
      photo = image;
      photoTone = stock;
      palette = samplePalette(photo);
      optics = stone ? collectLight(stone.mesh,stone.camera) : photo.optics;
    }
    plates = current;
    rendering = false;
    preview();
    buttons();
    report('');
  } catch (err) {
    if (seq !== paperSeq) return;
    if (!photo) throw err;
    progress.textContent = '这款纸张加载失败，请重选款式重试。';
    console.warn(err);
  }
}

function navigation() {
  const back = $('#return');
  if (!stone) {
    back.textContent = '回花册';
    back.href = 'flowers.html?' + new URLSearchParams({k:card.kind,petal:card.petal,t:card.t});
    return;
  }
  if (q.get('from') === 'book') {
    back.textContent = '回宝石册';
    back.href = 'book.html';
    back.onclick = e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (document.referrer.split('?')[0] === back.href && history.length > 1) {
        e.preventDefault();
        history.back();
      } else {
        const s = stone.parsed, g = stone.gem, edits = toEdits(s);
        if (s.mm != null) edits.mm = s.mm;
        const light = +stone.getAttribute('light');
        const lamp = Math.log(1 / (1900 / 6500 + light * (1 - 1900 / 6500))) / Math.log(6500 / 1900);
        sessionStorage.setItem('book', JSON.stringify({p:g.species,t:s.t,sel:s.key,edits:{[s.key]:edits},lamp,uv:stone.getAttribute('uv')}));
      }
    };
  } else if (q.get('from') === 'stone' || (q.has('r') && q.get('from') !== 'home')) {
    const update = () => { back.href = stoneLink('stone.html',card.line,+q.get('light'),q.get('uv'),stone); };
    back.textContent = '回裸石页';
    update();
    back.onclick = update;
  }
}

function lighting() {
  const canvas = $('#front');
  let drag;
  fire.onchange = () => { selectSide('front'); preview(); };
  canvas.onpointerdown = e => {
    if (!ready() || side !== 'front' || !e.isPrimary || e.button !== 0) return;
    const box = canvas.getBoundingClientRect();
    const { center, size } = designs[id];
    const flower = !stone && Math.hypot((e.clientX-box.left)*400/box.width-200,
      (e.clientY-box.top)*500/box.height-center) < size*.4*zoom.value/100;
    if (!flower && !(fire.checked && optics && tone==='dark')) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { ...lightPose, id:e.pointerId, x:e.clientX, y:e.clientY, width:box.width, flower };
    adjusting = true; buttons();
  };
  canvas.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    const x = (e.clientX-drag.x)/drag.width, y = (drag.y-e.clientY)/drag.width;
    if (drag.flower) lightPose.spin = drag.spin + x*7;
    else {
      lightPose.az = drag.az + x*3.6;
      lightPose.elev = Math.max(.23, Math.min(1.4,drag.elev+y*1.45));
    }
    preview(false);
  };
  canvas.onlostpointercapture = e => {
    if (drag?.id !== e.pointerId) return;
    drag = null; adjusting = false; buttons(); preview(); scheduleSync();
  };
}

function rotation() {
  stone.pad.part.add('turn');
  stone.pad.addEventListener('pointerdown',e=>{
    if (stone.held?.id !== e.pointerId) return;
    turning = true;
    ++photoSeq;
    buttons();
  });
  stone.addEventListener('poseframe',()=>{
    if (!turning) return;
    photo = stone.canvas;
    if (fire.checked) optics = collectLight(stone.mesh,stone.camera);
    preview(false);
  });
  // 松手后等最后一次姿态更新，再换高清照片，丢弃上一次滑动的异步结果。
  async function finish() {
    if (stone.held || !turning) return;
    stone.turn.speed = 0;
    turning = false;
    pendingPhoto = true;
    const seq = ++photoSeq;
    await new Promise(requestAnimationFrame);
    if (seq !== photoSeq) return;
    try {
      const next = await card.image();
      if (seq !== photoSeq) return;
      photo = next;
      optics = collectLight(stone.mesh,stone.camera);
      palette = samplePalette(photo);
      pendingPhoto = false;
      preview(); buttons(); scheduleSync();
    } catch { report('高清拍摄失败，请再次转动宝石。'); }
  }
  for (const ev of ['pointerup','pointercancel','lostpointercapture']) stone.pad.addEventListener(ev,finish);
}

function refreshType() {
  const seq = ++typeSeq;
  return fonts(card.cnName+card.rows.flat().join('')+by.value+msg.value).then(()=>{
    if (seq === typeSeq) preview();
  });
}

function output(back, target=document.createElement('canvas')) {
  target.width = 2160; target.height = 2700;
  draw(target,{ id,tone,data:contents(),plate:plates[back?1:0],back });
  return target;
}

async function save(mode) {
  if (!ready()) return;
  exporting = true;
  buttons(); report('正在准备文件…');
  try {
    const title = card.cnName + '-' + card.cutWord;
    if (mode === 'glb') {
      await download(await stone.toGLB(),`${title}-${card.L.toFixed(2)}mm.glb`);
    } else {
      await refreshType();
      const base = title + '-' + designs[id].name + '-' + designs[id][tone][0];
      const files = [];
      const target = document.createElement('canvas');
      for (const face of mode === 'pair' ? ['front','back'] : [mode]) {
        output(face==='back',target);
        const blob = await new Promise(ok=>target.toBlob(ok,'image/png'));
        if (!blob) throw new Error('PNG');
        files.push([base+'-'+face+'.png',blob]);
      }
      target.width = target.height = 1;
      if (mode === 'pair') await download(await zip(files),base+'.zip');
      else await download(files[0][1],files[0][0]);
    }
    report('文件已生成');
  } catch (err) {
    console.warn(err); report('导出失败，请稍后重试或单独保存。');
  } finally {
    exporting = false; buttons();
  }
}

async function init() {
  const small = loadPlate('small.webp').catch(() => null);
  const webgl = document.createElement('canvas').getContext('webgl2');
  if (!webgl) throw new Error('需要 WebGL 2');
  webgl.getExtension('WEBGL_lose_context')?.loseContext();
  guard = setTimeout(() => {
    if (!photo) progress.textContent = '正在拍摄，首次加载需要一点时间…';
  }, 7000);
  const flower = q.has('f') && await flowerCard(q.get('f'),q.get('petal'),q.get('t'));
  if (flower) {
    card = flower;
    lightPose.spin = angle('spin',0);
    $('#slot').remove(); $('#save-glb').remove();
    $('#by-label').textContent = '作品署名';
  } else {
    stone = $('gem-stone');
    setLight(stone,q);
    stone.setAttribute('recipe',q.get('r') || DEFAULT_RECIPE);
    const first = new Promise((ok,fail) => {
      const timeout = setTimeout(()=>fail(new Error('拍摄超时')),90000);
      stone.addEventListener('load',()=>{ clearTimeout(timeout); ok(); },{once:true});
    });
    await import('../gem-stone.js');
    await first;
    setPose(stone,q);
    card = stoneCard(stone);
  }
  navigation();
  $('#subject').textContent = card.cnName;
  const origin = card.rows.find(([key])=>key==='产地')?.[1];
  $('#recipe-label').textContent = card.line + (origin ? ' · 产地 ' + origin : '');
  for (const [key, d] of Object.entries(designs)) {
    const b = document.createElement('button'), thumb = document.createElement('canvas');
    b.dataset.id = key;
    thumb.width = 160; thumb.height = 200;
    thumb.setAttribute('aria-hidden','true');
    b.append(thumb,d.name);
    b.onclick = () => select(key,tone);
    $('#designs').append(b);
  }
  [atlas] = await Promise.all([small,fonts(card.cnName+card.rows.flat().join('')+by.value+msg.value)]);
  for (const b of $('#tones').children) b.onclick = () => select(id,b.dataset.tone);
  for (const b of flip.children) b.onclick = () => selectSide(b.dataset.side);
  for (const input of [by,msg,date,zoom]) input.oninput = () => {
    if (input !== date) selectSide(input === zoom ? 'front':'back');
    preview(); scheduleSync();
    clearTimeout(typeTimer); typeTimer=setTimeout(refreshType,130);
  };
  date.onchange = () => { date.value = parseDateISO(date.value).iso; preview(); scheduleSync(); };
  $('#reset').onclick = () => {
    zoom.value = 100; lightPose.spin = 0; lightPose.az = 2.46; lightPose.elev = .72;
    zoom.oninput();
  };
  for (const mode of ['front','back','pair','glb']) {
    const b = $('#save-'+mode);
    if (b) b.onclick = () => save(mode);
  }
  $('#copy-link').onclick = async () => {
    const url = sync(); url.searchParams.delete('from');
    if (await copyText(url.href)) report('已复制，链接包含署名和赠言。');
  };
  const dialog = $('#detail');
  $('#enlarge').onclick = () => { output(side==='back',$('#detail canvas')); dialog.showModal(); };
  $('#close').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  dialog.onclose = () => { $('#detail canvas').width = 1; };
  if (stone) rotation();
  lighting();
  selectSide(side);
  await select(id,tone);
  clearTimeout(guard);
  window.__exportCardDataURL = side => output(side==='back').toDataURL('image/png');
  window.__cardReadyMs = Math.round(performance.now() - start);
  document.title = '纪念卡 · ready';
}

init().catch(failure);
