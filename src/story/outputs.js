import {createHash} from 'node:crypto';
import {lstat,readFile,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createCanvas,loadImage} from '@napi-rs/canvas';

// Author's local start page. Only accept known outputs from this run. Never
// collect a directory, a source path, slide notes, QA text or a manifest.
async function localLink(root,file,ext) {
  const resolved=await realpath(root);
  const inside=p=>p && !path.isAbsolute(p) && !p.split(path.sep).includes('..');
  const name=path.relative(root,file);
  if(!inside(name)||path.extname(name).toLowerCase()!==ext)
    throw Error('入口文件须在本次制作目录内');
  const item=await lstat(file);
  if(!item.isFile()||!inside(path.relative(resolved,await realpath(file))))
    throw Error('入口文件须为制作目录内的普通文件');
  return {href:name.split(path.sep).map(encodeURIComponent).join('/'),bytes:item.size};
}

async function links(dir,result) {
  const out={};
  const add=async(key,file,ext)=>{
    if(file)out[key]=await localLink(dir,file,ext);
  };
  await add('static',result.static,'.pptx');
  if(result.dynamic!==result.native)await add('dynamic',result.dynamic,'.pptx');
  await add('native',result.native,'.pptx');
  for(const key of ['player','mobilePlayer','rehearsal'])await add(key,result[key],'.html');
  for(const key of ['video','mobileVideo','verticalVideo'])await add(key,result[key],'.mp4');
  for(const key of ['srt','vtt']){
    const file=result.captions?.files?.find(f=>path.basename(f)==='preview.'+key);
    await add(key,file,'.'+key);
  }
  await add('audience',result.audience?.file,'.zip');
  await add('inspection',result.inspection?.html,'.html');
  return out;
}

async function preview(file) {
  const image=await loadImage(await readFile(file));
  const ratio=Math.min(1,1040/image.width,780/image.height);
  const canvas=createCanvas(Math.max(1,Math.round(image.width*ratio)),Math.max(1,Math.round(image.height*ratio)));
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return 'data:image/jpeg;base64,'+canvas.toBuffer('image/jpeg',88).toString('base64');
}

// The caller supplies the trusted render list and, when available, the
// verified timeline for this exact deck. Hidden slides leave numbering gaps.
export async function writeStartPage(dir,result,{files,slides=[],timeline}){
  const paths=await links(dir,result);
  const visible=timeline?.pages??files.map((_,i)=>({
    page:i+1,label:slides[i]?.title
  })).filter(p=>!slides[p.page-1]?.hidden);
  const pages=[];
  for(const {page,label,startMs,durationMs,cues} of visible){
    if(!Number.isInteger(page)||page<1||page>files.length||slides[page-1]?.hidden)
      throw Error('入口预览页码与定稿不一致');
    pages.push({page,label:label||'第 '+page+' 页',thumb:await preview(files[page-1]),
      ...(paths.video?{startMs,durationMs,cues:cues.map(({atMs,text})=>({atMs,text}))}:{})});
  }
  const data={pages,files:paths,mode:result.mode,durationMs:paths.video?timeline?.durationMs:undefined};
  const template=await readFile(new URL('./outputs.html',import.meta.url),'utf8');
  const license=await readFile(new URL('../../LICENSE',import.meta.url),'utf8');
  const script=template.match(/<script id="controls">([\s\S]+?)<\/script>/u)?.[1];
  if(!script||license.includes('-->'))throw Error('入口模板不完整');
  const hash=createHash('sha256').update(script.replaceAll('\r\n','\n')).digest('base64');
  const html=template.replace('__SCRIPT_HASH__',()=>hash)
    .replace('<!--license-->',()=>'<!--\n'+license+'\n-->')
    .replace('__DECK__',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
  const file=path.join(dir,'index.html');
  await writeFile(file,html,{flag:'wx',mode:0o600});
  return file;
}
