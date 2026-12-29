import {isDeepStrictEqual as same} from 'node:util';
import {readFile} from 'node:fs/promises';
import {captionDraft,validateCaptions} from './captions.js';
import {sha256} from './document.js';

// Compare independent GenOffice renders at the same scale. A different PNG
// encoding may lead to an extra review, but cannot silently restore old prose.
export async function renderedPages(qa) {
  const frames=[];
  for(const file of qa.files)frames.push(sha256(await readFile(file)));
  return frames;
}

function pagesOf({deck,timeline,frames}){
  const expected=captionDraft(deck).timeline;
  const pages=validateCaptions(timeline,expected).pages;
  const unique=new Map();
  const visible=pages.map(p=>{
    const index=p.page-1,frame=frames[index],match=deck.matches[index];
    const slide=deck.plan.slides[index],key=match.record.sha256;
    if(!/^[a-f0-9]{64}$/.test(frame)||!/^[a-f0-9]{64}$/.test(key))
      throw Error('第 '+p.page+' 页缺少有效的渲染或场景记录');
    // The physical slide number and media filenames may change. Compare
    // the scene settings, the actual visible sequence and the data instead.
    const {page,picture,clip,loop,...settings}=match.record;
    if(clip!==undefined&&!/^[a-f0-9]{64}$/.test(clip?.sha256))
      throw Error('第 '+p.page+' 页缺少有效的影片指纹');
    const steps=slide.steps.map(({id,label,...step})=>step);
    const objects=slide.objects.map(({id,type,bounds,hidden,reason,eligible,text})=>
      ({id,type,bounds,hidden,reason,eligible,text}));
    const info={key,p,settings,steps,objects,clip:clip?.sha256,rows:match.table?.rows,frame};
    unique.set(key,unique.has(key)?null:info);
    return info;
  });
  return {visible,unique};
}

function changedTitle(old,current,size){
  if(old.p.label===current.p.label||old.objects.length!==current.objects.length)return false;
  const changes=current.objects.map((o,i)=>same(o,old.objects[i])?-1:i).filter(i=>i!==-1);
  if(changes.length!==1)return false;
  const i=changes[0],a=old.objects[i],b=current.objects[i],box=b.bounds;
  return ['sp','text'].includes(b.type)&&!b.hidden&&b.reason!=='隐藏对象'&&
    box&&box.x>=0&&box.y>=0&&box.w>0&&box.h>0&&box.x+box.w<=size.width&&box.y+box.h<=size.height&&
    a.text.trim()===old.p.label&&b.text.trim()===current.p.label&&same({...a,text:b.text},b);
}

function compare(a,b,oldSize,size) {
  if(!same(oldSize,size)||!same(a.rows,b.rows))return 'content';
  // Static rehearsals can precede the first render. If the previous
  // library had a movie, a missing or replaced clip needs fresh timing.
  if(!same(a.settings,b.settings)||a.p.durationMs!==b.p.durationMs||
    !same(a.steps,b.steps)||(a.clip&&a.clip!==b.clip))return 'timing';
  if(changedTitle(a,b,size))return 'title';
  if(a.p.label!==b.p.label||!same(a.objects,b.objects))return 'content';
  return a.frame===b.frame?'same':'render';
}

// Never copy source hashes, labels or absolute offsets from a previous file.
// Alternatives exist only inside the author's explicit review, not the new
// talk, subtitles, player, audience package or the machine-readable report.
export function carryCaptions(before,after){
  const old=pagesOf(before),current=pagesOf(after);
  const timeline=structuredClone(after.timeline);
  const pages=[],alternatives=[];
  const counts={kept:0,keptCues:0,drafted:0,moved:0,unmatchedBefore:old.visible.length};
  for(const [i,now] of current.visible.entries()){
    const then=old.unique.get(now.key);
    const line={page:now.p.page};
    let alternative=null;
    if(then===null||!current.unique.get(now.key))line.reason='duplicate';
    else if(!then)line.reason='new';
    else{
      counts.unmatchedBefore--;
      line.from=then.p.page;
      line.reason=compare(then,now,before.deck.plan.size,after.deck.plan.size);
      if(line.from!==line.page)counts.moved++;
      if(line.reason==='same'){
        timeline.pages[i].cues=structuredClone(then.p.cues);
        counts.kept++;
        counts.keptCues+=then.p.cues.length;
      }else if(line.reason==='title'&&same(then.p.cues,now.p.cues)){
        line.reason='titleSame';
      }else if(line.reason==='title'){
        alternative={label:then.p.label,cues:structuredClone(then.p.cues)};
      }
    }
    if(line.reason!=='same')counts.drafted++;
    pages.push(line);
    alternatives.push(alternative);
  }
  const review={version:1,sourceSha256:after.timeline.sourceSha256,baselineSha256:before.timeline.sourceSha256,counts,pages};
  return {timeline:validateCaptions(timeline,after.timeline),review,alternatives};
}
