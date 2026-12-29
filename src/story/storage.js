import {constants} from 'node:fs';
import {access,lstat,stat,statfs} from 'node:fs/promises';
import path from 'node:path';

const MiB=1024**2;

export async function freeBytes(dir,probe=statfs){
  try{
    const {bavail,bsize}=await probe(dir,{bigint:true});
    if(bsize<=0n)return null;
    const value=Number(bavail*bsize);
    return Number.isSafeInteger(value)?Math.max(0,value):null;
  }catch{
    // Some virtual and remote drives do not implement statfs.
    return null;
  }
}

export function spaceLabel(n){
  if(n===null)return '可用空间未知';
  return '可用 '+(n>=1024*MiB?(n/MiB/1024).toFixed(1)+' GiB':Math.floor(n/MiB)+' MiB');
}

// An advisory only. The 12-slide example with speaker review, multiple
// videos and Office audit copies takes several hundred MiB in a single run.
export function storageWarning(n) {
  if(n!==null&&n<512*MiB)return '输出盘'+spaceLabel(n)+'。制作多版影片可能需要更多空间，可用 --output 选择其他磁盘。';
}

// No write probes or directory creation. Paths are deliberately absent from
// this part of the doctor report so it can be shared for troubleshooting.
export async function storageProbe(dir){
  const requested=path.resolve(dir);
  let target=requested;
  try{
    while(true){
      let info;
      try{info=await stat(target);}
      catch(error){
        const parent=path.dirname(target);
        if(error.code!=='ENOENT'||parent===target)throw error;
        // A broken link is not a directory that can simply be created.
        if(await lstat(target).catch(e=>{if(e.code!=='ENOENT')throw e;}))throw error;
        target=parent;
        continue;
      }
      if(!info.isDirectory())return {ok:false,reason:'ENOTDIR'};
      await access(target,constants.W_OK|constants.X_OK);
      return {ok:true,exists:target===requested,availableBytes:await freeBytes(target)};
    }
  }catch(error){
    return {ok:false,reason:error.code||'UNKNOWN'};
  }
}
