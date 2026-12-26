(function(){
'use strict';
const text=x=>String(x??'');
const list=x=>Array.isArray(x)?x:[];
const by=(rows,k)=>new Map(rows.map(x=>[x[k],x]));
const group=(rows,k)=>{
 const m=new Map();
 for(const x of rows){if(!m.has(x[k]))m.set(x[k],[]);m.get(x[k]).push(x)}
 return m
};
function bj(time){
 if(!time)return '';
 if(/^\d{4}-\d\d-\d\d$/.test(time))return time;
 const at=Date.parse(time);
 return Number.isFinite(at)?new Date(at+28800000).toISOString().slice(0,10):''
}
function replay(url){
 if(!/^https?:\/\//i.test(text(url).trim()))return '';
 try{const u=new URL(url);return u.username||u.password?'':text(url).trim()}catch{return ''}
}
function course(x,t={}){
 const type=x.type||t.type||'', lesson_type=x.lesson_type_v21||x.lesson_type||t.lesson_type||'';
 const completed=x.completion_date||(x.done==='未完课'?'':t.completion_date)||'';
 return {class_id:text(x.class_id||t.class_id),lesson:text(x.lesson||t.lesson),level:text(x.level||t.level),
  type:type||(/^trial$/i.test(lesson_type)?'体验课':'正式课'),
  lesson_type:type==='体验课'||/^trial$/i.test(lesson_type)?'TRIAL':lesson_type||'课型待确认',
  completion_date:completed,completed_at:completed,course_version:text(x.course_version??t.course_version),
  teacher:text(x.teacher||t.teacher),country:text(x.country||t.country),camera:text(x.camera||t.camera),done:text(x.done||t.done),
  url:replay(x.url)||replay(t.url)}
}
function reasons(r,s,overrides){
 const sorted=s.slice().sort((a,b)=>a-b);
 const kinds=[];
 const reasonItems=s.map((n,i)=>{
  const saved=r.reason_evidence?.[i]||{};
  const kind=['low','high','other'].includes(saved.kind)?saved.kind:
   r.rubric!=='V2.1'||!s.every(Number.isFinite)?'legacy':
   n<=sorted[1]&&sorted[1]<sorted[2]?'low':n===sorted[7]&&sorted[7]>sorted[6]?'high':'legacy';
  kinds.push(kind);
  const entries=list(saved.entries).length?saved.entries:r.reasons?.[i]?[{...saved,id:'legacy-0',text:r.reasons[i]}]:[];
  return entries.filter(x=>x&&typeof x.text==='string').map((x,j)=>{
   const id=text(x.id||'entry-'+j);
   const overlay=overrides.get(r.id+':'+i+(j?':'+id:''));
   const changed=!!overlay&&x.text===overlay.reason_text;
   return {id,kind,start:text(x.start),end:text(x.end),text:x.text,root:text(changed?overlay.root:x.root),overridden:changed}
  }).filter(x=>x.text.trim())
 });
 const lowDims=s.map((_,i)=>i).filter(i=>kinds[i]==='low'&&reasonItems[i].length).sort((a,b)=>s[a]-s[b]);
 const highDims=s.map((_,i)=>i).filter(i=>kinds[i]==='high'&&s[i]>=8&&reasonItems[i].length);
 const highDim=kinds.findIndex((k,i)=>k==='high'&&s[i]>=8&&reasonItems[i].length);
 const describe=i=>reasonItems[i].map(x=>x.text).join('\n');
 return {reasonItems,highDims,lowDims,lowDim:lowDims[0]??-1,highDim,high:highDim<0?'':describe(highDim),low:lowDims.map(describe).join('\n')}
}
function issue(x){
 return {id:x.id,time:text(x.time),impact:text(x.impact_v21),priority:text(x.priority),category:text(x.root),issue:text(x.description),status:x.status,
  syncState:x.status==='synced'?'recorded':x.status==='ignored'?'skip':'ready',syncDay:bj(x.synced_at)}
}
async function checked(request){
 const {data,error}=await request;
 if(error)throw error;
 if(data==null)throw Error('无法读取完整的管理数据，请重新登录。');
 return data
}
function rows(sb,name,...order){return selectRows(sb,name,'*',order)}
async function selectRows(sb,name,fields,order){
 const out=[];let count;
 for(let i=0;i<1000000;){
  let query=sb.from(name).select(fields,i===0?{count:'exact'}:{});
  for(const col of order.length?order:['id'])query=query.order(col);
  const result=await query.range(i,i+499);
  const data=await checked(result);
  if(!Array.isArray(data))throw Error('返回格式异常，请刷新重试。');
  if(i===0&&Number.isInteger(result.count))count=result.count;
  out.push(...data);i+=data.length;
  if(i===count||(!data.length&&count==null))return out;
  if(!data.length||i>count)throw Error('读取期间数据发生了变化，请刷新重试。');
 }
 throw Error('记录数量超出读取范围。')
}
// Raw rows stay in the current admin workspace. Both kinds of view use the
// same projection, ordering and pagination, even after a partial refresh.
const readers={
 roster:sb=>rows(sb,'members','created_at','email'),
 taskData:sb=>checked(sb.rpc('list_scoring_tasks_v21')),
 allScores:sb=>rows(sb,'scores_v21','created_at','id'),
 allIssues:sb=>rows(sb,'issues_v21','score_id','pos','id'),
 allReviews:sb=>rows(sb,'review_tasks_v21','task_date','id'),
 config:sb=>rows(sb,'app_config_v21'),
 trialPeriods:sb=>rows(sb,'trial_periods_v21','started_at','id'),
 labels:sb=>rows(sb,'trial_score_labels_v21','score_id'),
 roots:sb=>rows(sb,'reason_root_overrides_v21','score_id','dim_index'),
 entries:sb=>rows(sb,'reason_entry_root_overrides_v21','score_id','dim_index','entry_id'),
 feedbacks:sb=>rows(sb,'score_feedback_v21','created_at','id')
};
// Embed related records in each score page only when both are needed.
// Default left joins keep scores without notes, feedback or trial labels.
const links={allIssues:'issues_v21',labels:'trial_score_labels_v21',feedbacks:'score_feedback_v21',
 roots:'reason_root_overrides_v21',entries:'reason_entry_root_overrides_v21'};
async function scorePages(sb,parts){
 const cols=['*',...parts.map(k=>links[k]+'(*)')].join(',');
 const rows=await selectRows(sb,'scores_v21',cols,['created_at','id']);
 const result={allScores:rows};
 for(const key of parts){
  const column=links[key],items=[];
  let complete=true;
  for(const row of rows){
   const nested=row[column];
   if(nested===undefined||(Array.isArray(nested)&&nested.length>=500))complete=false;
   else if(Array.isArray(nested))items.push(...nested);
   else if(nested)items.push(nested);
   delete row[column];
  }
  // Fall back to the independently paginated reader for unusually long lists.
  result[key]=complete?items:await readers[key](sb);
 }
 if(result.feedbacks)result.feedbacks.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
 return result
}
async function readParts(sb,keys){
 const wanted=new Set(keys),joins=Object.keys(links).filter(k=>wanted.has(k));
 let scores;
 if(wanted.has('allScores')&&joins.length){
  wanted.delete('allScores');
  for(const key of joins)wanted.delete(key);
  scores=scorePages(sb,joins).catch(async error=>{
   // Older API schema caches may not expose a relationship immediately.
   if(!['PGRST200','PGRST201'].includes(error?.code))throw error;
   return Object.fromEntries(await Promise.all(['allScores',...joins].map(async k=>[k,await readers[k](sb)])))
  })
 }
 const [base,other]=await Promise.all([scores,Promise.all([...wanted].map(async key=>[key,await readers[key](sb)]))]);
 return {...base,...Object.fromEntries(other)}
}
function requireAdmin(roster,userId){
 if(!userId||!roster.some(x=>x.user_id===userId&&x.is_admin&&x.active))throw Error('仅已开通的管理员可以访问。')
}
async function loadSource(sb,userId){
 const roster=await readers.roster(sb);
 requireAdmin(roster,userId);
 const data=await readParts(sb,Object.keys(readers).filter(k=>k!=='roster'));
 // Recheck after paging. Only the current account needs to be verified again.
 await verifyAdmin(sb,userId);
 return {roster,...data}
}
async function verifyAdmin(sb,userId){
 const member=await checked(sb.from('members').select('user_id,active,is_admin').eq('user_id',userId).maybeSingle());
 requireAdmin([member],userId);
 if(sb.auth?.getSession){
  const {data,error}=await sb.auth.getSession();
  if(error||data?.session?.user?.id!==userId)throw Error('登录状态已变化，请刷新后重试。')
 }
}
window.TQAAdminData={readParts,loadSource,verifyAdmin,project};
window.loadTQAData=async (sb,userId)=>project(await loadSource(sb,userId),userId);
function project(source,userId){
 const {roster,taskData,allScores,allIssues,allReviews,config,trialPeriods,labels,roots,entries,feedbacks}=source;
 requireAdmin(roster,userId);
 const cfg=config.find(x=>x.id===1)?.data;
 const today=bj(taskData.server_now);
 if(!cfg||!today||!Array.isArray(taskData.tasks))throw Error('无法确定当前任务或设置，请重新加载。');
 const periods=group(trialPeriods,'user_id');
 const trialLabels=Object.fromEntries(labels.map(x=>[x.score_id,!!x.is_trial]));
 const members=roster.map(m=>({user_id:m.user_id,name:m.name?.trim()||(m.is_owner?'管理员':m.email.split('@')[0]),email:m.email,
  active:!!m.active,role:m.is_admin?'admin':'scorer',owner:!!m.is_owner,compare_role:m.compare_role,canSync:!!(m.is_admin||m.can_sync),
  practice:(periods.get(m.user_id)||[]).some(t=>!t.ended_at),deleted:false}));
 const people=by(members,'user_id');
 const tasks=taskData.tasks.map(t=>({...t,course:course(t.course||{},t),class_id:text(t.class_id||t.course?.class_id),
  reviewer:people.get(t.assigned_to)?.name||t.reviewer||'已移除的成员',tags:[],purpose:'regular'}))
  .sort((a,b)=>b.published_at.localeCompare(a.published_at));
 const tasksByScore=by(tasks.filter(t=>t.score_id),'score_id');
 const issuesByScore=group(allIssues,'score_id'),feedbackByScore=group(feedbacks,'score_id');
 const overrides=new Map([...roots,...entries].map(x=>[x.score_id+':'+x.dim_index+(x.entry_id?':'+x.entry_id:''),x]));
 const scores=[],archive=[];
 for(const r of allScores){
  const task=tasksByScore.get(r.id);
  const at=Date.parse(r.created_at);
  const practice=r.rubric==='V2.1'&&!r.import_role&&r.user_id&&r.source!=='首批导入'&&Number.isFinite(at)&&
    (trialLabels[r.id]??(periods.get(r.user_id)||[]).some(p=>at>=Date.parse(p.started_at)&&(!p.ended_at||at<Date.parse(p.ended_at))));
  if(task&&practice)task.purpose='practice';
  const s=Array.from({length:8},(_,i)=>r.s?.[i]==null?null:Number(r.s[i]));
  const issues=(issuesByScore.get(r.id)||[]).slice().sort((a,b)=>a.pos-b.pos).map(issue);
  if(text(r.issues).trim())issues.push({id:'legacy-'+r.id,issue:text(r.issues),priority:'',category:'',time:'',syncState:'skip',legacy:true});
  const {time='',category='',issue:summary='',priority='',syncState='ready'}=issues[0]||{};
  const highlights=list(r.highlights_v21).filter(x=>x&&text(x.text).trim()).map(x=>({start:text(x.start),end:text(x.end),text:text(x.text)}));
  if(text(r.hl).trim())highlights.push({start:'',end:'',text:text(r.hl)});
  const scoreDay=r.source==='首批导入'?r.date:bj(r.created_at);
  const record={id:r.id,user_id:r.user_id||'import:'+(r.import_role||'regular'),kind:practice?'practice':'regular',
   taskId:task?.id||null,rubric:r.rubric||'Unspecified',scoreDay:scoreDay||r.date||'',viewDay:r.date||'',scoreDayFallback:r.source==='首批导入'||!scoreDay,
   created_at:r.created_at,updated_at:r.updated_at,course:course(r,task?.course),s,total:r.total==null?null:Number(r.total),
   ...reasons(r,s,overrides),noteMeta:list(r.reason_evidence?._notes),issues,time,category,issue:summary,priority,syncState,highlights,highlight:highlights.map(x=>x.text).join('\n'),
   suggestion:text(r.sugg),scorerNote:text(r.scorer_note_v21),note:'',history:[],feedbacks:feedbackByScore.get(r.id)||[]};
  (r.rubric==='V2.1'?scores:archive).push(record)
 }
 const latest=(a,b)=>b.scoreDay.localeCompare(a.scoreDay)||text(b.created_at).localeCompare(text(a.created_at));
 scores.sort(latest);archive.sort(latest);
 const pair=(uid,cls)=>JSON.stringify([uid,cls]);
 const byClass=new Map(scores.map(r=>[pair(r.user_id,r.course.class_id),r]));
 const reviews=[],cancelledReviews=[];
 for(const v of allReviews){
  const second=v.status==='done'?byClass.get(pair(v.assigned_to,text(v.class_id))):null;
  const status=v.status==='open'?(v.started_at?'started':'pending'):v.status;
  const comments=(feedbackByScore.get(v.score_id)||[]).map(f=>({record:v.score_id,day:bj(f.created_at),name:f.author_name,body:f.body}));
  const review={id:v.id,scoreId:v.score_id,day:v.task_date,status,assignedBy:v.created_by,expertId:v.assigned_to,
   expert:people.get(v.assigned_to)?.name||'已移除的专家',completed:bj(v.done_at),expertScoreId:second?.id||null,
   feedback:comments.map(f=>f.body).join('\n'),comments,s:second?.s||[],total:second?.total??null};
  (status==='cancelled'?cancelledReviews:reviews).push(review)
 }
 return {me:userId,members,scores,archive,tasks,reviews,cancelledReviews,cfg,feedbacks,trialPeriods,trialLabels,serverNow:taskData.server_now,today,month:today.slice(0,7)}
}
})();
