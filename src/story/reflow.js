import {comparisonMatches,chartChoices} from './comparison.js';
import {flowNodes} from './canvas.js';
import {arrivalTime} from './direction.js';
import {canvasFont} from './composition.js';

function designBounds(o,size) {
  const b=o.bounds;
  if(!b||!size||o.hidden||o.reason==='隐藏对象'||b.x<0||b.y<0||b.w<=0||b.h<=0||
    b.x+b.w>size.width||b.y+b.h>size.height)return;
  return {x:b.x*1280/size.width,y:b.y*720/size.height,w:b.w*1280/size.width,h:b.h*720/size.height};
}
const key=s=>s.normalize('NFKC').replace(/\s+/gu,'');

// Recover the labels by where the presenter left them, never by their
// ordinal XML ids. Custom routes and offshore diagrams keep the full page.
export function routeLabels(record,page,size) {
  const n=record.flowCount;
  if(record.scene!=='word-route'||!Number.isInteger(n)||n<3||n>5)return;
  const matches=flowNodes(n).map(([x,y])=>page.objects.filter(o=>{
    const b=designBounds(o,size);
    return b && ['sp','text'].includes(o.type) && o.text?.trim() && Array.from(o.text).length<=16 &&
      Math.abs(b.x+b.w/2-x)<6 && Math.abs(b.y-y-62)<9 && b.w<238 && b.h<80;
  }));
  if(matches.every(rows=>rows.length===1))return matches.map(([o])=>o);
}

export function plotOrRoute(match,page,size){
  const {scene,phase}=match.record;
  if(!size||!Number.isFinite(phase)||phase<0||phase>=1)return;
  const extras=page.objects.filter(o=>o.id!==match.target && o.id!==match.table?.id);
  if(extras.some(o=>!designBounds(o,size)||!['sp','text'].includes(o.type)||!o.text?.trim()))return;
  if(scene==='word-route'){
    const route=routeLabels(match.record,page,size);
    if(!route || extras.filter(o=>!route.includes(o)).some(o=>designBounds(o,size).y>330))return;
    return {mode:'route',box:[0,0,1280,720],top:204,display:406,phase,
      labels:route.map(o=>o.text.replace(/\s+/gu,' ').trim())};
  }
  const rows=match.table?.rows;
  if(!rows || rows[0]?.length!==2 || !chartChoices(rows).some(k=>scene==='word-'+k))return;
  const obj=page.objects.find(o=>o.id===match.table.id && o.type==='graphicFrame');
  if(!obj || !designBounds(obj,size) || !comparisonMatches(match.record,rows,obj.bounds,size))return;
  // A note, a pasted logo, or a changed unit on the graph must not vanish.
  const labels=new Set(rows.flat().map(key));
  if(scene==='word-share')labels.add('100%');
  if(extras.some(o=>designBounds(o,size).y>235 && !labels.has(key(o.text))))return;
  const box={
    'word-trend':[24,266,658,358],
    'word-share':[16,218,588,412],
    'word-bars':[694,260,586,376],
    'word-funnel':[694,260,586,376]
  }[scene];
  const display=Math.round(360*box[3]/box[2])*2;
  return {mode:'plot',kind:scene.slice(5),phase,rows,box,top:204,display};
}

// An extra native picture on a recognized two-column slide is retained
// at the exact aspect ratio of its saved bounds, along with its credit.
export function pictureDetail(match,page,size){
  const {scene}=match.record;
  if(!size || !['word-launch','word-phased','word-delivery','word-count'].includes(scene))return;
  const others=page.objects.filter(o=>o.id!==match.target);
  if(others.some(o=>!designBounds(o,size)||!['pic','sp','text'].includes(o.type)))return;
  const pics=others.filter(o=>o.type==='pic');
  if(pics.length!==1)return;
  const pic=designBounds(pics[0],size);
  const copy=others.filter(o=>o.type!=='pic');
  if(scene==='word-count'){
    if(Math.abs(pic.x-610)>1||pic.y>1||Math.abs(pic.w-670)>1||Math.abs(pic.h-720)>1)return;
    if(copy.some(o=>!o.text?.trim()||designBounds(o,size).x+designBounds(o,size).w>604))return;
    const footer=copy.filter(o=>designBounds(o,size).y>=608);
    const metric=copy.filter(o=>key(o.text)===match.record.countLabel);
    if(metric.length!==1||footer.length>1||copy.length>4||(footer[0]?.text.length||0)>32)return;
    return {mode:'count',box:[0,434,610,202],top:656,display:238,inset:pic,
      metric:metric[0].text.trim(),caption:footer[0]?.text.trim()||''};
  }
  if(copy.some(o=>!o.text?.trim()||designBounds(o,size).x+designBounds(o,size).w>564))return;
  if(scene==='word-delivery'){
    if(pic.x<900||pic.w<180||pic.y<75||pic.y+pic.h>630)return;
    return {mode:'receiver',box:[566,0,714,720],display:726,top:196,composite:true};
  }
  if(pic.x<38||pic.x+pic.w>565||pic.w<220||pic.h<120||pic.y<240||
    pic.y+pic.h>580||pic.w/pic.h<1||pic.w/pic.h>2.6)return;
  const footer=copy.filter(o=>designBounds(o,size).y>=pic.y+pic.h);
  if(footer.length!==1 || Array.from(footer[0].text).length>38 ||
    /左图|右图|上图|下图|右上|左上|左下|右下|图中左|图中右|on the (left|right)/iu.test(footer[0].text) || copy.some(o=>{
    const b=designBounds(o,size);
    return b.y<pic.y+pic.h && b.y+b.h>pic.y;
  }))return;
  // The inset comes from the verified foreground matte including the
  // presenter's actual crop, never from an image path in an input file.
  return {mode:'inset',box:[404,0,876,720],display:592,top:190,inset:pic,
    caption:footer[0].text.replace(/\s+/gu,' ').trim()};
}

export function activeLabel(view,progress) {
  const turn=view.phase+progress;
  const t=turn-Math.floor(turn);
  if(view.mode==='route'){
    let i=0;
    while(i<view.labels.length-1 && t>=arrivalTime(i+1,view.labels.length)-.015)i++;
    return i;
  }
  if(view.mode!=='plot')return -1;
  const n=view.rows.length-1;
  if(view.kind!=='trend')return Math.floor(n*t);
  const u=Math.max(0,Math.min(1,(t-.04)/.86));
  return Math.round(u*u*(3-2*u)*(n-1));
}

export function mobileLabels(ctx,view,active){
  const select=({text,x,y,w,size,color,right=false,bold=false})=>{
    const font=canvasFont(text);
    const draw=()=>{ctx.font=(bold?'bold ':'')+size+'px '+(font?'"'+font+'"':'sans-serif');};
    draw();
    while(size>18&&ctx.measureText(text).width>w){size--;draw();}
    if(ctx.measureText(text).width>w)throw Error('竖屏图表标签过长');
    ctx.fillStyle=color;ctx.textAlign=right?'right':'left';ctx.fillText(text,x,y);
  };
  ctx.save();ctx.textBaseline='middle';
  const ink='#F0F8FF',accent='#FFCA7B',grey='#A7C3CE';
  if(view.mode==='route'){
    const n=view.labels.length,h=Math.min(80,288/n),start=765-h*(n-1)/2;
    for(const [i,text]of view.labels.entries()){
      const y=start+i*h,now=active===i;
      if(i){ctx.fillStyle=active>=i?'#CD994C':'#345763';ctx.fillRect(65,y-h+7,2,h-14);}
      ctx.beginPath();ctx.arc(66,y,now?10:6,0,2*Math.PI);
      ctx.fillStyle=now?accent:i<active?'#C6A26F':'#5D8798';ctx.fill();
      select({text:String(i+1).padStart(2,'0'),x:100,y,w:64,size:24,color:now?accent:grey});
      select({text,x:164,y,w:500,size:now?35:30,color:now?accent:ink,bold:now});
    }
  }else if(view.mode==='plot'){
    const start=view.top+view.display+12,h=Math.min(54,(918-start)/view.rows.length);
    for(const [i,row]of view.rows.entries()){
      const y=start+h*(i+.5),now=i===active+1;
      const color=now?accent:i?ink:grey,size=Math.min(i?31:25,Math.floor(h*.75));
      if(now){ctx.fillStyle='#224451';ctx.fillRect(32,y-h/2,656,h);ctx.fillStyle=accent;ctx.fillRect(32,y-h/2,5,h);}
      const pie=i>0 && view.kind==='share';
      if(pie){
        ctx.beginPath();ctx.arc(63,y,7,0,Math.PI*2);
        ctx.fillStyle=['#55DACF','#C6E5F0','#FF9B50','#789CCF','#BFAADE','#F8D778'][i-1];ctx.fill();
      }
      select({text:row[0],x:pie?85:52,y,w:276,size,color,bold:now});
      select({text:row[1],x:665,y,w:289,size,color,right:true,bold:now});
    }
  }
  ctx.restore();
}
