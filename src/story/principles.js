import { TAU,dot,fill,fract,gradient,halo,lerp,line,loop,packet,pointAt,pulse,randomSequence,smooth } from './canvas.js';
import {polygon} from './spacecraft.js';
import {sorterCamera,sorterFaces} from './sorter.js';

const {cos,sin,PI}=Math;
const gold='#FFB953', ice='#60EEE2';
const points=(a,b,f,n=54)=>Array.from({length:n+1},(_,i)=>f(lerp(a,b,i/n)));
function eclipse(c,x,y,w,h,color) {
  c.beginPath();c.ellipse(x,y,w,h,0,0,TAU);c.fillStyle=color;c.fill();
}
function backdrop(c,x,y,hot='#205774') {
  fill(c,gradient(c,[x,y,0,x,y,715],[[0,hot],[0.63,'#0B263C'],[1,'#061322']]));
}
function shadow(c) {
  fill(c,gradient(c,[215,0,686,0],[[0,'#031120FF'],[0.61,'#041421CA'],[1,'#04142100']]));
}
function ground(c,project) {
  for(let i=-14;i<=14;i++) {
    line(c,[project([i*46,-113,-685]),project([i*46,-113,680])],'#6CB0CE25',0.9);
    line(c,[project([-675,-113,i*46]),project([675,-113,i*46])],'#6CB0CE25',0.9);
  }
  for(let i=0;i<19;i++) eclipse(c,911,503,286-i*4,107-i*2,'#00061310');
}

export function conveyor(c,page) {
  backdrop(c,938,297,'#225D76');
  const close=page.id>1;
  const project=sorterCamera(close?0.47:0.65,close?0.33:0.49,close?1.035:1);
  ground(c,project);
  shadow(c);
  return loop(c.canvas,(ctx,t)=>{
    const list=sorterFaces(t);
    for (const [color,...verts] of list) {
      const projected=verts.map(project).map(([x,y])=>[x,y]);
      polygon(ctx,projected,color,color,0.36);
    }
    const scanning=Math.abs(fract(t+0.5)-0.5)<0.107;
    const active=scanning?gold:ice;
    const [x,y]=project([20,180,3]);
    halo(ctx,[x,y],51,active,0.68);
    for(let j=0;j<5;j++){
      const [a,b]=project([0,scanning?103:10,-36+j*18]);
      halo(ctx,[a,b],33,ice,0.36);
    }
  });
}

export function solar(c) {
  fill(c,gradient(c,[880,0,820,720],[[0,'#14557C'],[0.49,'#56A6BF'],[0.62,'#F1CCA0'],[1,'#092943']]));
  for (const [i,color] of ['#487D92','#285970','#134257'].entries()) {
    const hills=points(0,1280,x=>[x,394+42*i+32*sin(x/73+3*i)+28*sin(x/136+i)]);
    polygon(c,[[0,720],...hills,[1280,720]],color);
  }
  // The PV modules sit on a sloping roof with projecting eaves.
  polygon(c,[[594,506],[879,529],[927,404],[1000,529],[1000,674],[594,656]],'#486E81');
  polygon(c,[[594,506],[879,529],[879,671],[594,656]],'#1B3E54');
  polygon(c,[[878,525],[926,405],[1008,532],[1000,539],[925,427],[886,534]],'#BBD8DF');
  polygon(c,[[559,544],[880,566],[941,418],[642,392]],'#102940','#BBD8DF',3);
  for(let i=0;i<4;i++){
    const x=610+i*37,y=593+i*2;
    fill(c,'#6CAAC5',x,y,27,36);fill(c,'#FECA79',x+4,y+4,19,28);
    line(c,[[x+14,y],[x+14,y+36]],'#335069',2);
  }
  // Lines between modules stay on the plane as rows recede.
  const panel=(x,y,k)=>{
    const p=(i,j)=>[x+k*(i*22+j*10),y+k*(i*1.5-j*23)];
    const edge=[p(0,0),p(12,0),p(12,6),p(0,6)];
    polygon(c,edge,gradient(c,[x,y,x+260*k,y-140*k],[[0,'#092441'],[0.47,'#24629C'],[0.67,'#154A79'],[1,'#0C2441']]),'#D7F2F2',3*k);
    for(let i=1;i<12;i++)line(c,[p(i,0),p(i,6)],'#ACE5FFAA',i%4?0.9*k:2.6*k);
    for(let i=1;i<6;i++)line(c,[p(0,i),p(12,i)],'#AEECFF99',i%3?0.86*k:2*k);
  };
  panel(595,530,0.92);
  const tx=1137;
  for(const side of [-1,1]) {
    const at=(y,spread=1)=>[tx+side*(6+spread*y*0.161),226+y];
    line(c,[at(0),at(170,0.66),at(323)],'#122C42',6);
    for(let i=0;i<8;i++){
      const y=40*i;
      line(c,[at(y),[2*tx-at(y+40)[0],226+y+40]],'#142F40',2);
    }
    for (const y of [58,124]) {
      const [l,b]=[tx+side*(y===58?57:77),226+y];
      line(c,[at(y-32),[l,b],[tx,b]],'#163449',5);
      line(c,[[l,b],[l,b+15]],'#153447',3);
      line(c,points(0,1,u=>[l+side*u*230,b+15+112*u*(1-u)-8*u]),'#142E40',1.7);
    }
  }
  line(c,[[tx-6,226],[tx+6,226]],'#122C42',4);
  const dc=[[776,543],[783,596],[899,604]],ac=[[975,604],[1000,605],[1137,568],[1137,522]];
  for(const wire of [dc,ac]){
    line(c,wire,'#021C2F',9);line(c,wire,'#7DAEC3',2);
  }
  // The inverter separates a steady input from an alternating output.
  fill(c,'#CEE4E7',898,555,79,81);fill(c,'#102C43',903,561,69,68);
  line(c,[[912,576],[960,576]],gold,2.7);
  for(let j=0;j<4;j++)line(c,[[912+j*13,583],[918+j*13,583]],gold,1.7);
  line(c,points(0,1,u=>[912+49*u,607-8*sin(u*TAU)]),ice,2.6);
  shadow(c);
  return loop(c.canvas,(ctx,t)=>{
    const sun=[839+37*cos(t*TAU),138+8*sin(t*TAU)];
    halo(ctx,sun,192,'#FFC67C',1);halo(ctx,sun,111,'#FFE3A6',0.8);
    dot(ctx,sun,43,'#FFF6D9');
    for (let i=0;i<9;i++) {
      const dir=[633+i*34,507-30*(i%3)],path=[sun,dir];
      const u=fract(t*3+i*0.117);
      line(ctx,[pointAt(path,0.15),dir],'#FFE9AAAA',0.8);
      packet(ctx,path,u*1.21,gold,0.20,2.1);
    }
    for(let i=0;i<2;i++) {
      packet(ctx,dc,fract(t*3+i/2)*1.27,gold,0.25,3.2);
      packet(ctx,ac,fract(t*3+i/2+.17)*1.27,ice,0.25,3.2);
    }
    pulse(ctx,[tx,522],fract(t*3),ice,33);
  });
}

export function circuit(c) {
  backdrop(c,937,355,'#1A4457');
  for(let x=599;x<=1270;x+=22)for(let y=25;y<=704;y+=22)dot(c,[x,y],1,'#AEDFF122');
  const plus=[705,298],left=[821,202],right=[964,202],minus=[705,479];
  const before=[plus,[705,202],left];
  const feed=[right,[1012,202],[1012,395],[1081,395]];
  const back=[[1112,421],[1112,526],[705,526],minus];
  for(const wire of [before,feed,back]) {
    line(c,wire,'#081624',17);line(c,wire,'#98B8C8',9);line(c,wire,'#D4F6F6',2.1);
  }
  const finish=gradient(c,[666,0,744,0],[[0,'#122836'],[0.33,'#427288'],[0.73,'#1B526B'],[1,'#0B243A']]);
  fill(c,finish,666,339,78,130);
  eclipse(c,705,469,39,8,'#77879A');eclipse(c,705,462,39,8,'#153544');
  const copper=gradient(c,[666,0,744,0],[[0,'#8C3819'],[0.4,'#FFCA78'],[1,'#B84C18']]);
  fill(c,copper,666,300,78,52);eclipse(c,705,352,39,8,copper);eclipse(c,705,300,39,8,'#FFC07C');
  fill(c,'#B3CDD7',694,286,22,13);eclipse(c,705,286,11,3,'#F5FFFF');
  for(const y of [327,442])line(c,[[696,y],[714,y]],'#FFF5DD',3);
  line(c,[[705,318],[705,336]],'#FFF5DD',3);
  // The open gap stops current everywhere, including on the return wire.
  const glass=[1112,311];
  for(const x of [1089,1135])line(c,[[x,347],[x,387]],'#9DBACD',4);
  for(let i=0;i<6;i++)fill(c,i%2?'#63808D':'#BDDDE2',1080,367+8*i,64,8);
  fill(c,'#153544',1088,415,48,7);
  fill(c,'#C9DADA',1101,422,22,6);
  const filament=[[1089,367],[1089,314],[1102,330],[1112,307],[1123,330],[1135,314],[1135,367]];
  dot(c,glass,68,'#F3FFE214');dot(c,glass,68,'#AECEDB',3.2);
  line(c,filament,'#8BA7AB',3);
  shadow(c);
  return loop(c.canvas,(ctx,t)=>{
    const closed=t>=0.29&&t<=0.78;
    const open=1-smooth((t-0.08)/0.21)+smooth((t-0.78)/0.14);
    const end=[left[0]+143*cos(open*0.57),left[1]-143*sin(open*0.57)];
    line(ctx,[left,end],'#101823',21);line(ctx,[left,end],gold,12);
    line(ctx,[[left[0],left[1]-3],[end[0],end[1]-3]],'#FFDEB1',2);
    for (const p of [left,right]) {dot(ctx,p,15,'#466780');dot(ctx,p,10,'#FFF0C2');dot(ctx,p,6,'#BC782F');}
    if(!closed)return;
    for(const wire of [before,[left,right],feed,back]) {
      const n=wire.length;
      for(let i=0;i<n;i++)packet(ctx,wire,fract(t*5+i/n)*1.23,gold,0.22,3);
    }
    halo(ctx,glass,146,'#FFB03C',1);halo(ctx,glass,77,'#FFCE73',1);
    dot(ctx,glass,68,'#FFCF66',3.4);
    line(ctx,filament,'#FFF7CF',5);
    halo(ctx,right,32,gold,0.76);
  });
}

// An establishing shot for a document that begins with evaporation. Follow
// the reflected light into the first part of the cycle on the next slide.
export function daybreak(c) {
  const h=408,x=882;
  fill(c,gradient(c,[0,0,0,h],[[0,'#0B2443'],[0.57,'#486B8B'],[0.86,'#DB9173'],[1,'#FFC384']]));
  halo(c,[x,322],369,'#FFAC53',0.8);
  dot(c,[x,335],108,gradient(c,[0,254,0,h],[[0,'#FFFADB'],[1,'#FFCC78']]));
  for(const [i,color] of ['#9F6E62','#584C5C','#283C54'].entries()){
    const edge=points(0,1280,u=>[u,h-21-22*cos(u/67+i)-9*cos(u/25)+i*13-76*Math.max(0,(u-996)/223)]);
    polygon(c,[[0,h+110],...edge,[1280,h+110]],color);
  }
  fill(c,gradient(c,[0,h,0,720],[[0,'#B07362'],[0.22,'#394B61'],[1,'#071C35']]),0,h,1280,720-h);
  const rng=randomSequence('harbor');
  const waves=Array.from({length:540},()=>{
    const d=rng()**1.85;
    return [x+(rng()-0.5)*740,h+d*312,2+rng()*22,1+Math.floor(rng()*2),rng()*TAU];
  });
  shadow(c);
  return loop(c.canvas,(ctx,t)=>{
    const a=TAU*t;
    for (const [u,v,w,f,p] of waves){
      const dy=(v-h)/312,k=sin(f*a+p),s=cos(f*a+p);
      const px=u+k*(3+5*dy),py=v+(1.2+dy*4)*s;
      const near=Math.abs(px-x)<(134-55*dy)*(0.73+0.31*k);
      ctx.globalAlpha=near?0.59+0.39*s:0.16+0.12*s;
      line(ctx,[[px,py],[px+w*(1+dy*0.64),py]],near?'#FFDE98':'#E7B49A',0.8+dy*1.88);
    }
    ctx.globalAlpha=1;
    for(let n=0;n<17;n++) {
      const u=fract(t+n*0.173),px=x-255+n*30+17*sin(a+n);
      const py=442+13*(n%5)-u*293;
      ctx.globalAlpha=0.42*sin(PI*u);
      line(ctx,[[px-3,py+18],[px,py]],'#FFEDBA',1.3);
      halo(ctx,[px,py],10,'#FFDB96',0.65);
      dot(ctx,[px,py],1.55,'#FFFADF');
    }
  });
}

export function water(c) {
  fill(c,gradient(c,[759,0,759,665],[[0,'#113D6C'],[0.48,'#398DAF'],[0.73,'#94D2CC'],[1,'#BBDAC8']]));
  halo(c,[645,162],135,'#FFE1A0',0.88);dot(c,[645,162],39,'#FFE39B');
  const clouds=[[852,181,34],[901,169,45],[956,145,69],[1022,165,50],[1060,174,40],[1098,188,28]];
  for(const [x,y,r] of clouds) dot(c,[x,y],r,gradient(c,[0,y-r,0,y+r],[[0,'#FFFFFF'],[1,'#BDD5E4']]));
  eclipse(c,970,207,145,20,'#C9DFE8');
  const hills=[[780,540],[917,348],[966,397],[1088,287],[1230,427],[1280,345],[1280,661],[780,661]];
  polygon(c,hills,'#357492');
  polygon(c,[[869,531],[1088,287],[1029,431],[990,522]],'#5594A7');
  polygon(c,[[1030,342],[1088,287],[1158,358],[1111,342],[1090,359],[1060,330]],'#D5EFF0');
  polygon(c,[[870,538],[959,431],[1007,464],[1186,369],[1280,461],[1280,637],[871,635]],'#236776');
  polygon(c,[[813,575],[971,506],[1011,524],[1120,459],[1280,502],[1280,634],[813,634]],'#1B575F');
  const path=[[1089,377],[1050,430],[1078,451],[1014,490],[1074,506],[968,538],[1035,568],[882,605]];
  for(let i=1;i<path.length;i++)line(c,[path[i-1],path[i]],'#6DD2D5',3+i*1.5);
  polygon(c,[[0,525],[832,525],[884,562],[986,582],[865,623],[1280,660],[1280,720],[0,720]],
    gradient(c,[0,518,0,720],[[0,'#38A6C5'],[1,'#093455']]));
  const rnd=randomSequence('sea');
  for(let i=0;i<170;i++){
    const x=525+rnd()*340,y=528+rnd()*162;
    line(c,[[x,y],[x+3+rnd()*23,y]],'#A6EEFF46',1.4);
  }
  shadow(c);
  return loop(c.canvas,(ctx,t)=>{
    const rise=smooth(t*14)*smooth((0.53-t)*9);
    for(let i=0;i<8;i++) {
      const top=[856+i*12,206],start=610+i*24;
      const trace=points(0,1,u=>[lerp(start,top[0],u**2.6)+9*sin(12*u+i),lerp(525,top[1],u)]);
      ctx.globalAlpha=0.27+0.73*rise;
      line(ctx,trace,'#DCFBFF80',1.25,[4,6]);
      packet(ctx,trace,fract(2*t+i/8)*1.2,'#F2FAFF',0.15,2.4);
    }
    const rain=smooth((t-0.25)*12)*smooth((0.81-t)*9);
    ctx.globalAlpha=0.23+0.77*rain;
    for(let i=0;i<38;i++){
      const u=fract(t*8+i*0.718);
      const x=900+(i*33)%209-u*24,y=226+u*(i%6*15+62);
      line(ctx,[[x,y],[x-3,y+10]],'#B1EDFF',2.4);
    }
    ctx.globalAlpha=1;
    halo(ctx,[978,177],101,'#B6E8FF',0.15+rise*0.45);
    for(let i=0;i<3;i++)packet(ctx,path,fract(t*2+i/3)*1.22,'#BCFFFF',0.2,3.7);
    pulse(ctx,[882,605],fract(t*3),'#C4FEFF',37);
  });
}
