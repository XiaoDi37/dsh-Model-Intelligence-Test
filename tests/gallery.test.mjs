import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {apply} from '../host.js';
let config={rev:7,models:[{id:'m1',name:'Demo',model:'svg',url:'https://invalid.test',secret:'secret-handle'}],questions:[{id:'q1',category:'Pelican',prompt:'Draw SVG',answer:'',rule:'exact',weight:1,format:'svg'}],tasks:[]};
const run=(id,at,rows)=>({id,at,task:'t1',name:'Hourly',params:{temperature:0},questions:structuredClone(config.questions),rows,stats:[{id:'m1',identity:'config-a',label:'Demo / svg',score:null,count:rows.length,ok:rows.filter(x=>!x.error).length}]});
const good={model:'m1',q:'q1',i:1,raw:'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',ms:40,tokens:20,score:null};
const tables={runs:new Map([['r1',run('r1',1000,[good,{...good,i:2}])],['r2',run('r2',3601000,[{...good,error:'HTTP 429',raw:undefined}])]]),assets:new Map(),reviews:new Map(),visual_reviews:new Map()};
let spec,handler,failDelete=false;const disposers=[];
const ctx={storageDomain:{async open(s){spec=s;return {global:{get:()=>structuredClone(config),async set(x){config=structuredClone(x)}},table(name){const table=tables[name];return {get:id=>structuredClone(table.get(id)),entries:()=>table.entries(),async put(id,v){s.tables[name].valueSchema.parse(v);table.set(id,structuredClone(v))},async delete(id){if(failDelete)throw Error('simulated storage failure');return table.delete(id)}}},async close(){}}}},credentials:{async readRecord(){throw Error('Credentials must never be read in gallery tests')}},webServer:{register(x){handler=x.handler;return()=>{}}},effect(f){disposers.push(f())}};
await apply(ctx);
async function api(input,success=true,principal='owner'){let status=200,body='';const req=Readable.from([JSON.stringify(input)]);req.method='POST';req.headers={'x-model-monitor':'1'};const res={setHeader(){},writeHead(n){status=n},set statusCode(n){status=n},end(v){body=v}};await handler(req,res,{principal:{kind:principal}});const data=JSON.parse(body);if(principal!=='owner')assert.equal(status,403);else if(success)assert.equal(status,200,JSON.stringify(data));else assert.equal(status,400);return data}
try{
assert.ok(spec.tables.assets&&spec.tables.reviews);
 let g=await api({op:'gallery',data:{task:'t1',question:'q1',from:0,to:4000000,cursor:0,limit:1,order:'asc'}});assert.equal(g.total,3);assert.equal(g.items.length,1);assert.equal(g.nextCursor,1);assert.equal(g.reference,null);
  const item=g.items[0];assert.equal(item.score,null);assert.equal(item.reason,'');g=await api({op:'gallery',data:{from:0,to:4000000,cursor:1,limit:48,order:'asc'}});assert.equal(g.items.length,2);assert.equal(g.items[1].error,'HTTP 429');assert.equal(g.nextCursor,null);
  const graded={...tables.runs.get('r1'),rows:[{...good,score:100,reason:'Exact answer match'}]};tables.runs.set('graded',graded);const gradedItems=(await api({op:'gallery',data:{question:'q1',from:0,to:4000000}})).items;assert.ok(gradedItems.some(a=>a.score===100&&a.reason==='Exact answer match'),'gallery retains actual text score and reason');tables.runs.delete('graded');
 g=await api({op:'gallery',data:{from:0,to:4000000,limit:1}});assert.equal(g.items[0].run,'r2','default first page must be newest');assert.equal(g.items[0].fullyFailed,true);assert.equal(g.matchedTotal,3);assert.equal(g.failedTotal,1);
 g=await api({op:'gallery',data:{from:0,to:4000000,status:'hide'}});assert.equal(g.total,2);assert.ok(g.items.every(a=>!a.error));assert.equal(g.matchedTotal,3);assert.equal(g.failedTotal,1);
  g=await api({op:'gallery',data:{from:0,to:4000000,status:'only'}});assert.equal(g.total,1);assert.equal(g.items[0].run,'r2');
  const allFailure=await api({op:'gallery',data:{from:2000,to:4000000,status:'hide'}});assert.equal(allFailure.total,0);assert.equal(allFailure.matchedTotal,1);assert.equal(allFailure.failedTotal,1);assert.equal(allFailure.nextCursor,null,'fully hidden results need an honest empty-state count');
  const noFailure=await api({op:'gallery',data:{from:0,to:2000,status:'only'}});assert.equal(noFailure.total,0);assert.equal(noFailure.matchedTotal,2);assert.equal(noFailure.failedTotal,0);
assert.equal((await api({op:'gallery',data:{model:'missing',from:0,to:4000000}})).total,0);
 await api({op:'gallery',data:{from:100,to:0}},false);await api({op:'gallery',data:{from:0,to:4000000,limit:49}},false);
 await api({op:'gallery',data:{status:'nonsense'}},false);await api({op:'gallery',data:{order:'random'}},false);
const realNow=Date.now;const snapshot=new Map(tables.runs);
 try{tables.runs.clear();for(let i=1;i<=3;i++)tables.runs.set('clock'+i,run('clock'+i,i,[good]));Date.now=()=>86400001;const first=await api({op:'gallery',data:{limit:1}});assert.equal(first.items[0].at,3);Date.now=()=>86400002;const second=await api({op:'gallery',data:{limit:1,cursor:first.nextCursor,from:first.from,to:first.to}});assert.equal(second.items[0].at,2,'fixed window must not skip rows on subsequent pages')}finally{Date.now=realNow;tables.runs.clear();for(const [id,r] of snapshot)tables.runs.set(id,r)}
 try{
  tables.runs.clear();for(let i=1;i<=130;i++)tables.runs.set('page'+i,run('page'+i,i,[i%2?good:{...good,error:'超时或中断',raw:undefined}]));
  for(const status of ['all','hide','only']){let cursor=0,items=[];do{const page=await api({op:'gallery',data:{status,from:0,to:1000,cursor,limit:48}});assert.equal(page.matchedTotal,130);assert.equal(page.failedTotal,65);assert.equal(page.total,status==='all'?130:65);items.push(...page.items);cursor=page.nextCursor}while(cursor!=null);assert.equal(items.length,status==='all'?130:65);assert.equal(new Set(items.map(a=>a.id)).size,items.length);assert.equal(items[0].at,status==='hide'?129:130);for(let i=1;i<items.length;i++)assert.ok(items[i-1].at>=items[i].at);assert.ok(items.every(a=>status==='all'||(status==='only'?!!a.error:!a.error)))}
  const sameA=run('sameA',200,[good,{...good,i:2}]),sameB=run('sameB',200,[good]);tables.runs.set(sameA.id,sameA);tables.runs.set(sameB.id,sameB);const first=await api({op:'gallery',data:{from:200,to:200,limit:1}}),second=await api({op:'gallery',data:{from:200,to:200,limit:1,cursor:1}});assert.notEqual(first.items[0].id,second.items[0].id,'equal timestamps need stable distinct pagination');
 }finally{tables.runs.clear();for(const [id,r] of snapshot)tables.runs.set(id,r)}
const before=structuredClone([...tables.runs]);
const svg='<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>';const dataUrl='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
let s=await api({op:'save',kind:'questions',id:'q1',rev:7,data:{...config.questions[0],referenceUpload:{name:'100.svg',dataUrl}}});
const reference=s.questions[0].reference;assert.ok(reference.id);assert.equal(reference.dataUrl,undefined);assert.equal(JSON.stringify(s).includes('base64'),false);assert.equal(JSON.stringify(s).includes('secret-handle'),false);
assert.equal((await api({op:'asset',id:reference.id})).dataUrl,dataUrl);
g=await api({op:'gallery',data:{question:'q1',from:0,to:4000000}});assert.equal(g.reference.id,reference.id);
const review={run:item.run,model:item.model,question:item.q.id,sample:item.i,score:92.5,note:'Beak anatomy',referenceId:reference.id,expectedRevision:0};
let saved=await api({op:'review',id:item.id,data:review});assert.equal(saved.score,92.5);assert.equal(saved.revision,1);
await api({op:'review',id:item.id,data:review},false);await api({op:'review',id:item.id,data:{...review,score:101,expectedRevision:1}},false);await api({op:'review',id:item.id,data:{...review,note:'x'.repeat(1001),expectedRevision:1}},false);
 assert.equal((await api({op:'gallery',data:{question:'q1',from:0,to:4000000}})).items.find(a=>a.id===item.id).review.score,92.5);
assert.deepEqual([...tables.runs],before,'manual review must not alter archived automatic scores or raw outputs');
s=await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],answer:'changed text'}});assert.equal(s.questions[0].reference.id,reference.id,'keep image on text-only edits');
const fail=await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],referenceUpload:{name:'bad.svg',dataUrl:'data:image/svg+xml;base64,'+Buffer.from('<!DOCTYPE svg><svg/>').toString('base64')}}},false);assert.ok(fail.error);
await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],referenceUpload:{name:'bad.png',dataUrl:'data:image/png;base64,'+Buffer.from('not png').toString('base64')}}},false);
await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],referenceUpload:{name:'big.svg',dataUrl:'data:image/svg+xml;base64,'+Buffer.alloc(2097153,32).toString('base64')}}},false);
s=await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],referenceUpload:{name:'new.svg',dataUrl}}});assert.notEqual(s.questions[0].reference.id,reference.id);assert.equal((await api({op:'asset',id:reference.id})).dataUrl,dataUrl,'old reference remains available for provenance');
await api({op:'review',id:item.id,data:{...review,expectedRevision:1}},false);
s=await api({op:'save',kind:'questions',id:'q1',rev:config.rev,data:{...config.questions[0],clearReference:true}});assert.equal(s.questions[0].reference,undefined);
const cleared=await api({op:'review',id:item.id,data:{...review,score:null,expectedRevision:1}});assert.equal(cleared.score,null);assert.equal(cleared.revision,2);
 await api({op:'review',id:item.id,data:{...review,referenceId:null,expectedRevision:1}},false);
 const configBeforeDelete=structuredClone(config),successBefore=structuredClone(tables.runs.get('r1')),assetsBefore=structuredClone([...tables.assets]),reviewsBefore=structuredClone([...tables.reviews]);
  const mixed=run('mixed',100,[good,{...good,i:2,error:'超时或中断',raw:undefined}]),empty=run('empty',100,[]);tables.runs.set('mixed',mixed);tables.runs.set('empty',empty);
  const mixedVisible=await api({op:'gallery',data:{from:100,to:100,status:'hide'}}),mixedFailed=await api({op:'gallery',data:{from:100,to:100,status:'only'}});assert.equal(mixedVisible.total,1);assert.equal(mixedVisible.items[0].fullyFailed,false);assert.equal(mixedFailed.total,1);assert.equal(mixedFailed.items[0].fullyFailed,false);assert.equal(mixedFailed.failedTotal,1);assert.deepEqual(tables.runs.get('mixed'),mixed,'view filters must not mutate mixed records');
  const status=await api({op:'state'});assert.equal(status.history.find(r=>r.id==='r2').fullyFailed,true);assert.equal(status.history.find(r=>r.id==='mixed').fullyFailed,false);
  await api({op:'deleteFailedRun',id:'r2'},false,'guest');assert.equal(tables.runs.has('r2'),true,'non-owner must not delete history');
  await api({op:'deleteFailedRun',id:'r1'},false);await api({op:'deleteFailedRun',id:'mixed'},false);await api({op:'deleteFailedRun',id:'empty'},false);await api({op:'deleteFailedRun',id:'missing'},false);
  failDelete=true;await api({op:'deleteFailedRun',id:'r2'},false);failDelete=false;assert.equal(tables.runs.has('r2'),true,'storage failure must not claim success or remove data');
 const afterDelete=await api({op:'deleteFailedRun',id:'r2'});assert.equal(tables.runs.has('r2'),false);assert.ok(!afterDelete.history.some(r=>r.id==='r2'));await api({op:'detail',id:'r2'},false);await api({op:'deleteFailedRun',id:'r2'},false);assert.deepEqual(config,configBeforeDelete,'deleting failed history must not mutate tasks/schedule/models/questions/rev');assert.deepEqual(tables.runs.get('r1'),successBefore);assert.deepEqual(tables.runs.get('mixed'),mixed);assert.deepEqual([...tables.assets],assetsBefore);assert.deepEqual([...tables.reviews],reviewsBefore);
 tables.runs.delete('mixed');tables.runs.delete('empty');
const recreated=await api({op:'review',id:item.id,data:{...review,referenceId:null,expectedRevision:2}});assert.equal(recreated.revision,3);
await api({op:'review',id:item.id,data:{...review,referenceId:null,expectedRevision:1}},false);
if(process.argv.includes('--existing-history')){
 const dir=path.join(process.env.DSH_HOME,'storages','modelmonitor659b','runs');tables.runs.clear();let successful=0;
 for(const file of await readdir(dir)){if(!file.endsWith('.json'))continue;const {record}=JSON.parse(await readFile(path.join(dir,file),'utf8'));tables.runs.set(record.id,record);successful+=record.rows.filter(a=>a.raw&&!a.error).length}
  const existing=await api({op:'gallery',data:{from:0,to:8640000000000000,limit:48}});assert.ok(existing.total>0);assert.ok(existing.items.some(a=>a.raw&&!a.error));assert.ok(existing.items.some(a=>a.error));
  const newest=Math.max(...[...tables.runs.values()].map(r=>r.at));assert.equal(existing.items[0].at,newest);const visible=await api({op:'gallery',data:{status:'hide',from:0,to:8640000000000000,limit:48}});assert.ok(visible.items.every(a=>!a.error));assert.equal(visible.total,successful);assert.equal(visible.failedTotal,existing.failedTotal);
 console.log('PASS read-only existing history: '+tables.runs.size+' runs, '+successful+' successful outputs, '+existing.total+' gallery samples.');
}
 console.log('PASS: newest-first pagination across 130 samples; hide/all/only filtering before pagination; fully-failed-only deletion; mixed/success protection; unchanged config/schedule/assets/reviews; reference and review regressions; state privacy; no supplier/credential access.');
}finally{for(const dispose of disposers.reverse())if(typeof dispose==='function')await dispose()}
