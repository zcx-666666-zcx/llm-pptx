// Self-contained. The offline player embeds this function with the sorter
// geometry in the hash-approved script. It never evaluates slide content.
export function createViewport(frame,model,onLoss) {
  const canvas=document.createElement('canvas');
  canvas.className='live';
  canvas.setAttribute('aria-hidden','true');
  const gl=canvas.getContext('webgl',{alpha:true,depth:true,antialias:true,powerPreference:'low-power'});
  if(!gl) return null;
  const program=gl.createProgram();
  const shader=(kind,src)=>{
    const object=gl.createShader(kind);
    gl.shaderSource(object,src);gl.compileShader(object);
    if(!gl.getShaderParameter(object,gl.COMPILE_STATUS)) throw Error('shader');
    gl.attachShader(program,object);gl.deleteShader(object);
  };
  shader(gl.VERTEX_SHADER,`
    attribute vec3 vertex;
    attribute vec3 albedo;
    varying lowp vec3 color;
    uniform vec2 camera;
    uniform float zoom;
    void main() {
      float cy=cos(camera.x), sy=sin(camera.x), cp=cos(camera.y), sp=sin(camera.y);
      float h=vertex.x*cy-vertex.z*sy;
      float v=vertex.x*sy+vertex.z*cy;
      float depth=cp*v+sp*vertex.y;
      float w=1.0-depth/3100.0;
      vec2 xy=vec2(278.0,-43.0)*w+1.035*zoom*vec2(h,cp*vertex.y-sp*v);
      gl_Position=vec4(xy/vec2(640.0,360.0),-depth/850.0,w);
      color=albedo;
    }`);
  shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying lowp vec3 color;
    void main(){gl_FragColor=vec4(color,1.0);}`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('program');
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const [name,offset] of [['vertex',0],['albedo',12]]) {
    const index=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,3,gl.FLOAT,false,24,offset);
  }
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  const camera=gl.getUniformLocation(program,'camera'), zoom=gl.getUniformLocation(program,'zoom');
  const [yaw0,pitch0]=model.close?[0.47,0.33]:[0.65,0.49];
  let yaw=yaw0,pitch=pitch0,pos=0,last=-1,dead=false;
  const colors=new Map(), vertices=new Float32Array(36*1100);
  function render(time=pos,force=false) {
    if(dead||!Number.isFinite(time)) return;
    pos=time;
    const slot=Math.floor(pos*50);
    if(slot===last&&!force)return;
    last=slot;
    const width=Math.ceil(Math.min(1920,Math.max(640,frame.clientWidth*(window.devicePixelRatio||1)))/16)*16;
    if(width!==canvas.width) {
      canvas.width=width;canvas.height=width*9/16;
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    const faces=sorterFaces(model.phase+pos/model.duration);
    if(faces.length*36>vertices.length) throw Error('geometry');
    let k=0;
    for(const [hex,...points] of faces) {
      if(!colors.has(hex)) colors.set(hex,[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
      const color=colors.get(hex);
      for(const i of [0,1,2,2,3,0]) {
        vertices.set(points[i],k);vertices.set(color,k+3);k+=6;
      }
    }
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(camera,yaw,pitch);gl.uniform1f(zoom,model.close?1.035:1);
    gl.bufferData(gl.ARRAY_BUFFER,vertices.subarray(0,k),gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES,0,k/6);
  }
  function rotate(dx,dy) {
    yaw=Math.max(0.15,Math.min(1.34,yaw+dx));
    pitch=Math.max(0.13,Math.min(1.06,pitch+dy));
    render(pos,true);
  }
  function reset(){yaw=yaw0;pitch=pitch0;render(pos,true);}
  function dispose() {
    if(dead)return;
    dead=true;
    canvas.remove();
    gl.deleteBuffer(buffer);gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  canvas.addEventListener('webglcontextlost',()=>{if(!dead)onLoss();});
  frame.insertBefore(canvas,frame.firstChild.nextSibling);
  return {render,rotate,reset,dispose};
}
