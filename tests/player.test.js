import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Script} from 'node:vm';
import {playerTemplate,inlineData,readableSlide,topicCues} from '../src/story/player.js';
import {orbitProjector} from '../src/story/globe.js';
import {transitionFor} from '../src/story/preview.js';
import {smooth} from '../src/story/canvas.js';

test('each standalone variant embeds an exact script digest, a license and no external resources',async()=>{
  for(const sorter of [false,true])for(const globe of [false,true]){
    const [head,tail]=await playerTemplate(sorter,globe),html=head+inlineData([{label:'</script><script>1</script>'}])+tail;
    const script=html.match(/<script id="controls">([\s\S]+?)<\/script>/)[1].replaceAll('\r\n','\n');
    new Script(script);
    const hash=createHash('sha256').update(script).digest('base64');
    assert(html.includes("script-src 'sha256-"+hash+"'"));
    assert(!html.includes('<script>1</script>') && html.includes('MITNC-1.0'));
    assert(!/<(?:video|script|link|img)[^>]+(?:src|href)=["']https?:/i.test(html));
    assert.equal(script.includes('function sorterFaces('),sorter);
    assert.equal(script.includes('function orbitProjector('),globe);
  }
});

test('orbital geometry conserves radius at every inclination and hides the far side',()=>{
  const q=orbitProjector(0,0,0,0);
  assert(q(0).visible);
  assert(!q(Math.PI).visible);
  assert(q(Math.PI/2).visible);
  for(const pitch of [-1.37,0,.5,1.38]) for(let i=0;i<100;i++){
    const {x,y,depth,visible}=orbitProjector(.94,pitch,.925,1.1)(i/100*Math.PI*2);
    assert(Math.abs(Math.hypot(x,y,depth)-1.086)<1e-8);
    if(!visible)assert(depth<0&&x*x+y*y<1);
  }
});

test('seek positions stay on the intended data row even after a change of opening phase',()=>{
  for(const phase of [0,.12,.37,.7105,.9])for(const n of [3,4,5,6]){
    for(const scene of ['word-trend','word-share','word-funnel','word-bars']){
      const {times,rect}=topicCues({scene,phase,duration:8},{rows:new Array(n+1)},{x:2,y:2,w:5,h:6},{width:10,height:10});
      assert.deepEqual(rect,[.2,.2,.5,.6]);
      times.forEach((time,index)=>{
        const f=(phase+time/8000)%1;
        const selected=scene==='word-trend'?Math.round(smooth((f-.04)/.86)*(n-1)):Math.floor(f*n);
        assert.equal(selected,index);
      });
    }
    const {times}=topicCues({scene:'word-circuit',phase,duration:8});
    assert.deepEqual(times.map(t=>{const f=(phase+t/8000)%1;return f>=.29&&f<=.78;}),[false,true]);
  }
  assert.equal(transitionFor('word-conveyor','word-route'),'smoothleft');
  assert.equal(transitionFor('word-funnel','word-share'),'fade');
});

test('reading mode includes on-screen text, removes CJK line-break spaces and excludes hidden objects',()=>{
  const item={type:'sp',text:'去哪个装 车口',bounds:{x:20,y:40,w:30,h:40}};
  const p={objects:[item,{...item,reason:'隐藏对象',text:'speaker notes'},{...item,hidden:true,text:'hidden'},
    {...item,bounds:{x:99,y:0,w:20,h:15},text:'outside'},{...item,type:'pic',text:'private.jpg'},
    {...item,id:'6',type:'graphicFrame',text:'a b c d'}]};
  assert.equal(readableSlide(p,'Title',{width:100,height:100},{id:'6'}),'去哪个装车口');
});
