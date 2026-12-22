import {session} from './meter.mjs';

function count(n) {
  if (!Number.isSafeInteger(n) || n<0) throw RangeError('invalid count');
  return n;
}

// One instance per trusted session. No disk access or retained payload.
export function tracker() {
  const start=session();
  let project, current, rows=[];
  function clear() {
    start(null,null,false);
    project=current=undefined;
    rows=[];
  }
  function begin(binding,task,allowed,comparison) {
    if (project!==binding) clear();
    const round=start(binding,task,allowed,comparison);
    if (!round) { clear(); return null; }
    project=binding;
    current=round;
    return Object.freeze({
      record:round.record,
      finish({restored,lookups,dedup,ms,empty=false,sources=[]}={}) {
        if (current!==round) return null;
        const stats=round.read();
        current=undefined;
        start(null,null,false);
        if (!stats) return null;
        if (typeof empty!=='boolean' || (empty && (stats.used || restored || lookups || sources.length)) ||
            !Array.isArray(sources) || sources.length>2000 ||
            !Array.from(sources).every(s=>typeof s==='string' && /^S[1-9]\d{0,5}$/.test(s)))
          throw RangeError('invalid round');
        const row=Object.freeze({...stats,restored:count(restored),lookups:count(lookups),
          dedup:count(dedup),ms:count(ms),empty,sources:Object.freeze([...new Set(sources)])});
        rows.unshift(row);
        return row;
      }
    });
  }
  return Object.freeze({begin,clear,history:()=>rows.slice()});
}

// Deterministic, fictional. Only the first pair reproduces the memory figures
// from the reference scenario. No real dates, query strings or identifiers.
export function demoRounds() {
  const app=tracker(), binding={};
  const data=[[0,'14:32',71,2861],[0,'13:08',326,null],[0,'11:26',150,100],[0,'09:14',0,0]];
  for(let d=1;d<=34;d++) {
    if(d===2){ data.push([d,'10:15',0,null]); continue; }
    const used=100+(d*137)%547;
    data.push([d,'10:15',used,d===4?used:d%9===0?null:900+(d*383)%1960]);
  }
  return data.map(([day,time,used,tokens],i)=>{
    const task={};
    const round=app.begin(binding,task,true,{binding,task,approved:true,method:'v2',tokens});
    round.record('abc'.repeat(used));
    const restored=used ? 6-i%5 : 0;
    const row=round.finish({restored,lookups:used?2-i%3:day===2?1:0,dedup:used?4-i%4:0,
      ms:used||day===2?18+i%13:0,empty:used===0 && day===0,sources:Array.from({length:restored},(_,k)=>'S'+(k+1))});
    return {...row,day,time};
  });
}
