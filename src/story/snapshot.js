import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadPackage,readXml,NS,descendants,serialize,elements} from '../package.js';

export async function packageSnapshot(buffer){
 const zip=await loadPackage(buffer),pres=await readXml(zip,'ppt/presentation.xml'),refs=await readXml(zip,'ppt/_rels/presentation.xml.rels'),map=new Map(descendants(refs,NS.rel,'Relationship').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')])),pages=[];
 for(const [i,id]of descendants(pres,NS.p,'sldId').entries()){
  const target=map.get(id.getAttributeNS(NS.r,'id')),file=target.startsWith('/')?target.slice(1):path.posix.normalize('ppt/'+target),doc=await readXml(zip,file);
  pages.push({slide:i+1,objects:descendants(doc,NS.p,'cNvPr').map(n=>n.getAttribute('id')),geometry:descendants(doc,NS.a,'xfrm').map(n=>({transform:['rot','flipH','flipV'].map(a=>[a,n.getAttribute(a)]),points:elements(n).map(c=>({kind:c.localName,values:[...Array(c.attributes.length)].map((_,i)=>{const a=c.attributes.item(i);return [a.name,a.value];}).sort()}))})),pictures:descendants(doc,NS.p,'pic').length,hidden:doc.documentElement.getAttribute('show')==='0',motionPaths:descendants(doc,NS.p,'animMotion').map(n=>n.getAttribute('path')),scales:descendants(doc,NS.p,'animScale').length,rotations:descendants(doc,NS.p,'animRot').length,media:descendants(doc,NS.p,'video').length,repeats:descendants(doc,NS.p,'cTn').filter(n=>n.hasAttribute('repeatCount')).map(n=>n.getAttribute('repeatCount')),clickGates:descendants(doc,NS.p,'cond').filter(n=>n.getAttribute('delay')==='indefinite').length});
 }
 const media={};for(const [name,file]of Object.entries(zip.files))if(name.startsWith('ppt/media/')&&!file.dir)media[name]=createHash('sha256').update(await file.async('nodebuffer')).digest('hex');
 return {pages,media};
}
