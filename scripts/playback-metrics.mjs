// Self-contained so Playwright can install it before the offline file loads.
// This is a development probe. Nothing is injected in a distributed player.
export function observePlayback({root=document,totals=(window.playbackTotals=[]),field='total'}={}) {
  const active=new WeakMap();
  function track({target:v}){
    if(v.tagName!=='VIDEO'||active.has(v))return;
    const s={times:new Set(),count:0,step:0,delay:0,unobserved:0};
    active.set(v,s);
    function frame(now,meta){
      if(active.get(v)!==s)return;
      s.count++;
      s.times.add(meta.mediaTime);
      const submitted=meta.presentedFrames;
      if(s.last){
        s.step=Math.max(s.step,meta.mediaTime-s.last.media);
        s.delay=Math.max(s.delay,now-s.last.now);
        // A single callback can follow several frames submitted by the
        // compositor. Do not count such gaps as dropped video frames.
        if(Number.isFinite(submitted)&&Number.isFinite(s.last.submitted)){
          s.hasCounts=true;
          s.unobserved+=Math.max(0,submitted-s.last.submitted-1);
        }
      }
      s.last={media:meta.mediaTime,now,submitted};
      s.pending=v.requestVideoFrameCallback(frame);
    }
    s.pending=v.requestVideoFrameCallback?.(frame);
  }
  function stop(v){
    const s=active.get(v);
    if(!s)return;
    active.delete(v);
    if(s.pending!=null)v.cancelVideoFrameCallback?.(s.pending);
    return s;
  }
  root.addEventListener('loadedmetadata',track,true);
  root.addEventListener('play',track,true);
  root.addEventListener('emptied',({target})=>stop(target),true);
  root.addEventListener('ended',({target:v})=>{
    const s=stop(v);
    if(!s)return;
    const q=v.getVideoPlaybackQuality?.();
    totals.push({duration:v.duration,width:v.videoWidth,height:v.videoHeight,
      [field]:q?.totalVideoFrames,dropped:q?.droppedVideoFrames,
      ...(s.count?{callbacks:s.count,uniqueMediaTimes:s.times.size,
        lastPresentedFrames:s.last.submitted,
        unobservedBetweenCallbacks:s.hasCounts?s.unobserved:undefined,
        largestStepMs:Math.round(s.step*1000),longestCallbackIntervalMs:Math.round(s.delay)}:{})});
  },true);
}

// Preserve the existing "frames" (showcase) and "total" (single deck)
// properties. A sample is the value at the last callback, not a final count.
export function frameWarnings(clip,fps,prefix) {
  const expected=Math.round(clip.duration*fps),total=clip.frames??clip.total,notes=[];
  if(clip.dropped>0)notes.push(prefix+'浏览器报告掉帧 '+clip.dropped);
  // Some engines report more distinct callback times than total minus
  // dropped. Report both numbers. Neither measures the physical display.
  if(Number.isFinite(total)&&clip.dropped>0&&clip.uniqueMediaTimes>total-clip.dropped)
    notes.push(prefix+'总帧数减掉帧数为 '+(total-clip.dropped)+'，回调记录了 '+clip.uniqueMediaTimes+
      ' 个不同时间点。两项计数不一致，请在目标屏幕上复查。');
  if(expected>0&&total!==undefined&&total!==expected)notes.push(prefix+'浏览器计帧与文件帧数不一致');
  if(clip.uniqueMediaTimes===undefined)notes.push(prefix+'没有取得逐帧回调');
  else if(expected>0 && clip.uniqueMediaTimes<expected-2){
    const last=Number.isFinite(clip.lastPresentedFrames)?'，最后一次回调时已提交 '+clip.lastPresentedFrames+' 帧':'';
    notes.push(prefix+'回调记录了 '+clip.uniqueMediaTimes+' 个不同时间点'+last+'，影片有 '+expected+' 帧');
  }
  return notes;
}
