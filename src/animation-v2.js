import { z } from 'zod';
import { NS } from './package.js';

const effects = ['fade', 'rise', 'wipe', 'emphasis', 'appear', 'motionPath', 'grow', 'spin', 'pulse', 'flyIn', 'flyOut', 'fadeOut', 'disappear'];
export const isEntrance = effect => ['fade', 'rise', 'wipe', 'appear', 'flyIn'].includes(effect);
const validPath = value => {
  if (!/^M\s+0(?:\.0+)?\s+0(?:\.0+)?\s+[\s\d.,+eE\-MLCZ]+$/.test(value)) return false;
  // A small bounded grammar prevents XML injection and malformed path operands.
  const tokens = value.match(/[MLCZE]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/g) || [];
  let i = 0;
  while (i < tokens.length) {
    const command = tokens[i++], count = { M: 2, L: 2, C: 6, Z: 0, E: 0 }[command];
    if (count === undefined || (command === 'E' && i !== tokens.length)) return false;
    for (let n = 0; n < count; n++) { const v = Number(tokens[i++]); if (!Number.isFinite(v) || Math.abs(v) > 2) return false; }
  }
  return i === tokens.length;
};
const step = z.object({
  id: z.string().min(1).max(80), label: z.string().max(180),
  targets: z.array(z.string().regex(/^\d+$/)).min(1).max(500),
  trigger: z.enum(['auto', 'click', 'withPrev', 'afterPrev']),
  effect: z.enum(effects), duration: z.number().int().min(200).max(30000),
  delay: z.number().int().min(0).max(30000).default(0),
  direction: z.enum(['left', 'right', 'top', 'bottom']).default('bottom'),
  motionPath: z.string().max(4000).refine(validPath, '运动路径无效').optional(),
  scale: z.number().min(0.5).max(1.2).default(1.04), rotation: z.number().min(-360).max(360).default(15),
  autoReverse: z.boolean().default(false),
  repeat: z.union([z.number().int().min(1).max(10), z.literal('indefinite')]).default(1),
}).superRefine((s, ctx) => {
  if (s.effect === 'motionPath' && !s.motionPath) ctx.addIssue({code:'custom',message:'motionPath 效果需要路径'});
});
export function v2PlanSchema(pageSchema) {
  return z.object({version:z.literal(2),fingerprint:z.string().length(64),slides:z.array(pageSchema.extend({
    steps:z.array(step).max(500), background:z.array(step).max(20).default([]),
    parallelGroup:z.boolean().optional(),
  }).superRefine((page,ctx)=>{
    for(const s of page.steps) if(s.repeat==='indefinite') ctx.addIssue({code:'custom',message:'讲解轨不能无限循环'});
    for(const s of page.background) {
      if(s.trigger!=='auto' || isEntrance(s.effect) || ['flyOut','fadeOut','disappear'].includes(s.effect)) ctx.addIssue({code:'custom',message:'背景轨仅允许自动启动的路径或强调效果'});
    }
    for(const track of [page.steps,page.background]) if(track.length && ['withPrev','afterPrev'].includes(track[0].trigger)) ctx.addIssue({code:'custom',message:'第一项没有前序动画'});
  })).min(1).max(200)});
}

// Both tracks share the slide time root, but infinite background nodes are NEVER
// children of mainSeq: seeking the next click cannot wait for an infinite effect.
export function compileV2Timeline(page, slide, size) {
  let serial=0;const next=()=>++serial;
  const rootId=next(), sequenceId=next(), known=new Map(slide.objects.map(o=>[o.id,o]));
  const condition=delay=>`<p:stCondLst><p:cond delay="${delay}"/></p:stCondLst>`;
  const visibility=(target,value,delay=0)=>`<p:set><p:cBhvr><p:cTn id="${next()}" dur="1" fill="hold">${condition(delay)}</p:cTn><p:tgtEl><p:spTgt spid="${target}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${value}"/></p:to></p:set>`;
  const effect=(s,target,offset,nodeType)=>{
    const duration=['appear','disappear'].includes(s.effect)?1:s.duration;
    const common=()=>`<p:cBhvr additive="base"><p:cTn id="${next()}" dur="${duration}" fill="hold"/><p:tgtEl><p:spTgt spid="${target}"/></p:tgtEl>`;
    const bhvr=(attrs='')=>`${common()}${attrs}</p:cBhvr>`;
    const motion=path=>`<p:animMotion origin="layout" path="${path}" pathEditMode="relative">${bhvr('<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst>')}</p:animMotion>`;
    let action='',cls='emph',preset=6;
    const isExit=['flyOut','fadeOut','disappear'].includes(s.effect);
    if(isEntrance(s.effect)){cls='entr';preset=s.effect==='wipe'?22:s.effect==='appear'?1:s.effect==='flyIn'?2:10;action=visibility(target,'visible');}
    if(isExit){cls='exit';preset=2;}
    switch(s.effect){
      case 'appear': case 'disappear':break;
      case 'fade': case 'rise': case 'fadeOut': case 'wipe':
        action+=`<p:animEffect transition="${isExit?'out':'in'}" filter="${s.effect==='wipe'?`wipe(${{left:'right',right:'left',top:'down',bottom:'up'}[s.direction]})`:'fade'}">${bhvr()}</p:animEffect>`;
        if(s.effect==='rise')action+=motion('M 0 0.018 L 0 0 E');break;
      case 'flyIn': case 'flyOut':{
        const b=known.get(target).bounds,dir=s.direction;
        const distance=dir==='left'?-(b.x+b.w)/size.width:dir==='right'?(size.width-b.x)/size.width:dir==='top'?-(b.y+b.h)/size.height:(size.height-b.y)/size.height;
        const point=['left','right'].includes(dir)?`${distance.toFixed(6)} 0`:`0 ${distance.toFixed(6)}`;
        action+=motion(isExit?`M 0 0 L ${point} E`:`M ${point} L 0 0 E`);break;
      }
      case 'motionPath':cls='path';preset=0;action+=motion(s.motionPath);break;
      case 'spin':preset=8;action+=`<p:animRot by="${Math.round(s.rotation*60000)}">${bhvr()}</p:animRot>`;break;
      case 'grow': case 'pulse':{
        const value=Math.round(s.scale*100000);preset=s.effect==='pulse'?26:6;
        action+=`<p:animScale zoomContents="1">${bhvr()}<p:by x="${value}" y="${value}"/></p:animScale>`;break;
      }
      case 'emphasis':
        action+=`<p:anim calcmode="lin" valueType="num">${bhvr('<p:attrNameLst><p:attrName>style.opacity</p:attrName></p:attrNameLst>')}<p:tavLst>${[[0,1],[50000,.65],[100000,1]].map(([tm,val])=>`<p:tav tm="${tm}"><p:val><p:fltVal val="${val}"/></p:val></p:tav>`).join('')}</p:tavLst></p:anim>`;break;
    }
    if(isExit)action+=visibility(target,'hidden',duration);
    const repeat=s.repeat==='indefinite'?'indefinite':String(s.repeat*1000);
    return `<p:par><p:cTn id="${next()}" presetID="${preset}" presetClass="${cls}" presetSubtype="0" nodeType="${nodeType}" dur="${duration}" fill="${s.repeat==='indefinite'?'remove':'hold'}" repeatCount="${repeat}" autoRev="${s.autoReverse||s.effect==='pulse'?'1':'0'}">${condition(offset)}<p:childTnLst>${action}</p:childTnLst></p:cTn></p:par>`;
  };
  const groups=[];
  for(const s of page.steps){if(!groups.length||s.trigger==='click')groups.push({click:s.trigger==='click',steps:[]});groups.at(-1).steps.push(s);}
  const entries=groups.map(group=>{
    let end=0,start=0;
    const content=group.steps.map((s,index)=>{
      start=(s.trigger==='withPrev'?start:end)+s.delay;
      end=start+s.duration*s.repeat*(s.autoReverse||s.effect==='pulse'?2:1);
      return s.targets.map((target,t)=>effect(s,target,start,index===0&&t===0?(group.click?'clickEffect':'afterEffect'):s.trigger==='withPrev'||t>0?'withEffect':'afterEffect')).join('');
    }).join('');
    // A click group may contain a parallel delay group, then effects.
    // Use the same three levels as the older PowerPoint timeline when
    // requested. Keep the existing v2 plan format and defaults untouched.
    const body=page.parallelGroup
      ? `<p:par><p:cTn id="${next()}" fill="hold">${condition(0)}<p:childTnLst>${content}</p:childTnLst></p:cTn></p:par>`
      :content;
    return `<p:par><p:cTn id="${next()}" fill="hold">${condition(group.click?'indefinite':'0')}<p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  }).join('');
  const background=page.background.map(s=>s.targets.map(t=>effect(s,t,s.delay,'withEffect')).join('')).join('');
  const builds=[...new Set(page.steps.filter(s=>isEntrance(s.effect)).flatMap(s=>s.targets))].filter(t=>known.get(t).type==='sp'&&known.get(t).text).map(t=>`<p:bldP spid="${t}" grpId="0" build="allAtOnce"/>`).join('');
  return `<p:timing xmlns:p="${NS.p}"><p:tnLst><p:par><p:cTn id="${rootId}" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${background}<p:seq concurrent="1" nextAc="seek"><p:cTn id="${sequenceId}" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${entries}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst>${builds?`<p:bldLst>${builds}</p:bldLst>`:''}</p:timing>`;
}
