import test from 'node:test'
import assert from 'node:assert/strict'
import { Worker } from 'node:worker_threads'
import { Readable } from 'node:stream'
import { apply } from '../lib/index.js'

const svg='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="48"><rect width="120" height="48" fill="white"/><text x="2" y="32" font-size="24">测试 HELLO</text></svg>'
test('published bundles render fixed-font PNG and complete host visual scoring without source dependencies',async()=>{
 const worker=new Worker(new URL('../lib/svg-render-worker.js',import.meta.url),{workerData:{svg},execArgv:[]})
 let timer
 const result=await new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('compiled render timeout')),10000);worker.once('message',resolve);worker.once('error',reject)}).finally(async()=>{clearTimeout(timer);await worker.terminate()})
 assert.equal(result.ok,true,result.error);const png=Buffer.from(result.png,'base64');assert.equal(png.readUInt32BE(0),0x89504e47);assert.equal(png.readUInt32BE(16),120)
 const q={id:'q',category:'SVG',format:'svg',prompt:'Draw SVG',answer:'',weight:1,reference:{id:'ref',name:'baseline.png',mime:'image/png'}}
 let config={rev:0,models:[],tasks:[],questions:[q]},handler
 const maps={runs:new Map([['r',{id:'r',task:'t',name:'Test',at:Date.now(),params:{},signature:'same',questions:[q],rows:[{model:'m',q:'q',i:1,raw:svg,score:null}],stats:[{id:'m',label:'Model',identity:'same-model',count:1,ok:1,score:null}]}]]),assets:new Map([['ref',{...q.reference,dataUrl:'data:image/png;base64,'+result.png}]]),reviews:new Map(),visual_reviews:new Map()}
 const effects=[]
 await apply({storageDomain:{open:async()=>({global:{get:()=>structuredClone(config),set:async v=>{config=structuredClone(v)}},table:name=>{const m=maps[name];assert.ok(m,name);return {get:id=>structuredClone(m.get(id)),entries:()=>[...m].map(([k,v])=>[k,structuredClone(v)]),put:async(id,v)=>m.set(id,structuredClone(v)),delete:async id=>m.delete(id)}},close:async()=>{}})},credentials:{readRecord:async()=>{throw new Error('No credential access in distribution test')}},webServer:{register:opts=>{handler=opts.handler;return()=>{}}},effect:fn=>effects.push(fn())})
 async function action(input){let body,status=200;const req=Readable.from([JSON.stringify(input)]);req.method='POST';req.headers={'x-model-monitor':'1'};const res={setHeader(){},writeHead:n=>{status=n},set statusCode(n){status=n},end:s=>{body=s}};await handler(req,res,{principal:{kind:'owner'}});assert.equal(status,200,body);return JSON.parse(body)}
 const originalFetch=globalThis.fetch;let calls=0
 globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,'https://fixture.invalid/v1/chat/completions');const b=JSON.parse(init.body);assert.equal(b.messages[1].content.filter(v=>v.type==='image_url').length,2);return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{"score":87,"reason":"Distribution fixture comparison"}'}}]}),{headers:{'content-type':'application/json'}})}
 try{await action({op:'saveScorer',rev:0,data:{name:'Fixture',url:'https://fixture.invalid/v1',model:'vision',auto:false,timeout:15,max_tokens:2048}});const feed=await action({op:'gallery',data:{question:'q',from:0,to:Date.now()+10000}}),item=feed.items[0];assert.equal(calls,0);assert.equal((await action({op:'scoreVisual',rev:1,id:item.id,data:{run:'r',model:'m',question:'q',sample:1,referenceId:'ref'}})).started,true);const until=Date.now()+10000;while((await action({op:'state'})).visualBusy.length){assert.ok(Date.now()<until,'compiled scoring timeout');await new Promise(r=>setTimeout(r,20))}assert.equal(calls,1);const state=await action({op:'state'});assert.equal(state.history[0].visualStats[0].score,87);assert.equal(maps.runs.get('r').rows[0].score,null);assert.equal(maps.reviews.size,0)}finally{globalThis.fetch=originalFetch;for(const dispose of effects.reverse())if(typeof dispose==='function')await dispose()}
})
