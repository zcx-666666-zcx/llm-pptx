#!/usr/bin/env node
// Exercise the exported file in a real, offline browser. Use only with a
// trusted local player.html produced by this project. No runner in the ZIP.
import {chromium,webkit} from 'playwright-core';
import {parseArgs} from 'node:util';
import {mkdir,mkdtemp,realpath,stat,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const {values:options,positionals:args}=parseArgs({allowPositionals:true,options:{
  engine:{type:'string',default:'chrome'},output:{type:'string',default:'artifacts'},
  'play-through':{type:'boolean'},help:{type:'boolean',short:'h'}
}});
if(options.help||args.length!==1||!['chrome','msedge','webkit','chromium'].includes(options.engine)){
  console.log('npm run proof:player -- player.html [--engine chrome|msedge|webkit|chromium] [--play-through] [--output artifacts]');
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

async function open({width,height,touch=false,reduced=false,blocked=false}) {
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    offline:true,reducedMotion:reduced?'reduce':'no-preference',acceptDownloads:false});
  const p=await ctx.newPage();
  p.setDefaultTimeout(25000);
  p.on('pageerror',e=>report.errors.push(e.message.slice(0,180)));
  p.on('request',r=>{if(/^https?:/i.test(r.url()))report.networkRequests++;});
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
      document.querySelectorAll('video').length===1&&v?.readyState>=2&&document.querySelector('.frame').style.opacity==='1';
  },n);
}

async function fit(p) {
  const problems=await p.evaluate(()=>{
    const misses=[...document.querySelectorAll('footer button')].filter(b=>{
      const r=b.getBoundingClientRect();
      return r.width && (r.left< -1||r.right>innerWidth+1||r.top< -1||r.bottom>innerHeight+1);
    }).map(b=>b.id);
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
    at:v.currentTime,decoded:v.getVideoPlaybackQuality?.().totalVideoFrames,width:v.videoWidth,paused:v.paused
  }));
  assert(item.media.paused&&item.media.width>0&&item.media.at>0);
  assert.equal(await p.locator('#transcript').isVisible(),height>width);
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
    if(!checkedModel && await p.locator('#inspect').isVisible()){
      checkedModel=true;
      await p.locator('#inspect').click();
      if(await p.locator('canvas.live').count()){
        assert(!blocked);
        const box=await screen.boundingBox();
        const x=box.x+box.width*.72,y=box.y+box.height*.47;
        await p.mouse.move(x,y);await p.mouse.down();
        await p.mouse.move(x-box.width*.24,y+box.height*.11,{steps:6});await p.mouse.up();
        await p.screenshot({path:join(dir,name+'-model.png')});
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
  await p.context().close();
  console.log(name,item.count,item.model||'',item.cues.length);
  await save();
}

async function playThrough(){
  const p=await open({width:1280,height:720});
  const count=await p.locator('#pages button').count();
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
  await p.context().close();
}

try {
  for(const size of [
    ['desktop',1366,768,false,false,false],['phone',390,844,true,true,false],
    ['small',320,620,true,false,true],['landscape',667,375,true,false,false],['tablet',768,1024,true,true,false]
  ]) await viewport(...size);
  if(options['play-through'])await playThrough();
  assert.equal(report.networkRequests,0);assert.deepEqual(report.errors,[]);
  report.complete=true;
}finally{
  await save();await browser.close();
}
