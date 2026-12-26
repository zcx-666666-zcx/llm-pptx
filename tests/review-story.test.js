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
