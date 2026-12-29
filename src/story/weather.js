import {z} from 'zod';

// Regions are fractions of the visible 16:9 crop, independent of the input
// photo's resolution. Positioning is data only. Use no path or expression
// from a brief, and cap the number of lights and simulated particles.
const ratio=z.number().finite().min(0).max(1);
const region=z.tuple([ratio,ratio,ratio,ratio]).refine(([x,y,w,h])=>
  w>=.02 && h>=.01 && x+w<=1+1e-10 && y+h<=1+1e-10);
const schema=z.object({kind:z.enum(['rain','glass']),area:region,
  lights:z.array(z.tuple([ratio,ratio])).max(5).optional(),water:region.optional()})
  .strict().refine(e=>e.kind==='rain'||!e.water);

export function weatherSpec(data) {
  const parsed=schema.safeParse(data);
  if(!parsed.success)throw Error('天气图层需要 rain 或 glass、画面内的矩形区域和至多五个灯光位置。水面仅适用于 rain');
  return parsed.data;
}

const tau=Math.PI*2, fract=x=>x-Math.floor(x), ease=x=>x*x*(3-2*x);
const rect=([x,y,w,h])=>[x*1280,y*720,w*1280,h*720];
const shine=(c,x,y,r,color,strength)=>{
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(.27,'#FFBD622D');g.addColorStop(1,'#FFC67700');
  c.globalAlpha=strength;c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
};
function light(c,t,anchors) {
  c.save();c.globalCompositeOperation='screen';
  for(const [i,[u,v]] of anchors.entries()){
    const phase=tau*t+i*1.9;
    const pulse=.42+.22*Math.sin(phase)+.10*Math.sin(phase*3);
    shine(c,1280*u,720*v,96,'#FFD064A0',pulse);
    shine(c,1280*u,720*v,25,'#FFF2C8BE',pulse);
  }
  c.restore();
}
function reflections(rand,surface) {
  const [x,y,w,h]=rect(surface);
  const rings=Array.from({length:37},()=>({
    x:x+w*rand(),y:y+h*rand(),period:4+Math.floor(rand()*6),
    phase:rand(),r:6+rand()*21
  }));
  return (c,t)=>{
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    for(const drop of rings) {
      const u=fract(t*drop.period+drop.phase);
      c.globalAlpha=.74*(1-u)**1.45;
      const r=drop.r*(1-(1-u)**1.65);
      c.lineWidth=1.24;c.strokeStyle='#FFE2A6';
      c.beginPath();c.ellipse(drop.x,drop.y,r,r*.18,0,0,tau);c.stroke();
      if(u<.35) {
        c.fillStyle='#FFEECB';
        c.fillRect(drop.x,drop.y-Math.sin(u/.35*Math.PI)*6,1.8,2.4);
      }
    }
    c.restore();
  };
}

// Three depth bands fall at different terminal velocities. Integer cycles
// cross the frame boundary without freezing or reversing the rain.
function rainfall(rand,[x,y,w,h]) {
  const layers=[{n:225,s:5,stroke:1,len:10,opacity:.32},{n:96,s:9,stroke:1.55,len:21,opacity:.45},
    {n:17,s:12,stroke:2.9,len:39,opacity:.26}];
  const drops=layers.flatMap(l=>Array.from({length:l.n},()=>({
    phase:rand(),x:rand(),s:l.s+Math.floor(rand()*3),len:l.len*(rand()+.64),
    stroke:l.stroke,opacity:l.opacity*(.6+rand()*.65),warm:rand()<.27
  })));
  return (c,t)=>{
    c.lineCap='round';
    for(const d of drops){
      const u=fract(d.phase+t*d.s),b=.112+.019*Math.sin(t*tau+d.phase*tau);
      const dx=fract(d.x-b*u+.012*Math.sin(t*tau+d.phase*31));
      c.globalAlpha=d.opacity*Math.min(1,dx*8,(1-dx)*9,u*12,(1-u)*8);
      const sx=x+dx*w,sy=y+u*h;
      c.strokeStyle=d.warm?'#FFE0B3':'#BEE2F7';
      c.lineWidth=d.stroke;c.beginPath();c.moveTo(sx,sy);c.lineTo(sx+b*d.len,sy-d.len);c.stroke();
    }
  };
}

// A stationary pane catches beads of water. Larger beads accumulate, slip,
// and leave a short wet trail. The underlying photograph never changes shape.
function glass(rand,[x,y,w,h]) {
  const beads=Array.from({length:89},(_,i)=>({
    x:rand(),y:rand(),phase:rand(),r:i<16?2.8+rand()*2.5:.9+rand()*1.4,
    amp:rand()*2.9+1,travel:i<16?.35+rand()*.6:.06+rand()*.12,cycles:1+Math.floor(rand()*2)
  }));
  return (c,t)=>{
    for(const b of beads){
      const u=fract(b.phase+t*b.cycles),f=ease(Math.min(1,Math.max(0,(u-.21)/.69)));
      const dy=fract(b.y+f*b.travel),cx=x+w*b.x+b.amp*Math.sin(8*f),cy=y+dy*h;
      const r=b.r*(.6+.56*Math.min(1,u*4)),speed=4*f*(1-f);
      const a=Math.min(1,dy*10,(1-dy)*10,u*9,(1-u)*9);
      c.globalAlpha=a;
      if(b.r>2.5&&speed>0){
        c.lineWidth=1.3;
        const length=14+50*speed;
        const film=c.createLinearGradient(0,cy-length,0,cy);
        film.addColorStop(0,'#D3F1FF00');film.addColorStop(1,'#E5F3FE92');
        c.strokeStyle=film;
        c.beginPath();c.moveTo(cx,cy);
        c.bezierCurveTo(cx+2,cy-11,cx-5,cy-length*.56,cx+2,cy-length);c.stroke();
      }
      c.beginPath();c.ellipse(cx,cy,r*.86,r*(1.12+.42*speed),0,0,tau);
      c.fillStyle='#000E1E70';c.fill();
      c.beginPath();c.arc(cx,cy,r*.72,0,Math.PI*.9);
      c.strokeStyle='#FFE3B5BE';c.lineWidth=r*.48;c.stroke();
      c.beginPath();c.arc(cx-r*.22,cy-r*.46,r*.32,0,tau);c.fillStyle='#DBF4FF';c.fill();
    }
  };
}

export function weatherLayer(spec,rand) {
  const {kind,lights=[],area,water}=weatherSpec(spec);
  const box=rect(area);
  const draw=kind==='rain'?rainfall(rand,box):glass(rand,box);
  const puddles=water&&reflections(rand,water);
  return (ctx,t)=>{
    light(ctx,t,lights);
    ctx.save();ctx.beginPath();ctx.rect(...box);ctx.clip();
    draw(ctx,t);ctx.restore();
    puddles?.(ctx,t);
  };
}
