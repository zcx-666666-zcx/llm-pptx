import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {extractWordStory,draftFromWord} from '../src/story/document.js';
import {reviewTemplate} from '../src/story/editorial.js';
import {loadProposal,examineProposal,promptFor} from '../src/story/reviews.js';

const sample=new URL('../examples/energy/',import.meta.url);
const doc=await extractWordStory(await readFile(new URL('energy.docx',sample)));
const review=JSON.parse(await readFile(new URL('review.json',sample)));
const original=reviewTemplate(draftFromWord(doc));

const night=await extractWordStory(await readFile(new URL('../examples/night/night.docx',import.meta.url)));
const proposal=()=>reviewTemplate(draftFromWord(night));

test('a portable review can omit flow and retain every referenced Word step in order',()=>{
  const input=proposal(), labels=input.pages[3].flow;
  delete input.pages[3].flow;
  const {plan,summary}=examineProposal(night,input,{strict:true});
  assert.equal(plan.pages[3].scene,'route');
  assert.deepEqual(plan.pages[3].flow,labels);
  assert.deepEqual(summary.structure,{tables:3,sequences:1,issues:[]});
  assert.equal(input.pages[3].flow,undefined);
});

test('a source id alone cannot stand for a visible step or a complete table',()=>{
  for (const mutate of [
    p=>p[3].flow.pop(), p=>p[3].flow.reverse(), p=>{p[3].scene='photo'},
    p=>{p[3].blocks.reverse()},p=>p[3].blocks.pop(),
    p=>p[0].blocks.push(p[4].blocks.pop()), p=>p[5].blocks.push(p[4].blocks.pop()),
    p=>{p[3].flow[2]='交押金'}, p=>p[2].blocks.pop()
  ]){
    const input=proposal();
    mutate(input.pages);
    const {summary}=examineProposal(night,input);
    assert(summary.structure.issues.length>0);
    assert(summary.warnings.some(msg=>/原表|编号流程/.test(msg)));
    assert.throws(()=>examineProposal(night,input,{strict:true}),/原表|编号流程/);
  }
});

test('strict review detects missing ordinary references, excerpts and swapped people or times',()=>{
  const text=proposal();
  text.pages[1].blocks.pop();
  assert.throws(()=>examineProposal(night,text,{strict:true}),/遗漏.*4/);
  const book=structuredClone(night);
  book.blocks.find(b=>b.id===7).rows.push(['A','4','2'],['B','7','2'],['C','5','4']);
  assert.throws(()=>examineProposal(book,proposal(),{strict:true}),/原表/);
  for(const [n,written,correct] of [
    [2,'靠窗阅读，从 8 座增到 12 座','靠窗阅读，从 6 座增到 18 座'],
    [4,'邻里共读 19:20–21:10','邻里共读 18:30–19:10'],
    [5,'周五到访人数为 24 人','周五到访人数为 48 人']
  ]){
    const input=proposal();
    input.pages[n].title=written;
    assert.throws(()=>examineProposal(night,input,{strict:true}),/原表/);
    input.pages[n].title=correct;
    assert.doesNotThrow(()=>examineProposal(night,input,{strict:true}));
  }
});

test('two independent proposals are checked against one source, not given synthetic scores',()=>{
  const a=examineProposal(doc,original),b=examineProposal(doc,review);
  for(const {summary,plan} of [a,b]){
    assert.equal(plan.sourceSha256,doc.sha256);
    assert.equal(summary.pages,plan.pages.length);
    assert.equal(summary.blocksReferenced+summary.missingBlocks.length,doc.blocks.length);
    assert.equal(summary.seconds,plan.pages.reduce((n,p)=>n+p.seconds,0));
    assert(!('score' in summary));
  }
  assert(b.summary.scenes.solar && b.summary.scenes.circuit);
  assert(promptFor(doc).includes(doc.sha256));
  assert(!promptFor(doc).includes(doc.blocks[1].text));
});

test('one review cannot supply local images, unverified numbers or another source hash',()=>{
  const amend=(changes)=>{
    const r=structuredClone(original);
    Object.assign(r.pages[1],changes);
    return r;
  };
  assert.throws(()=>examineProposal(doc,amend({art:{file:'a.jpg',credit:'author'}})));
  assert.throws(()=>examineProposal(doc,amend({body:'光伏板发电量上升 89%。'})),/量值/);
  assert.throws(()=>examineProposal(doc,{...review,sourceSha256:'0'.repeat(64)}),/另一份/);
  const changed=amend({title:original.pages[0].title});
  const report=examineProposal(doc,changed);
  assert.deepEqual(report.summary.repeatedTitles,[[1,2]]);
});

test('reviews from Windows editors support a BOM, code fences and truncated files fail clearly',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'review '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const filename=path.join(dir,'审校.json');
  await writeFile(filename,'\uFEFF'+JSON.stringify(original));
  const {data,digest}=await loadProposal(filename);
  assert.deepEqual(data,original);
  assert.match(digest,/^[a-f0-9]{64}$/);
  await writeFile(filename,'```json\n{"pages":');
  await assert.rejects(loadProposal(filename),/完整/);
});
