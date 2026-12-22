/** Local inventory only. Never stages or exports files. Unknown files get metadata checks only. */
import {execFileSync,spawnSync} from 'node:child_process';
import {lstatSync,readFileSync,realpathSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

const root = resolve(import.meta.dirname,'..');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
Object.assign(env,{GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_CONFIG_NOSYSTEM:'1',
  GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null'});
function git(...args){
  return execFileSync('git',['--no-replace-objects','--no-optional-locks',...args],
    {cwd:root,env,encoding:'utf8',stdio:['ignore','pipe','pipe']});
}
const parts = s => s.split('\0').filter(Boolean);
const lines = s => s.split(/\r?\n/).filter(Boolean);
const candidates = new Set([
  'v2/live.template','v2/watch-usage.mjs','v2/usage.mjs','v2/test-usage.mjs','v2/memory-usage.mjs','v2/start-live.ps1',
  'v2/dashboard.template','v2/preview.html','v2/build-preview.mjs','v2/rounds.mjs',
  'v2/terminal.mjs','v2/test-terminal.mjs','v2/test-rounds.mjs','v2/test-dashboard.cjs',
  'v2/meter.mjs','v2/test-meter.mjs','v2/demo.html','v2/README.md','v2/ISOLATION.md',
  'v2/isolation-probe.mjs','v2/ContainerFixture.cs','v2/test-container.ps1','v2/git-audit.mjs','v2/test-git-audit.mjs'
]);
// Existing repository files remain outside the proposed release list, even if clean.
const review = new Set([...candidates,'README.md','LICENSE','demo.mjs','test-reviewed-recall.mjs','semantic-preview.mjs','test-semantic.mjs','.gitignore','CURRENT.md','START.md','RECALL.md',
  'codex-local.ps1','history.mjs','recall.mjs','recall.ps1','test-engram.mjs',
  'test-obelisk.mjs','test-obelisk.ps1','test-recall.mjs']);
const rules = {
  hostPath:/\b[A-Z]:[\\/](?:Users|Projects|CodexData)[\\/]/i,
  uuid:/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i,
  key:/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:sk-|ghp_|github_pat_)[\w-]{20,}/,
  review:/^[-*] E[1-6] .+|mnemosyne\/v1\//m,
  fingerprint:/\b[0-9a-f]{64}\b/i,
  binary:/\0|\uFFFD/
};
const protectedPaths = ['.local/probe.html','reports/probe.html','private-data/a','.env',
  '.codex/config.toml','ENGRAM-REVIEW.md','REVIEW.md','IMPORT.md','RECOVERY.md','OFFLINE.md',
  'sample.db','sample.db-shm','sample.db-wal','sample.sqlite','sample.jsonl','sample.log','sample.bak'];
function audit(){
  const local=resolve(root,'.local');
  if(realpathSync.native(local)!==local || !lstatSync(local).isDirectory() ||
     resolve(git('rev-parse','--show-toplevel').trim())!==root) throw Error();
  const reportDir='.local/git-audit-'+randomUUID();
  const report=reportDir+'/inventory.json';
  const check=spawnSync('git',['-c','core.excludesFile='+env.GIT_CONFIG_GLOBAL,
    'check-ignore','--no-index','-z','--stdin'],{cwd:root,env,encoding:'utf8',input:[...protectedPaths,report].join('\0')+'\0'});
  if(![0,1].includes(check.status)) throw Error();
  const ignored=new Set(parts(check.stdout));
  const missing=protectedPaths.filter(x=>!ignored.has(x));
  const cache = new Map();
  function inspect(path,mode,id){
    if (!review.has(path)) return {path,flags:['outside-review']};
    if (!candidates.has(path)) return {path,metadataOnly:true,flags:[]};
    if (mode && !/^100(644|755)$/.test(mode)) return {path,flags:['nonregular']};
    const key=id || path;
    if(!cache.has(key)){
      let content;
      if(id) content=git('cat-file','blob',id);
      else {
        const full=resolve(root,path);
        const stat=lstatSync(full,{throwIfNoEntry:false});
        if(!stat) return {path,flags:['missing']};
        if(!stat.isFile() || stat.nlink!==1 || realpathSync.native(full)!==full)
          return {path,flags:['redirected']};
        content=readFileSync(full,'utf8');
      }
      cache.set(key,Object.keys(rules).filter(k=>rules[k].test(content)));
    }
    return {path,flags:cache.get(key)};
  }
  function entries(raw){
    return parts(raw).map(line=>{
      const tab=line.indexOf('\t');
      const [mode,id]=line.slice(0,tab).split(' ').filter(field=>field!=='blob' && field!=='commit');
      return inspect(line.slice(tab+1),mode,id);
    });
  }
  const commits=lines(git('rev-list','--all','--reflog'));
  const history=commits.map(commit=>({commit,files:entries(git('ls-tree','-rz',commit))}));
  const index=entries(git('ls-files','-sz'));
  const working=parts(git('ls-files','-coz','--exclude-standard')).map(path=>inspect(path));
  const staged=parts(git('diff','--cached','--no-renames','--name-only','-z','--no-ext-diff'));
  const unreachable={};
  for(const line of lines(git('fsck','--connectivity-only','--no-reflogs','--unreachable','--no-progress'))){
    const type=line.split(' ')[1];
    unreachable[type]=(unreachable[type]||0)+1;
  }
  const absent=[...candidates].filter(path=>!working.some(f=>f.path===path&&!f.flags.includes('missing')));
  const alerts=files=>files.filter(f=>candidates.has(f.path)&&f.flags.length).length;
  const deletedCandidates=staged.filter(p=>candidates.has(p)&&!index.some(f=>f.path===p));
  const summary={
    deletedCandidates:deletedCandidates.length,
    indexAlerts:alerts(index),outsideStaged:staged.filter(p=>!candidates.has(p)).length,
    outsideIndex:index.filter(f=>f.flags.includes('outside-review')).length,
    historyCandidateAlerts:history.reduce((n,c)=>n+alerts(c.files),0),
    commits:commits.length,index:index.length,staged:staged.length,working:working.length,
    remotes:lines(git('remote')).length,historyFlags:history.flatMap(c=>c.files).filter(f=>f.flags.length).length,
    candidateCount:candidates.size-absent.length,
    candidateAlerts:alerts(working),
    missingIgnore:missing.length,missingCandidates:absent.length,unreachable
  };
  summary.candidatesOK=!(deletedCandidates.length||absent.length||summary.candidateAlerts||summary.indexAlerts);
  summary.checkOK=summary.candidatesOK&&!missing.length&&!summary.outsideStaged&&!summary.outsideIndex;
  summary.repositoryReviewRequired=true;
  if(!ignored.has(report) || !ignored.has('.local/probe.html') || index.some(f=>/^\.local(?:\/|$)/i.test(f.path))){
    summary.checkOK=false;
    console.log(JSON.stringify(summary),'NO_REPORT');
    process.exitCode=1;
    return;
  }
  const dir=resolve(root,reportDir);
  mkdirSync(dir);
  writeFileSync(resolve(dir,'inventory.json'),JSON.stringify({
    summary,missing,absent,deletedCandidates,history,index,staged,working,candidates:[...candidates],
    notice:'Inventory only. No approval to publish. No orphan contents, ignored files or unknown paths scanned.'
  },null,2),{flag:'wx'});
  console.log(JSON.stringify(summary),dir);
  if(!summary.checkOK) process.exitCode=1;
}
try { audit(); }
catch {
  console.error('Audit incomplete. Check repository, Git and .local directory.');
  process.exitCode=2;
}
