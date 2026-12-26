(function(){
"use strict";
const panel=window.TQAPanel;
const myAssignments=panel?.workbench==='tasks-mine';
let knownClasses=new Set();
if(panel?.invalid)return;
const LANG = window.TQA_I18N?.lang || 'zh';
const DIMS = window.TQA_V21?.[LANG]?.dimensions;
const RUBRIC = 'V2.1';
const V21 = window.TQA_V21?.[LANG];
if(!V21 || !DIMS || DIMS.length !== 8 || V21.guide.length !== 48) throw new Error('V2.1 评分标准未加载');
const QUICK = V21.guide;
const GUIDE_KEYS = V21.guideKeys;
const SHORT = LANG==='en' ? ['Presence','Language','Interaction','Output','Correction','Rapport','TPR','Strategy'] : ['热情','语速','互动','输出','纠错','关系','TPR','策略'];
const ROOTS = ['课程','级别','识别','教学','产品','待查'];
const PRIS = ['P0','P1','P2','P3'];
const LEVELS = ['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6','Lv7','Lv8'];
const ROOT_TO = {'课程':'课程产品 / 教研','级别':'定级 / 排课','识别':'模型 / 工程','教学':'Prompt / 教学策略','产品':'产品 / 工程','待查':'专家复核'};
const DEFAULT_CFG = {roles:{}, teachers:['Kim','Leo','Max'],
  targets:{diff:[2,1], pass:[0.85,0.90], icc:[0.75,0.80], dim:[0.95,0.95]},
  export:{module:'课中 In-Class', channel:'TQA打分', local:'非本地化 / 通用'},
  review:{enabled:true, days:[2,3,4,5], daily_min:2, daily_max:5, weekly_min:10, weekly_max:20, per_scorer_min:2, levels:['Lv1','Lv2','Lv3','Lv4'], pool_days:14}};
const WD=LANG==='en'?['','Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['','周一','周二','周三','周四','周五','周六','周日'];
const $ = s => document.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f1 = v => (v==null||isNaN(v))?'—':(Math.round(v*10)/10).toFixed(1);
const f2 = v => (v==null||isNaN(v))?'—':(Math.round(v*100)/100).toFixed(2);
const pct = v => (v==null||isNaN(v))?'—':Math.round(v*100)+'%';
const sgn = v => (v==null||isNaN(v))?'—':((v>0?'+':v<0?'−':'')+Math.abs(Math.round(v*100)/100).toFixed(2));
const rubricLabel = v => v==='Unspecified'?(LANG==='en'?'Unspecified':'未标注'):(v||'—');
const today = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const localDay = iso => { if(!iso) return ''; const d=new Date(iso); if(isNaN(d)) return ''; return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const addDays = (s,n) => { const d=new Date(s+'T00:00:00'); d.setDate(d.getDate()+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const weighted = s => (s.every(v=>typeof v==='number')) ? Math.round(s.reduce((a,v,i)=>a+v*DIMS[i].w,0)*100)/10 : null;
// Fixed for one form: sorting independent exponential keys samples tied scores by weight without replacement.
const reasonTieKeys = () => DIMS.map(d=>-Math.log(1-Math.random())/d.w);
let toastT; function toast(m){ const t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('on'),2600); }

const S = { uid:null, email:'', member:null, isAdmin:false, isOwner:false, myName:'',
  cfg:JSON.parse(JSON.stringify(DEFAULT_CFG)), mine:[], all:[], members:[], loaded:false,
  scores:Array(8).fill(null), editing:null, needName:false, renaming:false, progAxis:'scored', filter:{from:'',to:'',type:'',rev:[],level:'',rubric:RUBRIC}, openRow:null, includeUnfmt:false, authMode:'login',
  isExpert:false, tasks:[], myTasks:[], fromTask:null, cmpOpen:null, cmpData:{}, rvWeek:null,
  trialPeriods:[], trialLabels:{}, trialReady:false, feedbacks:[], boardGroup:'regular', reviewSelected:new Set(),
  canSync:false, reasons:Array(8).fill(''), reasonEvidence:{}, reasonItems:[], originalReasonState:null, reasonKeys:reasonTieKeys(), issueRows:[], issuesBy:{}, syncItems:null, syncState:{}, syncCopied:false, openPair:null,
  reasonOverrides:{}, entryReasonOverrides:{}, reasonLoadError:'', reasonFilter:{axis:'watched',from:'',to:'',dim:'',score:'',level:'',scorer:'',classId:'',teacher:'',root:'',group:'regular'} };

/* ---------------- data layer (Supabase) ---------------- */
const CONF = window.TQA_CONFIG || {};
const API = panel?.API || window.__TQA_MOCK_API || makeApi();
function makeApi(){
  if(!window.supabase||!CONF.supabaseUrl||/YOUR_/.test(CONF.supabaseUrl)) return null;
  const sb = window.supabase.createClient(CONF.supabaseUrl, CONF.supabaseAnonKey, {auth:{persistSession:true,autoRefreshToken:true}});
  const un = async p => { const {data,error} = await p; if(error) throw error; return data; };
  const pageAll = async mk => { const out=[]; for(let f=0;;f+=1000){ const d=await un(mk().range(f,f+999)); out.push(...d); if(d.length<1000) break; } return out; };
  return {
    sb,
    personal: (action,cls=null)=>un(sb.rpc('personal_study_v21',{p_action:action,p_class:cls,p_form:null})),
    savePersonal: (cls,form)=>un(sb.rpc('personal_study_v21',{p_action:'submit',p_class:cls,p_form:form})),
    saveObservation: params=>un(sb.rpc('save_observation_v21',params)),
    pictures: id=>un(sb.from('observation_pictures_v21').select('note_id,pos,jpeg').eq('score_id',id).order('pos')),
    saveScoreBundle: params => un(sb.rpc('save_score_bundle_v21', params)),
    session: async()=> (await sb.auth.getSession()).data.session,
    onAuth: cb => sb.auth.onAuthStateChange((ev,s)=>cb(ev,s)),
    signIn: (email,password)=> un(sb.auth.signInWithPassword({email,password})),
    signOut: ()=> sb.auth.signOut(),
    setPassword: password => un(sb.auth.updateUser({password})),
    account: async (action,email,password) => { const {data,error}=await sb.functions.invoke('tqa-account',{body:{action,email,password}});
      if(error) throw error; if(!data||!data.ok) throw {friendly:true,message:(data&&data.error)||'操作失败'}; return true; },
    claim: async()=> (await un(sb.rpc('claim_membership_v21')))[0]||null,
    setMyName: name => un(sb.rpc('set_my_name',{p_name:name})),
    // The index is enough to detect duplicate classes and label assignment rows.
    // Join only the requesting member's own records and never preload pictures.
    memberRecords:(uid,mode,cls)=>pageAll(()=>{
      const fields=mode==='index'?'id,user_id,class_id,rubric,created_at,source,import_role,trial_score_labels_v21(is_trial)':
        mode==='class'?'*,issues_v21(*)':'*,issues_v21(*),trial_score_labels_v21(is_trial),score_feedback_v21(*)';
      let q=sb.from('scores_v21').select(fields).eq('user_id',uid);
      if(mode!=='history')q=q.eq('rubric',RUBRIC);
      if(mode==='class')q=q.eq('class_id',cls);
      return q.order('created_at').order('id');
    }),
    scores: uid => pageAll(()=>{ let q=sb.from('scores_v21').select('*').order('created_at'); if(uid) q=q.eq('user_id',uid); return q; }),
    insertScore: row => un(sb.from('scores_v21').insert(row).select().single()),
    updateScore: (id,row) => un(sb.from('scores_v21').update(row).eq('id',id).select().single()),
    deleteScore: id => un(sb.from('scores_v21').delete().eq('id',id)),
    members: () => un(sb.from('members').select('*').order('created_at')),
    addMember: m => un(sb.from('members').insert(m)),
    updateMember: (email,patch) => un(sb.from('members').update(patch).eq('email',email).select()),
    deleteMember: email => un(sb.from('members').delete().eq('email',email)),
    config: async()=> { const d=await un(sb.from('app_config_v21').select('data').eq('id',1).maybeSingle()); return d?d.data:{}; },
    saveConfig: data => un(sb.from('app_config_v21').update({data,updated_at:new Date().toISOString()}).eq('id',1).select()),
    trackingInfo: () => Promise.all([
      pageAll(()=>sb.from('tqa_tracking_batches_v21').select('batch_id').order('batch_id')),
      pageAll(()=>sb.from('tqa_rating_changes_v21').select('rev,score_id,new_type').order('rev'))
    ]),
    scoringTasks: () => un(sb.rpc('list_scoring_tasks_v21')),
    previewScoringBatch: p => un(sb.rpc('preview_scoring_batch_v21',p)),
    publishScoringBatch: p => un(sb.rpc('publish_scoring_batch_v21',p)),
    startScoringTask: id => un(sb.rpc('start_scoring_task_v21',{p_id:id})),
    manageScoringTask: p => un(sb.rpc('manage_scoring_task_v21',p)),
    reviewTasks: () => pageAll(()=>sb.from('review_tasks_v21').select('*').order('task_date').order('created_at')),
    myReviewTasks: () => un(sb.rpc('my_review_tasks_v21')),
    genReview: () => un(sb.rpc('generate_review_tasks_v21',{p_manual:true})),
    cancelReview: id => un(sb.rpc('cancel_review_task_v21',{p_id:id})),
    addReview: cls => un(sb.rpc('add_review_task_v21',{p_class:cls})),
    addReviewScore: id => un(sb.rpc('add_review_score_v21',{p_score:id})),
    startReview: id => un(sb.rpc('start_review_task_v21',{p_id:id})),
    trialPeriods: uid => {const q=sb.from('trial_periods_v21').select('*').order('started_at');return un(uid?q.eq('user_id',uid):q)},
    setTrial: (id,enable,start) => un(sb.rpc('set_trial_v21',{p_user:id,p_enable:enable,p_start:start||null})),
    trialLabels: () => pageAll(()=>sb.from('trial_score_labels_v21').select('score_id,is_trial').order('score_id')),
    setTrialScore: (id,trial) => un(sb.rpc('set_trial_score_v21',{p_score:id,p_trial:trial})),
    feedbacks: ids => pageAll(()=>{const q=sb.from('score_feedback_v21').select('*').order('created_at');return ids?q.in('score_id',ids):q}),
    addFeedback: (id,body) => un(sb.rpc('add_score_feedback_v21',{p_score:id,p_body:body})),
    reviewCompare: id => un(sb.rpc('review_compare_v21',{p_id:id})),
    issues: uid => pageAll(()=>{ let q=sb.from('issues_v21').select('*').order('created_at'); if(uid) q=q.eq('user_id',uid); return q; }),
    insertIssues: rows => un(sb.from('issues_v21').insert(rows).select()),
    updateIssue: (id,row) => un(sb.from('issues_v21').update(row).eq('id',id).select().single()),
    deleteIssues: ids => un(sb.from('issues_v21').delete().in('id',ids)),
    syncPending: () => un(sb.rpc('pending_observations_v21')),
    syncApply: (groups,ignore) => un(sb.rpc('sync_apply_v21',{p_groups:groups,p_ignore:ignore})),
    reasonOverrides: () => pageAll(()=>sb.from('reason_root_overrides_v21').select('*').order('score_id')),
    setReasonRoot: (scoreId,dim,root) => un(sb.rpc('set_reason_root_v21',{p_score:scoreId,p_dim:dim,p_root:root})),
    entryReasonOverrides: () => pageAll(()=>sb.from('reason_entry_root_overrides_v21').select('*').order('score_id')),
    setEntryReasonRoot: (scoreId,dim,entryId,root) => un(sb.rpc('set_reason_entry_root_v21',{p_score:scoreId,p_dim:dim,p_entry:entryId,p_root:root}))
  };
}
function fromDb(r){ return { id:r.id, user_id:r.user_id, import_role:r.import_role, source:r.source, date:r.date, type:r.type, level:r.level, lesson:r.lesson,
  classId:r.class_id, teacher:r.teacher, country:r.country, done:r.done, completionDate:r.completion_date, courseVersion:r.course_version,
  camera:r.camera, url:r.url, s:r.s?r.s.map(Number):Array(8).fill(null), archived:!r.s,
  total:r.total==null?null:Number(r.total), hl:r.hl, issues:r.issues, sugg:r.sugg, rubric:r.rubric||null,
  reasons:Array.isArray(r.reasons)?r.reasons.slice(0,8).concat(Array(8).fill(null)).slice(0,8):Array(8).fill(null),
  highlights:Array.isArray(r.highlights_v21)?r.highlights_v21:[], lessonType:r.lesson_type_v21||'', scorerNote:r.scorer_note_v21||'',
  reasonEvidence:r.reason_evidence&&typeof r.reason_evidence==='object'?r.reason_evidence:{},
  createdAt:r.source==='首批导入'?null:r.created_at, updatedAt:r.updated_at }; }
function errMsg(e){ if(e&&e.friendly) return e.message; const m=(e&&(e.message||e.error_description))||'';
  if(/Invalid login/i.test(m)) return '邮箱或密码不对';
  if(/already registered|already exists/i.test(m)) return '这个邮箱已经设置过密码，请直接登录';
  if(/Password should be/i.test(m)) return '密码太短，至少 8 位';
  if(/Email not confirmed/i.test(m)) return '邮箱还没验证，请联系管理员';
  if(e&&e.code==='23505') return '这节课你已经打过分了，请在"我的记录"里编辑';
  if(/Failed to fetch|NetworkError|network/i.test(m)) return '网络连接失败，请检查网络后再试';
  if(/row-level security|permission/i.test(m)) return '没有权限执行这个操作';
  return m||'操作失败，请稍后再试'; }

/* ---------------- routing ---------------- */
const VIEWS=['score','mine','personal','personal-history','review','sync','low-reasons','high-reasons','board','setup','tasks-mine','tasks-admin','highlights'];
let authEpoch=0, resolving=true, legacyStale=false, legacyPending=null, tasksOnly=false, memberPages=null;
function route(){
  if(resolving)return;
  const shell=window.TQAShell;
  let v=location.hash.slice(1); if(VIEWS.indexOf(v)<0) v='score';
  if(panel?.workbench){
    const allowed=['personal','personal-history'];
    if(myAssignments)allowed.push('tasks-mine','mine','score');
    if(!allowed.includes(v))v=panel.workbench;
  }
  if((v==='board'||v==='setup'||v==='low-reasons'||v==='high-reasons'||v==='tasks-admin'||v==='highlights') && !S.isAdmin) v='score';
  if(v==='review' && !S.isAdmin && !S.isExpert) v='score';
  const privateTab=$('[data-v="personal"]');
  privateTab.hidden=!study.eligible();
  $('#myStudyLink').hidden=privateTab.hidden;
  if(!privateTab.hidden){
    privateTab.textContent=U.t('自主看课','Personal study');
    $('#myStudyLink a').textContent=U.t('我的自主看课记录 →','My personal scores →');
  }
  if((v==='personal'||v==='personal-history')&&!study.eligible())v='mine';
  if(v==='sync' && !S.isAdmin && !S.canSync) v='score';
  const signedOut=!S.uid, denied=!!S.uid&&!S.member;
  const gate=!signedOut&&!denied&&(S.needName||S.renaming);
  $('#auth').hidden=!signedOut; $('#denied').hidden=!denied; $('#gate').hidden=!gate;
  $('#tabs').hidden=signedOut||denied||S.needName;
  const show=!signedOut&&!denied&&!gate;
  // Only the managed workspace should fetch its data. Don't activate the
  // fallback score view or reveal the old page while resolving the route.
  if(show&&shell?.canOpen?.(S)){
    legacyStale=true;
    shell.route(S);
    return;
  }
  if(show&&tasksOnly&&v!=='tasks-admin'){tasksOnly=false;legacyStale=true}
  if(show&&legacyStale){
    if(!legacyPending){
      const epoch=authEpoch;
      shell.startLegacy();
      legacyPending=prepareLegacy(epoch).then(()=>{
        if(epoch!==authEpoch)return;
        legacyPending=null;legacyStale=false;paintWho();route();
      }).catch(err=>{
        if(epoch!==authEpoch)return;
        legacyPending=null;toast(errMsg(err));
        location.hash='manage';route();
      });
    }
    return;
  }
  document.querySelectorAll('[data-view]').forEach(el=>el.hidden=!show||el.dataset.view!==v);
  document.querySelectorAll('.tabs a').forEach(a=>{ if(a.dataset.v===(v==='personal-history'?'mine':v)) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
  if(!show){window.TQAShell?.route(S);return;}
  if(memberPages){window.TQAShell?.route(S);memberPages.enter(v);return;}
  if(v==='score')showWorkspace();
  if(v==='personal'||v==='personal-history')study.render(v);
  if(v==='tasks-mine') U.renderTasks(false); if(v==='tasks-admin') U.renderTasks(true); if(v==='highlights') U.renderHighlightsBoard(); if(v==='mine'){
    const user=S.uid;
    renderMine();
    U.refreshTasks().then(()=>{ if(user===S.uid&&location.hash==='#mine')renderMine(); });
  } if(v==='review') renderReview(); if(v==='sync') loadSync(); if(v==='low-reasons'||v==='high-reasons') renderReasonBoard(v); if(v==='board') renderBoard(); if(v==='setup') renderSetup();
  window.TQAShell?.route(S);
}
window.addEventListener('hashchange',route);

/* ---------------- score form ---------------- */
function newReasonItem(){ return {id:window.crypto?.randomUUID?.()||'e-'+Date.now()+'-'+Math.random().toString(36).slice(2),start:'',end:'',text:'',root:''}; }
function reasonItemsOf(r,i){
  const e=(r.reasonEvidence||{})[i]||{};
  if(Array.isArray(e.entries)&&e.entries.length) return e.entries.filter(x=>x&&typeof x.text==='string').map((x,j)=>({id:String(x.id||'entry-'+j),start:x.start||'',end:x.end||'',text:x.text||'',root:x.root||''}));
  const text=(r.reasons||[])[i]; return text?[{id:'legacy-0',start:e.start||'',end:e.end||'',text,root:e.root||''}]:[];
}
function renderReasonInputs(w,i){
  const items=S.reasonItems[i]||[newReasonItem()];
  w.querySelector('.why-fields').innerHTML=items.map((item,j)=>`<div class="reason-line" data-reason-line="${j}"><span class="hint">${j+1}.</span><input type="text" data-rfield="start" data-dim="${i}" data-entry="${j}" placeholder="开始 03:10" aria-label="开始时间" maxlength="8" value="${esc(item.start)}"><span>–</span><input type="text" data-rfield="end" data-dim="${i}" data-entry="${j}" placeholder="结束 03:25" aria-label="结束时间" maxlength="8" value="${esc(item.end)}"><input type="text" data-rfield="text" data-dim="${i}" data-entry="${j}" ${j===0?`id="why-${i}"`:''} maxlength="300" placeholder="老师做了什么、学生如何回应、为何支持此分数" aria-label="原因描述" value="${esc(item.text)}"><select data-rfield="root" data-dim="${i}" data-entry="${j}" aria-label="原因归因"><option value="">选择归因</option>${ROOTS.map(root=>`<option value="${root}" ${item.root===root?'selected':''}>${root}</option>`).join('')}</select>${j>0?`<button class="btn sm" type="button" data-remove-reason="${j}" data-dim="${i}">删除</button>`:''}</div>`).join('')+`<button class="linkbtn" type="button" data-add-reason="${i}">＋ 添加一条原因</button>`;
  w.dataset.reasonReady='1';
}
function buildDims(){
  const box=$('#dims');
  DIMS.forEach((d,i)=>{
    const el=document.createElement('div'); el.className='dim';
    el.innerHTML=`<div><div class="dn">${esc(d.n)}<small>${Math.round(d.w*100)}%</small></div><div class="dq">${esc(d.q)}</div></div>
      <div class="scale" role="group" aria-label="${esc(d.n)} 分数">${[1,2,3,4,5,6,7,8,9,10].map(v=>`<button type="button" data-d="${i}" data-v="${v}" aria-pressed="false">${v}</button>`).join('')}</div>
      <details><summary>快速指南 · ${esc(GUIDE_KEYS[i])}</summary><div class="guide">
        <div style="grid-column:1/-1">${['10','9','7–8','5–6','3–4','1–2'].map((label,j)=>`<div class="band"><b>${label}</b><span>${esc(QUICK[i*6+j])}</span></div>`).join('')}</div>
      </div></details>
      <details><summary>该维度完整标准 · 检查项与分档</summary><div class="guide">
        <div><h4>检查项</h4><ul>${d.c.map(c=>`<li>${esc(c)}</li>`).join('')}</ul><h4 style="margin-top:8px">只看</h4><p>${esc(d.only)}</p><h4 style="margin-top:8px">不在此扣分</h4><p>${esc(d.notin)}</p></div>
        <div><h4>分档</h4>${d.b.map(([k,t])=>`<div class="band"><b>${esc(k)}</b><span>${esc(t).replace(/\n/g,'<br>')}</span></div>`).join('')}</div>
      </div></details>
      <div class="why" data-why="${i}" hidden><button type="button" class="linkbtn" data-open="${i}">＋ 写打分原因（选填）</button><label for="why-${i}">打分原因</label><div class="why-fields"></div></div>`;
    box.appendChild(el);
  });
  box.addEventListener('click',e=>{ const b=e.target.closest('.scale button'); if(!b) return;
    const i=+b.dataset.d, v=+b.dataset.v; S.scores[i]=(S.scores[i]===v)?null:v; paintScores(); });
  box.addEventListener('click',e=>{ const o=e.target.closest('button[data-open]'); if(!o) return; const w=o.closest('.why'); w.dataset.open='1'; paintScores(); w.querySelector('[data-rfield="start"]').focus(); });
  box.addEventListener('click',e=>{ const b=e.target.closest('[data-add-reason],[data-remove-reason]'); if(!b) return;
    const i=b.dataset.addReason!=null?+b.dataset.addReason:+b.dataset.dim, items=S.reasonItems[i];
    if(b.dataset.addReason!=null) items.push(newReasonItem()); else items.splice(+b.dataset.removeReason,1);
    renderReasonInputs(document.querySelector(`[data-why="${i}"]`),i); paintScores();
    if(b.dataset.addReason!=null) document.querySelector(`[data-why="${i}"] [data-reason-line="${items.length-1}"] [data-rfield="start"]`).focus(); });
  box.addEventListener('input',e=>{ const x=e.target.closest('[data-rfield]'); if(!x) return;
    const i=+x.dataset.dim,j=+x.dataset.entry; S.reasonItems[i][j][x.dataset.rfield]=x.value;
    S.reasons[i]=S.reasonItems[i][0]?.text||''; x.closest('.why').classList.remove('miss'); });
  box.addEventListener('change',e=>{ const x=e.target.closest('[data-rfield]'); if(!x) return;
    S.reasonItems[+x.dataset.dim][+x.dataset.entry][x.dataset.rfield]=x.value;
    if(x.dataset.rfield==='text') paintScores(); });
}
function paintScores(){
  document.querySelectorAll('.scale button').forEach(b=>b.setAttribute('aria-pressed',String(S.scores[+b.dataset.d]===+b.dataset.v)));
  const n=S.scores.filter(v=>v!=null).length, t=weighted(S.scores);
  $('#total').innerHTML=(t==null?'—':t.toFixed(1))+'<small>/100</small>';
  const low=S.scores.map((v,i)=>v!=null&&v<6?SHORT[i]:null).filter(Boolean);
  let f=`已填 ${n}/8 个维度`;
  if(low.length) f+=` · <span class="pill bad">低于 6 分：${esc(low.join('、'))}</span>`;
  if(t!=null&&t<60) f+=` · <span class="pill bad">总分低于 60</span>`;
  $('#flags').innerHTML=f;
  const RQ=requiredWhy();
  document.querySelectorAll('[data-why]').forEach(w=>{ const i=+w.dataset.why, v=S.scores[i];
    w.hidden=v==null; const req=RQ[i]; w.classList.toggle('req',!!req);
    w.querySelector('label').textContent=req?`打分原因（必填 · ${req}）`:'打分原因（选填）';
    const showInp=req||S.reasonItems[i]?.some(x=>x.text.trim())||w.dataset.open==='1';
    w.querySelector('label').hidden=!showInp; w.querySelector('.why-fields').hidden=!showInp; w.querySelector('[data-open]').hidden=showInp;
    if(w.dataset.reasonReady!=='1') renderReasonInputs(w,i); });
}
// 八维打完后固定写 3 条原因；同分时保留已写原因，其余按维度权重抽选。
function requiredWhy(){
  const has=i=>!!S.reasonItems[i]?.some(x=>x.text.trim());
  const idx=S.scores.map((v,i)=>v==null?null:i).filter(i=>i!=null);
  const out={}; if(idx.length<8) return out;
  const tied=(kind,a,b)=>((S.reasonEvidence[b]||{}).kind===kind)-((S.reasonEvidence[a]||{}).kind===kind)||(has(b)-has(a))||S.reasonKeys[a]-S.reasonKeys[b];
  const low=idx.slice().sort((a,b)=>S.scores[a]-S.scores[b]||tied('low',a,b)).slice(0,2);
  low.forEach(i=>out[i]='最低分');
  const hi=idx.filter(i=>low.indexOf(i)<0).sort((a,b)=>S.scores[b]-S.scores[a]||tied('high',a,b))[0];
  if(hi!=null) out[hi]='最高分';
  return out;
}
function videoSeconds(value){
  if(!/^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(value)) return null;
  const parts=value.split(':').map(Number);
  if(parts.length===3&&parts[1]>=60) return null;
  return parts.reduce((n,p)=>n*60+p,0);
}
function validVideoRange(start,end){
  const a=videoSeconds(start), b=videoSeconds(end);
  return a!=null&&b!=null&&b>a;
}
function fillTeachers(sel, cur){
  const list=(S.cfg.teachers||[]).slice(); if(cur&&list.indexOf(cur)<0) list.push(cur);
  sel.innerHTML=list.map(t=>`<option>${esc(t)}</option>`).join('')+'<option value="">其他 / 未知</option>';
  if(cur!=null) sel.value=cur;
}
function refreshReplay(){
  const url=safeUrl($('#f-url').value.trim()), link=$('#scoreReplay');
  link.hidden=!url;
  if(url)link.href=url;else link.removeAttribute('href');
}
function normalizeTime(s){return (s||'').normalize('NFKC').replace(/[：﹕∶]/g,':').trim();}
function issueTimes(value){
  const [start,end]=normalizeTime(value).split(/\s*(?:[-–—~～]|至)\s*/);
  return {start:start||'',end:end||'',originalTime:value||''};
}
function setupScorePage(){
  $('#dims').before($('#rules'));
  $('#taskHint').insertAdjacentHTML('afterend',`<a class="btn primary" id="scoreReplay" hidden target="_blank" rel="noopener noreferrer">${U.t('查看回放','View replay')} ↗</a>`);
  $('#f-url').addEventListener('input',refreshReplay);
  $('#classroomHighlights').insertAdjacentHTML('afterend',`<div class="card"><h2><label for="f-note">${U.t('备注（选填）','Notes (optional)')}</label></h2><textarea rows="3" maxlength="2000" id="f-note"></textarea></div>`);
  const tip=U.t('请用英文输入法填写起止时间，例如 03:10 至 03:25。中文冒号和全角数字会自动转换。','Enter a start and end time, e.g. 03:10 to 03:25. Full-width digits and colons are converted automatically.');
  for(const selector of ['#dims h2','#issueRows','#highlightRows']){
    $(selector).insertAdjacentHTML(selector==='#dims h2'?'afterend':'beforebegin',`<p class="hint">${tip}</p>`);
  }
  function toEnglish(e){
    const el=e.target;
    if(e.isComposing||!el.matches?.('[data-rfield="start"],[data-rfield="end"],[data-f="start"],[data-f="end"],[data-hf="start"],[data-hf="end"]'))return;
    const v=normalizeTime(el.value);
    if(v!==el.value){const pos=el.selectionStart;el.value=v;el.setSelectionRange(pos,pos);}
    if(el.dataset.rfield){
      const row=S.reasonItems?.[el.dataset.dim]?.[el.dataset.entry];if(row)row[el.dataset.rfield]=v;
    }
  }
  for(const ev of ['input','change','compositionend','blur'])$('#form').addEventListener(ev,toEnglish,true);
}
function collapseGuides(){
  document.querySelectorAll('#dims details,#rules').forEach(d=>d.open=false);
}
function syncCompletionDate(){
  const completed=$('#f-done').value==='完课', input=$('#f-completion-date');
  input.disabled=!completed; input.required=completed; $('#completionDateRequired').hidden=!completed;
  if(!completed) input.value='';
  else if(!input.value&&input.dataset.assignedDate) input.value=input.dataset.assignedDate;
}
// Isolate editor styles from the legacy form and embedded admin console.
// Only old records use the original form and save path.
let scoreFrame=null;
function discardFrame(){
  try{scoreFrame?.contentWindow?.flushDraft?.()}catch{}
  scoreFrame?.stopObserving?.();scoreFrame?.remove();scoreFrame=null;
  document.querySelector('[data-view="score"]').classList.remove('withDesk');
}
function showWorkspace(){
  if(!S.member||scoreFrame||S.editing&&S.reasonEvidence._desk!==1)return;
  const section=document.querySelector('[data-view="score"]');
  const frame=scoreFrame=document.createElement('iframe');
  const actor=S.uid,record=S.editing?S.mine.find(x=>x.id===S.editing):null;
  const assignment=U.activeTaskId(),task=assignment||S.fromTask;
  const val=k=>$('#f-'+k).value;
  const course={review:val('date'),id:val('class'),lesson:val('lesson'),country:val('country'),type:val('type')==='体验课'?'trial':'formal',
    level:val('level'),teacher:val('teacher'),version:val('version'),done:val('done')==='完课'?'yes':'no',
    date:val('completion-date')||$('#f-completion-date').dataset.assignedDate||'',camera:val('cam')==='开'?'on':'off',url:val('url')};
  const locked=assignment?['id','lesson','country','type','level','version','date','url',...(record?['review']:[])]:[];
  const options=id=>Object.fromEntries([...$('#f-'+id).options].map(o=>[o.value,o.value||U.t('其他 / 未知','Other / Unknown')]));
  const current=()=>frame===scoreFrame&&actor===S.uid&&!!S.member;
  const check=id=>((!record&&knownClasses.has(id))||S.mine.some(r=>r.classId===id&&r.rubric===RUBRIC&&r.id!==record?.id))?
    U.t('这节课已有评分，请到「我的记录」核对。','Already scored. Check My records.'):'';
  const context={
    course,lang:LANG,record,locked,assigned:!!task,levels:options('level'),teachers:options('teacher'),
    key:JSON.stringify([actor,record?.id||task||'manual',record?.updatedAt||'']),
    hint:$('#taskHint').hidden?(record?U.t('编辑评分','Editing score'):''):$('#taskHint').textContent,
    issues:(S.issuesBy[record?.id]||[]).slice().sort((a,b)=>a.pos-b.pos),
    hasPictures:!!record?.reasonEvidence._notes?.some(n=>n.pictures),
    pictures:()=>current()?API.pictures(record.id):Promise.reject(Error('Session expired')),
    check,change(scores){if(current()){S.scores=scores.slice();panel?.edit(true)}},
    clear(){if(current()){S.scores=Array(8).fill(null);panel?.edit(false)}},
    leave(){if(current()){resetForm(false);location.hash='mine';}},
    async save(row,issues,pictures,finished){
      if(!current()||$('#btnSave').disabled)throw Error(U.t('当前表单不可提交。','This form cannot be submitted.'));
      if(record&&!U.canEditScore(record))throw Error(U.t('该评分仅供查看。','This score is read-only.'));
      const duplicate=check(row.class_id);if(duplicate)throw Error(duplicate);
      if(assignment)Object.assign(row,{class_id:course.id,lesson:course.lesson,country:course.country,type:course.type==='trial'?'体验课':'正式课',
        level:course.level,course_version:course.version||null,url:course.url,completion_date:row.done==='完课'?course.date:null});
      return commitScore(row,issues,pictures,finished);
    }
  };
  frame.id='scoreDesk';frame.title=U.t('看课打分与记录','Score and take notes');
  frame.src='./workspace.html?v=20261226-personal1';
  frame.onload=async()=>{
    if(!current())return;
    try{await frame.contentWindow.openDesk(context)}
    catch(err){if(current())toast(U.t('评分页未加载完整，请重新打开。','Scoring view incomplete. Reopen the page.'))}
  };
  section.classList.add('withDesk');section.appendChild(frame);
  function measure(){frame.style.top=document.querySelector('header.top').getBoundingClientRect().bottom+'px';frame.style.setProperty('--desk-offset',frame.style.top)}
  measure();
  const header=document.querySelector('header.top'),observe=new ResizeObserver(()=>{if(current())measure();else observe.disconnect()});
  observe.observe(header);frame.stopObserving=()=>observe.disconnect();
}
function impactLabel(x){
 const value=x.impact_v21;
 return (LANG==='en'?({'轻微影响':'Minor impact','明显影响':'Noticeable impact','严重影响':'Severe impact'})[value]:value)||x.priority||'';
}
function resetForm(keepCourse){
  discardFrame();
  if(!keepCourse)panel?.edit(false);
  U.setHighlights([]); if(!keepCourse) U.clearTask();
  $('#f-note').value=''; S.editVersion=null; collapseGuides();
  S.editing=null; S.scores=Array(8).fill(null); S.reasonKeys=reasonTieKeys(); if(!keepCourse){ S.fromTask=null; $('#taskHint').hidden=true; }
  if(!keepCourse){ ['f-lesson','f-class','f-country','f-url','f-completion-date','f-version'].forEach(id=>$('#'+id).value=''); $('#f-date').value=today(); }
  syncCompletionDate();refreshReplay();
  ['f-issues','f-sugg'].forEach(id=>$('#'+id).value=''); $('#legacyBox').hidden=true;
  S.reasons=Array(8).fill(''); S.reasonEvidence={}; S.reasonItems=Array.from({length:8},()=>[newReasonItem()]); S.originalReasonState=null; S.issueRows=[]; renderIssueRows();
  document.querySelectorAll('.why').forEach(w=>{ w.classList.remove('miss'); delete w.dataset.open; delete w.dataset.reasonReady; });
  $('#formTitle').textContent='新建打分'; $('#btnCancelEdit').hidden=true; $('#btnSave').textContent='保存记录'; $('#dupHint').hidden=true;
  paintScores();
}
function loadIntoForm(r){
  if(!U.canEditScore(r)){ toast(U.t('该评分仅供查看','This score is read-only')); return; }
  discardFrame(); U.clearTask(); S.fromTask=null; $('#taskHint').hidden=true; U.setHighlights(r.highlights||[]);
  S.reasonKeys=reasonTieKeys();
  S.editVersion=r.updatedAt||null;
  $('#f-note').value=r.scorerNote||'';
  collapseGuides();
  S.editing=r.id; $('#f-date').value=r.date||''; $('#f-type').value=r.type||'体验课'; $('#f-level').value=r.level||'Lv1';
  $('#f-lesson').value=r.lesson||''; $('#f-class').value=r.classId||''; fillTeachers($('#f-teacher'),r.teacher||'');
  $('#f-country').value=r.country||''; $('#f-done').value=r.done||'完课'; $('#f-completion-date').value=r.completionDate||'';
  $('#f-version').value=r.courseVersion||''; syncCompletionDate(); $('#f-cam').value=r.camera||'开'; $('#f-url').value=r.url||''; refreshReplay();
  const assignment=U.taskFor(r);
  if(assignment)U.lockTask(assignment);
  $('#f-issues').value=r.issues||''; $('#legacyBox').hidden=!r.issues; $('#f-sugg').value=r.sugg||'';
  S.reasons=(r.reasons||[]).map(x=>x||''); while(S.reasons.length<8) S.reasons.push('');
  S.reasonEvidence=JSON.parse(JSON.stringify(r.reasonEvidence||{}));
  S.reasonItems=Array.from({length:8},(_,i)=>reasonItemsOf(r,i).length?reasonItemsOf(r,i):[newReasonItem()]);
  S.originalReasonState={reasons:S.reasons.slice(),scores:(r.s||[]).slice(),items:JSON.parse(JSON.stringify(S.reasonItems))};
  document.querySelectorAll('.why').forEach(w=>{ delete w.dataset.reasonReady; delete w.dataset.open; });
  S.issueRows=(S.issuesBy[r.id]||[]).map(x=>({id:x.id,...issueTimes(x.time),time:x.time||'',description:x.description||'',root:x.root,priority:x.priority,status:x.status}));
  renderIssueRows();
  S.scores=(r.s||[]).slice(0,8).map(v=>typeof v==='number'?v:null); while(S.scores.length<8) S.scores.push(null);
  $('#formTitle').textContent='编辑记录 · Class '+(r.classId||''); $('#btnCancelEdit').hidden=false; $('#btnSave').textContent='保存修改'; $('#dupHint').hidden=true;
  paintScores(); location.hash='score'; window.scrollTo(0,0);
}
function checkDup(){
  const c=$('#f-class').value.trim(); const h=$('#dupHint');
  const hit=c&&S.mine.find(r=>r.classId===c&&r.rubric===RUBRIC&&r.id!==S.editing);
  if(!hit){ h.hidden=true; return null; }
  h.hidden=false; h.innerHTML=`你已经给 Class ${esc(c)} 打过分（${esc(hit.date)}，总分 ${f1(hit.total)}）。<button class="btn sm" type="button" id="dupEdit">编辑那条记录</button>`;
  $('#dupEdit').hidden=!U.canEditScore(hit);
  $('#dupEdit').onclick=()=>loadIntoForm(hit); return hit;
}
async function saveForm(e){
  e.preventDefault();
  if(scoreFrame||!S.editing||S.reasonEvidence._desk===1)return;
  if(!API||!S.member){ toast('请先登录'); return; }
  if($('#btnSave').disabled)return;
  if(S.editing&&!U.canEditScore(S.mine.find(r=>r.id===S.editing))){
    toast(U.t('仅可修改本人当前有效的打分','You can only edit your own active scores'));return;
  }
  const date=$('#f-date').value, lesson=$('#f-lesson').value.trim(), cls=$('#f-class').value.trim();
  const miss=[]; if(!date) miss.push('看课日期'); if(!lesson) miss.push('Lesson ID'); if(!cls) miss.push('Class ID');
  if($('#f-done').value==='完课'&&!$('#f-completion-date').value) miss.push('完课日期');
  const unset=S.scores.map((v,i)=>v==null?SHORT[i]:null).filter(Boolean); if(unset.length) miss.push('维度：'+unset.join('、'));
  if(miss.length){ toast('还没填：'+miss.join('；')); return; }
  paintScores(); const RQ=requiredWhy();
  const noWhy=Object.keys(RQ).map(Number).filter(i=>!S.reasonItems[i].some(x=>x.text.trim()));
  if(noWhy.length){ noWhy.forEach(i=>document.querySelector(`[data-why="${i}"]`).classList.add('miss'));
    document.querySelector(`[data-why="${noWhy[0]}"] [data-rfield="text"]`).focus();
    toast('请为最低 2 个、最高 1 个维度各写至少一条原因；还差：'+noWhy.map(i=>SHORT[i]).join('、')); return; }
  const evidence={};
  for(let i=0;i<8;i++){
    const items=S.reasonItems[i].filter(x=>x.text.trim()||x.start.trim()||x.end.trim()||x.root);
    if(!items.length) continue;
    for(const item of items){
      const j=S.reasonItems[i].indexOf(item);
      const old=S.originalReasonState?.items[i]?.find(x=>x.id===item.id);
      const unchanged=!!(S.editing&&old&&S.scores[i]===S.originalReasonState.scores[i]&&['text','start','end','root'].every(k=>(old[k]||'')===(item[k]||'')));
      const legacy=unchanged&&!item.start&&!item.end;
      const w=document.querySelector(`[data-why="${i}"]`);
      if(!item.text.trim()){
        w.classList.add('miss'); w.querySelector(`[data-reason-line="${j}"] [data-rfield="text"]`).focus();
        toast(SHORT[i]+'：每条原因都要填写具体描述'); return;
      }
      if(!legacy&&!validVideoRange(item.start.trim(),item.end.trim())){
        w.classList.add('miss'); w.querySelector(`[data-reason-line="${j}"] [data-rfield="start"]`).focus();
        toast(SHORT[i]+'：请填写有效的回放时间区间（如 03:10–03:25）'); return;
      }
      if(!legacy&&!ROOTS.includes(item.root)){
        w.classList.add('miss'); w.querySelector(`[data-reason-line="${j}"] [data-rfield="root"]`).focus();
        toast(SHORT[i]+'：请选择原因归因；不确定可选“待查”'); return;
      }
    }
    const first=items[0];
    const original=S.originalReasonState;
    const allUnchanged=!!(S.editing&&original&&S.scores[i]===original.scores[i]&&JSON.stringify(items)===JSON.stringify(original.items[i].filter(x=>x.text.trim()||x.start.trim()||x.end.trim()||x.root)));
    if(allUnchanged){ if(S.reasonEvidence[i]&&Object.keys(S.reasonEvidence[i]).length) evidence[i]=S.reasonEvidence[i]; }
    else evidence[i]={kind:RQ[i]==='最低分'?'low':RQ[i]==='最高分'?'high':'other',start:first.start.trim(),end:first.end.trim(),root:first.root,
      entries:items.map(x=>({id:x.id,start:x.start.trim(),end:x.end.trim(),text:x.text.trim(),root:x.root}))};
  }
  readIssueRows();
  const iss=S.issueRows.filter(x=>(x.description||'').trim()||(x.time||'').trim());
  if(iss.some(x=>!(x.description||'').trim())){ toast('有问题只填了时间点，请补上问题描述或删掉这一行'); return; }
  for(const x of iss){
    const old=(S.issuesBy[S.editing]||[]).find(v=>v.id===x.id);
    if(old&&(old.time||'')===x.time&&old.description===x.description.trim())continue;
    if(!validVideoRange(x.start,x.end)){
      toast(U.t('请为问题填写有效的起止时间，例如 03:10 至 03:25','Enter a valid time range for the issue, e.g. 03:10 to 03:25'));
      $('#issueRows').querySelector(`[data-k="${S.issueRows.indexOf(x)}"] [data-f="start"]`)?.focus();
      return;
    }
  }
  if(!S.editing && checkDup()){ toast('这节课你已打过分，请编辑原记录'); return; }
  const highlights=U.readHighlights(); if(highlights===null) return;
  const row={date,type:$('#f-type').value,level:$('#f-level').value,lesson,class_id:cls,teacher:$('#f-teacher').value,
    country:$('#f-country').value.trim(),done:$('#f-done').value,
    completion_date:$('#f-done').value==='完课'?$('#f-completion-date').value:null,course_version:$('#f-version').value.trim()||null,
    camera:$('#f-cam').value,url:$('#f-url').value.trim(),
    s:S.scores.slice(),total:weighted(S.scores),issues:$('#f-issues').value.replace(/\s+$/,'')||null,sugg:$('#f-sugg').value.trim(),
    reasons:Array.from({length:8},(_,i)=>S.reasonItems[i].find(x=>x.text.trim())?.text.trim()||null),reason_evidence:evidence,highlights_v21:highlights,scorer_note_v21:$('#f-note').value.trim()||null,rubric:RUBRIC};
  return commitScore(row,iss);
}
async function commitScore(row,iss,pictures,finished){
  const saveEpoch=authEpoch;
  const linked=S.editing&&S.mine.find(r=>r.id===S.editing);
  if(linked&&U.taskFor(linked)){
    Object.assign(row,{date:linked.date,type:linked.type,level:linked.level,lesson:linked.lesson,
      class_id:linked.classId,country:linked.country,url:linked.url,course_version:linked.courseVersion});
  }
  const btn=$('#btnSave'); btn.disabled=true;
  try{
    const uid=S.uid;
    const wasTask=S.fromTask&&!S.editing;
    const result=await (finished?API.saveObservation:API.saveScoreBundle)({
      p_score_id:S.editing||null,p_score:row,p_expected_updated_at:S.editing?S.editVersion:null,
      ...(finished?{p_pictures:pictures}:{}),
      p_issues:finished?iss:iss.map((x,pos)=>({id:x.id||null,time:x.time||null,description:x.description.trim(),root:x.root,priority:x.priority,pos}))
    });
    if(S.uid!==uid||saveEpoch!==authEpoch)return;
    if(finished)await finished();
    if(S.uid!==uid||saveEpoch!==authEpoch)return;
    const saved=fromDb(result.score);
    const put=arr=>{ const i=arr.findIndex(r=>r.id===saved.id); if(i>=0) arr[i]=saved; else arr.push(saved); };
    put(S.mine); if(S.isAdmin) put(S.all);
    S.issuesBy[saved.id]=result.issues||[];
    memberPages?.changed(saved);
    toast(S.editing?'已保存修改':(wasTask?'已保存，复评任务已完成':'已保存'));
    if(finished)document.querySelector('[data-view="score"]').hidden=true;
    resetForm(false);
    U.setMineFilter('active');
    if(panel&&!wasTask){panel.saved();return;}
    if(!memberPages)await loadData();
    if(S.uid===uid){location.hash=wasTask?'review':'tasks-mine';window.scrollTo(0,0);}
  }catch(err){ if(finished)throw Error(errMsg(err));toast(errMsg(err)); }
  finally{ btn.disabled=false; }
}

function renderIssueRows(){
  const box=$('#issueRows'); if(!box) return;
  box.innerHTML=S.issueRows.length?S.issueRows.map((x,k)=>`<div class="irow" data-k="${k}">
    <input type="text" data-f="start" value="${esc(x.start||'')}" maxlength="8" placeholder="${U.t('开始 03:10','Start 03:10')}" aria-label="${U.t('开始时间','Start time')}">
    <input type="text" data-f="end" value="${esc(x.end||'')}" maxlength="8" placeholder="${U.t('结束 03:25','End 03:25')}" aria-label="${U.t('结束时间','End time')}">
    <input type="text" data-f="description" value="${esc(x.description)}" maxlength="500" placeholder="环节 + 现象 + 期望" aria-label="问题描述">
    <select data-f="root" aria-label="根因">${ROOTS.map(r=>`<option ${x.root===r?'selected':''}>${r}</option>`).join('')}</select>
    <select data-f="priority" aria-label="优先级">${PRIS.map(p=>`<option ${x.priority===p?'selected':''}>${p}</option>`).join('')}</select>
    <button class="btn sm danger" type="button" data-act="rm" aria-label="删除这条问题">删除</button></div>`).join('')
    :'<p class="hint" style="margin:0">没有需要跟进的问题就不用填。</p>';
}
function readIssueRows(){
  document.querySelectorAll('#issueRows .irow').forEach(row=>{ const x=S.issueRows[+row.dataset.k]; if(!x) return;
    row.querySelectorAll('[data-f]').forEach(el=>{ x[el.dataset.f]=el.value; });
    x.start=normalizeTime(x.start);x.end=normalizeTime(x.end);
    const original=issueTimes(x.originalTime);
    x.time=(original.start===x.start&&original.end===x.end)?original.originalTime:[x.start,x.end].filter(Boolean).join('–');
  });
}
function addIssueRow(){ readIssueRows(); S.issueRows.push({time:'',description:'',root:'课程',priority:'P2'}); renderIssueRows();
  const r=document.querySelector('#issueRows .irow:last-child [data-f="start"]'); if(r) r.focus(); }
/* ---------------- my records ---------------- */
function renderMine(){
  const box=$('#mineBody');
  if(!S.trialReady){ $('#mineStats').innerHTML=''; box.innerHTML='<div class="notice">试打分类暂未加载；请刷新后查看记录。已保存的分数不会受影响。</div>'; return; }
  const trials=S.mine.filter(r=>r.rubric===RUBRIC&&isTrial(r));
  const current=S.mine.filter(r=>r.rubric===RUBRIC&&!isTrial(r));
  const td=today(); const tdN=current.filter(r=>localDay(r.createdAt)===td).length;
  const wk=addDays(td,-((new Date(td+'T00:00:00').getDay()+6)%7)); const wkN=current.filter(r=>localDay(r.createdAt)>=wk).length;
  $('#mineStats').innerHTML=`<div class="kpi"><span class="v">${tdN}</span><span class="l">今天常规打分</span></div><div class="kpi"><span class="v">${wkN}</span><span class="l">本周常规打分</span></div><div class="kpi"><span class="v">${current.length}</span><span class="l">累计常规打分（V2.1）</span></div><div class="kpi"><span class="v">${trials.length}</span><span class="l">试打记录</span></div>`;
  $('#mineStats').insertAdjacentHTML('beforeend',`<button class="kpi" type="button" id="mineExpired"><span class="v">${U.expiredCount()}</span><span class="l">${U.t('已失效课程','Expired lessons')} →</span></button>`);
  $('#mineExpired').onclick=()=>{U.setMineFilter('expired');location.hash='tasks-mine';};
  const rows=S.mine.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updatedAt||'').localeCompare(a.updatedAt||''));
  if(!rows.length){ box.innerHTML='<div class="empty">还没有记录。到"打分"页填写第一节课，保存后会出现在这里。</div>'; return; }
  box.innerHTML=`<div class="tbl"><table><thead><tr><th>看课日期</th><th>完课日期</th><th>版本号</th><th>评分标准</th><th>记录类型</th><th>课型</th><th>级别</th><th>Lesson</th><th>Class ID</th><th>老师</th>${SHORT.map(s=>`<th class="num">${s}</th>`).join('')}<th class="num">总分</th><th>问题</th><th></th></tr></thead><tbody>${
    rows.map(r=>`<tr class="click" data-id="${esc(r.id)}"><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.completionDate||'—')}</td><td>${esc(r.courseVersion||'—')}</td><td>${esc(rubricLabel(r.rubric))}</td><td>${r.rubric!==RUBRIC?'—':isTrial(r)?'<span class="pill neu">试打</span>':'常规打分'}</td><td>${esc(r.type)}</td><td>${esc(r.level)}</td><td class="mono">${esc(r.lesson)}</td><td class="mono">${esc(r.classId)}</td><td>${esc(r.teacher)}</td>${
      (r.s||[]).map(v=>`<td class="num${v!=null&&v<6?' low':''}">${v==null?'—':v}</td>`).join('')}<td class="num${r.total!=null&&r.total<60?' low':''}">${r.archived?'<span class="pill neu">仅留档</span>':`<b>${f1(r.total)}</b>`}</td><td class="num">${issueCount(r)}</td>
      <td class="row" style="flex-wrap:nowrap">${U.canEditScore(r)?'<button class="btn sm" data-act="edit" type="button">编辑</button>'+(U.taskFor(r)?'':'<button class="btn sm danger" data-act="del" type="button">删除</button>'):'<span class="hint">历史评分仅供查看</span>'}</td></tr>
      ${S.openRow===r.id?`<tr class="detail"><td colspan="21"><h3>Class ${esc(r.classId)} · 评分依据</h3>${reasonCards([r],()=>S.myName||(LANG==='en'?'Me':'我'))}${detailText(r,false)}${feedbackPanel(r.id,r.updatedAt,false)}</td></tr>`:''}`).join('')}</tbody></table></div>`;
  box.onclick=async e=>{
    const tr=e.target.closest('tr[data-id]'); if(!tr) return; const r=S.mine.find(x=>x.id===tr.dataset.id); if(!r) return;
    const act=e.target.closest('button')&&e.target.closest('button').dataset.act;
    if(act==='edit'){ loadIntoForm(r); return; }
    if(act==='del'){ if(!U.canEditScore(r)||U.taskFor(r))return;const b=e.target.closest('button');
      if(b.dataset.armed!=='1'){ b.dataset.armed='1'; b.textContent='确认删除'; setTimeout(()=>{ if(b.isConnected){ b.dataset.armed=''; b.textContent='删除'; } },3000); return; }
      try{ await API.deleteScore(r.id); S.mine=S.mine.filter(x=>x.id!==r.id); S.all=S.all.filter(x=>x.id!==r.id); delete S.issuesBy[r.id]; memberPages?.changed(r,true); toast('已删除'); renderMine(); }catch(e){ toast(errMsg(e)); } return; }
    S.openRow=(S.openRow===r.id)?null:r.id; renderMine();
  };
}
function countLines(t){ return (t||'').split('\n').filter(x=>x.trim()).length; }
function issueCount(r){ return (S.issuesBy[r.id]||[]).length+countLines(r.issues); }
function detailText(r,includeEvidence=true){
  const why=(r.reasons||[]).map((x,i)=>x?`${SHORT[i]} ${r.s&&r.s[i]!=null?r.s[i]:'—'} 分：${esc(x)}`:null).filter(Boolean);
  const st=S.issuesBy[r.id]||[];
  let h='';
  if(includeEvidence){
    if(why.length) h+=`<b>打分原因</b>\n${why.join('\n')}\n\n`;
    h+=`<b>问题</b>\n${st.length?st.map(x=>`${esc(impactLabel(x))} · ${esc(x.root)}${x.time?' · '+esc(x.time):''}｜${esc(x.description)}${x.status==='synced'?'（已同步）':x.status==='ignored'?'（已忽略）':''}`).join('\n'):''}${r.issues?(st.length?'\n':'')+esc(r.issues):''}${!st.length&&!r.issues?'—':''}`;
  }
  h+=U.highlightDetail(r);
  h+=window.TQAPictures.button(r.id,r.reasonEvidence?._notes,LANG);
  if(r.hl) h+=`\n\n<b>亮点（旧记录）</b>\n${esc(r.hl)}`;
  if(r.sugg) h+=`\n\n<b>优化建议</b>\n${esc(r.sugg)}`;
  if(r.scorerNote) h+=`\n\n<b>${U.t('备注','Notes')}</b>\n${esc(r.scorerNote)}`;
  if(safeUrl(r.url)) h+=`\n\n<b>回放</b> <a href="${esc(r.url)}" target="_blank" rel="noopener">打开回放</a>`;
  return h;
}
function reasonKind(r,i){
  const saved=(r.reasonEvidence||{})[i]; if(saved&&['low','high','other'].includes(saved.kind)) return saved.kind;
  if(r.rubric&&r.rubric!==RUBRIC) return 'legacy';
  const s=r.s||[]; if(s.length!==8||s.some(v=>typeof v!=='number')) return 'legacy';
  const sorted=s.slice().sort((a,b)=>a-b);
  if(s[i]<=sorted[1]&&sorted[1]<sorted[2]) return 'low';
  if(s[i]===sorted[7]&&sorted[7]>sorted[6]) return 'high';
  return 'legacy';
}
function activeReasonOverride(r,i,j,item){
  const x=j===0?S.reasonOverrides[r.id+':'+i]:S.entryReasonOverrides[r.id+':'+i+':'+item.id];
  return x&&x.reason_text===item.text?x:null;
}
function reasonCards(records,nameOf){
  const groups={low:[],high:[],legacy:[],other:[]}, issues=[];
  records.forEach(r=>{
    const name=esc(nameOf(r));
    DIMS.forEach((_,i)=>reasonItemsOf(r,i).forEach((item,j)=>{
      if(!item.text.trim()) return;
      const range=item.start&&item.end?`${esc(item.start)}–${esc(item.end)}`:'未标时间';
      const root=S.isAdmin?(activeReasonOverride(r,i,j,item)?.root||item.root):item.root;
      groups[reasonKind(r,i)].push(`<li><b data-no-translate>${name}</b> · ${esc(DIMS[i].n)} ${r.s&&r.s[i]!=null?r.s[i]:'—'} ${LANG==='en'?'pts':'分'} · ${range}${root?' · '+esc(root):''}<br><span data-no-translate>${esc(item.text)}</span></li>`);
    }));
    (r.issue_list||S.issuesBy[r.id]||[]).forEach(x=>issues.push(`<li><b data-no-translate>${name}</b> · ${esc(x.time||'未标时间')} · ${esc(impactLabel(x))}<br><span data-no-translate>${esc(x.description)}</span></li>`));
    if(r.issues) issues.push(`<li><b data-no-translate>${name}</b> · 原有问题<br><span data-no-translate>${esc(r.issues)}</span></li>`);
  });
  const section=(title,items)=>`<section class="evidence-group"><h4>${title} (${items.length})</h4>${items.length?`<ul>${items.join('')}</ul>`:'<p class="hint">—</p>'}</section>`;
  return `<div class="evidence-grid">${section('低分原因',groups.low)}${section('高分原因',groups.high)}${groups.legacy.length?section('原有原因（类别待确认）',groups.legacy):''}${groups.other.length?section('其他维度原因',groups.other):''}${section('问题记录',issues)}</div>`;
}
function feedbackPanel(scoreId, updatedAt, canWrite,feedbacks=S.feedbacks){
  const list=feedbacks.filter(f=>f.score_id===scoreId);
  let h='<div class="feedback"><h3>评分反馈</h3>';
  h+=list.length?list.map(f=>`<div class="feedback-item"><b data-no-translate>${esc(f.author_name)}</b> · ${f.author_role==='admin'?'管理员':'专家'} · ${esc(localDay(f.created_at))}${updatedAt&&f.score_updated_at!==updatedAt?' · <span class="pill warn">记录此后已修改</span>':''}<div data-no-translate>${esc(f.body)}</div></div>`).join(''):'<p class="hint">暂无反馈</p>';
  if(canWrite) h+=`<form data-feedback="${esc(scoreId)}" class="row"><textarea name="body" maxlength="2000" required placeholder="写给打分者的具体反馈" style="min-width:240px;flex:1"></textarea><button class="btn sm primary" type="submit">发送反馈</button></form>`;
  return h+'</div>';
}
function trialAction(r){
  if(r.rubric!==RUBRIC||r.import_role||!r.user_id||r.role!=='regular') return '';
  return `<div class="row" style="margin-top:12px"><span class="pill neu">${isTrial(r)?'试打':'常规打分'}</span><button class="btn sm" type="button" data-trial-score="${esc(r.id)}" data-trial-set="${isTrial(r)?'false':'true'}">${isTrial(r)?'改为常规打分':'标记为试打'}</button><span class="hint">只调整统计分类，不改分数。</span></div>`;
}
/* ---------------- data for board ---------------- */
function memberById(uid){ return S.members.find(m=>m.user_id===uid)||(S.member&&S.member.user_id===uid?S.member:null); }
function allRecords(){
  return S.all.map(r=>{ const rev=r.user_id||('import:'+(r.import_role||'regular')); return Object.assign({},r,{rev,role:roleOf(rev)}); });
}
function revName(id){ if(id==='import:regular') return '首批 · 打分者';
  if(id==='import:expert'){ const em=(S.cfg.import_owner||{}).expert, m=em&&S.members.find(x=>x.email===em); return m&&m.name?m.name:'首批 · 专家'; }
  const m=memberById(id); if(m&&m.name) return m.name; if(m&&m.is_owner) return '管理员'; if(m) return m.email.split('@')[0]; return '已移除的成员'; }
function revKind(id){ if(id.indexOf('import:')===0) return '首批导入'; const m=memberById(id)||{}; return m.is_owner?'管理员（所有者）':m.is_admin?'管理员':'打分者'; }
function roleOf(id){ if(id.indexOf('import:')===0) return id.slice(7); const m=memberById(id); return m?m.compare_role:'none'; }
const ROLE_TXT={regular:'常规打分者',expert:'专家',none:'不参与对比'};
function isTrial(r){
  if(r.rubric!==RUBRIC||r.import_role||!r.user_id||!r.createdAt) return false;
  if(Object.prototype.hasOwnProperty.call(S.trialLabels,r.id)) return S.trialLabels[r.id];
  const at=new Date(r.createdAt).getTime();
  return S.trialPeriods.some(p=>p.user_id===r.user_id && at>=new Date(p.started_at).getTime() &&
    (!p.ended_at || at<new Date(p.ended_at).getTime()));
}
/* ---------------- administrator reason dashboards ---------------- */
function reasonRows(kind){
  return allRecords().filter(r=>r.rubric===RUBRIC).flatMap(r=>DIMS.flatMap((_,i)=>{
    if(reasonKind(r,i)!==kind||(kind==='high'&&!(r.s?.[i]>=8))) return [];
    return reasonItemsOf(r,i).flatMap((item,j)=>{
      if(!item.text.trim()) return [];
      const override=activeReasonOverride(r,i,j,item);
      return [{r,i,j,item,reason:item.text,e:item,root:override?.root||item.root||'',overridden:!!override,trial:isTrial(r)}];
    });
  }));
}
function filteredReasonRows(kind){
  const f=S.reasonFilter;
  return reasonRows(kind).filter(x=>{
    const r=x.r, day=f.axis==='scored'?localDay(r.createdAt):r.date;
    return (!f.from||day>=f.from)&&(!f.to||day<=f.to)&&
      (!f.dim||x.i===Number(f.dim)-1)&&(!f.score||r.s[x.i]===Number(f.score))&&
      (!f.level||r.level===f.level)&&(!f.scorer||r.rev===f.scorer)&&
      (!f.classId||String(r.classId||'').toLowerCase().includes(f.classId.toLowerCase()))&&
      (!f.teacher||String(r.teacher||'').toLowerCase().includes(f.teacher.toLowerCase()))&&
      (!f.root||(f.root==='未归因'?!x.root:x.root===f.root))&&
      (f.group==='all'||(f.group==='trial')===x.trial);
  }).sort((a,b)=>(b.r.createdAt||b.r.date||'').localeCompare(a.r.createdAt||a.r.date||''));
}
function reasonCsv(kind){
  if(!S.isAdmin||S.reasonLoadError||!S.trialReady) return;
  const rows=filteredReasonRows(kind), q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const head=LANG==='en'?['Record ID','Reason Type','Dimension','Entry','Score','Root Cause','Attribution Source','Scorer','Observation Date','Scoring Date','Recording Interval','Level','Class ID','Lesson ID','Teacher','Record Group','Reason','Recording URL']:
    ['记录 ID','原因类别','维度','第几条','分值','归因','归因来源','打分人','看课日期','打分日期','回放区间','级别','Class ID','Lesson ID','老师','记录范围','原因描述','回放链接'];
  const vals=x=>{ const r=x.r,e=x.e; return [r.id,kind==='low'?'低分':'高分',DIMS[x.i].n,x.j+1,r.s[x.i],x.root||'未归因',x.overridden?'管理员':'打分人',revName(r.rev),r.date,localDay(r.createdAt),e.start&&e.end?e.start+'–'+e.end:'',r.level,r.classId,r.lesson,r.teacher,x.trial?'试打':'常规',x.reason,r.url]; };
  const blob=new Blob(['\ufeff'+[head,...rows.map(vals)].map(a=>a.map(q).join(',')).join('\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`TQA_V2.1_${kind==='low'?'低分':'高分'}原因_${today()}.csv`; document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);
}
function renderReasonBoard(view){
  if(!S.isAdmin) return;
  const kind=view==='low-reasons'?'low':'high', box=$(kind==='low'?'#lowReasonsBody':'#highReasonsBody'),f=S.reasonFilter;
  const opts=(items,value)=>items.map(([v,label])=>`<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(label)}</option>`).join('');
  const scorers=[...new Set(allRecords().filter(r=>r.rubric===RUBRIC).map(r=>r.rev))].sort((a,b)=>revName(a).localeCompare(revName(b)));
  const field=(label,key,options)=>`<div class="field"><label>${label}<select data-rf="${key}">${opts(options,f[key])}</select></label></div>`;
  const intro=U.t('新版按维度分数归类，1–6 分为低分，9–10 分为高分。历史记录保留原分类。','New scores use 1–6 for low and 9–10 for high. Earlier records keep their categories.');
  let h=`<div class="vhead"><div><h1>${kind==='low'?'低分原因':'高分原因'}</h1><p>${intro}</p></div><div class="row"><button class="btn" type="button" data-ract="refresh">刷新</button><button class="btn primary" type="button" data-ract="export">导出当前筛选 CSV</button></div></div>`;
  h+=`<div class="card"><div class="filters">
    ${field('日期口径','axis',[['watched','看课日期'],['scored','打分日期']])}
    <div class="field"><label>开始日期<input type="date" data-rf="from" value="${esc(f.from)}"></label></div>
    <div class="field"><label>结束日期<input type="date" data-rf="to" value="${esc(f.to)}"></label></div>
    ${field('维度','dim',[['','全部'],...DIMS.map((d,i)=>[String(i+1),d.n])])}
    ${field('分值','score',[['','全部'],...[1,2,3,4,5,6,7,8,9,10].map(n=>[String(n),String(n)])])}
    ${field('级别','level',[['','全部'],...LEVELS.map(v=>[v,v])])}
    ${field('打分人','scorer',[['','全部'],...scorers.map(v=>[v,revName(v)])])}
    <div class="field"><label>Class ID<input type="search" data-rf="classId" value="${esc(f.classId)}" placeholder="筛选 Class ID"></label></div>
    <div class="field"><label>老师<input type="search" data-rf="teacher" value="${esc(f.teacher)}" placeholder="筛选老师"></label></div>
    ${field('归因','root',[['','全部'],['未归因','未归因'],...ROOTS.map(v=>[v,v])])}
    ${field('记录范围','group',[['regular','常规打分'],['trial','试打'],['all','全部（含试打）']])}
  </div></div>`;
  if(S.reasonLoadError) h+=`<div class="notice">归因更正记录读取失败：${esc(S.reasonLoadError)}。请刷新后再查看或导出。</div>`;
  else if(!S.trialReady) h+='<div class="notice">试打分类暂未加载；请刷新后再查看或导出。</div>';
  else {
    const rows=filteredReasonRows(kind), unconfirmed=allRecords().filter(r=>r.rubric===RUBRIC).reduce((n,r)=>n+DIMS.reduce((m,_,i)=>m+(reasonKind(r,i)==='legacy'?reasonItemsOf(r,i).length:0),0),0);
    const summary=LANG==='en'?`${rows.length} reasons in this view · ${rows.filter(x=>!x.root).length} unattributed${unconfirmed?' · '+unconfirmed+' earlier reasons with unconfirmed categories excluded':''}. Missing historical recording intervals appear as “No time range”.`:
      `当前 ${rows.length} 条 · 未归因 ${rows.filter(x=>!x.root).length} 条${unconfirmed?' · 原有类别待确认 '+unconfirmed+' 条未进入低分／高分看板':''}。历史缺失的回放时间显示为“未标时间”。`;
    h+=`<p class="hint">${summary}</p>`;
    h+=rows.length?`<div class="tbl reason-table"><table><thead><tr><th>看课日期</th><th>打分日期</th><th>维度</th><th>分值</th><th>归因</th><th>打分人</th><th>级别</th><th>Class ID</th><th>老师</th><th>回放区间</th><th>原因描述</th><th>记录范围</th></tr></thead><tbody>${rows.map(x=>{
      const r=x.r,e=x.e,href=/^https?:\/\//i.test(r.url||'')?r.url:''; return `<tr><td>${esc(r.date)}</td><td>${esc(localDay(r.createdAt)||'—')}</td><td>${esc(DIMS[x.i].n)}${x.j?` · ${x.j+1}`:''}</td><td>${esc(r.s[x.i])}</td><td><select data-root-score="${esc(r.id)}" data-root-dim="${x.i}" data-root-entry="${esc(e.id)}" data-root-position="${x.j}" aria-label="更正归因">${opts([['','未归因'],...ROOTS.map(v=>[v,v]),...(x.overridden?[['__reset__','恢复打分人归因']]:[])],x.root)}</select>${x.overridden?'<small class="hint">管理员已更正</small>':''}</td><td>${esc(revName(r.rev))}</td><td>${esc(r.level)}</td><td class="mono">${esc(r.classId)}</td><td>${esc(r.teacher)}</td><td>${e.start&&e.end?esc(e.start)+'–'+esc(e.end):'未标时间'}</td><td class="reason-text"><span data-no-translate>${esc(x.reason)}</span>${href?`<br><a href="${esc(href)}" target="_blank" rel="noopener">打开回放</a>`:''}</td><td>${x.trial?'试打':'常规'}</td></tr>`;
    }).join('')}</tbody></table></div>`:'<div class="empty">当前筛选没有原因记录。</div>';
  }
  box.innerHTML=h;
  box.querySelectorAll('[data-rf]').forEach(el=>el.onchange=()=>{ f[el.dataset.rf]=el.value; renderReasonBoard(view); });
  box.querySelector('[data-ract="refresh"]').onclick=ev=>refreshEditor(ev.currentTarget,()=>renderReasonBoard(view));
  box.querySelector('[data-ract="export"]').onclick=()=>{ if(S.reasonLoadError||!S.trialReady){toast('数据尚未完整加载');return;} reasonCsv(kind); };
  box.querySelectorAll('[data-root-score]').forEach(el=>el.onchange=async()=>{
    const score=el.dataset.rootScore,dim=Number(el.dataset.rootDim),j=Number(el.dataset.rootPosition),entryId=el.dataset.rootEntry,root=el.value, record=S.all.find(r=>r.id===score), item=reasonItemsOf(record,dim)[j], prior=activeReasonOverride(record,dim,j,item)?.root||item.root||'';
    if(!root){ el.value=prior; return; } el.disabled=true;
    try{ if(j===0) await API.setReasonRoot(score,dim,root==='__reset__'?null:root);
      else await API.setEntryReasonRoot(score,dim,entryId,root==='__reset__'?null:root);
      const key=j===0?score+':'+dim:score+':'+dim+':'+entryId, bucket=j===0?S.reasonOverrides:S.entryReasonOverrides;
      if(root==='__reset__') delete bucket[key]; else bucket[key]={root,reason_text:item.text};
      toast(root==='__reset__'?'已恢复打分人归因':'归因已更正'); renderReasonBoard(view); }
    catch(err){ el.value=prior; toast(errMsg(err)); el.disabled=false; }
  });
}
function isManualPair(p){ return S.tasks.some(t=>t.score_id===p.n.id&&t.created_by==='admin'&&t.status!=='cancelled'); }

function boardDate(r){ return S.progAxis==='scored'?(localDay(r.createdAt)||r.date||''):(r.date||''); }
function inRange(r){ const f=S.filter, day=boardDate(r); if(f.from&&day<f.from) return false; if(f.to&&day>f.to) return false; if(f.type&&r.type!==f.type) return false; if(f.level&&r.level!==f.level) return false; return true; }
function selectedScorer(id){ return !S.filter.rev.length||S.filter.rev.includes(id); }
function allIssues(r){
  const st=(S.issuesBy[r.id]||[]).map(x=>({ok:true,structured:true,time:x.time||'',text:x.description,root:x.root,pri:impactLabel(x),status:x.status,sev:x.priority==='P0'}));
  return st.concat(parseIssues(r).map(x=>Object.assign(x,{pri:x.sev?'P0':'',status:''})));
}
function parseIssues(r){
  const lines=(r.issues||'').replace(/\r/g,'').split('\n').map(x=>x.trim()).filter(Boolean);
  return lines.map(l=>{ const n=l.replace(/\|/g,'｜'); const p=n.split('｜').map(x=>x.trim());
    if(p.length>=3&&ROOTS.indexOf(p[2])>=0) return {ok:true,time:p[0]==='—'?'':p[0],text:p[1],root:p[2],sev:p[3]==='严重'};
    return {ok:false,time:'',text:l,root:'格式待查',sev:false}; });
}
function pairs(recs){
  const by={}; recs.forEach(r=>{ if(!r.classId||r.total==null) return; (by[r.classId]=by[r.classId]||{n:[],e:[]}); if(r.role==='regular') by[r.classId].n.push(r); else if(r.role==='expert') by[r.classId].e.push(r); });
  const out=[]; Object.keys(by).forEach(c=>{ const g=by[c]; if(!g.n.length||!g.e.length) return;
    const e=g.e.slice().sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))[0];
    g.n.forEach(n=>out.push({c,n,e,d:n.total-e.total})); });
  return out;
}
function icc(P){ const n=P.length; if(n<3) return null;
  const x=P.map(p=>p.n.total), y=P.map(p=>p.e.total); const g=(x.reduce((a,b)=>a+b,0)+y.reduce((a,b)=>a+b,0))/(2*n);
  const mx=x.reduce((a,b)=>a+b,0)/n, my=y.reduce((a,b)=>a+b,0)/n;
  let ssr=0,sse=0; for(let i=0;i<n;i++){ const m=(x[i]+y[i])/2; ssr+=(m-g)**2; sse+=(x[i]-m-mx+g)**2+(y[i]-m-my+g)**2; }
  const msr=2*ssr/(n-1), msc=n*((mx-g)**2+(my-g)**2), mse=sse/(n-1);
  return (msr-mse)/(msr+mse+2*(msc-mse)/n); }
function stats(P){ const n=P.length; if(!n) return {n:0};
  let dim1=0,dimN=0; P.forEach(p=>{ for(let i=0;i<8;i++){ const a=p.n.s[i],b=p.e.s[i]; if(typeof a==='number'&&typeof b==='number'){ dimN++; if(Math.abs(a-b)<=1) dim1++; } } });
  return {n, diff:P.reduce((a,p)=>a+p.d,0)/n, pass:P.filter(p=>Math.abs(p.d)<=5).length/n, mae:P.reduce((a,p)=>a+Math.abs(p.d),0)/n,
    icc:icc(P), dim:dimN?dim1/dimN:null, mn:P.reduce((a,p)=>a+p.n.total,0)/n, me:P.reduce((a,p)=>a+p.e.total,0)/n}; }

/* ---------------- board ---------------- */
function setPreset(p){
  const t=today(); let from='',to='';
  if(p==='week'){ const d=new Date(t+'T00:00:00'); const wd=(d.getDay()+6)%7; from=addDays(t,-wd); to=addDays(from,6); }
  if(p==='d14'){ from=addDays(t,-13); to=t; } if(p==='d28'){ from=addDays(t,-27); to=t; }
  S.filter.from=from; S.filter.to=to; $('#q-from').value=from; $('#q-to').value=to;
  document.querySelectorAll('#presets button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.p===p)));
  renderBoard();
}
function statusPill(ok){ if(S.cfg.targets?.enabled===false)return '<span class="pill neu">'+U.t('暂不启用','Disabled')+'</span>';return ok==null?'<span class="pill neu">样本不足</span>':ok?'<span class="pill good">达到</span>':'<span class="pill bad">未达到</span>'; }
function scatter(P){
  if(P.length<2) return '<div class="empty">至少需要 2 节双人配对的课才能画图。</div>';
  const vals=P.flatMap(p=>[p.n.total,p.e.total]); let lo=Math.floor(Math.min(...vals)/5)*5, hi=Math.ceil(Math.max(...vals)/5)*5; if(hi-lo<20){ lo=Math.max(0,hi-20); }
  const W=440,H=400,x0=48,x1=424,y0=360,y1=16; const sx=v=>x0+(v-lo)/(hi-lo)*(x1-x0), sy=v=>y0-(v-lo)/(hi-lo)*(y0-y1);
  let s=`<svg viewBox="0 0 ${W} ${H}" class="viz" role="img" aria-label="打分者与专家总分散点图">`;
  s+=`<polygon class="band" points="${sx(lo)},${sy(lo+5)} ${sx(hi-5)},${sy(hi)} ${sx(hi)},${sy(hi)} ${sx(hi)},${sy(hi-5)} ${sx(lo+5)},${sy(lo)} ${sx(lo)},${sy(lo)}"/>`;
  for(let v=lo;v<=hi;v+=5){ s+=`<line class="grid" x1="${sx(v)}" x2="${sx(v)}" y1="${y1}" y2="${y0}"/><text class="tick" x="${sx(v)}" y="${y0+16}" text-anchor="middle">${v}</text><line class="grid" x1="${x0}" x2="${x1}" y1="${sy(v)}" y2="${sy(v)}"/><text class="tick" x="${x0-6}" y="${sy(v)+4}" text-anchor="end">${v}</text>`; }
  s+=`<line class="diag" x1="${sx(lo)}" y1="${sy(lo)}" x2="${sx(hi)}" y2="${sy(hi)}"/>`;
  P.forEach(p=>{ s+=`<circle class="dot${Math.abs(p.d)>5?' big':''}" cx="${sx(p.n.total).toFixed(1)}" cy="${sy(p.e.total).toFixed(1)}" r="5"><title>Class ${esc(p.c)} · ${esc(p.n.lesson)} · ${esc(p.n.teacher)}｜打分者 ${f1(p.n.total)} · 专家 ${f1(p.e.total)}</title></circle>`; });
  s+=`<text class="axl" x="${(x0+x1)/2}" y="${H-4}" text-anchor="middle">打分者总分</text><text class="axl" transform="translate(12,${(y0+y1)/2}) rotate(-90)" text-anchor="middle">专家总分</text></svg>`;
  return s;
}
function renderBoard(){
  const box=$('#boardBody'); if(!box) return;
  if(!API) return;
  if(!S.trialReady){ box.innerHTML='<div class="notice">试打分类暂未加载，当前统计不可用。请刷新数据。</div>'; return; }
  document.querySelectorAll('#q-axis button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.a===S.progAxis)));
  if(API.trackingInfo&&(!S.trackingReady||(!S.editorBatches&&!U.loaded()))){ box.innerHTML='<div class="notice">暂未取得完整任务和跟踪标记，请刷新后查看。</div>';return; }
  const source=allRecords().filter(r=>r.rubric===S.filter.rubric&&!isTracking(r));
  const trialView=S.filter.rubric===RUBRIC&&S.boardGroup==='trial';
  const all=source.filter(r=>!isTrial(r));
  const trialRecords=source.filter(r=>isTrial(r));
  const ranged=(trialView?trialRecords:all).filter(inRange);
  const revIds=[...new Set((trialView?trialRecords:all).map(r=>r.rev))].sort((a,b)=>revName(a).localeCompare(revName(b),'zh-CN'));
  S.filter.rev=S.filter.rev.filter(id=>revIds.includes(id));
  $('#q-rev-summary').textContent=S.filter.rev.length?(LANG==='en'?`Selected ${S.filter.rev.length} scorers`:`已选 ${S.filter.rev.length} 人`):(LANG==='en'?'All':'全部');
  $('#q-rev-options').innerHTML=revIds.map(id=>`<label class="scorer-choice"><input type="checkbox" value="${esc(id)}" ${S.filter.rev.includes(id)?'checked':''}><span data-no-translate>${esc(revName(id))}</span></label>`).join('')||'<span class="hint">暂无打分人</span>';
  const shown=ranged.filter(r=>selectedScorer(r.rev));
  if(!(trialView?trialRecords:all).length){ box.innerHTML=allRecords().length?'<div class="empty">该范围暂无记录。</div>':'<div class="empty">还没有任何打分记录。在「设置」里添加成员，他们保存后会出现在这里。</div>'; return; }
  const expertPool=source.filter(r=>r.role==='expert'&&inRange(r));
  const pairPool=trialView?ranged.concat(expertPool):ranged;
  const allPairs=pairs(pairPool).filter(p=>trialView?isTrial(p.n):!isTrial(p.n));
  const manualPairs=allPairs.filter(p=>isManualPair(p)&&(selectedScorer(p.n.rev)||selectedScorer(p.e.rev)));
  const P=(trialView?allPairs:allPairs.filter(p=>!isManualPair(p))).filter(p=>selectedScorer(p.n.rev)||selectedScorer(p.e.rev));
  const st=stats(P), T=S.cfg.targets||DEFAULT_CFG.targets;
  const enough=!trialView&&new Set(P.map(p=>p.c)).size>=30;
  const ok={diff:enough?Math.abs(st.diff)<=T.diff[0]:null, pass:enough?Math.round(st.pass*100)>=Math.round(T.pass[0]*100):null,
    icc:enough&&st.icc!=null?Math.round(st.icc*100)>=Math.round(T.icc[0]*100):null, dim:enough&&st.dim!=null?Math.round(st.dim*100)>=Math.round(T.dim[0]*100):null};
  const classes=new Set(shown.map(r=>r.classId)).size;
  let h=(S.filter.rubric==='Unspecified'?'<div class="notice">原记录未标注评分标准；这组统计仅供历史参考。</div>':'')+`<div class="kpis">
    <div class="kpi"><span class="v">${shown.length}</span><span class="l">打分记录</span></div>
    <div class="kpi"><span class="v">${classes}</span><span class="l">课程（Class ID）</span></div>
    <div class="kpi"><span class="v">${new Set(shown.map(r=>r.rev)).size}</span><span class="l">打分人</span></div>
    <div class="kpi"><span class="v">${P.length}</span><span class="l">打分者 / 专家配对（${new Set(P.map(p=>p.c)).size} 节课）</span></div>
    <div class="kpi"><span class="v">${f1(avg(shown.map(r=>r.total)))}</span><span class="l">平均总分</span></div></div>`;
  if(S.progAxis==='scored'&&shown.some(r=>!r.createdAt)) h+='<p class="hint">首批导入的记录没有打分时间，按看课日期计。</p>';
  h+=progress(shown);
  h+=levelCard(shown);
  h+=spreadCard(shown);
  // consistency
  h+=`<div class="card"><h2>${trialView?'试打校准':'打分一致性'}<small>同一 Class ID 配对；${trialView?'仅用于试打反馈，不计入常规结果':'定向复评单列；至少 30 节不同课程才显示达标判断'}</small></h2><p class="hint">本期 ${P.length} 组配对，涉及 ${new Set(P.map(p=>p.c)).size} 节不同课程。复评抽课偏向低分和问题课，结果只代表已复评课程；样本少时请看具体分歧。</p>`;
  if(!P.length) h+='<div class="empty">所选范围内还没有同一节课的常规打分者和专家双人记录。</div>';
  else{
    h+=`<div class="two"><div class="tbl"><table class="tgt"><thead><tr><th>指标</th><th class="num">初始阶段（暂定）</th><th class="num">稳定阶段</th><th class="num">本期</th><th>状态</th></tr></thead><tbody>
      <tr><td>打分者 − 专家平均差</td><td class="num">±${T.diff[0]} 以内</td><td class="num">±${T.diff[1]} 以内</td><td class="num">${sgn(st.diff)}</td><td>${statusPill(ok.diff)}</td></tr>
      <tr><td>±5 分内合格率</td><td class="num">≥${pct(T.pass[0])}</td><td class="num">≥${pct(T.pass[1])}</td><td class="num">${pct(st.pass)}</td><td>${statusPill(ok.pass)}</td></tr>
      <tr><td>ICC</td><td class="num">≥${T.icc[0]}</td><td class="num">≥${T.icc[1]}</td><td class="num">${st.icc==null?'—':f2(st.icc)}</td><td>${statusPill(ok.icc)}</td></tr>
      <tr><td>维度差 ≤1 分</td><td class="num">≥${pct(T.dim[0])}</td><td class="num">≥${pct(T.dim[1])}</td><td class="num">${pct(st.dim)}</td><td>${statusPill(ok.dim)}</td></tr>
      <tr><td>总分平均分差（参考）</td><td class="num">—</td><td class="num">—</td><td class="num">${f2(st.mae)}</td><td></td></tr>
      <tr><td>打分者均分 / 专家均分</td><td class="num">—</td><td class="num">—</td><td class="num">${f1(st.mn)} / ${f1(st.me)}</td><td></td></tr>
      </tbody></table></div><div><div class="hint">每个点是一节课；浅色带为 ±5 分，红点为差距超过 5 分。</div>${scatter(P)}</div></div>`;
    // per teacher + per novice
    const grp=(key,label)=>{ const m={}; P.forEach(p=>{ const k=key(p)||'未填'; (m[k]=m[k]||[]).push(p); });
      return `<div class="tbl"><table><thead><tr><th>${label}</th><th class="num">配对</th><th class="num">平均差</th><th class="num">±5 分内</th><th class="num">平均分差</th></tr></thead><tbody>${
        Object.keys(m).sort().map(k=>{ const s2=stats(m[k]); return `<tr><td>${esc(k)}</td><td class="num">${s2.n}</td><td class="num">${sgn(s2.diff)}</td><td class="num">${pct(s2.pass)}</td><td class="num">${f2(s2.mae)}</td></tr>`; }).join('')}</tbody></table></div>`; };
    h+=`<div class="two">${grp(p=>p.n.teacher,'老师')}${grp(p=>revName(p.n.rev),'打分者')}</div>`;
    h+=`<div class="two">${grp(p=>p.n.level,'级别')}<div></div></div>`;
    // per dimension
    h+=`<div class="tbl"><table><thead><tr><th>维度</th><th class="num">打分者均分</th><th class="num">专家均分</th><th class="num">差（打分者 − 专家）</th><th class="num">完全一致</th><th class="num">差 ≤1</th><th class="num">打分者更高</th><th class="num">专家更高</th></tr></thead><tbody>${
      DIMS.map((d,i)=>{ const v=P.filter(p=>typeof p.n.s[i]==='number'&&typeof p.e.s[i]==='number'); if(!v.length) return '';
        const a=avg(v.map(p=>p.n.s[i])), b=avg(v.map(p=>p.e.s[i]));
        return `<tr><td>${esc(d.n)}</td><td class="num">${f1(a)}</td><td class="num">${f1(b)}</td><td class="num">${sgn(a-b)}</td><td class="num">${pct(v.filter(p=>p.n.s[i]===p.e.s[i]).length/v.length)}</td><td class="num">${pct(v.filter(p=>Math.abs(p.n.s[i]-p.e.s[i])<=1).length/v.length)}</td><td class="num">${v.filter(p=>p.n.s[i]>p.e.s[i]).length}</td><td class="num">${v.filter(p=>p.n.s[i]<p.e.s[i]).length}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  h+='</div>';
  if(!trialView&&manualPairs.length){
    h+=`<div class="card"><h2>管理员定向复评<small>用于拉齐标准，单独展示</small></h2><div class="tbl"><table><thead><tr><th>Class ID</th><th>打分者</th><th>打分者总分</th><th>专家总分</th><th>差</th></tr></thead><tbody>${manualPairs.map(p=>`<tr><td>${esc(p.c)}</td><td>${esc(revName(p.n.rev))}</td><td>${f1(p.n.total)}</td><td>${f1(p.e.total)}</td><td>${sgn(p.d)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  h+=disagreeCard(P);
  // reviewer overview
  const byRev={}; shown.forEach(r=>(byRev[r.rev]=byRev[r.rev]||[]).push(r));
  h+=`<div class="card"><h2>打分人概览</h2><div class="tbl"><table><thead><tr><th>打分人</th><th>身份</th><th>对比角色</th><th class="num">节数</th><th class="num">体验 / 正式</th><th>级别</th><th class="num">平均总分</th>${SHORT.map(s=>`<th class="num">${s}</th>`).join('')}<th>最近看课</th></tr></thead><tbody>${
    Object.keys(byRev).map(id=>{ const L=byRev[id]; return `<tr><td>${esc(revName(id))}</td><td>${revKind(id)}</td><td>${ROLE_TXT[L[0].role]||''}</td><td class="num">${L.length}</td><td class="num">${L.filter(r=>r.type==='体验课').length} / ${L.filter(r=>r.type==='正式课').length}</td><td>${levelMix(L)}</td><td class="num">${f1(avg(L.map(r=>r.total)))}</td>${
      DIMS.map((_,i)=>`<td class="num">${f1(avg(L.map(r=>r.s&&r.s[i])))}</td>`).join('')}<td class="mono">${esc(L.map(r=>r.date).sort().pop()||'')}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  // issues
  const iss=[]; shown.forEach(r=>allIssues(r).forEach(x=>iss.push(Object.assign({r},x))));
  const fmt=iss.filter(x=>x.ok), unf=iss.length-fmt.length; const list=S.includeUnfmt?iss:fmt;
  const cnt={}; fmt.forEach(x=>cnt[x.root]=(cnt[x.root]||0)+1);
  const pc={}; fmt.forEach(x=>{ if(x.pri) pc[x.pri]=(pc[x.pri]||0)+1; });
  const pend=fmt.filter(x=>x.structured&&x.status==='new').length;
  h+=`<div class="card"><h2>问题汇总<small>打分时逐条记录的问题，以及旧记录里按格式填写的行</small></h2>
    <p class="hint" style="margin-top:0">${U.t('课堂影响 / 原优先级','Impact / original priority')} · ${['轻微影响','明显影响','严重影响'].map(impact_v21=>impactLabel({impact_v21})).concat(PRIS).map(p=>`${p} ${pc[p]||0}`).join(' · ')}　|　待同步到问题反馈池：${pend} 条</p>
    <div class="kpis">${ROOTS.map(k=>`<div class="kpi"><span class="v">${cnt[k]||0}</span><span class="l">${k} → ${ROOT_TO[k]}</span></div>`).join('')}</div>
    <div class="row"><span class="hint">共 ${fmt.length} 条按格式填写${unf?`；另有 ${unf} 行未按格式（多为首批导入的历史记录）`:''}</span><span class="spacer"></span>
      <label class="row hint" style="gap:4px"><input type="checkbox" id="incUnf" ${S.includeUnfmt?'checked':''}> 包含未按格式的行</label>
      <a class="btn sm" href="#sync">去同步问题</a></div>`;
  if(list.length){
    h+=`<div class="tbl"><table><thead><tr><th>看课日期</th><th>Lesson</th><th>老师</th><th>打分人</th><th>时间点</th><th>现象</th><th>根因</th><th>交给</th></tr></thead><tbody>${
      list.slice().sort((a,b)=>boardDate(b.r).localeCompare(boardDate(a.r))).slice(0,300).map(x=>`<tr><td class="mono">${esc(x.r.date)}</td><td class="mono">${esc(x.r.lesson)}</td><td>${esc(x.r.teacher)}</td><td>${esc(revName(x.r.rev))}</td><td class="mono">${esc(x.time)}</td><td>${x.pri?`<span class="pill ${x.pri==='P0'?'bad':x.pri==='P1'?'warn':'neu'}">${x.pri}</span> `:''}${esc(x.text)}${x.status==='synced'?' <span class="hint">已同步</span>':''}</td><td>${esc(x.root)}</td><td>${esc(ROOT_TO[x.root]||'按格式重写')}</td></tr>`).join('')}</tbody></table></div>`;
    if(list.length>300) h+=`<p class="hint">表格只显示最近 300 条；复制时包含全部 ${list.length} 条。</p>`;
  } else h+='<div class="empty">所选范围内还没有按格式填写的问题。</div>';
  h+='</div>';
  // all records
  const recs=shown.slice().sort((a,b)=>boardDate(b).localeCompare(boardDate(a))||(b.createdAt||'').localeCompare(a.createdAt||''));
  h+=`<div class="card"><div class="row"><h2>全部记录<small>点击一行查看原因、反馈和问题</small></h2><span class="spacer"></span><button class="btn sm" type="button" id="btnManualSelected">将所选记录指定复评</button><button class="btn sm" type="button" id="csv">导出当前筛选明细 CSV</button></div>
    <div class="tbl"><table><thead><tr><th>复评</th><th>打分日期</th><th>看课日期</th><th>完课日期</th><th>版本号</th><th>评分标准</th><th>记录类型</th><th>打分人</th><th>课型</th><th>级别</th><th>Lesson</th><th>Class ID</th><th>老师</th>${SHORT.map(s=>`<th class="num">${s}</th>`).join('')}<th class="num">总分</th></tr></thead><tbody>${
    recs.slice(0,400).map(r=>{ const k=r.rev+'/'+r.id; return `<tr class="click" data-k="${esc(k)}"><td>${r.rubric===RUBRIC&&r.role==='regular'&&!r.archived?`<input type="checkbox" data-review-select="${esc(r.id)}" aria-label="选择 Class ${esc(r.classId)} 复评" ${S.reviewSelected.has(r.id)?'checked':''}>`:'—'}</td><td class="mono">${esc(localDay(r.createdAt)||'—')}</td><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.completionDate||'—')}</td><td>${esc(r.courseVersion||'—')}</td><td>${esc(rubricLabel(r.rubric))}</td><td>${r.rubric!==RUBRIC?'—':isTrial(r)?'<span class="pill neu">试打</span>':'常规打分'}</td><td>${esc(revName(r.rev))}</td><td>${esc(r.type)}</td><td>${esc(r.level)}</td><td class="mono">${esc(r.lesson)}</td><td class="mono">${esc(r.classId)}</td><td>${esc(r.teacher)}</td>${
      (r.s||[]).map(v=>`<td class="num${v!=null&&v<6?' low':''}">${v==null?'—':v}</td>`).join('')}<td class="num${r.total!=null&&r.total<60?' low':''}">${r.archived?'<span class="pill neu">仅留档</span>':`<b>${f1(r.total)}</b>`}</td></tr>${S.openRow===k?`<tr class="detail"><td colspan="22"><h3>Class ${esc(r.classId)} · 评分依据</h3>${reasonCards(source.filter(x=>x.classId===r.classId),x=>revName(x.rev))}${detailText(r,false)}${trialAction(r)}${feedbackPanel(r.id,r.updatedAt,r.rubric===RUBRIC&&r.role==='regular')}</td></tr>`:''}`; }).join('')}</tbody></table></div>
    ${recs.length>400?`<p class="hint">只显示最近 400 条；导出 CSV 包含全部 ${recs.length} 条。</p>`:''}</div>`;
  box.innerHTML=h;
  const inc=$('#incUnf'); if(inc) inc.onchange=()=>{ S.includeUnfmt=inc.checked; renderBoard(); };
  $('#csv').onclick=()=>exportCsv(recs);
  box.querySelectorAll('input[data-review-select]').forEach(input=>input.onchange=()=>{ if(input.checked) S.reviewSelected.add(input.dataset.reviewSelect); else S.reviewSelected.delete(input.dataset.reviewSelect); });
  box.querySelectorAll('button[data-trial-score]').forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    try{ const trial=b.dataset.trialSet==='true'; await API.setTrialScore(b.dataset.trialScore,trial);
      S.trialLabels[b.dataset.trialScore]=trial; await loadTasks(); S.openRow=null; renderBoard(); toast(trial?'已标记为试打':'已改为常规打分'); }
    catch(err){ toast(errMsg(err)); b.disabled=false; }
  });
  $('#btnManualSelected').onclick=async()=>{
    const selected=[...S.reviewSelected]; if(!selected.length){ toast('请先勾选打分记录'); return; }
    const classes=new Set(), errors=[]; let count=0; const btn=$('#btnManualSelected'); btn.disabled=true;
    for(const id of selected){ const r=source.find(x=>x.id===id); if(!r||classes.has(r.classId)){ errors.push('同一课程只能指定一条打分记录'); continue; }
      classes.add(r.classId); try{ await API.addReviewScore(id); count++; S.reviewSelected.delete(id); }catch(err){ errors.push(errMsg(err)); } }
    const loaded=await loadTasks();
    const result=errors.length?`已指定 ${count} 条，${errors.length} 条未成功。${errors[0]}`:`已指定 ${count} 条复评`;
    toast(loaded===false?result+'。列表更新失败，请刷新查看。':result); renderBoard();
  };
  box.querySelectorAll('tr[data-k]').forEach(tr=>tr.onclick=e=>{ if(e.target.closest('input,button,a,form')) return; S.openRow=(S.openRow===tr.dataset.k)?null:tr.dataset.k; renderBoard(); });
  box.querySelectorAll('tr[data-pair]').forEach(tr=>tr.onclick=()=>{ S.openPair=(S.openPair===tr.dataset.pair)?null:tr.dataset.pair; renderBoard(); });
}
function levelMix(L){ const m={}; L.forEach(r=>{ if(r.level) m[r.level]=(m[r.level]||0)+1; }); return Object.keys(m).sort().map(k=>`${esc(k)}×${m[k]}`).join(' · ')||'—'; }
function needsAttn(r){ return (r.total!=null&&r.total<60)||(r.s||[]).some(v=>typeof v==='number'&&v<6); }
function progress(all){
  const scored=S.progAxis==='scored', key=boardDate, L=all;
  const td=today(); const tdL=L.filter(r=>key(r)===td);
  const people=new Set(tdL.map(r=>r.rev)).size;
  const todayText=LANG==='en'?`${scored?'Scored today':'Observation date today'}: ${people} scorer${people===1?'':'s'}, ${tdL.length} class${tdL.length===1?'':'es'}`:`${scored?'今天打分':'今天看课日期'}：${people} 人，${tdL.length} 节`;
  let h=`<div class="card"><div class="row"><h2>每日打分进度<small>${todayText}</small></h2><span class="spacer"></span>
    <span class="hint">${scored?'按打分日期':'按看课日期'}</span></div>`;
  if(!L.length) return h+'<div class="empty">所选范围内没有打分记录。</div></div>';
  const days={}; L.forEach(r=>{ const k=key(r)||'未填'; (days[k]=days[k]||[]).push(r); });
  const ds=Object.keys(days).sort().reverse(); const mx=Math.max(...ds.map(d=>days[d].length));
  h+=`<div class="tbl"><table><thead><tr><th>日期</th><th class="num">打分人数</th><th>完成节数</th><th class="num">体验 / 正式</th><th>级别</th><th class="num">未完课</th><th class="num">平均总分</th><th class="num">问题条数</th><th class="num">需关注</th></tr></thead><tbody>${
    ds.map(d=>{ const D=days[d]; const at=D.filter(needsAttn).length; return `<tr><td class="mono">${esc(d)}</td><td class="num">${new Set(D.map(r=>r.rev)).size}</td><td><div class="barc"><i style="width:${Math.max(4,Math.round(D.length/mx*120))}px"></i><b>${D.length}</b></div></td><td class="num">${D.filter(r=>r.type==='体验课').length} / ${D.filter(r=>r.type==='正式课').length}</td><td>${levelMix(D)}</td><td class="num">${D.filter(r=>r.done==='未完课').length}</td><td class="num">${f1(avg(D.map(r=>r.total)))}</td><td class="num">${D.reduce((a,r)=>a+issueCount(r),0)}</td><td class="num${at?' low':''}">${at}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="hint">需关注 = 总分低于 60 或有维度低于 6 分的课。${scored?'首批导入的记录没有打分时间，按看课日期计。':''}</p>`;
  const cols=ds.slice(0,14).reverse(); const revs=[...new Set(L.map(r=>r.rev))];
  h+=`<h3 style="margin:14px 0 6px;font-size:14px">打分人 × 日期${ds.length>14?' <small class="hint">（显示最近 14 天，合计为所选范围全部）</small>':''}</h3><div class="tbl mx"><table><thead><tr><th>打分人</th>${cols.map(d=>`<th class="num">${esc(d.slice(5))}</th>`).join('')}<th class="num">合计</th></tr></thead><tbody>${
    revs.map(id=>{ const R2=L.filter(r=>r.rev===id); return `<tr><td>${esc(revName(id))}${revKind(id).indexOf('管理员')===0&&revName(id)!=='管理员'?'<span class="tag">管理员</span>':''}</td>${cols.map(d=>{ const n=R2.filter(r=>(key(r)||'未填')===d).length; return `<td class="num${n?'':' zero'}">${n||'·'}</td>`; }).join('')}<td class="num"><b>${R2.length}</b></td></tr>`; }).join('')}</tbody></table></div></div>`;
  return h;
}
function avg(a){ const v=a.filter(x=>typeof x==='number'); return v.length?v.reduce((s,x)=>s+x,0)/v.length:null; }
function copyIssues(list){
  const E=S.cfg.export||DEFAULT_CFG.export; const clean=s=>String(s==null?'':s).replace(/[\t\r\n]+/g,' ');
  const rows=list.map(x=>{ const r=x.r; return [ x.text+'（'+r.lesson+(x.time?' · '+x.time:'')+'）', E.module, revName(r.rev), E.channel, E.local, '', x.sev?'P0':'', r.type, '', '', '',
    '根因：'+x.root+'；建议交给：'+(ROOT_TO[x.root]||'按格式重写')+'；老师：'+r.teacher+'；级别：'+r.level+'；看课日期：'+r.date+'；Class ID：'+r.classId ].map(clean).join('\t'); });
  const txt=rows.join('\n');
  navigator.clipboard.writeText(txt).then(()=>toast('已复制 '+rows.length+' 条，可直接粘贴到问题反馈池')).catch(()=>{
    const ta=document.createElement('textarea'); ta.value=txt; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select();
    let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); toast(ok?'已复制 '+rows.length+' 条':'复制失败，请改用导出 CSV'); });
}
function exportCsv(recs, all=false){
  if(!S.isAdmin)return;
  if(!S.trialReady){ toast('试打分类未加载，暂不能导出'); return; }
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const head=LANG==='en'
    ? ['Record ID','Observation Date','Completion Date','Course / Product Version','Scoring Date','Scorer','Role','Comparison Role','Record Group','Rubric Version','Class Type','Level','Lesson ID','Class ID','Teacher','Country','Completion Status','Camera',...DIMS.map(d=>d.n),'Weighted Total',...DIMS.map(d=>d.n+' · Reason'),...DIMS.map(d=>d.n+' · Evidence Type'),...DIMS.map(d=>d.n+' · Recording Interval'),...DIMS.map(d=>d.n+' · Attribution'),'Issues','Improvement Suggestions','Highlights (legacy)','Recording URL','Highlights','Notes']
    : ['记录 ID','看课日期','完课日期','版本号','打分日期','打分人','身份','对比角色','记录范围','评分标准','课程类型','级别','Lesson ID','Class ID','老师','国家','完课状态','摄像头',...DIMS.map(d=>d.n),'加权总分',...DIMS.map(d=>d.n+'·原因'),...DIMS.map(d=>d.n+'·原因类别'),...DIMS.map(d=>d.n+'·回放区间'),...DIMS.map(d=>d.n+'·归因'),'问题','优化建议','亮点（旧）','回放链接','课中高光时刻','备注'];
  const issTxt=r=>(S.issuesBy[r.id]||[]).map(x=>`${impactLabel(x)}｜${x.root}｜${x.time||'—'}｜${x.description}`).concat(r.issues?[r.issues]:[]).join('\n');
  const kindText={low:LANG==='en'?'Low':'低分',high:LANG==='en'?'High':'高分',other:LANG==='en'?'Other':'其他',legacy:LANG==='en'?'Unconfirmed':'待确认'};
  const list=(r,i,fn)=>reasonItemsOf(r,i).map((x,j)=>`${j+1}. ${fn(x,j)}`).join('\n');
  const lines=[head.map(q).join(',')].concat(recs.map(r=>[r.id,r.date,r.completionDate,r.courseVersion,localDay(r.createdAt),revName(r.rev),revKind(r.rev),ROLE_TXT[r.role]||'',isTrial(r)?(LANG==='en'?'Trial':'试打'):(LANG==='en'?'Regular':'常规'),rubricLabel(r.rubric),r.type,r.level,r.lesson,r.classId,r.teacher,r.country,r.done,r.camera,...(r.s||[]),r.total,...DIMS.map((_,i)=>list(r,i,x=>x.text)),...DIMS.map((_,i)=>reasonItemsOf(r,i).length?kindText[reasonKind(r,i)]:''),...DIMS.map((_,i)=>list(r,i,x=>x.start&&x.end?x.start+'–'+x.end:'')),...DIMS.map((_,i)=>list(r,i,(x,j)=>activeReasonOverride(r,i,j,x)?.root||x.root||'')),issTxt(r),r.sugg,r.hl,r.url,(r.highlights||[]).map(x=>x.start+'–'+x.end+' '+x.text).join('\n'),r.scorerNote].map(q).join(',')));
  const blob=new Blob(['﻿'+lines.join('\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=(all?'TQA_V2.1_全部打分明细_':'TQA_V2.1_筛选打分明细_')+today()+'.csv'; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },500);
}

/* ---------------- expert review tasks ---------------- */
const monday = d => addDays(d, -((new Date(d+'T00:00:00').getDay()+6)%7));
const wdOf = d => WD[((new Date(d+'T00:00:00').getDay()+6)%7)+1];
const safeUrl = u => /^https?:\/\//i.test(u||'') ? u : '';
function rcfg(){ return Object.assign({}, DEFAULT_CFG.review, S.cfg.review||{}); }
async function loadTasks(){
  if(!API||!(S.isAdmin||S.isExpert)) return;
  try{
    const currentUser=S.uid;
    const [my,all]=await Promise.all([S.isExpert?API.myReviewTasks():null, S.isAdmin?API.reviewTasks():null]);
    if(S.uid!==currentUser)return;
    S.myTasks=my||[]; if(S.isAdmin) S.tasks=all||[];
    return true;
  }catch(e){
    if(!panel?.adminView){S.myTasks=[];S.tasks=[]}
    toast('复评任务读取失败：'+errMsg(e));return false;
  }
}
async function startTask(t){
  await API.startReview(t.id);
  resetForm(false);
  $('#f-date').value=t.date||today(); $('#f-type').value=t.type||'体验课'; $('#f-level').value=t.level||'Lv1';
  $('#f-lesson').value=t.lesson||''; $('#f-class').value=t.class_id||''; fillTeachers($('#f-teacher'),t.teacher||'');
  $('#f-country').value=t.country||''; $('#f-url').value=t.url||''; refreshReplay();
  $('#f-completion-date').value=t.completion_date||''; $('#f-version').value=t.course_version||''; syncCompletionDate();
  S.fromTask=t.id; const th=$('#taskHint'); th.hidden=false;
  th.innerHTML=`<b>复评任务 · Class ${esc(t.class_id)}</b>：课程信息已带入，请独立看课打分。保存后任务自动完成，可在「复评」里查看和常规打分者的对比。`;
  checkDup(); location.hash='score'; window.scrollTo(0,0);
}
function cmpHtml(t){
  const d=S.cmpData[t.id]; if(!d) return '<div class="cmp">正在加载…</div>';
  if(d.error) return `<div class="cmp">${esc(d.error)}</div>`;
  if(!d.length) return '<div class="cmp">没有找到常规打分者对这节课的记录（可能已被删除）。</div>';
  const pool=(S.isExpert?S.mine:allRecords().filter(r=>r.role==='expert')).filter(r=>r.rubric===RUBRIC);
  const fresh=memberPages?.comparisons.get(t.id);
  const me=fresh?fresh.me:pool.find(r=>r.classId===t.class_id);
  const cols=[{n:S.isExpert?'专家（我）':'专家',s:me?me.s:[],total:me?me.total:null}]
    .concat(d.map(x=>({n:x.who,s:(x.s||[]).map(Number),total:x.total==null?null:Number(x.total)})));
  const e=cols[0], r=cols[1]; const df=(a,b)=>(typeof a==='number'&&typeof b==='number')?a-b:null;
  let h=`<div class="cmp"><div class="tbl"><table><thead><tr><th>维度</th>${cols.map(c=>`<th class="num">${esc(c.n)}</th>`).join('')}<th class="num">差（打分者 − 专家）</th></tr></thead><tbody>${
    DIMS.map((dm,i)=>{ const x=df(r.s[i],e.s[i]); return `<tr><td>${esc(dm.n)}</td>${cols.map(c=>`<td class="num">${c.s[i]==null?'—':c.s[i]}</td>`).join('')}<td class="num${x!=null&&Math.abs(x)>1?' low':''}">${x==null?'—':sgn(x).replace('.00','')}</td></tr>`; }).join('')}
    <tr><td><b>加权总分</b></td>${cols.map(c=>`<td class="num"><b>${f1(c.total)}</b></td>`).join('')}<td class="num${df(r.total,e.total)!=null&&Math.abs(df(r.total,e.total))>5?' low':''}"><b>${df(r.total,e.total)==null?'—':sgn(df(r.total,e.total))}</b></td></tr></tbody></table></div>`;
  if(!me) h+='<p class="hint">没找到专家对这节课的记录。</p>';
  h+=reasonCards((me?[{...me,who:'专家（我）'}]:[]).concat(d.map(x=>({...x,reasonEvidence:x.reason_evidence||{}}))),x=>x.who);
  d.forEach(x=>{ h+=`<div style="white-space:pre-wrap"><b>${esc(x.who)}</b>${x.hl?`\n<b>亮点</b>\n${esc(x.hl)}`:''}${x.sugg?`\n<b>优化建议</b>\n${esc(x.sugg)}`:''}</div>${x.id?feedbackPanel(x.id,x.updated_at,true,fresh?.notes):''}`; });
  return h+'</div>';
}
function taskRow(t,isOpen){
  const late=isOpen&&t.task_date<today(); const u=safeUrl(t.url);
  return `<div class="task" data-tid="${esc(t.id)}"><div>
    <div class="meta"><span class="mono"><b>Class ${esc(t.class_id)}</b></span><span>Lesson ${esc(t.lesson||'—')}</span><span>${esc(t.type||'')} · ${esc(t.level||'')}</span><span>老师 ${esc(t.teacher||'—')}</span>${t.country?`<span>${esc(t.country)}</span>`:''}<span>看课日期 ${esc(t.date||'—')}</span>${t.completion_date?`<span>完课日期 ${esc(t.completion_date)}</span>`:''}${t.course_version?`<span>版本号 ${esc(t.course_version)}</span>`:''}${u?`<a href="${esc(u)}" target="_blank" rel="noopener">打开回放</a>`:''}</div>
    <div class="sub">${t.created_by==='admin'?'<span class="pill good">管理员指定 · 优先</span> ':''}${t.is_trial?'<span class="pill neu">试打</span> ':''}分配于 ${esc(t.task_date)}（${wdOf(t.task_date)}）${late?' <span class="pill warn">已过分配日</span>':''}${t.done_at?' · 完成于 '+esc(localDay(t.done_at)):''}</div></div>
    <div class="row">${isOpen?'<button class="btn sm primary" type="button" data-act="start">开始打分</button>':`<button class="btn sm" type="button" data-act="cmp">${S.cmpOpen===t.id?'收起':'查看对比'}</button>`}</div>
    ${S.cmpOpen===t.id?cmpHtml(t):''}</div>`;
}
function expertPart(){
  const open=S.myTasks.filter(t=>t.status==='open').sort((a,b)=>(a.created_by==='admin'?0:1)-(b.created_by==='admin'?0:1)||a.task_date.localeCompare(b.task_date)), done=S.myTasks.filter(t=>t.status==='done').sort((a,b)=>(b.done_at||'').localeCompare(a.done_at||''));
  const td=today(), tdN=open.filter(t=>t.task_date===td).length;
  let h=`<div class="kpis"><div class="kpi"><span class="v">${open.length}</span><span class="l">待复评（其中今天分配 ${tdN}）</span></div>
    <div class="kpi"><span class="v">${done.filter(t=>localDay(t.done_at)>=monday(td)).length}</span><span class="l">本周已完成</span></div></div>`;
  h+=`<div class="card"><h2>待复评<small>按分配日排序；点"开始打分"会自动带入课程信息</small></h2>${open.length?open.map(t=>taskRow(t,true)).join(''):'<div class="empty">暂时没有待复评的课。新任务会在复评日早上 7 点出现。</div>'}</div>`;
  h+=`<div class="card"><h2>已完成<small>近 4 周；完成后可以查看常规打分者的分数和问题</small></h2>${done.length?done.map(t=>taskRow(t,false)).join(''):'<div class="empty">还没有完成的复评。</div>'}</div>`;
  return h;
}
function adminPart(){
  const C=rcfg(), td=today(), ws=S.rvWeek||monday(td), we=addDays(ws,6);
  const all=S.tasks.filter(t=>t.week_start===ws), W=all.filter(t=>t.status!=='cancelled'), nCan=all.length-W.length;
  const trialTask=t=>S.all.some(r=>r.id===t.score_id&&isTrial(r));
  const regularW=W.filter(t=>!trialTask(t)), trialW=W.filter(trialTask);
  const done=regularW.filter(t=>t.status==='done').length;
  const regs=S.members.filter(m=>m.active&&m.compare_role==='regular'&&m.user_id&&
    !S.trialPeriods.some(p=>p.user_id===m.user_id&&!p.ended_at));
  const ids=[...new Set(regs.map(m=>m.user_id).concat(regularW.map(t=>t.scorer_id).filter(Boolean)))];
  const experts=S.members.filter(m=>m.active&&m.compare_role==='expert');
  const per=C.per_scorer_min, scored=uid=>S.all.filter(r=>r.rubric===RUBRIC&&!isTrial(r)&&!isTracking(r)&&r.user_id===uid&&localDay(r.createdAt)>=ws&&localDay(r.createdAt)<=we).length;
  const covS=ids.filter(id=>regularW.filter(t=>t.scorer_id===id).length>=per).length;
  const lvN=l=>regularW.filter(t=>t.level===l).length; const covL=C.levels.filter(l=>lvN(l)>0).length;
  const isDay=C.days.indexOf(((new Date(td+'T00:00:00').getDay()+6)%7)+1)>=0;
  let h='';
  if(!experts.length) h+='<div class="notice"><b>还没有专家：</b>请在「设置 → 成员与权限」把专家的对比角色设为"专家"，任务才会显示给他。</div>';
  else if(experts.length>1) h+='<div class="notice">现在有多位专家，任务不指定具体某个人，每位专家都能看到并完成。</div>';
  if(!C.enabled) h+='<div class="notice"><b>自动生成已关闭</b>，可在「设置 → 专家复评任务」打开，或在下面手动补足。</div>';
  h+=`<div class="card"><div class="row"><h2>本周复评<small>${esc(ws)} ～ ${esc(we)}</small></h2><span class="spacer"></span>
    <div class="seg" role="group" aria-label="切换周"><button type="button" data-act="wk" data-d="-7">‹ 上一周</button><button type="button" data-act="wk" data-d="0" aria-pressed="${ws===monday(td)}">本周</button><button type="button" data-act="wk" data-d="7">下一周 ›</button></div></div>
    <div class="kpis">
      <div class="kpi"><span class="v">${regularW.length}</span><span class="l">常规已分配（目标 ${C.weekly_min}–${C.weekly_max}）</span></div>
      <div class="kpi"><span class="v">${trialW.length}</span><span class="l">试打定向复评</span></div>
      <div class="kpi"><span class="v">${done}</span><span class="l">专家已完成</span></div>
      <div class="kpi"><span class="v">${regularW.length-done}</span><span class="l">待完成</span></div>
      <div class="kpi"><span class="v">${covS}/${ids.length}</span><span class="l">打分者已覆盖（每人 ≥${per} 节）</span></div>
      <div class="kpi"><span class="v">${covL}/${C.levels.length}</span><span class="l">级别已覆盖</span></div></div>
    <div class="two"><div class="tbl"><table><thead><tr><th>常规打分者</th><th class="num">本周打分</th><th class="num">被抽复评</th><th class="num">专家已完成</th><th>覆盖要求</th></tr></thead><tbody>${
      ids.length?ids.map(id=>{ const n=regularW.filter(t=>t.scorer_id===id).length, k=regularW.filter(t=>t.scorer_id===id&&t.status==='done').length;
        return `<tr><td>${esc(revName(id))}</td><td class="num">${scored(id)}</td><td class="num">${n}</td><td class="num">${k}</td><td>${n>=per?'<span class="pill good">已达到</span>':`<span class="pill warn">还差 ${per-n} 节</span>`}</td></tr>`; }).join(''):'<tr><td colspan="5">还没有对比角色为"常规打分者"的成员。</td></tr>'}</tbody></table></div>
      <div class="field"><label>级别覆盖（全部打分者合计）</label><div class="chips">${C.levels.map(l=>{ const n=lvN(l); return `<span class="pill ${n?'good':'warn'}">${esc(l)} ${n?'× '+n:'未覆盖'}</span>`; }).join('')}</div>
        <p class="hint" style="margin-top:8px">今天${wdOf(td)}，${isDay&&C.enabled?'是复评日，07:00 已自动生成':'不是自动复评日'}。每个复评日每天 ${C.daily_min}–${C.daily_max} 节，优先补齐还没覆盖的打分者和级别，其次是有严重问题或低分的课；候选为最近 ${C.pool_days} 天内、截止前一天保存的常规打分记录。</p>
        <div class="row" style="margin-top:6px"><button class="btn sm primary" type="button" data-act="gen">补足今天的任务</button></div>
        <form class="row" id="addTask" novalidate style="margin-top:6px"><input type="text" id="addCls" placeholder="Class ID" style="max-width:160px" inputmode="numeric"><button class="btn sm" type="submit">指定这节课给专家</button></form></div></div>
    ${W.length?`<div class="tbl"><table><thead><tr><th>分配日</th><th>Class ID</th><th>Lesson</th><th>课型</th><th>级别</th><th>老师</th><th>打分者</th><th>抽取原因</th><th>状态</th><th></th></tr></thead><tbody>${
      W.slice().sort((a,b)=>(a.created_by==='admin'?0:1)-(b.created_by==='admin'?0:1)||a.task_date.localeCompare(b.task_date)||(a.created_at||'').localeCompare(b.created_at||'')).map(t=>`<tr data-tid="${esc(t.id)}"><td class="mono">${esc(t.task_date.slice(5))} ${wdOf(t.task_date)}</td><td class="mono">${esc(t.class_id)}</td><td class="mono">${esc(t.lesson||'')}</td><td>${esc(t.type||'')}</td><td>${esc(t.level||'')}</td><td>${esc(t.teacher||'')}</td><td>${esc(revName(t.scorer_id||''))}${S.all.some(r=>r.id===t.score_id&&isTrial(r))?' <span class="pill neu">试打</span>':''}</td><td>${esc(t.reason||'')}</td>
        <td>${t.status==='done'?'<span class="pill good">已完成</span>':t.task_date<td?'<span class="pill warn">逾期未完成</span>':'<span class="pill neu">待完成</span>'}</td>
        <td class="row" style="flex-wrap:nowrap">${t.status==='done'?`<button class="btn sm" type="button" data-act="cmp">${S.cmpOpen===t.id?'收起':'对比'}</button>`:'<button class="btn sm danger" type="button" data-act="cancel">取消</button>'}</td></tr>${S.cmpOpen===t.id?`<tr class="detail"><td colspan="10" style="white-space:normal">${cmpHtml(t)}</td></tr>`:''}`).join('')}</tbody></table></div>`:'<div class="empty">这一周还没有复评任务。</div>'}
    ${nCan?`<p class="hint">本周另有 ${nCan} 条已取消的任务，被取消的课本周不会再被抽中。</p>`:''}</div>`;
  return h;
}
function renderReview(){
  const box=$('#reviewBody'); if(!box) return;
  box.innerHTML=(S.isExpert?expertPart():'')+(S.isAdmin?adminPart():'');
  const find=id=>S.tasks.find(t=>t.id===id)||S.myTasks.find(t=>t.id===id);
  box.onclick=async e=>{
    const b=e.target.closest('button[data-act]'); if(!b) return; const act=b.dataset.act;
    const host=b.closest('[data-tid]'); const t=host&&find(host.dataset.tid);
    if(act==='wk'){ const n=+b.dataset.d; S.rvWeek=n?addDays(S.rvWeek||monday(today()),n):null; renderReview(); return; }
    if(act==='start'&&t){ try{ await startTask(t); }catch(err){ toast(errMsg(err)); } return; }
    if(act==='cmp'&&t){ S.cmpOpen=S.cmpOpen===t.id?null:t.id; renderReview();
      if(memberPages){if(S.cmpOpen)await memberPages.compare(t);return}
      if(S.cmpOpen&&!S.cmpData[t.id]){ try{ S.cmpData[t.id]=await API.reviewCompare(t.id); }catch(err){ S.cmpData[t.id]={error:errMsg(err)}; } renderReview(); } return; }
    if(act==='cancel'&&t){
      if(b.dataset.armed!=='1'){ b.dataset.armed='1'; b.textContent='确认取消'; setTimeout(()=>{ if(b.isConnected){ b.dataset.armed=''; b.textContent='取消'; } },3000); return; }
      try{ await API.cancelReview(t.id); await loadTasks(); toast('已取消，可点"补足今天的任务"换一节'); renderReview(); }catch(err){ toast(errMsg(err)); } return; }
    if(act==='gen'){ b.disabled=true; try{ const r=await API.genReview(); await loadTasks(); toast(r&&r.created?`已新增 ${r.created} 节，今天目标 ${r.target} 节`:`今天已经够了（目标 ${r?r.target:'—'} 节），或没有可抽的课`); renderReview(); }catch(err){ toast(errMsg(err)); b.disabled=false; } }
  };
  const f=$('#addTask'); if(f) f.onsubmit=async ev=>{ ev.preventDefault(); const c=$('#addCls').value.trim(); if(!c){ toast('先填 Class ID'); return; }
    try{ await API.addReview(c); await loadTasks(); toast('已指定 Class '+c); renderReview(); }catch(err){ toast(errMsg(err)); } };
}
function reviewCfgCard(){
  const R=rcfg(); const fld=(id,l,v,w)=>`<div class="field"><label for="${id}">${l}</label><input type="text" inputmode="numeric" id="${id}" value="${esc(v)}"${w?` style="max-width:${w}"`:''}></div>`;
  return `<div class="card"><h2>专家复评任务<small>数据库每天北京时间 07:00 按这些参数给专家抽课</small></h2>
    <div class="row" style="gap:18px"><label class="row" style="gap:6px"><input type="checkbox" id="r-en" ${R.enabled?'checked':''}> 自动生成</label>
      <div class="days" role="group" aria-label="复评日">${[1,2,3,4,5,6,7].map(i=>`<label><input type="checkbox" data-rday="${i}" ${R.days.indexOf(i)>=0?'checked':''}> ${WD[i]}</label>`).join('')}</div></div>
    <div class="cfgrow">${fld('r-dmin','每个复评日最少（节）',R.daily_min)}${fld('r-dmax','每个复评日最多（节）',R.daily_max)}${fld('r-wmin','每周合计最少（节）',R.weekly_min)}${fld('r-wmax','每周合计最多（节）',R.weekly_max)}${fld('r-per','每位打分者每周至少（节）',R.per_scorer_min)}${fld('r-pool','候选范围：最近几天的打分',R.pool_days)}
      <div class="field"><label for="r-levels">每周需覆盖的级别（逗号分隔）</label><input type="text" id="r-levels" value="${esc(R.levels.join(', '))}"></div></div>
    <p class="hint">每个复评日的数量会在"每天最少—最多"之间自动调整：把本周还差的数量（周最少、每位打分者的最低节数、未覆盖的级别）平均分到剩下的复评日。已经有专家打分、首批导入、或本周被取消过的课不会被抽中。</p></div>`;
}
function readReviewCfg(){
  if(!$('#r-dmin')) return rcfg();
  const n=id=>{ const v=parseInt($('#'+id).value,10); return isNaN(v)||v<0?null:v; };
  const R={enabled:$('#r-en').checked, days:[...document.querySelectorAll('[data-rday]')].filter(x=>x.checked).map(x=>+x.dataset.rday),
    daily_min:n('r-dmin'), daily_max:n('r-dmax'), weekly_min:n('r-wmin'), weekly_max:n('r-wmax'), per_scorer_min:n('r-per'), pool_days:n('r-pool'),
    levels:$('#r-levels').value.split(/[,，、\s]+/).map(x=>x.trim()).filter(Boolean)};
  if(['daily_min','daily_max','weekly_min','weekly_max','per_scorer_min','pool_days'].some(k=>R[k]==null)){ toast('复评参数要填 0 或正整数'); return null; }
  if(R.daily_min>R.daily_max||R.weekly_min>R.weekly_max){ toast('复评参数：最少不能大于最多'); return null; }
  if(R.daily_max<1||R.pool_days<1){ toast('复评参数：每天最多和候选天数至少为 1'); return null; }
  if(R.enabled&&!R.days.length){ toast('请至少选一个复评日'); return null; }
  return R;
}

/* ---------------- board: by level ---------------- */
function levelCard(L){
  const lv=[...new Set(L.map(r=>r.level||'未填'))].sort((a,b)=>(LEVELS.indexOf(a)<0?99:LEVELS.indexOf(a))-(LEVELS.indexOf(b)<0?99:LEVELS.indexOf(b)));
  let h=`<div class="card"><h2>按级别<small>所选范围内每个级别的看课数量和分数；"仅留档"记录只计入节数</small></h2>`;
  if(!L.length) return h+'<div class="empty">所选范围内没有打分记录。</div></div>';
  const mx=Math.max(...lv.map(l=>L.filter(r=>(r.level||'未填')===l).length));
  const P=pairs(L);
  h+=`<div class="tbl"><table><thead><tr><th>级别</th><th>打分节数</th><th class="num">课程数</th><th class="num">打分人</th><th class="num">体验 / 正式</th><th class="num">平均总分</th><th class="num">最低 – 最高</th><th class="num">需关注</th>${SHORT.map(s=>`<th class="num">${s}</th>`).join('')}<th class="num">双人配对</th><th class="num">平均差</th><th class="num">±5 分内</th></tr></thead><tbody>${
    lv.map(l=>{ const D=L.filter(r=>(r.level||'未填')===l), S2=D.filter(r=>!r.archived), tot=S2.map(r=>r.total).filter(v=>v!=null);
      const p=P.filter(x=>(x.n.level||'未填')===l), st=stats(p), at=S2.filter(needsAttn).length;
      return `<tr><td><b>${esc(l)}</b></td><td><div class="barc"><i style="width:${Math.max(4,Math.round(D.length/mx*110))}px"></i><b>${D.length}</b></div></td><td class="num">${new Set(D.map(r=>r.classId)).size}</td><td class="num">${new Set(D.map(r=>r.rev)).size}</td>
        <td class="num">${D.filter(r=>r.type==='体验课').length} / ${D.filter(r=>r.type==='正式课').length}</td><td class="num"><b>${f1(avg(tot))}</b></td><td class="num">${tot.length?f1(Math.min(...tot))+' – '+f1(Math.max(...tot)):'—'}</td><td class="num${at?' low':''}">${at}</td>
        ${DIMS.map((_,i)=>{ const a=avg(S2.map(r=>r.s&&r.s[i])); return `<td class="num${a!=null&&a<6?' low':''}">${f1(a)}</td>`; }).join('')}
        <td class="num">${p.length||'—'}</td><td class="num">${p.length?sgn(st.diff):'—'}</td><td class="num">${p.length?pct(st.pass):'—'}</td></tr>`; }).join('')}</tbody></table></div>`;
  // level x teacher average
  const te=[...new Set(L.map(r=>r.teacher||'未填'))].sort();
  h+=`<h3 style="margin:14px 0 6px;font-size:14px">级别 × 老师 平均总分<small class="hint">（括号内为节数）</small></h3><div class="tbl mx"><table><thead><tr><th>级别</th>${te.map(t=>`<th class="num">${esc(t)}</th>`).join('')}</tr></thead><tbody>${
    lv.map(l=>`<tr><td>${esc(l)}</td>${te.map(t=>{ const D=L.filter(r=>(r.level||'未填')===l&&(r.teacher||'未填')===t&&!r.archived); return `<td class="num${D.length?'':' zero'}">${D.length?f1(avg(D.map(r=>r.total)))+` <span class="hint">(${D.length})</span>`:'·'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  return h;
}
/* ---------------- board: score spread ---------------- */
function spreadCard(L){
  const by={}; L.filter(r=>!r.archived).forEach(r=>(by[r.rev]=by[r.rev]||[]).push(r));
  const ids=Object.keys(by); let h=`<div class="card"><h2>打分分布<small>每位打分人的维度分落在 ≤6 / 7–8 / ≥9 的比例；7–8 占比明显变高，可能是在"往中间靠"</small></h2>`;
  if(!ids.length) return h+'<div class="empty">所选范围内没有打分记录。</div></div>';
  const dist=R=>{ const v=R.flatMap(r=>(r.s||[]).filter(x=>typeof x==='number')); const n=v.length;
    return n?{n, lo:v.filter(x=>x<=6).length/n, mid:v.filter(x=>x>=7&&x<=8).length/n, hi:v.filter(x=>x>=9).length/n}:null; };
  const bar=d=>d?`<div class="stk" title="≤6 ${pct(d.lo)} · 7–8 ${pct(d.mid)} · ≥9 ${pct(d.hi)}"><i class="lo" style="width:${d.lo*100}%"></i><i class="mid" style="width:${d.mid*100}%"></i><i class="hi" style="width:${d.hi*100}%"></i></div>`:'—';
  const allD=dist(L.filter(r=>!r.archived));
  h+=`<div class="tbl"><table><thead><tr><th>打分人</th><th>对比角色</th><th class="num">节数</th><th style="min-width:200px">分布</th><th class="num">≤6</th><th class="num">7–8</th><th class="num">≥9</th></tr></thead><tbody>${
    ids.map(id=>{ const R=by[id], d=dist(R);
      return `<tr><td>${esc(revName(id))}</td><td>${ROLE_TXT[R[0].role]||''}</td><td class="num">${R.length}</td><td>${bar(d)}</td><td class="num">${pct(d&&d.lo)}</td><td class="num">${pct(d&&d.mid)}</td><td class="num">${pct(d&&d.hi)}</td></tr>`; }).join('')}
    <tr><td><b>全部</b></td><td></td><td class="num">${L.filter(r=>!r.archived).length}</td><td>${bar(allD)}</td><td class="num">${pct(allD&&allD.lo)}</td><td class="num">${pct(allD&&allD.mid)}</td><td class="num">${pct(allD&&allD.hi)}</td></tr></tbody></table></div></div>`;
  return h;
}
/* ---------------- board: disagreements ---------------- */
function disagreeCard(P){
  const big=P.map(p=>({p,dd:p.n.s.map((v,i)=>(typeof v==='number'&&typeof p.e.s[i]==='number')?v-p.e.s[i]:null)}))
    .filter(x=>Math.abs(x.p.d)>5||x.dd.some(v=>v!=null&&Math.abs(v)>=2))
    .sort((a,b)=>Math.abs(b.p.d)-Math.abs(a.p.d)).slice(0,20);
  let h=`<div class="card"><h2>分歧最大的课<small>总分差超过 5 分或某个维度差 ≥2 分；点开看两人的打分原因</small></h2>`;
  if(!big.length) return h+'<div class="empty">所选范围内没有明显分歧的配对。</div></div>';
  h+=`<div class="tbl"><table><thead><tr><th>Class ID</th><th>Lesson</th><th>级别</th><th>老师</th><th>打分者</th><th class="num">打分者</th><th class="num">专家</th><th class="num">差</th><th>差 ≥2 的维度</th></tr></thead><tbody>${
    big.map(({p,dd})=>{ const k=p.c+'|'+p.n.id; const dims=dd.map((v,i)=>v!=null&&Math.abs(v)>=2?`${SHORT[i]} ${sgn(v).replace('.00','')}`:null).filter(Boolean).join('、')||'—';
      let row=`<tr class="click" data-pair="${esc(k)}"><td class="mono">${esc(p.c)}</td><td class="mono">${esc(p.n.lesson)}</td><td>${esc(p.n.level)}</td><td>${esc(p.n.teacher)}</td><td>${esc(revName(p.n.rev))}</td><td class="num">${f1(p.n.total)}</td><td class="num">${f1(p.e.total)}</td><td class="num${Math.abs(p.d)>5?' low':''}"><b>${sgn(p.d)}</b></td><td>${esc(dims)}</td></tr>`;
      if(S.openPair===k){
        const rs=DIMS.map((d,i)=>{ const a=p.n.reasons&&p.n.reasons[i], b=p.e.reasons&&p.e.reasons[i];
          if(!(dd[i]!=null&&Math.abs(dd[i])>=2)&&!a&&!b) return '';
          return `<b>${esc(d.n)}</b><div>${p.n.s[i]??'—'} 分：${esc(a||'（未写原因）')}</div><div>${p.e.s[i]??'—'} 分：${esc(b||'（未写原因）')}</div>`; }).join('');
        row+=`<tr class="detail"><td colspan="9" style="white-space:normal"><div class="why2"><span></span><b>打分者 · ${esc(revName(p.n.rev))}</b><b>专家 · ${esc(revName(p.e.rev))}</b>${rs||'<span></span><div>两人都没有写打分原因。</div><div></div>'}</div></td></tr>`;
      }
      return row; }).join('')}</tbody></table></div></div>`;
  return h;
}
/* ---------------- sync issues ---------------- */
let syncRead=0;
async function loadSync(){
  const epoch=authEpoch,seq=++syncRead;
  const current=()=>epoch===authEpoch&&seq===syncRead&&S.canSync;
  const box=$('#syncBody'); if(!box) return;
  if(S.syncItems==null) box.innerHTML='<div class="empty">正在读取待同步的问题…</div>';
  try{ const rows=await API.syncPending(); if(!current())return; S.syncItems=rows; }catch(e){ if(!current())return; box.innerHTML=`<div class="empty">读取失败：${esc(errMsg(e))}</div>`; return; }
  renderSync();
}
function syncGroups(){
  const by={}; (S.syncItems||[]).forEach(x=>{ (by[x.key]=by[x.key]||[]).push(x); });
  return Object.keys(by).map(k=>{ const it=by[k], f=it[0];
    const st=S.syncState[k]||(S.syncState[k]={desc:f.description, pri:PRIS.find(p=>it.some(x=>x.priority===p))||'P2', ignore:false, split:false});
    return {key:k, items:it, lesson:f.lesson, root:f.root, recurring:!!f.g_description, gDesc:f.g_description, gRe:f.g_reappear||0, st}; });
}
function syncRows(groups){
  const E=S.cfg.export||DEFAULT_CFG.export, clean=v=>String(v==null?'':v).replace(/[\t\r\n]+/g,' ').trim();
  const typeOf=it=>{ const t=[...new Set(it.map(x=>x.type).filter(Boolean))]; return t.length===1?t[0]:'全部课程'; };
  const note=(g,it)=>`根因：${g.root}（建议交给：${ROOT_TO[g.root]||'—'}）；Class ID：${it.map(x=>x.class_id+(x.time?'（'+x.time+'）':'')).join('、')}；看课日期：${[...new Set(it.map(x=>x.date))].join('、')}${it.some(x=>x.url)?'；回放：'+it.filter(x=>x.url).slice(0,3).map(x=>x.url).join(' '):''}`;
  const out=[];
  groups.forEach(g=>{ const parts=g.st.split?g.items.map(x=>({desc:x.description,it:[x]})):[{desc:g.st.desc,it:g.items}];
    parts.forEach(({desc,it})=>{ out.push([`Lesson ${g.lesson} · ${desc}${it.length>1?`（出现 ${it.length} 节）`:''}`, E.module, [...new Set(it.map(x=>x.who))].join('、'), E.channel, E.local, '', g.st.pri, typeOf(it), '', '', '', note(g,it)].map(clean).join('\t')); }); });
  return out;
}
function recurNote(g){ const act=g.items.filter(x=>x); const cls=act.map(x=>x.class_id).join('、');
  return g.gRe>=1?`仍在反复高频出现（${today()} 又出现 ${act.length} 节：Class ${cls}）`:`又出现 ${act.length} 节（${today()}：Class ${cls}）`; }
function copyText(txt,msg){
  const done=ok=>toast(ok?msg:'复制失败，请手动选中复制');
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(()=>done(true)).catch(()=>fallback());
  else fallback();
  function fallback(){ const ta=document.createElement('textarea'); ta.value=txt; ta.style.position='fixed'; ta.style.opacity='0'; document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); done(ok); }
}
function renderSync(){
  const box=$('#syncBody'); if(!box) return;
  const G=syncGroups(), NG=G.filter(g=>!g.recurring), RG=G.filter(g=>g.recurring);
  const live=g=>!g.st.ignore;
  if(!G.length){ box.innerHTML='<div class="card"><div class="empty">没有待同步的问题。打分人记录的新问题会出现在这里。</div></div>'; return; }
  const nRows=syncRows(NG.filter(live)).length;
  const items=g=>`<details><summary>${g.items.length} 条原始记录</summary><div class="tbl"><table><thead><tr><th>Class ID</th><th>看课日期</th><th>时间点</th><th>问题描述</th><th>${U.t('课堂影响 / 原优先级','Impact / old priority')}</th><th>记录人</th></tr></thead><tbody>${
    g.items.map(x=>`<tr><td class="mono">${esc(x.class_id)}</td><td class="mono">${esc(x.date)}</td><td class="mono">${esc(x.time||'')}</td><td>${esc(x.description)}</td><td>${esc(impactLabel(x))}</td><td>${esc(x.who)}</td></tr>`).join('')}</tbody></table></div></details>`;
  let h=`<div class="card"><div class="row"><h2>第 1 步 · 新问题<small>${NG.length} 组，合计 ${NG.reduce((a,g)=>a+g.items.length,0)} 条</small></h2><span class="spacer"></span>
    <button class="btn sm primary" type="button" id="syncCopyAll" ${nRows?'':'disabled'}>复制全部（${nRows} 行）</button></div>
    <p class="hint" style="margin-top:0">复制后到问题反馈池粘贴（从"问题描述"列开始），负责人在 Lark 里手动选。不需要同步的组点"忽略"。</p>`;
  h+=NG.length?NG.map(g=>`<div class="sg${g.st.ignore?' ign':''}" data-key="${esc(g.key)}"><div class="top">
      <input type="text" data-sf="desc" value="${esc(g.st.desc)}" aria-label="问题描述（会出现在反馈池）" ${g.st.ignore?'disabled':''}>
      <div class="row" style="flex-wrap:nowrap"><select data-sf="pri" aria-label="优先级" ${g.st.ignore?'disabled':''}>${PRIS.map(p=>`<option ${g.st.pri===p?'selected':''}>${p}</option>`).join('')}</select>
        <button class="btn sm" type="button" data-sa="ign">${g.st.ignore?'取消忽略':'忽略'}</button></div></div>
      <div class="meta"><span>Lesson ${esc(g.lesson)}</span><span>根因 ${esc(g.root)} → ${esc(ROOT_TO[g.root]||'')}</span><span>出现 ${g.items.length} 节</span>${g.items.length>1?`<label class="row" style="gap:4px"><input type="checkbox" data-sa="split" ${g.st.split?'checked':''}> 拆成 ${g.items.length} 行分别贴</label>`:''}</div>
      ${items(g)}</div>`).join(''):'<div class="empty">没有新问题。</div>';
  h+='</div>';
  h+=`<div class="card"><h2>第 2 步 · 又出现的问题<small>${RG.length} 组；这些问题已在反馈池里，只需在原来那一行的"备注说明"后追加</small></h2>`;
  h+=RG.length?RG.map(g=>`<div class="sg${g.st.ignore?' ign':''}" data-key="${esc(g.key)}"><div class="top"><div><b>${esc(g.gDesc)}</b><div class="meta"><span>Lesson ${esc(g.lesson)}</span><span>根因 ${esc(g.root)}</span><span>本次 ${g.items.length} 节</span>${g.gRe>=1?'<span class="pill warn">反复出现</span>':''}</div></div>
      <div class="row" style="flex-wrap:nowrap"><button class="btn sm primary" type="button" data-sa="note" ${g.st.ignore?'disabled':''}>复制备注</button><button class="btn sm" type="button" data-sa="ign">${g.st.ignore?'取消忽略':'忽略'}</button></div></div>
      <div class="note">${esc(recurNote(g))}</div>${items(g)}</div>`).join(''):'<div class="empty">没有又出现的问题。</div>';
  h+='</div>';
  const nLive=G.filter(live).reduce((a,g)=>a+g.items.length,0), nIgn=G.filter(g=>!live(g)).reduce((a,g)=>a+g.items.length,0);
  h+=`<div class="card"><div class="row"><h2>第 3 步 · 标记已同步</h2><span class="spacer"></span><button class="btn primary" type="button" id="syncMark">全部标记已同步</button></div>
    <p class="hint" style="margin:0">会把 ${nLive} 条标记为"已同步"${nIgn?`、${nIgn} 条标记为"已忽略"`:''}，下次只显示新增的问题。${S.syncCopied?'':'<b>还没复制第 1 步的内容，确认已经贴进反馈池再标记。</b>'}</p></div>`;
  box.innerHTML=h;
  box.querySelectorAll('.sg').forEach(el=>{ const g=G.find(x=>x.key===el.dataset.key); if(!g) return;
    el.querySelectorAll('[data-sf]').forEach(inp=>inp.addEventListener('change',()=>{ g.st[inp.dataset.sf]=inp.value; renderSync(); }));
    el.querySelectorAll('[data-sa]').forEach(b=>b.addEventListener(b.type==='checkbox'?'change':'click',()=>{ const a=b.dataset.sa;
      if(a==='ign'){ g.st.ignore=!g.st.ignore; renderSync(); }
      if(a==='split'){ g.st.split=b.checked; renderSync(); }
      if(a==='note') copyText(recurNote(g),'已复制备注，粘到反馈池原来那一行的"备注说明"后面'); })); });
  const ca=$('#syncCopyAll'); if(ca) ca.onclick=()=>{ const rows=syncRows(NG.filter(live)); copyText(rows.join('\n'),`已复制 ${rows.length} 行，可直接粘贴到问题反馈池`); S.syncCopied=true; renderSync(); };
  $('#syncMark').onclick=async()=>{ const b=$('#syncMark');
    if(!S.syncCopied&&NG.some(live)&&b.dataset.armed!=='1'){ b.dataset.armed='1'; b.textContent='还没复制，确定标记？'; setTimeout(()=>{ if(b.isConnected){ b.dataset.armed=''; b.textContent='全部标记已同步'; } },4000); return; }
    b.disabled=true;
    const groups=G.filter(live).map(g=>({key:g.key,lesson:g.lesson,root:g.root,description:g.recurring?g.gDesc:g.st.desc,ids:g.items.map(x=>x.id)}));
    const ign=G.filter(g=>!live(g)).flatMap(g=>g.items.map(x=>x.id));
    try{ const r=await API.syncApply(groups,ign); S.syncState={}; S.syncCopied=false; toast(`已标记 ${r.synced} 条已同步${r.ignored?`、${r.ignored} 条已忽略`:''}`);
      if(S.isAdmin&&!panel?.adminView){ try{ const iss=await API.issues(null); indexIssues(iss); }catch(_){} }
      await loadSync(); }
    catch(e){ toast(errMsg(e)); b.disabled=false; } };
}
function indexIssues(list){ const by={}; (list||[]).forEach(x=>{ (by[x.score_id]=by[x.score_id]||[]).push(x); }); Object.values(by).forEach(a=>a.sort((x,y)=>(x.pos||0)-(y.pos||0))); S.issuesBy=by; }

/* ---------------- setup ---------------- */
function renderSetup(){
  const box=$('#setupBody'); const c=S.cfg; const T=c.targets||DEFAULT_CFG.targets; const E=c.export||DEFAULT_CFG.export;
  const cnt={}; S.all.forEach(r=>{ if(r.user_id) cnt[r.user_id]=(cnt[r.user_id]||0)+1; });
  const roleSel=(attr,val,dis)=>`<select ${attr} ${dis?'disabled':''} aria-label="对比角色">${['regular','expert','none'].map(k=>`<option value="${k}" ${val===k?'selected':''}>${ROLE_TXT[k]}</option>`).join('')}</select>`;
  const trialCell=m=>{ if(!S.trialReady) return '分类暂不可用'; if(!m.user_id||!m.active||m.compare_role!=='regular') return '—';
    const open=S.trialPeriods.find(p=>p.user_id===m.user_id&&!p.ended_at);
    return `<div class="row" style="flex-wrap:nowrap"><span class="pill ${open?'warn':'neu'}">${open?'试打中':'常规打分'}</span>${open?`<span class="mono">${esc(localDay(open.started_at))}</span>`:`<input type="date" data-trial-start value="${today()}" aria-label="试打开始日期" style="max-width:145px">`}<button class="btn sm" type="button" data-trial-action="${open?'end':'start'}">${open?'结束试打':'开始试打'}</button></div>`; };
  box.innerHTML=`<div class="card"><h2>成员与权限<small>只有名单里的邮箱能登录打分；对比角色只在后台可见</small></h2>
    <form id="addMem" class="grid" novalidate style="align-items:end">
      <div class="field"><label for="m-email">邮箱</label><input type="email" id="m-email" placeholder="同事的邮箱"></div>
      <div class="field"><label for="m-name">名字（可不填，由本人填写）</label><input type="text" id="m-name" maxlength="30"></div>
      <div class="field"><label for="m-admin">身份</label><select id="m-admin"><option value="0">打分者</option><option value="1">管理员</option></select></div>
      <div class="field"><label for="m-cmp">对比角色</label>${roleSel('id="m-cmp"','regular')}</div>
      <div class="field"><button class="btn primary" type="submit">添加成员</button></div>
    </form>
    <div class="tbl member-table"><table><thead><tr>${[U.t('名字','Name'),U.t('邮箱','Email'),U.t('身份','Role'),U.t('对比角色','Comparison role'),U.t('打分阶段','Scoring phase'),U.t('同步问题','Issue sync'),U.t('状态','Status'),U.t('记录数','Records'),U.t('操作','Actions')].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${S.members.map(m=>{ const phase=!S.trialReady?U.t('暂不可用','Unavailable'):m.compare_role!=='regular'||!m.user_id||!m.active?'—':S.trialPeriods.some(p=>p.user_id===m.user_id&&!p.ended_at)?U.t('试打中','In trial'):U.t('常规打分','Regular scoring'); const role=m.is_owner?U.t('管理员（所有者）','Administrator (owner)'):m.is_admin?U.t('管理员','Administrator'):U.t('打分者','Reviewer'); const compare={regular:U.t('常规打分者','Regular reviewer'),expert:U.t('专家','Expert'),none:U.t('不参与对比','Not compared')}[m.compare_role]||'—'; const cells=[['名字','Name',`<span data-no-translate>${esc(m.name||'—')}</span>`],['邮箱','Email',`<span class="mono" data-no-translate>${esc(m.email)}</span>`],['身份','Role',role],['对比角色','Comparison role',compare],['打分阶段','Scoring phase',phase],['同步问题','Issue sync',m.is_admin||m.is_owner||m.can_sync?U.t('可以','Allowed'):U.t('不可以','Not allowed')],['状态','Status',!m.active?U.t('已停用','Disabled'):m.user_id?U.t('已开通','Active'):U.t('待设置密码','Pending password')],['记录数','Records',cnt[m.user_id]||0],['操作','Actions',`<button class="btn sm" type="button" data-edit-member="${esc(m.email)}">${U.t('编辑','Edit')}</button>`]]; return `<tr>${cells.map(([zh,en,v])=>`<td data-label="${esc(U.t(zh,en))}">${v}</td>`).join('')}</tr>`;}).join('')}</tbody></table></div>
    ${(()=>{const m=S.members.find(x=>x.email===S.editMember);if(!m)return '';const self=m.user_id===S.uid,lockOwner=m.is_owner&&!S.isOwner,e=esc(m.email);return `<dialog class="tqa-dialog" id="memberDialog" data-email="${e}" data-trial-user="${esc(m.user_id||'')}"><div class="row"><h2>${U.t('编辑成员','Edit member')}</h2><button class="btn sm" id="closeMemberDialog" type="button">${U.t('关闭','Close')}</button></div><p data-no-translate>${e}</p><form id="memberEditForm"><div class="grid"><div class="field"><label>${U.t('名字','Name')}</label><input type="text" data-f="name" value="${esc(m.name||'')}" maxlength="30" ${lockOwner?'disabled':''}></div><div class="field"><label>${U.t('身份','Role')}</label>${m.is_owner?U.t('管理员（所有者）','Administrator (owner)'):`<select data-f="is_admin" ${self?'disabled':''}><option value="0" ${m.is_admin?'':'selected'}>${U.t('打分者','Reviewer')}</option><option value="1" ${m.is_admin?'selected':''}>${U.t('管理员','Administrator')}</option></select>`}</div><div class="field"><label>${U.t('对比角色','Comparison role')}</label>${roleSel('data-f="compare_role"',m.compare_role,lockOwner)}</div><div class="field"><label>${U.t('同步问题权限','Issue sync permission')}</label>${m.is_admin||m.is_owner?U.t('管理员默认可以','Administrators always allowed'):`<label class="row"><input type="checkbox" data-f="can_sync" ${m.can_sync?'checked':''}> ${U.t('可以','Allowed')}</label>`}</div></div><button class="btn primary" type="submit">${U.t('保存成员信息','Save member')}</button></form><hr><h3>${U.t('打分阶段','Scoring phase')}</h3>${trialCell(m)}<hr><div class="row">${m.is_owner||self?'':`<button class="btn sm" type="button" data-act="toggle">${m.active?U.t('停用','Disable'):U.t('启用','Enable')}</button>`}${m.user_id&&!self&&!lockOwner?`<button class="btn sm" type="button" data-act="pw">${U.t('重设密码','Reset password')}</button>`:''}${!m.user_id&&!m.is_owner?`<button class="btn sm danger" type="button" data-act="del">${U.t('删除','Delete')}</button>`:''}</div>${S.resetFor===m.email?`<form class="row" data-reset="${e}" novalidate><div class="field"><label>${U.t('新密码','New password')}</label><input type="password" data-newpw autocomplete="new-password" placeholder="${U.t('至少 8 位','At least 8 characters')}"></div><button class="btn primary sm" type="submit">${U.t('确定','Confirm')}</button><button class="btn sm" type="button" data-act="pwcancel">${U.t('取消','Cancel')}</button></form>`:''}</dialog>`;})()}
    <p class="hint">试打只在 V2.1 生效，可回填开始日期；已打记录也可在看板逐条标记。试打记录单独展示，不计入常规统计。账号与成员名单和原平台共用；这里修改成员或密码会影响两个平台。</p></div>
  <div class="two">
    <div class="card"><h2>老师名单</h2><div class="field"><label for="s-teachers">用逗号分隔</label><input type="text" id="s-teachers" value="${esc((c.teachers||[]).join(', '))}"></div></div>
    <div class="card"><h2>问题导出字段<small>「同步问题」复制到反馈池时使用</small></h2><div class="grid">
      <div class="field"><label for="s-module">模块</label><input type="text" id="s-module" value="${esc(E.module)}"></div>
      <div class="field"><label for="s-channel">反馈渠道</label><input type="text" id="s-channel" value="${esc(E.channel)}"></div>
      <div class="field"><label for="s-local">本地化类型</label><input type="text" id="s-local" value="${esc(E.local)}"></div></div></div>
  </div>
  <div class="card"><h2>目标范围</h2><div class="row"><label for="targets-enabled">${U.t('目标设定','Targets')}</label><select id="targets-enabled" style="max-width:180px"><option value="1">${U.t('启用','Enabled')}</option><option value="0" ${T.enabled===false?'selected':''}>${U.t('暂不启用','Disabled')}</option></select><small>${U.t('停用后保留目标值，暂停达标判断。','Disabling pauses assessments and retains target values.')}</small></div><div class="tbl"><table><thead><tr><th>指标</th><th>初始阶段（暂定）</th><th>稳定阶段</th></tr></thead><tbody>
    ${[['diff','打分者 − 专家平均差（绝对值上限，分）',1],['pass','±5 分内合格率（下限，%）',100],['icc','ICC（下限）',1],['dim','维度差 ≤1 分（下限，%）',100]].map(([k,l,m])=>
      `<tr><td>${l}</td>${[0,1].map(j=>`<td><input type="text" inputmode="decimal" id="t-${k}-${j}" value="${Math.round(T[k][j]*m*100)/100}" style="max-width:110px"></td>`).join('')}</tr>`).join('')}
  </tbody></table></div></div>
  ${reviewCfgCard()}
  <p class="hint">老师名单、导出字段、目标范围和复评参数改完后点右上角"保存设置"；成员的修改会立即生效。</p>`;
  $('#addMem').onsubmit=addMember;
  box.querySelectorAll('[data-trial-action]').forEach(b=>b.onclick=async()=>{
    const row=b.closest('[data-trial-user]'), enable=b.dataset.trialAction==='start';
    const day=enable?row.querySelector('[data-trial-start]').value:null;
    if(enable&&!day){ toast('请选择试打开始日期'); return; }
    b.disabled=true;
    try{ await API.setTrial(row.dataset.trialUser,enable,day); S.trialPeriods=await API.trialPeriods(); toast(enable?'已开始试打':'已结束试打'); renderSetup(); }
    catch(err){ toast(errMsg(err)); b.disabled=false; }
  });
  box.querySelectorAll('[data-edit-member]').forEach(b=>b.onclick=()=>{ S.editMember=b.dataset.editMember; S.resetFor=null; renderSetup(); });
  const dialog=box.querySelector('#memberDialog');
  if(dialog){
    const close=()=>{S.editMember=null;S.resetFor=null;dialog.close();renderSetup();};
    box.querySelector('#closeMemberDialog').onclick=close;
    dialog.addEventListener('cancel',ev=>{ev.preventDefault();close();});
    const f=box.querySelector('#memberEditForm');
    f.onsubmit=async ev=>{ev.preventDefault();const patch={};const email=dialog.dataset.email;const m=S.members.find(x=>x.email===email);if(!m)return;f.querySelectorAll('[data-f]:not(:disabled)').forEach(el=>{const k=el.dataset.f;let v=el.value;if(k==='is_admin')v=v==='1';if(k==='name')v=v.trim()||null;if(k==='can_sync')v=el.checked;if(v!==m[k])patch[k]=v;});if(!Object.keys(patch).length){close();return;}const b=f.querySelector('button[type="submit"]');b.disabled=true;try{const d=await API.updateMember(email,patch);if(!d||!d.length)throw Error('permission');S.members=await API.members();toast(U.t('已更新','Updated'));close();}catch(e){toast(errMsg(e));b.disabled=false;}};
    dialog.showModal();
  }
  box.querySelectorAll('[data-act="pwcancel"]').forEach(b=>b.onclick=()=>{ S.resetFor=null; renderSetup(); });
  box.querySelectorAll('form[data-reset]').forEach(f=>f.onsubmit=async ev=>{ ev.preventDefault(); const pw=f.querySelector('[data-newpw]').value;
    if(pw.length<8){ toast('密码至少 8 位'); return; }
    try{ await API.account('reset',f.dataset.reset,pw); S.resetFor=null; toast('密码已重设'); renderSetup(); }catch(e){ toast(errMsg(e)); } });
  box.querySelectorAll('#memberDialog button[data-act]').forEach(b=>b.onclick=async()=>{
    const email=b.closest('[data-email]').dataset.email; const m=S.members.find(x=>x.email===email);
    if(b.dataset.act==='toggle') return patchMember(email,{active:!m.active});
    if(b.dataset.act==='pw'){ S.resetFor=email; renderSetup(); const i=box.querySelector('[data-newpw]'); if(i) i.focus(); return; }
    if(b.dataset.armed!=='1'){ b.dataset.armed='1'; b.textContent='确认删除'; setTimeout(()=>{ if(b.isConnected){ b.dataset.armed=''; b.textContent='删除'; } },3000); return; }
    try{ await API.deleteMember(email); S.members=S.members.filter(x=>x.email!==email); S.editMember=null; S.resetFor=null; toast('已删除'); renderSetup(); }catch(e){ toast(errMsg(e)); } });
}
async function addMember(e){
  e.preventDefault(); const email=$('#m-email').value.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){ toast('请填写正确的邮箱'); return; }
  if(S.members.some(m=>m.email===email)){ toast('这个邮箱已经在名单里'); return; }
  const m={email,name:$('#m-name').value.trim()||null,is_admin:$('#m-admin').value==='1',compare_role:$('#m-cmp').value};
  try{ await API.addMember(m); S.members=await API.members(); toast('已添加 '+email); renderSetup(); }catch(err){ toast(errMsg(err)); }
}
async function patchMember(email,patch){
  try{ const d=await API.updateMember(email,patch); if(!d||!d.length) throw {message:'permission'};
    S.members=panel?.adminView?await API.members():S.members.map(m=>m.email===email?Object.assign({},m,patch):m); toast('已更新'); }
  catch(e){ toast(errMsg(e)); }
  renderSetup();
}
async function saveCfg(){
  if(!API||!S.isAdmin){ toast('只有管理员可以修改设置'); return; }
  const c=JSON.parse(JSON.stringify(S.cfg)); delete c.roles;
  const t=$('#s-teachers'); if(t) c.teachers=t.value.split(/[,，、]/).map(x=>x.trim()).filter(Boolean);
  c.export={module:$('#s-module').value.trim(),channel:$('#s-channel').value.trim(),local:$('#s-local').value.trim()};
  const num=(id,m)=>{ const v=parseFloat(($('#'+id)||{}).value); return isNaN(v)?null:v/m; };
  const T={}; [['diff',1],['pass',100],['icc',1],['dim',100]].forEach(([k,m])=>{ T[k]=[num('t-'+k+'-0',m),num('t-'+k+'-1',m)].map((v,j)=>v==null?DEFAULT_CFG.targets[k][j]:v); });
  T.enabled=$('#targets-enabled').value==='1'; c.targets=T;
  const R=readReviewCfg(); if(!R) return; c.review=R;
  try{ await API.saveConfig(c); S.cfg=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)),c); fillTeachers($('#f-teacher'),$('#f-teacher').value); toast('设置已保存'); }catch(e){ toast(errMsg(e)); }
}

/* ---------------- auth & boot ---------------- */
function showNotice(html){ const n=$('#notice'); n.innerHTML=html; n.hidden=false; }
function paintWho(){
  const w=$('#who'); w.innerHTML=''; if(!S.uid) return;
  const sp=document.createElement('span'); sp.className='nm'; sp.textContent=S.member?(S.myName||'未填写名字'):S.email; w.append(sp);
  if(S.member&&S.isAdmin&&!S.isOwner){ const t=document.createElement('span'); t.className='tag'; t.textContent='管理员'; w.append(t); }
  if(S.member&&S.trialPeriods.some(p=>p.user_id===S.uid&&!p.ended_at)){ const t=document.createElement('span'); t.className='tag'; t.textContent='试打中'; w.append(t); }
  if(S.member&&!S.needName){ const b=document.createElement('button'); b.type='button'; b.textContent='改名'; b.onclick=()=>openGate(true); w.append(b); }
  const o=document.createElement('button'); o.type='button'; o.className='out'; o.textContent='退出'; o.onclick=logout; w.append(o);
}
function openGate(rename){ if(rename) S.renaming=true; else S.needName=true;
  $('#gateTitle').textContent=rename?'修改你的名字':(S.isAdmin?'你是管理员，请先填写名字以便区分':'开始打分前，请先填写你的名字');
  $('#g-name').value=rename?S.myName:''; $('#g-cancel').hidden=!rename; $('#g-save').textContent=rename?'保存':'开始打分'; route(); setTimeout(()=>$('#g-name').focus(),0); }
async function submitGate(e){
  e.preventDefault(); const v=$('#g-name').value.trim().replace(/\s+/g,' ');
  if(!v){ toast('请填写名字'); return; }
  const old=S.myName; $('#g-save').disabled=true;
  try{ await API.setMyName(v); S.myName=v; S.member.name=v; S.members=S.members.map(m=>m.user_id===S.uid?Object.assign({},m,{name:v}):m);
    S.needName=false; S.renaming=false; paintWho(); route(); toast(old&&old!==v?'名字已更新':'你好，'+v); }
  catch(err){ toast(errMsg(err)); }
  finally{ $('#g-save').disabled=false; }
}
function setAuthMode(m){ S.authMode=m; document.querySelectorAll('#authTabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.m===m)));
  $('#a-pw2-f').hidden=m!=='signup'; $('#a-go').textContent=m==='signup'?'设置密码并进入':'登录';
  $('#a-pw').setAttribute('autocomplete',m==='signup'?'new-password':'current-password');
  $('#authHint').textContent=m==='signup'?'用管理员登记的邮箱设置一个至少 8 位的密码，之后用邮箱和密码登录。':'第一次使用请点"首次使用 · 设置密码"。忘记密码请联系管理员。'; }
async function submitAuth(e){
  e.preventDefault(); if(!API){ toast('网站还没有配置数据库'); return; }
  const email=$('#a-email').value.trim().toLowerCase(), pw=$('#a-pw').value;
  if(!email||!pw){ toast('请填写邮箱和密码'); return; }
  const btn=$('#a-go'); btn.disabled=true;
  try{
    if(S.authMode==='signup'){
      if(pw.length<8){ toast('密码至少 8 位'); return; }
      if(pw!==$('#a-pw2').value){ toast('两次输入的密码不一样'); return; }
      await API.account('register',email,pw);
      const d=await API.signIn(email,pw); setAuthMode('login'); await afterLogin(d.session);
    } else {
      const d=await API.signIn(email,pw); await afterLogin(d.session);
    }
    $('#a-pw').value=''; $('#a-pw2').value='';
  }catch(err){ toast(errMsg(err)); }
  finally{ btn.disabled=false; }
}
async function afterLogin(session){
  const epoch=++authEpoch;
  resolving=true;legacyStale=false;legacyPending=null;tasksOnly=false;
  memberPages=null;
  S.uid=session.user.id; S.email=(session.user.email||'').toLowerCase();
  let member=null;
  try{ member=await API.claim(); }catch(e){ if(epoch===authEpoch)toast(errMsg(e)); }
  if(epoch!==authEpoch)return;
  resolving=false;S.member=member;
  if(!S.member){ $('#deniedText').textContent=`你登录的邮箱是 ${S.email}，还不在打分名单里，或已被停用。请联系管理员后重新登录。`; paintWho(); route(); return; }
  S.isAdmin=!!S.member.is_admin; S.isOwner=!!S.member.is_owner; S.myName=S.member.name||(S.isOwner?'管理员':''); S.needName=!S.myName;
  if(S.needName){ $('#gateTitle').textContent=S.isAdmin?'你是管理员，请先填写名字以便区分':'开始打分前，请先填写你的名字'; $('#g-cancel').hidden=true; $('#g-save').textContent='开始打分'; }
  S.isExpert=S.member.compare_role==='expert'; S.canSync=!!(S.isAdmin||S.member.can_sync);
  document.querySelector('.tabs a[data-v="sync"]').hidden=!S.canSync;
  document.querySelector('.tabs a[data-v="tasks-mine"]').hidden=false;
  document.querySelectorAll('.tabs a[data-v="tasks-admin"],.tabs a[data-v="highlights"]').forEach(a=>a.hidden=!S.isAdmin);
  document.querySelectorAll('.tabs a[data-v="board"],.tabs a[data-v="setup"]').forEach(a=>a.hidden=!S.isAdmin);
  document.querySelectorAll('.tabs a[data-v="low-reasons"],.tabs a[data-v="high-reasons"]').forEach(a=>a.hidden=!S.isAdmin);
  document.querySelector('.tabs a[data-v="review"]').hidden=!(S.isAdmin||S.isExpert);
  if(panel?.workbench){
    // Each list route performs its one live read. No dashboard bootstrap.
    if(myAssignments){
      const own=panel.ownSettings();
      if(Array.isArray(own.teachers))S.cfg.teachers=own.teachers;
      fillTeachers($('#f-teacher'),(S.cfg.teachers||[])[0]||'');
      S.trialPeriods=own.trialPeriods;S.trialLabels=own.trialLabels;S.trialReady=true;
      S.feedbacks=own.feedbacks;
      knownClasses=new Set(own.scoredClasses);
    }
  }else if(panel?.adminView&&S.isAdmin)await loadEditor();
  else if(!S.isAdmin)memberPages=memberViews(epoch);
  else if(!window.TQAShell?.canOpen?.(S))await prepareLegacy(epoch);
  if(epoch!==authEpoch)return;
  paintWho();route();
}
// This is a read-only copy of the current admin workspace, never a source of
// permission to edit scores. Only task lists from the server authorize edits.
async function loadEditor(force=false){
  const epoch=authEpoch;
  const [data,my]=await Promise.all([
    panel.readAdmin(force),
    panel.adminView==='review'&&S.isExpert?API.myReviewTasks():null
  ]);
  if(!panel.valid()||epoch!==authEpoch||!S.isAdmin)throw Error('管理页面已切换。');
  S.members=data.roster;
  if(data.config){
    const cfg=data.config.find(c=>c.id===1)?.data;
    if(!cfg)throw Error('设置未完整加载。');
    S.cfg=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)),cfg);
    fillTeachers($('#f-teacher'),(S.cfg.teachers||[])[0]||'');
  }
  if(data.allScores){
    S.all=panel.adminView==='setup'?data.allScores:data.allScores.map(fromDb);
    S.mine=S.all.filter(r=>r.user_id===S.uid);
  }
  if(data.allIssues)indexIssues(data.allIssues);
  if(data.trialPeriods){
    S.trialPeriods=data.trialPeriods;
    S.trialLabels=Object.fromEntries((data.labels||[]).map(x=>[x.score_id,x.is_trial]));
    S.trialReady=true;
  }
  if(data.roots){
    S.reasonOverrides=Object.fromEntries(data.roots.map(x=>[x.score_id+':'+x.dim_index,x]));
    S.entryReasonOverrides=Object.fromEntries(data.entries.map(x=>[x.score_id+':'+x.dim_index+':'+x.entry_id,x]));
    S.reasonLoadError='';
  }
  if(data.taskData){
    S.trackingBatches=new Set(data.tracking.map(t=>t.batch_id));
    S.trackingChanges=new Map(data.changes.map(t=>[t.score_id,t.new_type]));
    S.editorBatches=new Map(data.taskData.tasks.filter(t=>t.score_id).map(t=>[t.score_id,t.batch_id]));
    S.trackingReady=true;
  }
  if(data.feedbacks)S.feedbacks=data.feedbacks;
  if(data.allReviews){
    S.tasks=data.allReviews;S.myTasks=my||[];
    S.cmpData={};
    const open=S.cmpOpen&&[...S.tasks,...S.myTasks].find(t=>t.id===S.cmpOpen&&t.status==='done');
    if(!open)S.cmpOpen=null;
    else try{S.cmpData[open.id]=await API.reviewCompare(open.id)}
    catch(err){S.cmpData[open.id]={error:errMsg(err)}}
  }
}
async function refreshEditor(button,render){
  if(button.disabled)return;
  button.disabled=true;
  try{
    if(panel?.adminView)await loadEditor(true);
    else await loadData();
    render();toast('已刷新');
  }catch(err){toast(errMsg(err))}
  finally{button.disabled=false}
}
async function prepareLegacy(epoch){
  // The top-level Original management link lands on the task importer. Its
  // existing renderTasks call obtains the live list. Defer other legacy tabs.
  if(!panel&&S.isAdmin&&location.hash==='#tasks-admin'){
    const members=await API.members();
    if(epoch!==authEpoch)return;
    if(!members.some(m=>m.user_id===S.uid&&m.active&&m.is_admin))throw Error('请重新登录。');
    S.members=members;tasksOnly=true;return;
  }
  let config;
  try{ config=await API.config(); }catch(err){if(panel)throw err}
  if(epoch!==authEpoch)return;
  S.cfg=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)),config||{});
  fillTeachers($('#f-teacher'),(S.cfg.teachers||[])[0]||'');
  await loadData(epoch);
}
// Scorers and experts have one loader per login. Only the requested view may
// paint. Writes invalidate older reads, including reads that finish after a save.
function memberViews(epoch){
  const uid=S.uid, valid=()=>epoch===authEpoch&&uid===S.uid&&!!S.member&&!S.isAdmin;
  const inFlight=new Map(), meta=new Map(), comparisons=new Map();
  let view=0, revision=0, reviews=0, configReady=false, keysReady=false;
  let ownAt=0, periodsAt=0;
  const fresh=time=>time&&Date.now()-time<60000;
  const status=$('#memberLoad');
  function once(key,work){
    if(inFlight.has(key))return inFlight.get(key);
    const p=work().finally(()=>{if(inFlight.get(key)===p)inFlight.delete(key)});
    inFlight.set(key,p);return p;
  }
  function settings(){
    if(configReady)return;
    return once('config',async()=>{
      const cfg=await API.config();
      if(!valid())return;
      S.cfg=Object.assign(JSON.parse(JSON.stringify(DEFAULT_CFG)),cfg||{});
      configReady=true;
    });
  }
  function periods(){
    if(fresh(periodsAt))return;
    return once('periods',async()=>{
      const rows=await API.trialPeriods(uid);
      if(!valid())return;
      S.trialPeriods=rows.filter(x=>x.user_id===uid);periodsAt=Date.now();
      paintWho();
    });
  }
  function remember(r){
    if(r.rubric!==RUBRIC)return;
    meta.set(r.id,{id:r.id,rubric:r.rubric,user_id:uid,import_role:r.import_role,createdAt:r.createdAt});
    knownClasses.add(r.classId);
  }
  function changed(row,removed=false){
    ++revision;++reviews;inFlight.delete('keys');inFlight.delete('records');
    if(removed){meta.delete(row.id);knownClasses.delete(row.classId);delete S.trialLabels[row.id]}
    else remember(row);
    S.cmpOpen=null;S.cmpData={};comparisons.clear();
  }
  function records(full){
    if(full?fresh(ownAt):keysReady)return;
    if(!full&&inFlight.has('records'))return inFlight.get('records');
    return once(full?'records':'keys',async()=>{
      const stamp=revision;
      const rows=await API.memberRecords(uid,full?'history':'index');
      if(!valid())return;
      if(stamp!==revision)return records(full);
      if(!full&&keysReady)return;
      const own=rows.filter(r=>r.user_id===uid);
      const labels={};
      meta.clear();knownClasses.clear();
      for(const r of own){
        const label=Array.isArray(r.trial_score_labels_v21)?r.trial_score_labels_v21[0]:r.trial_score_labels_v21;
        if(label!=null)labels[r.id]=label.is_trial;
        remember({id:r.id,rubric:r.rubric,classId:r.class_id,import_role:r.import_role,createdAt:r.source==='首批导入'?null:r.created_at});
      }
      S.trialLabels=labels;keysReady=true;
      if(full){
        S.mine=own.map(fromDb);
        indexIssues(own.flatMap(r=>r.issues_v21||[]));
        S.feedbacks=own.flatMap(r=>r.score_feedback_v21||[]).sort((a,b)=>a.created_at.localeCompare(b.created_at));
        ownAt=Date.now();
      }
    });
  }
  async function prepare(full=false){
    await Promise.all([periods(),records(full)]);
    if(valid())S.trialReady=true;
  }
  async function myRecords(){
    await Promise.all([prepare(true),U.refreshTasks()]);
  }
  // One comparison belongs to one completed review. Never use an old response
  // after a refresh, a different login, or a changed assignment.
  async function compare(t){
    if(!valid()||!S.isExpert||t.status!=='done'||!S.myTasks.includes(t))return;
    const serial=reviews;
    if(S.cmpData[t.id]&&!S.cmpData[t.id].error)return;
    delete S.cmpData[t.id];
    return once('compare:'+serial+':'+t.id,async()=>{
      const current=()=>valid()&&serial===reviews&&S.myTasks.includes(t);
      try{
        const [peers,own]=await Promise.all([API.reviewCompare(t.id),API.memberRecords(uid,'class',t.class_id)]);
        if(!current())return;
        const ids=peers.map(p=>p.id).filter(Boolean);
        const notes=ids.length?await API.feedbacks(ids):[];
        if(!current())return;
        const r=own.find(x=>x.user_id===uid&&x.class_id===t.class_id&&x.rubric===RUBRIC);
        const me=r?{...fromDb(r),issue_list:(r.issues_v21||[]).slice().sort((a,b)=>a.pos-b.pos)}:null;
        comparisons.set(t.id,{me,notes});
        S.cmpData[t.id]=peers;
      }catch(e){if(current())S.cmpData[t.id]={error:errMsg(e)}}
      if(current()&&S.cmpOpen===t.id&&location.hash==='#review')renderReview();
    });
  }
  async function review(){
    if(!valid()||!S.isExpert)return;
    const serial=++reviews, open=S.cmpOpen, btn=$('#btnReviewRefresh'), box=$('#reviewBody');
    const current=()=>valid()&&serial===reviews;
    btn.disabled=true;box.inert=true;box.setAttribute('aria-busy','true');
    box.textContent=U.t('正在读取复评任务…','Loading reviews…');
    S.cmpData={};comparisons.clear();
    try{
      const tasks=await API.myReviewTasks();
      if(!current())return;
      S.myTasks=tasks||[];
      const t=S.myTasks.find(x=>x.id===open&&x.status==='done');
      S.cmpOpen=t?t.id:null;
      if(t)await compare(t);
      else renderReview();
    }catch(e){
      if(current()){S.myTasks=[];S.cmpOpen=null;box.textContent=U.t('复评任务读取失败，请点击刷新。','Could not load reviews. Select Refresh.')}
    }finally{
      if(current()){btn.disabled=false;box.inert=false;box.removeAttribute('aria-busy')}
    }
  }
  async function enter(v){
    const serial=++view, current=()=>valid()&&serial===view&&!S.needName&&!S.renaming;
    status.hidden=true;
    if(v==='review')return review();
    ++reviews; // Ignore any pending comparison from the previous view.
    if(v==='personal'||v==='personal-history')return study.render(v);
    if(v==='tasks-mine')return U.renderTasks(false);
    if(v==='score'&&scoreFrame)return;
    const el=document.querySelector('[data-view="'+v+'"]');
    el.hidden=true;
    status.textContent=U.t('正在读取…','Loading…');status.hidden=false;
    try{
      if(v==='mine')await myRecords();
      if(v==='score')await Promise.all([settings(),prepare()]);
      if(v==='sync')await settings();
      if(!current())return;
      if(v==='score'){
        const teacher=$('#f-teacher');
        fillTeachers(teacher,S.editing||U.activeTaskId()||S.fromTask?teacher.value:(S.cfg.teachers||[])[0]||'');
      }
      status.hidden=true;el.hidden=false;
      if(v==='score')showWorkspace();
      if(v==='mine'){
        renderMine();
        if(S.openRow)$('#mineBody .detail')?.scrollIntoView?.({block:'center'});
      }
      if(v==='sync')await loadSync();
    }catch(e){
      if(!current())return;
      status.textContent=U.t('暂时无法读取，请重试。','Could not load this view. ');
      const retry=document.createElement('button');retry.className='btn sm';retry.textContent=U.t('重试','Retry');
      retry.onclick=()=>{if(current())enter(v)};status.append(retry);status.hidden=false;
    }
  }
  return {enter,review,compare,changed,prepare,myRecords,meta,comparisons};
}

async function loadData(epoch=authEpoch){
  if(memberPages)return memberPages.myRecords();
  const uid=S.uid;
  if(!uid||!S.member)return;
  // Only opening an existing assignment needs scores and evidence.
  if(myAssignments){
    const [rows,issues]=await Promise.all([API.scores(uid),API.issues(uid),U.refreshTasks()]);
    if(epoch!==authEpoch||S.uid!==uid||!panel.valid())return;
    S.mine=rows.filter(r=>r.user_id===uid).map(fromDb);
    knownClasses=new Set(S.mine.filter(r=>r.rubric===RUBRIC).map(r=>r.classId));
    const ids=new Set(S.mine.map(r=>r.id));
    indexIssues(issues.filter(x=>ids.has(x.score_id)));
    return;
  }
  try{
    if(S.isAdmin){ const [rows,mem,iss]=await Promise.all([API.scores(null),API.members(),API.issues(null)]); if(epoch!==authEpoch||S.uid!==uid)return; S.all=rows.map(fromDb); S.members=mem; S.mine=S.all.filter(r=>r.user_id===S.uid); indexIssues(iss); }
    else { const [rows,iss]=await Promise.all([API.scores(S.uid),API.issues(S.uid)]); if(epoch!==authEpoch||S.uid!==uid)return; S.mine=rows.filter(r=>r.user_id===uid).map(fromDb); indexIssues(iss); }
  }catch(e){ toast(errMsg(e)); }
  if(epoch!==authEpoch||S.uid!==uid)return;
  const [trial,labels,feedback]=await Promise.allSettled([
    API.trialPeriods(), API.trialLabels(), API.feedbacks()
  ]);
  if(epoch!==authEpoch||S.uid!==uid)return;
  if(trial.status==='fulfilled') S.trialPeriods=trial.value||[];
  if(labels.status==='fulfilled') S.trialLabels=Object.fromEntries((labels.value||[]).map(x=>[x.score_id,x.is_trial]));
  S.trialReady=trial.status==='fulfilled'&&labels.status==='fulfilled';
  if(!S.trialReady) toast('试打分类读取失败；请稍后刷新');
  if(feedback.status==='fulfilled') S.feedbacks=feedback.value||[];
  if(S.isAdmin){
    try{ const [roots,entries]=await Promise.all([API.reasonOverrides(),API.entryReasonOverrides()]);
      if(epoch!==authEpoch||S.uid!==uid)return;
      S.reasonOverrides=Object.fromEntries((roots||[]).map(x=>[x.score_id+':'+x.dim_index,x]));
      S.entryReasonOverrides=Object.fromEntries((entries||[]).map(x=>[x.score_id+':'+x.dim_index+':'+x.entry_id,x])); S.reasonLoadError=''; }
    catch(e){ S.reasonLoadError=errMsg(e); }
  }
  if(epoch!==authEpoch||S.uid!==uid)return;
  await Promise.all([loadTasks(),U.refreshTasks(),loadTracking(uid)]);
}
async function loadTracking(uid){
  if(!S.isAdmin||!API.trackingInfo)return;
  S.trackingReady=false;
  try{
    const [tracked,marked]=await API.trackingInfo();
    if(uid!==S.uid||!S.isAdmin)return;
    S.trackingBatches=new Set(tracked.map(t=>t.batch_id));
    S.trackingChanges=new Map(marked.map(t=>[t.score_id,t.new_type]));
    S.trackingReady=true;
  }catch{if(uid===S.uid)toast('上线跟踪标记未能读取，请刷新看板。')}
}
function isTracking(r){
  if(!S.isAdmin||isTrial(r))return false;
  const mark=S.trackingChanges?.get(r.id);
  return mark?mark==='test':!!S.trackingBatches?.has(S.editorBatches?S.editorBatches.get(r.id):U.taskFor(r)?.batch_id);
}
function clearState(){
  memberPages=null;$('#memberLoad').hidden=true;$('#memberLoad').replaceChildren();
  $('#reviewBody').inert=false;$('#btnReviewRefresh').disabled=false;
  knownClasses.clear();study.clear();discardFrame();window.TQAPictures.close();
  ++authEpoch;resolving=false;legacyStale=false;legacyPending=null;tasksOnly=false;S.editorBatches=null;
  U.clearSession(); S.trackingBatches=null;S.trackingChanges=null;S.trackingReady=false;
  for(const selector of ['#myTaskList','#mineBody','#mineStats','#reviewBody','#setupBody','#lowReasonsBody','#highReasonsBody','#syncBody','#boardBody']){
    const panel=$(selector);if(panel)panel.replaceChildren();
  } S.editMember=null; S.resetFor=null; Object.assign(S,{canSync:false,issuesBy:{},syncItems:null,syncState:{},openRow:null,openPair:null,uid:null,email:'',member:null,isAdmin:false,isOwner:false,isExpert:false,myName:'',mine:[],all:[],members:[],trialPeriods:[],trialLabels:{},trialReady:false,feedbacks:[],reasonOverrides:{},entryReasonOverrides:{},reasonLoadError:'',needName:false,renaming:false,editing:null,tasks:[],myTasks:[],fromTask:null,cmpOpen:null,cmpData:{}});
  document.querySelectorAll('.tabs a[data-v="tasks-mine"],.tabs a[data-v="tasks-admin"],.tabs a[data-v="highlights"]').forEach(a=>a.hidden=true);
  document.querySelector('.tabs a[data-v="review"]').hidden=true; document.querySelector('.tabs a[data-v="sync"]').hidden=true;
  document.querySelectorAll('.tabs a[data-v="low-reasons"],.tabs a[data-v="high-reasons"],.tabs a[data-v="board"],.tabs a[data-v="setup"]').forEach(a=>a.hidden=true); }
async function logout(){ try{ await API.signOut(); }catch(_){} clearState(); resetForm(false); paintWho(); location.hash=''; route(); }
async function boot(){
  window.TQAPictures.bind(async id=>{
    const r=S.mine.find(x=>x.id===id)||S.all.find(x=>x.id===id);
    if(!r)throw Error();
    return window.TQAPictures.describe(await API.pictures(id),r.reasonEvidence._notes,(S.issuesBy[id]||[]).slice().sort((a,b)=>a.pos-b.pos),r.highlights,LANG);
  },LANG);
  window.TQA_I18N?.start(V21.rules);
  $('#dims a').href='rubric.html?lang='+LANG;
  setupScorePage(); buildDims(); fillTeachers($('#f-teacher'),'Kim'); resetForm(false); setAuthMode('login');
  $('#form').addEventListener('submit',saveForm);
  document.addEventListener('submit',async ev=>{
    const f=ev.target.closest('form[data-feedback]'); if(!f) return;
    ev.preventDefault(); const body=f.elements.body.value.trim(); if(!body) return;
    const b=f.querySelector('button'); b.disabled=true;
    const epoch=authEpoch;
    try{
      await API.addFeedback(f.dataset.feedback,body);
      if(epoch!==authEpoch)return;
      toast('反馈已发送');
      if(memberPages){if(location.hash==='#review')await memberPages.review();return}
      S.feedbacks=await API.feedbacks(); route();
    }
    catch(err){ toast(errMsg(err)); b.disabled=false; }
  });
  $('#btnReset').onclick=$('#btnCancelEdit').onclick=()=>{resetForm(false);showWorkspace()};
  $('#btnAddIssue').onclick=addIssueRow; U.bindHighlights();
  $('#f-done').addEventListener('change',syncCompletionDate);
  $('#issueRows').addEventListener('click',e=>{ const b=e.target.closest('[data-act="rm"]'); if(!b) return; readIssueRows(); S.issueRows.splice(+b.closest('.irow').dataset.k,1); renderIssueRows(); });
  $('#btnSyncRefresh').onclick=async()=>{ const b=$('#btnSyncRefresh'); b.disabled=true; await loadSync(); b.disabled=false; toast('已刷新'); };
  $('#q-level').onchange=()=>{ S.filter.level=$('#q-level').value; renderBoard(); };
  $('#q-rubric').onchange=()=>{ S.filter.rubric=$('#q-rubric').value; S.filter.rev=[]; S.reviewSelected.clear(); $('#q-group').disabled=S.filter.rubric!==RUBRIC; renderBoard(); };
  $('#q-group').onchange=()=>{ S.boardGroup=$('#q-group').value; S.filter.rev=[]; S.reviewSelected.clear(); renderBoard(); };
  $('#f-class').addEventListener('input',checkDup);
  $('#presets').onclick=e=>{ const b=e.target.closest('button'); if(b) setPreset(b.dataset.p); };
  $('#q-axis').onclick=e=>{ const b=e.target.closest('button[data-a]'); if(!b) return; S.progAxis=b.dataset.a; S.reviewSelected.clear(); renderBoard(); };
  ['q-from','q-to'].forEach(id=>$('#'+id).addEventListener('change',()=>{ S.filter.from=$('#q-from').value; S.filter.to=$('#q-to').value; document.querySelectorAll('#presets button').forEach(b=>b.setAttribute('aria-pressed','false')); renderBoard(); }));
  $('#q-type').onchange=()=>{ S.filter.type=$('#q-type').value; renderBoard(); };
  $('#q-rev-options').onchange=e=>{ const input=e.target.closest('input[type="checkbox"]'); if(!input) return;
    S.filter.rev=input.checked?[...S.filter.rev,input.value]:S.filter.rev.filter(id=>id!==input.value);
    S.reviewSelected.clear(); renderBoard(); };
  $('#q-rev-all').onclick=()=>{ S.filter.rev=[]; S.reviewSelected.clear(); renderBoard(); };
  $('#btnSaveCfg').onclick=saveCfg;
  $('#btnReviewRefresh').onclick=async()=>{ if(memberPages)return memberPages.review(); return refreshEditor($('#btnReviewRefresh'),renderReview); };
  $('#btnRefresh').onclick=()=>refreshEditor($('#btnRefresh'),renderBoard);
  $('#btnExportAll').onclick=async()=>{
    if(!S.isAdmin) return;
    const b=$('#btnExportAll'); b.disabled=true;
    try{
      const [rows,members,issues,periods,labels]=await Promise.all([API.scores(null),API.members(),API.issues(null),API.trialPeriods(),API.trialLabels()]);
      S.all=rows.map(fromDb); S.mine=S.all.filter(r=>r.user_id===S.uid); S.members=members; indexIssues(issues);
      S.trialPeriods=periods||[]; S.trialLabels=Object.fromEntries((labels||[]).map(x=>[x.score_id,x.is_trial])); S.trialReady=true;
      if(!S.all.length){ toast('没有打分记录可导出'); return; }
      const records=allRecords().sort((a,c)=>(c.createdAt||c.date||'').localeCompare(a.createdAt||a.date||''));
      exportCsv(records,true); renderBoard();
    }catch(err){ toast(errMsg(err)); }
    finally{ b.disabled=false; }
  };
  $('#gateForm').addEventListener('submit',submitGate);
  $('#g-cancel').onclick=()=>{ S.renaming=false; route(); };
  $('#authTabs').onclick=e=>{ const b=e.target.closest('button'); if(b) setAuthMode(b.dataset.m); };
  $('#authForm').addEventListener('submit',submitAuth);
  $('#btnDeniedOut').onclick=logout;
  $('#pwForm').addEventListener('submit',async e=>{ e.preventDefault(); const p=$('#p-new').value; if(p.length<8){ toast('密码至少 8 位'); return; }
    try{ await API.setPassword(p); $('#p-new').value=''; toast('密码已更新'); }catch(err){ toast(errMsg(err)); } });
  if(!API){ resolving=false;showNotice('<b>网站还没有连接数据库：</b>请在 config.js 中填写 Supabase 项目地址和 anon key。'); route(); return; }
  if(panel){
    try{
      const session=await API.session();
      if(!panel.valid()||session?.user?.id!==panel.uid)throw Error('请重新登录。');
      await afterLogin(session);
    }catch{panel.fail('无法加载当前账户的信息，请重新登录或刷新。')}
    return;
  }
  API.onAuth((ev)=>{ if(ev==='SIGNED_OUT'&&(S.uid||resolving)){ clearState(); resetForm(false); paintWho(); route(); } });
  const epoch=authEpoch;
  try{
    const s=await API.session();
    if(epoch!==authEpoch)return;
    if(s){await afterLogin(s);return}
  }catch(e){ toast(errMsg(e)); }
  resolving=false;route();
}
const U=window.TQA_TASK_UPGRADE.create({myAssignments,prepareTasks:()=>memberPages?.prepare(),scoreMeta:id=>memberPages?.meta.get(id),S,API,$,esc,toast,errMsg,LANG,validVideoRange,resetForm,fillTeachers,syncCompletionDate,checkDup,loadData,revName,loadIntoForm,refreshReplay,isTrial,RUBRIC});
const study=window.TQAPersonal?.({S,API,panel,LANG,DIMS,esc,toast,today}) || {eligible:()=>false,clear(){}};
window.TQALive={S,API,U,route,loadData,afterLogin,fromDb,isTrial,revName,LANG,DIMS,RUBRIC,renderMine};
boot().catch(err=>{if(panel)panel.fail('功能加载失败，请刷新重试。');else throw err});
})();
