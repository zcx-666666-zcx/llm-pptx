import {createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {lstat,readFile,mkdir,writeFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import path from 'node:path';
import JSZip from 'jszip';
import {creditText} from './audience.js';
import {subtitleFile} from './captions.js';
import {sha256} from './document.js';
import {inlineData,playerTemplate} from './player.js';
import {inRun,two} from './run.js';
import {probeVideo} from './video.js';

const MiB=1024*1024,maxArchive=256*MiB;
const required=['README.txt','LICENSE','player-mobile.html','preview-mobile.mp4',
  'preview-mobile.srt','preview-mobile.vtt','CHECKSUMS.txt'];
const allowed=new Set([...required,'credits.txt','preview-vertical.mp4']);
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const canonical=s=>s.replaceAll('\r\n','\n');
const fixed={date:new Date(Date.UTC(2020,0,1)),createFolders:false,compression:'STORE'};

// Audience packs are self-contained. Never extract a path supplied by a ZIP,
// recurse through neighboring folders, or execute a player to obtain its data.
async function member(entry,limit){
  const chunks=[];let size=0;
  const stream=entry.nodeStream('nodebuffer');
  return new Promise((resolve,reject)=>{
    stream.on('error',reject);
    stream.on('data',chunk=>{
      size+=chunk.length;
      if(size>limit){
        stream.pause();
        reject(Error('观众包文件超出大小限制'));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('end',()=>resolve(Buffer.concat(chunks,size)));
  });
}

function speakerPages(frames,vtt,srt){
  const clock=s=>{
    const m=s.match(/^(\d{2}):([0-5]\d):([0-5]\d)\.(\d{3})$/);
    if(!m)throw Error('字幕时间格式无效');
    return ((Number(m[1])*60+Number(m[2]))*60+Number(m[3]))*1000+Number(m[4]);
  };
  const blocks=vtt.trimEnd().split('\n\n');
  if(blocks.shift()!=='WEBVTT')throw Error('字幕缺少 WEBVTT 文件头');
  let cursor=0,start=0,last=0;
  const pages=frames.map(({label,page,captions})=>{
    if(!Number.isSafeInteger(page)||page<=last||page>60 || typeof label!=='string'||!label.trim()||label.length>500||
      !Array.isArray(captions)||!captions.length||captions.length>64)throw Error('播放器的页序、标题或字幕无效');
    last=page;
    let end=start;
    const cues=captions.map(({atMs,text:line},i)=>{
      const times=blocks[cursor++]?.split('\n',1)[0].split(' --> ');
      if(times?.length!==2||!Number.isSafeInteger(atMs)||atMs<0||!i&&atMs||
         end!==start+atMs||clock(times[0])!==end||typeof line!=='string'||!line.trim()||line.length>1500)
        throw Error('字幕起点与播放器不同步');
      const next=clock(times[1]);
      if(next<=end)throw Error('字幕不能倒退或重叠');
      end=next;
      return {atMs,text:line};
    });
    const durationMs=end-start;
    if(durationMs<2000||durationMs>12000)throw Error('字幕超出单页时长');
    const item={label,page,startMs:start,durationMs,cues};
    start=end;
    return item;
  });
  if(cursor!==blocks.length || subtitleFile({pages},true)!==vtt || subtitleFile({pages})!==srt)
    throw Error('字幕与播放器中的句子或时间不一致');
  return {title:pages[0].label,pages,durationMs:start};
}

// Exact playerTemplate output from 7910cdb (v0.4.1). Sixteen feature
// combinations, in bit order sorter / globe / drive / experiment. Only
// the checked data travels forward. Never copy script from an input ZIP.
const previousPlayers=[
  'b2705128050b6239bc5a60ed34bdcf1d3e2440caefeb34194841604db82a3661',
  'bfc4b5e09eee32b66363a1d5bf46e1ab6a174e4eee7b71e95c0446ef12ec3234',
  '9bff982bd49d5789a0078c5bcb9d596a98c5f4e1a543d01afac136753f70374c',
  'cb8aecb1efd4ca0bb7908a367d38e769c4bdb298784630272f5f679d48560bd9',
  '44fb01157fe1b01d2aaabf77deec9970f7a241c9c46bab282f9f57398e1cfc41',
  'ff926e173c5f5fe37d9577ca035c4a6067ad123386464b97bdf1882683746657',
  '90c1a31a21eec1e4e1ada2202420dce30a4a7480642c57f9ff5653bd0a235262',
  'e4e8966ce96395c09f684eff5dd92a8729106da21f67821f380a5126c9264201',
  '734520ca61e1b338a7fcb12608efa1bcb51fae428e9d193726c5c2ca3d7a74f5',
  '68deb20db849b064821de0cb7c0eea9437f943347b9bf95c0ad97fb564e0756a',
  '8c62ce6d728a7c3edadec23612ec4499e96ce5473d8567e14dee4d65328eb8bb',
  '0ebdb8ffd8948cfc89c38314d458e38ab545094ecee089ea701a19e7ca639b7d',
  '9409934c35bcc562fd8f5f4c7ffaf7943a1260284524157dc07dad3b5d72e8bf',
  '24a4a7990ee96b7abbf81845ed1fc99ec9c5f9b26c248a94b0c10605721e377e',
  '925ba072fe3830b023cb930028d6f8c16dc7166aa5dd6b5bb9a2a2fac3dc4ba5',
  'a67541499258309bdd8802008d93f581d19b5e01aab3349f3f36e5cfa77e29fc'
];
function knownPlayer(flags,head,tail){
  const slot=flags.reduce((mask,f,i)=>f ? mask|(1<<i) : mask,0);
  return previousPlayers[slot]===createHash('sha256').update(head).update('\0').update(tail).digest('hex');
}
const templates=new Map();
async function readFrames(html){
  const marker='<script type="application/json" id="frames">';
  const at=html.indexOf(marker),end=html.indexOf('</script>',at+marker.length);
  if(at<0||end<0)throw Error('播放器缺少逐页数据');
  const data=html.slice(at+marker.length,end);
  let frames;
  try{frames=JSON.parse(data);}catch{throw Error('播放器逐页数据无效');}
  if(!Array.isArray(frames)||!frames.length||frames.length>60||inlineData(frames)!==data)
    throw Error('播放器数据或页数不符合要求');
  const flags=[frames.some(f=>f?.scene==='word-conveyor'),
    frames.some(f=>['word-orbit','word-altitude'].includes(f?.scene)),
    frames.some(f=>f?.model?.kind==='drive'),
    frames.some(f=>f?.rows||f?.scene==='word-propagation')];
  const key=flags.join(',');
  if(!templates.has(key))templates.set(key,playerTemplate(...flags));
  const [head,tail]=await templates.get(key);
  const prefix=canonical(html.slice(0,at+marker.length)),suffix=canonical(html.slice(end));
  if((prefix!==canonical(head)||suffix!==canonical(tail)) && !knownPlayer(flags,prefix,suffix))
    throw Error('播放器模板与当前技能不匹配，请从原稿重新生成观众包');
  // Chapter links in the local shell select the ordinal among visible pages.
  return {frames,player:Buffer.from(head+data+tail)};
}

export async function decodeAudience(bytes,{revisions=false}={}){
  if(!bytes.length||bytes.length>maxArchive)throw Error('单份观众包上限为 256 MiB');
  let zip;
  try{zip=await JSZip.loadAsync(bytes);}catch{throw Error('无法读取观众包，请提供原始 audience.zip');}
  const entries=Object.values(zip.files);
  if(required.some(n=>!zip.file(n))||entries.some(f=>!allowed.has(f.name)||f.dir||f.unsafeOriginalName!==f.name))
    throw Error('请仅使用项目生成的观众包。文件缺失或含额外文件');
  const files=new Map();
  let remaining=maxArchive;
  for(const entry of entries){
    const limit=entry.name==='credits.txt'?MiB/2:/\.(txt|vtt|srt)$/.test(entry.name)||entry.name==='LICENSE'?MiB:remaining;
    const b=await member(entry,Math.min(limit,remaining));
    if(!b.length)throw Error('观众包存在空文件');
    remaining-=b.length;
    files.set(entry.name,b);
  }
  const checks=canonical(text(files.get('CHECKSUMS.txt'))).trimEnd().split('\n');
  files.delete('CHECKSUMS.txt');
  if(checks.length!==files.size||[...files].some(([name,b])=>!checks.includes(sha256(b)+'  '+name)))
    throw Error('观众包文件校验失败');
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  if(canonical(text(files.get('LICENSE')))!==canonical(license))throw Error('观众包许可与当前版本不符');
  if(files.has('credits.txt'))creditText(files.get('credits.txt'));
  files.delete('README.txt');
  files.delete('LICENSE');
  const {frames,player}=await readFrames(text(files.get('player-mobile.html')));
  files.set('player-mobile.html',player);
  const film=speakerPages(frames,canonical(text(files.get('preview-mobile.vtt'))),canonical(text(files.get('preview-mobile.srt'))));
  film.vertical=files.has('preview-vertical.mp4');
  film.credits=files.has('credits.txt');
  for(const [i,frame]of frames.entries()){
    const prefix='data:image/jpeg;base64,';
    if(typeof frame?.thumb!=='string'||!frame.thumb.startsWith(prefix)||frame.thumb.length>2*MiB)throw Error('播放器缩略图无效');
    const b=Buffer.from(frame.thumb.slice(prefix.length),'base64');
    if(b.length<4||b.readUInt16BE()!==0xffd8||b.readUInt16BE(b.length-2)!==0xffd9||prefix+b.toString('base64')!==frame.thumb)
      throw Error('播放器缩略图格式不符');
    files.set(two(i+1)+'.jpg',b);
  }
  if (revisions) {
    // Never hand the player HTML or its executable parts to the comparison
    // renderer. Only these visible fields can be used as review hints.
    const fields=frames.map(({scene,text,rows,cues})=>({
      scene,text,rows,times:cues?.kind==='table'?cues.times:undefined
    }));
    return {files,film,fields};
  }
  return {files,film};
}

export async function collectionIndex(title,films){
  const template=await readFile(new URL('./showcase.html',import.meta.url),'utf8');
  const script=template.match(/<script id="controls">([\s\S]+?)<\/script>/)?.[1];
  if(!script||template.split('__COLLECTION__').length!==2)throw Error('演示厅模板不完整');
  const hash=createHash('sha256').update(canonical(script)).digest('base64');
  return template.replace('__HASH__',hash).replace('__COLLECTION__',()=>inlineData({title,films}));
}

export async function checkedMovie(run,file,film,portrait){
  // Constrain the probe to a local ISO-BMFF file, with no playlist lookups.
  const inspect=(program,args)=>run.exec(program,['-protocol_whitelist','file','-f','mov',...args],{timeout:30000});
  const info=await probeVideo(inspect,file);
  if(info.width!==(portrait?720:1280)||info.height!==(portrait?1280:720)||info.audio||
    info.durationMs!==film.durationMs||info.fps!==24||info.frames!==film.durationMs*24/1000)
    throw Error('观众包影片的方向、音轨、帧数或时长与字幕不匹配');
}

const readme=[
  '请完整解压后用浏览器打开 index.html，按输入顺序连播全部演示。',
  '空格暂停或播放，左右方向键翻页，按 / 搜索标题和字幕。可用每一集的互动入口单独讲解。',
  '点击横竖屏切换可保持当前进度。没有竖屏文件的章节自动显示横版。横屏视频配独立字幕，竖屏字幕已嵌入画面。',
  '在手机文件管理器中无法运行网页时，请从编号文件夹直接打开 MP4。',
  '各编号文件夹的 credits.txt 记录随原观众包附带的来源。发布者须自行核对配图、文字及授权。',
  'LICENSE 适用于项目代码。内容和第三方素材按各自条款使用。',
  '',
  'Extract the entire ZIP, then open index.html in a browser. Search with /, pause with space and step with the arrow keys.',
  'Each numbered folder also contains a standalone interactive player and a silent video.'
].join('\r\n')+'\r\n';

async function build(run,paths,title){
  const base=path.join(run.dir,'offline');
  await mkdir(base);
  const films=[],entries=[],hashes=[],seen=new Set(),warnings=[];
  let sum=0;
  const add=async(name,bytes)=>{
    if(!Buffer.isBuffer(bytes))bytes=Buffer.from(bytes);
    sum+=bytes.length;
    if(sum>1_900_000_000)throw Error('合集超过 1.9 GB，请按主题拆成两份');
    const dest=path.join(base,name);
    await writeFile(dest,bytes,{flag:'wx',mode:0o600});
    entries.push(name);
    hashes.push(sha256(bytes)+'  '+name);
    return dest;
  };
  for(const [i,file] of paths.entries()){
    try{
      const stat=await lstat(file);
      if(!stat.isFile()||stat.size>maxArchive)throw Error('需提供不超过 256 MiB 的观众包文件');
      const bytes=await readFile(file);
      const digest=sha256(bytes);
      run.state.inputs[i].sha256=digest;
      if(seen.has(digest))throw Error('同一份观众包重复出现');
      seen.add(digest);
      const {film,files}=await decodeAudience(bytes);
      if(!film.credits)warnings.push('第 '+(i+1)+' 部缺少公开署名，请在分享前核对素材使用权');
      const prefix=two(i+1);
      await mkdir(path.join(base,prefix));
      for(const [name,data]of files){
        const dest=await add(prefix+'/'+name,data);
        if(name.endsWith('.mp4'))await checkedMovie(run,dest,film,name==='preview-vertical.mp4');
        if(name==='preview-vertical.mp4'){
          // The first 400 ms of the film fade in from black. Keep a small,
          // non-black cover visible even when mobile autoplay is blocked.
          const cover=prefix+'/cover.jpg';
          const target=path.join(base,cover);
          await run.exec('ffmpeg',['-nostdin','-v','error','-n','-protocol_whitelist','file',
            '-f','mov','-ss','0.5','-threads','1','-i',dest,'-map','0:v:0','-frames:v','1',
            '-vf','scale=540:960:flags=lanczos','-q:v','2','-threads','1',
            '-flags:v','+bitexact','-map_metadata','-1',target],{timeout:30000});
          const jpeg=await readFile(target);
          if(jpeg.length<4||jpeg.readUInt16BE()!==0xffd8)throw Error('无法读取竖版封面');
          sum+=jpeg.length;
          entries.push(cover);
          hashes.push(sha256(jpeg)+'  '+cover);
        }
      }
      films.push(film);
    }catch(e){
      throw Error('第 '+(i+1)+' 份观众包未通过检查。'+e.message);
    }
  }
  const index=await add('index.html',await collectionIndex(title,films));
  await add('LICENSE',await readFile(new URL('../../LICENSE',import.meta.url)));
  await add('README.txt',readme);
  await add('CHECKSUMS.txt',hashes.join('\n')+'\n');
  const file=path.join(run.dir,'showcase.zip');
  const zip=new JSZip(),hash=createHash('sha256');
  // Open each source on demand, including for long playlists.
  for(const name of entries){
    async function* chunks(){yield* createReadStream(path.join(base,name));}
    zip.file(name,Readable.from(chunks(),{objectMode:false}),fixed);
  }
  await pipeline(zip.generateNodeStream({type:'nodebuffer',streamFiles:true,platform:'DOS'}),async function*(chunks){
    for await(const chunk of chunks){hash.update(chunk);yield chunk;}
  },createWriteStream(file,{flags:'wx',mode:0o600}));
  const pages=films.flatMap(f=>f.pages);
  return {index,file,bytes:(await lstat(file)).size,sha256:hash.digest('hex'),files:entries.length,
    count:films.length,vertical:films.filter(f=>f.vertical).length,pages:pages.length,
    durationMs:films.reduce((n,f)=>n+f.durationMs,0),lines:pages.reduce((n,p)=>n+p.cues.length,0),warnings};
}

export async function showcaseWorkflow(files,{title='离线放映厅',output}={}){
  if(!Array.isArray(files)||!files.length||files.length>12||files.some(f=>typeof f!=='string'||!/\.zip$/i.test(f)))
    throw Error('请选择 1 至 12 份已复核的 audience.zip 观众包');
  if(typeof title!=='string'||!title.trim()||Array.from(title).length>60||/[\u0000-\u001f]|file:\/\/|\/Users\/|\/home\/|[A-Z]:[\\/]/iu.test(title))
    throw Error('合集标题限 1 至 60 个字符，不能包含本机路径');
  const paths=files.map(f=>path.resolve(f));
  return inRun('showcase',paths.map(file=>({file})),run=>build(run,paths,title.trim()),{output});
}
