// Use equal-height rows only. A plot next to the table must remain aligned
// in Office even when the text is shaped by a different font renderer.
const measurement = /人数|人次|数量|体积|面积|金额|费用|成本|收入|支出|销量|产量|容量|长度|距离|里程|高度|时长|时间差|速度|风速|功率|能耗|电量|流量|频率|比例|占比|比率|次数|件数|家数|总量|评分|产值|利润|温度|[（(](?:[%％]|.{1,7}(?:元|人|米|秒|时|瓦|吨|克|件|名|家|次|度|公里|天|km|kg|kwh|kw|ms|mb|gb))[\)）]|\b(?:count|amount|revenue|cost|speed|volume|sales|distance|power|duration|rate|height|length)\b/iu;
const nonMeasure = /编号|代码|编码|电话|序号|日期|年份|时间戳|邮编|排名|名次|标识|型号|\b(?:code|id|rank|year|date|zip|phone)\b/iu;
const numeral = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?%?$/u;
const normalize = text => text.normalize('NFKC').trim();
export function comparisonSeries(rows) {
  if (!Array.isArray(rows) || rows.length<4 || rows.length>7) return null;
  const [header,...body]=rows;
  if (!Array.isArray(header) || header.length<2 || header.length>4) return null;
  const max = Math.floor(26/header.length);
  if (rows.some(row=>!Array.isArray(row) || row.length!==header.length ||
      row.some(v=>typeof v!=='string' || !v.trim() || Array.from(v).length>max || /[\r\n]/.test(v)))) return null;
  const labels=body.map(row=>normalize(row[0]));
  if (new Set(labels).size!==labels.length || labels.some(s=>/^(?:小计|累计|合计|汇总|总数|总计|平均|全体|全部|total|average|sum)/iu.test(s))) return null;
  const columns=[];
  for (let i=1;i<header.length;i++) {
    const values=body.map(row=>normalize(row[i]));
    // A partially missing second measure is ambiguous too. Do not choose
    // the easy column just because one measurement is incomplete.
    if (!values.some(v=>/\d/u.test(v))) continue;
    if (!(measurement.test(header[i]) || /率|通过量|订单量|访问量|销量|订单数|\b(?:orders|share|percentage|users|visits)\b/iu.test(header[i])) ||
        nonMeasure.test(header[i]) || !values.every(v=>numeral.test(v))) return null;
    if (values.some(v=>v.endsWith('%')!==values[0].endsWith('%'))) return null;
    const parsed=values.map(v=>Number(v.replace(/%$/,'')));
    if (Math.max(...parsed)===0 || Math.max(...parsed)===Math.min(...parsed)) return null;
    columns.push({metric:header[i],column:i,values:parsed,labels,labelHeader:normalize(header[0]),percent:values[0].endsWith('%')});
  }
  return columns.length===1 ? columns[0] : null;
}

export const chartKinds = ['trend','share','funnel','bars','paired','agenda'];

// The two numeric columns must explicitly refer to the same measure. Match
// the unit verbatim (mW and MW differ), never by magnitude or column order.
const contrasts = [['改造前','改造后'],['调整前','调整后'],['优化前','优化后'],['实施前','实施后'],
  ['改进前','改进后'],['原有','现有'],['计划','实际'],['预算','实际'],['目标','实际'],
  ['上期','本期'],['去年','今年'],['before','after'],['plan','actual'],['target','actual'],['budget','actual']];
const units = /^(?:[%座人名家台次份件个本处项套张间辆吨米克秒时天度]|万?(?:元|人|人次|件|台|套|吨)|分钟|小时|千克|公里|千瓦|千瓦时|席|人次|座位|座位数|[kMGm]?(?:g|m|W|Wh|B|L)|km\/h|min|ms|USD|CNY|seats?|units?)$/u;
const clockValue = s => {
  const m = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/u);
  return m ? Number(m[1])*60+Number(m[2]) : NaN;
};

function explicitPair(rows) {
  if (!Array.isArray(rows) || rows.length<4 || rows.length>7 ||
      rows.some(r=>!Array.isArray(r) || r.length!==3 || r.some(s=>typeof s!=='string' || !s.trim() ||
          /[\r\n]/u.test(s) || Array.from(s).reduce((w,c)=>w+(/[\x00-\x7f]/.test(c)?1:2),0)>16))) return null;
  const [head,...data]=rows.map(r=>r.map(normalize));
  const labels=data.map(r=>r[0]);
  if (new Set(labels).size!==labels.length ||
      labels.some(s=>/^(?:小计|累计|合计|汇总|总数|总计|平均|全体|全部|total|average|sum)/iu.test(s))) return null;
  const [,a,b]=head;
  const original={labels,heading:rows[0].slice(1),raw:rows.map(r=>[...r])};
  if (/^(?:开始(?:时[间刻])?|起始时间|start(?: time)?)$/iu.test(a) &&
      /^(?:结束(?:时[间刻])?|截止时间|end(?: time)?|finish)$/iu.test(b)) {
    const starts=data.map(r=>clockValue(r[1])),ends=data.map(r=>clockValue(r[2]));
    if (!starts.every((s,i)=>s<ends[i] && (!i || ends[i-1]<=s))) return null;
    const zero=starts[0],span=ends.at(-1)-zero;
    const intervals=starts.map((s,i)=>[(s-zero)/span,(ends[i]-zero)/span]);
    // Subpixel segments and rows that could not be selected at 24 fps
    // belong in a normal table.
    if (intervals.some(([l,r])=>r-l<.025)) return null;
    return {...original,kind:'agenda',metric:'活动时长',intervals,starts,ends,
      values:ends.map((v,i)=>v-starts[i])};
  }
  const pair=contrasts.find(([x,y])=>a.toLowerCase().startsWith(x) && b.toLowerCase().startsWith(y));
  if (!pair) return null;
  const measure=a.slice(pair[0].length).trim();
  if (measure!==b.slice(pair[1].length).trim() || nonMeasure.test(measure)) return null;
  const m=measure.match(/^([^()]*?)(?:\(([^()]+)\))?$/u);
  if (!m || (m[2] && !units.test(m[2])) ||
      (m[1] && !measurement.test(m[1]) && !/率$|座位数$|订单量$|销量$|数$/u.test(m[1]))) return null;
  const numbers=data.flatMap(r=>r.slice(1));
  const percent=numbers[0].endsWith('%');
  if (!numbers.every(v=>numeral.test(v) && v.endsWith('%')===percent) ||
      (!measure && !percent) || (percent && (m[2] ? m[2]!=='%' : measure && !/率|占比|比例/u.test(measure)))) return null;
  const parse=v=>Number(v.replace(/%$/,''));
  const left=data.map(r=>parse(r[1])),right=data.map(r=>parse(r[2]));
  if (left.every((n,i)=>n===right[i])) return null;
  return {...original,kind:'paired',metric:measure||'%',percent:percent || m[2]==='%',left,values:right};
}

export function chartSeries(rows,kind) {
  if (kind!=='paired' && kind!=='agenda') return comparisonSeries(rows);
  const pair=explicitPair(rows);
  return pair?.kind===kind ? pair : null;
}

// A bare "48" under 到访人数 supports "48 人". It does not support "48 吨".
// Only literal units and the narrow count suffixes below supply evidence.
export function tableMeasures(rows) {
  const data=explicitPair(rows)||comparisonSeries(rows);
  if(!data || data.kind==='agenda')return '';
  const name=normalize(data.metric);
  const unit=data.percent?'%':name.match(/\(([^()]+)\)$/u)?.[1] ||
    (name.endsWith('人数')?'人':name.endsWith('人次')?'人次':'');
  if(!unit || !units.test(unit))return '';
  return [...(data.left||[]),...data.values].map(value=>value+unit).join('\n');
}

// Only consider explicit row-bound assertions. A mention of another time
// elsewhere in the paragraph is not a statement about this particular row.
export function mismatchedRows(rows,prose) {
  const data=explicitPair(rows)||comparisonSeries(rows);
  if(!data)return [];
  const parts=prose.filter(Boolean).flatMap(t=>normalize(t).replace(/\s+/gu,'').split(/[。；;！？!?\n]/u));
  const compact=s=>s.replace(/\s+/gu,'');
  const keys=data.labels.map(compact);
  return data.labels.filter((label,i)=>parts.some(part=>{
    const key=keys[i];
    const at=part.indexOf(key);
    if(at<0 || keys.some(k=>k.length>key.length && k.includes(key) && part.includes(k)))return false;
    const rest=part.slice(at+key.length).replace(/^[,:、]/u,'');
    if(data.kind==='agenda'){
      const m=rest.match(/^(?:时间)?(?:为|从|于)?(\d{1,2}:\d\d)(?:[-–—~至]|到)(\d{1,2}:\d\d)(?!\d)/u);
      return m&&(clockValue(m[1])!==data.starts[i]||clockValue(m[2])!==data.ends[i]);
    }
    if(data.kind==='paired'){
      const m=rest.match(/^(?:从|由)(\d+(?:\.\d+)?)([%\p{L}]{0,5}?)(增至|增加到|增到|升至|减至|减少到|降至|降到|变为|到|至)(\d+(?:\.\d+)?)(?![\d.])/u);
      if(!m || m[2]&&!normalize(data.metric).includes(m[2])&&!(m[2]==='%'&&data.percent))return false;
      const a=Number(m[1]),b=Number(m[4]);
      return a!==data.left[i]||b!==data.values[i]||(/^[增升]/u.test(m[3])&&b<=a)||(/^[减降]/u.test(m[3])&&b>=a);
    }
    const name=compact(normalize(data.metric));
    if(!rest.startsWith(name))return false;
    const m=rest.slice(name.length).match(/^(?:为|是|:|达|=)?(\d+(?:\.\d+)?)(?![\d.])/u);
    return m&&Number(m[1])!==data.values[i];
  }));
}

// Keep category bars for gaps, duplicates and mixed periods. Evenly spacing
// such observations along a time axis would change what the data means.
function consecutivePeriods(labels,header) {
  if (!/^(?:年|年度|年份|季度|季次|月|月份|周|周次|年月|日期|year|quarter|month|week)$/iu.test(header)) return false;
  const periods=labels.map(label=> {
    const month=label.match(/^(\d{4})[-/.](0?[1-9]|1[0-2])$/);
    if(month) return ['calendar', Number(month[1])*12+Number(month[2])];
    const m=label.match(/^(?:第|[QW])?(\d{1,4})(?:年|月|季度|周)?$/i);
    if(!m) return null;
    const n=Number(m[1]);
    if(n<1 || /月|month/iu.test(header) && n>12 || /季|quarter/iu.test(header) && n>4 ||
        /周|week/iu.test(header) && n>53 || /年|year/iu.test(header) && n<1000 ||
        /Q|季/iu.test(label) && !/季|quarter/iu.test(header) ||
        /W|周/iu.test(label) && !/周|week/iu.test(header) ||
        /月/u.test(label) && !/月|month/iu.test(header) || /年/u.test(label) && !/年|year/iu.test(header)) return null;
    return [label.replace(/\d+/,'#'),n];
  });
  const room=Math.min(120,426/(labels.length-1)-3);
  const fits=s=>Array.from(s).reduce((w,c)=>w+(/[\x00-\x7F]/.test(c)?11:18),0)<=room;
  return labels.every(fits) && periods.every((m,i)=>m && m[0]===periods[0][0] && m[1]===periods[0][1]+i);
}

export function chartChoices(rows) {
  const pair=explicitPair(rows);
  if (pair) return [pair.kind];
  const s=comparisonSeries(rows);
  if (!s) return [];
  const {metric,values,labels,labelHeader,percent}=s;
  if (consecutivePeriods(labels,labelHeader)) return ['trend','bars'];
  // A list of percentages can be a set of independent success rates.
  // A ring needs both an explicit share metric and a complete partition.
  const complete = values.every(n=>n>0) && Math.abs(values.reduce((a,b)=>a+b,0)-100)<1e-7;
  if (complete && (percent || /[%％]/u.test(metric)) && /占比|份额|构成比|\bshare\b/iu.test(metric)) return ['share','bars'];
  if (!percent && !/率|比|[%％]/u.test(metric) && /阶段|步骤|环节|\bstage\b/iu.test(labelHeader) &&
      /通过(?:量|人数|数量|订单)|转化(?:数|人数)|留存人数|剩余(?:量|人数)|\b(?:conversions|remaining users)\b/iu.test(metric) &&
      values.every((n,i)=>!i||n<=values[i-1])) return ['funnel','bars'];
  return ['bars'];
}

export function comparisonLayout(n,kind='bars') {
  if (!Number.isInteger(n) || n<3 || n>6) throw Error('逐行比较需要 3 至 6 行观测值');
  const rowHeight=Math.floor(364/(n+1));
  const table={x:72,y:243,w:610,h:rowHeight*(n+1)};
  if(kind==='share') Object.assign(table,{x:655,w:550});
  if(kind==='trend') Object.assign(table,{x:738,w:469});
  if(kind==='trend') return {table,rowHeight,base:78,end:641,centers:Array.from({length:n},(_,i)=>table.y+(i+1.5)*rowHeight)};
  return {table,rowHeight,base:736,end:1198,centers:Array.from({length:n},(_,i)=>table.y+(i+1.5)*rowHeight)};
}

// Protect against editing a value or reordering rows and accidentally
// displaying an old chart beside the newly saved numbers.
export function comparisonMatches(record, rows, bounds, size) {
  const kind=record.scene?.replace(/^word-/,''), data=chartSeries(rows,kind), old=record.series;
  if (!data || !bounds || !old || !(size?.width>0 && size?.height>0)) return false;
  if (data.kind) {
    if (Object.keys(data).some(k=>JSON.stringify(data[k])!==JSON.stringify(old[k]))) return false;
  } else if (data.column!==old.column || data.metric!==old.metric ||
      (old.labels && (data.labelHeader!==old.labelHeader || data.percent!==old.percent ||
       (record.scene && record.scene!=='word-bars' && JSON.stringify(data.labels)!==JSON.stringify(old.labels)))) ||
      JSON.stringify(data.values)!==JSON.stringify(old.values)) return false;
  const {table}=comparisonLayout(data.values.length,kind);
  return ['x','y','w','h'].every(k=>{
    const scale=(k==='x'||k==='w') ? 1280/size.width : 720/size.height;
    return Math.abs(bounds[k]*scale-table[k])<1.0;
  });
}
