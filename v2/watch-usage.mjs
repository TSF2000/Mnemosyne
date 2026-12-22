import {openSync,readSync,closeSync,fstatSync,realpathSync,lstatSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {resolve,join,basename,dirname,toNamespacedPath,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {counters} from './usage.mjs';
import {dir,keyFor,memoryTotals} from './memory-usage.mjs';

const root=resolve(import.meta.dirname,'..');
const template=readFileSync(new URL('./live.template',import.meta.url),'utf8');
const cache=new Map(), buf=Buffer.alloc(65536);
function scan(file){
  const fd=openSync(file,'r');
  try{
    const {size,ino,mtimeMs}=fstatSync(fd);
    let item=cache.get(file);
    if(!item || item.ino!==ino || item.offset>size || (size===item.offset && mtimeMs!==item.mtimeMs))
      item={ino,offset:0,stats:counters(true)};
    while(item.offset<size){
      const n=readSync(fd,buf,0,Math.min(buf.length,size-item.offset),item.offset);
      if(!n)throw Error();
      item.stats.push(buf.subarray(0,n));
      buf.fill(0);
      item.offset+=n;
    }
    item.mtimeMs=mtimeMs;
    cache.set(file,item);
    return item.stats.read();
  } finally {closeSync(fd)}
}
function watch(){
  if(process.cwd()!==root||realpathSync.native(root)!==root)throw Error();
  const home=dirname(realpathSync.native(join(process.env.USERPROFILE,'.codex','sessions')));
  const index=join(home,'state_5.sqlite');
  if(realpathSync.native(index)!==index || !lstatSync(index).isFile())throw Error();
  const db=new DatabaseSync(index,{readOnly:true,timeout:1200});
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
  const query=db.prepare('SELECT id,rollout_path FROM threads WHERE cwd COLLATE NOCASE IN (?,?,?)');
  if(realpathSync.native(dirname(dir))!==dirname(dir))throw Error();
  mkdirSync(dir,{recursive:true});
  const target=join(dir,'index.html');
  let first=true;
  function update(){
    if(realpathSync.native(dir)!==dir)throw Error();
    const memory=memoryTotals(), sessions=[],seen=new Set();
    let missing=0;
    for(const {id,rollout_path} of query.all(root,toNamespacedPath(root),root.split(sep).join('/'))){
      try{
        const key=keyFor(id);
        const file=realpathSync.native(rollout_path);
        if(!['sessions','archived_sessions'].some(sub=>file.startsWith(join(home,sub)+sep)) ||
           !basename(file).startsWith('rollout-') || !file.endsWith('-'+id+'.jsonl'))throw Error();
        const stat=lstatSync(file);
        if(!stat.isFile()||stat.nlink!==1||seen.has(file))throw Error();
        seen.add(file);
        const snap=scan(file);
        if(!snap.totals){missing++;continue}
        sessions.push({...snap,key,memory:memory.get(key)??null});
      }catch{missing++}
    }
    for(const file of cache.keys())if(!seen.has(file))cache.delete(file);
    sessions.sort((a,b)=>(b.rows[0]?.stamp??0)-(a.rows[0]?.stamp??0));
    const at=Date.now();
    const temp=join(dir,randomUUID()+'.tmp');
    writeFileSync(temp,template.replace('/*SNAPSHOT*/null',JSON.stringify({sessions,at,missing})),{flag:'wx'});
    renameSync(temp,target);
    if(first)console.log('Live dashboard: sessions',sessions.length,'missing',missing);
    first=false;
  }
  update();
  if(process.argv.includes('--once')){db.close();return}
  setInterval(()=>{try{update()}catch{console.error('Dashboard update failed, retrying')}},5000);
}
try{watch()}catch{console.error('Project index or private dashboard unavailable');process.exitCode=1}
