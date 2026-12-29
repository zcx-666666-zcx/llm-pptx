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
  assert(archive.file('llm-pptx/src/story/carry.js'));
  assert(archive.file('llm-pptx/src/story/storage.js'));
  assert.match(await read('SKILL.md'),/--carry-captions/);
  const editor=await read('src/story/rehearsal.html');
  assert(editor.includes('沿用上次这组句子'));
  assert(editor.includes('location.hash'),'排练应从入口所选页开始');
  for(const text of ['导出 SRT','页首预览','片尾预览','静动对照'])assert(editor.includes(text),text);
  assert((await read('src/story/showcase.html')).includes('搜索标题或字幕'));
  assert((await read('src/story/revisions.html')).includes('改稿对照'));
  assert((await read('src/story/revisions.js')).includes('revisionWorkflow'));
  assert((await read('src/story/edits.js')).includes('inspectWorkflow'));
  assert((await read('src/story/edits.html')).includes('改稿检查'));
  assert((await read('src/story/outputs.html')).includes("link('inspection'"));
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

function revisionPair() {
  const input={
    film:{pages:[{label:'迎客',page:2,startMs:0,durationMs:12000,
      cues:[{atMs:0,text:'自由选书　18:00–18:30'},{atMs:1750,text:'邻里共读　18:30–19:10'}]}],durationMs:12000},
    fields:[{scene:'word-agenda',text:'开放时间',times:[857,2857],
      rows:[['活动','开始','结束'],['自由选书','18:00','18:30'],['邻里共读','18:30','19:10']]}]
  };
  const changed=structuredClone(input);
  changed.fields[0].rows[1][2]=changed.fields[0].rows[2][1]='18:35';
  changed.film.pages[0].cues=[{atMs:0,text:'自由选书　18:00–18:35'},{atMs:2000,text:'邻里共读　18:35–19:10'}];
  return [input,changed];
}
test('revision comparison seeks the frame between the two activity changes and counts cells once',async()=>{
  const {revisionPlan}=await import('../src/story/revisions.js');
  const [a,b]=revisionPair(),plan=revisionPlan(a,b);
  assert.equal(plan.pages[0].page,2);
  assert.equal(plan.pages[0].atMs,1875);
  assert.equal(plan.counts.cells,2);
  assert.equal(plan.counts.captionPages,1);
  assert.equal(plan.pages[0].changes[0].before,'18:30');
  assert.equal(plan.pages[0].changes[0].after,'18:35');
  assert.match(plan.pages[0].changes[0].name,/自由选书.*结束/);
  assert.deepEqual(revisionPlan(a,a).counts,{cells:0,captionPages:0,changedPages:0});
  assert.notDeepEqual(a,b);
});
test('review of a changed row seeks its actual timed highlight and does not confuse a reorder with cell edits',async()=>{
  const {revisionPlan}=await import('../src/story/revisions.js');
  const [a,b]=revisionPair();
  b.film=structuredClone(a.film);
  b.fields[0].rows[1][2]='18:30';
  const checked=revisionPlan(a,b);
  assert.equal(checked.pages[0].atMs,2857);
  assert.equal(checked.counts.cells,1);
  assert.equal(checked.counts.captionPages,0);
  b.fields[0].rows.reverse();
  const moved=revisionPlan(a,b);
  assert.equal(moved.counts.cells,0);
  assert(moved.pages[0].structureChanged);
  assert.equal(moved.counts.changedPages,1);
});
test('a sub-frame subtitle shift cannot promise a visible intermediate frame',async()=>{
  const {revisionPlan}=await import('../src/story/revisions.js');
  const [a,b]=revisionPair();
  a.film.pages[0].cues[1].atMs=1751;
  b.film.pages[0].cues[1].atMs=1758;
  const p=revisionPlan(a,b).pages[0];
  assert.deepEqual(p.shift,[1751,1758]);
  assert.equal(p.betweenFrames,true);
  assert.equal(p.atMs,1792);
  a.film.pages[0].cues[1].atMs=1748;
  b.film.pages[0].cues[1].atMs=1751;
  const q=revisionPlan(a,b).pages[0];
  assert.equal(q.betweenFrames,false);
  assert.equal(q.atMs,1750);
});
test('review rejects mismatched timelines, malformed rows, unsafe input and ambiguous ordering',async()=>{
  const {revisionPlan,revisionWorkflow}=await import('../src/story/revisions.js');
  for(const mutate of [
    b=>b.film.pages[0].page=1, b=>b.film.pages[0].startMs=3, b=>b.film.durationMs=24000,
    b=>b.fields[0].scene='word-bars', b=>b.fields[0].rows[1][0]={value:'x'},
    b=>b.fields[0].times[0]=12001, b=>b.film.pages.push(b.film.pages[0])
  ]){
    const [a,b]=revisionPair();mutate(b);
    assert.throws(()=>revisionPlan(a,b),/页序|时长|场景|表格|时间/);
  }
  await assert.rejects(revisionWorkflow(['a.pptx','b.zip']),/观众包/);
  await assert.rejects(revisionWorkflow(['a.zip']),/观众包/);
  await assert.rejects(revisionWorkflow(['a.zip','b.zip'],{title:'/home/private'}),/标题/);
});
test('revision viewer escapes both sources, has a pinned script and uses only one video clock',async()=>{
  const {revisionPlan,revisionHTML}=await import('../src/story/revisions.js');
  const [a,b]=revisionPair();
  b.film.pages[0].label='</script><script>bad()</script>';
  const html=await revisionHTML(revisionPlan(a,b),Buffer.from('movie'),['A </script> $&','B']);
  assert(!html.includes('<script>bad()'));
  assert(!html.includes('A </script>'));
  assert.equal((html.match(/<video\b/g)||[]).length,1);
  assert(html.includes('data:video/mp4;base64,bW92aWU='));
  assert(html.includes('data-mode="difference"'));
  const script=html.match(/<script id="controls">([\s\S]+?)<\/script>/)[1];
  new Script(script);
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  assert(html.includes("script-src 'sha256-"+hash+"'"));
  assert(!script.includes('.innerHTML'));
});

test('doctor checks the real output volume or its nearest parent without making folders or disclosing paths',async t=>{
  const {readdir}=await import('node:fs/promises');
  const base=await mkdtemp(path.join(tmpdir(),'slides-volume-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const file=path.join(base,'已有文件');
  await writeFile(file,'保留');
  const {diagnose,describe}=await import('../src/doctor.js');
  const exec=async(_exe,args)=>{
    if(args.includes('capabilities'))return {stdout:JSON.stringify({status:'ok',detail:{}})};
    return {stdout:'tool version 1.0 libx264 xfade palettegen'};
  };
  const report=await diagnose(exec,{output:path.join(base,'未创建','交付')});
  assert(report.ready.preview);
  const {output,temporary,workspace}=report.storage;
  assert(output.ok&&!output.exists);
  assert(temporary.ok&&workspace.ok);
  assert(Number.isSafeInteger(output.availableBytes)||output.availableBytes===null);
  assert.deepEqual(await readdir(base),['已有文件']);
  assert(!JSON.stringify(report.storage).includes(base));
  assert.match(describe(report),/输出目录.*上级目录/);
  const invalid=await diagnose(exec,{output:file});
  assert.equal(invalid.storage.output.ok,false);
  assert.equal(invalid.storage.output.reason,'ENOTDIR');
  assert.match(describe(invalid),/输出目录.*文件/);
  assert.equal(await readFile(file,'utf8'),'保留');
});
test('volume reporting keeps zero, unknown and large drives separate and does not block a smaller job',async()=>{
  const {freeBytes,spaceLabel,storageWarning}=await import('../src/story/storage.js');
  for(const [blocks,bytes] of [[0n,0],[2n,8192],[2n**50n,null],[-2n,0]]){
    const n=await freeBytes('selected',async file=>{
      assert.equal(file,'selected');
      return {bsize:4096n,bavail:blocks};
    });
    assert.equal(n,bytes);
  }
  const missing=await freeBytes('no-volume',async()=>{throw Error('unsupported')});
  assert.equal(missing,null);
  assert.match(spaceLabel(missing),/未知/);
  assert.match(spaceLabel(0),/0 MiB/);
  assert.match(spaceLabel(128*1024**3),/128\.0 GiB/);
  assert.match(storageWarning(12*1024**2),/--output/);
  assert.equal(storageWarning(32*1024**3),undefined);
  assert.equal(storageWarning(null),undefined);
});
