#!/usr/bin/env node
// Offline browser checks for an export from this project. Keep viewport and
// seek tests separate from an optional uninterrupted playback measurement.
import { chromium, webkit } from 'playwright-core';
import { parseArgs } from 'node:util';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, stat, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { observePlayback, frameWarnings } from './playback-metrics.mjs';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  'play-through':{type:'boolean'},'play-only':{type:'boolean'},help:{type:'boolean',short:'h'}
}});
const {engine}=values;
if(values.help||positionals.length!==1||!['chrome','msedge','chromium','webkit'].includes(engine)) {
  console.log('npm run proof:revisions -- revisions.html [--engine chrome|msedge|chromium|webkit] [--play-through | --play-only] [--output artifacts]');
  process.exit(values.help?0:2);
}
const file=await realpath(positionals[0]);
if(!/\.html$/i.test(file)||!(await stat(file)).isFile())throw Error('请指定本项目的本地对照页');
const root=resolve(values.output);
await mkdir(root,{recursive:true});
const dir=await mkdtemp(join(root,'revisions-proof-'));
const report={engine,complete:false,errors:[],networkRequests:0,viewports:[]};
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:engine==='chromium'?undefined:engine});
report.version=browser.version();
console.log(dir);
async function load(width,height,touch,through=false,hash='') {
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true});
  const p=await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,160)));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++;});
  await p.goto(pathToFileURL(file).href+hash);
  await p.waitForFunction(()=>{
    const v=document.querySelector('#film');
    return !document.querySelector('#alert').hidden || v.readyState>=2 && !v.seeking &&
      Math.abs(Number(document.querySelector('#progress').value)-v.currentTime*24)<.99;
  });
  assert.equal(await p.locator('#alert').isHidden(),true,await p.locator('#alert').textContent());
  assert.equal(await p.locator('video').count(),1);
  // The default landing frame is a change, usually in the middle. Begin
  // measuring only after that seek, so its jump is not a playback gap.
  if (through) await p.evaluate(observePlayback);
  const plan=await p.locator('#data').evaluate(el=>JSON.parse(el.textContent).plan);
  return {ctx,p,plan};
}

async function check(name,w,h,touch) {
  const {ctx,p,plan}=await load(w,h,touch);
  const get=id=>p.locator('#'+id);
  const act=l=>touch?l.tap():l.click();
  const current=async()=>Number((await get('page').textContent()).replace(/\D/g,''));
  const ready=async n=>p.waitForFunction(n=>{
    const v=document.querySelector('#film');
    return v.paused && !v.seeking && v.readyState>=2 && Math.abs(v.currentTime*24-n)<.99
       && Number(document.querySelector('#progress').value)===n;
  },n);
  const mark=page=>Math.round((page.startMs+page.atMs)*.024);
  const initial=plan.pages.find(s=>s.page===plan.initial);
  await ready(mark(initial));
  assert.equal(await current(),initial.page);
  assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  if(name==='landscape') {
    assert.equal(await get('stage').getAttribute('data-view'),'both');
    assert(await p.locator('.transport').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight),
      '横屏首次查看时播放控制应在首屏');
  }
  await p.screenshot({path:join(dir,name+'.jpg'),quality:88,fullPage:true});
  const view=next=>act(p.locator('[data-mode="'+next+'"]'));
  const nativeSurface=async (width,offset)=>{
    const shown=await get('stage').evaluate(el=>{
      const v=el.querySelector('video'),box=el.getBoundingClientRect(),m=v.getBoundingClientRect();
      return {opacity:Number(getComputedStyle(v).opacity),left:Math.round((m.x-box.x)/box.width),
        width:Math.round(m.width/box.width),height:Math.round(m.height/box.height)};
    });
    assert.deepEqual(shown,{opacity:1,left:offset,width,height:1},'播放应使用原生视频裁切');
  };
  const shot=()=>get('screen').evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let count=0,hash=0;
    for(let i=0;i<data.length;i+=44) {
      const rgb=data[i]+data[i+1]+data[i+2];
      if (rgb>20)count++;
      hash=Math.imul(hash^rgb,16777619)>>>0;
    }
    return {count,hash,width:c.width};
  });
  await view('both');const both=await shot();
  await nativeSurface(1,0);
  assert.equal(both.width,1920);
  assert(both.count>10,'双画面没有可见像素');
  await view('before');const before=await shot();
  await nativeSurface(2,0);
  await view('after');const after=await shot();
  await nativeSurface(2,-1);
  assert.equal(after.width,960);
  await view('difference');
  assert(await get('diffNote').isVisible());
  const difference=await shot();
  assert.equal(difference.width,960);
  assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  const sample=await get('screen').evaluate(c=>{
    const expected=document.createElement('canvas');
    expected.width=1920;expected.height=540;
    const ctx=expected.getContext('2d',{alpha:false});
    ctx.drawImage(document.querySelector('#film'),0,0,1920,540);
    const data=ctx.getImageData(0,0,1920,540).data,actual=c.getContext('2d').getImageData(0,0,960,540).data;
    let miss=0,total=0;
    for(let y=5;y<540;y+=11)for(let x=3;x<960;x+=7)for(let k=0;k<3;k++) {
      const i=(y*1920+x)*4+k;
      if(Math.abs(Math.abs(data[i]-data[i+3840])-actual[(y*960+x)*4+k])>4)miss++;
      total++;
    }
    return {miss,total};
  });
  assert(sample.miss<sample.total*.01,'差异画面与两侧逐像素对照不符');
  if(name==='desktop'||name==='small')await p.screenshot({path:join(dir,name+'-difference.jpg'),quality:88,fullPage:true});
  await view('split');
  assert(await get('divider').isVisible());
  const set=async (locator,n)=>locator.evaluate((el,n)=>{el.value=n;el.dispatchEvent(new Event('input'));},n);
  await set(get('split'),100);assert.deepEqual(await shot(),before);
  await set(get('split'),0);assert.deepEqual(await shot(),after);
  await set(get('split'),65);
  assert.equal(Number(await get('progress').inputValue()),mark(initial));
  await p.screenshot({path:join(dir,name+'-split.jpg'),quality:86,fullPage:true});
  if (await get('filter').isVisible())await act(get('filter'));
  assert.equal(await p.locator('#chapters button').count(),plan.pages.length);
  const sampled=[];
  for (const chapter of plan.pages) {
    await act(p.locator('#chapters button[data-page="'+chapter.page+'"]'));
    await ready(mark(chapter));
    assert.equal(await current(),chapter.page);
    const at=Math.round(mark(chapter)*1000/24)-chapter.startMs;
    for (const [id,side] of [['old','before'],['new','after']]) {
      assert.equal(await get(id).textContent(),chapter[side].cues.findLast(c=>c.atMs<=at).text);
    }
    assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),'页面超出屏幕宽度');
    sampled.push(chapter.page);
  }
  // Multiple inputs before seeked must land on the last one, also after a
  // full replay. Cover both end stops and a position in the middle.
  const middle=Math.floor(plan.durationMs*.012);
  await get('progress').evaluate((range,n)=>{
    for (const frame of [0,n,3,n+1,1,Number(range.max),n]){
      range.value=frame;range.dispatchEvent(new Event('input'));
    }
  },middle);
  await ready(middle);
  await act(get('forward'));await ready(middle+1);
  await act(get('back'));await ready(middle);
  await act(get('speed'));
  assert.equal(await get('film').evaluate(v=>v.playbackRate),.5);
  await act(get('play'));
  await p.waitForFunction(n=>Number(document.querySelector('#progress').value)>n+2,middle);
  await act(get('play'));
  await p.waitForFunction(()=>document.querySelector('#film').paused);
  await act(get('keys'));assert(await get('guide').isVisible());
  await act(p.locator('#guide button'));assert(await get('guide').isHidden());
  await p.goto(pathToFileURL(file).href+'#page='+initial.page);
  await ready(mark(initial));
  assert(await get('alert').isHidden());
  report.viewports.push({name,w,h,touch,sampled,views:5,difference:sample,changedAtAnchor:before.hash!==after.hash});
  console.log(name,sampled.length,'pages',mark(initial),'frames from start');
  await ctx.close();
}

async function through() {
  const {ctx,p,plan}=await load(1366,850,false,true);
  await p.evaluate(()=>{
    const count=document.querySelector('#page'),v=document.querySelector('video');
    window.visited=[];
    new MutationObserver(()=>{
      const n=Number(count.textContent.replace(/\D/g,''));
      if (window.visited.at(-1)!==n)window.visited.push(n);
    }).observe(count,{childList:true});
    document.querySelector('#restart').click();
    if (!window.visited.length)window.visited.push(Number(count.textContent.replace(/\D/g,'')));
    if (v.ended)throw Error('影片未能重播');
  });
  await p.waitForFunction(()=>document.querySelector('video').ended&&window.playbackTotals.length>0,null,
    {timeout:plan.durationMs*2+30000});
  const observed=await p.evaluate(()=>({
    pages:window.visited,quality:window.playbackTotals.at(-1),
    lastFrame:Number(document.querySelector('#progress').value)
  }));
  assert.deepEqual(observed.pages,plan.pages.map(p=>p.page));
  assert.equal(observed.lastFrame,plan.durationMs*.024-1);
  report.through=observed;
  report.frameWarnings=frameWarnings(observed.quality,24,'对照影片');
  for(const warning of report.frameWarnings)console.log(warning);
  console.log('through',observed.pages.length,'pages',observed.quality.dropped,'dropped');
  await ctx.close();
}

try {
  if(!values['play-only'])for(const view of [['desktop',1440,900,false],['phone',390,844,true],['small',320,640,true],['tablet',820,1180,true],['landscape',844,390,true]])await check(...view);
  if(values['play-through']||values['play-only'])await through();
  assert.equal(report.networkRequests,0);
  assert.deepEqual(report.errors,[]);
  report.complete=true;
} catch(error){
  report.errors.push(error.message.slice(0,360));throw error;
} finally {
  await browser.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
}
