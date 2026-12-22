import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {searchHistory} from './history.mjs';

export function estimate(text) {
  let ascii = 0, other = 0;
  for (const ch of text) ch.codePointAt(0) < 128 ? ascii++ : other++;
  return Math.ceil(ascii / 3 + other * 1.5);
}

function read(file, fn) {
  const db = new DatabaseSync(file, {readOnly:true});
  try { return fn(db); } finally { db.close(); }
}

function summaries(file, project, terms) {
  if (!file || !existsSync(file)) return [];
  const where = terms.map(() => 'instr(body, ?) > 0').join(' OR ');
  return read(file, db => db.prepare(`
    WITH notes AS (
      SELECT 'session/'||id AS source, summary AS body, ended_at AS stamp
      FROM sessions WHERE project=? AND summary IS NOT NULL
      UNION ALL
      SELECT 'obs/'||id, title||' '||content, updated_at FROM observations
      WHERE project=? AND scope='project' AND deleted_at IS NULL
        AND superseded_by_sync_id IS NULL AND org IS NULL
        AND (expires_at IS NULL OR datetime(expires_at)>datetime('now'))
    ) SELECT * FROM notes WHERE ${where}
    ORDER BY stamp DESC, source DESC LIMIT 100
  `).all(project, project, ...terms));
}

export function recall({project, projectPath, memory, history, keywords, budget=2000}) {
  const terms = [...new Set(keywords.map(t=>t.trim()).filter(Boolean))];
  if (!project || !projectPath || !terms.length || terms.length>32 ||
      !Number.isSafeInteger(budget) || budget<1) throw Error('请提供项目、1 至 32 个关键词和正整数预算');
  const missing = new Set(terms);
  const seen = new Set();
  let text = '', historyStatus = '未查询';
  function select(rows) {
    const candidates = [];
    for (const {body,source,stamp,atomic} of rows) {
      if (atomic) {
        candidates.push({snippet:body,source,stamp,hits:terms.filter(t=>body.includes(t))});
        continue;
      }
      for (const part of body.split(/\r?\n|(?<=[。！？])/u)) {
        const snippet = part.trim().replace(/\s+/gu,' ');
        const hits = terms.filter(t=>snippet.includes(t));
        if (!hits.length) continue;
        if (estimate(snippet) <= 450) {
          candidates.push({snippet,source,stamp,hits});
          continue;
        }
        // Keep long, unpunctuated log entries from consuming the entire budget.
        for (const term of hits) {
          const pos = snippet.indexOf(term);
          const start = Math.max(0,pos-80), end = pos+term.length+140;
          const excerpt = (start?'…':'')+snippet.slice(start,end)+(end<snippet.length?'…':'');
          candidates.push({snippet:excerpt,source,stamp,hits:hits.filter(t=>excerpt.includes(t))});
        }
      }
    }
    while (missing.size && candidates.length) {
      const gain = c=>c.hits.filter(t=>missing.has(t)).length;
      candidates.sort((a,b)=>gain(b)-gain(a) || b.hits.length-a.hits.length ||
        String(b.stamp).localeCompare(String(a.stamp)) || a.source.localeCompare(b.source));
      const best = candidates.shift();
      if (!gain(best)) break;
      const {snippet,source,hits} = best;
      if (seen.has(snippet)) continue;
      const next = text + (text?'\n':'') + '['+source+'] '+snippet;
      if (estimate(next)>budget) continue;
      text = next;
      seen.add(snippet);
      hits.forEach(t=>missing.delete(t));
    }
  }
  select(summaries(memory, project, terms));
  if (missing.size) {
    historyStatus = '无本地索引';
    if (history && existsSync(history)) {
      historyStatus = '已查询';
      const rows = read(history, db => {
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reviewed'").get()) {
          if (project!=='mnemosyne') return [];
          const grouped=new Map();
          for (const r of db.prepare(`SELECT m.*,v.group_no FROM messages m
            JOIN reviewed v USING(uuid) JOIN sessions s ON m.session_id=s.id
            WHERE s.project=? AND s.project_path=? COLLATE NOCASE ORDER BY m.rowid`)
            .all(project,projectPath.replaceAll("\\","/"))) {
            const label=r.role==="user"?"用户历史要求":r.group_no===6?"助手建议":"助手当时报告";
            const entry=grouped.get(r.group_no) ?? {atomic:true,source:label+" 组"+r.group_no,body:"",refs:new Set()};
            const ref=r.session_id+":"+r.uuid.split(":")[1];
            if (!entry.refs.has(ref)) {
              entry.source+=" "+ref;
              entry.refs.add(ref);
              if (r.group_no===5) entry.body+="\n"+ref+" ";
            }
            entry.body+=(entry.body && r.group_no!==5?"\n":"")+r.text;
            entry.stamp=r.timestamp;
            grouped.set(r.group_no,entry);
          }
          return [...grouped.values()];
        }
        const api = {sql:(sql,...args)=>db.prepare(sql).all(...args)};
        return [...missing].flatMap(term=>searchHistory(api, term, projectPath));
      });
      select(rows.map(r=>r.atomic?r:({body:r.text, stamp:r.timestamp, source:r.session_id+':'+r.line})));
    }
  }
  return {text, tokens:estimate(text), budget, missing:[...missing], historyStatus};
}

if (process.argv[1] && resolve(process.argv[1])===import.meta.filename) {
  const root = import.meta.dirname;
  const result = recall({project:'mnemosyne', projectPath:root,
    memory:resolve(root,'.local/memory/isolated/engram.db'),
    history:resolve(root,'.local/memory/obelisk-codex.sqlite'),
    keywords:process.argv.slice(2), budget:Number(process.env.MNEMO_BUDGET ?? 2000)});
  if (result.text) process.stdout.write(result.text+'\n', err => {
    if (!err) import('./v2/memory-usage.mjs')
      .then(m => m.logDelivery(result.tokens)).catch(() => {});
  });
  console.error(JSON.stringify({...result,text:undefined}));
}
