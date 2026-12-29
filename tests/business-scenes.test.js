import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {draftFromWord,extractWordStory,sha256} from '../src/story/document.js';
import {composeGeneric,planMotion} from '../src/story/editorial.js';
import {genericPage} from '../src/story/layout.js';
import {comparisonSeries,chartChoices,comparisonLayout,comparisonMatches} from '../src/story/comparison.js';
import {pickMotion,sceneCue} from '../src/story/direction.js';
import {directedScene} from '../src/story/visuals.js';
import {generatedArt,artworkPlan} from '../src/story/artwork.js';
import {fileURLToPath} from 'node:url';

const sample=await extractWordStory(await readFile(new URL('../examples/dispatch/dispatch.docx',import.meta.url)));
const plan=()=>planMotion(draftFromWord(sample),sample);
const compose=draft=>composeGeneric(draft,{records:draft.pages.map(()=>({asset:null,more:[]})),warnings:[]});
const table=(head,metric,labels,amounts)=>[[head,metric],...labels.map((s,i)=>[s,String(amounts[i])])];

test('poster refresh never edits a shared image, a second use of the same id, or a changed poster',async t=>{
  const {replacePosters,alignedRows}=await import('../src/story/rechart.js');
  const {NS,parseXml,loadPackage}=await import('../src/package.js');
  const {default:JSZip}=await import('jszip');
  const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const path=await import('node:path');
  const dir=await mkdtemp(path.join(tmpdir(),'slides-data-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const part='ppt/media/p1.jpg',file='ppt/slides/slide1.xml';
  const bytes=new JSZip(),rel=`<Relationships xmlns="${NS.rel}"><Relationship Id="rId1" Target="../media/p1.jpg" Type="${NS.r}/image"/></Relationships>`;
  const slide=n=>`<p:sld xmlns:p="${NS.p}" xmlns:a="${NS.a}" xmlns:r="${NS.r}">${'<a:blip r:embed="rId1"/>'.repeat(n)}</p:sld>`;
  const note='ppt/notesSlides/notesSlide1.xml';
  const oldTime=new Date('2024-03-17T04:05:06Z');
  bytes.file(part,'original',{date:oldTime,createFolders:false}).file(file,slide(1)).file(note,'<notes/>').file('ppt/slides/_rels/slide1.xml.rels',rel);
  const record={page:1,sha256:sha256('original')};
  const change=async()=>replacePosters(await bytes.generateAsync({type:'nodebuffer'}),
    [{part,file,record}],dir,[{sha256:sha256('replacement')}]);
  await writeFile(path.join(dir,'01.jpg'),'replacement');
  const after=await loadPackage(await change());
  assert.equal(await after.file(part).async('string'),'replacement');
  assert.equal(after.file(part).date.toISOString(),oldTime.toISOString());
  assert(!after.files['ppt/media/']);
  assert.equal(await after.file(note).async('string'),'<notes/>');
  assert.equal(await after.file(file).async('string'),slide(1));
  bytes.file(file,slide(2));await assert.rejects(change(),/重复引用/);
  bytes.file(file,slide(1)).file('ppt/slides/_rels/slide2.xml.rels',rel);
  await assert.rejects(change(),/其他对象/);
  bytes.remove('ppt/slides/_rels/slide2.xml.rels');
  bytes.file(part,'different');await assert.rejects(change(),/底图/);
  const aligned=(a,h)=>alignedRows(parseXml(`<a:tbl xmlns:a="${NS.a}">${[h,100,100,100].map(n=>`<a:tr h="${n}"><a:tc ${a}/></a:tr>`).join('')}</a:tbl>`),{h:400});
  assert(aligned('',100));
  assert(!aligned('',115));
  assert(!aligned('gridSpan="2"',100));
  assert(!aligned('vMerge="true"',100));
});

const chairs=[['区域','改造前（座）','改造后（座）'],['一楼','6','18'],['二楼','18','6'],['三楼','2','2']];
const agenda=[['活动','开始时间','结束时间'],['阅读','18:00','18:30'],['自习','18:40','19:40'],['整理','19:40','20:00']];
test('agenda dial follows the original hour and the gap even on a seek',async()=>{
  const {agendaTime}=await import('../src/story/charts.js');
  const page=tablePage(agenda),s=page.series;
  assert.equal(page.dial,true);
  for(const [t,minute,row] of [[0,1080,0],[.25,1110,-1],[.3,1116,-1],[1/3,1120,1],[5/6,1180,2],[.9999,1199,2]]){
    const at=agendaTime(s,t);
    assert.equal(Math.floor(at.minute),minute);
    assert.equal(at.row,row);
  }
  const draw=await directedScene(page,{},null,1);
  const face=t=>sha256(draw(t).getContext('2d').getImageData(900,246,134,49).data);
  assert.notEqual(face(.2),face(.3));
  assert.equal(face(.2),face(.2));
});

test('the reading room drawing stays below short supported copy and off the editable plate photo',async()=>{
  const {readingPlate,photoScene}=await import('../src/story/canvas.js');
  const p={id:2,variant:'plate',theme:'warm',title:'给窗边的读者留盏灯',body:'沿窗放一排单人桌，书架退到墙边。'};
  assert(readingPlate(p));
  for(const patch of [{variant:'left'},{caption:'图片说明'},{theme:'standard'},{body:'市场销量逐月上升。'},
    {body:'不放阅读桌，也没有书架或书桌。'},{body:p.body.repeat(4)}])assert(!readingPlate({...p,...patch}));
  const draw=await photoScene({...p,vignette:'reading'},null,.5);
  const sample=t=>Buffer.from(draw(t).data()),a=sample(.03),b=sample(.47);
  let n=0;
  for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]){
    const x=(i/4)%640, y=Math.floor(i/4/640);
    assert(x>=30 && x<290 && y>=211 && y<341);
    n++;
  }
  assert(n>360);
  assert.equal(sha256(a),sha256(sample(1.03)));
});
function tablePage(rows) {
  const p={id:2,title:'场地使用',kind:'content',tables:[rows],blocks:[1],pictures:[],notes:'',body:''};
  p.motion=pickMotion(p,'场地使用');
  return compose({pages:[{...p,id:1,kind:'cover',tables:[],motion:{kind:'photo'}},p],warnings:[]}).pages[1];
}
test('pair and agenda pages keep native tables and reject stale geometries, labels, values and times', async()=>{
  for(const [rows,kind] of [[chairs,'paired'],[agenda,'agenda']]){
    assert.deepEqual(chartChoices(rows),[kind]);
    const page=tablePage(rows);
    assert.equal(page.variant,kind);
    const {elements}=genericPage(page,{});
    const grid=elements.find(e=>e.type==='table');
    assert.deepEqual(grid.rows.map(r=>r.map(c=>c.text)),rows);
    const [time,,len]=sceneCue({scene:page.scene,record:page},{type:'sp',bounds:{x:800,y:258,w:160}},3,{width:1280,height:720});
    assert(time+len<=650,'labels should appear before the focus leaves a short opening interval');
    const size={width:1280,height:720};
    assert.ok(comparisonMatches(page,rows,grid,size));
    assert.equal(comparisonMatches(page,rows,{...grid,x:grid.x+5},size),false);
    for(const [i,j,v] of [[0,0,'团队'],[1,0,'二号'],[1,1,kind==='paired'?'7':'18:01'],[3,2,kind==='paired'?'3':'20:01']]){
      const edited=structuredClone(rows);edited[i][j]=v;
      assert.equal(comparisonMatches(page,edited,grid,size),false);
    }
    const draw=await directedScene(page,{},null,.5);
    const frames=[.08,.15,.36,.71,.08].map(t=>sha256(draw(t).data()));
    assert.equal(new Set(frames).size,4);
    assert.equal(frames[0],frames.at(-1));
  }
});

test('only explicit metric pairs with matching units or ordered same-day times can animate',()=>{
  const change=(r,i,j,v)=>{const a=structuredClone(r);a[i][j]=v;return a;};
  const headed=(r,...head)=>[head,...r.slice(1)];
  for(const cols of [['Team','Before (kg)','After (kg)'],['部门','计划（万元）','实际（万元）'],['批次','目标通过率','实际通过率']]){
    assert.deepEqual(chartChoices(headed(chairs,...cols)),['paired']);
  }
  assert.deepEqual(chartChoices(headed(agenda,'Session','Start','End')),['agenda']);
  for(const rows of [
    change(chairs,0,2,'改造后（人）'),change(chairs,2,2,'6%'),change(chairs,1,1,''),
    change(chairs,1,1,'-1'),change(chairs,1,1,'06'),change(chairs,2,0,'一楼'),
    change(chairs,3,0,'合计'),headed(chairs,'区域','目标编号','实际编号'),
    headed(chairs,'区域','收入（元）','成本（元）'),headed(chairs,'区域','目标','实际'),
    change(agenda,2,1,'18:29'),change(agenda,2,1,'18:60'),change(agenda,3,2,'01:30'),
    change(agenda,1,2,'18:00'),change(agenda,1,1,'8pm'),change(agenda,2,0,'整理'),
    change(agenda,0,2,'集合时间'),change(agenda,3,2,'24:30'),[...agenda,['更多','21:00']]
  ])assert.deepEqual(chartChoices(rows),[],JSON.stringify(rows));
});

test('a regular Word case keeps its numbered flow, three original pictures and a distinct warm treatment',async()=>{
  const root=new URL('../examples/night/',import.meta.url);
  const src=await extractWordStory(await readFile(new URL('night.docx',root)));
  const draft=planMotion(draftFromWord(src),src);
  assert.deepEqual(draft.pages.map(p=>p.motion.kind),['photo','photo','paired','route','agenda','bars','photo']);
  assert.deepEqual(draft.pages[3].flow,['领取借阅卡','挑选图书','登记借阅','归还图书']);
  assert.deepEqual(artworkPlan(draft).tasks.map(p=>p.page),[1,2,7]);
  const art=await generatedArt(draft,fileURLToPath(new URL('illustrations',root)));
  assert.equal(art.warnings.length,0);
  for(const page of compose(draft).pages.slice(2,6)){
    const std=await directedScene(page,{},null,.5);
    const warm=await directedScene({...page,theme:'warm'}, {},null,.5);
    const a=sha256(warm(.23).data());
    assert.notEqual(a,sha256(std(.23).data()),page.variant);
    const frames=[.20,.34,.48,.61,.75].map(t=>sha256(warm(t).data()));
    assert.equal(new Set(frames).size,5,page.variant);
    assert.equal(a,sha256(warm(.23).data()),page.variant);
  }
});

test('an unreviewed local dispatch brief tells a complete seven-part story without stock art',async()=>{
 const pages=compose(plan()).pages;
 assert.deepEqual(pages.map(p=>p.motion.kind),['conveyor','route','trend','share','funnel','bars','conveyor']);
 for (const page of pages) {
   const {elements}=genericPage(page,{asset:null,more:[]});
   assert(elements.some(e=>e.type==='text'));
   if(page.series) assert.equal(elements.filter(e=>e.type==='table').length,1);
   const scene=await directedScene(page,{},null,0.45);
   const paint=t=>sha256(scene(t).data());
   const hashes=[0.07,0.39,0.73].map(paint);
   assert.equal(new Set(hashes).size,3,page.variant);
   assert.equal(paint(0.39),hashes[1],page.variant);
 }
});

test('only unambiguous date spacing, shares of one whole and sequential throughputs change chart type',()=>{
 const kinds=(...args)=>chartChoices(table(...args));
 assert.deepEqual(kinds('周次','订单量（件）',['第1周','第2周','第3周'],[10,3,20]),['trend','bars']);
 assert.deepEqual(kinds('年份','收入（元）',['2024','2025','2026'],[10,30,20]),['trend','bars']);
 for (const labels of [['第3周','第2周','第1周'],['第1周','第2周','第4周'],['周一','周二','周三'],['小李','小赵','小周']])
   assert.deepEqual(kinds('周次','订单量（件）',labels,[10,3,20]),['bars']);
 const names=['甲','乙','丙'];
 assert.deepEqual(kinds('部门','占比',names,['60%','30%','10%']),['share','bars']);
 for(const values of [['60%','30%','8%'],['60%','30%','15%'],[60,30,10]])
   assert.deepEqual(kinds('部门','占比',names,values),['bars']);
 assert.deepEqual(kinds('部门','完成率',names,['60%','30%','10%']),['bars']);
 assert.deepEqual(kinds('环节','通过人数',names,[38,32,21]),['funnel','bars']);
 assert.deepEqual(kinds('环节','通过人数',names,[38,32,44]),['bars']);
 assert.deepEqual(kinds('部门','通过人数',names,[38,32,21]),['bars']);
 assert.deepEqual(kinds('环节','费用（元）',names,[38,32,21]),['bars']);
});

test('source data guards include row labels, header, percent notation and geometry',()=>{
 const rows=table('部门','占比',['甲','乙','丙'],['60%','30%','10%']);
 const record={scene:'word-share',series:comparisonSeries(rows)};
 const {table:bounds}=comparisonLayout(3,'share'), size={width:1280,height:720};
 assert(comparisonMatches(record,rows,bounds,size));
 for(const [i,j,v] of [[0,0,'团队'],[2,0,'丁'],[2,1,'28%'],[1,1,'60']]){
   const altered=structuredClone(rows);altered[i][j]=v;
   assert.equal(comparisonMatches(record,altered,bounds,size),false);
 }
 assert.equal(comparisonMatches(record,rows,{...bounds,x:24},size),false);
});

test('the trend polyline is drawn over the editable dates, never behind the table',async()=>{
 const page=compose(plan()).pages[2];
 const c=(await directedScene(page,{},null,1))(0.54);
 const {base,end,table}=comparisonLayout(6,'trend'),context=c.getContext('2d');
 const strong=(x,w)=>{
   const data=context.getImageData(x,318,w,250).data;
   let count=0;
   for (let i=0;i<data.length;i+=4) if(Math.min(data[i],data[i+1],data[i+2])<127)count++;
   return count;
 };
 assert(strong(base,end-base)>1100);
 assert.equal(strong(table.x,table.w),0);
});

test('refresh accepts changed cells only in the same native chart and flags superseded claims',async()=>{
  const {chartUpdate}=await import('../src/story/rechart.js');
  const size={width:1280,height:720};
  for(const [rows,kind,i,j,v] of [
    [chairs,'paired',1,2,'24'],[agenda,'agenda',2,1,'18:45'],
    [table('部门','人数',['北','中','南'],[7,3,10]),'bars',1,1,'5'],
    [table('年份','人数',['2022','2023','2024'],[42,16,34]),'trend',1,1,'55'],
    [table('阶段','剩余人数',['初选','复审','定稿'],[40,25,10]),'funnel',2,1,'16']
  ]){
    const page=tablePage(rows);
    assert.equal(page.variant,kind);
    const grid=comparisonLayout(rows.length-1,kind).table;
    const edited=structuredClone(rows);edited[i][j]=v;
    const legends=kind==='agenda'?[rows[1][1],rows.at(-1)[2]]:kind==='paired'?rows[0].slice(1):
      [rows[0][1],...(kind==='trend'?rows.slice(1).map(r=>r[0]):[])];
    const objects=legends.map(text=>({type:'sp',text}));
    const update=(r=edited,box=grid,more=[])=>chartUpdate(page,r,box,size,objects.concat(more));
    const x=update();
    assert.equal(x.changes.length,1);
    assert.equal(x.changes[0].row,i+1);
    assert.equal(x.changes[0].column,j+1);
    assert.equal(x.changes[0].to,v);
    assert(comparisonMatches({...page,series:x.series},edited,grid,size));
    assert(!comparisonMatches(page,edited,grid,size));
    assert.throws(()=>update(rows),/没有数值变化/);
    assert.throws(()=>update(edited,{...grid,y:grid.y+3}),/位置/);
    assert.throws(()=>update(edited,grid,[{type:'sp',text:'原说法是 '+rows[i][j]+'。'}]),/文字/);
    if(kind==='paired')assert.throws(()=>update(edited,grid,[{type:'sp',text:'一楼 18.0 座。'}]),/文字/);
    const relabel=structuredClone(edited);relabel[1][0]='其他地区';
    assert.throws(()=>update(relabel),/行名/);
    const unit=structuredClone(edited);unit[0][1]='金额（元）';
    assert.throws(()=>update(unit),/表头|单位|图表/);
    assert.throws(()=>chartUpdate(page,edited,grid,size,[]),/图例|标签/);
  }
  const share=table('方向','占比',['南','西','北'],['50%','30%','20%']);
  const edited=structuredClone(share),page=tablePage(share);
  const change=()=>chartUpdate(page,edited,comparisonLayout(3,'share').table,size,
    [{type:'sp',text:'占比'},{type:'sp',text:'100%'}]);
  edited[1][1]='45%';
  assert.throws(change,/图表/);
  edited[2][1]='35%';assert.equal(change().changes.length,2);
});

test('workplace, science and energy diagrams need evidence, including negation',async()=>{
 const base={id:2,kind:'content',title:'工作原理',body:'',pictures:[],tables:[]};
 const examples=[
 ['conveyor','分拣站用传送带送来包裹，扫码门读取标签。'],
 ['solar','白天，太阳光照在光伏板上，产生电流，电缆将电力送往电网。'],
 ['circuit','闭合电路中，电池供电，开关闭合使灯泡点亮。'],
 ['water','水循环包括海水蒸发、水汽凝结成云、降水和地表径流。']
 ];
 for(const [name,evidence] of examples){
   assert.equal(pickMotion(base,evidence).kind,name);
   assert.equal(pickMotion(base,'不涉及'+evidence).kind,'photo');
   assert.throws(()=>pickMotion({...base,scene:name},'仅供参考'),/原文/);
   const paint=await directedScene({...base,variant:name},{},null,0.45);
   const shot=t=>sha256(paint(t).data());
   const images=[0.084,0.49,0.71].map(shot);
   assert.equal(new Set(images).size,3,name);assert.equal(shot(0.49),images[1]);
 }
 assert.equal(pickMotion(base,'月度电价构成，水循环一词只是标题。').kind,'photo');
});

test('chart legends must retain the actual metric and unit symbols of the table',async()=>{
  const {chartText}=await import('../src/story/rechart.js');
  const rows=table('楼层','面积 (m²)',['首层','二层','三层'],[23,41,52]);
  const series=comparisonSeries(rows);
  assert(series);
  const legends=text=>chartText('bars',series,rows,[{type:'sp',text}]);
  assert.deepEqual(legends('面积   (m²)'),[]);
  assert.throws(()=>legends('面积 (m2)'),/图例/);
});

test('inspection separates real numeric updates from unresolved legends, duplicate images and animation protection',async()=>{
  const {editPlan}=await import('../src/story/edits.js');
  const record={...tablePage(chairs),page:1};
  const rows=structuredClone(chairs);rows[1][2]='24';
  const changedTable={part:'ppt/media/1.jpg',record,rows,box:comparisonLayout(rows.length-1,'paired').table};
  const matches=[{page:1,changedTable},{page:2,preserved:'已有动画'}];
  const size={width:1280,height:720};
  const objects=rows[0].slice(1).map(text=>({type:'sp',text}));
  const plan={size,slides:[{number:1,objects},{number:2,objects:[]}]};
  const recipe={pages:[{id:1,scene:record.scene,series:record.series}]};
  const check=()=>editPlan(plan,matches,recipe);
  const report=check();
  assert.equal(report.next,'refresh');
  assert.equal(report.counts.cells,1);
  assert.equal(report.pages[0].cells[0].to,'24');
  assert.equal(report.pages[1].state,'animated');
  assert.equal(report.continuous,false);
  assert.equal(editPlan(plan,matches).next,'review');
  rows[1][0]='修改行名';
  assert.equal(check().next,'review');
  rows[1][0]=chairs[1][0];
  matches[1]={page:2,changedTable};
  plan.slides[1].objects=objects;
  assert.deepEqual(check().pages.map(p=>p.state),['review','review']);
});
