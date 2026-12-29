import test from 'node:test';
import assert from 'node:assert/strict';
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import {parseXml,descendants,elements,NS,serialize} from '../src/package.js';
import { createCanvas } from '@napi-rs/canvas';
import { createHash } from 'node:crypto';
import { embedSceneMedia } from '../src/ambient-media.js';
import { directPlan, verifyFilm } from '../src/story/motion.js';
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

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function prepared() {
  const zip = await JSZip.loadAsync(await fixture());
  const file = 'ppt/slides/slide1.xml';
  const doc = parseXml(await zip.file(file).async('string'));
  const tree = descendants(doc,NS.p,'spTree')[0];
  tree.appendChild(doc.createElementNS(NS.p,'p:extLst'));
  zip.file(file,serialize(doc));
  const input = await zip.generateAsync({type:'nodebuffer'});
  const target = descendants(descendants(tree,NS.p,'pic')[0],NS.p,'cNvPr')[0].getAttribute('id');
  const poster = await zip.file(/ppt\/media\/.*png$/)[0].async('nodebuffer');
  const video = Buffer.from('0000ftypvideo-with-edited-foreground');
  const cover = createCanvas(32,18).toBuffer('image/jpeg');
  const clip = {slide:1, target, video, poster, cover, durationMs:8000, sourceClipSha256:sha('background')};
  return {input,clip,file};
}

test('composed movie and its full poster sit above the editable objects, before shape tree extensions', async () => {
  const {input,clip,file} = await prepared();
  const {buffer,report} = await embedSceneMedia(input,[clip]);
  const record = report.media[0];
  const zip = await JSZip.loadAsync(buffer);
  const doc = parseXml(await zip.file(file).async('string'));
  const tree = descendants(doc,NS.p,'spTree')[0];
  const shapes = elements(tree);
  assert.deepEqual(shapes.slice(-3).map(n=>n.localName),['sp','pic','extLst']);
  assert.equal(descendants(shapes.at(-2),NS.a,'videoFile').length,1);
  assert.equal(descendants(doc,NS.a,'t')[0].textContent,'保留可编辑文字');
  assert.equal(record.composition,'full-slide');
  assert.equal(record.sourceClipSha256,clip.sourceClipSha256);
  assert.equal(record.sha256,sha(clip.video));
  assert.equal(record.coverSha256,sha(clip.cover));
  assert.deepEqual(await zip.file(record.coverPart).async('nodebuffer'),clip.cover);
  assert.equal((await verifyFilm(input,buffer,[clip],report.media)).fullFrameVerified,true);
  tree.insertBefore(shapes.at(-2),shapes.at(-3));
  zip.file(file,serialize(doc));
  await assert.rejects(verifyFilm(input,await zip.generateAsync({type:'nodebuffer'}),[clip],report.media),/层级/);
});

test('rejects a raw background, a stale anchor and substitutions for the complete poster or movie',async()=>{
  const {input,clip} = await prepared();
  await assert.rejects(embedSceneMedia(input,[{...clip,cover:undefined}]),/海报/);
  await assert.rejects(embedSceneMedia(input,[{...clip,poster:Buffer.from('other')}]),/不匹配/);
  await assert.rejects(embedSceneMedia(input,[{...clip,sourceClipSha256:sha(clip.video)}]),/背景/);
  const {buffer,report} = await embedSceneMedia(input,[clip]);
  for (const name of ['videoPart','coverPart']) {
    const zip = await JSZip.loadAsync(buffer);
    zip.file(report.media[0][name],clip.poster);
    await assert.rejects(verifyFilm(input,await zip.generateAsync({type:'nodebuffer'}),[clip],report.media),/媒体或海报/);
  }
});

test('WPS recognizes media at the same depth as automatic entrances, and a loop directly under the root',async()=>{
  const {input,clip,file}=await prepared();
  const plan=directPlan(await planAnimations(input),[{target:clip.target},{}]);
  const source=(await applyAnimationPlan(input,plan)).buffer;
  for(const original of [source,input]){
    const {buffer,report}=await embedSceneMedia(original,[clip]);
    const zip=await JSZip.loadAsync(buffer);
    const doc=parseXml(await zip.file(file).async('string'));
    const first=(el,tag)=>descendants(el,NS.p,tag)[0];
    const root=first(doc,'childTnLst');
    assert.deepEqual(elements(root).map(n=>n.localName),['seq','video']);
    const sequence=first(root,'seq');
    const block=first(first(sequence,'childTnLst'),'childTnLst');
    const parallel=first(block,'childTnLst');
    const media=first(elements(parallel)[0],'cTn');
    assert.equal(media.getAttribute('presetClass'),'mediacall');
    assert.equal(media.getAttribute('nodeType'),'withEffect');
    assert.equal(first(media,'cmd').getAttribute('cmd'),'playFrom(0.0)');
    assert.equal(first(media,'spTgt').getAttribute('spid'),report.media[0].mediaObject);
    const check=await verifyFilm(original,buffer,[clip],report.media);
    assert.equal(check.nativeTimingPreserved,true);
    if(original===source){
      const entrance=elements(parallel)[1];
      assert.equal(first(entrance,'cTn').getAttribute('presetClass'),'entr');
      const delay=first(entrance,'cond');
      const saved=delay.getAttribute('delay');
      delay.setAttribute('delay','5901');
      zip.file(file,serialize(doc));
      await assert.rejects(verifyFilm(original,await zip.generateAsync({type:'nodebuffer'}),[clip],report.media),/原生时间轴/);
      delay.setAttribute('delay',saved);
    }
    block.insertBefore(elements(parallel)[0],block.firstChild);
    zip.file(file,serialize(doc));
    await assert.rejects(verifyFilm(original,await zip.generateAsync({type:'nodebuffer'}),[clip],report.media),/播放命令/);
  }
});

test('a direct cut plays once without a second entrance timeline under the movie, other pages stay native',async()=>{
  const {input,clip}=await prepared();
  const {movieFoundation}=await import('../src/story/motion.js');
  const plan=directPlan(await planAnimations(input),[{target:clip.target},{}]);
  const before=structuredClone(plan);
  const native=await applyAnimationPlan(input,plan);
  const foundation=await movieFoundation(input,plan,[{page:1}]);
  assert.deepEqual(plan,before);
  const {buffer,report}=await embedSceneMedia(foundation,[clip]);
  const zip=await JSZip.loadAsync(buffer);
  const doc=parseXml(await zip.file('ppt/slides/slide1.xml').async('string'));
  assert.equal(descendants(doc,NS.p,'transition').length,0);
  assert.deepEqual(descendants(doc,NS.p,'cTn').filter(t=>t.hasAttribute('presetClass')).map(t=>t.getAttribute('presetClass')),['mediacall']);
  const individual=await JSZip.loadAsync(native.buffer);
  assert.match(await individual.file('ppt/slides/slide1.xml').async('string'),/presetClass="entr"/);
  assert.equal(await zip.file('ppt/slides/slide2.xml').async('string'),await individual.file('ppt/slides/slide2.xml').async('string'));
  assert((await verifyFilm(foundation,buffer,[clip],report.media)).manualAdvance);
  for(const flag of ['hidden','hasAnimation']){
    const bad=structuredClone(plan);
    bad.slides[0][flag]=true;
    await assert.rejects(movieFoundation(input,bad,[{page:1}]),/保留/);
  }
});

test('video budget retains smaller segments and reserves room for native objects and complete posters',async()=>{
  const {videoBudgets} = await import('../src/story/film.js');
  const unit = 1024*1024;
  assert.deepEqual(videoBudgets([4*unit,unit,unit],7*unit),[4*unit,unit,unit]);
  const reduced = videoBudgets([7*unit,unit,3*unit],6*unit);
  assert.equal(reduced[1],unit);
  assert.ok(reduced[0]>reduced[2] && Math.max(...reduced)<=5*unit);
  assert.ok(reduced.reduce((a,b)=>a+b,0)<=6*unit);
  assert.throws(()=>videoBudgets([unit],-1),/30 MiB/);
});

test('decoded frame check isolates missing foregrounds including a small lost label in a large table',async()=>{
  const {checkForeground} = await import('../src/story/film.js');
  const ctx = createCanvas(100,100).getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,100,50);
  ctx.fillRect(3,85,10,10);
  const matte = ctx.getImageData(0,0,100,100);
  const boxes = [{id:'small',x:3,y:85,w:10,h:10}];
  ctx.fillStyle='black';ctx.fillRect(50,60,40,40);
  assert.equal(checkForeground(matte,ctx.getImageData(0,0,100,100),boxes).pixels,5100);
  ctx.fillRect(3,85,10,10);
  assert.throws(()=>checkForeground(matte,ctx.getImageData(0,0,100,100),boxes),/前景.*small/);
  ctx.fillRect(0,0,100,100);
  assert.throws(()=>checkForeground(matte,ctx.getImageData(0,0,100,100),[]),/前景/);
});
