#!/usr/bin/env node
// Development check for a trusted local export. Each run edits a browser
// copy and reads the downloads from its temporary context. No deck is saved.
import {chromium,webkit} from 'playwright-core';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,realpath,stat,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {dirname,join,resolve} from 'node:path';
import {validateCaptions,subtitleFile} from '../src/story/captions.js';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  page:{type:'string'},help:{type:'boolean',short:'h'}
}});
const {engine}=values;
if(values.help||positionals.length!==1||!['chrome','msedge','webkit','chromium'].includes(engine)||
  (values.page!==undefined&&!/^[1-9]\d?$/.test(values.page))){
  console.log('npm run proof:rehearsal -- rehearsal.html [--page 2] [--engine chrome|msedge|webkit|chromium] [--output artifacts]');
  process.exit(values.help?0:2);
}
const file=await realpath(positionals[0]);
if(!/\.html$/i.test(file)||!(await stat(file)).isFile())throw Error('请指定本项目导出的本地排练页');
const original=JSON.parse(await readFile(join(dirname(file),'talk.json'),'utf8'));
const draft=validateCaptions(original,original);
const review=await readFile(join(dirname(file),'caption-review.json'),'utf8').then(JSON.parse).catch(e=>{
  if(e.code!=='ENOENT')throw e;
});
const index=values.page?draft.pages.findIndex(p=>p.page===Number(values.page)):0;
if(index<0)throw Error('讲稿中没有这一页');
const page=draft.pages[index];
const root=resolve(values.output);
await mkdir(root,{recursive:true});
const dir=await mkdtemp(join(root,'rehearsal-proof-'));
const report={engine,page:page.page,complete:false,networkRequests:0,errors:[],viewports:[]};
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:engine==='chromium'?undefined:engine
});
report.version=browser.version();
console.log(dir);

async function check(name,width,height,touch) {
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    offline:true,acceptDownloads:true});
  const p=await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,180)));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++});
  await p.goto(pathToFileURL(file).href);
  const el=id=>p.locator('#'+id);
  const click=locator=>touch?locator.tap():locator.click();
  assert.equal(await p.locator('#pages button').count(),draft.pages.length);
  const movie=await el('film').evaluate(v=>v.hasAttribute('src'));
  if(movie)await el('film').waitFor({state:'visible'});
  async function checkEntry(n,end=false){
    const wanted=end?draft.durationMs:draft.pages[n].startMs;
    assert.equal(Number(await el('progress').inputValue()),wanted);
    assert.equal(await el('label').textContent(),draft.pages[n].label);
    assert(await el('shot').isVisible(),'翻页暂停时应显示本页静态稿');
    assert.equal(await el('shot').getAttribute('src')===await p.locator('#pages img').nth(n).getAttribute('src'),true);
    await el('shot').evaluate(e=>e.decode());
    await el('shot').scrollIntoViewIfNeeded();
    assert(await el('shot').evaluate(e=>{
      const b=e.getBoundingClientRect();
      return document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===e;
    }),'预览不应被黑场或上页的最后一帧遮挡');
    if(!movie)return;
    await p.waitForFunction(()=>!document.querySelector('#film').seeking);
    const clock=await el('film').evaluate(v=>v.currentTime*1000);
    assert(Math.abs(clock-wanted)<45,'预览不能移动真实排练时间');
    assert.equal(await el('frameNote').textContent(),end?'片尾预览':'页首预览');
    assert(await el('frameNote').isVisible());
  }
  async function checkCarry(){
    if(!review){
      assert(await el('audit').isHidden());
      return;
    }
    assert.equal(review.sourceSha256,draft.sourceSha256);
    const checks=review.pages.map((entry,i)=>({...entry,i}))
      .filter(row=>row.reason!=='same'||row.page!==row.from);
    assert.equal(await p.locator('nav .reviewPage').count(),checks.length);
    assert(await el('audit').isVisible());
    assert.equal(await el('toReview').isVisible(),checks.length>0);
    const seen=new Set();
    let exported=false;
    for(let j=0;j<checks.length;j++){
      await click(el('toReview'));
      const n=await p.locator('#pages button').evaluateAll(items=>items.findIndex(b=>b.getAttribute('aria-current')==='true'));
      assert(checks.some(r=>r.i===n)&&!seen.has(n));
      seen.add(n);
      const current=draft.pages[n];
      assert.equal(Number(await el('progress').inputValue()),current.startMs);
      assert.equal(await el('label').textContent(),current.label);
      assert.equal(await el('prior').isVisible(),review.pages[n].reason==='title');
      assert(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+1);
      if(review.pages[n].reason!=='title'||exported)continue;
      exported=true;
      assert(await el('applyPrior').isVisible());
      const prev=await p.locator('#oldLines p').evaluateAll(rows=>rows.map(row=>({
        atMs:Math.round(parseFloat(row.firstElementChild.textContent)*1000),text:row.lastChild.textContent
      })));
      assert(prev.length>0);
      assert(await el('cueView').isVisible());
      const k=Math.min(2,prev.length-1),when=prev[k].atMs;
      await click(p.locator('#oldLines button').nth(k));
      const position=current.startMs+when;
      assert.equal(Number(await el('progress').inputValue()),position);
      assert.equal(await el('live').textContent(),prev[k].text);
      assert.equal(await el('previousText').getAttribute('aria-pressed'),'true');
      if(movie){
        await p.waitForFunction(()=>!document.querySelector('#film').seeking);
        assert(Math.abs(await el('film').evaluate(f=>f.currentTime*1000)-position)<48);
      }
      await p.locator('header').scrollIntoViewIfNeeded();
      await p.screenshot({path:join(dir,name+'-preview.jpg'),quality:90});
      const [probe]=await Promise.all([p.waitForEvent('download'),click(el('save'))]);
      assert.deepEqual(JSON.parse(await readFile(await probe.path(),'utf8')),draft);
      await click(el('currentText'));
      assert.equal(await el('live').textContent(),current.cues.findLast(c=>c.atMs<=when).text);
      assert.equal(Number(await el('progress').inputValue()),position);
      await click(el('previousText'));
      assert.equal(await el('live').textContent(),prev[k].text);
      assert.equal(Number(await el('progress').inputValue()),position);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+1);
      await p.screenshot({path:join(dir,name+'-review.jpg'),fullPage:true,quality:90});
      await click(el('applyPrior'));
      assert.equal(await el('currentText').getAttribute('aria-pressed'),'true');
      const expected=structuredClone(draft);
      expected.pages[n].cues=prev;
      assert.equal(await el('live').textContent(),prev[0].text);
      assert.equal(Number(await el('progress').inputValue()),current.startMs);
      for(const ext of ['save','srt','vtt']){
        const [d]=await Promise.all([p.waitForEvent('download'),click(el(ext))]);
        const content=await readFile(await d.path(),'utf8');
        if(ext==='save'){
          assert.deepEqual(validateCaptions(JSON.parse(content),draft),expected);
          await writeFile(join(dir,name+'-revised.json'),content,{mode:0o600,flag:'wx'});
        } else assert.equal(content,subtitleFile(expected,ext==='vtt'));
      }
      if(JSON.stringify(prev)!==JSON.stringify(current.cues)){
        await click(el('undo'));
        assert.equal(await el('live').textContent(),current.cues[0].text);
        assert.equal(await el('undo').isDisabled(),true);
      }
      assert(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+1);
    }
    await click(p.locator('#pages button').first());
    return [...seen].map(i=>draft.pages[i].page);
  }
  await checkEntry(0);
  const reviewed=await checkCarry();
  await click(p.locator('#pages button').nth(index));
  await checkEntry(index);
  if(index>0){
    await click(el('back'));await checkEntry(index-1);
    await click(el('next'));await checkEntry(index);
  }
  if(movie){
    await el('progress').evaluate(e=>e.dispatchEvent(new Event('input')));
    assert(await el('shot').isHidden() && await el('film').isVisible(),'手动拖动时必须显示影片原帧');
    await click(p.locator('#lines .jump').first());
    await checkEntry(index);
  }
  const markers=p.locator('#marks button'),n=await markers.count();
  const info={name,width,height,touch,movie,reviewed,markers:n,snapped:false,entryChecked:true};
  if(!movie) {
    assert(await el('compare').isHidden() && await el('divider').isHidden());
  } else {
    assert.equal(await el('compare').count(),1,'影片版缺少静动对照');
    await click(el('compare'));
    assert.equal(await el('compare').getAttribute('aria-pressed'),'true');
    await checkEntry(index);
    // Paused cuts must not compare to the previous slide or a black frame.
    assert(await el('divider').isHidden());
    const probe=page.startMs+Math.floor(page.durationMs*.56);
    await el('progress').evaluate((e,t)=>{e.value=t;e.dispatchEvent(new Event('input'));},probe);
    await p.waitForFunction(()=>!document.querySelector('#film').seeking);
    const handle=el('divider');
    await handle.waitFor({state:'visible'});
    await handle.evaluate(e=>e.scrollIntoView({block:'center'}));
    const b=await handle.boundingBox(),y=b.y+b.height/2;
    if(touch)await p.touchscreen.tap(b.x+b.width*.71,y);
    else {
      await p.mouse.move(b.x+b.width*.50,y);await p.mouse.down();
      await p.mouse.move(b.x+b.width*.71,y,{steps:7});await p.mouse.up();
    }
    info.split=Number(await handle.inputValue());
    assert(Math.abs(info.split-71)<=3,'左右对照没有跟随手指或鼠标');
    if(!touch) {
      await p.keyboard.press('ArrowLeft');
      assert.equal(Number(await handle.inputValue()),info.split-1);
    }
    assert.equal(Number(await el('progress').inputValue()),probe);
    assert.equal(await el('label').textContent(),draft.pages[index].label);
    assert(await el('film').isVisible() && await el('shot').isVisible());
    assert.match(await el('shot').evaluate(e=>getComputedStyle(e).clipPath),/inset/);
    assert.match(await handle.getAttribute('aria-valuetext'),/静态稿.*影片/);
    assert.equal(await el('film').evaluate(v=>v.paused),true);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+1);
    await p.screenshot({path:join(dir,name+'-compare.jpg'),fullPage:true,quality:90});
    await click(el('play'));
    await p.waitForFunction(start=>Number(document.querySelector('#progress').value)>start+230,probe);
    await click(el('play'));assert(await handle.isVisible());
    await click(el('compare'));
    assert(await el('shot').isHidden() && await handle.isHidden());
    await click(p.locator('#pages button').nth(index));await checkEntry(index);
  }
  const inputs=p.locator('#lines input');
  for(let i=0;i<n;i++){
    await click(markers.nth(i));
    const ms=Number(await el('progress').inputValue()),t=ms-page.startMs;
    assert(t>=0 && t<page.durationMs);
    if(movie){
      await p.waitForFunction(()=>!document.querySelector('#film').seeking);
      const actual=await el('film').evaluate(v=>v.currentTime*1000);
      assert(Math.abs(actual-ms)<45,'动作点与播放时间相差超过一帧');
    }
    const k=page.cues.findIndex((c,j)=>j>0 && t-page.cues[j-1].atMs>=600 &&
      (page.cues[j+1]?.atMs??page.durationMs)-t>=600);
    if(k<1)continue;
    const original=page.cues[k].atMs;
    const late=Math.min((page.cues[k+1]?.atMs??page.durationMs)-600,t+140);
    const alt=late>t?late:Math.max(page.cues[k-1].atMs+600,t-140);
    if(alt===t)continue;
    const input=inputs.nth(k);
    await input.fill(String(alt/1000));await input.press('Tab');
    await click(markers.nth(i));
    await click(p.locator('#lines .snap').nth(k-1));
    assert.equal(Number(await input.inputValue()),t/1000);
    await click(el('undo'));assert.equal(Number(await input.inputValue()),alt/1000);
    if(alt!==original)await click(el('undo'));
    assert.equal(Number(await input.inputValue()),original/1000);
    await click(markers.nth(i));
    info.snapped=true;break;
  }
  await p.screenshot({path:join(dir,name+'.jpg'),fullPage:true,quality:88});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth)<=width+1,'排练页水平溢出');
  if(movie){
    await click(el('view'));assert(await el('shot').isVisible() && await el('film').isHidden());
    await click(el('view'));assert(await el('film').isVisible());
    if(Number(await el('progress').inputValue())===page.startMs)await checkEntry(index);
    else assert(await el('shot').isHidden());
  }
  await click(p.locator('#lines .jump').first());
  await click(el('play'));
  await p.waitForFunction(start=>Number(document.querySelector('#progress').value)>start+400,page.startMs);
  if(movie)assert(await el('shot').isHidden() && await el('film').isVisible() && await el('frameNote').isHidden());
  await click(el('play'));
  assert.equal(await el('play').textContent(),'开始排练');
  if(movie)assert(await el('film').evaluate(v=>v.paused && Math.abs(v.currentTime*1000-Number(document.querySelector('#progress').value))<250));
  const first=p.locator('#lines textarea').first(),text='测试讲解与字幕同步。';
  await first.fill(text);await click(p.locator('#lines .jump').first());
  assert.equal(await el('live').textContent(),text);
  // Also verify touch activation. Opening the editor alone does not guarantee that
  // a download or a second pass works at narrow viewport widths.
  {
    const expected=structuredClone(draft);expected.pages[index].cues[0].text=text;
    for(const key of ['save','srt','vtt']){
      const [download]=await Promise.all([p.waitForEvent('download'),click(el(key))]);
      const bytes=await readFile(await download.path(),'utf8');
      if(key==='save')assert.deepEqual(validateCaptions(JSON.parse(bytes),draft),expected);
      else assert.equal(bytes,subtitleFile(expected,key==='vtt'));
    }
    info.exported=true;
    await el('progress').evaluate(e=>{e.value=Number(e.max)-650;e.dispatchEvent(new Event('input'))});
    await click(el('play'));
    await p.waitForFunction(()=>document.querySelector('#play').textContent==='重新排练');
    await checkEntry(draft.pages.length-1,true);
    await click(el('play'));
    await p.waitForFunction(()=>Number(document.querySelector('#progress').value)<3000);
    await click(el('play'));
    info.replayed=true;
  }
  await click(el('undo'));assert.equal(await first.inputValue(),page.cues[0].text);
  await ctx.close();
  report.viewports.push(info);
  console.log(name,info.movie?'video':'stills',n,'marks',info.snapped?'timing checked':'');
}

try {
  await check('desktop',1366,850,false);
  await check('phone',390,844,true);
  await check('compact',320,615,true);
  assert.equal(report.networkRequests,0);
  assert.deepEqual(report.errors,[]);
  report.complete=true;
}finally{
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  await browser.close();
}
