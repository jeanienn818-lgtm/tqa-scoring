/* Read-only administrator reports. The task -> score link is authoritative. */
(function(root){
'use strict';
const trial='体验课', formal='正式课', unknown='课型待核对';
const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
const distinct=(a,k)=>[...new Set((k?a.map(k):a).filter(v=>v!==undefined&&v!==null&&v!==''))];
const sort=(a)=>a.sort((x,y)=>String(x).localeCompare(String(y),'zh-CN',{numeric:true}));
const group=(arr,key)=>{
 const groups=new Map();
 for(const x of arr){const k=key(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
 return groups;
};
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const fmt=x=>Number.isFinite(x)?(Math.round((x+1e-9)*100)/100).toFixed(2):'—';
const pct=(a,b)=>b?Math.round(1000*a/b)/10+'%':'—';
const mon=date=>String(date||'').slice(0,7);
const week=day=>{
 const d=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(+d))return '';
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
};
const cid=x=>x.class_id;
const id=x=>String(x.lesson||'');
const key=x=>x.level+'|'+x.lesson_type;
const tagKey=(label,classId)=>JSON.stringify([label,classId]);
const fine=x=>String(x||'').trim().toLowerCase();
const excluded=x=>['topic','onboarding'].includes(fine(x));
const live=t=>t.status!=='cancelled';
const statusNames={done:'已完成',pending:'待打分',started:'打分中',expired:'失效',cancelled:'撤销'};
function results(scores){
 const groups=[...group(scores,s=>s.classId||s.id).values()];
 return {n:groups.length,records:scores.length,mean:avg(groups.map(ss=>avg(ss.map(r=>r.total))))};
}
function stats(tasks){
 const a=tasks.filter(live), done=a.filter(t=>t.status==='done'), rated=done.filter(t=>t.score);
 const rs=results(rated.map(t=>t.score));
 return {n:a.length,cancelled:tasks.length-a.length,nClass:distinct(a,cid).length,done:done.length,rated:rated.length,classes:rs.n,avg:rs.mean,unlinked:done.length-rated.length,
   pending:a.filter(t=>t.status==='pending').length,started:a.filter(t=>t.status==='started').length,expired:a.filter(t=>t.status==='expired').length};
}
function model(ctx){
 const {month,prev,today}=ctx;
 const period=[prev,month].filter(Boolean);
 const complete=dt=>dt&&dt<=today&&/^\d{4}-\d{2}-\d{2}$/.test(dt)&&Number.isFinite(Date.parse(dt))&&new Date(dt).toISOString().slice(0,10)===dt;
 const fullPool=new Map();
 for(const c of ctx.pool)if(!excluded(c.lesson_type)&&complete(c.completion_date)&&c.class_id)fullPool.set(c.class_id,c);
 const pool=[...fullPool.values()].filter(c=>mon(c.completion_date)===month);
 const regular=ctx.scores.filter(r=>Number.isFinite(r.total)&&!excluded(r.lessonType)&&!excluded(r.type));
 const byScore=new Map(regular.map(s=>[s.id,s])), byTaskScore=new Map();
 const byPlan=group(ctx.plans.flatMap(p=>(p.assignments||[]).map(a=>({a,p}))),x=>tagKey(x.p.label,x.a.course.class_id));
 const tasks=ctx.tasks.filter(t=>!excluded(t.course?.lesson_type)&&!excluded(t.course?.type)).map(t=>{
  const class_id=t.class_id||t.course?.class_id, matched=fullPool.get(class_id);
  const fromPool=matched?.lesson===t.course?.lesson&&matched?.level===t.course?.level?matched:null;
  const r=t.score_id&&byScore.get(t.score_id);
  // A mismatched Class ID never supplies the score for a task.
  const score=t.status==='done'&&r&&String(class_id)===String(r.classId)?r:null;
  const match=byPlan.get(tagKey(t.label,class_id))||[];
  const draft=match.length===1?match[0].a:null;
  const c=t.course||{}, type=c.type||score?.type||fromPool?.type;
  const subtype=fine(c.lesson_type||score?.lessonType||fromPool?.lesson_type||draft?.course?.lesson_type);
  const when=t.published_at?ctx.day(t.published_at):'';
  const tagged=draft?.tags?.length?draft.tags.map(String):['未标注'];
  const row={...t,class_id,type,lesson_type:type===trial?'TRIAL':subtype||unknown,level:c.level||fromPool?.level||score?.level,lesson:c.lesson||fromPool?.lesson||score?.lesson,
   course_version:c.course_version||fromPool?.course_version||score?.courseVersion||'',completion_date:c.completion_date||fromPool?.completion_date||score?.completionDate||'',
   country:c.country||fromPool?.country||score?.country||'',url:c.url||fromPool?.url||score?.url||'',when,score,tags:tagged};
  if(score)byTaskScore.set(score.id,row);
  return row;
 }).filter(t=>!excluded(t.lesson_type));
 const published=tasks.filter(t=>mon(t.when)===month);
 const effective=published.filter(live);
 const fPool=pool.filter(c=>c.type===formal&&c.lesson_type);
 const fg=group(fPool,key), ag=group(effective.filter(t=>t.type===formal),key);
 const combos=[...fg].map(([k,g])=>{
  const list=ag.get(k)||[],v=stats(list);
  const goal=Math.min(ctx.target||3,g.length);
  return {k,pool:g,list,v,goal,gap:Math.max(0,goal-v.classes),level:g[0].level,lesson_type:g[0].lesson_type};
 });
 const inWindow=dt=>complete(dt)&&period.includes(mon(dt));
 const recentPool=[...fullPool.values()].filter(c=>c.type===formal&&inWindow(c.completion_date));
 const recentTasks=tasks.filter(t=>live(t)&&t.type===formal&&inWindow(t.when));
 const recentScores=regular.filter(r=>r.type===formal&&inWindow(r.scoreDay));
 return {pool,fullPool,regular,tasks,published,effective,combos,byTaskScore,fg,ag,recentPool,recentTasks,recentScores,complete};
}
function render(el,tab,ctx,opts={}){
 const E=x=>ctx.esc(String(x??''));
 const {month,prev}=ctx;
 const data=model(ctx);
 const {pool,regular,tasks,published,effective,combos,byTaskScore,recentPool,recentTasks,recentScores}=data;
 const viewer=uid=>ctx.who(uid)||'—';
 const person=x=>x.reviewer||viewer(x.assigned_to);
 const buttons=[];
 const bind=fn=>{buttons.push(fn);return 'data-tpb-click="'+(buttons.length-1)+'"'};
 const link=(label,fn,cls='')=>'<button type="button" class="tpb-link '+cls+'" '+bind(fn)+'>'+E(label)+'</button>';
 const nav=(label,where,options={})=>link(label,()=>ctx.goto(where,options));
 const join=a=>sort(distinct(a)).map(E).join('、')||'—';
 const badge=(text,cls='')=>'<span class="tp-badge '+cls+'">'+E(text)+'</span>';
 const note=t=>'<p class="tp-note">'+t+'</p>';
 const kpis=items=>'<div class="tp-kpis">'+items.map(([a,b,c])=>'<div class="tp-kpi"><small>'+E(a)+'</small><strong>'+E(b)+'</strong>'+(c?'<small>'+E(c)+'</small>':'')+'</div>').join('')+'</div>';
 const card=(title,body)=>'<section class="tp-card tpb-card"><h3>'+E(title)+'</h3>'+body+'</section>';
 const fold=(title,body,open=false)=>'<details class="tpb-fold"'+(open?' open':'')+'><summary>'+E(title)+'</summary>'+body+'</details>';
 const empty=(text='当前范围暂无数据')=>'<div class="tpb-empty">'+E(text)+'</div>';
 const table=(heads,lines,cls='')=>!lines.length?empty():'<div class="tp-table tpb-table '+cls+'"><table><thead><tr>'+heads.map(h=>'<th>'+E(h)+'</th>').join('')+'</tr></thead><tbody>'+lines.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 const filters=(spec,redraw)=>{
  const html='<div class="tp-row tpb-filters">'+spec.map(([k,label,values,selected])=>'<label>'+E(label)+'<select data-tpb-field="'+k+'">'+values.map(opt=>{
   const [v,t]=Array.isArray(opt)?opt:[opt,opt];
   return '<option value="'+E(v)+'"'+(String(v)===String(selected)?' selected':'')+'>'+E(t)+'</option>';
  }).join('')+'</select></label>').join('')+'</div><div data-tpb-results></div>';
  after=()=>{
   const inputs=[...el.querySelectorAll('[data-tpb-field]')];
   const count=buttons.length;
   const show=()=>{
    buttons.length=count;
    el.querySelector('[data-tpb-results]').innerHTML=redraw(Object.fromEntries(inputs.map(n=>[n.dataset.tpbField,n.value])));
    const detail=el.querySelector('[data-tpb-detail]');if(detail)detail.innerHTML='';
   };
   for(const node of inputs)node.onchange=show;
   show();
  };
  return html;
 };
 let after=null;
 const openDetail=(label,body)=>{
  const panel=el.querySelector('[data-tpb-detail]');
  panel.innerHTML=card(label,link('收起明细',()=>{panel.innerHTML='';el.scrollIntoView({block:'start'})})+body);
  panel.scrollIntoView({behavior:'smooth',block:'start'});
 };
 const replay=url=>/^https?:\/\/[^\s]+$/i.test(url||'')?'<a href="'+E(url)+'" target="_blank" rel="noopener noreferrer">回放 ↗</a>':'—';
 const issues=r=>[...(r?.low||[]).map(x=>'低分原因 · '+x),...(r?.issueItems||[]).map(item=>[item.priority,item.root,item.at,item.description].filter(Boolean).join(' · ')),r?.issues].filter(Boolean).map(v=>E(v)).join('<br>');
 const scoreCell=r=>!r?'—':issues(r)?fold(fmt(r.total)+' 分 · 评分记录','<div class="tpb-text">'+issues(r)+'</div>'):fmt(r.total);
 const taskTable=g=>table(['批次','发布日','打分人','状态','级别','具体课型','Lesson ID','Class ID','版本','国家','完课日','打分日','总分','目的','回放'],g.map(t=>[
   E(t.label),E(t.when),E(person(t)),badge(statusNames[t.status]||t.status,t.status==='done'?'good':t.status==='expired'?'bad':''),
   E(t.level),E(t.lesson_type),E(t.lesson),E(t.class_id),E(t.course_version||'—'),E(t.country||'—'),E(t.completion_date||'—'),E(t.score?.scoreDay||'—'),scoreCell(t.score),join(t.tags),replay(t.url)]));
 function taskDetail(label,g,courses,opts){
  const v=stats(g);
  let html=kpis([['有效下发',v.n],['完成任务',v.done],['有效评分课堂',v.classes],['课堂均分',fmt(v.avg)]]);
  if(opts)html+='<div class="tp-row">'+nav('安排此课型 →','assign',opts)+'</div>';
  if(courses)html+=note('本月完课池 '+courses.length+' 节　·　Lesson ID '+join(courses.map(id)))+
   note('下发 ID '+join(g.filter(live).map(id))+'　·　有效评分 ID '+join(g.filter(t=>t.score).map(id)));
  if(v.unlinked)html+=note(v.unlinked+' 个已完成任务未匹配有效评分，暂不计入分数和覆盖。');
  if(v.rated){
   const rs=g.filter(t=>t.score).map(t=>t.score);
   html+=table(['热情与呈现','语速与语言','互动与参与','学生输出','纠错','建立关系','TPR 与教具','策略与闭环'],
   [Array.from({length:8},(_,j)=>fmt(avg([...group(rs,r=>r.classId).values()].map(a=>avg(a.map(r=>r.s?.[j]).filter(Number.isFinite))).filter(Number.isFinite))))]);
  }
  openDetail(label,html+taskTable(g));
 }
 const amount=(a,b)=>a+' / '+b;
 const progress=(a,b)=>'<span class="tpb-ratio">'+amount(a,b)+' <small>'+pct(a,b)+'</small></span><progress max="'+Math.max(b,1)+'" value="'+Math.min(a,b)+'"></progress>';
 const summary=groups=>table(['范围','下发','完成','待打分','打分中','失效','撤销','完成率','有效课堂','均分'],groups.map(([name,rows])=>{
  const v=stats(rows);
  return [link(name,()=>taskDetail(name,rows)),v.n,v.done,v.pending,v.started,v.expired,v.cancelled,pct(v.done,v.n),v.classes,fmt(v.avg)];
 }));
 const batchLabel=t=>t.label+' · '+t.when+(t.kind==='extra'?' · 追加':' · 固定');
 const batchesFor=g=>[...group(g,t=>t.batch_id)].map(([,a])=>[batchLabel(a[0]),a]);
 const byWho=g=>[...group(g,t=>t.assigned_to)].map(([,a])=>[person(a[0]),a]);
 const poolInfo=()=>pool.length?note('本月完课池按完课日统计，已收录 '+pool.length+' 节，最晚至 '+E(sort(distinct(pool,c=>c.completion_date)).at(-1))+'。覆盖范围随导入更新。'):
  '<div class="tp-warn">当前月份尚无完课池，暂不计算应覆盖范围。'+nav('导入完课表 →','pool')+'</div>';
 const comboKpis=()=>kpis([['应覆盖组合',combos.length||'—','级别 × 课型'],['已下发覆盖',pct(combos.filter(x=>x.v.n).length,combos.length),amount(combos.filter(x=>x.v.n).length,combos.length)+' 个组合'],
  ['至少完成一节',pct(combos.filter(x=>x.v.classes).length,combos.length),amount(combos.filter(x=>x.v.classes).length,combos.length)+' 个组合'],
  ['达到目标',pct(combos.filter(x=>!x.gap).length,combos.length),amount(combos.filter(x=>!x.gap).length,combos.length)+' 个组合']]);
 function overview(){
  const v=stats(published),tk=effective.filter(t=>t.type===trial),fk=effective.filter(t=>t.type===formal);
  const plans=ctx.plans.filter(p=>mon(p.day)===month), unresolved=combos.filter(x=>x.gap);
  const practice=ctx.practice.filter(p=>mon(p.scoreDay)===month).length,n=regular.filter(s=>mon(s.scoreDay)===month).length;
  const batches=batchesFor(published);
  const weekly=[...group(published,t=>week(t.when))].sort((a,b)=>b[0].localeCompare(a[0]));
  const planned=plans.map(p=>{
   const keys=new Set(p.assignments.map(t=>cid(t.course)));
   const matched=effective.filter(t=>t.label===p.label&&keys.has(cid(t)));
   const marked=distinct(matched,cid);
   return [E(p.label),E(p.day),p.assignments.length,marked.length,stats(matched).classes,Math.max(0,keys.size-marked.length)];
  });
  const warning=v.unlinked?'<div class="tp-warn">'+v.unlinked+' 条完成任务未匹配有效常规评分，待核对。</div>':'';
  return card('发布与执行 · '+month, kpis([['有效下发',v.n,batches.length+' 个批次 · '+v.nClass+' 节独立课堂'],['已完成任务',v.done,'完成率 '+pct(v.done,v.n)],['待完成',v.started+v.pending,v.started+' 条打分中'],['已失效',v.expired,'另有 '+v.cancelled+' 条撤销']])+
   note('以平台实际发布月归属任务，跨月完成时回填原批次。'+plans.length+' 份已保存方案共 '+plans.reduce((s,p)=>s+(p.assignments||[]).length,0)+' 条计划记录，可能含不同方案，不计入下发。')+warning+
   summary([[trial,published.filter(t=>t.type===trial)],[formal,published.filter(t=>t.type===formal)]])+
   note('体验课 '+pct(tk.length,v.n)+'　·　正式课 '+pct(fk.length,v.n)+'　·　点击课类查阅明细。'))+
   card('正式课 · 月度覆盖',comboKpis()+poolInfo()+
   note('尚有 '+unresolved.length+' 个组合未达标，按已完成量计算还差 '+unresolved.reduce((s,x)=>s+x.gap,0)+' 节，包含尚待评分的任务。')+nav('查看课型缺口 →','coverage'))+
   card('按批次回看',summary(batches)+nav('筛选打分人和具体任务 →','batches')+
   fold('按发布周汇总 · 周一起',summary(weekly)+note('只计所选月发布的任务，跨月周按本月实际发布日拆分。'))+
   fold('核对保存方案与实际下发',table(['计划批次','计划日','计划条数','匹配下发课','已评分课','待核对'],planned)+
    note('按相同批次名称及 Class ID 核查。批次更名、跨月发布或未导入规划数据都可能造成缺口，请以实际任务列表为准。'))) +
   card('按打分日计算工作量',kpis([['常规评分',n],['试打分',practice],['工作量合计',n+practice]])+note('按提交份数计，含未绑定任务的评分。试打分仅统计工作量。')+nav('查看三种时间轴 →','trends'));
 }

 function lessonCoverage(){
  const previousScores=regular.filter(s=>s.type===formal&&data.complete(s.scoreDay)&&mon(s.scoreDay)<prev);
  const allLabels=distinct(recentPool,x=>x.level).filter(y=>!levels.includes(y));
  const lvls=[...levels,...allLabels];
  const parts=lvls.map(lv=>{
   const p=recentPool.filter(x=>x.level===lv),a=recentTasks.filter(x=>x.level===lv),s=recentScores.filter(x=>x.level===lv);
   const available=new Set(distinct(p,id)), assigned=distinct(a,id).filter(x=>available.has(x)), scored=distinct(s,id).filter(x=>available.has(x));
   const missing=[...available].filter(x=>!scored.includes(x)),old=distinct(previousScores.filter(x=>x.level===lv),id);
   const classes=new Map();
   for(const r of s)if(available.has(id(r))&&r.classId){if(!classes.has(id(r)))classes.set(id(r),new Set());classes.get(id(r)).add(r.classId)}
   const repeated=[...classes].filter(([,c])=>c.size>=2).map(([k])=>k);
   const first=scored.filter(v=>!old.includes(v)&&!regular.some(x=>x.level===lv&&id(x)===v&&!data.complete(x.scoreDay)));
   const missed=p.filter(c=>missing.includes(id(c)));
   const detail=()=>openDetail(lv+' · 近两个月 Lesson ID',
    note('有完课 '+join([...available]))+note('已下发 '+join(assigned))+note('已评分 '+join(scored))+note('首次观察 '+join(first))+note('多节课堂 '+join(repeated))+
    table(['未观察课型','未观察 Lesson ID','可选完课量（筛选前）'],[...group(missed,x=>x.lesson_type)].map(([t,rr])=>[E(t),join(rr.map(id)),rr.length]))+
    table(['Lesson ID','有效评分课堂','复测任务','其他已评分任务','均分'],sort(scored).map(k=>{
     const ss=s.filter(x=>id(x)===k),st=results(ss),tags=ss.map(y=>byTaskScore.get(y.id)).filter(Boolean);
     const rev=tags.filter(t=>t.tags.some(y=>y.includes('复测')));
     return [E(k),st.n,rev.length,tags.length-rev.length,fmt(st.mean)];
    })));
   return {lv,available:[...available],assigned,scored,first,repeated,missing,detail};
  });
  const total=k=>parts.reduce((s,r)=>s+r[k].length,0);
  return card('Lesson ID 覆盖 · '+prev+' 至 '+month,
    kpis([['近两月有完课',total('available')||'—','理论上限 864 个'],['已评分覆盖',pct(total('scored'),total('available')),amount(total('scored'),total('available'))+' 个'],['首次观察',total('first')],['尚未观察',total('missing')]])+
    table(['级别','有完课 ID','已下发 ID','已评分 ID','首次','多节课堂','未观察','已评分覆盖'],parts.map(p=>[link(p.lv,p.detail),p.available.length,p.assigned.length,p.scored.length,p.first.length,p.repeated.length,p.missing.length,progress(p.scored.length,p.available.length)]))+
    note('点击级别查看 ID。以两个月内完课池的级别和 Lesson ID 为范围，分别匹配这两个月的发布记录与常规打分记录，含独立打分。首次指未发现更早评分或缺日期记录，多节课堂按不同 Class ID 统计。'));
 }
 function coverage(){
  const lookup=new Map(combos.map(x=>[x.k,x]));
  const types=sort(distinct(combos,x=>x.lesson_type));
  const columns=[...levels,...distinct(combos,x=>x.level).filter(l=>!levels.includes(l))];
  const grid=mode=>table(['课型',...columns],types.map(tp=>[E(tp),...columns.map(l=>{
   const x=lookup.get(l+'|'+tp);if(!x)return '<span class="tpb-na">—</span>';
   const {v,goal,gap,list,pool:p}=x;
   const color=gap===0?'ok':v.classes?'part':v.n?'lost':p.length<=(ctx.target||3)?'rare':'none';
   const label=({ok:'已达标',part:'部分完成',lost:'尚无评分',rare:'稀缺',none:'未下发'})[color];
   const poolIds=new Set(distinct(p,id));
   const value=mode==='score'?fmt(v.avg):mode==='id'?amount(distinct(list.filter(t=>t.score&&poolIds.has(id(t))),id).length,poolIds.size):mode==='pool'?p.length:amount(v.classes,v.nClass);
   return '<button type="button" class="tpb-cell '+color+'" '+bind(()=>taskDetail(l+' · '+tp,list,p,{level:l,lesson_type:tp}))+'><strong>'+E(value)+'</strong><small>'+label+' · '+goal+'</small></button>';
  })]),'tpb-matrix');
  const sub=filters([['metric','显示内容',[['tasks','有效评分课 / 下发课'],['score','课堂均分'],['id','已评 ID / 池内 ID'],['pool','完课量']]]],f=>grid(f.metric));
  const outOfPool=effective.filter(x=>x.type===formal&&!lookup.has(key(x)));
  const gaps=combos.filter(x=>x.gap).sort((a,b)=>a.pool.length-b.pool.length||b.gap-a.gap);
  const locked=new Set([...regular.map(r=>r.classId),...tasks.filter(t=>live(t)&&t.status!=='expired').map(cid)]);
  const groups=(rows)=>[...group(rows,t=>t.level+' · '+t.lesson_type)].map(([k,g])=>[k,g]);
  const levelReport=columns.map(l=>{
   const g=combos.filter(x=>x.level===l),rated=g.filter(x=>x.v.classes);
   return [E(l),g.length,g.filter(x=>x.v.n).length,rated.length,g.filter(x=>!x.gap).length,g.reduce((s,x)=>s+x.gap,0),progress(rated.length,g.length)];
  });
  return card('正式课 · 月度覆盖',comboKpis()+poolInfo()+
   note('横线为池内暂无完课。格内小字为状态与目标节数。按发布月归属，有效评分按 Class ID 去重。每组默认目标 '+E(ctx.target||3)+' 节，完课不足时按实际量。点击格子查批次、分数与回放。')+sub+
   fold('分级覆盖进度',table(['级别','应覆盖课型','已下发','已评分','达标','缺口课量','已评分覆盖率'],levelReport))+
   (outOfPool.length?fold('有任务但本月池未收录的组合或未知课型 · '+outOfPool.length+' 条',summary(groups(outOfPool))+note('这些任务保留在批次明细，不扩大月度目标。')):''))+
   card('待补看 · 稀缺课优先',gaps.length?table(['级别','课型','目标','已评课','待打分或进行中','失效','还差','池内可选','安排'],gaps.map(x=>[
     E(x.level),link(x.lesson_type,()=>taskDetail(x.level+' · '+x.lesson_type,x.list,x.pool)),x.goal,x.v.classes,x.v.pending+x.v.started,x.v.expired,x.gap,
     x.pool.filter(c=>!locked.has(cid(c))).length,nav('去安排','assign',{level:x.level,lesson_type:x.lesson_type})]))+
   note('缺口按实际完成计算，进行中的任务仍可能补足。池内可选量在国家、版本、日期等筛选前统计。'):empty(combos.length?'本月全部已知组合达到目标':'需先导入当月完课池'))+
   lessonCoverage();
 }
 function trialBoard(){
  const p=pool.filter(c=>c.type===trial),a=effective.filter(c=>c.type===trial);
  const split=(title,fn,ids)=>{
   const gp=group(p,fn),ga=group(a,fn);
   return card(title,table(['范围','本月完课','下发','完成','完成率','有效课堂','均分','结构化问题','状态'],
    (ids||sort(distinct([...gp.keys(),...ga.keys()]))).map(k=>{
     const r=ga.get(k)||[],c=gp.get(k)||[],v=stats(r),issuesN=r.reduce((s,t)=>s+(t.score?.issueItems?.length||0),0);
     const state=v.classes?'已评分':r.length?'待评分':c.length?'未下发':'无样本';
     return [link(k,()=>taskDetail(title+' · '+k,r,c)),c.length,v.n,v.done,pct(v.done,v.n),v.classes,fmt(v.avg),issuesN,badge(state,v.classes?'good':c.length?'warn':'')];
    })));
  };
  return card('体验课 · '+month,kpis([['有效完课',p.length],['已下发',a.length],['完成任务',stats(a).done],['课堂均分',fmt(stats(a).avg)]])+poolInfo()+note('完课量按完课月，任务与分数按发布月归属。点击各行查看问题与回放。'))+
   split('六级分布',x=>x.level,levels)+split('版本覆盖',x=>x.level+' · '+(x.course_version?'V'+x.course_version:'版本待核对'))+split('国家或地区',x=>x.country||'未填');
 }
 const pick=(values,label='全部')=>[['',label],...values];
 const tagList=sort(distinct(tasks.flatMap(t=>t.tags)));
 const whoList=a=>[...group(a,x=>x.assigned_to)].map(([k,rr])=>[k,person(rr[0])]);
 function batches(){
  const values=[...group(published,t=>t.batch_id)].map(([k,a])=>[k,batchLabel(a[0])]);
  return card('按发布批次和打分人跟踪',note('按平台实际发布日归月。撤销不计有效下发。失效仍计历史任务量，重新分配跟随当前打分人。')+
   filters([['batch','批次',pick(values),opts.batch_id],['person','打分人',pick(whoList(published))],['type','课类',pick([formal,trial])],['level','级别',pick(levels)],['tag','目的',pick(tagList)]],f=>{
    const a=published.filter(x=>(!f.batch||x.batch_id===f.batch)&&(!f.person||x.assigned_to===f.person)&&(!f.type||x.type===f.type)&&(!f.level||x.level===f.level)&&(!f.tag||x.tags.includes(f.tag)));
    const v=stats(a);
    return kpis([['有效下发',v.n],['已完成',v.done],['完成率',pct(v.done,v.n)],['失效',v.expired]])+
     '<h3>发布批次</h3>'+summary(batchesFor(a))+'<h3>打分人</h3>'+summary(byWho(a))+
     '<h3>课型与级别</h3>'+summary([...group(a,x=>x.level+' · '+x.lesson_type)].sort((a,b)=>a[0].localeCompare(b[0])))+
     fold('逐项查看任务状态 · '+a.length+' 条',taskTable(a));
   }));
 }

 function trendGraph(points){
  if(!points.length)return empty('暂无符合条件的评分');
  const width=Math.max(700,points.length*84+80),left=50,step=(width-100)/Math.max(points.length-1,1);
  const max=Math.max(...points.map(p=>p.n));
  let draw='';
  for(const q of [0,25,50,75,100])draw+='<path d="M35 '+(172-q*1.4)+'h'+(width-60)+'" stroke="#dae4e9"/><text x="20" y="'+(176-q*1.4)+'">'+q+'</text>';
  const dots=points.map((r,i)=>({x:i*step+left,y:172-r.mean*1.4,...r}));
  let line='';
  for(const [i,p] of dots.entries()){
   const height=46*p.n/max;
   const before=dots[i-1];
   if(before&&weekOrMonthNext(before.period)===p.period)line+='<path d="M'+before.x+' '+before.y+' L'+p.x+' '+p.y+'" fill="none" stroke="#087f78" stroke-width="2.6"/>';
   draw+='<circle cx="'+p.x+'" cy="'+p.y+'" r="4.8" fill="'+(p.n>=5?'#087f78':'white')+'" stroke="#087f78" stroke-width="2"/>'+
    '<text x="'+p.x+'" y="'+(p.y-10)+'" fill="#056661" font-weight="bold">'+fmt(p.mean)+'</text>'+
    '<rect x="'+(p.x-16)+'" y="'+(250-height)+'" height="'+height+'" width="32" rx="2" fill="#82acbd"/>'+
    '<text x="'+p.x+'" y="'+(244-height)+'">'+p.n+' 节</text><text x="'+p.x+'" y="271">'+E(p.period.length===10?p.period.slice(5):p.period)+'</text>';
  }
  return '<div class="tpb-chart"><svg role="img" aria-label="课堂均分折线与课量柱图" viewBox="0 0 '+width+' 282" style="min-width:'+Math.min(width,Math.max(520,points.length*78))+'px" text-anchor="middle" font-size="12" fill="#405e70">'+line+draw+'</svg></div>'+note('折线为课堂均分，柱形为独立课堂数。空心点表示少于 5 节。无样本的期间省略并断开。');
 }
 function weekOrMonthNext(dt){
  const monthly=dt.length===7,d=new Date(dt+(monthly?'-01':'')+'T00:00:00Z');
  if(monthly)d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+7);
  return d.toISOString().slice(0,monthly?7:10);
 }
 function trends(){
  const info=r=>byTaskScore.get(r.id);
  const tags=r=>info(r)?.tags||['未标注'];
  const label=r=>r.lessonType||info(r)?.lesson_type||data.fullPool.get(r.classId)?.lesson_type||unknown;
  const versions=sort(distinct(regular,r=>r.courseVersion));
  const personGroup=[...group(regular,r=>r.user_id)].filter(([uid])=>uid).map(([uid])=>[uid,viewer(uid)]);
  const monthScores=regular.filter(s=>mon(s.scoreDay)===month);
  const monthPractice=ctx.practice.filter(p=>mon(p.scoreDay)===month);
  const wk=(g)=>g.filter(r=>r.type===trial).length;
  const qty=(k,a,b)=>[E(k),wk(a),a.length-wk(a),a.length,wk(b),b.length-wk(b),b.length,a.length+b.length];
  const loadTable=(label,arr)=>table([label,'体验常规','正式常规','常规','体验试打','正式试打','试打','合计'],arr);
  const workload=fold('按打分人查看当月工作量 · '+month+' · 独立于趋势筛选',
    loadTable('打分人',[...new Set([...monthScores,...monthPractice].map(x=>x.user_id))].map(uid=>qty(uid?viewer(uid):'无账号',monthScores.filter(s=>s.user_id===uid),monthPractice.filter(p=>p.user_id===uid))).concat([qty('合计',monthScores,monthPractice)]))+
    note('按打分日统计提交份数。试打分只计工作量，未归入任何分数和覆盖指标。'),true);
  const byPeriod=fn=>{
   const bucket=r=>data.complete(r.scoreDay)?fn(r.scoreDay):'日期待核对';
   const regularDays=group(regular,bucket),practiceDays=group(ctx.practice,bucket);
   return [...new Set([...regularDays.keys(),...practiceDays.keys()])].sort().map(key=>qty(key,regularDays.get(key)||[],practiceDays.get(key)||[]))
     .concat([qty('全部记录',regular,ctx.practice)]);
  };
  return card('课堂质量与看课安排',filters([
    ['axis','时间依据',[['completionDate','完课日 · 课程质量'],['scoreDay','打分日 · 看课安排'],['published','发布日 · 批次结果']]],
    ['unit','周期',[['month','按月'],['week','按周（周一起）']]],
    ['type','课类',[trial,formal],opts.type],['lv','级别',pick(levels),opts.level],['version','课程版本',pick(versions)],
    ['lesson','Lesson ID',pick(sort(distinct(regular,id)))],['who','打分人',pick(personGroup)],['tag','抽样目的',pick(sort(distinct([...tagList,'未标注'])))],
    ['teacher','老师',pick(sort(distinct(regular,r=>r.teacher)))],['country','国家或地区',pick(sort(distinct(regular,r=>r.country)))]
   ],f=>{
    const date=r=>f.axis==='published'?info(r)?.when:r[f.axis];
    const base=regular.filter(r=>r.type===f.type&&(!f.lv||r.level===f.lv)&&(!f.version||r.courseVersion===f.version)&&(!f.lesson||id(r)===f.lesson)&&(!f.who||r.user_id===f.who)&&(!f.tag||tags(r).includes(f.tag))&&(!f.teacher||r.teacher===f.teacher)&&(!f.country||r.country===f.country));
    const all=base.filter(r=>data.complete(date(r)));
    const series=all.filter(r=>mon(date(r))<=month);
    const buckets=[...group(series,r=>f.unit==='month'?mon(date(r)):week(date(r)))].sort((a,b)=>a[0].localeCompare(b[0]));
    const view=buckets.map(([period,a])=>({period,a,...results(a)}));
    const details=point=>openDetail(point.period+' · '+f.type+' · '+point.n+' 节',
     table(['级别','课型','Lesson ID','版本','Class ID','打分人','完课日','打分日','发布批次','分数与问题','目的','回放'],point.a.map(s=>[
      E(s.level),E(label(s)),E(s.lesson),E(s.courseVersion||'—'),E(s.classId),E(viewer(s.user_id)),E(s.completionDate||'—'),E(s.scoreDay||'—'),E(info(s)?.label||'未关联'),scoreCell(s),join(tags(s)),replay(s.url)])));
    return note('统计至 '+E(month)+'。同节课堂在所选期间内先合并多人常规评分，再按课堂等权。无对应日期、日期异常或未关联的有 '+(base.length-all.length)+' 条。目的标签仅取匹配的分配方案。')+
     trendGraph(view)+table([f.unit==='month'?'月份':'周一','课堂数','评分数','Lesson ID 数','课堂均分','问题条目','有记录课堂','历史问题栏'],view.slice().reverse().map(p=>[
      link(p.period,()=>details(p)),p.n,p.records,distinct(p.a,id).length,fmt(p.mean),p.a.reduce((s,r)=>s+(r.issueItems?.length||0),0),distinct(p.a.filter(r=>r.issueItems?.length||r.issues),r=>r.classId).length,p.a.filter(r=>r.issues&&!r.issueItems?.length).length]))+
     note('点日期查阅原文。结构化问题逐条统计，有记录课堂按 Class ID 去重。历史问题栏以有文字且无结构化条目的评分份数计。');
   }))+card('评分工作量',workload+
    fold('所有月份 · 含缺打分日',loadTable('打分月',byPeriod(mon)))+
    fold('所有周次 · 含缺打分日',loadTable('周一起',byPeriod(week))+note('周一至周日整周合计，跨月周不拆分。')));
 }
 const views={overview,coverage,trial:trialBoard,batches,trends};
 const view=views[tab];
 if(typeof view!=='function')throw Error('未知统计页');
 el.innerHTML='<div class="tpb">'+view()+'<div data-tpb-detail></div></div>';
 // Listener lives only on this report, never on the parent application.
 el.querySelector('.tpb').onclick=ev=>{
  const b=ev.target.closest('[data-tpb-click]');if(!b)return;
  const handler=buttons[Number(b.dataset.tpbClick)];if(handler)handler();
 };
 if(after)after();
}
const api={model,stats,results,render};
root.TQABoards=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

