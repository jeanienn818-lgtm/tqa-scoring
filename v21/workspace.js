'use strict';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const paths={check:'M5 12l4 4L19 6',plus:'M5 12h14M12 5v14',x:'M6 6l12 12M6 18 18 6',down:'m6 9 6 6 6-6',right:'m9 6 6 6-6 6',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',list:'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',play:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M10 8l6 4-6 4z',link:'M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7L11 5m3 6a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2',notes:'M9 5H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M8 15l1-4L18 2a2 2 0 0 1 3 3l-9 9-4 1ZM16 4l3 3M8 18h6',alert:'M12 8v5m0 3v.25M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l5-5 4 4 4-5 5 5M14 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',info:'M12 11v6m0-10v.15M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z',undo:'M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l4 2',save:'M4 3h13l4 4v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM8 3v6h8V3M7 21v-7h10v7',shield:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 12l3 3 5-6',edit:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4'};
const icon=(n,c='')=>`<svg class="icon ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const b=(act,html,cls='link',tip='')=>`<button type="button" data-act="${act}" class="${cls}" ${tip?'aria-label="'+esc(tip)+'" title="'+esc(tip)+'"':''}>${html}</button>`;
let lang='zh',db,model,persistTimer,toastTimer,storageOK=true,active='issue',modalFn=null,doingSave=false;
const T=(a,z)=>lang==='zh'?a:z, rule=()=>window.TQA_V21[lang],dim=i=>rule().dimensions[i],uid=()=>crypto.randomUUID(),copy=x=>structuredClone(x);
const roots=()=>T(['课程','级别','识别','教学','产品','待查'],['Content','Level','Recognition','Teaching','Product','To investigate']);
const levels=()=>T(['轻微影响','明显影响','严重影响'],['Minor','Noticeable','Severe']);
const impacts=()=>T(['学生仍能正常学习','学习受到干扰，但可以继续','关键任务失败或出现明显错误教学'],['Learning continues normally','Disrupted but can continue','Key task fails or clearly incorrect teaching']);
const labels=k=>k==='issue'?T('问题','Issue'):T('高光','Highlight');
const band=v=>v?(v<=6?T('低分原因','Low'):v>=9?T('高分原因','High'):T('其他原因','Other')):T('打分原因','Reason');
const kindClass=v=>v<7?'low':v>8?'high':'';
const emptyReason=()=>({start:'',end:'',text:'',root:''});
const blankNote=kind=>({...emptyReason(),id:uid(),kind,severity:'',dims:[],pictures:[]});
const fmt=n=>String(n).padStart(2,'0');
function seconds(s){
 let t=String(s).normalize('NFKC').trim().replace(/[：﹕∶]/g,':');
 if(/^\d{3,4}$/.test(t))t=t.slice(0,-2)+':'+t.slice(-2);
 if(!/^(?:\d{1,2}:)?\d{1,3}:\d{1,2}$/.test(t))return -1;
 const a=t.split(':').map(Number);if(a.at(-1)>59||a.length===3&&a[1]>59)return -1;
 const value=a.reduce((t,n)=>t*60+n,0);return value>=360000?-1:value
}
function norm(t){const n=seconds(t);return n<0?t:(n>=3600?[fmt(Math.floor(n/3600)),fmt(Math.floor(n/60)%60),fmt(n%60)]:[fmt(Math.floor(n/60)),fmt(n%60)]).join(':')}
const period=x=>norm(x.start)+'–'+norm(x.end);
const dirty=n=>!!(n.start||n.end||n.text.trim()||n.root||n.severity||n.dims.length||n.pictures.length);
const linked=i=>model.notes.filter(n=>n.dims.includes(i));
const sorted=notes=>notes.slice().sort((a,b)=>seconds(a.start)-seconds(b.start));
const own=i=>model.reasons[i].filter(x=>x.start||x.end||x.text.trim()||x.root);
function evidenceError(x,issue=false){
 if(seconds(x.start)<0||seconds(x.end)<0)return T('请填写有效的起止时间，例如 03:10 至 03:25。','Enter valid timestamps, e.g. 03:10 to 03:25.');
 if(seconds(x.end)<=seconds(x.start))return T('结束时间应晚于开始时间。','End time must be later than start time.');
 if(!x.text.trim())return T('请填写具体描述。','Add a description.');
 if(issue&&x.text.trim().length>500)return T('问题描述最多 500 字。','Issue descriptions are limited to 500 characters.');
 if(x.kind==='spark'&&x.text.trim().length>2000)return T('高光描述最多 2000 字。','Use at most 2,000 characters.');
 if(issue&&x.severity==='')return T('请选择课堂影响程度。','Choose an impact level.');
 if(x.kind!=='spark'&&x.root==='')return T('请选择归因，不确定时可选「待查」。','Select a cause, or choose To investigate.');
 return '';
}
function rowError(i){
 const v=model.scores[i];
 if(!v)return T('请选择分数','Select a score');
 if(v<=6&&!own(i).length&&!linked(i).length)return T('请填写原因或引用看课记录','Add a reason or link a note');
 for(const x of own(i)){const err=evidenceError(x);if(err)return err}
 return '';
}
const total=()=>model.scores.every(Boolean)?model.scores.reduce((s,x,i)=>s+x*dim(i).w*10,0).toFixed(1):'—';
const msg=t=>{const el=$('#toast');el.textContent=t;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3400)};
const table='tqa-observation-drafts-v1';
let host, draftKey, changed=false, finished=false;
const rawRoots=['课程','级别','识别','教学','产品','待查'],rawImpacts=['轻微影响','明显影响','严重影响'];
const asOption=(options,v)=>options.includes(v)?String(options.indexOf(v)):'';
const validID=x=>/^[a-f0-9-]{36}$/i.test(x||'');
const safePic=x=>typeof x==='string'&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(x);
function fromScore(r,pics){
 const ev=r?.reasonEvidence||{};
 const m={course:host.course,scores:r?.s.slice()||Array(8).fill(null),notes:[],
   drafts:{issue:blankNote('issue'),spark:blankNote('spark')},note:r?.scorerNote||'',suggestion:r?.sugg||'',
   reasons:Array.from({length:8},(_,i)=>(ev[i]?.entries||[]).filter(x=>!x.note_id).map(x=>({...x,root:asOption(rawRoots,x.root)})))};
 for(const meta of ev._notes||[]){
  const isIssue=meta.kind==='issue';
  const x=(isIssue?host.issues:r.highlights)[meta.pos];
  const pictures=pics.filter(p=>p.note_id===meta.id).map(p=>'data:image/jpeg;base64,'+p.jpeg);
  if(!x||!validID(meta.id)||pictures.length!==meta.pictures||!pictures.every(safePic)||
     !meta.dims.every(i=>Number.isInteger(i)&&i>=0&&i<8))throw Error(T('看课记录或截图未加载完整，请重新打开。','Reload the score to retrieve all notes and images.'));
  const [start,end]=isIssue?String(x.time).split('–'):[x.start,x.end];
  if(seconds(start)<0||seconds(end)<=seconds(start))throw Error(T('记录时间异常，请核对原记录。','Check the original timestamps.'));
  m.notes.push({id:meta.id,kind:meta.kind,issueId:isIssue?x.id:null,start:norm(start),end:norm(end),
   text:isIssue?x.description:x.text,root:asOption(rawRoots,x.root),severity:asOption(rawImpacts,x.impact_v21),dims:meta.dims,pictures});
 }
 if(m.notes.length!==host.issues.length+(r?.highlights?.length||0))throw Error(T('看课记录读取不完整，请重试。','Incomplete notes. Please retry.'));
 return m;
}
window.openDesk=async context=>{
 if(host)return;
 host=context;lang=host.lang;draftKey=host.key;
 try{
   const pics=host.hasPictures?await host.pictures():[];
   model=fromScore(host.record,pics);
 }catch(err){$('#course').textContent=err.message;$('#course').append(document.createElement('button'));$('#course button').textContent=T('返回','Back');$('#course button').onclick=()=>host.leave();return}
 try{
   db=await new Promise((res,rej)=>{const q=indexedDB.open(table,1);q.onupgradeneeded=()=>q.result.createObjectStore('items');q.onerror=()=>rej(q.error);q.onsuccess=()=>res(q.result)});
   const old=await storage('get',draftKey);
   if(old?.data&&Date.now()-old.at<7*86400000){
     if(confirm(T('发现本机未提交草稿，是否继续？取消将打开原表单。','Continue your local draft? Cancel opens the original form.'))){
       model=old.data;
       if(host.personal)model.course={...host.course,review:model.course.review};
       active=old.active;changed=true;host.change(model.scores);
     }
   }else if(old)await storage('delete',draftKey);
 }catch{storageOK=false}
 paint();status();
 if(!model.course.id&&!changed)courseDialog();
};
function storage(action,key,v){
 return new Promise((res,rej)=>{
  if(!db)return rej(Error());
  const tx=db.transaction('items',action==='get'?'readonly':'readwrite'),s=tx.objectStore('items');
  const q=action==='put'?s.put(v,key):action==='delete'?s.delete(key):s.get(key);
  tx.oncomplete=()=>res(q.result);tx.onabort=()=>rej(tx.error);tx.onerror=()=>rej(tx.error);
 });
}
function status(busy=false){
 const el=$('#saveState');if(!el)return;
 el.innerHTML=icon('shield')+(storageOK?busy?T('正在保存草稿','Saving draft'):T('草稿仅存本机','Local draft'):T('未保存，请保留此页','Keep this page open'));
}
function persist(){if(finished||!model)return;changed=true;host.change(model.scores);clearTimeout(persistTimer);status(true);persistTimer=setTimeout(writeDraft,180)}
async function writeDraft(){
 if(!changed||finished||!model||!db)return;try{await storage('put',draftKey,{data:model,active,at:Date.now()});storageOK=true}catch{storageOK=false}status()
}
window.flushDraft=writeDraft;window.addEventListener('pagehide',writeDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)writeDraft()});
function header(){
 document.documentElement.lang=T('zh-CN','en');
 const c=model.course;
 $('#course').innerHTML=`<div class="flex courseInfo"><span class="bookicon">${icon('book')}</span><div><div class="flex"><h1>${esc(c.level)} · ${c.type==='trial'?T('体验课','Trial lesson'):T('正式课','Regular lesson')}</h1><span id="saveState" class="flex saved"></span></div><div class="courseId">Class ID ${esc(c.id||'—')}　·　Lesson ID ${esc(c.lesson||'—')}</div><div id="taskName">${esc(host.hint)}</div></div>${[[T('老师','Teacher'),c.teacher],[T('国家','Country'),c.country],[T('完课日期','Completed'),c.done==='yes'?c.date:T('未完课','Incomplete')],[T('版本号','Version'),c.version]].map(([k,v])=>`<div class="coursePart"><span>${k}</span><b>${esc(v||'—')}</b></div>`).join('')}</div>
 <div class="actions">${b('course',T('课程详情','Lesson details')+icon('down'),'quiet')}<span class="sep"></span>${host.personal?b('backPersonal',T('返回选课','Back to lessons'),'btn'):b('reset',icon('undo')+(host.record?T('取消编辑','Cancel'):T('清空','Clear')),'btn')}${b('replay',icon('play')+T('查看回放','Replay'),'soft')}</div>`;status();
}
function headDims(){
 $('#dims').innerHTML=`<div class="bar between"><div class="section-title">${icon('list')}<h2>${T('8 维评分','Scoring')}</h2><span class="rule">${T('6 分及以下需填写原因或引用记录','Scores of 6 or below need evidence')}</span></div><div class="actions">${b('rules',icon('book')+T('通用评分规则','Scoring rules'),'quiet')}</div></div>`+model.scores.map((_,i)=>`<article class="dim" id="d${i}"></article>`).join('');
 model.scores.forEach((_,i)=>row(i));
 $('#dims').insertAdjacentHTML('beforeend',`<div id="extra" class="stack"><label>${T('备注（选填）','Notes (optional)')}<textarea maxlength="2000" id="remark">${esc(model.note)}</textarea></label><label>${T('优化建议（选填）','Suggestions (optional)')}<textarea maxlength="2000" id="suggestion">${esc(model.suggestion)}</textarea></label></div>`);
 $('#remark').oninput=e=>{model.note=e.target.value;persist()};
 $('#suggestion').oninput=e=>{model.suggestion=e.target.value;persist()};
}
function options(arr,v,placeholder){return `<option value="">${placeholder}</option>`+arr.map((l,i)=>`<option value="${i}" ${v===String(i)?'selected':''}>${esc(l)}</option>`).join('')}
function reasonHtml(i,j,x){
 const a=`data-field="r:${i}:${j}:`;
 return `<div class="reason"><div class="times"><input ${a}start" aria-label="${T('原因开始时间','Reason start')}" placeholder="${T('开始','Start')} 03:10" value="${esc(x.start)}"><input ${a}end" aria-label="${T('原因结束时间','Reason end')}" placeholder="${T('结束','End')} 03:25" value="${esc(x.end)}"><select ${a}root" aria-label="${T('原因归因','Cause')}">${options(roots(),x.root,T('选择归因','Cause'))}</select>${b('rmReason:'+i+':'+j,icon('x'),'iconbtn',T('删除原因','Remove reason'))}</div><textarea ${a}text" rows="2" aria-label="${T('打分原因','Reason')}" placeholder="${T('描述这段课堂表现对评分的影响','How did this affect your score?')}">${esc(x.text)}</textarea></div>`
}
function row(i){
 const d=dim(i),v=model.scores[i],low=v&&v<=6,links=linked(i),reasons=model.reasons[i];
 if(low&&!links.length&&!reasons.length)reasons.push(emptyReason());
 $('#d'+i).innerHTML=`<div class="between"><div class="section-title"><span class="idx">${fmt(i+1)}</span><h3>${esc(d.n)}</h3><span class="weight">${Math.round(d.w*100)}%</span></div><div class="flex">${b('guide:'+i,icon('book')+T('快速指南','Quick guide'),'quiet mini')}<span class="sep"></span>${b('rubric:'+i,T('完整标准','Rubric'),'quiet mini')}</div></div>
 <p class="question">${esc(d.q)}</p><div class="scale" role="group" aria-label="${esc(d.n)}">${Array.from({length:10},(_,j)=>`<button data-act="score:${i}:${j+1}" aria-pressed="${v===j+1}" class="rate ${v===j+1?'chosen '+kindClass(v):''}">${j+1}</button>`).join('')}</div>
 <div class="rowtools">${low?`<span class="warn" id="req${i}"></span>`:''}${b('addReason:'+i,icon('plus')+T('添加原因','Add reason'),'quiet')}${b('cite:'+i,icon('link')+T('引用看课记录','Link note'),'quiet')}${!low&&(links.length||reasons.length)?'<span class="small">'+band(v)+'</span>':''}</div>
 ${links.map(n=>`<div class="linked between">${b('edit:'+n.id,icon('link')+'<span class="stamp">'+period(n)+'</span><span class="ell">'+labels(n.kind)+' · '+esc(n.text)+'</span>','textlink')}${b('unlink:'+i+':'+n.id,icon('x'),'iconbtn',T('取消关联','Unlink'))}</div>`).join('')}
 ${reasons.map((x,j)=>reasonHtml(i,j,x)).join('')}<div id="err${i}" class="danger mini"></div>`;
 setFlag(i);
}
function setFlag(i){
 const el=$('#req'+i);if(!el)return;
 el.textContent=rowError(i)?T('低分原因必填','Evidence required'):T('已填写低分原因','Evidence added');
 el.className=rowError(i)?'warn':'accent small';
}
const saveLabel=()=>host.personal?T('提交自主评分','Submit privately'):host.record?T('保存修改','Save changes'):T('保存打分','Save score');
function footer(){
 const count=model.scores.filter(Boolean).length,missing=model.scores.filter((v,i)=>v&&rowError(i)).length;
 $('#foot').innerHTML=`<div class="flex footleft"><div class="flex total"><span class="muted">${T('加权总分','Total')}</span><strong>${total()}</strong><b>/ 100</b></div><span class="sep"></span><div class="track">${T('已评分','Scored')} ${count} / 8<div class="progress">${model.scores.map(v=>'<i class="'+(v?'done':'')+'"></i>').join('')}</div></div>${missing?b('gotoMissing',T(missing+' 项待补原因',missing+' need evidence'),'jump'):count<8?b('gotoMissing',T('还有 '+(8-count)+' 项未评分',(8-count)+' unscored'),'jump'):''}</div>
 <div class="flex footright">${b('preview',icon('eye')+T('评分预览','Preview'),'btn')}${b('save',icon('save')+saveLabel(),'primary')}</div>`
}

const badge=n=>n.kind==='issue'?`<span class="severity ${['mild','mid','bad'][n.severity]}">${levels()[n.severity]}</span>`:`<span class="noteTag spark">${labels('spark')}</span>`;
function thumbs(n,edit=false){
 return `<div class="thumbs">${n.pictures.map((src,j)=>`<div class="thumb">${b('zoom:'+(edit?'draft':n.id)+':'+j,`<img src="${src}" alt="${T('截图','Screenshot')} ${j+1}">`,'')}${edit?b('delImg:'+j,icon('x'),'remove',T('移除截图','Remove image')):''}</div>`).join('')}</div>`
}
const req='<span class="req">*</span>';
function editor(k){
 const n=model.drafts[k],editing=model.notes.some(x=>x.id===n.id),issue=k==='issue';
 const time=(prop,label,ph)=>`<label>${label}${req}<div class="clockInput">${icon('clock')}<input type="text" data-field="n:${k}:${prop}" placeholder="${ph}" value="${esc(n[prop])}" autocomplete="off"></div></label>`;
 return `<div class="editor">
 ${editing?`<div class="between">${b('delete:'+n.id,icon('trash')+T('删除记录','Delete'),'quiet danger')}${b('cancelDraft:'+k,T('取消编辑','Cancel edit'),'quiet')}</div>`:''}
 <div class="pair">${time('start',T('开始时间','Start time'),'03:10')}${time('end',T('结束时间','End time'),'03:25')}</div>
 ${issue?`<div class="pair impact"><div><div class="flex" style="gap:0"><label for="impact">${T('课堂影响程度','Learning impact')}${req}</label>${b('impact',icon('info'),'helpdot',T('查看等级说明','Impact definitions'))}</div><select id="impact" style="margin-top:5px" data-field="n:issue:severity"><option value="">${T('请选择','Select')}</option>${levels().map((l,i)=>`<option value="${i}" ${n.severity===String(i)?'selected':''}>${l} · ${impacts()[i]}</option>`).join('')}</select></div><label>${T('问题归因','Cause')}${req}<select data-field="n:issue:root">${options(roots(),n.root,T('请选择','Select'))}</select></label></div>`:''}
 <label>${issue?T('问题描述','Issue description'):T('高光描述','Highlight description')}${req}<textarea rows="3" data-field="n:${k}:text" placeholder="${issue?T('发生了什么？对学生或课堂产生了什么影响？','What happened? How did it affect the student or the lesson?'):T('老师做了什么？为什么值得保留或推广？','What did the teacher do? Why is it worth repeating?')}">${esc(n.text)}</textarea></label>
 <div><div id="shots">${thumbs(n,true)}</div>${b('upload',icon('image')+T('添加截图 · 支持多张、拖放或粘贴','Add screenshots · Click, drop or paste'),'drop')}</div>
 <div class="between">${b('dims',icon('link')+T('关联评分维度','Link dimensions')+(n.dims.length?' ('+n.dims.length+')':''),'link')}<span class="small">${T('选填 · 可多选','Optional · Multiple')}</span></div>
 <div class="chiprow">${n.dims.map(i=>b('unchip:'+i,esc(dim(i).n)+icon('x'),'tag')).join('')}</div>
 <div class="editorMsg" role="alert"></div><div class="bottom between">${b('cancelDraft:'+k,editing?T('放弃修改','Discard changes'):T('清空','Clear'),'quiet')}${b('noteSave',icon('check')+(editing?T('保存修改','Update note'):T('保存'+labels(k),'Save '+labels(k).toLowerCase())),'primary')}</div></div>`;
}
function renderNotes(){
 renderNoteBar();
 const block=k=>{
 const notes=sorted(model.notes.filter(n=>n.kind===k)),isOpen=active===k,n=model.drafts[k],hasDraft=dirty(n)||model.notes.some(x=>x.id===n.id);
 const list=notes.filter(x=>!isOpen||x.id!==n.id);
 const item=x=>b('edit:'+x.id,`<span class="stamp">${period(x)}</span>${k==='issue'?badge(x):''}<span class="ell">${esc(x.text)}</span>${x.pictures.length?icon('image'):''}${icon('right')}`,'previewLine',x.text);
 return `<section class="noteBlock ${isOpen?'active':'inactive'} ${k==='spark'?'gold':''}">
 <div class="between sectHead">${b('toggle:'+k,icon(k==='issue'?'alert':'spark')+(k==='issue'?T('问题记录','Issues'):T('高光时刻','Highlights'))+'<span class="num">'+notes.length+'</span>'+icon('down','arr'),'toggle')}
 ${b('new:'+k,!isOpen&&hasDraft?icon('edit')+T('继续填写','Resume'):icon('plus')+T('新增'+labels(k),'Add '+labels(k).toLowerCase()),'link')}</div>
 ${isOpen?`<div class="blockBody">${list.length===1?item(list[0]):list.length?b('timeline',icon('clock')+T('查看已记录的 '+list.length+' 条'+labels(k),'View '+list.length+' saved notes'),'quiet'):''}${editor(k)}</div>`:list.length?item(list.at(-1)):''}</section>`
 };
 $('#notes').innerHTML=`<div class="bar between"><div class="section-title">${icon('notes')}<h2>${T('看课记录','Lesson notes')}</h2></div><div class="flex">${b('timeline',icon('clock')+T('时间轴','Timeline'),'quiet')}${b('closeNotes',icon('x'),'iconbtn mobileClose',T('关闭','Close'))}</div></div>${block('issue')}${block('spark')}`;
}
function adjustHeight(){
 const notes=$('#notes');if(innerWidth<=970)return;
 const top=Math.max(14,$('#dims').getBoundingClientRect().top);
 const room=Math.max(182,Math.floor($('footer').getBoundingClientRect().top-top-12));
 notes.style.setProperty('--room',room+'px');
 notes.classList.toggle('compact',room<722);
 notes.classList.toggle('short',room<575);
}
function paint(){header();headDims();renderNotes();footer();adjustHeight()}
window.addEventListener('resize',adjustHeight);
window.addEventListener('scroll',adjustHeight,{passive:true});
new ResizeObserver(adjustHeight).observe($('#course'));
const narrow=window.matchMedia('(max-width: 970px)');
function renderNoteBar(){if(!model)return;
 const action=k=>{
  const issue=k==='issue', draft=model.drafts[k];
  const resume=dirty(draft)||model.notes.some(n=>n.id===draft.id);
  const count=model.notes.filter(n=>n.kind===k).length;
  const text=issue?(resume?T('续写问题','Resume issue'):T('记问题','Add issue')):
    (resume?T('续写高光','Resume highlight'):T('记高光','Add highlight'));
  const tip=text+' · '+T('已保存 '+count+' 条',count+' saved');
  return b('quick:'+k,icon(issue?'alert':'spark')+text+'<span class="count">'+count+'</span>','quick '+k,tip);
 };
 const bar=$('#noteBar');
 bar.setAttribute('aria-label',T('看课记录','Lesson notes'));
 bar.innerHTML='<div class="noteName flex">'+icon('notes')+T('看课记录','Lesson notes')+'</div>'+
  '<div class="quickActions">'+action('issue')+action('spark')+'</div>'+
  b('timeline',icon('clock')+T('时间轴','Timeline'),'timelineBtn',T('查看全部看课记录','View all lesson notes'));
}
function hideDrawer(){
 document.body.classList.remove('showNotes');
 renderNoteBar();
}
narrow.addEventListener('change',()=>{
 hideDrawer();
 adjustHeight();
});
function showNotes(){
 if(narrow.matches)document.body.classList.add('showNotes');
}
function setActive(k,focus=false){
 active=k;renderNotes();showNotes();persist();
 if(focus&&k)$('#notes input')?.focus({preventScroll:true});
}
function editNote(id){
 const n=model.notes.find(x=>x.id===id);if(!n)return;
 const k=n.kind,old=model.drafts[k];
 if(old.id!==id){
 if(dirty(old)&&!confirm(T('当前有未保存内容。放弃这些内容并编辑所选记录？','Discard the current draft and edit this note?')))return;
 model.drafts[k]=copy(n)
 }
 closeDlg();setActive(k);
}
function redrawEvidence(ids){
 for(const i of new Set(ids)){
 if(linked(i).length)model.reasons[i]=own(i);
 row(i);
 }
 footer();persist()
}
function storeNote(){
 const n=model.drafts[active],error=evidenceError(n,active==='issue');
 if(error){$('.editorMsg').textContent=error;return false}
 const prev=model.notes.find(x=>x.id===n.id);
 if(!prev&&active==='spark'&&model.notes.filter(x=>x.kind==='spark').length>=100){$('.editorMsg').textContent=T('最多可记 100 条高光','Limit of 100 highlights');return false}
 n.start=norm(n.start);n.end=norm(n.end);n.text=n.text.trim();
 const ids=[...(prev?.dims||[]),...n.dims];
 if(prev)model.notes[model.notes.indexOf(prev)]=copy(n);else model.notes.push(copy(n));
 const focusRow=narrow.matches?Array.from(document.querySelectorAll('.dim')).find(el=>el.getBoundingClientRect().bottom>$('#noteBar').getBoundingClientRect().bottom+8):null;
 const oldY=focusRow?.getBoundingClientRect().top;
 model.drafts[active]=blankNote(active);redrawEvidence(ids);renderNotes();
 if(narrow.matches){
  hideDrawer();
  if(focusRow)window.scrollBy(0,focusRow.getBoundingClientRect().top-oldY);
 }
 msg(T('已记入草稿 · '+labels(active)+(n.dims.length?'，关联 '+n.dims.length+' 个维度':''),'Note added to draft'+(n.dims.length?' · '+n.dims.length+' linked':'')));return true
}
function linkNote(id,i,add){
 const n=model.notes.find(x=>x.id===id);if(!n)return;
 for(const x of [n,model.drafts[n.kind]])if(x.id===id)x.dims=add?[...new Set([...x.dims,i])]:x.dims.filter(v=>v!==i)
}
function removeNote(id){
 const n=model.notes.find(x=>x.id===id);if(!n||!confirm(T('删除这条记录和相关引用？原有分数会保留。','Delete this note and its links? Scores will stay the same.')))return;
 model.notes=model.notes.filter(x=>x.id!==id);model.drafts[n.kind]=blankNote(n.kind);redrawEvidence(n.dims);renderNotes()
}
function readImage(file){
 return new Promise((resolve,reject)=>{
  const im=new Image(),u=URL.createObjectURL(file);
  im.onload=()=>{URL.revokeObjectURL(u);try{const cv=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(im.width,im.height));cv.width=Math.round(im.width*scale);cv.height=Math.round(im.height*scale);const ctx=cv.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(im,0,0,cv.width,cv.height);let jpeg;for(const q of [.8,.68,.53,.39,.26]){jpeg=cv.toDataURL('image/jpeg',q);if(jpeg.length<540000)break}if(!safePic(jpeg)||jpeg.length>=540000)throw Error();resolve(jpeg)}catch(err){reject(err)}};
  im.onerror=()=>{URL.revokeObjectURL(u);reject(Error())};im.src=u
 })
}
let uploading=0;
async function addImages(files){
 const n=model.drafts[active];if(!n)return;
 const pics=[...files].filter(f=>/^image\/(png|jpeg|gif|webp)$/i.test(f.type));
 if(!pics.length)return msg(T('请添加 PNG、JPG、GIF 或 WebP 截图。','Select PNG, JPG, GIF or WebP.'));
 uploading++;
 try{for(const file of pics){try{
  const value=await readImage(file);
  const shots=[...model.notes.filter(x=>!Object.values(model.drafts).some(y=>x.id===y.id)),...Object.values(model.drafts)].flatMap(x=>x.pictures);
  if(shots.length>=20||shots.reduce((sum,x)=>sum+x.length,value.length)>4100000){msg(T('每节课最多 20 张截图，压缩后合计不超过 3 MB。','Up to 20 screenshots and 3 MB compressed per score.'));break}
  n.pictures.push(value)}catch{msg(T('有图片无法读取','Could not read an image'))}}}
 finally{uploading--;if(n===model.drafts[active])$('#shots').innerHTML=thumbs(n,true);renderNoteBar();persist()}
}
$('#upload').onchange=e=>{addImages([...e.target.files]);e.target.value=''};
document.addEventListener('paste',e=>{if($('#dialog').open||!active||(!document.body.classList.contains('showNotes')&&innerWidth<=970))return;if([...e.clipboardData.files].some(f=>f.type.startsWith('image/'))){e.preventDefault();addImages(e.clipboardData.files)}});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();if(e.target.closest('.editor'))$('.drop').classList.add('over')}});
document.addEventListener('dragleave',()=>$('.drop')?.classList.remove('over'));
document.addEventListener('drop',e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();$('.drop')?.classList.remove('over');if(e.target.closest('.editor'))addImages(e.dataTransfer.files)});

const dlg=$('#dialog');
function closeDlg(){if(dlg.open)dlg.close();dlg.innerHTML='';modalFn=null}
function modal(title,html,ok='',fn=null,other=''){
 modalFn=fn;dlg.innerHTML=`<header class="bar between"><h2>${esc(title)}</h2>${b('close',icon('x'),'iconbtn',T('关闭','Close'))}</header><div class="modal">${html}</div>${ok||other?`<div class="modalActions">${other}${ok?b('apply',ok,'primary'):''}</div>`:''}`;
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0
}
dlg.addEventListener('click',e=>{if(e.target!==dlg)return;const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDlg()});
const cancel=()=>b('close',T('取消','Cancel'),'btn');
const noteText=n=>`<div class="flex">${badge(n)} <b class="stamp">${period(n)}</b> <small>${roots()[n.root]||''}</small></div><div style="margin:6px 0;white-space:pre-wrap;overflow-wrap:anywhere">${esc(n.text)}</div>`;
function showTimeline(){
 modal(T('看课记录时间轴','Note timeline'),sorted(model.notes).map(n=>`<div class="row">${noteText(n)}${thumbs(n)}<div class="between"><small>${n.dims.map(i=>dim(i).n).join(' · ')}</small>${b('edit:'+n.id,icon('edit')+T('编辑','Edit'))}</div></div>`).join('')||`<div class="empty">${T('还没有已保存的问题或高光。','No saved notes yet.')}</div>`,'',null,b('compose:issue',icon('plus')+T('问题','Issue'),'btn')+b('compose:spark',icon('plus')+T('高光','Highlight'),'soft'))
}
function chooseDims(){
 const n=model.drafts[active];
 modal(T('关联评分维度','Link dimensions'),`<p class="muted">${T('可关联多个维度，同一条看课记录只统计一次。','Select multiple dimensions. Each note is counted once.')}</p><div class="pair">${model.scores.map((v,i)=>`<label class="choice"><input type="checkbox" value="${i}" ${n.dims.includes(i)?'checked':''}><span>${esc(dim(i).n)} <small>${v||'—'}</small></span></label>`).join('')}</div>`,T('确定','Apply'),()=>{n.dims=$$('#dialog input:checked').map(el=>+el.value);closeDlg();renderNotes();persist();$('.editor .bottom')?.scrollIntoView({block:'nearest'})},cancel())
}
function cite(i){
 modal(T('引用看课记录','Link a note')+' · '+dim(i).n,`<p class="muted">${T('选择能说明本维度得分的已保存记录。','Choose saved notes relevant to this score.')}</p><div class="stack">${sorted(model.notes).map(n=>`<label class="choice"><input type="checkbox" value="${n.id}" ${n.dims.includes(i)?'checked':''}><div>${noteText(n)}</div></label>`).join('')||`<div class="empty">${T('还没有已保存的记录。','No saved notes yet.')}</div>`}</div><div class="actions" style="margin-top:16px">${b('compose:issue:'+i,icon('plus')+T('记录问题','New issue'))}${b('compose:spark:'+i,icon('plus')+T('记录高光','New highlight'))}</div>`,model.notes.length?T('确认引用','Apply links'):'',()=>{const ids=$$('#dialog input:checked').map(el=>el.value);model.notes.forEach(n=>linkNote(n.id,i,ids.includes(n.id)));closeDlg();redrawEvidence([i]);renderNotes()},cancel())
}
function standards(i,full){
 const d=dim(i),v=model.scores[i],idx=v===10?0:v===9?1:v>=7?2:v>=5?3:v>=3?4:v?5:-1;
 modal(d.n,`<div class="pills">${b('guide:'+i,T('快速指南','Quick guide'),full?'':'on')}${b('rubric:'+i,T('完整标准','Full rubric'),full?'on':'')}</div><div class="banner">${esc(rule().guideKeys[i])}</div>${full?`<h3>${T('检查项','Checkpoints')}</h3><p>${d.c.map(esc).join('<br>')}</p>`:''}${d.b.map(([score,text],j)=>`<div class="row band ${j===idx?'pick':''}"><b>${esc(score)}</b><div>${esc(full?text:rule().guide[i*6+j])}</div></div>`).join('')}${full?`<h3>${T('只看','Assess only')}</h3><p>${esc(d.only)}</p><h3>${T('不在此扣分','Do not deduct here')}</h3><p>${esc(d.notin)}</p>`:''}`,'',null,b('close',T('返回评分','Back to scoring'),'btn'))
}
function rules(){
 modal(T('通用评分规则','Scoring rules'),`<div class="banner">${T('8 个维度均须评分。1–6 分需填写原因或引用已保存的看课记录。7–10 分原因选填。问题和高光可记多条，也可不填。','Score all eight dimensions. Add a reason or link a saved note for each score of 6 or below. Other reasons and lesson notes are optional.')}</div><a class="link" target="_blank" rel="noopener noreferrer" href="rubric.html?lang=${lang}">${T('打开完整 V2.1 评分标准','Open the full V2.1 rubric')} ↗</a>${rule().rules.map((txt,i)=>`<div class="row">${i+1}. ${esc(txt)}</div>`).join('')}`)
}
function impactInfo(){
 const examples=T(['偶发字幕错误，学生仍能正常理解。','学生被迫反复作答，最终完成练习。','持续误判导致学生放弃关键练习。'],['An occasional caption error does not impede understanding.','Repeated attempts are needed, but the exercise is completed.','Persistent misrecognition makes the student abandon the main exercise.']);
 modal(T('课堂影响程度','Impact on learning'),levels().map((l,i)=>`<div class="row">${badge({kind:'issue',severity:i})} <b>${impacts()[i]}</b><div class="muted" style="margin-top:6px">${examples[i]}</div></div>`).join(''))
}
function courseDialog(){
 const c=model.course;
 const field=(name,title,type='text')=>`<label>${title}<input id="c_${name}" type="${type}" value="${esc(c[name])}"></label>`;
 const select=(name,title,vals)=>`<label>${title}<select id="c_${name}">${Object.entries(vals).map(([k,v])=>`<option value="${esc(k)}" ${c[name]===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
 modal(T('课程详情','Lesson details'),`<div class="stack"><div class="pair">${field('id','Class ID *')}${field('lesson','Lesson ID *')}${select('type',T('课程类型','Course'),{trial:T('体验课','Trial'),formal:T('正式课','Regular')})}${select('level',T('级别','Level'),host.levels)}${select('teacher',T('老师','Teacher'),host.teachers)}${field('country',T('国家','Country'))}${field('review',T('看课日期 *','Review date *'),'date')}${field('date',T('完课日期','Completion date'),'date')}${select('done',T('完课状态','Status'),{yes:T('完课','Completed'),no:T('未完课','Incomplete')})}${field('version',T('版本号','Version'))}${select('camera',T('摄像头','Camera'),{on:T('开','On'),off:T('关','Off')})}</div>${field('url',T('回放链接（选填）','Replay URL (optional)'),'url')}<div id="courseError" role="alert" class="danger"></div></div>`,T('应用','Apply'),()=>{
 const x={};for(const name of Object.keys(c))x[name]=$('#c_'+name).value.trim();
 if(!x.id||!x.review||!host.personal&&(!x.lesson||x.done==='yes'&&!x.date)){$('#courseError').textContent=T('请补全课堂编号、Lesson ID、看课日期及已完课的完课日期。','Enter IDs, review date and, if completed, completion date.');return}
 if(x.url&&!safeUrl(x.url)){$('#courseError').textContent=T('请填写有效的网页链接。','Enter a valid URL.');return}
 const err=host.check(x.id);if(err){$('#courseError').textContent=err;return}
 model.course=x;closeDlg();header();persist()
 },cancel())
 const done=$('#c_done'),date=$('#c_date');
 for(const name of host.locked)$('#c_'+name).disabled=true;
 done.onchange=()=>{date.disabled=host.locked.includes('date')||done.value==='no';date.value=done.value==='no'?'':date.value||host.course.date};
 done.onchange();
}
function safeUrl(v){try{let u=new URL(v);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password}catch{return false}}
function replay(){
 if(safeUrl(model.course.url)){window.open(model.course.url,'_blank','noopener,noreferrer');return}
 if(host.personal)return msg(T('原记录未提供有效回放链接。','The original record has no valid replay URL.'));
 msg(T('请先在课程详情填写回放链接。','Add a replay URL in Lesson details.'));
}
function report(){
 const notes=sorted(model.notes),issues=notes.filter(x=>x.kind==='issue').length,missing=model.scores.filter((_,i)=>rowError(i)).length,unsaved=['issue','spark'].filter(k=>dirty(model.drafts[k]));
 const list=[1,7,9].map(n=>{
  let rows='';
  model.scores.forEach((v,i)=>{
   if(!v||band(v)!==band(n))return;
   const items=own(i).map(x=>`<div class="linked">${esc(period(x))} · ${roots()[x.root]||'—'} · ${esc(x.text)}</div>`).join('')+linked(i).map(x=>`<div class="linked">${icon('link')} ${labels(x.kind)} · ${period(x)}　${esc(x.text)}</div>`).join('');
   if(items)rows+=`<div class="row"><b>${esc(dim(i).n)} · ${v}</b>${items}</div>`
  });
  return rows?`<h3>${band(n)} · ${n===1?'1–6':n===7?'7–8':'9–10'}</h3>${rows}`:''
 }).join('');
 modal(T('评分预览','Score preview'),`<div class="report"><div class="banner between"><strong>Class ${esc(model.course.id)} · ${esc(model.course.level)}</strong><h2>${total()} / 100</h2></div>
 <div class="summary"><span>${T('已评分','Scored')} ${model.scores.filter(Boolean).length}/8</span><span>${labels('issue')} ${issues}</span><span>${labels('spark')} ${notes.length-issues}</span></div>
 ${missing||unsaved.length?`<p class="danger">${missing?T(missing+' 项需补全评分或原因。',missing+' incomplete dimensions. '):''}${unsaved.length?T('还有未保存的看课记录，请先保存或清空。','Please save or clear your draft notes.'):''}</p>`:''}
 <div class="pair">${model.scores.map((v,i)=>`<div class="between">${b('jump:'+i,esc(dim(i).n),'quiet')}<b class="${rowError(i)?'danger':v<=6?'warn':'accent'}">${v||'—'}</b></div>`).join('')}</div><hr style="border:0;border-top:1px solid var(--line);margin:18px 0">
 ${list||T('未填写打分原因','No score reasons')}<h3>${T('看课记录','Lesson notes')} · ${notes.length}</h3>${notes.map(n=>`<div class="row">${noteText(n)}${thumbs(n)}<small>${n.dims.map(i=>esc(dim(i).n)).join(' · ')}</small></div>`).join('')}
 </div>`,'',null,b('close',T('返回评分','Back'),'btn')+b('save',saveLabel(),'primary'))
}
function jump(i,err=false){
 closeDlg();document.body.classList.remove('showNotes');
 const el=$('#d'+i);
 if(err)$('#err'+i).textContent=rowError(i);
 el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.remove('flash');void el.offsetHeight;el.classList.add('flash')
}
function firstMissing(){
 let i=model.scores.findIndex((v,i)=>v&&rowError(i));if(i<0)i=model.scores.findIndex(v=>!v);
 if(i>=0)jump(i,true)
}
async function save(){
 if(doingSave)return;
 closeDlg();
 if(uploading)return msg(T('请等待截图处理完成','Wait for image processing'));
 const draft=['issue','spark'].find(k=>dirty(model.drafts[k]));
 if(draft){setActive(draft);$('.editorMsg').textContent=T('请先保存或清空这条记录。','Save or clear this note first.');return}
 if(model.scores.some((_,i)=>rowError(i))){firstMissing();return}
 if(!model.course.id||!model.course.review||!host.personal&&(!model.course.lesson||model.course.done==='yes'&&!model.course.date)){courseDialog();return}
 const evidence={_desk:1,_notes:[]},issues=[],highlights=[],pictures=[];
 for(const n of model.notes){
   const issue=n.kind==='issue', list=issue?issues:highlights;
   const error=evidenceError(n,issue);if(error){msg(error);return}
   evidence._notes.push({id:n.id,kind:n.kind,pos:list.length,dims:n.dims,pictures:n.pictures.length});
   n.pictures.forEach((url,pos)=>pictures.push({note_id:n.id,pos,jpeg:url.split(',')[1]}));
   const fields={note_id:n.id,start:n.start,end:n.end};
   list.push(issue?{...fields,id:n.issueId||null,time:period(n),description:n.text,root:rawRoots[n.root],impact_v21:rawImpacts[n.severity]}:{...fields,text:n.text});
 }
 if(pictures.length>20||JSON.stringify(pictures).length>4150000)return msg(T('每节课最多 20 张截图，压缩后合计不超过 3 MB。','Limit screenshots to 20 and 3 MB compressed per score.'));
 const reasons=model.scores.map((v,i)=>{
   const entries=own(i).map(x=>({id:x.id||uid(),text:x.text.trim(),start:norm(x.start),end:norm(x.end),root:rawRoots[x.root]}));
   for(const n of linked(i))entries.push({id:n.id,note_id:n.id,start:n.start,end:n.end,text:n.text,root:rawRoots[n.root]||''});
   const first=entries[0]||{};
   evidence[i]={kind:v<=6?'low':v>=9?'high':'other',entries,start:first.start||'',end:first.end||'',root:first.root||''};
   return first.text||null;
 });
 const c=model.course;
 const row={date:c.review,type:c.type==='trial'?'体验课':'正式课',level:c.level,lesson:c.lesson,class_id:c.id,teacher:c.teacher,
   country:c.country,done:c.done==='yes'?'完课':'未完课',completion_date:c.done==='yes'?c.date:null,
   course_version:c.version||null,camera:c.camera==='on'?'开':'未开',url:c.url,s:model.scores.slice(),total:Number(total()),
   issues:host.record?.issues||null,sugg:model.suggestion.trim(),reasons,reason_evidence:evidence,
   highlights_v21:highlights,scorer_note_v21:model.note.trim()||null,rubric:'V2.1'};
 doingSave=true;document.body.inert=true;msg(T('正在保存评分…','Saving score…'));
 try{
   await host.save(row,issues,pictures,finish);
 }catch(e){msg(e.message||T('未能保存，请重试。','Could not save. Please retry.'))}
 finally{doingSave=false;document.body.inert=false}
}
async function finish(){
 finished=true;clearTimeout(persistTimer);
 try{await storage('delete',draftKey)}catch{}
}
async function resetDialog(){
 if(!confirm(host.record?T('放弃未保存的修改并返回？','Discard edits and go back?'):T('清空这节课的打分和看课记录？','Clear current scores and lesson notes?')))return;
 await finish();
 if(host.record){host.leave();return}
 const course=model.course;
 model=fromScore(null,[]);if(host.assigned)model.course=course;
 changed=false;finished=false;active='issue';host.clear();hideDrawer();paint();window.scrollTo(0,0);
 if(!model.course.id)courseDialog()
}
function updateInput(e){
 const el=e.target;if(!el.dataset.field)return;
 const [source,i,j,key]=el.dataset.field.split(':'),target=source==='r'?model.reasons[i][j]:model.drafts[i],prop=key||j;
 if(!target)return;
 if((e.type==='focusout'||e.type==='change')&&['start','end'].includes(prop))el.value=norm(el.value);
 // Blur fires between pointerdown and click. Keep the clicked button mounted.
 const modified=target[prop]!==el.value;
 target[prop]=el.value;
 if(!modified)return;
 if(e.type==='focusout'||(e.type==='change'&&el.tagName!=='SELECT')){persist();return}
 if(source==='n'&&!narrow.matches)renderNoteBar();
 if(source==='r'){setFlag(+i);$('#err'+i).textContent='';footer()}else if($('.editorMsg'))$('.editorMsg').textContent='';
 persist();
}
document.addEventListener('input',updateInput);document.addEventListener('change',updateInput);document.addEventListener('focusout',updateInput);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dlg.open&&document.body.classList.contains('showNotes'))hideDrawer()});
document.addEventListener('click',async e=>{if(!model||doingSave||finished)return;
 const btn=e.target.closest('[data-act]');if(!btn)return;
 const [a,arg,extra]=btn.dataset.act.split(':'),i=Number(arg),j=Number(extra);
 const draft=model.drafts[active];
 if(uploading&&['toggle','quick','compose','noteSave','cancelDraft','new','delete','reset','load','edit'].includes(a))return msg(T('请等待截图处理完成','Wait for image processing'));
 switch(a){

 case 'rules':rules();break;
 case 'guide':case 'rubric':standards(i,a==='rubric');break;
 case 'close':closeDlg();break;
 case 'apply':modalFn?.();break;
 case 'course':courseDialog();break;
 case 'replay':replay();break;
 case 'score':{
 model.scores[i]=j;
 if(j>6)model.reasons[i]=own(i);
 row(i);footer();persist();break}
 case 'addReason':{
 let idx=model.reasons[i].findIndex(x=>!(x.start||x.end||x.root||x.text));if(idx<0)idx=model.reasons[i].push(emptyReason())-1;
 row(i);const el=$('[data-field="r:'+i+':'+idx+':start"]');el.focus({preventScroll:true});el.closest('.reason').scrollIntoView({block:'nearest'});persist();break}
 case 'rmReason':model.reasons[i].splice(j,1);row(i);footer();persist();break;
 case 'unlink':linkNote(extra,i,false);redrawEvidence([i]);renderNotes();break;
 case 'cite':cite(i);break;
 case 'dims':chooseDims();break;
 case 'unchip':draft.dims=draft.dims.filter(v=>v!==i);renderNotes();persist();break;
 case 'toggle':setActive(active===arg?'':arg);break;
 case 'new':case 'compose':{
 const n=model.drafts[arg],editing=model.notes.some(x=>x.id===n.id);
 if((active===arg&&a==='new'||extra!==undefined)&&editing){if(!confirm(T('结束当前编辑并新建记录？未保存的修改会丢失。','Discard current edits and start a new note?')))return;model.drafts[arg]=blankNote(arg)}
 if(extra!==undefined&&!model.drafts[arg].dims.includes(j))model.drafts[arg].dims.push(j);
 closeDlg();setActive(arg,true);break}
 case 'quick':setActive(arg,true);break;
 case 'closeNotes':hideDrawer();break;
 case 'timeline':showTimeline();break;
 case 'impact':impactInfo();break;
 case 'noteSave':storeNote();break;
 case 'edit':editNote(arg);break;
 case 'delete':removeNote(arg);break;
 case 'cancelDraft':if(!dirty(draft)||confirm(T('放弃这条记录未保存的内容？','Discard unsaved changes to this note?'))){model.drafts[arg]=blankNote(arg);renderNotes();persist()}break;
 case 'upload':$('#upload').click();break;
 case 'delImg':draft.pictures.splice(i,1);$('#shots').innerHTML=thumbs(draft,true);renderNoteBar();persist();break;
 case 'zoom':{const n=arg==='draft'?draft:model.notes.find(x=>x.id===arg);modal(T('截图预览','Screenshot'),`<img class="zoom" src="${n.pictures[j]}" alt="${T('截图','Screenshot')}">`);break}
 case 'jump':jump(i);break;
 case 'gotoMissing':firstMissing();break;
 case 'preview':report();break;
 case 'save':await save();break;
 case 'backPersonal':if(host.personal&&!uploading){await writeDraft();host.leave()}break;
 case 'reset':resetDialog();break;
 }
});
