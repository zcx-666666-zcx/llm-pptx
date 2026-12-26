// Right-handed world, y up. These two pure functions also run in the
// single-file player. The movie, GIF and interactive view share one model.
export function sorterFaces(time) {
  const t=time-Math.floor(time), tau=2*Math.PI, out=[];
  const face=(a,b,c,d,color)=>out.push([color,a,b,c,d]);
  function box(x,y,z,w,h,d,top,front,side) {
    const l=x-w/2,r=x+w/2,s=z-d/2,n=z+d/2,k=y+h;
    face([l,y,n],[r,y,n],[r,k,n],[l,k,n],front);
    face([r,y,n],[r,y,s],[r,k,s],[r,k,n],side);
    face([l,k,n],[r,k,n],[r,k,s],[l,k,s],top);
  }
  const lineOnTop=(x,y,z,w,d,col)=>face([x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2],col);
  const steel=['#7897a9','#305270','#162f48'];
  const black=['#20384c','#0a1e32','#091526'];
  const bright=['#eefaff','#b4cfd8','#6a879b'];
  const metal=(x,y,z,w,h,d)=>box(x,y,z,w,h,d,...steel);
  // Feet and a two-level frame, with inset motors and a perforated fascia.
  for(const z of [-82,82]) {
    for(const x of [-224,-68,68,224]){
      box(x,-111,z,38,9,27,...black);
      metal(x,-102,z,21,76,14);
      box(x,-101,z+7,5,70,1,...bright);
    }
    metal(0,-82,z,477,6,9);
  }
  box(0,-49,0,536,41,192,...black);
  for(const z of [-96,96]) {
    metal(0,-40,z,548,30,10);
    box(0,-22,z+4,546,5,3,'#ffd886','#ffad41','#c5571a');
    for(let i=0;i<40;i++) {
      box(-254+i*13,-35,z+5,7,8,1,...black);
    }
  }
  for(const x of [-272,272]) box(x,-46,0,15,42,204,...steel);
  for(let i=-17;i<=17;i++) {
    const x=i*15+(t*36%1)*15;
    // Each slat wraps with the parcel speed. Both rims stay fixed.
    box(x,-7,0,13.7,7,179,'#496b80','#243b53','#172f4a');
    lineOnTop(x-4,0.3,0,2.5,179,'#6c899c');
  }
  for(const z of [-97,97]) {
    metal(0,-9,z,555,11,12);
    lineOnTop(0,2.4,z,544,3,'#a6cbde');
    for(let i=0;i<6;i++) {
      const x=(i*90+540*t)%540-270;
      lineOnTop(x,2.7,z,13,4,'#71f9e7');
    }
  }
  function jamb(z) {
    box(0,3,z,44,11,27,...black);
    box(0,14,z,32,162,19,...bright);
    box(0,31,z+10,18,112,2,...black);
    for(let i=0;i<7;i++) box(0,39+i*14,z+11.5,9,7,1,...steel);
    box(11,21,z+10,2.8,144,2,'#8afff6','#3feada','#1bbbbd');
  }
  jamb(-101);
  const slot=(t+0.5)%1, scan=Math.abs(slot-.5)<.108;
  // Centred at the gate at t=0. Different parcel heights identify the actors.
  for(const i of [-1,0,1]) {
    const x=(i+t)*540;
    if(Math.abs(x)>308) continue;
    const s=Math.min(1,(308-Math.abs(x))/65);
    const w=112*s,d=122*s,h=94*s;
    lineOnTop(x+3,1,0,w+9*s,d+8*s,'#172c3d');
    box(x,1,0,w,h,d,'#ffcb7f','#dc8038','#995023');
    const a=h+1.6;
    lineOnTop(x,a,0,w,21*s,'#f6aa4e');
    lineOnTop(x,a+0.4,0,w,2*s,'#b87132');
    box(x+w/2,1,0,1,h,21*s,'#f0ae63','#bb6c2d','#c88339');
    lineOnTop(x+20*s,a+0.6,31*s,49*s,31*s,'#fff8e9');
    for(let k=0;k<13;k++) lineOnTop(x+(2+k*2.8)*s,a+1.4,32*s,(k%3?1:2.1)*s,19*s,'#393d40');
    box(x-26*s,33*s,d/2+0.3,36*s,45*s,1,'#fff8e9','#fff4cc','#e1c789');
    for(let k=0;k<6;k++) box(x-26*s,(40+5*k)*s,d/2+1,(k%2?17:26)*s,1.4,0.4,...black);
    for(const k of [25,36]){
      const u=x+k*s;
      face([u-4*s,22*s,d/2+1],[u+4*s,22*s,d/2+1],[u,29*s,d/2+1],[u,29*s,d/2+1],'#6f381e');
      box(u,12*s,d/2+1,2,10*s,1,...black);
    }
    if(Math.abs(x)<w/2) {
      lineOnTop(0,a+2,0,6,d,'#b0ffe9');
      lineOnTop(0,a+2.4,0,2,d,'#ffffff');
      box(0,1,d/2+3,3,h,1,'#ffffff','#a8fff2','#65ebda');
    }
  }
  jamb(101);
  box(0,169,0,37,33,225,...bright);
  box(1,175,0,39,14,226,...black);
  for(const z of [-84,-62,-40,-18,4,26,48,70]) lineOnTop(0,202.5,z,20,5,'#5c7789');
  box(0,158,0,27,11,86,...black);
  box(14,159,0,3,7,85,'#ffffff','#c0fff7','#49f8e0');
  box(20,178,0,1.3,8,205,'#d3fff6','#80f5e1',scan?'#ffb74f':'#5ef5df');
  const p=slot-.5;
  // Scan plane ends on the carton top, or on the belt between cartons.
  const stop=Math.abs(p)<56/540?98:2;
  for(let n=-4;n<=4;n++) {
    const z=n*10;
    face([0,158,z-0.38],[0,158,z+0.38],[0,stop,z*1.4+0.6],[0,stop,z*1.4-0.6],n%2?'#30cab6':'#c3fff9');
  }
  if(stop===2) lineOnTop(0,2.6,0,3,132,'#64fff5');
  return out;
}

export function sorterCamera(yaw=0.65,pitch=0.49,zoom=1) {
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  // Weak perspective keeps the assembly wholly inside its text-safe area.
  return ([x,y,z])=>{
    const a=cy*x-sy*z, b=sy*x+cy*z, depth=b*cp+y*sp;
    const scale=zoom*1.035/(1-depth/3100);
    return [918+scale*a,403+scale*(sp*b-cp*y),depth];
  };
}
