import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
import {playerTemplate,inlineData,readableSlide,topicCues} from '../src/story/player.js';
import {orbitProjector} from '../src/story/globe.js';
import {transitionFor} from '../src/story/preview.js';
import {smooth} from '../src/story/canvas.js';
import {observePlayback,frameWarnings} from '../scripts/playback-metrics.mjs';

test('a skipped callback can cover multiple submissions without losing decoded frames',()=>{
  // A gallery plays successive clips through the same video. The media
  // callbacks must not carry state across the source change.
  const listeners={},totals=[];
  const root={addEventListener:(type,fn,capture)=>{assert.equal(capture,true);listeners[type]=fn;}};
  observePlayback({root,totals,field:'frames'});
  let callback,id=0;
  const video={tagName:'VIDEO',videoWidth:1280,videoHeight:720,duration:1,
    requestVideoFrameCallback:fn=>{callback=fn;return ++id;},
    cancelVideoFrameCallback:n=>{assert.equal(n,id);callback=null;},
    getVideoPlaybackQuality:()=>({totalVideoFrames:24,droppedVideoFrames:0})};
  const emit=name=>listeners[name]({target:video});
  emit('loadedmetadata');emit('play');
  const old=callback;
  for(let i=2;i<=24;i+=2)callback(1000*i/24,{mediaTime:(i-1)/24,presentedFrames:i});
  emit('ended');
  assert.equal(callback,null);
  const [clip]=totals;
  assert.equal(clip.frames,24);assert.equal(clip.dropped,0);
  assert.equal(clip.callbacks,12);assert.equal(clip.uniqueMediaTimes,12);
  assert.equal(clip.lastPresentedFrames,24);assert.equal(clip.unobservedBetweenCallbacks,11);
  assert.equal(clip.largestStepMs,83);assert.equal(clip.longestCallbackIntervalMs,83);
  const notes=frameWarnings(clip,24,'第 1 部');
  assert.equal(notes.length,1);
  assert.match(notes[0],/12.*24/);assert.doesNotMatch(notes[0],/掉帧/);
  emit('loadedmetadata');emit('play');
  const next=callback;old(2100,{mediaTime:1,presentedFrames:25});
  assert.equal(callback,next);
  for(let i=0;i<24;i++)callback(1000*i/24,{mediaTime:i/24,presentedFrames:i+1});
  emit('ended');
  assert.equal(totals[1].unobservedBetweenCallbacks,0);
  assert.deepEqual(frameWarnings(totals[1],24,'第 2 部'),[]);
});

test('a missing video API or aborted source does not manufacture zero dropped frames',()=>{
  const listeners={},totals=[];
  observePlayback({root:{addEventListener:(name,listener)=>{listeners[name]=listener;}},totals});
  const v={tagName:'VIDEO',duration:3};
  listeners.loadedmetadata({target:v});
  listeners.emptied({target:v});
  assert.equal(totals.length,0);
  listeners.play({target:v});listeners.ended({target:v});
  assert.equal(totals[0].dropped,undefined);
  assert.equal(totals[0].lastPresentedFrames,undefined);
  assert.deepEqual(frameWarnings(totals[0],24,'第 1 页'),['第 1 页没有取得逐帧回调']);
  assert.deepEqual(frameWarnings({duration:3,total:72,dropped:1,uniqueMediaTimes:71},24,'第 2 页'),
    ['第 2 页浏览器报告掉帧 1']);
});

test('conflicting frame counters are disclosed alongside the original drop count',()=>{
  for(const field of ['frames','total']){
    const metrics={duration:60,[field]:1460,dropped:499,uniqueMediaTimes:1440};
    const notes=frameWarnings(metrics,24,'对照');
    assert(notes.some(line=>line.includes('掉帧 499')));
    assert(notes.some(line=>/961.*1440.*屏幕/.test(line)));
    assert.equal(metrics.dropped,499);
    assert(!frameWarnings({...metrics,uniqueMediaTimes:956},24,'对照').some(line=>line.includes('屏幕')));
    assert(!frameWarnings({...metrics,dropped:undefined},24,'对照').some(line=>line.includes('屏幕')));
  }
});

test('each standalone variant embeds an exact script digest, a license and no external resources',async()=>{
  for(const sorter of [false,true])for(const globe of [false,true]){
    const [head,tail]=await playerTemplate(sorter,globe),html=head+inlineData([{label:'</script><script>1</script>'}])+tail;
    const script=html.match(/<script id="controls">([\s\S]+?)<\/script>/)[1].replaceAll('\r\n','\n');
    new Script(script);
    const hash=createHash('sha256').update(script).digest('base64');
    assert(html.includes("script-src 'sha256-"+hash+"'"));
    assert(!html.includes('<script>1</script>') && html.includes('MITNC-1.0'));
    assert(!/<(?:video|script|link|img)[^>]+(?:src|href)=["']https?:/i.test(html));
    assert(script.includes('location.hash'),'每个独立播放器均可从入口页选中的可见页开始');
    assert.equal(script.includes('function sorterFaces('),sorter);
    assert.equal(script.includes('function orbitProjector('),globe);
  }
});

test('orbital geometry conserves radius at every inclination and hides the far side',()=>{
  const q=orbitProjector(0,0,0,0);
  assert(q(0).visible);
  assert(!q(Math.PI).visible);
  assert(q(Math.PI/2).visible);
  for(const pitch of [-1.37,0,.5,1.38]) for(let i=0;i<100;i++){
    const {x,y,depth,visible}=orbitProjector(.94,pitch,.925,1.1)(i/100*Math.PI*2);
    assert(Math.abs(Math.hypot(x,y,depth)-1.086)<1e-8);
    if(!visible)assert(depth<0&&x*x+y*y<1);
  }
});

test('seek positions stay on the intended data row even after a change of opening phase',()=>{
  for(const phase of [0,.12,.37,.7105,.9])for(const n of [3,4,5,6]){
    for(const scene of ['word-trend','word-share','word-funnel','word-bars']){
      const {times,rect}=topicCues({scene,phase,duration:8},{rows:new Array(n+1)},{x:2,y:2,w:5,h:6},{width:10,height:10});
      assert.deepEqual(rect,[.2,.2,.5,.6]);
      times.forEach((time,index)=>{
        const f=(phase+time/8000)%1;
        const selected=scene==='word-trend'?Math.round(smooth((f-.04)/.86)*(n-1)):Math.floor(f*n);
        assert.equal(selected,index);
      });
    }
    const {times}=topicCues({scene:'word-circuit',phase,duration:8});
    assert.deepEqual(times.map(t=>{const f=(phase+t/8000)%1;return f>=.29&&f<=.78;}),[false,true]);
  }
  assert.equal(transitionFor('word-conveyor','word-route'),'smoothleft');
  assert.equal(transitionFor('word-funnel','word-share'),'fade');
});

test('reading mode includes on-screen text, removes CJK line-break spaces and excludes hidden objects',()=>{
  const item={type:'sp',text:'去哪个装 车口',bounds:{x:20,y:40,w:30,h:40}};
  const p={objects:[item,{...item,reason:'隐藏对象',text:'speaker notes'},{...item,hidden:true,text:'hidden'},
    {...item,bounds:{x:99,y:0,w:20,h:15},text:'outside'},{...item,type:'pic',text:'private.jpg'},
    {...item,id:'6',type:'graphicFrame',text:'a b c d'}]};
  assert.equal(readableSlide(p,'Title',{width:100,height:100},{id:'6'}),'去哪个装车口');
});
