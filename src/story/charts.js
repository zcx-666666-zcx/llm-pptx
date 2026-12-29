import { chartSeries,comparisonLayout } from './comparison.js';
import { dot,fill,fract,gradient,halo,lerp,line,loop,pointAt,smooth,TAU } from './canvas.js';
import { polygon } from './spacecraft.js';

const ink='#0E455B', amber='#D34F18', paper='#F2F5F6';
const palette=['#55DACF','#C6E5F0','#FF9B50','#789CCF','#BFAADE','#F8D778'];
function arrow(c,x,y) {
  polygon(c,[[x-7,y-7],[x+4,y],[x-7,y+7]],amber);
}
function slice(c,x,y,r,start,end,color,weight) {
  c.beginPath();
  c.arc(x,y,r,start,end);
  c.lineWidth=weight;c.strokeStyle=color;c.lineCap='butt';c.stroke();
}
function trend(c,values,{base,end,centers}) {
  // Fixed zero baseline. Connect observations with straight segments so
  // interpolation cannot invent overshoots or dips.
  const lo=565,hi=333, max=Math.max(...values);
  const points=values.map((n,i)=>[lerp(base+18,end-18,i/(values.length-1)),lerp(lo,hi,n/max)]);
  const left=points[0][0],right=points.at(-1)[0];
  for (let i=0;i<=4;i++) {
    const y=lerp(hi,lo,i/4);
    line(c,[[left,y],[right,y]],i===4?'#98B0B9':'#BACFD9',1,i===4?[]:[4,7]);
  }
  polygon(c,[[left,lo],...points,[right,lo]],gradient(c,[0,hi,0,lo],[[0,'#57B6B78F'],[1,'#90D6E10F']]));
  line(c,points,ink,3.5);
  for (const p of points){dot(c,p,6,ink);dot(c,p,2.35,paper);}
  return loop(c.canvas,(ctx,t)=>{
    const progress=smooth((t-0.04)/0.86);
    const step=progress*(points.length-1);
    const [x,y]=pointAt(points,progress);
    const active=Math.round(step);
    const a=smooth(t*14)*(1-smooth((t-0.92)/0.08));
    ctx.globalAlpha=a;
    line(ctx,[...points.slice(0,Math.floor(step)+1),[x,y]],amber,4.2);
    line(ctx,[[x,y],[x,lo]],'#D8733A',1.5,[5,4]);
    arrow(ctx,709,centers[active]); halo(ctx,[x,y],23,'#FF903D',0.75);
    dot(ctx,[x,y],9,amber);dot(ctx,[x,y],4.5,'#FFFFF5');
  });
}
function share(c,values,{centers}) {
  const x=320,y=425, radius=150,night='#0A263B';
  fill(c,night);
  let start=-TAU/4;
  const pieces=values.map((v,i)=>{
    const end=start+v/100*TAU;
    const piece=[start,end];
    slice(c,x,y,radius,start,end,palette[i],56);
    dot(c,[618,centers[i]],8,palette[i]);
    start=end;
    return piece;
  });
  return loop(c.canvas,(ctx,t)=>{
    const i=Math.floor(t*pieces.length), u=fract(t*pieces.length);
    const f=smooth(u*6)*smooth((1-u)*6);
    const [a,b]=pieces[i],m=(a+b)/2;
    // Offset the selected sector radially. Its angular span stays exact.
    const ax=x+Math.cos(m)*10*f, ay=y+Math.sin(m)*10*f;
    slice(ctx,x,y,radius,a,b,night,58);
    slice(ctx,ax,ay,radius,a,b,palette[i],56);
    ctx.globalAlpha=f;
    slice(ctx,ax,ay,radius+33,a,lerp(a,b,smooth(u)),palette[i],3);
    dot(ctx,[618,centers[i]],14,palette[i],2.25);
  });
}
function funnel(c,values,{base,end,centers,rowHeight}) {
  const mid=(base+end)/2, span=(end-base)/2;
  const widths=values.map(v=>v/values[0]*span), h=rowHeight*0.59;
  for (const [i,y] of centers.entries()) {
    const w=widths[i];
    if (i) {
      const last=centers[i-1]+h/2;
      polygon(c,[[mid-widths[i-1],last],[mid+widths[i-1],last],[mid+w,y-h/2],[mid-w,y-h/2]],'#CEDFE2');
    }
    if (w>0) fill(c,gradient(c,[mid-w,y,mid+w,y],[[0,ink],[1,'#0B8984']]),mid-w,y-h/2,2*w,h);
    else dot(c,[mid,y],2,ink);
  }
  return loop(c.canvas,(ctx,t)=>{
    const i=Math.floor(t*values.length),u=fract(t*values.length);
    const y=centers[i],w=widths[i],f=smooth(u*6)*smooth((1-u)*6);
    ctx.globalAlpha=f;
    if(w>0) {
      fill(ctx,gradient(ctx,[mid-w,y,mid+w,y],[[0,'#AD3918'],[1,'#F39944']]),mid-w,y-h/2,2*w,h);
      const v=mid-w+2*w*smooth(u);
      line(ctx,[[v,y-h/2+2],[v,y+h/2-2]],'#FFE8C1',2);
    }
    arrow(ctx,705,y);
  });
}

// Both ends of a dumbbell stay put. A travelling ring, never the value
// itself, moves from the hollow marker to the solid one. Equal values sit
// concentrically, and very close values separate vertically.
function paired(c,{left,values},{base,end,centers,rowHeight},warm) {
  const paper=warm?'#FAF2E5':'#F2F5F6', ink=warm?'#23554C':'#0E455B',amber=warm?'#B44D1C':'#D34F18';
  const max=Math.max(...left,...values), x=v=>lerp(base,end,v/max);
  const mark=(ctx,first,p)=>{
    if(first){dot(ctx,p,11,paper);dot(ctx,p,10,ink,3);}
    else dot(ctx,p,7,amber);
  };
  fill(c,paper);
  const top=centers[0]-rowHeight;
  for (const i of [0,1]) mark(c,!i,[base+10+i*235,top]);
  for(let i=0;i<=4;i++) {
    const p=lerp(base,end,i/4);
    line(c,[[p,centers[0]-rowHeight*.42],[p,centers.at(-1)+rowHeight*.42]],
      warm?(i?'#C9B29D':'#875935'):(i?'#B7CBD1':'#72949C'),1,i?[3,6]:[]);
  }
  const pins=centers.map((y,i)=>{
    const l=x(left[i]),r=x(values[i]), offset=l!==r && Math.abs(r-l)<24?12:0;
    const a=[l,y-offset],b=[r,y+offset];
    line(c,[[base,y],[end,y]],warm?'#E5D5BC':'#D6E3E5',2);
    if(l!==r)line(c,[a,b],gradient(c,[...a,...b],[[0,ink],[1,amber]]),5);
    mark(c,true,a);mark(c,false,b);
    return [a,b];
  });
  return loop(c.canvas,(ctx,t)=>{
    const i=Math.floor(t*pins.length), u=fract(t*pins.length);
    const [a,b]=pins[i], f=smooth((u-.1)/.7), p=a.map((v,j)=>lerp(v,b[j],f));
    ctx.globalAlpha=smooth(u*8)*smooth((1-u)*8);
    arrow(ctx,708,centers[i]);
    if(left[i]!==values[i]){
      line(ctx,[a,p],amber,5);
      mark(ctx,true,a);mark(ctx,false,b);
    }
    dot(ctx,p,16+3*Math.sin(TAU*u),amber,2.4);
    dot(ctx,p,21+3*Math.sin(TAU*u),'#D34F184D',1.5);
  });
}

export function agendaTime({starts,ends,intervals},t) {
  // The pointer and the clock use the same instant, including real gaps.
  return {minute:lerp(starts[0],ends.at(-1),t),row:intervals.findIndex(([a,b])=>a<=t && t<b)};
}

const digits=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
function clock(c,{minute,row},x,y,scale) {
  const hue=row<0?'#93DACB':'#FFCC83';
  c.save();c.translate(x,y);c.scale(scale,scale);
  const cx=-53;
  dot(c,[cx,0],18,'#122521');
  dot(c,[cx,0],18,hue,1.6);
  const point=(turn,r)=>[cx+Math.sin(turn*TAU)*r,-Math.cos(turn*TAU)*r];
  for(let i=0;i<12;i++)line(c,[point(i/12,i%3?14:12.6),point(i/12,15)],hue,i%3?1:1.7);
  line(c,[[cx,0],point(minute/720,9)],'#FFF5E6',3);
  line(c,[[cx,0],point(minute/60,13)],hue,1.8);
  dot(c,[cx,0],2.2,hue);
  // Draw the figures as geometry so they survive an offline font change.
  const m=Math.floor(minute+1e-9);
  const code=String(Math.floor(m/60)).padStart(2,'0')+String(m%60).padStart(2,'0');
  const bars={a:[1,-13,13,-13],b:[14,-11,14,-2],c:[14,2,14,11],d:[1,13,13,13],
    e:[0,2,0,11],f:[0,-11,0,-2],g:[1,0,13,0]};
  for(const [i,ch] of [...code].entries()){
    const left=-20+i*21+(i>1?10:0);
    for(const [key,[x1,y1,x2,y2]] of Object.entries(bars)){
      line(c,[[left+x1,y1],[left+x2,y2]],digits[Number(ch)].includes(key)?hue:'#DFE1BA13',2.8);
    }
  }
  for(const sy of [-5,5])dot(c,[23,sy],1.9,hue);
  c.restore();
}
function agenda(c,series,{base,end,centers,rowHeight,table},warm,dial) {
  const {intervals}=series;
  const x=u=>lerp(base,end,u), height=Math.round(rowHeight*.46);
  const axis=centers[0]-rowHeight*.52, low=centers.at(-1)+rowHeight*.42;
  fill(c,gradient(c,[0,0,1200,720],warm?[[0,'#231510'],[1,'#213B33']]:[[0,'#102B37'],[1,'#061B2B']]));
  line(c,[[base,axis],[end,axis]],'#6894A0',1);
  for(const t of new Set(intervals.flat())){
    const p=x(t);
    line(c,[[p,axis-4],[p,low]],'#3F646D',1,[2,5]);
    line(c,[[p,axis-5],[p,axis+4]],'#A4C2CB',1.5);
  }
  for (const [i,[a,b]] of intervals.entries()) {
    const y=centers[i];
    line(c,[[base,y],[end,y]],'#23495A',1.5);
    fill(c,gradient(c,[x(a),y,x(b),y],warm?[[0,'#4CA18B'],[1,'#D0DFBE']]:[[0,'#318881'],[1,'#95D5C1']]),x(a),y-height/2,x(b)-x(a),height);
    if(i && a>intervals[i-1][1]){
      const l=x(intervals[i-1][1]);
      fill(c,'#FFD39817',l,axis,x(a)-l,low-axis);
    }
  }
  return loop(c.canvas,(ctx,t)=>{
    const pos=x(t);
    if(dial)clock(ctx,agendaTime(series,t),(base+end)/2,table.y+rowHeight/2,Math.min(1,rowHeight/53));
    for(const [i,[a,b]] of intervals.entries()) {
      if(t<a)break;
      const y=centers[i], active=t<b;
      fill(ctx,active?'#FFBA69':'#BDA378',x(a),y-height/2,x(Math.min(t,b))-x(a),height);
      if(active)polygon(ctx,[[701,y-7],[712,y],[701,y+7]],'#FFBA69');
    }
    line(ctx,[[pos,axis],[pos,low]],'#FFF2CC',2);
    dot(ctx,[pos,axis],5,'#FFE9B3');
    halo(ctx,[pos,axis],17,'#FFAF51',.6);
  });
}

export function businessChart(c,page) {
  if (page.variant==='paired' || page.variant==='agenda') {
    const series=chartSeries(page.series?.raw,page.variant);
    if(!series) throw Error('双列比较或时间表失去原始数据，需从 Word 重新生成');
    return (page.variant==='paired'?paired:agenda)(c,series,comparisonLayout(series.labels.length,page.variant),page.theme==='warm',page.dial);
  }
  const values=page.series?.values;
  if(!Array.isArray(values)||values.some(v=>!Number.isFinite(v)||v<0)||Math.max(...values)<=0)
    throw Error('数据图表需要有限、非负数值');
  const geometry=comparisonLayout(values.length,page.variant);
  const charts={trend,share,funnel};
  if(!Object.hasOwn(charts,page.variant)) throw Error('未知图表');
  if(page.variant==='share' && (values.some(n=>!n)||Math.abs(values.reduce((a,b)=>a+b,0)-100)>1e-7))
    throw Error('占比需构成完整的 100%');
  if(page.variant==='funnel' && values.some((v,i)=>i&&v>values[i-1])) throw Error('漏斗通过量不能回升');
  fill(c,paper);
  return charts[page.variant](c,values,geometry);
}
