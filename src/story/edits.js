import path from 'node:path';
import {lstat,readFile,writeFile} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {sha256} from './document.js';
import {inspectScenes} from './motion.js';
import {pageLabel,readableSlide} from './player.js';
import {checkRecipe} from './posters.js';
import {chartUpdate} from './rechart.js';
import {inRun,two} from './run.js';

// Preserve word boundaries and unit notation such as m² vs m2.
const compact=s=>s.normalize('NFC').trim().replace(/\s+/gu,' ');
const identity=v=>sha256(JSON.stringify(v));

// This report is for the author. Inspect only object geometry and text
// in the saved deck, never presenter notes, linked assets or external URLs.
function body(slide,label,size) {
  return readableSlide({...slide,objects:slide.objects.filter(o=>['sp','text'].includes(o.type))},label,size);
}

function compareTo({plan,matches}) {
  const byPicture=new Map();
  for(const m of matches) {
    if(!m.target || m.preserved)continue;
    const digest=m.record.sha256;
    // Two copies of the same background can carry different text.
    // Never guess which copy is the baseline.
    if(byPicture.has(digest)){byPicture.set(digest,null);continue;}
    const slide=plan.slides[m.page-1], title=pageLabel(slide,plan.size,m.record);
    byPicture.set(digest,{page:m.page,title,body:body(slide,title,plan.size)});
  }
  return byPicture;
}

export function editPlan(plan,matches,recipe,baseline) {
  const counts={matched:0,refresh:0,review:0,hidden:0,animated:0,cells:0,titles:0,texts:0,uncompared:0};
  const pages=matches.map(m=>{
    const {page,changedTable:table}=m;
    if(m.preserved)return {page,state:m.preserved==='隐藏页'?'hidden':'animated'};
    const record=table?.record??m.record;
    const slide=plan.slides[page-1];
    const label=pageLabel(slide,plan.size,record);
    const line={page,label};
    if(!record || !(table||m.target)){
      return {...line,state:'review',reason:m.reason||'未匹配底图。检查换图、裁切、移动和场景目录。'};
    }
    const original=recipe?.pages?.[record.page-1];
    line.sourcePage=record.page;
    line.scene=record.scene;
    const partner=original?.id===record.page && original.scene===record.scene;
    const old=baseline?.get(record.sha256);
    if(old){
      line.baselinePage=old.page;
      const after=body(slide,label,plan.size);
      if(after!==old.body){
        line.text={before:old.body,after};
        counts.texts++;
      }
    } else if(baseline) {
      line.uncompared=true;
      counts.uncompared++;
    }
    const prior=baseline?old?.title:partner?original.title:undefined;
    if(typeof prior==='string' && prior.trim() &&
        Array.from(prior.trim()).length<=42 && compact(label)!==compact(prior)){
      line.previousTitle=prior.trim();
      counts.titles++;
    }
    if(!table)return {...line,state:'matched'};
    if(!partner || !isDeepStrictEqual(original.series,record.series))
      return {...line,state:'review',reason:'需要匹配的原始图表配方。请核对 scenes 目录。'};
    if(matches.some(other=>other!==m && (other.changedTable?.record.page===record.page ||
        other.changedTable?.part===table.part || other.part===table.part)))
      return {...line,state:'review',reason:'底图被多页引用，需单独核对。'};
    try {
      const {changes}=chartUpdate(record,table.rows,table.box,plan.size,slide.objects);
      counts.cells+=changes.length;
      return {...line,state:'refresh',cells:changes};
    } catch (error) {
      return {...line,state:'review',reason:error.message};
    }
  });
  for(const line of pages)counts[line.state]++;
  const next=counts.review?'review':counts.refresh?'refresh':counts.matched?'animate':'preserve';
  const continuous=!!(counts.matched+counts.refresh) && !(counts.review+counts.animated);
  return {counts,next,continuous,pages};
}

export async function inspectEdits(bytes,index,recipe,baseline) {
  if(index?.version!==1 || !Array.isArray(index.scenes) || !index.scenes.length || index.scenes.length>60)
    throw Error('需要包含 1 至 60 页的有效场景目录');
  if(Object.hasOwn(index,'recipeSha256')&&!recipe)throw Error('缺少与索引绑定的配方文件 recipe.json');
  if(recipe)checkRecipe(index,recipe);
  const {plan,matches}=await inspectScenes(bytes,index,{inspectData:true});
  const before=baseline?compareTo(await inspectScenes(baseline,index)):undefined;
  return {version:1,sha256:sha256(bytes),librarySha256:identity(index),
    ...(baseline?{baselineSha256:sha256(baseline)}:{}),
    ...(recipe?{recipeSha256:identity(recipe)}:{}),...editPlan(plan,matches,recipe,before)};
}

async function load(file,limit) {
  const info=await lstat(file);
  if(!info.isFile() || info.size>limit)throw Error('请检查文件类型与大小 '+path.basename(file));
  const data=await readFile(file);
  if(data.length!==info.size)throw Error('文件在检查过程中发生变化，请保存后重试');
  return data;
}

export async function inspectSaved(file,dir,baseline) {
  if(!dir)throw Error('用 --scenes 指定与保存稿匹配的场景目录');
  if(path.extname(file).toLowerCase()!=='.pptx')throw Error('请指定已保存的 .pptx 文件');
  const bytes=await load(file,30*1024*1024);
  const data=async name=>JSON.parse((await load(path.join(dir,name),8*1024*1024)).toString('utf8'));
  const library=await data('index.json');
  const recipe=await data('recipe.json').catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(baseline && path.extname(baseline).toLowerCase()!=='.pptx')throw Error('请用 --baseline 指定上一次的静态 PPTX');
  return inspectEdits(bytes,library,recipe,baseline && await load(baseline,30*1024*1024));
}

// No executable content, thumbnails, file-system paths or document metadata
// are included in the local review page. Escape all strings from the input.
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const states={matched:'已匹配',refresh:'更新图表',review:'需核对',animated:'已有动画',hidden:'隐藏页'};
const advice={
  animate:['可以继续制作','从保存稿读取标题、正文和图片，再与匹配的场景合成。'],
  refresh:['有图表需要更新','核对下面的变化。确认后用 animate --refresh 更新图表并继续制作，也可以用 refresh 单独生成新静态稿。'],
  review:['请先核对标记的页面','检查下方原因。请保留当前文件，在副本上微调后重新检查。'],
  preserve:['本次没有可编排的页面','保持隐藏页和已有动画的原样。']
};
function entry(row) {
  const {page,state,label,sourcePage,previousTitle,reason,cells}=row;
  const title=label??(state==='hidden'?'隐藏页':'已有动画的页面');
  const prior=row.baselinePage??sourcePage;
  const moved=prior && prior!==page?(row.baselinePage?'上次第 ':'场景第 ')+Number(prior)+' 页':'';
  const text=row.text?'<div class="passage"><div><small>之前</small>'+escape(row.text.before||'（空）')+'</div>'+
    '<div><small>现在</small>'+escape(row.text.after||'（空）')+'</div></div>':'';
  const unmatched=row.uncompared?'<p class="reason">上次稿件没有唯一匹配的可见页，未比较标题和正文。</p>':'';
  const before=previousTitle?'<p class="prior">原题　'+escape(previousTitle)+'</p>':'';
  const why=reason?'<p class="reason">'+escape(reason)+'</p>':'';
  const numbers=cells?.map(c=>'<li><div>'+escape(c.label)+'<small>'+escape(c.header)+'</small></div>'+
    '<div class="change"><s>'+escape(c.from)+'</s><span aria-label="改为">→</span><b>'+escape(c.to)+'</b></div></li>').join('');
  return '<article class="'+state+'" id="page-'+page+'"><div class="number">'+two(page)+'</div>'+
    '<div class="copy"><h3>'+escape(title)+'</h3>'+before+why+unmatched+text+(moved?'<p>'+moved+'</p>':'')+
    (numbers?'<ul>'+numbers+'</ul>':'')+'</div><span class="status">'+states[state]+'</span></article>';
}

export async function writeInspection(dir,report) {
  const html=path.join(dir,'inspection.html'), json=path.join(dir,'inspection.json');
  const {next,counts,pages,continuous}=report;
  const [title,action]=advice[next];
  const notes=[];
  if(counts.hidden)notes.push('隐藏页不进入影片。');
  if(counts.animated)notes.push('保留已有动画，整部连续预览会跳过。');
  if(continuous)notes.push('可见页都有对应场景。');
  const important=pages.filter(p=>p.state==='refresh'||p.state==='review'||p.previousTitle||p.text||p.uncompared||
    (p.baselinePage??p.sourcePage) && (p.baselinePage??p.sourcePage)!==p.page);
  const rest=pages.filter(p=>!important.includes(p));
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  if(license.includes('-->'))throw Error('许可文本异常');
  const parts={
    license:'<!--\n'+license+'\n-->',title,action,notes:notes.join(''),
    total:pages.length,matched:counts.matched,review:counts.review,refresh:counts.refresh,cells:counts.cells,titles:counts.titles,
    key:report.sha256.slice(0,12),
    basis:report.baselineSha256?'标题与正文摘录对照上次静态稿（'+report.baselineSha256.slice(0,10)+'…），有 '+counts.texts+' 页正文不同。':
      '标题对照场景分镜，可能包含此前的修改。指定 --baseline 还可以比较上次的静态稿。',
    list:important.length?'<h2>需要留意的页面</h2>'+important.map(entry).join(''):'',
    rest:rest.length?'<details'+(!important.length?' open':'')+'><summary>'+
      (important.length?'其余页面':'逐页记录')+'　'+rest.length+'</summary>'+rest.map(entry).join('')+'</details>':''
  };
  const template=await readFile(new URL('./edits.html',import.meta.url),'utf8');
  const code=template.replace(/\{\{([a-z]+)\}\}/g,(_,token)=>{
    if(!Object.hasOwn(parts,token))throw Error('检查页模板字段未知');
    return String(parts[token]);
  });
  await writeFile(json,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
  await writeFile(html,code,{flag:'wx',mode:0o600});
  return {html,json};
}

export async function inspectWorkflow(file,options={}) {
  const input=path.resolve(file);
  return inRun('inspect',{input,scenes:options.scenes,baseline:options.baseline},async run=>{
    const report=await inspectSaved(input,options.scenes,options.baseline);
    return {...report,...await writeInspection(run.dir,report)};
  },{output:options.output});
}
