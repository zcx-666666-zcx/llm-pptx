#!/usr/bin/env node
// Use only on a local showcase you trust. The browser context stays offline.
import {chromium,webkit} from 'playwright-core';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,realpath,stat,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';

const {values,positionals}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  portrait:{type:'boolean'},'play-through':{type:'boolean'},help:{type:'boolean',short:'h'}
}});
const {engine,portrait=false}=values;
if(values.help||positionals.length!==1||!['chrome','msedge','webkit','chromium'].includes(engine)){
  console.log('node scripts/proof-showcase.mjs offline/index.html [--engine chrome|msedge|webkit|chromium] [--portrait] [--play-through] [--output artifacts]');
  process.exit(values.help?0:2);
}
const file=await realpath(positionals[0]);
if(!/\.html$/i.test(file)||!(await stat(file)).isFile())throw Error('请指定可信的本地放映厅');
const root=resolve(values.output);
await mkdir(root,{recursive:true});
const dir=await mkdtemp(join(root,'showcase-proof-'));
console.log(dir);
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:engine==='chromium'?undefined:engine});
const report={engine,version:browser.version(),portrait,complete:false,through:false,errors:[],networkRequests:0};
try{
  const context=await browser.newContext({offline:true,viewport:portrait?{width:390,height:844}:{width:1366,height:768},
    hasTouch:portrait,isMobile:portrait});
  context.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++;});
  context.on('page',p=>{
    p.on('pageerror',e=>report.errors.push(e.message.slice(0,180)));
    p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text().slice(0,180));});
  });
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  const url=pathToFileURL(file).href;
  await page.goto(url);
  const press=async target=>portrait?target.tap():target.click();
  const films=await page.evaluate(()=>JSON.parse(document.getElementById('collection').textContent).films);
  assert(films.length>0);
  const last=films.at(-1).pages.at(-1);
  await page.waitForFunction(()=>document.querySelector('#poster').naturalWidth>0);
  assert.equal(await page.locator('#list button').count(),films.length);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:join(dir,'start.jpg'),quality:86});
  await press(page.locator('#list button').last());
  await press(page.locator('#chapters'));
  await press(page.locator('#list button').last());
  assert.equal(await page.locator('#chapter').textContent(),last.label);
  const query=last.cues.at(-1).text;
  await page.locator('#search').fill(query);
  const hits=page.locator('#list .row');
  assert(await hits.count()>0);
  await press(hits.last());
  await page.waitForFunction(text=>document.querySelector('#subtitle').textContent===text,query);
  const popup=page.waitForEvent('popup');
  await press(page.locator('#open'));
  const player=await popup;
  await player.waitForFunction(s=>document.querySelector('#chapter')?.textContent===s,last.label);
  await player.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
  const counter=await player.locator('#counter').textContent();
  assert.equal(Number(counter.split('/')[0]),films.at(-1).pages.length);
  report.lastPageLink=counter;
  await player.close();
  await page.bringToFront();
  const video=page.locator('#movie');
  if(films.at(-1).vertical){
    await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
    const t=await video.evaluate(v=>v.currentTime);
    await press(page.locator('#flip'));
    await page.waitForFunction(at=>{
      const v=document.querySelector('video');
      return v.readyState>=2 && !v.seeking && Math.abs(v.currentTime-at)<.06;
    },t);
    report.switchAt=t;
  }
  if(values['play-through']){
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#poster').naturalWidth>0);
    await page.evaluate(()=>{
      const v=document.querySelector('video');
      const sample=window.observed={visits:[],clips:[],captions:[]};
      const record=()=>{
        const label=document.querySelector('#position').textContent;
        const position=label.match(/\d+/g);
        const slide=position[0]+'/'+position[1];
        if(sample.visits.at(-1)!==slide)sample.visits.push(slide);
        const cue=slide+'/'+document.querySelector('#subtitle').textContent;
        if(sample.captions.at(-1)!==cue)sample.captions.push(cue);
      };
      const observer=new MutationObserver(record);
      for(const id of ['position','subtitle'])observer.observe(document.getElementById(id),{childList:true,subtree:true});
      record();
      // These are separate browser observations. In particular, a quality
      // counter can disagree with the sequence of video frame timestamps.
      let pending,last,callbacks=0,largestStep=0,largestDelay=0;
      const times=new Set();
      function frame(now,meta){
        callbacks++;
        times.add(meta.mediaTime);
        if(last){
          largestStep=Math.max(largestStep,meta.mediaTime-last.media);
          largestDelay=Math.max(largestDelay,now-last.now);
        }
        last={media:meta.mediaTime,now};
        pending=v.requestVideoFrameCallback(frame);
      }
      v.addEventListener('play',()=>{
        if(pending==null)pending=v.requestVideoFrameCallback?.(frame);
      });
      v.addEventListener('ended',()=>{
        const q=v.getVideoPlaybackQuality?.();
        sample.clips.push({duration:v.duration,width:v.videoWidth,height:v.videoHeight,
          frames:q?.totalVideoFrames,dropped:q?.droppedVideoFrames,
          ...(callbacks?{callbacks,uniqueMediaTimes:times.size,largestStepMs:Math.round(largestStep*1000),
            longestCallbackIntervalMs:Math.round(largestDelay)}:{})});
        if(pending!=null)v.cancelVideoFrameCallback?.(pending);
        pending=last=undefined;
        callbacks=largestStep=largestDelay=0;
        times.clear();
      },true);
    });
    const start=Date.now();
    await press(page.locator('#start'));
    for(const [n,film]of films.entries()){
      await page.waitForFunction(n=>window.observed.clips.length>n,n,{timeout:film.durationMs+30000});
      const current=await page.evaluate(()=>window.observed);
      console.log('film',n+1,'pages',current.visits.length,'captions',current.captions.length);
      const c=current.clips[n];
      assert.equal(Math.round(c.duration*1000),film.durationMs);
      assert.deepEqual([c.width,c.height],portrait&&film.vertical?[720,1280]:[1280,720]);
    }
    report.seconds=(Date.now()-start)/1000;
    const played=await page.evaluate(()=>window.observed);
    report.clips=played.clips;
    report.visits=played.visits;
    report.captions=played.captions.length;
    report.frameWarnings=played.clips.flatMap((c,n)=>{
      const expected=Math.round(c.duration*24),notes=[];
      if(c.dropped>0)notes.push('第 '+(n+1)+' 部浏览器报告掉帧 '+c.dropped);
      if(c.frames!==undefined&&c.frames!==expected)notes.push('第 '+(n+1)+' 部浏览器计帧与文件帧数不一致');
      if(c.uniqueMediaTimes===undefined)notes.push('第 '+(n+1)+' 部没有取得逐帧回调');
      else if(c.uniqueMediaTimes<expected-2)notes.push('第 '+(n+1)+' 部回调记录了 '+c.uniqueMediaTimes+' 个不同时间点，影片有 '+expected+' 帧');
      return notes;
    });
    for(const s of report.frameWarnings)console.log(s);
    assert.deepEqual(played.visits,films.flatMap((f,i)=>f.pages.map((_,j)=>(i+1)+'/'+(j+1))));
    const expected=films.flatMap((f,i)=>f.pages.flatMap((p,j)=>p.cues.map(c=>(i+1)+'/'+(j+1)+'/'+c.text)));
    assert.deepEqual(played.captions,expected.filter((v,i)=>v!==expected[i-1]));
    assert(await video.evaluate(v=>v.ended&&v.paused));
    assert.match(await page.locator('#message').textContent(),/已播完/);
    await page.screenshot({path:join(dir,'end.jpg'),quality:86});
    report.through=true;
  }
  assert.deepEqual(report.errors,[]);
  assert.equal(report.networkRequests,0);
  report.complete=true;
}finally{
  await browser.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
}
