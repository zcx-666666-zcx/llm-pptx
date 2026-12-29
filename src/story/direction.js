import { mechanism, sameMechanism, driveNames } from './mechanics.js';
import { chartChoices } from './comparison.js';

// A model proposes names and seconds, never rendering code. Evidence always
// comes from the referenced Word blocks, including when titles are rewritten.
export const directions = {
  orbit:   { seconds: 8, reason: '以地球和沿轨道飞行的卫星引出低轨通信', maps: true },
  launch:  { seconds: 8, reason: '沿真实长曝光照片中的发射轨迹标出飞行方向' },
  altitude:{ seconds: 8, reason: '用地表和卫星之间的标尺说明轨道高度', maps: true },
  propagation: { seconds: 9, reason: '跟随信号先上行再下行，展示两段空间传播时间' },
  obstruction: { seconds: 9, reason: '跟踪卫星的视线，遇到桅杆时在遮挡处停止传输' },
  delivery: { seconds: 8, reason: '让数据经过接收端，把出发时的照片送到收件人的屏幕上', maps: true },
  count: { seconds: 7, reason: '每个标记对应一个计数单位。带加号的数字只展示原文所述的下限' },
  paired: { seconds: 10, reason: '沿同一标尺从空心圆移到实心圆，逐行比较原表两列的数值' },
  agenda: { seconds: 12, reason: '按一天内的起止时刻推进时间线，区段长度按分钟比例绘制，保留活动间的间隙' },
  bars: { seconds: 8, reason: '按原表逐行比较同一列数值。条形从零起算，最长一条对应表中最大值' },
  trend: { seconds: 8, reason: '沿连续等间隔的时间点追踪原始数值，保留下降和反弹' },
  share: { seconds: 8, reason: '将完整的百分比分割成圆环，按原表顺序逐项高亮' },
  funnel: { seconds: 8, reason: '从同一基准对比每道工序的通过量，条宽与数量成正比' },
  conveyor: { seconds: 8, reason: '沿输送带跟随包裹，经过扫码门时读取条码' },
  brew:    { seconds: 9, reason: '用手冲滤杯剖面追踪水穿过咖啡粉、经过滤纸再落入分享壶的过程' },
  gears:   { seconds: 10, reason: '两只外啮合齿轮反向旋转，跟着轮面标记比较各自的转角' },
  belt:    { seconds: 9, reason: '跟随皮带上的亮色标记，观察开口带传动两端的运动方向' },
  rack:    { seconds: 9, reason: '让小齿轮正反转，观察下方齿条的直线往返运动' },
  crank:   { seconds: 10, reason: '沿偏心销的圆周追踪定长连杆和滑块，观察滑块两端换向' },
  solar: { seconds: 8, reason: '用日照与电网之间的能量流动解释光伏发电' },
  circuit: { seconds: 8, reason: '比较开关断开和闭合时回路及灯泡状态' },
  water: { seconds: 10, reason: '沿海洋、云层和山坡展示蒸发、凝结、降水与径流' },
  phased:  { seconds: 8, reason: '相控阵各单元的相位变化引导波束转向' },
  handoff: { seconds: 9, reason: '终端固定在地面，连接在两颗移动的卫星之间交接', maps: true },
  laser:   { seconds: 9, reason: '激光脉冲沿星间链路接力，再由卫星下行', maps: true },
  network: { seconds: 8, reason: '信号由接收端进入网络，沿分支抵达不同节点' },
  wind:    { seconds: 8, reason: '风吹动叶片，转子带动发电机' },
  route:   { seconds: 9, reason: '按文稿中的步骤顺序逐站传递' },
  photo:   { seconds: 7, reason: '保留原文照片、表格或普通图文版式' }
};
export const sceneNames = ['auto', ...Object.keys(directions)];
export const pictureScene = key => key === 'photo' || !key;
// Hold the first link until the speaker and viewer can see which satellite
// was connected. Slight per-page offsets also separate repeated backgrounds.
export function openingPhase(kind, id) {
  if (kind==='agenda' || kind==='paired') return 0;
  if (driveNames.includes(kind)) return kind==='crank' ? .106 : 0;
  return ({ orbit:0.155, phased:0.044, laser:0.01, handoff:0.052, wind:0.10,
    network:0.044, route:0.027, altitude:0.12, propagation:0.035,
    obstruction:0.23, delivery:0.04, launch:0.096,conveyor:id===1?0.78:0.19,
    circuit:0.47, water:0.34,solar:0.08,trend:0.71,share:0.109,funnel:0.165,brew:0.42 }[kind] || 0) + (id-1)/4000;
}
const satellite = /卫星|星链|starlink|satellites?/iu;

// One discrete, positively stated amount. No estimates, comparisons,
// rates, incomplete intervals or inferred rounding of Chinese numerals.
export function literalCount(text) {
  const all = [...text.matchAll(/(\d+|[一二三四五六七八九]?十[一二三四五六七八九]?)\s*(多)?\s*(艘|人(?!次|均|民币)|台|家|所|名|辆|座|条|间|支|个站点)/gu)];
  if (all.length!==1) return null;
  const [{0:literal,1:raw,2:more,3:unit,index}] = all;
  const before=text.slice(0,index).trimEnd(), after=text.slice(index+literal.length).trimStart();
  if (/假设|假定|设想|预计|预测|拟定|有望|计划|未来|目标|预期|若有|倘若/u.test(before.split(/[。！？\n]/u).at(-1))) return null;
  if (/(?:[零一二三四五六七八九十百千万亿\d.,~～—–±+\-至到每约近不或＜＞<>≥≤]|下降|增加|下降了|减少|人均|平均|至少|至多|最低|最高|不少于|不超过|多于|少于|不足|接近|大概|将近|超过|高于|低于|大于|小于|左右)$/u.test(before)
      || /^(?:以上|以下|以内|以外|左右|上下|至|到|每|[~～—–+\-/])/u.test(after)) return null;
  const digit=s=>'一二三四五六七八九'.indexOf(s)+1;
  const [hi,lo]=raw.split('十');
  const amount=raw.includes('十')?(hi?digit(hi):1)*10+(lo?digit(lo):0):Number(raw);
  if(amount<5 || amount>120) return null;
  return {amount,unit,more:Boolean(more),literal};
}

export function countMatches(record, objects,size) {
  return !record.countLabel || objects.some(o=>{
    const b=o.bounds;
    return !o.hidden && o.reason!=='隐藏对象' && (!size || (b && ['sp','text'].includes(o.type) &&
      b.x>=0&&b.y>=0&&b.w>0&&b.h>0&&b.x+b.w<=size.width&&b.y+b.h<=size.height)) &&
      o.text?.normalize('NFKC').replace(/\s+/gu,'')===record.countLabel;
  });
}

function candidates(page, text, flow) {
  if (page.tables.length===1 && page.kind!=='cover' && !page.pictures.length && !page.art && !page.imageId &&
      page.title.length<=22 && page.body.length<=78) return chartChoices(page.tables[0]);
  if (page.tables.length || page.pictures.length > 1 && !page.art) return [];
  if (flow && page.id !== 1) return ['route'];
  // Do not turn exclusions, rhetorical examples and keywords alone into claims.
  const s = text.split(/[。！？\n]/u)
    .filter(line => !/(?:并不|并非|不涉及|无须|没有使用|不使用|不会使用|没有采用|不采用|未使用|未涉及|无需|好比|比喻|犹如|仿佛)/u.test(line)).join('。');
  const found = [];
  const drive=mechanism(text);
  if (drive && !page.art && !page.pictures.length && !page.imageId &&
      sameMechanism(drive,mechanism([page.title,page.body].filter(Boolean).join('\n')))) found.push(drive.kind);
  const support = s.split(/[。！？\n]/u).filter(line=>!/(?:从未|不含|不会|不能|没有|禁止|假如|并未|\b(?:no|not|without|never)\b)/iu.test(line)).join('。');
  if (/咖啡粉|(?:ground coffee|coffee grounds)/iu.test(support) && /滤纸|paper filter/iu.test(support) &&
      /滤杯|手冲|dripper|pour.over/iu.test(support) && /热水|注水|hot water/iu.test(support) &&
      /滴入|流入|drips? into/iu.test(support)) found.push('brew');
  if (/包裹|包件|快件|parcel|package/iu.test(support) && /传送带|输送带|conveyor/iu.test(support) && /扫码|条码|扫描|scann?er|barcode/iu.test(support)) found.push('conveyor');
  if (/光伏|太阳能电池|photovoltaic|solar panels?/iu.test(support) && /日照|阳光|太阳光|sunlight/iu.test(support) &&
      /电网|power grid/iu.test(support) && /电流|发电|电力|electricity/iu.test(support)) found.push('solar');
  if (/电路|回路|circuit/iu.test(support) && /电池|battery/iu.test(support) && /开关|switch/iu.test(support) &&
      /灯泡|bulb/iu.test(support) && /闭合|接通|clos(?:e|ed)/iu.test(support)) found.push('circuit');
  if (/水循环|water cycle/iu.test(support) && /蒸发|evaporat/iu.test(support) && /凝结|凝聚|冷凝|condens/iu.test(support) &&
      /降水|降雨|precipitation|rain/iu.test(support) && /径流|runoff/iu.test(support)) found.push('water');
  if (page.kind === 'closing' && (page.imageId || page.art || page.pictures.length)
      && /照片/u.test(s) && /手机|收件人/u.test(s) && /抵达|送到|到达/u.test(s) && satellite.test(s)) found.push('delivery');
  // The marked path is measured directly on the licensed long exposure.
  if (page.imageId === 'launch' && /火箭|猎鹰|Falcon/iu.test(s) && /发射|送入|入轨|launch/iu.test(s)) found.push('launch');
  if (/低轨|地球静止|LEO\b/iu.test(s) && /轨道|卫星|satellite/iu.test(s)
      && /(?:离地|高度|轨道).{0,14}\d+\s*(?:千米|公里|km)/iu.test(s)) found.push('altitude');
  if (/上行/u.test(s) && /下行/u.test(s) && /传播时间|光速/u.test(s)
      && /卫星|空间传播|太空/u.test(s) && /毫秒|ms\b/iu.test(s)) found.push('propagation');
  if (/桅杆/u.test(s) && /遮住|挡住|遮挡/u.test(s) && /天线|终端|卫星/u.test(s)) found.push('obstruction');
  if (/相控阵|phased[ -]array/iu.test(s) && /波束|相位|beam|phase shift/iu.test(s)) found.push('phased');
  if (satellite.test(s)) {
    if (/星间激光|激光(?:通信|链路|中继|接力)|激光.{0,9}(?:转给|传给|传输|转发)|(?:inter.?satellite|optical) laser/iu.test(s)) found.push('laser');
    if (/(?:卫星|终端).{0,15}(?:切换|交接|接手)|切换.{0,12}卫星|satellite handover/iu.test(s)) found.push('handoff');
  }
  if (/风力发电|风电机组|风机|wind turbine/iu.test(s) && /叶片|转子|blades?|rotor/iu.test(s)) found.push('wind');
  if (/网关|接入点|路由器|gateway|router/iu.test(s) && /互联网|地面网络|服务器|局域网|internet|server/iu.test(s)
      && /转发|接收|经过|抵达|进入|送到|送往|传输|分发|forward|receive/iu.test(s)) found.push('network');
  if (satellite.test(s) && ((page.kind === 'cover' && /星链|starlink|低轨|轨道|orbit/iu.test(s))
      || /卫星.{0,8}轨道高度|低轨.{0,12}静止轨道|轨道.{0,8}低轨|低轨.{0,10}轨道|轨道高度.{0,8}公里/iu.test(s))) found.push('orbit');
  const count = page.kind === 'content' && page.title.length<=11 && page.body.length<=70 && literalCount(page.body);
  const actual = count && literalCount(s);
  if (actual && count.amount===actual.amount && count.unit===actual.unit && count.more===actual.more) found.push('count');
  return found;
}

export function pickMotion(page, sourceText, flow) {
  const options = candidates(page, sourceText, flow);
  const request = page.scene || 'auto';
  const specified = request !== 'auto';
  if (specified && request !== 'photo' && !options.includes(request)) {
    throw Error(`第 ${page.id} 页原文不足以支持场景 ${request}，请检查引用段落、流程节点、表格或多图，或使用 auto`);
  }
  const kind = specified ? request : options[0] || 'photo';
  return { kind, origin: specified ? 'specified' : 'auto', reason: directions[kind].reason,
    seconds: page.seconds ?? directions[kind].seconds };
}

// Validate quantities, not every digit in identifiers, years in the title
// of an external source, or computed animation timings. Never fetch citations.
const quantities = /(?<![\d.])(?:不超过|不低于|不少于|不多于|最多|至少|至多|约|大约|将近|近|不足|超过|高于|低于|小于|大于|多于|少于|[<>≥≤])?[+\-−]?\d+(?:,\d{3})*(?:\.\d+)?(?:亿|万|千)?(?:平方公里|千米|公里|米|毫秒|秒|分钟|小时|千瓦时|千瓦|兆瓦|亿元|元|人次|人|吨|千克|颗|艘|齿(?!轮)|台|%|年|个月|天|GB|MB|Mbps|Gbps|km|ms)(?:以上|以下|左右|以内|以外)?/giu;
const measures = s => s.normalize('NFKC').split(/[\r\n|\t]+/u).flatMap(line=>line.replace(/\s+/gu,'').match(quantities) || [])
  .map(q => q.replaceAll(',', '').replace(/^大约/, '约').replace(/^不少于/, '至少')
    .replace(/^(最多|不超过)/, '至多').replace(/千米$/, '公里').replaceAll('−', '-'));

export function inspectClaims(page, sourceText, number) {
  const source = new Set(measures(sourceText));
  const used = measures([page.title, page.body, page.caption, ...(page.flow || []), page.notes].join('\n'));
  const extra = [...new Set(used.filter(x => !source.has(x)))];
  if (!extra.length) return;
  const msg = `第 ${number} 页与原文引用段落不一致的量值或限定词为 ${extra.join('、')}`;
  if (!page.sources?.length) throw Error(msg + '。请更正，或为补充说明附上依据');
  return msg + '。附有外部资料，仍需核对数字、单位与适用条件';
}

// Shared by the path drawing and the entrance scheduler. Times refer to the
// current slide, including when a user moves the slide to another position.
export const journeyStart = 0.19;
export const journeySpan = 0.61;
export const arrivalTime = (i, count) => journeyStart + journeySpan * i / (count - 1);

export function sceneCue({scene,record}, obj, i, size) {
  if (scene==='word-closing' && record?.duration>=5 && record.duration<=12 && obj.type==='sp' &&
      i>=2 && obj.bounds?.y>size.height*.65)
    return [Math.round(record.duration*580),'fade',710];
  if (!scene?.startsWith('word-') || !Object.hasOwn(directions, scene.slice(5)) || !record) return;
  if (scene === 'word-delivery' && obj.type === 'pic' && obj.bounds?.x > size.width * 0.64 &&
      record.duration >= 5 && record.duration <= 12 && record.phase >= 0 && record.phase < 0.1) {
    return [Math.round((0.376 - record.phase)*record.duration*1000), 'fade', 830];
  }
  if (obj.type === 'pic') return [160,'fade',970];
  if (!obj.bounds || !['sp','text'].includes(obj.type)) return;
  if (record.drive && driveNames.includes(record.drive.kind)) {
    const at=Math.max(0,Math.round(record.duration*1000*({gears:.41,belt:.39,rack:.44,crank:.36}[record.drive.kind]) - 360));
    if(!i)return [100,'fade',570];
    if(i===1)return [285,'rise',720];
    return [i===2?920:Math.min(at+(i-3)*360,record.duration*1000-970),'fade',730];
  }
  const {x,y,w} = obj.bounds;
  if ((scene==='word-agenda'||scene==='word-paired') && obj.type==='sp') {
    if(x/size.width>.54 && y/size.height>.32 && y/size.height<.43)return [90,'fade',380];
    return i===0?[55,'rise',605]:[340,'fade',680];
  }
  if (scene === 'word-propagation' && x / size.width > 0.4 && record.duration >= 5 && record.duration <= 12)
    return x/size.width < 0.7 ? [330, 'rise', 640] : [Math.round(record.duration*180), 'rise', 640];
  if (scene === 'word-route' && y / size.height > 0.63 && y / size.height < 0.82 && w/size.width < 0.24 &&
      Number.isInteger(record.flowCount) && record.flowCount >= 3 && record.flowCount <= 5 &&
      record.phase >= 0 && record.phase <= 0.05 && record.duration >= 5 && record.duration <= 12) {
    const count = record.flowCount;
    const t = ((x + w / 2) / size.width - 0.125) / 0.75;
    const node = Math.max(0, Math.min(count-1, Math.round(t*(count-1))));
    const arrive = (arrivalTime(node, count) - record.phase) * record.duration;
    return [Math.max(400, Math.round(1000 * arrive - 470)), 'rise', 570];
  }
  if (scene === 'word-orbit' && !i) return [90,'wipe',1100];
  if (!i) return [95,'rise',790];
  return [Math.min(2200, 630 + 380 * (i-1)), 'fade', 810];
}
