import {readdir,lstat,readFile,realpath,unlink} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile),digest=b=>createHash('sha256').update(b).digest('hex');
const inside=(root,file)=>file!==root&&!path.relative(root,file).startsWith('..'+path.sep)&&!path.isAbsolute(path.relative(root,file));
async function walk(root){const files=[];for(const entry of await readdir(root,{withFileTypes:true})){if(['.git','node_modules','.worktrees'].includes(entry.name)||entry.isSymbolicLink())continue;const p=path.join(root,entry.name);if(entry.isDirectory())files.push(...await walk(p));else if(entry.isFile())files.push(p);}return files;}
async function unlinkedPath(root,file){if(!inside(root,file))return false;let current=root;for(const bit of path.relative(root,file).split(path.sep)){current=path.join(current,bit);if((await lstat(current)).isSymbolicLink())return false;}return await realpath(file)===file;}
// Keep ambiguous names on volumes that commonly ignore case. Only exclude a
// same-name reference if this scan actually saw a different regular file.
const spelling=value=>['win32','darwin'].includes(process.platform)?value.normalize('NFC').toLowerCase():value;
function referencesFile(source,text,file,mayRefer){
 const name=spelling(path.basename(file));
 if(path.basename(source)!=='run-manifest.json')return spelling(text).includes(name);
 // Another generated manifest resolves its path fields against its own run.
 // Unknown prose stays protected; equal basenames alone are not cross-run use.
 const visit=(value,field='')=>{
  if(Array.isArray(value))return value.some(v=>visit(v,field));
  if(value&&typeof value==='object')return Object.entries(value).some(([key,v])=>visit(key)||visit(v,key));
  if(typeof value!=='string')return false;
  const label=spelling(value);
  if(!label.includes(name))return false;
  const native=path.sep==='\\'?value.replaceAll('\\','/'):value;
  const qualified=(path.isAbsolute(value)||/^[A-Za-z0-9._-]+\//.test(native))&&!/[\n\r;`]/.test(value);
  if(label.endsWith(name)&&(qualified||(label===name&&['path','outputs'].includes(field))))return mayRefer(path.resolve(path.dirname(source),value));
  return true;
 };
 try{return visit(JSON.parse(text));}catch{return true;}
}
export async function editorOrFileOpen(file){
 try{await exec('lsof',['-t','--',file],{timeout:10000});return true;}catch(error){if(error.code!==1)return true;}
 if(!/\.(pptx|docx|xlsx)$/i.test(file))return false;
 try{await exec('genoffice',['selection',file,'--json'],{timeout:10000});return true;}catch(error){try{return JSON.parse(error.stdout).error!=='file_not_open_in_gui';}catch{return true;}}
}
export async function reviewCleanup({root,apply=false,isOpen=editorOrFileOpen,scanRoot=root}={}){
 const requested=path.resolve(scanRoot);
 root=await realpath(root);scanRoot=await realpath(scanRoot);
 const files=await walk(scanRoot),candidates=[];let removedBytes=0;
 const referenceScan=async()=>{
  const documents=[],known=new Map();
  for(const file of await walk(scanRoot)){
   known.set(file,file);
   if(requested!==scanRoot)known.set(path.join(requested,path.relative(scanRoot,file)),file);
   if(/\.(json|jsonl|md|mjs|js|txt|html|css|log)$/i.test(file)&&(await lstat(file)).size<8*1024*1024)
    documents.push(file);
  }
  return {documents,known};
 };
 for(const manifestFile of files.filter(p=>path.basename(p)==='run-manifest.json'&&inside(root,p))){
  let manifest;try{manifest=JSON.parse(await readFile(manifestFile,'utf8'));}catch{continue;}
  for(const item of manifest.temporary||[]){
   const dir=path.dirname(manifestFile),file=path.resolve(dir,item.path||'.');
   const candidate={path:file,bytes:item.bytes||0,manifest:manifestFile,sha256:item.sha256,reproduce:item.reproduce,referenceStatus:'not-checked',editorStatus:'not-checked',eligible:false,removed:false};candidates.push(candidate);
   const verify=async()=>{
    const current=JSON.parse(await readFile(manifestFile,'utf8'));if(JSON.stringify(current)!==JSON.stringify(manifest))throw Error('运行清单已变化，保留并重新评审');
    if(manifest.status!=='success')throw Error('失败或未完成运行保留');
    if(item.role!=='intermediate'||!item.reproduce?.command?.length||!item.reproduce.inputs?.length)throw Error('没有明确的可再生中间文件记录');
    if(!await unlinkedPath(dir,file))throw Error('越界或符号链接');
    const info=await lstat(file);if(!info.isFile()||info.nlink!==1)throw Error('不是独立普通文件');
    if(!/^[a-f0-9]{64}$/.test(item.sha256||'')||info.size!==item.bytes||digest(await readFile(file))!==item.sha256)throw Error('文件大小或哈希已变化');
    for(const input of item.reproduce.inputs){const p=path.resolve(dir,input.path);if(!inside(scanRoot,p)||digest(await readFile(p))!==input.sha256)throw Error('再生输入缺失或发生变化');}
    candidate.referenceStatus='checking';
    const {documents,known}=await referenceScan();
    const mayRefer=p=>!known.has(p)||spelling(known.get(p))===spelling(file);
    for(const source of documents){
     if(source===manifestFile||source===file)continue;
     if(referencesFile(source,await readFile(source,'utf8'),file,mayRefer)){
      candidate.referenceStatus={referencedBy:source};
      throw Error(`仍被引用：${source}`);
     }
    }
    candidate.referenceStatus='checked-no-text-references';
    const outputs=(manifest.outputs||[]).map(x=>path.resolve(dir,typeof x==='string'?x:x.path));
    if(outputs.some(p=>spelling(path.basename(p))===spelling(path.basename(file))&&mayRefer(p)))throw Error('交付或证据文件保留');
    candidate.editorStatus=(await isOpen(file))?'open-or-unknown':'checked-not-open';if(candidate.editorStatus==='open-or-unknown')throw Error('文件正在使用或占用状态未知');candidate.revalidatedAt=new Date().toISOString();
    return info;
   };
   try{
    await verify();candidate.eligible=true;candidate.reason='清单归属、输入哈希、无引用与未占用检查通过';
    if(apply){await verify();await unlink(file);candidate.removed=true;removedBytes+=item.bytes;}
   }catch(error){candidate.eligible=false;candidate.reason=error.code==='ENOENT'?'文件已不存在':error.message;}
  }
 }
 return {checkedAt:new Date().toISOString(),mode:apply?'apply':'dry-run',removedBytes,candidates,retainedPolicy:'未登记、交付、验证证据及归属不明历史文件保留'};
}
