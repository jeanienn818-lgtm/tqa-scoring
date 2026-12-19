(function(root){
'use strict';
const D=root.TQAPlanData, tr=root.TQA_TASK_UPGRADE;
const tabs={overview:'月度总览',pool:'完课池',calendar:'发布日历',assign:'智能分配',coverage:'正式课覆盖',trial:'体验课',batches:'批次执行',retest:'补看与复测',trends:'质量趋势'};
const seq=(a,k)=>new Set(a.map(x=>x[k])).size;
function pool(el,c){
 const e=c.esc,within=c.pool.filter(x=>x.completion_date.startsWith(c.month)),formal=within.filter(x=>x.type==='正式课'),n=within.length-formal.length;
 const counts=new Map();
 for(const x of within){const key=x.lesson_type;if(!counts.has(key))counts.set(key,[0,0,0,0,0,0]);counts.get(key)[Number(x.level.slice(2))-1]++}
 const rows=[...counts].sort(([a],[b])=>a===b?0:a==='TRIAL'?-1:b==='TRIAL'?1:a.localeCompare(b));
 el.innerHTML=`<div class="tp-card">
 <div class="tp-row"><h2>导入完课抽样表</h2><span class="tp-badge">按 Class ID 去重</span></div>
 <p class="tp-note">选择一份或多份 Excel / CSV。跨月按完课日分别统计，保留原始时间供筛选。TOPIC 和 onboarding 自动排除。单个文件最多 30,000 行，表头与任务模板前 11 列一致。</p>
 <div class="tp-row"><input type="file" accept=".xlsx,.csv" multiple id="tpFile"><button class="tp-btn primary" id="tpLoad">检查课程池</button></div>
 <div id="tpReport" role="status"></div></div>
 <div class="tp-card"><div class="tp-row"><h2>${e(c.month)}　可观察课程</h2><button class="tp-btn" id="tpStart">安排看课 →</button></div>
 <div class="tp-kpis">${[['当月完课',within.length],['体验课',n],['正式课',formal.length],['正式课级别 × 课型',new Set(formal.map(x=>x.level+'|'+x.lesson_type)).size],['正式课 Lesson ID',seq(formal,'lesson')]].map(([h,v])=>`<div class="tp-kpi"><small>${h}</small><strong>${v}</strong></div>`).join('')}</div>
 <p class="tp-note">本页统计导入的有效课堂，含已下发及已评分的课。生成任务时会再次去重。当前累计保存 ${c.pool.length} 节。</p>
 ${!within.length?'<div class="tp-tip">当前月份没有导入记录，可选择其他月份或添加完课池。</div>':`<div class="tp-table"><table><thead><tr><th>课程类型</th>${[1,2,3,4,5,6].map(i=>'<th>Lv'+i+'</th>').join('')}<th>合计</th></tr></thead><tbody>${rows.map(([k,v])=>`<tr><td>${e(k)}</td>${v.map(q=>'<td>'+ (q||'—')+'</td>').join('')}<td><b>${v.reduce((s,a)=>s+a,0)}</b></td></tr>`).join('')}</tbody></table></div>`}</div>
 <div class="tp-card"><h3>导入记录</h3>${c.imports.slice().reverse().map(x=>`<div><b>${e(x.name)}</b><p class="tp-note">${e(x.day)}　原始 ${e(x.raw)} · 排除 ${e(x.excluded)} · 无效 ${e(x.invalid)} · 重复 ${e(x.duplicates)} · 冲突 ${e(x.conflicts)} · 新增 ${e(x.added)}</p></div>`).join('')||'尚未导入'}</div>
 <details class="tp-card"><summary>规划备份与迁移</summary><p>备份含课堂回放地址、规划及复测记录，仅供当前管理员使用，请妥善保存。恢复备份会替换本账号在此浏览器的规划，不会改动平台任务和评分。</p>
 <div class="tp-row"><button class="tp-btn" id="tpBackup">下载规划备份</button><input type="file" id="tpRestore" accept=".json"><button class="tp-btn" id="tpImport">恢复备份</button></div></details>`;
 const $=k=>el.querySelector('#'+k),report=$('tpReport');
 $('tpStart').onclick=()=>c.goto('assign');
 $('tpLoad').onclick=async()=>{
  const files=Array.from($('tpFile').files||[]);if(!files.length)return c.notify('请先选择文件');
  const b=$('tpLoad');b.disabled=true;report.textContent='检查表头、日期、课型和重复记录…';
  try{
   const sheets=[];
   for(const file of files){
    if(file.size>25*1024*1024)throw Error('单个文件不能超过 25 MB');
    for(const sheet of await tr.readFile(file,true))sheets.push({...sheet,name:file.name+' / '+sheet.name});
   }
   const {rows,report:r}=D.ingest(c.pool,sheets,c.today);
   report.innerHTML=`<div class="tp-tip"><b>共 ${r.raw} 行 · 可新增 ${rows.length} 节</b><p>排除 ${r.excluded} · 无效 ${r.invalid} · 重复 ${r.duplicates} · 冲突 ${r.conflicts}</p>
   ${r.errors.length?'<details><summary>核对未导入行（前 20 条）</summary>'+r.errors.map(x=>'<p>'+e(x)+'</p>').join('')+'</details>':''}
   ${rows.length?'<button class="tp-btn primary" id="tpMerge">合并到课程池</button>':''}</div>`;
   if(rows.length)$('tpMerge').onclick=async ev=>{
    ev.currentTarget.disabled=true;
    try{
     const dates=rows.map(x=>x.completion_date).sort();c.pool=c.pool.concat(rows);c.imports.push({...r,first:dates[0],last:dates.at(-1),name:files.map(x=>x.name).join('、'),day:c.today});
     await c.save();c.notify('已新增 '+rows.length+' 节');await c.refresh();
    }catch(err){c.notify(err.message)}
   };
  }catch(err){report.textContent='请核对文件　'+err.message}finally{b.disabled=false}
 };
 $('tpFile').onchange=()=>{report.textContent=''};
 $('tpBackup').onclick=()=>{
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify({format:'tqa-planner-1',owner:c.uid,data:D.pack(c)})],{type:'application/json'}));
  a.href=url;a.download='TQA_Planning_'+c.today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
 };
 $('tpImport').onclick=async()=>{
  const f=$('tpRestore').files[0];if(!f)return c.notify('请先选择规划备份');
  try{const y=D.restore(JSON.parse(await f.text()),c.uid);
   if(!confirm('使用备份中的 '+y.pool.length+' 节课堂、'+y.plans.length+' 份规划和 '+y.fixes.length+' 项问题记录替换当前浏览器的规划？'))return;
   const revision=c.revision;Object.assign(c,y,{revision});await c.save();await c.refresh();
  }catch(err){c.notify('未完成恢复　'+err.message)}
 };
}
let generation=0,store;
function clear(){
 ++generation;store?.close();store=null;
 const el=document.querySelector('#tqPlan');if(el)el.textContent='';
}
async function open(api){
 clear();
 const {S,toast,esc:e}=api,uid=S.uid,ticket=generation;
 const current=()=>ticket===generation&&uid&&S.isAdmin&&S.uid===uid&&!!S.member;
 if(!current())return;
 const el=document.querySelector('#tqPlan');el.textContent='正在读取任务、常规评分和规划…';
 let active='overview',syncing=false,locked=false;
 const c={...D.empty(),uid,esc:e,day:D.day,notify:t=>{if(current())toast(t)},goto:paint,save,refresh,valid:current};
 let pending=Promise.resolve();
 function save(){
  const action=async()=>{
   if(!current()||locked)throw Error('请重新打开看课规划后重试');
   if(!store){c.notify('规划暂存于本次页面，请下载备份');return}
   try{c.revision=await store.save(c)}
   catch(err){locked=true;failure(err);throw err}
  };
  pending=pending.then(action,action);return pending;
 }
 function failure(err){
  if(!current())return;
  el.innerHTML=`<div class="tp-warn">规划加载或保存失败　${e(err.message||'请检查网络')}<button class="tp-btn" type="button">重新读取</button></div>`;
  el.querySelector('button').onclick=()=>open(api);
 }
 async function refresh(){
  if(!current()||syncing)return;
  syncing=true;
  try{await D.read(api,c,current);if(!current())return;
   if(!c.month)c.month=c.today.slice(0,7);
   paint(active)
  }catch(err){failure(err)}finally{syncing=false}
 }
 function paint(tab,opts={}){
  if(!current()||locked)return;
  if(!Object.hasOwn(tabs,tab))tab='overview';
  active=tab;c.prev=D.monthShift(c.month);
  if(!c.calendars[c.month])c.calendars[c.month]=D.fridays(c.month);
  el.innerHTML=`<div class="tp-head"><div><div class="tp-overline">TQA　/　管理员</div><h1>看课规划与分配</h1></div>
   <div class="tp-row"><label>统计月份 <input type="month" value="${e(c.month)}" id="tpMonth"></label><button class="tp-btn" id="tpRefresh">刷新平台数据</button></div></div>
   <div class="tp-tabs">${Object.entries(tabs).map(([id,t])=>`<button type="button" data-tab="${id}" aria-pressed="${tab===id}">${t}</button>`).join('')}</div>
   ${store?'':'<div class="tp-warn">本浏览器不支持持久保存。请在离开页面前到「完课池」下载备份。</div>'}
   <div class="tp-meta">任务和评分来自平台　·　${e(c.today)} 北京时间　·　课程池、排期、草稿和复测标记保存在当前浏览器的管理员账号下，换设备请先备份。</div>
   <div id="tpContent"></div>`;
  const body=el.querySelector('#tpContent');
  el.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>paint(b.dataset.tab));
  el.querySelector('#tpMonth').onchange=ev=>{if(/^\d{4}-\d\d$/.test(ev.target.value)){c.month=ev.target.value;paint(active)}};
  el.querySelector('#tpRefresh').onclick=ev=>{ev.currentTarget.disabled=true;refresh()};
  try{
   if(tab==='pool')pool(body,c);
   else if(tab==='calendar')root.TQACalendar.render(body,c);
   else if(tab==='assign')root.TQAAssign.render(body,c,opts,api);
   else if(tab==='retest')root.TQARetest.render(body,c,opts);
   else root.TQABoards.render(body,tab,c,opts);
  }catch(err){body.textContent='本页暂时无法显示　'+err.message;console.error(err)}
 }
 try{
  let db;
  try{db=await D.connect(uid)}catch(err){if(!current())return}
  if(!current()){db?.close();return}
  if(db){store=db;Object.assign(c,await store.load())}
  await refresh();
 }catch(err){failure(err)}
}
root.TQAPlanner={open,clear};
})(globalThis);
