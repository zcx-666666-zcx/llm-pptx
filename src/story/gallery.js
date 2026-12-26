import path from 'node:path';
import {lstat,realpath,readFile,readdir} from 'node:fs/promises';
import {imageSize} from 'image-size';
import {z} from 'zod';
import {sha256} from './document.js';

const line=z.string().trim().min(1).max(320).regex(/^[^\u0000-\u001f]+$/);
const link=z.string().url().max(1500).refine(s=>{
  const u=new URL(s);
  return u.protocol==='https:'&&!u.username&&!u.password;
});
const manifest=z.object({
  version:z.literal(1),pictures:z.array(z.object({
    file:line,tags:z.array(line).min(1).max(32),title:line,author:line,license:line,
    source:link.optional(),terms:link.optional(),sha256:z.string().regex(/^[a-f0-9]{64}$/).optional()
  }).strict()).min(1).max(500)
}).strict();
const photo=/\.(png|jpe?g|webp)$/i;
const clean=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const words=text=>[...new Intl.Segmenter('zh',{granularity:'word'}).segment(text)]
  .filter(w=>w.isWordLike).map(w=>clean(w.segment)).filter(x=>x.length>=2);
const titleOf=name=>path.basename(name,path.extname(name));

// A folder is a convenience for private drafts. A manifest carries explicit
// credit on redistribution. Neither may pull in files outside its own root.
export async function loadGallery(input) {
  const file=path.resolve(input),info=await lstat(file);
  const folder=info.isDirectory();
  if (!folder && (!info.isFile() || info.size>1024*1024 || !/\.json$/i.test(file))) {
    throw Error('本地图库需要目录或 1 MiB 以内的 JSON 清单');
  }
  const root=await realpath(folder?file:path.dirname(file));
  let raw;
  if(folder){
    const pictures=(await readdir(root,{withFileTypes:true})).filter(e=>e.isFile()&&!e.name.startsWith('.')&&photo.test(e.name))
      .map(e=>e.name).sort().map(name=>({file:name,title:titleOf(name),author:'本地图库',
        license:'发布前需核对作者和使用权',tags:[titleOf(name),...words(titleOf(name)).slice(0,30)]}));
    if(!pictures.length)throw Error('图库目录中没有 JPG、PNG 或 WebP 文件');
    raw={version:1,pictures};
  }else raw=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''));
  const data=manifest.parse(raw);
  const pictures=[];
  for(const [index,entry] of data.pictures.entries()){
    if (!photo.test(entry.file)||path.isAbsolute(entry.file)||path.win32.isAbsolute(entry.file)||
        entry.file.includes(':')||entry.file.split(/[\\/]/).includes('..')) throw Error('图片必须在图库目录内');
    const local=path.resolve(root,entry.file),target=await realpath(local);
    const rel=path.relative(root,target);
    if (!rel || rel==='..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) throw Error('图片必须在图库目录内');
    const tags=[...new Set(entry.tags.map(clean).filter(t=>t.length>=2 && !/^\d+$/.test(t)))];
    pictures.push({...entry,file:target,tags,index:index+1,origin:'library',reviewed:!folder});
  }
  return pictures;
}

export function galleryMatches(page,library){
  const query=clean(page.query||''),head=clean(page.title),body=clean(page.body||'');
  return library.map(candidate=>{
    const score=candidate.tags.reduce((n,tag)=>Math.max(n,
      query ? query===tag?12:query.includes(tag)?8:0 : head.includes(tag)?7:body.includes(tag)?4:0),0);
    return {...candidate,score};
  }).filter(c=>c.score>0).sort((a,b)=>b.score-a.score||a.index-b.index);
}

export async function readGalleryPicture(item) {
  const info=await lstat(item.file);
  if(!info.isFile()||info.size>15*1024*1024) throw Error('图片须为 15 MiB 以内的普通文件');
  const bytes=await readFile(item.file);
  const hash=sha256(bytes);
  if(item.sha256 && hash!==item.sha256)throw Error('已登记的图片发生改变');
  const {width,height,type}=imageSize(bytes);
  if(!['png','jpg','webp'].includes(type)||width<240||height<160||width*height>40000000) throw Error('尺寸或格式不合适');
  return {...item,sha256:hash,width,height,type};
}
