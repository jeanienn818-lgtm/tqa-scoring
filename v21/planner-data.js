/* TQA planning. Local planning records never enter the public site or scorer-facing task JSON. */
(function(root){
'use strict';
const tr=root.TQA_TASK_UPGRADE;
const clean=x=>String(x??'').trim();
function day(iso){
 if(!iso)return '';
 if(/^\d{4}-\d\d-\d\d$/.test(iso))return iso;
 const d=new Date(iso);return Number.isFinite(+d)?new Date(+d+28800000).toISOString().slice(0,10):'';
}
function monthShift(m,shift=-1){const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+shift);return d.toISOString().slice(0,7)}
function fridays(m){
 const d=new Date(m+'-01T00:00:00Z'),a=[];
 while(d.toISOString().startsWith(m)){if(d.getUTCDay()===5)a.push(d.toISOString().slice(0,10)); d.setUTCDate(d.getUTCDate()+1)}
 return a;
}
function stamp(s,date){
 let hms=String(s||'').match(/[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/);
 if(hms){if(+hms[1]>23||+hms[2]>59||+(hms[3]||0)>59)return '';return date+' '+hms[1].padStart(2,'0')+':'+hms[2]+':'+(hms[3]||'00')}
 if(/^\d+\.\d+$/.test(s)&&+s%1)return date+' '+new Date(Math.round((+s%1)*86400000)).toISOString().slice(11,19);
 return date;
}
const omit=t=>['topic','onboarding'].includes(clean(t).toLowerCase());
function valid(c){
 return c && /^[1-9]\d*$/.test(c.class_id)&&/^\d+$/.test(c.lesson)&&/^Lv[1-6]$/.test(c.level)
 && c.completion_date && tr.dateOnly(c.completion_date)===c.completion_date&&c.done==='完课'&&['开','未开'].includes(c.camera)
 && /^https?:\/\/[^\s]+$/i.test(c.url)&&c.lesson_type&&!omit(c.lesson_type)
 && (c.lesson_type==='TRIAL'?c.type==='体验课':c.type==='正式课');
}
function ingest(existing,sheets,asOf){
 const index=new Map(existing.map(c=>[c.class_id,c])), rows=[], report={raw:0,excluded:0,invalid:0,duplicates:0,conflicts:0,added:0,errors:[]};
 const message=(s,r,msg)=>{if(report.errors.length<20)report.errors.push(s.name+' · 第 '+r.row+' 行 · '+msg)};
 for(const s of sheets){
  const parsed=tr.parseRows(s.rows,[],'',s.date1904,true);
  for(const r of parsed){
   const c=r.course;report.raw++;
   if(omit(c.lesson_type)){report.excluded++;continue}
   c.lesson_type=c.type==='体验课'?'TRIAL':clean(c.lesson_type).toLowerCase();
   c.completed_at=stamp(r.sourceDate,c.completion_date);c.country=c.country.toUpperCase();
   if(r.errors.length||!valid(c)||!c.completed_at||c.completion_date>asOf){
    report.invalid++;message(s,r,r.errors.join('、')||'请核对日期、级别或具体课型');continue;
   }
   const prior=index.get(c.class_id);
   if(prior){
    const mismatch=['lesson','lesson_type','completion_date','level','course_version','country','teacher','camera','url'].some(k=>prior[k]!==c[k]);
    if(mismatch){report.conflicts++;message(s,r,'同一个 Class ID 内容不同，保留原记录 '+c.class_id)}
    else report.duplicates++;
    continue;
   }
   rows.push(c);index.set(c.class_id,c);
  }
 }
 report.added=rows.length;return {rows,report};
}
function empty(){return {pool:[],imports:[],plans:[],fixes:[],calendars:{},weekly:{},defaults:{},target:3,revision:0}}
function pack(c){return Object.fromEntries(Object.keys(empty()).map(k=>[k,c[k]]))}
function restore(x,uid){
 if(x?.format!=='tqa-planner-1'||x.owner!==uid)throw Error('仅可恢复本账号导出的规划备份');
 const y=x.data;if(!y||!Number.isInteger(y.target)||!Array.isArray(y.pool)||!y.pool.every(valid)||new Set(y.pool.map(c=>c.class_id)).size!==y.pool.length||
 !Array.isArray(y.fixes)||!y.fixes.every(f=>f&&typeof f.level==="string"&&typeof f.lesson==="string"&&typeof f.id==="string"&&typeof f.issue==="string"&&Array.isArray(f.history||[]))||!Array.isArray(y.plans)||!Array.isArray(y.imports)||!y.calendars||!y.defaults||!y.weekly||
 !y.plans.every(p=>p&&typeof p.label==='string'&&Array.isArray(p.assignments)&&p.assignments.every(t=>valid(t.course)&&Array.isArray(t.tags)))||
 !Object.values(y.calendars).every(list=>Array.isArray(list)&&list.every(a=>a&&tr.dateOnly(a)===a))||!(y.target>=1&&y.target<=100))throw Error('备份格式或数据校验失败');
 return pack(y);
}
// Serialize updates across windows. Refuse to replace a newer plan from a stale tab.
async function connect(uid){
 const db=await new Promise((ok,fail)=>{
  const req=indexedDB.open('tqa-v21-planning',1);req.onupgradeneeded=()=>req.result.createObjectStore('states');
  req.onerror=()=>fail(req.error);req.onsuccess=()=>ok(req.result)
 });
 function transaction(next){
  return new Promise((ok,fail)=>{
   const tx=db.transaction('states',next?'readwrite':'readonly'),os=tx.objectStore('states'),get=os.get(uid);let result,err;
   tx.oncomplete=()=>ok(result);tx.onabort=()=>fail(err||tx.error||Error('浏览器未保存规划，请先备份'));
   get.onsuccess=()=>{
    const old=get.result||empty();
    if(!next){result=old;return}
    if(next.revision!==old.revision){err=Error('其他窗口已更新，请重新打开看课规划后再试');tx.abort();return}
    result=next.revision+1;os.put({...next,revision:result},uid);
   };
  })
 }
 return {load:()=>transaction(),save:c=>transaction(pack(c)),close:()=>db.close()};
}
// Use only the authenticated administrator's existing read APIs. Trial rules are identical to the score board.
async function read(api,ctx,cur){
 const {API,fromDb,S}=api;
 const [snapshot,db,people,iss,periods,labels]=await Promise.all([API.scoringTasks(),API.scores(null),API.members(),API.issues(null),API.trialPeriods(),API.trialLabels()]);
 if(!cur())throw Error('管理员会话已变更');
 if(!Array.isArray(snapshot?.tasks)||!Array.isArray(db)||!Array.isArray(people)||!Array.isArray(iss)||!Array.isArray(periods)||!Array.isArray(labels))throw Error('任务或评分数据不完整，请刷新');
 const issueMap=new Map(),practiced=new Set(),practice=[],scores=[];
 for(const i of iss){if(!issueMap.has(i.score_id))issueMap.set(i.score_id,[]);issueMap.get(i.score_id).push({priority:i.priority,root:i.root,description:i.description,at:i.time})}
 const pool=new Map(ctx.pool.map(c=>[c.class_id,c])), linked=new Map(snapshot.tasks.filter(x=>x.score_id).map(x=>[x.score_id,x.course]));
 const flags=Object.fromEntries(labels.map(l=>[l.score_id,l.is_trial]));
 for(const row of db){
  const s=fromDb(row);
  const scoreDay=day(s.createdAt);
  if(api.isTrial(s,{trialPeriods:periods,trialLabels:flags})){
   practiced.add(s.id);if(!s.archived&&s.total!=null)practice.push({user_id:s.user_id,type:s.type,scoreDay});continue;
  }
  if(s.archived||!Number.isFinite(s.total)||!['体验课','正式课'].includes(s.type))continue;
  const c=linked.get(s.id)||pool.get(s.classId);
  const sub=clean(s.lessonType||(c&&c.class_id===s.classId&&c.lesson===s.lesson&&c.level===s.level?c.lesson_type:''));
  if(omit(sub))continue;
  scores.push({...s,issues:clean(s.issues),low:api.readLow?.(s)||[],lessonType:s.type==='体验课'?'TRIAL':sub.toLowerCase(),scoreDay,issueItems:issueMap.get(s.id)||[]});
 }
 const tasks=snapshot.tasks.filter(t=>t.course&&!practiced.has(t.score_id)&&!omit(t.course.lesson_type)).map(t=>{
  const c={...t.course};const match=pool.get(t.class_id);
  c.lesson_type=c.type==='体验课'?'TRIAL':clean(c.lesson_type||(match&&match.lesson===c.lesson&&match.level===c.level?match.lesson_type:'')).toLowerCase();
  return {...t,course:c};
 });
 const names=new Map(people.map(m=>[m.user_id,m.name||m.email]));
 Object.assign(ctx,{scores,practice,tasks,today:day(snapshot.server_now||new Date()),serverNow:snapshot.server_now,who:id=>names.get(id)||api.revName(id)||'未登记',
 members:people.filter(m=>m.active&&m.user_id&&m.email&&m.compare_role==='regular'&&!periods.some(p=>p.user_id===m.user_id&&!p.ended_at))});
}
root.TQAPlanData={day,stamp,monthShift,fridays,ingest,empty,connect,read,restore,valid,pack};
})(globalThis);
