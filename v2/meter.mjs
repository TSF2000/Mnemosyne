// Host-only accounting. Opaque references are for correlation, never authorization.
const limit = 2000;
const valid = n => Number.isSafeInteger(n) && n >= 0;
function summary(used, base) {
  if (!valid(used) || used > limit) throw RangeError('invalid usage');
  const baseline = valid(base) && base > 0 ? base : null;
  const delta = baseline === null ? null : baseline - used;
  return Object.freeze({used, remaining:limit-used, baseline, delta,
    percent:delta === null ? null : 100*delta/baseline});
}

export function session() {
  let current;
  return function start(binding, task, allowed, comparison) {
    current = null;
    if (allowed !== true || !binding || !task || typeof binding !== 'object' || typeof task !== 'object') return null;
    const id = current = Symbol();
    const base = comparison?.approved === true && comparison.binding === binding &&
      comparison.task === task && comparison.method === 'v2' ? comparison.tokens : null;
    let units = 0;
    return Object.freeze({
      // Pass the exact serialized addition, including separators, only once.
      record(part) {
        if (current !== id) return null;
        if (typeof part !== 'string') { current = null; return null; }
        let next = units;
        for (const ch of part) {
          next += ch.codePointAt(0)<128 ? 2 : 9;
          if (next > limit*6) return null;
        }
        units = next;
        return summary(Math.ceil(units/6),base);
      },
      read() { return current === id ? summary(Math.ceil(units/6),base) : null; },
      html() { return current === id ? render([summary(Math.ceil(units/6),base)]) : null; }
    });
  };
}

function bar(name,n,max,color) {
  return `<div class="label"><span>${name}</span><b>${n}</b></div>
<div class="track"><div style="width:${100*n/max}%;background:var(--${color})"></div></div>`;
}

// Only numeric aggregates and fixed labels enter the document.
export function render(rows, demo=false) {
  const cards = rows.map(({used,baseline},i)=>{
    const {delta,percent} = summary(used,baseline);
    const title = demo ? ['统一检索 · 命中 4/4','仅摘要 · 命中 2/4','无基线','零基线','用量增加'][i] : '第 '+(i+1)+' 轮';
    const change = delta === null ? '暂无可比基线' : delta===0 ? '与基线持平' :
      (delta>0?'节省 ':'增加 ')+Math.abs(delta)+' token · '+Math.abs(percent).toFixed(1)+'%';
    const total = demo && i < 2;
    const memory = total ? [71,36][i] : used;
    const max = Math.max(used,baseline);
    return `<details ${i===0?'open':''}><summary>${title}<strong>${total?"总输入 ":""}${used} token</strong></summary>
<section><div class="label"><span>记忆用量 ${memory} / 2000</span><span>剩余 ${limit-memory}</span></div>
<div class="track"><div style="width:${memory/20}%;background:var(--ink)"></div></div>
<h2 class="${delta<0?'up':''}">${change}</h2>
${delta===null?'':bar('可比基线',baseline,max,'gray')+bar('本轮输入',used,max,'accent')}
</section></details>`;
  }).join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>逐轮记忆用量</title><style>
:root{color-scheme:light dark;--ink:light-dark(#173248,#e1eef7);--gray:light-dark(#8499ad,#8399b1);--accent:light-dark(#007361,#58d6be);--line:color-mix(in srgb,var(--gray) 19%,transparent)}
body{font:16px/1.6 system-ui,sans-serif;color:var(--ink);margin:5vh auto;padding:0 5%;max-width:680px;font-variant-numeric:tabular-nums}
small,h2{color:var(--accent)}small{letter-spacing:.12em;font-weight:700}h1{margin:6px 0}p,footer{font-size:14px}details{border-top:1px solid var(--line)}summary{cursor:pointer;font-weight:600;padding:17px 0}strong{float:right}
section{padding:0 0 25px}.label{display:flex;justify-content:space-between;font-size:14px}.track{margin:6px 0 14px;background:var(--line);height:12px}.track div{height:100%}h2{font-size:21px;margin:22px 0 12px}.up{color:light-dark(#a33c0b,#ffab74)}footer{border-top:1px solid var(--line);padding-top:16px}
@media(max-width:450px){strong{display:block;float:none;margin-left:20px}}
</style><small>MNEMOSYNE / ${demo?'虚构情景':'本地估算'}</small><h1>逐轮记忆用量</h1>
<p>${demo?'前两项使用同一虚构任务的全量总输入作基线，总输入与记忆用量各自向上取整。仅摘要遗漏两项事实。其余为边界测试。':'仅统计记忆输入。离线校验时表示预计用量，未向会话交付。'}</p>
${cards}<footer>按完整文本估算 token，含来源和换行。剩余额度与节省量分开计算。展开各项查看明细。</footer></html>`;
}

export function demoPage() {
  return render([[108,2898],[72,2898],[130],[130,0],[150,100]]
    .map(([used,base])=>summary(used,base)),true);
}
