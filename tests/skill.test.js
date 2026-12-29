import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Script} from 'node:vm';
import JSZip from 'jszip';
import {skillZip,skillFiles,checkImports} from '../scripts/pack-skill.mjs';
import {playerTemplate,inlineData} from '../src/story/player.js';
import {subtitleFile} from '../src/story/captions.js';
import {collectionIndex,decodeAudience,showcaseWorkflow} from '../src/story/showcase.js';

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
  const editor=await read('src/story/rehearsal.html');
  assert(editor.includes('location.hash'),'排练应从入口所选页开始');
  for(const text of ['导出 SRT','页首预览','片尾预览','静动对照'])assert(editor.includes(text),text);
  assert((await read('src/story/showcase.html')).includes('搜索标题或字幕'));
  assert((await read('src/story/outputs.html')).includes('逐页预览'));
  assert((await read('scripts/word-story.mjs')).includes('showcaseWorkflow'));
  for(const example of ['coffee','mechanics','night']){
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

async function smallAudience(change=()=>{}){
  const [prefix,suffix]=await playerTemplate(false);
  const frames=[{label:'开场 </script>',page:1},{label:'讲解',page:3}].map((value,i)=>({
    ...value,thumb:'data:image/jpeg;base64,/9j/2Q==',fps:24,
    captions:[{atMs:0,text:i?'x < y & z':'从这里开始。'},{atMs:2360,text:'第二句。'}]
  }));
  const pages=frames.map((f,i)=>({startMs:i*6000,durationMs:6000,cues:f.captions}));
  const files={
    'player-mobile.html':prefix+inlineData(frames)+suffix,'preview-mobile.mp4':'illustration only',
    'LICENSE':await readFile(new URL('../LICENSE',import.meta.url)),'README.txt':'Open',
    'preview-mobile.srt':subtitleFile({pages}),'preview-mobile.vtt':subtitleFile({pages},true)
  };
  change(files);
  const zip=new JSZip();
  files['CHECKSUMS.txt']??=Object.entries(files).map(([name,data])=>createHash('sha256').update(data).digest('hex')+'  '+name).join('\n')+'\n';
  for(const [name,data]of Object.entries(files))zip.file(name,data);
  return zip.generateAsync({type:'nodebuffer'});
}
test('an audience-only collection reconciles hidden-page gaps, captions and the installed player shell',async()=>{
  const bytes=await smallAudience();
  const {film,files}=await decodeAudience(bytes);
  const viewer=files.get('player-mobile.html').toString('utf8');
  assert(viewer.includes('location.hash'));
  const contents=viewer.match(/<script id="controls">([\s\S]+?)<\/script>/)[1];
  new Script(contents);
  assert(viewer.includes("script-src 'sha256-"+createHash('sha256').update(contents.replaceAll('\r\n','\n')).digest('base64')+"'"));
  assert.equal(film.pages.length,2);
  assert.equal(film.pages[1].startMs,6000);
  assert.equal(film.pages[1].cues[1].atMs,2360);
  assert.equal(film.pages[1].cues[0].text,'x < y & z');
  assert.equal(film.durationMs,12000);
  assert.equal(film.vertical,false);
  assert.equal(film.credits,false);
  const html=await collectionIndex('试验 </script> $&',[film]);
  assert(!html.includes('开场 </script>'));
  assert(!html.includes('试验 </script>'));
  assert(!html.includes('illustration only'));
  const script=html.match(/<script id="controls">([\s\S]+?)<\/script>/)[1];
  new Script(script);
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  assert(html.includes("script-src 'sha256-"+hash+"'"));
  assert.equal(html,await collectionIndex('试验 </script> $&',[film]));
});
test('a showcase refuses private files, tampered scripts, missing integrity, mismatched cues and malformed packages',async()=>{
  for(const [change,reason] of [
    [f=>f['notes.docx']='secret',/观众包|文件/],
    [f=>f['credits.txt']='file:///private/secret',/署名/],
    [f=>f['CHECKSUMS.txt']='a'.repeat(64)+'  README.txt\n',/校验/],
    [f=>f['player-mobile.html']+='<script>alert(1)</script>',/播放器/],
    [f=>f['player-mobile.html']=f['player-mobile.html'].replace('从这里开始。','</script>'),/播放器/],
    [f=>f['preview-mobile.srt']=f['preview-mobile.srt'].replace('从这里开始。','别的文字'),/字幕/],
    [f=>f['preview-mobile.vtt']=f['preview-mobile.vtt'].replace('02.360','02.963'),/字幕/],
    [f=>delete f['preview-mobile.mp4'],/观众包/],
    [f=>f['LICENSE']='other license',/许可/]
  ]) await assert.rejects(decodeAudience(await smallAudience(change)),reason);
  await assert.rejects(decodeAudience(Buffer.from('not an archive')),/观众包/);
  await assert.rejects(showcaseWorkflow([]),/观众包/);
  await assert.rejects(showcaseWorkflow(['secret.pptx']),/观众包/);
  await assert.rejects(showcaseWorkflow(['a.zip'],{title:'   '}),/标题/);
});
test('showcase build keeps failed input outside the offline folder and records the run',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'screening-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=path.join(dir,'personal.zip');
  await writeFile(source,await smallAudience(f=>f['talk.json']='private'));
  await assert.rejects(showcaseWorkflow([source],{output:dir}),/观众包/);
  const {readdir}=await import('node:fs/promises');
  const run=(await readdir(dir)).find(n=>n.startsWith('showcase-'));
  const result=JSON.parse(await readFile(path.join(dir,run,'run-manifest.json')));
  assert.equal(result.status,'failed');
  assert(!result.outputs.includes('showcase.zip'));
  assert(!result.outputs.includes('talk.json'));
});

test('omitting a dependent module blocks packaging before release',async()=>{
  const code=await readFile(new URL('../src/story/workflow.js',import.meta.url),'utf8');
  const filtered=skillFiles.filter(n=>n!=='src/story/qa.js');
  assert.throws(()=>checkImports('src/story/workflow.js',code,filtered),/qa\.js/);
  assert.throws(()=>checkImports('scripts/start.mjs',"await import('../src/omitted.js')"),/omitted/);
  checkImports('src/story/workflow.js',code);
});
