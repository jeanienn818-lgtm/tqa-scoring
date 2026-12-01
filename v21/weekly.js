(function(){
'use strict';
window.TQA_WEEKLY={create(ctx){
  const {S,API,today,addDays,esc,fillTeachers,resetForm,checkDup,toast}=ctx;
  const en=window.TQA_I18N?.lang==='en';
  const tr=(zh,english)=>en?english:zh;
  const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6','Lv7','Lv8'];
  const headers=['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接'];
  const $=s=>document.querySelector(s);
  const state={tasks:[],ready:false,error:'',draft:null,scoreMap:new Map()};
  const scorerList=()=>S.members.filter(m=>m.active&&m.user_id&&m.compare_role==='regular');
  const name=id=>scorerList().find(m=>m.user_id===id)?.name||S.members.find(m=>m.user_id===id)?.email||id;
  const currentScore=t=>state.scoreMap.get(t.assigned_to+'|'+t.class_id);
  const pending=t=>!t.cancelled_at&&!currentScore(t);
  const link=u=>/^https?:\/\//i.test(u||'')?u:'';
  const draft=()=>state.draft;

  async function load(){
    if(!API||!S.member) return;
    try{ state.tasks=await API.weeklyTasks();state.ready=true;state.error=''; }
    catch(err){state.ready=false;state.error=err?.message||String(err);state.tasks=[];}
  }
  function clear(){state.tasks=[];state.ready=false;state.error='';state.draft=null;state.scoreMap.clear();}
  function dateValue(v){
    if(Object.prototype.toString.call(v)==='[object Date]'&&!isNaN(v)) return v.toISOString().slice(0,10);
    if(typeof v==='number'&&window.XLSX?.SSF){const d=window.XLSX.SSF.parse_date_code(v);if(d) return `${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`;}
    const m=String(v||'').match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if(!m) return '';
    const y=Number(m[1]),month=Number(m[2]),day=Number(m[3]);
    const check=new Date(Date.UTC(y,month-1,day));
    return check.getUTCFullYear()===y&&check.getUTCMonth()+1===month&&check.getUTCDate()===day
      ?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:'';
  }
  function normalize(raw,rowNumber){
    const v=i=>String(raw[i]??'').trim();
    const type={TRIAL:'体验课',REGULAR:'正式课','体验课':'体验课','正式课':'正式课'}[v(1).toUpperCase()]||v(1);
    const done={'已完课':'完课','完课':'完课','未完课':'未完课'}[v(8)]||v(8);
    const camera={'是':'开','否':'未开','开':'开','未开':'未开'}[v(9)]||v(9);
    return {source_row:rowNumber,completion_date:dateValue(raw[0]),type,level:v(2),lesson:v(3),course_version:v(4),
      class_id:v(5),teacher:v(6),country:v(7),done,camera,url:v(10)};
  }
  function validateRow(r){
    const missing=[];
    if(!r.class_id) missing.push('Class ID');if(!r.lesson) missing.push('Lesson ID');
    if(!levels.includes(r.level)) missing.push(tr('级别','level'));
    if(!['体验课','正式课'].includes(r.type)) missing.push(tr('课程类型','class type'));
    if(!r.teacher) missing.push(tr('老师','teacher'));
    if(!r.country) missing.push(tr('国家','country'));
    if(!['完课','未完课'].includes(r.done)) missing.push(tr('完课状态','completion status'));
    if(r.done==='完课'&&!r.completion_date) missing.push(tr('完课日期','completion date'));
    if(!['开','未开'].includes(r.camera)) missing.push(tr('摄像头状态','camera status'));
    if(!link(r.url)) missing.push(tr('回放链接','recording URL'));
    return missing;
  }
  function ensureXlsx(){
    if(window.XLSX) return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='vendor/xlsx.full.min.js';
      script.onload=()=>window.XLSX?resolve():reject(new Error('Excel reader unavailable'));
      script.onerror=()=>reject(new Error('Excel reader failed to load'));
      document.head.append(script);
    });
  }
  function initialQuotas(){
    const latest=state.tasks.find(t=>!t.cancelled_at)?.batch_id;
    const prior=state.tasks.filter(t=>t.batch_id===latest&&!t.cancelled_at);
    return Object.fromEntries(scorerList().map(m=>{
      const own=prior.filter(t=>t.assigned_to===m.user_id);
      return [m.user_id,{total:own.length,levels:Object.fromEntries(levels.map(l=>[l,own.filter(t=>t.level===l).length]))}];
    }));
  }
  async function readWorkbook(file){
    if(!file) return;
    try{
      await ensureXlsx();
      const wb=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      const data=window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:true,blankrows:true});
      const h=(data[0]||[]).map(x=>String(x).trim());
      const idx=headers.map(x=>h.indexOf(x));
      if(idx.some(i=>i<0)) throw new Error(tr('缺少列：','Missing columns: ')+headers.filter((_,j)=>idx[j]<0).join('、'));
      const rows=[],warnings=[],errors=[],seen=new Map();
      data.slice(1).forEach((line,k)=>{
        if(!line.some(x=>x!==''&&x!=null)) return;
        const r=normalize(idx.map(i=>line[i]),k+2);const bad=validateRow(r);
        if(bad.length){errors.push(`${tr('第','Row ')}${k+2}${tr('行缺少或无效：',': missing or invalid ')}${bad.join('、')}`);return;}
        const prior=seen.get(r.class_id);
        if(prior){
          const same=Object.keys(r).filter(x=>x!=='source_row').every(x=>r[x]===prior[x]);
          (same?warnings:errors).push(`${tr('第','Row ')}${k+2}${tr('行：Class ID ',' : Class ID ')}${r.class_id}${same?tr(' 与前一行完全重复，已跳过',' exactly duplicates an earlier row and was skipped'):tr(' 内容冲突，请修正总表',' conflicts with an earlier row')}`);
          return;
        }
        seen.set(r.class_id,r);rows.push(r);
      });
      if(!rows.length) errors.push(tr('没有可分配的课程','No assignable classes'));
      if(rows.length>500) errors.push(tr('一次最多下发 500 节课','A batch may contain at most 500 classes'));
      state.draft={fileName:file.name,rows,warnings,errors,quotas:initialQuotas(),assignments:[],assignedOn:today(),dueOn:addDays(today(),7),planError:''};
      render();
    }catch(err){toast(err.message||String(err));}
  }
  function activeLevels(){return levels.filter(l=>draft()?.rows.some(r=>r.level===l));}
  function quotaErrors(allowOverlap=false){
    const d=draft(),errors=[];if(!d) return errors;
    const lev=activeLevels();let total=0;
    for(const [uid,q] of Object.entries(d.quotas)){
      if(!scorerList().some(m=>m.user_id===uid)) continue;
      const byLevel=levels.reduce((n,l)=>n+(Number(q.levels[l])||0),0);
      if(!Number.isInteger(Number(q.total))||Number(q.total)<0||levels.some(l=>!Number.isInteger(Number(q.levels[l]||0))||Number(q.levels[l]||0)<0)) errors.push(`${name(uid)}：${tr('配额须为非负整数','quotas must be nonnegative integers')}`);
      if(Number(q.total)!==byLevel) errors.push(`${name(uid)}：${tr('总节数与各级别之和不一致','total differs from level quotas')}`);
      if(levels.some(l=>Number(q.levels[l])>0&&!lev.includes(l))) errors.push(`${name(uid)}：${tr('选择了总表中没有的级别','selected a level absent from the upload')}`);
      total+=Number(q.total)||0;
    }
    if(!total) errors.push(tr('请至少分配一节课','Assign at least one class'));
    if(total>500) errors.push(tr('一次最多下发 500 项任务','A batch may contain at most 500 assignments'));
    if(!allowOverlap&&total>d.rows.length) errors.push(tr('配额总数超过可用课程数','Total quotas exceed available classes'));
    for(const l of lev){
      const want=Object.values(d.quotas).reduce((n,q)=>n+(Number(q.levels[l])||0),0);
      const have=d.rows.filter(r=>r.level===l).length;
      if(!allowOverlap&&want>have) errors.push(`${l}：${tr('需要','need ')} ${want}，${tr('仅有','available ')} ${have}`);
    }
    if(!d.assignedOn||!d.dueOn||d.dueOn<=d.assignedOn) errors.push(tr('截止日期必须晚于下发日期','Due date must follow assignment date'));
    return errors;
  }
  function unavailable(uid,row){
    return S.all.some(r=>r.user_id===uid&&r.classId===row.class_id&&r.rubric==='V2.1')||
      state.tasks.some(t=>t.assigned_to===uid&&t.class_id===row.class_id&&pending(t));
  }
  function generate(){
    const d=draft();if(!d) return;
    d.planError='';d.assignments=[];
    const errs=d.errors.concat(quotaErrors());if(errs.length){d.planError=errs[0];render();return;}
    const scored=new Set(S.all.filter(r=>r.rubric==='V2.1').map(r=>r.user_id+'|'+r.classId));
    const blocked=new Set(scored);
    state.tasks.filter(t=>!t.cancelled_at).forEach(t=>{const key=t.assigned_to+'|'+t.class_id;if(!scored.has(key)) blocked.add(key);});
    for(const l of activeLevels()){
      const pool=d.rows.map((r,i)=>({r,i})).filter(x=>x.r.level===l);
      const left=Object.fromEntries(Object.entries(d.quotas).map(([uid,q])=>[uid,Number(q.levels[l])||0]));
      const slots=[];
      while(Object.values(left).some(n=>n>0)) for(const uid of Object.keys(left)) if(left[uid]>0){slots.push(uid);left[uid]--;}
      const choices=Object.fromEntries(Object.keys(left).map(uid=>[uid,pool.filter(x=>!blocked.has(uid+'|'+x.r.class_id)).map(x=>x.i)]));
      const assigned=new Map();
      const place=(slot,seen)=>{
        for(const rowIndex of choices[slots[slot]]){
          if(seen.has(rowIndex)) continue;
          seen.add(rowIndex);
          if(!assigned.has(rowIndex)||place(assigned.get(rowIndex),seen)){assigned.set(rowIndex,slot);return true;}
        }
        return false;
      };
      for(let i=0;i<slots.length;i++) if(!place(i,new Set())){
        d.assignments=[];d.planError=`${l}：${tr('现有课程无法满足全部配额，请调整数量或人工换课','available classes cannot satisfy all quotas; adjust counts or class choices')}`;render();return;
      }
      for(const [rowIndex,slot] of assigned) d.assignments.push({rowIndex,assignedTo:slots[slot]});
    }
    d.assignments.sort((a,b)=>a.rowIndex-b.rowIndex);
    render();
  }
  function assignmentErrors(){
    const d=draft(),errors=quotaErrors(true),counts={},seen=new Set();
    for(const a of d.assignments){
      const r=d.rows[a.rowIndex];
      if(!r||!a.assignedTo||!scorerList().some(m=>m.user_id===a.assignedTo)) {errors.push(tr('有任务尚未选择打分人','An assignment has no scorer'));continue;}
      const key=a.assignedTo+'|'+r.class_id;
      if(seen.has(key)) errors.push(`${name(a.assignedTo)} · Class ${r.class_id}：${tr('重复分配','duplicate assignment')}`);
      seen.add(key);
      if(unavailable(a.assignedTo,r)) errors.push(`${name(a.assignedTo)} · Class ${r.class_id}：${tr('已有打分或待办','already scored or pending')}`);
      const c=counts[a.assignedTo]||(counts[a.assignedTo]={});c[r.level]=(c[r.level]||0)+1;
    }
    for(const [uid,q] of Object.entries(d.quotas)) for(const l of levels)
      if((counts[uid]?.[l]||0)!==(Number(q.levels[l])||0)) errors.push(`${name(uid)} · ${l}：${tr('预览数与配额不一致','preview count differs from quota')}`);
    return errors;
  }
  async function publish(){
    const d=draft();if(!d||!d.assignments.length) return;
    const errors=d.errors.concat(assignmentErrors());
    if(errors.length){d.planError=errors[0];render();return;}
    const button=$('#weeklyPublish');button.disabled=true;
    try{
      const tasks=d.assignments.map(a=>({...d.rows[a.rowIndex],assigned_to:a.assignedTo}));
      await API.publishWeekly(d.assignedOn,d.dueOn,tasks);
      state.draft=null;await load();render();toast(tr('任务已下发','Assignments published'));
    }catch(err){toast(err.message||String(err));button.disabled=false;}
  }
  function taskHtml(t,admin){
    const done=currentScore(t),late=pending(t)&&t.weekly_batches_v21?.due_on<today();
    const due=t.weekly_batches_v21?.due_on||'';const u=link(t.url);
    return `<div class="task"><div><div class="meta"><b>Class ${esc(t.class_id)}</b><span>Lesson ${esc(t.lesson)}</span><span>${esc(t.level)} · ${esc(t.type)}</span><span>${esc(t.teacher||'—')}</span>${admin?`<span>${esc(name(t.assigned_to))}</span>`:''}${t.completion_date?`<span>${tr('完课日期','Completed')} ${esc(t.completion_date)}</span>`:''}${u?`<a href="${esc(u)}" target="_blank" rel="noopener">${tr('打开回放','Open recording')}</a>`:''}</div><div class="sub">${tr('截止','Due')} ${esc(due)} · ${done?tr('已完成','Completed'):late?tr('已逾期','Overdue'):tr('待打分','Pending')}</div></div><div class="row">${!done&&!t.cancelled_at&&!admin?`<button type="button" class="btn sm primary" data-weekly-start="${esc(t.id)}">${tr('开始打分','Start scoring')}</button>`:''}${admin&&!done&&!t.cancelled_at?`<button type="button" class="btn sm" data-weekly-cancel="${esc(t.id)}">${tr('撤回','Withdraw')}</button>`:''}</div></div>`;
  }
  function adminHtml(){
    const d=draft(),lev=d?activeLevels():[];
    let h=`<div class="card"><h2>${tr('上传并分配本周课程','Upload and assign this week’s classes')}</h2><p class="hint">${tr('上传含课程信息与回放链接的 Excel 总表；下发前可预览和调整。','Upload an Excel master list with class details and replay links. Review assignments before publishing.')}</p><div class="row"><input type="file" id="weeklyFile" accept=".xlsx,.xls,.csv" aria-label="${tr('上传课程总表','Upload master list')}"></div>`;
    if(d){
      const counts=lev.map(l=>`${l} ${d.rows.filter(r=>r.level===l).length}`).join(' · ');
      h+=`<p>${esc(d.fileName)} · ${d.rows.length} ${tr('节可分配课程','assignable classes')} · ${esc(counts)}</p>`;
      if(d.warnings.length) h+=`<div class="notice">${d.warnings.map(esc).join('<br>')}</div>`;
      if(d.errors.length) h+=`<div class="notice">${d.errors.map(esc).join('<br>')}</div>`;
      h+=`<div class="row"><label>${tr('下发日期','Assignment date')} <input type="date" id="weeklyAssigned" value="${esc(d.assignedOn)}"></label><label>${tr('截止日期','Due date')} <input type="date" id="weeklyDue" value="${esc(d.dueOn)}"></label></div>`;
      h+=`<div class="tbl weekly-quota"><table><thead><tr><th>${tr('打分人','Scorer')}</th><th>${tr('总节数','Total')}</th>${lev.map(l=>`<th>${l}<small> / ${d.rows.filter(r=>r.level===l).length}</small></th>`).join('')}</tr></thead><tbody>${scorerList().map(m=>{const q=d.quotas[m.user_id]||{total:0,levels:{}};return `<tr data-quota-uid="${esc(m.user_id)}"><td>${esc(m.name||m.email)}</td><td><input type="number" min="0" max="500" data-quota-total value="${q.total}" aria-label="${esc(m.name||m.email)} total"></td>${lev.map(l=>`<td><input type="number" min="0" max="500" data-quota-level="${l}" value="${q.levels[l]||0}" aria-label="${esc(m.name||m.email)} ${l}"></td>`).join('')}</tr>`;}).join('')}</tbody></table></div>`;
      h+=`<div class="row"><button type="button" class="btn" id="weeklyGenerate">${tr('生成分配预览','Generate preview')}</button><span class="hint">${tr('每人总节数须等于各级别节数之和。','Each total must equal the sum of its level quotas.')}</span></div>`;
      if(d.planError) h+=`<div class="notice">${esc(d.planError)}</div>`;
      if(d.assignments.length){
        const used=new Set(d.assignments.map(a=>a.rowIndex)).size;
        h+=`<h3>${tr('分配预览','Assignment preview')} · ${d.assignments.length} ${tr('项任务','tasks')} · ${d.rows.length-used} ${tr('节未下发','classes unassigned')}</h3><div class="tbl"><table><thead><tr><th>Class ID</th><th>Lesson</th><th>${tr('级别','Level')}</th><th>${tr('老师','Teacher')}</th><th>${tr('打分人','Scorer')}</th><th></th></tr></thead><tbody>${d.assignments.map((a,i)=>{const r=d.rows[a.rowIndex];return `<tr><td>${esc(r.class_id)}</td><td>${esc(r.lesson)}</td><td>${esc(r.level)}</td><td>${esc(r.teacher)}</td><td><select data-weekly-assign="${i}"><option value="">${tr('选打分人','Select scorer')}</option>${scorerList().map(m=>`<option value="${esc(m.user_id)}" ${a.assignedTo===m.user_id?'selected':''}>${esc(m.name||m.email)}</option>`).join('')}</select></td><td><button type="button" class="btn sm" data-weekly-copy="${i}">${tr('复制给另一人','Copy to another scorer')}</button></td></tr>`;}).join('')}</tbody></table></div>`;
        h+=`<div class="row"><button type="button" class="btn primary" id="weeklyPublish">${tr('确认下发','Publish assignments')}</button><span class="hint">${tr('复制同一课程时，请相应调整级别配额。','If you copy a class, adjust the level quotas accordingly.')}</span></div>`;
      }
    }
    return h+'</div>';
  }
  function render(){
    const box=$('#weeklyBody');if(!box||!S.member) return;
    state.scoreMap=new Map((S.isAdmin?S.all:S.mine).filter(r=>r.rubric==='V2.1').map(r=>[r.user_id+'|'+r.classId,r]));
    if(!state.ready){box.innerHTML=`<div class="notice">${tr('任务功能暂不可用，请联系管理员检查数据库更新。','Assignments are unavailable. Ask an administrator to check the database update.')} ${S.isAdmin?esc(state.error):''}</div>`;return;}
    const mine=state.tasks.filter(t=>!t.cancelled_at&&t.assigned_to===S.uid),open=mine.filter(pending),done=mine.filter(t=>!!currentScore(t));
    let h=`<div class="kpis"><div class="kpi"><span class="v">${open.length}</span><span class="l">${tr('待打分','Pending')}</span></div><div class="kpi"><span class="v">${open.filter(t=>t.weekly_batches_v21?.due_on<today()).length}</span><span class="l">${tr('已逾期','Overdue')}</span></div><div class="kpi"><span class="v">${done.length}</span><span class="l">${tr('已完成','Completed')}</span></div></div>`;
    if(S.isAdmin) h+=adminHtml();
    h+=`<div class="card"><h2>${tr('我的待打分任务','My pending classes')}</h2>${open.length?open.sort((a,b)=>(a.weekly_batches_v21?.due_on||'').localeCompare(b.weekly_batches_v21?.due_on||'')).map(t=>taskHtml(t,false)).join(''):`<div class="empty">${tr('暂无待打分课程','No pending classes')}</div>`}</div>`;
    if(done.length) h+=`<div class="card"><h2>${tr('已完成任务','Completed assignments')}</h2>${done.slice().sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||'')).slice(0,30).map(t=>taskHtml(t,false)).join('')}</div>`;
    if(S.isAdmin){const active=state.tasks.filter(t=>!t.cancelled_at);h+=`<div class="card"><h2>${tr('已下发任务','Published assignments')} · ${active.length}</h2>${active.slice().sort((a,b)=>(b.created_at||'').localeCompare(a.created_at||'')).slice(0,100).map(t=>taskHtml(t,true)).join('')||`<div class="empty">${tr('尚未下发课程','No assignments published')}</div>`}</div>`;}
    box.innerHTML=h;
    const file=$('#weeklyFile');if(file) file.onchange=e=>readWorkbook(e.target.files[0]);
    const assigned=$('#weeklyAssigned');if(assigned) assigned.onchange=()=>{draft().assignedOn=assigned.value;};
    const due=$('#weeklyDue');if(due) due.onchange=()=>{draft().dueOn=due.value;};
    box.querySelectorAll('[data-quota-uid]').forEach(row=>row.onchange=e=>{
      const q=draft().quotas[row.dataset.quotaUid],input=e.target;
      if(input.matches('[data-quota-total]')) q.total=Number(input.value)||0;
      else if(input.matches('[data-quota-level]')) q.levels[input.dataset.quotaLevel]=Number(input.value)||0;
    });
    const generateBtn=$('#weeklyGenerate');if(generateBtn) generateBtn.onclick=generate;
    box.querySelectorAll('[data-weekly-assign]').forEach(sel=>sel.onchange=()=>{draft().assignments[Number(sel.dataset.weeklyAssign)].assignedTo=sel.value;});
    box.querySelectorAll('[data-weekly-copy]').forEach(btn=>btn.onclick=()=>{const a=draft().assignments[Number(btn.dataset.weeklyCopy)];draft().assignments.push({rowIndex:a.rowIndex,assignedTo:''});render();});
    const publishBtn=$('#weeklyPublish');if(publishBtn) publishBtn.onclick=publish;
    box.querySelectorAll('[data-weekly-start]').forEach(btn=>btn.onclick=()=>start(state.tasks.find(t=>t.id===btn.dataset.weeklyStart)));
    box.querySelectorAll('[data-weekly-cancel]').forEach(btn=>btn.onclick=async()=>{
      btn.disabled=true;try{await API.cancelWeekly(btn.dataset.weeklyCancel);await load();render();toast(tr('任务已撤回','Assignment withdrawn'));}
      catch(err){toast(err.message||String(err));btn.disabled=false;}
    });
  }
  function start(t){
    if(!t||!pending(t)) return;
    resetForm(false);
    $('#f-date').value=today();$('#f-type').value=t.type;$('#f-level').value=t.level;
    $('#f-lesson').value=t.lesson;$('#f-class').value=t.class_id;$('#f-class').readOnly=true;fillTeachers($('#f-teacher'),t.teacher||'');
    $('#f-country').value=t.country||'';$('#f-done').value=t.done;$('#f-completion-date').value=t.completion_date||'';
    $('#f-version').value=t.course_version||'';$('#f-cam').value=t.camera||'开';$('#f-url').value=t.url||'';
    ctx.syncCompletionDate();S.fromWeekly=t.id;
    const hint=$('#taskHint');hint.hidden=false;hint.textContent=tr('周任务：课程信息已带入。请确认看课日期，观看回放后打分。','Weekly assignment: class details are filled in. Confirm the observation date, watch the recording, and score.');
    checkDup();location.hash='score';window.scrollTo(0,0);
  }
  return {load,render,clear,task:id=>state.tasks.find(t=>t.id===id)};
}};
})();
