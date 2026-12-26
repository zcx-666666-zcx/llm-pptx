import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { generatePptx } from '../src/presentation.js';
import { planAnimations, applyAnimationPlan } from '../src/animation.js';
import { parseXml, descendants, NS, elements } from '../src/package.js';
async function fixture() {
  const input = await generatePptx({ title:'测试', slides:[{title:'系统链路',bullets:['终端','卫星','网关']}] });
  const plan = await planAnimations(input); plan.version=2;
  const page=plan.slides[0]; page.background=[];
  page.steps=page.steps.map(s=>({...s,trigger:s===page.steps[0]?'auto':'click'}));
  return {input,plan,page};
}
test('v2 background repeats outside mainSeq and never adds a click or timed slide advance',async()=>{
  const {input,plan,page}=await fixture();
  page.background=[{id:'orbit',label:'轨道',targets:page.steps[0].targets,effect:'motionPath',trigger:'auto',duration:8000,repeat:'indefinite',motionPath:'M 0 0 C 0.1 0.1 0.1 -0.1 0 0 E'}];
  const result=await applyAnimationPlan(input,plan);
  const zip=await JSZip.loadAsync(result.buffer), doc=parseXml(await zip.file('ppt/slides/slide1.xml').async('string'));
  const main=descendants(doc,NS.p,'cTn').find(n=>n.getAttribute('nodeType')==='mainSeq');
  assert.equal(descendants(main,NS.p,'cTn').filter(n=>n.getAttribute('repeatCount')==='indefinite').length,0);
  assert.equal(descendants(doc,NS.p,'cTn').filter(n=>n.getAttribute('repeatCount')==='indefinite').length,1);
  assert.ok(descendants(doc,NS.p,'animMotion').some(n=>n.getAttribute('path').includes('C 0.1')));
  assert.equal(result.report.structuralValidation.automaticAdvance,false);
  assert.equal(result.report.details[0].backgroundEffects,1);
  assert.equal(result.report.genofficePlaybackValidated,false);
});
test('v2 parallel starts, delays, scale, rotation and exits compile without editing geometry',async()=>{
  const {input,plan,page}=await fixture(), targets=page.steps[0].targets;
  page.steps=[
    {id:'in',label:'入场',targets,effect:'flyIn',direction:'left',trigger:'click',duration:600},
    {id:'scale',label:'缩放',targets,effect:'grow',scale:1.04,trigger:'withPrev',delay:100,duration:900},
    {id:'rotation',label:'转动',targets,effect:'spin',rotation:15,trigger:'afterPrev',duration:700},
    {id:'out',label:'退出',targets,effect:'flyOut',direction:'right',trigger:'click',duration:500}
  ];
  const result=await applyAnimationPlan(input,plan),zip=await JSZip.loadAsync(result.buffer),doc=parseXml(await zip.file('ppt/slides/slide1.xml').async('string'));
  assert.equal(descendants(doc,NS.p,'animScale').length,targets.length);
  assert.ok(descendants(doc,NS.p,'cTn').some(n=>n.getAttribute('presetClass')==='entr'&&n.getAttribute('presetID')==='2'),'directional entrance must be identified as flyIn');
  assert.equal(descendants(doc,NS.p,'animRot').length,targets.length);
  assert.equal(descendants(doc,NS.p,'cond').filter(n=>n.getAttribute('delay')==='indefinite').length,2);
  assert.ok(descendants(doc,NS.p,'cond').some(n=>n.getAttribute('delay')==='1000'));
  assert.equal(result.report.structuralValidation.contentAndGeometryPreserved,true);
});
test('v2 rejects nonfinite motion, looping click steps, and duplicate entrances',async()=>{
  for(const changes of [
    {effect:'motionPath',motionPath:'M 0 0 L NaN 0 E'},
    {effect:'spin',repeat:'indefinite'},
    {effect:'motionPath',motionPath:'M 0 0 L 0.2 0 E',repeat:2.3}
  ]){
    const {input,plan,page}=await fixture();Object.assign(page.steps[0],changes);
    await assert.rejects(applyAnimationPlan(input,plan));
  }
  const {input,plan,page}=await fixture();page.steps.push({...page.steps[0],id:'duplicate'});
  await assert.rejects(applyAnimationPlan(input,plan),/重复入场/);
});
test('v2 preserves a hidden page and existing animation including background track',async()=>{
  const {input,plan}=await fixture();const first=await applyAnimationPlan(input,plan);
  const next=await planAnimations(first.buffer);next.version=2;next.slides[0].background=[];
  const second=await applyAnimationPlan(first.buffer,next);
  assert.equal(second.report.animatedSlides,0);assert.equal(second.report.skippedSlides,1);
  const zip=await JSZip.loadAsync(input);zip.file('ppt/slides/slide1.xml',(await zip.file('ppt/slides/slide1.xml').async('string')).replace('<p:sld ','<p:sld show="0" '));
  const hidden=await zip.generateAsync({type:'nodebuffer'}),hp=await planAnimations(hidden);hp.version=2;
  assert.equal((await applyAnimationPlan(hidden,hp)).report.animatedSlides,0);
});

test('Starlink narrative recipe selects EMU-positioned text and leaves captions static',async()=>{
 const {narrativePlan}=await import('../src/narrative-plan.js');
 const {input}=await fixture();const plan=await narrativePlan(input,{keys:['coverage']});
 assert.ok(plan.slides[0].steps.length>=2,'heading and click explanations must be present');
 assert.equal(plan.slides[0].steps[0].trigger,'auto');
 assert.ok(plan.slides[0].steps.some(s=>s.trigger==='click'));
});

test('v2 afterPrev starts when the immediately previous effect finishes',async()=>{
 const {input,plan,page}=await fixture(),targets=page.steps[0].targets;
 page.steps=[
  {id:'long',label:'长效果',targets,effect:'grow',trigger:'click',duration:2000},
  {id:'short',label:'并行短效果',targets,effect:'spin',trigger:'withPrev',duration:400,delay:100},
  {id:'next',label:'紧随短效果',targets,effect:'pulse',trigger:'afterPrev',duration:600,delay:50}
 ];
 const result=await applyAnimationPlan(input,plan),zip=await JSZip.loadAsync(result.buffer),doc=parseXml(await zip.file('ppt/slides/slide1.xml').async('string'));
 const pulse=descendants(doc,NS.p,'cTn').find(n=>n.getAttribute('presetID')==='26');
 assert.equal(descendants(pulse,NS.p,'cond')[0].getAttribute('delay'),'550');
});
