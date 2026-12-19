'use strict';
// No Supabase or browser needed. All IDs, classroom data, accounts and responses here are synthetic.
const assert=require('node:assert/strict');
globalThis.TQA_TASK_UPGRADE=require('../v21/task-upgrade.js');
for (const part of ['data','engine','export','boards','calendar','retest','assign']) require('../v21/planner-'+part+'.js');
const D=TQAPlanData, X=TQAExport, U=TQA_TASK_UPGRADE, A=TQAAssign;
async function test(){
 const members=[{user_id:'u1',active:true,compare_role:'regular',name:'甲',email:'one@example.invalid'}];
 const h=['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接'];
 const mock=(n,type='grammar',d='2026-12-12 17:05:35')=>[d,type,'Lv3','32','2',String(n),'A','HK','已完课','是','https://example.invalid/audio'];
 const rows=[h,...Array.from({length:2123},(_,i)=>mock(i+1)),mock(1),mock(2,'sentence'),mock(5000,'tOPic'),mock(5001,' Onboarding '),mock(5002,'grammar','2026-12-24')];
 const {rows:pool,report:r}=D.ingest([],[{rows,name:'mock'}],'2026-12-18');
 assert.deepEqual([pool.length,r.invalid,r.excluded,r.conflicts,r.duplicates],[2123,1,2,1,1]);
 assert.throws(()=>U.parseRows(rows,members),/2000/);
 assert.equal(pool[0].completed_at,'2026-12-12 17:05:35');
 const ctx={...D.empty(),pool,members,month:'2026-12',prev:'2026-11',day:D.day,today:'2026-12-18',tasks:[],scores:[],practice:[],who:()=>members[0].name,valid:()=>true};
 const fake={day:ctx.today,label:'Demo',kind:'weekly',assignments:[{course:pool[0],assigned_to:'u1',tags:['补看'],fixIds:[]}]};
 assert.deepEqual(X.importRows(ctx,fake)[0],[...h,'打分者邮箱']);
 for(const mode of ['import','plan'])assert.equal(X.build(ctx,fake,mode)[0],80);
 assert.equal(D.day('2026-11-30T18:00:00Z'),'2026-12-01');
 const command=A.parameters('本周安排30节，甲30节，体验课60%',members);
 assert.deepEqual(command,{total:30,reviewers:[{user_id:'u1',count:30}],percent:60});
 const q=i=>({id:'t'+i,batch_id:'b',score_id:'s'+i,course:pool[i],class_id:pool[i].class_id,status:'done',published_at:'2026-12-12T12:00:00Z',kind:'weekly',label:'past'});
 const outputs=[1,2,3].map(i=>({id:'s'+i,user_id:'u1',lesson:'32',level:'Lv3',type:'正式课',total:60+i,createdAt:'2026-12-18T11:50Z',classId:i===3?'not-a-match':pool[i].class_id}));
 let preflight=0,sent=0;
 const api={S:{},isTrial:s=>s.id==='s2',fromDb:s=>s,revName:()=>'',API:{
  scores:async()=>outputs,members:async()=>members,issues:async()=>[],trialPeriods:async()=>[],trialLabels:async()=>[],
  scoringTasks:async()=>({server_now:'2026-12-18T02:00:00Z',tasks:[q(1),q(2),q(3)]}),
  previewScoringBatch:async p=>{preflight++;assert.deepEqual(Object.keys(p.p_rows[0]).sort(),['assigned_to','course']);assert.equal(p.p_rows[0].course.completion_date,'2026-12-12');return {count:1,weekly_expiring:2,current_weekly_batch:'current'}},
  publishScoringBatch:async p=>{sent++;assert.equal(p.p_expected_weekly,'current');return {batch_id:'confirmed',count:1,weekly_expired:2}}
 }};
 await D.read(api,ctx,ctx.valid);
 assert.deepEqual([ctx.scores.length,ctx.practice.length,ctx.tasks.length],[2,1,2]);assert.equal(ctx.practice[0].total,undefined);
 const m=TQABoards.model(ctx);
 assert.equal(m.combos[0].v.classes,1);assert.equal(m.combos[0].gap,2);assert.equal(m.combos[0].v.avg,61);
 assert.throws(()=>A.adjudicate(ctx,{...fake,assignments:[{course:pool[1],assigned_to:'u1'}]}),/已分配/);
 assert.equal(await A.publish(ctx,api,fake,x=>{assert.match(x,/2 节旧固定任务失效/);return false}),null);
 assert.equal(sent,0);assert.equal(preflight,1);
 await A.publish(ctx,api,fake,()=>true);assert.equal(sent,1);assert.equal(fake.batchId,'confirmed');
 await assert.rejects(()=>A.publish(ctx,api,fake,()=>true),/已存在/);assert.equal(sent,1);
 api.API.trialPeriods=async()=>[{user_id:'u1',ended_at:null}];
 await assert.rejects(()=>A.publish(ctx,api,{...fake,batchId:null,label:'Unsent'},()=>true),/邮箱|账号|打分人/);
 assert.equal(ctx.members.length,0);assert.equal(sent,1);assert.equal(preflight,2);
 api.API.trialPeriods=async()=>[{user_id:'u1',ended_at:'2026-12-17T00:00:00Z'}];
 await D.read(api,ctx,ctx.valid);assert.equal(ctx.members.length,1);
 console.log('PASS planner workflow, task association, blind export, trial exclusion and mock confirmation');
}
test().catch(err=>{console.error(err);process.exitCode=1});
