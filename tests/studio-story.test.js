import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
import {link,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import JSZip from 'jszip';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createCanvas} from '@napi-rs/canvas';
import {style,words,projectLines,keepTogether,materializePage} from '../src/story/layout.js';
import {composePage,contrastChoice,textBounds} from '../src/story/composition.js';
import {exploration,difference,signalEstimate} from '../src/story/explore.js';
import {captionDraft,phrases,rehearsal,saveCaptions,validateCaptions,subtitleFile,loadCaptions} from '../src/story/captions.js';
import {portraitWindow,fitPortraitText,typesetPortrait} from '../src/story/portrait.js';
import {editorialWindow} from '../src/story/reflow.js';
import {inlineData,topicCues} from '../src/story/player.js';
import {comparisonLayout,comparisonSeries,chartSeries} from '../src/story/comparison.js';
import {routeLabels,activeLabel} from '../src/story/reflow.js';
import {countMatches} from '../src/story/direction.js';
import {audienceZip,audienceCredits} from '../src/story/audience.js';

const text=box=>box.paragraphs.flatMap(p=>p.runs.map(r=>r.text)).join('');
const temps=async fn=>{
  const root=await mkdtemp(path.join(tmpdir(),'llm-pptx-check-'));
  try{return await fn(root)}finally{await rm(root,{recursive:true,force:true})}
};

test('a real contact between two boxes is repaired by releasing unused height without changing the text',()=>{
  const example={elements:[
    words(74,343,597,246,'如果手柄只能朝一个方向转，你会选哪种机构？\n想一想，哪个零件能主动把门拉回来。','body','muted',{lineSpacingPct:117}),
    words(74,562,617,68,'让曲柄继续转，连杆就会把滑块拉回来。','label','accent1')
  ]};
  const before=structuredClone(example),result=composePage(example,style);
  assert.deepEqual(example,before);
  assert.deepEqual(result.changes,[{action:'trim',box:1,from:246,to:212}]);
  const [first,second]=result.page.elements;
  assert(textBounds(first,style).height<=first.h && first.h+first.y+7===second.y);
  assert.deepEqual(first.paragraphs,before.elements[0].paragraphs);
  assert.deepEqual(composePage(result.page,style).changes,[]);
});
test('new Chinese headings keep a single line when a saved Mac deck is opened by a fallback renderer',()=>{
  for(const [value,token,width,height,top,next,limit] of [
    ['海面上空的激光接力','title',473,79,180,281,36],
    ['下一班，追踪同一只包裹','heading',487,71,214,307,30]
  ]){
    const title=words(72,top,width,height,value,token,'white');
    const body=words(74,next,width,124,'请观察右侧的画面。','body','muted');
    const page={elements:[title,body]},saved=structuredClone(page);
    const draft=composePage(page,style);
    const [fixed,untouched]=draft.page.elements;
    const run=fixed.paragraphs[0].runs[0];
    const size=run.sizePt??style.text[run.style].sizePt;
    assert(size<=limit && size>=limit-1,value+' stays on one line with font fallback at '+size+' pt');
    assert.equal(fixed.paragraphs.length,1);
    assert.equal(text(fixed),value);
    assert.deepEqual(untouched,body);
    assert.deepEqual(page,saved);
    assert.deepEqual(composePage(draft.page,style).changes,[]);
    assert.equal(materializePage(draft.page,style,true).elements[0].paragraphs[0].runs[0].sizePt,size);
    assert(draft.changes.some(c=>c.box===1 && c.action==='font-margin'));
  }
});
test('portable title spacing leaves short labels and compound numeric callouts alone',()=>{
  const compact=words(72,64,487,80,'下一班，追踪包裹','heading','white');
  const metric=words(72,200,487,110,'550','number','accent1');
  metric.paragraphs[0].runs.push({text:' 公里',style:'unit',color:'white'});
  const original={elements:[compact,metric]};
  const draft=composePage(original,style);
  assert.deepEqual(draft.page,original);
  assert.deepEqual(draft.changes,[]);
});
test('logistics labels remain intact when a narrow column wraps before the last character',()=>{
  const message='晚上八点，包裹坐上传送带。 分拣机读出条码，决定它要去哪个装车口。 以下是虚构站点的演练数据。';
  for(const width of [411,455,487,510]){
    const result=projectLines(message,width,19);
    assert.equal(result.replaceAll('\n',''),message);
    for(const term of ['传送带','分拣机','装车口'])assert(result.includes(term),term+' at '+width);
  }
});
test('authoring never drops wording or tears numbers apart to fit headings and dense text',()=>{
  const s='把 550 公里的示意高度和原文中的轨道高度放在一起比较。';
  const proposal={elements:[words(65,100,290,74,s,'heading','white')]};
  const result=composePage(proposal,style);
  const revised=result.page.elements[0];
  assert(result.changes.some(c=>c.action==='fit'));
  assert.equal(text(revised),s);assert(revised.h<620);
  assert(revised.paragraphs.some(p=>p.runs[0].text.includes('550 公里')));
  const original='手柄转了一圈。 另一端的零件也转了一圈吗？';
  const reflow=projectLines(original,597,22);
  assert(!reflow.includes('另一\n端'));assert.equal(reflow.replaceAll('\n',''),original);
  const a=words(0,620,120,25,'很长的中文标题和数字 100,000 公里'.repeat(4),'heading','white');
  const fixed=composePage({elements:[a]},style);
  assert(fixed.warnings.length);assert.equal(text(fixed.page.elements[0]),text(a));
});
test('palette choice uses a lower percentile of the sampled area, refuses mixed unsafe backgrounds and can correct light-on-light',()=>{
  const palette=['#FFFFFF','#061120'];
  const same=contrastChoice('#FFFFFF',palette,[1,.95,.92,.8,.76,.87]);
  assert.equal(same.color,palette[1]);
  assert.equal(contrastChoice('#FFFFFF',palette,[0,1,0,1]),undefined);
  const ctx=createCanvas(640,360).getContext('2d');
  ctx.fillStyle='#fafafa';ctx.fillRect(0,0,640,360);
  const c=composePage({elements:[words(34,50,314,124,'明亮的背景','body','white')]},style,ctx.getImageData(0,0,640,360));
  assert.equal(c.changes[0].action,'contrast');
  assert(c.changes[0].estimatedBefore<1.1 && c.changes[0].estimatedAfter>14);
  assert.equal(text(c.page.elements[0]),'明亮的背景');
});

const obj=(text,y,attrs={})=>({id:String(y),type:'sp',bounds:{x:20,y,w:500,h:60},text,...attrs});
const fixture=()=>{
  const p1={number:1,objects:[obj('第一章',20,{role:'title'}),obj('迈出第一步。下一站是码头。',120),obj('秘钥',250,{reason:'隐藏对象'}),
    obj('越界文字',610,{bounds:{x:0,y:723,w:240,h:40}}),obj('不应播报的图片名',404,{type:'pic'})],
    notes:'仅供演讲者使用',steps:[{targets:['120'],delay:0,duration:700,effect:'fade'}]};
  const p2={number:2,objects:[obj('隐藏页',10)],hidden:true,steps:[]};
  const p3={number:3,objects:[obj('开始装货',10,{role:'title'}),obj('把箱子放在传送带上。',170),
    obj('沿着轨道送到终点。',330)],steps:[{targets:['170'],delay:700,duration:900,effect:'fade'},
    {targets:['330'],trigger:'withPrev',delay:4300,duration:730,effect:'fade'}]};
  const rec=(page,duration)=>({page,target:'1',record:{scene:'word-cover',phase:0,duration}});
  return {sourceSha256:'f'.repeat(64),matches:[rec(1,7),{page:2,preserved:'隐藏页'},rec(3,9)],
    plan:{size:{width:1280,height:720},slides:[p1,p2,p3]}};
};
const sample=captionDraft(fixture()).timeline;

test('audience ZIP streams only the verified filenames and the selected attribution',()=>temps(async dir=>{
  const files=['player-mobile.html','preview-mobile.mp4','preview-mobile.srt','preview-mobile.vtt','preview-vertical.mp4'];
  for(const name of files)await writeFile(path.join(dir,name),'allowed '+name);
  for(const name of ['notes.txt','story.pptx','talk.json','run-manifest.json','private.docx','rehearsal.html','.env'])
    await writeFile(path.join(dir,name),'NOT FOR VIEWERS');
  const file=path.join(dir,'source.md');
  await writeFile(file,'示意图　CC BY 4.0');
  const next=await audienceZip(dir,{vertical:true,credits:await audienceCredits(file)});
  const bytes=await readFile(next.file);
  assert.equal(next.sha256,createHash('sha256').update(bytes).digest('hex'));
  const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
  assert.deepEqual(Object.keys(zip.files).sort(),[...files,'LICENSE','CHECKSUMS.txt','README.txt','credits.txt'].sort());
  const sums=await zip.file('CHECKSUMS.txt').async('string');
  for(const name of Object.keys(zip.files)){
    const text=await zip.file(name).async('string');
    if(name!=='CHECKSUMS.txt')assert(sums.includes(createHash('sha256').update(text).digest('hex')+'  '+name));
    assert(!text.includes('NOT FOR VIEWERS'));
  }
  await writeFile(file,'file:///private/draft');
  await assert.rejects(audienceCredits(file),/本机路径/);
  await assert.rejects(audienceCredits(path.join(dir,'private.docx')),/署名文件/);
}));
test('a stale file, hard link or missing mobile render is never packaged',()=>temps(async dir=>{
  await assert.rejects(audienceZip(dir),/ENOENT/);
  await writeFile(path.join(dir,'original.txt'),'private');
  await link(path.join(dir,'original.txt'),path.join(dir,'player-mobile.html'));
  await assert.rejects(audienceZip(dir),/独立文件/);
}));

test('portrait graph follows the active observation and retains all cells or the entire slide',()=>{
  const deck=fixture(),p=deck.plan.slides[0],size=deck.plan.size;
  const rows=[['周次','订单量（件）'],['第1周','180'],['第2周','270'],['第3周','330']];
  const series=comparisonSeries(rows),m=deck.matches[0];
  m.record={scene:'word-trend',phase:.04,duration:8,series};m.table={id:'tb',rows};
  p.objects=[p.objects[0],p.objects[1],{id:'tb',type:'graphicFrame',text:rows.flat().join(' '),
    bounds:comparisonLayout(3,'trend').table},obj('订单量（件）',255),obj('第1周',570)];
  const view=portraitWindow(m,p,false,size);
  assert.equal(view.mode,'plot');
  assert.deepEqual(view.rows,rows);
  assert.deepEqual([0,.43,.86,.97].map(t=>activeLabel(view,t)),[0,1,2,0]);
  const {timeline,marks}=captionDraft(deck);
  const draft=timeline.pages[0];
  assert.deepEqual(marks[0].map(m=>m.label),['第1周 · 180','第2周 · 270','第3周 · 330','第1周 · 180']);
  for(const {atMs,label}of marks[0]){
    const frame=Math.ceil(atMs*24/1000);
    assert.equal(label,rows[1+activeLabel(view,frame/192)].join(' · '));
    if(frame)assert.notEqual(label,rows[1+activeLabel(view,(frame-1)/192)].join(' · '));
  }
  assert.equal(marks.length,2);
  assert(!JSON.stringify(timeline).includes('第1周'));
  assert(!draft.cues.some(c=>/订单量|第1周/.test(c.text)));
  const image=typesetPortrait(draft,0,3,view,0,1);
  assert.equal(image.getContext('2d').getImageData(336,404,1,1).data[3],0);
  p.objects.push(obj('补充说明',460));
  assert.equal(portraitWindow(m,p,false,size).mode,'whole-slide');
  p.objects.pop();
  rows[1][1]='400';
  assert.equal(portraitWindow(m,p,false,size).mode,'whole-slide');
});

test('time seeks, gaps, manual row comparisons and three-column mobile labels follow the saved schedule',()=>{
  const pair=[['组','计划（人）','实际（人）'],['甲','18','20'],['乙','16','16'],['丙','4','0']];
  const agenda=[['活动','开始','结束'],['选书','18:00','18:30'],['借阅','18:40','19:30'],['归还','19:30','20:00']];
  for(const [rows,kind] of [[pair,'paired'],[agenda,'agenda']]){
    const deck=fixture(),p=deck.plan.slides[0],size=deck.plan.size,m=deck.matches[0];
    const scene='word-'+kind,grid=comparisonLayout(3,kind).table;
    m.record={scene,phase:0,duration:12,series:chartSeries(rows,kind)};
    m.table={id:'tb',rows};
    p.objects=[...p.objects.slice(0,2),{id:'tb',type:'graphicFrame',text:rows.flat().join(' '),bounds:grid},
      obj(rows[1][1],255),obj(rows[3][2],256)];
    const view=portraitWindow(m,p,false,size);
    assert.equal(view.mode,'plot');
    assert.deepEqual(view.rows,rows);
    const {timeline,marks}=captionDraft(deck),draft=timeline.pages[0];
    for(const i of [-1,0,1,2])assert.equal(typesetPortrait(draft,0,3,view,0,i).height,1280);
    const portrait=typesetPortrait(draft,0,3,view,0,0).getContext('2d');
    const pixels=portrait.getImageData(90,218,540,67).data;
    const count=(from,to)=>Array.from(pixels).filter((v,i)=>i%4===3&&v>128&&
      i/4%540>=from && i/4%540<to).length;
    assert(count(0,210)>32 && count(300,540)>32,'both legend labels should be visible over the clean movie');
    assert(keepTogether('改造前 8',' 座'));
    for(const phase of [0,.37,.86]){
      const cues=topicCues({...m.record,phase},m.table,grid,size);
      assert.equal(cues.times.length,3);
      cues.times.forEach((ms,i)=>assert.equal(activeLabel({...view,phase},ms/12000),i));
    }
    const data=exploration(scene,'',m.table);
    if(kind==='agenda'){
      assert.deepEqual(data.values,[30,50,30]);
      const pause=typesetPortrait(draft,0,3,view,1,-1).getContext('2d');
      const table=pause.getImageData(43,view.top+view.display+21,627,212).data;
      let light=0;
      for(let i=0;i<table.length;i+=4)if(table[i]>165&&table[i+1]>165&&table[i+2]>155)light++;
      assert(light>300,'the table and endpoints must survive a gap without highlighting a row');
      assert.equal(difference(data,0,1),'+20 分钟');
      assert.deepEqual([.18,.27,.36,.92].map(t=>activeLabel(view,t)),[0,-1,1,2]);
      assert.deepEqual(marks[0].map(m=>m.atMs),[0,3000,4000,9000]);
      assert.match(marks[0][1].label,/空档/);
      assert.ok(draft.cues.some(c=>c.atMs===4000 && c.text.includes('借阅')));
    }else{
      assert.equal(difference(data,0,1),'+2');
      assert.equal(difference(data,4,5),'−4');
      assert.deepEqual(draft.cues.map(c=>c.atMs),[0,4000,8000]);
    }
    assert(!draft.cues.some(c=>/undefined|NaN/.test(c.text)));
    p.objects.push(obj('新增已核准的注释',418));
    assert.equal(portraitWindow(m,p,false,size).mode,'whole-slide');
  }
});

test('a complete pass through single values speaks each saved row and keeps the simulation qualifier',()=>{
  const deck=fixture(),p=deck.plan.slides[0],m=deck.matches[0];
  const rows=[['星期','到访人数'],['周一','18'],['周二','22'],['周三','32']];
  m.record={scene:'word-bars',phase:.00125,duration:8,series:comparisonSeries(rows)};
  m.table={id:'tb',rows};
  p.objects=[p.objects[0],obj('周三的模拟到访人数最多。',120),
    {id:'tb',type:'graphicFrame',text:rows.flat().join(' '),bounds:comparisonLayout(3,'bars').table},obj('到访人数',256)];
  const {timeline,marks}=captionDraft(deck),cues=timeline.pages[0].cues;
  assert.deepEqual(cues.map(c=>c.atMs),marks[0].map(m=>m.atMs));
  assert.equal(cues.length,3);
  for(const [i,c]of cues.entries()){
    assert(c.text.includes(rows[i+1][0])&&c.text.includes(rows[i+1][1])&&c.text.includes('模拟到访人数'));
  }
});

test('a schedule break shorter than one subtitle is mentioned without flashing a separate cue',()=>{
  const deck=fixture(),p=deck.plan.slides[0],m=deck.matches[0];
  const rows=[['活动','开始','结束'],['选书','18:00','18:30'],['借阅','18:30','19:10'],['自习','19:20','21:30']];
  m.record={scene:'word-agenda',phase:0,duration:12,series:chartSeries(rows,'agenda')};
  m.table={id:'tb',rows};
  p.objects=[...p.objects.slice(0,2),{id:'tb',type:'graphicFrame',text:rows.flat().join(' '),bounds:comparisonLayout(3,'agenda').table},
    obj('18:00',255),obj('21:30',256)];
  const {timeline}=captionDraft(deck);
  assert.equal(timeline.pages[0].cues.length,3);
  assert.match(timeline.pages[0].cues[1].text,/借阅.*10 分钟/);
  assert.doesNotThrow(()=>validateCaptions(timeline,timeline));
});
test('portrait route preserves the physical order, ignores hidden labels and does not dictate them twice',()=>{
  const deck=fixture(),p=deck.plan.slides[0],size=deck.plan.size;
  const m=deck.matches[0];m.record={scene:'word-route',phase:0,duration:9,flowCount:3};
  const tags=['接单','分拣','出库'].map((text,k)=>obj(text,500+k,{bounds:{x:47+480*k,y:532,w:226,h:73}}));
  p.objects=[...p.objects.slice(0,2),tags[2],tags[0],tags[1]];
  const view=portraitWindow(m,p,false,size);
  assert.equal(view.mode,'route');assert.deepEqual(view.labels,['接单','分拣','出库']);
  assert.deepEqual([.2,.5,.81].map(t=>activeLabel(view,t)),[0,1,2]);
  assert(!captionDraft(deck).timeline.pages[0].cues.some(c=>/分拣/.test(c.text)));
  assert.deepEqual(captionDraft(deck).marks[0].slice(0,3).map(m=>m.label),view.labels);
  m.record.flowLabels=view.labels;
  p.objects[1].text='先登记订单。最后核对出库数量。';
  const timed=captionDraft(deck);
  assert.deepEqual(timed.timeline.pages[0].cues.map(c=>c.text),['先登记订单。','分拣','最后核对出库数量。']);
  assert.deepEqual(timed.timeline.pages[0].cues.map(c=>c.atMs),timed.marks[0].slice(0,3).map(m=>m.atMs));
  tags[0].hidden=true;
  assert.equal(routeLabels(m.record,p,size),undefined);
  assert.equal(portraitWindow(m,p,false,size).mode,'whole-slide');
});

test('portrait inset requires a sole safe picture, a visible caption, and no ambiguous pointers',()=>{
  const m={record:{scene:'word-phased',phase:.12},target:'pic'};
  const size={width:1280,height:720};
  const picture={id:'ph',type:'pic',bounds:{x:74,y:301,w:481,h:271}};
  const p={objects:[{id:'pic',type:'pic'},obj('天线',72),picture,obj('船载天线',600)]};
  const view=portraitWindow(m,p,false,size);
  assert.equal(view.mode,'inset');
  assert.equal(view.caption,'船载天线');
  p.objects.at(-1).text='左图为天线';
  assert.equal(portraitWindow(m,p,false,size).mode,'whole-slide');
  const num={countLabel:'90+艘'},label=obj('90+ 艘',150);
  assert(countMatches(num,[label],size));
  label.bounds.x=-25;assert(!countMatches(num,[label],size));
  label.bounds.x=0;label.hidden=true;assert(!countMatches(num,[label],size));
});

test('a two-leg experiment only opens on a consistent, explicit time calculation',()=>{
  const t='约 3.7 毫秒。假设上行和下行各走 550 公里，按光速约为每秒 30 万公里计算。';
  const model=s=>exploration('word-propagation',s);
  assert.deepEqual(model(t),{kind:'signal',km:550});
  assert.deepEqual(model(t.replace('每秒 30 万公里','300000 千米/秒')),model(t));
  for(const line of [t.replace('550','650'),t.replace('3.7','2.7'),t.replace('30 万','29 万'),
    t.replace('各走','合计'),t.replace('光速','速度'),t+'另一段还有 400 公里。',t+'往返传播。']){
    assert.equal(model(line),undefined,line);
  }
  assert.equal(exploration('word-network',t),undefined);
  assert.equal(signalEstimate(550,550).ms.toFixed(1),'3.7');
  assert.deepEqual(signalEstimate(1200,300),{distance:1500,ms:5,at:.8});
});
test('a saved, comparable table reports signed differences with decimal precision and points',()=>{
  const rows=[['配送片区','订单占比'],['沿江','42.3%'],['城南','42.6%'],['城北','15.1%']];
  const m=exploration('word-share','',{rows});
  assert.equal(difference(m,0,1),'+0.3 个百分点');
  assert.equal(difference(m,1,0),'−0.3 个百分点');
  assert.equal(difference(m,0,0),'0 个百分点');
  assert.equal(difference({values:[996542000.0201,996542000.0202]},0,1),'+0.0001');
  rows[2][1]='50%';
  assert.equal(exploration('word-share','',{rows}),undefined);
  assert.equal(exploration('word-bars','',{rows}).labels[2],'城北');
  rows[1][1]='—';
  assert.equal(exploration('word-bars','',{rows}),undefined);
  assert.equal(exploration('word-trend',''),undefined);
});

test('captions use the current visible native objects and never include notes, hidden slides or off-slide content',()=>{
  assert.deepEqual(sample.pages.map(p=>p.page),[1,3]);assert.equal(sample.pages[1].startMs,7000);
  assert.equal(sample.durationMs,16000);
  assert.equal(sample.pages[1].cues[1].atMs,5000);
  const srt=subtitleFile(sample),vtt=subtitleFile(sample,true);
  assert(!/隐藏页|秘钥|越界文字|图片名|演讲者/u.test(srt));
  assert(srt.includes('00:00:12,000 --> 00:00:16,000'));
  assert(vtt.startsWith('WEBVTT\n\n00:00:00.000'));
  assert(vtt.includes('00:00:07.000 --> 00:00:12.000'));
  const changed=fixture();changed.plan.slides[0].objects[1].text='我改了这一句。';
  assert.match(subtitleFile(captionDraft(changed).timeline),/我改了这一句/);
  changed.matches[0].target=null;assert.throws(()=>captionDraft(changed),/第 1 页/);
  const partial=captionDraft(changed,{optional:true});
  assert.equal(partial.timeline,undefined);
  assert.match(partial.warnings[0].message,/静态稿/);
});

test('caption overrides bind to the current file, chapter timings and visible page order',()=>{
  const t=structuredClone(sample);
  t.pages[0].cues[1]={atMs:1350,text:'<b>拿到包裹 & 送回家</b>'};
  assert.deepEqual(validateCaptions(t,sample),t);
  assert(subtitleFile(t,true).includes('&lt;b&gt;拿到包裹 &amp; 送回家&lt;/b&gt;'));
  for(const change of [a=>a.sourceSha256='0'.repeat(64),a=>a.pages.reverse(),a=>a.pages.pop(),a=>a.pages[1].startMs++,
    a=>a.pages[0].durationMs++,a=>a.pages[0].label='旧标题',a=>a.pages[0].cues[0].atMs=1,
    a=>a.pages[0].cues[1].atMs=599,a=>a.pages[0].cues[1].atMs=6700,a=>a.pages[0].cues[0].text='\n',
    a=>a.pages[0].cues[1].text='长'.repeat(44),a=>a.pages[0].cues[1].text='分\n行',a=>a.pages[0].notes='private']){
    const invalid=structuredClone(t);change(invalid);
    assert.throws(()=>validateCaptions(invalid,sample));
  }
});
test('caption files survive a UTF-8 BOM, enforce the video clock and round-trip without exposing scripts',()=>temps(async dir=>{
  const out=await saveCaptions(dir,sample,{durationMs:16000,segments:sample.pages},{mobile:true,vertical:true});
  assert.equal(out.files.length,4);
  assert(out.files.every(f=>!f.includes('preview-vertical')));
  assert.equal(await readFile(out.files[0],'utf8'),subtitleFile(sample));
  await writeFile(out.json,'\uFEFF'+JSON.stringify(sample));
  assert.deepEqual(await loadCaptions(out.json,sample),sample);
  await assert.rejects(()=>saveCaptions(dir,sample,{durationMs:15999,segments:sample.pages}),/对齐/);
  const file=path.join(dir,'sample.png');
  await writeFile(file,createCanvas(120,90).toBuffer('image/png'));
  const timeline=structuredClone(sample);timeline.pages[0].label='</script><img onerror="oops">';
  const html=await readFile(await rehearsal(dir,timeline,{counts:{error:0,warning:0},files:[file,null,file]}),'utf8');
  const js=html.match(/<script id="editor">([\s\S]+?)<\/script>/)[1].replaceAll('\r\n','\n');
  new Script(js);
  assert(html.includes("script-src 'sha256-"+createHash('sha256').update(js).digest('base64')+"'"));
  assert(!html.includes('<img onerror=') && html.includes(inlineData(timeline)) && html.includes('MITNC-1.0'));
  assert(!html.includes(dir));
}));
test('rehearsal embeds only the matching local video and keeps authored cues independent from scene marks',()=>temps(async dir=>{
  const thumb=path.join(dir,'thumb.png');
  await writeFile(thumb,createCanvas(30,16).toBuffer('image/png'));
  const qa={counts:{error:0,warning:0},files:[thumb,null,thumb]};
  const deck=fixture();
  deck.matches[0].record={scene:'word-crank',drive:{kind:'crank'},phase:.106,duration:7};
  const {timeline,marks}=captionDraft(deck);
  assert.deepEqual(marks[0].map(m=>m.atMs),[1008,2758,4508,6258]);
  assert(!JSON.stringify(validateCaptions(timeline,sample)).includes('偏心销'));
  const bytes=Buffer.from('video bytes');
  const preview={file:path.join(dir,'preview.mp4'),bytes:bytes.length,durationMs:16000,codec:'h264',
    fps:24,audio:false,sha256:createHash('sha256').update(bytes).digest('hex')};
  await writeFile(preview.file,bytes);
  for(const change of [{file:thumb},{file:path.resolve(dir,'..','preview.mp4')},{fps:30},{durationMs:10100},{audio:true},
    {sha256:'1'.repeat(64)},{bytes:2}]){
    await assert.rejects(rehearsal(dir,timeline,qa,{preview:{...preview,...change}}),/排练影片/);
  }
  const html=await readFile(await rehearsal(dir,timeline,qa,{marks,preview}),'utf8');
  assert(html.includes('data:video/mp4;base64,'+bytes.toString('base64')) && !html.includes(dir));
  assert(html.includes('media-src data:') && html.includes('偏心销') && html.includes('取此刻'));
}));
test('Chinese compound terms and quantity ranges stay intact on a narrow caption track',()=>{
  for(const [a,b] of [['邮','轮'],['蓝色链','路'],['称重和装','车'],['90 ','多艘'],['90 多','艘'],['走','完']])
    assert(keepTogether(a,b));
  const ctx=createCanvas(720,20).getContext('2d');
  for(const [line,term]of [['最后，沿蓝色链路传回地面。','链路'],['旗下 90 多艘邮轮已部署星链。','邮轮'],
    ['我们把称重和装车分开排队。','装车'],['再跟一只包裹走完同样的流程。','走完']]){
    const {lines}=fitPortraitText(ctx,line,{maxSize:46,maxLines:4});
    assert(lines.some(s=>s.includes(term)));
    assert.equal(lines.join('').replaceAll(' ',''),line.replaceAll(' ',''));
  }
});
test('automatic cues prefer a spoken pause, omit duplicate diagram labels and keep standalone values',()=>{
  const words=phrases('2019 年 5 月，SpaceX 发射了首批 60 颗星链卫星。');
  assert.equal(words.length,2);
  assert.equal(words[0],'2019 年 5 月，');
  assert(words[1].endsWith('星链卫星。'));
  const deck=fixture(),page=deck.plan.slides[0];
  page.objects.push(obj('码头',350),obj('约 3.7 毫秒',480));
  const {cues}=captionDraft(deck).timeline.pages[0];
  assert(!cues.some(c=>c.text==='码头'));
  assert(cues.some(c=>c.text==='约 3.7 毫秒'));
});
test('portrait framing follows verified text, source page and photo side, never a pasted annotation',()=>{
 const size={width:1280,height:720};
 const bg={type:'pic',id:'3',bounds:{x:0,y:0,w:1280,h:720}};
 const note=(id,text,x,y)=>({id,type:'sp',text,bounds:{x,y,w:480,h:73}});
 for(const variant of ['water','solar','wind','circuit','brew','right','left','plate','cover','closing']){
  const record={page:4,scene:'word-'+variant,phase:.24,duration:8};
  const match={target:'3',record};
  const x=variant==='right'?654:72;
  const page={objects:[bg,note('4','Keep\ntogether',x,155),note('5','Another line',x+2,295)]};
  if(variant==='plate')page.objects.push({type:'pic',id:'6',bounds:{x:598,y:0,w:682,h:720}});
  const photo=['right','left','plate','cover','closing'].includes(variant);
  const entry={id:4,variant,scene:record.scene,phase:.24,duration:8,title:'Keep together',body:'Another line',theme:photo?'warm':undefined};
  const recipe={version:1,pages:[entry],art:{4:'a'.repeat(64)+'.bin'}};
  const view=editorialWindow(match,page,size,recipe);
  assert.equal(view.mode,photo?'photograph':'principle',variant);
  assert.equal(Boolean(view.warm),photo||variant==='brew');
  assert.equal(Boolean(view.composite),variant==='plate');
  const [a,b,w,h]=view.box;
  assert.equal(a===0,variant==='right');
  assert(a+w<=1280 && b+h<=720 && view.display>=600 && view.top>=192 && view.top+view.display<=966);
  assert.equal(editorialWindow(match,page,size,{}),undefined);
  assert.equal(editorialWindow(match,page,size,{...recipe,pages:[{...entry,id:1}]}),undefined);
  for(const extra of [note('7','Source',100,612),{id:'8',type:'pic'},{id:'9',type:'graphicFrame'}])
   assert.equal(editorialWindow(match,{objects:[...page.objects,extra]},size,recipe),undefined);
  const edit=structuredClone(page);
  edit.objects[2].text='Corrections';
  assert.equal(editorialWindow(match,edit,size,recipe),undefined);
  if(photo)assert.equal(editorialWindow(match,page,size,{...recipe,art:{}}),undefined);
  if(variant==='plate'){
   page.objects.at(-1).bounds.x=570;
   assert.equal(editorialWindow(match,page,size,recipe),undefined);
  }
 }
});

test('short cues keep quantities, while portrait crops keep the apparatus and full slides preserve tables and pictures',()=>{
  const text='如果将这次飞行中的轨道高度调整到 550 公里，就能继续比较相同条件下的传播时间。';
  assert(phrases(text,20).some(t=>t.includes('550 公里')));
  const frame={target:'3',record:{drive:{kind:'gears'}}},page={objects:[{id:'3',type:'pic'},obj('齿轮',40)]};
  const win=portraitWindow(frame,page);
  assert.equal(win.mode,'mechanism');
  assert(win.box[0]+win.box[2]===1280);
  assert.equal(portraitWindow(frame,{objects:[...page.objects,{type:'graphicFrame'}]}).mode,'whole-slide');
  assert.equal(portraitWindow(frame,{objects:[...page.objects,{type:'pic',id:'88'}]}).mode,'whole-slide');
  assert.equal(portraitWindow(frame,{objects:[...page.objects,{type:'sp',id:'90'}]}).mode,'whole-slide');
  for(const kind of ['orbit','laser','altitude','phased','handoff','propagation','network','obstruction']){
    const focus=portraitWindow({target:'3',record:{scene:'word-'+kind}},page);
    const [x,y,w,h]=focus.box;
    assert.equal(focus.mode,'detail');
    assert(x>=0 && x+w<=1280 && y>=0 && y+h<=720);
    assert(focus.top>=200 && focus.top+focus.display<927);
    assert.equal(focus.display%2,0);
  }
  assert.equal(portraitWindow({record:{scene:'word-share'}},page).mode,'whole-slide');
  const c=createCanvas(720,1280).getContext('2d');
  if(process.platform==='darwin'||process.platform==='win32'){
    const label=fitPortraitText(c,'SpaceX 发射了首批 60 颗星链卫星。',{maxSize:46});
    assert(!/首\n批|星\n链|60\n颗/u.test(label.lines.join('\n')));
  }
  const lines=fitPortraitText(c,'A journey through time, a second at a time.').lines;
  assert(lines.every(t=>c.measureText(t).width<=612));
  const image=typesetPortrait({label:'Steps',cues:[{text:'A short caption'}]},2,8,win,0);
  assert.equal(image.width,720);assert.equal(image.height,1280);
  assert.equal(image.getContext('2d').getImageData(360,520,1,1).data[3],0);
});

// Saving in WPS rewrites the package even when a page looks identical.
// Previous speaker text is allowed back into the film only on a unique,
// verified page. The author can separately review a renamed heading.
function talkRevision(){
  const deck=fixture();
  deck.matches[0].record.sha256='1'.repeat(64);
  deck.matches[2].record.sha256='3'.repeat(64);
  const draft=captionDraft(deck).timeline;
  const before={deck,timeline:draft,frames:['a'.repeat(64),null,'c'.repeat(64)]};
  const after=structuredClone(before);
  after.timeline.sourceSha256=after.deck.sourceSha256='e'.repeat(64);
  before.timeline.pages[0].cues=[{atMs:0,text:'先看金色轨迹。'},{atMs:5750,text:'左侧接手。'}];
  before.timeline.pages[1].cues=[{atMs:0,text:'原先的 12 个座位。'}];
  return {before,after};
}
test('a WPS title edit keeps exact speaker timing elsewhere, offers the old page only in the local editor',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  const {before,after}=talkRevision();
  after.deck.plan.slides[2].objects[0].text='今天怎样装货？';
  after.frames[2]='d'.repeat(64);
  after.timeline=captionDraft(after.deck).timeline;
  const original=structuredClone(after);
  const {timeline,review,alternatives}=carryCaptions(before,after);
  assert.deepEqual(after,original);
  assert.deepEqual(validateCaptions(timeline,after.timeline),timeline);
  assert.equal(timeline.pages[1].label,'今天怎样装货？');
  assert.deepEqual(timeline.pages[0].cues,before.timeline.pages[0].cues);
  assert.deepEqual(timeline.pages[1].cues,after.timeline.pages[1].cues);
  assert.deepEqual(alternatives,[null,{label:'开始装货',cues:before.timeline.pages[1].cues}]);
  assert.equal(JSON.stringify({timeline,review}).includes('原先的 12 个座位'),false);
  assert.deepEqual(review.counts,{kept:1,keptCues:2,drafted:1,moved:0,unmatchedBefore:0});
  assert.deepEqual(review.pages.map(x=>[x.page,x.from,x.reason]),[[1,1,'same'],[3,3,'title']]);
  timeline.pages[0].cues[0].text='后来新写的。';
  assert.equal(before.timeline.pages[0].cues[0].text,'先看金色轨迹。');
});
test('new page numbers never replace background matching, and old absolute start times never survive a move',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  const {before,after}=talkRevision();
  after.frames.reverse();
  after.deck.plan.slides.reverse().forEach((p,i)=>p.number=i+1);
  after.deck.matches.reverse().forEach((m,i)=>m.page=i+1);
  after.timeline=captionDraft(after.deck).timeline;
  const {timeline,review}=carryCaptions(before,after);
  assert.deepEqual(timeline.pages.map(p=>p.startMs),[0,9000]);
  assert.deepEqual(timeline.pages.map(p=>p.cues),before.timeline.pages.slice().reverse().map(p=>p.cues));
  assert.deepEqual(review.pages.map(p=>[p.page,p.from]),[[1,3],[3,1]]);
  assert.equal(review.counts.moved,2);
  assert.equal(review.counts.kept,2);
  assert.equal(JSON.stringify(timeline).includes('隐藏页'),false);
});
test('rehearsal rejects silent carry for new values, changed artwork, ambiguous images, moved cues and unsupported content',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  for (const edit of [
    (a,b)=>b.frames[2]='7'.repeat(64),
    (a,b)=>b.deck.plan.slides[2].objects[1].text='把新货物送到终点。',
    (a,b)=>b.deck.plan.slides[2].steps[0].delay++,
    (a,b)=>b.deck.matches[2].record.sha256='4'.repeat(64),
    (a,b)=>b.deck.matches[2].record.phase=.4,
    (a,b)=>b.deck.matches[2].record.renderer='changed',
    (a,b)=>{a.deck.matches[2].record.clip={sha256:'a'.repeat(64)};b.deck.matches[2].record.clip={sha256:'b'.repeat(64)};},
    (a,b)=>{b.deck.matches[2].record.duration=8;b.timeline=captionDraft(b.deck).timeline;},
    (a,b)=>{b.deck.matches[2].table={rows:[['座位'],['14']]};},
    (a,b)=>{a.deck.matches[0].record.sha256=a.deck.matches[2].record.sha256;},
    (a,b)=>{b.deck.matches[0].record.sha256=b.deck.matches[2].record.sha256;},
    (a,b)=>{const p=b.deck.plan.slides[2];p.objects[0].text='新标题';p.objects[2].text='第二处改动。';b.timeline=captionDraft(b.deck).timeline;}
  ]){
    const {before,after}=talkRevision();
    edit(before,after);
    const {timeline,review,alternatives}=carryCaptions(before,after);
    assert.deepEqual(timeline.pages[1].cues,after.timeline.pages[1].cues,edit.toString());
    assert.equal(alternatives[1],null,edit.toString());
    assert.notEqual(review.pages[1].reason,'same');
    assert(!JSON.stringify({timeline,review,alternatives}).includes('原先的 12 个座位'));
  }
});
test('a first render can use static rehearsal cues but losing a verified movie forces a fresh review',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  const {before,after}=talkRevision();
  const clip={sha256:'f'.repeat(64)};
  after.deck.matches[0].record.clip=clip;
  before.deck.matches[2].record.clip=clip;
  const {timeline,review,alternatives}=carryCaptions(before,after);
  assert.equal(review.pages[0].reason,'same');
  assert.deepEqual(timeline.pages[0].cues,before.timeline.pages[0].cues);
  assert.equal(review.pages[1].reason,'timing');
  assert.deepEqual(timeline.pages[1].cues,after.timeline.pages[1].cues);
  assert.equal(alternatives[1],null);
});

test('captions cannot migrate across an invalid binding, missing render or invalid timeline',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  for(const edit of [
    a=>a.deck.matches[0].record.clip={sha256:'bad'},
    a=>a.timeline.sourceSha256='b'.repeat(64),
    a=>a.frames[0]=null,
    a=>a.timeline.pages[0].cues[1].atMs=100,
    a=>a.timeline.pages[0].label='假标题',
    (a,b)=>b.timeline.pages.pop()
  ]){
    const {before,after}=talkRevision();
    edit(before,after);
    assert.throws(()=>carryCaptions(before,after),/讲稿|渲染|页序|首句|毫秒|标题|影片指纹/);
  }
});

test('only the local rehearsal editor contains the old title option, never a hidden page or executable speaker text',()=>temps(async dir=>{
  const {before,after}=talkRevision();
  before.timeline.pages[1].cues[0].text='</script><img onerror="oops">';
  after.deck.plan.slides[2].objects[0].text='新装货标题';
  after.timeline=captionDraft(after.deck).timeline;
  const {carryCaptions}=await import('../src/story/carry.js');
  const {timeline,review,alternatives}=carryCaptions(before,after);
  const thumb=path.join(dir,'thumb.png');
  await writeFile(thumb,createCanvas(320,180).toBuffer('image/png'));
  const html=await readFile(await rehearsal(dir,timeline,{counts:{error:0,warning:0},files:[thumb,null,thumb]},
    {carry:{review,alternatives}}),'utf8');
  const data=JSON.parse(html.match(/<script id="payload" type="application\/json">([\s\S]+?)<\/script>/)[1]);
  assert.deepEqual(data.carry,{review,alternatives});
  assert(!html.includes('<img onerror=')&&!html.includes('仅供演讲者使用')&&!html.includes(dir));
  assert(!subtitleFile(timeline).includes('onerror'));
  assert(!JSON.stringify(data.timeline).includes('onerror'));
  const script=html.match(/<script id="editor">([\s\S]+?)<\/script>/)[1].replaceAll('\r\n','\n');
  new Script(script);
  assert(html.includes("script-src 'sha256-"+createHash('sha256').update(script).digest('base64')+"'"));
}));

test('a renamed page with identical wording and cue offsets has no redundant restore button',async()=>{
  const {carryCaptions}=await import('../src/story/carry.js');
  const {before,after}=talkRevision();
  before.timeline.pages[1].cues=structuredClone(after.timeline.pages[1].cues);
  after.deck.plan.slides[2].objects[0].text='今天怎样装货？';
  after.timeline=captionDraft(after.deck).timeline;
  const {timeline,review,alternatives}=carryCaptions(before,after);
  assert.equal(review.pages[1].reason,'titleSame');
  assert.equal(alternatives[1],null);
  assert.equal(timeline.pages[1].label,'今天怎样装货？');
  assert.equal(timeline.sourceSha256,after.deck.sourceSha256);
});
