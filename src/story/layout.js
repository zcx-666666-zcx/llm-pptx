import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { readJSON, writeJSON, two } from './run.js';
import { flowNodes } from './canvas.js';
import { pictureScene, literalCount } from './direction.js';
import { chartKinds,comparisonLayout } from './comparison.js';
import { chooseFonts } from '../office-command.js';
import { driveNames, driveFor } from './mechanics.js';
import { composePage, fallbackScale, sampleBackdrop } from './composition.js';

export const style = {
  colors: { background: '#061120', text: '#F9FCFF', muted: '#DDEBF6', accent1: '#FFBE79', accent2: '#98E3F7',
    paper: '#F2F5F6', ink: '#0A263B', slate: '#37536B', rust: '#B34712', white: '#FFFFFF' },
  fonts: { title: 'PingFang SC', body: 'PingFang SC', latin: 'Helvetica Neue' },
  text: Object.fromEntries(Object.entries({
    cover: [104, true], display: [62, true], feature: [48, true], title: [38, true], heading: [33, true],
    compact: [30, true], smallHeading: [24, true], body: [19, false, 'muted'],
    subtitle: [22, false], caption: [13, false, 'muted'], label: [16, true], under: [15, false, 'muted'],
    name: [16, true, 'accent1', 'latin'], number: [88, true, 'accent1', 'latin'],
    big: [73, true, 'ink', 'latin'], unit: [34, true, 'ink'], formula: [20, true, 'rust']
  }).map(([k, [sizePt, bold, color = 'text', font = 'body']]) => [k, { sizePt, bold, color, font }])),
  boxes: {},
  language: '从海平线到轨道。照片铺满画面，让标题顺着地平线、光束和暗部排布。冰蓝描出空间，琥珀色标出正在传输的数据。数字、标签、正文和照片为可编辑对象。'
};

export const pic = (url, x = 0, y = 0, w = 1280, h = 720, more = {}) => ({ type: 'image', url, x, y, w, h, ...more });

export function words(x, y, w, h, text, name, color, more = {}) {
  const { align = 'left', lineSpacingPct = 107, ...run } = more;
  return { type: 'text', x, y, w, h, valign: 'top', paragraphs: text.split('\n').map(value => ({
    align, lineSpacingPct, spaceAfterPt: 0,
    runs: [{ text: value, style: name, ...(color ? { color } : {}), ...run }]
  })) };
}

// Balance short Chinese captions at word boundaries. Never remove source
// characters or leave a lone punctuation mark for Office to wrap.
const chinese = new Intl.Segmenter('zh-CN', {granularity:'word'});
// Intl.Segmenter varies across ICU versions. These pairs protect units,
// ordinals, figure references and the repeated terms in technical captions.
const terms=new Set('邮轮 链路 网关 上传 下载 光速 星链 天线 齿轮 齿条 皮带 连杆 曲柄 装车 分拣 扫码 签收 走完 到站 入库 出库 交接 试算'.split(' '));
const compounds=['传送带','分拣机','装车口'];
export function keepTogether(previous,next) {
  const a=previous.trimEnd(),b=next.trimStart();
  if(compounds.some(word=>a.endsWith(word[0]) && b.startsWith(word.slice(1)) ||
    a.endsWith(word.slice(0,2)) && b.startsWith(word[2])))return true;
  if(terms.has(a.slice(-1)+b.slice(0,1)) ||
      /(?:把|朝|沿|从|和|与|以及|通过)$/u.test(a) && /^\p{Script=Han}/u.test(b) ||
      /\d\s*多?$/u.test(a) && /^(?:多|余)?(?:艘|件|人|台|颗|张)/u.test(b))return true;
  if (/(?:大|小|左|右|附|下|上)$/u.test(a) && /^图/u.test(b) ||
      /(?:首|整|同一|第[一二三四五六七八九十\d]+)$/u.test(a) && /^[批组台颗次件幅张周天个月季页套]/u.test(b) ||
      /第$/u.test(a) && /^[一二三四五六七八九十\d]/u.test(b))return true;
  if (/(?:约|近|超过|至少|至多|不超过)$/u.test(a)&&/^\d/u.test(b) ||
      /\d(?:\s*[万亿千])?$/u.test(a)&&/^(?:[.\d,%％]|万|亿|千|年|月|号|人|颗|艘|齿|米|公里|千米|毫秒|分钟|秒|小时|倍|件|台|元|个|次|座|份|吨|克|kg\b|km\b|ms\b|GB\b)/iu.test(b))return true;
  return a.endsWith('另一') && /^[端次颗个台]/u.test(b) || a.endsWith('服务') && b.startsWith('器') ||
    a.endsWith('地面') && b.startsWith('网关') ||
    a.endsWith('猎鹰') && /^\d/u.test(b) || /[0-9a-z.-]$/iu.test(a)&&/^[0-9a-z.-]/iu.test(b)&&!/\s$/u.test(previous);
}
export function projectLines(text,width,points) {
  if (!text || !/[\p{Script=Han}]/u.test(text) || text.includes('\n')) return text;
  const capacity=width*0.965/(points*4/3);
  const measure=s=>Array.from(s).reduce((v,ch)=>v+(/\s/u.test(ch)?0.31 : /[\x21-\x7e]/u.test(ch)?0.66:1),0);
  if (measure(text)<=capacity) return text;
  const sentences=text.split(/(?<=[。！？]\s?)(?=[^\s])/u);
  if(sentences.length===2 && sentences.every(s=>measure(s)>=capacity*.26 && measure(s)<=capacity))
    return sentences.join('\n');
  const gaps=[0];
  for(const {index} of chinese.segment(text)) {
    if (!index) continue;
    const left=text.slice(0,index).trimEnd(), right=text.slice(index);
    if (/^[，。？、；：！…》）”」】,.)!?\s]/u.test(right)||/[（《“「【]$/u.test(left)) continue;
    if(keepTogether(text.slice(0,index),right))continue;
    gaps.push(index);
  }
  gaps.push(text.length);
  const cost=[0],lines=[[]];
  for(let j=1;j<gaps.length;j++) {
    cost[j]=Infinity;
    for(let i=j-1;i>=0;i--){
      const row=text.slice(gaps[i],gaps[j]);
      const used=measure(row);
      if(used>capacity) break;
      const score=cost[i]+capacity**2+(capacity-used)**2+
        (/^[的了地和与或着]/u.test(row)?12:0)-(/[。，！？；、]\s*$/u.test(row)?14:0);
      if(score<cost[j]) {
        cost[j]=score;
        lines[j]=[...lines[i],row];
      }
    }
  }
  return lines[gaps.length-1]?.join('\n') || text;
}

export function credit(a) {
  if (!a) return '画面为本地生成的抽象插画。';
  return [a.title, a.author, a.license, a.terms, a.source,
    a.repriseOf ? '沿用第 ' + a.repriseOf + ' 页原图' : '',
    a.origin === 'commons' ? '配图经过缩放、裁切或叠加。主题和适用范围请在对外使用前核对。' : ''].filter(Boolean).join(' · ');
}

export function genericOutline(page, record) {
  const layout = {
    orbit: page.kind === 'cover' ? 'cover_full_image_overlay' : 'full_image_text_overlay',
    phased:'two_column_comparison', handoff:'left_text_right_image', laser:'two_column_comparison',
    altitude:'hero_big_number', propagation:'hero_big_number', launch:'left_text_right_image',
    obstruction:'left_text_right_image', delivery:'closing_cta',
    network:'full_image_text_overlay', route:'timeline_horizontal', wind:'full_image_text_overlay', count:'chart_with_insight',
    cover: 'cover_full_image_overlay', closing: 'closing_cta', number: 'hero_big_number',
    left: 'full_image_text_overlay', right: 'two_column_comparison', plate: 'left_text_right_image',
    table: 'chart_with_insight', bars: 'chart_with_insight', flow: 'timeline_horizontal',
    conveyor:'left_text_right_image',solar:'left_text_right_image',circuit:'two_column_comparison',water:'left_text_right_image',
    brew:'left_text_right_image',
    gears:'left_text_right_image',belt:'full_image_text_overlay',rack:'two_column_comparison',crank:'left_text_right_image',
    paired:'two_column_comparison',agenda:'chart_with_insight',
    trend:'chart_with_insight',share:'two_column_comparison',funnel:'chart_with_insight',
    gallery: record.more?.length === 2 ? 'three_column_cards' : 'two_column_comparison'
  };
  return {
    title: page.title, type: ['gallery','flow','route','share','paired'].includes(page.variant) ? 'content' : ['table','count',...chartKinds].includes(page.variant) ? 'data' : page.kind,
    layout: page.kind==='cover' && !pictureScene(page.motion?.kind) ? 'cover_full_image_overlay' :
      page.kind === 'closing' && !page.flow && !page.table && page.variant !== 'gallery' ? 'closing_cta' : layout[page.variant],
    brief: `${page.title}。依据原文第 ${page.blocks.join('、')} 段，${page.flow?.join(' → ') || page.motion?.reason || (page.table ? '对照原表中的资料' : '在画面留白处介绍要点')}。${page.body || page.title}`,
    image_queries: record.asset?.url && !page.table ? [record.asset.url] : []
  };
}

function tableElement(table) {
  const rows = table.cells.map((row, i) => row.map((text, j) => ({
    text, bold: !i, align: j && /^[\d,.%％+-]+$/.test(text) ? 'right' : 'left',
    color: !i ? 'white' : 'ink', fill: !i ? 'ink' : i % 2 ? 'white' : 'paper'
  })));
  const h = Math.max(190, table.lengths.reduce((a, b) => a + 26 * b + 15, 0));
  return { type: 'table', x: 518, y: Math.round((720 - h) / 2), w: 701, h, sizePt: 14, padding: [10, 6],
    font: 'PingFang SC', rows, rowHeights: table.lengths.map(n => n + 0.5), border: { sides: 'horizontal', color: 'muted', widthPt: 0.7 } };
}

// Orbital and mechanism pages reserve one side of the frame for the entire
// path of the actors. The photograph is still an independent Office object.
export function foregroundPhoto(kind) {
  return ['plate', 'gallery', 'phased', 'laser', 'handoff', 'orbit', 'wind', 'launch', 'delivery', 'altitude', 'propagation', 'count',
    'conveyor','solar','water','circuit','brew'].includes(kind);
}

function mechanismPage(page, {asset}) {
  const {variant, title, body} = page;
  const opening = page.kind === 'cover', route = variant === 'route';
  const right = variant === 'laser' || variant==='rack';
  const photo = asset && foregroundPhoto(variant) && variant !== 'delivery';
  const light = variant === 'propagation';
  const hero = ['altitude','propagation'].includes(variant) && page.hero && !photo ? page.hero : '';
  const detail = hero && body.startsWith(hero + '。') ? body.slice(hero.length+1) : body;
  const x = right ? 738 : 72, w = route ? 1120 : right ? 473 : 487;
  const count = Array.from(title).length;
  let name = opening && count <= 3 ? 'cover' : opening && count <= 5 ? 'display' : opening && count<=7 ? 'feature' :
    count <= 9 || route && count <= 21 ? 'title' : count <= 18 || route ? 'heading' : 'compact';
  let font = opening && body.length <= 30 ? 'subtitle' : 'body';
  const bw = route ? 760 : w;
  // Preserve the picture and caption when a long, valid review needs
  // more room than a typical title and three lines of text.
  function measure() {
    const points = style.text[name].sizePt;
    const lines = Math.ceil(count / Math.floor(w / (points*4/3)));
    const size = style.text[font].sizePt;
    const composed = projectLines(detail,bw,size);
    const rows = Math.max(composed.split('\n').length,
      Math.ceil(Array.from(detail).length * size*4/3*0.66/bw));
    return { h:Math.ceil(points*1.76*lines)+12, composed, bh:Math.ceil(rows*size*1.85)+18 };
  }
  let {h,composed,bh}=measure();
  const limit = photo ? (page.caption?425:493) : route ? 347 : page.caption ? 574 : 659;
  if (64+h+22+(hero?163:0)+(detail?bh:0)>limit) {
    font='under';
    if (h>119) name=count>20?'smallHeading':'heading';
    ({h,composed,bh}=measure());
  }
  const y = route ? 60 : photo || hero ? 64 : Math.max(76, Math.round((652 - h - (detail ? bh + 30 : 0) - (page.caption ? 60 : 0)) / 2));
  const items = [words(x,y,w,h,title,name,light?'ink':'white')];
  let top = y+h+22;
  if (hero) {
    const match = hero.match(/^(\D*)([\d.,]+)\s*(.+)$/u);
    const accent = light ? 'rust' : 'accent1';
    const box = words(x,top,w,151,hero,'feature',accent);
    if (match) {
      const [,before,value,unit]=match;
      box.paragraphs[0].runs=[
        ...(before.trim() ? [{text:before.trim()+' ',style:'compact',color:accent}] : []),
        {text:value,style:value.length<=4?'number':'display',color:accent},
        {text:' '+unit,style:'unit',color:accent}
      ];
    }
    items.push(box);
    top+=163;
  }
  if (detail) items.push(words(x+2,top,bw,bh,composed,font,light?'slate':'muted',{lineSpacingPct:118}));
  if (route) {
    for (const [i,[cx,cy]] of flowNodes(page.flow.length).entries()) {
      items.push(words(cx-113,cy+62,226,73,page.flow[i],'label','white',{align:'center'}));
    }
  }
  if (photo) {
    const lo = top + (detail ? bh : 0) + 7;
    const hi = page.caption ? 577 : 645;
    const size = Math.min((w-6) / asset.width,(hi-lo) / asset.height);
    const sw = Math.max(1,Math.round(asset.width*size)), sh = Math.max(1,Math.round(asset.height*size));
    items.push(pic(asset.file,x+2,Math.round(lo+(hi-lo-sh)/2),sw,sh));
  }
  if (variant === 'propagation') {
    items.push(words(566,256,142,55,'上行','label','slate',{align:'center'}),
      words(1108,256,148,55,'下行','label','slate',{align:'center'}));
  }
  if (variant === 'delivery' && asset) {
    items.push(pic(asset.file,941,132,275,402,{focus:[0.5,0.25]}));
  }
  if (page.caption) {
    const cy = route ? 614 : photo ? 594 : Math.min(616,top+(detail ? bh : 0)+21);
    const color = light ? 'rust' : photo ? 'muted' : 'accent1';
    items.push(words(x+2,cy,w,70,projectLines(page.caption,w,photo?13:15),photo?'caption':'under',color,{lineSpacingPct:115}));
  }
  const notes = [page.notes.slice(0,6200),'Word 原文段落 '+page.blocks.join('、'),...(page.sources||[]),
    page.motion.reason+'。画面中的位置、比例、设备外形和时间均为讲解示意。', asset && credit(asset),
    ...(page.backgroundCredits || []), ...(page.textureCredits || [])].filter(Boolean).join('\n\n');
  if (variant==='belt' && driveFor(page)?.wide) {
    const elements=[];
    if(page.caption)elements.push(words(76,50,513,70,projectLines(page.caption,513,15),'under','accent1'));
    elements.push(words(72,page.caption?126:74,516,97,title,count<8?'feature':'title','white'));
    const phrases=detail.split(/(?<=[。？！])\s*/u).filter(Boolean);
    const groups=[phrases[0],phrases.slice(1).join('')].filter(Boolean);
    const lines=groups.map(s=>projectLines(s,580,19));
    let y=63;
    for(const [i,line] of lines.entries()) {
      const h=line.split('\n').length*37+8;
      elements.push(words(624,y,583,h,line,'body',i?'accent2':'muted',{lineSpacingPct:117}));
      y+=h+10;
    }
    return {elements,notes};
  }
  if(driveNames.includes(variant) && !photo && count<=9 && (page.caption||'').length<=17 && detail.length<=68){
    // Keep the question and each observation separately editable. The
    // second sentence can enter as the wheel reaches the next witness mark.
    const phrases=detail.split(/(?<=[。？！])\s*/u).filter(Boolean);
    const groups=[phrases[0],phrases.slice(1).join('')].filter(Boolean);
    const lines=groups.map(p=>projectLines(p,468,20));
    const heights=lines.map(p=>Math.ceil(p.split('\n').length*41+9));
    const total=(page.caption?53:0)+108+heights.reduce((l,r)=>l+r,0)+18*(groups.length-1);
    if(total<529 && lines.length) {
      let y=Math.round((690-total)/2);
      const elements=[];
      if(page.caption) {
        elements.push(words(77,y,465,43,page.caption,'label','accent1'));
        y+=53;
      }
      elements.push(words(73,y,484,91,title,count<8?'feature':'title','white'));
      y+=108;
      for(const [i,line] of lines.entries()) {
        elements.push(words(76,y,468,heights[i],line,'body',i?'accent2':'muted',{lineSpacingPct:119}));
        y+=heights[i]+18;
      }
      if(variant==='rack')for(const el of elements)el.x+=660;
      return {elements,notes};
    }
  }
  return { elements: items, notes };
}

export function genericPage(page, record) {
  if (page.variant==='count') return countPage(page,record);
  if (chartKinds.includes(page.variant)) return comparisonPage(page);
  if (!pictureScene(page.motion?.kind)) return mechanismPage(page,record);
  const { variant, title, body } = page;
  const elements = [];
  const light = ['plate', 'table', 'gallery'].includes(variant);
  const color = light ? 'ink' : 'white', secondary = light ? 'slate' : 'muted';
  const full = ['cover', 'closing'].includes(variant);
  const x = variant === 'right' ? 654 : 72;
  const width = full ? 850 : variant === 'table' ? 393 : variant === 'plate' ? 508 : 550;
  const length = Array.from(title).length;
  let style = length <= 17 ? 'title' : length <= 24 ? 'heading' : 'compact';
  const head = (y, h, name = style) => words(x, y, width, h, title, name, color);
  const summary = (y, h, name = 'body') => {
    const bodyWidth=full&&record.asset&&body.length<=60?597:width;
    const points=({subtitle:22,body:19,under:15})[name];
    const balanced=projectLines(body,bodyWidth,points);
    const fits=balanced.split('\n').length*points*1.85+8<=h;
    return words(x+2,y,fits?bodyWidth:width,h,fits?balanced:body,name,secondary,{lineSpacingPct:117});
  };
  if (full) {
    const y = !body ? 271 : 181;
    const big = length <= 8 ? 'display' : length <= 22 ? 'feature' : 'title';
    const compact=body && record.asset && length<=11 && body.length<=60;
    elements.push(head(compact?199:y, compact?119:211, big));
    if (body) elements.push(summary(compact?343:416,compact?246:page.caption?173:220,body.length <= 50 && variant === 'cover' ? 'subtitle' : 'body'));
  } else if (variant === 'gallery') {
    const photos = [record.asset, ...record.more];
    const w = (1136 - (photos.length - 1) * 20) / photos.length;
    elements.push(words(71, 44, 1138, 100, title, length > 23 ? 'compact' : 'heading', 'ink'));
    const maxH = body ? 324 : 460;
    for (const [i, photo] of photos.entries()) {
      const scale = Math.min(w / photo.width, maxH / photo.height);
      const sw = Math.round(photo.width * scale), sh = Math.round(photo.height * scale);
      elements.push(pic(photo.file, Math.round(72 + (w + 20) * i + (w - sw) / 2),
        Math.round(157 + (maxH - sh) / 2), sw, sh));
    }
    if (body) elements.push(words(73, 509, 1135, 128, body, 'body', 'slate', { lineSpacingPct: 117 }));
  } else if (variant === 'flow') {
    elements.push(words(72, 65, 1120, 133, title, length <= 21 ? 'title' : 'heading', color));
    if (body) elements.push(words(74, 214, 1004, 154, body, 'body', secondary, { lineSpacingPct: 119 }));
    const points = flowNodes(page.flow.length);
    for (const [i, [cx, cy]] of points.entries()) {
      elements.push(words(cx - 113, cy + 54, 226, 76, page.flow[i], 'label', 'white', { align: 'center' }));
    }
  } else if (variant === 'table') {
    if (length > 16) style = 'smallHeading';
    elements.push(head(100, 178));
    if (body) elements.push(summary(291, 268, 'under'));
    if (page.table.excerpt) elements.push(words(x, 565, width, 42, '原表节选', 'caption', 'rust'));
    elements.push(tableElement(page.table));
  } else if (variant === 'number') {
    elements.push(head(69, 135, 'heading'));
    elements.push(words(x, 215, 583, 154, page.hero, page.hero.length > 6 ? 'feature' : 'display', 'accent1'));
    elements.push(summary(388, page.caption?199:259));
  } else {
    if (variant === 'plate') {
      const { width: w, height: h, file } = record.asset;
      const panoramic = w / h > 1.72;
      const drawH = Math.min(720, Math.max(240, Math.round(682 * h / w)));
      elements.push(panoramic ? pic(file, 598, Math.round((720 - drawH) / 2), 682, drawH)
        : pic(file, 598, 0, 682, 720));
    }
    const lines = Math.ceil(length / (width / (style === 'title' ? 50 : style === 'heading' ? 44 : 40)));
    const y = !body ? 225 : page.theme==='warm'&&lines===1&&body.length<=56 ? 205 : Math.max(72, 192 - 35 * lines);
    const h = Math.min(196, Math.max(99, 62 * lines + 10));
    if(page.vignette==='reading')elements.push(head(94,143),summary(254,165));
    else{
      elements.push(head(y, h));
      if (body) elements.push(summary(y + h + 15, 565 - y - h, body.length>82?'under':'body'));
    }
  }
  if (page.caption) {
    const closing=variant==='closing' && record.asset && length<=11 && body.length<=60 && page.caption.length<=25;
    const cy=variant==='gallery'?644:variant==='table'?614:closing?510:596;
    const cw=variant==='gallery'?1135:width;
    elements.push(words(x+2,cy,closing?617:cw,68,projectLines(page.caption,closing?617:cw,closing?16:13),
      closing?'label':'caption',closing?'accent1':secondary,{lineSpacingPct:113}));
  }
  const notes = [page.notes.slice(0, 6200), 'Word 原文段落 ' + page.blocks.join('、'), ...(page.sources || []),
    page.table ? '' : page.flow && !record.asset ? '动线路径根据本页列出的顺序绘制。' : credit(record.asset),
    ...(record.more || []).map(credit)].filter(Boolean).join('\n\n');
  return { elements, notes };
}

export function issuesOf(result) {
  const detail = result.detail || {};
  return [
    ...(detail.fix || []), ...(detail.audit?.issues || (Array.isArray(detail.audit) ? detail.audit : [])),
    ...(detail.issues || []).filter(i => i.level === 'error' || i.severity === 'error'),
    ...(detail.outline?.findings || []), ...(detail.style?.offPalette || []), ...(detail.imageFailures || [])
  ];
}

// GenOffice 0.12 accepts named styles without applying them. Expand the
// tokens before page validation on the CLI that predates style.json.
export function materializePage(content,theme,legacy=false) {
  const spec=structuredClone(content);
  const color=value=>Object.hasOwn(theme.colors,value)?theme.colors[value]:value;
  if (legacy) spec.background=color(spec.background);
  for(const element of spec.elements) {
    if(element.type==='table') element.font=theme.fonts.body;
    if(!legacy) continue;
    if(element.border?.color) element.border.color=color(element.border.color);
    for(const row of element.rows||[]) for(const cell of row) {
      if (cell.color) cell.color=color(cell.color);
      if (cell.fill) cell.fill=color(cell.fill);
    }
    for(const para of element.paragraphs||[]) para.runs=para.runs.map(({style,...run})=>{
      if(style && !Object.hasOwn(theme.text,style)) throw Error('未知文字样式 '+style);
      const item={...theme.text[style],...run};
      item.color=color(item.color||'text');
      item.font=theme.fonts[item.font]||item.font||theme.fonts.body;
      return item;
    });
    // The old renderer reserves an extra margin and measures a CJK
    // character a little wider than its nominal em. Only tighten lines
    // that are close to fitting. Leave genuine multi-line text alone.
    for(const para of element.paragraphs||[]) {
      const fit=fallbackScale(para.runs,element.w);
      if(fit>=0.83 && fit<1) for (const r of para.runs) r.sizePt=Math.max(10,Math.floor(r.sizePt*fit));
    }
  }
  return spec;
}

// Do not batch unchecked page specs. Each step re-reads its inputs from
// disk and leaves its exact validation output beside the corresponding file.
export async function checkedSpecs(run, { draft, outlineFor, authorPage, scenes }) {
  const folder = path.join(run.dir, 'deck'), pages = path.join(folder, 'pages');
  const spec = path.join(folder, 'outline.json');
  const checks = path.join(folder, 'checks');
  await mkdir(pages, { recursive: true });
  await mkdir(checks);
  const themeInfo = draft.pages[0].variant ? { ...style,
    language: '以照片和原文数据为主。深色页面使用高对比度白字，浅色跨页保留可编辑的表格和照片，琥珀色提示重点。' } : style;
  if(draft.theme==='warm'){
    themeInfo.colors={...style.colors,muted:'#F9E9D5',text:'#FFF9F1',ink:'#352117',slate:'#61483A',
      paper:'#FAF2E5',accent1:'#FFCC91',rust:'#933F21'};
    themeInfo.language='暖色晨光与暗木色阴影交替，正文使用象牙色和深棕色，留出清晰的阅读区域。';
  }
  const {detail}=await run.office(['capabilities']);
  const fonts=chooseFonts(detail?.fonts);
  if(draft.theme==='warm'){
    const candidates=detail?.fonts?.['Simplified CJK']||[];
    const serif=['Songti SC','Source Han Serif SC','Noto Serif CJK SC','SimSun','宋体'].find(f=>candidates.includes(f));
    if(serif) {
      fonts.title=serif;
      themeInfo.text=structuredClone(style.text);
      for(const name of ['cover','display','feature','title','heading','compact','smallHeading'])themeInfo.text[name].font='title';
    }
  }
  if (!detail?.fonts) {
    await writeJSON(path.join(folder,'compatibility.json'),{style:'inline',fonts});
  }
  await writeJSON(path.join(folder, 'style.json'), {...themeInfo,fonts});
  const outline = { topic: draft.title, core_hook: draft.pages[0].body || draft.title, pages: draft.pages.map(outlineFor) };
  // Legends, editable tables and row bars really are two adjacent columns.
  // Older versions reject a pair of consecutive chart_with_insight entries.
  for(const [i,entry] of outline.pages.entries()) {
    if(i && entry.layout==='chart_with_insight' && outline.pages[i-1].layout===entry.layout &&
        chartKinds.includes(draft.pages[i].variant)) {
      entry.type='content';entry.layout='two_column_comparison';
    }
  }
  await writeJSON(spec, outline);
  const check = async (file, name) => {
    let result;
    try { result = await run.office(['slides', 'check', file]); }
    catch (error) {
      if (error.stdout) await writeJSON(path.join(checks, name), JSON.parse(error.stdout));
      throw error;
    }
    await writeJSON(path.join(checks, name), result);
    const issues = issuesOf(result);
    if (issues.length) throw Error(`${name} 规格未通过 ${JSON.stringify(issues).slice(0, 1200)}`);
    for (const item of [...(result.detail?.issues || []), ...(result.detail?.advice || [])]) {
      run.state.warnings.push({ name, message: item.message || item });
    }
  };
  await check(spec, 'outline.json');
  const report={version:1,scope:'generated-specs',changes:[],warnings:[]};
  const fileReport=path.join(folder,'composition.json');
  for (const [i, page] of draft.pages.entries()) {
    const id = two(i + 1), name = id + '.json';
    const entry = (await readJSON(spec)).pages[i], theme = await readJSON(path.join(folder, 'style.json'));
    const { elements, notes } = await authorPage(page, entry, theme);
    const content = { title: entry.title, layout: entry.layout, type: entry.type,
      background: 'background', notes, elements: [pic(path.join(scenes, id + '.jpg')), ...elements] };
    const file = path.join(pages, name);
    const prepared=composePage(content,theme,await sampleBackdrop(content.elements[0].url));
    for (const item of prepared.changes) report.changes.push({slide:i+1,...item});
    for (const item of prepared.warnings) {
      report.warnings.push({slide:i+1,...item});
      run.state.warnings.push({slide:i+1,...item});
    }
    if(prepared.changes.length)await writeJSON(path.join(checks,id+'-before.json'),content);
    await writeJSON(fileReport,report);
    await writeJSON(file, materializePage(prepared.page,theme,!detail?.fonts));
    await check(file, name);
  }
  return { spec: pages, outline: spec, composition:{file:fileReport,...report} };
}

function countPage(page,record) {
  const {amount,unit,more,literal}=literalCount(page.body);
  const body=page.body.startsWith(literal+'。') ? page.body.slice(literal.length+1) : page.body;
  const box=words(73,141,507,149,String(amount)+(more?'+':''),'big','ink');
  box.paragraphs[0].runs.push({text:' '+unit,style:'unit',color:'ink'});
  const items=[words(74,60,514,78,page.title,'heading','ink'),box];
  if (body) items.push(words(75,293,510,166,projectLines(body,510,19),'body','slate',{lineSpacingPct:113}));
  if (page.caption) items.push(words(75,620,506,69,projectLines(page.caption,506,13),'caption','slate'));
  if (record.asset) items.push(pic(record.asset.file,610,0,670,720,{focus:[0.38,0.5]}));
  const notes=[page.notes.slice(0,6200),'Word 原文段落 '+page.blocks.join('、'),...(page.sources||[]),
    page.motion.reason+'。',record.asset&&credit(record.asset)].filter(Boolean).join('\n\n');
  return {elements:items,notes};
}

function comparisonPage(page) {
  const {metric,values,labels}=page.series;
  const dark=page.variant==='share'||page.variant==='agenda',fg=dark?'white':'ink',sub=dark?'muted':'slate';
  const {table,base,end,rowHeight}=comparisonLayout(values.length,page.variant);
  const top=table.y+Math.floor((rowHeight-30)*0.5);
  const elements=[words(72,46,1135,81,page.title,page.title.length>20?'heading':'title',fg)];
  if (page.body) elements.push(words(73,132,1134,95,projectLines(page.body,1134,19),'body',sub,{lineSpacingPct:114}));
  const grid=tableElement(page.table);
  const shortCells=page.table.cells[0].length<=3 && page.table.cells.flat().every(s=>Array.from(s).length<=6);
  elements.push({...grid,...table,sizePt:shortCells?17:15,rowHeights:grid.rows.map(()=>1)});
  if (page.variant==='paired') {
    for (const [i,text] of page.series.heading.entries()) {
      elements.push(words(base+28+i*235,top,198,42,text,'label',i?'rust':'ink'));
    }
  } else if (page.variant==='agenda') {
    const rows=page.table.cells;
    elements.push(words(base-4,top,160,41,rows[1][1],'label','white'),
      words(end-152,top,160,41,rows.at(-1)[2],'label','white',{align:'right'}));
  } else if (!dark) elements.push(words(base,top,end-base,41,metric,'label','ink'));
  if (page.variant==='trend') {
    const dx=(end-base-36)/(values.length-1), w=Math.floor(Math.min(dx-3,120));
    for (const [i,label] of labels.entries()) {
      elements.push(words(Math.round(base+18+dx*i-w/2),581,w,39,label,'caption','slate',{align:'center'}));
    }
  }
  if (page.variant==='share') {
    elements.push(words(194,373,252,71,'100%','title','white',{align:'center'}));
    if (metric.length<=10) elements.push(words(213,448,214,48,metric,'under','muted',{align:'center'}));
  }
  if (page.caption) elements.push(words(73,637,1130,55,page.caption,'caption',sub));
  const notes=[page.notes.slice(0,6200),'Word 原文段落 '+page.blocks.join('、'),...(page.sources||[]),
    page.motion.reason+'。修改数值或起止时间后请同步更新原始表格并重新生成图形。'].join('\n\n');
  return {elements,notes};
}
