import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recall, estimate } from './recall.mjs';

const dir = mkdtempSync(join(tmpdir(), 'mnemo-demo-'));
const memory = join(dir, 'notes.db');
const history = join(dir, 'history.sqlite');
function fixture(path, sql) {
  const db = new DatabaseSync(path);
  try { db.exec(sql); } finally { db.close(); }
}
try {
  fixture(memory, `
    CREATE TABLE sessions(id, project, summary, ended_at);
    CREATE TABLE observations(id, project, title, content, updated_at, scope,
      deleted_at, superseded_by_sync_id, org, expires_at);
    INSERT INTO sessions VALUES ('a','demo','Cache uses SQLite。','2026-01-01'),
      ('b','other','Cache uses Redis。','2026-01-02');
  `);
  fixture(history, `
    CREATE TABLE sessions(id, project_path, jsonl_path);
    CREATE TABLE messages(uuid, session_id, timestamp, role, text);
    INSERT INTO sessions VALUES ('alpha','/demo','a.jsonl'),('beta','/other','b.jsonl');
    INSERT INTO messages VALUES
      ('alpha:7','alpha',1,'user','过期时间为 30 分钟。'),
      ('alpha:8','alpha',2,'user','过期时间为 30 分钟。'),
      ('beta:9','beta',3,'user','过期时间为 60 分钟。');
  `);
  const args = {project:'demo', projectPath:'/demo', memory, history, keywords:['Cache','过期时间']};
  const result = recall(args);
  assert.equal(result.text, '[session/a] Cache uses SQLite。\n[alpha:8] 过期时间为 30 分钟。');
  assert.deepEqual(result.missing, []);
  assert.equal(recall({...args, budget:1}).text, '');
  assert.equal(recall({...args, keywords:['Cache']}).historyStatus, '未查询');
  const notes = recall({...args, history:null});
  assert.deepEqual(notes.missing, ['过期时间']);
  const tight = recall({...args, budget:notes.tokens});
  assert.equal(tight.text, notes.text);
  assert.deepEqual(tight.missing, notes.missing);
  assert.deepEqual(recall({...args, keywords:['不存在']}).missing, ['不存在']);

  // Exercise the default budget with long, unpunctuated synthetic messages.
  const keywords = Array.from({length:12}, (_, i) => '压力词' + String(i).padStart(2, '0'));
  const db = new DatabaseSync(history);
  try {
    const insert = db.prepare("INSERT INTO messages VALUES (?, 'alpha', ?, 'user', ?)");
    for (const [i, term] of keywords.entries()) {
      insert.run('alpha:' + (10+i), 10+i, '例'.repeat(1600) + term + '证'.repeat(200));
    }
  } finally { db.close(); }
  const limited = recall({...args, keywords});
  assert.equal(limited.budget, 2000);
  assert.equal(limited.tokens, estimate(limited.text));
  assert.ok(limited.tokens > 1500 && limited.tokens <= limited.budget);
  assert.ok(limited.missing.length > 0 && limited.missing.length < keywords.length);
  assert.deepEqual(limited.missing, keywords.filter(term => !limited.text.includes(term)));
  console.log(result.text);
} finally {
  rmSync(memory, {force:true});
  rmSync(history, {force:true});
  const { rmdirSync } = await import('node:fs');
  rmdirSync(dir);
}
