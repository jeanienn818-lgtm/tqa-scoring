/* Management overview. Date selection belongs to this view only, never to saved planning data. */
(function(){
'use strict';
const {e,bar,table,badge}=P, T='体验课',F='正式课',s=P.s;
const unique=xs=>[...new Set(xs)], count=(a,test)=>a.filter(test).length;
const sum=a=>a.reduce((v,n)=>v+n,0);
const mean=(a,fn=x=>x.total)=>a.length?sum(a.map(fn))/a.length:null;
const ratio=(n,d)=>d?100*n/d:null;
const percent=v=>v==null?'—':Math.round(v*10)/10+'%';
const score=v=>v==null?'—':v.toFixed(1);
const totalClasses=a=>new Set(a.map(r=>r.course.class_id)).size;
const iso=dt=>dt.toISOString().slice(0,10), date=d=>new Date(d+'T00:00:00Z');
const shift=(d,n)=>iso(new Date(+date(d)+n*86400000));
const monthStart=(d,n=0)=>{const dt=date(d);dt.setUTCMonth(dt.getUTCMonth()+n,1);return iso(dt)};
const min=(a,b)=>a<b?a:b, max=(a,b)=>a>b?a:b;
const between=(d,a,z)=>!!d&&d>=a&&d<=z;
const level=(items,l)=>items.filter(x=>x.course.level===l);
const byType=(items,type)=>items.filter(x=>x.course.type===type);
const idCount=rows=>new Set(rows.filter(x=>x.course.lesson).map(x=>x.course.level+'|'+x.course.lesson)).size;
const combo=c=>c.level+'|'+c.lesson_type;
const weekly=t=>t.kind==='weekly';
const active=t=>['pending','started'].includes(t.status);
const done=rows=>count(rows,t=>t.status==='done');
const group=(rows,key)=>{
 const map=new Map();
 for(const row of rows){
  const k=key(row);
  if(!map.has(k))map.set(k,[]);
  map.get(k).push(row);
 }
 return map;
};
function periods(today){
 const week=shift(today,-((date(today).getUTCDay()+6)%7));
 const month=monthStart(today),quarter=monthStart(today,-(date(today).getUTCMonth()%3));
 const earliest=[...s.scores.flatMap(r=>[r.scoreDay,r.course.completion_date]),...s.tasks.map(P.taskDay),
  ...s.pool.map(c=>c.completion_date)].filter(v=>/^\d{4}-\d\d-\d\d$/.test(v)&&v<=today).sort()[0]||today;
 return {'今日':[today,today],'本周':[week,today],'上周':[shift(week,-7),shift(week,-1)],
  '本月':[month,today],'上月':[monthStart(month,-1),shift(month,-1)],'近30天':[shift(today,-29),today],
  '本季度':[quarter,today],'全部历史':[earliest,today]};
}
function previous({name,from,to}){
 if(name==='全部历史')return null;
 const days=Math.round((date(to)-date(from))/86400000)+1;
 let a=shift(from,-days),z=shift(from,-1),label='上一时段';
 if(name==='本周'||name==='上周'){
  a=shift(from,-7);z=shift(to,-7);label=name==='本周'?'上周同期':'前一周';
 }else if(['本月','上月','本季度'].includes(name)){
  const months=name==='本季度'?3:1;
  a=monthStart(from,-months);
  if(to!==shift(monthStart(from,months),-1))z=min(z,shift(a,days-1));
  label=name==='本季度'?'上季度同期':name==='上月'?'前一月':'上月同期';
 }else if(name==='今日')label='昨日';
 if(!/^\d{4}-/.test(a)||a<'0001-01-01')return null;
 return {from:a,to:z,label};
}
// Match the coverage matrix. Within a range a level/type is counted once;
// each monthly line is recomputed against that month's own pool and ratings.
function coverage(formal,pool){
 const observed=new Set(formal.filter(r=>P.confirmedLessonType(r.course)).map(r=>combo(r.course)));
 const available=new Set(pool.fp.filter(P.confirmedLessonType).map(combo));
 const hit=count([...available],k=>observed.has(k)),base=available.size;
 return {hit,base,observed,available,rate:pool.missing?null:ratio(hit,base)};
}
function snapshot({from,to}){
 const inside=d=>between(d,from,to);
 const tasks=s.tasks.filter(t=>t.status!=='cancelled'&&inside(P.taskDay(t)));
 const work=s.scores.filter(r=>inside(r.scoreDay)),regular=work.filter(r=>r.kind==='regular');
 const trial=byType(regular,T),formal=byType(regular,F);
 const pool=P.coveragePool(from,to),cv=coverage(formal,pool);
 const raw=s.scores.filter(r=>r.kind==='regular'&&inside(r.course.completion_date));
 const rows=P.classMeans(raw);
 const a=byType(rows,T),b=byType(rows,F);
 const values={assigned:tasks.length,work:work.length,rate:ratio(done(tasks),tasks.length),coverage:cv.rate,
  trial:totalClasses(trial),formal:totalClasses(formal),trialScore:mean(a),formalScore:mean(b)};
 return {tasks,work,regular,trial,formal,pool,cv,rows,raw,a,b,values};
}
function current(){
 const all=s.tasks.filter(weekly).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
 const last=all[0],batch=last?all.filter(t=>t.batch_id===last.batch_id&&t.status!=='cancelled'):[];
 const open=batch.filter(active),now=Date.parse(s.serverNow);
 const deadline=t=>Date.parse(t.expires_at||t.due);
 const soon=s.tasks.filter(t=>t.kind==='extra'&&active(t)&&deadline(t)>now&&deadline(t)<=now+48*3600000);
 const month=P.today.slice(0,7);
 const retest=TQARetest.build({...P.ctx(),reservedClassIds:P.assignmentExclusions(),month,prev:TQAPlanData.monthShift(month)});
 const fixes=retest.queue.map(x=>x.f).filter(f=>f.lesson_type!=='TRIAL'&&!['已解决','暂停'].includes(f.status));
 const ready=fixes.filter(f=>f.status==='已优化，等待复测');
 const waiting=s.scores.filter(r=>r.kind==='regular').flatMap(P.issueRows).filter(r=>r.syncState==='ready');
 return {last,batch,open,soon,month,fixes,ready,waiting,deficits:retest.deficits};
}
let remembered;
P.pages.home=(el,entry={})=>{
 if(!P.isAdmin()||P.isWorkbench?.())return;
 const ranges=periods(P.today),live=current();
 const initial=entry.range||remembered||{name:'本月'};
 const preset=name=>({name,from:ranges[name][0],to:ranges[name][1]});
 let range=Object.hasOwn(ranges,initial.name)?preset(initial.name):initial;
 function draw(){
  const {name,from,to}=range;
  entry.range=remembered={...range};
  const data=snapshot(range),prev=previous(range),last=prev?snapshot(prev):null;
  const {tasks,work,regular,trial,formal,pool,cv,rows,raw,a,b,values}=data;
  const actions=[];
  const action=fn=>'data-ha="'+(actions.push(fn)-1)+'"';
  const button=(text,fn,css='link')=>`<button type="button" class="${css}" ${action(fn)}>${e(text)}</button>`;
  const go=(page,opts={})=>()=>P.go(page,opts);
  const ops=(page,homeFilter={},dates=range)=>go(page,{from:dates.from,to:dates.to,homeFilter});
  const scores=(page,filters={},opts={})=>go(page,{homeFilter:{from,to,...filters},...opts});
  const workload=(kind='',user_id='')=>scores('scoreRows',{axis:'score'},{kind,user_id});
  const qualityRows=(course,level='',dates={from,to})=>scores('scoreRows',{...dates,course,level},{kind:'regular'});
  const issues=category=>go('issues',{qualityFilter:{kind:'regular',a:from,z:to,category:category||''}});
  const currentTasks=(list,title)=>{
   const dates=list.map(P.taskDay).sort();
   return ops('tasks',{taskIds:list.map(t=>t.id),title},{from:dates[0]||P.today,to:dates.at(-1)||P.today});
  };
  const head=(title,links='')=>`<div class="row between"><h3>${e(title)}</h3>${links}</div>`;
  const section=(id,num,title,sub,extra='')=>`<div id="${id}" class="ho-title" tabindex="-1"><h2><span>${num}</span>${title}</h2><small>${e(sub)}</small>${extra}</div>`;
  const scroll=id=>()=>{const t=el.querySelector('#'+id);t.focus({preventScroll:true});t.scrollIntoView({block:'start'})};
  const periodInfo=prev?`对比${prev.label} ${prev.from} 至 ${prev.to}`:'全部 V2.1 记录，不含旧版存档';
  const toolbar=`<section class="card ho-tools" aria-label="总览日期筛选">
   <div class="row between">
    <div role="group" class="pills" aria-label="快捷时间范围">${Object.keys(ranges).map(k=>`<button type="button" data-period="${k}" class="${name===k?'active':''}" aria-pressed="${name===k}">${k}</button>`).join('')}</div>
    <div class="ho-dates"><b class="${name==='自定义'?'ho-active':''}">自定义</b><input type="date" aria-label="开始日期" id="homeFrom" value="${from}" max="${P.today}"><span>至</span><input aria-label="结束日期" type="date" id="homeTo" max="${P.today}" value="${to}"><button type="button" id="homeApply" class="primary">应用</button></div>
   </div>
   <div class="row between ho-context"><div role="status"><b>${name} · ${from}${from===to?'':' 至 '+to}</b><small>${periodInfo}</small></div><div class="row ho-quick">${button('执行与覆盖',scroll('hoExecution'))}${button('课堂质量',scroll('hoQuality'))}${button('当前批次与待办'+(live.open.length?' · '+live.open.length+' 节待完成':'')+' ↓',scroll('hoLive'))}</div></div>
  </section>`;
  function delta(key,unit){
   if(!last)return '';
   let v=values[key],old=last.values[key];
   if(v==null||old==null||key==='assigned'&&!last.tasks.length||['work','trial','formal'].includes(key)&&!last.work.length)return '<small class="ho-diff">暂无可比数据</small>';
   const rounding=['%','分'].includes(unit)?10:1;
   const shown=n=>unit==='分'?Number(score(n)):Math.round(n*rounding)/rounding;
   const d=Math.round((shown(v)-shown(old))*rounding)/rounding;
   const readable=unit==='%'?' 个百分点':' '+unit;
   const label=d===0?'持平':(d>0?'+':'−')+Math.abs(d)+readable;
   return `<small class="ho-diff" title="${periodInfo}">较${prev.label} <b class="${d===0?'':key==='rate'||unit==='分'||key==='coverage'?d<0?'ho-down':'ho-up':''}">${label}</b></small>`;
  }
  const kpi=(key,label,unit,hint,fn,color=0)=>{
   const val=values[key];
   const num=unit==='%'?percent(val):unit==='分'?score(val):val;
   return `<button type="button" data-kpi="${key}" class="metric homeK" ${action(fn)}>
     <span class="row between">${label}<i aria-hidden="true" class="ki k${color}">↗</i></span>
     <strong>${num}${val!=null&&unit!=='%'?` <em>${unit}</em>`:''}</strong><small>${e(hint)}</small>${delta(key,unit)}</button>`;
  };
  const coverageHint=pool.missing?`缺 ${pool.missing} 个月的完课池`:cv.base?`池内已看 ${cv.hit} / ${cv.base} 个组合`:'池内暂无正式课组合';
  const cards=`<div class="grid4 homeStats">
   ${kpi('assigned','下发任务量','节课',`按下发日 · ${unique(tasks.map(t=>t.batch_id)).length} 个有效批次`,ops('batches'),2)}
   ${kpi('work','完成打分量','份',`按打分日 · 常规 ${regular.length} 份`,workload(),3)}
   ${kpi('rate','任务完成率','%',`已完成 ${done(tasks)} / ${tasks.length} 节下发任务`,ops('execution'),2)}
   ${kpi('coverage','正式课课型覆盖率','%',coverageHint,ops('formal'),1)}
   ${kpi('trial','体验课看课量','节课','按打分日 · 常规课堂去重',ops('details',{type:T}))}
   ${kpi('formal','正式课看课量','节课',`按打分日 · ${idCount(formal)} 个 Lesson ID`,ops('details',{type:F}),1)}
   ${kpi('trialScore','体验课平均分','分',`按完课日 · ${a.length} 节常规课堂`,qualityRows(T))}
   ${kpi('formalScore','正式课平均分','分',`按完课日 · ${b.length} 节常规课堂`,qualityRows(F),1)}
  </div>`;
  const stats=`<div class="ho-summary row between"><div class="row"><b>工作量</b>${Object.entries(P.kinds).map(([k,v])=>button(v+' '+count(work,r=>r.kind===k)+' 份',workload(k))).join('')}</div>
   <div class="row">${button('已看常规课堂 '+totalClasses(regular)+' 节课',ops('overview'))}${button('旧版存档 '+s.archive.length+' 份 ↗',go('archive'),'ghost tiny')}</div></div>`;

  function execution(){
   const taskBy=group(tasks,t=>t.assigned_to),byUser=group(work,r=>r.user_id);
   const people=unique([...taskBy.keys(),...byUser.keys()]).map(user=>({user,ts:taskBy.get(user)||[],ws:byUser.get(user)||[]}))
    .sort((x,y)=>y.ts.length-x.ts.length||y.ws.length-x.ws.length);
   return `<section class="card">${head('打分人执行情况',button('按人查看 →',ops('people')))}
    <p class="ho-note">下发和完成率按本期下发任务的最新状态统计。打分量含跨批次和独立打分。</p>
    ${table(['打分人','下发','完成','待完成','失效','完成率','打分量'],people.map(({user,ts,ws})=>{
     const n=done(ts),expired=count(ts,t=>t.status==='expired');
     return [ts.length?button(P.who(user),ops('tasks',{user})):e(P.who(user)),ts.length,n,count(ts,active),
      expired?button(expired,ops('tasks',{user,status:'expired'}),'link ho-down'):0,
      percent(ratio(n,ts.length)),ws.length?button(ws.length+' 份',workload('',user)):'0 份'];
    }),'所选时段暂无任务和打分记录')}
    <div class="softfoot"><span>任务单位为节课，待完成含打分中</span>${button('批次记录 →',ops('batches'))}</div>
   </section>`;
  }
  function distribution(){
   const scale=Math.max(1,...P.levels.map(l=>totalClasses(level(regular,l))));
   return `<section class="card">${head('常规看课量与 Lesson ID',button('看课明细 →',ops('details')))}
    <p class="ho-note">按打分完成日统计。看课量按 Class ID 去重，正式课 Lesson ID 按级别和 ID 去重。</p>
    <div class="ho-level ho-label"><span>级别</span><span>看课量（节课）</span><span class="ho-green">体验课</span><span class="ho-blue">正式课</span><span>Lesson ID</span></div>
    ${P.levels.map(l=>{
     const u=totalClasses(level(trial,l)),v=totalClasses(level(formal,l)),ids=idCount(level(formal,l));
     return `<div class="ho-level">
      ${button(l,ops('details',{level:l}))}
      <span class="ho-bars" title="${l} · ${u+v} 节课"><i style="width:${u/scale*100}%"></i><i style="width:${v/scale*100}%"></i></span>
      ${button(u,ops('details',{level:l,type:T}),'ho-green')}
      ${button(v,ops('details',{level:l,type:F}),'ho-blue')}
      ${button(ids+' 个',ops('lessons',{level:l}),'link')}</div>`;
    }).join('')}
    <div class="softfoot">${button('体验课覆盖 →',ops('trial'))}${button('正式课 '+idCount(formal)+' 个 Lesson ID →',ops('lessons'))}</div>
   </section>`;
  }
  function formalCoverage(){
   const monthList=[];
   const imported=group(pool.fp,c=>c.completion_date.slice(0,7)),scored=group(formal,r=>r.scoreDay.slice(0,7));
   if(pool.months>1){
    for(let m=monthStart(to);m>=monthStart(from)&&monthList.length<600;m=monthStart(m,-1)){
     const month=m.slice(0,7),dates={from:max(from,m),to:min(to,shift(monthStart(m,1),-1))};
     const seen=scored.get(month)||[],missing=!pool.imported.has(month);
     const per=coverage(seen,{fp:imported.get(month)||[],missing});
     monthList.push([button(month,ops('formal',{},dates)),totalClasses(seen)+' 节课',idCount(seen)+' 个',missing?'缺完课池':per.base?`${per.hit} / ${per.base}`:'无组合',percent(per.rate)]);
    }
   }
   const note=pool.missing?`所选 ${pool.months} 个月中，${pool.missing} 个月未导入完课池，暂不计算整体覆盖率。`:
    !cv.base?'所选月份的完课池暂无可统计的正式课课型。':`期间已覆盖 ${cv.hit} / ${cv.base} 个池内组合，尚有 ${cv.base-cv.hit} 个未观察。`;
   const lines=P.levels.map(l=>{
    const keys=[...cv.available].filter(k=>k.startsWith(l+'|'));
    const hit=count(keys,k=>cv.observed.has(k)),watched=count([...cv.observed],k=>k.startsWith(l+'|'));
    return `<button type="button" class="ho-cover" ${action(ops('details',{type:F,level:l}))}><b>${l}</b>${bar(hit,keys.length||1,'var(--blue)')}<span>${watched} 种</span><span>${keys.length?hit+' / '+keys.length:'—'}</span></button>`;
   }).join('');
   return `<section class="card ho-formal">${head('正式课课型覆盖',button('查看矩阵 →',ops('formal')))}
    <p class="ho-note">${note} 每个级别与课型组合观察至少 1 节即计覆盖。</p>
    <div class="ho-cv-grid"><div><div class="ho-cover ho-label"><span>级别</span><span>已导入范围</span><span>全部已看</span><span>池内已看 / 可看</span></div>${lines}</div>
    <div>${monthList.length?`<h4>按月核对</h4><div class="ho-months">${table(['月份','正式课','Lesson ID','池内组合','覆盖率'],monthList)}</div><p class="ho-note">点击月份查看矩阵。各月单独计算，期间汇总按组合去重。${monthList.length<pool.months?'此表仅列最近 600 个月。':''}</p>`:
    `<div class="ho-pool"><h4>${e(from.slice(0,7))} · 已观察正式课</h4>
     <strong>${cv.observed.size} <small>个级别与课型组合</small></strong>
     <p>共 ${values.formal} 节课，涉及 ${idCount(formal)} 个 Lesson ID。</p>
     ${button(pool.missing?'导入完课池 →':'查看完课池 →',go('pool'))}</div>`}</div></div>
    <div class="softfoot"><span>已看按所选打分日统计。可看范围取所涉及月份已导入的全部完课，课型待确认的课堂单列。</span>${button('查看规划 →',go('calendar'))}</div>
   </section>`;
  }
  function quality(){
   const problems=raw.flatMap(P.issueRows);
   const groups=[...group(problems,x=>x.category||'待归类')].sort((x,y)=>y[1].length-x[1].length||totalClasses(y[1])-totalClasses(x[1])||x[0].localeCompare(y[0],'zh')).slice(0,5);
   const rank=groups.map(([label,list],i)=>`<button type="button" class="ho-problem" ${action(issues(label))}><b>${i+1}</b><span>${e(label)}${bar(list.length,groups[0][1].length,'#dba15b')}</span><span>${list.length} 条<small>${totalClasses(list)} 节课</small></span></button>`).join('');
   const levels=P.levels.map(l=>[l,level(a,l),level(b,l)]);
   function cells(set,l,course,lowest){
    if(!set.length)return ['—','—'];
    const m=mean(set);
    const dim=P.dims.map((label,i)=>({label,v:mean(set,r=>r.s[i])})).sort((x,y)=>x.v-y.v)[0];
    return [button(score(m)+' 分',qualityRows(course,l),m===lowest?'link ho-down':'link')+` <small>· ${set.length} 节课</small>`,
      button(dim.label+' '+score(dim.v),scores('dimensions',{course,level:l}),'link ho-dim')];
   }
   const lowest=k=>{const vals=levels.filter(x=>x[k].length).map(x=>mean(x[k]));return vals.length>1&&new Set(vals).size>1?Math.min(...vals):null};
   const lowT=lowest(1),lowF=lowest(2);
   return `<div class="homePair">
    <section class="card">${head('常规评分趋势',button('分数看板 →',scores('scores')))}${P.homeTrend(rows,from,to)}</section>
    <section class="card">${head('问题分类 · 前 5 位',button('全部问题 →',issues()))}
     <p class="ho-note">共 ${problems.length} 条，涉及 ${totalClasses(problems)} 节常规课堂。按问题条数排序。</p>
     ${rank||'<div class="empty">所选完课时段暂无常规问题记录</div>'}
    </section></div>
    <section class="card ho-means">${head('分级均分与最低分维度',button('分级与课型 →',scores('scoreLevels')))}
    ${table(['级别','体验课均分 · 样本量','体验课最低分维度','正式课均分 · 样本量','正式课最低分维度'],levels.map(([l,x,y])=>[l,...cells(x,l,T,lowT),...cells(y,l,F,lowF)]))}
    <div class="softfoot"><span>同一课堂取多人均分。总分满分 100 分，维度满分 10 分，并列时展示顺序靠前的一项。红色标出同类课程中均分最低的级别。</span>${button('八个维度 →',scores('dimensions'))}</div></section>`;
  }

  function liveCards(){
   const {last,batch,open,soon,month,fixes,ready,waiting,deficits}=live;
   const n=done(batch),rate=ratio(n,batch.length);
   const due=soon.map(t=>P.beijing(t.expires_at||t.due)).sort()[0];
   const todo=(text,why,value,fn,tone='')=>`<button type="button" class="todo" ${action(fn)}><span><b>${text}</b><small>${e(why)}</small></span><span>${badge(value,tone)}　›</span></button>`;
   const perUser=[...group(batch,t=>t.assigned_to)].sort((x,y)=>y[1].length-x[1].length).map(([id,list])=>
    `<button type="button" class="lineStat" ${action(currentTasks(list,P.who(id)+' · 当前固定批'))}><b>${e(P.who(id))}</b>${bar(done(list),list.length)}<span>${done(list)} / ${list.length}</span></button>`).join('');
   const retest=mode=>go('retest',{month,mode});
   return `<div data-live>${section('hoLive','04','当前批次与待办','截至 '+P.beijing(s.serverNow)+'（北京） · 不随上方日期变化',button('回到筛选 ↑',scroll('hoPeriod')))}
    <div class="homePair"><section class="card">${head('最近固定批',batch.length?button('批次详情 →',currentTasks(batch,'最近固定批')):'')}
     ${last?`<div class="row"><b>${e(last.label)}</b>${badge(!batch.length?'已撤销':open.length?'执行中':'已结束',open.length?'good':'')}</div>
     <p class="ho-note">下发于 ${e(P.beijing(last.published_at))} · 本批有效任务 ${batch.length} 节课</p>`:''}
     ${batch.length?`<div class="ringGroup"><div class="pie" style="background:conic-gradient(var(--teal) ${rate}%, #e5eef2 0)"><div><strong>${percent(rate)}</strong><small>已完成 ${n} 节课</small></div></div><div>${perUser}</div></div>
     <div class="softfoot"><span>待打分 ${count(open,x=>x.status==='pending')}　·　打分中 ${count(open,x=>x.status==='started')}　·　已失效 ${count(batch,x=>x.status==='expired')}</span><span>单位为节课</span></div>`:'<div class="empty">暂无有效的固定批任务</div>'}
    </section>
    <section class="card">${head('需要跟进',button('待分配清单 →',go('basket')))}
     ${todo('固定批未完成','下次固定批发布时失效',open.length+' 节课',currentTasks(open,'固定批未完成'),open.length?'warn':'')}
     ${todo('48 小时内到期的追加任务',due?'最近截止 '+due:'按实际截止时间提醒',soon.length+' 节课',currentTasks(soon,'48 小时内到期'),soon.length?'bad':'')}
     ${todo('预计待补看组合',month+' · 预计还需 '+sum(deficits.map(x=>x.missing))+' 节正式课',deficits.length+' 项',retest('missing'),'warn')}
     ${todo('已优化，等待复测','未结问题共 '+fixes.length+' 项，按上线日期或版本复查',ready.length+' 项',retest('ready'),'good')}
     ${todo('待整理同步的问题','全部常规看课 · 涉及 '+totalClasses(waiting)+' 节课',waiting.length+' 条',go('sync',{qualityFilter:{kind:'regular',sync:'ready'}}),'blue')}
    </section></div></div>`;
  }
  el.innerHTML=`<div id="hoPeriod" tabindex="-1">${toolbar}</div>
   ${section('hoSummary','01','期间概览','按北京时间统计，含起止当天')}
   ${cards}${stats}
   ${section('hoExecution','02','执行与覆盖','常规覆盖不含试打分和上线跟踪打分')}
   <div class="homePair">${execution()}${distribution()}</div>${formalCoverage()}
   ${section('hoQuality','03','课堂质量','按完课日统计 · 仅常规看课')}
   ${quality()}${liveCards()}`;
  const choose=el.querySelector('.ho-tools');
  const apply=()=>{
   const start=el.querySelector('#homeFrom'),end=el.querySelector('#homeTo');
   const a=start.value,z=end.value;
   if(![a,z].every(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d>='0001-01-01')||a>z||z>P.today){
    P.toast('请核对起止日期，开始日不能晚于结束日，最晚可选 '+P.today);
    (!a||a>z&&z?start:end).focus();
    return;
   }
   range={name:'自定义',from:a,to:z};draw();el.querySelector('#homeApply').focus({preventScroll:true});
  };
  choose.onkeydown=ev=>{if(ev.key==='Enter'&&ev.target.matches('input')){ev.preventDefault();apply()}};
  el.onclick=ev=>{
   if(!P.isAdmin())return;
   const target=ev.target.closest('button');
   if(!target)return;
   const d=target.dataset;
   if(d.period&&Object.hasOwn(ranges,d.period)){
    range=preset(d.period);draw();el.querySelector('.ho-tools .active').focus({preventScroll:true});return;
   }
   if(target.id==='homeApply')return apply();
   if(d.trendFrom)return qualityRows(d.trendType,'',{from:d.trendFrom,to:d.trendTo})();
   if(d.ha!=null)actions[Number(d.ha)]?.();
  };
 }
 el.refreshScores=()=>P.pages.home(el,entry);
 draw();
};
})();
