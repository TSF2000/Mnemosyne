import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {demoRounds} from './rounds.mjs';

const template=new URL('dashboard.template',import.meta.url);
const target=new URL('preview.html',import.meta.url);

export function preview() {
  const html=readFileSync(template,'utf8').replaceAll('\r\n','\n');
  if(html.split('<!--DATA-->').length!==2) throw Error('Expected exactly one data slot');
  const json=JSON.stringify(demoRounds()).replaceAll('<','\\u003c');
  return html.replace('<!--DATA-->',()=>'<script type="application/json" id="rounds">'+json+'</script>');
}
if (process.argv[1] && resolve(process.argv[1])===import.meta.filename) {
  const file=lstatSync(target,{throwIfNoEntry:false});
  if(file && (!file.isFile() || file.nlink!==1)) throw Error('Unsafe output');
  writeFileSync(target,preview());
}
