// 名册是索引。同一页的深浅、切工等仍由原有的工作台保存。
export function shelf({ pages, labels, pick, title }) {
  const nav = document.getElementById('shelf');
  const dialog = document.getElementById('catalog');
  const search = dialog.querySelector('input');
  const results = dialog.querySelector('.results');
  const open = document.getElementById('browse');
  const count = dialog.querySelector('output');
  const original = Array.from(nav.children);
  const list = pages.flatMap((key,index) => labels(key).map(([name, keywords, item]) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => { dialog.close(); pick(index,item); };
    b.dataset.index = index;
    results.append(b);
    return { b, match: (name+' '+keywords).toLowerCase(), item };
  }));
  function filter() {
    const term = search.value.trim().toLowerCase();
    let n = 0;
    for (const {b,match,item} of list) {
      b.hidden = term ? !match.includes(term) : !!item;
      if (!b.hidden) ++n;
    }
    count.textContent = n ? n + (term?' 个匹配结果':' 个分类') : '没有找到，换个名称试试';
  }
  search.oninput = filter;
  search.onkeydown = e => {
    const first = results.querySelector('button:not([hidden])');
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); first?.click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); first?.focus(); }
  };
  open.onclick = () => {
    search.value = '';
    filter();
    dialog.showModal();
    results.scrollTop = 0;
    search.focus();
  };
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
  nav.setAttribute('aria-label', title);
  nav.addEventListener('wheel',e => {
    if (e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY) return;
    const previous = nav.scrollLeft;
    nav.scrollLeft += e.deltaY;
    if (previous !== nav.scrollLeft) e.preventDefault();
  }, {passive:false});
  return index => {
    const current = original[index];
    original.forEach((b,i)=>b.setAttribute('aria-pressed',String(i === index)));
    list.forEach(({b,item}) => b.classList.toggle('current',!item && Number(b.dataset.index)===index));
    if (current && nav.scrollWidth > nav.clientWidth) {
      const dist = current.getBoundingClientRect().left - nav.getBoundingClientRect().left;
      if (dist < 4 || dist+current.offsetWidth > nav.clientWidth-4) {
        nav.scrollLeft += dist - (nav.clientWidth-current.offsetWidth)/2;
      }
    }
  };
}

export function accessBench(bench) {
  // 选材后会重新生成切工缩略图、滑杆和选项。复用原有的点击路径。
  const update = () => {
    for (const c of bench.querySelectorAll('canvas')) {
      c.tabIndex = 0;
      c.setAttribute('role','button');
      c.setAttribute('aria-label',c.title);
      c.setAttribute('aria-pressed', String(c.classList.contains('on')));
    }
    for (const input of bench.querySelectorAll('input[type=range]')) {
      const label = input.closest('.brow')?.querySelector('.lab')?.textContent;
      if (label) input.setAttribute('aria-label',label);
    }
    for (const b of bench.querySelectorAll('.opts button,#pat button')) {
      b.setAttribute('aria-pressed',String(b.classList.contains('on')));
    }
  };
  new MutationObserver(update).observe(bench,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  bench.addEventListener('keydown', e => {
    if (e.target.localName !== 'canvas' || ![' ','Enter'].includes(e.key)) return;
    e.preventDefault();
    const idx = [...bench.querySelectorAll('canvas')].indexOf(e.target);
    e.target.click();
    const next = bench.querySelectorAll('canvas')[idx];
    next?.focus({preventScroll:true});
  });
  update();
}
