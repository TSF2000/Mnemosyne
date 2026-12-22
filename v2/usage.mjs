// Only recognize envelope metadata. Never JSON.parse a session line.
const envelope=/^\{"timestamp":"([\dT:.Z+-]+)",[^{}\\]{0,512}"type":"event_msg","payload":\{"type":"(token_count|task_started)"/;
const keys=['input_tokens','cached_input_tokens','output_tokens','reasoning_output_tokens','total_tokens'];
function usage(match) {
  if (!match) return null;
  let v;
  try { v=JSON.parse(match[1]); } catch {return null}
  const numbers=keys.map(k=>v[k]);
  return numbers.every(n=>Number.isSafeInteger(n)&&n>=0) ? numbers : null;
}
export function counters(group=false) {
  let previous, seq=0, skipped=0, pending='', discard=false;
  const rows=[];
  function line(text) {
    const m=envelope.exec(text);
    if(!m)return;
    if(m[2]==='task_started'){if(group)seq++;return}
    const stamp=Date.parse(m[1]);
    const next=usage(text.match(/"total_token_usage":(\{[a-z_":,\d]+\})/));
    const last=usage(text.match(/"last_token_usage":(\{[a-z_":,\d]+\})/));
    if(!next||!Number.isFinite(stamp)){skipped++;return}
    if(previous && next.every((n,i)=>n===previous[i]))return;
    let diff=previous ? next.map((n,i)=>n-previous[i]) : last;
    if(diff?.some(n=>n<0))diff=last;
    previous=next;
    if(!diff || !diff[4]){skipped++;return}
    const id=seq||-(rows.length+1);
    const prior=rows.at(-1);
    if(prior?.id===id){
      prior.numbers=diff.map((n,i)=>prior.numbers[i]+n);
      prior.count++;
      prior.stamp=stamp;
    }else rows.push({id,stamp,count:1,numbers:diff});
  }
  return {
    // Drop non-event payloads early. Only retain an incomplete numeric event prefix.
    push(bytes){
      const chunks=bytes.toString('latin1').split('\n');
      for(let i=0;i<chunks.length;i++){
        if(!discard)pending+=chunks[i];
        if(i<chunks.length-1){
          if(!discard)line(pending);
          pending='';discard=false;
        }else if(pending.length>65536 || (pending.length>1024 && !envelope.test(pending))){
          pending='';discard=true;
        }
      }
    },
    read(){return {rows:rows.slice().reverse(),totals:previous,skipped,grouped:seq>0}}
  };
}
