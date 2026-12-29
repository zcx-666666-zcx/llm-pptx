import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,mkdir,stat,symlink,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
const resources = await import('../src/run-resources.js').catch(()=>({}));
const cleanup = await import('../src/artifact-cleanup.js').catch(()=>({}));
const hash=s=>createHash('sha256').update(s).digest('hex');
test('build lock rejects another process and releases only its own lock on failure',async()=>{
 assert.equal(typeof resources.withBuildLock,'function');
 const root=await mkdtemp(path.join(os.tmpdir(),'pptx-lock-'));
 await resources.withBuildLock(root,async()=>{
   await assert.rejects(resources.withBuildLock(root,async()=>{}),/构建锁/);
   const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');
   await assert.rejects(promisify(execFile)(process.execPath,['--input-type=module','-e',`import {withBuildLock} from ${JSON.stringify(new URL('../src/run-resources.js',import.meta.url).href)}; await withBuildLock(${JSON.stringify(root)},async()=>{});`]),/构建锁/);
 });
 await assert.rejects(resources.withBuildLock(root,async()=>{throw Error('fixture');}),/fixture/);
 await resources.withBuildLock(root,async()=>{});
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});
test('owned process timeout kills its child and records scoped sampled memory',{skip:process.platform==='win32'},async()=>{
 assert.equal(typeof resources.runOwnedProcess,'function');
 const root=await mkdtemp(path.join(os.tmpdir(),'pptx-process-')),pidFile=path.join(root,'pid');
 // Leave enough time for both node processes to launch under a concurrent video build.
 await assert.rejects(resources.runOwnedProcess(process.execPath,['-e',`const {spawn}=require('node:child_process');const fs=require('node:fs');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});fs.writeFileSync(${JSON.stringify(pidFile)},String(c.pid));setInterval(()=>{},1000)`],{timeout:3000,killGraceMs:100}),/超时/);
 const pid=Number(await readFile(pidFile,'utf8'));
 assert.ok(Number.isSafeInteger(pid) && pid>0);
 for(let attempt=0;attempt<40;attempt++){
   try{process.kill(pid,0);}catch(error){assert.equal(error.code,'ESRCH');break;}
   await new Promise(r=>setTimeout(r,50));
 }
 assert.throws(()=>process.kill(pid,0));
 const result=await resources.runOwnedProcess(process.execPath,['-e','setTimeout(()=>console.log("ok"),350)']);
 assert.match(result.stdout,/ok/);assert.ok(result.metrics.sampledChildPeakRssKb>0);
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});
test('a short timeout cancels a command even on platforms without POSIX groups',async()=>{
 await assert.rejects(resources.runOwnedProcess(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:180}),/超时/);
});
async function fixture(){
 const root=await mkdtemp(path.join(os.tmpdir(),'pptx-clean-'));const dir=path.join(root,'run');await mkdir(dir);
 await writeFile(path.join(root,'input.txt'),'source');await writeFile(path.join(dir,'temp.bin'),'derived');
 const manifest={version:2,status:'success',temporary:[{path:'temp.bin',role:'intermediate',sha256:hash('derived'),bytes:7,reproduce:{command:['fixture'],inputs:[{path:'../input.txt',sha256:hash('source')}]}}]};
 await writeFile(path.join(dir,'run-manifest.json'),JSON.stringify(manifest));return {root,dir,manifest};
}
test('cleanup default is a dry run, apply revalidates content and never removes a deliverable',async()=>{
 assert.equal(typeof cleanup.reviewCleanup,'function');
 const {root,dir}=await fixture();
 const report=await cleanup.reviewCleanup({root,isOpen:async()=>false});assert.equal(report.candidates.filter(x=>x.eligible).length,1);
 await stat(path.join(dir,'temp.bin'));await writeFile(path.join(dir,'temp.bin'),'changed');
 const applied=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>false});assert.equal(applied.removedBytes,0);
 await writeFile(path.join(dir,'temp.bin'),'derived');
 const done=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>false});assert.equal(done.removedBytes,7);
 await assert.rejects(stat(path.join(dir,'temp.bin')),{code:'ENOENT'});
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});
test('cleanup preserves failed, referenced, open, symlink and escaped files',async()=>{
 for(const kind of ['failed','referenced','open','symlink','escaped','input-changed']){
  const {root,dir,manifest}=await fixture();
  if(kind==='failed')manifest.status='failed';
  if(kind==='referenced')await writeFile(path.join(root,'evidence.md'),'run/temp.bin');
  if(kind==='escaped')manifest.temporary[0].path='../input.txt';
  if(kind==='input-changed')await writeFile(path.join(root,'input.txt'),'new source');
  if(kind==='symlink'){const {unlink}=await import('node:fs/promises');await unlink(path.join(dir,'temp.bin'));await symlink(path.join(root,'input.txt'),path.join(dir,'temp.bin'));}
  await writeFile(path.join(dir,'run-manifest.json'),JSON.stringify(manifest));
  const report=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>kind==='open'});assert.equal(report.removedBytes,0,kind);
  const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
 }
});

test('a project orchestration lease allows nested pipeline calls and expires after release',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'pptx-lease-'));let saved;
 await resources.withBuildLock(root,async lease=>{saved=lease;await resources.withBuildLock(root,async()=>{},lease);});
 await resources.withBuildLock(root,async()=>{await assert.rejects(resources.withBuildLock(root,async()=>{},saved),/构建锁/);});
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});

test('cleanup apply notices references and manifest changes made during the occupancy check',async()=>{
 for(const change of ['reference','manifest']){
  const {root,dir,manifest}=await fixture();let count=0;
  const report=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>{
   if(++count===1){if(change==='reference')await writeFile(path.join(root,'new-evidence.md'),'run/temp.bin');else {manifest.outputs=['temp.bin'];await writeFile(path.join(dir,'run-manifest.json'),JSON.stringify(manifest));}}return false;
  }});
  assert.equal(report.removedBytes,0,change);await stat(path.join(dir,'temp.bin'));
  const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
 }
});

test('cleanup protects declared deliverables even if they are also marked temporary',async()=>{
 const {root,dir,manifest}=await fixture();manifest.outputs=['temp.bin'];
 await writeFile(path.join(dir,'run-manifest.json'),JSON.stringify(manifest));
 const report=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>false});assert.equal(report.removedBytes,0);assert.match(report.candidates[0].reason,/交付|证据/);
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});

test('owned process cancellation reaps only its process group',async()=>{
 const controller=new AbortController();setTimeout(()=>controller.abort(),300);
 await assert.rejects(resources.runOwnedProcess(process.execPath,['-e','setInterval(()=>{},1000)'],{signal:controller.signal}),/取消/);
 assert.ok(process.pid>0);
});

test('cleanup distinguishes qualified paths in another run manifest with the same basename',async()=>{
 const {root,dir}=await fixture();const other=path.join(root,'another-run');await mkdir(other);await writeFile(path.join(other,'temp.bin'),'another');
 await writeFile(path.join(other,'run-manifest.json'),JSON.stringify({status:'success',outputs:['temp.bin'],inputs:{original:path.join(other,'temp.bin')}}));
 const report=await cleanup.reviewCleanup({root,apply:true,isOpen:async()=>false});assert.equal(report.removedBytes,7);await stat(path.join(other,'temp.bin'));
 const {rm}=await import('node:fs/promises');await rm(root,{recursive:true});
});

test('cleanup resolves native separators but protects cross-run references and ambiguous notes',async t=>{
 const {root,dir}=await fixture();
 t.after(()=>rm(root,{recursive:true,force:true}));
 const other=path.join(root,'another-run');
 await mkdir(other);
 const target=path.join(dir,'temp.bin');
 await mkdir(path.join(other,'staging'));
 await writeFile(path.join(other,'staging','temp.bin'),'other copy');
 const assess=async manifest=>{
  await writeFile(path.join(other,'run-manifest.json'),manifest);
  const report=await cleanup.reviewCleanup({root,isOpen:async()=>false});
  return report.candidates[0];
 };
 const local=JSON.stringify({inputs:[path.join('staging','temp.bin')]});
 assert.equal((await assess(local)).eligible,true);
 const references=[
  JSON.stringify({inputs:[target]}),
  JSON.stringify({inputs:[path.relative(other,target)]}),
  JSON.stringify({inputs:['../run/temp.bin']}),
  JSON.stringify({hashes:{[target]:'recorded'}}),
  JSON.stringify({notes:'Verify temp.bin before publishing'}),
  JSON.stringify({inputs:['../unknown/temp.bin']}),
  '{"inputs":["../run/\\u0074emp.bin"]}'
 ];
 if(process.platform==='win32'||process.platform==='darwin'){
  references.push(JSON.stringify({inputs:[target.toUpperCase()]}));
 }
 for(const manifest of references){
  const candidate=await assess(manifest);
  assert.equal(candidate.eligible,false,manifest);
  assert.match(candidate.reason,/引用/);
 }
 assert.equal(await readFile(target,'utf8'),'derived');
});

test('cleanup retains a declared output with different casing on Windows and macOS',
 {skip:!['darwin','win32'].includes(process.platform)},async t=>{
 const {root,dir,manifest}=await fixture();
 t.after(()=>rm(root,{recursive:true,force:true}));
 manifest.outputs=['TEMP.BIN'];
 await writeFile(path.join(dir,'run-manifest.json'),JSON.stringify(manifest));
 const report=await cleanup.reviewCleanup({root,isOpen:async()=>false});
 assert.equal(report.candidates[0].eligible,false);
 assert.match(report.candidates[0].reason,/交付/);
});
