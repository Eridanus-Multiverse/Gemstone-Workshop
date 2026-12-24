// 花体的品名。先缩字号，缩过头就在空格处断成两行，长名字也还是这张卡上最大的字。
export function titleLines(ctx, value, px, width, face='"Atelier Script", cursive') {
  const measure = parts => {
    ctx.save(); ctx.font = px+'px '+face; ctx.letterSpacing = '0px';
    const wide = Math.max(...parts.map(s => ctx.measureText(s).width)); ctx.restore();
    return wide;
  };
  const set = (lines, most) => { const wide = measure(lines), size = Math.min(most,px*width/wide); return { lines, px:size, wide:wide*size/px }; };
  const whole = set([value],px), words = value.split(' ');
  if (whole.px > px*.62 || words.length < 2) return whole;
  const splits = words.slice(1).map((_,i) => [words.slice(0,i+1).join(' '),words.slice(i+1).join(' ')]);
  const best = splits.map(lines => set(lines,px*.64)).sort((a,b) => b.px-a.px)[0];
  return best.px > whole.px ? best : whole;
}

// 折行：先分词，标点跟着前一个词；行数能少则少，行尽量断在标点后面、长短匀称，不把词拆开
const LEAD = /^[，。、；：！？,.!?;:）」』》】)”’…]/, STOP = /[，。、；：！？,.!?;:…]\s*$/, OPEN = /[（「『《【(“‘]$/;
const wide = s => [...s.trim()].reduce((n,c) => n + (c.codePointAt(0) < 256 ? .5 : 1), 0);   // 西文字母占半个字
function words(line, limit) {
  const parts = Intl.Segmenter ? [...new Intl.Segmenter('zh',{ granularity:'word' }).segment(line)].map(s => s.segment) : [...line];
  const out = [];
  for (const p of parts) out.length && (LEAD.test(p) || !p.trim() || OPEN.test(out.at(-1))) ? out[out.length-1] += p : out.push(p);
  // 一个词比一行还长，只好按字拆
  return out.flatMap(w => wide(w) <= limit ? [w] : [...w].reduce((rows,c) => { wide(rows.at(-1)+c) > limit ? rows.push(c) : rows[rows.length-1] += c; return rows; },['']));
}
// 长署名对半折成两行：断在词的边上，长短尽量匀；一个长词占了大半，才从字中间断
export function halves(value) {
  const t = words(value.trim(),Infinity), all = wide(value);
  const [a,b] = t.slice(1).map((_,i) => [t.slice(0,i+1).join('').trim(),t.slice(i+1).join('').trim()])
    .sort((p,q) => Math.max(...p.map(wide))-Math.max(...q.map(wide)))[0] ?? [value,''];
  if (Math.max(wide(a),wide(b)) <= all*.62) return [a,b];
  const chars = [...value], half = Math.ceil(chars.length/2);
  return [chars.slice(0,half).join(''),chars.slice(half).join('')];
}
export function wrap(message, limit, most = Infinity) {
  return message.split('\n').flatMap(line => {
    const t = words(line.trim(),limit), n = t.length;
    if (!n) return [];
    const len = (i,j) => wide(t.slice(i,j).join('')), total = len(0,n);
    let best;
    for (let rows = Math.ceil(total/limit); rows <= n; rows++) {
      // cost[r][j]：前 j 个词排成 r 行最少亏多少。一行亏的是离平均长度的平方；不在标点后面断加 30，孤零零一两个字的行加 40
      const aim = total/rows, cost = [[0]], from = [[]];
      for (let r = 1; r <= rows; r++) {
        cost[r] = []; from[r] = [];
        for (let j = r; j <= n; j++) for (let i = r-1; i < j; i++) {
          const w = len(i,j), c = cost[r-1][i];
          if (c === undefined || w > limit) continue;
          const sum = c + (w-aim)**2 + (j === n || STOP.test(t[j-1]) ? 0 : 30) + (w < limit*.3 && n > j-i ? 40 : 0);
          if (cost[r][j] === undefined || sum < cost[r][j]) { cost[r][j] = sum; from[r][j] = i; }
        }
      }
      if (cost[rows][n] === undefined) continue;
      const score = cost[rows][n] + rows*4, cut = [];
      for (let r = rows, j = n; r > 0; j = from[r][j], r--) cut.unshift(t.slice(from[r][j],j).join('').trim());
      if (!best || score < best.score) best = { score, cut };
      if (rows >= most || best.cut.length < rows-1) break;
    }
    return best.cut;
  });
}

// 这行字不缩的话有多宽
export function span(ctx, value, font) {
  ctx.save(); ctx.font = font; ctx.letterSpacing = '0px';
  const width = ctx.measureText(value).width; ctx.restore();
  return width;
}

// 写在横线上的字：照基线落笔，高高低低的旧式数字也站得齐。放不下就缩
export function write(ctx, value, x, base, px, width, { align='left', fill, tracking=0, italic=false }) {
  ctx.save();
  const font = n => { ctx.font = (italic ? 'italic ' : '')+n+'px "Atelier Roman", "Gem Serif", "Songti SC", serif'; };
  font(px); ctx.letterSpacing = tracking+'px';
  let wide = ctx.measureText(value).width;
  if (wide > width) { ctx.letterSpacing = '0px'; wide = ctx.measureText(value).width; }
  if (wide > width) font(px*Math.max(.7,width/wide));
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = fill;
  ctx.fillText(value,x,base,width); ctx.restore();
}
