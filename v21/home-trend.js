// The caller supplies one mean per classroom, after filtering on completion date.
(function(){
'use strict';
const DAY=86400000, iso=ms=>new Date(ms).toISOString().slice(0,10);
const types=['体验课','正式课'], colors=['#08796f','#3268b2'];
const dot=i=>'<i aria-hidden="true" style="display:inline-block;width:9px;height:9px;background:'+colors[i]+';border-radius:'+(i?'2px':'50%')+'"></i>';
const blank=()=>({sum:0,n:0}), add=(b,x)=>{b.sum+=x;b.n++};
const mean=b=>b.n?(b.sum/b.n).toFixed(1)+' 分':'暂无评分';
const empty='<p class="empty">所选完课时段暂无常规评分。</p>';
P.homeTrend=function(rows,from,to){
 const start=Date.parse(from),end=Date.parse(to),days=(end-start)/DAY+1;
 if(!rows.length||!Number.isFinite(days)||days<1)return empty;
 const period=days<=31?'日':days<=93?'周':'月';
 // Build every calendar bucket. Missing observations must break each line independently.
 const buckets=[],totals=[blank(),blank()];
 // Do not allocate empty centuries for a manually entered early start date.
 const first=rows.reduce((d,r)=>Math.min(d,Date.parse(r.course.completion_date)),end);
 const plotStart=period==='月'&&days>365*10&&first>start?Math.max(start,Date.parse(iso(first).slice(0,7)+'-01')):start;
 for(let d=plotStart;d<=end;){
  const date=new Date(d);
  if(period==='月')date.setUTCMonth(date.getUTCMonth()+1,1);
  else date.setUTCDate(date.getUTCDate()+(period==='周'?7-(date.getUTCDay()+6)%7:1));
  const next=+date;
  buckets.push({a:iso(d),z:iso(Math.min(end,next-DAY)),pair:[blank(),blank()]});
  d=next;
 }
 const sorted=rows.filter(r=>r.course.completion_date>=from&&r.course.completion_date<=to)
   .sort((a,b)=>a.course.completion_date.localeCompare(b.course.completion_date));
 let index=0,minimum=100;
 for(const r of sorted){
  const j=types.indexOf(r.course.type),v=r.total;
  if(j<0||!Number.isFinite(v)||v<0||v>100)continue;
  while(buckets[index].z<r.course.completion_date)index++;
  add(buckets[index].pair[j],v);add(totals[j],v);
  minimum=Math.min(minimum,v);
 }
 if(!totals.some(t=>t.n))return empty;
 const legend=types.map((name,i)=>'<span style="display:inline-flex;align-items:center;gap:6px">'+dot(i)+name+
   ' <b style="color:'+colors[i]+'">'+mean(totals[i])+'</b> · '+totals[i].n+' 节课</span>').join('');
 const n=buckets.length,lo=minimum<50?0:50,step=lo?10:20;
 const pitch=n>14?17:22;
 const w=Math.max(262,72+pitch*(n-1)),x=i=>n===1?w/2:40+(w-72)*i/(n-1),y=v=>28+150*(100-v)/(100-lo);
 const left=xx=>'left:'+100*xx/w+'%',pos=(xx,yy)=>'position:absolute;'+left(xx)+';top:'+yy+'px;transform:translate(-50%,-50%);white-space:nowrap';
 let grid='',labels='',points='';
 const paths=['',''],connected=[false,false];
 for(let v=100;v>=lo;v-=step){
  grid+='<path d="M27 '+y(v)+' H'+(w-18)+'" stroke="#dfe8ec" stroke-dasharray="4 4"/>';
  labels+='<span aria-hidden="true" style="'+pos(13,y(v))+'">'+v+'</span>';
 }
 const labelWidth=period==='月'?66:49,ticks=Math.max(1,Math.floor((w-72)/labelWidth));
 const show=new Set(Array.from({length:ticks+1},(_,i)=>Math.round(i*(n-1)/ticks)));
 buckets.forEach(({a,z,pair},i)=>{
  const range=a===z?a:a+' 至 '+z;
  if(show.has(i))labels+='<span aria-hidden="true" title="'+a+'" style="'+pos(x(i),205)+'">'+
    (period==='月'?a.slice(0,7):a.slice(5).replace('-','/'))+'</span>';
  const yy=pair.map(t=>t.n?y(t.sum/t.n):null);
  const near=pair.every(t=>t.n)&&Math.abs(yy[0]-yy[1])<24;
  pair.forEach((t,j)=>{
   if(!t.n){connected[j]=false;return}
   // Split close markers horizontally so that equal scores remain independently selectable.
   const xx=x(i)+(near?(j?pitch/4:-pitch/4):0),higher=!pair[1-j].n||yy[j]<yy[1-j]||(!j&&yy[j]===yy[1-j]);
   const info=range+' · '+types[j]+'均分 '+mean(t)+' · '+t.n+' 节课';
   paths[j]+=(connected[j]?'L':'M')+xx+' '+yy[j]+' ';
   connected[j]=true;
   const label=n<=5?'<b style="position:absolute;'+(higher?'bottom':'top')+':18px;font-size:11px;line-height:14px;background:white;color:'+colors[j]+'">'+(t.sum/t.n).toFixed(1)+'</b>':'';
   points+='<button type="button" title="'+info+'" aria-label="'+info+'，查看明细" data-trend-from="'+a+'" data-trend-to="'+z+'" data-trend-type="'+types[j]+
    '" style="'+pos(xx,yy[j])+';width:'+(near?pitch/2:pitch)+'px;height:24px;min-height:0;min-width:0;padding:0;border:none;background:transparent">'+dot(j)+label+'</button>';
  });
 });
 const lines=paths.map((d,j)=>d?'<path d="'+d+'" stroke="'+colors[j]+'" stroke-width="2.25" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>':'').join('');
 const hint=period==='周'?'按自然周汇总，横轴为区间首日':period==='月'?'按自然月汇总':'按完课日汇总';
 return '<div class="row small muted" style="gap:6px 18px;margin-top:9px">'+legend+'</div>'+
  '<div class="scroll ho-plot" role="group" aria-label="各时段常规评分趋势"><div style="position:relative;min-width:'+w+'px;height:221px;color:#556b7e;font-size:11px">'+
  '<svg aria-hidden="true" style="display:block;width:100%;height:221px" viewBox="0 0 '+w+' 221" preserveAspectRatio="none">'+grid+lines+'</svg>'+
  labels+points+'</div></div><p class="small muted">'+hint+'。无样本时断线，点击数据点查看明细。'+(plotStart>start?'图从首个样本月开始。':'')+'</p>';
};
})();
