import path from 'node:path';
import {NS,descendants,elements,loadPackage,parseXml,readXml,serialize} from '../package.js';
import {readJSON,two} from './run.js';
import {slideFiles} from './motion.js';

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const first=(node,ns,name)=>descendants(node,ns,name)[0];
const emu=n=>Math.round(n*9525);

function cellXml(cell,table,colors) {
  const color=value=>{
    const hex=Object.hasOwn(colors,value)?colors[value]:value;
    if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('表格色值无效');
    return '<a:solidFill><a:srgbClr val="'+hex.slice(1)+'"/></a:solidFill>';
  };
  const [px=10,py=6]=table.padding||[];
  const font=escape(table.font);
  const lines=['L','R','T','B'].map(side=>`<a:ln${side} w="0"><a:noFill/></a:ln${side}>`).join('');
  return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>
    <a:pPr algn="${cell.align==='right'?'r':'l'}"><a:spcAft><a:spcPts val="0"/></a:spcAft></a:pPr>
    <a:r><a:rPr lang="zh-CN" sz="${Math.round(table.sizePt*100)}" b="${cell.bold?1:0}">${color(cell.color)}<a:latin typeface="${font}"/><a:ea typeface="${font}"/></a:rPr><a:t>${escape(cell.text)}</a:t></a:r>
    </a:p></a:txBody><a:tcPr marL="${emu(px)}" marR="${emu(px)}" marT="${emu(py)}" marB="${emu(py)}" anchor="ctr">${lines}${color(cell.fill)}</a:tcPr></a:tc>`;
}

function lengths(weights,total){
  const sum=weights.reduce((a,b)=>a+b,0);
  let prev=0,cumulative=0;
  return weights.map(n=>{
    cumulative+=n;
    const end=Math.round(cumulative*total/sum), value=end-prev;
    prev=end;
    return value;
  });
}

// Only for a freshly created deck with a verified table spec. This function
// is never called on a user-edited file, even when that file lost a table.
export function tableNode(table,id,colors){
  const {x,y,w,h,rows,rowHeights}=table;
  const cols=Array(rows[0].length).fill(1);
  const widths=lengths(cols,emu(w)),heights=lengths(rowHeights,emu(h));
  const grid=widths.map(v=>`<a:gridCol w="${v}"/>`).join('');
  const cells=rows.map((row,i)=>`<a:tr h="${heights[i]}">${row.map(cell=>cellXml(cell,table,colors)).join('')}</a:tr>`).join('');
  return parseXml(`<p:graphicFrame xmlns:p="${NS.p}" xmlns:a="${NS.a}">
    <p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
    <p:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></p:xfrm>
    <a:graphic><a:graphicData uri="${NS.a}/table"><a:tbl><a:tblPr firstRow="1" bandRow="0"/>
    <a:tblGrid>${grid}</a:tblGrid>${cells}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`).documentElement;
}

export function tableText(tbl) {
  return descendants(tbl,NS.a,'tr').map(row=>descendants(row,NS.a,'tc').map(c=>
    descendants(c,NS.a,'t').map(t=>t.textContent).join('')));
}

export async function ensureTables(buffer,specDir,pageCount) {
  const specs=await Promise.all(Array.from({length:pageCount},(_,i)=>readJSON(path.join(specDir,two(i+1)+'.json'))));
  const expected=specs.map(s=>s.elements.filter(el=>el.type==='table'));
  if(!expected.some(t=>t.length))return {checked:0,restored:[]};
  const {colors}=await readJSON(path.join(specDir,'..','style.json'));
  const zip=await loadPackage(buffer),files=await slideFiles(zip),restored=[];
  if(files.length!==specs.length)throw Error('原生表格核验时页数不一致');
  let checked=0;
  for(const [i,tables] of expected.entries()){
    if(!tables.length)continue;
    const file=files[i],doc=await readXml(zip,file);
    const tree=first(doc,NS.p,'spTree');
    const shapes=elements(tree).filter(s=>['pic','sp','graphicFrame','grpSp','cxnSp'].includes(s.localName));
    const current=descendants(tree,NS.a,'tbl');
    const spec=specs[i].elements;
    if(!current.length && tables.length===1 && shapes.length===spec.length-1) {
      const other=spec.filter(s=>s.type!=='table');
      if(shapes.some((s,k)=>s.localName!==({image:'pic',text:'sp'}[other[k].type])))
        throw Error(`第 ${i+1} 页返回了未知对象，无法安全补入缺失的表格`);
      const nextId=1+Math.max(...descendants(tree,NS.p,'cNvPr').map(n=>Number(n.getAttribute('id'))));
      if(!Number.isSafeInteger(nextId)||nextId<2) throw Error('原生对象编号无效');
      const node=doc.importNode(tableNode(tables[0],nextId,colors),true);
      tree.insertBefore(node,shapes[spec.indexOf(tables[0])]||null);
      zip.file(file,serialize(doc));
      restored.push(i+1);
    }
    const saved=descendants(first(await readXml(zip,file),NS.p,'spTree'),NS.a,'tbl');
    if(saved.length!==tables.length || saved.some((t,j)=>
      JSON.stringify(tableText(t))!==JSON.stringify(tables[j].rows.map(r=>r.map(c=>c.text))))){
      throw Error(`第 ${i+1} 页原生表格缺失或内容与已检查的页面规格不符`);
    }
    checked+=saved.length;
  }
  return {checked,restored,...(restored.length?{buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})}:{})};
}
