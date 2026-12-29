import path from 'node:path';
import { createHash } from 'node:crypto';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { creditText } from './audience.js';
import { sha256 } from './document.js';
import { inlineData } from './player.js';
import { inRun, writeJSON } from './run.js';
import { decodeAudience, checkedMovie } from './showcase.js';
import { probeVideo } from './video.js';

const MiB = 1024 * 1024;
const write = (file,data) => writeFile(file,data,{flag:'wx',mode:0o600});
const same = isDeepStrictEqual;

function checkedFields({scene='',text='',rows,times},duration) {
  if (typeof scene!=='string' || scene.length>80 || typeof text!=='string' || text.length>20000)
    throw Error('场景或正文无效');
  if (rows!==undefined && (!Array.isArray(rows) || rows.length<2 || rows.length>64 ||
      rows.some(r=>!Array.isArray(r) || r.length<2 || r.length>12 || r.length!==rows[0].length ||
        r.some(cell=>typeof cell!=='string'||cell.length>512)))) throw Error('比较用的表格不是有效的行列数据');
  if (times!==undefined && (!Array.isArray(times) || !rows || times.length!==rows.length-1 ||
      times.some(ms=>!Number.isInteger(ms)||ms<0||ms>=duration))) throw Error('表格时间超出本页');
  return {scene,text,rows,times};
}

function pageDiff(a,b,original,revision) {
  if (a.page!==b.page || a.startMs!==b.startMs || a.durationMs!==b.durationMs)
    throw Error('两版的页序或逐页时长不同，无法按帧对齐');
  const x=checkedFields(original,a.durationMs), y=checkedFields(revision,b.durationMs);
  if (x.scene!==y.scene) throw Error('第 '+a.page+' 页场景类型不同，请核对页序');
  const changes=[];
  const add=(kind,name,before,after,atMs)=>{
    if (before!==after) changes.push({kind,name,before,after,atMs});
  };
  const labels=rows=>rows && [rows[0],...rows.slice(1).map(r=>r[0])];
  const structureChanged=!same(labels(x.rows),labels(y.rows));
  if (x.rows && !structureChanged) {
    for (const [i,row] of x.rows.entries()) if (i) {
      for (let j=1;j<row.length;j++) {
        add('cell',row[0]+' · '+x.rows[0][j],row[j],y.rows[i][j],y.times?.[i-1]??x.times?.[i-1]);
      }
    }
  }
  add('title','标题',a.label,b.label);
  add('body','正文',x.text,y.text);
  const captionChanged=!same(a.cues,b.cues);
  const changed=structureChanged || !!changes.length || captionChanged;
  // If the same cue boundary moved, show both states at the exact midpoint
  // of the discrepancy. Otherwise prefer the row's actual highlight.
  const boundary=a.cues.length===b.cues.length?a.cues.findIndex((c,i)=>c.atMs!==b.cues[i].atMs):-1;
  const shift=boundary>0?[a.cues[boundary].atMs,b.cues[boundary].atMs]:null;
  const cueIndex=b.cues.findIndex((c,i)=>c.text!==a.cues[i]?.text);
  const captionTime=cueIndex<0?null:(b.cues[cueIndex].atMs+(b.cues[cueIndex+1]?.atMs??b.durationMs))/2;
  let anchor=changes.find(c=>c.kind==='cell')?.atMs ?? captionTime ?? a.durationMs*0.58;
  let betweenFrames=false;
  if (shift) {
    // The viewer rounds the time of each presented frame to milliseconds.
    // Choose a frame in [earlier, later), where one exists. A very small
    // retiming can fall entirely between two frames at 24 fps.
    const frameAt=ms=>Math.ceil((a.startMs+ms-0.5)*24/1000);
    const lo=frameAt(Math.min(...shift)), end=frameAt(Math.max(...shift));
    betweenFrames=lo===end;
    const middle=Math.round((a.startMs+(shift[0]+shift[1])/2)*24/1000);
    const selected=Math.max(lo,Math.min(end-1,middle));
    anchor=Math.round(selected*1000/24)-a.startMs;
  }
  const atMs=Math.max(0,Math.min(a.durationMs-1000/24,Math.round(anchor)));
  const view=({label,cues})=>({label,cues});
  return {page:a.page,startMs:a.startMs,durationMs:a.durationMs,atMs:Math.round(atMs),
    before:view(a),after:view(b),changes,captionChanged,shift,betweenFrames,structureChanged,changed};
}

// Each input has already passed the ZIP, player template, SRT and VTT
// checks. The comparison uses visible slide numbers, including hidden gaps.
export function revisionPlan(left,right,title) {
  const a=left.film,b=right.film;
  if (!a.pages.length || a.pages.length!==b.pages.length || a.durationMs!==b.durationMs ||
      left.fields.length!==a.pages.length || right.fields.length!==b.pages.length)
    throw Error('两个观众包的页序或总时长不同');
  const pages=a.pages.map((p,i)=>pageDiff(p,b.pages[i],left.fields[i],right.fields[i]));
  const changed=pages.filter(p=>p.changed);
  const counts={cells:pages.reduce((n,p)=>n+p.changes.filter(c=>c.kind==='cell').length,0),
    captionPages:pages.filter(p=>p.captionChanged).length,changedPages:changed.length};
  const initial=changed.find(p=>p.shift&&!p.betweenFrames)?.page ?? changed[0]?.page ?? pages[0].page;
  return {version:1,title:title || b.pages[0].label,initial,durationMs:b.durationMs,counts,pages};
}

export async function revisionHTML(plan,video,credits) {
  const template=await readFile(new URL('./revisions.html',import.meta.url),'utf8');
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  const js=template.match(/<script id="controls">([\s\S]+?)<\/script>/)?.[1];
  if (!js || template.split('__REVISIONS__').length!==2 || template.split('__MOVIE__').length!==2)
    throw Error('改稿对照模板不完整');
  const hash=createHash('sha256').update(js.replaceAll('\r\n','\n')).digest('base64');
  // Replace user-supplied text last, as data, even when it contains tokens
  // such as $&, __MOVIE__ or closing script tags.
  return template.replace('__HASH__',hash)
    .replace('__MOVIE__',()=>video.toString('base64'))
    .replace('__REVISIONS__',()=>inlineData({plan,license,credits}));
}

async function prepare(run,file,slot) {
  const info=await lstat(file);
  if (!info.isFile() || info.size>256*MiB) throw Error('观众包须为 256 MiB 以内的普通 ZIP 文件');
  const bytes=await readFile(file);
  run.state.inputs[slot].sha256=sha256(bytes);
  const {files,film,fields}=await decodeAudience(bytes,{revisions:true});
  const video=files.get('preview-mobile.mp4');
  const target=path.join(run.dir,slot?'after.mp4':'before.mp4');
  await write(target,video);
  await checkedMovie(run,target,film,false);
  return {film,fields,target,sha256:sha256(video),credits:film.credits?creditText(files.get('credits.txt')):''};
}

async function pairVideos(run,left,right,plan) {
  // A single H.264 stream gives the browser one decoder and one clock.
  // Split into two 960x540 views only when drawing a presented frame.
  const file=path.join(run.dir,'pair.mp4');
  const inputs=[left,right].flatMap(s=>['-protocol_whitelist','file','-f','mov','-threads','2','-i',s.target]);
  const scale='setpts=N/(24*TB),scale=960:540:flags=lanczos,setsar=1';
  const filter='[0:v:0]'+scale+'[a];[1:v:0]'+scale+'[b];[a][b]hstack=shortest=1[out]';
  await run.exec('ffmpeg',['-nostdin','-v','error','-n','-xerror',...inputs,'-filter_complex_threads','2',
    '-filter_complex',filter,'-map','[out]','-map_metadata','-1','-map_chapters','-1','-an','-sn','-dn',
    '-c:v','libx264','-pix_fmt','yuv420p','-threads','4','-preset','veryfast','-crf','19','-maxrate','1850k','-bufsize','3700k',
    '-g','48','-r','24','-movflags','+faststart',file],{timeout:1200000});
  for (const s of [left,right]) {
    if (sha256(await readFile(s.target))!==s.sha256) throw Error('对照合成期间输入的影片有变动');
  }
  const meta=await probeVideo(run.exec,file);
  if (meta.width!==1920 || meta.height!==540 || meta.audio || meta.fps!==24 ||
      meta.frames!==plan.durationMs*24/1000 || meta.durationMs!==plan.durationMs)
    throw Error('双画面未能逐帧对齐，请检查源视频');
  if (meta.bytes>64*MiB) throw Error('合成的双画面超过 64 MiB，请按章节分卷');
  return {file,meta};
}

export async function revisionWorkflow(files,{title,output}={}) {
  if (!Array.isArray(files) || files.length!==2 || files.some(f=>typeof f!=='string'||!/\.zip$/i.test(f)))
    throw Error('请依次指定原稿和改稿的两份 audience.zip 观众包');
  if (title!==undefined && (typeof title!=='string'||!title.trim()||Array.from(title).length>60||
      /[\u0000-\u001f]|file:\/\/|\/Users\/|\/home\/|[A-Z]:[\\/]/iu.test(title)))
    throw Error('对照标题限 1 至 60 个字符，不能包含本机路径');
  const paths=files.map(f=>path.resolve(f));
  return inRun('revisions',paths.map(file=>({file})),async run=>{
    const left=await prepare(run,paths[0],0);
    const right=await prepare(run,paths[1],1);
    const plan=revisionPlan(left,right,title?.trim());
    const report=path.join(run.dir,'revisions.json');
    await writeJSON(report,plan);
    const {file,meta}=await pairVideos(run,left,right,plan);
    const credits=[left.credits,right.credits],warnings=[];
    if (credits.some(s=>!s)) warnings.push('有观众包未附署名，转发前请核实配图与文字授权');
    if (left.sha256===right.sha256) warnings.push('两版横屏影片内容完全相同，请确认选择的观众包');
    if (plan.pages.some(p=>p.structureChanged)) warnings.push('表头或行列有变动，对应页面需要逐行复核');
    const review=path.join(run.dir,'revisions.html');
    const html=await revisionHTML(plan,await readFile(file),credits);
    await write(review,html);
    const result={review,report,video:file,sha256:sha256(html),frames:meta.frames,
      durationMs:meta.durationMs,pages:plan.pages.length,counts:plan.counts,warnings};
    await writeJSON(path.join(run.dir,'result.json'),result);
    return result;
  },{output});
}
