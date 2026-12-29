import { createHash } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { isolatedCues } from './preview.js';
import { readClip } from './video.js';
import { readJSON, two } from './run.js';
import { sorterFaces } from './sorter.js';
import { createViewport } from './viewport.js';
import { createGlobe, orbitProjector } from './globe.js';
import { sha256 } from './document.js';
import { arrivalTime } from './direction.js';
import { createDrive, drivePose } from './drive.js';
import { createHandwheel } from './handwheel.js';
import { exploration, difference, signalEstimate, mountExperiment } from './explore.js';

const img = (canvas, type = 'png') =>
  'data:image/' + type + ';base64,' + canvas.toBuffer('image/' + type, 90).toString('base64');

// Embed each image exactly once. Text comes from the saved, rendered slide,
// preserving local fonts and manual paragraph edits on a different computer.
export async function foregroundLayers(buffer, cues) {
  const matte = await loadImage(buffer);
  const { width, height } = matte;
  const base = createCanvas(width, height), context = base.getContext('2d');
  context.drawImage(matte, 0, 0);
  const layers = [];
  const active = isolatedCues(cues,{width, data:base.data()});
  for (const { x, y, w, h, at, duration, effect } of active) {
    if (![x, y, w, h].every(Number.isInteger) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
        x + w > width || y + h > height || !Number.isFinite(at) || !Number.isFinite(duration)) {
      throw Error('放映图层尺寸或时间异常');
    }
    const c = createCanvas(w, h);
    c.getContext('2d').drawImage(matte, x, y, w, h, 0, 0, w, h);
    context.clearRect(x, y, w, h);
    layers.push({ x: x / width, y: y / height, w: w / width, h: h / height, at, duration, effect, src: img(c) });
  }
  const data = base.data();
  for (let i = 3; i < data.length; i += 4) if (data[i]) return { base: img(base), layers };
  return { layers };
}

export const inlineData = object => JSON.stringify(object).replaceAll('<', '\\u003c');

// Export seek positions, not scripts from the presentation. The linear
// time of a trend point is the inverse of the curve's smoothstep.
export function topicCues(record,table,box,size) {
  const {scene,phase,duration}=record;
  if(!Number.isFinite(phase) || !(duration>=5 && duration<=12))return;
  const ms=f=>Math.round(((f-phase)%1+1)%1*duration*1000);
  const steps=(poses,labels)=>({kind:'steps',times:poses.map(ms),labels,phase});
  if (record.drive && scene==='word-'+record.drive.kind) {
    if(scene==='word-gears'){
      const {turns}=drivePose(record.drive,0);
      const label=record.drive.illustrative?'以图中的示意齿轮为例，比较两轮的转向':
        record.drive.a*2===record.drive.b?'小轮转一圈，大轮反向转半圈':'比较两只轮子的转角';
      return steps([0,.5/turns,turns===1?.94:1/turns],['两只轮子的标记都在正上方','左轮转过半圈，右轮往反方向转',label]);
    }
    if(scene==='word-belt'){
      const start=record.drive.wide?1/3:.25;
      return steps([0,start,.5,.5+start],['接头离开左轮','接头到达右轮','绕过右轮，沿下方返回','接头回到左轮']);
    }
    if(scene==='word-rack')return steps([0,.25,.5,.75],['齿条在右端','齿轮顺时针转，齿条向左','齿条到达左端，准备换向','齿轮反转，齿条向右']);
    if(scene==='word-crank')return steps([0,.25,.5,.75],['右端换向，滑块瞬时速度为零','偏心销在下方，滑块向左','左端换向，滑块瞬时速度为零','偏心销在上方，滑块向右']);
  }
  if(scene==='word-water' && record.page>1)return steps([.15,.36,.62,.89],
    ['水从海面蒸发','水汽上升并凝结','雨水落向山坡','沿径流回到海里']);
  if(scene==='word-propagation')return steps([.13,.23,.40],
    ['信号从地面上行','抵达卫星','下行到达另一端']);
  if(scene==='word-laser')return steps([.04,.246,.496,.82],['地面上行','星间接力','转向下一颗卫星','传回地面']);
  if(scene==='word-phased')return steps([.177,.427,.677],['波束指向右侧','波束经过中线','波束转向左侧，面板保持不动']);
  if(scene==='word-handoff')return steps([.18,.50,.82],['先看右侧卫星的金色波束','连接正从一颗卫星切换到另一颗','左侧卫星接手，地面终端没有移动']);
  if(scene==='word-obstruction')return steps([.34,.548,.77],['终端和卫星之间没有遮挡','信号经过桅杆上方','桅杆挡住信号，链路变红']);
  if(scene==='word-network')return steps([.076,.175,.37],['数据进入地面网络','从主节点向外传递','沿分支抵达不同节点']);
  if(scene==='word-delivery')return steps([.11,.19,.35,.425],['信号离开发送端','卫星接收信号','信号回到地面','抵达接收端']);
  if(scene==='word-altitude')return steps([.055,.25,.455],['标尺从地表开始','沿当地竖直方向量高度','量到卫星所在的轨道']);
  if(scene==='word-circuit')return {kind:'switch',times:[ms(.015),ms(.565)],phase};
  if(scene==='word-brew')return {kind:'steps',times:[ms(.085),ms(.247),ms(.504)],phase,
    labels:['热水开始浸润咖啡粉','水穿过粉层，经过滤纸','咖啡液滴入分享壶']};
  if(scene==='word-route' && Number.isInteger(record.flowCount) && record.flowCount>=3 && record.flowCount<=5){
    const n=record.flowCount;
    return {kind:'steps',times:Array.from({length:n},(_,i)=>ms(arrivalTime(i,n)+.018)),phase,
      labels:Array.from({length:n},(_,i)=>'第 '+(i+1)+' 站，共 '+n+' 站')};
  }
  if(!table || !box || !size || table.rows.length<2)return;
  const n=table.rows.length-1;
  if(scene==='word-trend' && n<2)return;
  const times=Array.from({length:n},(_,j)=>{
    if(scene!=='word-trend')return ms((j+.64)/n);
    const progress=j/(n-1);
    const u=.5-Math.sin(Math.asin(1-2*progress)/3);
    return ms(.04+.86*u);
  });
  return {kind:'table',times,phase,rect:[box.x/size.width,box.y/size.height,box.w/size.width,box.h/size.height]};
}

function visible(o,size) {
  const b=o.bounds;
  return o.text?.trim() && b && !o.hidden && o.reason!=='隐藏对象' && o.type!=='pic' &&
    (!size || (b.x>=0 && b.y>=0 && b.w>0 && b.h>0 && b.x+b.w<=size.width && b.y+b.h<=size.height));
}

export function pageLabel(page,size,scene) {
  const text = page.objects.filter(o=>visible(o,size)).sort((a, b) => a.bounds.y - b.bounds.y);
  if (!text.length) return '第 ' + page.number + ' 页';
  if(scene?.drive){
    const title=text.find(t=>t.bounds.h>size.height*.12 && t.bounds.y<size.height*.48 && t.text.length<=10);
    if(title)return title.text.trim();
  }
  const firstSpoken = (page.steps || []).flatMap(step => step.targets)
    .map(id => text.find(o => o.id === id)).find(Boolean);
  const heading = page.number === 1 && text[1] && text[1].bounds.h > 3 * text[0].bounds.h
    ? text[1] : text.find(o => o.role === 'title') || firstSpoken || text[0];
  return Array.from(heading.text.trim()).slice(0, 42).join('');
}

// Only visible object text enters the accessible view. Never publish the
// speaker notes, source files, image paths or the user's document metadata.
export function readableSlide(page,label,size,table) {
  const objects=page.objects.filter(o=>visible(o,size) && ['sp','text','graphicFrame'].includes(o.type));
  const tables=objects.filter(o=>o.type==='graphicFrame').map(o=>o.text.trim());
  const lines=new Set();
  for(const obj of objects) {
    if (table && obj.id===table.id && obj.type==='graphicFrame') continue;
    const text=obj.text.trim().replace(/\s+/gu,' ').replace(/([\p{Script=Han}，。？！]) (?=\p{Script=Han})/gu,'$1');
    if(text===label || (obj.type!=='graphicFrame' && tables.some(t=>t.includes(text)))) continue;
    lines.add(text);
  }
  return Array.from(lines).join('\n\n').slice(0,2400);
}

export async function playerTemplate(with3d,withGlobe=false,withDrive=false,withExperiment=false,{chapterLinks=false}={}) {
  let base=await readFile(new URL('./player.html',import.meta.url),'utf8');
  if(chapterLinks){
    const entry=/^go\(0\);$/m;
    if(!entry.test(base))throw Error('播放器模板缺少起始页');
    // The fragment selects the ordinal among visible pages, even when the
    // original deck had hidden slides. Nothing else is read from the URL.
    base=base.replace(entry,()=>String.raw`const first = Number(/^#slide=([1-9]\d?)$/.exec(location.hash)?.[1]);
go(first<=slides.length ? first-1 : 0);`);
  }
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  if(license.includes('-->')) throw Error('许可文本不能直接放入 HTML 注释');
  const viewCode=[...(with3d?[sorterFaces,createViewport]:[]),...(withGlobe?[orbitProjector,createGlobe]:[]),
    ...(withDrive?[drivePose,createDrive,createHandwheel]:[]),
    ...(withExperiment?[difference,signalEstimate,mountExperiment]:[])]
    .map(fn=>fn.toString()).join('\n');
  const template=base.replace('<html lang="zh-CN">',()=>'<html lang="zh-CN">\n<!--\n'+license+'\n-->')
    .replace('/*@viewport*/',()=>viewCode);
  const content = template.match(/<script id="controls">([\s\S]+?)<\/script>/)?.[1];
  if (!content) throw Error('离线放映模板缺少控制脚本');
  const hash = createHash('sha256').update(content.replaceAll('\r\n', '\n')).digest('base64');
  const parts = template.replace('__HASH__', hash).split('__FRAMES__');
  if (parts.length!==2 || !parts.every(Boolean)) throw Error('离线放映模板不完整');
  return parts;
}

// Only the two known NASA textures may enter the optional globe. A generic
// scene library never instructs the exporter to read an arbitrary image.
export async function playerEarth(sceneDir,compact) {
  const recipe=await readJSON(path.join(sceneDir,'recipe.json')).catch(e=>{
    if(e.code!=='ENOENT')throw e;
  });
  if(!recipe?.art?.day||!recipe.art.night)return;
  const catalog=await readJSON(new URL('../../examples/starlink-film/assets.json',import.meta.url));
  const maps=[],sources=[];
  for(const k of ['day','night']) {
    const {sha256:expected,title,author,source}=catalog[k];
    if(recipe.art[k]!==expected+'.bin' || !/^[a-f0-9]{64}$/.test(expected))return;
    const bytes=await readFile(path.join(sceneDir,'art',expected+'.bin'));
    if(sha256(bytes)!==expected)throw Error('球面地图与登记的素材不一致');
    const pic=await loadImage(bytes),width=compact?1024:2048;
    const out=createCanvas(width,width/2),ctx=out.getContext('2d');
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(pic,0,0,pic.width,pic.width/2,0,0,width,width/2);
    maps.push(img(out,'jpeg'));
    sources.push({title,author,source});
  }
  return {maps,sources};
}

export async function writePlayer(dir, sceneDir, { matches, plan }, preview, staticQA, {compact,timeline}={}) {
  const { segments } = preview;
  const globeScenes=['word-orbit','word-altitude'];
  const relevant=segments.map(s=>matches[s.page-1]);
  const withGlobe=relevant.some(m=>globeScenes.includes(m.record?.scene));
  const [start,end]=await playerTemplate(relevant.some(m=>m.record?.scene==='word-conveyor'),withGlobe,
    relevant.some(m=>m.record?.drive),relevant.some(m=>m.table||m.record?.scene==='word-propagation'));
  let earth=withGlobe?await playerEarth(sceneDir,Boolean(compact)):undefined;
  const file = path.join(dir, compact?'player-mobile.html':'player.html');
  const handle = await open(file, 'wx', 0o600);
  try {
    await handle.writeFile(start + '[');
    for (const [i, s] of segments.entries()) {
      const m = matches[s.page - 1], page = plan.slides[s.page - 1];
      if (m.page !== s.page || !m.target || m.preserved || page.hidden) throw Error('放映段落与幻灯片不一致');
      const matte = await readFile(path.join(path.dirname(preview.file), 'segments', two(s.page) + '.png'));
      const label = pageLabel(page,plan.size,m.record);
      const still = await loadImage(await readFile(staticQA.files[s.page - 1]));
      const thumb = createCanvas(640, 360);
      const ctx = thumb.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(still, 0, 0, 640, 360);
      const video = compact?await compact(m.record):await readClip(sceneDir, m.record);
      const {scene,phase,duration,page:originalPage}=m.record;
      let model;
      if(Number.isFinite(phase) && duration>=5 && duration<=12){
        if(m.record.drive && scene==='word-'+m.record.drive.kind){
          const {kind,a,b,wide}=m.record.drive;
          model={kind:'drive',drive:{kind,a,b,wide},phase,duration};
        }
        if(scene==='word-conveyor') model={kind:'conveyor',phase,duration,close:originalPage>1};
        if(globeScenes.includes(scene)){
          model={kind:'earth',phase,duration,altitude:scene==='word-altitude',earth};
          earth=undefined;
        }
      }
      const tableObj=m.table && page.objects.find(o=>o.id===m.table.id && o.type==='graphicFrame' && visible(o,plan.size));
      const table=tableObj?m.table:undefined;
      const cues=topicCues(m.record,table,tableObj?.bounds,plan.size);
      const text=readableSlide(page,label,plan.size,table);
      model??=exploration(scene,text,table);
      const captions=timeline?.pages[i]?.cues;
      const entry = { label, model, scene, cues, captions, text, rows:table?.rows, page: s.page, fps:s.fps, thumb: img(thumb, 'jpeg'), ...await foregroundLayers(matte, s.cues),
        video: 'data:video/mp4;base64,' + video.toString('base64') };
      await handle.writeFile((i ? ',' : '') + inlineData(entry));
    }
    await handle.writeFile(']' + end);
  } finally {
    await handle.close();
  }
  return file;
}
