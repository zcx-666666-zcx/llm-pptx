import path from 'node:path';
import {createHash} from 'node:crypto';
import {NS,loadPackage,readXml,parseXml,serialize,descendants,elements} from './package.js';
const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',CT='http://schemas.openxmlformats.org/package/2006/content-types';
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function embedAmbientMedia(source,clips){
 if(!Array.isArray(clips)||!clips.length||clips.length>3)throw Error('局部动态媒体每次需要 1–3 个片段');
 return embed(source,clips,false);
}

// The legacy experiment still accepts at most three arbitrary overlays.
// A film uses a checked, existing poster once per slide and reuses its
// relationship. This keeps the editable base picture and all captions.
export async function embedSceneMedia(source,clips){
 if(!Array.isArray(clips)||!clips.length||clips.length>60||new Set(clips.map(c=>c.slide)).size!==clips.length)throw Error('每页只能绑定一个动态背景，最多 60 页');
 if(clips.some(c=>!Buffer.isBuffer(c.video)||c.video.toString('ascii',4,8)!=='ftyp'))throw Error('视频不是有效的 MP4 容器');
 return embed(source,clips,true);
}

async function embed(source,clips,scenes){
 for(const c of clips)if(!Number.isInteger(c.slide)||c.slide<1||!/^\d+$/.test(c.target)||!Buffer.isBuffer(c.video)||!Buffer.isBuffer(c.poster)||!c.video.length||!c.poster.length||c.video.length>5*1024*1024||c.poster.length>8*1024*1024||!Number.isInteger(c.durationMs)||c.durationMs<1||c.durationMs>12000)throw Error('媒体参数、时长或大小超出限制');
 const zip=await loadPackage(source),pres=await readXml(zip,'ppt/presentation.xml'),rels=await readXml(zip,'ppt/_rels/presentation.xml.rels'),types=await readXml(zip,'[Content_Types].xml');
 const slideIds=descendants(pres,NS.p,'sldId'),mapping=new Map(descendants(rels,NS.rel,'Relationship').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
 const records=[],modified=new Map();
 for(const clip of clips){
  const ref=slideIds[clip.slide-1];if(!ref)throw Error('媒体页码不存在');
  const target=mapping.get(ref.getAttributeNS(NS.r,'id'));if(!target)throw Error('媒体页面关系缺失');
  const file=target.startsWith('/')?target.slice(1):path.posix.normalize(`ppt/${target}`);if(!file.startsWith('ppt/slides/'))throw Error('页面路径异常');
  const doc=modified.get(file)||await readXml(zip,file);modified.set(file,doc);
  if(['0','false'].includes(doc.documentElement.getAttribute('show')))throw Error('隐藏页保持原样');
  const tree=descendants(doc,NS.p,'spTree')[0];const picture=elements(tree).find(n=>n.localName==='pic'&&descendants(n,NS.p,'cNvPr')[0]?.getAttribute('id')===clip.target);
  if(!picture||descendants(picture,NS.a,'videoFile').length)throw Error('媒体目标必须是实际静态图片');
  const geometry=elements(picture).find(n=>n.localName==='spPr');if(!geometry)throw Error('图片没有显式几何');
  const newId=String(Math.max(...descendants(doc,NS.p,'cNvPr').map(n=>Number(n.getAttribute('id'))))+1);
  const token=digest(clip.video).slice(0,24),posterToken=digest(clip.poster).slice(0,24),movie=`ambient-${token}.mp4`,poster=`ambient-${posterToken}.jpg`;
  const relFile=path.posix.join(path.posix.dirname(file),'_rels',path.posix.basename(file)+'.rels'),sr=await readXml(zip,relFile);
  const existing=new Set(descendants(sr,NS.rel,'Relationship').map(n=>n.getAttribute('Id')));let counter=1;
  const add=(type,target)=>{let id;do{id=`rIdAmbient${counter++}`;}while(existing.has(id));existing.add(id);const r=sr.createElementNS(NS.rel,'Relationship');r.setAttribute('Id',id);r.setAttribute('Type',type);r.setAttribute('Target',target);sr.documentElement.appendChild(r);return id;};
  const videoRel=add(REL+'/video','../media/'+movie),mediaRel=add('http://schemas.microsoft.com/office/2007/relationships/media','../media/'+movie);
  const posterRel=scenes?descendants(picture,NS.a,'blip')[0]?.getAttributeNS(NS.r,'embed'):add(REL+'/image','../media/'+poster);
  if(scenes){
   if(!/^[a-zA-Z_][\w.-]*$/.test(posterRel||''))throw Error('缺少本地图片关系');
   const rel=descendants(sr,NS.rel,'Relationship').find(n=>n.getAttribute('Id')===posterRel&&n.getAttribute('TargetMode')!=='External');
   if(!rel||!rel.getAttribute('Type').endsWith('/image'))throw Error('背景图片关系异常');
   const ref=rel.getAttribute('Target');
   const img=ref.startsWith('/')?ref.slice(1):path.posix.normalize(path.posix.join(path.posix.dirname(file),ref));
   if(!zip.file(img)||!(await zip.file(img).async('nodebuffer')).equals(clip.poster))throw Error('动态背景和原图不匹配');
   if(descendants(doc,NS.p,'spTgt').some(n=>n.getAttribute('spid')===clip.target))throw Error('原图已有动画，不能覆盖');
  }
  const node=parseXml(`<p:pic xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}"><p:nvPicPr><p:cNvPr id="${newId}" name="Ambient loop ${clip.slide}"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:videoFile r:link="${videoRel}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${mediaRel}"/></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${posterRel}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill></p:pic>`).documentElement;
  const imported=doc.importNode(node,true);imported.appendChild(geometry.cloneNode(true));tree.insertBefore(imported,picture.nextSibling);
  let timing=descendants(doc,NS.p,'timing')[0];
  if(!timing){timing=doc.importNode(parseXml(`<p:timing xmlns:p="${NS.p}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" nodeType="tmRoot"><p:childTnLst/></p:cTn></p:par></p:tnLst></p:timing>`).documentElement,true);doc.documentElement.insertBefore(timing,elements(doc.documentElement).find(n=>n.localName==='extLst')||null);}
  const root=descendants(timing,NS.p,'cTn').find(n=>n.getAttribute('nodeType')==='tmRoot'),children=root&&elements(root).find(n=>n.localName==='childTnLst');if(!children)throw Error('不支持此页面的时间轴结构');
  let serial=Math.max(...descendants(timing,NS.p,'cTn').map(n=>Number(n.getAttribute('id'))))+1;
  const video=parseXml(`<p:par xmlns:p="${NS.p}"><p:cTn id="${serial++}" fill="remove"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:video><p:cMediaNode vol="0" showWhenStopped="1"><p:cTn id="${serial++}" dur="${clip.durationMs}" repeatCount="indefinite" fill="remove"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${newId}"/></p:tgtEl></p:cMediaNode></p:video></p:childTnLst></p:cTn></p:par>`).documentElement;children.insertBefore(doc.importNode(video,true),children.firstChild);
  if(scenes){
   // Keep loop playback off the finite main sequence. A media call at
   // the beginning of the first automatic group starts playback in Office.
   const seq=descendants(timing,NS.p,'cTn').find(n=>n.getAttribute('nodeType')==='mainSeq');
   const first=seq&&descendants(seq,NS.p,'cTn')[0];
   const group=first&&elements(first).find(n=>n.localName==='childTnLst');
   if(group&&descendants(first,NS.p,'cond')[0]?.getAttribute('delay')==='0'){
    const play=parseXml(`<p:par xmlns:p="${NS.p}"><p:cTn id="${serial++}" presetID="1" presetClass="mediacall" presetSubtype="0" fill="hold" nodeType="withEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:cmd type="call" cmd="playFrom(0.0)"><p:cBhvr><p:cTn id="${serial++}" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${newId}"/></p:tgtEl></p:cBhvr></p:cmd></p:childTnLst></p:cTn></p:par>`).documentElement;
    group.insertBefore(doc.importNode(play,true),group.firstChild);
   }
  }
  zip.file(relFile,serialize(sr));zip.file(`ppt/media/${movie}`,clip.video);
  if(!scenes)zip.file(`ppt/media/${poster}`,clip.poster);
  records.push({slide:clip.slide,sourcePicture:clip.target,mediaObject:newId,videoPart:`ppt/media/${movie}`,bytes:clip.video.length,durationMs:clip.durationMs,loop:'object',trigger:'slide-entry',playback:'unverified'});
 }
 for(const[file,doc]of modified)zip.file(file,serialize(doc));
 for(const[extension,type]of[['mp4','video/mp4'],['jpg','image/jpeg']])if(!descendants(types,CT,'Default').some(n=>n.getAttribute('Extension').toLowerCase()===extension)){const n=types.createElementNS(CT,'Default');n.setAttribute('Extension',extension);n.setAttribute('ContentType',type);types.documentElement.appendChild(n);}
 zip.file('[Content_Types].xml',serialize(types));
 return{buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),report:{slides:slideIds.length,media:records,playback:'unverified',manualAdvancePreserved:true,originalObjectsRetained:true}};
}
