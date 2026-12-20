import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recall } from './recall.mjs';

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
  console.log(result.text);
} finally {
  rmSync(memory, {force:true});
  rmSync(history, {force:true});
  const { rmdirSync } = await import('node:fs');
  rmdirSync(dir);
}
