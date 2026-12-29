// This geometry and painter also run offline in the interactive viewer.
// Coordinates are in the 1280 x 720 design plane. Positive angles run clockwise.
// Poses are random-access: video, a reversed drag and a poster share one clock.
export function drivePose(drive, time) {
  const {cos,sin,PI,sqrt}=Math, tau=2*PI;
  const t=time-Math.floor(time), theta=tau*t;
  switch(drive.kind) {
    case 'gears': {
      const {a,b}=drive;
      const gcd=(m,n)=>n?gcd(n,m%n):m;
      if (!Number.isInteger(a) || !Number.isInteger(b) || a<18 || b<a || b>54 || b>2.5*a || b/gcd(a,b)>4)
        throw Error('齿轮参数超出可演示范围');
      const distance=310, ratio=a/b, heading=-.41;
      const left=distance*a/(a+b),right=distance-left;
      const cx=923-(right-left)/2;
      const dx=distance*cos(heading)/2, dy=distance*sin(heading)/2;
      const turns=b/gcd(a,b), angle=turns*theta;
      return { input:[cx-dx,366-dy], output:[cx+dx,366+dy], left,right,
        angle, driven:-angle*ratio, heading, turns,
        // Mesh the center of a tooth with a space at the pitch point.
        gearA:heading+angle, gearB:heading+PI+PI/b-angle*ratio };
    }
    case 'belt': {
      // Whole half-circumference spans leave both witness marks in their
      // starting positions when the same point on the belt returns.
      const radius=115, turns=drive.wide?3:2, distance=(turns-1)*PI*radius;
      const tilt=drive.wide?-.074:-.29, angle=theta*turns;
      const dx=distance*cos(tilt),dy=distance*sin(tilt);
      const input=[(drive.wide?640:922)-dx/2,(drive.wide?448:363)-dy/2];
      const output=[input[0]+dx,input[1]+dy];
      const arc=angle*radius;
      const half=PI*radius;
      let point, bearing;
      if (arc<distance) { point=[arc,-radius]; bearing=0; }
      else if (arc<distance+half) {
        bearing=(arc-distance)/radius;
        point=[distance+sin(bearing)*radius,-cos(bearing)*radius];
      } else if (arc<2*distance+half) { point=[2*distance+half-arc,radius]; bearing=PI; }
      else {
        bearing=PI+(arc-2*distance-half)/radius;
        point=[sin(bearing)*radius,-cos(bearing)*radius];
      }
      return {input,output,angle,driven:angle,radius,tilt,distance,point,bearing,arc,turns};
    }
    case 'rack': {
      const radius=132, teeth=24, pitch=2*PI*radius/teeth;
      const shift=92*cos(theta), angle=-shift/radius;
      return {input:[378,302],radius,teeth,pitch,angle,shift,gearA:PI/2+angle,velocity:-92*sin(theta)};
    }
    case 'crank': {
      const radius=107, rod=285, input=[740,354], x=radius*cos(theta), y=radius*sin(theta);
      const pin=[input[0]+x,input[1]+y];
      const slide=pin[0]+sqrt(rod**2-y**2);
      const output=[slide,input[1]];
      return {input,output,radius,rod,pin,slide,angle:theta,turns:1,
        velocity:-y-x*y/sqrt(rod**2-y**2), bearing:Math.atan2(-y,slide-pin[0])};
    }
    default: throw Error('无法识别该传动机构');
  }
}

// A small machined-metal renderer. The brushed finish and specular highlights
// stay fixed to the studio lamps, the cutouts and enamel index marks rotate.
// All geometry is drawn afresh, without translating a flattened photograph.
export function createDrive(drive, surface) {
  const {PI,sin,cos,tan,acos,sqrt,abs,max,min}=Math, tau=PI*2;
  const initial=drivePose(drive,0);
  const screen=surface(), bg=surface();
  let c=bg.getContext('2d');
  const setup=()=>{
    c.setTransform(screen.width/1280,0,0,screen.height/720,0,0);
    c.lineCap='round'; c.lineJoin='round';
  };
  setup();
  const polar=(a,r)=>[cos(a)*r,sin(a)*r];
  const move=(p,fn,a=0)=>{c.save();c.translate(...p);if(a)c.rotate(a);fn();c.restore()};
  const stops=(g,colors)=>{
    for(const [i,value] of colors.entries()){
      const [offset,paint]=Array.isArray(value)?value:[i/(colors.length-1),value];
      g.addColorStop(offset,paint);
    }
    return g;
  };
  const lin=(x,y,u,v,...colors)=>stops(c.createLinearGradient(x,y,u,v),colors);
  const rad=(x,y,r,...colors)=>stops(c.createRadialGradient(x,y,0,x,y,r),colors);
  const cut=(fill,stroke,width=1)=>{
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
  };
  const disc=(x,y,r,fill,stroke,w)=>{
    c.beginPath();c.arc(x,y,r,0,tau);cut(fill,stroke,w);
  };
  const eye=(r,...args)=>disc(0,0,r,...args);
  const path=(pts,fill,stroke,w)=>{
    c.beginPath();c.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)c.lineTo(...pts[i]);
    if(fill)c.closePath();
    cut(fill,stroke,w);
  };
  const line=(p,q,color,w=1)=>path([p,q],null,color,w);
  const rect=(x,y,w,h,r,fill,stroke,sw)=>{
    c.beginPath();c.roundRect(x,y,w,h,r);cut(fill,stroke,sw);
  };
  const arc=(r,a,b,stroke,w=1)=>{
    c.beginPath();c.arc(0,0,r,a,b,b<a);cut(null,stroke,w);
  };
  const arrow=(p,a,size,color)=>move(p,()=>path([[1,0],[-size,-size*.49],[-size*.74,0],[-size,size*.49]],color),a);
  const turn=(r,a,b,color)=>{
    arc(r,a,b,color,2.6);
    arrow(polar(b,r),b+(b<a?-1:1)*PI/2,15,color);
  };
  const copper='#FFBC5E',ice='#82DAE1',slate='#0B2430',edge='#CEEDF1',deep='#03111A';
  const glint=(brass,phase=0)=>{
    const colors=brass?['#B77333','#E3A449','#FFE59E','#B6772D','#93531E','#EDAE4B','#FFF0B1','#AB6021','#7F481D','#DD9B42','#FBC76B','#B77333']:
      ['#60889A','#AECBD3','#E7EFF0','#638998','#466474','#B9CFD3','#F0FAF9','#6B8D99','#496678','#A1BEC7','#CCDAE1','#60889A'];
    if(typeof c.createConicGradient==='function')return stops(c.createConicGradient(-1.4+phase,0,0),colors);
    return lin(-140,-88,125,97,...colors);
  };
  const rim=(r,brass)=>lin(-r*.6,-r,r*.65,r,...(brass?
    ['#FFF1B5','#CF954B','#70401D','#F4B350','#FFFFDE','#A25D1F']:
    ['#F3FFFF','#93ADBC','#273E51','#79A4B7','#F0FFFB','#4A697B']));
  const shadow=(p,r)=>disc(p[0]+10,p[1]+21,r*1.3,rad(p[0]+10,p[1]+21,r*1.3,'#00070DDF','#000710B8',[.70,'#000710A2'],'#00071000'));
  const ticks=(r,n,big,every=5,color='#C8F4F38F')=>{
    for(let k=0;k<n;k++){
      const a=tau*k/n;
      line(polar(a,r),polar(a,r+(k%every?big*.35:big)),color,k%every?.7:1.4);
    }
  };

  // A cool anodised surface, soft pool of light, and instrument gauges.
  c.save();
  if (drive.kind==='rack'){c.translate(1280,0);c.scale(-1,1)}
  rect(0,0,1280,720,0,lin(0,630,1270,0,'#020D15','#08202A','#0E3140','#102B34'));
  rect(0,0,1280,720,0,rad(972,242,570,'#36737E9E','#0E303A11','#04111A62'));
  for(let j=0;j<21;j++){
    const x=553+37*j;
    line([x,0],[x,720],'#86D3DA10',.7);
    line([535,37*j],[1280,37*j],'#86D3DA10',.7);
    for(let i=1;i<7;i++) if (j%3===1)disc(x,111*i,1.25,'#93D0D327');
  }
  rect(0,0,900,720,0,lin(0,0,835,0,'#05141B','#071921',[.57,'#081C23EE'],'#041C2600'));
  c.restore();
  if(drive.wide){
    rect(0,0,1280,720,0,lin(0,0,0,720,'#031119','#07232C','#104053','#03151D'));
    for(let n=0;n<36;n++)line([n*37,235],[n*37,720],'#DBF6F810',.65);
    for(let n=0;n<13;n++)line([0,n*37+235],[1280,n*37+235],'#DBF6F810',.65);
  }
  function dial(p,r,marks) {
    move(p,()=>{
      eye(r+4,null,'#A0DADD58',.8);
      ticks(r+7,marks,10,5,'#AFD9D994');
      for(const a of [0,PI/2,PI,1.5*PI])line(polar(a,r+7),polar(a,r+23),'#D7FAFAC7',1.4);
    });
  }
  function bolt(x,y,r,a=0) {
    move([x,y],()=>{
      eye(r+1.6,deep,'#F0F6F9AC',.65);
      eye(r,rim(r,false),slate);
      eye(.8*r,glint(false,.5),edge,.65);
      const hex=Array.from({length:6},(_,k)=>polar(k*tau/6+a,.49*r));
      path(hex,'#03141C','#183547',1.4);
      line(hex[1],hex[2],'#E3FFFFA1',.9);
    });
  }
  function bearing(r,a,brass=false) {
    eye(r+2,deep,'#F5FFFFAF',.9);
    eye(r,glint(brass,.45),rim(r,brass),2.4);
    eye(r*.83,slate,'#081419',2);
    eye(r*.77,glint(!brass,.37),edge,.75);
    eye(r*.58,deep);
    bolt(0,0,r*.53,a);
  }
  function tracer(x,y,r,amber=false) {
    const color=amber?copper:ice;
    disc(x,y,r+2.3,deep,'#FFFEF1',1);
    disc(x,y,r,color);
    disc(x,y,r*.4,'#FFFFFF');
    disc(x,y,2.8*r,rad(x,y,2.8*r,color+'A5',color+'26',color+'00'));
  }
  // Standard 20-degree full-depth involute, shared pitch and small backlash.
  function outline(r,z,a) {
    const pressure=PI/9, base=r*cos(pressure), mod=2*r/z;
    const low=r-1.21*mod, high=r+mod, start=max(low,base);
    const inv=x=>sqrt(max(0,(x/base)**2-1))-acos(min(1,base/x));
    const half=PI/(2*z)+inv(r)-.0014;
    const out=[];
    for(let k=0;k<z;k++){
      const centre=a+k*tau/z;
      for(const sign of [-1,1]){
        if(sign<0) out.push(polar(centre-half+inv(start),low));
        for(let j=0;j<=5;j++){
          const u=sign<0?j:5-j, h=start+(high-start)*u/5;
          out.push(polar(centre+sign*(half-inv(h)),h));
        }
        if(sign>0)out.push(polar(centre+half-inv(start),low));
      }
    }
    return out;
  }

  // The entire back plate is offset equally along the viewing ray. Shade
  // the exposed faces by their normal; highlights follow the cutting edges.
  function relief(points,brass,dx=5,dy=10) {
    const bottom=points.map(([x,y])=>[x+dx,y+dy]);
    path(bottom,brass?'#4E2915':'#19313B','#03101B',2.6);
    const tones=brass?['#362014','#563016','#8B4E1A','#C48132','#F6B750']:
      ['#091B27','#102D3D','#244253','#486877','#7FA3B0'];
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length, p=points[i], q=points[j];
      const x=q[0]-p[0],y=q[1]-p[1];
      if(y*dx-x*dy<=0)continue;
      const v=min(4,max(0,Math.round((1+(y*.78+x*.625)/Math.hypot(x,y))*2)));
      path([p,q,bottom[j],bottom[i]],tones[v],tones[v],.8);
    }
  }

  function wheel(p,r,teeth,a,brass,index,options={}) {
    move(p,()=>{
      const z=teeth, R=teeth?r*(1-2.5/z):r;
      if(teeth){
        const pts=outline(r,z,a);
        relief(pts,brass);
        path(pts,glint(brass),rim(r,brass),2.1);
        c.save();c.scale(.994,.994);
        path(pts,null,brass?'#FFF4BBA0':'#FCFFFFAC',.74);
        c.restore();
      } else {
        disc(5,10,r,lin(-r,0,r,0,'#07171C','#497680','#04131F','#4A7180','#07171C'),deep,2);
        eye(r,glint(brass,.2),rim(r,brass),3);
      }
      eye(R*.98,null,brass?'#502A1666':'#0C3B4F88',.8);
      eye(R*.93,glint(brass,.12),rim(R,brass),2.2);
      eye(R*.885,null,brass?'#5930189F':'#102A37A8',1.6);
      eye(R*.862,glint(brass,-.28),'#FFFFFF9D',.8);
      // Fine concentric tool marks.
      for(let n=0;n<11;n++)eye(R*(.34+n*.044),null,n%2?'#F8FEFF31':'#281D1B1E',.65);
      const holes=r<132?5:6, size=R*.17;
      for(let k=0;k<holes;k++){
        const v=index+(k+.5)*tau/holes;
        const [x,y]=polar(v,R*.598);
        const g=lin(x,y-size,x,y+size,brass?'#211408':'#051420',brass?'#9E581C':'#486272',brass?'#D49340':'#194350');
        disc(x,y,size+1.8,rim(size,brass));
        disc(x,y,size,g,brass?'#492717':'#10232D',1);
        c.save();
        c.beginPath();c.arc(x,y,size,0,tau);c.clip();
        disc(x+3,y+7,size,rad(x+6,y+13,size,'#143541','#04161C','#010B11'));
        c.restore();
      }
      if(r>124)for(let k=0;k<holes;k++){
        const v=index+k*tau/holes;
        if(!k && options.crank)continue;
        bolt(...polar(v,R*.43),R*.04,v);
      }
      if (!options.crank) {
        const color=brass?'#814517':'#284854';
        line(polar(index,R*.27),polar(index,R*.91),color,max(6,.054*R));
        line(polar(index,R*.31),polar(index,R*.91),'#FEFBD9',max(2,.021*R));
        tracer(...polar(index,R*.74),max(6,.054*R),brass);
      }
      bearing(max(25,R*.267),a,!brass);
      eye(R*.84,null,'#FCFFFF4A',.8);
    });
  }

  function rail(x,y,w,h) {
    rect(x+4,y+9,w,h,7,'#020A11');
    rect(x,y,w,h,7,lin(0,y,0,y+h,'#CDF0F0','#476477','#182D3E','#0A1E2B','#3B6572'),edge+'A9',.9);
    rect(x+8,y+h*.2,w-16,h*.55,5,'#06141C','#647C8D',1);
    rect(x+11,y+h*.32,w-22,h*.35,3,lin(0,y+h*.32,0,y+h*.67,'#172E36','#92B7C3','#204455','#071822'));
    for (const i of [15,w-15])bolt(x+i,y+h*.5,h*.19);
  }
  const {input,output}=initial;
  if (drive.kind==='gears') {
    shadow(input,initial.left+9);shadow(output,initial.right+9);
    dial(output,initial.right+25,100);
    dial(input,initial.left+24,60);
  } else if (drive.kind==='belt'){
    for(const p of [input,output]){
      shadow(p,141);dial(p,147,60);
    }
  } else if(drive.kind==='rack'){
    shadow(input,151);dial(input,166,90);
    rail(input[0]-324,input[1]+202,654,43);
    for(let i=0;i<=40;i++){
      const x=input[0]-300+i*15,y=input[1]+270;
      line([x,y],[x,y+(i%5?7:17)],i%5?'#93C3C7A6':edge,1);
    }
    line([input[0]-300,input[1]+268],[input[0]+300,input[1]+268],ice+'AE');
  } else {
    shadow(input,159);dial(input,174,90);
    const y=input[1];
    rail(875,y-73,325,31);rail(875,y+42,325,31);
    // Equally spaced *times* bunch at the dead centres of the stroke.
    for(let i=0;i<=18;i++){
      const x=drivePose(drive,i/36).slide;
      line([x,474],[x,488],'#A2E6E59C',1.7);
      disc(x,465,1.6,edge);
    }
    line([918,466],[1132,466],ice+'A2',1);
  }
  const film=screen.getContext('2d');
  c=film;
  function gears(p) {
    const {input,output,angle,driven,left,right}=p;
    wheel(output,right,drive.b,p.gearB,true,driven-PI/2);
    wheel(input,left,drive.a,p.gearA,false,angle-PI/2);
    move(input,()=>turn(left+25,PI*.55,PI*1.37,ice));
    move(output,()=>turn(right+25,PI*.22,-PI*.36,copper));
    // A pair of non-rotating witness marks at twelve o'clock.
    for(const [centre,r] of [[input,left],[output,right]])move(centre,()=>{
      arrow([0,-r-13],PI/2,15,'#FAFFFF');
    });
  }
  function belt(p) {
    const {input,output,angle,radius:r,distance:d,tilt,point,bearing}=p;
    wheel(input,r-5,0,angle,false,angle+tilt-PI/2);
    wheel(output,r-5,0,angle,true,angle+tilt-PI/2);
    move(input,()=>{
      c.beginPath();c.moveTo(0,-r);c.lineTo(d,-r);c.arc(d,0,r,-PI/2,PI/2);
      c.lineTo(0,r);c.arc(0,0,r,PI/2,PI*1.5);c.closePath();
      cut(null,'#010B11',18);cut(null,'#83B2BD',14);cut(null,'#162B33',12);
      c.setLineDash([1.5,2*PI*r/72-1.5]);c.lineDashOffset=-p.arc;
      cut(null,'#7D9FA7',9);c.setLineDash([]);c.lineDashOffset=0;
      for(const sign of [-1,1]){
        const y=-sign*(r+27);
        line([d*.5-sign*62,y],[d*.5+sign*54,y],ice,2);
        arrow([d*.5+sign*61,y],sign===1?0:PI,14,ice);
      }
      move(point,()=>{
        rect(-15,-11,30,22,4,copper,'#FFF7DC',1.5);
        disc(0,0,37,rad(0,0,37,'#FFF0A2AD','#FAB24E46','#FFB22F00'));
        arrow([8,0],0,13,'#542D11');
      },bearing);
    },tilt);
    move(input,()=>turn(144,PI*.7,PI*1.2,ice));
    move(output,()=>turn(144,-PI*.3,PI*.2,copper));
  }
  function rack(p) {
    const {input,radius,teeth,pitch,shift,velocity}=p;
    wheel(input,radius,teeth,p.gearA,true,p.angle-PI/2);
    const center=input[0]+shift, y=input[1]+radius;
    move([center,y],()=>{
      const w=6*pitch, mod=pitch/PI, top=mod,root=1.23*mod;
      const wide=pitch/4+root*tan(PI/9)-.28,narrow=pitch/4-top*tan(PI/9)-.28;
      const contour=[[-w,root]];
      for(let i=-6;i<6;i++){
        const x=(i+.5)*pitch;
        contour.push([x-wide,root],[x-narrow,-top],[x+narrow,-top],[x+wide,root]);
      }
      contour.push([w,root],[w,60],[-w,60]);
      relief(contour,false,4,8);
      path(contour,lin(0,-10,0,60,'#F4FAF7','#91ABBA','#3D6076','#B0CBD4','#3B5C71'),edge,1.3);
      line([-w+4,20],[w-4,20],'#4F6D7E',1.7);
      rect(-w+17,31,2*w-34,13,5,'#214350','#E7F4F3AA',1.2);
      for(const x of [-w+20,w-20])bolt(x,37,13);
      rect(-12,22,24,40,3,copper,'#FFF1BF',1.2);
      tracer(0,37,6,true);
      path([[-9,119],[0,127],[9,119]],copper);
    });
    move(input,()=>{
      c.globalAlpha=min(1,abs(velocity)/18);
      const k=velocity>0?-1:1;
      turn(radius+29,-PI/2-.92*k,-PI/2+.92*k,copper);
      const w=abs(velocity)*1.05;
      line([shift,308],[shift-w*k,308],ice,3);
      arrow([shift-w*k,308],k>0?PI:0,15,ice);
    });
  }
  function crank(p) {
    const {input,output,pin,radius,rod,slide,angle,bearing,velocity}=p;
    wheel(input,147,0,angle,true,angle,{crank:true});
    move(input,()=>{
      eye(radius,null,'#512514B0',1.5);
      arc(radius,angle-1.2,angle,copper,3.2);
      turn(173,PI*.91,PI*1.64,copper);
      line([0,0],polar(angle,radius),'#572612',22);
      line([0,0],polar(angle,radius),rim(radius,true),18);
      bolt(0,0,19,angle);
    });
    move(output,()=>{
      rect(-37,-40,82,87,7,deep);
      rect(-41,-42,82,84,6,lin(-25,-43,32,49,'#AECACF','#305566','#254A60','#8CAEBE'),edge,1.3);
      for(const y of [-37,29])rect(-38,y,76,8,2,lin(0,y,0,y+8,'#FFD989','#774322'));
      for(const x of [-31,31])for(const y of [-24,24])bolt(x,y,5);
    });
    move(pin,()=>{
      const corners=[[0,-22],[45,-13],[rod-45,-11],[rod,-19],[rod,19],[rod-45,11],[45,13],[0,22]];
      relief(corners,false,2,6);
      path(corners,lin(0,-17,0,16,'#DDF2F4','#7EA2B0','#507682','#C6D4D8'),edge,1.7);
      rect(36,-5,rod-72,10,4.6,lin(0,-5,0,6,'#17303A','#375E70','#9DB8C5'));
      for (const [x,r] of [[0,25],[rod,22]]){
        disc(x,3,r+2,deep);
        disc(x,0,r,rim(r,false),edge,1.2);bolt(x,0,r*.74,angle);
      }
    },bearing);
    tracer(...pin,6,true);
    tracer(...output,5);
    for(let i=1;i<=18;i++){
      const q=drivePose(drive,p.angle/tau-i/180);
      disc(q.slide,466,2.9,'rgba(255, 187, 93, '+(1-i/19)+')');
    }
    tracer(slide,466,6,true);
    if(abs(velocity)>7){
      const d=velocity*.58;
      line([slide-d,517],[slide+d,517],ice,2.6);
      arrow([slide+d,517],velocity>0?0:PI,13,ice);
    }
  }
  return time=>{
    c.setTransform(1,0,0,1,0,0); c.drawImage(bg,0,0);
    setup();
    const pose=drivePose(drive,time);
    ({gears,belt,rack,crank})[drive.kind](pose);
    return screen;
  };
}
