import {chartKinds,chartSeries,chartChoices} from './comparison.js';

// A graph gets the cells of the *saved* table. A physics exercise is offered
// only for the explicit symmetric two-leg calculation on a visible slide.
export function exploration(scene,text,table) {
  if(scene==='word-propagation') {
    const s=text.normalize('NFKC').replace(/\s+/gu,'');
    const speed=/每秒(?:30万|300000)(?:公里|千米)|(?:30万|300000)(?:公里|千米)\/秒/gu;
    const lengths=[...s.replace(speed,'').matchAll(/(?<![\d.])(\d+)(?:公里|千米|km)/giu)];
    if([...s.matchAll(speed)].length!==1 || !/光速/u.test(s) || /往返|反例|并非|不是|假设错误|[不未]计光速/u.test(s))return;
    const legs=s.match(/上行(?:和|、|与)下行各(?:走|为|是|传播)?(\d+)(?:公里|千米|km)/iu);
    const n=Number(legs?.[1]);
    if(!legs || !(n>=100 && n<=2000) || lengths.length!==1) return;
    const times=[...s.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)(?:毫秒|ms\b)/giu)];
    if(times.length!==1 || Math.abs(Number(times[0][1])-2*n/300)>.0500001)return;
    return {kind:'signal',km:n};
  }
  if(!table || !chartKinds.some(k=>scene==='word-'+k))return;
  const data=chartSeries(table.rows,scene.slice(5));
  if(!data||!chartChoices(table.rows).some(k=>scene==='word-'+k))return;
  if(data.kind==='agenda')return {kind:'compare',labels:data.labels,values:data.values,
    metric:'各项活动持续多久？',suffix:' 分钟',hint:'从结束时刻减去开始时刻。未排活动的时间不计入时长。'};
  if(data.kind==='paired')return {kind:'compare',paired:true,
    labels:data.labels.flatMap(s=>data.heading.map(h=>s+' · '+h)),
    values:data.left.flatMap((n,i)=>[n,data.values[i]]),points:data.percent,
    metric:data.heading.join(' 与 '),hint:'先选同一行的两个数值，也可以换行比较。'};
  return {kind:'compare',labels:data.labels,values:data.values,metric:data.metric,
    points:data.percent || /[%％]/u.test(data.metric)};
}

// The graph parser allows up to four decimal places. Subtract at that
// precision, including under small deltas between large measurements.
export function difference(model,a,b) {
  const scaled=i=>Math.round(model.values[i]*10000);
  const value=(scaled(b)-scaled(a))/10000;
  return (value>0?'+':value<0?'−':'')+Math.abs(value)+(model.points?' 个百分点':model.suffix||'');
}

// The paths are a time diagram. The second half can be longer than the
// first. The drawing deliberately makes no claims about physical altitude.
export function signalEstimate(up,down) {
  return {distance:up+down,ms:(up+down)/300,at:up/(up+down)};
}

export function mountExperiment(d,model,reduce) {
  const by=id=>d.querySelector('#'+id);
  const make=(type,s,parent)=>{
    const node=document.createElement(type);
    node.textContent=s;parent.append(node);return node;
  };
  const signal=model.kind==='signal';
  by('experimentTitle').textContent=signal?'信号要飞多久？':model.metric;
  by('experimentKind').textContent=signal?'空间传播 · 改动距离试一试':model.paired?'表中数值 · 比较两列':'表中数值 · 选择两行比较';
  by('experimentHint').textContent=signal?'只算上行与下行的传播时间。按光速约 30 万公里/秒估算，未计入排队、处理和地面网络。':(model.hint||'比较行减去基准行，条形从零起算。')+(model.points?'百分数之间的差以百分点表示。':model.suffix?'':'数值单位沿用原表。');
  const plot=by('experimentPlot'),controls=by('pair');
  plot.replaceChildren();controls.replaceChildren();
  const inputs=[];
  for(let i=0;i<2;i++){
    const group=make('label','',controls);
    make('span',signal?['上行','下行'][i]:model.paired?['基准值','比较值'][i]:['基准行','比较行'][i],group);
    const input=make(signal?'input':'select','',group);
    if(signal){
      input.type='range';input.min='100';input.max='2000';input.step='1';
    }else{
      for(const [j,s]of model.labels.entries())make('option',s,input).value=String(j);
    }
    const out=make('b','',group);
    input.oninput=()=>draw();
    inputs.push({input,out});
  }
  const lines=[];
  let track,led,space,sequence;
  if(signal){
    track=make('div','',plot);track.className='link';
    const diagram=make('div','',track);
    diagram.className='relay';
    // Fixed artwork, never an expression or string from the deck.
    diagram.innerHTML='<svg viewBox="0 0 88 52" aria-hidden="true"><g transform="rotate(-15 44 26)"><path d="M7 17h23v18H7zM58 17h23v18H58z" fill="#3677af"/><path d="M14 17v18m9-18v18m42-18v18m9-18v18M7 26h74M44 7v11"/><path d="M35 15h18v22H35z" fill="#e2ecf9"/><path d="M37 6q7 12 14 0M39 40h10" stroke="#ffbe79" stroke-width="3"/></g></svg>';
    space=diagram;
    led=make('span','',track);led.className='spark';
    const axis=make('div','',plot);axis.className='axis';
    make('span','发送',axis);make('span','接收',axis);
  }else{
    for(let i=0;i<2;i++){
      const line=make('div','',plot);line.className='pencil';
      const head=make('div','',line);head.className='axis';
      const name=make('span','',head),number=make('span','',head);
      const bar=make('div','',line),fill=make('div','',bar);
      lines.push({name,number,fill});
    }
  }
  function draw(){
    const [a,b]=inputs.map(c=>Number(c.input.value));
    const result=by('experimentValue'),formula=by('experimentFormula');
    if(signal){
      const step=signalEstimate(a,b),pos=100*step.at+'%';
      result.textContent='约 '+step.ms.toFixed(1)+' 毫秒';
      formula.textContent='（'+a+' + '+b+'）公里 ÷ 300 公里/毫秒';
      inputs[0].out.textContent=a+' 公里';inputs[1].out.textContent=b+' 公里';
      track.style.setProperty('--uplink',pos);
      space.style.left=pos;
      sequence?.cancel();
      if(reduce.matches)led.style.left=pos;
      else sequence=led.animate([{left:'0%',opacity:1},{left:'100%',opacity:1,offset:.84},
        {left:'100%',opacity:0}],{duration:Math.max(1000,step.ms*770),iterations:Infinity,easing:'linear'});
    }else{
      result.textContent=difference(model,a,b);
      const display=i=>model.values[i]+(model.points?'%':model.suffix||'');
      formula.textContent=display(b)+' − '+display(a);
      for(const [j,line] of lines.entries()){
        const n=j?b:a;
        line.name.textContent=model.labels[n];
        line.number.textContent=display(n);
        line.fill.style.width=(100*model.values[n]/Math.max(...model.values))+'%';
      }
    }
  }
  const reset=()=>{
    inputs[0].input.value=String(signal?model.km:0);
    inputs[1].input.value=String(signal?model.km:model.paired?1:model.values.length-1);
    draw();
  };
  by('experimentSwap').onclick=()=>{
    const [a,b]=inputs;
    [a.input.value,b.input.value]=[b.input.value,a.input.value];
    draw();
  };
  by('experimentReset').onclick=reset;
  reset();
  return ()=>{sequence?.cancel();by('experimentReset').onclick=null;by('experimentSwap').onclick=null;};
}
