const sensitive = /密钥|口令|密码|私钥|凭据|证书|令牌|连接串|授权码|验证码|access.key|api[ _-]?key|secret|password|passwd|bearer|authorization|cookie|token\s*[:=]|\.env\b|-----BEGIN|(?:sk|ghp|github_pat)[_-][\w-]+|[a-z]+:\/\/[^\s/]*@|(?:账号|姓名|用户名|联系人|user(?:name)?)\s*[:=]|[\u0000-\u0008\u000b-\u001f\u202a-\u202e]/i;
const topics=[
  ['验证与指标',/命中率|输入量|测试通过|模拟任务|验证结果|验证通过|测试结果/],
  ['限制与待办',/尚未|仍为|未启用|下一步|待办|未验证|未测试/],
  ['检索与索引',/检索|索引|去重|追溯|中文搜索|归档|预算|项目隔离/],
  ['接入与配置',/recall|Engram|Obelisk|SQLite|Node 24|MCP|codex-local|\.mjs|\.ps1/i],
  ['项目要求',/离线|脱敏|保留|准确|确认方案|付费 API/]
];
function* blocks(text) {
  let fence='', lines=[];
  for(const line of text.replace(/\r\n/g,'\n').split('\n')) {
    const marker=line.trim().match(/^(?:~{3,}|\x60{3,})/)?.[0];
    if(fence) {
      if(line.trim()===fence) {
        yield {code:true,body:lines.join('\n')};
        lines=[]; fence='';
      } else lines.push(line);
    } else if(marker || !line.trim()) {
      if(lines.length) yield {body:lines.join('\n')};
      lines=[]; fence=marker||'';
    } else lines.push(line);
  }
  if(fence) yield {unsafe:true};
  else if(lines.length) yield {body:lines.join('\n')};
}
function redact(body) {
  if(sensitive.test(body) || /[?&](?:key|auth|sig|token)=/i.test(body)) return;
  const clean=body
    .replace(/\b[\w.+-]+@[\w.-]+/g,'<EMAIL>')
    .replace(/(?:https?|ssh|ftp):\/\/[^\s)）]+/gi,'<URL>')
    .replace(/(?:[a-z]:[\\/]|\\\\|\/(?:home|Users|root|var|etc|mnt)\/)[^\s)）]+/gi,'<PATH>')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:[\da-f]{0,4}:){3,}[\da-f:]+|[\da-f]*::[\da-f:]+|\b[\w.-]+\.(?:local|lan|internal|corp)\b/gi,'<HOST>')
    .replace(/\+?\d(?:[ -]?\d){9,17}X?/gi,'<ID>')
    .replace(/[\w.-]+\?[^\s)）]+/g,'<URL>');
  if(sensitive.test(clean) || /[\w+=-]{24,}|@|[a-z]:[\\/]|[?&]\w+=/i.test(clean)) return;
  return clean;
}
export function extract(text,role) {
  const records=[];
  let blocked=0,masked=0,skipped=0;
  if(/-----BEGIN|<environment_context>|<system>|# AGENTS\.md/i.test(text)) return {records,blocked:1,masked,skipped};
  for(const {body,code,unsafe} of blocks(text)) {
    if(unsafe || body.length>1800 || (code && body.split('\n').length>30)) {skipped++;continue;}
    const evidence=redact(body);
    if(!evidence){blocked++;continue;}
    if(evidence!==body) masked++;
    const topic=topics.find(([,re])=>re.test(evidence))?.[0];
    if(!topic || /^#{1,6} [^\n]+$/.test(evidence) || evidence.trim().length<8 ||
      (code && !/recall|engram|obelisk|sqlite|\.mjs|\.ps1/i.test(evidence))) {skipped++;continue;}
    const type=role==='用户'?'用户原话':code?'代码示例':/建议|推荐|可以考虑|计划|下一步/.test(evidence)?'助手建议或计划':
      /验证|测试|命中|已完成|已实现/.test(evidence)?'助手当时报告':'助手陈述';
    // Extract complete sentences. Keep tables and code intact.
    const summary=code || evidence.includes('|') ? evidence :
      evidence.split(/(?<=。)/u).filter(s=>topics.some(([,re])=>re.test(s)) || /但|限制|未|仅|因为|由于|不支持/.test(s)).join('').trim();
    records.push({topic,role,type,summary:summary||evidence,evidence,code:!!code});
  }
  // Keep numeric tables with their method and caveats from this same answer.
  for(const table of records.filter(r=>!r.code && r.evidence.includes('|') && /命中率|总输入/.test(r.evidence))) {
    const notes=records.filter(r=>r!==table && !r.code && !r.evidence.includes('|') &&
      /估算|模拟任务|尚未评估|预设事实|样本|准确率/.test(r.evidence));
    if(notes.length) {
      table.context=notes.map(n=>n.evidence);
      table.summary=[table.summary,...table.context].join('\n');
    } else table.review='需核实指标口径';
  }
  return {records,blocked,masked,skipped};
}
