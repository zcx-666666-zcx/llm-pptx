import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createCanvas} from '@napi-rs/canvas';
import {measureInk,photoStats,similarImage} from '../src/story/quality.js';
import {selectPhotos,imageChoices} from '../src/story/images.js';
import {loadGallery,readGalleryPicture,galleryMatches} from '../src/story/gallery.js';

function pixels(color) {
  const ctx=createCanvas(128,72).getContext('2d');
  ctx.fillStyle='#112238';ctx.fillRect(0,0,128,72);
  if(color){ctx.fillStyle=color;ctx.fillRect(14,12,35,7);}
  return ctx.getImageData(0,0,128,72);
}

test('a missing, dim or legible shape is detected relative to its actual background',()=>{
  const r={x:100,y:100,w:450,h:140};
  const bg=pixels();
  assert.equal(measureInk(bg,bg,r).issue,'missing-ink');
  assert.equal(measureInk(pixels('#444455'),bg,r).issue,'low-contrast');
  assert.equal(measureInk(pixels('#fafafa'),bg,r).issue,null);
  assert.equal(measureInk(pixels('#ffffff'),bg,{...r,x:780}).issue,'missing-ink');
  const signature=photoStats(bg).signature;
  assert(similarImage(signature,signature.map(n=>n+3)));
  assert(!similarImage(signature,signature.map(n=>255-n)));
});

function makePhoto(kind) {
  const c=createCanvas(1200,720),ctx=c.getContext('2d');
  ctx.fillStyle=kind?'#203a50':'#ededed';ctx.fillRect(0,0,c.width,c.height);
  if(kind){
    ctx.fillStyle='#d4dbde';
    for(let i=0;i<c.width;i+=40)ctx.fillRect(i,kind===3?365:10,22,335);
    if(kind===2){ctx.fillStyle='#eea55d';ctx.fillRect(50,10,32,20);}
  }
  return c.toBuffer('image/jpeg',90);
}

test('a private contact sheet ranks actual pixels and reuses neither flat nor near-identical images',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'photo check '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const assets=[0,1,2,3].map(makePhoto);
  const pics=assets.map((_,i)=>({title:'File:Ocean '+i+'.jpg',index:i,imageinfo:[{
    url:'https://upload.wikimedia.org/'+i+'.jpg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Ocean'+i+'.jpg',
    width:1200,height:720,mime:'image/jpeg',extmetadata:{Artist:{value:'Author'},LicenseShortName:{value:'CC BY 4.0'}}
  }]}));
  const fetchImpl=async url=>{
    assert(!url.toString().includes('private'));
    if(url.hostname==='commons.wikimedia.org') return Response.json({query:{pages:pics}});
    assert.equal(url.hostname,'upload.wikimedia.org');
    return new Response(assets[Number(url.pathname[1])]);
  };
  const pages=[1,2].map(id=>({id,title:'Ocean',kind:'content',body:'private',pictures:[],tables:[],blocks:[id],query:'Ocean'}));
  const draft={pages,title:'Ocean'},result=await selectPhotos(draft,{pictures:[]},dir,{online:true,fetchImpl});
  assert.equal(result.selections.length,2,JSON.stringify(result.warnings));
  assert.deepEqual(result.records.map(r=>r.asset?.title),[pics[1].title,pics[3].title]);
  assert(result.selections[1].candidates.some(a=>a.duplicate));
  assert(!result.selections[0].candidates[0].usable);
  for(const s of result.selections){
    assert.equal(s.candidates.filter(x=>x.selected).length,1);
    assert.equal((await readFile(path.join(dir,s.sheet))).toString('ascii',1,4),'PNG');
    assert(!JSON.stringify(s).includes(dir));
  }
  assert.equal(imageChoices(draft,result.records).choices.length,2);
});

test('a local photo library is usable offline and raw folders require credit review',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'本地图库 '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const folder=path.join(dir,'产品素材');
  await mkdir(folder);await writeFile(path.join(folder,'车间-生产线.jpg'),makePhoto(1));
  const page={id:1,kind:'content',blocks:[1],title:'参观生产线',body:'厂区',tables:[],pictures:[]};
  const result=await selectPhotos({title:'车间',pages:[page]},{pictures:[]},path.join(dir,'output'),
    {library:folder,fetchImpl:()=>assert.fail('网络访问')});
  assert.equal(result.records[0].asset.origin,'library');
  assert(result.warnings.some(w=>w.includes('使用权')));
  assert.equal(result.selections[0].origin,'library');
  assert(!JSON.stringify(result.selections).includes(folder));
});

test('curated assets are confined to the gallery and pinned by digest',async t=>{
  const gallery=await loadGallery('examples/starlink-film/gallery.json');
  const found=galleryMatches({title:'卫星部署',body:''},gallery);
  assert.equal(found.length,1);
  assert.equal((await readGalleryPicture(found[0])).author,'Official SpaceX Photos');
  await assert.rejects(readGalleryPicture({...found[0],sha256:'a'.repeat(64)}),/改变/);
  assert.equal(galleryMatches({title:'星链',query:'海洋'},gallery).length,0);
  const dir=await mkdtemp(path.join(tmpdir(),'gallery '));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const manifest=JSON.parse(await readFile('examples/starlink-film/gallery.json','utf8'));
  const filename=path.join(dir,'images.json');
  for(const name of ['../doc.jpg','/tmp/file.jpg','D:\\private\\pic.png']){
    manifest.pictures[0].file=name;
    await writeFile(filename,JSON.stringify(manifest));
    await assert.rejects(loadGallery(filename),/图库目录/);
  }
});
