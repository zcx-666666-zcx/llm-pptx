import { dot,fill,flowNodes,gradient,halo,lerp,line,loop,randomSequence,smooth } from './canvas.js';
import { arrivalTime,journeySpan,journeyStart } from './direction.js';
import { polygon } from './spacecraft.js';

const paper='#FFE9BD', brass='#EEB872', dark='#211712', ink='#335A4E', red='#A64124';
const slab=(c,x,y,w,h,color,r=3)=>{
  c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
};
function shadow(c,x,y,r=94) {
  c.save();c.translate(x,y);c.scale(1,.15);
  fill(c,gradient(c,[0,0,0,0,0,r],[[0,'#0A0503CC'],[1,'#0A050300']]),-r,-r,2*r,2*r);
  c.restore();
}

// A small elevation below the text. The desk, window panes and book are
// drawn separately from the full-height photograph in the foreground.
export function readingRoom(canvas,c,rand) {
  const umber='#693D25',edge='#896244',fern='#24473C',fog='#D4C1A0';
  function arch(ctx,x,y,r,bottom) {
    ctx.beginPath();ctx.moveTo(x-r,bottom);ctx.arc(x,y,r,Math.PI,2*Math.PI);
    ctx.lineTo(x+r,bottom);ctx.closePath();
  }
  const bays=[142,263,384];
  for(const [i,x]of bays.entries()){
    arch(c,x,499,56,610);c.strokeStyle=edge;c.lineWidth=1.2;c.stroke();
    arch(c,x,499,49,610);
    c.fillStyle=i?gradient(c,[0,450,0,600],[[0,'#284B47'],[1,'#99B8A1']]):'#563524';c.fill();
    if(!i){
      c.save();c.clip();
      for(let y=594;y>=468;y-=31){
        slab(c,x-48,y,96,3,'#C8A16F',0);
        for(let at=x-46;at<x+46;){
          const w=4+rand()*6,h=15+rand()*12;
          const color=[ink,red,'#AF7345','#789488','#DCB27F'][Math.floor(rand()*5)];
          slab(c,at,y-h,w,h,color,1);
          slab(c,at+1,y-h+4,w-2,1.25,paper,0);
          at+=w+1.5;
        }
      }
      c.restore();
    }
  }
  const drops=Array.from({length:38},()=>[rand()*108-54,rand(),1+Math.floor(rand()*2),6+rand()*10]);
  return loop(canvas,(ctx,t)=>{
    ctx.save();ctx.beginPath();ctx.rect(68,426,498,248);ctx.clip();
    for(const x of bays.slice(1)){
      ctx.save();arch(ctx,x,499,49,611);ctx.clip();
      for(const [a,b,n,h]of drops){
        const y=433+204*((b+t*n+x/738)%1);
        line(ctx,[[x+a,y],[x+a-3,y+h]],'#E5EEEBA0',1.1);
      }
      for(const d of [-25,0,25])line(ctx,[[x+d,446],[x+d,610]],'#3A3729',2.3);
      for(const y of [498,535,572])line(ctx,[[x-50,y],[x+50,y]],'#36382A',2.3);
      ctx.restore();
    }
    // The light pool moves with the hinged task lamp.
    const arc=Math.sin((t-.14)*2*Math.PI),u=arc*10;
    line(ctx,[[477,608],[505,532],[434+u,503]],fern,5.5);
    dot(ctx,[505,532],7,umber);dot(ctx,[505,532],3,brass);
    slab(ctx,448,602,65,9,fern);
    const x=424+u;
    polygon(ctx,[[x-31,523],[x+26,523],[467+u*2,610],[238+u*2,610]],
      gradient(ctx,[x,520,x-20,610],[[0,'#FCE49ABA'],[1,'#FFC55844']]));
    halo(ctx,[x-20,572],94,'#FFBD51',.23+.05*arc);
    ctx.beginPath();ctx.ellipse(x,521,33,24,0,Math.PI,2*Math.PI);
    ctx.fillStyle=fern;ctx.fill();slab(ctx,x-34,520,68,5,brass,2);
    slab(ctx,x-12,524,24,3,paper,1);
    // A paper leaf follows the bound spine. Its apparent width and curl
    // change through the turn and it settles flush before the next cycle.
    const bx=312;
    slab(ctx,bx-75,604,150,7,red,2);
    for(const side of [-1,1]){
      ctx.save();ctx.translate(bx,605);ctx.scale(side,1);
      ctx.beginPath();ctx.moveTo(0,1);ctx.quadraticCurveTo(26,-18,68,-10);
      ctx.lineTo(74,0);ctx.closePath();ctx.fillStyle=paper;ctx.fill();ctx.strokeStyle=umber;ctx.lineWidth=1.3;ctx.stroke();
      ctx.restore();
    }
    const angle=Math.PI*smooth((t-.18)/.56),r=Math.cos(angle),lift=Math.sin(angle);
    if(lift>.001){
      ctx.beginPath();ctx.moveTo(bx,605);
      ctx.quadraticCurveTo(bx+16*r+15*lift,583-25*lift,bx+68*r,595-61*lift);
      ctx.lineTo(bx+73*r,604-61*lift);ctx.quadraticCurveTo(bx+24*r+11*lift,596-23*lift,bx,605);
      ctx.fillStyle='#FFF5D6';ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=1.55;ctx.stroke();
    }
    slab(ctx,75,610,464,9,umber,2);
    for(const x of [89,510])slab(ctx,x,619,13,34,umber,1);
    for(const x of [135,252,388])line(ctx,[[x,621],[x,651]],fog,1.1);
    line(ctx,[[73,654],[547,654]],edge,1.4);
    ctx.restore();
  });
}
function cover(c,y,width,h,color) {
  const x=-width/2;
  slab(c,x,y,width,h,color,4);
  slab(c,x+5,y+3,width-7,h-6,paper,2);
  for(let j=y+7;j<y+h-4;j+=4)line(c,[[x+8,j],[-x-4,j]],'#B9875370',1);
  line(c,[[x+3,y+5],[x+3,y+h-5]],'#170E0A72',2);
}
function card(c,u) {
  shadow(c,0,38);
  c.save();c.translate(-5,7);c.rotate(-.12);
  slab(c,-63,-40,126,78,ink,6);
  line(c,[[-60,29],[58,29]],brass,1.6);c.restore();
  c.save();c.translate(3,1-14*u);c.rotate(.09-.16*u);
  slab(c,-61,-40,122,76,paper,6);
  slab(c,-55,-34,110,9,red,2);
  slab(c,-49,-14,30,34,'#E3CB9F');
  dot(c,[-34,-4],7,ink);
  c.beginPath();c.arc(-34,16,11,Math.PI,2*Math.PI);c.fillStyle=ink;c.fill();
  for (const [i,w] of [52,34,44].entries())slab(c,-7,-11+10*i,w,3,i?ink:red,1);
  for(let i=0;i<11;i++)fill(c,ink,-7+i*4,17,i%3?1:2,9);
  c.restore();
}
function books(c,u) {
  shadow(c,0,42);
  cover(c,15,133,25,ink);
  c.save();c.translate(-8,0);cover(c,-7,114,23,red);c.restore();
  c.save();c.translate(6+16*u,-6-18*u);c.rotate(-.03-u*.12);
  cover(c,-32,127,30,'#4D866B');
  polygon(c,[[19,-17],[31,-17],[31,5],[25,0],[19,5]],red);
  c.restore();
}
function ledger(c,u) {
  shadow(c,0,45);
  c.save();c.rotate(-.07);
  slab(c,-66,-37,132,78,ink,5);
  for(const sign of [-1,1]){
    c.save();c.scale(sign,1);
    polygon(c,[[0,34],[12,30],[59,32],[59,-36],[19,-39],[0,-34]],paper,'#E8B77F',1.5);
    for(let j=0;j<5;j++)line(c,[[9,-25+11*j],[48,-25+11*j]],'#BF9769',1);
    c.restore();
  }
  const stroke=Array.from({length:32},(_,i)=>[10+i,14+3*Math.sin(i*.6)-i*.075]);
  const k=Math.round(u*31);
  line(c,stroke.slice(0,k+1),ink,2);
  const [x,y]=stroke[k];
  c.translate(x,y-4*(1-u));c.rotate(.65+.08*Math.sin(u*5));
  polygon(c,[[0,0],[-5,-14],[5,-14]],brass);
  slab(c,-5,-75,10,62,'#293D33');fill(c,brass,-5,-24,10,3);fill(c,brass,-5,-69,10,4);
  c.restore();
}
function tray(c,u) {
  shadow(c,0,45);
  polygon(c,[[-64,-11],[-49,-34],[52,-34],[64,-11]],'#9A673D');
  slab(c,-51,-24,102,7,dark,2);
  c.save();c.beginPath();c.rect(-87,-89,174,69);c.clip();
  c.translate(0,-29+54*u);c.rotate(.1*(1-u));
  slab(c,-35,-39,70,75,red,4);fill(c,'#FFCB75',-28,-38,2,73);
  slab(c,-15,-25,39,13,paper,1);c.restore();
  slab(c,-64,-12,128,54,ink);
  fill(c,brass,-63,-10,126,2);
  line(c,[[-12,16],[-4,24],[12,6]],paper,4);
}
function sheet(c,u,i) {
  shadow(c,0,45);
  c.save();c.rotate(-.14+.12*u);c.translate(-4,-12*u);
  slab(c,-47,-35,88,84,ink,4);slab(c,-40,-43,88,84,paper,4);
  for(let k=0;k<=i;k++)dot(c,[-25+k*12,-26],3.2,red);
  for(const [j,w]of [47,55,29].entries())slab(c,-27,-9+j*11,w,3,'#8E7656',1);
  c.restore();
}

// Use a literal illustration only when the action and its object are both
// stated. Other ordered lists get a numbered set of paper sheets.
function icon(label) {
  if (/^(?:领取|办理|申领|出示)(?:借阅|会员|读者|图书)?[卡证]$/u.test(label))return card;
  if (/^(?:选择|拿取|挑选|选取|挑|取)(?:图书|书籍|书)$/u.test(label))return books;
  if (/^(?:登记|记录)(?:借阅|借书|资料|信息|申请|姓名|编号)?$/u.test(label))return ledger;
  if (/^(?:归还|交还|返还)(?:图书|书籍|书)$/u.test(label))return tray;
  return sheet;
}

export function paperRoute(c,page) {
  const nodes=flowNodes(page.flow.length),icons=page.flow.map(icon),n=nodes.length;
  const rnd=randomSequence(page.title);
  const roomy=page.title.length<=17 && page.body.length<=40;
  fill(c,gradient(c,[0,0,1190,680],[[0,'#1C130F'],[.53,'#493021'],[1,'#20342E']]));
  for(let i=0;i<1100;i++){
    const x=rnd()*1280,y=rnd()*720;
    line(c,[[x,y],[x+rnd()*24,y]],rnd()>.5?'#E6C19709':'#18100B24',rnd()+.4);
  }
  const base=493;
  for(const [i,[x]]of nodes.entries()){
    if(!i)continue;
    const start=nodes[i-1][0],mid=(x+start)/2;
    line(c,[[start,base],[x,base]],'#BD996C',1.8,[5,6]);
    line(c,[[mid-6,base-6],[mid+2,base],[mid-6,base+6]],brass,2.1);
  }
  return loop(c.canvas,(ctx,t)=>{
    const p=Math.max(0,Math.min(1,(t-journeyStart)/journeySpan));
    const x=lerp(nodes[0][0],nodes.at(-1)[0],p);
    const show=1-smooth((t-.92)/.08);
    ctx.save();ctx.globalAlpha=show;
    line(ctx,[[nodes[0][0],base],[x,base]],brass,3.2);ctx.restore();
    for(const [i,[cx]]of nodes.entries()) {
      const time=t-arrivalTime(i,n);
      const light=smooth((time+.12)/.126)*(1-smooth((time-.10)/.16));
      const u=smooth((time+.068)/.172)*(1-smooth((time-.11)/.16));
      const scale=roomy?1.36:1,y=roomy?383:415;
      halo(ctx,[cx,y],117*scale,'#FFAB52',light*.25);
      ctx.save();ctx.translate(cx,y-3*light);ctx.scale(scale,scale);
      icons[i](ctx,u,i);
      ctx.restore();
      dot(ctx,[cx,base],10,dark);dot(ctx,[cx,base],10,brass,1.8);
      dot(ctx,[cx,base],4,i<=p*(n-1) && show>.5?paper:ink);
      if(light)dot(ctx,[cx,base],11+light*7,'#FFE4AA',1.6);
    }
    ctx.save();ctx.globalAlpha=show;
    halo(ctx,[x,base],26,'#FFB453',.92);dot(ctx,[x,base],5,'#FFF6CC');ctx.restore();
  });
}
