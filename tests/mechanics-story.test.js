import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createCanvas} from '@napi-rs/canvas';
import {Script} from 'node:vm';
import {createHash} from 'node:crypto';
import {drivePose,createDrive} from '../src/story/drive.js';
import {driveFor,mechanism,mechanismMatches} from '../src/story/mechanics.js';
import {extractWordStory,draftFromWord} from '../src/story/document.js';
import {applyModelReview,planMotion} from '../src/story/editorial.js';
import {sceneCue,pickMotion} from '../src/story/direction.js';
import {artworkPlan} from '../src/story/artwork.js';
import {playerTemplate,topicCues,pageLabel} from '../src/story/player.js';

const root=new URL('../examples/mechanics/',import.meta.url);
const raw=await extractWordStory(await readFile(new URL('mechanics.docx',root)));
const script=JSON.parse(await readFile(new URL('review.json',root)));
const example=planMotion(draftFromWord(raw),raw);
const pages=example.pages;
const near=(a,b,eps=1e-8)=>assert(Math.abs(a-b)<eps,`${a} != ${b}`);
const tau=2*Math.PI;

test('mechanical evidence selects the four scenes in both extractive and reviewed versions',async()=>{
  const reviewed=planMotion(applyModelReview(raw,script),raw);
  const photos=JSON.parse(await readFile(new URL('illustrations/brief.json',root)));
  for (const draft of [example,reviewed]){
    assert.deepEqual(draft.pages.map(p=>p.motion.kind),['photo','gears','belt','rack','crank','photo']);
    assert.deepEqual(artworkPlan(draft).tasks.map(t=>t.identity),photos.tasks.map(t=>t.identity));
  }
  assert.equal(photos.sourceSha256,raw.sha256);
});

test('unsubstantiated mechanics, unsupported ratios and changed dimensions stay out of the animation',()=>{
  const p=pages[1],text=p.body;
  const drive=driveFor(p);
  assert.deepEqual(drive,{kind:'gears',a:20,b:40});
  assert.deepEqual(mechanism('24 齿的外齿轮和 36 齿的外齿轮反向转动'),{kind:'gears',a:24,b:36});
  assert.deepEqual(mechanism('External gears with 18 teeth and 36 teeth turn in opposite directions.'),{kind:'gears',a:18,b:36});
  for(const invalid of [text.replace('40','42'),text.replace('20','12'),text.replace('外啮合','内啮合'), '这像齿轮。','不涉及皮带传动',
    '不交叉的皮带有时打滑，两个带轮同向转动。','曲柄连杆机构不使用滑块，也没有往复运动。','两齿轮外啮合但不采用反向驱动。',
    '齿轮顺时针旋转使齿条向右直线移动，反转时向左。','这是一组行星齿轮，包含外啮合及反向传动。']) {
    assert.equal(mechanism(invalid),undefined,invalid);
  }
  assert.equal(pickMotion(p,'只讨论门把手').kind,'photo');
  assert.throws(()=>pickMotion({...p,scene:'gears'},'只讨论门把手'),/原文/);
  assert.equal(pickMotion({...p,body:p.body.replace('20','22')},text).kind,'photo');
  const record={scene:'word-gears',drive};
  assert(mechanismMatches(record,[{type:'sp',text}]));
  assert(!mechanismMatches(record,[{type:'sp',text,reason:'隐藏对象'}]));
  assert(!mechanismMatches(record,[{type:'sp',text,bounds:{x:40,y:730,w:650,h:48}}],{width:1280,height:720}));
  for(const conflict of ['大轮顺时针转。','右轮顺时针转。','转速相同。','传动比为 3:1。','大轮转三圈。']){
    assert(!mechanismMatches(record,[{type:'sp',text},{type:'sp',text:conflict}]),conflict);
  }
  const suggest='外啮合齿轮反向转动。';
  assert(mechanism(suggest).illustrative);
  assert(!mechanismMatches(record,[{type:'sp',text:suggest}]));
  assert.equal(mechanism(suggest+'小齿轮逆时针转。'),undefined);
  assert(!mechanismMatches(record,[{type:'sp',text:text.replace('40','60')}]));
  assert(!mechanismMatches({...record,drive:undefined},[{type:'sp',text}]));
  assert.throws(()=>drivePose({kind:'gears',a:18,b:1e7},.2),/参数/);
});

test('pitch circles conserve arc length, mesh without phase drift and keep a constant centre distance',()=>{
  for(const [a,b] of [[20,40],[24,36],[18,18],[24,32]]){
    for(let i=-75;i<420;i++){
      const p=drivePose({kind:'gears',a,b},i/333);
      near(p.left*p.angle,-p.right*p.driven);
      near(p.left+p.right,Math.hypot(p.input[0]-p.output[0],p.input[1]-p.output[1]));
      near((p.gearA-p.heading)*a+(p.gearB-p.heading-Math.PI)*b,Math.PI);
    }
  }
  const p=drivePose(driveFor(pages[1]),.5);
  near(p.angle,tau);near(p.driven,-Math.PI);
});
test('marked belt follows tangents and circular arcs without a speed jump or slip in each framing',()=>{
  for(const wide of [true,false]){
    const d={kind:'belt',wide};
    const N=1200;
    let old=drivePose(d,0);
    for(let i=1;i<=N;i++){
      const s=drivePose(d,i/N);
      const distance=Math.hypot(s.point[0]-old.point[0],s.point[1]-old.point[1]);
      near(distance,tau*s.turns*s.radius/N,.00003);
      near(s.arc,s.angle*s.radius);near(s.driven,s.angle);
      old=s;
    }
    const p=drivePose(d,wide?1/3:.25);
    near(p.point[0],p.distance);near(p.point[1],-p.radius);
  }
});
test('rack and linkage remain constrained over rotations, reverse scrubs and the end points',()=>{
  const rack={kind:'rack'},crank={kind:'crank'};
  for(let i=450;i>=-250;i--){
    const r=drivePose(rack,i/240),p=drivePose(crank,i/240);
    near(r.radius*r.angle,-r.shift);
    assert(Math.abs(r.shift)<=92);
    near(Math.hypot(p.pin[0]-p.input[0],p.pin[1]-p.input[1]),p.radius);
    near(Math.hypot(p.pin[0]-p.slide,p.pin[1]-p.output[1]),p.rod);
    near(p.output[1],p.input[1]);
    const delta=1e-6;
    near((drivePose(crank,i/240+delta).slide-drivePose(crank,i/240-delta).slide)/(2*delta*tau),p.velocity,1e-6);
  }
  for(const t of [0,.5])near(drivePose(crank,t).velocity,0);
});

test('each drawn mechanism loops exactly and has a reproducible pose after arbitrary seeks',()=>{
  for(const p of pages.slice(1,5)){
    const paint=createDrive(driveFor(p),()=>createCanvas(480,270));
    const digest=t=>createHash('sha256').update(paint(t).data()).digest('hex');
    const initial=digest(0),half=digest(.375);
    assert.notEqual(initial,half);assert.equal(digest(1),initial);
    assert.equal(digest(-.625),half);
  }
});
test('manual-view code is CSP-bound and the cue clock is derived from the saved phase',async()=>{
  const [head,tail]=await playerTemplate(true,true,true);
  const js=(head+'[]'+tail).match(/<script id="controls">([\s\S]+?)<\/script>/)[1].replaceAll('\r\n','\n');
  new Script(js);assert.match(js,/function createHandwheel\(/);
  assert(head.includes(createHash('sha256').update(js).digest('base64')));
  for(const p of pages.slice(1,5)) {
    const drive=driveFor(p);
    const record={drive,duration:p.motion.seconds,phase:.103,scene:'word-'+drive.kind};
    const cues=topicCues(record);
    assert.equal(cues.times.length,cues.labels.length);
    assert(cues.times.every(t=>t>=0&&t<record.duration*1000));
    const pose=drivePose(drive,record.phase+cues.times[1]/(record.duration*1000));
    if(drive.kind==='gears')near(pose.angle,Math.PI);
    if(drive.kind==='belt')near(pose.point[0],pose.distance);
    if(drive.kind==='crank')near(pose.pin[1]-pose.input[1],pose.radius);
    if(drive.kind==='rack')near(pose.shift,0);
    const last=sceneCue({scene:record.scene,record},{type:'sp',bounds:{x:40,y:80}},3,{width:1280,height:720});
    assert(last[0]>=2000&&last[0]+last[2]<record.duration*1000);
  }
});
test('starlink cue times land on the measured beam, handoff, and mast occlusion',()=>{
  const turn=(n,i,phase=.2325)=>{
    const cues=topicCues({scene:'word-'+n,duration:9,phase});
    return (phase+cues.times[i]/9000)%1;
  };
  near(turn('handoff',1),.5,.001);
  near(Math.sin(turn('phased',1)*tau+.46),0,.002);
  assert(Math.sin(turn('phased',0)*tau+.46)>.99 && Math.sin(turn('phased',2)*tau+.46)<-.99);
  for(const [i,blocked] of [false,false,true].entries()){
    const x=509+turn('obstruction',i)*876,y=162+(x-905)**2/2130;
    assert.equal(x>967 && 503+(y-503)*(967-774)/(x-774)>=223,blocked);
  }
  for(const n of ['altitude','propagation','laser','network','delivery'])
    assert(topicCues({scene:'word-'+n,duration:8,phase:.09}).labels.length>=3);
});
test('native subject labels above or beside an editable headline do not replace the chapter title',()=>{
  const objects=[['皮带 · 传递距离',50,70],['隔开两根轴',126,97],['用一条不交叉的皮带',63,45]]
    .map(([text,y,h],i)=>({text,id:String(i),type:'sp',bounds:{x:0,y,w:450,h}}));
  assert.equal(pageLabel({objects},{width:1280,height:720},{drive:{kind:'belt'}}),'隔开两根轴');
});
