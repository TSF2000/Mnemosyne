import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {session,render,demoPage} from './meter.mjs';

const start=session(), a={}, b={}, task={};
const ref={binding:a,task,approved:true,method:'v2',tokens:2898};
assert.equal(start(a,task,false,ref),null);
assert.equal(start(a,task,undefined,ref),null);
for (const change of [{binding:b},{task:{}},{approved:false},{method:'other'},{tokens:0},{tokens:-1}]) {
  assert.equal(start(a,task,true,{...ref,...change}).read().delta,null);
}
const first=start(a,task,true,ref);
assert.equal(first.record('abc'.repeat(108)).delta,2790);
assert.equal(first.read().percent.toFixed(1),'96.3');
const other=start(b,task,true,ref);
assert.equal(first.read(),null);
assert.equal(first.record('x'),null);
assert.equal(other.read().baseline,null);
assert.equal(other.record('a').used,1);
assert.equal(other.record('\nb').used,1);
assert.equal(other.record('字🌱').used,4);
assert.equal(other.record('abc'.repeat(1997)),null);
assert.equal(other.read().used,4);
assert.equal(other.record('abc'.repeat(1996)).remaining,0);
assert.equal(other.record('x'),null);
start(null,null,false);
assert.equal(other.read(),null);
const increase=start(a,task,true,{...ref,tokens:1});
const row=increase.record('secret');
assert.equal(row.delta,-1);
const html=render([{...row,query:'secret'},row]);
assert(!/secret|script|fetch|localStorage/i.test(html));
assert.match(html,/第 2 轮/);
assert.match(html,/增加 1 token/);
assert.throws(()=>render([{used:'<img>'}]));
const demo=demoPage();
assert.equal(readFileSync(new URL('demo.html',import.meta.url),'utf8'),demo);
for(const value of ['2898','108 token','72 token','2790 token · 96.3%','剩余 1929','增加 50 token']) assert(demo.includes(value));
assert.equal(demo.match(/暂无可比基线/g).length,2);

assert.equal(start('project','task',true),null);
assert.equal(increase.html(),null);
const active=start(a,task,true,ref);
assert.equal(active.record('a'.repeat(6000)).used,2000);
assert.match(active.html(),/剩余 0/);
assert.equal(active.record(undefined),null);
assert.equal(active.html(),null);
console.log('Meter and demo passed');
