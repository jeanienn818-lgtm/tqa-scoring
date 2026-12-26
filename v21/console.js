(async function(){
'use strict';
const s=P.s,$=id=>document.getElementById(id),{e,table,badge,drawer,close,toast}=P;
const icons=['M3 11L12 3L21 11V21H15V14H9V21H3Z','M3 5H21V18H3ZM9 21H15M12 18V21M7 11L10 14L16 8','M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z','M4 4V20H21M8 16V12M13 16V5M18 16V9','M5 3H19Q21 3 21 5V16Q21 18 19 18H10L4 22V18H3V5Q3 3 5 3ZM12 7V10M12 14V14.1','M20 9A8.5 8.5 0 1 0 20 15M20 4V9H15M8 12L11 15L16 10','M4 6H9M13 6H20M4 12H13M17 12H20M4 18H6M10 18H20M13 6A2 2 0 1 1 9 6A2 2 0 1 1 13 6M17 12A2 2 0 1 1 13 12A2 2 0 1 1 17 12M10 18A2 2 0 1 1 6 18A2 2 0 1 1 10 18'];
const icon=i=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>';
const groups=[
 ['管理员首页','',{home:'管理总览'}],
 ['我的工作台','常规任务按原规则统计，自主看课仅个人留存。',{mine:'我的任务',grade:'打分',personal:'自主看课',mylog:'我的记录'}],
 ['分配与覆盖','从已观察课堂出发，检查批次执行情况，再规划下一次看课。',{overview:'看课总览',trial:'体验课覆盖',formal:'正式课覆盖',lessons:'Lesson ID 覆盖',details:'看课明细'},{execution:'执行总览',batches:'批次记录',people:'打分人执行',tasks:'任务明细'},{calendar:'规划与日历',pool:'完课池',basket:'待分配清单',assign:'智能分配',drafts:'分配方案与发布'},{retest:'补看与复测'}],
 ['分数看板','按完课时间观察质量。常规看课计入对比，上线跟踪打分和试打分分别查看。',{scores:'分数总览',scoreLevels:'分级与课型',dimensions:'八个维度',versions:'版本对比',testing:'上线跟踪打分',scoreRows:'评分明细与标记',archive:'历史存档'}],
 ['亮点与问题','从课堂证据追踪亮点与问题。产研处理进度由 Lark 问题反馈池管理。',{quality:'质量概览',moments:'课中高光',high:'高分原因',low:'低分原因',issues:'问题记录',sync:'问题同步'}],
 ['复评与校准','复评用于拉齐标准，试打分用于练习。两类记录都与正式 TQA 对比分开。',{review:'复评任务',alignment:'评分一致性',practice:'试打分'}],
 ['设置','管理成员权限、评分一致性目标和专家复评规则。',{settings:'设置'}]
];
const labels=['看课与覆盖','下发与执行','规划与分配','补看与复测'], routes={};
groups.forEach(([name,desc,...sub],i)=>sub.forEach((obj,j)=>Object.keys(obj).forEach(r=>routes[r]={i,j,name,desc,obj,sub})));
let active='home',args={},history=[];
const menuBtn=(dest,name,cls='')=>'<button type="button" data-jump="'+dest+'" class="'+cls+'">'+name+'</button>';

const state=(msg,error=false)=>{$('saveState').textContent=msg;$('saveState').classList.toggle('idle',msg==='已同步');$('saveState').classList.toggle('problem',error)};
function unavailable(err){
 close();$('sideNav').innerHTML='';$('heading').innerHTML='';$('tabbar').innerHTML='';$('zones').innerHTML='';
 $('bodyPane').innerHTML='<section class="card"><h2>未能打开管理工作区</h2><p>'+e(err?.message||'请从已登录的管理员首页进入。')+'</p><div class="row"><a target="_top" href="./#board">进入原版管理</a>　<a target="_top" href="./#manage">返回管理员首页</a><button id="retry">重新载入</button></div></section>';
 $('retry').onclick=()=>location.reload();state('请重新登录或刷新',true)
}
if(parent===window||!parent.TQALive?.API?.sb||!parent.TQAShell)return unavailable();
const {API,S}=parent.TQALive,uid=S.uid,sb=API.sb,host=parent.TQAShell,D=window.TQAPlanData;
P.isAdmin=()=>!!uid&&host.active(uid)&&(!s.me||uid===s.me);
P.isWorkbench=()=>false;
function guard(){if(!P.isAdmin())throw Error('管理员登录状态已变化，请刷新页面。')}
window.TQAPictures.bind(async id=>{
 guard();const r=s.scores.find(x=>x.id===id);if(!r)throw Error();
 const photos=await API.pictures(id);guard();
 return window.TQAPictures.describe(photos,r.noteMeta,r.issues,r.highlights)
});
P.visibleStatus=t=>t.status;
P.beijing=v=>{if(!v)return '';let str=String(v).replace(' ','T');if(/[zZ]$|[+-]\d\d:?\d\d$/.test(str)&&Number.isFinite(Date.parse(str)))str=new Date(Date.parse(str)+28800000).toISOString();return str.slice(0,16).replace('T',' ')};
P.replay=c=>{guard();try{const u=new URL(c.url);if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error();window.open(u.href,'_blank','noopener,noreferrer')}catch{toast('该课堂没有可用的回放链接。')}};
async function checked(req){const {data,error}=await req;guard();if(error)throw Object.assign(Error(error.message||'读取失败，请刷新。'),{code:error.code});return data}
P.rpc=async(name,args)=>{guard();return checked(sb.rpc(name,args))};
const lessonTable='tqa_lesson_confirmations_v21';
P.saveLessonConfirmation=async({class_id,level,lesson},lesson_type)=>{
 guard();
 return checked(sb.from(lessonTable).insert({class_id,level,lesson,lesson_type}).select('lesson_type').single());
};
P.previewBatch=p=>P.rpc('preview_scoring_batch_v21',p);
P.publishBatch=(p,tracking)=>P.rpc('tqa_publish_plan_v21',{...p,p_tracking:!!tracking,p_expected_rev:rev});
async function list(name,...order){
 const out=[];
 for(let i=0;;i+=500){
  let query=sb.from(name).select('*');
  for(const key of order)query=query.order(key);
  const rows=await checked(query.range(i,i+499));
  out.push(...rows);if(rows.length<500)return out;
 }
}
let loaded=false,rev=0,base='',saving=Promise.resolve(),timer,conflict=false;
const snapshot=()=>JSON.stringify(D.pack(s));
const dirty=()=>loaded&&base!==snapshot();
const sources=window.TQAAdminData;
const extra={
 changes:()=>list('tqa_rating_changes_v21','rev'),
 tracking:()=>list('tqa_tracking_batches_v21','batch_id'),
 confirmations:()=>list(lessonTable,'class_id','level','lesson')
};
let raw=null,reads=Promise.resolve();
const readAt=new Map();
const stale=key=>!readAt.has(key)||Date.now()-readAt.get(key)>=60000;
// Serialize merges so simultaneous reads cannot discard another panel's update.
// Never replace the local planner or its revision after the initial load.
P.refreshData=(keys=null,provided={},current=()=>true)=>{
 const run=async()=>{
  guard();
  if(!current())throw Error('管理页面已切换。');
  const initial=!loaded,full=initial||keys===null;
  const wanted=full?Object.keys(extra):[...new Set(keys)].filter(k=>!Object.hasOwn(provided,k));
  const [core,other,plans]=await Promise.all([
   full?sources.loadSource(sb,uid):sources.readParts(sb,wanted.filter(k=>!Object.hasOwn(extra,k))),
   Promise.all(wanted.filter(k=>Object.hasOwn(extra,k)).map(async k=>[k,await extra[k]()])),
   initial?list('tqa_planning_v21','id'):[]
  ]);
  if(!full){
   if(!provided.roster&&!core.roster)await sources.verifyAdmin(sb,uid);
   else if((await API.session())?.user?.id!==uid)throw Error('登录状态已变化，请刷新页面。');
  }
  guard();
  if(!current())throw Error('管理页面已切换。');
  const patch={...core,...Object.fromEntries(other),...provided};
  const next=full?patch:{...raw,...patch};
  const data=sources.project(next,uid);
  applyData(data,next,plans,initial,full);
  raw=next;
  for(const k of Object.keys(patch))readAt.set(k,Date.now());
  return true
 };
 const result=reads.then(run);
 reads=result.catch(()=>{});
 return result
};
function applyData(data,{changes,tracking,confirmations},plans,initial,full){
 P.lessonTypes.apply(data.scores,confirmations);
 const month=s.month||data.month,tracked=new Set(tracking.map(x=>x.batch_id)),byScore=new Map(data.scores.map(r=>[r.id,r]));
 for(const t of data.tasks){if(tracked.has(t.batch_id)){t.purpose='test';const r=byScore.get(t.score_id);if(r&&r.kind!=='practice')r.kind='test'}}
 for(const change of changes){
  const r=byScore.get(change.score_id);if(!r)continue;
  r.changeRev=change.rev;
  if(r.kind!=='practice')r.kind=change.new_type==='test'?'test':'regular';
  const at=P.beijing(change.changed_at);
  r.history.push({at,day:at.slice(0,10),by:data.members.find(x=>x.user_id===change.actor)?.name||'管理员',from:change.old_type,to:change.new_type,reason:change.reason,note:change.reason})
 }
 for(const t of data.tasks)t.purpose=byScore.get(t.score_id)?.kind||t.purpose;
 Object.assign(s,data,{month,export:data.cfg?.export||{},logs:s.logs||[]});
 P.today=data.today;
 const d=new Date(P.today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+((5-d.getUTCDay()+7)%7));P.next=d.toISOString().slice(0,10);
 if(initial){
  const row=plans[0],empty=D.empty();for(const k of Object.keys(empty))s[k]=row?.payload?.[k]??empty[k];
  rev=row?.rev||0;base=snapshot();loaded=true;state('已同步')
 }
 if(full)$('asof').textContent='完整读取于 '+P.beijing(data.serverNow);
};
P.persist=()=>{
 clearTimeout(timer);
 const run=async()=>{
  if(!loaded||!P.isAdmin()||conflict)return false;
  const value=snapshot();if(value===base){state('已同步');return true}
  state('保存中…');
  try{
   const n=await P.rpc('tqa_save_planning_v21',{p_rev:rev,p_payload:JSON.parse(value)});
   if(+n!==+rev+1)throw Error('无法确认规划的保存版本，请刷新核对。');
   rev=+n;base=value;state('已同步');return true
  }catch(err){conflict=err.code==='40001';state(conflict?'版本冲突，请刷新':'未保存，请重试',true);toast(err.message||'保存失败');return false}
 };
 saving=saving.then(run,run);return saving
};
P.delaySave=()=>{if(!loaded)return;clearTimeout(timer);if(dirty())state('等待保存');timer=setTimeout(()=>P.persist(),400)};
window.addEventListener('beforeunload',ev=>{if(dirty()||panel?.dirty||panel?.writing){ev.preventDefault();ev.returnValue=''}});
// Keep the navigation, login and workspace alive while using the actual
// production editors. Only "原版管理" and logout leave this workspace.
const panelNames={personal:'自主看课','personal-history':'我的自主看课记录','tasks-mine':'我的待处理任务',mine:'我的评分记录',setup:'设置',review:'复评管理',
 'tasks-admin':'任务管理与 Excel 导入',sync:'问题同步','high-reasons':'高分归因','low-reasons':'低分归因',
 board:'原评分看板',highlights:'课中高光',score:'打分'};
let panel=null;
function mayLeave(){
 if(panel?.writing){toast('正在保存，请稍候再切换。');return false}
 return !panel?.dirty||confirm('当前表单有未保存的修改，确定离开并放弃这些修改？')
}
function unmountPanel(){
 if(panel)clearTimeout(panel.timer);
 panel=null;document.body.classList.remove('panel-open');
}
function mountPanel(el,name,personalClass=''){
 guard();
 if(!Object.hasOwn(panelNames,name))throw Error('无法识别的工作区。');
 document.body.classList.add('panel-open');
 el.innerHTML='<div class="card panel-message" role="status">正在加载'+e(panelNames[name])+'…</div>';
 const frame=document.createElement('iframe'),message=el.firstElementChild;
 frame.id='workspacePanel';frame.title=panelNames[name];frame.style.visibility='hidden';
 frame.setAttribute('referrerpolicy','same-origin');
 const view=panel={frame,name,personalClass,dirty:false,writing:0};
 view.fail=reason=>{
  if(view!==panel)return;
  clearTimeout(view.timer);frame.remove();
  message.hidden=false;message.textContent=reason+' ';
  const again=document.createElement('button');again.textContent='重新加载';again.onclick=()=>{if(mayLeave())draw()};message.appendChild(again);
 };
 view.ready=route=>{
  if(view!==panel)return;
  clearTimeout(view.timer);message.hidden=true;frame.style.visibility='visible';
  frame.title=panelNames[route]||panelNames[name];
 };
 view.timer=setTimeout(()=>{if(view===panel&&!message.hidden) view.fail('加载超时，请检查网络后重试。')},45000);
 frame.src='./index.html?panel=20261227-admin1#'+name;
 el.appendChild(frame)
}
// Only pass the rows needed by this specific editor. A roster fetched during
// entry doubles as the live authorization check. The client receives a copy.
const scoreDetails=['config','allScores','allIssues','allReviews','trialPeriods','labels','taskData','tracking','changes','feedbacks','roots','entries'];
const editorFields={
 setup:['config','trialPeriods','allScores'],
 'tasks-admin':[],
 sync:['config'],
 'high-reasons':['allScores','trialPeriods','labels','roots','entries'],
 'low-reasons':['allScores','trialPeriods','labels','roots','entries'],
 review:scoreDetails,board:scoreDetails
};
const liveFields={
 setup:['config','trialPeriods'], sync:['config'],
 review:['allReviews','config','feedbacks'],board:['allReviews','feedbacks'],
 'high-reasons':['roots','entries'],'low-reasons':['roots','entries']
};
const afterWrite={
 saveConfig:['config'],setTrialScore:['labels'],setReasonRoot:['roots'],setEntryReasonRoot:['entries'],
 updateMember:[],deleteMember:['roster','trialPeriods'],syncApply:['allIssues'],account:[],
 // The form already requests the result list. Reuse that response below.
 addReviewScore:[],addReview:[],cancelReview:[],genReview:[],manageScoringTask:[],
 publishScoringBatch:[],setTrial:[],addMember:[],addFeedback:[]
};
function refreshWarning(){
 state('数据待刷新',true);toast('操作已提交，请刷新查看最新记录。')
}
P.connectPanel=win=>{
 const view=panel;
 const valid=()=>!!view&&panel===view&&P.isAdmin()&&view.frame.isConnected&&view.frame.contentWindow===win;
 if(!valid())return null;
 const assert=()=>{if(!valid())throw Error('工作区已切换，请重新打开。')};
 // These panels have dedicated, server-authorized list reads. Reuse only this
 // session's settings and identity, never use cached task permissions to write.
 const workbench=['tasks-mine','personal','personal-history'].includes(view.name)?view.name:'';
 const adminView=Object.hasOwn(editorFields,view.name)?view.name:'';
 let authorizedRoster=null;
 async function readAdmin(force=false){
  assert();
  const fields=editorFields[adminView];
  const roster=authorizedRoster||await API.members();
  authorizedRoster=null;
  if(!roster.some(m=>m.user_id===uid&&m.active&&m.is_admin))throw Error('管理员权限已变化，请刷新页面。');
  const previousDone=new Set(s.reviews.filter(t=>t.status==='done').map(t=>t.id));
  const needed=fields.filter(k=>force||stale(k)||liveFields[adminView]?.includes(k));
  await P.refreshData(needed,{roster},valid);
  assert();
  const rows={roster};
  for(const key of fields)rows[key]=raw[key];
  // A just-completed review may refer to a newer score than the shared list.
  if(adminView==='review'&&!needed.includes('allScores')&&s.reviews.some(t=>t.status==='done'&&!t.expertScoreId&&!previousDone.has(t.id))){
   const evidence=['allScores','allIssues','roots','entries','labels'];
   await P.refreshData(evidence,{roster},valid);
   assert();for(const key of evidence)rows[key]=raw[key];
  }
  if(adminView==='setup'){
   // Only the number of existing scores is shown next to each member.
   rows.allScores=rows.allScores.map(({user_id})=>({user_id}));
  }
  return structuredClone(rows)
 }
 const client={};
 const edits=/^(save|set|add|gen|delete|update|insert|start|manage|publish|cancel|syncApply|account)/;
 for(const [key,method] of Object.entries(API)){
  if(typeof method!=='function'||['signIn','signOut','onAuth','claim'].includes(key))continue;
  const changes=edits.test(key);
  client[key]=async(...args)=>{
   assert();
   if(!changes)return method(...args);
   view.writing++;
   try{
    const session=await API.session();
    assert();if(session?.user?.id!==uid)throw Error('请重新登录。');
    if(workbench){
     const member=await checked(sb.from('members').select('user_id,active,is_admin').eq('user_id',uid).maybeSingle());
     assert();
     if(member?.user_id!==uid||!member.active||!member.is_admin)throw Error('管理员权限已变化，请刷新页面。');
    }
    const result=await method(...args);
    if(valid()&&workbench==='tasks-mine'&&key==='startScoringTask'){
     const task=s.tasks.find(t=>t.id===args[0]&&t.assigned_to===uid);
     if(task&&result?.id===task.id&&result.assigned_to===uid&&result.status==='started'){
      task.status='started';task.started_at=result.started_at;
     }
     return result
    }
    if(valid()&&key==='savePersonal'){view.dirty=false;return result}
    if(valid()){
     if(key==='saveConfig'||key==='saveScoreBundle'||key==='saveObservation')view.dirty=false;
     if(key==='saveConfig')S.cfg=JSON.parse(JSON.stringify(args[0]));
     // A committed mutation must not be retried just because a refresh failed.
     const keys=adminView?afterWrite[key]:undefined;
     try{
      if(!keys)await P.refreshData();
      else if(keys.length)await P.refreshData(keys);
     }catch{for(const k of keys||[])readAt.delete(k);if(valid())refreshWarning()}
    }
    return result;
   }finally{view.writing--}
  }
 }
 client.claim=async()=>{
  assert();
  if(workbench){
   const me=s.members.find(m=>m.user_id===uid&&m.active&&m.role==='admin');
   return me&&S.member?.user_id===uid&&S.member.is_admin&&S.member.active?{...S.member,name:me.name}:null
  }
  const members=await API.members();assert();
  if(adminView)authorizedRoster=members;
  return members.find(m=>m.user_id===uid&&m.active&&m.is_admin)||null
 };
 if(adminView){
  // Use the same server response for the editor and its parent, including the
  // single list read that follows a whole batch of review assignments.
  const share={reviewTasks:'allReviews',scoringTasks:'taskData',feedbacks:'feedbacks',
   members:'roster',trialPeriods:'trialPeriods'};
  for(const [method,part] of Object.entries(share)){
   const read=client[method];
   let last=0;
   client[method]=async(...args)=>{
    if(args.length)return read(...args);
    const token=++last;
    try{
     const result=await read();assert();
     if(token!==last)throw Error('数据更新中，请稍后重试。');
     await P.refreshData([],{[part]:result},()=>valid()&&token===last);
     assert();return structuredClone(result);
    }catch(err){
     if(valid()&&token===last){readAt.delete(part);state('数据待刷新',true)}
     throw err
    }
   }
  }
 }
 if(workbench==='tasks-mine')client.scoringTasks=async()=>{
  assert();
  const data=await checked(sb.rpc('my_workbench_tasks_v21'));
  assert();
  if(data?.owner!==uid||!Array.isArray(data.tasks)||data.tasks.some(t=>t.assigned_to!==uid))throw Error('任务账号已变化，请刷新页面。');
  return data
 };
 function ownSettings(){
  assert();
  const own=s.scores.filter(r=>r.user_id===uid);
  const ids=new Set(own.map(r=>r.id));
  return structuredClone({
   teachers:s.cfg?.teachers,trialPeriods:s.trialPeriods.filter(t=>t.user_id===uid),
   trialLabels:Object.fromEntries(own.map(r=>[r.id,r.kind==='practice'])),
   scoredClasses:own.map(r=>r.course.class_id),feedbacks:s.feedbacks.filter(f=>ids.has(f.score_id))
  })
 }
 return {uid,valid,workbench,ownSettings,adminView,readAdmin,personalClass:view.personalClass,API:client,ready:view.ready,fail:view.fail,
   edit(value){if(valid())view.dirty=!!value},
   saved(){if(!valid())return;view.dirty=false;P.go('mine');toast('已保存，已返回我的待处理任务。')}
 };
};
async function leaveWorkspace(id){
 try{guard();if(!mayLeave())return;
 if(dirty()&&!await P.persist()){if(id!=='logout'||!confirm('未同步的规划会丢失，仍然退出？'))return}
 await host.legacy(id,active)}catch(err){toast(err.message||'无法打开原版页面')}
}
P.legacy=id=>{
 if(!P.isAdmin())return;
 if(id==='logout')return leaveWorkspace('logout');
 if(id==='setup')return P.go('settings');
 if(id==='tasks-mine')return P.go('grade');
 if(Object.hasOwn(panelNames,id))return P.go(id==='mine'?'mylog':active,{panel:id})
};

P.feedbackCard=r=>'<h3>评分反馈</h3>'+(r.feedbacks||[]).map(f=>'<div class="note"><b>'+e(f.author_name)+' · '+e(P.beijing(f.created_at))+'</b><p style="white-space:pre-wrap">'+e(f.body)+'</p></div>').join('')+
 (s.members.some(m=>m.user_id===r.user_id&&m.compare_role==='regular')?'<label class="field">反馈给 '+e(P.who(r.user_id))+'<textarea id="feedbackMsg" maxlength="2000" rows="3"></textarea></label><button id="feedbackSend" class="tiny">发送反馈</button>':r.feedbacks?.length?'':'<p class="muted">暂无反馈</p>');
P.bindFeedback=(el,r)=>{let b=$('feedbackSend');if(!b)return;b.onclick=async()=>{if(b.disabled)return;const body=$('feedbackMsg').value.trim();if(!body)return toast('请填写反馈');b.disabled=true;
 try{await P.rpc('add_score_feedback_v21',{p_score:r.id,p_body:body})}catch(err){b.disabled=false;return toast(err.message)}
 if(b.isConnected)close();try{await P.refreshData(['feedbacks']);P.refresh();toast('已发送反馈')}catch{toast('已发送，请刷新查看。')}
}};

P.pages.mine=P.pages.mylog=el=>{
 el.refreshScores=()=>P.pages[active](el);
 const mine=s.tasks.filter(t=>t.assigned_to===uid),rows=s.scores.filter(r=>r.user_id===uid),pending=mine.filter(t=>['pending','started'].includes(t.status)),expired=mine.filter(t=>t.status==='expired');
 const log=active==='mylog';
 el.innerHTML=P.kpis([['待处理',pending.length+' 节课'],['我的评分',rows.length+' 份'],['已失效',expired.length+' 节课']])+'<div class="card"><div class="row between"><h3>'+(log?'我的评分':'我的待处理任务')+'</h3><button class="primary" id="openMine">'+(log?'查看或修改本期记录':'进入我的任务并打分')+' →</button></div>'+
 (log?table(['打分日','Class ID','级别','课型','总分','操作'],rows.map(r=>[e(r.scoreDay),e(r.course.class_id),e(r.course.level),e(r.course.lesson_type),e(r.total),'<button class="tiny" data-own="'+e(r.id)+'">查看</button>'])):table(['批次','Class ID','级别','课型','Lesson ID','状态'],pending.map(t=>[e(t.label),e(t.class_id),e(t.course.level),e(t.course.lesson_type),e(t.course.lesson),badge(t.status==='started'?'打分中':'待处理')]),'暂无分配给你的待处理任务'))+
 (expired.length?'<details><summary>已失效 · '+expired.length+' 节课</summary>'+table(['批次','Class ID','级别','课型'],expired.map(t=>[e(t.label),e(t.class_id),e(t.course.level),e(t.course.lesson_type)]))+'</details>':'')+'</div>';
 if(log){
  $('openMine').insertAdjacentHTML('beforebegin','<button id="openPersonalHistory">我的自主看课记录 →</button>');
  $('openPersonalHistory').onclick=()=>P.go('mylog',{panel:'personal-history'})
 }
 $('openMine').onclick=()=>log?P.go('mylog',{panel:'mine'}):P.go('grade');
 el.querySelectorAll('[data-own]').forEach(b=>b.onclick=()=>P.detail(b.dataset.own))
};
P.pages.personal=(el,o)=>mountPanel(el,'personal',o?.personalClass||'');
P.pages.settings=el=>mountPanel(el,'setup');P.pages.grade=el=>mountPanel(el,'tasks-mine');
const counts=()=>{for(const x of document.querySelectorAll('[data-bcount]'))x.textContent=s.basket.length?' · '+s.basket.length:''};
P.updateNav=counts;
function draw(){
 unmountPanel();P.close();document.body.classList.remove('navopen');
 guard();
 const admin=true,m=P.owner(),route=routes[active],{i,j,name,sub,desc,obj}=route;
 P.currentPage=active;
 $('sf').innerHTML='<div class="persona"><span class="avatar">管</span><div>'+e(m?.name||'管理员')+'<small>管理员</small></div></div>';
 if(admin)$('sideNav').innerHTML=groups.map(([a,b,g],k)=>(k===1?'<div class="navlabel">看课工作</div>':k===3?'<div class="navlabel">分析与校准</div>':k===6?'<div class="navlabel">管理</div>':'')+menuBtn(Object.keys(g)[0],icon(k)+a,i===k?'active':'')).join('');

 $('path').textContent=name;$('leaf').textContent=obj[active];
 $('heading').innerHTML='<div><h1>'+e(active==='home'?'管理总览':!admin?(m?.name||'')+' · '+obj[active]:name)+'</h1><p>'+e(active==='home'?'按下发日看执行，按打分完成日看工作量与覆盖，按完课日看质量。':desc)+'</p></div><div class="row">'+(history.length?'<button class="ghost tiny" id="last">← 返回上一页</button>':'')+(i===2||!i?menuBtn('basket','待分配清单<span data-bcount></span>')+menuBtn('assign','＋ 创建分配','primary'):admin&&i===1?'<button type="button" id="allTeamScores" class="primary">查看全员打分记录 →</button>':i===3?menuBtn('scoreRows','调整看课类型','primary'):i===4?menuBtn('retest','查看补看与复测'):i===5?menuBtn('scoreRows','查看评分明细'):'')+'</div>';
 if($('allTeamScores'))$('allTeamScores').onclick=()=>{if(P.isAdmin()){P.scoreReviewers.reset();P.go('scoreRows',{user_id:''})}};
 if($('last'))$('last').onclick=()=>{if(!mayLeave())return;let prev=history.pop();active=prev.active;args=prev.args;draw();window.scrollTo?.(0,prev.y||0)};
 $('zones').hidden=i!==2;$('zones').innerHTML=i!==2?'':sub.map((o,k)=>menuBtn(Object.keys(o)[0],'<b>0'+(k+1)+'</b>'+labels[k],k===j?'active':'')).join('');
 $('tabbar').innerHTML=Object.entries(obj).map(([k,v])=>menuBtn(k,v+(k==='basket'?'<span data-bcount></span>':''),active===k?'active':'')).join('');
 $('tabbar').hidden=Object.keys(obj).length===1;
 const tab=$('tabbar').querySelector('.active');if(tab)$('tabbar').scrollLeft=Math.max(0,tab.offsetLeft-$('tabbar').offsetLeft-$('tabbar').clientWidth/2+tab.offsetWidth/2)||0;
 // Replace each content element so event handlers from a previous module cannot remain active.
 $('bodyPane').innerHTML='<section id="page" data-page="'+active+'"></section>';
 const el=$('page');try{if(args.panel)mountPanel(el,args.panel);else P.pages[active](el,args)}catch(err){el.innerHTML='<div class="warn">当前页加载失败。'+e(err.message)+'</div>';console.error(err);P.lastError=err}
 counts();autoScores.schedule();
}
P.routes=routes;P.refresh=draw;P.go=(route,op={})=>{
 if(!Object.hasOwn(routes,route)||!P.isAdmin())return toast('当前视角无法访问该页面。');
 if(panel&&route===active&&!Object.keys(op).length&&!args.panel)return;
 if(!mayLeave())return;
 if(route!==active||args.panel||Object.keys(op).length){history.push({active,args,y:window.scrollY});if(history.length>40)history.shift()}active=route;args=op;draw();window.scrollTo?.(0,0)};
document.addEventListener('click',ev=>{const t=ev.target.closest?.('[data-jump]');if(t)P.go(t.dataset.jump,t.dataset.mode?{mode:t.dataset.mode,month:P.today.slice(0,7)}:{})});
$('dismiss').onclick=close;$('veil').onclick=ev=>{if(ev.target===$('veil'))close()};
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){close();document.body.classList.remove('navopen')}if(ev.key==='Tab'&&!$('veil').hidden){const a=Array.from($('sheet').querySelectorAll('button,input,select,textarea,summary')).filter(t=>!t.disabled&&t.offsetParent);if(ev.shiftKey&&document.activeElement===a[0]){ev.preventDefault();a.at(-1)?.focus()}else if(!ev.shiftKey&&document.activeElement===a.at(-1)){ev.preventDefault();a[0]?.focus()}}});
$('menu').onclick=()=>document.body.classList.toggle('navopen');$('navscrim').onclick=()=>document.body.classList.remove('navopen');

// Only dashboards with an explicit repaint function opt in. The editor frames,
// assignment planner and any unsaved local plan are never reloaded by this timer.
function scoreWatcher(){
 const period=120000,retry=30000,wait=5000,label=$('scoreCheck');
 let handle,running=false,due=0,baseline=null,stopped=false,lastInput=0;
 const visible=()=>!stopped&&!document.hidden&&navigator.onLine!==false&&P.isAdmin();
 function dashboard(){
  const page=$('page');
  return loaded&&!panel&&typeof page?.refreshScores==='function'?page:null
 }
 function ready(page){
  if(!page||page!==dashboard()||!visible()||conflict||!$('veil').hidden||
     document.querySelector('dialog[open]')||document.body.classList.contains('navopen'))return false;
  if(Date.now()-lastInput<1200||document.activeElement?.matches('input,select,textarea,[contenteditable=true]')||
     window.getSelection()?.isCollapsed===false)return false;
  // Some filters (custom date ranges and free text) have an explicit Apply button.
  if([...page.querySelectorAll('input[type=date],input[type=search],input[type=text],input:not([type])')].some(x=>x.value!==x.defaultValue))return false;
  return !dirty()
 }
 function status(msg,problem=false){
  label.textContent=msg;
  label.classList.toggle('problem',problem);
 }
 function checkedAt(){
  status('评分已检查 '+P.beijing(new Date().toISOString()).slice(11,16));
  due=Date.now()+period
 }
 function remember(){
  // A partial editor read must not acknowledge changes to other dashboard data.
  baseline=new Map(raw.allScores.map(r=>[r.id,r.updated_at]));
  checkedAt()
 }
 function schedule(delay=0){
  clearTimeout(handle);
  label.hidden=!dashboard();
  if(stopped||label.hidden||running||!baseline)return;
  if(navigator.onLine===false){status('离线，等待重连',true);return}
  if(visible())handle=setTimeout(check,Math.max(delay,due-Date.now(),0))
 }
 function repaint(page){
  const x=window.scrollX,y=window.scrollY;
  const scrollable=()=>[...page.querySelectorAll('div,section')].filter(n=>n.scrollWidth>n.clientWidth+1||n.scrollHeight>n.clientHeight+1);
  const offsets=scrollable().map(n=>[n.scrollLeft,n.scrollTop]);
  const expanded=[...page.querySelectorAll('details')].map(n=>n.open);
  page.refreshScores();
  page.querySelectorAll('details').forEach((n,i)=>{if(expanded[i]!=null)n.open=expanded[i]});
  scrollable().forEach((n,i)=>{if(offsets[i]){n.scrollLeft=offsets[i][0];n.scrollTop=offsets[i][1]}});
  window.scrollTo(x,y)
 }
 async function check(){
  if(running||stopped)return;
  const page=dashboard();
  if(!ready(page)){schedule(wait);return}
  const current=()=>ready(page);
  running=true;
  try{
   const session=await API.session();
   if(session?.user?.id!==uid)throw Error('登录状态已变化');
   if(!current())return;
   // Only the last changed row's key and time plus a count, never a list of scores.
   const {data,count,error}=await sb.from('scores_v21').select('id,updated_at',{count:'exact'})
    .order('updated_at',{ascending:false}).order('id',{ascending:false}).range(0,0);
   if(!current())return;
   if(error||!Number.isInteger(count)||!Array.isArray(data)||data.length!==(count?1:0)||
      (count&&(!data[0].id||!data[0].updated_at)))throw Error('无法核对评分变化');
   const latest=data[0];
   if(count===baseline.size&&(!latest||baseline.get(latest.id)===latest.updated_at)){
    checkedAt();return
   }
   // Revalidate access and check again for user activity before committing the
   // complete snapshot. Never navigate, submit a form or overwrite local planning.
   await P.refreshData(null,{},current);
   if(!current())return;
   repaint(page);remember()
  }catch{
   if(current()){
    status('检查失败，稍后重试',true);
    due=Date.now()+retry
   }
  }finally{
   running=false;schedule(wait)
  }
 }
 function wake(){schedule()}
 function activity(){lastInput=Date.now()}
 function stop(){stopped=true;clearTimeout(handle)}
 function resume(){stopped=false;schedule()}
 for(const name of ['pointerdown','keydown','input','wheel'])document.addEventListener(name,activity,{capture:true,passive:true});
 document.addEventListener('visibilitychange',wake);
 for(const name of ['online','offline','focus'])window.addEventListener(name,wake);
 window.addEventListener('pagehide',stop);
 window.addEventListener('pageshow',resume);
 return {remember,schedule}
}
const autoScores=scoreWatcher();

$('reload').onclick=async()=>{if(!mayLeave())return;if(panel)panel.dirty=false;if(!loaded)return location.reload();if(!dirty()||await P.persist())location.reload();else if(confirm('当前窗口的修改未保存。放弃这些修改并读取服务器版本？')){loaded=false;location.reload()}};
$('signOut').onclick=()=>P.legacy('logout');$('openOriginal').onclick=()=>leaveWorkspace('tasks-admin');
try{await P.refreshData();autoScores.remember();draw()}catch(err){P.lastError=err;unavailable(err)}
finally{host.ready?.(window,uid)}
})();
