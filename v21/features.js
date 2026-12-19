"use strict";
window.P={s:{},pages:{},today:'',next:'',kinds:{regular:'常规看课',practice:'试打分',test:'上线跟踪打分'},dims:window.TQA_V21.zh.dimensions.map(d=>d.n),levels:['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6']};
(function(){
const s=P.s,$=i=>document.getElementById(i),e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
let timer,uid=0,focusReturn;
function badge(t,k=''){return '<span class="badge '+(k==='warn'?'amber':e(k))+'">'+e(t)+'</span>'}
function table(head,rows,msg='当前范围暂无记录'){return '<div class="scroll"><table><thead><tr>'+head.map(h=>'<th>'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+(v??'—')+'</td>').join('')+'</tr>').join(''):'<tr><td class="empty" colspan="'+head.length+'">'+e(msg)+'</td></tr>')+'</tbody></table></div>'}
const kpis=a=>'<div class="kpiSet">'+a.map(([k,v,h])=>'<div class="metric"><span>'+e(k)+'</span><strong>'+e(v)+'</strong>'+(h!=null?'<small>'+e(h)+'</small>':'')+'</div>').join('')+'</div>';
const opts=(a,x)=>a.map(y=>{const [v,t]=Array.isArray(y)?y:[y,y];return '<option value="'+e(v)+'" '+(String(v)===String(x)?'selected':'')+'>'+e(t)+'</option>'}).join('');
const bar=(n,m,color='var(--teal)')=>'<span class="track"><i style="width:'+Math.min(100,Math.max(0,(+n/+m*100)||0))+'%;background:'+e(color)+'"></i></span>';
function download(name,blob){if(!P.isAdmin())return;const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000)}
function csv(name,rows){if(!P.isAdmin())return;const q=v=>{let str=String(v??'');if(/^\s*[=+@-]/.test(str))str="'"+str;return '"'+str.replaceAll('"','""')+'"'};download(name+(/\.csv$/i.test(name)?'':'.csv'),new Blob(['\ufeff'+rows.map(row=>row.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))}
function toast(msg){const t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,3900)}
function log(text){s.logs.unshift({text,at:P.today+' · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})});if(P.updateNav)P.updateNav();P.delaySave?.()}
function close(){if(!$('veil').hidden){$('veil').hidden=true;$('sheetBody').innerHTML='';document.body.classList.remove('editing');if(focusReturn?.isConnected)focusReturn.focus?.({preventScroll:true})}}
function drawer(title,body,sub=''){if($('veil').hidden)focusReturn=document.activeElement;$('sheetTitle').textContent=title;$('sheetNote').textContent=sub;$('sheetBody').innerHTML=body;$('veil').hidden=false;document.body.classList.add('editing');$('sheetBody').scrollTop=0;$('dismiss').focus();return $('sheetBody')}
const who=id=>s.members.find(m=>m.user_id===id)?.name||'未指定';
const avg=a=>a.length?(a.reduce((t,v)=>t+Number(v||0),0)/a.length).toFixed(1):'—';
function regular(){const g=new Map();for(const r of s.scores.filter(r=>r.kind==='regular')){const id=r.course.class_id;if(!g.has(id))g.set(id,[]);g.get(id).push(r)}
 return [...g.values()].map(a=>a.length===1?a[0]:{...a[0],total:+avg(a.map(r=>r.total)),s:P.dims.map((_,i)=>+avg(a.map(r=>r.s[i])))})}
// Assignment to administrators is limited to the signed-in administrator.
P.owner=()=>s.members.find(m=>m.role==='admin'&&m.user_id===s.me&&m.active&&!m.deleted)||null;
P.isAssignee=m=>!!m&&m.user_id&&m.active&&!m.deleted&&!m.practice&&(m.role==='admin'?m.user_id===P.owner()?.user_id:m.compare_role==='regular');
function ctx(){
 const D=TQAPlanData,sc=s.scores.filter(r=>r.kind==='regular');
 const scores=sc.map(r=>{const c=r.course;return {...r,classId:c.class_id,type:c.type,lesson:c.lesson,level:c.level,lessonType:c.lesson_type,completionDate:c.completion_date,courseVersion:c.course_version,country:c.country,teacher:c.teacher,url:c.url,issues:r.issue,low:r.low?[r.low]:[],issueItems:P.issueRows(r).map(x=>({priority:x.priority,root:x.category,description:x.issue,at:x.time}))}}),byId=new Set(sc.map(r=>r.id));
 const a={...D.pack(s),today:P.today,month:s.month,prev:D.monthShift(s.month),day:D.day,who,esc:e,notify:toast,valid:()=>P.isAdmin(),uid:s.me,selfReviewId:s.me,members:s.members.filter(P.isAssignee),scores,tasks:s.tasks.filter(t=>t.score_id?byId.has(t.score_id):t.purpose==='regular'),practice:s.scores.filter(r=>r.kind==='practice'),goto:(t,o)=>P.go(({coverage:'formal',trial:'trial',assign:'assign'})[t]||t,o),refresh:async()=>P.refresh()};
 a.save=async()=>{Object.assign(s,D.pack(a));P.updateNav?.();if(!await P.persist())throw Error('规划未保存，请检查当前窗口的登录状态或刷新后重试。')};return a;
}
Object.assign(P,{e,table,kpis,opts,bar,download,csv,toast,log,close,drawer,who,avg,regular,ctx,badge,uid:()=>crypto.randomUUID(),pct:(n,d)=>d?(Math.round(n/d*1000)/10)+'%':'—',total:points=>Math.round(points.reduce((a,b,i)=>a+Number(b)*window.TQA_V21.zh.dimensions[i].w,0)*100)/10});
P.mark=(ids,cb)=>{
 if(!P.isAdmin()||P.isWorkbench?.())return;
 const set=new Set(ids),rows=s.scores.filter(r=>set.has(r.id));if(!rows.length)return toast('请先选择评分记录');
 const describe=r=>P.kinds[r.kind]||'未归类',label=Object.entries(P.kinds),nt=rows[0].kind;
 const div=drawer('调整看课类型','<p class="muted">已选 '+rows.length+' 条评分 · 逐条保留原分数与问题记录</p><div class="note">'+label.map(([k,n])=>e(n)+' '+rows.filter(r=>r.kind===k).length+' 条').join('　')+'</div><label class="field">调整为<select id="newKind">'+opts([['','请选择看课类型'],...label],'')+'</select></label><div id="delta" class="markSummary"></div><label class="field">调整理由（必填）<textarea rows="3" maxlength="350" id="why" placeholder="例如，新版本刚上线，当前一批属于稳定性验证。"></textarea></label><details><summary>核对所选课堂及打分人</summary>'+table(['Class ID','打分人','当前类型'],rows.map(r=>[e(r.course.class_id),e(who(r.user_id)),e(describe(r))]))+'</details><p class="muted small">只修改这些评分的统计归属。原始任务和下发批次保留。所有类型均计工作量，常规看课才计入正式分数、常规覆盖和质量汇总。</p><div class="row"><button id="saveKind" class="primary">确认调整</button><button id="cancelKind">取消</button></div>','管理员专用 · 支持批量标记和改回');
 const k=$('newKind'),impact=$('delta');
 k.onchange=()=>{const t=k.value,reg=rows.filter(r=>r.kind==='regular').length,change=rows.filter(r=>r.kind!==t).length,d=t==='regular'?rows.length-reg:-reg;
 impact.innerHTML=t?'<b>'+change+' 条变更为'+e(P.kinds[t])+'</b><p>'+({test:'用于新版本或不稳定阶段的产品验证，保留独立测试分析。',practice:'用于评分练习或校准，可在「复评与校准」查看。',regular:'纳入常规质量分析。请依据原看课目的确认，避免按分数高低调整。'}[t])+'</p>常规评分记录 '+(d>0?'+':'')+d+' 条，工作量不变。':'<span class="muted">选择后预览对正式统计的影响。</span>'};
 k.onchange();$('cancelKind').onclick=close;
 $('saveKind').onclick=async()=>{if(!P.isAdmin()||P.isWorkbench?.())return;const t=k.value,why=$('why').value.trim(),diff=rows.filter(r=>r.kind!==t);
 if(!Object.hasOwn(P.kinds,t)||!diff.length||!why)return toast('请选择不同的看课类型，并填写调整理由');
 const b=$('saveKind');b.disabled=true;
 try{
  await P.rpc('tqa_set_rating_type_v21',{p_items:diff.map(r=>({id:r.id,rev:r.changeRev||0,kind:r.kind})),p_type:t,p_reason:why});
  for(const r of diff)r.kind=t;
  close();await P.refreshData();if(cb)cb();else P.refresh();toast('已调整 '+diff.length+' 条评分。')
 }catch(err){toast(err.message||'操作未完成，请刷新后核对。')}finally{b.disabled=false}
 };
 return div;
};
P.evidenceDetail=(r,admin=false)=>{
 const rows=[],items=Array.isArray(r.reasonItems)?r.reasonItems:[];
 const range=x=>x.start&&x.end?x.start+'–'+x.end:x.time||'';
 const line=(title,meta,text)=>{if(text)rows.push('<div class="wb-proof"><div class="row between"><b>'+e(title)+'</b><span class="small muted">'+e(meta.filter(Boolean).join(' · '))+'</span></div><p>'+e(text)+'</p></div>')};
 const reasonRows=items.flatMap((arr,i)=>Array.isArray(arr)?arr.map(x=>[i,x]):[]).filter(([,x])=>x?.text);
 if(reasonRows.length){
  for(const [i,x] of reasonRows)line(P.dims[i]+' · '+r.s[i]+' 分',[range(x),x.root],x.text);
 }else{
  if(r.s[r.highDim]>=8)line('高分原因',[P.dims[r.highDim]],r.high);
  line('低分原因',[P.dims[r.lowDim]],r.low)
 }
 P.issueRows(r).forEach((x,i)=>line('问题记录 '+(i+1),[range(x._item||x)||x.time,x.priority,x.category],x.issue));
 if(r.highlights?.length)r.highlights.forEach((x,i)=>line('课中高光时刻 '+(i+1),[range(x)],x.text));
 else line('课中高光时刻',[],r.highlight);
 line('优化建议',[],r.suggestion||r.sugg);
 line('打分备注',[],r.scorerNote);
 if(admin&&r.note!==r.scorerNote)line('管理员备注',[],r.note);
 return rows.length?'<section class="wb-proofs"><h3>打分原因与课堂记录</h3>'+rows.join('')+'</section>':''
};
P.detail=id=>{
 if(!P.isAdmin())return;
 const r=s.scores.find(x=>x.id===id);if(!r)return toast('没有找到该评分');
 const c=r.course,t=s.tasks.find(t=>t.id===r.taskId);
 const drawerBody=drawer('课堂评分详情','<div class="row between"><div>'+badge(P.kinds[r.kind],r.kind==='regular'?'good':r.kind==='practice'?'warn':'blue')+'　'+e(c.level+' · '+c.lesson_type)+'</div><button id="adjust" class="tiny">调整看课类型</button></div><div class="note">Class ID '+e(c.class_id)+'　·　Lesson ID '+e(c.lesson)+'<br>完课 '+e(c.completion_date)+'　·　打分 '+e(r.scoreDay)+'<br>'+e(c.country+'　·　版本 '+c.course_version+'　·　'+who(r.user_id))+'<br>'+e(t?.label||'独立评分')+'<div style="margin-top:12px"><button type="button" id="playScore" class="primary tiny">查看回放 ↗</button></div></div><div class="row between"><h3>八个评分维度</h3><strong class="big">'+e(r.total)+'<small> / 100</small></strong></div>'+
 P.dims.map((d,i)=>'<div class="dimrow"><span>'+e(d)+'</span>'+bar(r.s[i],10,r.s[i]<7?'var(--amber)':'var(--teal)')+'<b>'+e(r.s[i])+'</b></div>').join('')+
 P.evidenceDetail(r,true)+P.feedbackCard(r)+
 (r.revisions?.length?'<h3>当期改分记录</h3>'+[...r.revisions].reverse().map(a=>'<div class="note">'+e(a.day+' · '+P.who(a.by))+'<br><b>'+e(a.before.total)+' → '+e(a.after.total)+' 分</b><p>'+e(P.dims.map((d,i)=>a.before.s[i]!==a.after.s[i]?d+' '+a.before.s[i]+' → '+a.after.s[i]:'').filter(Boolean).join('，')||'调整了观察记录')+'</p></div>').join(''):'')+
 (r.history.length?'<h3>看课类型修改记录</h3>'+[...r.history].reverse().map(a=>'<div class="note">'+e(a.at+'　'+a.by)+'<br><b>'+e(P.kinds[a.from]+' → '+P.kinds[a.to])+'</b><br>'+e(a.reason)+'</div>').join(''):'')+
 (r.issue&&r.kind!=='practice'?'<button class="link" id="viewIssue">查看对应问题记录 →</button>':''),'V2.1 · 按原八维权重计算，满分 100 分');
 $('playScore').onclick=()=>{if(P.isAdmin()&&!P.isWorkbench()&&s.scores.includes(r))P.replay(c)};
 P.bindFeedback(drawerBody,r);
 $('adjust').onclick=()=>P.mark([r.id],()=>{P.refresh();P.detail(id)});
 if($('viewIssue'))$('viewIssue').onclick=()=>P.go('issues',{ids:[r.id]});
 return drawerBody;
};
})();

;
(function(){
const {e,badge,bar,pct,avg}=P;
function trend(records){
 const dates=[...new Set(records.map(r=>r.course.completion_date))].sort().slice(-8);
 if(!dates.length)return '<p class="empty">本月暂无常规评分</p>';
 const colors=['#08796f','#4e79cb'],types=['体验课','正式课'];
 const g=types.map(t=>dates.map(d=>records.filter(r=>r.course.type===t&&r.course.completion_date===d)));
 const min=Math.min(50,Math.floor(Math.min(...records.map(r=>r.total))/10)*10);const x=i=>dates.length===1?260:44+i*455/(dates.length-1),y=n=>157-(n-min)*135/(100-min);
 let svg='<svg role="img" aria-label="近八个有评分的完课日，体验课和正式课日均分" viewBox="0 0 535 196" style="display:block;width:100%;max-height:242px">';
 for(let a=min;a<=100;a+=(min<40?20:10))svg+='<path d="M37 '+y(a)+' H510" stroke="#e5ebef" stroke-dasharray="4 4"/><text x="26" y="'+(y(a)+4)+'" font-size="11" fill="#698096" text-anchor="end">'+a+'</text>';
 dates.forEach((d,i)=>svg+='<text x="'+x(i)+'" y="181" text-anchor="middle" font-size="11.5" fill="#617488">'+e(d.slice(5).replace('-','/'))+'</text>');
 g.forEach((series,k)=>{let prev=null;series.forEach((rs,i)=>{if(!rs.length){prev=null;return}
 const v=avg(rs.map(z=>z.total)),pt=[x(i),y(+v)];
 if(prev)svg+='<path d="M'+prev.join(' ')+' L'+pt.join(' ')+'" stroke="'+colors[k]+'" stroke-width="2.5" fill="none"/>';
 svg+='<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="4.4" fill="'+colors[k]+'" stroke="white" stroke-width="1.7"><title>'+dates[i]+' · '+types[k]+' '+v+' 分 / '+rs.length+' 节</title></circle>';prev=pt;})});
 return '<div class="row" style="margin:10px 0 4px">'+types.map((t,k)=>{const z=records.filter(r=>r.course.type===t);return '<span class="small muted"><i class="dot" style="background:'+colors[k]+'"></i>'+t+'　<b style="color:var(--ink)">'+(z.length?avg(z.map(r=>r.total))+' 分':'暂无评分')+'</b> · '+z.length+' 节课</span>'}).join('')+'</div>'+svg+'</svg><p class="small muted">图示最近 8 个有评分的完课日，图例为本月均分和样本量。</p>';
}
P.pages.home=el=>{
 if(!P.isAdmin()||P.isWorkbench?.())return;
 const s=P.s,m=P.today.slice(0,7),month=+m.slice(-2)+' 月',current=d=>typeof d==='string'&&d.startsWith(m)&&d<=P.today;
 const raw=s.scores.filter(r=>r.kind==='regular'),problems=raw.flatMap(P.issueRows);
 const waiting=problems.filter(it=>it.syncState==='ready');
 // Filter by scoring month before deduplicating a classroom reviewed more than once.
 const obs=[...new Map(raw.filter(x=>current(x.scoreDay)).map(r=>[r.course.class_id,r])).values()];
 const qual=P.regular().filter(x=>current(x.course.completion_date));
 const pool=s.pool.filter(c=>current(c.completion_date)&&c.type==='正式课'&&c.lesson_type&&c.lesson_type!=='课型待确认'&&!/^(topic|onboarding)$/i.test(c.lesson_type));
 const weekly=s.tasks.filter(t=>t.purpose==='regular'&&t.kind==='weekly'&&t.status!=='cancelled').sort((a,b)=>String(b.published_at||'').localeCompare(String(a.published_at||'')));
 const latest=weekly[0],set=latest?weekly.filter(t=>t.batch_id===latest.batch_id):[],done=set.filter(t=>t.status==='done').length,active=set.filter(t=>t.status==='pending'||t.status==='started').length;
 const history=s.archive?.length||0;
 const snapshot='<aside class="homeSnapshot"><div><b>V2.1 评分记录</b><span>'+s.scores.length+' 份评分 · 常规 '+raw.length+' 份 · 常规问题 '+problems.length+' 条</span><p>按打分日统计工作量，按完课日观察质量。试打分、上线跟踪打分和历史记录分别统计。</p></div><button class="link" data-jump="archive">历史记录 '+history+' 份 →</button></aside>';
 const fixes=s.fixes.filter(f=>!['已解决','暂停'].includes(f.status)),ready=fixes.filter(f=>f.status==='已优化，等待复测');
 const counts=P.levels.map(l=>{const types=new Set(pool.filter(c=>c.level===l).map(c=>c.lesson_type)),seen=new Set(obs.filter(r=>r.course.type==='正式课'&&r.course.level===l&&types.has(r.course.lesson_type)).map(x=>x.course.lesson_type));return [l,types.size,seen.size]});
 const base=counts.reduce((a,c)=>a+c[1],0),hit=counts.reduce((a,c)=>a+c[2],0),tf=obs.filter(r=>r.course.type==='正式课').length;
 const header=(t,b,r)=>'<div class="row between"><h3>'+t+'</h3><button class="link small" data-jump="'+r+'">'+b+' →</button></div>';
 const todo=(t,detail,n,r,tone)=>'<button class="todo" data-mode="'+(t==='待补看组合'?'missing':t==='优化后复测'?'ready':'')+'" data-jump="'+r+'"><span><b>'+t+'</b><small>'+detail+'</small></span><span>'+badge(n,tone)+'　›</span></button>';
 const rate=set.length?100*done/set.length:0;
 const metrics=[['本月已看常规课堂',obs.length+' 节课','正式课 '+tf+' 节课　·　体验课 '+obs.filter(r=>r.course.type==='体验课').length+' 节课','overview','课'],['正式课覆盖',base?hit+' / '+base+' 个':'—','已看组合 / 已导入池内组合','formal','级'],['最近固定批完成率',pct(done,set.length),'任务 '+set.length+' 节课　·　已完成 '+done+' 节课','batches','批'],['已登记复测问题',fixes.length+' 项','已优化，等待复测 '+ready.length+' 项','retest','复']];
 el.innerHTML=snapshot+'<div class="grid4 homeStats">'+metrics.map(([k,n,h,r],i)=>'<button class="metric homeK" data-jump="'+r+'"><span class="row between">'+k+'<i class="ki k'+i+'">↗</i></span><strong>'+n+'</strong><small>'+h+'</small></button>').join('')+'</div>'+
 '<div class="homePair"><div class="card">'+header('最近固定批 · 常规任务','批次详情','batches')+'<div class="row"><b>'+e(latest?.label||'未下发')+'</b>'+(latest?badge(active?'执行中':'已结束',active?'good':''):'')+'</div>'+
 '<div class="ringGroup"><div class="pie" style="background:conic-gradient(var(--teal) '+rate+'%, #e5eef2 0)"><div><strong>'+pct(done,set.length)+'</strong><small>已完成</small></div></div><div>'+(set.length?s.members.map((u,i)=>{const tt=set.filter(t=>t.assigned_to===u.user_id);if(!tt.length)return '';const n=tt.filter(t=>t.status==='done').length;return '<div class="lineStat"><b>'+e(u.name)+'</b>'+bar(n,tt.length)+'<span>'+n+' / '+tt.length+'</span></div>'}).join(''):'<span class="small muted">暂无常规固定批次</span>')+'</div></div><div class="softfoot"><span>待打分 '+set.filter(t=>t.status==='pending').length+'　·　打分中 '+set.filter(t=>t.status==='started').length+'　·　失效 '+set.filter(t=>t.status==='expired').length+'</span><button class="link" data-jump="people">按人查看 ›</button></div></div>'+
 '<div class="card">'+header('正式课覆盖进度','查看矩阵','formal')+'<div class="muted small">'+month+'按打分日期统计，分母为已导入的级别与课型组合。</div><div class="levelLines">'+counts.map(([l,b,n])=>'<div class="lineStat"><b>'+l+'</b>'+bar(n,b,n===b?'var(--teal)':'#5b87c6')+'<span>'+(b?n+' / '+b:'—')+'</span></div>').join('')+'</div><div class="softfoot"><span>'+(base?'仍有 '+(base-hit)+' 个组合未观察':'暂无该月课程池')+'</span><button class="link" data-jump="calendar">查看规划 ›</button></div></div></div>'+
 '<div class="homePair"><div class="card">'+header('常规评分趋势','分数看板','scores')+'<span class="small muted">'+month+'完课 · 按 Class ID 去重 · 排除上线跟踪打分和试打分</span>'+trend(qual)+'</div>'+
 '<div class="card">'+header('跟进事项','待分配清单','basket')+
 todo('待补看组合','含下批将失效的未完成固定任务',TQARetest.build({...P.ctx(),month:m,prev:TQAPlanData.monthShift(m)}).deficits.length+' 项','retest','warn')+
 todo('优化后复测','查看可用的新版本课堂',ready.length+' 项','retest','good')+
 todo('待整理问题','仅常规看课 · 涉及 '+new Set(waiting.map(r=>r.course.class_id)).size+' 节课',waiting.length+' 条','sync','blue')+
 todo('上线跟踪打分','查看版本上线初期的独立样本',s.scores.filter(r=>r.kind==='test').length+' 条','testing','blue')+
 todo('试打分','查看练习数量和校准反馈',s.scores.filter(r=>r.kind==='practice').length+' 条','practice','warn')+'</div></div>';
};
})();

;
(function(){
'use strict';
const pages=['scores','scoreLevels','dimensions','versions','testing','scoreRows'];
const trial='体验课',formal='正式课', colors=['var(--teal)','var(--blue)'];
const by=(rows,f)=>{const m=new Map();for(const row of rows){const k=f(row);if(!m.has(k))m.set(k,[]);m.get(k).push(row)}return m};
const uid=r=>r.course.class_id;
const version=r=>String(r.course.course_version||'').trim()||'未标注';
const hasVersion=r=>version(r)!=='未标注';
const unknown='课型待确认';
const subtype=r=>String(r.course.lesson_type||'').trim()||(r.course.type===trial?'TRIAL':unknown);
const knownType=r=>subtype(r)!==unknown;
const allowed=()=>P.isAdmin?.()===true&&!P.isWorkbench?.();
const issueList=r=>P.issueRows?P.issueRows(r):(r.issues?.length?r.issues:[r]).filter(x=>x.issue);
const hasIssue=r=>issueList(r).length>0;
const sort=(a,b)=>String(a).localeCompare(String(b),'zh',{numeric:true});
const vals=(arr,f)=>[...new Set(arr.map(f).filter(Boolean))].sort(sort);
const avg=(a,f=r=>r.total)=>a.length?a.reduce((s,r)=>s+Number(f(r)),0)/a.length:0;
const mean=(a,f)=>a.length?avg(a,f).toFixed(1):'—';
const split=a=>[trial,formal].map(t=>a.filter(r=>r.course.type===t));
const dedup=a=>[...by(a,uid).values()].map(v=>({...v[0],total:avg(v),s:P.dims.map((_,i)=>avg(v,r=>r.s[i])),_src:v}));
const orig=a=>a.flatMap(r=>r._src||[r]);
const shift=(d,n)=>new Date(+new Date(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const monday=d=>shift(d,-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7));
const day=r=>r.course.completion_date;
// Compare unrounded classroom means. Higher sample size wins a tie; stable natural sort breaks a further tie.
function lowest(entries){
 const eligible=entries.filter(x=>x.n>0&&Number.isFinite(x.v));
 if(eligible.length<2)return '';
 return eligible.sort((x,y)=>x.v-y.v||y.n-x.n||sort(x.key,y.key))[0].key;
}
const lowKey=(groups,fn)=>lowest([...groups].map(([key,g])=>({key,n:g.length,v:avg(g,fn)})));
const lowGroup=(arr,group,fn)=>lowKey(by(arr,group),fn);
const markLow=(html,flag,text='')=>flag?'<span class="sv-low" title="当前比较范围内最低均分">'+html+(text?'<span class="sv-low-label">'+text+'</span>':'')+'</span>':html;
const rankHint='红色标出同级最低均分。按未取整均分比较，并列时选课堂量较多的一项，再按编号或课型名称排序。仅一项时不排名。';
const base=()=>({from:'',to:'',course:'',subtype:'',level:'',version:'',country:'',query:'',user:'',batch:'',kind:'',axis:'done'});
const standard=base();
// Share the selected reviewer across the seven score tabs only. Historical reviewers
// remain selectable after deactivation. Never combine different users with the same name.
const reviewers=P.scoreReviewers={
 options(){
   const {members=[],scores=[],archive=[]}=P.s;
   const ids=new Set([...scores,...archive].map(r=>r.user_id).filter(Boolean));
   const menu=members.filter(m=>m.user_id&&(!m.deleted&&m.active||ids.has(m.user_id)));
   const name=m=>m.name||m.email||'未命名成员';
   const counts=by(menu,name);
   const list=menu.map(m=>{
     ids.delete(m.user_id);
     const label=name(m)+(counts.get(name(m)).length>1?' · '+(m.email||m.user_id):'');
     return [m.user_id,label+(m.deleted?'（已删除）':!m.active?'（已停用）':'')];
   });
   for(const id of ids)list.push([id,'历史成员 · '+id]);
   return [['','全部打分者'],...list];
 },
 current(opts={}){
   if(Object.hasOwn(opts,'user_id'))standard.user=opts.user_id||'';
   else if(Array.isArray(opts.ids))standard.user='';
   if(standard.user&&!this.options().some(([id])=>id===standard.user))standard.user='';
   return standard.user;
 },
 set(id){standard.user=id||''},
 reset(){Object.assign(standard,base())}
};
for(const page of pages)P.pages[page]=(el,opts={})=>{
 if(!allowed()){el.textContent='仅管理员可查看。';return}
 const {e,badge,table}=P, raw=page==='scoreRows',test=page==='testing',compare=!raw&&!test;
 const withIds=Array.isArray(opts.ids);
 const f=withIds||!compare?base():standard;
 f.user=reviewers.current(opts);
 if(!withIds&&raw)Object.assign(f,{batch:opts.batch||'',kind:opts.kind==='all'?'':opts.kind||''});
 let scope=withIds?new Set(opts.ids):null,idx=0,unit='auto',lessonLevel='',onlyLowest=false,open=false,marked=new Set(),extraOnly=false,dim=0,group='level',baseline='',next='',lastChanged=[];
 const getdate=r=>raw&&f.axis==='score'?r.scoreDay:day(r);
 function paint(){
  if(!allowed()){el.textContent='仅管理员可查看。';return}
  const all=P.s.scores,linked=new Map(P.s.tasks.map(t=>[t.id,t])), batches=new Map(P.s.tasks.map(t=>[t.batch_id,t.label]));
  const nav=[],act=(fn)=>'data-sact="'+(nav.push(fn)-1)+'"';
  const btn=(label,fn,cl='btn',inactive=false)=>'<button type="button" class="'+cl+'" '+act(fn)+(inactive?' disabled':'')+'>'+e(label)+'</button>';
  const jump=(a,txt,route='scoreRows',cl='link')=>a.length?btn(txt,()=>P.go(route,{ids:orig(a).map(r=>r.id),user_id:f.user}),cl):'<span class="muted">—</span>';
  const title=(text,extra='')=>'<div class="row between sv-title"><h3>'+e(text)+'</h3>'+extra+'</div>';
  const hint=s=>'<p class="small muted sv-hint">'+e(s)+'</p>';
  const empty=s=>'<div class="empty">'+e(s)+'</div>';
  const kpiN=a=>a.length+' 节课';
  const card=s=>'<div class="card">'+s+'</div>';
  const select=(key,title,items,selected)=>'<label class="field"><span>'+e(title)+'</span><select data-sf="'+key+'">'+P.opts(items,selected??f[key])+'</select></label>';
  const sel=(k,t,arr)=>select(k,t,[['','全部'],...arr.map(x=>[x,x])]);
  const field=(k,t,type='date')=>'<label class="field"><span>'+e(t)+'</span><input type="'+type+'" data-sf="'+k+'" value="'+e(f[k])+'" '+(type==='search'?'placeholder="输入完整编号"':'')+'></label>';
  const tag=k=>badge(P.kinds[k],k==='regular'?'good':k==='practice'?'warn':'blue');
  const vtab=(options,active,set)=>'<div class="pills">'+options.map(([k,t])=>btn(t,()=>{set(k);paint()},k===active?'active':'')).join('')+'</div>';
  const days=all.filter(r=>!scope||scope.has(r.id));
  const initial=raw?days:days.filter(r=>r.kind===(test?'test':'regular'));
  const records=initial.filter(r=>{
    const c=r.course,d=getdate(r);
    return (!(f.from||f.to)||!!d)&&(!f.from||d>=f.from)&&(!f.to||d<=f.to)&&(!f.level||c.level===f.level)&&(!f.course||c.type===f.course)&&
      (!f.subtype||subtype(r)===f.subtype)&&(!f.country||c.country===f.country)&&(!f.version||version(r)===f.version)&&
      (!f.query||[c.class_id,c.lesson].map(String).includes(f.query.trim()))&&(!f.user||r.user_id===f.user)&&
      (!f.batch||linked.get(r.taskId)?.batch_id===f.batch)&&(!f.kind||r.kind===f.kind)&&(!extraOnly||r.history?.length);
  }).sort((a,b)=>String(getdate(b)).localeCompare(String(getdate(a)))||String(b.scoreDay).localeCompare(String(a.scoreDay)));
  const rows=dedup(records),[a,b]=split(rows), count=rows.length;
  const lowLevels=[a,b].map(ar=>lowGroup(ar,r=>r.course.level));
  const filtered=()=>{lessonLevel='';onlyLowest=false;idx=0;marked.clear();lastChanged=[];paint()};
  const clear=()=>{reviewers.reset();Object.assign(f,base());scope=null;open=false;extraOnly=false;filtered()};
  function filters(){
   const dates=[['全部','',''],['本月',P.today.slice(0,7)+'-01',P.today],['近两个月',shift(P.today.slice(0,7)+'-01',-1).slice(0,7)+'-01',P.today],['近 14 天',shift(P.today,-13),P.today]];
   const more=!!(f.subtype||f.country||f.query||f.batch||extraOnly);
   const helper=raw?'可按课堂或整批更正看课类型。试打分和上线跟踪打分计入工作量，均不计入常规分数与覆盖。':test?'仅查看上线跟踪打分。适合核对新版本上线后的问题，分数单独统计。':'按完课日期统计常规看课。先筛选打分者，再将同一课堂的多份评分取均值，每节课堂权重相同。';
   const actions=raw?btn('试打分管理 ↗',()=>P.go('practice'),'link'):test?jump(records,'管理跟踪标记 →'):btn('试打分 ↗',()=>P.go('practice'),'link');
   const scopeBar=scope?'<div class="sv-scope row between">'+badge('已限定关联范围 · '+days.length+' 条','blue')+'<span class="small">'+(raw?'沿用来源记录，可继续筛选':test?'仅计入关联的上线跟踪打分':'其中 '+initial.length+' 条为常规看课')+'</span>'+btn('解除限定',()=>{scope=null;filtered()},'link')+'</div>':'';
   const datesHtml=dates.map(([label,l,r])=>btn(label,()=>{f.from=l;f.to=r;filtered()},f.from===l&&f.to===r?'active':'')).join('');
   const extra='<div class="row sv-fields">'+sel('subtype','具体课型',vals(initial,subtype))+sel('country','国家或地区',vals(initial,r=>r.course.country))+field('query','Lesson ID 或 Class ID','search')+(raw?
    select('batch','下发批次',[['','全部'],...[...batches]])+btn(extraOnly?'✓ 仅已更正':'仅已更正',()=>{extraOnly=!extraOnly;filtered()},extraOnly?'btn primary':'btn'):'')+'</div>';
   return '<div class="card sv-filter">'+scopeBar+'<div class="row between"><div class="row">'+(raw?vtab([['done','完课日期'],['score','打分日期']],f.axis,k=>{f.axis=k;idx=0;marked.clear()}):badge(test?'上线跟踪打分 · 独立统计':'常规看课 · 完课日期',test?'blue':'good'))+
    '<div class="pills">'+datesHtml+'</div></div><div class="row">'+actions+btn('重置筛选',clear,'link')+'</div></div>'+
    '<div class="row sv-fields">'+field('from','开始日期')+field('to','结束日期')+select('user','打分者',reviewers.options())+sel('course','课程', [trial,formal])+sel('level','级别',P.levels)+sel('version','课程版本',vals(initial,version))+
    (raw?select('kind','看课类型',[['','全部类型'],...Object.entries(P.kinds)]):'')+btn(open?'收起条件':'更多条件'+(more?' •':''),()=>{open=!open;paint()},'btn')+'</div>'+
    (open?extra:'')+hint(helper)+(f.from&&f.to&&f.from>f.to?'<div class="warn">开始日期晚于结束日期，请调整范围。</div>':'')+'</div>';
  }
  const stats=()=>P.kpis([[test?'跟踪课堂':'常规课堂',kpiN(rows),records.length+' 份评分 · '+new Set(rows.map(r=>r.course.lesson)).size+' 个 Lesson ID'],[trial+'均分',mean(a),kpiN(a)+' · 满分 100'],[formal+'均分',mean(b),kpiN(b)+' · 满分 100'],['低于 60 分',kpiN(rows.filter(r=>r.total<60)),count?'占 '+P.pct(rows.filter(r=>r.total<60).length,count):'—']]);
  const legend=()=>'<div class="row small sv-key">'+[trial,formal].map((name,i)=>'<span><i style="background:'+colors[i]+'"></i>'+name+'</span>').join('')+'</div>';
  function graph(){
   const dated=rows.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(day(r))&&Number.isFinite(Date.parse(day(r))));
   const wm=vals(dated,r=>monday(day(r))).length,dm=vals(dated,day).length;
   const which=unit==='auto'?(dm<=8?'day':wm<=12?'week':'month'):unit;
   const fields=which==='week'?r=>monday(day(r)):which==='month'?r=>day(r).slice(0,7):day;
   const times=vals(dated,fields);
   let h=title(test?'上线跟踪分数趋势':'完课时间与分数趋势',vtab([['auto','自动'],['day','天'],['week','周'],['month','月']],unit,k=>{unit=k}));
   if(dated.length<count)h+=hint((count-dated.length)+' 节课没有有效完课日，未纳入时间趋势。');
   if(!times.length)return card(h+empty('当前筛选范围没有可按完课日展示的课堂'));
   const buckets=by(dated,fields),long=times.length>10;
   const series=times.map(t=>split(buckets.get(t)));
   const n=times.length,w=Math.max(590,n*81),ch=177,x=i=>n===1?w/2:56+(w-115)*i/(n-1);
   const lo=Math.max(0,Math.min(50,Math.floor(Math.min(...series.flat().filter(v=>v.length).map(v=>avg(v)))/10)*10-10));
   const y=v=>24+ch*(100-v)/(100-lo);
   const coord=(i,j)=>x(i)+(series[i][j?0:1].length?(j?13:-13):0);
   let svg='<svg viewBox="0 0 '+w+' 240" aria-hidden="true" preserveAspectRatio="none" width="100%" height="240">';
   for(let v=100;v>=lo;v-=lo<30?20:10)svg+='<line x1="28" x2="'+(w-20)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="var(--line)" stroke-dasharray="4 4"/><text x="2" y="'+(y(v)+4)+'" font-size="11" fill="var(--muted)">'+v+'</text>';
   let points='';
   for(const j of [0,1]){
    const lowestTime=lowest(series.map((pair,i)=>({key:times[i],v:avg(pair[j]),n:pair[j].length})));
    let path='',prev=false;
    series.forEach((pair,i)=>{
      const g=pair[j];if(!g.length){prev=false;return}
      const value=avg(g),xx=coord(i,j),yy=y(value);
      path+=(prev?'L':'M')+xx+' '+yy+' ';prev=true;
      const isLow=lowestTime===times[i];
      const info=(isLow?'该课程组最低均分 · ':'')+times[i]+' '+[trial,formal][j]+' · 均分 '+mean(g)+' · '+kpiN(g);
      const ahead=!j&&pair[1].length&&avg(pair[1])>value||j&&pair[0].length&&avg(pair[0])>=value;
      const low=ahead&&yy<ch-1;
      points+='<button type="button" aria-label="'+e(info)+'" title="'+e(info)+'" class="sv-point '+(low?'under':'')+'" style="left:'+(100*xx/w)+'%;top:'+yy+'px;color:'+(isLow?'var(--red)':colors[j])+'" '+act(()=>P.go('scoreRows',{ids:orig(g).map(r=>r.id),user_id:f.user}))+'><b>'+mean(g)+'</b></button>';
    });
    svg+='<path d="'+path+'" stroke="'+colors[j]+'" stroke-width="2" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
   }
   svg+='</svg>';
   points+=times.map((t,i)=>'<span class="sv-xt" title="'+e(t)+'" style="left:'+(100*x(i)/w)+'%">'+e(which==='month'?t:t.slice(5))+'<small>'+buckets.get(t).length+' 节</small></span>').join('');
   return card(h+legend()+'<div class="scroll"><div class="sv-graph" style="min-width:'+w+'px">'+svg+points+'</div></div>'+hint((which==='week'?'横轴为每周一日期。':which==='month'?'按自然月汇总。':'按完课日汇总。')+'仅列有样本的时段，红色标出体验课和正式课各自的最低点，点击均分查看明细。'+(long?'可横向滚动。':'')));
  }
  function range(){
   return card(title('分数段分布')+legend()+[90,80,70,60,0].map(lo=>{
    const hi=lo===0?60:lo===90?101:lo+10;
    return '<div class="sv-bin"><b>'+(lo===0?'＜ 60':lo===90?'90–100':lo+' 至 ＜'+hi)+'</b><div>'+[a,b].map((v,j)=>{
     const g=v.filter(r=>r.total>=lo&&r.total<hi);
     return '<div class="sv-meter">'+P.bar(g.length,v.length||1,colors[j])+(g.length?jump(g,g.length+' 节'):'<small>0 节</small>')+'<small>'+e(v.length?P.pct(g.length,v.length):'—')+'</small></div>';
    }).join('')+'</div></div>';
   }).join('')+hint('按体验课与正式课各自的课堂数计算占比。'));
  }
  function breakdown(){
   const options=[['level','级别'],['country','国家或地区']];
   const levels=group==='level'?P.levels:vals(rows,r=>r.course.country);
   const lows=[a,b].map(arr=>lowGroup(arr,r=>r.course[group]));
   const detail=levels.map(l=>[e(l),...[a,b].flatMap((arr,j)=>{
    const g=arr.filter(r=>r.course[group]===l),flag=lows[j]===l;
    return [jump(g,kpiN(g)),g.length?'<div class="sv-avg">'+markLow('<strong>'+mean(g)+'</strong>',flag)+P.bar(avg(g),100,flag?'var(--red)':colors[j])+'</div>':'—'];
   })]);
   return card(title('分组均分',vtab(options,group,k=>{group=k}))+table([group==='level'?'级别':'国家或地区','体验课','体验均分','正式课','正式均分'],detail)+hint('红色分别标出体验课、正式课中均分最低的组。点击节数查看明细，小样本请结合课堂量解读。'));
  }
  function levelPage(){
   const known=b.filter(knownType),pending=b.filter(r=>!knownType(r));
   const subset=vals(known,subtype);
   const unclassified=pending.length?'<div class="sv-unclassified row between"><div><strong>课型待确认 · '+kpiN(pending)+' · '+orig(pending).length+' 份评分</strong><p class="small muted">已计入正式课总量与均分，未参与细分课型比较。</p></div>'+jump(pending,'查看待确认明细 →')+'</div>':'';
   const minima=P.levels.map(l=>lowGroup(known.filter(r=>r.course.level===l),subtype));
   const h=table(['正式课课型',...P.levels,'合计'],subset.map(t=>{
    const g=known.filter(r=>subtype(r)===t);
    return [e(t),...P.levels.map(l=>g.filter(r=>r.course.level===l)).concat([g]).map((z,i)=>{
      const flagged=z.length&&t===minima[i];
      return markLow(jump(z,mean(z)+' / '+z.length+' 节'),flagged,'最低');
    })];
   }),pending.length?'所选正式课的细分课型均待确认。':'所选范围没有正式课');
   const arr=[...by(rows,r=>JSON.stringify([r.course.level,r.course.lesson])).values()].sort((x,y)=>avg(x)-avg(y)||y.length-x.length||sort(x[0].course.lesson,y[0].course.lesson));
   const lows=new Set();
   for(const [level,groups] of by(arr,g=>g[0].course.level)){
     const key=lowest(groups.map(g=>({key:g[0].course.lesson,v:avg(g),n:g.length})));
     if(key)lows.add(groups.find(g=>g[0].course.lesson===key));
   }
   const range=vals(rows,r=>r.course.level), scoped=lessonLevel&&range.includes(lessonLevel)?lessonLevel:'';
   const show=arr.filter(g=>(!scoped||g[0].course.level===scoped)&&(!onlyLowest||lows.has(g)));
   const lessonRows=show.map(g=>{
     const c=g[0].course,flag=lows.has(g),recent=hasVersion(g[0])?g.filter(r=>version(r)===version(g[0])):[];
     return [e(c.level),e(vals(g,subtype).join('、')),flag?'<strong class="sv-low-id">'+e(c.lesson)+'</strong>':e(c.lesson),
        jump(g,kpiN(g)),markLow(mean(g),flag,'最低'),mean(recent),e(version(g[0])),jump(g,'明细')];
   });
   const controls='<div class="row sv-lfilters">'+select('lessonLevel','仅筛选本表',[['','全部级别'],...range.map(l=>[l,l])],scoped)+
    '<button type="button" class="btn tiny '+(onlyLowest?'primary':'')+'" aria-pressed="'+onlyLowest+'" data-slowest '+act(()=>{onlyLowest=!onlyLowest;paint()})+'>'+(onlyLowest?'查看全部 ID':'只看各级最低')+'</button></div>';
   const lessonCard='<section class="card sv-lessons">'+title('Lesson ID 均分',controls)+
     '<div class="row">'+badge(show.length+' 个 Lesson ID','blue')+'<span class="small muted">每级独立比较，最近版本按最后一次完课确定。</span></div>'+
     hint(rankHint)+'<div class="sv-list">'+table(['级别','课型','Lesson ID','课堂量','均分','最近版本均分','最近完课版本','查看'],lessonRows,'当前级别没有两项可比较的 Lesson ID。')+'</div></section>';
   return breakdown()+card(title('正式课 · 级别与课型')+hint('单元格为均分 / 课堂量，横线表示没有评分。'+rankHint)+'<div class="sv-types">'+h+'</div>'+unclassified)+lessonCard;
  }
  function dimView(){
    const mins=[a,b].map(arr=>lowest(P.dims.map((key,i)=>({key,n:arr.length,v:avg(arr,r=>r.s[i])}))));
    const d=P.dims.map((t,i)=>[e(t),...[a,b].flatMap((g,j)=>{
      const val=r=>r.s[i],low=g.filter(r=>val(r)<6),flag=mins[j]===t;
      return [g.length?'<div class="sv-avg">'+markLow('<strong>'+mean(g,val)+'</strong>',flag)+P.bar(avg(g,val),10,flag?'var(--red)':colors[j])+'</div>':'—',low.length?jump(low,kpiN(low)):(g.length?'0 节':'—')];
    }),btn(dim===i?'已选中':'查看分级',()=>{dim=i;paint()},dim===i?'btn tiny':'link')]);
    const best=dim,minsByLevel=[a,b].map(arr=>lowGroup(arr,r=>r.course.level,r=>r.s[best]));
    const g=P.levels.map(l=>[e(l),...[a,b].flatMap((arr,j)=>{
     const v=arr.filter(r=>r.course.level===l);
     return [jump(v,kpiN(v)),markLow(mean(v,r=>r.s[best]),minsByLevel[j]===l),jump(v.filter(r=>r.s[best]<6),'查看低分课')];
    })]);
    return card(title('八个评分维度',badge('单项满分 10 分'))+legend()+hint('体验课 '+a.length+' 节 · 正式课 '+b.length+' 节。低分课堂按单项均分小于 6 分统计。红色标出每列最低均分。')+table(['评分维度','体验均分','低分课堂','正式均分','低分课堂','分级'],d))+card(title(P.dims[best]+' · 按级别查看',jump(rows.filter(r=>r.s[best]<6),'查看低分课堂的问题 →','issues'))+table(['级别','体验课堂','均分','低分明细','正式课堂','均分','低分明细'],g));
  }
  function versions(){
    const labels=vals(rows,version),ver=vals(rows.filter(hasVersion),version),groups=by(rows,version);
    const lowVer=new Map([[trial,lowGroup(a.filter(hasVersion),version)],[formal,lowGroup(b.filter(hasVersion),version)]]);
    const detail=labels.flatMap(v=>split(groups.get(v)).filter(g=>g.length).map(g=>{
      const dd=vals(g,day),issues=g.filter(r=>r._src.some(hasIssue));
      return [e(v),e(g[0].course.type),e(dd.length?dd[0]+' 至 '+dd.at(-1):'—'),jump(g,kpiN(g)),markLow(mean(g),lowVer.get(g[0].course.type)===v,'最低'),new Set(g.map(r=>r.course.lesson)).size+' 个',issues.length?jump(issues,kpiN(issues),'issues'):'0 节',jump(g,'评分明细')];
    }));
    const sum=card(title(test?'各版本上线跟踪':'课程版本分布',badge(ver.length+' 个版本'))+hint('体验课、正式课分开比较。红色标出各自均分最低的版本。未标注版本的课堂仅列明细，不参与版本排名。')+table(['版本','课程','完课范围','课堂量','均分','Lesson ID 数','有记录的问题课','查看'],detail));
    if(test)return sum;
    if(ver.length<2)return sum+card('当前范围内可比较的版本不足 2 个。请扩大日期范围或清除课程版本筛选。');
    if(!ver.includes(baseline))baseline=ver.at(-2);
    if(!ver.includes(next)||next===baseline)next=ver.findLast(v=>v!==baseline);
    const g=groups.get(baseline),h=groups.get(next);
    const key=r=>[r.course.level,r.course.lesson_type,r.course.lesson].join('|'),m1=by(g.filter(knownType),key),m2=by(h.filter(knownType),key);
    const keys=[...m1.keys()].filter(k=>m2.has(k));
    const cmp=(r1,r2)=>[jump(r1,mean(r1)+' / '+r1.length+' 节'),jump(r2,mean(r2)+' / '+r2.length+' 节'),delta(r1,r2)];
    const delta=(r1,r2,fn)=>{
      if(!r1.length||!r2.length)return '—';
      const val=+(avg(r2,fn)-avg(r1,fn)).toFixed(1);
      return badge((val>0?'+':'')+val.toFixed(1),val>0?'good':val<0?'bad':'');
    };
    const tableHead=['对比项','基准均分 / 课量','对照均分 / 课量','差值'];
    const vs=split(g).map((z,i)=>[[trial,formal][i],...cmp(z,split(h)[i])]);
    const same=keys.map(k=>[e(k.split('|').join(' · ')),...cmp(m1.get(k),m2.get(k))]);
    const sels='<div class="row">'+select('baseline','基准版本',ver.map(v=>[v,v]),baseline)+select('next','对照版本',ver.filter(v=>v!==baseline).map(v=>[v,v]),next)+'</div>';
    return sum+card(title('两个版本的差值',sels)+hint('差值为对照均分减去基准均分。两边样本构成可能不同，建议进一步比较相同的 Lesson ID。')+table(tableHead,vs))+
     card(title('相同 Lesson ID 对照',badge(keys.length+' 组'))+hint('仅比较级别、课型和 Lesson ID 均一致的课堂。')+'<div class="sv-list">'+table(['级别 · 课型 · Lesson ID',...tableHead.slice(1)],same,'这两个版本没有共同观察的 Lesson ID')+'</div>');
  }
  function tests(){
    const withIssues=rows.filter(r=>r._src.some(hasIssue));
    const first=card(title('上线跟踪打分',jump(records,'查看跟踪评分 →'))+'<div class="small">跟踪结果仅用于排查上线初期的问题。产品稳定后，使用新完成的常规课堂做 TQA 对比。仅在原记录类型有误时更正标记。</div>'+
    '<div class="row between sv-follow"><span>'+badge(withIssues.length+' 节有问题记录','warn')+'</span><div class="row">'+jump(withIssues,'查看本组问题','issues','btn')+btn('查找待标记记录',()=>P.go('scoreRows',{kind:'regular'}),'btn')+'</div></div>');
    const notes=records.flatMap(r=>issueList(r).map(it=>[e(day(r)),e(version(r)),e(r.course.level),e(r.course.lesson),e(it.category),'<div class="sv-wide">'+e([it.time,it.priority,it.issue].filter(Boolean).join(' · '))+'</div>',btn('查看',()=>P.detail(r.id),'link')]));
    return first+stats()+versions()+graph()+card(title('上线跟踪问题记录',badge(notes.length+' 条'))+'<div class="sv-list">'+table(['完课日期','版本','级别','Lesson ID','分类','问题描述','详情'],notes,'当前筛选范围没有上线跟踪问题')+'</div>');
  }
  function rawList(){
   const mark=ids=>{
     if(!ids.length)return;
     const before=new Map(all.map(r=>[r.id,r.kind]));
     P.mark(ids,()=>{
      lastChanged=all.filter(r=>before.get(r.id)!==r.kind);
      marked.clear();paint();
     });
   };
   const size=16, last=Math.max(0,Math.ceil(records.length/size)-1);idx=Math.min(idx,last);
   const slice=records.slice(idx*size,(idx+1)*size),allIds=records.map(r=>r.id);
   marked=new Set([...marked].filter(id=>allIds.includes(id)));
   const allMark=allIds.length&&marked.size===allIds.length;
   const pageMark=slice.length&&slice.every(r=>marked.has(r.id));
   const one=(k)=>records.filter(r=>r.kind===k);
   const download=()=>{
     const chosen=marked.size?records.filter(r=>marked.has(r.id)):records;
     P.csv('TQA_评分明细_'+P.today+'.csv',[['完课日期','打分日期','Class ID','Lesson ID','级别','课型','版本','国家或地区','打分人','下发批次','看课类型','计入常规对比','总分',...P.dims,'问题','原始备注','更正次数','最近更正理由','最近更正人','最近更正时间'],...chosen.map(r=>[day(r),r.scoreDay,uid(r),r.course.lesson,r.course.level,subtype(r),version(r),r.course.country,P.who(r.user_id),linked.get(r.taskId)?.label||'',P.kinds[r.kind],r.kind==='regular'?'是':'否',r.total,...r.s,issueList(r).map(it=>[it.time,it.priority,it.category,it.issue].filter(Boolean).join(' · ')).join(' | '),r.note,r.history?.length||0,r.history?.at(-1)?.reason||'',r.history?.at(-1)?.by||'',r.history?.at(-1)?.at||''])]);
   };
   const numbers=Object.entries(P.kinds).map(([k,t])=>[t,one(k).length+' 份',k==='regular'?'纳入常规对比':'仅单独统计']);
   const lastKind=lastChanged[0]?.kind;
   const banner=lastChanged.length?'<div class="row between sv-changed"><b>本次已有 '+lastChanged.length+' 份改为'+e(P.kinds[lastKind])+'</b><div class="row">'+jump(lastChanged,'查看刚更正的记录')+(lastKind==='practice'?btn('前往试打分',()=>P.go('practice'),'link'):jump(lastChanged,lastKind==='test'?'查看这组上线跟踪打分':'查看这组常规分数',lastKind==='test'?'testing':'scores'))+btn('收起',()=>{lastChanged=[];paint()},'link')+'</div></div>':'';
   const head=banner+P.kpis([['筛选结果',records.length+' 份',count+' 节不同课堂'],...numbers]);
   const actions='<div class="row between sv-actions"><div class="row"><b>已选 '+marked.size+' 份</b>'+
    btn(pageMark?'取消本页':'选择本页',()=>{slice.forEach(r=>pageMark?marked.delete(r.id):marked.add(r.id));paint()},'btn tiny',!records.length)+
    btn(allMark?'清空选择':'选择全部筛选结果（'+records.length+'）',()=>{marked=allMark?new Set():new Set(allIds);paint()},'btn tiny',!records.length)+
    (marked.size&&!allMark?btn('清空',()=>{marked.clear();paint()},'link'):'')+'</div><div class="row">'+btn('更改看课类型'+(marked.size?'（'+marked.size+'）':''),()=>mark([...marked]),'btn primary',!marked.size)+
    btn(marked.size?'导出已选':'导出筛选结果',download,'btn',!records.length)+'</div></div>';
   const trs=slice.map(r=>{const c=r.course,t=linked.get(r.taskId);return [
    '<input type="checkbox" data-smark="'+e(r.id)+'" aria-label="选择 '+e(uid(r))+'" '+(marked.has(r.id)?'checked':'')+'>',
    '<div class="sv-pair">'+btn(uid(r),()=>P.detail(r.id),'link')+'<small>'+e(c.level)+' · '+e(c.lesson)+'</small></div>',
    '<div class="sv-pair">'+tag(r.kind)+'<small>'+(r.history?.length?'已更正 '+r.history.length+' 次':r.kind==='regular'?'计入常规':'单独统计')+'</small></div>',
    '<div class="sv-pair">'+e(day(r))+'<small>'+e(r.scoreDay)+'</small></div>',
    '<div class="sv-pair">'+e(subtype(r))+'<small>'+e(c.country)+' · 版本 '+e(version(r))+'</small></div>',
    '<div class="sv-pair">'+e(P.who(r.user_id))+'<small>'+e(t?.label||'独立记录')+'</small></div>',
    '<b>'+e(r.total)+'</b>',
    '<div class="sv-wide small">'+e(r.history?.at(-1)?.reason||r.note||'—')+'</div>',
    '<div class="row">'+btn('详情',()=>P.detail(r.id),'link')+btn('标记',()=>mark([r.id]),'link')+'</div>'];});
   const go=d=>{idx+=d;paint()};
   const controls='<div class="row between sv-follow"><span class="small muted">每页 '+size+' 条 · 共 '+records.length+' 份评分</span><div class="row">'+btn('上一页',()=>go(-1),'btn tiny',idx===0)+'<span class="small">'+(records.length?idx+1:0)+' / '+(records.length?last+1:0)+'</span>'+btn('下一页',()=>go(1),'btn tiny',idx===last)+'</div></div>';
   const links=records.length?'<div class="row">'+(one('regular').length?jump(one('regular'),'查看常规分数 →','scores'):'')+(one('test').length?jump(one('test'),'查看上线跟踪打分 →','testing'):'')+(records.some(hasIssue)?jump(records.filter(hasIssue),'查看关联问题 →','issues'):'')+'</div>':'';
   return head+card(title('评分记录',links)+hint('按评分逐条标记。可先用完课日期、版本或下发批次筛选，再选择全部结果批量更正。详情中可查看标记历史。')+actions+
    '<div class="sv-records">'+table(['选择','Class ID / 级别 · Lesson ID','看课类型','完课 / 打分','课型 / 地区 · 版本','打分人 / 批次','总分','备注或更正理由','操作'],trs,'该筛选范围没有评分记录')+'</div>'+controls);
  }
  let body;
  if(raw)body=rawList();
  else if(test)body=tests();
  else if(!count)body=card(empty('所选范围没有常规评分。请调整筛选或查看上线跟踪记录。')+'<div class="row">'+btn('上线跟踪打分',()=>P.go('testing'))+btn('试打分',()=>P.go('practice'))+'</div>');
  else if(page==='scores')body=stats()+graph()+'<div class="sv-side">'+range()+card(title('分级概况',btn('进入分级与课型 →',()=>P.go('scoreLevels',scope?{ids:records.map(r=>r.id),user_id:f.user}:{}),'link'))+table(['级别','体验均分 / 量','正式均分 / 量'],P.levels.map(l=>[e(l),...[a,b].map(ar=>ar.filter(r=>r.course.level===l)).map((g,j)=>markLow(jump(g,mean(g)+' / '+kpiN(g)),lowLevels[j]===l))]))+ '<div class="row sv-follow">'+jump(records,'查看评分明细','scoreRows','btn')+jump(records,'查看关联问题','issues','btn')+'</div>')+'</div>';
  else if(page==='scoreLevels')body=levelPage();
  else if(page==='dimensions')body=dimView();
  else body=versions();
  el.innerHTML='<div class="sv">'+filters()+body+'</div>';
  el.querySelectorAll('[data-sact]').forEach(b=>b.onclick=()=>allowed()&&nav[+b.dataset.sact]());
  el.querySelectorAll('[data-sf]').forEach(b=>b.onchange=()=>{
    if(!allowed()||!el.contains(b))return;
    const key=b.dataset.sf;
    if(key==='lessonLevel'){lessonLevel=b.value;paint();return}
    if(key==='baseline')baseline=b.value;
    else if(key==='next')next=b.value;
    else{f[key]=b.value;if(key==='user')reviewers.set(f.user)}
    filtered();
  });
  el.querySelectorAll('[data-smark]').forEach(b=>b.onchange=()=>{
    if(!allowed())return;
   const k=b.dataset.smark;b.checked?marked.add(k):marked.delete(k);paint();
  });
 }
 paint();
};
})();

;
(function(){
'use strict';
const {s,e,kpis,table,opts,toast}=P;
P.pages.archive=(el,o={})=>{
 const allowed=()=>P.isAdmin()&&!P.isWorkbench?.();
 if(!allowed())return;
 const reviewers=P.scoreReviewers,all=s.archive||[],dedup=rows=>new Set(rows.map(x=>x.course.class_id)).size;
 const version=x=>x.rubric==='Unspecified'?'未标注标准':x.rubric;
 const field=(name,title,options,value='')=>'<label class="field"><span>'+title+'</span><select '+(name==='User'?'data-sf="user" ':'')+'id="arch'+name+'">'+opts(options,value)+'</select></label>';
 el.innerHTML='<div class="sv"><div class="card sv-archive-filter"><div class="row between sv-title"><h3>历史评分存档</h3>'+P.badge('只读 · 独立统计','blue')+'</div>'+
 '<div class="row sv-fields">'+field('User','打分者',reviewers.options(),reviewers.current(o))+field('Ver','评分标准',[['','所有旧标准'],'V1.9','未标注标准'])+field('Lv','级别',[['','所有级别'],...P.levels])+'<button class="link" id="archReset">重置筛选</button></div>'+
 '<p class="muted small sv-hint">保留旧评分的原总分与记录日期，缺失的完课日期保持为空。各标准分别统计，未纳入 V2.1 质量趋势或常规覆盖。</p></div>'+
 '<div id="archKpi"></div><div class="card"><div class="row between sv-title"><h3>存档明细</h3><button id="archDL">导出筛选结果</button></div><div id="archRows" class="sv-archive-table"></div></div></div>';
 const get=k=>el.querySelector('#arch'+k),head=['记录日期','标准','级别','课程','Lesson ID','课堂编号','打分人','原总分'];
 let page=0;
 function refresh(){
  if(!allowed())return;
  const user=get('User').value,lv=get('Lv').value,ver=get('Ver').value;
  const match=x=>(!user||x.user_id===user)&&(!lv||x.course.level===lv);
  const a=all.filter(x=>match(x)&&(!ver||version(x)===ver)).sort((x,y)=>String(y.viewDay).localeCompare(String(x.viewDay)));
  const combined=a.length+(ver?0:s.scores.filter(match).length);
  get('Kpi').innerHTML=kpis([['存档记录',a.length+' 条',dedup(a)+' 节课 · 按课堂去重'],...['V1.9','未标注标准'].map(v=>{const g=a.filter(x=>version(x)===v);return [v,g.length+' 条',dedup(g)+' 节课']}),
   ver?['涉及打分者',new Set(a.map(x=>x.user_id)).size+' 人','当前筛选范围']:[user||lv?'各标准合计':'全库评分',combined+' 条','含 V2.1 及试打分']]);
  const rows=a.map(x=>[x.viewDay,version(x),x.course.level,x.course.type,x.course.lesson,x.course.class_id,P.who(x.user_id),x.total]);
  const start=page*25;
  const visible=rows.slice(start,start+25).map((r,i)=>[...r.map(e),'<button type="button" class="link" data-arch-play="'+(start+i)+'">查看回放 ↗</button>']);
  get('Rows').innerHTML=table([...head,'回放'],visible,'当前范围没有历史评分，请调整筛选。')+'<div class="row between" style="margin-top:14px"><button id="archPrev" '+(page===0?'disabled':'')+'>上一页</button><span>第 '+(page+1)+' / '+Math.max(1,Math.ceil(rows.length/25))+' 页</span><button id="archNext" '+(start+25>=rows.length?'disabled':'')+'>下一页</button></div>';
  get('Rows').querySelectorAll('[data-arch-play]').forEach(b=>b.onclick=()=>{if(allowed()&&el.contains(b))P.replay(a[+b.dataset.archPlay].course)});
  get('Prev').onclick=()=>{page--;refresh()};get('Next').onclick=()=>{page++;refresh()};
  get('DL').disabled=!a.length;
  get('DL').onclick=()=>{if(allowed()&&a.length)P.csv('历史存档',[head,...rows])}
 }
 get('User').onchange=get('Lv').onchange=get('Ver').onchange=()=>{if(allowed()){reviewers.set(get('User').value);page=0;refresh()}};
 get('Reset').onclick=()=>{if(!allowed())return;reviewers.reset();for(const k of ['User','Lv','Ver'])get(k).value='';page=0;refresh()};
 refresh()
};
})();