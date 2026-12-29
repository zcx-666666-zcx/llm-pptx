import {isDeepStrictEqual} from 'node:util';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {NS,descendants,elements,loadPackage,readXml} from '../package.js';
import {chartChoices,chartSeries,comparisonMatches,mismatchedRows} from './comparison.js';
import {sha256} from './document.js';
import {two} from './run.js';

const compact=value=>value.normalize('NFC').trim().replace(/\s+/gu,' ');
const same=isDeepStrictEqual;
const quantity=t=>[...t.normalize('NFKC').matchAll(/\d{1,2}\s*:\s*\d\d|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/gu)].map(([v])=>
  v.includes(':')?'t'+v.split(':').map(Number).join(':'):'n'+Number(v.replaceAll(',','')));

export function chartText(kind,series,rows,objects) {
  const text=objects.filter(o=>['sp','text'].includes(o.type) && !o.hidden && o.reason!=='隐藏对象' && o.text?.trim())
    .map(o=>o.text);
  const keys=kind==='paired'?series.heading:kind==='agenda'?[rows[1][1],rows.at(-1)[2]]:
    kind==='share'?['100%',...(series.metric.length<=10?[series.metric]:[])]:
    [series.metric,...(kind==='trend'?series.labels:[])];
  for(const label of keys){
    const index=text.findIndex(t=>compact(t)===compact(label));
    if(index<0)throw Error('图例、时间端点或标签与当前表格不符，请先在 PPTX 中核对「'+label+'」');
    text.splice(index,1);
  }
  const mismatch=mismatchedRows(rows,text);
  if(mismatch.length)throw Error('可见文字与「'+mismatch.join('、')+'」的数据不符，请先核对引用行');
  return text;
}

// The chart's scale belongs to the native table. Do not interpret an edit
// to headers, row names, units, geometry or chart semantics as new numbers.
export function chartUpdate(record,rows,bounds,size,objects) {
  const kind=record.scene.slice(5),before=record.series;
  const after=chartSeries(rows,kind);
  if(!after || !before?.labels)
    throw Error('数值、时间或单位不再符合原图表，请检查表头和数据');
  if(!comparisonMatches({...record,series:after},rows,bounds,size))
    throw Error('表格位置或尺寸变化，请先还原表格布局');
  if(!same(before.labels,after.labels) || before.labelHeader!==after.labelHeader)
    throw Error('行名、行序或分组已经改变，只能刷新原行数值');
  if(!chartChoices(rows).includes(kind))throw Error('原图表不再适用，请核对间隔、总和或单调性');
  if(before.column!==after.column || before.metric!==after.metric || before.percent!==after.percent ||
      before.kind!==after.kind || (after.kind && !same(before.raw?.[0],rows[0])) ||
      (!after.kind && rows[0].length!==2))
    throw Error('表头、单位或数据列改变，请从原文重新生成图表');
  const changes=[];
  for(const [i,r] of rows.slice(1).entries()){
    for(let j=1;j<r.length;j++){
      const from=before.raw?.[i+1]?.[j]??(String(before.values[i])+(before.percent?'%':''));
      if(after.kind ? from===r[j] : before.values[i]===after.values[i])continue;
      changes.push({row:i+2,column:j+1,label:r[0],header:rows[0][j],from,to:r[j]});
    }
  }
  if(!changes.length)throw Error('表格没有数值变化');
  const text=chartText(kind,after,rows,objects);
  const prior=new Set(changes.filter(c=>quantity(c.from)[0]!==quantity(c.to)[0]).map(c=>quantity(c.from)[0]));
  if(text.some(t=>quantity(t).some(v=>prior.has(v))))
    throw Error('可见文字中仍有已修改的旧数值，请先核对标题和说明');
  return {series:after,changes};
}

// A cropped image, a table with unequal rows or merged cells must not
// acquire a new overlay just because its outer bounds are unchanged.
export function alignedRows(table,bounds) {
  if(!table||!(bounds?.h>0))return false;
  const rows=descendants(table,NS.a,'tr');
  const height=bounds.h/rows.length;
  return rows.length>=4 && rows.every(row=>
    Math.abs(Number(row.getAttribute('h'))-height)<Math.max(2,height*.01) &&
    descendants(row,NS.a,'tc').every(cell=>
      !['hMerge','vMerge'].some(attr=>['1','true'].includes(cell.getAttribute(attr))) &&
      !['rowSpan','gridSpan'].some(attr=>Number(cell.getAttribute(attr))>1)));
}

// Replace only the independently owned JPEG parts. Never touch slides,
// relationships, animation XML, masters, notes, fonts or shared media.
export async function replacePosters(bytes,changes,dir,scenes) {
  const zip=await loadPackage(bytes),parts=new Map();
  for(const {part,file,record} of changes) {
    if(!/^ppt\/media\/[^/\\]+\.jpe?g$/iu.test(part) || !zip.file(part) || parts.has(part) ||
        sha256(await zip.file(part).async('nodebuffer'))!==record.sha256)
      throw Error('图表底图不属于该页，或已被多个页面共用');
    parts.set(part,{file,record,count:0});
  }
  for (const rel of zip.file(/\.rels$/iu)){
    const owner=rel.name.replace(/(^|\/)_rels\//u,'$1').replace(/\.rels$/iu,'');
    const doc=await readXml(zip,rel.name);
    for(const r of descendants(doc,NS.rel,'Relationship')){
      if(r.getAttribute('TargetMode')==='External')continue;
      const target=r.getAttribute('Target')||'';
      const name=target.startsWith('/')?target.slice(1):path.posix.join(path.posix.dirname(owner),target);
      const entry=parts.get(name);
      if(!entry)continue;
      const id=r.getAttribute('Id');
      if(owner!==entry.file || !id || ++entry.count!==1)
        throw Error('其他对象或页面也在使用这张底图，已停止刷新');
      const slide=await readXml(zip,owner);
      const uses=descendants(slide,NS.a,'blip').filter(b=>b.getAttributeNS(NS.r,'embed')===id);
      if(uses.length!==1 || elements(uses[0]).some(n=>n.localName!=='extLst'))
        throw Error('底图存在重复引用或附加效果，请恢复原始布局');
    }
  }
  for(const [part,{record,count}]of parts){
    if(count!==1)throw Error('无法唯一确认图表底图的引用');
    const replacement=await readFile(path.join(dir,two(record.page)+'.jpg'));
    if(sha256(replacement)!==scenes[record.page-1]?.sha256)throw Error('刷新后的图表摘要异常');
    // Keep ZIP metadata stable so another identical refresh can reuse a
    // reviewed talk.json without weakening the saved-file fingerprint.
    const original=zip.file(part);
    zip.file(part,replacement,{date:original.date,comment:original.comment,createFolders:false,
      unixPermissions:original.unixPermissions,dosPermissions:original.dosPermissions});
  }
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:5}});
}
