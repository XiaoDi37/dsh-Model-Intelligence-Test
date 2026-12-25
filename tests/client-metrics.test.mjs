import test from 'node:test'
import assert from 'node:assert/strict'
import {buildTrend, galleryRevision, metricValue, stableIdentity, validVisual, visualCandidates} from '../client-metrics.js'
const stat = (extra = {}) => ({id:'m',label:'Model',identity:{model:'a',effort:'low'},score:null,ok:1,count:1,ms:2000,tokens:20,...extra})
const visual = (extra = {}) => ({id:'m',label:'Model',score:80,scored:1,count:1,stale:0,referenceSignature:'ref-a',scorerSignature:'scorer-a',...extra})
const run = (id,at,extra={}) => ({id,at,task:'task',signature:'task-params-a',stats:[stat()],...extra})
test('SVG with no answer defaults to real success rate, not empty score', () => {
 const view = buildTrend([run('a',1)], {failureMode:'hide'})
 assert.equal(view.metric,'rate');assert.equal(view.hasValues,true);assert.equal(view.series[0].latest.value,100);assert.equal(view.series[0].valid,1)
})
test('current visual values take precedence and zero is a valid score', () => {
 const view=buildTrend([run('a',1,{visualStats:[visual({score:0})]})])
 assert.equal(view.metric,'visual');assert.equal(view.series[0].latest.value,0);assert.equal(validVisual(visual({score:null})),false)
})
test('missing observations remain gaps; no coercion to zero', () => {
 const view=buildTrend([run('a',1,{stats:[stat({score:10})]}),run('b',2),run('c',3,{stats:[stat({score:30})]})],{metric:'score'})
 assert.deepEqual(view.series[0].points.map(p=>p?.value),[10,null,30]);assert.equal(view.series[0].mean,20);assert.equal(view.series[0].delta,20)
 assert.equal(metricValue(stat({ok:0,ms:0}),'seconds'),null);assert.equal(metricValue(stat(),'seconds'),2)
})
test('task, generation identity, reference and scorer changes split series', () => {
 const runs=[run('a',1,{visualStats:[visual()]}),run('b',2,{visualStats:[visual({referenceSignature:'ref-b'})]}),run('c',3,{visualStats:[visual({scorerSignature:'scorer-b'})]}),run('d',4,{task:'other',visualStats:[visual()]}),run('e',5,{stats:[stat({identity:{model:'other'}})],visualStats:[visual()]})]
 assert.equal(buildTrend(runs,{metric:'visual'}).series.length,5)
 assert.equal(stableIdentity({b:1,a:2}),stableIdentity({a:2,b:1}))
})
test('failure filtering does not remove timestamps or recalculate mixed rate', () => {
 const view=buildTrend([run('a',1,{stats:[stat({ok:1,count:2})]}),run('b',2,{stats:[stat({ok:0,count:2})]})],{failureMode:'hide',metric:'rate'})
 assert.equal(view.data.length,2);assert.equal(view.series[0].points[0].value,50);assert.equal(view.series[0].points[1],null)
})
test('visual revision stays stable on polling, changes with score or busy transitions', () => {
 const history=[run('a',1,{visualStats:[visual()]})], key=galleryRevision(history)
 assert.equal(key,galleryRevision(structuredClone(history)));assert.notEqual(key,galleryRevision(history,['sample']));assert.notEqual(key,galleryRevision([run('a',1,{visualStats:[visual({score:81})]})]))
})
test('changed prompt, task parameters or sample signature never connect', () => {
 const view=buildTrend([run('a',1),run('b',2,{signature:'changed-params'}),run('c',3,{signature:undefined}),run('d',4,{signature:undefined})],{metric:'rate'})
 assert.equal(view.series.length,4);assert.equal(view.series.every(s=>s.valid===1),true)
})
test('same model can retain multiple reference groups within one run', () => {
 const view=buildTrend([run('a',1,{visualStats:[visual(),visual({referenceSignature:'ref-b',score:65})]})],{metric:'visual'})
 assert.equal(view.series.length,2);assert.deepEqual(view.series.map(s=>s.latest.value),[80,65])
})
test('batch skips current scores, errors, non-SVG, busy and caps at 48', () => {
 const items=Array.from({length:60},(_,i)=>({id:String(i),raw:'<svg></svg>'}))
 items[0].visualReview={score:0,stale:false};items[1].error='failed';items[2].raw='no svg';items[3].visualBusy=true;items[4].visualReview={score:70,stale:true}
 const candidates=visualCandidates(items,['5']);assert.equal(candidates.length,48);assert.equal(candidates[0].id,'4');assert.equal(candidates.some(s=>s.id==='5'),false)
})
