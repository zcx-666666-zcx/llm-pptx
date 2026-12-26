import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {NS,descendants,loadPackage,readXml} from '../src/package.js';
import {ensureTables,tableText} from '../src/story/tables.js';
import {style} from '../src/story/layout.js';

async function fixture(t) {
  const dir=await mkdtemp(path.join(tmpdir(),'table check ')),pages=path.join(dir,'pages');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(pages);
  const rows=[['名称','数量'],['A & B','200'],['<变动>','30'],['C','10']];
  const data={x:84,y:190,w:512,h:312,font:'Microsoft YaHei',sizePt:16,rowHeights:[1,1,1,1],
    type:'table',rows:rows.map((row,i)=>row.map(text=>({text,fill:i?'white':'ink',color:i?'ink':'white'})))};
  const file=path.join(pages,'01.json');
  const spec={elements:[{type:'text'},data]};
  await writeFile(file,JSON.stringify(spec));
  await writeFile(path.join(dir,'style.json'),JSON.stringify(style));
  const zip=new JSZip();
  zip.file('ppt/presentation.xml',`<p:presentation xmlns:p="${NS.p}" xmlns:r="${NS.r}"><p:sldIdLst><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>`);
  zip.file('ppt/_rels/presentation.xml.rels',`<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Target="slides/slide1.xml"/></Relationships>`);
  zip.file('ppt/slides/slide1.xml',`<p:sld xmlns:p="${NS.p}" xmlns:a="${NS.a}"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="20" name="Title"/></p:nvSpPr></p:sp></p:spTree></p:cSld></p:sld>`);
  const buffer=await zip.generateAsync({type:'nodebuffer'});
  return {pages,buffer,rows,file,spec};
}
test('a silently omitted table reappears as a native table with all original values and a unique ID',async t=>{
  const {pages,buffer,rows}=await fixture(t);
  const r=await ensureTables(buffer,pages,1);
  assert.equal(r.checked,1);assert.deepEqual(r.restored,[1]);
  const doc=await readXml(await loadPackage(r.buffer),'ppt/slides/slide1.xml');
  assert.deepEqual(tableText(descendants(doc,NS.a,'tbl')[0]),rows);
  assert.deepEqual(descendants(doc,NS.p,'cNvPr').map(el=>el.getAttribute('id')),['20','21']);
  assert.equal(descendants(doc,NS.a,'off')[0].getAttribute('x'),String(84*9525));
  assert.deepEqual(await ensureTables(r.buffer,pages,1),{checked:1,restored:[]});
});
test('the table check stops on altered values or any other missing object',async t=>{
  const {pages,buffer,spec,file}=await fixture(t);
  const result=await ensureTables(buffer,pages,1);
  spec.elements[1].rows[1][1].text='207';
  await writeFile(file,JSON.stringify(spec));
  await assert.rejects(ensureTables(result.buffer,pages,1),/不符/);
  spec.elements.push({type:'image'});
  await writeFile(file,JSON.stringify(spec));
  await assert.rejects(ensureTables(buffer,pages,1),/缺失/);
});
