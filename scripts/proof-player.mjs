#!/usr/bin/env node
// Exercise the exported file in a real, offline browser. Use only with a
// trusted local player.html produced by this project. No runner in the ZIP.
import {observePlayback,frameWarnings} from './playback-metrics.mjs';
import {chromium,webkit} from 'playwright-core';
import {parseArgs} from 'node:util';
import {mkdir,mkdtemp,readFile,realpath,stat,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const {values:options,positionals:args}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  'play-through':{type:'boolean'},'play-only':{type:'boolean'},help:{type:'boolean',short:'h'}
}});
if(options.help||args.length!==1||!['chrome','msedge','webkit','chromium'].includes(options.engine)){
  console.log('npm run proof:player -- player.html [--engine chrome|msedge|webkit|chromium] [--play-through | --play-only] [--output artifacts]');
  process.exit(options.help?0:2);
}
const target=await realpath(args[0]);
if(!/\.html$/i.test(target)||!(await stat(target)).isFile())throw Error('请指定本项目导出的本地 HTML');
const output=resolve(options.output);
await mkdir(output,{recursive:true});
const dir=await mkdtemp(join(output,'player-proof-'));
const report={engine:options.engine,complete:false,networkRequests:0,errors:[],viewports:[],playback:[]};
const save=()=>writeFile(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
const engine=options.engine;
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({
  channel:engine==='chromium'?undefined:engine
});
report.version=browser.version();
console.log(dir);

async function open({width,height,touch=false,reduced=false,blocked=false,measure=false}) {
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    offline:true,reducedMotion:reduced?'reduce':'no-preference',acceptDownloads:false});
  const p=await ctx.newPage();
  p.setDefaultTimeout(25000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,180)));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++;});
  if(measure)await p.addInitScript(observePlayback);
  if(blocked)await p.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...rest){
      return /^webgl/.test(type)?null:get.call(this,type,...rest);
    };
  });
  await p.goto(pathToFileURL(target).href);
  await ready(p,1);
  return p;
}

async function ready(p,n) {
  await p.waitForFunction(number=>{
    const v=document.querySelector('video');
    return document.querySelector('#counter')?.textContent.startsWith(String(number).padStart(2,'0'))&&
      document.querySelectorAll('#screen .frame').length===1&&
      document.querySelectorAll('video').length===1&&v?.readyState>=2&&document.querySelector('.frame').style.opacity==='1';
  },n);
}

// Send actual key events without waiting for each intermediate clip to load.
// Track the peak during navigation, not just the state after a fade finishes.
async function rapidNavigation(p,item) {
  await p.keyboard.press('Home');
  await ready(p,1);
  if(await p.locator('video').evaluate(v=>v.paused))await p.locator('#toggle').click();
  const playing=()=>p.waitForFunction(()=>{
    const v=document.querySelector('#screen video');
    return v&&!v.paused&&v.currentTime>.15;
  });
  await playing();
  await p.evaluate(()=>{
    const screen=document.querySelector('#screen');
    const stats=window.navigationStats={peakFrames:0,peakVideos:0,peakPlaying:0,hasStill:false};
    function sample(){
      const all=screen.querySelectorAll('video');
      stats.peakVideos=Math.max(stats.peakVideos,all.length);
      stats.peakFrames=Math.max(stats.peakFrames,screen.querySelectorAll('.frame').length);
      stats.peakPlaying=Math.max(stats.peakPlaying,Array.from(all).filter(v=>!v.paused&&!v.ended).length);
      if(screen.querySelector('.frame canvas:not(.live)'))stats.hasStill=true;
    }
    new MutationObserver(sample).observe(screen,{subtree:true,childList:true});
    screen.addEventListener('play',sample,true);
    sample();
  });
  await p.keyboard.press('ArrowRight');
  await ready(p,2);
  for(let round=0;round<3;round++){
    for(const key of ['ArrowRight','ArrowLeft','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight']){
      await p.keyboard.press(key);
    }
    await ready(p,2);
    await playing();
  }
  const stats=item.navigation=await p.evaluate(()=>window.navigationStats);
  assert.equal(stats.peakVideos,1,'连续翻页时同时保留了多个视频');
  assert.equal(stats.peakPlaying,1);
  assert(stats.peakFrames<=2,'连续翻页时旧页面未释放');
}

async function fit(p) {
  const problems=await p.evaluate(()=>{
    const misses=[...document.querySelectorAll('footer button')].filter(b=>{
      const r=b.getBoundingClientRect();
      return r.width && (r.left< -1||r.right>innerWidth+1||r.top< -1||r.bottom>innerHeight+1);
    }).map(b=>b.id);
    const buttons=Array.from(document.querySelectorAll('#toolbar button:not([hidden]),#seek'))
      .filter(b=>b.getBoundingClientRect().width>0);
    for (const [i,first] of buttons.entries())for(const second of buttons.slice(i+1)){
      const a=first.getBoundingClientRect(),b=second.getBoundingClientRect();
      if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 &&
         Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)misses.push(first.id+' × '+second.id);
    }
    if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1)misses.push('document');
    return misses;
  });
  assert.deepEqual(problems,[]);
}

async function viewport(name,width,height,touch,reduced,blocked){
  const p=await open({width,height,touch,reduced,blocked});
  const item={name,width,height,touch,reduced,blocked,count:await p.locator('#pages button').count(),cues:[]};
  report.viewports.push(item);
  assert(item.count>0);
  const screen=p.locator('#screen');
  if(reduced){
    assert(await p.locator('video').evaluate(v=>v.paused));
    await p.locator('#toggle').click();
  }
  await p.waitForFunction(()=>document.querySelector('video')?.currentTime>1.35);
  await p.locator('#toggle').click();
  item.media=await p.locator('video').evaluate(v=>({
    at:v.currentTime,total:v.getVideoPlaybackQuality?.().totalVideoFrames,width:v.videoWidth,paused:v.paused
  }));
  assert(item.media.paused&&item.media.width>0&&item.media.at>0);
  assert.equal(await p.locator('#transcript').isVisible(),height>width);
  if(await p.locator('#cc').isVisible()){
    await p.locator('#cc').click();
    assert(await p.locator('#subtitles').isVisible());
    assert((await p.locator('#subtitles').textContent()).trim());
    item.captions=true;
    await fit(p);
    await p.keyboard.press('v');
    assert(!(await p.locator('#subtitles').isVisible()));
  }
  await fit(p);
  await p.screenshot({path:join(dir,name+'.png')});
  let checkedModel=false;
  for(let n=1;n<=item.count;n++){
    if(n>1){
      if(n===2){
        await p.locator('#overview').click();
        await p.locator('#pages button').nth(n-1).click();
      } else await p.keyboard.press('ArrowRight');
      await ready(p,n);
    }
    await fit(p);
    const inspect=p.locator('#inspect'),label=await inspect.textContent();
    if(await inspect.isVisible()&&['试算','对比'].includes(label)){
      const box=p.locator('#experiment');
      const paused=await p.locator('video').evaluate(v=>v.paused);
      await inspect.click();
      await box.waitFor({state:'visible'});
      assert(await p.locator('video').evaluate(v=>v.paused));
      const output=p.locator('#experimentValue');
      const before=await output.textContent();
      if(label==='试算'){
        const sliders=box.locator('input');
        await sliders.first().focus();
        await p.keyboard.press('End');
        if(await output.textContent()===before)await p.keyboard.press('Home');
      }else{
        const controls=box.locator('select');
        const options=await controls.last().locator('option').count();
        assert(options>=3);
        await controls.last().selectOption('0');
        assert.match(await output.textContent(),/^0( 个百分点| 分钟)?$/u);
        for(let i=1;i<options;i++){
          await controls.last().selectOption(String(i));
          const value=await output.textContent();
          if(value!==before && /^[+−]/u.test(value))break;
        }
        if(await output.textContent()===before)await controls.last().selectOption('0');
      }
      const after=await output.textContent();
      assert.notEqual(before,after);
      assert(await box.evaluate(d=>d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().right<=innerWidth+1));
      await p.screenshot({path:join(dir,name+'-experiment-'+n+'.png')});
      await p.locator('#experimentSwap').click();
      const swapped=await output.textContent();
      if(label==='试算')assert.equal(swapped,after);
      else assert.equal(swapped,after.replace(/^[+−]/u,ch=>ch==='+'?'−':'+'));
      await p.locator('#experimentReset').click();
      assert.equal(await output.textContent(),before);
      await p.locator('#closeExperiment').click();
      await box.waitFor({state:'hidden'});
      await p.waitForFunction(start=>document.querySelector('video').paused===start,paused);
      assert((await p.locator('#counter').textContent()).startsWith(String(n).padStart(2,'0')));
      (item.experiments??=[]).push({page:n,before,after,swapped});
    }else if(await inspect.isVisible() && (!checkedModel || label==='手动')){
      checkedModel=true;
      await p.locator('#inspect').click();
      if(await p.locator('canvas.live').count()){
        const drive=await p.locator('canvas.handwheel').count();
        assert(!blocked||drive);
        const box=await screen.boundingBox();
        const x=box.x+box.width*.72,y=box.y+box.height*.47;
        const before=await p.locator('video').evaluate(v=>v.currentTime);
        await p.mouse.move(x,y);await p.mouse.down();
        await p.mouse.move(x-box.width*.24,y+box.height*.11,{steps:6});await p.mouse.up();
        if(drive){
          const pose=await p.locator('video').evaluate(v=>({time:v.currentTime,paused:v.paused}));
          assert(pose.paused && Math.abs(pose.time-before)>.001,'手动拖动没有改变机构位置');
          (item.drives??=[]).push({page:n,before,after:pose.time});
        }
        await p.screenshot({path:join(dir,name+'-model'+(drive?'-'+n:'')+'.png')});
        await p.keyboard.press('0');
        await p.locator('#inspect').click();
        item.model='opened, dragged and reset';
      }else{
        assert.match(await p.locator('#notice').textContent(),/不可用/);
        item.model='video fallback';
      }
      assert.equal(await p.locator('canvas.live').count(),0);
    }
    if(await p.locator('#focusCue').isVisible()){
      const button=await p.locator('#focusCue').textContent();
      await p.keyboard.press('c');
      const a=await p.locator('video').evaluate(v=>v.currentTime);
      await p.locator('#focusCue').click();
      const b=await p.locator('video').evaluate(v=>v.currentTime);
      assert((await p.locator('#notice').textContent()).length>0);
      assert(await p.locator('video').evaluate(v=>v.paused));
      const rows=p.locator('#readData tr button');
      if((await rows.count())!==1)assert.notEqual(a,b);
      if(height>width&&await rows.count()){
        await rows.first().tap();
        assert.equal(await p.locator('#readData tr[aria-current=true] button').textContent(),await rows.first().textContent());
      }
      item.cues.push({page:n,button});
    }
  }
  if(item.count>=3)await rapidNavigation(p,item);
  await p.context().close();
  console.log(name,item.count,item.model||'',item.cues.length);
  await save();
}

// The offline player removes its inline JSON when it loads. Keep only the
// expected cue text and source rate. Count visible changes independently.
async function readTimings(){
  const source=await readFile(target,'utf8');
  const tag='<script type="application/json" id="frames">';
  const start=source.indexOf(tag),end=source.indexOf('</script>',start);
  assert(start>=0&&end>start,'请指定本项目生成的播放器');
  return JSON.parse(source.slice(start+tag.length,end)).map(({captions,fps})=>({
    fps,lines:(captions||[]).map(c=>c.text)
  }));
}

async function playThrough(){
  const timings=await readTimings();
  const p=await open({width:1280,height:720,measure:true});
  const count=await p.locator('#pages button').count();
  assert.equal(count,timings.length);
  const expected=timings.flatMap(({lines},i)=>lines.map(t=>(i+1)+'/'+t))
    .filter((line,i,list)=>line!==list[i-1]);
  if(expected.length){
    await p.evaluate(()=>{
      const box=document.querySelector('#subtitles'),num=document.querySelector('#counter');
      const seen=window.seenLines=[];
      const watcher=new MutationObserver(()=>{
        if(box.hidden||!box.textContent)return;
        const line=parseInt(num.textContent,10)+'/'+box.textContent;
        if(seen.at(-1)!==line)seen.push(line);
      });
      for(const element of [box,num])watcher.observe(element,{childList:true,subtree:true});
    });
    await p.keyboard.press('v');
    assert.equal(await p.locator('#cc').getAttribute('aria-pressed'),'true');
  }
  await p.keyboard.press('a');
  for(let i=1;i<=count;i++){
    await p.waitForFunction(n=>{
      const v=document.querySelector('video');
      return document.querySelector('#counter').textContent.startsWith(String(n).padStart(2,'0'))&&
        document.querySelectorAll('video').length===1&&v?.currentTime>v.duration*.6;
    },i,{timeout:45000});
    const frame=await p.locator('video').evaluate(v=>{
      const q=v.getVideoPlaybackQuality?.();
      return {time:v.currentTime,duration:v.duration,frames:q?.totalVideoFrames,dropped:q?.droppedVideoFrames};
    });
    report.playback.push({page:i,...frame});
    await p.screenshot({path:join(dir,'page-'+String(i).padStart(2,'0')+'.jpg'),quality:83});
    console.log('page',i,'of',count);
    await save();
  }
  await p.waitForFunction(()=>document.querySelector('video')?.ended&&document.querySelector('#auto').getAttribute('aria-pressed')==='false');
  report.stoppedAtEnd=true;
  report.totals=await p.evaluate(()=>window.playbackTotals);
  assert.equal(report.totals.length,count);
  if(expected.length){
    const seen=await p.evaluate(()=>window.seenLines);
    report.captionChanges=seen.length;
    assert.deepEqual(seen,expected,'实播字幕顺序与播放器中的逐页讲稿不一致');
  }
  report.frameWarnings=report.totals.flatMap((clip,i)=>frameWarnings(clip,timings[i].fps,'第 '+(i+1)+' 页'));
  for(const warning of report.frameWarnings)console.log(warning);
  await p.context().close();
}

try {
  if(!options['play-only'])for(const size of [
    ['desktop',1366,768,false,false,false],['phone',390,844,true,true,false],
    ['small',320,620,true,false,true],['landscape',667,375,true,false,false],['tablet',768,1024,true,true,false]
  ]) await viewport(...size);
  if(options['play-through']||options['play-only'])await playThrough();
  assert.equal(report.networkRequests,0);assert.deepEqual(report.errors,[]);
  report.complete=true;
}finally{
  await save();await browser.close();
}
