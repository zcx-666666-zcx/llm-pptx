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

export const chartKinds = ['trend','share','funnel','bars'];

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
  const data=comparisonSeries(rows);
  if (!data || !bounds || data.column!==record.series?.column || data.metric!==record.series.metric ||
      (record.series.labels && (data.labelHeader!==record.series.labelHeader || data.percent!==record.series.percent ||
       (record.scene && record.scene!=='word-bars' && JSON.stringify(data.labels)!==JSON.stringify(record.series.labels)))) ||
      JSON.stringify(data.values)!==JSON.stringify(record.series.values)) return false;
  const {table}=comparisonLayout(data.values.length,record.scene?.replace(/^word-/,''));
  return ['x','y','w','h'].every(k=>{
    const scale=(k==='x'||k==='w') ? 1280/size.width : 720/size.height;
    return Math.abs(bounds[k]*scale-table[k])<1.0;
  });
}
