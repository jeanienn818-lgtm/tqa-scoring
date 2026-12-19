/* Allocation editor and the explicit preview/confirm/publish boundary. */
(function(root){
'use strict';
const D=root.TQAPlanData, E=root.TQAEngine,X=root.TQAExport,U=root.TQA_TASK_UPGRADE;
const split=s=>String(s||'').trim().split(/[,，、;；\s]+/).filter(Boolean),uniq=a=>[...new Set(a)], levels=Array.from({length:6},(_,i)=>'Lv'+(i+1));
const count=(a,fn)=>a.filter(fn).length,trial=a=>a.course.type==='体验课';
function parameters(text,members){
 const match=r=>text.match(r)?.[1], out={}, nums={};
 for(const m of members){
  const re=v=>v.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&');
  const aliases=[m.name,m.email].filter(Boolean);
  if(m.name&&/^[\u4e00-\u9fff]{3}$/.test(m.name))aliases.push(m.name.slice(1));
  for(const a of aliases){
   const val=match(new RegExp('(?:^|[^a-z])'+re(a)+'[\\s:：]*(?:看课|看|分配|安排)?\\s*(\\d+)','i'));
   if(val!=null){nums[m.user_id]=+val;break}
  }
 }
 if(Object.keys(nums).length)out.reviewers=Object.entries(nums).map(([user_id,count])=>({user_id,count}));
 const total=match(/(?:共计|合计|总量|总共|共|安排|总计|下发|看课|分配)\s*[:：]?\s*(\d+)\s*节/)||match(/^\s*(\d+)\s*节/);
 if(total||out.reviewers)out.total=total?+total:Object.values(nums).reduce((n,x)=>n+x,0);
 const a=match(/(?:体验课?|trial)\s*(?:占比?|为)?\s*([0-9.]+)\s*[%％]/i),b=match(/(?:正式课?|正课)\s*(?:占比?|为)?\s*([0-9.]+)\s*[%％]/);
 if(a||b)out.percent=a?+a:100-b;
 const n=match(/(?:体验课?|trial)\s*(\d+)\s*节/i);if(n)out.trialCount=+n;
 const f=match(/复测\s*(\d+)\s*节/);if(f)out.retestCount=+f;
 const equal=match(/(?:体验课?|trial).*每(?:个)?级(?:别)?\s*(\d+)\s*节/i);
 if(equal){out.trialLevels=Array(6).fill(+equal);out.trialCount=+equal*6}
 if(/临时追加/.test(text))out.kind='extra';
 return out;
}
function adjudicate(ctx,plan){
 const draft=U.parseRows(X.importRows(ctx,plan),ctx.members);
 if(!draft.length||draft.length!==plan.assignments.length||U.validateDraft(draft).some(x=>x.length))throw Error('导入文件与当前账号、课型或日期不匹配，请重新生成。');
 const closed=new Set(ctx.scores.map(s=>s.classId));
 for(const x of ctx.tasks)if(['pending','started','done'].includes(x.status))closed.add(x.class_id);
 for(const row of draft){
  const course=row.course;
  if(!D.valid(course)||closed.has(course.class_id))throw Error('课堂 '+course.class_id+' 已分配、已评或字段异常，请重新生成。');
  const linked=plan.assignments.find(a=>a.course.class_id===course.class_id);
  for(const key of linked?.fixIds||[]){
   const f=ctx.fixes.find(f=>f.id===key);if(!f||!E.fixEligible(course,f))throw Error('复测条件已变更，请重新生成。');
  }
 }
 if(ctx.tasks.some(t=>t.label===plan.label)||plan.batchId)throw Error('已存在同名批次，请核实平台记录，避免重复发布。');
 const p_due=plan.kind==='extra'?U.parseDeadline(plan.due):null;
 if(plan.kind==='extra'&&!p_due)throw Error('请填写临时任务截止时间。');
 return {p_label:plan.label,p_kind:plan.kind,p_due,p_rows:draft.map(({course,assigned_to})=>({course,assigned_to}))};
}
async function publish(c,api,p,ask){
 if(!c.valid())throw Error('会话已变更');
 await D.read(api,c,c.valid);
 if(p.day!==c.today)throw Error('此规划日期与北京当天不同。请用当日批次重新生成，平台不支持定时发布。');
 const params=adjudicate(c,p),result=await api.API.previewScoringBatch(params);
 if(!c.valid()||result?.count!==params.p_rows.length||!Number.isInteger(result.weekly_expiring))throw Error('平台预检结果有变，请刷新核对');
 const people=uniq(params.p_rows.map(a=>a.assigned_to)).map(id=>c.who(id)+' '+count(params.p_rows,a=>a.assigned_to===id)+' 节');
 if(!ask([p.label+' · '+(p.kind==='weekly'?'每周固定':'临时追加'),people.join('，'),'本次 '+result.count+' 节，其中体验课 '+count(p.assignments,trial)+' 节。','将使 '+result.weekly_expiring+' 节旧固定任务失效。','确认现在发布到 TQA V2.1？'].join('\n')))return null;
 if(!c.valid())throw Error('会话已变更');
 const done=await api.API.publishScoringBatch({...params,p_expected_weekly:result.current_weekly_batch||null});
 p.batchId=done.batch_id;p.publishedCount=done.count;
 return done;
}
function render(el,c,opts={},api){
 const e=c.esc,def=c.defaults||{},day=opts.day||c.today,week=c.weekly[day]||{};
 const init=Object.assign({total:70,reviewers:[]},def,week);
 const scheduled=typeof week.trialCount==='number',cc=opts.lesson_type&&opts.lesson_type!=='TRIAL'?opts.lesson_type:'';
 const formalGroups=uniq(c.pool.filter(x=>x.type==='正式课').map(x=>x.level+'|'+x.lesson_type)).sort();
 const vals=k=>uniq(c.pool.map(x=>x[k]).filter(Boolean)).sort();
 const input=(id,title,v='',type='text',attr='')=>`<label>${e(title)}<input id="pa-${id}" type="${type}" value="${e(v??'')}" ${attr}></label>`;
 const qty=(id,title,v='',attr='')=>input(id,title,v,'number','min="0" max="2000" step="1" '+attr);
 const select=(id,label,items,current)=>`<label>${e(label)}<select id="pa-${id}">${items.map(([k,v])=>`<option value="${e(k)}" ${k===current?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
 const list=(id,label,vs,settings)=>`<div><b>${label}</b><div class="tp-checks">${vs.map(v=>`<label><input type="checkbox" name="pa-${id}" value="${e(v)}" ${settings?.includes(v)?'checked':''}>${e(v)}</label>`).join('')||'—'}</div></div>`;
 const dl=new Date(day+'T00:00Z');dl.setUTCDate(dl.getUTCDate()+7);
 const recent=opts.lesson||opts.lesson_type?{}:c.imports?.at(-1)||{};
 const invalid=!c.pool.length||!c.members.length;
 const history=c.plans.slice().reverse();
 el.innerHTML=`<div class="tp-card"><div class="tp-row"><h2>本次看课安排</h2><span class="tp-badge">仅生成草稿，发布前另行确认</span></div>
 ${invalid?'<p class="tp-warn">'+(!c.pool.length?'请先在「完课池」导入抽样表。':'当前没有可分配的常规打分人。')+'</p>':''}
 <details><summary>用一句话填入常用配额</summary><div class="tp-row"><input id="pa-text" style="flex:1;min-width:200px" placeholder="共70节，姓名甲40节，姓名乙30节，体验课60%，复测5节"><button id="pa-recognize" class="tp-btn" type="button">填入表单</button></div>
 <div id="pa-hint" class="tp-note">支持姓名与课量、总量、体验课占比或节数和复测量。国家、时间、课型等请在下方选择。</div></details>
 <div class="tp-grid">${input('day','批次日期 · 北京时间',day,'date')}${select('kind','发布类型',[['weekly','每周固定'],['extra','临时追加']],'weekly')}${qty('total','任务总量',init.total)}${input('due','追加截止时间 · 北京时间',dl.toISOString().slice(0,10)+'T14:00','datetime-local')}</div>
 <div class="tp-grid">${c.members.map((m,i)=>qty('review'+i,m.name||m.email,init.reviewers?.find(r=>r.user_id===m.user_id)?.count||0)).join('')}</div>
 <div class="tp-row">${select('split','体验课分配',[['auto','按筛后可选比例'],['percent','指定占比 %'],['count','指定节数']],scheduled?'count':def.mode||'auto')}
 ${input('amount','体验课占比或节数',scheduled?week.trialCount:def.amount??60,'number','min="0" step="any"')}
 ${qty('retest','正式课复测参考量','','placeholder="默认 20%"')}<strong id="pa-stat"></strong></div>
 <div class="tp-tip" id="pa-pool"></div></div>
 <div class="tp-card"><h3>筛选条件</h3>
 <p class="tp-note">日期以北京时间为准。默认取最近导入的日期范围，定向复查和补看默认在全池查找。清空日期可扩大范围。限定到时分会排除边界日缺少时间的课堂。</p>
 <div class="tp-grid">${input('from','最早完课（含）',recent.first||'','date')}${input('fromTime','起始时间（可空）','','time')}${input('to','最晚完课（含）',recent.last||'','date')}${input('toTime','结束时间（可空）','','time')}</div>
 <div class="tp-grid">${input('must','必选 Lesson ID',opts.lesson||'','text','placeholder="多个用逗号隔开"')}${input('except','排除 Lesson ID')}${select('camera','摄像头',[['','不限'],['开','仅开启'],['未开','仅关闭'],['prefer','优先开启']],def.camera)}
 <label class="tp-inline"><input type="checkbox" id="pa-new" ${def.newVersion?'checked':''}>优先同一课的高版本号</label></div>
 ${opts.fixId?'<p class="tp-tip">已指定问题复测，将核对优化日期与版本。无符合条件的课堂时不会换成旧版本。</p>':''}
 <details class="tp-fold"><summary>国家、版本与老师 · 不勾选表示不限</summary>
 ${list('countries','只选以下国家或地区',vals('country'),def.countries)}
 <div class="tp-grid">${input('exclude','排除国家代码',def.excludeCountries?.join(','))}${input('countryMin','各国最低节数','','text','placeholder="HK=5, VN=3"')}</div>
 ${list('versions','课程版本号',vals('course_version'),def.versions)}${list('teachers','老师',vals('teacher'),def.teachers)}</details>
 <details class="tp-fold" ${cc?'open':''}><summary>正式课类型与最低课量</summary><p class="tp-note">勾选后仅从选中的级别与课型中选。只填写最低节数则允许补入其他课型。全部留空时执行月度计划。</p>
 <div class="tp-grid">${levels.map(l=>`<div class="tp-sub"><b>${l}</b>${formalGroups.map((g,i)=>{const [level,t]=g.split('|'); if(l!==level)return '';return `<div class="tp-type"><label><input id="pa-type${i}" type="checkbox">${e(t)}</label><input type="number" min="0" aria-label="${e(g)} 最低课量" placeholder="最低" id="pa-min${i}" value="${cc===t&&opts.level===l?'1':''}"></div>`}).join('')}</div>`).join('')}</div></details>
 <details class="tp-fold"><summary>指定 Lv1–Lv6 分配节数</summary>
 ${['trial','formal'].map((k,j)=>`<h4>${j?'正式课 · 默认按覆盖目标':'体验课 · 默认逐级递减'}</h4><div class="tp-six">${levels.map((v,i)=>qty(k+i,v)).join('')}</div>`).join('')}<p class="tp-note">同一行全空即为自动。填入后该行空白按 0 处理。</p></details>
 <div class="tp-row"><button id="pa-create" class="tp-btn primary" ${invalid?'disabled':''}>生成并校验分配</button><button id="pa-default" class="tp-btn">保存常用条件</button>
 <button id="pa-clear" class="tp-btn">清除常用条件</button></div><div id="pa-info" role="status"></div></div>
 <div id="pa-result"></div>
 <div class="tp-card"><h3>已保存的分配方案</h3><p class="tp-note">仅平台实际成功下发的任务计入批次执行。手动导入后请使用相同批次名，便于关联抽样目的。</p>
 ${history.length?`<div class="tp-table"><table><thead><tr><th>批次名</th><th>计划日</th><th>课量</th><th>平台记录</th><th></th></tr></thead><tbody>${history.map((p,i)=>`<tr><td>${e(p.label)}</td><td>${e(p.day)}</td><td>${p.assignments.length}</td><td>${c.tasks.some(t=>t.label===p.label||p.batchId&&t.batch_id===p.batchId)?'有同名或关联批次':'尚未匹配'}</td><td><button class="tp-btn" data-draft="${i}">查看</button></td></tr>`).join('')}</tbody></table></div>`:'暂无草稿'}</div>`;
 const $=s=>el.querySelector('#pa-'+s),v=s=>$(s).value.trim(),checked=k=>[...el.querySelectorAll('[name="pa-'+k+'"]')].filter(q=>q.checked).map(q=>q.value);
 const status=m=>{$('info').className='tp-warn';$('info').textContent=m};
 const fields=['trial','formal'];
 function get(){
  const o={kind:v('kind'),day:v('day'),total:+v('total'),target:c.target,reviewers:c.members.map((m,i)=>({user_id:m.user_id,count:+v('review'+i)})).filter(q=>q.count!==0),
   countries:checked('countries'),teachers:checked('teachers'),versions:checked('versions'),camera:v('camera'),newVersion:$('new').checked,
   excludeCountries:split(v('exclude')),requiredLessons:split(v('must')),excludeLessons:split(v('except')),requirements:[],regularTypes:[],fixId:opts.fixId||''};
  for(const k of ['from','to'])o[k]=v(k)+(v(k+'Time')?' '+v(k+'Time'):'');
  fields.forEach(k=>{const a=levels.map((_,i)=>v(k+i));o[k+'Levels']=a.some(Boolean)?a.map(Number):null});
  formalGroups.forEach((g,i)=>{
   const [level,lesson_type]=g.split('|');if($('type'+i).checked)o.regularTypes.push(g);
   if(v('min'+i))o.requirements.push({level,lesson_type,count:+v('min'+i)});
  });
  const data=E.inspectPool(c,o),t=data.trial.length,f=data.formal.length,pct=t+f?t/(t+f):0;
  const mode=v('split'),num=+v('amount');
  o.trialCount=mode==='count'?num:Math.round(o.total*(mode==='percent'?num/100:pct));
  if(v('retest')!=='')o.retestCount=+v('retest');
  $('amount').disabled=mode==='auto';$('due').disabled=o.kind!=='extra';
  const assigned=o.reviewers.reduce((n,r)=>n+r.count,0);
  $('stat').textContent='已分 '+assigned+' / '+o.total+'　'+(o.total===assigned?'✓':'请核对配额');
  $('pool').textContent='可选体验课 '+t+' 节、正式课 '+f+' 节　·　体验课占 '+(100*pct).toFixed(1)+'%　｜　本批体验课 '+o.trialCount+' 节、正式课 '+(o.total-o.trialCount)+' 节。';
  return o;
 }
 $('recognize').onclick=()=>{
  const o=parameters(v('text'),c.members);
  if(o.total)$('total').value=o.total;
  if(o.reviewers)c.members.forEach((m,i)=>$('review'+i).value=o.reviewers.find(r=>r.user_id===m.user_id)?.count||0);
  if(o.kind)$('kind').value=o.kind;
  if(o.trialCount!=null||o.percent!=null){$('split').value=o.trialCount!=null?'count':'percent';$('amount').value=o.trialCount??o.percent}
  if(o.retestCount!=null)$('retest').value=o.retestCount;
  if(o.trialLevels)o.trialLevels.forEach((n,i)=>$('trial'+i).value=n);
  $('hint').textContent='已识别 '+(o.reviewers?.length||0)+' 位打分人。只更新已识别的常用配额，请核对下方条件。';get();
 };
 el.querySelectorAll('input,select').forEach(q=>{q.onchange=get});
 $('default').onclick=async()=>{
  const o=get();
  const {total,reviewers,camera,newVersion,countries,versions,teachers,excludeCountries}=o;
  c.defaults={total,reviewers,camera,newVersion,countries,versions,teachers,excludeCountries,mode:v('split'),amount:v('amount')};
  await c.save();c.notify('已保存配额、比例、国家、版本、老师和摄像头设置');
 };
 $('clear').onclick=async()=>{c.defaults={};await c.save();c.goto('assign')};
 $('create').onclick=async()=>{
  const btn=$('create');btn.disabled=true;$('info').textContent='';$('info').className='';$('result').textContent='';
  try{
   const o=get();if(v('split')!=='auto'&&(!v('amount')||+v('amount')<0||v('split')==='percent'&&+v('amount')>100))throw Error('请核对体验课数量或占比。');
   if(o.kind==='extra'&&!U.parseDeadline(v('due')))throw Error('请填写临时任务截止时间');
   if(!o.day)throw Error('请选择批次日期');
   if(cc&&!formalGroups.includes(opts.level+'|'+cc))throw Error('当前课程池没有要补看的课型，请先补充完课池。');
   o.countryMin={};
   for(const item of split(v('countryMin'))){
    const pair=item.match(/^([A-Za-z]{2,4})[=:：](\d+)$/);
    if(!pair)throw Error('请按 HK=5, VN=3 填写国家最低节数');
    o.countryMin[pair[1].toUpperCase()]=+pair[2];
   }
   const cal=root.TQACalendar.schedule({...c,month:o.day.slice(0,7),prev:D.monthShift(o.day.slice(0,7))});
   o.scheduledKeys=cal.rounds.find(r=>r.day===o.day)?.items.map(x=>x.key)||[];
   const result=E.generate(c,o);
   if(result.errors.length)throw Error(result.errors.join('　'));
   let seq=1;
   const label=()=>o.day+' 看课'+(o.kind==='weekly'?'':' · 追加')+(seq>1?' · '+String(seq).padStart(2,'0'):'');
   while(c.plans.some(p=>p.day===o.day&&p.seq===seq)||c.tasks.some(t=>t.label===label()))seq++;
   const plan={id:crypto.randomUUID(),day:o.day,label:label(),kind:o.kind,due:v('due'),seq,options:o,assignments:result.assignments,warnings:result.warnings};
   adjudicate(c,plan);c.plans.push(plan);
   await c.save();show(plan);
  }catch(err){status(err.message)}finally{btn.disabled=false}
 };
 get();
 function show(p){
  const a=p.assignments,formal=a.filter(x=>!trial(x)),K=(label,val)=>`<div class="tp-kpi"><small>${label}</small><strong>${val}</strong></div>`;
  const known=c.tasks.some(t=>p.batchId&&p.batchId===t.batch_id||p.label===t.label);
  const summary=uniq(a.map(x=>x.assigned_to)).map(id=>{
   const part=a.filter(x=>x.assigned_to===id),t=count(part,trial);
   return `<tr><td>${e(c.who(id))}</td><td>${part.length}</td><td>${t}</td><td>${part.length-t}</td>${levels.map(l=>'<td>'+count(part,x=>x.course.level===l)+'</td>').join('')}</tr>`
  }).join('');
  const box=$('result');box.innerHTML=`<div class="tp-card"><div class="tp-row"><h2>${e(p.label)}</h2><span class="tp-badge">${known?'平台有同名或关联记录':'规划快照 · 尚未匹配平台'}</span></div>
   <p class="tp-note">以下为已保存的独立方案，上方调整后请重新生成。导入时请使用此批次名。${p.kind==='extra'?'追加截止 '+e(p.due):'固定批次将在下次固定发布时结束。'}</p>
   <div class="tp-kpis">${K('总量',a.length)+K('体验课',a.length-formal.length)+K('正式课',formal.length)+K('正式课 ID',uniq(formal.map(x=>x.course.lesson)).length)+K('问题复测',count(a,x=>!!x.fixIds?.length))}</div>
   <div class="tp-table"><table><thead><tr><th>打分人</th><th>合计</th><th>体验</th><th>正式</th>${levels.map(l=>'<th>'+l+'</th>').join('')}</tr></thead><tbody>${summary}</tbody></table></div>
   ${(p.warnings||[]).length?'<div class="tp-warn">'+p.warnings.map(z=>'<p>'+e(z)+'</p>').join('')+'</div>':''}
   <div class="tp-row"><button class="tp-btn primary" id="pa-file">下载发布 Excel</button><button class="tp-btn" id="pa-review">下载管理员规划表</button>
    <button class="tp-btn" id="pa-publish" ${known||p.batchId||p.day!==c.today?'disabled':''}>平台预检与确认发布</button></div>
   <p class="tp-note">直接发布仅适用于当日未发布方案。人工上传或确认发布任选一种。两种导出均不会发布任务。</p>
   <div role="status" id="pa-notice"></div>
   <details><summary>逐课核对 · ${a.length} 节</summary><div class="tp-table"><table><thead><tr><th>打分人</th><th>级别</th><th>课程类型</th><th>Lesson ID</th><th>Class ID</th><th>完课时间</th><th>国家</th><th>版本</th><th>老师</th><th>目的</th></tr></thead>
   <tbody>${a.map(x=>{const r=x.course;return '<tr>'+[c.who(x.assigned_to),r.level,r.lesson_type,r.lesson,r.class_id,r.completed_at||r.completion_date,r.country,r.course_version,r.teacher,x.tags.join('、')].map(z=>'<td>'+e(z)+'</td>').join('')+'</tr>'}).join('')}</tbody></table></div></details></div>`;
  const button=$('publish'),message=$('notice');
  for(const [i,k]of [['file','import'],['review','plan']])$(i).onclick=()=>{
   try{message.textContent='已生成 '+X.download(c,p,k)}catch(err){message.textContent=err.message}
  };
  button.onclick=async()=>{
   if(button.disabled||c.publishing)return;
   button.disabled=true;c.publishing=true;message.textContent='正在读取最新数据并预检…';
   try{
    const done=await publish(c,api,p,text=>window.confirm(text));
    if(!done){message.textContent='已取消，未发布任务。';return}
    const text='已发布 '+done.count+' 节，旧任务失效 '+done.weekly_expired+' 节。';
    message.textContent=text;c.notify(text);await c.save();await c.refresh();c.goto('batches');
   }catch(err){message.textContent='请先到任务管理核实平台记录，再决定是否重试。'+(err.message||api.errMsg(err))}
   finally{button.disabled=!!p.batchId;c.publishing=false}
  };
  box.scrollIntoView?.({block:'start'});
 }
 el.querySelectorAll('[data-draft]').forEach(b=>b.onclick=()=>show(history[+b.dataset.draft]));
 const picked=opts.planId&&history.find(p=>p.id===opts.planId);if(picked)show(picked);
}
root.TQAAssign={render,parameters,adjudicate,publish};
})(globalThis);
