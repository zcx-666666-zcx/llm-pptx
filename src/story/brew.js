import {TAU,clamp,dot,fill,fract,gradient,lerp,line,loop,randomSequence,smooth} from './canvas.js';

const {sin,cos,PI}=Math;
const points=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
const path=(c,vertices,color)=>{
  c.beginPath();
  for(const [x,y] of vertices)c.lineTo(x,y);
  c.closePath();c.fillStyle=color;c.fill();
};
function oval(c,x,y,rx,ry,color,outline=0) {
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);
  if(outline){c.strokeStyle=color;c.lineWidth=outline;c.stroke();}
  else{c.fillStyle=color;c.fill();}
}

// A cutaway, not a flow-rate estimate. The leading edge crosses the grounds
// before liquid can leave the cone. Drops accelerate from the outlet to the
// coffee surface. End the impact waves before returning to the opening pose.
export function brewState(t) {
  const f=fract(t);
  const pour=smooth(f/.08)*(1-smooth((f-.53)/.09));
  const wet=smooth((f-.06)/.27)*(1-smooth((f-.83)/.16));
  const drops=Array.from({length:9},(_,i)=>{
    const age=(f-(.28+i*.068))/.046;
    const progress=clamp(age);
    return {age,y:388+progress**2*148,wave:(age-1)*.57};
  });
  return {pour,wet,drops};
}

export function brew(c) {
  const rand=randomSequence('ceramic-filter');
  const center=914;
  const g=(coords,colors)=>gradient(c,coords,colors.map((color,i)=>[i/(colors.length-1),color]));
  fill(c,g([954,320,40,944,364,772],['#693F2B','#38261E','#181512','#140F0D']));
  // A diffuse pool of light and an elliptical contact shadow ground the vessel.
  fill(c,g([900,638,0,900,638,600],['#AE643E3B','#B86B231A','#63432200']),0,555);
  oval(c,928,632,287,28,'#110C0977');
  oval(c,center,634,158,17,'#0A0706A6');
  const glass=g([718,532,1110,532],['#FFF0CB85','#E8DEC10A','#F3D5A322','#D6EAF313','#FFEABC86']);
  c.beginPath();c.moveTo(1004,430);c.bezierCurveTo(1175,355,1158,594,1066,586);
  for(const [color,width] of [['#A568453F',25],['#F9E2B887',21],['#4A291F',17],['#E8C298',4]]){
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  const bowl=[[821,380],[821,409],[760,392],[808,453],[750,568],
    ...points(18,f=>[773-23*cos(f*PI/2),568+47*sin(f*PI/2)]),
    ...points(38,f=>[773+282*f,615+20*sin(f*PI)]),
    ...points(18,f=>[1055+22*sin(f*PI/2),615-47*(1-cos(f*PI/2))]),[1020,453],[1007,408],[1007,380]];
  path(c,bowl,glass);line(c,bowl,'#FFE6C2BC',2.2);
  const coffee=[[777,536],[758,579],[763,599],
    ...points(40,f=>[765+298*f,603+24*sin(f*PI)]),[1070,594],[1071,578],[1051,536]];
  path(c,coffee,g([765,587,1066,536],['#BA4F0B','#4D1605','#290C04','#5B1D0A','#D56B1E']));
  oval(c,center,536,137,19,g([center,514,center,553],['#26110A','#602714','#A44C1A']));
  oval(c,center,536,137,19,'#FFBA65B5',1.5);
  for(let i=0;i<80;i++) {
    const a=TAU*rand(),r=.91+rand()*.07;
    dot(c,[center+137*r*cos(a),536+19*r*sin(a)],.6+rand()*1.35,'#FFD0929A');
  }
  line(c,[[831,444],[772,576],[773,594]],'#FFE4B347',10);
  line(c,[[836,444],[785,564]],'#FFEFCD8F',2);
  line(c,[[1022,492],[1058,579]],'#FFE4B340',9);
  for(let j=0;j<4;j++)line(c,[[997+j*12,474+j*24],[1019+j*12,474+j*24]],'#FFF9DFAB',1.7);
  // Stand, wide fluted ceramic shell and the paper liner inside.
  oval(c,center,370,157,16,'#2D1A14');
  oval(c,center,363,157,16,g([758,360,1071,360],['#B57148','#EAC29B','#F9E8C8']));
  path(c,[[740,148],[887,362],[941,362],[1088,148]],g([738,216,1090,228],['#765038','#FFD09C','#AA704C','#FFEBC5','#E6B381']));
  for(let i=-9;i<=9;i++){
    const x=sin(i*.1508);
    line(c,[[center+171*x,150],[center+24*x,359]],i<0?'#5429144D':'#FFF6DA77',3);
  }
  oval(c,center,149,175,26,'#FFEDCB');
  oval(c,center,150,163,22,'#965F38');
  path(c,[[759,148],[902,357],[926,357],[1069,148]],'#F6D5A0');
  oval(c,center,148,155,20,'#B97B47');
  oval(c,center,149,147,16,'#F8D4A0');
  path(c,[[807,202],[904,350],[924,350],[1021,202]],g([850,190,927,337],['#A86234','#6B3216','#331308']));
  oval(c,center,202,107,16,'#713616');
  for(let i=0;i<1500;i++) {
    const d=1-Math.sqrt(rand()),x=center+(rand()*2-1)*(103-98*d);
    dot(c,[x,202+d*142],.8+rand()*1.9,i%4?'#2D100985':'#F1AD675C');
  }
  for(let i=0;i<240;i++){
    const a=TAU*rand(),r=Math.sqrt(rand());
    dot(c,[center+104*r*cos(a),202+15*r*sin(a)],.7+rand()*1.7,i%4?'#402317':'#CB7942');
  }
  line(c,[[908,359],[908,384],[920,384],[920,359]],'#FFEEC2BF',3);
  // Fixed spout, visibly open at the pouring end.
  const spout=points(50,f=>[945+330*f,73+113*f**2-75*f+56*sin(PI*f)*f]);
  for (const [offset,width,shade] of [[0,29,'#251F1B'],[-2,24,'#776352'],[-6,9,'#AD9980'],[-9,3,'#FFE5C4'],[11,2,'#D9935B']])
    line(c,spout.map(([x,y])=>[x,y+offset]),shade,width);
  oval(c,944,73,12,15,'#D9B18C');oval(c,944,73,9,12,'#120E0D');
  return loop(c.canvas,(ctx,t)=>{
    const {pour,wet,drops}=brewState(t);
    if(pour>0){
      const jet=points(46,f=>[943-51*f+1.3*f*sin(t*69+f*4),75+19*f+106*f*f]);
      ctx.save();ctx.globalAlpha=pour;
      line(ctx,jet,'#94D5ED91',10);line(ctx,jet.map(([x,y])=>[x-3,y]),'#C5EAF9',2.7);
      for(let j=0;j<5;j++){
        const k=Math.floor(fract(t*12+j/5)*44);
        line(ctx,jet.slice(k,k+3),'#FAFFFC',2.8);
      }
      oval(ctx,893,202,33+sin(t*92)*2,7,'#FDE0AA92');
      ctx.restore();
    }
    ctx.save();ctx.globalAlpha=wet;
    const front=clamp((t-.06)/.22);
    for(let i=-2;i<=2;i++){
      const trajectory=f=>[center+i*(38-35*f)+sin(f*7+i)*8*(1-f),200+151*f];
      const ray=points(28,s=>trajectory(s*front));
      line(ctx,ray,'#FF9B3738',7);line(ctx,ray,'#FFD689B3',1.5);
      for(let j=0;j<3;j++){
        const f=fract(t*3.2+j/3+i*.18);
        if(f<=front)dot(ctx,trajectory(f),2.6, f<.28?'#D7F9FF':'#FFE092');
      }
    }
    ctx.restore();
    for(const {age,y,wave} of drops){
      if(age>0&&age<1) {
        const r=6*smooth(age*6)*(1-smooth((age-.9)/.1));
        oval(ctx,center,y,r,r*(1+age*.8),'#FFAB46');
        oval(ctx,center+1,y,r*.7,r*1.15,'#C56815');
        dot(ctx,[center-2,y-r/2],r*.3,'#FFF2C2');
      }
      if(wave>0&&wave<1){
        ctx.save();ctx.globalAlpha=sin(PI*wave)**.65;
        oval(ctx,center,536,91*wave,13*wave,'#FFCC80',1.7);
        ctx.restore();
      }
    }
  });
}
