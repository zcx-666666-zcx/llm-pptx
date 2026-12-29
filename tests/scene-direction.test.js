import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractWordStory, draftFromWord, sha256 } from '../src/story/document.js';
import { applyReview, reviewTemplate, composeGeneric } from '../src/story/editorial.js';
import { exampleWord } from '../src/story/workflow.js';
import * as editorial from '../src/story/editorial.js';

const src = await extractWordStory(await readFile(exampleWord));
const raw = draftFromWord(src);
const transcript = reviewTemplate(raw);
const choose = (draft, source = src) => editorial.planMotion?.(draft, source) || draft;
const types = draft => draft.pages.map(p => p.motion?.kind);
const photos = draft => ({ records: draft.pages.map(page => ({page:page.id,asset:null,more:[]})), warnings: [] });
const fromText = (title, text) => {
  const blocks = ['一份新文档', title, text].map((t,i) => ({ id:i+1, kind: i === 2 ? 'paragraph' : 'heading',
    level:i, pictureIds:[], text:t }));
  const source = { blocks, warnings: [], pictures:[], sha256:sha256(text) };
  return choose(draftFromWord(source), source).pages[1];
};

test('ordinary Word and edited narrative resolve mechanisms from their own source blocks, not the demo hash or position', () => {
  const out = choose(raw);
  assert.deepEqual(types(out).slice(4,8), ['phased','handoff','laser','network']);
  assert.equal(types(out)[0], 'orbit');
  const changed = { ...src, sha256: sha256('changed') };
  const plan = applyReview(changed, {sourceSha256:changed.sha256, pages:[0,6,4,5].map(i=>transcript.pages[i])});
  const chosen = choose(plan, changed);
  assert.deepEqual(types(chosen), ['orbit','laser','phased','handoff']);
  assert.deepEqual(chosen.pages[1].blocks, transcript.pages[6].blocks);
  assert.match(chosen.pages[1].motion.reason, /激光/);
  assert.equal(chosen.pages[1].title, transcript.pages[6].title);
  const final = composeGeneric(chosen, photos(chosen));
  assert.deepEqual(final.pages.map(p=>p.scene), ['word-orbit','word-laser','word-phased','word-handoff']);
  assert.equal(final.pages[2].body,plan.pages[2].body);
});

test('a short scene hint can change pace but cannot insert code, a baseless diagram or unsupported geometry', () => {
  const data = structuredClone(transcript);
  Object.assign(data.pages[4], { scene:'phased', seconds:10 });
  const draft = choose(applyReview(src,data));
  const page = composeGeneric(draft, photos(draft)).pages[4];
  assert.equal(page.duration,10);
  assert.equal(page.motion.origin,'specified');
  for(const bad of ['eval','../../movie','<svg>','custom','/launch']) {
    data.pages[4].scene=bad;
    assert.throws(()=>choose(applyReview(src,data)));
  }
  data.pages[4].scene='photo';
  assert.equal(types(choose(applyReview(src,data)))[4], 'photo');
  data.pages[4].seconds=99;
  assert.throws(()=>applyReview(src,data));
  data.pages[4].seconds=8;
  data.pages[4].scene='wind';
  data.pages[4].body='风力发电机的叶片旋转。';
  assert.throws(()=>choose(applyReview(src,data)),/第 5 页.*原文/);
});

test('auto direction does not infer a satellite from a simile, a spacecraft from a laser printer or a link from a denied use', () => {
  const kind = (title,text) => fromText(title,text).motion?.kind;
  assert.equal(kind('激光打印机','打印机通过网络收到了卫星的照片。'), 'photo');
  assert.equal(kind('网络切换','本页不涉及卫星切换，介绍线下门店调度。'), 'photo');
  assert.equal(kind('风力发电机','海风带动叶片旋转，转子带动发电机。'), 'wind');
  assert.equal(kind('风电造价','海上风电工程采用固定电价核算。'), 'photo');
  assert.equal(kind('相控阵天线','改变相位可以让天线的波束转向。'), 'phased');
  assert.equal(kind('物流','分拣 → 装运 → 到货。'), 'route');
  assert.equal(kind('来自接收端的信号','数据回到地面网关，再经互联网送往服务器。'), 'network');
  assert.equal(kind('数据转发','这颗卫星使用激光链路将数据传给下一颗卫星。'), 'laser');
});

test('the reviewer rejects changed quantities, changed units and inverted bounds, while cited additions remain visible to the reviewer', () => {
  for (const s of ['轨道高度约 999 公里。','轨道高度约 550 毫秒。','轨道高度至少 550 公里。']) {
    const r=structuredClone(transcript);
    r.pages[3].body=s;
    assert.throws(()=>applyReview(src,r),/第 4 页.*原文/);
  }
  const r=structuredClone(transcript);
  r.pages[3].body='轨道高度约 999 公里。';
  r.pages[3].sources=['https://example.org/claim'];
  assert.ok(applyReview(src,r).warnings.some(w=>/第 4 页.*999.*核对/.test(w)));
  assert.ok(applyReview(src,transcript));
});

import { genericPage, genericOutline } from '../src/story/layout.js';
import { directPlan } from '../src/story/motion.js';
import { sourceGuide } from '../src/story/sources.js';
import { selectPhotos } from '../src/story/images.js';
import { createCanvas } from '@napi-rs/canvas';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

function makePage(kind, extra={}) {
  return { id:2, title:'看一段信号怎样传递', body:'短说明，保留为可编辑文字。', notes:'原文段落。', blocks:[2], kind:'content',
    variant:kind, scene:'word-'+kind, phase:0.03, duration:8, tables:[],pictures:[],motion:{kind,seconds:8,reason:'依据原文选择演示动作'},
    ...(kind==='route'?{flow:['甲板终端','星链卫星','地面网关','收件人']}:{}), ...extra };
}
const kinds = ['orbit','phased','handoff','laser','network','route','wind'];
const visuals = () => import('../src/story/visuals.js').catch(e => {
  if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  return {};
});

test('all mechanism backgrounds sustain real motion, loop exactly and keep a stable title area without a network or a GPU',async()=>{
  const { directedScene } = await visuals();
  assert.equal(typeof directedScene,'function');
  for(const kind of kinds) {
    const scene=await directedScene(makePage(kind),{},null,0.375);
    const start=Buffer.from(scene(0).data());
    const middle=Buffer.from(scene(0.35).data());
    const after=Buffer.from(scene(0.74).data());
    assert.equal(start.length,480*270*4);
    assert.equal(sha256(scene(1).data()),sha256(start),kind+' must loop');
    let moved=0,quiet=0,step=0;
    for(let i=0;i<start.length;i+=4){
      const big=(f,g)=>Math.max(...[0,1,2].map(c=>Math.abs(f[i+c]-g[i+c])))>16;
      if(big(start,middle)){
        moved++;
        const x=(i/4)%480,y=Math.floor(i/4/480);
        if((kind==='laser'?x>302:x<156) && y>=32 && y<73)quiet++;
      }
      if(big(middle,after))step++;
    }
    assert(moved>240 && step>240, kind+' animated pixels '+moved+' then '+step);
    assert(quiet<70, kind+' interference at heading '+quiet);
  }
});

test('a technical scene keeps authored content editable, a picture on the correct side, and named motion cues',()=>{
  for (const k of kinds) {
    const p=makePage(k);
    const record={asset:{file:'source.jpg',width:1024,height:768,author:'作者'},more:[]};
    const spec=genericPage(p,record);
    const items=spec.elements.flatMap(e=>e.paragraphs?.map(t=>t.runs.map(r=>r.text).join(''))||[]);
    assert.ok(items.includes(p.title) && items.includes(p.body),k);
    assert.ok(genericOutline(p,record).layout,k);
    assert.ok(spec.notes.includes('作者') && spec.notes.includes(p.motion.reason),k);
    assert.ok(spec.elements.every(e=>e.x>=0 && e.y>=0 && e.x+e.w<=1280 && e.y+e.h<=720),k);
    if (k==='route') assert.deepEqual(items.slice(-4),p.flow);
    if (k==='phased') assert.ok(spec.elements.some(e=>e.type==='image' && e.x<100));
    if (k==='laser') assert.ok(spec.elements[0].x>700);
  }
});

test('mission-specific sources are not silently substituted for another Word and illustration credits travel with each globe',()=>{
  const textures={ day:{title:'Earth Day',author:'D'},night:{title:'Black Marble',author:'N'},clouds:{title:'Cloud Cover',author:'C'} };
  const p=makePage('orbit',{textureKeys:['day','night','clouds']});
  const guide=sourceGuide({title:'新讲稿',pages:[p]},textures);
  assert.match(guide,/Black Marble/);
  assert.match(guide,/Earth Day/);
  assert.match(guide,/Cloud Cover/);
  assert.doesNotMatch(guide,/星链|Word 内嵌图/);
  assert.match(guide,/依据原文选择演示动作/);
});

test('intentional diagrams skip irrelevant remote photo queries and do not report fake missing photos',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'story-pick-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const draft={title:'完全离线',pages:[makePage('handoff'),makePage('laser',{id:3})]};
  let calls=0;
  const got=await selectPhotos(draft,{pictures:[]},path.join(dir,'draft'),{online:true,fetchImpl:async()=>{calls++; throw Error('no');}});
  assert.equal(calls,0);
  assert.deepEqual(got.warnings,[]);
});

test('native node entrances anticipate the travelling light in the same time units as the source loop',()=>{
  const objects=['标题','正文','A','B','C','D'].map((text,i)=>({type:'sp',id:String(i+3),text,eligible:true,
    bounds:{x:i<2?40:Math.round(160+(i-2)*320)-113,y:i<2?65:524,w:226,h:80}}));
  const plan={size:{width:1280,height:720},slides:[{number:1,objects}]};
  const cues=duration=>directPlan(plan,[{scene:'word-route',record:{duration,phase:0.03,flowCount:4}}]).slides[0].steps;
  const times=x=>{let t=0;return x.map(c=>t+=c.delay)};
  assert.equal(cues(9).length,6);
  assert.ok(times(cues(9)).at(-1)>4600);
  assert.ok(times(cues(7)).at(-1)<times(cues(9)).at(-1));
  assert.ok(cues(9).every(c=>c.trigger!=='click'));
});

test('relay hardware stays clear of the top frame throughout a full orbit',async()=>{
  const {directedScene}=await visuals();
  const scene=await directedScene(makePage('laser'),{},null,0.5);
  let count=0;
  for(let t=0;t<18;t++) {
    const px=scene(t/18).data();
    for(let i=0;i<8*640*4;i+=4) if(px[i]>102 && px[i+1]>110 && px[i+2]>130)count++;
  }
  assert(count<60,'solar panel touches top edge '+ count);
});

test('the first frame deliberately starts before a handover, the route lights in order and angle choices are repeatable',()=>{
  const a=choose(raw);
  const final=composeGeneric(a,photos(a));
  const h=final.pages[5];
  assert(h.phase>=0 && h.phase<=0.14);
  assert.equal(h.phase,composeGeneric(a,photos(a)).pages[5].phase);
  assert.equal(final.pages[4].variant,'phased');
});

test('dedicated assets restore a directed scene after editing even when neither the Word nor network are available',async t=>{
  const workflow=await import('../src/story/workflow.js');
  assert.equal(typeof workflow.restoreRecipe,'function');
  const { directedScene }=await visuals();
  const out=await mkdtemp(path.join(tmpdir(),'story-recovery-'));
  t.after(()=>rm(out,{recursive:true,force:true}));
  const c=createCanvas(24,24),ctx=c.getContext('2d');ctx.fillStyle='#576687';ctx.fillRect(0,0,24,24);
  const asset=c.toBuffer('image/png'),file=path.join(out,'file.png');
  await writeFile(file,asset);
  const p=makePage('route',{id:1});
  const scene=await directedScene(p,{1:{file}},null);
  const draft={sourceSha256:sha256('doc'),pages:[p]};
  await workflow.storeRecipe(out,draft,{1:{file,sha256:sha256(asset)}},false);
  await rm(file);
  const recovered=await workflow.restoreRecipe(out,{scenes:[{scene:p.scene}]});
  const paint=await recovered.scene(recovered.pages[0]);
  for(const n of [0.03,0.77]) assert.equal(sha256(paint(n).data()),sha256(scene(n).data()));
});

test('a model gets a source-bound JSON contract without access to local artwork, CSS or commands', () => {
  assert.equal(typeof editorial.modelSchema,'function');
  const schema=editorial.modelSchema(src);
  const page=schema.properties.pages.items;
  assert.equal(schema.properties.sourceSha256.const,src.sha256);
  assert.deepEqual(page.properties.blocks.items.enum,src.blocks.map(b=>b.id));
  assert.equal(page.properties.title.maxLength,36);
  assert.equal(page.properties.body.maxLength,96);
  assert.strictEqual(page.additionalProperties,false);
  assert(!page.properties.art && !page.properties.script);
  assert(page.properties.scene.enum.includes('phased'));
  assert.equal(page.properties.seconds.minimum,5);
  assert.doesNotThrow(()=>editorial.applyModelReview(src,transcript));
  const bad=structuredClone(transcript);
  bad.pages[1].art={file:'private.jpg',credit:'A'};
  assert.throws(()=>editorial.applyModelReview(src,bad),/art/);
  assert.doesNotThrow(()=>applyReview(src,bad));
});

test('scene plan reports basis, origin, duration and real slide order and survives JSON round trips', () => {
  assert.equal(typeof editorial.scenePlan,'function');
  const authored=structuredClone(transcript);
  authored.pages[6].seconds=11;
  const draft=choose(applyReview(src,authored));
  const plan=editorial.scenePlan(draft);
  const first=plan.pages[6];
  assert.equal(first.scene,'laser');
  assert.equal(first.seconds,11);
  assert.equal(first.origin,'auto');
  assert.equal(plan.seconds,plan.pages.reduce((s,p)=>s+p.seconds,0));
  assert.equal(first.start,plan.pages.slice(0,6).reduce((s,p)=>s+p.seconds,0));
  assert.deepEqual(first.blocks,transcript.pages[6].blocks);
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), editorial.scenePlan(choose(applyReview(src,authored))));
  assert.deepEqual(editorial.scenePlan(composeGeneric(draft,photos(draft))),plan);
});

test('an untrusted review may propose a sequence, but a change to source steps is reported', () => {
  assert.equal(typeof editorial.applyModelReview,'function');
  const data=structuredClone(transcript);
  data.pages[1].flow=['用户','空中基站','服务厅'];
  const res=editorial.applyModelReview(src,data);
  assert(res.warnings.some(w=>w.includes('第 2 页') && w.includes('流程')));
});

test('distance, journey time, obstruction and return are selected from Word, even when the page order changes', () => {
  const result=types(choose(raw));
  assert.equal(result[3],'altitude');
  assert.equal(result[8],'propagation');
  assert.equal(result[10],'obstruction');
  const data=structuredClone(transcript);
  data.pages[11].imageId='cloud';
  data.pages[2].imageId='launch';
  const output=choose(editorial.applyModelReview(src,data));
  assert.equal(types(output)[11],'delivery');
  assert.equal(types(output)[2],'launch');
  const reversed={...data,pages:[data.pages[0],data.pages[8],data.pages[3],data.pages[10],data.pages[11]]};
  assert.deepEqual(types(choose(editorial.applyModelReview(src,reversed))).slice(1),['propagation','altitude','obstruction','delivery']);
  const p=composeGeneric(output,photos(output)).pages;
  assert.match(p[3].hero.replace(/\s+/g,''),/约550公里/);
  assert.match(p[8].hero.replace(/\s+/g,''),/约3\.7毫秒/);
  assert.equal(fromText('遮挡','书架遮住了办公室的窗户。').motion.kind,'photo');
  assert.equal(fromText('延时','上行线路和下行线路有 20 毫秒时延。').motion.kind,'photo');
});

test('curated image IDs cannot open files, redirect downloads, or displace a local art choice', () => {
  for(const imageId of ['../cloud','https://example.org/p.png','toString','day','__proto__']) {
    const data=structuredClone(transcript);
    data.pages[1].imageId=imageId;
    assert.throws(()=>applyReview(src,data));
  }
  const local=structuredClone(transcript);
  Object.assign(local.pages[1],{imageId:'cloud',art:{file:'pic.png',credit:'local'}});
  assert.throws(()=>applyReview(src,local),/配图/);
  const source=structuredClone(transcript);
  source.pages[2].imageId='launch';
  source.pages[2].caption='2019 年的卫星堆栈';
  assert.doesNotThrow(()=>editorial.applyModelReview(src,source));
  source.pages[2].caption='2022 年的卫星堆栈';
  assert.throws(()=>applyReview(src,source),/2022/);
});

test('new orbital diagrams stay legible while their signal travels through distinct phases',async()=>{
  const {directedScene}=await visuals();
  for(const kind of ['altitude','propagation','obstruction','delivery']){
    const draw=await directedScene(makePage(kind),{},null,0.5);
    const frame=t=>Buffer.from(draw(t).data());
    const a=frame(0),b=frame(0.4),d=frame(0.75);
    assert.deepEqual(a,frame(1));
    let moving=0;
    for(let i=0;i<a.length;i+=4){
      if(Math.abs(a[i]-b[i])>20||Math.abs(b[i]-d[i])>20)moving++;
    }
    assert(moving>360,kind+' movement '+moving);
  }
});

test('a long deck budgets for expensive moving imagery, while staying under the package reader limit',async()=>{
  const {motionBudget,frameBudget}=await import('../src/story/video.js');
  assert.equal(typeof motionBudget,'function');
  const pages=['orbit','route','launch','altitude','phased','handoff','laser','network','propagation','plate','obstruction','delivery']
    .map((k,i)=>makePage(k,{id:i+1}));
  const original=4*1024*1024;
  const b=motionBudget(original);
  assert(b>22*1024*1024&&b+original<30*1024*1024);
  let total=0;
  const portions=pages.map((p,i)=>{
    const bytes=frameBudget(b-total,pages.slice(i));
    total+=bytes;
    assert(bytes>100000 && bytes<=12*1024*1024);
    return bytes;
  });
  assert(total<=b);
  assert(portions[0]>2*portions[1]);
  assert.throws(()=>motionBudget(30*1024*1024),/静态稿/);
});

test('only motion resolution changes on retry, with stable loop length, seam and readable final GIF',async t=>{
  const {encodeLoop,readLoop}=await import('../src/story/loops.js');
  const {stage,loop,fill}=await import('../src/story/canvas.js');
  const dir=await mkdtemp(path.join(tmpdir(),'adaptive-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const palette=async (_exe,args,options)=>{
    for await (const frame of options.input) assert(frame.length>0);
    const c=createCanvas(16,16);
    fill(c.getContext('2d'),'#fff',0,0,16,16);
    fill(c.getContext('2d'),'#000',0,0,1,1);
    await writeFile(args.at(-1),c.toBuffer('image/png'),{flag:'wx'});
  };
  const {canvas,ctx}=stage(0.75);fill(ctx,'#fff');
  const paint=loop(canvas,(c,t)=>fill(c,'#000',440+350*Math.sin(2*Math.PI*t),60,220,480));
  const first=await encodeLoop(palette,dir,{id:1,phase:0,duration:2},paint,{width:960,fps:16});
  const cap=Math.floor(first.bytes*0.7);
  const retry=await encodeLoop(palette,dir,{id:2,phase:0,duration:2},paint,{width:960,fps:16,maxBytes:cap});
  assert(retry.bytes<=cap);
  assert(retry.box.w<960 && retry.box.w%16===0);
  assert(retry.attempts.length>1);
  assert.equal(retry.durationMs,2000);
  assert.equal(retry.quality.seamRestored,true);
  assert(retry.quality.distinctDecoded>=3);
  await readLoop(dir,{loop:retry,duration:2});
  assert.equal(sha256(await readFile(path.join(dir,'01.gif'))),first.sha256);
});

test('typesetting preserves Chinese copy while keeping closing punctuation and quantities on a line',async()=>{
  const {projectLines}=await import('../src/story/layout.js');
  assert.equal(typeof projectLines,'function');
  for(const s of [
    '这是一条星链轨道的示例高度。地球静止卫星离地约 3.6 万公里，信号要走的路远得多。',
    '手机先把照片交给船上的 Wi-Fi，船内网络再将照片送到甲板上的星链终端。',
    '天线单元发出的电波在选定方向上相互增强。调节各单元的相位，波束就能转向，面板可以保持不动。',
    '约 550 公里是一个示例高度。按光速计算，单程的理想传播时间约 3.7 毫秒。'
  ]){
    const result=projectLines(s,487,19);
    assert.equal(result.replace(/\n/g,''),s);
    const rows=result.split('\n');
    assert(rows.length>=2);
    assert(rows.every(line=>line.trim().length>4 && !/^[，。）》：！？、]/u.test(line.trim())),result);
    assert(!/(?:Wi-|\d\.|\d\s*|约\s*)\n/u.test(result),result);
  }
});

test('count marks show one unambiguous document quantity and never chart percentages or a range as a headcount',async()=>{
  const {literalCount}=await import('../src/story/direction.js');
  assert.equal(typeof literalCount,'function');
  assert.deepEqual(literalCount('船队共有九十多艘船。'),{amount:90,unit:'艘',more:true,literal:'九十多艘'});
  assert.deepEqual(literalCount('新开了 24 家门店。'),{amount:24,unit:'家',more:false,literal:'24 家'});
  for(const s of ['剩下 4% 的客户。','下降 24 人。','从 5 家到 24 家。','至少 24 家门店。','部署 300 台。','约 30 家。','24 至 26 家。','只有 2 台。','目标为 80 人以上。','从业者人均 18 台。']) assert.equal(literalCount(s),null,s);
  const {directedScene}=await visuals();
  const a=fromText('进展','今年有 36 家门店开业。');
  assert.equal(a.motion.kind,'count');
  const page=makePage('count',{body:a.body});
  const art=await directedScene(page,{},null,0.5);
  assert.notEqual(sha256(art(0.1).data()),sha256(art(0.8).data()));
  const fabricated=structuredClone(transcript);
  Object.assign(fabricated.pages[9],{scene:'count',body:'公司现有五十多艘船。'});
  assert.throws(()=>choose(applyReview(src,fabricated)),/原文/);
});

test('the default demo follows the portable review while classic and changed inputs stay separate',async()=>{
  const {resolveAuthoring}=await import('../src/story/workflow.js');
  assert.equal(typeof resolveAuthoring,'function');
  const which=resolveAuthoring(src,raw,{demo:true,offline:true});
  assert(!which.online && which.review.endsWith('showcase.json'));
  const example=JSON.parse(await readFile(which.review));
  assert(example.pages.every(p=>!p.scene));
  const plan=editorial.scenePlan(choose(editorial.applyModelReview(src,example)));
  assert.equal(plan.seconds,101);
  assert.deepEqual(plan.pages.map(p=>p.scene),['orbit','route','launch','altitude','phased','handoff','laser','network','propagation','count','obstruction','delivery']);
  assert(resolveAuthoring(src,raw,{demo:true}).online);
  assert(!resolveAuthoring(src,raw,{generic:true}).review);
  assert(!resolveAuthoring(src,raw,{demo:true,classic:true}).review);
  assert(!resolveAuthoring({...src,sha256:sha256('a different file')},raw,{}).review);
  assert.equal(resolveAuthoring(src,raw,{review:'mine.json'}).review,'mine.json');
});

test('Commons choices replay offline by original blocks after reordering, never from unchecked paths or a different document',async t=>{
  const {imageChoices,reuseImages}=await import('../src/story/images.js');
  assert.equal(typeof imageChoices,'function');
  const dir=await mkdtemp(path.join(tmpdir(),'photo-lock-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const c=createCanvas(820,544);c.getContext('2d').fillRect(0,0,820,544);
  const bytes=c.toBuffer('image/png');
  const url='https://upload.wikimedia.org/wikipedia/commons/x/a.png';
  const fake={file:'/private/path',title:'File:a.png',origin:'commons',source:'https://commons.wikimedia.org/wiki/File:a.png',
    terms:'https://creativecommons.org/licenses/by/4.0/',license:'CC BY 4.0',author:'A',url,sha256:sha256(bytes)};
  await writeFile(path.join(dir,sha256(url)+'.bin'),bytes);
  const subset={...raw,pages:raw.pages.slice(0,2)};
  const lock=imageChoices(subset,[{page:1,asset:null},{page:2,asset:fake}]);
  assert.equal(lock.choices.length,1);
  assert(!JSON.stringify(lock).includes('/private'));
  const shuffled={...subset,pages:[{...subset.pages[1],id:1,title:'重新命名'},{...subset.pages[0],id:2}]};
  const chosen=await reuseImages(shuffled,lock,dir);
  assert.equal(chosen.get(1).sha256,fake.sha256);
  assert.equal(chosen.get(1).cached,true);
  assert(!chosen.has(2));
  await assert.rejects(reuseImages(shuffled,{...lock,sourceSha256:'1'.repeat(64)},dir),/Word/);
  await assert.rejects(reuseImages({...shuffled,pages:[{...shuffled.pages[0],blocks:[777]}]},lock,dir),/段落/);
  const altered=structuredClone(lock);altered.choices[0].url='file:///tmp/not-an-image';
  await assert.rejects(reuseImages(shuffled,altered,dir),/地址/);
  await writeFile(path.join(dir,sha256(url)+'.bin'),Buffer.from('changed'));
  await assert.rejects(reuseImages(shuffled,lock,dir),/改变/);
});

test('decoded motion sheets detect a hidden animation, not just different bytes in a GIF',async()=>{
  const {sampleComposites}=await import('../src/story/qa.js');
  const {GifWriter}=await import('omggif');
  assert.equal(typeof sampleComposites,'function');
  const bytes=Buffer.alloc(32000);
  const palette=new Array(256).fill(0);palette[1]=0xffffff;
  const gif=new GifWriter(bytes,160,90,{palette,loop:0});
  for(let i=0;i<20;i++){
    const frame=new Uint8Array(160*90);
    for(let y=14;y<48;y++)frame.fill(1,160*y+i*6,160*y+i*6+20);
    gif.addFrame(0,0,160,90,frame,{delay:10,disposal:1,transparent:255});
  }
  const loop=bytes.subarray(0,gif.end());
  const layer=createCanvas(160,90),ctx=layer.getContext('2d');
  const empty=layer.toBuffer('image/png');
  ctx.fillStyle='#7C4F21';ctx.fillRect(0,0,160,90);
  const opaque=layer.toBuffer('image/png');
  const obj={poster:opaque,overlay:empty,loop};
  const visible=await sampleComposites(obj);
  assert.equal(visible.samples.length,3);
  assert.equal(visible.distinct,3);
  assert(visible.maxChanged>100);
  const hidden=await sampleComposites({...obj,overlay:opaque});
  assert.equal(hidden.distinct,1);
  assert.equal(hidden.maxChanged,0);
});

test('a busy search can fall back to a matching article, retaining the same credit, subject and license checks',async()=>{
  const {articlePhotos}=await import('../src/story/images.js');
  assert.equal(typeof articlePhotos,'function');
  let calls=0;
  const fetchImpl=async url=>{
    calls++;
    const names=['File:Ocean current.jpg','File:Ocean map.png','File:Ocean restricted.jpg','File:Unrelated.jpg','File:Ocean noncommercial.jpg'];
    if(calls===1) {
      assert.equal(url.hostname,'en.wikipedia.org');
      assert.equal(url.searchParams.get('titles'),'Ocean');
      return Response.json({query:{pages:[{title:'Ocean',images:names.map(title=>({title,ns:6}))}]}});
    }
    assert.equal(url.hostname,'commons.wikimedia.org');
    assert(!url.searchParams.has('generator'));
    const pages=names.map((title,i)=>({title,imageinfo:[{width:1680,height:1030,mime:'image/jpeg',
      url:'https://upload.wikimedia.org/example.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Ocean.jpg',
      extmetadata:{Artist:{value:'Owner'},LicenseShortName:{value:i===4?'CC BY-NC 4.0':'CC BY 4.0'},Restrictions:{value:i===2?'trademark':''}}}]}));
    return Response.json({query:{pages}});
  };
  assert.deepEqual(await articlePhotos('a full sentence with @ addresses and links',{fetchImpl}),[]);
  assert.deepEqual((await articlePhotos('Ocean',{fetchImpl})).map(p=>p.title),['File:Ocean current.jpg']);
  assert.equal(calls,2);
});

const observation = [['时段','风速（米/秒）','风向'],['清晨','7','东南'],['中午','10','东'],['傍晚','8','东北']];
function givenTable(rows, extra={}) {
  const text=rows.map(r=>r.join(' | ')).join('\n');
  const page=makePage('photo',{scene:'auto', title:'三个时段的观测记录', tables:[rows],notes:text,...extra});
  const source={blocks:[{id:2,text}]};
  const draft=choose({pages:[page],warnings:[]},source);
  return composeGeneric(draft,photos(draft)).pages[0];
}

test('an unambiguous table becomes a proportionally scaled row comparison and keeps the editable cells', async()=>{
  const p=givenTable(observation);
  assert.equal(p.variant,'bars');
  assert.equal(p.motion.origin,'auto');
  assert.deepEqual(p.series.values,[7,10,8]);
  assert.equal(p.series.metric,'风速（米/秒）');
  const spec=genericPage(p,{});
  const table=spec.elements.find(e=>e.type==='table');
  assert.deepEqual(table.rows.map(r=>r.map(c=>c.text)),observation);
  assert.ok(spec.notes.includes('风速（米/秒）'));
  const {directedScene}=await visuals();
  const draw=await directedScene(p,{},null,1);
  const start=Buffer.from(draw(0).data());
  assert.deepEqual(start,draw(1).data());
  assert.notDeepEqual(start,draw(0.56).data());
  const lengths=p.series.values.map((v,i)=>{
    const y=Math.floor(table.y+table.h*(i+1.5)/table.rows.length);
    let length=0;
    for(let x=table.x+table.w+30;x<1280;x++){
      const offset=4*(1280*y+x);
      if(start[offset+1]<183)length++;
    }
    return length;
  });
  assert.ok(lengths[1]>300,lengths.join());
  assert.ok(Math.abs(lengths[0]/lengths[1]-0.7)<0.03,lengths.join());
  assert.ok(Math.abs(lengths[2]/lengths[1]-0.8)<0.03,lengths.join());
});
test('ambiguous measures, mixed units, totals and identifiers remain ordinary tables',()=>{
  const sample=vals=>[['部门','人数'], ...vals.map((s,i)=>[['甲','乙','丙'][i],s])];
  for (const rows of [sample(['—','10','8']),sample(['3','4','-9']),sample(['4','5','6%']),
    sample(['0','0','0']),[...sample(['1','2','9']),['合计','12']],
    [['名称','编号'],['甲','22'],['乙','32'],['丙','41']],
    [['地区','收入','成本'],['甲','4','6'],['乙','6','8'],['丙','8','9']],
    [['时段','风速'],['清晨','7'],['中午','4'],['中午','6']]]) {
    assert.notEqual(givenTable(rows).variant,'bars',JSON.stringify(rows));
    assert.throws(()=>givenTable(rows,{scene:'bars'}),/原文/);
  }
  assert.equal(givenTable(sample(['0','5','20'])).variant,'bars');
});
test('a projected quantity keeps its scenario and checking never combines digits from different Word paragraphs',async()=>{
  assert.equal(editorial.keyQuantity('假设一座风电场距岸 30 公里。'),'假设 30 公里');
  assert.equal(editorial.keyQuantity('预计客户数将超过 2 万人。'),'预计超过 2 万人');
  assert.equal(editorial.keyQuantity('某地完成 7 个月巡查。假定下个阶段新增 20 万人。'),'假定 20 万人');
  const {inspectClaims,literalCount}=await import('../src/story/direction.js');
  assert.doesNotThrow(()=>inspectClaims({title:'第 2',body:'30 公里。'},'30 公里。',1));
  assert.throws(()=>inspectClaims({body:'230 公里。'},'第 2\n30 公里。',1),/230/);
  assert.equal(literalCount('假设一家商店有 24 人。'),null);
  assert.equal(literalCount('预计 24 人参加。'),null);
  assert.equal(literalCount('海上有 90 多艘船。').more,true);
});
test('an explicit offshore route carries power beneath the water and a different route stays generic',async()=>{
  const {directedScene}=await visuals();
  const p=makePage('route',{flow:['海上风机','海上升压站','海底电缆','陆上电网']});
  const generic=await directedScene(makePage('route'),{},null,0.5);
  const coast=await directedScene(p,{},null,0.5);
  const at=t=>Buffer.from(coast(t).data());
  assert.notEqual(sha256(at(0.5)),sha256(generic(0.5).data()));
  assert.deepEqual(at(0),at(1));
  const start=at(0.05),later=at(0.76);
  const changes=(x0,x1,y0,y1)=>{
    let n=0;
    for (let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){
      const i=(y*640+x)*4;
      if(Math.abs(start[i]-later[i])>22)n++;
    }
    return n;
  };
  assert.ok(changes(300,505,210,260)>60);
  assert.ok(changes(32,120,111,200)>30);
  assert.equal(changes(0,625,0,100),0);
});
test('route captions do not borrow the node cue when they share the lower third',async()=>{
  const {sceneCue}=await import('../src/story/direction.js');
  const record={flowCount:4,duration:9,phase:0.03};
  const effect=(y,w)=>sceneCue({record,scene:'word-route'},{type:'sp',bounds:{x:63,y,w}},4,{width:1280,height:720})[1];
  assert.equal(effect(532,226),'rise');
  assert.equal(effect(602,1120),'fade');
});

test('titles, captions and supporting photographs remain separate at the length limits of a review',()=>{
  const collisions=[];
  const title='海上风机把风能转化为电能之后要经过哪些步骤才能抵达岸上的电网';
  const body='海上的叶片旋转起来，风机里的发电机把机械能转化为电能。'.repeat(4).slice(0,96);
  const caption='图中所有流程与观测数字均为讲解示意，不代表任何具体电站及其实际发电量。';
  const asset={file:'test.jpg',width:1280,height:800};
  for(const kind of [...kinds,'propagation','altitude','launch','obstruction','delivery','plate','left','right','cover','closing','number','gallery','table']){
    const photo=['plate','orbit','wind','handoff','phased','laser','launch','delivery','gallery'].includes(kind);
    const page=makePage(kind,{title:['number'].includes(kind)?title.slice(0,19):title.slice(0,30),
      body:kind==='number'?body.slice(0,78):body,caption:caption.slice(0,36),hero:'约 550 公里',
      ...(kind==='table'?{table:{cells:[['原文','数量'],['记录','5']],lengths:[1,1],excerpt:true}}:{}),
      ...(['plate','left','right','cover','closing','number','gallery','table'].includes(kind)?{motion:{kind:'photo'}}:{})});
    const {elements}=genericPage(page,{asset:photo?asset:null,more:kind==='gallery'?[asset,asset]:[]});
    for (const [i,a] of elements.entries()) {
      if (a.x<0 || a.y<0 || a.x+a.w>1280 || a.y+a.h>720 || a.h<5 || a.w<5) collisions.push([kind,i,'outside']);
      for(const [j,b] of elements.entries()) {
        if(i>=j)continue;
        if(a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h)collisions.push([kind,i,j]);
      }
    }
    if(photo && kind!=='gallery')assert(elements.some(e=>e.type==='image' && e.h>=95 && e.w>=124),'photo size '+kind);
  }
  assert.deepEqual(collisions,[]);
});
test('a saved chart needs matching numbers and table position, while harmless label edits remain possible',async()=>{
  const {comparisonMatches,comparisonLayout,comparisonSeries}=await import('../src/story/comparison.js');
  const edits=structuredClone(observation);
  const saved={series:comparisonSeries(observation)};
  const box=comparisonLayout(3).table;
  const valid=(rows,bounds=box)=>comparisonMatches(saved,rows,bounds,{width:1280,height:720});
  assert(valid(edits));
  edits[1][0]='上午';
  assert(valid(edits));
  assert(!valid(edits,{...box,y:30}));
  edits[1][1]='5';
  assert(!valid(edits));
  assert(!valid(false));
});

test('a transparent intersection keeps both foreground cues moving, an occupied intersection stays in the matte',async()=>{
  const {foregroundLayers}=await import('../src/story/player.js');
  const c=createCanvas(640,360),ctx=c.getContext('2d');
  ctx.fillStyle='#75B1F3';ctx.fillRect(44,82,75,30);ctx.fillRect(160,82,50,26);
  const cues=[{x:35,y:70,w:112,h:60,at:90,duration:620},{x:145,y:70,w:90,h:60,at:1090,duration:610}];
  assert.equal((await foregroundLayers(c.toBuffer('image/png'),cues)).layers.length,2);
  ctx.fillRect(146,92,4,4);
  const group=await foregroundLayers(c.toBuffer('image/png'),cues);
  assert.equal(group.layers.length,0);
  assert.ok(group.base);
});

test('the offline presenter seeks a page without advancing, scrubs the native entrance cues, and keeps text after a loop',async()=>{
  const {runInNewContext}=await import('node:vm');
  const source=await readFile(new URL('../src/story/player.html',import.meta.url),'utf8');
  assert.match(source,/<input [^>]*id="seek"[^>]*type="range"/);
  const elements=new Map(),effects=[],videos=[],listeners={};
  let tick;
  class Element {
    style={setProperty(k,v){this[k]=v;}};children=[];classList={add(){},remove(){},toggle(){},contains(){return false;}};
    currentTime=0;duration=8;paused=true;
    append(...items){this.children.push(...items);}
    setAttribute(k,v){this[k]=v;}
    addEventListener(k,cb){this['on'+k]=cb;}
    remove(){}
    decode(){return Promise.resolve();}
    play(){this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
    animate(_,opts){const animation={currentTime:0,pause(){},finished:Promise.resolve(),effect:{getTiming:()=>opts}};effects.push(animation);return animation;}
    set src(v){if(v==='video')queueMicrotask(()=>this.onloadeddata());}
  }
  const document={
    body:new Element(),addEventListener(k,cb){listeners[k]=cb;},
    getElementById(id){if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},
    createElement(tag){const el=new Element();if(tag==='video')videos.push(el);return el;}
  };
  const slide={video:'video',label:'可回看',page:1,layers:[{x:0.25,y:0.25,w:0.5,h:0.25,at:2500,duration:920,effect:'fade'}]};
  // A hidden slide leaves a gap. #slide=2 targets the second visible
  // slide, which is slide 3 in the source presentation.
  document.getElementById('frames').textContent=JSON.stringify([slide,{...slide,page:3,label:'第三页'}]);
  runInNewContext(source.match(/<script id="controls">([\s\S]+?)<\/script>/)[1],{
    document,location:{hash:'#slide=2'},Image:Element,matchMedia:()=>({matches:false}),queueMicrotask,clearTimeout,setTimeout,
    requestAnimationFrame:cb=>{tick=cb;return 1;},cancelAnimationFrame(){}});
  await new Promise(r=>setImmediate(r));
  const slider=elements.get('seek'),video=videos[0];
  assert.equal(elements.get('chapter').textContent,'第三页');
  assert.equal(video.paused,false);
  assert.equal(Number(slider.max),8000);
  slider.value='3100';slider.oninput();
  assert(video.paused);
  assert.equal(video.currentTime,3.1);
  assert.equal(effects[0].currentTime,3100);
  elements.get('toggle').onclick();
  video.currentTime=7.98;tick();video.currentTime=0.04;tick();
  assert(effects[0].currentTime>3500);
  assert.equal(videos.length,1);
  slider.value='200';slider.oninput();
  assert.equal(effects[0].currentTime,200);
  let stopped=false;
  listeners.keydown({key:'ArrowRight',target:slider,preventDefault(){stopped=true;}});
  assert.ok(stopped && video.currentTime>0.24 && video.currentTime<0.25);
  assert.equal(videos.length,1);
});

test('restoring a complete library accounts for photos added after the original render and shared media',async()=>{
  const {needsRebudget}=await import('../src/story/video.js');
  const mb=1024*1024;
  const items=[1,2,3].map(v=>({loop:{sha256:sha256(String(v)),bytes:7*mb}}));
  assert.equal(needsRebudget(items,5*mb),false);
  assert.equal(needsRebudget(items,10*mb),true);
  assert.equal(needsRebudget([items[0],...items],5*mb),false);
});
test('two similar diagrams are both addressable after editing, with stable cover hashes on each pass',async t=>{
  const { createFrames }=await import('../src/story/video.js');
  const {stage,loop,fill}=await import('../src/story/canvas.js');
  const dir=await mkdtemp(path.join(tmpdir(),'chapter-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const page=makePage('count',{body:'公司共有 24 家门店。',phase:0.03});
  const pages=[{...page,id:1},{...page,id:2}];
  const draw=()=>{
    const {canvas,ctx}=stage(0.25);
    fill(ctx,'#ffffff');
    return loop(canvas,(c,t)=>fill(c,'#B9470A',t*1000,20,180,280));
  };
  async function write(name){
    const run={dir:path.join(dir,name),state:{},log:async()=>{}};
    await mkdir(run.dir);
    const base=await createFrames(run,pages,draw);
    return JSON.parse(await readFile(path.join(base,'index.json'))).scenes;
  }
  const trial=await write('pass-a');
  assert.notEqual(trial[0].sha256,trial[1].sha256);
  assert.deepEqual(await write('pass-b'),trial);
  assert.equal(trial[1].countLabel,'24家');
});
test('a manually edited number cannot silently reuse a conflicting number of marks',async()=>{
  const {countMatches}=await import('../src/story/direction.js');
  const record={countLabel:'90+艘'};
  assert(countMatches(record,[{text:'90+  艘'}]));
  assert(!countMatches(record,[{text:'90  艘'}]));
  assert(!countMatches(record,[{text:'80+  艘'},{text:'原来有 90+ 艘'}]));
});
