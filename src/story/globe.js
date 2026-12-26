// Shared angular coordinates for daylight sampling, limb occlusion and tracks.
// 3D distance and phase are illustrative, not a prediction of live satellites.
export function orbitProjector(yaw,pitch,inclination,node,radius=1.086) {
  const c=Math.cos(node-yaw),s=Math.sin(node-yaw);
  const cs=Math.cos(inclination),sn=Math.sin(inclination);
  const cp=Math.cos(pitch),sp=Math.sin(pitch);
  return angle=>{
    const a=Math.cos(angle)*radius,b=Math.sin(angle)*radius;
    const x=a*s+b*cs*c,y=b*sn,z=a*c-b*cs*s;
    const depth=sp*y+cp*z;
    return {x,y:cp*y-sp*z,depth,visible:depth>=0 || radius*radius-depth*depth>=1};
  };
}

// Self-contained, embedded under the same script hash as the offline player.
// Ray-sphere intersection gives each pixel a normal in camera space. The
// ground track is transformed with the same camera and clipped at the limb.
export function createGlobe(frame,model,onLoss,maps) {
  const el=tag=>document.createElement(tag);
  const canvas=el('canvas'),paths=el('canvas');
  canvas.className='live'; paths.className='flight';
  canvas.setAttribute('aria-hidden','true');paths.setAttribute('aria-hidden','true');
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});
  if(!gl)return null;
  const ctx=paths.getContext('2d');
  const program=gl.createProgram();
  function attach(kind,src){
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('globe shader');
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,`attribute vec2 pos;
    varying vec2 uv;
    void main(){uv=(pos+1.)*.5;gl_Position=vec4(pos,0.,1.);}`);
  attach(gl.FRAGMENT_SHADER,`precision highp float;
    varying vec2 uv;
    uniform vec2 camera;
    uniform float radius;
    uniform float textured;
    uniform sampler2D daylight;
    uniform sampler2D night;
    const float pi=3.14159265;
    float random(vec2 p){return fract(sin(dot(p,vec2(41.53,72.117)))*8273.554);}
    void main(){
      vec2 screen=uv*vec2(1280.,720.);
      vec2 xy=(screen-vec2(908.,360.))/radius;
      float r=length(xy);
      float halo=exp(-max(0.,r-1.)*14.);
      vec3 light=normalize(vec3(-.77,.50,.06));
      float litEdge=pow(max(0.,.6+.4*dot(vec3(xy/max(.00001,r),0.),light)),4.);
      vec3 ice=vec3(.18,.66,1.);
      vec3 color=mix(vec3(.008,.028,.08),vec3(.015,.102,.18),uv.x);
      vec2 stars=screen*.56;
      float sparkle=step(.994,random(floor(stars)))*pow(max(0.,1.-length(fract(stars)-.5)*1.75),1.6);
      color+=vec3(.77,.86,1.)*sparkle*smoothstep(.28,.6,uv.x);
      color+=vec3(.06,.34,.88)*halo*(.22+litEdge)+vec3(.23,.64,.96)*pow(halo,6.);
      if(r<=1.){
        float cy=cos(camera.x),sy=sin(camera.x),cp=cos(camera.y),sp=sin(camera.y);
        vec3 n=vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
        float d=-n.y*sp+n.z*cp;
        vec3 world=vec3(n.x*cy+d*sy,cp*n.y+sp*n.z,d*cy-n.x*sy);
        vec2 st=vec2(atan(world.x,world.z)/(2.*pi)+.5,.5-asin(clamp(world.y,-1.,1.))/pi);
        float shine=dot(n,light);
        float day=smoothstep(-.11,.20,shine);
        float lum=pow(max(0.,shine),.6);
        vec3 sea=vec3(.035,.17,.33);
        vec3 dayRGB=mix(sea,texture2D(daylight,st).rgb,textured);
        vec3 nightRGB=mix(vec3(.008,.03,.086),texture2D(night,st).rgb,textured);
        vec3 diffuse=dayRGB*(.22+1.08*lum)+vec3(.04,.12,.22)*lum;
        color=mix(nightRGB*1.32+vec3(.003,.01,.027),diffuse,day);
        float rim=pow(max(0.,1.-n.z),2.9);
        color+=ice*rim*(.57+litEdge)+vec3(.7,.9,1.)*pow(rim,3.)*litEdge;
        vec2 lines=abs(fract(st*vec2(24.,12.)+.5)-.5);
        color+=ice*(1.-smoothstep(.003,.015,min(lines.x,lines.y)))*(.18-.13*textured);
      }
      gl_FragColor=vec4(color,1.);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('globe program');
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(program,'pos');
  gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  const camera=gl.getUniformLocation(program,'camera'),tex=gl.getUniformLocation(program,'textured');
  const radius=model.altitude?267:250;
  gl.uniform1f(gl.getUniformLocation(program,'radius'),radius);
  const tau=2*Math.PI,initial=[1.98,.48];
  let [yaw,pitch]=initial,last=-1,t=0,ready=0,dead=false;
  const textures=['daylight','night'].map((name,i)=>{
    const texture=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    for(const mode of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,mode,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
    gl.uniform1i(gl.getUniformLocation(program,name),i);
    if(maps?.[i]){
      const img=new Image();
      img.onload=()=>{
        if(dead)return;
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
        ready++;render(t,true);
      };
      img.src=maps[i];
    }
    return texture;
  });
  const pathsCount=model.altitude?1:7;
  function drawSatellite(p,angle,large) {
    ctx.save();ctx.translate(908+radius*p.x,360-radius*p.y);
    ctx.fillStyle=large?'#ffd28d':'#b9eeff';
    ctx.shadowColor=large?'#ff9f31':'#29bdf9';ctx.shadowBlur=large?13:4;
    ctx.beginPath();ctx.arc(0,0,large?5:1.9,0,tau);ctx.fill();
    if(large){
      ctx.rotate(angle);
      ctx.fillStyle='#fff5db';ctx.fillRect(-4,-4,8,8);ctx.shadowBlur=0;
      for(const direction of [-1,1]){
        ctx.save();ctx.scale(direction,1);
        ctx.fillStyle='#172f51';ctx.fillRect(5,-4,15,8);
        ctx.strokeStyle='#b2dbff';ctx.lineWidth=.95;ctx.strokeRect(5,-4,15,8);
        ctx.strokeStyle='#6699cd';
        for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(5+i*3.75,-4);ctx.lineTo(5+i*3.75,4);ctx.stroke();}
        ctx.restore();
      }
    }
    ctx.restore();
  }
  function render(time=t,force=false) {
    if(dead || !Number.isFinite(time))return;
    t=time;
    const slot=Math.floor(time*30);
    if(!force && slot===last)return;
    last=slot;
    const w=Math.ceil(Math.min(1920,Math.max(640,frame.clientWidth*(window.devicePixelRatio||1)))/16)*16;
    const redraw=force||w!==canvas.width;
    if(w!==canvas.width){
      canvas.width=paths.width=w;canvas.height=paths.height=w*9/16;
      gl.viewport(0,0,w,canvas.height);
      ctx.setTransform(w/1280,0,0,w/1280,0,0);
    }
    // The globe only moves on camera input. Redraw the transparent orbital
    // layer at movie cadence instead of re-running the shader on every tick.
    if(redraw || !canvas.dataset.drawn) {
      gl.uniform2f(camera,yaw,pitch);gl.uniform1f(tex,ready===2?1:0);
      gl.drawArrays(gl.TRIANGLES,0,3);canvas.dataset.drawn='1';
    }
    ctx.clearRect(0,0,1280,720);
    const sats=[];
    for(let k=0;k<pathsCount;k++) {
      const orbit=orbitProjector(yaw,pitch,.925,1.35+k*tau/pathsCount);
      ctx.strokeStyle=k===0?'rgba(255,193,93,.83)':'rgba(139,216,255,.34)';
      ctx.lineWidth=k===0?1.7:1.05;ctx.beginPath();
      let draw=false;
      for(let i=0;i<=360;i++) {
        const p=orbit(i*tau/360);
        if(p.visible)ctx[draw?'lineTo':'moveTo'](908+radius*p.x,360-radius*p.y);
        draw=p.visible;
      }
      ctx.stroke();
      const count=model.altitude?3:9;
      // Equally spaced nodes move one pitch per movie loop so positions
      // agree on both sides of the chapter boundary.
      for(let j=0;j<count;j++) {
        const angle=tau*((j+model.phase+t/model.duration)/count+k*.038);
        const p=orbit(angle),next=orbit(angle+.02);
        if(!p.visible)continue;
        const large=k===0 && p.depth>.2;
        if(large && model.altitude) {
          ctx.save();ctx.setLineDash([3,3]);ctx.strokeStyle='#f8dba3';ctx.lineWidth=1.4;
          ctx.beginPath();ctx.moveTo(908+radius*p.x,360-radius*p.y);
          ctx.lineTo(908+radius*p.x/1.086,360-radius*p.y/1.086);ctx.stroke();ctx.restore();
        }
        sats.push({p,angle:Math.atan2(p.y-next.y,next.x-p.x),large});
      }
    }
    for(const s of sats.sort((a,b)=>a.p.depth-b.p.depth))drawSatellite(s.p,s.angle,s.large);
  }
  function rotate(dx,dy){yaw-=dx*2.4;pitch=Math.max(-1.38,Math.min(1.38,pitch+dy*2));render(t,true);}
  function reset(){[yaw,pitch]=initial;render(t,true);}
  function dispose(){
    if(dead)return;
    dead=true;
    canvas.remove();paths.remove();gl.deleteProgram(program);gl.deleteBuffer(buffer);
    for(const item of textures)gl.deleteTexture(item);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  canvas.addEventListener('webglcontextlost',()=>{if(!dead)onLoss();});
  frame.insertBefore(paths,frame.firstChild.nextSibling);
  frame.insertBefore(canvas,paths);
  return {render,rotate,reset,dispose};
}
