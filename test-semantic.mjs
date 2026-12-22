import assert from 'node:assert/strict';
import {extract} from './semantic-preview.mjs';
const run=text=>extract(text,'助手');
const facts='统一检索默认预算 2000 token。尚未验证真实准确率。';
assert.equal(run(facts).records[0].summary,facts);
assert.equal(extract('希望保留准确的信息，先确认方案','用户').records[0].type,'用户原话');
assert.equal(run('建议接入 Engram。').records[0].type,'助手建议或计划');
for(const value of ['API_KEY=abc','Bearer abc','私钥','x'.repeat(32),'https://test/?token=abc','password=demo']) {
  const out=run('检索策略 '+value+'\n\n'+facts);
  assert.equal(out.blocked,1);
  assert.equal(out.records[0].evidence,facts);
}
const test=run('检索 Z:/fixture/recall.mjs /home/example/note a@example.com 13800000000 10.0.0.1 https://example.com/?x=ok');
assert.equal(test.records[0].evidence,'检索 <PATH> <PATH> <EMAIL> <ID> <HOST> <URL>');
for(const size of [30,31]) assert.equal(run('~~~js\n'+Array(size).fill('recall();').join('\n')+'\n~~~').records.length,Number(size===30));
assert.equal(run('~~~js\nrecall.mjs').records.length,0);
assert.equal(run('-----BEGIN PRIVATE KEY-----\n\n'+facts).records.length,0);
const table='| 估算总输入 | 命中率 |\n| 108 | 100% |';
const note='仅统计预设事实，尚未评估模型准确率。';
assert.deepEqual(run(table+'\n\n'+note).records[0].context,[note]);
assert(run(table).records[0].review);
assert.equal(run(table+'\n\n密码 '+note).records[0].context,undefined);
console.log('Preview tests passed');
