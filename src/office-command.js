import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const tools = fileURLToPath(new URL('../artifacts/.tools/', import.meta.url));
const isFile = file => { try { return statSync(file).isFile(); } catch { return false; } };

export function findOffice({env=process.env,home=homedir(),platform=process.platform}={}) {
  if (env.GENOFFICE_CLI) return env.GENOFFICE_CLI;
  const windows = platform==='win32';
  const launchers = windows ? ['genoffice.exe','genoffice.cmd'] : ['genoffice'];
  const dirs = [];
  try {
    const location = readFileSync(path.join(home,'.genoffice','launcher'),'utf8').trim();
    if (path.isAbsolute(location)) dirs.push(location);
  } catch { /* first launch */ }
  if (windows) {
    if (env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA,'Programs','GenOffice','resources','cli'));
    if (env.ProgramFiles) dirs.push(path.join(env.ProgramFiles,'GenOffice','resources','cli'));
  } else if (platform==='darwin') {
    for (const root of ['/Applications', path.join(home,'Applications'),path.join(tools,'genoffice-0.14.1121')]) {
      dirs.push(path.join(root,'GenOffice.app','Contents','Resources','cli'));
    }
  } else dirs.push('/opt/GenOffice/resources/cli','/opt/genoffice/resources/cli');
  dirs.push(...(env.PATH||env.Path||'').split(path.delimiter).filter(item=>path.isAbsolute(item)));
  for(const dir of dirs) for(const name of launchers) {
    const candidate=path.join(dir,name);
    if (isFile(candidate)) return candidate;
  }
  return 'genoffice';
}

// Mirror the official launcher without cmd.exe. A user path is always an
// individual argv item, including on machines with non-ASCII usernames.
export function officeInvocation(command,args,env=process.env,platform=process.platform,exists=existsSync) {
  if (platform!=='win32'||!/^genoffice\.cmd$/i.test(path.win32.basename(command))) return {command,args,env};
  const here=path.win32.dirname(command);
  const exe=path.win32.resolve(here,'..','..','GenOffice.exe');
  const script=path.win32.join(here,'genoffice.cjs');
  if (!path.win32.isAbsolute(command)||!exists(exe)||!exists(script)) {
    throw Error('请将 GENOFFICE_CLI 指向已安装 GenOffice 的 resources\\cli\\genoffice.cmd 完整路径');
  }
  return {command:exe, args:[script,...args], env:{...env,ELECTRON_RUN_AS_NODE:'1'}};
}

export function chooseFonts(fonts={},platform=process.platform) {
  const choose=(available,preferred)=>{
    const list=Array.isArray(available)?available:[];
    return preferred.find(x=>list.includes(x))||list[0]||preferred[0];
  };
  const defaultCJK = {win32:'Microsoft YaHei',darwin:'PingFang SC'}[platform] || 'Noto Sans CJK SC';
  const cjk = choose(fonts['Simplified CJK'],[defaultCJK,'PingFang SC','Microsoft YaHei','微软雅黑','Noto Sans CJK SC','Source Han Sans SC','DengXian','SimHei','SimSun']);
  return {title:cjk,body:cjk,latin:choose(fonts.Latin,[platform==='darwin'?'Helvetica Neue':'Arial','Arial','Liberation Sans','DejaVu Sans'])};
}
