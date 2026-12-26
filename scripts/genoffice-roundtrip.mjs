import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {packageSnapshot} from '../src/story/snapshot.js';
import {findOffice} from '../src/office-command.js';
export {packageSnapshot};
import {runOwnedProcess,withBuildLock} from '../src/run-resources.js';
const project=fileURLToPath(new URL('../',import.meta.url));
export async function connect(){
 let session,id=0;
 async function rpc(method,params){const r=await fetch('http://127.0.0.1:3093/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...(session?{'Mcp-Session-Id':session}:{})},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),signal:AbortSignal.timeout(30000)});session=r.headers.get('mcp-session-id')||session;const text=await r.text(),j=JSON.parse(text.startsWith('event:')?text.split('\n').find(l=>l.startsWith('data: ')).slice(6):text);if(j.error||j.result?.isError)throw Error(JSON.stringify(j.error||j.result));return j.result;}
 await rpc('initialize',{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'starlink-native-roundtrip',version:'2'}});
 return async(name,args)=>{const r=await rpc('tools/call',{name,arguments:args});const text=r.content?.find(c=>c.type==='text')?.text;try{return JSON.parse(text);}catch{return {text,raw:r};}};
}
export async function roundtrip(input,directory,{lease}={}){
 return withBuildLock(path.join(project,'artifacts'),async()=>{
  await mkdir(directory,{recursive:true});const copy=path.join(directory,'editor-copy.pptx'),bytes=await readFile(input);await writeFile(copy,bytes,{flag:'wx'});
  let call=await connect();const evidence={input,copy,startedAt:new Date().toISOString(),playback:'unverified',operations:[]};
  const save=()=>writeFile(path.join(directory,'roundtrip.json'),JSON.stringify(evidence,null,2)+'\n');await save();
  try{
   evidence.before=await packageSnapshot(bytes);evidence.operations.push(await call('open_in_genoffice',{path:copy}));
   let deck;for(let n=0;n<6;n++){try{deck=await call('read_deck',{document:copy});break;}catch(error){if(n===5)throw error;await new Promise(r=>setTimeout(r,400));}}
   await writeFile(path.join(directory,'live-before.json'),JSON.stringify(deck,null,2)+'\n',{flag:'wx'});
   const pages=deck.pages||deck.slides||deck.deck?.slides||deck.detail?.pages;
   if(!Array.isArray(pages))throw Error(`Cannot find native page array: ${Object.keys(deck)}`);
   const page=pages.at(-1),objects=page.elements||page.objects;
   const target=objects.find(e=>e.text&&/照片|来源|事实/.test(e.text))||objects.filter(e=>e.text).at(-1);if(!target)throw Error('No native text target for edit verification');
   const text=(target.text||'')+' · 编辑回读核验';
   evidence.operations.push(await call('apply_slide_ops',{document:copy,ops:[{op:'setText',target:{slide:pages.length-1,el:target.id},paragraphs:[{runs:[{text}]}]},{op:'setTransform',target:{slide:pages.length-1,el:target.id},box:{x:target.x,y:target.y,cx:target.w,cy:target.h}}]}));
   evidence.operations.push(await call('open_documents',{action:'save',target:copy}));
   // Saving is awaited explicitly, and the file must contain the edit on disk.
   const read=JSON.parse((await runOwnedProcess(findOffice(),['slides','read',copy,'--full','--json'])).stdout);await writeFile(path.join(directory,'disk-after.json'),JSON.stringify(read,null,2)+'\n',{flag:'wx'});
   if(!JSON.stringify(read).includes('编辑回读核验'))throw Error('Native save not confirmed on disk');
   evidence.operations.push(await call('open_documents',{action:'close',target:copy}));
   evidence.operations.push(await call('open_in_genoffice',{path:copy}));
   call=await connect();
   let reopened;for(let n=0;n<6;n++){try{reopened=await call('read_deck',{document:copy});break;}catch(error){if(n===5)throw error;await new Promise(r=>setTimeout(r,400));}}
   if(!JSON.stringify(reopened).includes('编辑回读核验'))throw Error('Reopen did not retain edited text');
   await writeFile(path.join(directory,'live-reopened.json'),JSON.stringify(reopened,null,2)+'\n',{flag:'wx'});
   evidence.after=await packageSnapshot(await readFile(copy));
   evidence.structurePreserved=JSON.stringify(evidence.before)===JSON.stringify(evidence.after);
   evidence.status=evidence.structurePreserved?'passed':'changed-on-save';
   evidence.editSavedAndReopened=true;evidence.completedAt=new Date().toISOString();await save();
   await call('open_documents',{action:'close',target:copy});return evidence;
  }catch(error){evidence.status='failed';evidence.failure=error.message;await save();throw error;}
 },lease);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){if(!process.argv[2]||!process.argv[3])throw Error('Usage: node scripts/genoffice-roundtrip.mjs input.pptx evidence-directory');const r=await roundtrip(path.resolve(process.argv[2]),path.resolve(process.argv[3]));console.log(JSON.stringify({status:r.status,structurePreserved:r.structurePreserved,copy:r.copy}));}
