(function(){
'use strict';
const E=v=>P.e(v),name=id=>id?.startsWith('import:')?'历史导入':P.who(id);
const day=v=>v&&Number.isFinite(Date.parse(v))?new Date(Date.parse(v)+28800000).toISOString().slice(0,10):'—';
const num=Number.isFinite,fmt=(x,n=1)=>num(x)?x.toFixed(n):'—',sign=x=>num(x)?(x>0?'+':'')+fmt(x):'—';
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const pct=x=>num(x)?fmt(x*100)+'%':'—';
const ids=r=>E(r.course.class_id)+'<br><small class="muted">Lesson '+E(r.course.lesson)+'</small>';
const kind=r=>P.badge(P.kinds[r.kind],r.kind==='regular'?'good':r.kind==='practice'?'warn':'blue');
const button=(label,key,id='',cls='link')=>'<button type="button" class="'+cls+'" data-cal="'+key+'" data-ref="'+E(id)+'">'+E(label)+'</button>';
const select=(label,key,opts,current)=>'<label class="field">'+E(label)+'<select data-filter="'+key+'">'+P.opts(opts,current)+'</select></label>';
const nav=(label,key)=>button(label,'legacy',key,'btn');
const section=(title,body,actions='')=>'<section class="card"><div class="row between wb-gap"><h3>'+E(title)+'</h3><div class="row">'+actions+'</div></div>'+body+'</section>';
const note=t=>'<div class="note">'+E(t)+'</div>';
const status={pending:'待复评',started:'复评中',done:'已完成',cancelled:'已撤销'};
const diff=(a,b)=>num(a)&&num(b)?Math.abs(a-b):null;
function pair(r,x,manual=false){
 return {r,x,manual,d:r.total-x.total,dev:P.dims.map((_,i)=>diff(r.s[i],x.s[i]))}
}
// V2.1 uses the most recently updated expert score per Class ID.
// Explicitly assigned reviews are shown separately from random calibration.
function matched(k){
 const roles=new Map(P.s.members.map(m=>[m.user_id,m.compare_role]));
 const role=r=>roles.get(r.user_id)||(/^import:/.test(r.user_id)?r.user_id.slice(7):'none');
 const directed=new Set(P.s.reviews.filter(v=>v.assignedBy==='admin'&&v.status!=='cancelled').map(v=>v.scoreId));
 const available=P.s.scores.filter(r=>r.course.class_id&&num(r.total));
 const experts=new Map(),out=[];
 for(const x of available){
  if(role(x)!=='expert'||(x.kind!=='regular'&&x.kind!==k))continue;
  const c=x.course.class_id,prev=experts.get(c);
  if(!prev||(x.updated_at||'')>(prev.updated_at||''))experts.set(c,x)
 }
 for(const r of available){
  const x=experts.get(r.course.class_id);
  if(x&&r.kind===k&&role(r)==='regular')out.push(pair(r,x,directed.has(r.id)))
 }
 return out
}
// Two-way single-measure absolute agreement ICC(A,1), matching the V2.1 board.
function icc(rows){
 const n=rows.length;if(n<3)return null;
 const a=avg(rows.map(p=>p.r.total)),b=avg(rows.map(p=>p.x.total)),g=(a+b)/2;
 let ssr=0,sse=0;
 for(const {r,x} of rows){
  const m=(r.total+x.total)/2;
  ssr+=(m-g)**2;sse+=(r.total-m-a+g)**2+(x.total-m-b+g)**2
 }
 const msr=2*ssr/(n-1),msc=n*((a-g)**2+(b-g)**2),mse=sse/(n-1);
 const denominator=msr+mse+2*(msc-mse)/n;
 return denominator?(msr-mse)/denominator:null
}
function targets(rows,regular,count){
 const cfg=P.s.cfg||{},t={diff:[2,1],pass:[.85,.9],icc:[.75,.8],dim:[.95,.95],...cfg.targets};
 const enabled=t.enabled!==false&&cfg.targetsEnabled!==false;
 const eligible=regular&&enabled&&count>=30;
 const metrics=[
  ['diff','平均分差的绝对值',rows.length?Math.abs(avg(rows.map(p=>p.d))):null,x=>fmt(x,2)],
  ['pass','总分差 ≤ 5 分占比',avg(rows.map(p=>+(Math.abs(p.d)<=5))),pct],
  ['icc','ICC 一致性',icc(rows),x=>fmt(x,3)],
  ['dim','维度差 ≤ 1 分占比',avg(rows.flatMap(p=>p.dev.filter(num).map(x=>+(x<=1)))),pct]
 ];
 const lines=metrics.map(([key,label,value,format])=>{
  const limits=t[key],upper=key==='diff';
  const ok=num(value)&&(upper?value<=limits[0]:Math.round(value*100)>=Math.round(limits[0]*100));
  const outcome=eligible&&num(value)?P.badge(ok?'达标':'未达标',ok?'good':'warn'):'—';
  return [label,format(value),...(regular?limits.map(x=>(upper?'≤ ':'≥ ')+format(x)).concat(outcome):[])]
 });
 return section('一致性指标',P.table(['指标','当前值',...(regular?['初始阶段','稳定阶段','初始判定']:[])],lines)+
  note((!regular?'本组仅供校准参考。':!enabled?'目标判定已暂时停用。':'满 30 节不同课堂后判断初始目标。')+'ICC 至少需要 3 对可计算的评分，分母为零时不显示。'),regular?nav('目标设置','setup'):'')
}
function feedback(r,x){
 if(!P.isAdmin())return;
 const row=(a,b)=>{const d=diff(a,b);return [E(a??'—'),E(b??'—'),num(d)?P.badge(fmt(d),d>=2?'warn':'good'):'—']};
 const history=(r.feedbacks||[]).map(f=>'<div class="wb-proof"><b>'+E(f.author_name)+' · '+day(f.created_at)+'</b>'+
  (f.score_updated_at&&Date.parse(f.score_updated_at)!==Date.parse(r.updated_at)?'　'+P.badge('此后已改分','warn'):'')+
  '<p style="white-space:pre-wrap">'+E(f.body)+'</p></div>').join('');
 const d=P.drawer(x?'独立复评对比':'评分反馈',
  '<div class="row between wb-gap">'+kind(r)+button('首次评分详情','detail',r.id)+(x?button('专家评分详情','detail',x.id):'')+'</div>'+
  note(name(r.user_id)+' · '+r.scoreDay+' · '+r.course.level+' · '+r.course.lesson_type+(x?'　复评专家 '+name(x.user_id):''))+
  (x?P.table(['维度','首次','专家','绝对分差'],[...P.dims.map((label,i)=>[E(label),...row(r.s[i],x.s[i])]),['加权总分',...row(r.total,x.total)]]):'')+
  '<div class="stack wb-top"><h3>校准反馈</h3>'+(history||'<p class="muted">暂无反馈</p>')+
  '<label class="field">发送给 '+E(name(r.user_id))+'<textarea rows="4" maxlength="2000" placeholder="填写课堂证据、分歧点和具体建议"></textarea></label><button class="primary">发送反馈</button></div>',
  'Class '+r.course.class_id+' · Lesson '+r.course.lesson);
 d.querySelectorAll('[data-cal]').forEach(b=>b.onclick=()=>P.detail(b.dataset.ref));
 const send=d.querySelector('button.primary');
 send.onclick=async()=>{
  const body=d.querySelector('textarea').value.trim();
  if(!P.isAdmin()||send.disabled)return;
  if(!body)return P.toast('请先填写反馈。');
  send.disabled=true;
  try{
   const result=await P.rpc('add_score_feedback_v21',{p_score:r.id,p_body:body});
   if(result?.error)throw result.error;
  }catch(err){send.disabled=false;return P.toast(err.message||'反馈未保存，请检查登录状态。')}
  if(send.isConnected)P.close();
  try{await P.refreshData(['feedbacks']);P.refresh();P.toast('已发送评分反馈。')}
  catch{P.toast('反馈已发送，刷新后可查看最新记录。')}
 }
}
function page(el,key,opts={}){
 if(!P.isAdmin()){el.textContent='仅管理员可查看。';return}
 const state={user:opts.user||'',kind:opts.kind||(key==='review'?'':'regular'),from:opts.from||'',to:opts.to||'',progress:'',q:'',index:0};
 const range=r=>(!state.from||r.scoreDay>=state.from)&&(!state.to||r.scoreDay<=state.to);
 const person=r=>!state.user||r.user_id===state.user;
 const dates=()=>['from','to'].map((k,i)=>'<label class="field">'+(i?'至':'打分日期')+'<input type="date" data-filter="'+k+'" value="'+E(state[k])+'"></label>').join('');
 const byUser=rows=>select('首次打分人','user',[['','全部打分人'],...[...new Set([...rows.map(r=>r.user_id),...(state.user?[state.user]:[])])].map(id=>[id,name(id)])],state.user);
 const filters=body=>'<div class="card"><div class="row">'+body+button('重置筛选','reset')+'</div></div>';
 const table=(headers,lines)=>{
  const size=30,last=Math.max(0,Math.ceil(lines.length/size)-1);
  state.index=Math.min(state.index,last);
  const start=state.index*size;
  return P.table(headers,lines.slice(start,start+size))+(last?'<div class="row between wb-top">'+(state.index?button('上一页','prev'):'<span></span>')+
   '<span>第 '+(state.index+1)+' / '+(last+1)+' 页 · '+lines.length+' 条</span>'+(state.index<last?button('下一页','next'):'<span></span>')+'</div>':'')
 };
 const show=(r,x)=>button('查看对比','compare',r.id)+'<span hidden data-expert="'+E(x.id)+'"></span>';
 const detail=r=>button('查看','detail',r.id);
 function reviews(records){
  const rows=[...P.s.reviews,...P.s.cancelledReviews].filter(v=>!state.kind||records.get(v.scoreId)?.kind===state.kind)
   .sort((a,b)=>b.day.localeCompare(a.day));
  const done=rows.filter(v=>v.status==='done');
  const gaps=done.map(v=>diff(records.get(v.scoreId)?.total,records.get(v.expertScoreId)?.total)).filter(num);
  const filtered=rows.filter(v=>!state.progress||v.status===state.progress);
  return P.kpis([['复评任务',rows.length+' 条','已撤销 '+rows.filter(v=>v.status==='cancelled').length+' 条'],['待完成',rows.filter(v=>['pending','started'].includes(v.status)).length+' 条','含复评中'],['已完成',done.length+' 条'],['平均绝对分差',fmt(avg(gaps)),gaps.length+' 对可比较评分']])+
   section('专家复评任务','<div class="row wb-gap">'+select('看课类型','kind',[['','全部类型'],...Object.entries(P.kinds)],state.kind)+
    select('复评进度','progress',[['','全部'],...Object.entries(status)],state.progress)+button('查看一致性','alignment')+'</div>'+
    table(['安排日','课堂 / 课件','级别与课型','首次打分人','复评专家','看课类型','进度','操作'],filtered.map(v=>{
     const r=records.get(v.scoreId),x=v.status==='done'&&records.get(v.expertScoreId);
     return [E(v.day),r?ids(r):'—',r?E(r.course.level+' · '+r.course.lesson_type):'—',r?E(name(r.user_id)):'—',E(v.expert),r?kind(r):'—',
      P.badge(status[v.status]||v.status,v.status==='done'?'good':v.status==='cancelled'?'':'warn'),r?(x?show(r,x):detail(r)):'—']
    }))+note('复评完成后可对比八个维度。分配、撤销及任务管理沿用 V2.1 专家复评流程。'),nav('管理复评任务','review'))
 }
 function alignment(){
  const regular=state.kind==='regular',pairs=matched(state.kind);
  const eligible=pairs.filter(p=>range(p.r)&&person(p.r));
  const rows=eligible.filter(p=>!regular||!p.manual),n=rows.length;
  const manual=eligible.length-n;
  const count=new Set(rows.map(p=>p.r.course.class_id)).size;
  const details=eligible.filter(({r})=>!state.q||[r.course.class_id,r.course.lesson].some(x=>x.includes(state.q))).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d));
  const fields=select('复评范围','kind',Object.entries(P.kinds),state.kind)+byUser(pairs.map(p=>p.r))+dates();
  return filters(fields)+P.kpis([['配对课堂',count+' 节课',n+' 对评分'],['平均分差',sign(avg(rows.map(p=>p.d))),'打分人减专家'],['平均绝对分差',fmt(avg(rows.map(p=>Math.abs(p.d)))),'满分 100 分'],['总分差 ≤ 2 分',pct(avg(rows.map(p=>+(Math.abs(p.d)<=2)))),n+' 对评分']])+
   note('按首次打分日期筛选。同一 Class ID 取最近更新的专家评分配对。'+(regular?'定向复评 '+manual+' 对，列在逐课明细中，单独展示，不计入一致性。':'此组不计入常规一致性。'))+
   targets(rows,regular,count)+section('各维度的评分差异',P.table(['维度','有效配对','平均绝对分差','单项差 ≥ 2 分','所占比例'],P.dims.map((label,i)=>{
    const a=rows.map(p=>p.dev[i]).filter(num),k=a.filter(v=>v>=2).length;
    return [E(label),a.length,fmt(avg(a),2),k,a.length?P.bar(k,a.length,'var(--amber)')+' '+pct(k/a.length):'—']
   })))+
   section('逐课对比 · '+details.length+' 对',table(['课堂 / 课件','打分人','首次总分','专家总分','绝对分差','分差最大维度','配对范围','操作'],details.map(({r,x,d,dev,manual})=>{
    const max=Math.max(...dev.filter(num));
    return [ids(r),E(name(r.user_id)),fmt(r.total),fmt(x.total),P.badge(fmt(Math.abs(d)),Math.abs(d)>5?'warn':'good'),
     max>0?E(P.dims[dev.indexOf(max)])+' · '+max:'—',manual?'定向复评':'同课堂',show(r,x)]
   })),'<input data-filter="q" value="'+E(state.q)+'" placeholder="Class ID / Lesson ID">'+button('查找','find')+button('复评任务','review'))
 }
 function practice(){
  const trials=P.s.scores.filter(r=>r.kind==='practice'),rows=trials.filter(r=>range(r)&&person(r));
  const matches=new Map(matched('practice').map(p=>[p.r.id,p]));
  const shown=rows.filter(r=>!state.progress||(state.progress==='done')===matches.has(r.id));
  const members=P.s.members.filter(m=>m.user_id&&(m.compare_role==='regular'||m.practice||trials.some(r=>r.user_id===m.user_id))&&(!state.user||m.user_id===state.user));
  const periods=P.s.trialPeriods.filter(person),pending=P.s.tasks.filter(t=>t.purpose==='practice'&&['pending','started'].includes(t.status)&&(!state.user||state.user===t.assigned_to));
  const complete=rows.filter(r=>matches.has(r.id));
  return filters(byUser([...members,...trials])+dates()+button('查看试打分差','alignment'))+
   P.kpis([['当前试打人数',members.filter(m=>m.practice&&m.active).length+' 人'],['当前待打',pending.length+' 节课','仅统计已标记试打的任务'],['区间试打量',rows.length+' 份','仅计工作量'],['已配对',complete.length+' 份','同课堂有专家评分']])+
   section('人员试打与反馈',P.table(['打分人','当前状态','当前待打','区间试打','已配对','平均绝对分差'],members.map(m=>{
    const mine=rows.filter(r=>r.user_id===m.user_id),pairs=mine.map(r=>matches.get(r.id)).filter(Boolean);
    return [button(m.name,'user',m.user_id),P.badge(!m.active?'停用':m.practice?'试打中':periods.some(p=>p.user_id===m.user_id)?'已结束':'未开启',m.practice?'blue':''),pending.filter(t=>t.assigned_to===m.user_id).length,mine.length,pairs.length,fmt(avg(pairs.map(p=>Math.abs(p.d))))]
   }))+'<details class="wb-top"><summary>试打阶段记录 · '+periods.length+' 条</summary>'+P.table(['打分人','生效日','结束日'],periods.map(p=>[E(name(p.user_id)),day(p.started_at),p.ended_at?day(p.ended_at):'进行中']))+'</details>',nav('管理试打状态','setup'))+
   section('试打记录与校准反馈 · '+shown.length+' 份',table(['打分日期','课堂 / 课件','级别','打分人','总分','复评对比','反馈','操作'],shown.map(r=>[
    E(r.scoreDay),ids(r),E(r.course.level),E(name(r.user_id)),fmt(r.total),matches.has(r.id)?show(r,matches.get(r.id).x):'未配对',
    button('反馈 ('+r.feedbacks.length+')','feedback',r.id),detail(r)+'　'+button('调整类型','mark',r.id)
   ])),select('配对状态','progress',[['','全部'],['done','已配对'],['open','未配对']],state.progress)+nav('原评分看板','board'))
 }
 function draw(){
  if(!P.isAdmin()){el.textContent='仅管理员可查看。';return}
  const records=new Map(P.s.scores.map(r=>[r.id,r]));
  el.innerHTML=key==='practice'?practice():key==='review'?reviews(records):alignment();
  el.querySelectorAll('[data-filter]').forEach(b=>{
   const k=b.dataset.filter;
   if(k==='q'){b.onkeydown=ev=>{if(ev.key==='Enter')el.querySelector('[data-cal=find]').click()};return}
   b.onchange=()=>{
    const next={...state,[k]:b.value};
    if(next.from&&next.to&&next.from>next.to){b.value=state[k];return P.toast('开始日期不能晚于结束日期。')}
    state[k]=b.value;state.index=0;if(k==='kind')state.user='';draw()
   }
  });
  el.querySelectorAll('[data-cal]').forEach(b=>b.onclick=()=>{
   if(!P.isAdmin())return;
   const k=b.dataset.cal,id=b.dataset.ref;
   if(k==='legacy')return P.legacy(id);
   if(k==='review')return P.go('review');
   if(k==='alignment')return P.go('alignment',{...state,kind:key==='practice'?'practice':state.kind||'regular'});
   if(k==='reset')return page(el,key);
   if(k==='detail')return P.detail(id);
   if(k==='feedback'||k==='compare')return feedback(records.get(id),k==='compare'?records.get(b.nextElementSibling.dataset.expert):null);
   if(k==='mark')return P.mark([id]);
   if(k==='user'){state.user=id;state.progress=''}
   if(k==='find')state.q=el.querySelector('[data-filter=q]').value.trim();
   state.index=k==='prev'?state.index-1:k==='next'?state.index+1:0;draw()
  });
 }
 el.refreshScores=draw;
 draw()
}
for(const key of ['review','alignment','practice'])P.pages[key]=(el,opts)=>page(el,key,opts);
})();
