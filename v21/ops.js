/* Coverage follows score completion dates. Execution follows the task's real batch date. */
(function(){
'use strict';
const sections=['overview','trial','formal','lessons','details','execution','batches','people','tasks'];
const kinds={done:'已完成',pending:'待打分',started:'打分中',expired:'已失效',cancelled:'已撤销'};
const colors={done:'good',pending:'blue',started:'warn',expired:'bad',cancelled:''};
const dict={formal:'正式课',trial:'体验课'},F=dict.formal,T=dict.trial;
const e=x=>P.e(x??''),unique=xs=>[...new Set(xs)],n=(a,f)=>a.filter(f).length,group=(a,k)=>{let g=new Map;for(let x of a){let t=k(x);if(!g.has(t))g.set(t,[]);g.get(t).push(x)}return g};
const dedup=rows=>Array.from(new Map(rows.map(r=>[r.course.class_id,r])).values());
function beijing(stamp){
 if(!stamp)return '—';
 const x=String(stamp);
 if(/^\d{4}-\d{2}-\d{2}(T\d\d:\d\d(:\d\d)?)?$/.test(x))return x.replace('T',' ');
 const ms=Date.parse(x);
 return Number.isFinite(ms)?new Date(ms+8*3600000).toISOString().slice(0,19).replace('T',' '):'—';
}
const confirmed=c=>!!c.lesson_type&&c.lesson_type!=='课型待确认'&&!/^(topic|onboarding)$/i.test(c.lesson_type.trim());
const published=t=>beijing(t.published_at),day=t=>published(t).slice(0,10),asc=(a,b)=>a.localeCompare(b,'zh-CN',{numeric:true});
const byDate=(a,b)=>asc(b.scoreDay,a.scoreDay),lesson=c=>c.level+'|'+c.lesson,combo=c=>c.level+'|'+c.lesson_type;
const pct=(a,b)=>b?P.pct(a,b):'—',classIds=rows=>unique(rows.map(x=>x.course.class_id)).length;
const byKind=(rs,ty)=>rs.filter(r=>r.course.type===ty);
// Keep units close to the number and smaller than the value, including for narrow screens.
const cards=list=>P.kpis(list).replace(/<strong>([\d, /]+?) (节课|次|个)<\/strong>/g,'<strong>$1 <span class="cv-unit">$2</span></strong>');
P.taskDay=day;
P.confirmedLessonType=confirmed;
// Coverage measures observation against the full imported pool of each selected month.
P.coveragePool=(from,to)=>{
 const first=from.slice(0,7),last=to.slice(0,7);
 const index=m=>Number(m.slice(0,4))*12+Number(m.slice(5,7));
 const months=index(last)-index(first)+1;
 const pool=P.s.pool.filter(c=>{
   const m=c.completion_date?.slice(0,7);
   return m>=first&&m<=last&&!/^(topic|onboarding)$/i.test(String(c.lesson_type||'').trim());
 });
 const poolDates=unique(pool.map(c=>c.completion_date)).sort();
 const imported=new Set(poolDates.map(d=>d.slice(0,7)));
 return {fp:pool.filter(c=>c.type===F),poolDates,months,imported,missing:months-imported.size};
};
const scopeMemory={};let lastKey=0;
function render(el,key,opts={},resume=null){
 if(!P.isAdmin()){el.textContent='仅管理员可查看。';return}

 const lane=sections.indexOf(key)>=5?'activity':key==='lessons'?'lesson':'coverage',issued=lane==='activity',byGrade=!issued;
 const dates=(issued?P.s.tasks.map(day):P.s.scores.filter(r=>r.kind==='regular').map(r=>r.scoreDay)).filter(Boolean).sort();
 const now=dates.at(-1)>P.today?dates.at(-1):P.today,month=now.slice(0,7),d=new Date(now+'T00:00:00Z'),iso=t=>t.toISOString().slice(0,10);
 const start=m=>iso(new Date(Date.UTC(d.getUTCFullYear(),m,1))),fmonth=start(d.getUTCMonth()-1),qstart=start(d.getUTCMonth()-d.getUTCMonth()%3);
 const earliest=dates[0]||now;
 const ranges={本月:[month+'-01',now],上月:[fmonth,iso(new Date(Date.parse(month+'-01')-86400000))],近两个月:[fmonth,now],本季度:[qstart,now],全部历史:[earliest,now]};
 const preset=lane==='lesson'?'近两个月':'本月';
 let r=scopeMemory[lane]||(scopeMemory[lane]={preset,from:ranges[preset][0],to:now});
 if(r.preset&&ranges[r.preset])[r.from,r.to]=ranges[r.preset];
 let filters=resume?.filters||scopeMemory[key+'Filters']||(scopeMemory[key+'Filters']={});
 // Explicit drilldowns replace filters left by other visits, including search text.
 if(opts.homeFilter){
  const {type,level,user,batch,status,purpose}=opts.homeFilter;
  filters={type,level,user,batch,status,purpose};
  if(key==='tasks'&&Array.isArray(opts.homeFilter.taskIds)){
   filters.limit=new Set(opts.homeFilter.taskIds);
   filters.limitLabel=opts.homeFilter.title;
  }
 }
 const scoped=opts.batch||opts.user||opts.status;
 if(key==='tasks'&&scoped){
  filters=scopeMemory[key+'Filters']={batch:opts.batch||'',user:opts.user||'',status:opts.status||''};
  if(opts.batch&&!opts.from){const b=P.s.tasks.find(x=>x.batch_id===opts.batch);if(b&&(day(b)<r.from||day(b)>r.to))Object.assign(r,{preset:'全部历史',from:earliest,to:now})}
 }
 if(opts.from&&opts.to&&(r.from!==opts.from||r.to!==opts.to))Object.assign(r,{preset:'',from:opts.from,to:opts.to});
 if(key==='tasks'&&filters.batch&&!P.s.tasks.some(t=>t.batch_id===filters.batch&&day(t)>=r.from&&day(t)<=r.to))filters.batch='';
 let page=resume?.page||0, actions={};
 const evt=(f,ev='click')=>{let id=String(++lastKey);actions[id]=[ev,f];return 'data-cve="'+id+'"'};
 const bind=root=>root.querySelectorAll('[data-cve]').forEach(b=>{const a=actions[b.dataset.cve];if(a)b['on'+a[0]]=ev=>a[1](b,ev)});
 const btn=(txt,act,cls='link')=>'<button type="button" class="'+cls+'" '+evt(act)+'>'+e(txt)+'</button>';
 const nav=(k,l,op={},cls='link')=>btn(l,()=>P.go(k,op),cls);
 const field=(title,control)=>'<label class="field"><span>'+e(title)+'</span>'+control+'</label>';
 const sel=(name,title,values,empty='全部')=>field(title,'<select '+evt(b=>{filters[name]=b.value;page=0;draw()},'change')+'>'+P.opts([['',empty],...values],filters[name]||'')+'</select>');
 const search=()=>field('查找课堂','<input type="search" placeholder="课堂编号、Lesson ID、课型" value="'+e(filters.q)+'" '+evt(b=>{filters.q=b.value.trim();page=0;draw()},'change')+'>');
 const reset=()=>btn('清除筛选',()=>{for(let k in filters)delete filters[k];page=0;draw()},'ghost tiny');
 const note=s=>'<div class="muted small cv-sub">'+s+'</div>',tag=s=>'<small class="muted">'+e(s)+'</small>';
 const card=(title,body,extra='')=>'<div class="card"><div class="row between cv-head"><h3>'+e(title)+'</h3>'+extra+'</div>'+body+'</div>';
 const details=(rows,title='已观察课堂')=>{
  const all=[...rows].sort(byDate),regular=all.filter(x=>x.kind==='regular');
  const inside=links(regular)+note('共 '+all.length+' 份打分，涉及 '+classIds(all)+' 节课。点击课堂编号查看记录。')+
    P.table(['Class ID','级别 / 课型','Lesson ID','打分日期','打分人'],all.map(x=>[
      btn(x.course.class_id,()=>P.detail(x.id)),
      e(x.course.level)+'<br>'+(P.lessonTypes.canConfirm(x)
        ?btn('确认课型',()=>P.lessonTypes.open(x,()=>details(rows,title)),'primary tiny')
        :tag(x.course.lesson_type)),e(x.course.lesson),e(x.scoreDay),e(P.who(x.user_id))
    ]),'暂无已完成的常规打分');
  open(title,inside);
 };
 const links=rows=>rows.length?'<div class="row">'+nav('scoreRows','查看分数',{ids:rows.map(r=>r.id)},'btn tiny')+nav('issues','查看问题',{ids:rows.map(r=>r.id)},'btn tiny')+'</div>':'';
 const open=(title,body)=>bind(P.drawer(title,'<div class="cv">'+body+'</div>',r.from+' 至 '+r.to));
 const goTask=(text,op={},cls='link')=>btn(text,()=>{scopeMemory.tasksFilters={};P.go('tasks',{...op,from:r.from,to:r.to})},cls);
 const dateControls=()=>'<div class="card cv-filters"><div class="row between"><div class="row"><strong>'+ (byGrade?'按打分完成日':'按实际下发日')+'</strong><div class="pills">'+Object.keys(ranges).map(k=>btn(k,()=>{[r.from,r.to]=ranges[k];r.preset=k;page=0;if(issued)filters.batch='';draw()},k===r.preset?'active':'')).join('')+'</div></div>'+
   '<div class="row"><input aria-label="起始日期" type="date" class="cv-from" max="'+now+'" value="'+e(r.from)+'"><span class="muted">至</span><input aria-label="结束日期" type="date" class="cv-to" max="'+now+'" value="'+e(r.to)+'">'+btn('应用',()=>{let a=el.querySelector('.cv-from').value,b=el.querySelector('.cv-to').value;if(!a||!b||a>b||b>now)return P.toast('请核对起止日期，最晚可选 '+now);Object.assign(r,{preset:'',from:a,to:b});if(issued)filters.batch='';page=0;draw()},'btn tiny')+'</div></div>'+note(byGrade?'常规看课按 Class ID 去重。试打分和上线跟踪打分单列工作量，不计入常规覆盖。':'按北京时间筛选，保留原批次名。任务完成情况回填到原批次。下发量不含撤销任务，打分工作量按实际打分日单列。')+'</div>';
 const pageRows=(a,headers,row,empty='当前筛选范围没有记录')=>{
  const count=15,pages=Math.max(1,Math.ceil(a.length/count));page=Math.min(page,pages-1);
  return P.table(headers,a.slice(page*count,(page+1)*count).map(row),empty)+'<div class="row between cv-page">'+tag(a.length+' 条 · 第 '+(page+1)+' / '+pages+' 页')+'<div class="row">'+(page>0?btn('上一页',()=>{page--;draw()},'btn tiny'):'')+(page+1<pages?btn('下一页',()=>{page++;draw()},'btn tiny'):'')+'</div></div>';
 };
 const selectUser=()=>sel('user','打分人',unique([...P.s.members.map(m=>m.user_id),...P.s.scores.map(x=>x.user_id),...P.s.tasks.map(t=>t.assigned_to)].filter(Boolean)).map(id=>[id,P.who(id)]));
 const matches=(c,user)=> (!filters.level||filters.level===c.level)&&(!filters.type||filters.type===c.type)&&(!filters.user||filters.user===user)&&(!filters.q||[c.class_id,c.lesson,c.lesson_type].join(' ').toLowerCase().includes(filters.q.toLowerCase()));
 const commonFilters=()=>sel('type','课程', [T,F])+sel('level','级别',P.levels)+selectUser();
 const bar=(a,b,c)=>P.bar(a,Math.max(1,b),c);
 function draw(){
  actions={};
  const inRange=dt=>dt&&dt>=r.from&&dt<=r.to,rows=P.s.scores.filter(x=>inRange(x.scoreDay)),regular=rows.filter(x=>x.kind==='regular').sort(byDate);
  el.innerHTML='<div class="cv">'+dateControls()+(issued?execution(P.s.tasks.filter(t=>inRange(day(t))).sort((a,b)=>asc(b.published_at,a.published_at)),rows):coverage(regular))+'</div>';bind(el);
 }
 function coverage(rows){
  const levels=P.levels,obs=dedup(rows),formal=byKind(rows,F),trials=byKind(rows,T),a=dedup(formal),b=dedup(trials);
  const {fp,poolDates,missing}=P.coveragePool(r.from,r.to);
  const confirmedRows=formal.filter(x=>confirmed(x.course)),unverified=formal.filter(x=>!confirmed(x.course));
  const pendingTypes=unverified.length?'<div class="cv-pending row between"><div><strong>正式课 · 课型待确认　'+unverified.length+' 份评分 / '+classIds(unverified)+' 节课</strong><div class="small">已计入看课量，暂不计入课型覆盖。仅统计所选时段的常规打分。</div></div>'+btn('查看待确认明细',()=>details(unverified,'正式课 · 课型待确认'),'btn tiny')+'</div>':'';
  const fpmap=group(fp.filter(confirmed),combo),watch=group(confirmedRows,x=>combo(x.course)),all=[...unique([...fpmap.keys(),...watch.keys()])].sort();
  const lookup=new Map(all.map(k=>{let [level,lesson_type]=k.split('|'),available=fpmap.get(k)||[],list=watch.get(k)||[],num=classIds(list),target=Math.min(P.s.target||3,available.length);return [k,{level,lesson_type,available,list,num,target,gap:Math.max(0,target-num)}]}));
  const groups=[...lookup.values()],known=groups.filter(g=>g.target),seen=known.filter(g=>g.num),gap=known.filter(g=>g.gap),met=known.length-gap.length;
  const rate=!missing&&known.length?pct(seen.length,known.length):'—';
  const basis=missing?'部分月份缺少完课池，仅显示已观察范围及已导入课型，未计算整体覆盖率。':'覆盖范围只按所选月份已导入、有完课的级别与课型组合计算。';
  const caption=note(basis+(poolDates.length?' 池内完课 '+e(poolDates[0])+' 至 '+e(poolDates.at(-1))+'，共 '+poolDates.length+' 天。':''));
  const inList=g=>P.s.basket.filter(x=>x.level===g.level&&x.lesson_type===g.lesson_type&&(x.lesson||'')===(g.lesson||''));
  const add=g=>{
   const listed=inList(g);
   if(listed.length){const days=unique(listed.map(x=>x.day)).sort();return nav('basket','已加入 '+(days.length>1?days.length+' 批':days[0].slice(5))+' · '+listed.reduce((n,x)=>n+Number(x.qty),0)+' 节课',{day:days[0]})}
   return btn('补看',()=>P.queue({level:g.level,lesson_type:g.lesson_type,lesson:g.lesson||'',qty:g.gap||1,source:'补看'},draw),'btn tiny');
  };
  const explain=g=>{
   open(g.level+' · '+g.lesson_type,'<div class="row between"><strong>已观察 '+g.num+' 节课</strong>'+(g.gap?add(g):P.badge(g.target?'已达目标':'池外已看','good'))+'</div>'+
     note(g.target?'池中 '+g.available.length+' 节课，目标 '+g.target+' 节课。已完成 '+g.list.length+' 份常规打分。':'所选月份尚未导入对应完课池。')+
     links(g.list)+P.table(['Class ID','Lesson ID','版本','打分日期','打分人'],g.list.map(r=>[btn(r.course.class_id,()=>P.detail(r.id)),e(r.course.lesson),e(r.course.course_version),e(r.scoreDay),e(P.who(r.user_id))]),'暂无常规打分'));
  };
  const scopedRows=(lev,ty)=>rows.filter(r=>r.course.level===lev&&(!ty||r.course.type===ty));
  const barlist=(rs,selector,tone,limited=0)=>{
    const m=[...group(rs,selector)].sort((x,y)=>classIds(y[1])-classIds(x[1])),max=Math.max(...m.map(z=>classIds(z[1])),1);
    return m.length?m.slice(0,limited||m.length).map(([k,list])=>'<button class="cv-bar" '+evt(()=>details(list,k))+'><span>'+e(k)+'</span>'+bar(classIds(list),max,tone)+'<b>'+classIds(list)+' 节课</b></button>').join(''):'<div class="empty">当前时段暂无课堂</div>';
  };
  if(key==='overview'){
   const max=Math.max(1,...levels.map(l=>classIds(scopedRows(l))));
   const mix=levels.map(l=>{
    const list=scopedRows(l),u=classIds(scopedRows(l,T)),v=classIds(scopedRows(l,F));
    return '<button class="cv-lev" '+evt(()=>details(list,l+' · 看课明细'))+'><b>'+l+'</b><span class="cv-track"><i style="width:'+u/max*100+'%"></i><i style="width:'+v/max*100+'%"></i></span><span class="cv-t">'+u+'</span><span class="cv-f">'+v+'</span><b>'+(u+v)+'</b></button>';
   }).join('');
   return cards([['已完成常规打分',rows.length+' 次','同一节课多人打分，分别计次'],['已观察课堂',obs.length+' 节课','体验课 '+b.length+' 节课 · 正式课 '+a.length+' 节课'],['正式课 Lesson ID',unique(a.filter(x=>x.course.lesson).map(x=>lesson(x.course))).length+' 个','按级别和课程内容去重'],['正式课课型覆盖率',rate,missing?'缺少完整月份的完课池':seen.length+' / '+known.length+' 个池内组合']])+
   pendingTypes+'<div class="grid2">'+card('已观察课堂 · 级别分布','<div class="cv-levels"><div class="cv-lev muted small"><span>级别</span><span>单位 · 节课</span><span class="cv-t">体验课</span><span class="cv-f">正式课</span><span>合计</span></div>'+mix+'</div>'+note('点击任一级别查看课堂及打分人。'),nav('details','看课明细 →'))+
   card('正式课 · 级别与课型',P.table(['级别','已看课型','池内已看 / 可看（种）','达到目标'],levels.map(l=>{
    const s=known.filter(x=>x.level===l),f=groups.filter(x=>x.level===l&&x.num);
    return [l,btn(f.length+' 种',()=>details(confirmedRows.filter(x=>x.course.level===l),l+' · 正式课已确认课型')),s.length?n(s,g=>g.num)+' / '+s.length:'—',s.length?n(s,g=>!g.gap)+' 种':'—'];
   }))+caption,nav('formal','查看矩阵 →'))+'</div>'+
   card('看课节奏 · 按打分月份','<div class="cv-months">'+P.table(['月份','常规打分（次）','已看课堂（节课）','体验课（节课）','正式课（节课）','正式课 Lesson ID（个）',''],[...group(rows,x=>x.scoreDay.slice(0,7))].map(([m,list])=>[e(m),list.length,classIds(list),classIds(byKind(list,T)),classIds(byKind(list,F)),unique(byKind(list,F).filter(x=>x.course.lesson).map(x=>lesson(x.course))).length,btn('展开明细',()=>details(list,m))]),'该时段尚未完成常规打分')+'</div>'+note('各月分别去重。跨月重复观察的同一课堂，在总计中只算一次。'),links(rows));
  }

  if(key==='trial'){
   const vol=levels.map(l=>classIds(scopedRows(l,T))),violations=levels.filter((l,i)=>i&&vol[i]>vol[i-1]);
   return cards([['已观察体验课',b.length+' 节课',pct(b.length,obs.length)+' · 占全部常规课堂'],['已看级别',vol.filter(Boolean).length+' / 6','覆盖 Lv1 至 Lv6'],['常规打分',trials.length+' 次','按打分日期'],['国家或地区',unique(b.map(r=>r.course.country)).length+' 个','体验课']])+
    card('体验课级别分布',P.table(['级别','已看课堂（节课）','占比','分布','打分（次）',''],levels.map((l,i)=>{
     const ss=scopedRows(l,T);
     return [l,vol[i],pct(vol[i],b.length),'<div class="cv-distribution">'+bar(vol[i],Math.max(...vol))+'</div>',ss.length,ss.length?btn('查看课堂',()=>details(ss,l+' · 体验课')):'—'];
    }))+note(!b.length?'暂无体验课记录。':violations.length?violations.join('、')+' 已看课量高于前一级。下次可优先补充低级别，实际数量以本次要求为准。':'已看课堂量随级别升高保持持平或递减。'),links(trials))+
    '<div class="grid2">'+card('按课程版本',barlist(trials,r=>'版本 '+r.course.course_version,'var(--blue)'))+card('按国家或地区 · 前八位',barlist(trials,r=>r.course.country,'var(--teal)',8))+'</div>';
  }
  if(key==='formal'){
   const types=unique(groups.map(g=>g.lesson_type)).sort();
   const cells=types.map(t=>[e(t),...levels.map(l=>{
    const g=lookup.get(l+'|'+t);
    if(!g)return '<span class="muted">—</span>';
    const state=!g.target?'external':!g.num?'zero':g.gap?'partial':'full';
    return '<button type="button" class="cv-cell '+state+'" '+evt(()=>explain(g))+' aria-label="'+e(l+' '+t+' 已看 '+g.num+' 节课')+'"><b>'+g.num+'</b><small>'+(g.target?' / '+g.target:' 池外')+'</small></button>';
   })]);
   const missingQty=gap.reduce((t,g)=>t+g.gap,0);
   return cards([['已观察正式课',a.length+' 节课',formal.length+' 份常规打分'],['已观察组合',groups.filter(g=>g.num).length+' 个','按级别 × 课型去重'],['池内达标组合',met+' / '+known.length+' 个','每组目标 '+(P.s.target||3)+' 节课，按池内课量封顶'],['距目标还差',known.length?missingQty+' 节课':'—','包含尚待打分的任务']])+
    pendingTypes+card('级别 × 课型 · 已看课堂 / 目标（节课）','<div class="row cv-key">'+P.badge('已达标','good')+P.badge('数量不足','warn')+P.badge('未观察','bad')+tag('— 未导入完课 · 点击格子查看明细')+'</div>'+
      P.table(['正式课类型',...levels],cells,'所选时间暂无已知课型')+caption+note('所选时段每个级别与课型按一组目标展示。跨月观察提供整体范围，月度排期请按单月查看。'),links(formal))+
    card('还需观察的正式课',P.table(['级别','课型','已看（节课）','目标（节课）','还差','操作'],gap.sort((x,y)=>x.num-y.num).map(g=>[e(g.level),btn(g.lesson_type,()=>explain(g)),g.num,g.target,P.badge(g.gap+' 节课','warn'),add(g)]),known.length?'已导入的正式课组合均达到观察目标。':'未导入对应时段的正式课。')+note('可先核实当前批次尚未完成的任务，再按需加入补看。'),nav('retest','查看补看与复测 →'));
  }
  if(key==='lessons'){
   const activeMap=group(formal.filter(x=>x.course.lesson),x=>lesson(x.course)),poolMap=group(fp.filter(c=>c.lesson),lesson),keys=unique([...poolMap.keys(),...activeMap.keys()]).sort(asc);
   const list=keys.map(k=>{
    const arr=activeMap.get(k)||[],supply=poolMap.get(k)||[],c=arr[0]?.course||supply[0];
    return {...c,arr,supply,count:classIds(arr)};
   });
   const viewed=list.filter(x=>x.count&&x.supply.length),unseen=list.filter(x=>!x.count&&x.supply.length);
   const select=list.filter(x=>matches(x)&&(!filters.state||({new:!x.count,seen:x.count,repeat:x.count>1})[filters.state])&&(!filters.sub||filters.sub===x.lesson_type));
   const lessonRows=select.map(x=>[x.level,x.lesson_type,x.lesson,x.supply.length,x.count,x.arr[0]?.scoreDay||'']);
   return cards([['已看 Lesson ID',activeMap.size+' 个','正式课 · 按级别与 ID 去重'],['重复观察的 Lesson ID',n(list,x=>x.count>1)+' 个','有两节及以上不同课堂的 ID'],['池内未观察的 Lesson ID',unseen.length+' 个','已导入的课件范围'],['已导入范围覆盖率',missing?'—':pct(viewed.length,poolMap.size),viewed.length+' / '+poolMap.size+' 个池内 ID']])+
    pendingTypes+card('正式课 Lesson ID · 观察范围',note('默认观察上月初至今天的两个月，优先扩展不同课程内容。有问题的课可重复观察，无需每月看完全部 ID。')+caption+
     '<div class="row cv-control">'+sel('level','级别',levels)+sel('state','观察情况',[['new','未观察'],['seen','已观察'],['repeat','重复观察']])+sel('sub','课型',unique(list.map(x=>x.lesson_type)).sort())+search()+reset()+'</div>'+
     pageRows(select,['级别','课型','Lesson ID','池内课堂（节课）','已看课堂','最后打分日','操作'],x=>[e(x.level),e(x.lesson_type),'<b>'+e(x.lesson)+'</b>',x.supply.length||'—',x.count?P.badge(x.count+' 节课','good'):P.badge('未观察','warn'),e(x.arr[0]?.scoreDay||'—'),x.count?btn('查看课堂',()=>details(x.arr,x.level+' · Lesson '+x.lesson)):add(x)]),
     btn('导出当前筛选',()=>P.csv('正式课Lesson覆盖.csv',[['级别','课型','Lesson ID','池内课堂（节课）','已观察课堂（节课）','最近打分日'],...lessonRows]),'btn tiny'));
  }
  const selected=rows.filter(x=>matches(x.course,x.user_id)&&(!filters.sub||filters.sub===x.course.lesson_type));
  const headers=['打分日期','Class ID','级别','课型','Lesson ID','版本','国家或地区','完课日','打分人'];
  const out=x=>[x.scoreDay,x.course.class_id,x.course.level,x.course.lesson_type,x.course.lesson,x.course.course_version,x.course.country,x.course.completion_date,P.who(x.user_id)];
  return card('常规打分记录 · '+selected.length+' 份 / '+classIds(selected)+' 节课',
   '<div class="row cv-control">'+commonFilters()+sel('sub','课型',unique(rows.map(x=>x.course.lesson_type)).sort())+search()+reset()+'</div>'+
   pageRows(selected,[...headers,'操作'],x=>[...out(x).map(e),btn('查看',()=>P.detail(x.id))])+
   note('每行是一份常规打分。同一课堂有多位打分人时，覆盖总量仅计一次。')+links(selected),
   btn('导出当前筛选',()=>P.csv('常规看课明细.csv',[headers,...selected.map(out)]),'btn tiny'));
 }
 function execution(tasks,work){
  const all=P.s.scores,scoreMap=new Map(all.map(x=>[x.id,x]));
  const score=t=>{let z=scoreMap.get(t.score_id);return z&&z.course.class_id===t.class_id?z:null};
  const effective=t=>score(t)?.kind||t.purpose||'regular';
  const groups=[...group(tasks,t=>t.batch_id)];
  function stats(ts){
   const v=Object.fromEntries(Object.keys(kinds).map(k=>[k,n(ts,t=>t.status===k)]));
   v.total=ts.length-v.cancelled;v.remaining=v.started+v.pending;v.ratio=pct(v.done,v.total);return v;
  }
  const assigned=new Set(tasks.map(t=>t.id)),carry=n(work,x=>x.taskId&&!assigned.has(x.taskId)),standalone=n(work,x=>!x.taskId);
  const workloadNote=carry||standalone?'含 '+carry+' 次其他批次打分、'+standalone+' 次独立打分。':'';
  const main=stats(tasks),pctbar=v=>'<div class="cv-percent"><b>'+v.ratio+'</b>'+bar(v.done,v.total)+'</div>';
  const metrics=v=>cards([['已下发',v.total+' 节课','已撤销 '+v.cancelled+' 节课另列'],['已完成',v.done+' 节课','完成率 '+v.ratio],['尚未完成',v.remaining+' 节课','待打分 '+v.pending+' 节课 · 打分中 '+v.started+' 节课'],['已失效',v.expired+' 节课','占下发量 '+pct(v.expired,v.total)]]);
  const byUser=(ts,ws,detail=true)=>{
   const users=unique([...ts.map(x=>x.assigned_to),...ws.map(x=>x.user_id)]);
   return '<div class="cv-caption">任务量按课节数统计'+(detail?'，工作量按打分次数统计。':'。')+'</div>'+P.table(['打分人','下发','已完成','待打分','进行中','失效','完成率',...(detail?['常规打分','试打分','上线跟踪打分','工作量合计']:[])],
    users.map(id=>{
     const st=ts.filter(t=>t.assigned_to===id),v=stats(st),rs=ws.filter(x=>x.user_id===id);
     return [st.length&&detail?goTask(P.who(id),{user:id}):e(P.who(id)),v.total,v.done,v.pending,v.started,v.expired,pctbar(v),...(detail?[...['regular','practice','test'].map(k=>{
      const subset=rs.filter(x=>x.kind===k);return subset.length?btn(subset.length,()=>details(subset,P.who(id)+' · '+P.kinds[k])):'0';
     }),'<b>'+rs.length+'</b>']:[])];
    }),'所选时段尚无任务和工作量');
  };
  const showBatch=ts=>{
   const first=ts[0],v=stats(ts),items=ts.filter(t=>t.status!=='cancelled');
   const scoreRows=items.map(score).filter(x=>x?.kind==='regular');
   open(first.label,'<div class="row between">'+tag('实际下发 '+published(first)+' · 北京时间')+goTask('查看该批任务',{batch:first.batch_id},'btn tiny primary')+'</div>'+metrics(v)+
    '<h3>各打分人执行情况</h3>'+byUser(ts,[],false)+'<h3>课程分布（节课）</h3>'+
    P.table(['级别','课型','下发','完成','待评及进行中','失效'],[...group(items,t=>combo(t.course))].sort(([a],[b])=>asc(a,b)).map(([k,list])=>{const x=stats(list);return [...k.split('|').map(e),x.total,x.done,x.remaining,x.expired]}))+
    note('下方可按本批次的常规打分记录查看分数及问题。')+links(scoreRows));
  };
  const batchTable=bs=>'<div class="cv-caption">任务量（节课）</div>'+P.table(['原批次名','下发时间（北京）','类型','人数（人）','下发','完成','待打分','进行中','失效','撤销','完成率',''],bs.map(([id,ts])=>{
   const t=ts[0],v=stats(ts);
   return [btn(t.label,()=>showBatch(ts)),e(published(t)),t.kind==='weekly'?'每周固定':'临时追加',unique(ts.filter(t=>t.status!=='cancelled').map(t=>t.assigned_to)).length,v.total,v.done,v.pending,v.started,v.expired,v.cancelled,pctbar(v),goTask('明细',{batch:id})];
  }),'所选时段没有下发批次');
  const mark=['regular','practice','test'],counts=mark.map(k=>n(work,x=>x.kind===k));
  if(key==='people')return cards([['实际工作量',work.length+' 次','按打分完成日'],...mark.map((k,i)=>[P.kinds[k],counts[i]+' 次',pct(counts[i],work.length)+' · 占全部工作量'])])+
    card('打分人 · 任务执行与工作量',note('左侧为期间下发任务的当前执行状态。右侧四列为期间实际完成的打分次数，含跨批次与独立打分。两者可能不同。')+byUser(tasks,work)+note('点击打分人姓名查看任务，点击各类打分次数核对明细。'),
      btn('导出打分人报表',()=>P.csv('打分人执行与工作量.csv',[['打分人','下发（节课）','已完成（节课）','待打分（节课）','打分中（节课）','失效（节课）','已撤销（节课）','完成率','常规（次）','试打（次）','上线跟踪打分（次）','实际打分次数'],...unique([...tasks.map(x=>x.assigned_to),...work.map(x=>x.user_id)]).map(id=>{
       const v=stats(tasks.filter(x=>x.assigned_to===id)),w=work.filter(x=>x.user_id===id);return [P.who(id),v.total,v.done,v.pending,v.started,v.expired,v.cancelled,v.ratio,...mark.map(k=>n(w,x=>x.kind===k)),w.length];
      })]),'btn tiny'));

  if(key==='batches')return metrics(main)+card('已下发批次 · '+groups.length+' 批',batchTable(groups)+note('点击批次名查看按打分人、级别与课型拆分的执行情况。'),goTask('全部任务 →'));
  if(key==='execution'){
   const lanes=[['done','var(--teal)'],['pending','var(--blue)'],['started','var(--amber)'],['expired','var(--red)']];
   const stack='<div class="cv-stripe">'+lanes.map(([k,c])=>main[k]?'<i style="background:'+c+';width:'+main[k]*100/main.total+'%"></i>':'').join('')+'</div>';
   return metrics(main)+'<div class="grid2">'+card('任务状态分布',stack+lanes.map(([k,c])=>'<div class="cv-stat"><span><i style="background:'+c+'"></i>'+e(kinds[k])+'</span><strong>'+main[k]+' 节课</strong>'+goTask(pct(main[k],main.total),{status:k})+'</div>').join(''),goTask('任务明细 →'))+
    card('实际工作量 · '+work.length+' 次',mark.map((k,i)=>'<div class="cv-work"><b>'+e(P.kinds[k])+'</b>'+bar(counts[i],work.length,['var(--teal)','var(--blue)','var(--amber)'][i])+'<b>'+counts[i]+' 次</b></div>').join('')+note('按打分完成日计次，覆盖 '+unique(work.map(x=>x.user_id)).length+' 位打分人。'+workloadNote+'试打分和上线跟踪打分单列工作量，不计入常规覆盖。'),nav('people','按打分人查看 →'))+'</div>'+
    card('近期下发批次',batchTable(groups.slice(0,4)),nav('batches','全部批次 →'));
  }
  const selected=tasks.filter(t=>(!filters.limit||filters.limit.has(t.id))&&(!filters.status||filters.status===t.status)&&(!filters.batch||filters.batch===t.batch_id)&&(!filters.purpose||filters.purpose===effective(t))&&matches(t.course,t.assigned_to));
  const manageable=t=>P.isAdmin()&&P.s.tasks.includes(t)&&t.status==='pending'&&!t.score_id&&!t.draft&&(!P.visibleStatus||P.visibleStatus(t)==='pending');
  const candidates=t=>P.s.members.filter(m=>m.user_id&&(t.purpose==='practice'?m.active&&!m.deleted&&m.role!=='admin'&&m.compare_role==='regular'&&m.practice:P.isAssignee(m)&&!m.practice)&&m.user_id!==t.assigned_to&&!P.s.scores.some(r=>r.user_id===m.user_id&&r.course.class_id===t.class_id)&&!P.s.tasks.some(v=>v!==t&&v.class_id===t.class_id&&v.assigned_to===m.user_id&&v.status!=='cancelled'));
  const manage=t=>{
   if(!manageable(t))return P.toast('仅可管理未开始且有效的任务');
   const old=t.assigned_to,deadline=t.due||t.expires_at||'',people=candidates(t);
   const check=()=>manageable(t)&&t.assigned_to===old&&(t.due||t.expires_at||'')===deadline;
   const owner=P.owner()?.user_id;
   let waiting=false;

   const confirm=(action,op,assignee=null,due=null)=>open('确认任务调整','<div class="stack"><h3>'+e(t.label)+'</h3><div>Class ID '+e(t.class_id)+' · '+e(P.who(old))+'</div><div class="warn">'+e(action)+'</div>'+note('确认后立即生效，历史评分保留。')+'<div class="row">'+btn('返回',()=>{if(!waiting)manage(t)},'btn tiny')+btn('确认调整',async b=>{
    if(waiting)return;
    if(!owner||P.owner()?.user_id!==owner||!check())return P.toast('任务状态已变化，请重新核对');
    if(op==='reassign'&&!candidates(t).some(m=>m.user_id===assignee))return P.toast('打分人状态有变化，请重新选择');
    waiting=true;b.disabled=true;
    try{
      const live=await P.rpc('list_scoring_tasks_v21',{});
      const row=live?.tasks?.find(x=>x.id===t.id);
      if(!b.isConnected||!check()||P.owner()?.user_id!==owner)return;
      if(!row||row.status!=='pending'||row.assigned_to!==old||row.score_id||row.batch_id!==t.batch_id||
         String(row.expires_at||'')!==String(t.expires_at||'')){
         P.close();P.toast('任务已发生变化，请刷新并核对后再调整。');return
      }
      if(due&&Date.parse(due)<=Date.parse(live.server_now))return P.toast('请选择未来的截止时间。');
      const result=await P.rpc('manage_scoring_task_v21',{p_id:t.id,p_action:op,p_assignee:assignee,p_due:due});
      if(result?.ok!==true)throw Error('未收到任务更新结果，请刷新后核对。');
      if(!P.isAdmin()||P.owner()?.user_id!==owner)return;
      if(b.isConnected)P.close();
      try{
       await P.refreshData(['taskData']);
       if(P.isAdmin()){P.refresh();P.toast('任务调整已保存。')}
      }catch{P.toast('任务已调整，请刷新查看最新数据。')}
    }catch(error){
      if(P.isAdmin())P.toast('请刷新并核对任务状态。'+(error?.message||''))
    }finally{waiting=false;b.disabled=false}
   },'btn tiny primary')+'</div></div>');
   const inner='<div class="stack"><div class="note">'+e(t.label)+' · '+e(P.who(old))+'<br>'+e(t.course.level+' · '+t.course.lesson_type+' · Lesson ID '+t.course.lesson)+'</div>'+
   (people.length?'<label class="field">重新分配给<select id="cvReassign">'+P.opts([['','请选择打分人'],...people.map(m=>[m.user_id,(m.name||m.email)+(m.user_id===P.owner()?.user_id?'（本人）':'')])],'')+'</select></label>'+btn('重新分配',()=>{
    const id=box.querySelector('#cvReassign').value;if(!id)return P.toast('请选择打分人');
    confirm('改派给 '+P.who(id)+'，原任务将撤销，并为新打分人生成任务。','reassign',id);
   },'btn tiny'):'<p>没有其他符合条件的打分人。</p>')+
   (t.kind==='extra'?'<label class="field">追加截止（北京时间）<input id="cvDue" type="datetime-local" value="'+e(deadline?beijing(deadline).slice(0,16).replace(' ','T'):'')+'"></label>'+btn('调整截止时间',()=>{
    const due=box.querySelector('#cvDue').value,iso=TQA_TASK_UPGRADE.parseDeadline(due);
    if(!iso||Date.parse(iso)<=Date.parse(t.published_at))return P.toast('请填写有效的未来截止时间。');
    confirm('调整追加截止时间至 '+due.replace('T',' '),'deadline',null,iso);
   },'btn tiny'):'')+
   '<div class="row between">'+btn('撤销任务',()=>confirm('撤销本条任务，该课堂不再计入已下发量。','cancel'),'btn tiny')+btn('查看课堂详情',()=>showTask(t))+'</div>'+note('此处只调整尚未开始的任务。')+'</div>';
   const box=P.drawer('管理任务 · '+t.class_id,inner,'确认后会更新本批任务');bind(box);
  };
  const showTask=t=>{
   const c=t.course,r=score(t),due=t.due||t.expires_at;
   const info=[['打分人',P.who(t.assigned_to)],['任务状态',kinds[t.status]],['原批次名',t.label],['实际下发（北京）',published(t)],['下发方式',t.kind==='extra'?'临时追加':'每周固定'],['截止（北京）',due?beijing(due):t.kind==='weekly'?'下次固定批次发布时':'—'],['看课类型',P.kinds[effective(t)]],['任务目的',(t.tags||[]).join('、')],['Class ID',t.class_id],['课程',c.type],['级别',c.level],['课型',c.lesson_type],['Lesson ID',c.lesson],['课程版本号',c.course_version],['完课日期',c.completion_date],['国家或地区',c.country],['老师',c.teacher],['摄像头',c.camera],['完课状态',c.done||c.completion_status||'完课'],['打分完成日',r?.scoreDay]];
   open('任务详情 · '+t.class_id,'<div class="row between"><div class="row">'+btn('查看回放',()=>P.replay(c),'btn tiny primary')+(manageable(t)?btn('管理任务',()=>manage(t),'btn tiny'):'')+(r?btn('查看评分记录',()=>P.detail(r.id),'btn tiny'):'')+'</div>'+P.badge(kinds[t.status],colors[t.status])+'</div>'+'<dl class="cv-dl">'+info.map(([k,v])=>'<dt>'+e(k)+'</dt><dd>'+e(v||'—')+'</dd>').join('')+'</dl>');
  };
  const head=['下发时间（北京）','原批次名','打分人','任务状态','打分完成日','看课类型','级别','课型','Lesson ID','Class ID','任务目的'];
  const row=t=>[published(t),t.label,P.who(t.assigned_to),kinds[t.status],score(t)?.scoreDay||'—',P.kinds[effective(t)],t.course.level,t.course.lesson_type,t.course.lesson,t.class_id,(t.tags||[]).join('、')||'—'];
  const scopeTag=filters.limit?'<div class="row between note" style="margin-bottom:12px">'+P.badge('管理总览 · '+filters.limitLabel,'blue')+btn('解除限定',()=>{delete filters.limit;delete filters.limitLabel;page=0;draw()})+'</div>':'';
  return scopeTag+metrics(stats(selected))+card('任务明细 · '+selected.length+' 条',
   '<div class="row cv-control">'+btn('任务管理与 Excel 导入',()=>P.legacy('tasks-admin'),'btn tiny')+sel('batch','批次',groups.map(([id,ts])=>[id,ts[0].label]))+commonFilters()+sel('status','状态',Object.entries(kinds))+sel('purpose','看课类型',Object.entries(P.kinds))+search()+reset()+'</div>'+
   pageRows(selected,['任务操作','课堂','打分人','状态','级别 / 课型','原批次名','实际下发（北京）','看课类型','任务目的','打分完成日'],t=>{
    const a=row(t).map(e);
    return ['<div class="cv-actions">'+btn('详情',()=>showTask(t))+btn('回放',()=>P.replay(t.course))+(score(t)?btn('记录',()=>P.detail(t.score_id)):manageable(t)?btn('管理',()=>manage(t)):'')+'</div>',a[9]+'<br>'+tag('Lesson ID '+t.course.lesson),a[2],P.badge(kinds[t.status],colors[t.status]),a[6]+'<br>'+tag(t.course.lesson_type),btn(t.label,()=>showBatch(tasks.filter(z=>z.batch_id===t.batch_id))),a[0],a[5],a[10],a[4]];
   })+note('已完成任务显示当前打分标记，未完成任务沿用批次用途。'),
   btn('导出任务清单',()=>P.csv('任务明细.csv',[[...head,'完课日','国家或地区','版本','老师','摄像头'],...selected.map(t=>[...row(t),t.course.completion_date,t.course.country,t.course.course_version,t.course.teacher,t.course.camera])]),'btn tiny'));
 }
 el.refreshScores=()=>render(el,key,{},{filters,page});
 draw();
}
for(const key of sections)P.pages[key]=(el,opts)=>render(el,key,opts);
})();

;
(function(){
'use strict';
const pages={quality:'质量概览',moments:'课中高光',high:'高分原因',low:'低分原因',issues:'问题记录',sync:'问题同步'};
const statusNames={ready:'待整理',recorded:'已同步',skip:'已忽略或无需反馈'};
const sep=' · ', cls=r=>r.course.class_id, count=rr=>new Set(rr.map(cls)).size;
const category=r=>r.category||'待归类';
const allowed=()=>P.isAdmin?.()===true&&!P.isWorkbench?.();
const version=r=>term(r.course.course_version)||'未标注';
const dedup=a=>[...new Set(a)];
const sort=(a,b)=>term(b.course.completion_date).localeCompare(term(a.course.completion_date))||term(b.scoreDay).localeCompare(term(a.scoreDay))||String(a.id).localeCompare(String(b.id));
const term=t=>String(t??'').trim();
const isProblem=r=>!!term(r.issue),isHigh=r=>!!term(r.high)&&r.s?.[r.highDim]>=8,isLow=r=>!!term(r.low)&&Number.isFinite(r.s?.[r.lowDim]),isMoment=r=>!!term(r.highlight);
// A reason belongs to one scored dimension. Never reuse an unrelated issue's time.
const timed=(r,x,tag,i,j)=>({...r,start:term(x.start),end:term(x.end),
 time:[term(x.start),term(x.end)].filter(Boolean).join('–'),root:term(x.root),
 _ekey:JSON.stringify([r.id,tag,i,j])});
P.reasonRows=(r,kind)=>{
 const high=kind==='high',key=high?'highDim':'lowDim',valid=high?isHigh:isLow;
 const data=r.reasonItems;
 if(!data||!Object.values(data).some(g=>Array.isArray(g)&&g.some(x=>term(x?.text)))){
  return valid(r)?[timed(r,{},kind,r[key],0)]:[];
 }
 const order=P.dims.map((_,i)=>i).filter(i=>Number.isFinite(r.s?.[i])).sort((i,j)=>r.s[i]-r.s[j]||i-j);
 // Respect the dimensions attached to each submitted score, including historical records.
 const lows=Array.isArray(r.lowDims)?dedup(r.lowDims):order.slice(0,2);
 const h=Number.isInteger(r.highDim)?r.highDim:order.filter(i=>!lows.includes(i)).sort((i,j)=>r.s[j]-r.s[i]||i-j)[0];
 return (high?(r.highDims||[h]):lows).flatMap(i=>Array.isArray(data[i])?data[i].flatMap((x,j)=>{
   if(!term(x?.text))return [];
   const row={...timed(r,x,kind,i,j),[kind]:term(x.text),[key]:i};
   return valid(row)?[row]:[];
 }):[]);
};
P.momentRows=r=>{
 const xs=Array.isArray(r.highlights)?r.highlights.filter(x=>term(x?.text)):[];
 return xs.length?xs.map((x,j)=>({...timed(r,x,'moments',null,j),highlight:term(x.text)}))
  :isMoment(r)?[timed(r,{},'moments',null,0)]:[];
};
const syncState=r=>Object.hasOwn(statusNames,r.syncState)?r.syncState:'ready';
// The score owns its issues. _ikey identifies the selected issue, while id still opens the score.
P.issueRows=r=>{
 const list=Array.isArray(r.issues)&&r.issues.length?r.issues:[r];
 return list.map((it,i)=>({...r,issue:term(it.issue),category:term(it.category),time:term(it.time),impact:term(it.impact),priority:term(it.priority),syncState:syncState(i===0&&!it.syncState?r:it),syncDay:it.syncDay,
  _ikey:JSON.stringify([r.id,it.id??i]),_owner:r,_item:it})).filter(isProblem);
};
// Keep the 12-column V2.1 clipboard layout. Leave assignees and workflow columns empty.
const exportFields=()=>{const cfg=P.s.cfg?.export||P.s.export||{};return [cfg.module??'课中 In-Class',cfg.channel??'TQA打分',cfg.local??'非本地化 / 通用']};
const sheetSafe=v=>String(v??'').replace(/[\t\r\n]/g,' ').replace(/^(\s*[=+@-])/,"'$1");
function group(rows,fn){
 const m=new Map();for(const r of rows){const k=fn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
 return [...m].sort((a,b)=>b[1].length-a[1].length);
}
const fixFor=r=>P.s.fixes.find(f=>(f.sourceIssueKey?f.sourceIssueKey===r._ikey:(f.sourceId===r.id||f.level===r.course.level&&f.lesson===r.course.lesson)&&term(f.originalIssue||f.issue)===term(r.issue)));
const empty=txt=>'<div class="empty">'+txt+'</div>';
const brief=(s,len=90)=>s.length<=len?s:s.slice(0,len)+'…';
// Compare unrounded values within the filtered population. Return one stable key.
function worst(entries){
 const ranked=entries.filter(x=>x[2]>0&&Number.isFinite(x[1]));
 ranked.sort((a,b)=>b[1]-a[1]||b[2]-a[2]||String(a[0]).localeCompare(String(b[0]),'zh-CN',{numeric:true}));
 return ranked.length>1&&ranked[0][1]>0?ranked[0][0]:null;
}
function register(r,redraw){
 if(!allowed()||r.kind==='practice')return;
 const c=r.course;
 if(fixFor(r))return P.toast('这条问题已经登记');
 const d=P.drawer('登记复测问题',`<div class="stack">
  <p class="note">${P.e(c.level+' · '+c.lesson_type+' · Lesson ID '+c.lesson)}<br>来源课堂 ${P.e(c.class_id)}　${P.e(r.time||'')}</p>
  <p style="white-space:pre-wrap;overflow-wrap:anywhere">${P.e(r.issue)}</p>
  <label class="field">复测优先级<select id="quPri">${P.opts(['P0','高','一般'],r.priority==='P0'?'P0':r.priority==='P1'?'高':'一般')}</select></label>
  <label class="field">跟进状态<select id="quSt">${P.opts(['待跟进','已优化，等待复测'],'待跟进')}</select></label>
  <div id="quFixed" hidden>
  <label class="field">优化上线日期<input id="quDate" type="date" max="${P.today}"></label>
  <label class="field">上线版本号<input id="quVer" placeholder="与课程池版本号一致" maxlength="48"></label>
  <p class="muted small">至少填写一项。只填日期时从次日筛选。两项都有时须匹配版本且不早于上线日。</p>
  </div>
  <p class="muted small">登记后可在「补看与复测」中核查。产研处理进度由 Lark 问题反馈池管理。</p>
  <div class="row"><button id="quSave" class="primary">登记跟进</button><button id="quCancel">取消</button></div>
  </div>`,'正式课 · TQA 复测');
 const $=s=>d.querySelector('#qu'+s);
 $('Cancel').onclick=()=>P.close();
 $('St').onchange=()=>{$('Fixed').hidden=$('St').value==='待跟进'};
 $('Save').onclick=async()=>{
  if(!allowed())return;
  const status=$('St').value,updated=status==='已优化，等待复测';
  const fixedDate=updated?$('Date').value:'',version=updated?term($('Ver').value):'';
  if(updated&&!fixedDate&&!version)return P.toast('请填写上线日期或版本号');
  if(fixedDate&&(fixedDate>P.today||fixedDate<r.scoreDay))return P.toast('请核对上线日，应介于本次发现日期与今天之间。');
  if(fixFor(r))return P.toast('请在已有问题上更新');
  const f={level:c.level,lesson:c.lesson,lesson_type:c.lesson_type,sourceId:r.id,sourceIssueKey:r._ikey,sourceClassId:c.class_id,originalIssue:r.issue,issue:r.issue,since:r.scoreDay||P.today,priority:$('Pri').value,status,fixedDate,version,note:'从问题记录登记',autoDue:true};
  const row={...f,id:P.uid(),created:P.today,updated:P.today,history:[{...f,day:P.today,classId:'',scoreId:''}]};
  const save=$('Save');if(save.disabled)return;save.disabled=true;
  P.s.fixes.push(row);
  try{
   const ok=await P.persist();
   if(!ok)throw Error('未保存');
   if(!allowed())return;
   P.log('登记跟进 · Lesson ID '+c.lesson+' · '+status);
   if(save.isConnected)P.close();
   if(allowed()){redraw();P.toast('已登记，可继续安排复测')}
  }catch{
   const i=P.s.fixes.indexOf(row);if(i>=0)P.s.fixes.splice(i,1);
   P.toast('未能确认保存，请刷新核对后再操作。')
  }finally{save.disabled=false}
 };
}
function makePage(page,el,input){
 if(!allowed()){el.textContent='仅管理员可查看。';return}
 const {e,badge}=P;
 const locked=Array.isArray(input.ids)?new Set(input.ids):null;
 const isIssues=page==='issues'||page==='sync';
 const issueScope=isIssues&&Array.isArray(input.issueKeys)?new Set(input.issueKeys):null;
 const evidenceScope=Array.isArray(input.evidenceKeys)?new Set(input.evidenceKeys):null;
 const inScope=r=>!evidenceScope||evidenceScope.has(r._ekey);
 const kindOptions=isIssues?['regular','test','practice']:['regular','test'];
 const sources=()=>P.s.scores.filter(r=>kindOptions.includes(r.kind)&&(!locked||locked.has(r.id)));
 const kinds=dedup(sources().map(r=>r.kind));
 const tabs=locked&&kinds.length?kindOptions.filter(k=>kinds.includes(k)):kindOptions;

 const blank={kind:tabs.includes(input.kind)?input.kind:tabs[0],type:'',level:'',version:'',a:'',z:'',dim:'',category:'',priority:'',sync:'',query:''};
 let f={...blank,...(locked?{}:input.qualityFilter||{})};
 if(!tabs.includes(f.kind))f.kind=blank.kind;
 let offset=0;
 
 function redraw(){
 if(!allowed()){el.textContent='仅管理员可查看。';return}
 const actions=[];
 function event(fn){actions.push(fn);return 'data-qdo="'+(actions.length-1)+'"'}
 function button(label,fn,css='link'){return `<button type="button" class="${css}" ${event(fn)}>${e(label)}</button>`}
 function scope(route,items){
   const opts={ids:dedup(items.map(r=>r.id)),kind:f.kind};
   if(['issues','sync'].includes(route))opts.issueKeys=items.map(r=>r._ikey);
   if(['high','low','moments'].includes(route))opts.evidenceKeys=items.map(r=>r._ekey);
   return ()=>P.go(route,opts);
 }
 function heading(h,sub='',rhs=''){return `<div class="row between"><div><h3>${e(h)}</h3>${sub?`<div class="q-sub">${e(sub)}</div>`:''}</div>${rhs}</div>`}
 function select(key,label,options,first){return `<label class="field">${label}<select data-qfield="${key}">${P.opts(first?[['',first],...options.map(k=>Array.isArray(k)?k:[k,k])]:options,f[key])}</select></label>`}
 const available=sources().filter(r=>r.kind===f.kind);
 const base=available.filter(r=>(!f.type||r.course.type===f.type)&&(!f.level||r.course.level===f.level)&&(!f.version||version(r)===f.version)&&(!(f.a||f.z)||!!r.course.completion_date)&&(!f.a||r.course.completion_date>=f.a)&&(!f.z||r.course.completion_date<=f.z)).sort(sort);
 const isReasons=page==='high'||page==='low';
 const hasHigh=page==='high',dimKey=hasHigh?'highDim':'lowDim';
 const problems=base.flatMap(P.issueRows).filter(r=>!issueScope||issueScope.has(r._ikey)),moments=base.flatMap(P.momentRows).filter(inScope),
  highs=base.flatMap(r=>P.reasonRows(r,'high')).filter(inScope),lows=base.flatMap(r=>P.reasonRows(r,'low')).filter(inScope);
 const tabBase={quality:base,issues:problems,sync:problems,high:highs,low:lows,moments}[page];
 const asDim=r=>P.dims[r[dimKey]]||'未标注';
 const fit=r=>(!isReasons||!f.dim||String(r[dimKey])===f.dim)&&(!isIssues||(!f.priority||(r.impact||r.priority)===f.priority)&&(!f.category||category(r)===f.category)&&(!f.sync||syncState(r)===f.sync));
 const needle=term(f.query).toLowerCase();
 const rows=tabBase.filter(r=>fit(r)&&(!needle||[r.course.class_id,r.course.lesson,r.course.lesson_type,r.course.teacher,r.course.country,P.who(r.user_id),isIssues?r.issue:page==='moments'?r.highlight:r[page],isIssues?category(r):isReasons?[r.root,asDim(r)].join(' '):'',r.time].join(' ').toLowerCase().includes(needle)));
 const per=page==='moments'?8:15;
 if(offset>=rows.length)offset=Math.max(0,Math.floor((rows.length-1)/per)*per);
 const slice=rows.slice(offset,offset+per);
 const versions=dedup(available.map(version)).sort();
 const scopeInfo=locked?`<div class="row between q-pad">${badge('关联范围 · '+available.length+' 份'+P.kinds[f.kind]+'记录','blue')} ${button('查看全部范围',()=>P.go(page,{kind:f.kind}))}</div>`:'';
 const ranges=locked&&kinds.length===1?badge(P.kinds[f.kind],f.kind==='test'?'blue':'good'):`<div class="pills">${tabs.map(k=>button(P.kinds[k],()=>{f={...blank,kind:k};offset=0;redraw()},k===f.kind?'active':'')).join('')}</div>`;
 const charts=page==='quality';
 function applyQuery(){f.query=term(el.querySelector('#quSearch').value);offset=0;redraw()}
 const toolbar=`<div class="card">
 <div class="row between">${ranges}<span class="q-date">${f.kind==='practice'?'试打分仅供核查，不计入质量、覆盖或复测。':f.kind==='test'?'上线跟踪打分单列，不计入常规质量结果。':'按完课日期统计 · 仅常规看课'}　${button('清除筛选',()=>{f={...blank,kind:f.kind};offset=0;redraw()})}</span></div>
 ${scopeInfo}
 <div class="q-filters">
 ${['a','z'].map((key,i)=>`<label class="field">完课${i?'至':'自'}<input type="date" data-qfield="${key}" value="${e(f[key])}" max="${P.today}"></label>`).join('')}
 ${select('type','课程',['体验课','正式课'],'全部课程')}${select('level','级别',P.levels,'全部级别')}${select('version','课程版本',versions,'全部版本')}
 ${isReasons?select('dim','评分维度',P.dims.map((d,i)=>[String(i),d]),'全部维度'):''}
 </div>
 ${charts?'':`<div class="q-filters">
 ${isIssues?select('category','问题分类',dedup(problems.map(category)).sort(),'全部分类')+select('priority','课堂影响 / 原优先级',dedup(problems.map(r=>r.impact||r.priority).filter(Boolean)).sort(),'全部影响与优先级')+select('sync','反馈状态',Object.entries(statusNames),'全部状态'):''}
 <label class="field q-wide">查找记录<input id="quSearch" placeholder="Lesson ID、Class ID、关键词" value="${e(f.query)}" type="search"></label>
 ${button('查找',applyQuery,'btn')}</div>`}
 </div>`;
 function rank(g,route,color,limit=8){
 const max=Math.max(1,...g.map(x=>x[1].length));
 const highCount=route==='low'?worst(g.map(([k,a])=>[k,a.length,count(a)])):null;
 return '<div class="q-rank">'+(g.length?g.slice(0,limit).map(([label,items])=>{
   const peak=highCount===label;
   return `<button class="q-scale${peak?' q-top':''}" ${event(scope(route,items))} title="${e(label)} · ${items.length} 条，涉及 ${count(items)} 节课"><span>${e(label)}</span><span class="q-track"><i style="width:${100*items.length/max}%;background:${peak?'var(--red)':color}"></i></span><span class="q-count">${items.length}</span></button>`;
 }).join(''):empty('该范围内暂无记录'))+'</div>'+(highCount?'<div class="q-sub">红色为低分原因记录最多的一项。并列时优先展示涉及课堂多的项，再按名称排序。</div>':'');
 }
 function course(r){const c=r.course;return `<div class="q-fields"><strong>${e(c.level+' · '+c.lesson)}</strong><div class="q-sub">${e(c.lesson_type)}<br>${e(c.completion_date||'日期待确认')} · ${e(version(r))}</div></div>`}
 function scoreLink(r){return button(r.course.class_id,()=>P.detail(r.id))+'<br>'+button('查看回放',()=>P.replay(r.course))}
 function evidenceLinks(items){return button('查看对应评分',scope('scoreRows',items))}
 function overview(){
 const inScope=count(base),affected=count(problems),types=group(problems,category);
 const nav=(label,route,data)=>`<button type="button" class="q-domain" ${event(scope(route,data))}>${e(label)} <b>${data.length}</b> 条 ↗</button>`;
 const topics=group(problems,r=>r.course.level+' · '+r.course.lesson+' · '+category(r)).map(([k,a])=>[k,a,count(a)]).filter(x=>x[2]>1).sort((a,b)=>b[2]-a[2]);
 const columns=dedup(types.map(g=>g[0]));
 const special=r=>{
   const k=category(r);
   if(k==='课程内容'||k==='教学流程')return k;
   if(['教学支架','互动与等待','纠错与反馈','教学语言','教学策略'].includes(k))return '跨课教学能力';
   return k;
 };
 const clusters=group(problems,special).map(([name,aa])=>nav(name,'issues',aa)).join('');
 const byLevel=P.levels.map(l=>{
   const d=count(base.filter(r=>r.course.level===l)),items=problems.filter(r=>r.course.level===l),n=count(items);
   const cells=new Map(group(items,category));
   const peak=worst(columns.map(k=>[k,count(cells.get(k)||[]),d]));
   return {l,d,n,items,cells,peak};
 });
 const peakLevel=worst(byLevel.map(z=>[z.l,z.n/z.d,z.d]));
 const denominator=new Map(group(base,r=>r.course.level+'|'+r.course.lesson).map(([k,a])=>[k,count(a)]));
 const repeats=topics.map(([k,a,n])=>{const c=a[0].course;return {k,a,n,level:c.level,d:denominator.get(c.level+'|'+c.lesson)}});
 const repeatPeak=new Set(group(repeats,x=>x.level).map(([,arr])=>worst(arr.map(x=>[x.k,x.n,x.d]))));
 const matrix=P.table(['问题分类',...P.levels,'涉及课堂'],types.map(([k,records])=>{
   return [e(k),...byLevel.map(({l,d,cells,peak})=>{
     const a=cells.get(k)||[],n=count(a),top=k===peak;
     const info=e(l+' · '+k+' · '+n+' / '+d+' 节课 · '+P.pct(n,d)+(top?' · 本级最多':''));
     return !d?'—':!n?'0':`<button type="button" class="q-heat${top?' q-top':''}" title="${info}" aria-label="${info}" style="--weight:${.065+.38*n/d}" ${event(scope('issues',a))}>${n}${top?'<span class="q-best-note">最多</span>':''}</button>`;
   }),`<strong>${count(records)}</strong>`];
 }).concat(inScope?[
   ['<strong>问题课堂率</strong>',...byLevel.map(({l,n,d,items})=>{
     if(!d)return '—';
     const detail=`<b>${P.pct(n,d)}</b><small>${n} / ${d}</small>`;
     return n?`<button type="button" class="q-ratio${l===peakLevel?' q-top':''}" aria-label="${e(l+' 问题课堂率 '+P.pct(n,d)+(l===peakLevel?'，各级最高':''))}" ${event(scope('issues',items))}>${detail}</button>`:'<span class="q-ratio">'+detail+'</span>';
   }),`<span class="q-ratio"><b>${P.pct(affected,inScope)}</b><small>${affected} / ${inScope}</small></span>`],
   ['<strong>已观察课堂（节课）</strong>',...byLevel.map(z=>'<b>'+z.d+'</b>'),'<b>'+inScope+'</b>']]:[]),'暂无问题分类');
 return P.kpis([['已观察课堂',inScope+' 节课',base.length+' 份打分记录'],['涉及问题的课堂',affected+' 节课',inScope?'占已观察课堂 '+P.pct(affected,inScope):'暂无课堂'],['有高光的课堂',count(moments)+' 节课',moments.length+' 条高光记录'],['待整理反馈',problems.filter(r=>syncState(r)==='ready').length+' 条','含 '+problems.filter(r=>r.priority==='P0'&&syncState(r)==='ready').length+' 条 P0']])+
 `<div class="card">${heading('查看原始记录','课堂按 Class ID 去重，亮点和问题按记录计数。',base.length?evidenceLinks(base):'')}
 <div class="row q-pad">${nav('课中高光','moments',moments)}${nav('高分原因','high',highs)}${nav('低分原因','low',lows)}${nav('问题记录','issues',problems)}${nav('待整理','sync',problems.filter(r=>syncState(r)==='ready'))}</div></div>
 <div class="q-grid"><div class="card">${heading('高分原因分布','新版 9–10 分，历史沿用原口径 · 按维度片段计数')}${rank(group(highs,r=>P.dims[r.highDim]),'high','var(--teal)')}</div>
 <div class="card">${heading('低分原因分布','按打分者记录的相对低分维度统计 · 按片段计数')}${rank(group(lows,r=>P.dims[r.lowDim]),'low','var(--q-or)')}</div></div>
 <div class="card q-matrix">${heading('各级别的主要问题','格内为涉及课堂数（节课）。每列标红该级别涉及课堂最多的问题，底部标红问题课堂率最高的级别。',button('全部问题记录 →',scope('issues',problems)))}
 ${clusters?'<div class="row q-pad"><strong>按专项查看</strong>'+clusters+'</div>':''}<div class="q-pad">${matrix}</div>
 <p class="q-sub">问题课堂率按有问题的课堂数除以已观察课堂数计算。同一课堂可涉及多个分类，合计时按 Class ID 去重。横线表示无样本。并列时优先标出样本量较大的项，再按名称排序。仅有一项时不作比较。</p></div>
 <div class="card">${heading('同一课件反复出现的问题','至少涉及两节不同课堂。红色标出同级涉及课堂最多的一项，并列时优先展示课件样本多的项，再按名称排序。')}
 ${P.table(['级别 · Lesson ID · 问题分类','涉及课堂（节课）','该课件样本（节课）','最近一次完课',''],repeats.map(({k,a,n,d})=>[e(k),repeatPeak.has(k)?`<strong class="q-top q-repeat">${n} · 本级最多</strong>`:String(n),String(d),e(a[0].course.completion_date),button('查看问题',scope('issues',a))]),'当前筛选范围内暂未发现跨课堂重复的问题。')}</div>`;
 }
 function shortcuts(){
 if(isIssues){
  const p0=rows.filter(r=>r.priority==='P0');
  const pending=rows.filter(r=>syncState(r)==='ready');
  return '<div class="'+(p0.length?'q-p0':'')+'">'+P.kpis([['问题记录',rows.length+' 条','涉及 '+count(rows)+' 节课'],['P0 问题',p0.length+' 条','涉及 '+count(p0)+' 节课'],['待整理',pending.length+' 条','TQA 反馈清单'],['已同步',rows.filter(r=>syncState(r)==='recorded').length+' 条','按平台反馈状态统计']])+'</div>';
 }
 if(isReasons){
  const common=group(rows,asDim);
  return `<div class="q-grid"><div class="card">${heading(pages[page]+' · 维度',hasHigh?'新版按 9–10 分维度统计，历史沿用原口径。':'按打分者记录的低分维度统计，每条原因分别计数。')}${rank(common,page,hasHigh?'var(--teal)':'var(--q-or)')}</div>
  <div class="card">${heading('级别分布',rows.length+' 条原因 · '+count(rows)+' 节课')}${rank(group(rows,r=>r.course.level).sort((a,b)=>a[0].localeCompare(b[0])),page,'var(--blue)')}</div></div>`;
 }
 return '';
 }
 function download(){
 const h=['看课类型','课程','级别','课型','Lesson ID','Class ID','版本','完课日期','国家或地区','打分人','打分日期',...(isIssues?['时间点']:['开始时间','结束时间']),...(isIssues?['问题分类','课堂影响程度','原优先级','反馈状态','模块','反馈渠道','本地化类型']:isReasons?['维度','维度得分','归因']:[]),pages[page]];
 const out=rows.map(r=>{const c=r.course;return [P.kinds[r.kind],c.type,c.level,c.lesson_type,c.lesson,c.class_id,c.course_version,c.completion_date,c.country,P.who(r.user_id),r.scoreDay,...(isIssues?[r.time]:[r.start,r.end]),...(isIssues?[category(r),r.impact||'',r.priority,statusNames[syncState(r)],...exportFields()]:isReasons?[asDim(r),r.s[r[dimKey]],r.root]:[]),isIssues?r.issue:isReasons?r[page]:r.highlight].map(sheetSafe)});
 P.csv('TQA_'+pages[page]+'_'+P.kinds[f.kind]+'_'+P.today+'.csv',[h,...out]);
 }
 function issueAction(r){
 if(r.kind==='practice')return '<span class="q-sub">仅试打分</span>';
 if(r.course.lesson_type==='课型待确认')return '<span class="q-sub">待确认课型</span>';
 if(r.course.type!=='正式课')return '<span class="q-sub">体验课</span>';
 const fix=fixFor(r);
 if(!fix)return button('登记跟进',()=>register(r,redraw));
 const pending=P.s.basket.find(b=>b.fixId===fix.id);
 const go=button(fix.status,()=>P.go('retest',{fixId:fix.id}));
 if(['暂停','已解决'].includes(fix.status))return go;
 if(pending)return go+' '+button('已加入 '+pending.day.slice(5),()=>P.go('basket',{day:pending.day}));
 return `${go} ${button('安排复测',()=>P.queue({level:fix.level,lesson:fix.lesson,lesson_type:fix.lesson_type,fixId:fix.id,source:'复测',qty:1,issue:fix.issue,version:fix.version,fixedDate:fix.fixedDate},redraw))}`;
 }
 function records(){
 const summary=rows.length?`${rows.length} 条记录 · ${count(rows)} 节课`:'当前范围内无记录';
 const head=heading(pages[page],summary,rows.length?`<div class="row">${page==='issues'?button('整理反馈',scope('sync',rows)) :''}${evidenceLinks(rows)}${button('导出 CSV',download,'btn')}</div>`:'');
 const next=()=>{offset+=per;redraw()},prev=()=>{offset=Math.max(0,offset-per);redraw()};
 const pager=rows.length<=per?'':`<div class="row between q-pad"><span class="small muted">第 ${offset+1}–${offset+slice.length} 条，共 ${rows.length} 条</span><div class="row">${offset?button('上一页',prev,'btn'):''}${offset+per<rows.length?button('下一页',next,'btn'):''}</div></div>`;
 if(page==='moments'){
 return `<div class="card">${head}<p class="q-sub">高光按打分人记录的课堂片段展示，与高分原因分开统计。</p></div><div class="q-grid">${slice.map(r=>`<article class="card">${heading(r.course.level+sep+r.course.lesson_type,'Lesson ID '+r.course.lesson+'　'+r.course.completion_date+' 完课',badge(r.time||'未标时间','good'))}<div class="q-quote">${e(r.highlight)}</div>
 <div class="row between"><span class="muted small">${e(P.who(r.user_id))}　${e(r.course.country)} · ${e(r.course.course_version)}</span>${button('查看课堂 '+cls(r),()=>P.detail(r.id))}${button('查看回放',()=>P.replay(r.course))}</div></article>`).join('')||empty('没有符合条件的高光片段')}</div>${pager}`;
 }
 let actionsBox=isReasons?'<div class="row q-pad">'+button('查看与更正归因',()=>P.legacy(hasHigh?'high-reasons':'low-reasons'),'btn tiny')+'<span class="muted small">进入原因管理页后，请按课堂编号核对记录。</span></div>':'',table='';
 if(isIssues){
 const sync=page==='sync';
 if(sync){
  actionsBox='<div class="note q-pad">以下为筛选后的问题。前往问题同步页可核对全部待同步记录，整理反馈、复制内容并确认同步或忽略。筛选条件不会带入同步页。</div><div class="row">'+button('前往问题同步',()=>P.legacy('sync'),'primary')+'</div>';
 }
 const cols=['级别 · Lesson ID','Class ID','分类与课堂影响 / 原优先级','问题描述','反馈状态',...(sync?[]:['复测跟进'])];
 table=P.table(cols,slice.map(r=>[course(r),`${scoreLink(r)}<div class="q-sub">${e(P.who(r.user_id))}</div>`,
 `${badge(r.impact||r.priority||'—',r.impact==='严重影响'||r.priority==='P0'?'bad':r.impact==='明显影响'||r.priority==='P1'?'warn':'')}<div class="q-fields">${e(category(r))}</div>`,
 `<div class="q-wrap">${badge(r.time||'未标时间')} ${e(brief(r.issue,150))}</div>`,
 badge(statusNames[syncState(r)],syncState(r)==='ready'?'warn':syncState(r)==='recorded'?'good':''),
 ...(sync?[]:[`<div class="q-linkset">${issueAction(r)}</div>`])]),'没有符合条件的问题记录');
 }else{
 table=P.table(['级别 · Lesson ID','Class ID','维度','维度分','回放区间 · 归因','原因','打分人'],slice.map(r=>[course(r),scoreLink(r),`<div class="q-fields">${e(asDim(r))}</div>`,badge(r.s[r[dimKey]]+' 分',hasHigh?'good':'warn'),`<div class="q-fragment">${e(r.time||'未标时间')}<div class="q-sub">${e(r.root||'归因未记录')}</div></div>`,`<div class="q-wrap q-reason">${e(r[page])}</div>`,e(P.who(r.user_id))]),'没有符合条件的原因');
 }
 return `<div class="card">${head}${actionsBox}<div class="q-pad">${table}</div>${pager}</div>`;
 }
 el.innerHTML=`<div class="qv">${toolbar}<p class="q-safe">问题按条统计，涉及课堂按 Class ID 去重。</p>${f.a&&f.z&&f.a>f.z?'<p class="warn">结束日期不能早于起始日期。</p>':charts?overview():shortcuts()+records()}</div>`;
 el.querySelectorAll('[data-qdo]').forEach(b=>b.onclick=ev=>{if(allowed())return actions[Number(b.dataset.qdo)](ev)});
 el.querySelectorAll('[data-qfield]').forEach(b=>b.onchange=()=>{f[b.dataset.qfield]=b.value;offset=0;redraw()});
 const search=el.querySelector('#quSearch');
 if(search){search.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();applyQuery()}};search.onsearch=applyQuery}
 }
 el.refreshScores=redraw;
 redraw();
}
for(const page of Object.keys(pages))P.pages[page]=(el,opts={})=>makePage(page,el,opts);
})();
