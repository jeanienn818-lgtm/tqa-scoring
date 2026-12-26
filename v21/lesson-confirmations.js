// V2.1 admin workspace only. Confirmations classify classes, never modify a score.
(function(){
'use strict';
const {s,e}=P;
const key=c=>JSON.stringify([c.class_id,c.level,c.lesson]);
const missing=c=>c.type==='正式课'&&(!c.lesson_type||c.lesson_type==='课型待确认');
const valid=t=>/^[a-z][a-z0-9_]{0,79}$/.test(t)&&!['trial','topic','onboarding'].includes(t);
const canConfirm=r=>P.isAdmin()&&!P.isWorkbench()&&!!r.course.class_id&&missing(r.course);

function apply(scores,confirmations){
 const byClass=new Map(confirmations.map(x=>[key(x),x]));
 for(const r of scores){
  if(!missing(r.course))continue;
  const found=byClass.get(key(r.course));
  if(!found)continue;
  r.course={...r.course,lesson_type:found.lesson_type};
  r.lessonConfirmation=found;
 }
}

function choices(c){
 const all=new Set(),matches=new Set();
 const consider=x=>{
  if(!x||x.type!=='正式课')return;
  const type=String(x.lesson_type||'').trim().toLowerCase();
  if(!valid(type))return;
  all.add(type);
  if(c.level&&c.lesson&&x.level===c.level&&String(x.lesson)===c.lesson)matches.add(type);
 };
 s.pool.forEach(consider);
 s.tasks.forEach(t=>consider(t.course));
 s.scores.forEach(r=>consider(r.course));
 // Conflicting evidence always requires an explicit choice, independent of frequency.
 const matched=[...matches].sort();
 return {matched,options:[...matched,...[...all].filter(x=>!matches.has(x)).sort()]};
}

function open(r,cancel){
 if(!canConfirm(r)||!s.scores.includes(r))return P.toast('记录已更新，请刷新后核对。');
 const c=r.course,{matched,options}=choices(c);
 const suggested=matched.length===1?matched[0]:'';
 const note=suggested?'同级别、同 Lesson ID 的已知课型一致，推荐 '+e(suggested)+'。'
  :matched.length?'同级别、同 Lesson ID 有多种课型，请核对后选择。<br>'+matched.map(e).join('、')
  :'暂无同级别、同 Lesson ID 的已知课型，请核对完课清单后选择。';
 const body=P.drawer('确认正式课课型',
  '<div class="note"><b>Class ID '+e(c.class_id)+'</b><br>'+e(c.level)+' · Lesson ID '+e(c.lesson)+' · '+e(c.teacher)+'<br>完课 '+e(c.completion_date||'—')+' · '+e(P.kinds[r.kind])+'</div>'+
  '<p>'+note+'</p><label class="field">正式课课型<select id="lessonChoice">'+
  P.opts([['','请选择课型'],...options,['+','其他课型（手动填写）']],suggested)+'</select></label>'+
  '<div id="otherType" hidden><label class="field">完课清单中的课型代码<input id="lessonCode" maxlength="80" autocomplete="off" placeholder="例如 decodable_reader"></label></div>'+
  '<p class="muted small">仅补充本节课缺失的课型。保留原始打分、看课类型和分数。</p>'+
  '<div role="alert" class="small" id="lessonError"></div><div class="row"><button type="button" id="saveLesson" class="primary">确认保存</button><button type="button" id="cancelLesson">取消</button></div>',
  '管理员确认后，课型覆盖和分数看板会同步更新。');
 const get=id=>body.querySelector('#'+id);
 const select=get('lessonChoice'),other=get('otherType'),input=get('lessonCode');
 const save=get('saveLesson'),back=get('cancelLesson'),error=get('lessonError');
 const value=()=>select.value==='+'?input.value.trim().toLowerCase():select.value;
 const change=()=>{
  other.hidden=select.value!=='+';
  save.disabled=!valid(value());
  error.textContent=value()&&save.disabled?'请填写正式课课型代码，以英文字母开头，只含字母、数字和下划线。':'';
 };
 select.onchange=input.oninput=change;
 back.onclick=cancel;
 change();
 save.onclick=async()=>{
  const type=value();
  if(save.disabled||!canConfirm(r)||!valid(type)||!s.scores.includes(r))return;
  select.disabled=input.disabled=back.disabled=save.disabled=true;
  save.textContent='保存中…';
  let duplicate=false;
  try{
   await P.saveLessonConfirmation(c,type);
  }catch(err){
   if(err.code!=='23505'){
    select.disabled=input.disabled=back.disabled=save.disabled=false;
    save.textContent='确认保存';
    error.textContent=err.code==='42501'?'请核对管理员权限和课堂状态后刷新。':'未能确认保存结果，请刷新核对。';
    return;
   }
   duplicate=true;
  }
  try{
   await P.refreshData(['confirmations']);
   const current=s.scores.find(x=>x.id===r.id);
   if(!current||key(current.course)!==key(c)||missing(current.course))throw Error('stale');
   // Never close a different drawer or interrupt work started while saving.
   if(save.isConnected)P.refresh();
   P.toast((duplicate?'这节课已确认，当前课型为 ':'已确认课型 ')+current.course.lesson_type);
  }catch{
   if(save.isConnected)P.close();
   P.toast('课型已保存，请刷新数据查看最新结果。');
  }
 };
}
P.lessonTypes={apply,canConfirm,open};
})();
