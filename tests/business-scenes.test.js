import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {draftFromWord,extractWordStory,sha256} from '../src/story/document.js';
import {composeGeneric,planMotion} from '../src/story/editorial.js';
import {genericPage} from '../src/story/layout.js';
import {comparisonSeries,chartChoices,comparisonLayout,comparisonMatches} from '../src/story/comparison.js';
import {pickMotion} from '../src/story/direction.js';
import {directedScene} from '../src/story/visuals.js';

const sample=await extractWordStory(await readFile(new URL('../examples/dispatch/dispatch.docx',import.meta.url)));
const plan=()=>planMotion(draftFromWord(sample),sample);
const compose=draft=>composeGeneric(draft,{records:draft.pages.map(()=>({asset:null,more:[]})),warnings:[]});
const table=(head,metric,labels,amounts)=>[[head,metric],...labels.map((s,i)=>[s,String(amounts[i])])];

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
