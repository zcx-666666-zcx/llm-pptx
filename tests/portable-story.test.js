import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, writeFile, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { findOffice, officeInvocation, chooseFonts } from '../src/office-command.js';
import { runOwnedProcess } from '../src/run-resources.js';
import {materializePage,style,words} from '../src/story/layout.js';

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
