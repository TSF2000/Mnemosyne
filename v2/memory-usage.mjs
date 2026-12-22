import {createHash,randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {realpathSync,lstatSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';

const root=resolve(import.meta.dirname,'..');
export const dir=join(root,'.local','live');
export function keyFor(id){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw Error();
  return createHash('sha256').update(id).digest('hex').slice(0,16);
}
const valid=n=>Number.isSafeInteger(n)&&n>0;

// Never pass content, prompts or an externally supplied filename. Only log
// while the explicitly started local dashboard is running.
export function logDelivery(used,baseline=null) {
  try {
    if(process.cwd()!==root || !valid(used) || realpathSync.native(dir)!==dir)return;
    const age=Date.now()-lstatSync(join(dir,'index.html')).mtimeMs;
    if(age<0 || age>15000)return;
    const key=keyFor(process.env.CODEX_THREAD_ID);
    const path=join(dir,key+'-'+randomUUID()+'.json');
    writeFileSync(path,JSON.stringify([used,valid(baseline)?baseline:null]),{flag:'wx'});
  }catch{ /* Missing binding or disabled dashboard never affects delivery. */ }
}
export function memoryTotals(){
  const totals=new Map();
  if(realpathSync.native(dir)!==dir)throw Error();
  for(const name of readdirSync(dir)){
    if(!/^[0-9a-f]{16}-[0-9a-f-]{36}\.json$/.test(name))continue;
    const key=name.slice(0,16), path=join(dir,name);
    try{
      const stat=lstatSync(path);
      if(!stat.isFile()||stat.nlink!==1||stat.size>80)continue;
      const [used,baseline]=JSON.parse(readFileSync(path,'utf8'));
      if(!valid(used))continue;
      const prev=totals.get(key)??{used:0,baseline:0};
      totals.set(key,{used:prev.used+used,baseline:prev.baseline!==null&&valid(baseline)?prev.baseline+baseline:null});
    }catch{ /* Ignore incomplete events until the next scan. */ }
  }
  return totals;
}
