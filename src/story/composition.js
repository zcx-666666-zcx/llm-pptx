import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import {readFile} from 'node:fs/promises';

// This pass runs only inside checkedSpecs. A PPTX that has already been
// saved by a speaker never passes through the authoring layout engine.
const ctx=createCanvas(4,4).getContext('2d');
const fonts=new Set(GlobalFonts.families.map(f=>f.family));
const east=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/u;
const fallbacks=['PingFang SC','Microsoft YaHei','Microsoft YaHei UI','Noto Sans CJK SC','Source Han Sans SC','WenQuanYi Micro Hei','SimHei','Heiti TC','Songti SC','SimSun','Noto Sans SC'];
export function canvasFont(text, family) {
  if (family && fonts.has(family) && (!east.test(text) || fallbacks.includes(family))) return family;
  if (east.test(text)) return fallbacks.find(f=>fonts.has(f));
  return ['Arial','Helvetica','Liberation Sans','DejaVu Sans'].find(f=>fonts.has(f));
}
function measure(run,theme) {
  const r={...theme.text[run.style],...run};
  const size=(r.sizePt||18)*4/3;
  const font=canvasFont(r.text,theme.fonts[r.font]||r.font);
  ctx.font=(r.bold?'bold ':'')+size+'px '+(font?'"'+font+'"':'sans-serif');
  const nominal=Array.from(r.text).reduce((w,ch)=>w+(east.test(ch)?size:0),0);
  const width=Math.max(nominal,ctx.measureText(r.text).width)+Math.max(0,(r.spacingPt||0)*4/3)*(r.text.length-1);
  return {width,height:size*1.12};
}

// Older GenOffice uses an estimated width and extra inset even when
// the original font is absent. Apply the same estimate on the authoring
// machine so exchanging a deck doesn't send its last glyph to a new line.
export function fallbackScale(runs,boxWidth) {
  const width=runs.reduce((v,r)=>v+Array.from(r.text).reduce((s,ch)=>
    s+(/[^\x00-\x7F]/.test(ch)?1:0.58),0)*r.sizePt*(r.bold?1.41:1.36),0);
  return (boxWidth-8)/width;
}
function reserveHeadingWidth(el,theme) {
  if(el.paragraphs.length!==1)return;
  const [p]=el.paragraphs;
  if(p.bullet || p.runs.length!==1 || p.runs[0].link)return;
  const [run]=p.runs, resolved={...theme.text[run.style],...run};
  if(!resolved.bold || !(resolved.sizePt>=24) || !east.test(run.text))return;
  const scale=fallbackScale([resolved],el.w);
  // Only a near fit is a candidate. Leave long headings to the wrapping
  // pass, and do not make small headings smaller than the type hierarchy.
  if(scale<.83 || scale>=1)return;
  const sizePt=Math.max(24,Math.floor(resolved.sizePt*scale));
  if(sizePt>=resolved.sizePt)return;
  run.sizePt=sizePt;
  return {action:'font-margin',fromPt:resolved.sizePt,toPt:sizePt};
}
export function textBounds(el,theme) {
  let height=0,rows=0,widest=0;
  for (const p of el.paragraphs) {
    let width=0,h=0;
    for (const r of p.runs) {
      const dim=measure(r,theme);
      width+=dim.width;
      h=Math.max(h,dim.height);
    }
    const n=Math.max(1,Math.ceil(width/Math.max(1,el.w-5)));
    height+=h*n*(p.lineSpacingPct||100)/100+((p.spaceBeforePt||0)+(p.spaceAfterPt||0))*4/3;
    rows+=n;
    widest=Math.max(widest,width);
  }
  return {height:Math.ceil(height+5),rows,widest:Math.ceil(widest)};
}
const overlappingColumns=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>3;
const following=(el,items)=>Math.min(720,...items.filter(b=>b!==el && b.y>el.y && overlappingColumns(el,b)).map(b=>b.y));
const visibleText=el=>el.paragraphs.flatMap(p=>p.runs.map(r=>r.text)).join('');
const words=new Intl.Segmenter('zh-CN',{granularity:'word'});
const boundary=(a,b)=>!(/^[，。、。）》】！：；？,.%!?)\s]/u.test(b) || /[（《【“]$/u.test(a) ||
  (/\d[ ]*$/u.test(a)&&/^(?:[.,，％%\d]|万|亿|齿|公里|毫秒|千瓦|小时|次|年|月|日|个|元|元件)/u.test(b)));
function wrap(p,limit,theme) {
  if(p.runs.length!==1 || p.bullet || p.runs[0].link)return [p];
  const r=p.runs[0],s=r.text;
  if(measure(r,theme).width<=limit)return [p];
  const breaks=Array.from(words.segment(s),t=>t.index).filter(i=>i && boundary(s.slice(0,i),s.slice(i))).concat(s.length);
  const result=[];
  for(let start=0;start<s.length;){
    let at=start;
    for(const i of breaks){
      if(i<=start) continue;
      if(measure({...r,text:s.slice(start,i)},theme).width>limit)break;
      at=i;
    }
    if(at===start)return [p];
    result.push({...p,runs:[{...r,text:s.slice(start,at)}]});
    start=at;
  }
  return result;
}
function fit(el,theme,room,original) {
  const runs=el.paragraphs.flatMap(p=>p.runs);
  const point=r=>r.sizePt||theme.text[r.style]?.sizePt||18;
  // Keep the hierarchy and all wording. Prefer available space to smaller
  // type. Mixed-number callouts are intentional and are never broken up.
  if(!runs.length || el.paragraphs.some(p=>p.runs.length!==1))return;
  const smallest=Math.min(...runs.map(point));
  const floor=Math.min(smallest,smallest>=27?24:smallest>=16?15:13);
  for(let delta=0;delta<=Math.min(smallest-floor,Math.floor(smallest*.23));delta++){
    const option=structuredClone(el);
    for(const p of option.paragraphs)if(delta)p.runs[0].sizePt=point(p.runs[0])-delta;
    option.paragraphs=option.paragraphs.flatMap(p=>wrap(p,el.w-9,theme));
    let bounds=textBounds(option,theme);
    if(bounds.height>room && option.paragraphs.every(p=>(p.lineSpacingPct||100)>106)){
      for(const p of option.paragraphs)p.lineSpacingPct=106;
      bounds=textBounds(option,theme);
    }
    if(bounds.height<=room && bounds.widest<=el.w-4 && visibleText(option)===original) {
      option.h=Math.min(room,Math.max(el.h,bounds.height));
      return {option,delta,rows:bounds.rows};
    }
  }
}

// Sample the area the text can actually occupy, ignoring the empty tail
// of a tall text box. The final check still uses pixels from GenOffice.
const transfer=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const lum=(r,g,b)=>.2126*transfer(r/255)+.7152*transfer(g/255)+.0722*transfer(b/255);
const rgb=value=>/^#[\da-f]{6}$/i.test(value)?lum(...value.slice(1).match(/../g).map(s=>parseInt(s,16))):null;
const contrast=(l,r)=>(Math.max(l,r)+.05)/(Math.min(l,r)+.05);
const round=x=>Math.round(x*100)/100;
export function contrastChoice(value,palette,values) {
  if(!values.length || rgb(value)===null)return;
  const score=c=>{
    const light=rgb(c);
    if(light===null)return 0;
    const rates=values.map(v=>contrast(light,v)).sort((a,b)=>a-b);
    return rates[Math.floor(rates.length*.12)];
  };
  const before=score(value);
  if(before>=3.5)return;
  const [color,after]=Array.from(new Set(palette)).map(c=>[c,score(c)]).sort((a,b)=>b[1]-a[1])[0]||[];
  if(after>=4.5 && after>before+1)return {color,before:round(before),after:round(after)};
}

function harmonize(el,theme,bg,changes,index) {
  const {height,widest}=textBounds(el,theme), {data,width:w,height:h}=bg;
  const left=el.paragraphs.every(p=>(p.align||'left')==='left');
  const values=[];
  for(let y=el.y+2;y<el.y+Math.min(height,el.h);y+=4)for(let x=el.x+3;x<el.x+(left?Math.min(widest,el.w):el.w);x+=5){
    const i=4*(Math.floor(y*h/720)*w+Math.floor(x*w/1280));
    if(i>=0 && i<data.length && data[i+3]===255)values.push(lum(data[i],data[i+1],data[i+2]));
  }
  const palette=['white','ink','text','background','paper'].map(k=>theme.colors[k]).filter(Boolean);
  const seen=new Set();
  for(const p of el.paragraphs)for(const r of p.runs){
    if(r.highlight || r.link)continue;
    const key=r.color||theme.text[r.style]?.color||'text';
    const before=theme.colors[key]||key;
    const choice=contrastChoice(before,palette,values);
    if(!choice)continue;
    r.color=choice.color;
    if(!seen.has(before))changes.push({box:index,action:'contrast',from:before,to:choice.color,
      estimatedBefore:choice.before,estimatedAfter:choice.after});
    seen.add(before);
  }
}
export async function sampleBackdrop(file) {
  const image=await loadImage(await readFile(file));
  const sheet=createCanvas(640,360), c=sheet.getContext('2d');
  c.drawImage(image,0,0,640,360);
  return c.getImageData(0,0,640,360);
}

export function composePage(content,theme,backdrop) {
  const page=structuredClone(content),changes=[],warnings=[];
  const items=page.elements.filter(e=>!(e.type==='image' && e.x===0 && e.y===0 && e.w===1280 && e.h===720));
  const texts=items.filter(e=>e.type==='text' && e.paragraphs?.length);
  for(const [i,el] of texts.entries()){
    if(el.rot || el.valign!=='top' || !visibleText(el).trim()) continue;
    const margin=reserveHeadingWidth(el,theme);
    if(margin)changes.push({box:i+1,...margin});
    const before=textBounds(el,theme), until=following(el,items)-el.y;
    const room=Math.floor(until-7), box=i+1;
    const conflict=el.h>until;
    if (conflict && before.height<=room) {
      changes.push({box,action:'trim',from:el.h,to:room});
      el.h=room;
    } else if(conflict || before.height>el.h+4 || before.widest>el.w-4) {
      const result=fit(el,theme,room,visibleText(el));
      if(result){
        const {option,delta,rows}=result;
        if(JSON.stringify(option)!==JSON.stringify(el)) {
          changes.push({box,action:'fit',from:el.h,to:option.h,reducedPt:delta,rows});
          Object.assign(el,option);
        }
      } else if(conflict || before.height>el.h+8) warnings.push({box,code:'check-fit',
        message:'文字可能超出预留区域，请核对断行或将内容拆页。'});
    }
    if(backdrop)harmonize(el,theme,backdrop,changes,box);
  }
  return {page,changes,warnings};
}
