#!/usr/bin/env node
import {createHash} from 'node:crypto';
import {lstat,readFile,realpath,mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import JSZip from 'jszip';

const root=fileURLToPath(new URL('../',import.meta.url));
const runtime=['@napi-rs/canvas','@xmldom/xmldom','image-size','jszip','omggif','zod'];
const storyModules=[
  'artwork','brew','canvas','carry','charts','comparison','direction','document','editorial','edits','gallery','globe','images','layout','loops',
  'captions','composition','drive','folio','handwheel','mechanics','motion','player','portrait','posters','preview','principles','qa','quality','rechart','reviews','run','snapshot','sorter','sources',
  'audience','explore','film','outputs','reflow','revisions','showcase','spacecraft','storage','tables','video','viewport','visuals','weather','workflow'
];

// A selection, never a recursive copy of the working tree. No credentials,
// personal documents, editor sessions, downloads or installed dependencies.
export const skillFiles=[
  'SKILL.md','agents/openai.yaml','docs/word-story.md','docs/compatibility.md',
  'LICENSE','THIRD_PARTY_NOTICES.md','licenses/napi-rs-canvas.MIT.txt','licenses/omggif.MIT.txt',
  'scripts/codex-animation.js','scripts/word-story.mjs',
  'src/ambient-media.js','src/animation-v2.js','src/animation.js','src/codex-workflow.js','src/doctor.js',
  'src/llm.js','src/office-command.js','src/package.js','src/run-resources.js','public/stream.js',
  'src/story/outputs.html','src/story/edits.html','src/story/player.html','src/story/rehearsal.html','src/story/showcase.html','src/story/revisions.html',...storyModules.map(name=>'src/story/'+name+'.js'),
  'examples/night/night.docx','examples/night/night.md','examples/night/credits.md',
  ...['01.png','02.png','07.png','brief.json'].map(name=>'examples/night/illustrations/'+name),
  'examples/dispatch/dispatch.docx','examples/dispatch/dispatch.md',
  'examples/energy/energy.docx','examples/energy/energy.md','examples/energy/review.json',
  'examples/coffee/coffee.docx','examples/coffee/coffee.md',
  'examples/mechanics/mechanics.docx','examples/mechanics/mechanics.md','examples/mechanics/review.json',
  ...['01.png','06.png','brief.json'].map(name=>'examples/mechanics/illustrations/'+name),
  ...['01.png','02.png','03.png','05.png','brief.json'].map(name=>'examples/coffee/illustrations/'+name),
  ...['assets.json','deployment.jpg','library.js','planet.js','scenes.js','showcase.json','source.md',
    'story.js','星链.docx','gallery.json'].map(name=>'examples/starlink-film/'+name)
].sort();

export function skillPackage(main,lock) {
  const {name,version,description,license,repository,engines}=main;
  const dependencies=Object.fromEntries(runtime.map(n=>[n,main.dependencies[n]]));
  const manifest={name,version,private:true,type:'module',description,engines,
    scripts:{story:main.scripts.story,doctor:main.scripts.doctor},dependencies,repository,license};
  const packages={'':{name,version,license,dependencies,engines}};
  const visit=(n,parent='')=>{
    const nested=parent+'/node_modules/'+n;
    const key=parent && lock.packages[nested]?nested:'node_modules/'+n;
    if (packages[key])return;
    const item=lock.packages[key];
    if (!item?.integrity || !item.resolved?.startsWith('https://registry.npmjs.org/')) throw Error('依赖需通过公开注册表锁定 '+n);
    packages[key]=item;
    for(const dep of Object.keys({...item.dependencies,...item.optionalDependencies}))visit(dep,key);
  };
  for(const n of runtime) {
    visit(n);
    if(packages['node_modules/'+n].version!==dependencies[n])throw Error('包锁版本不同步 '+n);
  }
  return {manifest,lock:{name,version,lockfileVersion:3,requires:true,packages}};
}

const json=data=>JSON.stringify(data,null,2)+'\n';
const digest=data=>createHash('sha256').update(data).digest('hex');

export function checkImports(name,text,files=skillFiles) {
  for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"](\.\.?\/[^'"]+)['"]/gu)) {
    const dependency=path.posix.join(path.posix.dirname(name),m[1]);
    if(!files.includes(dependency)) throw Error('技能缺少 '+name+' 引用的 '+dependency);
  }
}

export async function skillZip(base=root) {
  const directory=await realpath(base);
  const read=async name=>{
    const file=path.join(directory,name),info=await lstat(file);
    if(!info.isFile() || await realpath(file)!==file || info.size>8*1024*1024) throw Error('不允许打包此文件 '+name);
    return readFile(file);
  };
  const {manifest,lock}=skillPackage(JSON.parse(await read('package.json')),JSON.parse(await read('package-lock.json')));
  const zip=new JSZip(),checks=[];
  function add(name,data) {
    const key='llm-pptx/'+name;
    if(zip.file(key))throw Error('重复的发布文件 '+name);
    zip.file(key,data,{date:new Date(Date.UTC(2020,0,1)),createFolders:false,unixPermissions:0o100644,
      compression:Buffer.isBuffer(data)?'STORE':'DEFLATE'});
    checks.push(digest(data)+'  '+name);
  }
  for(const name of skillFiles){
    const data=await read(name==='THIRD_PARTY_NOTICES.md'?'docs/skill-notices.md':name);
    if(/\.(?:md|json|html|txt|ya?ml|m?js)$/.test(name) || name==='LICENSE'){
      const text=data.toString('utf8').replaceAll('\r\n','\n');
      if(/\.m?js$/.test(name))checkImports(name,text);
      if(/(?:\/Users\/[^/\s]+\/(?:Documents|Desktop|\.codex)|[A-Z]:\\Users\\\w+\\|-----BEGIN (?:RSA |OPENSSH )?PRIVATE KEY-----)/u.test(text))
        throw Error('发现本地路径或非公开内容 '+name);
      add(name,text);
    }else add(name,data);
  }
  add('package.json',json(manifest));
  add('package-lock.json',json(lock));
  add('CHECKSUMS.txt',checks.join('\n')+'\n');
  // Apple's Info-ZIP converts names tagged as MS-DOS through a legacy
  // code page even when the entry has the UTF-8 flag. Keep Chinese names.
  const buffer=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:9},platform:'UNIX'});
  return {buffer,name:'llm-pptx-'+manifest.version+'-skill.zip',sha256:digest(buffer),files:checks.length};
}

if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv.length>2)throw Error('运行 npm run skill:pack 即可');
  const {buffer,name,sha256,files}=await skillZip();
  const parent=path.join(root,'artifacts');
  await mkdir(parent,{recursive:true});
  const dir=await mkdtemp(path.join(parent,'skill-'));
  const file=path.join(dir,name);
  await writeFile(file,buffer,{flag:'wx',mode:0o600});
  await writeFile(file+'.sha256',sha256+'  '+name+'\n',{flag:'wx',mode:0o600});
  console.log(json({file,bytes:buffer.length,files,sha256}));
}
