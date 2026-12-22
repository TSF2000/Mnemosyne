import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {formatRound} from './terminal.mjs';

const row = Object.freeze({used:108, remaining:1892, baseline:2898, restored:6,
  lookups:2, dedup:4, ms:8.2, sources:['S1','S1','S2','S3\x1b[31m','secret','S4\n']});
assert.equal(formatRound(null),'');
assert.equal(formatRound(row,'silent'),'');
assert.match(formatRound(row),/节省 96\.3%/);
assert.doesNotMatch(formatRound(row),/\n|S1/);
const detail = formatRound(row,'detail');
assert.match(detail,/剩余 1892/);
assert.match(detail,/2790 token/);
assert.match(detail,/来源  S1 · S2$/);
assert.doesNotMatch(detail,/secret|\x1b|S3|S4/);
assert.match(formatRound({...row, baseline:100}),/增加 8\.0%/);
assert.match(formatRound({...row, baseline:108}),/持平/);
for (const baseline of [null,0,-1,'secret']) {
  assert.doesNotMatch(formatRound({...row,baseline}),/%|secret/);
  assert.match(formatRound({...row,baseline},'detail'),/暂无可比基线/);
}
assert.match(formatRound({...row,baseline:null,used:0,remaining:2000,restored:0,lookups:0}),/本轮无命中/);
assert.throws(()=>formatRound({...row,restored:'secret'}),RangeError);
assert.throws(()=>formatRound({...row,remaining:0}),RangeError);
assert.throws(()=>formatRound(row,'unknown'),RangeError);

const cli = (...args)=>spawnSync(process.execPath,
  [fileURLToPath(new URL('./terminal.mjs', import.meta.url)), ...args],{encoding:'utf8'});
const first = cli();
assert.equal(first.status,0,first.stderr);
assert.match(first.stdout,/虚构演示 #1/);
assert.match(cli('--help').stdout,/仅展示虚构数据/);
assert.equal(first.stdout,cli('compact','1').stdout);
assert.match(cli('detail','2').stdout,/来源/);
assert.match(cli('compact','4').stdout,/空项目/);
const silent = cli('silent');
assert.equal(silent.status,0);
assert.equal(silent.stdout+silent.stderr,'');
for (const args of [['secret'],['detail','0'],['compact','1','secret'],['compact','999999']]) {
  const result = cli(...args);
  assert.equal(result.status,2);
  assert.doesNotMatch(result.stderr,/secret/);
}
console.log('Terminal tests passed');
