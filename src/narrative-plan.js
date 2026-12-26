import {planAnimations} from './animation.js';
const normalize=s=>s.replace(/\s+/g,'');
export async function narrativePlan(buffer,{loop=false,keys}={}){
 const plan=await planAnimations(buffer);plan.version=2;plan.origin='codex-starlink-narrative-v2';plan.compatibility='GenOffice structural/render/readback checks; observed slideshow playback pending';
 for(const [index,page]of plan.slides.entries()){
  const key=keys[index],objects=page.objects;
  const dynamic=objects.filter(o=>o.eligible&&o.text&&o.bounds.y<640*9525&&o.bounds.h>=250000&&o.bounds.w>600000&&!/^[A-Z0-9 /×]+$/.test(o.text));
  const heading=dynamic.filter(o=>o.bounds.y<250*9525).sort((a,b)=>b.bounds.h-a.bounds.h)[0]||dynamic[0];
  const body=dynamic.filter(o=>o!==heading).sort((a,b)=>a.bounds.y-b.bounds.y||a.bounds.x-b.bounds.x);
  const groups=[];for(const o of body){const group=groups.find(g=>Math.abs(g[0].bounds.y-o.bounds.y)<58*9525);if(group)group.push(o);else groups.push([o]);}
  page.steps=[];page.background=[];page.transition='none';page.policy='steps';
  const add=(label,targets,effect,trigger='click',opts={})=>{if(targets.length)page.steps.push({id:`s${index+1}-step-${page.steps.length+1}`,label,targets:targets.map(o=>o.id),effect,trigger,duration:650,...opts});};
  if(heading)add('命题', [heading],'appear','auto');
  groups.forEach((g,n)=>{add(g.map(o=>o.text).join(' / ').slice(0,170),g,n%2?'wipe':'flyIn','click',{direction:n%2?'left':'bottom'});});
  const pictures=objects.filter(o=>o.type==='pic'&&o.eligible);
  if(key==='architecture'){
   page.steps=[];if(heading)add('连接的三层', [heading],'appear','auto');
   const intro=objects.filter(o=>o.eligible&&o.text?.includes('终端连向卫星'));add('先建立连接关系',intro,'wipe','click',{direction:'left'});
   for(const [n,label]of ['终端','卫星','网关'].entries()){
    const left=objects.filter(o=>o.eligible&&o.text&&o.bounds.x<500*9525&&o.bounds.y>=(340+n*104)*9525&&o.bounds.y<(447+n*104)*9525);
    const node=objects.filter(o=>o.type==='sp'&&o.bounds.x>=(648+n*190)*9525&&o.bounds.x<(780+n*190)*9525&&o.bounds.y>=449*9525&&o.bounds.y<535*9525);
    add(label+'层：说明与节点同时揭示',[...left,...node],'flyIn','click',{direction:'bottom'});
    add(label+'节点强调',node.filter(o=>!o.text),'pulse','withPrev',{scale:1.04,autoReverse:true,duration:650,delay:650});
   }
  }
  if(['gateway','laser','experience'].includes(key)){
   page.steps=[];if(heading)add('链路命题',[heading],'appear','auto');
   add('链路说明',body.filter(o=>o.bounds.y<300*9525),'wipe','click',{direction:'left'});
   const nodes=objects.filter(o=>o.type==='sp'&&!o.text&&Math.abs(o.bounds.w-120*9525)<1000&&Math.abs(o.bounds.h-80*9525)<1000).sort((a,b)=>a.bounds.x-b.bounds.x);
   nodes.forEach((node,n)=>{const labels=body.filter(o=>o.bounds.y>=360*9525&&o.bounds.y<525*9525&&Math.abs(o.bounds.x-node.bounds.x)<30*9525);add('逐节点解释 '+(n+1),[node,...labels],'flyIn','click',{direction:'bottom'});add('当前节点强调',[node],'pulse','withPrev',{scale:1.035,duration:500,delay:650});});
   add('阅读边界',body.filter(o=>o.bounds.y>=575*9525),'wipe','click',{direction:'left'});
  }
  if(key==='launch'){
   page.steps=[];if(heading)add('部署叙事',[heading],'appear','auto');
   for(const [n,label]of ['发射','分离部署','状态准备','进入服务'].entries()){
    const items=objects.filter(o=>o.type==='sp'&&o.bounds.x>=(548+n*152)*9525&&o.bounds.x<(660+n*152)*9525&&o.bounds.y>=260*9525&&o.bounds.y<410*9525);
    add(label,items,'wipe','click',{direction:'left'});
   }
   add('投入服务前仍有准备工作',body.filter(o=>o.bounds.x>500*9525&&o.bounds.y>=450*9525),'flyIn','click',{direction:'bottom'});
  }
  if(key==='scenes'){
   // Reuse the carefully reviewed triptych grouping, not the generic geometry heuristic.
   const lookup=value=>{const found=objects.filter(o=>o.eligible&&normalize(o.text)===normalize(value));if(found.length!==1)throw Error(`missing narrative target ${value}`);return found[0];};
   page.steps=[];add('从空间到现场',[lookup('从轨道到现场'),lookup('一条连接要跨过空间距离，也要落进具体的安装环境。')],'appear','auto');
   const pics=pictures.sort((a,b)=>a.bounds.x-b.bounds.x), captions=[['01 空间环境','卫星提供路径'],['02 移动场景','服务适配场景'],['03 现场条件','环境决定体验']];
   pics.forEach((pic,n)=>{add('场景揭示',[pic,...captions[n].map(lookup)],'flyIn','click',{direction:'bottom',duration:700});add('场景强调',[pic],'grow','withPrev',{duration:1000,delay:150,scale:1.015,autoReverse:true});});
  }
  const marker=objects.find(o=>o.type==='sp'&&!o.text&&Math.abs(o.bounds?.w-18*9525)<10000&&Math.abs(o.bounds?.h-18*9525)<10000)||objects.find(o=>o.type==='sp'&&!o.text&&Math.abs(o.bounds?.w-16*9525)<10000);
  const background=(label,target,effect,opts)=>page.background.push({id:`s${index+1}-bg-${page.background.length+1}`,label,targets:[target.id],effect,trigger:'auto',duration:8000,repeat:loop?'indefinite':1,...opts});
  if(marker){
   const orbit=['leo','constellation'].includes(key);
   let motionPath=key==='architecture'?'M 0 0 L 0.14 0 L 0.29 0 L 0 0 E':'M 0 0 L 0.37 0 L 0 0 E';
   if(orbit){
    const ring=objects.find(o=>!o.text&&o.bounds?.w>400*9525&&o.bounds?.w<600*9525&&o.bounds?.h>150*9525&&o.bounds?.h<200*9525);
    if(!ring)throw Error('orbit ring missing');
    const x=ring.bounds.w/2/plan.size.width,y=ring.bounds.h/2/plan.size.height,k=.55228475;
    const f=n=>Number(n.toFixed(7));
    motionPath=`M 0 0 C ${f(k*x)} 0 ${f(x)} ${f((1-k)*y)} ${f(x)} ${f(y)} C ${f(x)} ${f((1+k)*y)} ${f(k*x)} ${f(2*y)} 0 ${f(2*y)} C ${f(-k*x)} ${f(2*y)} ${f(-x)} ${f((1+k)*y)} ${f(-x)} ${f(y)} C ${f(-x)} ${f((1-k)*y)} ${f(-k*x)} 0 0 0 E`;
   }
   background(orbit?'卫星沿闭合轨道运行':'信号沿链路传递',marker,'motionPath',{duration:orbit?10000:3600,motionPath});
   background('节点轻微脉冲',marker,'pulse',{duration:1400,scale:1.15});
  }
  if(['cover','leo','mobile'].includes(key)&&pictures[0])background('图片轻微推近并回返',pictures[0],'grow',{duration:loop?10000:2200,scale:1.025,autoReverse:true});
  if(key==='satellite'){
   const body=objects.find(o=>o.type==='sp'&&!o.text&&o.bounds?.w===180*9525);
   if(body)background('平台轻微姿态调整',body,'spin',{duration:8000,rotation:3,autoReverse:true});
  }
  if(['limits','closing'].includes(key)&&page.steps.length>1){const last=page.steps.at(-1);add('重点收束',last.targets.map(id=>objects.find(o=>o.id===id)),'pulse','afterPrev',{scale:1.025,autoReverse:true,duration:650});}
 }
 return plan;
}
