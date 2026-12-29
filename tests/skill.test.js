import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import {skillZip,skillFiles,checkImports} from '../scripts/pack-skill.mjs';

test('skill package is reproducible, has a pinned offline workflow and excludes working data',async()=>{
  const a=await skillZip(),b=await skillZip();
  assert.equal(a.sha256,b.sha256);
  const archive=await JSZip.loadAsync(a.buffer,{checkCRC32:true});
  const read=name=>archive.file('llm-pptx/'+name).async('string');
  const entries=Object.keys(archive.files);
  assert.equal(entries.length,a.files);
  assert(entries.every(n=>n.startsWith('llm-pptx/') && !/(node_modules|^\.|\/\.|artifacts\/|\.env|\/\.git|\.pptx|\.mp4|\.bin|\/workspaces?\/)/i.test(n)));
  assert(entries.every(n=>archive.file(n).unixPermissions===0o100644));
  assert(archive.file('llm-pptx/examples/starlink-film/星链.docx'));
  const manifest=JSON.parse(await read('package.json')),lock=JSON.parse(await read('package-lock.json'));
  assert.equal(manifest.license,'SEE LICENSE IN LICENSE');
  assert.equal(lock.version,manifest.version);
  assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies);
  assert.equal(manifest.dependencies.express,undefined);
  assert.match(await read('LICENSE'),/MITNC-1\.0/);
  assert.match(await read('SKILL.md'),/name: llm-pptx/);
  assert.match(await read('agents/openai.yaml'),/\$llm-pptx/);
  assert(!/Gorden|\/Users\//u.test(await read('THIRD_PARTY_NOTICES.md')));
  for(const entry of skillFiles)assert(archive.file('llm-pptx/'+entry),entry);
  assert((await read('src/story/rehearsal.html')).includes('导出 SRT'));
  for(const example of ['coffee','mechanics']){
    const images=JSON.parse(await read('examples/'+example+'/illustrations/brief.json'));
    for(const {filename,sha256} of images.tasks){
      const buffer=await archive.file('llm-pptx/examples/'+example+'/illustrations/'+filename).async('nodebuffer');
      assert.equal(createHash('sha256').update(buffer).digest('hex'),sha256);
    }
  }
  const checks=(await read('CHECKSUMS.txt')).trim().split('\n');
  assert.equal(checks.length,a.files-1);
  for(const row of checks){
    const [hash,name]=row.split('  ');
    const data=await archive.file('llm-pptx/'+name).async('nodebuffer');
    assert.equal(hash,createHash('sha256').update(data).digest('hex'));
  }
});

test('omitting a dependent module blocks packaging before release',async()=>{
  const code=await readFile(new URL('../src/story/workflow.js',import.meta.url),'utf8');
  const filtered=skillFiles.filter(n=>n!=='src/story/qa.js');
  assert.throws(()=>checkImports('src/story/workflow.js',code,filtered),/qa\.js/);
  assert.throws(()=>checkImports('scripts/start.mjs',"await import('../src/omitted.js')"),/omitted/);
  checkImports('src/story/workflow.js',code);
});
