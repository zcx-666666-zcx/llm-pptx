// Installed only for decks with verified mechanism pages. Drawing the
// exact pose while dragging avoids decoder key-frame lags on older phones.
export function createHandwheel(frame,model,seekTo) {
  const {drive,phase,duration}=model;
  const tau=Math.PI*2, wrap=t=>t-Math.floor(t);
  const clamp=x=>Math.min(1,Math.max(-1,x));
  const canvases=[];
  const paint=createDrive(drive,()=>{
    const c=document.createElement('canvas');
    const width=Math.max(800,Math.min(1920,frame.clientWidth*(window.devicePixelRatio||1)));
    c.width=Math.round(width/16)*16;c.height=c.width*9/16;
    canvases.push(c);return c;
  });
  const [canvas]=canvases;
  canvas.className='live handwheel';
  canvas.setAttribute('aria-hidden','true');
  frame.querySelector('video').after(canvas);
  let instant=phase, state, gesture;
  const update=t=>seekTo(wrap(t-phase)*duration*1000,true);
  function render(seconds){
    instant=wrap(phase+seconds/duration);
    state=drivePose(drive,instant);
    paint(instant);
  }
  const position=(x,y)=>{
    const box=frame.getBoundingClientRect();
    return [(x-box.left)*1280/box.width,(y-box.top)*720/box.height];
  };
  function start(x,y) {
    const [a,b]=position(x,y);
    const {input,output,turns}=state;
    const radius=p=>Math.hypot(a-p[0],b-p[1]);
    const secondary=output && radius(output)<radius(input) && drive.kind!=='crank';
    const pivot=secondary?output:input;
    const linear=(drive.kind==='rack' && b>=input[1]+state.radius-15) || (drive.kind==='crank' && a>895);
    gesture={pivot,linear,x:a,initial:instant,previous:Math.atan2(b-pivot[1],a-pivot[0]),
      rotations:secondary&&drive.kind==='gears'?-turns*drive.a/drive.b:turns,
      startX:state.shift??state.slide,angle:state.angle};
  }
  function move(x,y) {
    if(!gesture)return;
    const [a,b]=position(x,y);
    const {pivot,initial,linear}=gesture;
    const inverse=cos=>{
      const half=Math.acos(clamp(cos))/tau;
      update(initial>.5 ? 1-half : half);
    };
    if(linear){
      const pos=gesture.startX+a-gesture.x;
      if(drive.kind==='rack')return inverse(pos/92);
      // Invert the triangle for an on-axis slider; retain the current
      // branch so a stationary finger can never make the crank jump.
      const d=Math.max(1,pos-state.input[0]),{rod,radius}=state;
      return inverse((d*d+radius*radius-rod*rod)/(2*d*radius));
    }
    const dx=a-pivot[0],dy=b-pivot[1];
    if(Math.hypot(dx,dy)<12)return;
    const angle=Math.atan2(dy,dx), delta=angle-gesture.previous;
    gesture.previous=angle;
    const change=Math.atan2(Math.sin(delta),Math.cos(delta));
    if(drive.kind==='rack'){
      const range=92/state.radius;
      gesture.angle=clamp((gesture.angle+change)/range)*range;
      return inverse(-gesture.angle/range);
    }
    update(instant+change/(tau*gesture.rotations));
  }
  return {render,start,move,dispose(){gesture=null;canvas.remove();for(const c of canvases)c.width=c.height=1;},
    rotate(dx,dy){update(instant+(dx+dy)/tau/(state.turns||1))},reset(){update(0)}};
}
