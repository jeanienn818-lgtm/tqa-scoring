/* Read-only planning engine. Inputs are snapshots. No platform writes. */
(function(root){
'use strict';
const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
const s=x=>String(x??'').trim(), lo=x=>s(x).toLowerCase(), up=x=>s(x).toUpperCase();
const groupKey=x=>x.level+'|'+lo(x.lesson_type||x.lessonType);
const courseKey=x=>x.level+'|'+x.lesson;
const arr=x=>Array.isArray(x)?x:[];
const sum=x=>x.reduce((a,b)=>a+b,0);
const inc=(m,k,n=1)=>m.set(k,(m.get(k)||0)+n);
const dayOK=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dateTime=t=>s(t).replace('T',' ');
const activeFix=f=>!['已解决','暂停'].includes(f.status);
const live=t=>['pending','started'].includes(t.status);
const isTrial=c=>lo(c.lesson_type)==='trial';
const types=['正式课','体验课'];
function schedule(ctx,day){
 const m=day.slice(0,7), dates0=ctx.calendars?.[m];
 let dates=[];
 if(Array.isArray(dates0))dates=Array.from(new Set(dates0.filter(d=>dayOK(d)&&d.slice(0,7)===m))).sort();
 else for(let i=1;i<=31;i++){
  const d=m+'-'+String(i).padStart(2,'0');
  if(dayOK(d)&&new Date(d).getUTCDay()===5)dates.push(d);
 }
 const issued=arr(ctx.tasks).filter(t=>t.kind==='weekly').map(t=>{
  const iso=s(t.published_at||t.assigned_at);
  return ctx.day&&iso.length>10?ctx.day(iso):iso.slice(0,10);
 }).filter(d=>d&&d.slice(0,7)===m);
 const active=[...new Set([...issued,...dates.filter(d=>!ctx.today||d>=ctx.today),day])].sort();
 const past=active.indexOf(day);
 return {dates,active,remaining:Math.max(0,Math.min(4,active.length)-past),buffer:past>=4};
}
function fixEligible(c,f){
 if(!activeFix(f)||courseKey(c)!==courseKey(f)||(f.sourceClassId&&s(c.class_id)===s(f.sourceClassId))||arr(f.history).some(h=>s(h.classId)===s(c.class_id)))return false;
 if(f.lesson_type&&lo(f.lesson_type)!==lo(c.lesson_type))return false;
 if(f.version&&s(f.version)!==s(c.course_version))return false;
 if(f.fixedDate&&(!dayOK(f.fixedDate)||!dayOK(c.completion_date)||c.completion_date<f.fixedDate||(!f.version&&c.completion_date===f.fixedDate)))return false;
 return !(f.status==='已优化，等待复测'&&!f.fixedDate&&!f.version);
}
function inspectPool(ctx,o={}){
 const trial=[],formal=[], seen=new Set(),blocked=new Set(), fixes=new Map();
 const from=dateTime(o.from),to=dateTime(o.to),latest=[o.day,ctx.today].filter(Boolean).sort()[0];
 for(const t of ctx.tasks||[])if(live(t)||t.status==='done')blocked.add(s(t.class_id));
 for(const r of ctx.scores||[])blocked.add(s(r.classId));
 for(const f of ctx.fixes||[])if(activeFix(f)) {
  const key=courseKey(f);
  if(!fixes.has(key))fixes.set(key,[]);
  fixes.get(key).push(f);
 }
 const allow=new Set(arr(o.regularTypes).map(lo)),notIDs=new Set(arr(o.excludeLessons).map(s));
 const countries=arr(o.countries).map(up),no=arr(o.excludeCountries).map(up);
 const vers=arr(o.versions).map(s), teachers=arr(o.teachers).map(lo);
 let prior=0,beforeFix=0;
 for(const c of ctx.pool||[]){
  const id=s(c.class_id),tp=lo(c.lesson_type),trialType=isTrial(c);
  if(!tp||['topic','onboarding'].includes(tp)||!levels.includes(c.level)||!dayOK(c.completion_date)||c.completion_date>latest||
    !/^[1-9]\d*$/.test(id)||!/^\d+$/.test(s(c.lesson))||!/^https?:\/\/[^\s]+$/i.test(s(c.url))||
    c.type!==types[+trialType]||c.done!=='完课'||!['开','未开'].includes(c.camera))continue;
  if(blocked.has(id)){prior++;continue}
  const dt=dateTime(c.completed_at||c.completion_date);
  if((from&&dt.slice(0,from.length)<from)||(to&&dt.slice(0,to.length)>to)||
    (dt.length===10&&(from.length>10&&from.startsWith(dt)||to.length>10&&to.startsWith(dt)))||
    (!trialType&&allow.size&&!allow.has(tp)&&!allow.has(lo(groupKey(c))))||
    (countries.length&&!countries.includes(up(c.country)))||no.includes(up(c.country))||
    (vers.length&&!vers.includes(s(c.course_version)))||(teachers.length&&!teachers.includes(lo(c.teacher)))||
    (['开','未开'].includes(o.camera)&&c.camera!==o.camera)||notIDs.has(s(c.lesson)))continue;
  const related=fixes.get(courseKey(c));
  if(related?.some(f=>f.fixedDate||f.version||f.status==='已优化，等待复测')&&
    !related.some(f=>(f.fixedDate||f.version)&&fixEligible(c,f))){beforeFix++;continue}
  if(seen.has(id))continue;
  seen.add(id);(trialType?trial:formal).push(c);
 }
 return {trial,formal,excluded:(ctx.pool||[]).length-seen.size,beforeFix,prior};
}
// Feasible circulation with lower bounds. Reserve mandatory IDs and countries together
// so a course satisfying two constraints only costs one slot.
function reserve(groups,targets,levelsCount,countryMin,ids,fix){
 const S=0,T=1,A=2,B=3,adj=[[],[],[],[]],bal=[0,0,0,0];
 function node(){adj.push([]);bal.push(0);return adj.length-1}
 function edge(a,b,max,min=0){
  if(max<min)throw Error('各级、课型与指定课件的配额有冲突，请检查上限。');
  const x={to:b,n:max-min},r={to:a,n:0};x.rev=r;r.rev=x;
  adj[a].push(x);adj[b].push(r);bal[a]-=min;bal[b]+=min;return x;
 }
 const kind=targets.map(n=>{const i=node();edge(S,i,n);return i});
 const lv=kind.map((u,k)=>levels.map((l,j)=>{const i=node();edge(u,i,levelsCount[k]?.[j]??targets[k]);return i}));
 const geo=new Map(),idSets=new Map(),paths=[];
 for(const g of groups)for(const c of g.rows){
  if(!geo.has(up(c.country)))geo.set(up(c.country),node());
  if(ids.has(s(c.lesson))){
   const ok=!fix||s(fix.lesson)!==s(c.lesson)||fixEligible(c,fix);
   if(ok){const key=s(c.lesson);if(!idSets.has(key))idSets.set(key,new Set());idSets.get(key).add(g)}
  }
 }
 for(const id of ids){
  const gs=[...(idSets.get(id)||[])].filter(g=>targets[g.k]&&(levelsCount[g.k]?.[g.j]??1)>0);
  if(!gs.length)throw Error('指定 Lesson ID '+id+' 无符合日期、版本、历史去重及级别条件的课堂。');
  if(gs.length>1)throw Error('指定 Lesson ID '+id+' 对应多个级别或课型，请限定课型或级别。');
  gs[0].mandatory.add(id);
 }
 for(const g of groups){
  const u=node();edge(lv[g.k][g.j],u,g.rows.length,g.min);
  const segments=new Map();
  for(const c of g.rows){
   const id=s(c.lesson),key=g.mandatory.has(id)&&(!fix||s(fix.lesson)!==id||fixEligible(c,fix))?id:'';
   if(!segments.has(key))segments.set(key,new Map());
   const seg=segments.get(key),country=up(c.country);
   if(!seg.has(country))seg.set(country,[]);
   seg.get(country).push(c);
  }
  for(const [id,seg]of segments){
   const v=node();edge(u,v,g.rows.length,id?1:0);
   for(const [country,rows]of seg)paths.push({id,country,rows,e:edge(v,geo.get(country),rows.length)});
  }
 }
 const n=sum(targets);
 for(const [country,v]of geo)edge(v,T,n,countryMin.get(country)||0);
 edge(T,S,n);
 let need=0;
 for(let i=0;i<bal.length;i++){
  const d=bal[i];if(d>0){edge(A,i,d);need+=d}else if(d<0)edge(i,B,-d);
 }
 while(need>0){
  const parents=[],q=[A];parents[A]={};
  for(let j=0;j<q.length&&!parents[B];j++)for(const e of adj[q[j]])if(e.n>0&&!parents[e.to]){parents[e.to]=e;q.push(e.to)}
  if(!parents[B])throw Error('国家、级别、课型与指定 Lesson ID 的配额无法同时满足。请调整其中一项。');
  let amount=need;
  for(let i=B;i!==A;i=parents[i].rev.to)amount=Math.min(amount,parents[i].n);
  for(let i=B;i!==A;i=parents[i].rev.to){const e=parents[i];e.n-=amount;e.rev.n+=amount}
  need-=amount;
 }
 return paths.filter(p=>p.e.rev.n>0);
}
function split(reviewers,trialCount,total,chosen){
 const people=reviewers.filter(x=>x.count>0).map(r=>({...r,ideal:r.count*trialCount/total,usage:new Map()}));
 for(const p of people)p.trials=Math.floor(p.ideal);
 const extra=trialCount-sum(people.map(p=>p.trials));
 [...people].sort((x,y)=>(y.ideal-y.trials)-(x.ideal-x.trials)).slice(0,extra).forEach(p=>p.trials++);
 const sizes=new Map();
 for(const a of chosen)inc(sizes,a.course.level);
 chosen.sort((a,b)=>sizes.get(a.course.level)-sizes.get(b.course.level)||a.course.type.localeCompare(b.course.type)||groupKey(a.course).localeCompare(groupKey(b.course)));
 for(const p of people)p.left=[p.count-p.trials,p.trials];
 for(const a of chosen){
  const c=a.course,k=+isTrial(c);
  const keys=[c.level,c.level+c.type,groupKey(c),'id'+c.lesson,'ct'+c.country,'t'+c.teacher,...(a.fixIds.length?['fix']:[])];
  const loss=p=>keys.reduce((v,key,i)=>v+([10,6,3,2,1,1,3][i])*(p.usage.get(key)||0)/p.count,0)-0.01*p.left[k]/p.count;
  const best=people.filter(p=>p.left[k]>0).sort((x,y)=>loss(x)-loss(y))[0];
  a.assigned_to=best.user_id;best.left[k]--;keys.forEach(key=>inc(best.usage,key));
 }
 // Each exchange is within one course category, preserving both reviewer quotas.
 // Prefer all-level coverage when supply permits, then reduce exposure imbalance.
 const counts=new Map(people.map(p=>[p.user_id,p]));
 const unit=(p,l,n)=>Math.pow(n-p.count*(sizes.get(l)||0)/total,2)/p.count+(n||p.count<6?0:3);
 const delta=(p,l,by)=>{const n=p.usage.get(l)||0;return unit(p,l,n+by)-unit(p,l,n)};
 for(let i=0;i<Math.min(30,chosen.length);i++){
  const samples=Array.from(new Map(chosen.map(a=>[[a.assigned_to,a.course.type,a.course.level].join('|'),a])).values());
  if(samples.length>350)break;
  let best=-1e-7,pair;
  for(let a=0;a<samples.length;a++)for(let b=a+1;b<samples.length;b++){
   const x=samples[a],y=samples[b],l=x.course.level,m=y.course.level;
   if(x.assigned_to===y.assigned_to||x.course.type!==y.course.type||l===m)continue;
   const p=counts.get(x.assigned_to),q=counts.get(y.assigned_to);
   const change=delta(p,l,-1)+delta(p,m,1)+delta(q,l,1)+delta(q,m,-1);
   if(change<best){best=change;pair={x,y,l,m,p,q}}
  }
  if(!pair)break;
  const {x,y,l,m,p,q}=pair;
  inc(p.usage,l,-1);inc(p.usage,m);inc(q.usage,l);inc(q.usage,m,-1);
  x.assigned_to=q.user_id;y.assigned_to=p.user_id;
 }
 return chosen.sort((a,b)=>a.assigned_to.localeCompare(b.assigned_to)||a.course.level.localeCompare(b.course.level)||+isTrial(b.course)-+isTrial(a.course));
}

function generate(ctx,options={}){
 const o={day:ctx.today,kind:'weekly',target:3,...options},warnings=[],errors=[];
 try{
  const {day,total,trialCount}=o,targets=[total-trialCount,trialCount],reviewers=o.reviewers||[];
  const quotas=[o.formalLevels,o.trialLevels],retestCount=o.retestCount??Math.round(targets[0]*.2);
  const ok=n=>Number.isInteger(n)&&n>=0&&n<=2000;
  if(!dayOK(day))errors.push('请指定有效的批次日期。');
  if(!ok(total)||!total||!ok(trialCount)||trialCount>total)errors.push('每批 1–2000 节，体验课数不得超过总量。');
  if(!['weekly','extra'].includes(o.kind))errors.push('请指定固定或追加批次。');
  if(!ok(o.target)||!o.target||!ok(retestCount))errors.push('月目标需为正整数，复测数需为非负整数。');
  for(const date of [o.from,o.to].filter(Boolean)){
   if(!/^\d{4}-\d{2}-\d{2}(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(date)||!dayOK(date.slice(0,10)))errors.push('完课起止时间格式不正确。');
  }
  if(o.from&&o.to&&dateTime(o.from)>dateTime(o.to)+(o.to.length===10?' 23:59:59':''))errors.push('完课起始时间晚于结束时间。');
  if(reviewers.some(r=>!r.user_id||!ok(r.count)||ctx.members&&!ctx.members.some(m=>m.user_id===r.user_id&&m.active!==false&&(!m.compare_role||m.compare_role==='regular')))||new Set(reviewers.map(r=>r.user_id)).size!==reviewers.length)errors.push('打分者不可重复，须为有效常规打分者，课量须为非负整数。');
  if(sum(reviewers.map(r=>r.count))!==total)errors.push('个人配额合计必须等于总课量。');
  quotas.forEach((q,k)=>{if(q&&(q.length!==6||!q.every(ok)||sum(q)!==targets[k]))errors.push(types[k]+'六级课量合计应为 '+targets[k]+'。')});
  if(errors.length)return {errors,warnings,assignments:[]};
  const month=day.slice(0,7), prev=new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-2,1)).toISOString().slice(0,7);
  const sched=schedule(ctx,day);
  if(o.kind==='weekly'&&!sched.dates.includes(day))warnings.push('本次日期不在月度日历中，已按临时发布机会重新计算剩余安排。');
  if(sched.buffer)warnings.push('本次为机动批次，先补遗漏、复测和专项。');
  const pool=inspectPool(ctx,o);
  if(pool.beforeFix)warnings.push('已排除 '+pool.beforeFix+' 节不符合复测日期或版本的课堂。');
  const candidates=[pool.formal,pool.trial];
  candidates.forEach((list,k)=>{
   if(list.length<targets[k])errors.push(types[k]+'可选 '+list.length+' 节，需要 '+targets[k]+' 节，缺 '+(targets[k]-list.length)+' 节。');
   quotas[k]?.forEach((q,j)=>{
    const n=list.filter(c=>c.level===levels[j]).length;
    if(n<q)errors.push(levels[j]+' '+types[k]+'可选 '+n+' 节，需要 '+q+' 节。');
   });
  });
  const all=candidates.flat(),byClass=new Map(ctx.pool.map(c=>[c.class_id,c]));
  const scoreById=new Map(),known=new Map(),recent=new Map(),knownVer=new Set(),old=new Set(),maxVer=new Map();
  const evidence=new Map(),supply=new Map(),keys=new Map(),items=[],idx=new Map();
  for(const c of byClass.values()){
   if(!isTrial(c)&&c.completion_date?.slice(0,7)===month&&c.completion_date<=day)inc(supply,groupKey(c));
   if(/^\d+$/.test(c.course_version))maxVer.set(courseKey(c),Math.max(+c.course_version,maxVer.get(courseKey(c))||0));
  }
  for(const r of ctx.scores||[]){
   const id=courseKey(r),d=r.scoreDay||'';
   scoreById.set(r.id,r);inc(known,id);
   if(d.slice(0,7)>=prev&&d<=day)inc(recent,id);
   if(r.courseVersion)knownVer.add(id+'|'+r.courseVersion);
  }
  const projected=new Set();
  let expiring=0;
  for(const t of ctx.tasks||[]){
   const c=t.course||byClass.get(t.class_id);if(!c)continue;
   const closes=o.kind==='weekly'&&t.kind==='weekly'&&live(t);
   if(closes)expiring++;
   if(['expired','cancelled'].includes(t.status))old.add(t.class_id);
   const dt=t.published_at||t.assigned_at||'';
   const pub=(ctx.day&&dt.length>10?ctx.day(dt):s(dt)).slice(0,7);
   if((pub!==month&&!closes)||t.status==='cancelled')continue;
   const score=t.score_id&&scoreById.get(t.score_id);
   const linked=score&&Number.isFinite(score.total)&&s(score.classId)===s(t.class_id);
   const source=byClass.get(t.class_id);
   const same=source&&s(source.lesson)===s(c.lesson)&&source.level===c.level;
   const gk=groupKey({level:c.level,lesson_type:c.lesson_type||(linked&&score.lessonType)||(same&&source.lesson_type)||''});
   if(!evidence.has(gk))evidence.set(gk,{done:new Set(),pending:new Set(),lost:new Set()});
   const ev=evidence.get(gk);
   if(t.status==='done'&&linked)ev.done.add(t.class_id);
   else if(closes||t.status==='expired')ev.lost.add(t.class_id);
   else if(live(t)){ev.pending.add(t.class_id);projected.add(courseKey(c))}
  }
  if(expiring)warnings.push('预计 '+expiring+' 节未完成固定任务将在发布时失效，未计作已覆盖。');
  const fixes=arr(ctx.fixes).filter(activeFix), specific=o.fixId?fixes.find(f=>f.id===o.fixId):null;
  if(o.fixId&&!specific)errors.push('指定的复测问题已解决、暂停或不存在。');
  const eligible=new Map(), fixCandidates=new Map();
  for(const c of all){
   const gk=groupKey(c),k=+isTrial(c),j=levels.indexOf(c.level);
   if(!keys.has(gk)){
    const ev=evidence.get(gk),covered=(ev?.done.size||0)+(ev?.pending.size||0);
    const goal=supply.has(gk)?Math.min(o.target,supply.get(gk)):(ev?.lost.size?o.target:0),lack=Math.max(0,goal-covered);
    const g={gk,k,j,rows:[],covered,goal,lack,miss:Math.min(ev?.lost.size||0,lack),min:0,mandatory:new Set(),n:0};
    items.push(g);keys.set(gk,g);
   }
   const g=keys.get(gk);g.rows.push(c);idx.set(c,g);
   const fs=fixes.filter(f=>fixEligible(c,f));eligible.set(c,fs);
   for(const f of fs){if(!fixCandidates.has(f.id))fixCandidates.set(f.id,[]);fixCandidates.get(f.id).push(c)}
  }
  const geo=new Map();
  for(const [country,n]of Object.entries(o.countryMin||{})){
   if(!ok(n)){errors.push('国家配额须为非负整数。');continue}
   if(n)inc(geo,up(country),n);
  }
  for(const [country,n]of geo){
   const can=all.filter(c=>up(c.country)===country).length;
   if(n>can)errors.push(country+' 可选 '+can+' 节，最低要求 '+n+' 节。');
  }
  if(sum([...geo.values()])>total)errors.push('各国家最低配额合计超过任务总量。');
  for(const r of arr(o.requirements)){
   if(!ok(r.count)){errors.push('课型最低配额须为非负整数。');continue}
   if(!r.count)continue;
   const g=keys.get(groupKey(r));
   if(!g||g.k||g.rows.length<r.count){errors.push(r.level+' '+r.lesson_type+' 可选 '+(g?.rows.length||0)+' 节，最低要求 '+r.count+' 节。');continue}
   g.min=Math.max(g.min,r.count);
  }
  for(const g of items)g.rare=!g.k&&g.rows.length<=o.target&&g.lack>0;
  const required=new Set(arr(o.requiredLessons).map(s));
  if(specific)required.add(s(specific.lesson));
  if(errors.length)return {errors,warnings,assignments:[]};
  const paths=reserve(items,targets,quotas,geo,required,specific);
  const left=targets.slice(),byLv=targets.map(()=>levels.map(()=>0));
  const chosen=[],used=new Set(),ids=new Map(),doneFix=new Set(),countries=new Map(),teachers=new Map(),versions=new Map();
  let rechecks=0;
  const canPick=c=>{
   const g=idx.get(c);
   return !used.has(c)&&left[g.k]>0&&(quotas[g.k]?.[g.j]??Infinity)>byLv[g.k][g.j];
  };
  function pick(c,manual=false){
   if(!c||!canPick(c))throw Error('所选条件无法同时满足，请检查各级课量和必选项。');
   const g=idx.get(c),id=courseKey(c),ver=id+'|'+c.course_version,fs=eligible.get(c),tags=[];
   const fresh=known.has(id)&&!!c.course_version&&!knownVer.has(ver);
   if(manual||o.kind==='extra'||g.n<g.min)tags.push('专项');
   if(g.n<g.miss)tags.push('补看');
   if(g.rare)tags.push('稀缺');
   if(fs.length){
    tags.push('问题复测');if(!g.k)rechecks++;
    fs.forEach(f=>doneFix.add(f.id));
   }
   if(!tags.includes('补看')&&!tags.includes('专项')&&!fs.length)tags.push('常规覆盖');
   if(fresh)tags.push('新版本');
   if(!known.has(id)&&!ids.has(id))tags.push('首次观察');
   else if(!recent.has(id)&&!ids.has(id))tags.push('近两月未看');
   if(old.has(c.class_id))tags.push('旧任务重选');
   chosen.push({course:c,tags,fixIds:fs.map(f=>f.id)});
   inc(ids,id);inc(countries,up(c.country));inc(teachers,c.teacher);inc(versions,ver);
   used.add(c);left[g.k]--;byLv[g.k][g.j]++;g.n++;
  }
  function rank(c){
   const id=courseKey(c),v=id+'|'+c.course_version,fs=eligible.get(c);
   return -(ids.get(id)||0)*5000-(old.has(c.class_id)?4500:0)-(projected.has(id)?1500:0)
    +(fs.length?(fs.some(f=>!doneFix.has(f.id))&&rechecks<retestCount?2000:-3400):0)
    +(!known.has(id)?1000:!recent.has(id)?700:0)
    +(c.course_version&&!knownVer.has(v)&&!versions.has(v)?160:0)
    +(o.newVersion&&+c.course_version===maxVer.get(id)?1200:0)
    +(o.camera==='prefer'&&c.camera==='开'?260:0)
    -Math.min(75,(recent.get(id)||0)*10)-(countries.get(up(c.country))||0)*.5-(teachers.get(c.teacher)||0)*.3;
  }
  function best(rows){
   let win,score=-Infinity;
   for(const c of rows)if(canPick(c)){
    const r=rank(c)+Math.max(-180, (Date.parse(c.completion_date)-Date.parse(day))/86400000)*16;
    if(r>score||r===score&&s(c.completed_at)>s(win?.completed_at)){score=r;win=c}
   }
   return win;
  }
  for(const p of paths.filter(p=>p.id)){
   pick(best(p.rows),true);p.e.rev.n--;
  }
  for(const [k,n]of geo)while((countries.get(k)||0)<n){
   const choices=paths.filter(p=>p.country===k&&p.e.rev.n);
   const c=best(choices.flatMap(p=>p.rows));pick(c,true);
   choices.find(p=>p.rows.includes(c)).e.rev.n--;
  }
  for(const g of items)while(g.n<g.min)pick(best(g.rows),true);

  // Cover every available trial level, then approximate the actual completion mix.
  const trials=items.filter(g=>g.k),formal=items.filter(g=>!g.k);
  const byGrade=trials.slice().sort((a,b)=>a.j-b.j);
  while(left[1]>0){
   const possible=byGrade.filter(g=>g.rows.length>g.n&&(!quotas[1]||byLv[1][g.j]<quotas[1][g.j]));
   if(!possible.length)throw Error('体验课缺少可选课堂。');
   const strict=targets[1]>=sum(byGrade.map((_,i)=>byGrade.length-i));
   const prior=possible.filter(g=>{
    if(quotas[1])return true;
    const before=byGrade[byGrade.indexOf(g)-1];
    return !before||before.n>g.n+(strict?1:0)||before.n===before.rows.length;
   });
   const slots=prior.length?prior:possible;
   const need=g=>quotas[1]?quotas[1][g.j]:strict?byGrade.length-byGrade.indexOf(g):1;
   slots.sort((a,b)=>{
    if(a.n<need(a)&&b.n<need(b))return a.n-b.n||a.j-b.j;
    return Number(b.n<need(b))-Number(a.n<need(a))||b.rows.length/(b.n+.5)-a.rows.length/(a.n+.5);
   });
   pick(best(slots[0].rows));
  }
  if(!quotas[1]&&byLv[1].some((x,i,a)=>i&&x>a[i-1]))warnings.push('受可选课量、必选项或国家配额限制，体验课未能逐级递减。');
  const urgency=f=>(f.priority==='P0'?1000:f.priority==='高'?100:0)+(f.status==='已优化，等待复测'?80:0)+(f.due&&f.due<=day?200:0);
  const ordered=fixes.filter(f=>fixCandidates.has(f.id)).sort((a,b)=>urgency(b)-urgency(a)||s(a.due||a.created).localeCompare(s(b.due||b.created)));
  const overdue=fixes.filter(f=>f.due&&f.due<=day&&!fixCandidates.has(f.id));
  if(overdue.length)warnings.push(overdue.length+' 项到期问题在当前条件下无可用样本。');
  function checkFixes(urgentOnly){
   for(const f of ordered){
    if(rechecks>=retestCount||!left[0])return;
    if(doneFix.has(f.id)||(urgentOnly&&urgency(f)<80))continue;
    const c=best(fixCandidates.get(f.id));
    if(c)pick(c);
   }
  }
  checkFixes(true);
  const available=g=>g.rows.length>g.n&&(!quotas[0]||byLv[0][g.j]<quotas[0][g.j]);
  const deficit=g=>Math.max(0,g.lack-g.n);
  const slots=Math.max(1,sched.remaining);
  const agenda=new Set(o.scheduledKeys||[]);
  const weight=g=>(agenda.has(g.gk)?55:0)+g.miss*60+(g.rare?180:0)+(g.covered===0?30:0)+deficit(g)*4+Math.log(1+g.rows.length);
  const remaining=formal.filter(g=>g.lack>0);
  const focus=new Set(formal.filter(g=>g.n>0));
  const planned=levels.map((_,j)=>remaining.filter(g=>g.j===j).sort((a,b)=>weight(b)-weight(a)));
  const focusCount=j=>[...focus].filter(g=>g.j===j).length;
  for(const g of remaining)if(g.rare||g.miss||agenda.has(g.gk))focus.add(g);
  for(const [j,groups]of planned.entries()){
   const need=Math.max(1,groups.length-2*(slots-1));
   for(const g of groups)if(focusCount(j)<need)focus.add(g);
  }
  const thisWeek=Math.ceil(remaining.length/slots);
  while([...focus].filter(g=>g.lack).length<thisWeek){
   const extra=remaining.filter(g=>!focus.has(g));
   if(!extra.length)break;
   const v=g=>planned[g.j].length/(1+focusCount(g.j))*400+weight(g);
   focus.add(extra.sort((a,b)=>v(b)-v(a))[0]);
  }
  const priority=[...focus].sort((a,b)=>weight(b)-weight(a));
  for(const g of priority)if(left[0]&&available(g)&&!g.n)pick(best(g.rows));
  checkFixes(false);
  // A minimum of one class in each scheduled combination before filling the target.
  const autoWeights=[10,9,8,6,4,3];
  while(left[0]){
   const possible=formal.filter(available);
   if(!possible.length)throw Error('正式课缺少可选课堂。');
   const rankGroup=g=>{
    const fresh=g.rows.some(c=>!used.has(c)&&!ids.has(courseKey(c)));
    const proportion=(quotas[0]||autoWeights)[g.j]/(byLv[0][g.j]+1);
    const pref=focus.has(g)?1:0;
    if(deficit(g)&&pref)return 3000+deficit(g)*100+weight(g)+proportion+(fresh?1000:0);
    return (fresh?200:0)+pref*250+proportion*30+(deficit(g)?40:0)-g.n*2;
   };
   let g=possible[0],v=-Infinity;
   for(const option of possible){const value=rankGroup(option);if(value>v){g=option;v=value}}
   const c=best(g.rows);pick(c);
   if(!focus.has(g)){chosen.at(-1).tags.push('计划外补充');focus.add(g)}
  }
  if(rechecks<retestCount)warnings.push('正式课复测参考 '+retestCount+' 节，实际匹配 '+rechecks+' 节。其余名额用于其他符合条件的课堂。');
  if(rechecks>retestCount)warnings.push('指定条件及覆盖需要使正式课复测达到 '+rechecks+' 节，高于参考量。');
  const leftOut=remaining.filter(g=>deficit(g)>0),short=sum(leftOut.map(deficit));
  if(targets[0]&&leftOut.length&&(slots===1||short>targets[0]*(slots-1)))warnings.push('按当前可选课型，本批完成后仍有 '+leftOut.length+' 个组合缺 '+short+' 节，剩余计划容量可能不足。');
  const noSupply=[...supply].filter(([k,n])=>!keys.has(k)&&(evidence.get(k)?.done.size||0)+(evidence.get(k)?.pending.size||0)<Math.min(o.target,n));
  if(targets[0]&&noSupply.length)warnings.push('当月另有 '+noSupply.length+' 个未达目标组合在当前范围无可选课，详见覆盖看板。');
  const oldCount=chosen.filter(x=>old.has(x.course.class_id)).length;
  if(oldCount)warnings.push('包含 '+oldCount+' 节曾失效或撤销且未完成评分的课堂，已在预览中标注。');
  if(levels.some((l,j)=>formal.filter(g=>g.j===j&&g.n).length>2))warnings.push('受补看、指定课型或月内剩余机会影响，部分级别本次超过两种课型。');
  if(specific&&!doneFix.has(specific.id))throw Error('未能纳入指定的复测课程。');
  if(chosen.length!==total||new Set(chosen.map(a=>a.course.class_id)).size!==total||items.some(g=>g.n<g.min)||[...geo].some(([k,n])=>(countries.get(k)||0)<n))throw Error('数量、课型或国家配额校验失败，请调整条件重试。');
  const assignments=split(reviewers,trialCount,total,chosen);
  return {assignments,warnings,errors,schedule:sched,formalLevels:byLv[0],trialLevels:byLv[1],rechecks,remainingDeficit:short};
 }catch(err){return {assignments:[],warnings,errors:[...errors,err.message||String(err)]}}
}
const api={generate,inspectPool,fixEligible,schedule};
root.TQAEngine=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

