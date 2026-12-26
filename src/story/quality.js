import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {two,writeJSON,readJSON} from './run.js';

const channel=Array.from({length:256},(_,i)=>{
  const n=i/255;
  return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4;
});
const luminance=(data,i)=>channel[data[i]]*0.2126+channel[data[i+1]]*0.7152+channel[data[i+2]]*0.0722;
const round=n=>Math.round(n*100)/100;
const difference=(a,b,i)=>Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
const ratio=(l,r)=>(Math.max(l,r)+0.05)/(Math.min(l,r)+0.05);

// Compare the real output with the same region of the *original* backdrop.
// This catches missing glyphs and engines silently losing light text on navy.
// Estimates concern visible pixels, not a general accessibility certification.
export function measureInk(actual,background,rect,letters=1) {
  const {width,height,data}=actual;
  if(width!==background.width||height!==background.height) throw Error('页面和底图尺寸不一致');
  const sx=width/1280,sy=height/720;
  const x0=Math.max(0,Math.floor(rect.x*sx)),y0=Math.max(0,Math.floor(rect.y*sy));
  const x1=Math.min(width,Math.ceil((rect.x+rect.w)*sx)),y1=Math.min(height,Math.ceil((rect.y+rect.h)*sy));
  const bins=new Uint32Array(211);
  let painted=0,clear=0;
  for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
    const i=4*(y*width+x);
    if(difference(data,background.data,i)<32)continue;
    const contrast=ratio(luminance(data,i),luminance(background.data,i));
    bins[Math.min(210,Math.floor(10*contrast))]++;painted++;
    if(contrast>=3)clear++;
  }
  let up=0,high=0;
  for(let n=bins.length-1;n>=0;n--){
    up+=bins[n];
    if(up>=Math.max(1,painted*0.2)){high=n/10;break;}
  }
  const minimum=Math.max(3,Math.ceil(letters*4*sx*sy));
  return {painted,clear,contrastP80:high,
    issue:painted<minimum?'missing-ink':clear<minimum || high<3?'low-contrast':null};
}

async function pixels(file,w,h) {
  const img=await loadImage(await readFile(file));
  const width=w||img.width,height=h||img.height;
  const c=createCanvas(width,height).getContext('2d');
  c.imageSmoothingQuality='high';
  c.drawImage(img,0,0,width,height);
  return c.getImageData(0,0,width,height);
}
export async function inspectReadability(files,specDir,scenes) {
  const report={version:1,method:'saved-page-vs-poster',pages:[],warnings:[]};
  for(const [i,file] of files.entries()) {
    const id=two(i+1);
    const spec=await readJSON(path.join(specDir,id+'.json'));
    const sheet=await pixels(file);
    const backdrop=await pixels(path.join(scenes,id+'.jpg'),sheet.width,sheet.height);
    const items=spec.elements.filter(el=>el.type==='text'&&el.paragraphs?.length);
    const boxes=[];
    for (const [index,el] of items.entries()) {
      const count=Array.from(el.paragraphs.flatMap(p=>p.runs).map(r=>r.text).join('').replace(/\s/g,'')).length;
      if(!count)continue;
      const result=measureInk(sheet,backdrop,el,count);
      boxes.push({index,count,...result});
      if (result.issue) report.warnings.push({slide:i+1,box:index,code:result.issue,
        message:`第 ${i+1} 页第 ${index+1} 个文本框${result.issue==='missing-ink'?'未测到足够的可见笔画':'与背景的对比度偏低'}，请检查渲染图`});
    }
    report.pages.push({page:i+1,boxes});
  }
  report.textBoxes=report.pages.reduce((n,p)=>n+p.boxes.length,0);
  return report;
}

export async function auditVisuals(dir,files,specDir,scenes) {
  const report=await inspectReadability(files,specDir,scenes);
  const file=path.join(dir,'readability.json');
  await writeJSON(file,report);
  return {file,warnings:report.warnings,checked:report.textBoxes};
}

// A downsampled crop lets us compare photographic candidates at a common
// projection size. Metadata relevance and license checks precede this step.
export function photoStats({width:w,height:h,data}) {
  const ys=new Float32Array(w*h),signature=[];
  let sum=0,square=0,clipped=0,edges=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=y*w+x,i=k*4;
    const l=(data[i]*0.213+data[i+1]*0.715+data[i+2]*0.072)*data[i+3]/255;
    ys[k]=l;sum+=l;square+=l*l;
    if(l<=6||l>=250)clipped++;
    if(x&&y)edges+=Math.abs(l-ys[k-1])+Math.abs(l-ys[k-w]);
  }
  for(let j=0;j<6;j++)for(let i=0;i<10;i++) {
    const a=Math.floor(i*w/10),b=Math.floor((i+1)*w/10);
    const c=Math.floor(j*h/6),d=Math.floor((j+1)*h/6);
    let s=0;
    for(let y=c;y<d;y++)for(let x=a;x<b;x++)s+=ys[y*w+x];
    signature.push(Math.round(s/Math.max(1,(b-a)*(d-c))));
  }
  const n=w*h,deviation=Math.sqrt(Math.max(0,square/n-(sum/n)**2));
  const detail=edges/Math.max(1,2*(w-1)*(h-1));
  const quality=Math.min(1,deviation/44)+Math.min(1,detail/11)-Math.max(0,detail-36)/70-2*clipped/n;
  return {brightness:round(sum/n),deviation:round(deviation),detail:round(detail),
    clipped:round(clipped/n),quality:round(quality),signature};
}

export function similarImage(a,b) {
  return a?.length===60 && b?.length===60 && a.reduce((s,n,i)=>s+Math.abs(n-b[i]),0)/60<6;
}

export async function photoCandidate(asset) {
  const stats=photoStats(await pixels(asset.file,120,72));
  const {signature,...quality}=stats;
  const usable=stats.deviation>=7 && stats.detail>=0.65 && stats.clipped<0.9;
  const score=round(asset.score+quality.quality*1.15);
  return {signature,quality,usable,score};
}

// Contact sheets stay in the private working directory. They never enter
// a release or affect attribution of the actually selected image.
export async function candidateSheet(dir,number,items,prefix='') {
  if(!items.length) return;
  const sheet=createCanvas(items.length*304,193);
  const c=sheet.getContext('2d');
  c.fillStyle='#071b2e';c.fillRect(0,0,sheet.width,sheet.height);
  for(const [i,item] of items.entries()) {
    const pic=await loadImage(await readFile(item.asset.file));
    const scale=Math.min(288/pic.width,151/pic.height);
    const w=pic.width*scale,h=pic.height*scale;
    const left=i*304;
    c.drawImage(pic,left+(304-w)/2,8+(151-h)/2,w,h);
    c.fillStyle=item.selected?'#76F0C8':'#E3ECF1';
    c.font='14px sans-serif';
    c.fillText((i+1)+'    '+item.asset.width+' x '+item.asset.height+(item.selected?'    SELECTED':''),left+12,182);
  }
  const file=prefix+'candidates-'+two(number)+'.png';
  const {writeFile}=await import('node:fs/promises');
  await writeFile(path.join(dir,file),sheet.toBuffer('image/png'),{flag:'wx',mode:0o600});
  return file;
}
