/* Monthly planning calendar. Calendar edits never publish or expire tasks. */
(function(root){
'use strict';
const uniq=arr=>[...new Set(arr)];
const sum=rows=>rows.reduce((a,b)=>a+b,0);
const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
const validDay=(s,m)=>/^\d{4}-\d\d-\d\d$/.test(s)&&s.startsWith(m+'-')&&
 Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const formatDay=d=>d.slice(5)+' 周'+'日一二三四五六'[new Date(d+'T00:00:00Z').getUTCDay()];
function schedule(ctx) {
 const {month,today}=ctx;
 const defaults=root.TQAPlanData.fridays(month);
 const cal=uniq(ctx.calendars[month]??defaults).filter(d=>validDay(d,month)).sort();
 const {published,combos}=root.TQABoards.model(ctx);
 const issued=uniq(published.filter(t=>t.kind==='weekly').map(t=>t.when)).sort();
 // Already-published batches count once per day. Unused dates in the past don't consume a round.
 const future=cal.filter(d=>d>=today&&!issued.includes(d));
 const active=uniq(issued.concat(future)).sort();
 const rounds=future.map(day=>{
   const index=active.indexOf(day)+1;
   const cap=ctx.weekly?.[day];
   return {day,index,buffer:index>4,capacity:cap?cap.total-cap.trialCount:null,planned:0,items:[]};
 });
 const planned=rounds.filter(d=>!d.buffer);
 const eligible=new Set(root.TQAEngine.inspectPool(ctx,{day:today}).formal.map(c=>c.class_id));
 const needs=combos.filter(g=>g.gap>0).map(g=>{
   const available=g.pool.filter(c=>eligible.has(c.class_id)).length;
   const remain=Math.min(available,g.gap);
   return {key:g.k,level:g.level,type:g.lesson_type,gap:g.gap,available,
     rare:available>0&&available<=3,done:g.v.classes,pending:g.v.pending+g.v.started,remain,assigned:0};
 }).sort((a,b)=>Number(b.rare)-Number(a.rare)||Number(!!a.done)-Number(!!b.done)||
    a.available-b.available||b.gap-a.gap||a.key.localeCompare(b.key));
 // Allocate one sample per unobserved type before topping up planned quantities.
 // On the fifth (or later) date only, remaining work becomes make-up.
 const possible=planned.length?planned:rounds.slice(0,1);
 function book(item,row,qty){
   item.assigned+=qty;row.planned+=qty;
   const found=row.items.find(x=>x.key===item.key);
   if(found)found.qty+=qty;
   else row.items.push({key:item.key,level:item.level,type:item.type,qty,rare:item.rare});
 }
 const room=r=>r.capacity===null?Infinity:r.capacity-r.planned;
 const distribution=(r,x)=>r.items.filter(a=>a.level===x.level).length;
 function order(x){
   return possible.filter(r=>room(r)>0).sort((a,b)=>{
     const na=distribution(a,x),nb=distribution(b,x);
     if(x.rare&&na<2&&nb<2)return a.index-b.index;
     return na-nb||a.items.length-b.items.length||a.planned-b.planned||a.index-b.index;
   });
 }
 for(const x of needs) {
   if(!x.remain)continue;
   const r=order(x)[0];
   if(r)book(x,r,1);
 }
 for(const x of needs){
   if(x.remain<=x.assigned)continue;
   const initial=possible.find(r=>r.items.some(a=>a.key===x.key));
   if(initial&&room(initial)>0)book(x,initial,Math.min(x.remain-x.assigned,room(initial)));
   for(const r of order(x)){
     if(x.remain<=x.assigned)break;
     book(x,r,Math.min(x.remain-x.assigned,room(r)));
   }
 }
 return {defaults,cal,issued,future,rounds,needs,total:combos.length,planned,
   goal:sum(combos.map(g=>g.goal)),gap:sum(needs.map(n=>n.gap)),
   short:sum(needs.map(n=>n.gap-n.remain)),capacityGap:sum(needs.map(n=>n.remain-n.assigned)),
   pending:sum(needs.map(n=>n.pending))};
}
function render(el,ctx) {
 const E=x=>ctx.esc(String(x??''));
 const {today,month}=ctx, state=schedule(ctx);
 const last=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
 const cap=d=>ctx.weekly?.[d];
 const start=month+'-01'>today?month+'-01':today;
 const canEdit=start<=last;
 const dates=uniq([...state.defaults,...state.cal,...state.issued]).sort();
 const snapshot=new Set(state.cal);
 const issued=new Set(state.issued);
 const statuses=(d)=>{
   if(issued.has(d))return '<span class="tp-badge good">已发布</span>';
   if(!snapshot.has(d))return '<span class="tp-badge">暂停</span>';
   if(d<today)return '<span class="tp-badge warn">未发布</span>';
   const r=state.rounds.find(a=>a.day===d);
   return r?.buffer?'<span class="tp-badge warn">机动补看</span>':'<span class="tp-badge">常规 '+r?.index+'</span>';
 };
 const row=(d,added=false)=>{
   const locked=!added&&(issued.has(d)||d<today);
   const active=added||snapshot.has(d)||issued.has(d);
   return '<tr data-original="'+E(d)+'"><td>'+(locked?E(formatDay(d)):
     '<input type="date" aria-label="发布日期" min="'+start+'" max="'+last+'" value="'+E(d)+'" data-day>')+
     '</td><td>'+(locked?'—':'<label><input type="checkbox" data-active '+(active?'checked':'')+'> 启用</label>')+
     '</td><td>'+(added?'待保存':statuses(d))+'</td>'+
     ['total','trialCount'].map((k,j)=>'<td>'+(locked?'—':'<input type="number" min="'+(j?0:1)+'" max="2000" style="max-width:100px" data-'+(j?'trial':'total')+
       ' aria-label="'+(j?'体验课量':'任务总量')+'" placeholder="待定" value="'+E(cap(d)?.[k])+'">')+'</td>').join('')+
     '<td data-regular>'+(!locked&&cap(d)?Number(cap(d).total)-Number(cap(d).trialCount):'—')+'</td><td>'+
     (locked?'—':added?'<button type="button" class="tp-btn" data-remove>移除</button>':
       active?'<button type="button" class="tp-btn" data-plan="'+E(d)+'">去分配</button>':'—')+'</td></tr>';
 };
 const summary=(label,num)=>'<div class="tp-kpi"><small>'+label+'</small><strong>'+num+'</strong></div>';
 const insufficient=state.needs.filter(n=>n.gap>n.assigned);
 const overloaded=state.rounds.some(r=>levels.some(l=>r.items.filter(a=>a.level===l).length>2));
 const preview=state.rounds.map(r=>{
   const items=r.items.map(x=>'<div>'+E(x.level)+' · '+E(x.type)+' × '+x.qty+
    (x.rare?' <span class="tp-badge warn">稀缺</span>':'')+'</div>');
   return '<tr><td>'+E(formatDay(r.day))+'</td><td>'+(r.buffer?'机动补看':'第 '+r.index+' 次')+
     '</td><td>'+r.planned+' / '+(r.capacity??'待定')+'</td><td>'+items.length+
     '</td><td>'+(items.join('')||(r.buffer?'补看、复测与临时专项':'本轮暂无新增缺口，可安排复测'))+'</td></tr>';
 }).join('');
 el.innerHTML='<div class="tp-card"><h2>'+E(month)+' 发布日历</h2><div class="tp-kpis">'+
   summary('已发布固定任务日',state.issued.length)+summary('剩余常规发布日',state.planned.length)+
   summary('机动日',state.rounds.length-state.planned.length)+summary('正式课目标总量',state.goal)+summary('仍需完成',state.gap)+'</div>'+
   '<p class="tp-note">按北京时间安排。更改日期可以提前或延后，节假日取消勾选即可暂停。日期只用于规划，保存不会发布任务或修改平台已有批次。</p>'+
   '<div class="tp-row"><label>每个正式课组合的月目标（所有月份） <input aria-label="月度目标" type="number" min="1" max="100" data-target value="'+E(ctx.target||3)+'" style="max-width:88px"></label>'+
   (canEdit?'<button class="tp-btn" type="button" data-add>＋ 增加日期</button>':'')+
   '<button class="tp-btn primary" data-save type="button">保存并重排</button><span class="tp-note" role="status" data-message></span></div>'+
   '<div class="tp-table"><table><thead><tr><th>发布日期</th><th>发布安排</th><th>当前状态</th><th>总量</th><th>体验课</th><th>正式课</th><th>操作</th></tr></thead><tbody data-list>'+
   dates.map(d=>row(d)).join('')+'</tbody></table></div><p class="tp-note">总量和体验课量可以同时留空，表示当日容量待定。月目标按当前可用池量封顶。已发布日期以平台记录为准。</p></div>'+
   '<div class="tp-card"><h3>正式课排期建议</h3>'+
   '<p class="tp-note">按本月完课池和本月发布后实际获评的课堂计算。优先补齐稀缺及尚未完成的课型，再补足每类目标。预排只使用前四次机会。第五次及以后保留给补看、复测与专项。标为待定的日期暂不限制容量。</p>'+
   (!state.total?'<div class="tp-tip">本月暂无正式课池。导入本月完课表后可查看排期。</div>':'')+
   (state.pending?'<div class="tp-tip">缺口涉及的组合还有 '+state.pending+' 份任务待完成。预排按未完成计算，实际分配前请刷新完成进度。</div>':'')+
   (state.short?'<div class="tp-warn">按已评、在途和优化时间等条件筛选后，仍缺 '+state.short+' 节可选样本。请补充后续完课池。</div>':'')+
   (state.capacityGap?'<div class="tp-warn">当前常规排期尚有 '+state.capacityGap+' 节可选任务未排入。请增加容量或在机动日安排补看。</div>':'')+
   (overloaded?'<div class="tp-warn">部分日期同一级别需看超过两种课型。可调整日期或分配量。</div>':'')+
   (preview?'<div class="tp-table"><table><thead><tr><th>日期</th><th>用途</th><th>建议节数 / 正式课容量</th><th>组合数</th><th>建议课型与节数</th></tr></thead><tbody>'+preview+
     '</tbody></table></div>':'<p>本月没有剩余发布日。</p>')+
   (insufficient.length?'<details><summary>查看未排足的 '+insufficient.length+' 个组合</summary>'+
     insufficient.map(n=>'<p>'+E(n.level)+' · '+E(n.type)+'　还差 '+(n.gap-n.assigned)+' 节</p>').join('')+'</details>':'')+
   '<p class="tp-note">此表提供月度建议。分配助手将按当次国家、版本、人员和课量等条件重新选课。</p></div>';
 const q=sel=>el.querySelector(sel);
 const msg=q('[data-message]');
 const list=q('[data-list]');
 let dirty=false;
 const change=()=>{ dirty=true;msg.textContent='有未保存的更改'; };
 q('[data-target]').oninput=change;
 list.oninput=e=>{
   change();
   const tr=e.target.closest('tr');
   if(tr){
    const a=tr.querySelector('[data-total]').value, b=tr.querySelector('[data-trial]').value;
    tr.querySelector('[data-regular]').textContent=a!==''&&b!==''&&+a>=+b?(+a-+b):'—';
   }
 };
 list.onclick=e=>{
   const btn=e.target.closest('button');
   if(!btn)return;
   if(btn.hasAttribute('data-remove')) {btn.closest('tr').remove();change()}
   if(btn.dataset.plan){
     if(dirty){msg.textContent='请先保存更改，再进入分配。';return}
     ctx.goto('assign',{day:btn.dataset.plan});
   }
 };
 const add=q('[data-add]');
 if(add)add.onclick=()=>{
   list.insertAdjacentHTML('beforeend',row('',true));
   change();
   list.lastElementChild.querySelector('[data-day]').focus();
 };
 const save=q('[data-save]');
 save.onclick=async()=>{
   const target=Number(q('[data-target]').value);
   const fail=t=>{msg.textContent=t};
   if(!Number.isInteger(target)||target<1||target>100)return fail('月目标请填写 1 至 100 的整数。');
   const updated=new Set([...state.cal.filter(d=>d<today),...state.issued]);
   const weekly={...(ctx.weekly||{})};
   const editing=[...list.querySelectorAll('[data-day]')].map(i=>i.closest('tr'));
   for(const tr of editing)delete weekly[tr.dataset.original];
   for(const tr of editing){
     if(!tr.querySelector('[data-active]').checked)continue;
     const day=tr.querySelector('[data-day]').value;
     if(!validDay(day,month)||day<today)return fail('请选择本月今天或之后的有效日期。');
     if(updated.has(day))return fail('日期 '+day+' 已有发布安排，请更换日期。');
     updated.add(day);
     const a=tr.querySelector('[data-total]').value,b=tr.querySelector('[data-trial]').value;
     if(!a&&!b)continue;
     if(!a||!b||!Number.isInteger(+a)||!Number.isInteger(+b)||+a<1||+a>2000||+b<0||+b>+a)
       return fail(day+' 需同时填写总量和体验课量，或同时留空。总量为 1 至 2000 的整数，体验课量不得超过总量。');
     weekly[day]={total:+a,trialCount:+b};
   }
   const old={target:ctx.target,calendars:ctx.calendars,weekly:ctx.weekly};
   save.disabled=true;
   msg.textContent='正在保存…';
   Object.assign(ctx,{target,weekly,calendars:{...ctx.calendars,[month]:[...updated].sort()}});
   try{await ctx.save()}
   catch(err){Object.assign(ctx,old);save.disabled=false;fail(err.message||'保存失败');return}
   if(el.contains(save)){render(el,ctx);q('[data-message]').textContent='已保存，排期已更新。'}
 };
}
root.TQACalendar={render,schedule};
if(typeof module!=='undefined'&&module.exports)module.exports=root.TQACalendar;
})(globalThis);
