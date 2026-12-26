import { comparisonLayout } from './comparison.js';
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

export function businessChart(c,page) {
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
