import {createCanvas,loadImage} from '@napi-rs/canvas';
import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import path from 'node:path';
import {canvasFont} from './composition.js';
import {keepTogether,projectLines} from './layout.js';
import {joinSegments} from './preview.js';
import {readClip,probeVideo} from './video.js';
import {sha256} from './document.js';
import {two,writeJSON} from './run.js';
import {activeLabel,editorialWindow,mobileLabels,plotOrRoute,pictureDetail} from './reflow.js';

const width=720,height=1280;
const gold='#F6BD6D',ivory='#F4FAF6',aqua='#9CDAD7';
const prose=new Intl.Segmenter('zh-CN',{granularity:'word'});
function font(c,s,size,bold) {
  const family=canvasFont(s);
  if (!family && /\p{Script=Han}/u.test(s))
    throw Error('竖屏文字需要可用的中文字体，请安装思源黑体或 Noto Sans CJK SC 后重试。已保留横屏 MP4');
  c.font=(bold?'bold ':'')+size+'px '+(family?'"'+family+'"':'sans-serif');
}
function rows(c,text,limit) {
  let row='';const lines=[];
  for(const {segment:word,index} of prose.segment(text)){
    if(!row && !word.trim())continue;
    const pair=row+word;
    if(row && c.measureText(pair).width>limit && !/^[，。！？；、）.,:!?%％]/u.test(word) &&
      !keepTogether(row,text.slice(index))){
      const unit=row.match(/[\d,.]+\s*$/u);
      if(unit && unit.index>0 && /^(?:万|亿|公里|千米|毫秒|小时|齿|人|艘|颗|元|米|座|秒|分钟|克|吨|次|份|台)/u.test(word)){
        lines.push(row.slice(0,unit.index).trim());row=unit[0]+word;
      }else{lines.push(row.trim());row=word.trimStart();}
    }else row=pair;
  }
  if(row.trim())lines.push(row.trim());
  return lines;
}
export function fitPortraitText(ctx,text,{maxSize=50,maxLines=3,available=612,bold=false}={}) {
  const s=text.trim().replace(/\s+/gu,' ');
  for(let size=maxSize;size>=24;size-=2){
    font(ctx,s,size,bold);
    const comparison=text.split('　');
    if(maxLines>1 && comparison.length===2 && comparison[1].includes(' → ') &&
        comparison.every(line=>line.trim() && ctx.measureText(line).width<=available))return {size,lines:comparison};
    const sentences=s.split(/(?<=[。！？])\s*/u).filter(Boolean);
    if(sentences.length>1 && sentences.length<=maxLines &&
      sentences.every(line=>ctx.measureText(line).width<=available))return {size,lines:sentences};
    const balanced=projectLines(s,available,size*.75).split('\n').map(line=>line.trim());
    if(balanced.length<=maxLines && balanced.every(line=>ctx.measureText(line).width<=available))
      return {size,lines:balanced};
    const list=rows(ctx,s,available-size*.9);
    if(list.length<=maxLines && list.every(line=>ctx.measureText(line).width<=available))return {size,lines:list};
  }
  // An unbroken URL or model number still needs to fit. Split at
  // graphemes only as a last resort, keeping every character.
  font(ctx,s,24,bold);
  const result=[''];
  for(const {segment} of new Intl.Segmenter('zh-CN',{granularity:'grapheme'}).segment(s)){
    const line=result.at(-1)+segment;
    if(ctx.measureText(line).width>available)result.push(segment);
    else result[result.length-1]=line;
  }
  if(result.length>maxLines)throw Error('竖屏字幕过长，请在排练页拆句');
  return {size:24,lines:result};
}

// Only use known viewing windows in the original clean animation. Extra
// pictures, tables or a hand-drawn overlay need the full composite instead.
export function portraitWindow(match,page,workshop=false,size,recipe) {
  const full={mode:'whole-slide',box:[0,0,1280,720],top:354,display:406};
  const special=plotOrRoute(match,page,size) || pictureDetail(match,page,size) || editorialWindow(match,page,size,recipe);
  if(special)return special;
  if (page.objects.some(o=>o.id!==match.target && (!['sp','text'].includes(o.type)||!o.text?.trim())))return full;
  const {drive,scene}=match.record;
  function focus(mode,box){
    const display=Math.round(width*box[3]/box[2]/2)*2;
    return {mode,box,top:Math.round((1116-display)/4)*2,display};
  }
  if(drive && ['gears','belt','rack','crank'].includes(drive.kind)) {
    const box=drive.kind==='rack'?[10,0,736,720]:drive.kind==='belt'&&drive.wide?[80,198,1120,500]:[544,0,736,720];
    return focus('mechanism',box);
  }
  if(workshop && ['word-closing','word-cover'].includes(scene))
    return focus('photo',[546,0,728,720]);
  // Sky scenes and the beam follow fixed tracks in a 1280 × 720 design.
  // Keep both ground endpoints and the entire handoff in the frame.
  const views={
    'word-orbit':[506,0,774,720], 'word-altitude':[544,0,736,720],
    'word-handoff':[458,0,822,720], 'word-laser':[0,0,758,720],
    'word-network':[498,0,782,720], 'word-propagation':[540,0,740,720],
    'word-obstruction':[544,0,736,720], 'word-phased':[538,0,742,720],
    'word-conveyor':[544,0,736,720]
  };
  if(Object.hasOwn(views,scene))return focus('detail',views[scene]);
  return full;
}

export function typesetPortrait(page,index,total,window,cueIndex,active=-1,matte) {
  const c=createCanvas(width,height),ctx=c.getContext('2d');
  const {top,display}=window;
  const base=ctx.createLinearGradient(0,0,width,height);
  const warm=window.warm;
  base.addColorStop(0,warm?'#24150E':'#031119');
  base.addColorStop(.5,warm?'#442B1C':'#0B2830');
  base.addColorStop(1,warm?'#1B100C':'#031117');
  ctx.fillStyle=base;ctx.fillRect(0,0,width,height);
  ctx.clearRect(0,top,width,display);
  if(!['whole-slide','plot','count'].includes(window.mode)){
    for (const [y,sign] of [[top,1],[top+display,-1]]) {
      const gradient=ctx.createLinearGradient(0,y,0,y+80*sign);
      gradient.addColorStop(0,warm?'#2A190F':sign>0?'#04161D':'#071C23');
      gradient.addColorStop(1,warm?'#321F1100':'#05182000');
      ctx.fillStyle=gradient;ctx.fillRect(0,y,width,80*sign);
    }
  }
  ctx.textBaseline='middle';
  const text=(s,x,y,color)=>{
    ctx.fillStyle=color;ctx.fillText(s,x,y);
  };
  font(ctx,'01',24,true);text(two(index+1),50,66,gold);
  font(ctx,'01',22,false);text('/ '+two(total),91,66,warm?'#E6C9AB':'#BDCFD1');
  const bar=ctx.createLinearGradient(176,0,666,0);
  bar.addColorStop(0,'#F4B35B');bar.addColorStop(1,'#FFE9BF');
  ctx.fillStyle=warm?'#674631':'#355059';ctx.fillRect(175,64,491,3);
  ctx.fillStyle=bar;ctx.fillRect(175,63,491*(index+1)/total,5);
  const cap=window.mode==='whole-slide';
  let title=fitPortraitText(ctx,page.label,{maxSize:cap?60:50,maxLines:cap?3:2,bold:true});
  if(!cap && title.lines.length>1 && top<220)
    title=fitPortraitText(ctx,page.label,{maxSize:42,maxLines:2,bold:true});
  const y=cap?207:top<220?(top+71)/2:145;
  for(const [i,row] of title.lines.entries())text(row,49,y+(i-(title.lines.length-1)/2)*title.size*1.2,ivory);
  if(window.mode==='inset') {
    const b=window.inset, sx=matte.width/1280,sy=matte.height/720;
    const w=Math.round(Math.min(233,b.w/b.h*128)),h=Math.round(w*b.h/b.w);
    ctx.drawImage(matte,b.x*sx,b.y*sy,b.w*sx,b.h*sy,48,860-h/2,w,h);
    const credit=fitPortraitText(ctx,window.caption,{available:360,maxSize:27,maxLines:4});
    for(const [i,row]of credit.lines.entries())text(row,309,857+(i-(credit.lines.length-1)/2)*credit.size*1.2,'#C6E1E5');
  }
  if(window.mode==='count'){
    const b=window.inset,sx=matte.width/1280,sy=matte.height/720;
    ctx.drawImage(matte,b.x*sx,b.y*sy,b.w*sx,b.h*sy,319,228,352,378);
    const measure=fitPortraitText(ctx,window.metric,{available:245,maxSize:67,maxLines:1,bold:true});
    text(measure.lines[0],47,window.caption?340:410,gold);
    if(window.caption){
      const credit=fitPortraitText(ctx,window.caption,{available:237,maxSize:28,maxLines:5});
      for(const [i,row]of credit.lines.entries())text(row,49,415+i*credit.size*1.3,'#C6E1E5');
    }
  }
  // Between two appointments there is no active row, but the legend,
  // endpoints and the rest of the table must remain on the screen.
  if(active!==-1||window.mode==='plot')mobileLabels(ctx,window,active);
  const cue=page.cues[cueIndex], {lines,size}=fitPortraitText(ctx,cue.text,{maxSize:46,maxLines:4});
  const origin=cap?862:window.mode==='photograph'?Math.max(951,top+display+36):951;
  for(let j=0;j<page.cues.length;j++){
    ctx.fillStyle=j<=cueIndex?gold:warm?'#74513B':'#37555D';
    ctx.fillRect(52+j*37,origin-18,28,4);
  }
  const distance=Math.min(1.36,235/(size*lines.length));
  for(const [i,row]of lines.entries())text(row,49,origin+43+i*size*distance,cueIndex===page.cues.length-1&&cueIndex>0?(warm?'#FFD59B':aqua):ivory);
  return c;
}

async function portraitSegment(run,source,target,p,index,count,window,segment) {
  const {box:[x,y,w,h],display,top}=window, fps=segment.fps;
  const crop=window.mode==='whole-slide'?'':`crop=w=${Math.round(w*1.5)}:h=${Math.round(h*1.5)}:x=${Math.round(x*1.5)}:y=${Math.round(y*1.5)}:exact=1,`;
  const filters=`[0:v]${crop}scale=720:${display}:flags=lanczos,setsar=1,pad=720:1280:0:${top}[art];[art][1:v]overlay=shortest=1:format=yuv420,format=yuv420p[out]`;
  const stamps=[],highlights=[];
  const matte=window.inset && await loadImage(await readFile(path.join(run.dir,'segments',two(p.page)+'.png')));
  async function *overlays(){
    let n=-1,bytes,previous;
    for(let i=0;i<segment.frames;i++){
      const active=activeLabel(window,i/segment.frames);
      const change=n<0 || p.cues[n+1] && i*1000>=p.cues[n+1].atMs*fps;
      if(change || previous!==active) {
        if(change){n++;stamps.push(i);}
        if(active!==-1&&previous!==active)highlights.push({frame:i,index:active});
        previous=active;
        const canvas=typesetPortrait(p,index,count,window,n,active,matte);
        const data=canvas.getContext('2d').getImageData(0,0,width,height).data;
        bytes=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
      }
      yield bytes;
    }
  }
  await run.exec('ffmpeg',['-nostdin','-loglevel','error','-n','-threads','2','-i',source,
    '-f','rawvideo','-pix_fmt','rgba','-s','720x1280','-r',String(fps),'-i','pipe:0','-filter_complex_threads','2',
    '-filter_complex',filters,'-map','[out]','-an','-frames:v',String(segment.frames),'-c:v','libx264','-preset','veryfast','-threads','4',
    '-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',target],{input:overlays(),timeout:600000});
  const video=await probeVideo(run.exec,target);
  if(video.width!==width || video.height!==height || video.audio || video.durationMs!==p.durationMs ||
      video.frames!==segment.frames || video.fps!==fps || stamps.length!==p.cues.length)
    throw Error('第 '+p.page+' 页竖屏画幅、字幕或时长不符');
  return {page:p.page,file:path.basename(target),scene:segment.scene,...video,window,cueFrames:stamps,highlights};
}
export async function makePortrait(run,dir,deck,preview,timeline) {
  const base=path.join(run.dir,'portrait');
  await mkdir(base);
  const segments=[],workshop=deck.matches.some(m=>m.record?.drive);
  // Older clip libraries may lack a recipe. Their established framing
  // remains available without the optional photo and science layouts.
  const fileName=path.join(dir,'recipe.json');
  let recipe;
  try{
    const info=await lstat(fileName);
    if(info.isFile()&&info.size<=2*1024*1024)recipe=JSON.parse(await readFile(fileName,'utf8'));
  }catch(e){
    if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;
  }
  for(const [i,p]of timeline.pages.entries()){
    const m=deck.matches[p.page-1],page=deck.plan.slides[p.page-1];
    let window=portraitWindow(m,page,workshop,deck.plan.size,recipe);
    const segment=preview.segments[i];
    if(window.mode!=='whole-slide'){
      try {
        // Prefer the complete composite when reflow would truncate a
        // manually extended title, long unit or table cell.
        const ctx=createCanvas(720,5).getContext('2d');
        fitPortraitText(ctx,p.label,{maxSize:50,maxLines:window.mode==='whole-slide'?3:2,bold:true});
        if(window.metric)fitPortraitText(ctx,window.metric,{available:245,maxSize:67,maxLines:1,bold:true});
        if(window.caption)fitPortraitText(ctx,window.caption,window.mode==='count'?{available:237,maxSize:28,maxLines:5}:{available:360,maxSize:27,maxLines:4});
        const n=window.labels?.length??window.rows?.length??0;
        for(let j=0;j<n;j++)mobileLabels(ctx,window,j);
      } catch(e) {
        if(!/字幕过长|图表标签过长/u.test(e.message))throw e;
        window={mode:'whole-slide',box:[0,0,1280,720],top:354,display:406,reason:e.message};
      }
    }
    const target=path.join(base,two(p.page)+'.mp4');
    let source=path.join(run.dir,'segments',two(p.page)+'.mp4');
    if(window.mode!=='whole-slide'&&!window.composite){
      if(m.record.clip.width!==1920 || m.record.clip.height!==1080)
        throw Error('竖屏特写需要原始 1080p 镜头');
      // Copy the verified bytes to the run so a replaced input cannot
      // change between validation and transcoding.
      source=path.join(base,two(p.page)+'-source.mp4');
      await writeFile(source,await readClip(dir,m.record),{mode:0o600,flag:'wx'});
    }
    segments.push(await portraitSegment(run,source,target,p,i,timeline.pages.length,window,segment));
    process.stderr.write('竖屏 '+two(p.page)+'  '+window.mode+'\n');
  }
  const file=path.join(run.dir,'preview-vertical.mp4');
  const video=await joinSegments(run,segments,base,file);
  if(video.frames!==preview.frames || video.durationMs!==timeline.durationMs || video.width!==width || video.height!==height || video.audio)
    throw Error('竖屏成片与时间表不一致');
  const result={file,...video,segments,sha256:sha256(await readFile(file)),captions:'burned-in'};
  await writeJSON(path.join(run.dir,'preview-vertical.json'),result);
  return result;
}
