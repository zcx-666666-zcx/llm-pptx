import {readFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {imageSize} from 'image-size';
import {sha256} from './document.js';
import {two,readJSON,writeJSON} from './run.js';

export const posterSource=process.platform+'-'+process.arch;

// The portable index binds all render parameters, original media names,
// starting phases and hashes. This detects accidental changes to a working
// copy. It is not a signature authenticating a third-party archive.
const binding=(index,recipe)=>sha256(JSON.stringify([index.scenes,recipe]));
export async function bindRecipe(dir,recipe) {
  const file=path.join(dir,'index.json');
  // A stand-alone recipe (no frame index) cannot request a tolerant match.
  const index=await readJSON(file).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(index)await writeJSON(file,{...index,recipeSha256:binding(index,recipe)});
}

export function checkRecipe(index,recipe) {
  if(!Object.hasOwn(index,'recipeSha256'))return false;
  if(index.recipeSha256!==binding(index,recipe))throw Error('配方或场景索引已改变，请恢复配套文件');
  return true;
}

async function rgb(bytes,record) {
  const {type,width,height}=imageSize(bytes);
  if(type!=='jpg'||width!==record.width||height!==record.height||width*height>3840*2160)
    throw Error('底图格式或尺寸变化');
  const im=await loadImage(bytes);
  if(im.width!==width||im.height!==height)throw Error('底图尺寸不一致');
  const canvas=createCanvas(width,height);
  canvas.getContext('2d').drawImage(im,0,0);
  // Keep owned pixels across the next asynchronous decode. The native
  // drawing surface may already have been collected at that point.
  return Buffer.from(canvas.data());
}

// Two builds of Skia may round a few antialiased edges differently. Compare
// every RGB component, including the worst outlier. A mean alone could hide
// an altered decimal point. Never substitute the new raster for the original.
async function differences(saved,generated,record) {
  const a=await rgb(saved,record),b=await rgb(generated,record);
  let peak=0,sum=0,changed=0;
  for(let i=0;i<a.length;i++){
    if(i%4===3)continue;
    const d=Math.abs(a[i]-b[i]);
    peak=Math.max(peak,d);
    sum+=d;
    if(d)changed++;
  }
  const channels=a.length*.75;
  return {peak,mean:sum/channels,changedFraction:changed/channels};
}

export function posterGuard(run,dir,index,recipe) {
  const bound=checkRecipe(index,recipe);
  return async (page,bytes,phase)=>{
    const rec=index.scenes[page-1];
    const error='第 '+page+' 页底图不能由当前场景复现，请保留已保存稿并检查素材或渲染器版本';
    if(rec?.page!==page||rec.phase!==phase)throw Error('第 '+page+' 页底图或动画起点不匹配');
    const digest=sha256(bytes);
    if(!bound){
      if(digest!==rec.sha256)throw Error(error);
      return bytes;
    }
    if(rec.picture!==two(page)+'.jpg')throw Error('底图名称与页码不匹配');
    const file=path.join(dir,rec.picture),info=await lstat(file);
    if(!info.isFile()||info.size>15*1024*1024)throw Error('请检查原底图文件');
    const original=await readFile(file);
    if(sha256(original)!==rec.sha256)throw Error('第 '+page+' 页原底图摘要发生变化，请恢复原文件');
    if(digest===rec.sha256)return original;
    if(!rec.renderer||rec.renderer===posterSource)throw Error(error);
    const diff=await differences(original,bytes,rec);
    if(diff.peak>12||diff.mean>.01||diff.changedFraction>.01)throw Error(error);
    (run.state.posterChecks??=[]).push({page,from:rec.renderer,to:posterSource,
      original:rec.sha256,rendered:digest,...diff,kept:'original'});
    return original;
  };
}
