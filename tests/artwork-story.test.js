import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFile,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {extractWordStory,draftFromWord,sha256} from '../src/story/document.js';
import {planMotion,composeGeneric} from '../src/story/editorial.js';
import {artworkPlan,generatedArt} from '../src/story/artwork.js';
import {brewState} from '../src/story/brew.js';
import {directedScene} from '../src/story/visuals.js';
import {photoScene} from '../src/story/canvas.js';
import {topicCues} from '../src/story/player.js';
import {pickMotion} from '../src/story/direction.js';
import {sourceGuide} from '../src/story/sources.js';

const coffee=fileURLToPath(new URL('../examples/coffee/',import.meta.url));
const source=await extractWordStory(await readFile(path.join(coffee,'coffee.docx')));
const original=planMotion(draftFromWord(source),source);
const folder=path.join(coffee,'illustrations');
const copyBrief=async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'artwork-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(path.join(dir,'brief.json'),JSON.stringify(artworkPlan(original)));
  return dir;
};

test('the offline photo essay requests four compositions and reserves its cutaway',async()=>{
  const brief=artworkPlan(original);
  assert.deepEqual(brief.tasks.map(t=>t.page),[1,2,3,5]);
  assert.match(brief.tasks[0].prompt,/16:9/);
  assert.match(brief.tasks[1].prompt,/1:1/);
  assert.match(brief.tasks[2].prompt,/靠左/);
  assert.equal(new Set(brief.tasks.map(t=>t.identity)).size,4);
  const {selected,warnings}=await generatedArt(original,folder);
  assert.equal(selected.size,4);assert.deepEqual(warnings,[]);
  const photos={records:original.pages.map(p=>({asset:selected.get(p.id),more:[]})),warnings};
  const visual=composeGeneric(original,photos);
  assert.deepEqual(visual.pages.map(p=>p.variant),['cover','plate','right','brew','closing']);
  const guide=sourceGuide(visual,Object.fromEntries(selected));
  assert.equal(guide.match(/OpenAI Image/g).length,4);assert(!guide.includes(folder));
});

test('weather stays inside a reviewed region, follows its fingerprinted image and returns to the same frame',async t=>{
  const dir=await copyBrief(t),list=artworkPlan(original);
  const pic=path.join(folder,'01.png'),task=list.tasks[0],data=await readFile(pic);
  await copyFile(pic,path.join(dir,'01.png'));
  const apply=async()=>{await writeFile(path.join(dir,'brief.json'),JSON.stringify(list));return generatedArt(original,dir);};
  const area=[.48,.03,.46,.78];
  task.weather={kind:'rain',area};
  await assert.rejects(apply(),/sha256/);
  task.sha256=sha256(data);
  for(const weather of [{kind:'rain',area:[0,.5,1,.6]},{kind:'rain',area,lights:Array(8).fill([.4,.2])},
    {kind:'rain',area,file:'hidden.txt'},{kind:'glass',area,water:area},{kind:'magic',area}]){
    task.weather=weather;
    await assert.rejects(apply(),/天气/);
  }
  for(const kind of ['rain','glass']){
    task.weather={kind,area,...(kind==='rain'?{water:[.55,.71,.3,.08]}:{})};
    const {selected,warnings}=await apply();
    const photos={records:original.pages.map(p=>({asset:selected.get(p.id),more:[]})),warnings};
    const p=composeGeneric(original,photos).pages[0];
    assert.equal(p.weather.kind,kind);
    const draw=await photoScene(p,pic,.5);
    const sample=t=>Buffer.from(draw(t).data());
    const frame=sample(.125),second=sample(.46);
    assert.deepEqual(frame,sample(1.125));
    let changed=0;
    for(let i=0;i<frame.length;i+=4){
      const x=(i/4)%640;
      if(x<260)assert.equal(frame[i],second[i]);
      else if(Math.abs(frame[i]-second[i])>9)changed++;
    }
    assert(changed>180,'visible drops must move in the region');
  }
});

test('changing the Word source, page order or artwork requires a new match',async t=>{
  const other={...original,sourceSha256:'0'.repeat(64)};
  await assert.rejects(generatedArt(other,folder),/不一致/);
  const edited=structuredClone(original);edited.pages[1].body+='新内容';
  await assert.rejects(generatedArt(edited,folder),/不一致/);
  const dir=await copyBrief(t),list=artworkPlan(original);
  list.tasks[0].filename='../01.png';
  await writeFile(path.join(dir,'brief.json'),JSON.stringify(list));
  await assert.rejects(generatedArt(original,dir),/不一致/);
  await copyFile(path.join(folder,'brief.json'),path.join(dir,'brief.json'));
  await copyFile(path.join(folder,'03.png'),path.join(dir,'01.png'));
  await assert.rejects(generatedArt(original,dir),/已变化/);
});

test('one missing illustration can fall back and a wrong page number cannot be silently loaded',async t=>{
  const dir=await copyBrief(t);
  await assert.rejects(generatedArt(original,dir),/未找到/);
  await copyFile(path.join(folder,'01.png'),path.join(dir,'01.PNG'));
  const {selected,warnings}=await generatedArt(original,dir);
  assert.equal(selected.get(1).origin,'generated');
  assert.equal(warnings.length,3);
  await writeFile(path.join(dir,'04.jpg'),'x');
  await assert.rejects(generatedArt(original,dir),/未匹配/);
  await writeFile(path.join(dir,'01.jpg'),'x');
  await assert.rejects(generatedArt(original,dir),/只允许/);
});

test('an image symlink cannot point the brief at another directory',{skip:process.platform==='win32'},async t=>{
  const dir=await copyBrief(t);
  await symlink(path.join(folder,'01.png'),path.join(dir,'01.png'));
  await assert.rejects(generatedArt(original,dir),/普通图片/);
});

test('pour over requires real filter and flow evidence, and liquid reaches the cup after the grounds',async()=>{
  const p=original.pages[3];
  assert.equal(p.motion.kind,'brew');
  assert.equal(pickMotion(p,'咖啡粉倒在桌上。').kind,'photo');
  assert.equal(pickMotion(p,'这次手冲咖啡粉没有使用滤纸。热水滴入壶里。').kind,'photo');
  const start=brewState(.07),middle=brewState(.25),end=brewState(.524);
  assert.ok(start.pour>0 && start.wet<.1 && start.drops.every(d=>d.y===388));
  assert.ok(middle.wet>.5 && middle.drops.every(d=>d.y===388));
  assert.ok(end.drops.some(d=>d.y>388&&d.y<536));
  const render=await directedScene({...p,variant:'brew'},{},null,.4);
  const hash=t=>sha256(render(t).data());
  assert.equal(hash(0),hash(1));
  assert.equal(new Set([.09,.25,.48,.62,.90].map(hash)).size,5);
});

test('photo motion leaves the original still intact and returns to frame zero',async()=>{
  for(const variant of ['plate','cover','right']){
    const paint=await photoScene({...original.pages[0],variant,theme:'warm'},path.join(folder,'01.png'),.42);
    const hash=t=>sha256(paint(t).data());
    const first=hash(0);
    assert.notEqual(first,hash(.37));assert.equal(first,hash(1));
  }
});

test('step buttons follow recorded duration and phase without a table',()=>{
  const base={duration:9,phase:.43};
  for(const [scene,count] of [['word-brew',3],['word-route',4]]){
    const cues=topicCues({...base,scene,flowCount:4});
    assert.equal(cues.kind,'steps');
    assert.equal(cues.labels.length,count);
    const times=cues.times.map(t=>(base.phase+t/9000)%1);
    assert.deepEqual([...times].sort((a,b)=>a-b),times);
  }
  assert.equal(topicCues({...base,scene:'word-trend'},{rows:[['a'],['b']]},{},{}),undefined);
});
