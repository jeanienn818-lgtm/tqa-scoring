/* Administrator follow-up queue. Only ctx.save persists manual decisions. */
(function(root) {
'use strict';
const OPT='已优化，等待复测';
const states=['待跟进',OPT,'仍然存在','部分改善','未触发','暂无法判断','已解决','暂停'];
const priorities=['P0','高','一般'];
const active=f=>!['已解决','暂停'].includes(f.status);
const open=t=>['pending','started'].includes(t.status);
const key=c=>c.level+'|'+c.lesson;
const past=(a,b)=>String(b||'').localeCompare(String(a||''));
const distinct=a=>new Set(a).size;
const month=d=>String(d||'').slice(0,7);
const omitted=c=>['topic','onboarding'].includes(String(c?.lesson_type||c?.lessonType||c?.type||'').trim().toLowerCase());
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function deadline(day,priority){
 if(!valid(day)||priority==='P0')return day;
 const d=new Date(day),n=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+(priority==='高'?1:2));
 d.setUTCDate(Math.min(n,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 return d.toISOString().slice(0,10);
}
function eligible(c,f) {
 if(!c||!c.class_id||key(c)!==key(f)||omitted(c))return false;
 if(f.lesson_type&&c.lesson_type&&String(c.lesson_type).toLowerCase()!==String(f.lesson_type).toLowerCase())return false;
 if(f.version&&String(c.course_version)!==String(f.version))return false;
 if(f.fixedDate&&(!valid(c.completion_date)||c.completion_date<f.fixedDate||(!f.version&&c.completion_date===f.fixedDate)))return false;
 if(f.status===OPT&&!f.fixedDate&&!f.version)return false;
 return true;
}
function add(m,k,v){if(!m.has(k))m.set(k,[]);m.get(k).push(v)}
function build(ctx) {
 const {plans,pool,fixes,today}=ctx;
 const scores=ctx.scores.filter(r=>!omitted(r)&&Number.isFinite(r.total));
 const tasks=ctx.tasks.filter(t=>!omitted(t.course));
 const previous=new Date(ctx.month+'-01');previous.setUTCMonth(previous.getUTCMonth()-1);
 const start=ctx.prev||previous.toISOString().slice(0,7);
 const inRange=d=>valid(d)&&month(d)>=start&&month(d)<=ctx.month&&d<=today;
 const index=new Map(pool.map(c=>[c.class_id,c])),scored=new Map(),live=new Map(),supply=new Map(),seen=new Set(),ids=new Map(),action=new Map(),gap=new Map();
 const grade=new Map(scores.map(r=>[r.id,r]));
 for(const p of plans)for(const a of p.assignments||[]){
   for(const id of a.fixIds||[])add(action,JSON.stringify([p.label,a.course.class_id]),id);
 }
 for(const t of tasks){
   const raw=t.course||{}, known=index.get(t.class_id), c={...raw,lesson_type:raw.lesson_type||known?.lesson_type||grade.get(t.score_id)?.lessonType||''};
   if(c&&!index.has(t.class_id))index.set(t.class_id,c);
   if(open(t)&&c)add(live,key(c),t);
   if(open(t)||t.status==='done')seen.add(t.class_id);
   if(t.status==='cancelled'||!c||c.type!=='正式课'||!c.lesson_type||month(ctx.day(t.published_at))!==ctx.month)continue;
   const k=c.level+'|'+c.lesson_type;
   if(!gap.has(k))gap.set(k,{level:c.level,lesson_type:c.lesson_type,tasks:[],done:new Set(),expired:new Set(),pending:new Set(),extra:new Set()});
   const g=gap.get(k);g.tasks.push(t);
   if(t.status==='done'&&grade.get(t.score_id)?.classId===t.class_id)g.done.add(t.class_id);
   if(t.status==='expired')g.expired.add(t.class_id);
   if(open(t))g.pending.add(t.class_id);
   if(open(t)&&t.kind==='extra')g.extra.add(t.class_id);
 }
 const notices=[];
 for(const r of scores) {
   seen.add(r.classId);
   if(!r.lesson||!r.level)continue;
   const c=index.get(r.classId);
   const subtype=r.lessonType||c?.lesson_type||(r.type==='体验课'?'TRIAL':'');
   const course={class_id:r.classId,level:r.level,lesson:r.lesson,lesson_type:subtype,course_version:r.courseVersion||c?.course_version||'',completion_date:r.completionDate||c?.completion_date||''};
   const entry={r,course};ids.set(r.id,entry);add(scored,key(r),entry);
 }
 for(const c of pool)if(!seen.has(c.class_id)&&valid(c.completion_date)&&c.completion_date<=today)add(supply,key(c),c);
 const free=[...supply.values()].flat();
 const deficits=[];
 for(const g of gap.values()) {
   const belongs=c=>c.level===g.level&&c.lesson_type===g.lesson_type&&month(c.completion_date)===ctx.month&&c.completion_date<=today;
   const capacity=distinct(pool.filter(belongs).map(c=>c.class_id));
   const goal=Math.min(ctx.target||3,capacity||Infinity),missing=Math.max(0,goal-g.done.size-g.extra.size);
   if(!missing)continue;
   const count=free.filter(belongs).length;
   deficits.push({...g,missing,count,goal});
 }
 for(const arr of scored.values()) {
   arr.sort((a,b)=>past(a.r.scoreDay,b.r.scoreDay)||past(a.course.completion_date,b.course.completion_date));
   const recent=arr.filter(({r})=>inRange(r.scoreDay)&&(String(r.issues||'').trim()||r.issueItems?.length||r.low?.length));
   const count=distinct(recent.map(e=>e.r.classId).filter(Boolean));
   const severe=arr.flatMap(e=>(e.r.issueItems||[]).filter(i=>i.priority==='P0').map(item=>({...e,item})));
   const samples=severe.length?severe:count>=2?[{...recent[0],item:recent[0].r.issueItems?.[0]}]:[];
   const listed=new Set();
   for(const {r,course,item} of samples){
     const issue=String(item?.description||r.issues||r.low?.[0]||item?.root||'核对历史问题').slice(0,1000).trim();
     if(listed.has(issue)||fixes.some(f=>key(f)===key(course)&&(f.issue===issue||f.sourceId===r.id&&f.originalIssue===issue)))continue;
     listed.add(issue);
     notices.push({level:course.level,lesson:course.lesson,lesson_type:course.lesson_type,priority:severe.length?'P0':'高',since:r.scoreDay||today,sourceId:r.id,sourceClassId:r.classId,originalIssue:issue,issue,count});
   }
 }
 notices.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||b.count-a.count);
 const queue=fixes.map(f=>{
   const origin=f.sourceClassId||ids.get(f.sourceId)?.r.classId;
   const used=new Set((f.history||[]).map(x=>x.classId).filter(Boolean));
   const submitted=(scored.get(key(f))||[]).filter(e=>e.r.classId!==origin&&eligible(e.course,f)&&
     (!e.course.completion_date||e.course.completion_date<=today)&&
     e.r.scoreDay&&e.r.scoreDay>=(f.since||f.created||'')&&e.r.scoreDay<=today);
   const waiting=(live.get(key(f))||[]).filter(t=>t.class_id!==origin&&eligible(t.course,f));
   const options=(supply.get(key(f))||[]).filter(c=>c.class_id!==origin&&!used.has(c.class_id)&&eligible(c,f)&&
     (!root.TQAEngine?.fixEligible||root.TQAEngine.fixEligible(c,f)));
   const linked=tasks.filter(t=>t.status==='done'&&t.score_id&&grade.get(t.score_id)?.classId===t.class_id&&action.get(JSON.stringify([t.label,t.class_id]))?.includes(f.id));
   const candidates=submitted.filter(e=>!used.has(e.r.classId));
   const planned=candidates.filter(e=>linked.some(t=>t.score_id===e.r.id));
   const due=f.due||deadline(f.fixedDate||f.since||f.created,f.priority);
   return {f,waiting,candidates,planned,options,due,arr:scored.get(key(f))||[],submitted};
 }).sort((a,b)=>Number(active(b.f))-Number(active(a.f))||priorities.indexOf(a.f.priority)-priorities.indexOf(b.f.priority)||String(a.due).localeCompare(String(b.due)));
 return {queue,notices,deficits,start,scored,ids};
}
function render(el,ctx,opts={}) {
 const {esc:E,today}=ctx;
 const {queue,notices,deficits,start,scored,ids}=build(ctx);
 const pending=queue.filter(q=>active(q.f));
 const badge=(text,tone='')=>'<span class="tp-badge '+tone+'">'+E(text)+'</span>';
 const option=(value,label,sel)=>'<option value="'+E(value)+'"'+(String(value)===String(sel)?' selected':'')+'>'+E(label)+'</option>';
 const button=(verb,id,label,primary=false)=>'<button type="button" class="tp-btn'+(primary?' primary':'')+'" data-rt="'+verb+'" data-i="'+id+'">'+label+'</button>';
 const table=(headers,rows)=>'<div class="tp-table"><table><thead><tr>'+headers.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
 const row=values=>'<tr>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 const info=f=>'<b>'+E(f.level)+' · '+E(f.lesson)+'</b><div class="tp-note">'+E(f.lesson_type||'待核对课型')+'</div>';
 const wrap=s=>'<div style="white-space:pre-wrap;overflow-wrap:anywhere;min-width:165px;max-width:460px">'+E(s)+'</div>';
 const text=v=>E(v||'—');
 const chip=n=>'<span class="tp-note">'+E(n)+'</span>';
 const datever=f=>[f.fixedDate,f.version&&'版本 '+f.version].filter(Boolean).join(' · ')||'未指定';
 const link=r=>/^https?:\/\/[^\s]+$/i.test(r.url||'')?'<a rel="noopener noreferrer" target="_blank" href="'+E(r.url)+'">'+E(r.classId)+' ↗</a>':text(r.classId);
 const label='补看与复测';
 el.innerHTML='<div class="tp-kpis">'+[
  ['跟进中',pending.length],['到期或逾期',pending.filter(q=>q.due&&q.due<=today).length],['已评分待核查',pending.filter(q=>q.planned.length).length],['已解决',queue.filter(q=>q.f.status==='已解决').length]
 ].map(([title,n])=>'<div class="tp-kpi"><small>'+title+'</small><strong>'+n+'</strong></div>').join('')+'</div>'+
 '<div class="tp-card"><div class="tp-row"><h2>'+label+'</h2>'+button('new',0,'新增问题',true)+button('optimized',0,'标记已优化')+'</div>'+
 '<p class="tp-note">跨月持续跟进。修复后的课堂完成打分时，由管理员核对原场景并填写结论。未触发场景的课堂仍保留跟进。</p>'+
 '<div data-editor hidden></div><div class="tp-row"><label>状态 <select data-filter>'+[['active','跟进中'],['all','全部状态'],...states.map(s=>[s,s])].map(a=>option(...a,'active')).join('')+'</select></label>'+
 '<label>查找 <input type="search" data-search placeholder="Lesson ID、级别、问题"></label></div><div data-list></div></div>'+
 '<div class="tp-card"><h3>正式课待补看 · '+E(ctx.month)+'</h3><p class="tp-note">仅列本月已发布的课型。按下次固定任务发布时估算，未完成的旧固定任务届时失效，仍在进行的临时任务预留名额。可用量取本月池内无进行中任务、未评的课堂。</p>'+
 (deficits.length?table(['级别与课型','计划目标','已评','待评','已失效','预计缺口','可用','相关批次','安排'],deficits.map((g,i)=>row([E(g.level)+' · '+E(g.lesson_type),E(g.goal),g.done.size,g.pending.size,g.expired.size,badge(g.missing,'warn'),g.count,wrap([...new Set(g.tasks.map(t=>t.label))].join('、')),button('makeup',i,'补看')]))):'<p>当前已发布的任务中没有预计缺口。尚未下发的课型见月度覆盖。</p>')+'</div>'+
 '<div class="tp-card"><h3>建议复查的历史记录</h3><p class="tp-note">优先列历史 P0，其次列 '+E(start)+' 至 '+E(ctx.month)+' 至少两节不同课堂有低分原因或问题记录的 Lesson ID。同一课件可能有不同问题，请核对原文后再登记。只统计常规评分。</p>'+
 (notices.length?table(['级别与课件','推荐依据','问题摘录','来源课堂','操作'],notices.map((f,i)=>row([info(f),f.priority==='P0'?badge('历史 P0','bad'):E(f.count)+' 节有记录',wrap(f.issue.slice(0,110)+(f.issue.length>110?'…':'')),link(ids.get(f.sourceId).r),button('adopt',i,'核对并登记')]))):'<p>当前没有新增的推荐。</p>')+'</div>';
 const find=s=>el.querySelector(s),editor=find('[data-editor]'),select=find('[data-filter]'),query=find('[data-search]');
 function cards() {
   const q=query.value.trim().toLowerCase(),tab=select.value;
   const rows=[];
   queue.forEach(({f,planned,waiting,options,due},i)=>{
     if(tab!=='all'&&(tab==='active'?!active(f):tab!==f.status))return;
     const haystack=[f.lesson,f.level,f.lesson_type,f.issue,f.note].join(' ').toLowerCase();
     if(q&&!haystack.includes(q))return;
     const dueText=active(f)&&due&&due<=today?badge(due,due<today?'bad':'warn'):text(active(f)?due:'');
     const conclusion=[...(f.history||[])].reverse().find(x=>x.classId);
     rows.push(row([info(f),badge(f.priority,f.priority==='P0'?'bad':'')+wrap(f.issue),text(f.since||f.created)+'<br>'+chip(datever(f)),badge(f.status,active(f)?'warn':f.status==='已解决'?'good':'')+'<br>'+chip('最近核查 '+(conclusion?.day||'—')),dueText,
       active(f)?(planned.length?badge('待核查 '+planned.length,'good')+'<br>':'')+chip('在途 '+waiting.length+' · 可选 '+options.length):'—',
       '<div class="tp-row">'+button('edit',i,'记录 / 核查')+(active(f)?button('mark',i,'已优化')+(options.length?button('plan',i,'安排复测'):'' ):'')+'</div>']));
   });
   find('[data-list]').innerHTML=rows.length?table(['级别与课件','问题','首次发现 / 优化','进度','建议复查日','派发情况','操作'],rows):'<p class="tp-note">没有匹配的跟进项。可手动新增，或从下方历史记录中登记问题。</p>';
 }
 select.onchange=query.oninput=cards;
 cards();

 function edit(seed) {
   const f={level:'Lv1',lesson:'',since:today,status:'待跟进',priority:'一般',...seed};
   editor.hidden=false;
   editor.innerHTML='<form class="tp-tip" data-form><h3>'+(f.id?'更新问题记录':'登记跟进问题')+'</h3>'+
    '<div class="tp-grid"><label>级别<select name="level" '+(f.id?'disabled':'')+'>'+Array.from({length:6},(_,a)=>option('Lv'+(a+1),'Lv'+(a+1),f.level)).join('')+'</select></label>'+
    '<label>Lesson ID<input required name="lesson" inputmode="numeric" pattern="[0-9]+" maxlength="32" '+(f.id?'readonly':'')+' value="'+E(f.lesson)+'"></label>'+
    '<label>首次发现<input name="since" required type="date" max="'+E(today)+'" value="'+E(f.since)+'"></label>'+
    '<label>紧急程度<select name="priority">'+priorities.map(p=>option(p,p,f.priority)).join('')+'</select></label></div>'+
    '<label>问题描述<textarea name="issue" required rows="2" maxlength="1000" style="width:100%" placeholder="记录课中现象和需要再次确认的动作">'+E(f.issue||'')+'</textarea></label>'+
    '<div class="tp-grid"><label>跟进状态<select name="status">'+states.map(s=>option(s,s,f.status)).join('')+'</select></label>'+
    '<label>优化上线日期<input type="date" name="fixedDate" max="'+E(today)+'" value="'+E(f.fixedDate||'')+'"></label>'+
    '<label>上线版本号<input name="version" value="'+E(f.version||'')+'" maxlength="48" placeholder="与完课表一致，如 2"></label>'+
    '<label>建议复查日<input type="date" name="due" value="'+E(f.autoDue?'':f.due||'')+'"></label></div>'+
    '<p class="tp-note">标记“已优化，等待复测”时至少填上线日期或版本号。只填日期时，从次日完课开始筛选。版本精确匹配，两项都填时需同时满足，可选同日该版本。留空复查日按 P0 当天、高优先级一个月、一般两个月计算。</p>'+
    '<div data-evidence></div><label>核查结论或进度备注<textarea name="note" rows="2" maxlength="1000" style="width:100%">'+E(f.note||'')+'</textarea></label>'+
    '<div data-error role="alert" class="tp-warn" hidden></div><div class="tp-row"><button type="submit" class="tp-btn primary">保存记录</button>'+button('close',0,'取消')+'</div></form>'+
    (f.history?.length?'<details><summary>查看 '+f.history.length+' 次更新</summary>'+table(['登记日','状态','优化条件','关联 Class ID','分数','进度备注'],[...f.history].reverse().map(h=>row([text(h.day),text(h.status),E(datever(h)),text(h.classId),E(h.total??'—'),wrap(h.note||'—')])) )+'</details>':'');
   const form=find('[data-form]'),val=k=>form.elements.namedItem(k)?.value.trim()||'';
   const read=()=>{
     const level=val('level'),lesson=val('lesson'),k=level+'|'+lesson;
     const subtype=[...new Set([...ctx.pool.filter(c=>key(c)===k).map(c=>c.lesson_type),...(scored.get(k)||[]).map(e=>e.course.lesson_type)].filter(Boolean))];
     return {level,lesson,lesson_type:f.lesson_type&&key(f)===k?f.lesson_type:subtype.length===1?subtype[0]:'',priority:val('priority'),since:val('since'),issue:val('issue'),status:val('status'),fixedDate:val('fixedDate'),version:val('version'),due:val('due'),note:val('note')};
   };
   function evidence() {
     const x=read(),arr=scored.get(key(x))||[];
     const source=key(x)===key(f)?f.sourceClassId||ids.get(f.sourceId)?.r.classId:null;
     const match=arr.filter(({r,course})=>r.classId!==source&&r.classId&&eligible(course,x)&&(!course.completion_date||course.completion_date<=today)&&r.scoreDay&&r.scoreDay>=x.since&&r.scoreDay<=today);
     const related=ctx.pool.filter(c=>key(c)===key(x)&&c.completion_date<=today&&eligible(c,x));
     const seen=new Set([...ctx.tasks.filter(t=>open(t)||t.status==='done').map(t=>t.class_id),...ctx.scores.map(r=>r.classId)]);
     const available=related.filter(c=>!seen.has(c.class_id));
     const show=entry=>{
       const {r,course}=entry,marked=match.includes(entry);
       const words=[...(r.low||[]),r.issues,...(r.issueItems||[]).map(z=>[z.priority,z.at,z.description].filter(Boolean).join(' · '))].filter(Boolean).join('\n');
       return row([link(r),text(course.completion_date),text(course.course_version),text(r.scoreDay),E(r.total),source===r.classId?badge('初始记录'):marked?badge('可核查','good'):'—',words?wrap(words):'—']);
     };
     find('[data-evidence]').innerHTML='<p><b>'+text(x.lesson_type)+'</b>　符合条件的可选课堂 '+available.length+' 节　可核查 '+distinct(match.map(z=>z.r.classId))+' 节</p>'+
       '<label>关联复测评分<select name="evidence">'+option('','仅记录进度，不关联课堂','')+match.map(e=>option(e.r.id,[e.course.completion_date||'无完课日',e.r.classId,'版本 '+(e.course.course_version||'—'),e.r.total+' 分',ctx.who(e.r.user_id)].join(' · '),null)).join('')+'</select></label>'+
       (arr.length?'<details><summary>展开历史评分及问题原文 · '+arr.length+' 份评分</summary>'+table(['Class ID','完课','版本','打分日期','总分','可关联','问题原文'],[...arr].sort((a,b)=>past(a.course.completion_date,b.course.completion_date)||past(a.r.scoreDay,b.r.scoreDay)).map(show))+'</details>':'');
   }
   for(const k of ['level','lesson','since','fixedDate','version','status'])form.elements.namedItem(k).onchange=evidence;
   evidence();
   form.onsubmit=async e=>{
     e.preventDefault();
     const err=find('[data-error]');
     const fail=m=>{err.hidden=false;err.textContent=m};
     const x=read(),ref=ids.get(val('evidence'));
     if(!/^Lv[1-6]$/.test(x.level)||!x.issue||!/^\d+$/.test(x.lesson)||!valid(x.since)||x.since>today)return fail('请填写有效的级别、Lesson ID、发现日期和问题描述。');
     if(x.status===OPT&&!x.fixedDate&&!x.version)return fail('请填写优化上线日期或上线版本号。');
     if(x.fixedDate&&(!valid(x.fixedDate)||x.fixedDate>today))return fail('优化上线日期不能晚于今天。');
     if(x.due&&(!valid(x.due)||x.due<(x.fixedDate||x.since)))return fail('请检查建议复查日，不能早于跟进起点。');
     if((f.sourceId||f.id)&&key(x)!==key(f))return fail('来源课堂的级别与 Lesson ID 已固定。如需登记其他课程，请手动新增。');
     if(ref&&(!eligible(ref.course,x)||ref.r.scoreDay<x.since||ref.r.classId===f.sourceClassId))return fail('该记录与当前复测条件不匹配，请重新选择。');
     if(ctx.fixes.some(g=>g.id!==f.id&&key(g)===key(x)&&g.issue.trim()===x.issue))return fail('该课的问题已登记，请在原记录上更新。');
     const decided=['已解决','部分改善','仍然存在','未触发','暂无法判断'].includes(x.status);
     if(decided&&!ref&&!x.note)return fail('请关联一条复测评分，或填写核查结论及依据。');
     x.autoDue=!x.due;
     if(x.autoDue)x.due=deadline(x.fixedDate||x.since,x.priority);
     const item={...x,day:today,classId:ref?.r.classId||'',scoreId:ref?.r.id||'',total:ref?.r.total??null,scoreDay:ref?.r.scoreDay||'',reviewedDate:ref?.course.completion_date||'',reviewedVersion:ref?.course.course_version||''};
     const rec={...f,...x,id:f.id||crypto.randomUUID(),created:f.created||today,updated:today,history:[...(f.history||[]),item]};
     if(ref)rec.lastChecked=today;
     const previous=ctx.fixes;
     ctx.fixes=f.id?previous.map(g=>g.id===f.id?rec:g):[...previous,rec];
     const submit=form.querySelector('button[type="submit"]');submit.disabled=true;
     try { await ctx.save() } catch(error) {
       ctx.fixes=previous;
       submit.disabled=false;fail('未能保存，请重试。'+(error?.message||''));return;
     }
     ctx.notify('已保存跟进记录');
     if(el.contains(form)){ render(el,ctx); if(!active(rec)){const statuses=find('[data-filter]');statuses.value='all';statuses.onchange()} }
   };
   editor.scrollIntoView?.({block:'nearest'});
 }
 el.onclick=e=>{
   const b=e.target.closest('button[data-rt]');
   if(!b||!el.contains(b))return;
   const i=Number(b.dataset.i),q=queue[i],f=q?.f;
   switch(b.dataset.rt){
     case 'close':editor.hidden=true;editor.innerHTML='';return;
     case 'new':return edit({});
     case 'optimized':return edit({status:OPT});
     case 'adopt':return edit(notices[i]);
     case 'edit':return edit(f);
     case 'mark':return edit({...f,status:OPT,due:'',note:''});
     case 'makeup':return ctx.goto('assign',{level:deficits[i].level,lesson_type:deficits[i].lesson_type});
     case 'plan':return ctx.goto('assign',{level:f.level,lesson:f.lesson,lesson_type:f.lesson_type,fixId:f.id,fixedDate:f.fixedDate,version:f.version});
   }
 };
 if(opts?.fixId){const f=queue.find(q=>q.f.id===opts.fixId)?.f;if(f)edit(f)}
}
root.TQARetest={render,build,eligible,deadline};
if(typeof module!=='undefined'&&module.exports)module.exports=root.TQARetest;
})(globalThis);