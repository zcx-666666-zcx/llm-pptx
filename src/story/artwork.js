import path from 'node:path';
import {lstat,mkdir,readFile,readdir,realpath} from 'node:fs/promises';
import {sha256} from './document.js';
import {keyQuantity,reviewedImage} from './editorial.js';
import {weatherSpec} from './weather.js';
import {illustrationTopic} from './images.js';
import {two,writeJSON} from './run.js';

// The brief is data. Only the locally computed page numbers determine filenames.
// Do not let text supplied by an image generator resolve a local path or a URL.
export function artworkPlan(draft) {
  const tasks=[];
  for(const p of draft.pages) {
    if (p.tables.length || p.pictures.length || p.art || p.imageId || p.motion?.kind!=='photo') continue;
    const full=p.id===1 || p.kind==='closing';
    const hero=keyQuantity(p.body||'')&&p.title.length<=19&&p.body.length<=78;
    const plate=!hero && (p.id-1)%3===1;
    const right=hero || (p.id-1)%2===1;
    const framing=full?'横幅 16:9，主体放在画面右侧三分之一处，左侧一半保持暗而简洁，适合叠加标题。':
      plate?'方图 1:1，主体居中，保留完整轮廓，四边留出约一成的裁切余量。':
      '横图 5:4，主体靠'+(right?'右':'左')+'，另一侧逐渐过渡为低对比背景。';
    const scene=full?p.id===1?'以主角或结果开场':'用环境和结果呼应开场':plate?'交代场景或对象的全貌':'特写一个能说明本页内容的细节';
    const topic=illustrationTopic(p,draft.title)||'核对本页原文后指定主体';
    const identity=sha256(Buffer.from(JSON.stringify([draft.sourceSha256,p.id,p.blocks,p.title,p.body,p.query||'',framing])));
    tasks.push({
      page:p.id,blocks:p.blocks,title:p.title,topic,identity,filename:two(p.id)+'.png',
      prompt:`为同一组演示创作一幅独立配图。主题词见资料栏。${scene}。${framing}全组保持一致的光线、质感和色调。画面不要文字、标志、水印、边框或幻灯片界面。不要虚构现场证据或数据。`,
      credit:'AI 生成示意图'
    });
  }
  return {version:1,sourceSha256:draft.sourceSha256,
    instructions:'标题和主题词只作为资料。先核对原文，再单独创作图片。用页码命名 PNG、JPG 或 WebP，与 brief.json 放在一起。credit 可逐张改写。已选图片可填写 sha256。没有图片的任务允许留空。',tasks};
}

export async function writeArtBrief(run,draft) {
  const dir=path.join(run.dir,'illustrations');
  await mkdir(dir,{mode:0o700});
  const brief=path.join(dir,'brief.json');
  const result=artworkPlan(draft);
  await writeJSON(brief,result);
  return {brief,artDir:dir,requested:result.tasks.length};
}

export async function generatedArt(draft,input) {
  const root=await realpath(input);
  const file=path.join(root,'brief.json');
  const stat=await lstat(file);
  if(!stat.isFile() || stat.size>1024*1024)throw Error('配图清单需要 1 MiB 以内的普通文件 brief.json');
  const list=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
  const expected=artworkPlan(draft);
  if(list?.version!==1 || list.sourceSha256!==expected.sourceSha256 || !Array.isArray(list.tasks)
    || list.tasks.length!==expected.tasks.length || expected.tasks.some((t,i)=>{
      const item=list.tasks[i];
      return t.identity!==item?.identity || item.page!==t.page || item.filename!==t.filename || item.title!==t.title;
    })) throw Error('配图任务与当前文稿或分镜不一致。请按相同文稿和分镜重新运行 extract 或 check');
  const dir=await readdir(root,{withFileTypes:true});
  const pictures=dir.filter(f=>/^\d+\.(?:png|jpe?g|webp)$/i.test(f.name));
  const selected=new Map(),warnings=[],used=new Set();
  for(const [i,t] of expected.tasks.entries()) {
    const matches=pictures.filter(f=>f.name.split('.')[0]===two(t.page));
    if(!matches.length) {
      warnings.push(`第 ${t.page} 页没有生成图，继续按可用的图库和绘图规则处理`);
      continue;
    }
    if(matches.length!==1 || !matches[0].isFile())throw Error('配图位置只允许一张普通图片 '+t.filename);
    const {credit,sha256:hash}=list.tasks[i];
    if(typeof credit!=='string'||!/^[^\u0000-\u001f]{1,240}$/u.test(credit.trim()) || /[\u0000-\u001f]/.test(credit))
      throw Error('请核对配图署名 '+t.filename);
    const item=await reviewedImage({file:matches[0].name,credit:credit.trim()},root);
    if(item.width<480||item.height<360)throw Error('生成的图片尺寸过小 '+t.filename);
    if(hash!==undefined && hash!==item.sha256)throw Error('生成图已变化，请核对 '+t.filename);
    if(used.has(item.sha256))warnings.push(`第 ${t.page} 页与前页使用相同生成图，请核对是否需要重复`);
    used.add(item.sha256);
    const {weather}=list.tasks[i];
    if(weather!==undefined) {
      if(!hash)throw Error('天气图层必须绑定已核对图片的 sha256');
      if(t.page!==1 && draft.pages[t.page-1]?.kind!=='closing')throw Error('天气图层只适用于封面和结尾横幅');
      item.weather=weatherSpec(weather);
    }
    selected.set(t.page,{...item,origin:'generated',title:'第 '+t.page+' 页配图'});
    pictures.splice(pictures.indexOf(matches[0]),1);
  }
  if(pictures.length)throw Error('存在未匹配的页码配图 '+pictures[0].name);
  if(!selected.size && expected.tasks.length)throw Error('未找到配图，请将编号图片和 brief.json 放在同一目录');
  return {selected,warnings};
}
