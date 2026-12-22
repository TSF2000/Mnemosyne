import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {recall} from './recall.mjs';

function seed(file, sql) {
  const db = new DatabaseSync(file);
  try { db.exec(sql); } finally { db.close(); }
}

// Count the entire expected output independently, including references and line breaks.
function cost(text) {
  const ascii = (text.match(/[\x00-\x7f]/g) ?? []).length;
  return Math.ceil(ascii / 3 + (Array.from(text).length - ascii) * 1.5);
}

const dir = mkdtempSync(join(tmpdir(), 'mnemo-reviewed-'));
try {
  const memory = join(dir, 'notes.sqlite');
  const history = join(dir, 'reviewed.sqlite');
  const options = {memory, history, project:'mnemosyne', projectPath:'Z:/fiction'};
  function check(keywords, text, missing = [], overrides = {}, historyStatus = '已查询') {
    const result = recall({...options, keywords, ...overrides});
    assert.deepEqual(result, {text, tokens:cost(text), budget:overrides.budget ?? 2000,
      missing, historyStatus});
  }

  seed(memory, `
    CREATE TABLE sessions(id, project, summary, ended_at);
    CREATE TABLE observations(id, project, scope, title, content, updated_at,
      deleted_at, superseded_by_sync_id, org, expires_at);
    INSERT INTO sessions VALUES ('sky','mnemosyne','星图已绘制。',1);
  `);
  const summary = '[session/sky] 星图已绘制。';
  // An existing database without history tables makes an accidental lookup fail.
  check(['星图','绘制'], summary, [], {history:memory}, '未查询');

  seed(history, `
    CREATE TABLE sessions(id PRIMARY KEY, project, project_path);
    CREATE TABLE messages(uuid PRIMARY KEY, session_id, timestamp, role, text);
    CREATE TABLE reviewed(uuid PRIMARY KEY, group_no INTEGER);
    INSERT INTO sessions VALUES
      ('a','mnemosyne','Z:/fiction'), ('b','mnemosyne','Z:/fiction'),
      ('c','other','Z:/fiction'), ('d','mnemosyne','Z:/elsewhere');
    INSERT INTO messages VALUES
      ('a:1','a',1,'assistant','星图旧版。'),
      ('a:9','a',9,'assistant','表格 | 月台 | 次数'),
      ('a:10','a',8,'assistant','结果 | 北站 | 7'),
      ('a:11','a',7,'assistant','估算方法为逐班计数。'),
      ('a:12','a',6,'assistant','限制为仅含夜班。'),
      ('a:20','a',5,'user','保留蓝票。'),
      ('b:20','b',4,'user','另存红票。'),
      ('b:30','b',3,'assistant','建议增设灯塔。'),
      ('c:31','c',2,'assistant','异项目。'),
      ('d:32','d',2,'assistant','异路径。'),
      ('a:33','a',2,'assistant','未审核。');
    INSERT INTO reviewed VALUES ('a:1',1), ('a:9',4), ('a:10',4), ('a:11',4),
      ('a:12',4), ('a:20',5), ('b:20',5), ('b:30',6), ('c:31',4), ('d:32',4);
  `);
  const group4 = [
    '[助手当时报告 组4 a:9 a:10 a:11 a:12] 表格 | 月台 | 次数',
    '结果 | 北站 | 7',
    '估算方法为逐班计数。',
    '限制为仅含夜班。'
  ].join('\n');
  const terms = ['北站','夜班'];
  check(['北站',' 北站 ','夜班','逐班'], group4);
  check(terms, group4, [], {budget:cost(group4)});
  check(terms, '', terms, {budget:cost(group4)-1});
  const combined = summary + '\n' + group4;
  check(['星图', ...terms], combined);
  check(['星图', ...terms], summary, terms, {budget:cost(combined)-1});
  check(['蓝票','红票'], '[用户历史要求 组5 a:20 b:20] \na:20 保留蓝票。\nb:20 另存红票。');
  check(['灯塔'], '[助手建议 组6 b:30] 建议增设灯塔。');
  const excluded = ['异项目','异路径','未审核'];
  check(excluded, '', excluded);
  check(['异项目'], '', ['异项目'], {project:'other'});
  check(terms, '', terms, {projectPath:'Z:/elsewhere'});
} finally {
  rmSync(dir, {recursive:true});
}
assert.equal(existsSync(dir), false);
console.log('Reviewed recall passed. Temporary directory removed.');
