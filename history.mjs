import {DatabaseSync} from 'node:sqlite';

// Literal substring search also matches terms inside unsegmented Chinese text.
export function searchHistory(api, term, projectPath, limit = 20) {
  if (!term.trim() || !projectPath || !Number.isSafeInteger(limit) || limit < 1) return [];
  return api.sql(`
    SELECT m.uuid, m.session_id, m.timestamp, m.role, m.text, s.jsonl_path
    FROM messages m JOIN sessions s ON s.id=m.session_id
    WHERE s.project_path=? COLLATE NOCASE AND instr(m.text, ?) > 0
    ORDER BY m.timestamp DESC, m.uuid DESC LIMIT ?
  `, projectPath.replaceAll('\\', '/'), term, limit).map(row => ({
    ...row, line: Number(row.uuid.split(':')[1])
  }));
}

// An archived copy can double sessions.message_count despite unique message UUIDs.
export function buildHistory(buildIndex, dbPath) {
  buildIndex();
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`WITH counts AS (
      SELECT session_id, count(*) AS n FROM messages GROUP BY session_id
    )
    UPDATE sessions SET message_count=counts.n FROM counts
    WHERE sessions.id=counts.session_id AND sessions.message_count<>counts.n`);
  } finally { db.close(); }
}
