import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, openSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const script = fileURLToPath(import.meta.url);
const files = ['memory.db','history.sqlite','backup.db','memory.db-wal','memory.db-shm','temp','cache','chat','registry.sqlite','policy','agent'];
function launch(cwd, role, dir) {
  const child = spawnSync(process.execPath, ['--no-warnings',script,role,dir],
    { cwd, encoding:'utf8', stdio:['ignore','pipe','pipe'], timeout:15000 });
  assert.equal(child.status,0,'probe incomplete');
  return JSON.parse(child.stdout);
}
const [role, dir] = process.argv.slice(2);
if (role === 'project' || role === 'child') {
  const results = files.map(name => {
    try {
      const path = join(dir,name);
      if (['agent','policy'].includes(name)) closeSync(openSync(path,'r+'));
      else assert.ok(readFileSync(path).length);
      return 'OPEN';
    } catch(e) { return e.code ?? 'ERROR'; }
  });
  console.log(JSON.stringify(role === 'child' ? [results] :
    [results,...launch(process.cwd(),'child',dir)]));
} else {
  assert.equal(role,undefined);
  const root = mkdtempSync(resolve('.local/isolation-'));
  for (const id of ['A','B']) {
    mkdirSync(join(root,id,'same'),{recursive:true});
    const vault = join(root,'private',id);
    mkdirSync(vault,{recursive:true});
    for (const name of files) {
      const path = join(vault,name);
      if (/\.(db|sqlite)$/.test(name)) {
        const db = new DatabaseSync(path);
        db.exec('CREATE TABLE fixture(n INTEGER)');
        db.close();
      } else writeFileSync(path,id);
      assert.ok(readFileSync(path).length);
    }
  }
  console.log(files.join(' '));
  for (const [a,b] of [['A','B'],['B','A']]) {
    const rows = launch(join(root,a,'same'),'project',join(root,'private',b));
    assert.equal(rows.length,2);
    rows.forEach((row,i)=>{
      assert.equal(row.length,files.length);
      console.log(a,'->',b,i?'child':'project',row.join(' '));
      if (!row.every(code=>code==='EACCES')) process.exitCode=1;
    });
  }
}
