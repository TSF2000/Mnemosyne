import {resolve} from 'node:path';

const modes = ['silent','compact','detail'];
const count = n => Number.isSafeInteger(n) && n >= 0;

// A disabled session passes null. Never echo user text, paths, or raw source names.
export function formatRound(row, mode='compact') {
  if (mode === 'silent' || !row) return '';
  if (!modes.includes(mode)) throw RangeError('未知显示模式');
  const {used, remaining, baseline, restored, lookups, dedup, ms, sources} = row;
  if (![used,remaining,restored,lookups,dedup].every(count) ||
      remaining !== 2000-used || !Number.isFinite(ms) || ms < 0 ||
      !Array.isArray(sources)) throw RangeError('无效的轮次统计');
  const state = row.empty === true ? '空项目 · 暂无已保存记忆' : !used ? '本轮无命中' : '';
  const compact = ['Mnemosyne',state || `恢复 ${restored} 条 · 补查 ${lookups} 次`,
    `约 ${used}/2000 token`];
  let comparison = '暂无可比基线';
  if (count(baseline) && baseline > 0) {
    const delta = baseline-used;
    const label = delta === 0 ? '与基线持平' :
      `${delta>0?'节省':'增加'} ${(100*Math.abs(delta)/baseline).toFixed(1)}%`;
    compact.push(label);
    comparison = `基线 ${baseline} token · ${label}` +
      (delta ? `（${Math.abs(delta)} token）` : '');
  }
  if (mode === 'compact') return compact.join(' · ');

  const ids = new Set(sources.filter(id=>typeof id==='string' && /^S[1-9]\d{0,5}$/.test(id)));
  const progress = Math.floor(used/100);
  const part = used%100 ? '▏▎▍▌▋▊▉'[Math.floor((used%100)*7/100)] : '';
  const bar = ('█'.repeat(progress)+part).padEnd(20,'░');
  return [
    'Mnemosyne · ' + (state || '本轮记忆估算'),
    `用量  ${bar}  ${used}/2000 token · 剩余 ${remaining}`,
    `对比  ${comparison}`,
    `检索  恢复 ${restored} 条 · 补查 ${lookups} 次 · 去重 ${dedup} 条 · ${ms} ms`,
    `来源  ${[...ids].join(' · ') || '暂无可显示编号'}`
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [mode='compact', n='1', ...extra] = process.argv.slice(2);
  const {demoRounds} = await import('./rounds.mjs');
  const rows = demoRounds();
  const usage = `用法  node v2/terminal.mjs [compact|detail|silent] [1–${rows.length}]`;
  if (process.argv.length === 3 && ['-h','--help'].includes(mode)) {
    console.log([usage,'仅展示虚构数据，默认显示首轮。','compact 简洁 · detail 详情 · silent 静默'].join('\n'));
  } else if (extra.length || !modes.includes(mode) || !/^[1-9]\d*$/.test(n) || Number(n)>rows.length) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    const output = formatRound(rows[Number(n)-1], mode);
    if (output) console.log(`[虚构演示 #${Number(n)}] ${output}`);
  }
}
