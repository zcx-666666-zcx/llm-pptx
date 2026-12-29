import { tmpdir } from 'node:os';
import { artifacts } from './story/run.js';
import { storageProbe, spaceLabel, storageWarning } from './story/storage.js';
import { findOffice, chooseFonts } from './office-command.js';
import { runOwnedProcess } from './run-resources.js';

export function supportedNode(version) {
  const [major,minor]=version.replace(/^v/,'').split('.').map(Number);
  return major>22 || (major===22 && minor>=16);
}

export async function diagnose(exec=runOwnedProcess,{output=artifacts}={}) {
  const checks=[];
  async function test(id,name,how,fix) {
    try {
      const info=await how();
      if (!info) throw Error('检查没有返回结果');
      checks.push({id,name,ok:true,info});
      return true;
    } catch (error) {
      const reason=error.code==='ERR_MODULE_NOT_FOUND'?error.message.split('\n')[0]:
        error.code||error.message?.split('\n')[0];
      if (error.code==='ERR_MODULE_NOT_FOUND' && /Cannot find module .+[/\\]src[/\\]/.test(reason))
        fix='请重新下载并解压完整技能包，核对 CHECKSUMS.txt 中的文件清单';
      checks.push({id,name,ok:false,reason,fix});
      return false;
    }
  }
  const run=async (exe,...args)=>(await exec(exe,args,{timeout:30000,maxBuffer:5*1024*1024})).stdout;
  const node=await test('node','Node.js',()=>supportedNode(process.version)&&process.version,'安装 Node.js 22.16 或更高版本');
  const deps=await test('packages','项目依赖',async()=>{
    const {createCanvas}=await import('@napi-rs/canvas');
    const canvas=createCanvas(8,8);
    await import('./story/workflow.js');
    return canvas.toBuffer('image/png').length>0 && '模块与画布可用';
  },'在项目目录执行 npm ci --ignore-scripts，允许安装本机架构的 optional dependencies');
  const cli=findOffice();
  const office=await test('office','GenOffice',async()=>{
    const version=(await run(cli,'--version')).trim();
    const caps=JSON.parse(await run(cli,'capabilities','--json'));
    if(caps.status!=='ok') throw Error('capabilities 不可用');
    const fonts=chooseFonts(caps.detail?.fonts);
    return version+' · '+fonts.body+' / '+fonts.latin+(caps.detail?.fonts?'':'（按系统选择）');
  },'安装 GenOffice 并启动一次，或设置 GENOFFICE_CLI 为完整启动器路径');
  const encoder=await test('encoder','FFmpeg H.264',async()=>{
    const version=(await run('ffmpeg','-version')).split(/\s+/)[2];
    if(!/\blibx264\b/.test(await run('ffmpeg','-hide_banner','-encoders'))) throw Error('缺少 libx264 编码器');
    return version+' · libx264';
  },'安装带 libx264 的 FFmpeg 并加入 PATH');
  const filters=await test('filters','FFmpeg 滤镜',async()=>{
    const listing=await run('ffmpeg','-hide_banner','-filters');
    const needed=['palettegen','xfade'];
    const missing=needed.filter(name=>!new RegExp('\\b'+name+'\\b').test(listing));
    if(missing.length) throw Error('缺少 '+missing.join(', '));
    return needed.join(' / ');
  },'检查 FFmpeg 滤镜和 PATH');
  const probe=await test('probe','ffprobe',async()=>(await run('ffprobe','-version')).split(/\s+/)[2],
    '将 ffprobe 与 ffmpeg 放在 PATH 中');
  const extract=node&&deps, editable=extract&&office;
  const storage={output:await storageProbe(output),temporary:await storageProbe(tmpdir()),workspace:await storageProbe(artifacts)};
  return {system:process.platform,arch:process.arch,checks,storage,ready:{extract,editable,
    preview:editable&&encoder&&filters&&probe}};
}

export function describe(report) {
  const {checks,system,arch,ready,storage}=report;
  const locations=[];
  if(storage){
    for(const [key,name] of [['output','输出目录'],['temporary','临时目录'],['workspace','项目构建锁目录']]){
      const probe=storage[key];
      if(!probe.ok){
        const issue=probe.reason==='ENOTDIR'?'路径含有同名文件':'请检查挂载状态和权限';
        locations.push('× '+name+'  '+issue+'（'+probe.reason+'）');
      }else{
        const base=probe.exists?'':'（按已有上级目录估算）';
        locations.push('· '+name+'  '+spaceLabel(probe.availableBytes)+base);
      }
    }
    const notice=storage.output.ok&&storageWarning(storage.output.availableBytes);
    if(notice)locations.push(notice);
  }
  const best=ready.preview?'可以制作动态 PPT、离线网页与视频':ready.editable?'可以制作可编辑静态稿和原生动画':
    ready.extract?'可以提取 Word 和校验讲稿':'需要先准备运行环境';
  const summary=storage&&Object.values(storage).some(p=>!p.ok)?'请检查目录与权限':best;
  return [`llm-pptx · ${system} ${arch} · ${summary}`,...checks.map(c=>c.ok?`✓ ${c.name}  ${c.info}`:
    `× ${c.name}  ${c.reason}\n  ${c.fix}`),...locations,'目录仅检查可见权限，可用空间会变化。放映效果需用实际文件验证。'].join('\n');
}
