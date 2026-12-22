const {chromium}=require('playwright'),assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('node:path').join(__dirname,'preview.html')).href;
(async()=>{
const browser=await chromium.launch({channel:process.env.MNEMO_BROWSER || 'chrome',headless:true,timeout:10000});
try {
for(const width of [1140,375,320]){
 const p=await browser.newPage({viewport:{width,height:860}});
 p.setDefaultTimeout(3500);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(r.url()!=url)errors.push('network')});
 await p.goto(url);
 console.log('Testing width',width);
 const colors=()=>p.evaluate(()=>['html','#theme','#hint','.day[aria-pressed=true]'].map(s=>{
   const css=getComputedStyle(document.querySelector(s));
   return [css.color,css.backgroundColor];
 }));
 await p.emulateMedia({colorScheme:'light'});
 const light=await colors();
 await p.emulateMedia({colorScheme:'dark'});
 const dark=await colors();
 dark.forEach((pair,i)=>assert.notDeepEqual(pair,light[i]));
 await p.selectOption('#theme','light');
 assert.deepEqual(await colors(),light);
 await p.emulateMedia({colorScheme:'light'});
 await p.selectOption('#theme','dark');
 assert.deepEqual(await colors(),dark);
 await p.selectOption('#theme','light dark');
 assert.deepEqual(await colors(),light);
 const key=k=>p.keyboard.press(k);
 const focused=selector=>p.evaluate(s=>document.activeElement.matches(s)&&
   document.activeElement.matches(':focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none',selector);
 await p.locator('[data-days="0"]').focus();
 await key('Tab');
 assert(await focused('#live summary'));

 for(const [days,count] of [[7,10],[30,33],[0,38]]){
 await p.locator('[data-days="'+days+'"]').press('Enter');
 assert.equal(await p.locator('#list > details').count(),count);
 const sample=JSON.parse(await p.locator('#rounds').textContent()).slice(0,count).filter(r=>r.baseline);
 const sum=key=>sample.reduce((total,r)=>total+r[key],0);
 const rate=100*(1-sum('used')/sum('baseline'));
 assert((await p.locator('#stats').innerText()).includes(rate.toFixed(1)+'%'));
 await p.locator('#plot button').first().press('Enter');
 assert.equal(await p.locator('#plot button').first().getAttribute('aria-pressed'),'true');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await p.selectOption('#theme','dark');
 await p.locator('[data-days="0"]').press('Enter');
 await p.locator('#prev').press('Enter');
 await key('Tab');
 assert(await focused('#next'));
 await key('Space');
 assert.equal(await p.locator('#next').getAttribute('aria-disabled'),'true');
 await key('Tab');
 for(const k of ['Home','ArrowRight','ArrowLeft','End']){
   await key(k);
   assert(await focused('.day[aria-pressed=true]'));
   assert.equal(await p.locator('.day[tabindex="0"]').count(),1);
   const day=p.locator('.day[aria-pressed=true]');
   assert(await day.evaluate(b=>{
     const rect=b.getBoundingClientRect(),clip=document.querySelector('#scroll').getBoundingClientRect();
     return rect.left>=clip.left-1&&rect.right<=clip.right+1;
   }));
   assert((await p.innerText('#hint')).startsWith(await day.innerText()));
   assert.equal(await day.evaluate(b=>!!b.previousElementSibling),['ArrowRight','End'].includes(k));
 }
 await key('Tab');
 assert(await focused('#list .row'));
 await p.selectOption('#mode','off');
 assert(await p.locator('#live').isHidden());
 await p.selectOption('#mode','full');
 await p.locator('#live .refs summary').press('Enter');
 assert(await p.locator('#live .refs p').isVisible());
 await p.locator('#list .row').nth(1).press('Enter');
 assert(await p.locator('#list > details').nth(1).evaluate(e=>e.open));
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const samples=JSON.parse(await p.textContent('#rounds'));
 const html=require('node:fs').readFileSync(new URL(url),'utf8');
 const empty=samples.find(r=>r.empty),miss=samples.find(r=>!r.empty&&!r.used);
 const unknown=samples.find(r=>r.used&&!r.baseline);
 for(const [data,message] of [
   [[], '暂无轮次记录'],[[empty],'空项目'],[[miss],'均未命中'],
   [[unknown],'暂无可比基线'],[[{...unknown,baseline:0}],'暂无可比基线'],
   [[{...samples[0],day:8}],'切换统计范围']
 ]){
   await p.goto('about:blank');
   await p.setContent(html.replace(/(<script type="application\/json" id="rounds">).*?<\/script>/,
     (_,start)=>start+JSON.stringify(data)+'</script>'));
   assert((await p.innerText('#hint')).includes(message));
   for(const id of ['chart','legend','nav'])assert(await p.locator('#'+id).isHidden());
   assert.equal(await p.locator('.day').count(),0);
   assert(!(await p.innerText('#stats')).includes('%'));
   assert.equal(await p.locator('#labels').isVisible(),!!(await p.locator('#list details').count()));
   if(!data.length)assert(await p.locator('#live').isHidden());
   if(data[0]?.used===unknown.used)assert((await p.innerText('#list')).includes(String(unknown.used)));
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await p.locator('[data-days="30"]').press('Enter');
 assert(await p.locator('#chart').isVisible());
 assert(await p.locator('#nav').isHidden());
 assert.deepEqual(errors,[]);
 await p.close();
}
}finally{await browser.close()}
})()
