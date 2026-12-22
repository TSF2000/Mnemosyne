import {counters} from './usage.mjs';
import assert from 'node:assert/strict';

const event=(type,info)=>JSON.stringify({timestamp:'2026-01-01T00:00:00Z',type:'event_msg',payload:{type,info}})+'\n';
const numbers=n=>({input_tokens:8*n,cached_input_tokens:3*n,output_tokens:2*n,reasoning_output_tokens:n,total_tokens:10*n});
const entry=n=>event('token_count',{total_token_usage:numbers(n),last_token_usage:numbers(1)});
const boundary=event('task_started',null);
const data=boundary+entry(1)+entry(1)+event('user_message','sensitive'+entry(9))+entry(2)+boundary+entry(3);
for(const group of [false,true]){
  const counter=counters(group);
  for(const byte of Buffer.from(data))counter.push(Buffer.from([byte]));
  assert.equal(counter.read().rows.length,group?2:3);
  assert.equal(counter.read().rows.at(-1).count,group?2:1);
  assert.equal(counter.read().totals[4],30);
  assert(!JSON.stringify(counter.read()).includes('sensitive'));
  counter.push(Buffer.from(event('token_count',null)+entry(1)));
  assert.equal(counter.read().skipped,1);
  assert.equal(counter.read().totals[4],10);
}
console.log('Numeric usage, grouping, chunk boundaries, deduplication and reset passed');
