// A schematic low-orbit communications bus. Project the hinged array,
// radiator, antenna faces and edge rails with one pinhole camera. Units
// are local to the diagram, not the dimensions of a commercial vehicle.
import { TAU, gradient, line, halo, dot, clamp } from './canvas.js';

export function polygon(c, pts, fill, edge, width = 1) {
  c.beginPath();
  c.moveTo(...pts[0]);
  for (const p of pts.slice(1)) c.lineTo(...p);
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(); }
}

const { sin, cos } = Math;

export function spacecraft(c, at, size, t, roll = 0, intensity = 1) {
  c.save();
  c.translate(...at); c.rotate(roll); c.scale(size,size);
  const yaw = 0.42 + 0.17*sin(t*TAU), pitch = 0.79 + 0.14*cos(t*TAU);
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  const p = (x,y,z=0) => {
    const depth = y*sp+z*cp, f = 490/(490 - depth*cy + x*sy);
    return [f*(x*cy+depth*sy), f*(y*cp-z*sp)];
  };
  const strip = (pts, a, b, stroke) => polygon(c,pts,gradient(c,[...pts[0],...pts[2]],[[0,a],[1,b]]),stroke,0.85);
  const rect = (fn,x,y,w,h) => [fn(x,y),fn(x+w,y),fn(x+w,y+h),fn(x,y+h)];
  const fold = 0.41+0.11*sin(t*TAU);
  const wing = (x,v) => p(x,-33 - v*cos(fold), (v*sin(fold))-1);
  const box = (x,y,z,w,h,d,face,edge) => {
    const base = rect((u,v)=>p(u,v,z),x,y,w,h), top = rect((u,v)=>p(u,v,z+d),x,y,w,h);
    strip([base[0],base[3],top[3],top[0]],'#0B121C','#8199AB','#647383');
    strip([base[3],base[2],top[2],top[3]],'#B3926C','#192B3B','#8193A4');
    strip(top,face,edge,'#CDE2EA');
  };
  // The cells are laid out on the same rotating plane as the panel frame.
  const shine = 0.49+0.46*sin(TAU*t-1.18);
  for(let n=0;n<3;n++) {
    const y = 1+n*44, outline = rect(wing,-73,y,146,42);
    const a=wing(-73,y),b=wing(73,y+30);
    const tint=gradient(c,[...a,...b],[[0,'#142E51'],[0.4,'#2B5A93'],[1,'#071631']]);
    polygon(c,outline,tint,'#C4D9E7',1.6);
    const columns = size>0.84 ? 24 : 12;
    for(let i=1;i<columns;i++) {
      const x=-73+146*i/columns;
      line(c,[wing(x,y+0.5),wing(x,y+41.5)], i%4 ? '#93CEF284':'#DAF2FFA3',i%4?0.43:0.95);
    }
    for(let k=1;k<=6;k++)line(c,[wing(-73,y+k*6),wing(73,y+k*6)],'#81A3CB9A',0.6);
    const glow=gradient(c,[...a,...b],[[0,'#C4E6FF00'],[shine*0.82,'#EDF9FF00'],
      [shine,'#C4EDFFA4'],[shine+(1-shine)*0.63,'#EEF6FF00'],[1,'#A6CEFF00']]);
    polygon(c,outline,glow);
    for (const z of [-73,0,73]) line(c,[wing(z,y),wing(z,y+42)],z<0?'#F0D5AD':'#AFC3D7',1.25);
  }
  for(const x of [-49,0,49]) line(c,[wing(x,2),p(x,-17,0)],'#E5ECF3',4);
  box(-74,-23,-10,148,50,15,'#D5DADF','#46576B');
  box(-66,-19,5,132,42,4,'#6A8096','#202D40');
  for(const x of [-63,-21,21]) {
    const fn=(u,v)=>p(u,v,10);
    strip(rect(fn,x,-16,40,36),'#E1EBF2','#8695A6','#E8F3FA');
    for(let n=0;n<4;n++)line(c,[fn(x+2,-13+n*9),fn(x+38,-13+n*9)],'#283B5028',0.8);
    for(const j of [2,38]) for(const k of [-14,18])dot(c,fn(x+j,k),0.8,'#515B63');
  }
  for(const sign of [-1,1]) {
    const x=sign*69;
    box(x-3,-18,6,7,37,4,'#FFE0A5','#9E6839');
    for(let i=0;i<4;i++)line(c,[p(x-2,-15+i*9,11),p(x+3,-15+i*9,11)],'#9E6421',1.4);
    const e=p(sign*63,24,-5);
    dot(c,e,6,'#24394D');
    dot(c,e,4,'#CBDDEA',1.5);
    dot(c,e,2.2,'#A0D2EA');
  }
  const optic=p(0,27,-3);
  dot(c,optic,4,'#374E62');
  dot(c,optic,2.8,'#FFBF62');
  halo(c,optic,20,'#FFA23E',clamp(intensity));
  dot(c,optic,1.4,'#FFF8E7');
  halo(c,wing(-73,131),26,'#C2E4FF',0.48*(1+cos(t*TAU)));
  c.restore();
}
