const {test}=require('node:test');const assert=require('node:assert/strict');const M=require('../app/model.js');
const breath=(at,bpm)=>({kind:'breath',at,bpm});
const clip=(at,ok,bad=null)=>({kind:'clip',ch:'hide',at,m:{ok,arrival:ok?8:null,samples:60},q:{bad,pct:100}});
test('daily medians preserve sub-integer threshold values and ignore synthetic data',()=>{
 const rows=[breath('2026-12-01T04:00Z',30.4),breath('2026-12-02T04:00Z',30.4),breath('2026-12-03T04:00Z',30.4),{...breath('2026-12-04T04:00Z',36),synthetic:true}];
 const d=M.dailyBreathing(rows);assert.deepEqual(d.values,[30.4,30.4,30.4]);assert.equal(M.absoluteThreshold(d.values,30).state,'alert');
 assert.equal(M.absoluteThreshold([30,30,30],30).state,'normal');
 assert.equal(M.dailyBreathing([breath('2026-12-01T01:00Z',30.2),breath('2026-12-01T05:00Z',30.6)]).values[0],30.4);
});
test('three distinct valid record days with no arrival get a watch signal without invented seconds',()=>{
 const a=[1,2,3].map(d=>clip(`2026-12-0${d}T04:00Z`,false));assert.equal(M.completionState(a).state,'watch');assert.equal(M.completionState(a).run,3);assert.ok(a.every(r=>M.keyValue('hide',r.m)===null));
});
test('same-day repeats cannot trigger watch, invalid clips do not add to run, and success ends it',()=>{
 assert.equal(M.completionState([clip('2026-12-01T01:00Z',false),clip('2026-12-01T02:00Z',false),clip('2026-12-01T03:00Z',false)]).state,'normal');
 const a=[clip('2026-12-01T04:00Z',false),clip('2026-12-02T04:00Z',false),clip('2026-12-03T04:00Z',false,'dark')];assert.equal(M.completionState(a).run,2);
 assert.equal(M.completionState(a.map(r=>({...r,q:undefined}))).run,0);
 assert.equal(M.completionState(a.map(r=>({...r,m:{ok:false}}))).run,0);
 a.push(clip('2026-12-04T04:00Z',false));assert.equal(M.completionState(a).state,'watch');a.push(clip('2026-12-04T06:00Z',true));assert.equal(M.completionState(a).state,'normal');
});
