/* TQA V2.1 task management & highlights. No secrets, student data or external scripts. */
(function(root){
'use strict';
const normalize = v => String(v??'').trim();
const normKey=v=>normalize(v).toLowerCase().replace(/[\s_\-（）()]/g,'');
const MAX_ROWS=2000;
const aliases={
 class_id:['Class ID','class_id','课堂ID','课程ID'], lesson:['Lesson ID','lesson_id','lesson','课件ID'],
 type:['课程类型','课型','course_type','type','lesson_type'], level:['级别','level'], completion_date:['完课日期','completion_date','完课时间'],
 course_version:['课程版本号','版本号','course_version'], teacher:['老师','teacher'], country:['国家','country'],
 done:['完课状态','done','status'], camera:['摄像头是否打开','摄像头','camera'], url:['回放链接','url','replay_url','recording_url'],
 reviewer:['打分者邮箱','打分者','打分人','reviewer','reviewer_email','assignee','assigned_to','email']
};
const headerKeys=Object.fromEntries(Object.entries(aliases).flatMap(([k,a])=>a.map(v=>[normKey(v),k])));
function dateOnly(v,date1904=false){
 let s=normalize(v),d;
 if(/^\d+(\.\d+)?$/.test(s)&&+s>1000&&+s<100000){d=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Math.floor(+s)*86400000);s=d.toISOString().slice(0,10);}
 else s=s.replace(/\//g,'-').match(/^\d{4}-\d{1,2}-\d{1,2}/)?.[0]||'';
 const a=s.split('-').map(Number);if(a.length!==3||!a.every(Number.isInteger))return '';
 d=new Date(Date.UTC(a[0],a[1]-1,a[2]));return d.getUTCFullYear()===a[0]&&d.getUTCMonth()===a[1]-1&&d.getUTCDate()===a[2]?d.toISOString().slice(0,10):'';
}
function resolveReviewer(v,members){const x=normalize(v).toLowerCase(); if(!x)return null;const matches=members.filter(m=>m.active&&m.user_id&&m.compare_role==='regular'&&[m.user_id,m.email,m.name].some(a=>normalize(a).toLowerCase()===x));return matches.length===1?matches[0].user_id:null;}
function parseRows(rows,members,defaultUser='',date1904=false){
 const first=rows.findIndex(r=>r.some(v=>normalize(v)!==''));if(first<0)throw Error('Empty sheet / 空工作表');
 const headers=rows[first].map(v=>headerKeys[normKey(v)]||'');const required=['class_id','lesson','type','level','completion_date','url','done','camera'];
 if(required.some(k=>!headers.includes(k)))throw Error('Missing headers / 缺少字段: '+required.filter(k=>!headers.includes(k)).join(', '));
 for(const k of Object.keys(aliases))if(headers.filter(h=>h===k).length>1)throw Error('Duplicate header / 重复字段: '+k);
 const out=[];rows.slice(first+1).forEach((raw,j)=>{
  if(!raw.some(v=>normalize(v)!==''))return;
  const r={};headers.forEach((k,i)=>{if(k)r[k]=normalize(raw[i]);});
  const errors=[];const rawType=r.type||'';const trial=/^(trial|体验课|试听课)$/i.test(rawType);const regular=/^(正式课|regular|formal|non[-_ ]?trial)$/i.test(rawType);
  const level=/^(?:lv|l)?([1-8])$/i.exec(r.level||'');const done=/^(已完课|完课|completed|complete|done)$/i.test(r.done||'');
  const yes=/^(是|开|已开|打开|true|yes|1)$/i.test(r.camera||'');const no=/^(否|未开|关闭|false|no|0)$/i.test(r.camera||'');
  const c={class_id:r.class_id||'',lesson:r.lesson||'',type:trial?'体验课':'正式课',lesson_type:trial?'TRIAL':regular?'':rawType,level:level?'Lv'+level[1]:'',completion_date:dateOnly(r.completion_date,date1904),course_version:r.course_version||'',teacher:r.teacher||'',country:r.country||'',done:done?'完课':'',camera:yes?'开':no?'未开':'',url:r.url||''};
  if(!/^[1-9][0-9]*$/.test(c.class_id))errors.push('Class ID');if(!/^\d+$/.test(c.lesson))errors.push('Lesson ID');if(!rawType||/^(topic|onboarding)$/i.test(rawType))errors.push('type');if(!c.level)errors.push('level');if(!c.completion_date)errors.push('completion_date');if(!done)errors.push('done');if(!c.camera)errors.push('camera');if(!/^https?:\/\/[^\s]+$/i.test(c.url))errors.push('url');
  const uid=r.reviewer?resolveReviewer(r.reviewer,members):resolveReviewer(defaultUser,members);
  out.push({course:c,assigned_to:uid||'',originalReviewer:r.reviewer||'',row:first+j+2,errors});
 });if(out.length>MAX_ROWS)throw Error('Too many courses / 超过2000节');return out;
}
function parseCSV(text){const rows=[];let row=[],val='',q=false;for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'&&text[i+1]==='"'){val+='"';i++;}else if(c==='"')q=false;else val+=c;}else if(c==='"'&&val==='')q=true;else if(c===','){row.push(val);val='';}else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(val);rows.push(row);row=[];val='';}else val+=c;}if(q)throw Error('Unclosed CSV quote');if(val||row.length){row.push(val);rows.push(row);}return rows;}
function parseDeadline(v){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))return null;const d=new Date(v+':00+08:00');return Number.isFinite(d.valueOf())?d.toISOString():null;}
const beijingDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function beijingInput(v){if(!v)return '';const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(v));const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;}
function csvCell(x){let v=String(x??'');if(/^[\s]*[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';}
function validateDraft(d){const seen=new Set(),dups=new Set();for(const x of d){const c=x.course.class_id;if(seen.has(c))dups.add(c);seen.add(c);}return d.map(x=>[...x.errors,...(!x.assigned_to?['reviewer']:[]),...(dups.has(x.course.class_id)?['duplicate Class ID']:[])]);}
function cleanHighlights(rows,validRange){const filled=rows.map(x=>({start:normalize(x.start),end:normalize(x.end),text:normalize(x.text)})).filter(x=>x.start||x.end||x.text);if(filled.length>100)throw Error('Maximum 100 highlights / 最多100条高光');for(const [i,x] of filled.entries())if(!x.text||x.text.length>2000||!validRange(x.start,x.end))throw Error(`Highlight ${i+1}: invalid time range or description / 第${i+1}条高光：请填写有效起止时间及描述`);return filled;}

// Minimal OOXML reader: only worksheets/shared strings, no macro execution,
// formulas, external links or remote dependencies. Supports Excel xlsx and CSV.
async function unzipSelected(buffer){
 const u=new Uint8Array(buffer),d=new DataView(buffer),dec=new TextDecoder();if(u.length>25*1024*1024)throw Error('File larger than 25 MB');
 let e=-1;for(let i=u.length-22;i>=Math.max(0,u.length-65557);i--)if(d.getUint32(i,true)===0x06054b50&&i+22+d.getUint16(i+20,true)===u.length){e=i;break;}if(e<0)throw Error('Invalid XLSX ZIP');
 if(d.getUint16(e+4,true)||d.getUint16(e+6,true))throw Error('Multi-disk ZIP unsupported');const count=d.getUint16(e+10,true);let pos=d.getUint32(e+16,true);if(count>1000)throw Error('Too many ZIP entries');
 const entries=new Map();for(let i=0;i<count;i++){
  if(pos+46>u.length||d.getUint32(pos,true)!==0x02014b50)throw Error('Invalid ZIP central directory');
  const flags=d.getUint16(pos+8,true),method=d.getUint16(pos+10,true),compressed=d.getUint32(pos+20,true),size=d.getUint32(pos+24,true),nameLen=d.getUint16(pos+28,true),extra=d.getUint16(pos+30,true),comment=d.getUint16(pos+32,true),offset=d.getUint32(pos+42,true);const name=dec.decode(u.slice(pos+46,pos+46+nameLen));pos+=46+nameLen+extra+comment;
  if(!name.startsWith('xl/')||!(name.endsWith('.xml')||name.endsWith('.rels')))continue;
  if(flags&1||size>32*1024*1024||!([0,8].includes(method)))throw Error('Unsupported or oversized XLSX entry');entries.set(name,{method,compressed,size,offset});
 }
 const read=async name=>{const x=entries.get(name);if(!x)return null;const p=x.offset;if(p+30>u.length||d.getUint32(p,true)!==0x04034b50)throw Error('Invalid ZIP entry');const start=p+30+d.getUint16(p+26,true)+d.getUint16(p+28,true);if(start+x.compressed>u.length)throw Error('Truncated ZIP');let bytes=u.slice(start,start+x.compressed);if(x.method===8){if(typeof DecompressionStream==='undefined')throw Error('Browser does not support XLSX; use CSV');const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let chunks=[],n=0;for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>x.size||n>32*1024*1024){await reader.cancel();throw Error('Invalid XLSX entry size');}chunks.push(value);}bytes=new Uint8Array(n);let k=0;for(const a of chunks){bytes.set(a,k);k+=a.length;}}if(bytes.length!==x.size)throw Error('Invalid XLSX entry size');return dec.decode(bytes);};return {read};
}
function xml(text){if(!text||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Unsupported XML');const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid XLSX XML');return doc;}
const tags=(el,n)=>Array.from(el.getElementsByTagNameNS('*',n));
function safePath(target){if(!target||/^[a-z]+:/i.test(target))throw Error('Invalid worksheet path');let p=target.startsWith('/')?target.slice(1):'xl/'+target;const stack=[];for(const a of p.split('/')){if(a==='..')stack.pop();else if(a&&a!=='.')stack.push(a);}p=stack.join('/');if(!p.startsWith('xl/worksheets/')||!p.endsWith('.xml'))throw Error('Invalid worksheet path');return p;}
function cellCol(ref){const l=/^([A-Z]+)[0-9]+$/i.exec(ref||'')?.[1];if(!l)throw Error('Invalid cell reference');return [...l.toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;}
async function readXlsx(file){const zip=await unzipSelected(await file.arrayBuffer()),book=xml(await zip.read('xl/workbook.xml')),rels=xml(await zip.read('xl/_rels/workbook.xml.rels'));const targets=new Map(tags(rels,'Relationship').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));const ss=await zip.read('xl/sharedStrings.xml');const shared=ss?tags(xml(ss),'si').map(si=>tags(si,'t').map(x=>x.textContent).join('')):[];const date1904=['1','true'].includes(tags(book,'workbookPr')[0]?.getAttribute('date1904'));const sheets=[];let total=0;
 for(const sh of tags(book,'sheet')){if(['hidden','veryHidden'].includes(sh.getAttribute('state')))continue;const rid=sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sh.getAttribute('r:id');const doc=xml(await zip.read(safePath(targets.get(rid))));const rows=[];for(const rn of tags(doc,'row')){const row=[];for(const c of tags(rn,'c')){const col=cellCol(c.getAttribute('r'));if(col>200)continue;const typ=c.getAttribute('t'),v=tags(c,'v')[0]?.textContent??'';let val=typ==='s'?shared[+v]??'':typ==='inlineStr'?tags(c,'t').map(x=>x.textContent).join(''):typ==='b'?(v==='1'?'true':'false'):v;if(tags(c,'f').length&&val)throw Error('Formula cells unsupported; paste values first / 请先将公式转为数值');row[col]=val;}if(row.some(v=>normalize(v)!=='')){rows.push(row);if(++total>MAX_ROWS+30)throw Error('Too many non-empty rows');}}
  if(rows.length)sheets.push({name:sh.getAttribute('name'),rows,date1904});}
 if(!sheets.length)throw Error('No non-empty worksheet');return sheets;
}
async function readFile(file){if(/\.csv$/i.test(file.name))return [{name:file.name,rows:parseCSV((await file.text()).replace(/^\uFEFF/,'')),date1904:false}];if(!/\.xlsx$/i.test(file.name))throw Error('Only .xlsx and .csv supported');return readXlsx(file);}

function create(ctx){
 const {S,API,$,esc,toast,errMsg,LANG,validVideoRange,resetForm,fillTeachers,syncCompletionDate,checkDup,loadData,revName}=ctx;
 const t=(zh,en)=>LANG==='en'?en:zh;const q=(el,id)=>el.querySelector(id);const name=m=>m.name||m.email;const safe=u=>/^https?:\/\//i.test(u||'')?u:'';
 let tasks=[],draft=[],kind='weekly',label='',due='',selected='',filter={status:'all',batch:'',person:''},mineFilter='active',currentTask=null;
 const active=x=>x.status==='pending'||x.status==='started';const roster=()=>S.members.map(m=>m.user_id===S.uid&&S.isAdmin?{...m,compare_role:'regular'}:m).filter(m=>m.active&&m.user_id&&m.compare_role==='regular');
 const options=(id='',blank=true)=> (blank?`<option value="">${t('请选择打分者','Select reviewer')}</option>`:'')+roster().map(m=>`<option value="${esc(m.user_id)}" ${id===m.user_id?'selected':''}>${esc(name(m))} (${esc(m.email)})</option>`).join('');
 const status=x=>({pending:t('待打分','Pending'),started:t('打分中','In progress'),done:t('已完成','Completed'),expired:t('已失效','Expired'),cancelled:t('已撤销','Cancelled')})[x]||x;
 const kindLabel=x=>x==='weekly'?t('每周固定','Weekly'):t('临时追加','Extra');
 const dueLabel=x=>x.expires_at?beijingInput(x.expires_at).replace('T',' ')+' (UTC+8)':t('下批固定任务发布时','On next weekly publication');
 const csv=(filename,headers,rows)=>{if(!S.isAdmin)return;const blob=new Blob(['\uFEFF'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);};
 let ready=false,version=0;
 const setMineFilter=value=>{mineFilter=value;};
 const taskFor=r=>r&&tasks.find(x=>x.score_id===r.id);
 const expiredCount=()=>ready?tasks.filter(x=>x.assigned_to===S.uid&&x.status==='expired').length:'—';
 function canEditScore(r){
   if(!ready||!S.uid||!r||r.user_id!==S.uid||r.rubric!==ctx.RUBRIC||r.archived)return false;
   const x=taskFor(r);
   return !x||x.assigned_to===S.uid&&x.can_edit===true&&x.status==='done';
 }
 async function refreshTasks(){
   const uid=S.uid,token=++version;
   if(!S.member||!uid)return;
   try{
     const d=await API.scoringTasks();
     if(token!==version||S.uid!==uid)return;
     if(!Array.isArray(d?.tasks))throw Error(t('任务暂时无法读取','Cannot read tasks'));
     tasks=d.tasks;ready=true;
   }catch(e){
     if(token!==version||S.uid!==uid)return;
     ready=false;tasks=[];toast(errMsg(e));
   }
 }
 function info(x){
   const c=x.course;
   return `<details class="score-task-info"><summary>${t('课程详情','Lesson details')}</summary>
   <div>Lesson ID ${esc(c.lesson)} · Class ID ${esc(x.class_id||c.class_id)}</div>
   <div>${esc(c.type)} · ${esc(c.level)} · ${esc(c.lesson_type||'')}</div>
   <div>${t('老师','Teacher')} ${esc(c.teacher||'—')} · ${t('国家','Country')} ${esc(c.country||'—')}</div>
   <div>${esc(c.done)} ${esc(c.completion_date)} · ${t('版本','Version')} ${esc(c.course_version||'—')}</div>
   <div>${t('摄像头','Camera')} ${esc(c.camera||'—')}</div></details>`;
 }
 function trialMark(x){
   if(ctx.myAssignments&&x.score_id&&Object.hasOwn(S.trialLabels,x.score_id))
     return S.trialLabels[x.score_id]?t('试打分','Trial scoring'):'';
   const row=S.mine.find(r=>r.id===x.score_id)||ctx.scoreMeta?.(x.score_id)||{user_id:S.uid,rubric:ctx.RUBRIC,createdAt:new Date().toISOString()};
   return S.trialReady&&ctx.isTrial(row)?t('试打分','Trial scoring'):'';
 }
 const rowText=x=>[x.course.level,x.course.lesson_type||x.course.type,x.class_id||x.course.class_id].join(' · ');
 function refreshDraft(){const el=$('#taskDraft');if(!el)return;const errs=validateDraft(draft);const counts={};draft.forEach(x=>{const k=x.assigned_to||'?';counts[k]=(counts[k]||0)+1;});el.innerHTML=`<p><b>${t('待发布','To publish')}: ${draft.length}</b> · ${t('有问题','Invalid')}: ${errs.filter(x=>x.length).length}</p><p class="hint" data-no-translate>${Object.entries(counts).map(([k,n])=>esc(name(roster().find(m=>m.user_id===k)||{name:'?'}))+': '+n).join(' · ')}</p>${draft.length?`<div class="tbl task-preview"><table><thead><tr><th>Class ID</th><th>${t('级别 / 课型','Level / type')}</th><th>${t('完课日期','Completion date')}</th><th>${t('打分者','Reviewer')}</th><th>${t('检查结果','Validation')}</th><th></th></tr></thead><tbody>${draft.map((x,i)=>`<tr><td>${esc(x.course.class_id)}<br><small>${esc(x.file||'')} #${x.row}</small></td><td>${esc(x.course.level)} · ${esc(x.course.lesson_type||x.course.type)}</td><td>${esc(x.course.completion_date)}</td><td><select data-assignee="${i}">${options(x.assigned_to)}</select></td><td>${errs[i].length?`<span class="pill bad">${esc(errs[i].join(', '))}</span>`:t('通过','OK')}</td><td><button type="button" class="btn sm" data-remove="${i}">${t('移除','Remove')}</button></td></tr>`).join('')}</tbody></table></div>`:''}`;
  el.querySelectorAll('[data-assignee]').forEach(a=>a.onchange=()=>{draft[+a.dataset.assignee].assigned_to=a.value;refreshDraft();});el.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{draft.splice(+b.dataset.remove,1);refreshDraft();});$('#publishScoringBatch').disabled=!draft.length||errs.some(x=>x.length);
 }
 function formValues(){kind=$('#taskBatchKind').value;label=$('#taskBatchLabel').value;due=$('#taskBatchDue').value;selected=$('#taskDefaultUser').value;return {p_kind:kind,p_label:label.trim(),p_due:kind==='extra'?parseDeadline(due):null,p_rows:draft.map(x=>({assigned_to:x.assigned_to,course:x.course}))};}
 function showImport(){const el=$('#taskImport');el.innerHTML=`<div class="card"><h2>${t('批量发布任务','Publish assignments')}</h2><div class="grid"><div class="field"><label>${t('任务类型','Batch type')}</label><select id="taskBatchKind"><option value="weekly">${kindLabel('weekly')}</option><option value="extra" ${kind==='extra'?'selected':''}>${kindLabel('extra')}</option></select></div><div class="field"><label>${t('批次名称','Batch name')}</label><input id="taskBatchLabel" maxlength="120" value="${esc(label||beijingDay()+' '+t('看课任务','Scoring tasks'))}"></div><div class="field" id="taskDueWrap" ${kind==='weekly'?'hidden':''}><label>${t('失效时间（北京时间）','Deadline (Beijing time)')}</label><input type="datetime-local" id="taskBatchDue" value="${esc(due)}"></div><div class="field"><label>${t('默认打分者（文件无打分者列时）','Default reviewer (if no reviewer column)')}</label><select id="taskDefaultUser">${options(selected)}</select></div><div class="field"><label>${t('选择 Excel 或 CSV，可分多次添加','Select Excel or CSV; add multiple files')}</label><input id="taskFile" type="file" accept=".xlsx,.csv" multiple></div></div><div class="row"><button class="btn" id="addTaskFiles" type="button">${t('加入预览','Add to preview')}</button><button class="btn" id="taskTemplate" type="button">${t('下载导入模板','Download template')}</button><button class="btn" id="clearTaskDraft" type="button">${t('清空预览','Clear preview')}</button></div><p class="hint">${t('固定任务发布后，所有旧固定批次未完成任务立即失效；临时任务按独立截止时间有效。预览及导入失败不会触发失效。','Publishing a weekly batch expires all unfinished previous weekly tasks. Extra tasks retain independent deadlines. Preview and failed imports do not expire tasks.')}</p><div id="taskDraft"></div><button class="btn primary" type="button" id="publishScoringBatch">${t('检查并发布','Validate and publish')}</button></div>`;
  $('#taskBatchKind').onchange=()=>{formValues();$('#taskDueWrap').hidden=kind!=='extra';};
  $('#taskTemplate').onclick=()=>csv('TQA_task_import_template.csv',['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接','打分者邮箱'],[]);
  $('#clearTaskDraft').onclick=()=>{draft=[];refreshDraft();};
  $('#addTaskFiles').onclick=async()=>{formValues();const b=$('#addTaskFiles'),files=Array.from($('#taskFile').files),uid=S.uid;if(!files.length)return toast(t('请选择文件','Select a file'));b.disabled=true;try{let next=[];for(const file of files){const sheets=await readFile(file);for(const sh of sheets){const rows=parseRows(sh.rows,roster(),selected,sh.date1904);next.push(...rows.map(x=>({...x,file:file.name+' / '+sh.name})));}}if(uid!==S.uid)return;if(draft.length+next.length>MAX_ROWS)throw Error('Maximum 2000 courses');draft.push(...next);$('#taskFile').value='';refreshDraft();}catch(e){toast(errMsg(e));}finally{b.disabled=false;}};
  $('#publishScoringBatch').onclick=async()=>{const params=formValues(),b=$('#publishScoringBatch');if(!params.p_label||kind==='extra'&&!params.p_due||validateDraft(draft).some(x=>x.length))return toast(t('请补齐批次及任务信息','Complete batch and task information'));b.disabled=true;try{const check=await API.previewScoringBatch(params);const prompt=t(`确认发布 ${check.count} 节？将使 ${check.weekly_expiring} 节旧固定任务失效。`,`Publish ${check.count} tasks? ${check.weekly_expiring} previous weekly tasks will expire.`);if(!window.confirm(prompt))return;const r=await API.publishScoringBatch({...params,p_expected_weekly:check.current_weekly_batch||null});draft=[];toast(t(`已发布 ${r.count} 节，旧任务失效 ${r.weekly_expired} 节`,`Published ${r.count}; expired ${r.weekly_expired}`));await renderTasks(true);}catch(e){toast(errMsg(e));}finally{if(b.isConnected){b.disabled=false;refreshDraft();}}};refreshDraft();
 }
 function summary(rows){return `<div class="kpis">${[[t('分配','Assigned'),rows.length],[t('待完成','Outstanding'),rows.filter(active).length],[t('已完成','Completed'),rows.filter(x=>x.status==='done').length],[t('已失效','Expired'),rows.filter(x=>x.status==='expired').length],[t('已撤销','Cancelled'),rows.filter(x=>x.status==='cancelled').length],[t('完成率','Completion rate'),rows.some(x=>x.status!=='cancelled')?(100*rows.filter(x=>x.status==='done').length/rows.filter(x=>x.status!=='cancelled').length).toFixed(1)+'%':'—']].map(([l,v])=>`<div class="kpi"><span class="v">${v}</span><span class="l">${l}</span></div>`).join('')}</div>`;}
 function filtered(admin){const rows=admin?tasks:tasks.filter(x=>x.assigned_to===S.uid);return rows.filter(x=>admin?(!filter.batch||x.batch_id===filter.batch)&&(!filter.person||x.assigned_to===filter.person)&&(filter.status==='all'||filter.status==='active'&&active(x)||filter.status===x.status):mineFilter==='all'||mineFilter==='active'&&active(x)||mineFilter===x.status);}
 function renderList(admin){const host=$(admin?'#adminTaskList':'#myTaskList');if(!host)return;const base=admin?tasks:tasks.filter(x=>x.assigned_to===S.uid),rows=filtered(admin);const batches=[...new Map(base.map(x=>[x.batch_id,x.label])).entries()];const people=[...new Map(base.map(x=>[x.assigned_to,x.reviewer])).entries()];const opts=['all','active','pending','started','done','expired','cancelled'].map(v=>`<option value="${v}" ${(admin?filter.status:mineFilter)===v?'selected':''}>${v==='all'?t('全部','All'):v==='active'?t('待处理','Pending tasks'):status(v)}</option>`).join('');host.innerHTML=`<div class="card"><div class="row"><button class="btn" type="button" id="taskRefresh">${t('刷新','Refresh')}</button><select id="taskStatus">${opts}</select>${admin?`<select id="taskBatchFilter"><option value="">${t('全部批次','All batches')}</option>${batches.map(([id,l])=>`<option value="${esc(id)}" ${filter.batch===id?'selected':''}>${esc(l)}</option>`).join('')}</select><select id="taskPersonFilter"><option value="">${t('全部打分者','All reviewers')}</option>${people.map(([id,l])=>`<option value="${esc(id)}" ${filter.person===id?'selected':''}>${esc(l)}</option>`).join('')}</select>`:''}</div>${summary(base.filter(x=>!admin||(!filter.batch||x.batch_id===filter.batch)&&(!filter.person||x.assigned_to===filter.person)))}${admin?`<div class="row task-people">${people.filter(([id])=>!filter.person||filter.person===id).map(([id,l])=>{const x=base.filter(r=>r.assigned_to===id&&(!filter.batch||r.batch_id===filter.batch));return `<span class="pill neu" data-no-translate>${esc(l)}: ${x.filter(r=>r.status==='done').length}/${x.filter(r=>r.status!=='cancelled').length} (${x.some(r=>r.status!=='cancelled')?(100*x.filter(r=>r.status==='done').length/x.filter(r=>r.status!=='cancelled').length).toFixed(1)+'%':'—'})</span>`;}).join('')}</div>`:''}<p class="hint">${t('当前显示','Showing')} ${rows.length}</p><div class="tbl"><table><thead><tr><th>${t('任务 / 批次','Task / batch')}</th>${admin?`<th>${t('打分者','Reviewer')}</th>`:''}<th>${t('有效期（北京时间）','Validity (Beijing)')}</th><th>${t('状态','Status')}</th><th>${t('操作','Actions')}</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(rowText(x))}</b><br><span data-no-translate>${esc(admin?x.label:beijingInput(x.published_at||x.assigned_at).slice(0,10))}</span> · ${kindLabel(x.kind)} · ${esc(x.course.completion_date||'')} ${!admin?trialMark(x):''}${info(x)}</td>${admin?`<td data-no-translate>${esc(x.reviewer)}</td>`:''}<td>${esc(dueLabel(x))}</td><td>${status(x.status)}</td><td><div class="row">${safe(x.course.url)?`<a class="btn sm" href="${esc(safe(x.course.url))}" target="_blank" rel="noopener noreferrer">${t('查看回放','View replay')}</a>`:''}${admin&&active(x)?`<button class="btn sm" type="button" data-action="manage" data-id="${esc(x.id)}">${t('管理','Manage')}</button>`:!admin&&active(x)?`<button class="btn sm primary" type="button" data-action="start" data-id="${esc(x.id)}">${t('开始打分','Start scoring')}</button>`:!admin&&x.status==='done'?`<button class="btn sm" type="button" data-action="edit" data-id="${esc(x.id)}">${x.can_edit===true?t('编辑记录','Edit score'):t('查看记录','View score')}</button>`:''}</div></td></tr>`).join('')||`<tr><td colspan="5">${t('暂无任务','No tasks')}</td></tr>`}</tbody></table></div></div>`;
  $('#taskRefresh').onclick=()=>renderTasks(admin);$('#taskStatus').onchange=e=>{if(admin)filter.status=e.target.value;else mineFilter=e.target.value;renderList(admin);};if(admin){$('#taskBatchFilter').onchange=e=>{filter.batch=e.target.value;renderList(true);};$('#taskPersonFilter').onchange=e=>{filter.person=e.target.value;renderList(true);};}
  host.querySelectorAll('button[data-action]').forEach(b=>b.onclick=async()=>{const x=tasks.find(a=>a.id===b.dataset.id);if(!x)return;b.disabled=true;try{if(b.dataset.action==='manage')manageDialog(x);else if(b.dataset.action==='start')await startTask(x);else if(x.assigned_to!==S.uid)return;
   else if(!S.isAdmin&&x.can_edit!==true){
    S.openRow=x.score_id;location.hash='mine';
   }else if(ctx.myAssignments||!S.isAdmin){
    await loadData();
    const current=tasks.find(a=>a.id===x.id&&a.assigned_to===S.uid&&a.score_id===x.score_id&&a.status==='done');
    const row=S.mine.find(r=>r.id===x.score_id);
    if(!ready||!current||!row){toast(t('任务状态已变化，请刷新。','Task changed. Refresh the list.'));return}
    if(x.can_edit===true&&canEditScore(row))ctx.loadIntoForm(row);
    else{S.openRow=row.id;location.hash='mine';setTimeout(()=>$('#mineBody .detail')?.scrollIntoView?.({block:'center'}),100)}
   }else if(x.can_edit!==true){
    if(!S.mine.some(r=>r.id===x.score_id))await loadData();
    S.openRow=x.score_id;location.hash='mine';
    setTimeout(()=>$('#mineBody .detail')?.scrollIntoView?.({block:'center'}),100);
  }else{const r=S.mine.find(r=>r.id===x.score_id);if(r)ctx.loadIntoForm(r);else{await loadData();const v=S.mine.find(r=>r.id===x.score_id);if(v)ctx.loadIntoForm(v);else toast(t('找不到评分记录','Score not found'));}}}catch(e){toast(errMsg(e));}finally{b.disabled=false;}});
 }
 function manageDialog(x){const el=$('#taskManageDialog');el.innerHTML=`<div class="row"><h2>${t('管理任务','Manage task')} · ${esc(x.class_id)}</h2><button class="btn" type="button" id="closeTaskManage">${t('关闭','Close')}</button></div><p data-no-translate>${esc(x.reviewer)} · ${esc(x.label)}</p><div class="field"><label>${t('重新分配','Reassign')}</label><select id="manageAssignee">${options()}</select></div><button class="btn" type="button" data-manage="reassign">${t('确认重新分配','Confirm reassignment')}</button>${x.kind==='extra'?`<div class="field"><label>${t('新截止时间（北京时间）','New deadline (Beijing)')}</label><input type="datetime-local" id="manageDue" value="${esc(beijingInput(x.expires_at))}"></div><button type="button" class="btn" data-manage="deadline">${t('更新截止时间','Update deadline')}</button>`:''}<p><button class="btn danger" type="button" data-manage="cancel">${t('撤销任务','Revoke task')}</button></p>`;el.showModal();$('#closeTaskManage').onclick=()=>el.close();el.querySelectorAll('[data-manage]').forEach(b=>b.onclick=async()=>{const a=b.dataset.manage,u=$('#manageAssignee').value,d=a==='deadline'?parseDeadline($('#manageDue').value):null;if(a==='reassign'&&(!u||u===x.assigned_to)||a==='deadline'&&!d)return toast(t('请填写有效信息','Complete the required fields'));if(!window.confirm(t('确认修改此任务？','Confirm this task change?')))return;b.disabled=true;try{await API.manageScoringTask({p_id:x.id,p_action:a,p_assignee:a==='reassign'?u:null,p_due:d});el.close();await renderTasks(true);}catch(e){toast(errMsg(e));}finally{b.disabled=false;}});}
 async function renderTasks(admin){
   if(!S.member||admin&&!S.isAdmin)return;
   const token=++version,uid=S.uid,host=$(admin?'#adminTaskList':'#myTaskList');
   if(admin){if($('#taskBatchKind'))formValues();showImport()}
   host.innerHTML=`<p class="hint">${t('正在读取任务…','Loading assignments…')}</p>`;
   try{
     const [d]=await Promise.all([API.scoringTasks(),ctx.prepareTasks?.()]);
     if(token!==version||uid!==S.uid)return;
     if(!Array.isArray(d?.tasks))throw Error(t('读取失败','Loading failed'));
     tasks=d.tasks;ready=true;renderList(admin);
   }catch(e){
     if(token!==version||uid!==S.uid)return;
     ready=false;
     host.innerHTML=`<div class="notice">${esc(errMsg(e))} <button type="button" class="btn sm" id="retryTasks">${t('重试','Retry')}</button></div>`;
     $('#retryTasks').onclick=()=>renderTasks(admin);
   }
 }
 async function startTask(x){
   if(!S.uid||x.assigned_to!==S.uid||!active(x))return;
   const who=S.uid;
   if(S.editing||S.scores.some(v=>v!==null))if(!window.confirm(t('当前表单尚未保存，是否切换任务？','Discard unsaved score and switch tasks?')))return;const r=await API.startScoringTask(x.id);if(who!==S.uid||!r||r.id!==x.id||r.assigned_to&&r.assigned_to!==who)return;resetForm(false);const c=r.course;$('#f-date').value=beijingDay();$('#f-type').value=c.type;$('#f-level').value=c.level;$('#f-lesson').value=c.lesson;$('#f-class').value=c.class_id;fillTeachers($('#f-teacher'),c.teacher);$('#f-country').value=c.country;$('#f-done').value=c.done;$('#f-completion-date').value=c.completion_date;$('#f-version').value=c.course_version;$('#f-cam').value=c.camera;$('#f-url').value=c.url;syncCompletionDate();lockTask({...x,...r});ctx.refreshReplay();checkDup();location.hash='score';window.scrollTo(0,0);}
 function lockTask(task){
   currentTask=task.id;
   const c=task.course;
   for(const k of ['class','version','lesson','country','url','completion-date'])$('#f-'+k).readOnly=true;
   for(const k of ['type','level'])$('#f-'+k).disabled=true;
   if(S.editing)$('#f-date').readOnly=true;
   $('#f-completion-date').dataset.assignedDate=c.completion_date||'';
   $('#taskHint').hidden=false;
   $('#taskHint').textContent=[t('看课任务','Scoring assignment'),trialMark(task),c.lesson_type||c.type,dueLabel(task)].filter(Boolean).join(' · ');
 }
 function clearTask(){
   currentTask=null;
   for(const k of ['class','version','lesson','country','url','completion-date','date'])$('#f-'+k).readOnly=false;
   for(const k of ['type','level'])$('#f-'+k).disabled=false;
   delete $('#f-completion-date').dataset.assignedDate;
 }
 function highlightRows(){return Array.from(document.querySelectorAll('#highlightRows .highlight-row')).map(r=>Object.fromEntries(['start','end','text'].map(k=>[k,r.querySelector('[data-hf="'+k+'"]').value])));}
 function setHighlights(items=[]){const host=$('#highlightRows');if(!host)return;host.innerHTML=items.map((x,i)=>`<div class="highlight-row"><div class="field"><label>${t('开始时间','Start time')}</label><input data-hf="start" maxlength="8" value="${esc(x.start||'')}" placeholder="03:10"></div><div class="field"><label>${t('结束时间','End time')}</label><input data-hf="end" maxlength="8" value="${esc(x.end||'')}" placeholder="03:25"></div><div class="field"><label>${t('高光描述','Description')}</label><textarea rows="2" maxlength="2000" data-hf="text">${esc(x.text||'')}</textarea></div><button class="btn sm" data-hremove="${i}" type="button">${t('删除','Remove')}</button></div>`).join('');host.querySelectorAll('[data-hremove]').forEach(b=>b.onclick=()=>{const a=highlightRows();a.splice(+b.dataset.hremove,1);setHighlights(a);});}
 function readHighlights(){try{return cleanHighlights(highlightRows(),validVideoRange);}catch(e){toast(errMsg(e));return null;}}
 function bindHighlights(){const b=$('#btnAddHighlight');if(b)b.onclick=()=>{const a=highlightRows();if(a.length>=100)return toast(t('最多100条高光','Maximum 100 highlights'));setHighlights([...a,{start:'',end:'',text:''}]);};}
 function highlightDetail(r){if(!r.highlights?.length)return '';return '\n\n<b>'+t('课中高光时刻','Classroom Highlights')+'</b>\n'+r.highlights.map(x=>esc(x.start)+'–'+esc(x.end)+' · '+esc(x.text)).join('\n');}
 let hf={from:'',to:'',level:'',type:'',reviewer:'',text:''};
 function highlightRecords(){return S.all.flatMap(r=>(r.highlights||[]).map((x,i)=>({...x,r,index:i+1}))).filter(({r,text})=>(!hf.from||r.date>=hf.from)&&(!hf.to||r.date<=hf.to)&&(!hf.level||r.level===hf.level)&&(!hf.type||r.type===hf.type)&&(!hf.reviewer||r.user_id===hf.reviewer)&&(!hf.text||String(text).toLowerCase().includes(hf.text.toLowerCase()))).sort((a,b)=>(b.r.date||'').localeCompare(a.r.date||''));}
 function renderHighlightsBoard(){if(!S.isAdmin)return;const el=$('#highlightBoardBody');const reviewers=[...new Map(S.all.filter(r=>r.user_id).map(r=>[r.user_id,revName(r.user_id)])).entries()];const opts=(values,cur)=>`<option value="">${t('全部','All')}</option>`+values.map(([v,l])=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(l)}</option>`).join('');el.innerHTML=`<div class="card"><div class="grid"><div class="field"><label>${t('看课日期起','Watch date from')}</label><input type="date" data-filter="from" value="${esc(hf.from)}"></div><div class="field"><label>${t('看课日期止','Watch date to')}</label><input type="date" data-filter="to" value="${esc(hf.to)}"></div><div class="field"><label>${t('级别','Level')}</label><select data-filter="level">${opts(Array.from({length:8},(_,i)=>['Lv'+(i+1),'Lv'+(i+1)]),hf.level)}</select></div><div class="field"><label>${t('课程类型','Course type')}</label><select data-filter="type">${opts([['体验课',t('体验课','Trial')],['正式课',t('正式课','Regular')]],hf.type)}</select></div><div class="field"><label>${t('打分者','Reviewer')}</label><select data-filter="reviewer">${opts(reviewers,hf.reviewer)}</select></div><div class="field"><label>${t('描述关键词','Description keyword')}</label><input data-filter="text" value="${esc(hf.text)}"></div></div><div class="row"><button class="btn" id="highlightRefresh" type="button">${t('刷新','Refresh')}</button><button class="btn primary" id="highlightExport" type="button">${t('导出筛选高光 CSV','Export filtered highlights CSV')}</button></div></div><div id="highlightTable"></div>`;const paint=()=>{const a=highlightRecords();$('#highlightTable').innerHTML=`<div class="card"><h2>${t('高光记录','Highlights')} (${a.length})</h2><div class="tbl"><table><thead><tr><th>Class ID</th><th>${t('看课日期 / 级别','Watch date / level')}</th><th>${t('打分者','Reviewer')}</th><th>${t('时间区间','Time range')}</th><th>${t('描述','Description')}</th><th>${t('回放','Replay')}</th></tr></thead><tbody>${a.map(({r,start,end,text})=>`<tr><td>${esc(r.classId)}</td><td>${esc(r.date)} · ${esc(r.level)} · ${esc(r.lessonType||r.type)}</td><td data-no-translate>${esc(revName(r.user_id))}</td><td>${esc(start)}–${esc(end)}</td><td class="highlight-desc" data-no-translate>${esc(text)}</td><td>${safe(r.url)?`<a href="${esc(safe(r.url))}" target="_blank" rel="noopener noreferrer">${t('打开','Open')}</a>`:'—'}</td></tr>`).join('')||`<tr><td colspan="6">${t('暂无高光','No highlights')}</td></tr>`}</tbody></table></div></div>`;};el.querySelectorAll('[data-filter]').forEach(x=>x.oninput=()=>{hf[x.dataset.filter]=x.value;paint();});$('#highlightRefresh').onclick=async()=>{await loadData();renderHighlightsBoard();};$('#highlightExport').onclick=()=>csv('TQA_highlights_'+beijingDay()+'.csv',['Class ID','看课日期','完课日期','课程类型','课型','级别','Lesson ID','老师','打分者','起始时间','结束时间','高光描述','回放链接'],highlightRecords().map(({r,start,end,text})=>[r.classId,r.date,r.completionDate,r.type,r.lessonType,r.level,r.lesson,r.teacher,revName(r.user_id),start,end,text,r.url]));paint();}
 function clearSession(){version++;ready=false;tasks=[];draft=[];kind='weekly';label='';due='';selected='';filter={status:'all',batch:'',person:''};mineFilter='active';hf={from:'',to:'',level:'',type:'',reviewer:'',text:''};clearTask();['#taskImport','#adminTaskList','#myTaskList','#highlightBoardBody'].forEach(sel=>{const e=$(sel);if(e)e.innerHTML='';});}
 return {loaded:()=>ready,taskFor,refreshTasks,expiredCount,setMineFilter,lockTask,canEditScore,renderTasks,clearTask,activeTaskId:()=>currentTask,setHighlights,readHighlights,bindHighlights,highlightDetail,renderHighlightsBoard,clearSession,t};
}
const exported={create,parseRows,parseCSV,dateOnly,resolveReviewer,parseDeadline,beijingInput,csvCell,validateDraft,cleanHighlights,readFile,readXlsx};
if(typeof module!=='undefined'&&module.exports)module.exports=exported;else root.TQA_TASK_UPGRADE=exported;
})(typeof window==='undefined'?globalThis:window);
