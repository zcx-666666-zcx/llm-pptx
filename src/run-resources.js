import {mkdir,open,readFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pipeline} from 'node:stream/promises';
import {officeInvocation} from './office-command.js';
const exec=promisify(execFile);
const leases=new WeakMap();
export async function withBuildLock(root, task, lease) {
  root=path.resolve(root);
  if(lease&&leases.get(lease)===root)return task(lease);
  await mkdir(root,{recursive:true});
  const file=path.join(root,'.codex-build.lock'),token=randomUUID();
  let handle;const ownedLease=Object.freeze({});
  try{handle=await open(file,'wx',0o600);}catch(error){if(error.code==='EEXIST')throw Error(`项目构建锁已占用：${file}；请核实原任务状态，不自动抢占`);throw error;}
  try{await handle.writeFile(JSON.stringify({pid:process.pid,token,startedAt:new Date().toISOString(),root:path.resolve(root)}));await handle.close();await taskGuard();leases.set(ownedLease,root);return await task(ownedLease);}
  finally{leases.delete(ownedLease);await handle?.close().catch(()=>{});try{const saved=JSON.parse(await readFile(file,'utf8'));if(saved.token===token)await unlink(file);}catch(error){if(error.code!=='ENOENT')throw error;}}
  async function taskGuard(){const state=JSON.parse(await readFile(file,'utf8'));if(state.token!==token)throw Error('构建锁发生变化');}
}
export async function runOwnedProcess(command,args,{cwd,env,signal,timeout=180000,maxBuffer=4*1024*1024,killGraceMs=500,input}={}){
 if(signal?.aborted)throw Error('任务已取消');
 const started=Date.now();
 return new Promise((resolve,reject)=>{
  const group=process.platform!=='win32';
  const spec=officeInvocation(command,args,env);
  const child=spawn(spec.command,spec.args,{cwd,env:spec.env,windowsHide:true,detached:group,stdio:[input?'pipe':'ignore','pipe','pipe']});
  let stdout='',stderr='',reason=null,peak=0,busy=false,killTimer;
  const kill=sig=>{if(!child.pid)return;try{if(group)process.kill(-child.pid,sig);else child.kill(sig);}catch(error){if(error.code!=='ESRCH')reason ||= error;}};
  const stop=message=>{reason ||= Error(message);kill('SIGTERM');killTimer ||= setTimeout(()=>kill('SIGKILL'),killGraceMs);};
  // Await the encoder's stdin drain. Holding decoded frames for the entire
  // presentation would consume several gigabytes and hide upstream errors.
  const pumped=input?pipeline(input,child.stdin).catch(error=>{reason ||= error;kill('SIGTERM');}):null;
  const sample=async()=>{
   if(busy||!group||!child.pid)return;busy=true;
   try{
    const {stdout:table}=await exec('ps',['-axo','pid=,ppid=,rss='],{timeout:1500,maxBuffer:1024*1024});
    const rows=table.trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number)),owned=new Set([child.pid]);
    let changed=true;while(changed){changed=false;for(const [pid,ppid]of rows)if(owned.has(ppid)&&!owned.has(pid)){owned.add(pid);changed=true;}}
    peak=Math.max(peak,rows.filter(([pid])=>owned.has(pid)).reduce((sum,r)=>sum+r[2],0));
   }catch{}finally{busy=false;}
  };
  void sample();const sampling=setInterval(sample,200),timer=setTimeout(()=>stop('子进程执行超时'),timeout);
  const abort=()=>stop('任务已取消');signal?.addEventListener('abort',abort,{once:true});
  const collect=key=>chunk=>{if(key==='stdout')stdout+=chunk;else stderr+=chunk;if(Buffer.byteLength(stdout)+Buffer.byteLength(stderr)>maxBuffer)stop('子进程输出超过限制');};
  child.stdout.setEncoding('utf8').on('data',collect('stdout'));child.stderr.setEncoding('utf8').on('data',collect('stderr'));
  const finish=()=>{clearInterval(sampling);clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);kill('SIGKILL');};
  child.on('error',error=>{finish();reject(error);});
  child.on('close',async(code)=>{
   if(pumped)await pumped;
   finish();const metrics={elapsedMs:Date.now()-started,sampledChildPeakRssKb:peak||null,sampleIntervalMs:200,scope:'owned CLI process and descendants; shared GenOffice application excluded'};
   if(reason||code!==0){const error=reason||Error(`${path.basename(command)} 执行失败 (${code})`);Object.assign(error,{stdout,stderr,metrics});reject(error);}else resolve({stdout,stderr,metrics});
  });
 });
}
