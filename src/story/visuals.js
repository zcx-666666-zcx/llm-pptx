import { loadImage } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { stage, loop, still, TAU, fill, gradient, clamp, smooth, fract, lerp, line, halo, dot, packet,
  pulse, flowNodes, randomSequence } from './canvas.js';
import { planet, sky, orbit, orbitTrack, sunrise, constellation, amber, ice } from '../../examples/starlink-film/planet.js';
import { spacecraft, polygon } from './spacecraft.js';
import { makeScene } from '../../examples/starlink-film/scenes.js';
import { arrivalTime, journeySpan, journeyStart, literalCount } from './direction.js';
import { comparisonLayout } from './comparison.js';
import { businessChart } from './charts.js';
import { conveyor,solar,circuit,water,daybreak } from './principles.js';
import {driveNames, driveFor} from './mechanics.js';
import {createDrive} from './drive.js';
import {paperRoute} from './folio.js';
import {brew} from './brew.js';

const {sin, cos, abs, PI, sqrt} = Math;
const shade = (c, a, b) => fill(c,gradient(c,[a,0,b,0],[[0,'#020815FC'],[0.48,'#030917E3'],[1,'#03091600']]));
const arc = (fn, start, end, n=100) => Array.from({length:n+1},(_,i)=>fn(lerp(start,end,i/n)));
function ring(c,x,y,rx,ry,stroke,width=1,angle=0) {
  c.beginPath();c.ellipse(x,y,rx,ry,angle,0,TAU);
  c.strokeStyle=stroke;c.lineWidth=width;c.stroke();
}

function world(c,maps,e,seed) {
  sky(c,seed,'#193453');
  if (maps) planet(c,maps,e);
  else {
    // A clean diagram still works on a fresh, entirely offline installation.
    const {x,y,r} = e;
    const atmosphere = gradient(c,[x,y,0,x,y,r+67],[[0,'#081122'],[0.8*r/(r+67),'#09315A'],
      [(r-15)/(r+67),'#14538B'],[(r-2)/(r+67),'#60CBFF'],[r/(r+67),'#E6F7FF'],
      [(r+2)/(r+67),'#2397ED88'],[(r+19)/(r+67),'#136EB737'],[1,'#092C5100']]);
    dot(c,[x,y],r+67,atmosphere);
    for(let i=1;i<18;i++)ring(c,x,y,r-i*r/20,r-i*r/20,'#4EB4DB18');
  }
}

function orbitShot(c,maps) {
  const earth={x:1057,y:706,r:536,lat:28,lon:116,roll:0.36,sun:[-0.84,0.55,-0.52]};
  world(c,maps,earth,'terminator');
  const tracks=[[-0.49,-1.03,1.17],[0.7,-1.38,1.35],[-0.65,1.33,1.08],[-0.09,1.14,1.46]]
    .map(([a,b,r])=>orbit(earth,earth.r*r,a,b));
  tracks.forEach((o,i)=>orbitTrack(c,o,i===0?'#FFC378A5':'#80D6FF68',i===0?1.45:1.1));
  return loop(c.canvas,(ctx,t)=>{
    const angle=t*TAU;
    constellation(ctx,tracks,t+0.16);
    sunrise(ctx,earth,3.91,1+0.16*cos(angle));
    const p=[924+94*sin(angle-0.6),381+55*cos(angle+0.21)];
    spacecraft(ctx,p,1.9+0.12*cos(angle),t, -0.35-0.12*sin(angle));
    shade(ctx,165,672);
  });
}

function handoffShot(c,maps) {
  const e={x:873,y:1527,r:985,lat:-32,lon:138,roll:0.06,sun:[0.45,0.74,-0.75]};
  world(c,maps,e,'crossing');
  const polar = (a,r)=>[e.x+r*sin(a),e.y-r*cos(a)];
  const ground = polar(0.037,e.r-5), pos=a=>polar(a,1306);
  const rail=arc(pos,-0.82,0.58);
  line(c,rail,'#80CAF041',4);
  line(c,rail,'#C2EDFF9B',1.1,[5,5]);
  sunrise(c,e,-1.245,0.62);
  return loop(c.canvas,(ctx,t)=>{
    const aircraft=[];
    for(let i=-2;i<=2;i++){
      const v=i+t, a=0.037+v*0.363;
      const p=pos(a);
      if(p[0]<375 || p[0]>1400)continue;
      const strength=1-smooth((abs(v)-0.39)/0.22);
      aircraft.push({v,a,p,strength});
      if(!strength)continue;
      const [x,y]=ground;
      ctx.save();
      ctx.globalAlpha=strength;
      const flare = gradient(ctx,[...p,...ground],[[0,'#FFE3B1B0'],[0.23,'#FFBE6080'],[1,'#FFAD3116']]);
      polygon(ctx,[p,[x-88,y+3],[x+88,y+3]],flare);
      line(ctx,[p,ground],'#FFAB3891',5);
      line(ctx,[p,ground],'#FFEBCF',1.8);
      packet(ctx,[p,ground],fract(t*3+0.22),'#FFC675',0.19,6.4);
      packet(ctx,[ground,p],fract(t*3+0.73),ice,0.2,3.5);
      ctx.restore();
    }
    for(const {p,a,strength} of aircraft) {
      spacecraft(ctx,[p[0],p[1]-12],0.83,t, a*0.85-0.12,strength);
      halo(ctx,p,33,amber,0.28+strength*0.72);
    }
    ctx.save();ctx.translate(...ground);ctx.scale(1,0.22);
    for(const r of [28,68,111])dot(ctx,[0,0],r,'#FFCF94AB',2.5);
    pulse(ctx,[0,0],3*t,amber,124);
    ctx.restore();
    halo(ctx,ground,41,amber);
    shade(ctx,264,665);
  });
}

function relayShot(c,maps) {
  const e={x:97,y:672,r:433,lat:17,lon:12,roll:-0.57,sun:[-0.65,0.76,-0.95]};
  world(c,maps,e,'ocean');
  const pos=(a,r=525)=>[e.x+r*cos(a),e.y+r*sin(a)];
  const a=pos(-1.689,417),b=pos(0.011,415);
  line(c,arc(pos,-1.95,0.21),'#84C7E979',1.35);
  sunrise(c,e,-1.13,0.73);
  return loop(c.canvas,(ctx,t)=>{
    const aim=sin(t*TAU)*0.052;
    const bearings=[-1.48,-0.87,-0.262].map(x=>x+aim);
    const sats=bearings.map(x=>pos(x));
    const path=[a,...sats,b], u=fract(t*1.0+0.13);
    for (let i=0;i<4;i++) {
      const radio=i===0||i===3;
      const route=path.slice(i,i+2);
      line(ctx,route,radio?'#72DAFF32':'#FF8B2852',radio?6:9);
      line(ctx,route,radio?'#98E5FF':'#FFBE6B',2,radio?[4,6]:[]);
    }
    for(const v of [u,fract(u+0.5)])packet(ctx,path,v,'#FFBF57',0.09,5.3);
    for (const [i,p] of sats.entries()){
      const strength=0.34+0.66*(0.5+0.5*cos((u*2-(i+1)*0.5)*TAU))**5;
      const roll=bearings[i]+PI/2;
      spacecraft(ctx,[p[0]+12*sin(roll),p[1]-12*cos(roll)],0.715,t+i/3,roll,strength);
      halo(ctx,p,38,amber,strength);
    }
    pulse(ctx,a,t*2,ice,44);pulse(ctx,b,t*2+0.36,ice,44);
    shade(ctx,1110,717);
  });
}

function beamShot(c) {
  const centre = [909,511], [x,y]=centre;
  sky(c,'wavefronts','#163857');
  // Oblique projection of a 13 x 7 antenna. Adjacent emitters have a
  // phase gradient that follows sin(theta), measured along the array.
  const point=(u,v,h=0)=>[x+u*33.4-v*20.3,y+u*4.8+v*16.8-h];
  const top=h=>[point(-6.9,-3.9,h),point(6.9,-3.9,h),point(6.9,3.9,h),point(-6.9,3.9,h)];
  const a=top(0), b=top(-23);
  polygon(c,[a[2],a[3],b[3],b[2]],gradient(c,[...a[3],...a[2]],[[0,'#2C415C'],[0.5,'#A5BBCF'],[1,'#29475E']]),'#96BAD0',1);
  polygon(c,[a[1],a[2],b[2],b[1]],'#2B4059','#9BB3C4',1);
  polygon(c,a,gradient(c,[...a[3],...a[1]],[[0,'#0D1C36'],[1,'#265470']]),'#9DDCF9',1.7);
  polygon(c,top(5),null,'#EFF6FF',0.8);
  const emit=[];
  for(let v=-3;v<=3;v++)for(let u=-6;u<=6;u++){
    const p=point(u,v,3);
    const square=z=>[point(u-0.38,v-0.38,z),point(u+0.38,v-0.38,z),point(u+0.38,v+0.38,z),point(u-0.38,v+0.38,z)];
    polygon(c,square(-1),'#020A18','#377097',1);
    polygon(c,square(3),'#1C4763','#77BEF2',1);
    emit.push({p,u,v});
  }
  const at = a=>[x+379*sin(a),y-379*cos(a)];
  line(c,arc(at,-0.9,0.93),'#9AE4FF6E',1.24);
  for(let i=-10;i<=10;i++){
    const a=i*0.087;
    line(c,[at(a),[x+(i%5?385:393)*sin(a),y-(i%5?385:393)*cos(a)]],'#C8E9FBA9',1.35);
  }
  shade(c,190,628);
  return loop(c.canvas,(ctx,t)=>{
    const angle=0.63*sin(t*TAU+0.46), end=at(angle);
    for(const {p,u,v} of emit){
      const w=(1+cos(TAU*(4*t - 0.29*u*sin(angle) + 0.04*v)))*0.5;
      ctx.save();ctx.translate(...p);ctx.rotate(0.125);ctx.scale(1,0.44);
      ctx.globalAlpha=0.34+w*0.65;
      dot(ctx,[0,0],5+w*6,ice);
      dot(ctx,[0,0],3+w*3,'#FAFFFF');
      ctx.restore();
    }
    ctx.save();
    ctx.translate(x,y-8);
    ctx.rotate(angle);
    ctx.globalCompositeOperation='lighter';
    for(const size of [161,89,34]){
      ctx.beginPath();
      ctx.moveTo(-size,0);
      ctx.bezierCurveTo(-size*0.6,-104,-size*0.23,-283,-7,-371);
      ctx.lineTo(7,-371);
      ctx.bezierCurveTo(size*0.23,-283,size*0.6,-104,size,0);
      ctx.fillStyle=gradient(ctx,[0,0,0,-375], [[0,'#FF872105'],[0.17,'#FF89271D'],[0.86,'#FF912040'],[1,'#FFD6900D']]);ctx.fill();
    }
    for(let n=0;n<6;n++){
      const q=fract(n/6+0.50*t);
      ctx.globalAlpha=0.92*sin(PI*q);
      ring(ctx,0,-372*q,11+96*(1-q),3+12*(1-q),'#FFB253',2.55);
    }
    ctx.globalAlpha=0.97;
    line(ctx,[[0,0],[0,-370]],'#FFD49AB1',1.2);
    ctx.restore();
    packet(ctx,[centre,end],fract(3*t),amber,0.2,3.4);
    ring(ctx,...end,18,18,'#FFFFDEB9',1.1);
    pulse(ctx,end,3*t,'#FFBF67',45);
  });
}

function networkShot(c,image) {
  if (image) {
    still(c,image);
    fill(c,'#02112B49');
  } else sky(c,'relay-mesh');
  shade(c,169,801);
  const root=[748,397];
  const knots=[[833,230],[969,287],[951,468],[844,562]];
  const tips=[[[769,117],[924,55],[1080,134]],[[1101,194],[1214,234],[1161,317]],
    [[1226,443],[1108,561],[1012,664]],[[840,688],[722,612]]];
  const incoming=arc(q=>[628+120*q,23+374*q*q],0,1);
  line(c,incoming,'#BEDFFA9B',1.4,[4,5]);
  const paths=[];
  for (const [i,h] of knots.entries()){
    line(c,[root,h],'#D5F1FFAA',1.6);
    ring(c,...h,7,7,ice,1.5);
    for(const [j,k] of tips[i].entries()){
      const curve=arc(q=>[lerp(h[0],k[0],q)+28*sin(q*PI),lerp(h[1],k[1],q)],0,1,24);
      line(c,curve,'#91CFEB66',1);
      dot(c,k,3,'#FFECBB');
      paths.push({curve,offset:j*0.082+i*0.069,k});
    }
  }
  return loop(c.canvas,(ctx,t)=>{
    const q=fract(t*2);
    packet(ctx,incoming,q*3.95,amber,0.16,4.1);
    pulse(ctx,root,q,amber,74);
    for (const [i,h] of knots.entries()){
      const stage=(q-0.16-0.069*i)*4.1;
      packet(ctx,[root,h],stage,amber,0.41,4.3);
      if(stage>0.76)pulse(ctx,h,clamp(stage-0.76)*0.999,ice,37);
    }
    for(const {curve,offset,k} of paths) {
      const u=(q-0.35-offset)*3.7;
      packet(ctx,curve,u,ice,0.32,2.7);
      if(u>0.7)halo(ctx,k,28,amber,sin(clamp((u-0.7)*1.2)*PI));
    }
  });
}

function windShot(c) {
  // The rotor is yawed out of the picture plane. Project the tapered,
  // twisted airfoil onto the same axis as its hub and nacelle.
  const random=randomSequence('coastal-shelf');
  fill(c,gradient(c,[0,0,0,720],[[0,'#051127'],[0.48,'#335978'],[0.73,'#D29B76'],[0.788,'#FFD08E'],
    [0.79,'#183451'],[1,'#040F20']]));
  const sun=[1143,518];
  halo(c,sun,158,'#FF904D',0.68);dot(c,sun,25,'#FFF3D1');
  for(let i=0;i<1000;i++){
    const v=random(),y=570+150*v,x=1280*random();
    const lit=abs(sun[0]-x)<(18+78*v)*random();
    line(c,[[x,y],[x+(8+50*v)*random(),y]],lit?'#FFBE7E83':'#8CB8DA36',0.44+1.1*v);
  }
  const turbines=[[647,477,0.33],[741,433,0.47],[1234,488,0.32],[962,301,1.07]];
  for(const [x,y,k] of turbines) {
    c.save();c.translate(x,y);c.scale(k,k);
    polygon(c,[[-5,0],[5,0],[12,289],[-12,289]],gradient(c,[-12,0,12,0],[[0,'#112234'],[0.64,'#334761'],[0.88,'#DEAA77'],[1,'#FFF1C4']]));
    fill(c,'#ECA446',-12,258,24,21);
    fill(c,'#102036',-10,-11,46,22);
    line(c,[[0,-11],[34,-11]],'#FFCC92',2.5);
    c.restore();
  }
  return loop(c.canvas,(ctx,t)=>{
    for(const [i,[x,y,k]] of turbines.entries()) {
      ctx.save();ctx.translate(x,y);ctx.scale(k,k);
      for(let j=0;j<3;j++){
        const theta=TAU*(j/3 + t + i*0.096);
        const point=(r,w)=>{
          const a=theta+0.043*(r/207)**1.7;
          const xx=r*cos(a)-w*sin(a),yy=r*sin(a)+w*cos(a);
          const z=xx*0.47;
          const proj=2060/(2060-z);
          return [xx*0.882*proj,yy*proj];
        };
        const strip=[[3,-5],[43,-12],[118,-6],[207,-1],[212,2],[102,6],[49,9],[4,5]];
        polygon(ctx,strip.map(([r,w])=>point(r,w)),gradient(ctx,[0,0,...point(211,0)],[[0,'#111F35'],[0.66,'#334863'],[1,'#B8C2CE']]));
        line(ctx,strip.slice(1,6).map(([r,w])=>point(r,w)),'#FFDC9A',1.4);
      }
      dot(ctx,[0,0],14,'#182638');dot(ctx,[0,0],6,'#D8ECF8');ring(ctx,0,0,11,13,'#F5B26E',1.4);
      if (i===3) {
        packet(ctx,[[1,0],[1,275],[138,302],[334,302]],fract(t*2),amber,0.13,3.8);
        halo(ctx,[0,0],37,'#FFC069',0.52+0.29*cos(t*TAU*2));
      }
      ctx.restore();
    }
    shade(ctx,192,770);
  });
}

function routeShot(c,page,image) {
  if (!image && page.flow.length===4 && /风(?:电机组|机|电场)/u.test(page.flow[0]) &&
      /升压站/u.test(page.flow[1]) && /海(?:底电缆|缆|底输电线)/u.test(page.flow[2]) &&
      /电网/u.test(page.flow[3]) && page.body.length<=50 && page.title.length<=21) return offshoreRoute(c);
  if (image) {
    still(c,image,0,0,1280,720,0.5,0.12);
    fill(c,gradient(c,[0,0,0,720],[[0,'#020D1B88'],[0.34,'#07132332'],[0.66,'#03162CB8'],[1,'#010914F0']]));
    fill(c,gradient(c,[0,0,1050,85],[[0,'#041323B4'],[0.53,'#04132361'],[1,'#04132300']]));
  }
  else sky(c,'path','#153555');
  const nodes=flowNodes(page.flow.length);
  const random=randomSequence(page.title);
  const color = '#A6DDFE';
  const paths=[];
  for (const [i,[x,y]] of nodes.entries()){
    if(i){
      const [left]=nodes[i-1], rise=68+28*random();
      const curve=arc(t=>[lerp(left,x,t), y-4*rise*t*(1-t)],0,1);
      paths.push(curve);
      line(c,curve,'#5593B648',4);line(c,curve,'#B0D7F9A5',1.25);
      const [a,b]=curve[55];
      line(c,[[a-9,b-8],[a,b],[a-11,b+6]],color,1.7);
    }
    for(const r of [24,38,64])ring(c,x,y,r,r*0.31,'#83CFF995',1.2);
    halo(c,[x,y],36,ice,0.46);
    dot(c,[x,y],8,'#DEF6FF');
  }
  return loop(c.canvas,(ctx,t)=>{
    const progress=(t-journeyStart)/journeySpan*(nodes.length-1);
    for (const [i,path] of paths.entries()) {
      const u=progress-i;
      ctx.save();
      ctx.globalAlpha=smooth((t-journeyStart)*14)*(1-smooth((t-0.88)/0.12));
      const known=path.slice(0,Math.round(clamp(u)*path.length));
      line(ctx,known,'#FF9F4355',8);line(ctx,known,'#FFC474',2.25);
      packet(ctx,path,u,'#FFB357',0.24,4.9);
      ctx.restore();
    }
    for (const [i,[x,y]] of nodes.entries()) {
      const s=clamp((t-arrivalTime(i,nodes.length)+0.061)/0.245);
      if (s===0 || s===1) continue;
      ctx.save();ctx.globalAlpha=sin(PI*s);
      halo(ctx,[x,y],86,amber,0.75);
      ring(ctx,x,y,30+s*58,11+s*20,'#FFD09B',2.4);
      dot(ctx,[x,y],11,'#FFD774');ctx.restore();
    }
  });
}

export async function directedScene(page,assets,maps,scale=1.5) {
  if(page.variant==='route' && page.theme==='warm' && !assets[page.id]?.file)return paperRoute(stage(scale).ctx,page);
  if (driveNames.includes(page.variant)) {
    const drive=driveFor(page);
    if(drive?.kind!==page.variant)throw Error('机构场景与可见文字不匹配');
    return createDrive(drive,()=>stage(scale).canvas);
  }
  const {ctx}=stage(scale);
  const picture = async () => assets[page.id]?.file && loadImage(await readFile(assets[page.id].file));
  switch (page.variant) {
    case 'count': return countShot(ctx,page,Boolean(assets[page.id]));
    case 'bars': return barsShot(ctx,page);
    case 'paired': case 'agenda': case 'trend': case 'share': case 'funnel': return businessChart(ctx,page);
    case 'conveyor': return conveyor(ctx,page);
    case 'brew': return brew(ctx);
    case 'solar': return solar(ctx);
    case 'circuit': return circuit(ctx);
    case 'water': return page.id===1?daybreak(ctx):water(ctx);
    case 'launch': return makeScene('launch',null,assets,scale);
    case 'altitude': return altitudeShot(ctx,maps);
    case 'propagation': return propagationShot(ctx);
    case 'obstruction': return obstructionShot(ctx,await picture());
    case 'delivery': return deliveryShot(ctx,maps);
    case 'orbit': return orbitShot(ctx,maps);
    case 'handoff': return handoffShot(ctx,maps);
    case 'laser': return relayShot(ctx,maps);
    case 'phased': return beamShot(ctx);
    case 'wind': return windShot(ctx);
    case 'network': return networkShot(ctx,await picture());
    case 'route': return routeShot(ctx,page,await picture());
    default: throw Error('场景类型不受支持');
  }
}

// Measure along the local normal. The ruler follows the moving sub-satellite
// point, so it cannot be mistaken for a distance to a fixed receiving station.
function altitudeShot(c,maps) {
  const e={x:893,y:2016,r:1522,lat:34,lon:62,roll:-0.37,sun:[0.66,0.72,-0.18]};
  world(c,maps,e,'altimeter');
  const pos=(a,h)=>[e.x+(e.r+h)*sin(a),e.y-(e.r+h)*cos(a)];
  for (const h of [0,70,140,210,280]) {
    line(c,arc(a=>pos(a,h),-0.35,0.35),h===280?'#B8E7FFB9':'#BBE6FC36',h===280?1.8:1,h===280?[]:[3,8]);
  }
  shade(c,211,759);
  return loop(c.canvas,(ctx,t)=>{
    // Follow the vehicle in a shallow arc, tracking the height throughout.
    const angle=0.009+0.074*sin(TAU*(t-0.14));
    const foot=pos(angle,0), top=pos(angle,280);
    sunrise(ctx,e,-1.327,0.8+0.13*cos(t*TAU));
    ctx.save();ctx.translate(...foot);ctx.rotate(angle);
    for (let i=0;i<41;i++){
      const w=i%10===0?35:i%5===0?21:10;
      line(ctx,[[10,-i*7],[w+10,-i*7]],i%10?'#C4E6FF97':'#FFE0AA',i%10?1:2);
    }
    ctx.scale(1,0.19);
    for (let i=0;i<4;i++)ring(ctx,0,0,25+i*23,25+i*23,'#C5E9F799',1.45);
    pulse(ctx,[0,0],t*2,amber,139);
    ctx.restore();
    line(ctx,[foot,top],'#FFB6495C',6);
    line(ctx,[foot,top],'#FFE0AA',1.6);
    packet(ctx,[foot,top],fract(t*2),amber,0.28,6.5);
    spacecraft(ctx,[top[0],top[1]-16],1.07,t,angle+0.13);
  });
}

function propagationShot(c) {
  fill(c,gradient(c,[0,0,1270,700],[[0,'#F8FBFC'],[0.54,'#ECF3F6'],[1,'#D2E2EA']]));
  const a=[644,493],b=[912,201],d=[1180,493];
  const edge=x=>461+(x-912)**2/2245;
  const surface=arc(x=>[x,edge(x)],517,1400);
  polygon(c,[...surface,[1320,741],[517,741]],gradient(c,[780,464,780,728],[[0,'#B7D1E0'],[1,'#E1EEF5']]));
  for (let i=0;i<14;i++) {
    line(c,surface.map(([x,y])=>[x,y+i*20]),'#FEFFFFAB',1.3);
  }
  for(let i=-16;i<17;i++){
    const x=912+i*28;
    line(c,arc(t=>[x+i*t*17,edge(x)+255*t],0,1),'#FEFFFFB3',1.2);
  }
  line(c,surface,'#658EA5',1.7);
  fill(c,gradient(c,[480,515,731,515],[[0,'#EFF5F8'],[1,'#EFF5F800']]),466,441,279,279);
  line(c,[a,b,d],'#486C80AA',1.9,[5,7]);
  for(const p of [a,d]){
    for(const r of [20,43,65])ring(c,...p,r,r*0.31,'#3769857B',1.3);
    dot(c,p,11,'#FFFFFF');dot(c,p,6,'#275A75');
  }
  return loop(c.canvas,(ctx,t)=>{
    // The two paths have equal length and are traversed at equal speed.
    const q=fract(t*2), u=clamp((q-0.055)/0.81);
    const trace=u<=0.5?[a,[lerp(a[0],b[0],u*2),lerp(a[1],b[1],u*2)]]:
      [a,b,[lerp(b[0],d[0],u*2-1),lerp(b[1],d[1],u*2-1)]];
    const p=trace.at(-1);
    ctx.save();
    ctx.globalAlpha=smooth(q*12)*smooth((1-q)*9);
    line(ctx,trace,'#FFA1415F',9);line(ctx,trace,'#C05518',3.8);
    for(const [i,v] of [a,b,d].entries()) {
      const pulse=clamp((q-0.404*i-0.013)/0.22);
      if (pulse===0 || pulse===1) continue;
      ctx.save();ctx.globalAlpha*=sin(PI*pulse);
      ring(ctx,...v,14+66*pulse,5+25*pulse,'#CF510A',2.2);
      ctx.restore();
    }
    dot(ctx,p,12,'#AA4514'); dot(ctx,p,7,'#FFB852');dot(ctx,p,3,'#FFFFFF');
    ctx.restore();
    spacecraft(ctx,[b[0],b[1]-12],0.97,t,0.04);
  });
}

function obstructionShot(c,image) {
  if (image) still(c,image,0,0,1280,720,0.5,0.1);
  else {
    fill(c,gradient(c,[0,0,0,720],[[0,'#204979'],[0.59,'#C7794D'],[0.61,'#F5AE68'],[0.612,'#173650'],[1,'#041222']]));
    for(let i=0;i<37;i++) line(c,arc(x=>[x,446+i*8+3*sin(x/80+i)*sin(x/30)],490,1280),'#F9F6EE24');
  }
  fill(c,gradient(c,[1020,0,1020,720],[[0,'#05223890'],[0.54,'#19294335'],[1,'#0611238E']]));
  shade(c,130,836);
  const foot=[774,503], pole=967, top=223, deck=545, ink='#041225';
  const y=x=>162+(x-905)**2/2130;
  line(c,arc(x=>[x,y(x)],517,1315),'#D6F6FFFF',1.12,[5,5]);
  fill(c,ink,648,deck,640,19);
  for(let j=0;j<10;j++){
    const x=669+j*73;
    fill(c,ink,x,deck,6,48);
  }
  for(const y of [578,591])fill(c,ink,650,y,640,3);
  line(c,[foot,[774,deck]],ink,9);
  line(c,[[737,486],[807,514]],ink,11);
  line(c,[[738,481],[809,509]],'#BED8E4',3);
  return loop(c.canvas,(ctx,t)=>{
    for (const j of [-1,0,1]) {
      const x=509+(t+j)*876;
      if (x<523 || x>1371)continue;
      const p=[x,y(x)],iy=foot[1]+(p[1]-foot[1])*(pole-foot[0])/(x-foot[0]);
      const obstructed=x>pole && iy>=top;
      const end=obstructed?[pole,iy]:p;
      const color=obstructed?'#FF6546':'#FFD07F';
      ctx.save();ctx.globalAlpha=smooth((x-535)/220)*smooth((1366-x)/145);
      line(ctx,[foot,end],color+'55',9);
      line(ctx,[foot,end],color,2.4);
      packet(ctx,[foot,end],fract(t*5),color,0.21,4.7);
      if (obstructed) {
        line(ctx,[end,p],'#FFD0C5',1.7,[4,8]);
        halo(ctx,end,44,'#FF3521');
      }
      spacecraft(ctx,[p[0],p[1]-10],0.73,t,(x-905)/1700,!obstructed?1:0);
      ctx.restore();
    }
    const w=v=>10+v*22;
    for(const s of [-1,1])line(ctx,[[pole+s*w(0),top],[pole+s*w(1),deck]],ink,6);
    for(let i=0;i<8;i++){
      const f=(i/8),u=(i+1)/8;
      const sign=i%2?1:-1;
      line(ctx,[[pole+sign*w(f),lerp(top,deck,f)],[pole-sign*w(u),lerp(top,deck,u)]],ink,4);
    }
    line(ctx,[[pole-58,243],[pole+58,243]],ink,8);
    line(ctx,[[pole,177],[pole,313]],ink,4);
    line(ctx,[[pole-25,205],[pole+25,205]],ink,5);
    dot(ctx,[pole,177],3,'#FF4030');
    halo(ctx,[pole,177],28,'#FF3915',0.25+0.75*cos(TAU*t*2)**8);
  });
}

// The photograph itself is a separate PowerPoint picture. This surround
// is drawn beneath it so replacing it in the static deck survives playback.
function deliveryShot(c,maps) {
  const e={x:738,y:1138,r:808,lat:23,lon:52,roll:0.12,sun:[0.13,0.87,-1.8]};
  world(c,maps,e,'home');
  sunrise(c,e,-1.60,0.58);
  const p=[601,509],v=[738,196],q=[899,479];
  const route=[p,v,q], delivery=arc(t=>[899+t*47,479+t*28],0,1);
  line(c,route,'#E8FBFFA6',1.5,[4,7]);
  for(const station of [p,q]){
    for(let i=1;i<4;i++)ring(c,...station,i*21,i*6,'#83D8F8A0',1.3);
    dot(c,station,4,'#C4EFFF');
  }
  const box=(x,y,w,h,r,color)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
  };
  c.save();c.shadowBlur=55;c.shadowColor='#000818DE';c.shadowOffsetY=6;
  box(926,68,305,573,45,'#081528');c.restore();
  for(const [y,h] of [[191,27],[238,51],[305,50]])box(922,y,5,h,2,'#AFC3D1');
  box(1230,255,5,88,2,'#AFC3D1');
  box(926,68,305,573,45,gradient(c,[921,62,1246,594],[[0,'#BBDBEE'],[0.23,'#475B6C'],[0.46,'#CDE4F7'],[0.7,'#354B59'],[1,'#B5C6D3']]));
  box(930,72,297,565,41,'#020912');
  box(935,77,287,555,36,'#091729');
  box(1037,89,82,18,9,'#01060C');
  dot(c,[1108,98],4,'#14314F');dot(c,[1107,97],1.5,'#557D99');
  box(1019,614,120,4,2,'#B0C4D9');
  shade(c,255,656);
  return loop(c.canvas,(ctx,t)=>{
    const q1=fract(t*2);
    packet(ctx,route,(q1-0.029)/0.70,amber,0.14,4.1);
    pulse(ctx,p,t*2,ice,36);
    if(q1>0.67) {
      const u=(q1-0.67)/0.33;
      ctx.save();ctx.globalAlpha=sin(PI*u);
      halo(ctx,q,49,amber);
      packet(ctx,delivery,u*1.3,ice,0.4,4.4);
      ctx.restore();
    }
    spacecraft(ctx,[v[0],v[1]-10],0.8,t,-0.4);
    ctx.save();ctx.globalAlpha=smooth((q1-0.69)/0.07)*smooth((1-q1)/0.13);
    halo(ctx,[1078,576],42,'#50DFDC',0.66);
    ctx.restore();
    ring(ctx,1078,576,17,17,'#87EFF2',2);
    line(ctx,[[1071,576],[1076,581],[1086,570]],'#BAF7FA',2.5);
  });
}

function countShot(c,page,hasPhoto) {
  const count=literalCount(page.body);
  if(!count) throw Error('无法从原文识别单一计数');
  const {amount,more,unit}=count;
  fill(c,'#F2F6F7');
  const columns=Math.min(amount,Math.ceil(Math.sqrt(amount*(hasPhoto?3.6:1.45))));
  const rows=Math.ceil(amount/columns);
  const dx=Math.min(hasPhoto?40:76,(hasPhoto?474:506)/columns);
  const dy=Math.min(hasPhoto?26:67,(hasPhoto?120:398)/rows);
  const x0=hasPhoto?78+dx/2:910-dx*(columns-1)/2;
  const y0=hasPhoto?534-dy*(rows-1)/2:346-dy*(rows-1)/2;
  const size=Math.min(dx,dy)*0.31;
  return loop(c.canvas,(ctx,t)=>{
    for(let i=0;i<amount;i++){
      const row=Math.floor(i/columns), col=i%columns;
      const x=x0+col*dx,y=y0+row*dy;
      const a=fract(t-col/(columns+4)-row/(rows*11));
      const strength=Math.exp(-((a-0.15)**2)/0.006);
      const color=strength>0.5?'#C05217':'#215573';
      const r=size*(1+0.34*strength);
      if(unit==='艘'){
        polygon(ctx,[[x-r,y],[x+r,y],[x+r*0.49,y+r*0.52],[x-r*0.73,y+r*0.52]],color);
        fill(ctx,color,x-r*0.55,y-r*0.56,1.06*r,0.45*r);
      } else dot(ctx,[x,y],r*0.77,color);
    }
    if(more){
      const x=x0+(columns-1)*dx+dx*0.86, y=y0+(rows-1)*dy;
      line(ctx,[[x-5,y],[x+5,y]],'#B34712',2.3);
      line(ctx,[[x,y-5],[x,y+5]],'#B34712',2.3);
    }
  });
}

// The Office table contains every label and value. Highlight a row by
// moving along its full-length bar, never animating the measured value.
function barsShot(c,page) {
  const {values}=page.series;
  const {base,end,centers,rowHeight}=comparisonLayout(values.length);
  const max=Math.max(...values);
  if (values.some(v=>!Number.isFinite(v)||v<0) || !Number.isFinite(max) || max<=0) throw Error('表格标尺无效');
  const warm=page.theme==='warm';
  const barHeight=Math.round(rowHeight*0.40);
  fill(c,warm?'#FAF2E5':'#F2F5F6');
  const tips=values.map(v=>base+v/max*(end-base));
  for (const [i,y] of centers.entries()) {
    fill(c,warm?'#E6D9C7':'#DAE4E9',base,y-barHeight/2,end-base,barHeight);
    fill(c,gradient(c,[base,0,end,0],warm?[[0,'#163A31'],[1,'#4A7968']]:[[0,'#092F47'],[1,'#247695']]),base,y-barHeight/2,tips[i]-base,barHeight);
    if (!values[i]) line(c,[[base,y-7],[base,y+7]],'#0B5069',2);
  }
  return loop(c.canvas,(ctx,t)=>{
    for (const [i,y] of centers.entries()) {
      const local=fract(t-i/values.length)*values.length;
      const opacity=smooth(local/0.17)*(1-smooth((local-0.86)/0.20));
      if (!opacity) continue;
      ctx.save();
      ctx.globalAlpha=opacity;
      const x=lerp(base,tips[i],smooth((local-0.02)/0.8));
      fill(ctx,gradient(ctx,[base,0,end,0],[[0,'#BC4819'],[1,'#EB8434']]),base,y-barHeight/2,x-base,barHeight);
      line(ctx,[[x,y-barHeight/2-3],[x,y+barHeight/2+3]],'#AB3913',2);
      polygon(ctx,[[699,y-7],[710,y],[699,y+7]],'#BA4714');
      ctx.restore();
    }
  });
}

// A four-stop path from the offshore rotor to the grid. The moving point
// follows the cable and rises to each platform, timed with its native label.
function offshoreRoute(c) {
  const rand=randomSequence('shelf');
  fill(c,gradient(c,[0,0,0,720],[[0,'#030B19'],[0.29,'#0C2139'],[0.47,'#397A96'],[0.55,'#FFCA85'],
    [0.551,'#16758D'],[0.697,'#0A2C44'],[0.795,'#06182D'],[1,'#030C1C']]));
  const sun=[900,373];
  halo(c,sun,100,'#FFB055',0.8);
  dot(c,sun,18,'#FFEAC2');
  for(let i=0;i<320;i++){
    const x=rand()*1030,y=397+rand()**2*60;
    line(c,[[x,y],[x+rand()*30,y]],abs(x-900)<29?'#FFC576BF':'#79CFE633',0.8);
  }
  const shelf=[[0,468],[127,473],[274,485],[439,472],[564,478],[769,481],[922,444],[988,399],[1026,382],[1190,365],[1280,368]];
  polygon(c,[...shelf,[1280,720],[0,720]],gradient(c,[0,368,0,687],[[0,'#153345'],[0.6,'#041325'],[1,'#020B17']]));
  line(c,shelf,'#B4D7E578',2.3);
  line(c,shelf.map(([x,y])=>[x,y+8]),'#BDE6FF2A',1.3);
  const windows=[];
  for (let x=998;x<1280;x+=17+rand()*8) {
    if (x>1078 && x<1164) continue;
    const h=12+rand()*65,y=386-h;
    fill(c,'#0A2037',x,y,17,h);
    for(let j=0;j<h-10;j+=9) if (rand()>0.28) windows.push([x+4,y+5+j]);
  }
  // Weatherproof converter platform above the water, jacket below.
  for (const x of [451,509]) line(c,[[x,361],[x,472]],'#132738',5);
  for(let j=0;j<3;j++) {
    const y=366+35*j;
    line(c,[[451,y],[509,y+35]],'#182838',3);
    line(c,[[509,y],[451,y+35]],'#182838',3);
  }
  fill(c,'#182A3B',427,310,106,56);
  fill(c,'#DBA05A',427,357,106,7);
  fill(c,'#182A3B',446,288,44,26);
  line(c,[[515,316],[515,261]],'#142739',3);
  for(let i=0;i<5;i++) fill(c,'#A5CCE6',437+i*18,323,11,12);
  // Lattice transmission tower and short section of the power line.
  for (const sign of [-1,1]) {
    line(c,[[1120,242],[1120+sign*21,379]],'#0A192A',5);
    for(let k=0;k<4;k++) line(c,[[1120-sign*5*k,251+31*k],[1120+sign*5*(k+1),282+31*k]],'#10233A',2);
    for(const y of [274,299]) {
      line(c,[[1080,y],[1160,y]],'#10233A',4);
      line(c,arc(u=>[1120+sign*(40+u*124),y+16*sin(u*PI)],0,1),'#163148',1.8);
    }
  }
  polygon(c,[[157,290],[163,290],[169,473],[151,473]],gradient(c,[151,0,169,0],[[0,'#132435'],[1,'#E1E1D2']]));
  fill(c,'#E7A24C',151,380,18,17);
  fill(c,'#C7DBEA',152,283,38,14);
  const stages=[[[160,290],[160,396],[160,460],[271,473],[414,458],[479,458],[480,343]],
    [[480,343],[480,437],[480,459],[630,463],[745,464],[800,455]],
    [[800,455],[904,429],[982,382],[1021,368],[1091,359],[1120,358],[1120,298]]];
  for(const path of stages) {
    line(c,path,'#0E2238DC',8);
    line(c,path,'#91D8F4C2',2.1);
  }
  return loop(c.canvas,(ctx,t)=>{
    for(let j=0;j<3;j++){
      const a=TAU*(j/3+t*2);
      const pt=(u,v)=>[160+(u*cos(a)-v*sin(a))*0.89,290+u*sin(a)+v*cos(a)];
      polygon(ctx,[pt(0,-2),pt(18,-5),pt(77,0),pt(52,2.5),pt(8,3)],'#E8F3F7','#BDD2E7',0.7);
    }
    dot(ctx,[160,290],6,'#072034');
    const fade=1-smooth((t-0.91)/0.09);
    for(const [i,path] of stages.entries()) {
      const u=(t-arrivalTime(i,4))/(journeySpan/3);
      if(u<0)continue;
      ctx.save();ctx.globalAlpha=fade;
      if(u>=1)line(ctx,path,'#F5B44A',3);
      if(u<1) {
        const n=path.length-1,limit=Math.floor(n*u);
        const a=path[limit],b=path[limit+1];
        line(ctx,[...path.slice(0,limit+1),a.map((v,k)=>lerp(v,b[k],n*u-limit))],'#F7BA4D',3);
      }
      packet(ctx,path,u,'#FFB337',0.21,4.5);
      ctx.restore();
    }
    const on=smooth((t-0.766)/0.063)*fade;
    ctx.save();
    ctx.globalAlpha=on;
    for (const [x,y] of windows) fill(ctx,'#FFCF7A',x,y,7,3);
    halo(ctx,[1120,298],52,'#FFC563',on);
    ctx.restore();
  });
}
