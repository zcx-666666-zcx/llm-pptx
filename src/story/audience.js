import path from 'node:path';
import {createReadStream,createWriteStream} from 'node:fs';
import {lstat,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import JSZip from 'jszip';

const common=['player-mobile.html','preview-mobile.mp4','preview-mobile.srt','preview-mobile.vtt'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const fixed={date:new Date(Date.UTC(2020,0,1)),createFolders:false,compression:'STORE'};
const names=vertical=>[...common,...(vertical?['preview-vertical.mp4']:[])];

export async function audienceCredits(file){
  if(!file)return;
  const info=await lstat(file);
  if(!info.isFile()||info.size<1||info.size>512*1024||!/\.(txt|md)$/iu.test(file))
    throw Error('请指定已复核的 512 KiB 以内的 .txt 或 .md 署名文件');
  return creditText(await readFile(file));
}

export function creditText(bytes){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(!text.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|file:\/\/|(?:\/Users\/|\/home\/|[A-Za-z]:[\\/]Users[\\/])/iu.test(text))
    throw Error('署名文件为空或含本机路径等不适合随包分发的内容');
  return text;
}

const instructions=vertical=>[
  '解压后打开 player-mobile.html 即可离线放映，无需安装制作工具。',
  '用左右方向键翻页，空格暂停，A 连播，G 选页，V 开关字幕。触屏可直接点底部按钮。',
  '看到「3D」「手动」「对比」或「试算」时，点击按钮或按 3。按 C 定位步骤或查看表格。',
  '手机文件管理器可能限制本地网页。可用浏览器打开，或直接播放 preview-mobile.mp4。',
  '横屏 MP4 配有同名 SRT 和 VTT 字幕。影片没有音轨。',
  ...(vertical?['preview-vertical.mp4 适合竖屏观看，字幕已绘入画面。']:[]),
  'LICENSE 适用于网页中的项目代码。内容与素材按各自的授权使用。'
].join('\r\n')+'\r\n';

// Called only inside the current render. No recursive directory walk, input
// filename, Word, editable deck, notes, talk JSON, QA or build manifest.
export async function audienceZip(dir,{vertical=false,credits}={}){
  const files=names(vertical);
  let sum=0;
  for(const file of files){
    const info=await lstat(path.join(dir,file));
    if(!info.isFile()||!info.size||info.nlink!==1)throw Error(file+' 不是本次生成的独立文件');
    sum+=info.size;
  }
  if(sum>1_900_000_000)throw Error('单个观众包超过 1.9 GB，请分卷后重试。原始成品已保留');
  const zip=new JSZip(),hashes=[];
  function add(name,content){
    zip.file(name,content,fixed);hashes.push(digest(content)+'  '+name);
  }
  add('README.txt',instructions(vertical));
  add('LICENSE',await readFile(new URL('../../LICENSE',import.meta.url)));
  if(credits)add('credits.txt',credits);
  for(const file of files){
    const hash=createHash('sha256');
    for await(const bytes of createReadStream(path.join(dir,file)))hash.update(bytes);
    hashes.push(hash.digest('hex')+'  '+file);
    zip.file(file,createReadStream(path.join(dir,file)),fixed);
  }
  zip.file('CHECKSUMS.txt',hashes.join('\n')+'\n',fixed);
  const file=path.join(dir,'audience.zip'),hash=createHash('sha256');
  const stream=zip.generateNodeStream({type:'nodebuffer',streamFiles:true,platform:'DOS'});
  await pipeline(stream,async function*(chunks){
    for await(const chunk of chunks){hash.update(chunk);yield chunk;}
  },createWriteStream(file,{flags:'wx',mode:0o600}));
  return {file,sha256:hash.digest('hex'),bytes:(await lstat(file)).size,
    files:Object.keys(zip.files),creditsIncluded:!!credits};
}
