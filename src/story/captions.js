import {readFile,stat,lstat,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {previewCues} from './preview.js';
import {pageLabel,readableSlide,topicCues} from './player.js';
import {writeJSON} from './run.js';
import {routeLabels,plotOrRoute,activeLabel} from './reflow.js';
import {sha256} from './document.js';
import {keepTogether} from './layout.js';
import {chartKinds} from './comparison.js';

const plain=t=>t.replace(/\s+/gu,' ').trim().replace(/([\p{Script=Han}，。？！；：]) (?=[\p{Script=Han}，。？！；：])/gu,'$1');
const cost=t=>Array.from(t).reduce((a,c)=>a+(/[\x00-\x7F]/u.test(c)?.56:1),0);
const speech=new Intl.Segmenter('zh-CN',{granularity:'word'});

// A cue is a sentence or a short, intact phrase. Word boundaries preserve
// numbers and units. Do not copy a whole table into one subtitle.
export function phrases(text,capacity=24) {
  const out=[];
  function append(s){
    const t=s.trim();
    if(!t)return;
    if(cost(t)<=capacity){out.push(t);return;}
    const breaks=Array.from(speech.segment(t),w=>w.index).filter(i=>i>0 && !keepTogether(t.slice(0,i),t.slice(i)) &&
      !/^[，。、！？：；）》”’\s,.;:!?%％)]/u.test(t.slice(i)) &&
      !(/[\d.]\s*$/u.test(t.slice(0,i)) && /^(?:[\d.,]|万|亿|公里|千米|毫秒|秒|年|月|日|齿|小时|次|台|名|人|个|元|米|颗|艘|GB|km|ms)/iu.test(t.slice(i))));
    let cut=0,pause=0,balanced=0;
    const total=cost(t);
    for(const i of breaks) {
      const weight=cost(t.slice(0,i));
      if(weight>capacity)break;
      cut=i;
      if(total-weight>=Math.min(7,capacity*.35)) {
        balanced=i;
        if(weight>capacity*.24 && /[，；、,:]\s*$/u.test(t.slice(0,i)))pause=i;
      }
    }
    const j=pause||balanced||cut;
    if(!j){out.push(t);return;}
    out.push(t.slice(0,j).trim());
    append(t.slice(j));
  }
  for(const t of plain(text).split(/(?<=[。！？])|(?<=[.!?])\s+/u))append(t);
  return out;
}
function spoken(slide,match,size,label) {
  const objects=slide.objects.filter(o=>['sp','text'].includes(o.type));
  const positions=new Map(previewCues({size},slide,1280,720).map(c=>[c.id,c.at]));
  const repeated=(match.table?.rows||[]).flat().map(plain);
  if(match.record.scene==='word-share' && match.table)repeated.push('100%');
  const route=routeLabels(match.record,slide,size)||[];
  const candidates=[], seen=new Set([plain(label),...repeated]);
  for(const o of objects){
    const text=plain(readableSlide({objects:[o]},label,size));
    if(!text || seen.has(text))continue;
    seen.add(text);
    if(route.includes(o) || match.record.drive && text.includes('·') && text.length<=18)continue;
    const at=positions.get(o.id)||0;
    candidates.push({text,at});
  }
  // Diagram labels repeated verbatim in the speaker's sentence should
  // not become separate one-word subtitles. Keep standalone measurements.
  return candidates.filter(({text})=>cost(text)>9 || /\d/u.test(text) ||
    !candidates.some(line=>cost(line.text)>9 && line.text.includes(text)))
    .sort((a,b)=>a.at-b.at);
}

function pace(blocks,label,durationMs) {
  const maxCues=Math.min(8,Math.floor(durationMs/1100));
  let pieces=blocks.flatMap(b=>phrases(b.text).map(text=>({text,at:b.at})));
  if(!pieces.length)pieces=phrases(plain(label)).map(text=>({text,at:0}));
  // Short labels often belong together. Never cut a figure in half
  // to force more words into an unreasonably fast speaking interval.
  while (pieces.length>maxCues) {
    let best=Infinity,pick=-1;
    for(let i=1;i<pieces.length;i++){
      const weight=cost(pieces[i-1].text)+cost(pieces[i].text);
      if(weight<best && weight<=34){best=weight;pick=i;}
    }
    if(pick<0)break;
    const a=pieces[pick-1],b=pieces[pick];
    pieces.splice(pick-1,2,{at:a.at,text:a.text+(/[。，！？.,!?]$/u.test(a.text)?'':'　')+b.text});
  }
  const fallback=pieces.length>maxCues || pieces.some(p=>p.text.length>100||cost(p.text)>40);
  if(fallback) pieces=[{at:0,text:Array.from(plain(label)).slice(0,40).join('')}];
  const weights=pieces.map(p=>Math.max(6,cost(p.text)));
  const total=weights.reduce((a,b)=>a+b,0);
  let used=0,previous=-1000;
  const cues=pieces.map((p,i)=>{
    const target=Math.max(p.at,Math.round(used*durationMs/total));
    const atMs=i===0?0:Math.min(durationMs-(pieces.length-i)*980,Math.max(previous+980,target));
    used+=weights[i];
    previous=atMs;
    return {atMs,text:p.text};
  });
  return {cues,fallback};
}

// Keep these suggestions out of the portable talk format. They follow
// the verified scene, including a poster that starts mid-cycle. A speaker
// can anticipate an event or wait for it without automatic retiming.
export function rehearsalMarks(item,page,size) {
  const {record,table}=item,view=plotOrRoute(item,page,size);
  const duration=record.duration*1000,frames=record.duration*24;
  if(view){
    const marks=[];
    let previous=null;
    for(let frame=0;frame<frames;frame++){
      const index=activeLabel(view,frame/frames);
      if(index===previous)continue;
      previous=index;
      const label=view.mode==='route'?view.labels[index]:index<0?'日程空档':view.rows[index+1].join(' · ');
      // A subtitle at this millisecond first appears on this frame.
      marks.push({atMs:Math.floor(1000*frame/24),label:plain(label)});
    }
    return marks;
  }
  const box=table && page.objects.find(o=>o.id===table.id)?.bounds;
  const cues=topicCues(record,table,box,size);
  if(!cues)return [];
  const labels=cues.labels || (cues.kind==='switch'?['开关断开','开关闭合']:null);
  return cues.times.map((t,i)=>({
    atMs:Math.min(duration-1,Math.max(0,t)),
    label:plain(labels?.[i]||table?.rows[i+1]?.join(' · ')||'')
  })).filter(m=>m.label && Number.isFinite(m.atMs)).sort((a,b)=>a.atMs-b.atMs);
}

// Use cells read back from the saved slide and only a complete pass, in
// order. A short interval or a mid-cycle start keeps the speaker's prose.
function tableSpeech(item,marks,durationMs,blocks) {
  if(!item.table || !chartKinds.some(k=>item.record.scene==='word-'+k))return;
  const [head,...rows]=item.table.rows;
  const agenda=item.record.scene==='word-agenda';
  const single=!agenda && item.record.scene!=='word-paired';
  if(single && head.length!==2)return;
  const data=marks.filter(m=>m.label!=='日程空档');
  if(data.length!==rows.length || data[0]?.atMs!==0 ||
      rows.some((r,i)=>plain(r.join(' · '))!==data[i].label))return;
  const value=(h,v)=>{
    const unit=h.match(/^(.+?)[（(]([^()（）]+)[)）]$/u);
    if(!unit)return h+' '+v;
    const suffix=/^[%％]$/u.test(unit[2]) && /[%％]$/u.test(v)?'':unit[2];
    return unit[1].trim()+' '+v+(/^[a-z]/iu.test(suffix)?' ':'')+suffix;
  };
  const cues=[];
  const metric=single && blocks.some(b=>b.text.includes('模拟'+head[1]))?'模拟'+head[1]:head[1];
  for(const [i,m] of marks.entries()){
    const j=data.indexOf(m);
    const available=(marks[i+1]?.atMs??durationMs)-m.atMs;
    if(j<0 && available<800)continue;
    const [label,a,b]=rows[j]||[];
    let text=j<0?'日程空档':agenda?label+'　'+a+'–'+b:
      single?label+'　'+value(metric,a):
      label+'　'+value(head[1],a)+' → '+value(head[2],b);
    // An actual break may be shorter than the reading time of a cue.
    // Attach its duration to the preceding interval instead of flashing
    // a word or extending the active row through the break.
    if(agenda && j>=0 && marks[i+1]?.label==='日程空档' && marks[i+2]?.atMs-marks[i+1].atMs<800){
      const {starts,ends}=item.record.series;
      const gap=starts[j+1]-ends[j];
      if(gap>0)text+='　间隔 '+gap+' 分钟';
    }
    if(available<800 || cost(text)>Math.min(40,available/85) || text.length>100 ||
        /[\u0000-\u001F\u007F]/u.test(text))return;
    cues.push({atMs:m.atMs,text});
  }
  return {cues,fallback:false};
}

function routeSpeech(item,marks,blocks,durationMs){
  const labels=item.record.flowLabels;
  if(!Array.isArray(labels) || labels.length<3 || marks[0]?.atMs!==0 ||
      labels.some((s,i)=>plain(s)!==marks[i]?.label))return;
  const text=blocks.flatMap(b=>phrases(b.text));
  if(text.length && (text.length!==2 || !/先|开始|第一步|\bfirst\b/iu.test(text[0]) ||
     !/最后|最终|离开时|结束时|\bfinally\b/iu.test(text[1])))return;
  const cues=labels.map((s,i)=>({atMs:marks[i].atMs,
    text:(i===0?text[0]:i===labels.length-1?text[1]:null)||plain(s)}));
  if(cues.some((c,i)=>(cues[i+1]?.atMs??durationMs)-c.atMs<Math.max(850,cost(c.text)*85)))return;
  return {cues,fallback:false};
}

export function captionDraft({sourceSha256,plan,matches},{optional=false}={}) {
  let startMs=0;
  const warnings=[],pages=[],marks=[];
  for(const item of matches) {
    const page=plan.slides[item.page-1];
    if(page?.hidden)continue;
    const duration=item.record?.duration;
    if(!item.target || item.preserved || !Number.isInteger(duration) || duration<5 || duration>12) {
      const message='第 '+item.page+' 页没有可验证的独立镜头，无法生成对应讲稿';
      if(optional)return {warnings:[{slide:item.page,message:message+'。静态稿已保留。'}]};
      throw Error(message);
    }
    const label=plain(pageLabel(page,plan.size,item.record));
    const durationMs=duration*1000;
    const actions=rehearsalMarks(item,page,plan.size);
    const blocks=spoken(page,item,plan.size,label);
    const {cues,fallback}=tableSpeech(item,actions,durationMs,blocks) ||
        routeSpeech(item,actions,blocks,durationMs) || pace(blocks,label,durationMs);
    if(fallback)warnings.push({slide:item.page,message:'本页文字过密，字幕只保留页标题。可在排练页另写讲解。'});
    pages.push({page:item.page,startMs,durationMs,label,cues});
    marks.push(actions);
    startMs+=durationMs;
  }
  if(!pages.length){
    if(optional)return {warnings:[{message:'没有可放映的页面，已保留静态稿。'}]};
    throw Error('没有可放映的页面');
  }
  return {timeline:{version:1,sourceSha256,durationMs:startMs,pages},warnings,marks};
}
const cueSchema=z.object({atMs:z.number().int().nonnegative(),text:z.string().trim().min(1).max(100)
  .refine(s=>!(/[\u0000-\u001F\u007F]/u.test(s))&&cost(s)<=42,'字幕需要单行短句')}).strict();
const schema=z.object({
  version:z.literal(1),sourceSha256:z.string().regex(/^[a-f0-9]{64}$/),durationMs:z.number().int().positive(),
  pages:z.array(z.object({page:z.number().int().positive(),startMs:z.number().int().nonnegative(),
    durationMs:z.number().int().min(5000).max(12000),label:z.string().max(120),
    cues:z.array(cueSchema).min(1).max(14)}).strict()).min(1).max(60)
}).strict();

export function validateCaptions(input,expected) {
  const parsed=schema.safeParse(input);
  if(!parsed.success)throw Error('讲稿格式或每句长度不符合要求。检查 '+parsed.error.issues[0].path.join('.'));
  const result=parsed.data;
  if(result.sourceSha256!==expected.sourceSha256 || result.durationMs!==expected.durationMs || result.pages.length!==expected.pages.length)
    throw Error('讲稿与保存的 PPTX 不匹配，请从当前稿重新生成讲稿');
  for(const [i,p] of result.pages.entries()){
    const e=expected.pages[i];
    if(['page','durationMs','startMs','label'].some(k=>p[k]!==e[k]))
      throw Error('第 '+e.page+' 页的页序、标题或时长有变，请用当前稿重新生成讲稿');
    for(const [j,cue] of p.cues.entries()){
      const end=p.cues[j+1]?.atMs??p.durationMs;
      if((!j && cue.atMs!==0) || end-cue.atMs<600)
        throw Error('第 '+p.page+' 页首句须从 0 毫秒开始，按顺序每句至少留出 600 毫秒');
    }
  }
  return result;
}

export async function loadCaptions(file,expected) {
  const info=await stat(file);
  if(!info.isFile() || info.size>1024*1024)throw Error('讲稿需要 1 MiB 以内的 JSON 文件');
  return validateCaptions(JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/u,'')),expected);
}

// Pure formatter, also used by the offline rehearsal editor.
export function subtitleFile(timeline,vtt=false) {
  const clock=m=>new Date(m).toISOString().slice(11,23).replace('.',vtt?'.':',');
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  let n=0;
  const blocks=timeline.pages.flatMap(p=>p.cues.map(({atMs,text},i)=>{
    const start=p.startMs+atMs,end=p.startMs+(p.cues[i+1]?.atMs??p.durationMs);
    return (vtt?'':(++n)+'\n')+clock(start)+' --> '+clock(end)+'\n'+escape(text);
  }));
  return (vtt?'WEBVTT\n\n':'')+blocks.join('\n\n')+'\n\n';
}
export async function saveCaptions(dir,timeline,preview,{mobile=false}={}) {
  if(preview && (timeline.durationMs!==preview.durationMs || timeline.pages.length!==preview.segments.length ||
    timeline.pages.some((p,i)=>['page','startMs','durationMs'].some(k=>p[k]!==preview.segments[i][k]))))
    throw Error('字幕与实际合成的分段没有对齐');
  const json=path.join(dir,'talk.json');
  await writeJSON(json,timeline);
  const files=[];
  // Portrait video already has captions in every frame. A matching
  // sidecar would be loaded a second time by some desktop players.
  for(const prefix of ['preview',...(mobile?['preview-mobile']:[])]){
    for(const ext of ['srt','vtt']){
      const file=path.join(dir,prefix+'.'+ext);
      await writeFile(file,subtitleFile(timeline,ext==='vtt'),{flag:'wx',mode:0o600});
      files.push(file);
    }
  }
  return {json,files,lines:timeline.pages.reduce((n,p)=>n+p.cues.length,0),durationMs:timeline.durationMs};
}

// Only package a preview produced by this run. The draft works without
// the video on small devices, or when moved independently of its siblings.
async function rehearsalVideo(dir,timeline,preview,checks) {
  if(!preview)return;
  const file=path.resolve(preview.file);
  if(path.dirname(file)!==path.resolve(dir) || !['preview.mp4','preview-mobile.mp4'].includes(path.basename(file)) ||
      preview.durationMs!==timeline.durationMs || preview.fps!==24 || preview.codec!=='h264' || preview.audio!==false)
    throw Error('排练影片和当前讲稿不匹配');
  const info=await lstat(file);
  if(!info.isFile()||info.nlink!==1||!info.size||info.size!==preview.bytes)throw Error('排练影片文件异常');
  if(info.size>32*1024*1024){
    checks.push('本次影片超过 32 MiB，排练使用静态画面。可加 --mobile 再生成一份较小的预览。');
    return;
  }
  const bytes=await readFile(file);
  if(sha256(bytes)!==preview.sha256)throw Error('排练影片内容有变化');
  return 'data:video/mp4;base64,'+bytes.toString('base64');
}

export async function rehearsal(dir,timeline,qa,opts={}) {
  const {createCanvas,loadImage}=await import('@napi-rs/canvas');
  const {createHash}=await import('node:crypto');
  const {inlineData}=await import('./player.js');
  const thumbs=[],checks=[];
  for(const p of timeline.pages){
    const pic=await loadImage(await readFile(qa.files[p.page-1]));
    const c=createCanvas(832,468),ctx=c.getContext('2d');
    ctx.imageSmoothingQuality='high';ctx.drawImage(pic,0,0,c.width,c.height);
    thumbs.push('data:image/jpeg;base64,'+c.toBuffer('image/jpeg',88).toString('base64'));
  }
  checks.push('GenOffice 版面审查共 '+qa.counts.error+' 个错误，'+qa.counts.warning+' 条提醒。');
  if(opts.readability)checks.push('核对 '+opts.readability.checked+' 个文本框，发现 '+opts.readability.warnings.length+' 条可读性提醒。');
  for(const change of opts.composition?.changes||[]){
    const explanation=change.action==='contrast'?'调整了字色以提高对比度':change.action==='trim'?'收掉文本框多余空白':'调整了断行或文本框尺寸';
    checks.push('第 '+change.slide+' 页第 '+change.box+' 个文本框，'+explanation+'。');
  }
  for (const item of [...(opts.composition?.warnings||[]),...(opts.readability?.warnings||[]),...(opts.warnings||[])])
    checks.push(item.message);
  const video=await rehearsalVideo(dir,timeline,opts.preview,checks);
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  const html=(await readFile(new URL('./rehearsal.html',import.meta.url),'utf8'))
    .replace('<html lang="zh-CN">',()=>'<html lang="zh-CN">\n<!--\n'+license+'\n-->')
    .replace('/*@formatter*/',()=>subtitleFile.toString());
  const script=html.match(/<script id="editor">([\s\S]+?)<\/script>/u)?.[1];
  if(!script||license.includes('-->'))throw Error('排练模板不完整');
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  const file=path.join(dir,'rehearsal.html');
  await writeFile(file,html.replace('__HASH__',hash).replace('__DATA__',()=>inlineData({
    timeline,thumbs,checks,marks:opts.marks,video,carry:opts.carry
  })),{flag:'wx',mode:0o600});
  return file;
}
