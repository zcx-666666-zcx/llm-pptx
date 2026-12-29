#!/usr/bin/env node
// Use with a trusted local export. Exercise the links a presenter clicks,
// including files in the subdirectories of a combined make run.
import {chromium,webkit} from 'playwright-core';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,realpath,stat,writeFile} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  help:{type:'boolean',short:'h'}
}});
const engine=values.engine;
if(values.help||positionals.length!==1||!['chrome','msedge','webkit','chromium'].includes(engine)){
  console.log('npm run proof:entry -- index.html [--engine chrome|msedge|webkit|chromium] [--output artifacts]');
  process.exit(values.help?0:2);
}
const file=await realpath(positionals[0]);
const source=await readFile(file,'utf8');
const data=source.match(/<script type="application\/json" id="deck">(.*?)<\/script>/s)?.[1];
if(!data||basename(file)!=='index.html')throw Error('请指定制作目录里的 index.html，放映厅请用 proof:showcase');
const {files,pages,durationMs}=JSON.parse(data);
const url=pathToFileURL(file);
for(const {href,bytes} of Object.values(files)){
  const target=await realpath(fileURLToPath(new URL(href,url)));
  const name=relative(dirname(file),target);
  assert(name&&!isAbsolute(name)&&!name.split(sep).includes('..'));
  assert.equal((await stat(target)).size,bytes);
}
await mkdir(resolve(values.output),{recursive:true});
const out=await mkdtemp(join(resolve(values.output),'entry-proof-'));
console.log(out);
const report={engine,complete:false,viewports:[],errors:[],networkRequests:0};
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:engine==='chromium'?undefined:engine
});
report.version=browser.version();
async function check(width,height,touch){
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true,acceptDownloads:true});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,160)));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++;});
  const run={width,height,touch,pages:pages.length,links:Object.keys(files).length};
  report.viewports.push(run);
  const click=locator=>touch?locator.tap():locator.click();
  const open=async()=>{
    await p.goto(url.href);
    await p.evaluate(()=>Promise.all([...document.images].map(im=>im.decode())));
    const links=await p.evaluate(()=>Object.fromEntries(Array.from(document.links,
      a=>[a.id.slice(5),a.getAttribute('href').split('#')[0]])));
    assert.deepEqual(links,Object.fromEntries(Object.entries(files).map(([k,f])=>[k,f.href])));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await p.locator('#rail button').count(),pages.length);
  };
  await open();
  await p.screenshot({path:join(out,width+'.jpg'),fullPage:true,quality:86});
  if(!touch){
    const event=Promise.race([
      p.waitForEvent('download').then(download=>({download})),
      p.context().waitForEvent('page').then(tab=>({tab}))
    ]);
    await p.locator('#file-static').click();
    const {download,tab}=await event;
    if(download){
      assert.equal(await download.failure(),null);
      assert.equal((await stat(await download.path())).size,files.static.bytes);
      run.download=download.suggestedFilename();
    }else{
      await tab.waitForURL(new URL(files.static.href,url).href);
      run.openedLocalLink=true;
      await tab.close();
    }
    assert.equal(p.url(),url.href);
    await p.locator('summary').click();
    assert.deepEqual((await p.locator('#paths dd').allTextContents()).sort(),
      Object.values(files).map(f=>decodeURIComponent(f.href)).sort());
    await p.locator('summary').click();
  }
  if(files.inspection){
    await click(p.locator('#file-inspection'));
    await p.waitForURL(new URL(files.inspection.href,url).href);
    assert.equal(await p.locator('script').count(),0);
    const inspected=await p.locator('article').count();
    assert(inspected>=pages.length);
    assert.equal(await p.locator('.stats b').first().textContent(),String(inspected));
    const more=p.locator('details:not([open]) summary');
    if(await more.count())await click(more);
    await p.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1);
    await p.screenshot({path:join(out,'inspection-'+width+'.jpg'),fullPage:true,quality:86});
    run.inspected=inspected;
    await open();
  }
  if(pages.length){
    const i=Math.min(4,pages.length-1),page=pages[i],tile=p.locator('#rail button').nth(i);
    await click(tile);
    assert.equal(await p.locator('#still').getAttribute('alt'),page.label);
    if(i){
      await p.keyboard.press('ArrowLeft');
      assert.equal(await p.locator('#still').getAttribute('alt'),pages[i-1].label);
      await click(p.locator('#next'));
    }
    assert.equal(await tile.getAttribute('aria-current'),'true');
    if(files.video){
      assert.equal(await p.locator('#cue').textContent(),page.cues[0].text);
      assert.equal(await p.locator('#seek').inputValue(),String(page.startMs));
      await click(p.locator('#play'));
      await p.waitForFunction(t=>{const v=document.querySelector('#film');
        return !v.hidden&&!v.paused&&v.currentTime*1000>t+260;
      },page.startMs);
      await click(p.locator('#play'));
      const clip=await p.locator('#film').evaluate(v=>({width:v.videoWidth,paused:v.paused,ms:Math.round(v.currentTime*1000)}));
      assert(clip.paused&&clip.ms<page.startMs+page.durationMs);
      assert.equal(clip.width,width<=790&&files.mobileVideo?1280:1920);
      run.preview=clip;
      await p.locator('#seek').evaluate((s,t)=>{s.value=t;s.dispatchEvent(new Event('input'));},durationMs-600);
      await p.waitForFunction(t=>{const v=document.querySelector('#film');
        return !v.seeking&&Math.abs(t-600-v.currentTime*1000)<100;
      },durationMs);
      await click(p.locator('#play'));
      await p.waitForFunction(()=>document.querySelector('#film').ended&&!document.querySelector('#still').hidden);
      await click(p.locator('#play'));
      await p.waitForFunction(()=>{const v=document.querySelector('#film');return !v.paused&&v.currentTime>0&&v.currentTime<2;});
      await click(tile);
      assert(await p.locator('#film').evaluate(v=>v.paused&&v.hidden));
      run.replayed=true;
    }else assert(!(await p.locator('#play').isVisible()));
    for(const id of ['player','rehearsal']){
      if(!files[id])continue;
      await open();
      await click(tile);
      const chosen=id==='player'&&width<=790&&files.mobilePlayer?'mobilePlayer':id;
      await click(p.locator('#file-'+chosen));
      await p.waitForURL(new URL(files[chosen].href+'#slide='+(i+1),url).href);
      if(id==='rehearsal'){
        await p.waitForFunction(label=>document.querySelector('#label')?.textContent===label,page.label);
        if(page.cues)assert.equal(await p.locator('#live').textContent(),page.cues[0].text);
        if(page.startMs!==undefined)assert.equal(await p.locator('#progress').inputValue(),String(page.startMs));
      }else{
        await p.waitForFunction(n=>parseInt(document.querySelector('#counter')?.textContent,10)===n&&
          document.querySelector('#screen video')?.readyState>=2,i+1);
      }
      run[chosen]=page.page;
    }
  }
  await p.context().close();
  console.log(width,'px',run.links,'files',run.pages,'pages');
}
try{
  await check(1366,768,false);
  await check(390,844,true);
  await check(320,620,true);
  assert.equal(report.networkRequests,0);
  assert.deepEqual(report.errors,[]);
  report.complete=true;
}finally{
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  await browser.close();
}
