// Standalone personal workspace. Keep both drafts and submitted records out of S.mine/S.all.
window.TQAPersonal=({S,API,panel,LANG,DIMS,esc,toast,today})=>{
 const $=s=>document.querySelector(s),t=(zh,en)=>LANG==='en'?en:zh;
 const eligible=()=>!!(S.uid&&S.member&&(S.isAdmin||S.isExpert));
 const list=$('#personalList'),history=$('#personalHistory'),area=$('#personalArea');
 const label=t('自主看课','Personal study'),my=t('我的记录','My records');
 const confidential=t('仅自己可见，不计入平台统计，也不会完成正式复评任务。','Only you can see your work. It does not affect reports or complete review tasks.');
 const key='personal-history';
 let actor='',generation=0,frame=null,observe=null,edit=false,writing=false,openId='',picked=false;
 const filters={personal:{},[key]:{}};
 const kind=x=>LANG==='zh'?x:({'体验课':'Trial','正式课':'Regular','未完课':'Incomplete','完课':'Completed','课程':'Content','级别':'Level','产品':'Product','识别':'Recognition','教学':'Teaching','待查':'To investigate','轻微影响':'Minor','明显影响':'Noticeable','严重影响':'Severe'})[x]||x;
 const video=url=>{try{const u=new URL(url);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}};
 const replay=c=>video(c.url)?`<a href="${esc(video(c.url))}" class="psReplay" target="_blank" rel="noopener noreferrer">${t('回放','Replay')} ↗</a>`:`<span class="hint">${t('无回放','No replay')}</span>`;
 const button=(a,text,cls='')=>`<button type="button" class="btn ${cls}" data-ps="${a}">${text}</button>`;
 const score=n=>Number.isFinite(Number(n))&&n!=null?Number(n).toFixed(1):'—';
 const busy=()=>`<div class="card psEmpty" role="status">${t('正在读取…','Loading…')}</div>`;
 const valid=g=>eligible()&&S.uid===actor&&generation===g;
 function release(){
   try{frame?.contentWindow?.flushDraft?.()}catch{}
   observe?.disconnect();frame?.remove();frame=null;edit=false;panel?.edit(false);
   area.classList.remove('psActive')
 }
 function clear(){
   ++generation;release();actor='';openId='';picked=false;writing=false;
   filters.personal={};filters[key]={};list.replaceChildren();history.replaceChildren();
   $('#myStudyLink').hidden=true;
 }
 function returnToList(){
   if(writing)return;
   release();window.scrollTo(0,0);
 }
 $('#myStudyLink a').onclick=()=>{openId=''};
 function showDetail(id){
   openId=id;
   if(location.hash==='#'+key)render(key);else location.hash=key;
 }
 const fail=(el,e,back)=>{el.innerHTML=`<div class="card psEmpty"><p>${esc(t('暂时无法读取，请核对账号权限和网络。','Could not load. Check your access and connection.'))}</p>${button('retry',t('重新读取','Retry'))} ${back?button('back',t('返回列表','Back')):''}</div>`};
 function change(flag){edit=flag;panel?.edit(flag)}
 function start(c){
  if(frame||writing||!eligible())return;
  const who=S.uid;
  const f=frame=document.createElement('iframe'),current=()=>who===S.uid&&frame===f&&eligible();
  const str=v=>String(v??'');
  const course={id:c.class_id,review:today(),type:c.type==='体验课'?'trial':'formal',lesson:str(c.lesson),
   level:str(c.level),teacher:str(c.teacher),version:str(c.course_version),date:str(c.completion_date),
   country:str(c.country),done:c.done==='未完课'?'no':'yes',camera:c.camera==='未开'?'off':'on',url:c.url||''};
  const ctx={personal:true,lang:LANG,course,locked:Object.keys(course).filter(k=>k!=='review'),
   issues:[],record:null,hasPictures:false,assigned:true,check:()=>'',key:JSON.stringify(['personal-v21',who,c.class_id]),
   hint:label+' · '+t('仅自己可见 · 不计入统计','Private · Excluded from reports'),
   levels:{[course.level]:course.level||'—'},teachers:{[course.teacher]:course.teacher||'—'},
   change(){if(current())change(true)},clear(){if(current())change(false)},leave:returnToList,
   async save(row,issues,pictures,finish){
    if(writing||!current())throw Error(t('请核对账号状态','Check your account'));
    if(!confirm(t('提交后可查看评分对照，本次打分和笔记将锁定，每节课只能自主提交一次。确认提交？','Submit and lock this private score and its reasons for comparison?')))return;
    writing=true;
    try{
     const saved=await API.savePersonal(c.class_id,{score:row,issues,pictures});
     if(!saved?.saved)throw Error(t('未确认保存，请核对我的记录。','Check My records for submission status.'));
     await finish();
     if(!current())return;
     release();toast(t('自主评分已保存，仅自己可见','Personal score saved privately'));
     if(location.hash==='#personal')showDetail(c.class_id)
    }catch(e){
     if(e.code==='23505'&&current()){await finish();release();showDetail(c.class_id);return}
     throw Error(e.message||t('保存失败，请重试','Save failed. Retry.'))
    }finally{if(current()||actor===who)writing=false}
   }};
  f.id='personalDesk';f.title=label;f.src='./workspace.html?v=20261226-personal1';
  f.onload=async()=>{if(!current())return;
   try{await f.contentWindow.openDesk(ctx)}
   catch{release();toast(t('打分页加载失败，请重试','Please reopen the scoring page.'))}
  };
  area.classList.add('psActive');area.appendChild(f);
  const header=$('body>header.top');
  const measure=()=>{if(current())f.style.setProperty('--psOffset',header.getBoundingClientRect().bottom+'px')};
  measure();observe=new ResizeObserver(measure);observe.observe(header);
 }
 function rows(host,data,personalHistory){
  const filter=filters[personalHistory?key:'personal'];
  const options=(k,all,fn=kind)=>`<option value="">${all}</option>`+[...new Set(data.map(c=>c[k]).filter(Boolean))].sort().map(a=>`<option value="${esc(a)}" ${filter[k]===a?'selected':''}>${esc(fn(a))}</option>`).join('');
  const select=(k,title)=>`<select aria-label="${title}" data-filter="${k}">${options(k,title)}</select>`;
  const title=personalHistory?my+' · '+label:label;
  host.innerHTML=`<div class="card psIntro"><div class="psLine"><h1>${title}</h1>
    <div class="row">${personalHistory?`<a class="btn" href="#personal">${t('选择课程','Choose lesson')}</a>`:`<a class="btn" href="#personal-history">${t('我的自主看课记录','My personal scores')} →</a>`}</div></div>
    <p>${confidential}</p>${!personalHistory?`<p class="hint">${t('每个 Class ID 只能自主提交一次。提交后可对照原打分者的分数和原因。','One private submission per Class ID. Submit independently to see the original scores and reasons.')}</p>`:''}</div>
    <div class="card"><div class="psFilters"><input type="search" data-filter="q" aria-label="${t('搜索课程','Search lessons')}" placeholder="Class ID / Lesson ID / ${t('老师','Teacher')}" value="${esc(filter.q||'')}">
     ${select('type',t('全部课程','All types'))}${select('level',t('全部级别','All levels'))}
     ${personalHistory?'':`<select data-filter="status" aria-label="${t('看课状态','Status')}"><option value="">${t('全部状态','All statuses')}</option><option value="new" ${filter.status==='new'?'selected':''}>${t('未自主评分','Not yet scored')}</option><option value="saved" ${filter.status==='saved'?'selected':''}>${t('已自主评分','Scored privately')}</option></select>`}
     ${button('retry',t('刷新','Refresh'))}</div><div class="psResults"></div></div>`;
  const out=host.querySelector('.psResults');
  function draw(){
   const q=(filter.q||'').trim().toLowerCase();
   const group=data.filter(c=>(!q||[c.class_id,c.lesson,c.teacher].some(x=>String(x||'').toLowerCase().includes(q)))&&
    (!filter.level||filter.level===c.level)&&(!filter.type||filter.type===c.type)&&(!filter.status||c.saved===(filter.status==='saved')));
   const pages=Math.max(1,Math.ceil(group.length/20)),p=filter.page=Math.min(pages,filter.page||1);
   const slice=group.slice((p-1)*20,p*20);
   out.innerHTML=`<div class="psLine psNav"><span>${t('共 '+group.length+' 节课',group.length+' lessons')}</span><div class="row">${p>1?button('prev',t('上一页','Prev'),'sm'):''}<span>${p} / ${pages}</span>${p<pages?button('next',t('下一页','Next'),'sm'):''}</div></div>`+
    (slice.map((c,i)=>`<article class="psLesson"><div><b>Class ${esc(c.class_id)}</b><small>Lesson ${esc(c.lesson||'—')} · ${esc(c.teacher||'—')}</small></div>
     <div>${esc(c.level||'—')} · ${esc(kind(c.type)||'—')}<small>${esc(c.lesson_type||c.country||'')}</small></div>
     <div>${esc((personalHistory?c.date:c.completion_date)||'—')}<small>${personalHistory?t('看课日期','Watched'):t('完课日期','Completed')}</small></div>
     <div>${personalHistory?`<strong>${score(c.total)}</strong><small>${t('个人总分','My total')}</small>`:replay(c)}</div>
     ${button('pick-'+i,personalHistory||c.saved?t('查看对照','Compare'):t('自主打分','Score privately'),personalHistory||c.saved?'sm':'primary sm')}</article>`).join('')||`<div class="psEmpty">${t('暂无符合条件的课程','No matching lessons')}</div>`);
   out.onclick=e=>{
    const a=e.target.closest('[data-ps]')?.dataset.ps||'';
    if(a==='prev'||a==='next'){filter.page+=a==='prev'?-1:1;draw();host.scrollIntoView({block:'start'});return}
    if(!a.startsWith('pick-'))return;
    const c=slice[Number(a.slice(5))];if(!c)return;
    if(personalHistory||c.saved)showDetail(c.class_id);else start(c)
   }
  }
  host.querySelectorAll('[data-filter]').forEach(el=>el.oninput=()=>{filter[el.dataset.filter]=el.value;filter.page=1;draw()});
  draw()
 }
 const range=x=>[x.start,x.end].filter(Boolean).join('–')||x.time||'';
 const bodyText=x=>`<p class="psText">${esc(x)}</p>`;
 function reasons(r,i){
  const ev=r.reason_evidence?.[i]||{};
  const items=ev.entries?.length?ev.entries:r.reasons?.[i]?[{...ev,text:r.reasons[i]}]:[];
  return items.length?items.map(x=>`<small>${esc([range(x),kind(x.root)].filter(Boolean).join(' · '))}</small>${bodyText(x.text)}`).join(''):''
 }
 function detail(v,g){
  const c=v.course,mine=v.mine,all=[mine,...v.originals],meta=mine.reason_evidence._notes;
  const notes=meta.map(n=>({...n,data:(n.kind==='issue'?v.issues:mine.highlights_v21)[n.pos]})).filter(n=>n.data);
  const name=(r,i)=>i===0?t('我的自主评分','My personal score'):(r.name||t('打分人','Scorer'));
  const tags=x=>x.rubric==='Unspecified'?t('版本未标注','Unspecified rubric'):x.rubric;
  const row=(x,i)=>`<div class="psNote"><div class="psLine"><b>${x.kind==='issue'?t('问题','Issue'):t('高光','Highlight')} · ${esc(range(x.data))}</b>
    <span>${esc([kind(x.data.impact_v21),kind(x.data.root)].filter(Boolean).join(' · '))}</span></div>
    ${bodyText(x.data.description||x.data.text)}
    <small>${esc(x.dims.map(d=>DIMS[d]?.n).filter(Boolean).join(' · '))}</small>
    ${x.pictures?button('photos-'+i,t('查看截图','Screenshots')+' ('+Number(x.pictures)+')','sm'):''}<div class="psPhotos"></div></div>`;
  history.innerHTML=`<div class="card psIntro"><div class="psLine"><div><h1>${label} · Class ${esc(c.class_id)}</h1>
    <p>${esc([c.level,kind(c.type),'Lesson '+(c.lesson||'—'),c.teacher,mine.date].filter(Boolean).join(' · '))}</p></div>
    <div class="row">${replay(c)}${button('back',my)} <a href="#personal" class="btn">${t('继续选课','More lessons')}</a></div></div><p>${confidential}</p></div>
    <section class="card"><h2>${t('评分对照','Score comparison')}</h2>
    ${v.waiting?`<p class="notice">${t('这节课还有待完成的正式复评。完成后重新打开即可查看对照。','Complete the assigned review before viewing the original scores.')}</p>`:v.originals.length?'':`<p class="hint">${t('暂无其他打分者的记录','No other scorer records available.')}</p>`}
    <div class="tbl"><table class="psCompare"><thead><tr><th>${t('评分维度','Dimension')}</th>${all.map((r,i)=>`<th>${esc(name(r,i))}<small>${esc(tags(r))}</small></th>`).join('')}</tr></thead>
    <tbody><tr><th>${t('加权总分','Weighted total')}</th>${all.map(r=>`<td><strong>${score(r.total)}</strong></td>`).join('')}</tr>
    ${DIMS.map((d,i)=>`<tr><th>${esc(d.n)}</th>${all.map((r,j)=>`<td><b>${esc(r.s[i])}</b>${j&&r.rubric==='V2.1'&&r.s[i]!==mine.s[i]?` <span class="psDelta">${t("比我","vs. me ")}${r.s[i]>mine.s[i]?'+':''}${r.s[i]-mine.s[i]}</span>`:''}${reasons(r,i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>
    <div class="card"><h2>${t('我的看课记录','My notes')}</h2>${notes.map(row).join('')||'—'}${mine.scorer_note_v21?bodyText(t('备注 · ','Notes · ')+mine.scorer_note_v21):''}${mine.sugg?bodyText(t('建议 · ','Suggestions · ')+mine.sugg):''}</div>`;
  history.querySelectorAll('[data-ps^="photos-"]').forEach(btn=>btn.onclick=async()=>{
   const item=notes[+btn.dataset.ps.split('-')[1]],out=btn.nextElementSibling;
   if(out.childElementCount){out.hidden=!out.hidden;return}
   btn.disabled=true;
   try{
    const pics=await API.personal('images',c.class_id);if(!valid(g))return;
    for(const pic of pics.filter(x=>x.note_id===item.id)){
     const img=new Image();img.src='data:image/jpeg;base64,'+pic.jpeg;img.alt=t('截图','Screenshot');out.append(img)
    }
   }catch{toast(t('截图读取失败，请重试。','Please retry loading images.'))}
   finally{btn.disabled=false}
  });
 }
 async function render(view){
  if(!eligible())return;
  if(actor&&actor!==S.uid)clear();
  actor=S.uid;
  const hist=view===key,host=hist?history:list,g=++generation;
  const selected=hist?openId:'';
  if(!hist){openId='';if(frame)return}
  host.innerHTML=busy();window.scrollTo(0,0);
  host.onclick=e=>{
   const a=e.target.closest('[data-ps]')?.dataset.ps;
   if(a==='back'||a==='retry'){if(a==='back')openId='';render(view)}
  };
  try{
   const data=await API.personal(selected?'detail':hist?'mine':'catalog',selected||null);
   if(!valid(g))return;
   if(selected)detail(data,g);
   else{
    rows(host,data,hist);
    if(!hist&&panel?.personalClass&&!picked){
     picked=true;const c=data.find(x=>x.class_id===panel.personalClass);
     if(c){if(c.saved)showDetail(c.class_id);else start(c)}
     else toast(t('此课没有可用的打分者记录。','No eligible scorer record for this class.'))
    }
   }
  }catch(e){if(valid(g))fail(host,e,selected)}
 }
 return {render,clear,eligible}
};
