import test from 'node:test';
import assert from 'node:assert/strict';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import {parseXml,descendants,NS,serialize} from '../src/package.js';
import {planAnimations,applyAnimationPlan} from '../src/animation.js';
const {embedAmbientMedia}=await import('../src/ambient-media.js').catch(()=>({}));
async function fixture(){const p=new PptxGenJS();p.layout='LAYOUT_WIDE';for(let i=0;i<2;i++){const s=p.addSlide();s.addImage({data:'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',x:0,y:0,w:13.333,h:7.5});s.addText('保留可编辑文字',{x:1,y:1,w:5,h:1});}return p.write({outputType:'nodebuffer'});}
test('ambient media preserves slide count, original objects and click timeline; identical videos share one part',async()=>{
 assert.equal(typeof embedAmbientMedia,'function');const input=await fixture(),plan=await planAnimations(input),animated=(await applyAnimationPlan(input,plan)).buffer;
 const clips=[1,2].map(n=>({slide:n,target:plan.slides[n-1].objects.find(o=>o.type==='pic').id,video:Buffer.from('mediafixture'),poster:Buffer.from('posterfixture'),durationMs:8000}));
 const result=await embedAmbientMedia(animated,clips),a=await JSZip.loadAsync(animated),b=await JSZip.loadAsync(result.buffer);
 assert.equal(Object.keys(b.files).filter(x=>x.endsWith('.mp4')).length,1);
 for(let n=1;n<=2;n++){const file=`ppt/slides/slide${n}.xml`,before=parseXml(await a.file(file).async('string')),after=parseXml(await b.file(file).async('string'));
  const original=descendants(before,NS.p,'cNvPr').map(p=>p.getAttribute('id'));assert.ok(original.every(id=>descendants(after,NS.p,'cNvPr').some(p=>p.getAttribute('id')===id)));
  assert.equal(descendants(after,NS.p,'video').length,1);assert.equal(descendants(after,NS.p,'sld').length,1);
  assert.equal(descendants(after,NS.p,'cond').filter(n=>n.getAttribute('delay')==='indefinite').length,descendants(before,NS.p,'cond').filter(n=>n.getAttribute('delay')==='indefinite').length);
  assert.deepEqual(descendants(after,NS.a,'t').map(x=>x.textContent),descendants(before,NS.a,'t').map(x=>x.textContent));
 }
 assert.equal(result.report.playback,'unverified');assert.equal(result.report.slides,2);
});
test('ambient media rejects missing targets, too many clips, and oversize or long media',async()=>{
 assert.equal(typeof embedAmbientMedia,'function');const input=await fixture(),plan=await planAnimations(input);
 const clip={slide:1,target:plan.slides[0].objects.find(o=>o.type==='pic').id,video:Buffer.from('v'),poster:Buffer.from('p'),durationMs:8000};
 for(const clips of [[{...clip,target:'999'}],[clip,clip,clip,clip],[{...clip,durationMs:13000}],[{...clip,video:Buffer.alloc(5*1024*1024+1)}]])await assert.rejects(embedAmbientMedia(input,clips));
});
