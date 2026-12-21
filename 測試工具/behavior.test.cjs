const {test}=require('node:test'); const assert=require('node:assert/strict'); const B=require('../app/behavior.js');
const make=fn=>({dur:20,n:100,w:640,h:640,shake:1,detCoverage:1,multi:0,sceneChanges:[],track:Array.from({length:100},(_,i)=>({t:i*.2,src:'det',cls:'dog',...fn(i*.2)}))});
test('circular and straight tracks differ geometrically but never produce a diagnosis',()=>{
 const circle=make(t=>({x:.5+.2*Math.cos(t*Math.PI/5),y:.5+.2*Math.sin(t*Math.PI/5)})), straight=make(t=>({x:.1+t*.03,y:.5}));
 const c=B.describe(circle,true),s=B.describe(straight,true); assert.equal(c.valid,true);assert.equal(s.valid,true);assert.ok(c.features.totalTurnDegrees>600);assert.ok(s.features.totalTurnDegrees<1);assert.equal(c.dementiaDiagnosis,null);assert.equal(c.diseaseProbability,null);
});
test('pan, cut, multiple pets, short duration, missing metadata and motion-only tracks are rejected',()=>{
 const a=make(t=>({x:.1+t*.03,y:.5}));
 for(const patch of [{shake:8},{sceneChanges:[{t:4,change:28}]},{multi:.2},{dur:5},{detCoverage:.3},{sceneChanges:undefined},{track:a.track.map(p=>({...p,src:'motion'}))}]) {const d=B.describe({...a,...patch},true);assert.equal(d.valid,false);assert.equal(d.features,null);}
 assert.equal(B.describe(a,false).valid,false);
});
test('route gaps and position jumps never become connecting path segments',()=>{
 const a=make(t=>({x:.1+t*.01,y:.5})); a.track=a.track.filter(p=>p.t<5||p.t>7);a.detCoverage=.85;a.track=a.track.map(p=>p.t>12?{...p,x:p.x+.3}:p);
 const d=B.describe(a,true);assert.equal(d.segments.length,3);assert.ok(d.segments.every(s=>s.every((p,i)=>!i||p.t-s[i-1].t<=.65)));
});
