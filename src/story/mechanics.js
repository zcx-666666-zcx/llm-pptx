// Physical relationships are inferred from the cited paragraph AND from
// the words that actually made it onto the slide. Metadata alone has no vote.
export const driveNames = ['gears','belt','rack','crank'];
export function driveFor(page) {
  const drive=mechanism([page.title,page.body].join('\n'));
  if (drive?.kind==='belt' && page.title.length<=9 && page.body.length<=48) drive.wide=true;
  return drive;
}
const clean = text => text.normalize('NFKC').replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu,'');
const gcd = (a,b) => b ? gcd(b,a%b) : a;

export function mechanism(text) {
  const s=clean(text);
  if (/(?:假如|比喻|好比|犹如|并非|并不|不会|没有|不采用|不使用|不得|不能|未使用|不涉及|不是|无法|并未|并无|非机械|不啮合|\b(?:without|never|not|no)\b)/iu.test(s)) return;
  if (/齿轮|gears?\b/iu.test(s) && /外啮合|外齿轮|external(?:ly meshing)? (?:spur )?gears?/iu.test(s) &&
      /反向|相反|逆时针|opposite|counterclockwise/iu.test(s) && !/齿条|内啮合|行星|斜齿|锥齿|蜗杆|同向|planetary|helical|bevel/iu.test(s)) {
    if(/逆时针[^。！？，；\n]*顺时针|(?:大齿轮|大轮|右轮)[^。！？，；\n]*顺时针|(?:小齿轮|小轮|左轮)[^。！？，；\n]*逆时针|(?:small(?:er)?|left)\s+(?:spur )?gear[^.,\n]*counterclockwise|(?:large(?:r)?|right)\s+(?:spur )?gear[^.,\n]*\bclockwise\b/iu.test(s))return;
    const teeth=[...s.matchAll(/(?<![-.\d])(\d+)\s*(?:个?\s*(?:轮齿|齿(?!轮))|[- ]?tooth|teeth)/giu)].map(m=>Number(m[1]));
    if (!teeth.length && !/\d|[零一二两三四五六七八九十百]+齿|[:比倍圈]|转速相同|等速|一样大|相同大小|相同齿数|同齿数|equal|same size|half/iu.test(s))
      return {kind:'gears',a:20,b:40,illustrative:true};
    if(teeth.length!==2 || /[零一二两三四五六七八九十百]+齿|(?:齿数|[≈<>约])\s*(?:为|等于|是|:)?\s*\d/u.test(s)) return;
    const [a,b]=teeth;
    if(/[\d.]\s*[:∶/]\s*\d|[零一二两三四五六七八九十百\d.]\s*倍|[两二三四五六七八九十\d.]\s*圈|四分之|三分之/u.test(s))return;
    if(a!==b && /等速|一样快|转速相同|一样大|相同齿数|同齿数|same (?:size|speed)|equal/iu.test(s))return;
    if(a===b && /大轮|小轮|大齿轮|小齿轮|变慢|减速|增速|faster|slower/iu.test(s))return;
    // Only closed cycles with at most four turns per wheel can be shown
    // clearly at the GIF frame rates. Decline unsupported ratios.
    if (a>=18 && b>=a && b<=54 && b<=2.5*a && b/gcd(a,b)<=4 &&
        !(/半圈|half a (?:turn|rotation)/iu.test(s) && a*2!==b)) return {kind:'gears',a,b};
  }
  if (/皮带|传动带|belt/iu.test(s) && /带轮|pulleys?/iu.test(s) &&
      /不交叉|开口传动|开式|open belt|uncrossed/iu.test(s) &&
      /同向|方向相同|同一方向|same direction/iu.test(s) &&
      !/反向|逆时针|不同|大小轮|减速|增速|(?<!不)打滑|slipp?ing|unequal|\d/iu.test(s)) return {kind:'belt'};
  if (/齿轮|pinion/iu.test(s) && /齿条|rack\b/iu.test(s) && /直线|平移|滑动|linear/iu.test(s) &&
      /反转|逆转|往返|来回|reverse|back and forth/iu.test(s) &&
      !/上方|竖直|上升|向上|顺时针[^。！？\n]*向右|逆时针[^。！？\n]*向左|vertical|\d/iu.test(s)) return {kind:'rack'};
  if (/曲柄|crank/iu.test(s) && /连杆|connecting rod/iu.test(s) &&
      /滑块|活塞|slider|piston/iu.test(s) && /往返|往复|一推一拉|reciprocat|back and forth/iu.test(s) &&
      !/偏置|垂直|双曲柄|offset|vertical|\d\s*(?:mm|cm|米|毫米|厘米)/iu.test(s)) return {kind:'crank'};
}

export function sameMechanism(first,second) {
  return Boolean(first && second && first.kind===second.kind && driveNames.includes(first.kind) &&
    first.a===second.a && first.b===second.b && Boolean(first.illustrative)===Boolean(second.illustrative));
}

export function mechanismMatches(record,objects,size) {
  if (!driveNames.some(name=>record.scene==='word-'+name)) return true;
  const evidence = objects.filter(o=>{
    const b=o.bounds;
    return o.text && !o.hidden && o.reason!=='隐藏对象' && ['sp','text'].includes(o.type) &&
      (!size || (b && b.x>=0 && b.y>=0 && b.w>0 && b.h>0 && b.x+b.w<=size.width && b.y+b.h<=size.height));
  });
  return record.drive?.kind===record.scene.slice(5) &&
    sameMechanism(record.drive,mechanism(evidence.map(o=>o.text).join('\n')));
}
