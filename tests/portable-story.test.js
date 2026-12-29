import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, writeFile, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { findOffice, officeInvocation, chooseFonts } from '../src/office-command.js';
import { runOwnedProcess } from '../src/run-resources.js';
import {materializePage,style,words} from '../src/story/layout.js';
import {createCanvas} from '@napi-rs/canvas';
import {sha256} from '../src/story/document.js';

test('offline entry links only produced files, keeps real slide numbers and excludes author metadata',async t=>{
  const {writeStartPage}=await import('../src/story/outputs.js');
  const dir=await mkdtemp(path.join(tmpdir(),'演示目录-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const local=name=>path.join(dir,name);
  const nested='初稿 #1';
  await mkdir(local(nested));
  const files=['01.png','absent.png','03.png'].map(local);
  const thumbnail=createCanvas(40,30).toBuffer('image/png');
  for(const f of [files[0],files[2]])await writeFile(f,thumbnail);
  const editable=local(nested+'/static.pptx'),native=local('animated.pptx');
  for(const name of [editable,native,local('unrelated.docx')])await writeFile(name,'local');
  const label='</script><script>alert("title")</script>';
  const slides=[{number:1,title:label},{number:2,title:'Do not leak',hidden:true},{number:3,title:'End'}];
  const result={static:editable,dynamic:native,native,mode:'native',input:local('unrelated.docx'),
    warnings:[{message:'private comment'}],originalScenes:path.dirname(dir)};
  const page=await writeStartPage(dir,result,{files,slides});
  assert.equal(page,local('index.html'));
  const html=await readFile(page,'utf8');
  assert(!html.includes('Do not leak')&&!html.includes(dir)&&!html.includes('private comment'));
  assert(!html.includes('unrelated.docx')&&!html.includes(label));
  const data=JSON.parse(html.match(/<script type="application\/json" id="deck">(.*?)<\/script>/s)[1]);
  assert.equal(data.pages[0].label,label);
  assert.deepEqual(data.pages.map(p=>p.page),[1,3]);
  assert.equal(data.files.static.href,encodeURIComponent(nested)+'/static.pptx');
  assert.equal(data.files.native.href,'animated.pptx');
  assert.deepEqual(Object.keys(data.files).sort(),['native','static']);
  assert(data.pages.every(p=>p.thumb.startsWith('data:image/jpeg;base64,')));
  assert.match(html,/MITNC-1\.0/);
  const code=html.match(/<script id="controls">([\s\S]*?)<\/script>/)[1];
  const {createHash}=await import('node:crypto');
  assert(html.includes("script-src 'sha256-"+createHash('sha256').update(code.replaceAll('\r\n','\n')).digest('base64')+"'"));
  await assert.rejects(writeStartPage(dir,result,{files,slides}),{code:'EEXIST'});
  await assert.rejects(writeStartPage(dir,{static:path.resolve(dir,'../outside.pptx')},{files,slides}),/目录/);
});

test('a refreshed static deck can be browsed without video and never pretends to offer playback',async t=>{
  const {writeStartPage}=await import('../src/story/outputs.js');
  const dir=await mkdtemp(path.join(tmpdir(),'只读静稿-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const photo=path.join(dir,'still.png'),editable=path.join(dir,'refreshed.pptx');
  await writeFile(photo,createCanvas(32,18).toBuffer('image/png'));
  await writeFile(editable,'draft');
  const file=await writeStartPage(dir,{static:editable},{files:[photo]});
  const html=await readFile(file,'utf8');
  const data=JSON.parse(html.match(/<script type="application\/json" id="deck">(.*?)<\/script>/s)[1]);
  assert.equal(data.files.static.href,'refreshed.pptx');
  assert.equal(data.files.video,undefined);
  assert.equal(data.pages[0].startMs,undefined);
  assert.equal(data.pages[0].page,1);
});

test('cross-host replay keeps the original JPEG and refuses tampered inputs or visible movement',async t=>{
  const {posterSource,posterGuard,bindRecipe,checkRecipe}=await import('../src/story/posters.js');
  const dir=await mkdtemp(path.join(tmpdir(),'两机 底图-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const run={state:{warnings:[]}};
  const canvas=createCanvas(640,360),c=canvas.getContext('2d');
  const draw=(color,w)=>{
    c.fillStyle='#808080';c.fillRect(0,0,640,360);
    c.fillStyle=color;c.fillRect(0,0,w,w);
    return canvas.toBuffer('image/jpeg',94);
  };
  const before=draw('#808080',32), changed=draw('#818181',16);
  const foreign=process.platform==='win32'?'darwin-x64':'win32-x64';
  const rec={page:1,scene:'word-cover',picture:'01.jpg',phase:0,width:640,height:360,
    renderer:foreign,sha256:sha256(before)};
  const index={version:1,scenes:[rec]},recipe={version:1,pages:[{id:1,phase:0}]};
  await writeFile(path.join(dir,'01.jpg'),before);
  await writeFile(path.join(dir,'index.json'),JSON.stringify(index));
  await bindRecipe(dir,recipe);
  const saved=JSON.parse(await readFile(path.join(dir,'index.json'),'utf8'));
  assert.equal(checkRecipe(saved,recipe),true);
  assert.throws(()=>checkRecipe(saved,{...recipe,pages:[]}),/配方/);
  assert.throws(()=>checkRecipe({...saved,scenes:[{...rec,phase:.3}]},recipe),/配方/);
  assert.equal(checkRecipe(index,recipe),false);
  const verify=posterGuard(run,dir,saved,recipe);
  assert.notEqual(sha256(changed),rec.sha256);
  assert.deepEqual(await verify(1,changed,0),before);
  assert.equal(run.state.posterChecks[0].page,1);
  await assert.rejects(verify(1,draw('white',1),0),/复现/);
  await assert.rejects(verify(1,draw('#818181',640),0),/复现/);
  await assert.rejects(verify(1,before,.01),/起点/);
  await assert.rejects(posterGuard(run,dir,index,recipe)(1,changed,0),/复现/);
  const local={...index,scenes:[{...rec,renderer:posterSource}]};
  await writeFile(path.join(dir,'index.json'),JSON.stringify(local));
  await bindRecipe(dir,recipe);
  const own=JSON.parse(await readFile(path.join(dir,'index.json'),'utf8'));
  await assert.rejects(posterGuard(run,dir,own,recipe)(1,changed,0),/复现/);
  await writeFile(path.join(dir,'01.jpg'),changed);
  await assert.rejects(verify(1,before,0),/底图.*变化/);
  await assert.rejects(verify(1,changed,0),/底图.*变化/);
});

test('0.12 receives literal readable styles on dark backgrounds and does not inherit default Calibri',()=>{
  const original={background:'background',elements:[words(72,64,487,71,'离岸以后，手机连着谁？','heading','white')]};
  const literal=materializePage(original,{...style,fonts:chooseFonts({},'win32')},true);
  const run=literal.elements[0].paragraphs[0].runs[0];
  assert.equal(run.font,'Microsoft YaHei');
  assert.equal(run.bold,true);
  assert.equal(run.color,'#FFFFFF');
  assert(run.sizePt>=28 && run.sizePt<=31);
  assert.equal(literal.background,'#061120');
  assert.equal(original.elements[0].paragraphs[0].runs[0].style,'heading');
  assert.deepEqual(materializePage(original,style),original);
});

test('Windows GenOffice uses the Electron entry without shell interpolation, including spaces and metacharacters', () => {
  const launcher = String.raw`D:\Office Install\resources\cli\genoffice.cmd`;
  const env = { TEST:'keep' }, args=['slides','audit', String.raw`D:\数据 &(1) 100%\已保存的文件.pptx`];
  const invoke=officeInvocation(launcher,args,env,'win32',()=>true);
  assert.equal(invoke.command,String.raw`D:\Office Install\GenOffice.exe`);
  assert.equal(invoke.args[0],String.raw`D:\Office Install\resources\cli\genoffice.cjs`);
  assert.deepEqual(invoke.args.slice(1),args);
  assert.equal(invoke.env.ELECTRON_RUN_AS_NODE,'1');
  assert.equal(env.ELECTRON_RUN_AS_NODE,undefined);
  assert.throws(()=>officeInvocation(launcher,args,env,'win32',()=>false),/GenOffice/);
  assert.equal(officeInvocation('ffmpeg',args,env,'win32').command,'ffmpeg');
});

test('office lookup honors explicit path, installed launcher and OS-specific font support', async t=>{
  assert.equal(findOffice({env:{GENOFFICE_CLI:'custom'}}),'custom');
  const home=await mkdtemp(path.join(tmpdir(),'office path '));
  t.after(()=>rm(home,{recursive:true,force:true}));
  await mkdir(path.join(home,'.genoffice'));
  await writeFile(path.join(home,'.genoffice','launcher'),'\uFEFF'+home+'\r\n');
  const exe=path.join(home,process.platform==='win32'?'genoffice.cmd':'genoffice');
  await writeFile(exe,'');
  assert.equal(findOffice({env:{},home}),exe);
  assert.deepEqual(chooseFonts({'Simplified CJK':['Microsoft YaHei'],Latin:['Arial']}),{body:'Microsoft YaHei',title:'Microsoft YaHei',latin:'Arial'});
  assert.equal(chooseFonts({'Simplified CJK':['Noto Sans CJK SC']}).title,'Noto Sans CJK SC');
});

test('streamed CLI logs preserve Chinese characters across buffer boundaries',async()=>{
  const code="const b=Buffer.from('星链'); process.stdout.write(b.subarray(0,1));setTimeout(()=>process.stdout.write(b.subarray(1)),80)";
  const out=await runOwnedProcess(process.execPath,['-e',code]);
  assert.equal(out.stdout,'星链');
});
