'use strict';
// Run with node tests/planner-engine.test.js. Synthetic data only.
const assert = require('node:assert/strict');
const {generate,schedule,fixEligible,inspectPool}=require('../v21/planner-engine.js');
let next=0;
const mock=(i,sub,lesson,props={})=>({
 class_id:String(++next),level:'Lv'+i,lesson:String(lesson),teacher:'T',type:sub==='TRIAL'?'体验课':'正式课',
 lesson_type:sub,completion_date:'2026-12-12',completed_at:'2026-12-12 11:02:00',country:'AA',
 course_version:'2',camera:'开',done:'完课',url:'https://example.test/play',...props
});
const courses=[];
for(let i=1;i<=6;i++)for(let j=0;j<30;j++){
 const props={country:j%2?'BB':'AA'};
 courses.push(mock(i,'TRIAL',800+i,props),mock(i,'a',i*100+j,props),mock(i,'b',i*100+30+j,props));
}
const ctx={pool:courses,today:'2026-12-18',tasks:[],scores:[],calendars:{},fixes:[]};
const o={total:70,trialCount:30,reviewers:[40,20,10].map((count,j)=>({count,user_id:String(j)})),
 trialLevels:[5,5,5,5,5,5],formalLevels:[10,9,8,6,4,3],target:3,retestCount:8};
const small={total:1,trialCount:0,reviewers:[{count:1,user_id:'u'}],retestCount:1};
const filter=(rows,fn)=>rows.filter(a=>fn(a.course));
function ok(result){
 assert.deepEqual(result.errors,[]);
 assert.equal(result.assignments.length,new Set(result.assignments.map(x=>x.course.class_id)).size);
 return result.assignments;
}
function fail(result){assert(result.errors.length>0);assert.equal(result.assignments.length,0)}
const chosen=ok(generate(ctx,o));
assert.equal(chosen.length,70);
for(const r of o.reviewers){
 const sub=chosen.filter(x=>x.assigned_to===r.user_id);
 assert.equal(sub.length,r.count);assert.equal(new Set(sub.map(a=>a.course.level)).size,6);
}
assert.equal(new Set(filter(chosen,c=>c.type==='正式课').map(a=>a.course.lesson)).size,40);
assert.deepEqual(generate(ctx,o).trialLevels,o.trialLevels);
assert.deepEqual(generate(ctx,o).formalLevels,o.formalLevels);
const auto=generate(ctx,{...o,trialLevels:null,formalLevels:null});
ok(auto);assert(auto.trialLevels.every((n,i,a)=>!i||a[i-1]>n));
const constrained=ok(generate(ctx,{...o,requirements:[{level:'Lv1',lesson_type:'a',count:9}],requiredLessons:['101','139'],countryMin:{BB:56,AA:8}}));
assert.equal(filter(constrained,c=>c.level==='Lv1'&&c.lesson_type==='a').length,9);
assert(filter(constrained,c=>c.country==='BB').length>=56);
assert(filter(constrained,c=>c.country==='AA').length>=8);
assert(filter(constrained,c=>c.lesson==='101').length);
assert(filter(constrained,c=>c.lesson==='139').length);
for(const changes of [{countries:['CC']},{countryMin:{AA:60,BB:11}},{versions:['4']},
 {trialCount:0},{camera:'未开'},{excludeLessons:['100'],requiredLessons:['100']},
 {formalLevels:[1,1,1,1,1,35],requirements:[{level:'Lv1',lesson_type:'b',count:2}]},
 {trialLevels:[-1,1,5,5,5,15]},{from:'2026-12-12 11:03'},{to:'2026-12-11'}])fail(generate(ctx,{...o,...changes}));
const fix={lesson:'100',level:'Lv1',id:'fix1',fixedDate:'2026-12-12',status:'已优化，等待复测',version:'2'};
const a=mock(1,'a',100),b=mock(1,'a',101);
assert(fixEligible(a,fix));
assert(!fixEligible(a,{...fix,version:''}));
assert(!fixEligible(a,{...fix,version:'1'}));
assert(!fixEligible(a,{...fix,level:'Lv2'}));
assert(!fixEligible(a,{...fix,fixedDate:'2026-12-13'}));
assert(!fixEligible(a,{...fix,history:[{classId:a.class_id}]}));
assert(!fixEligible(a,{...fix,status:'已解决'}));
const fx=ok(generate({...ctx,fixes:[fix]},{...o,fixId:fix.id}));
assert.equal(fx.filter(x=>x.fixIds.includes(fix.id)).length,1);
fail(generate({...ctx,fixes:[{...fix,version:'3'}]},{...o,fixId:fix.id}));
const mixed={...ctx,pool:[a,b,a,mock(1,'TOPIC',333),mock(1,'onboarding',334)],scores:[{classId:b.class_id}]};
assert.deepEqual(inspectPool(mixed).formal,[a]);
const z=mock(1,'z',102),task={course:z,class_id:z.class_id,status:'pending',published_at:'2026-12-11',kind:'weekly'};
const newctx={...ctx,pool:[a,b,z,mock(1,'z',103)],tasks:[task]};
assert(ok(generate(newctx,small))[0].tags.includes('补看'));
assert(!ok(generate(newctx,{...small,kind:'extra'}))[0].tags.includes('补看'));
assert.equal(schedule(ctx,'2027-01-01').remaining,4);
assert.equal(schedule(ctx,'2027-01-29').buffer,true);
assert.equal(schedule({...ctx,calendars:{'2027-01':['2027-01-01','2027-01-15','2027-01-22']}},'2027-01-01').remaining,3);
console.log('Planner engine checks passed.');

