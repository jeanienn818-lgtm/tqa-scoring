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
function parseRows(rows,members,defaultUser='',date1904=false,poolMode=false){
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
  if(!/^[1-9][0-9]*$/.test(c.class_id))errors.push('Class ID');if(!/^\d+$/.test(c.lesson))errors.push('Lesson ID');if(!rawType)errors.push('type');if(!c.level)errors.push('level');if(!c.completion_date)errors.push('completion_date');if(!done)errors.push('done');if(!c.camera)errors.push('camera');if(!/^https?:\/\/[^\s]+$/i.test(c.url))errors.push('url');
  const uid=r.reviewer?resolveReviewer(r.reviewer,members):resolveReviewer(defaultUser,members);
  out.push({course:c,assigned_to:uid||'',originalReviewer:r.reviewer||'',row:first+j+2,errors,...(poolMode?{sourceDate:r.completion_date}:{})});
 });if(out.length>(poolMode?30000:MAX_ROWS))throw Error(poolMode?'完课池超过 30000 行':'Too many courses / 超过2000节');return out;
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
async function readXlsx(file,poolMode=false){const zip=await unzipSelected(await file.arrayBuffer()),book=xml(await zip.read('xl/workbook.xml')),rels=xml(await zip.read('xl/_rels/workbook.xml.rels'));const targets=new Map(tags(rels,'Relationship').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));const ss=await zip.read('xl/sharedStrings.xml');const shared=ss?tags(xml(ss),'si').map(si=>tags(si,'t').map(x=>x.textContent).join('')):[];const date1904=['1','true'].includes(tags(book,'workbookPr')[0]?.getAttribute('date1904'));const sheets=[];let total=0;
 for(const sh of tags(book,'sheet')){if(['hidden','veryHidden'].includes(sh.getAttribute('state')))continue;const rid=sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sh.getAttribute('r:id');const doc=xml(await zip.read(safePath(targets.get(rid))));const rows=[];for(const rn of tags(doc,'row')){const row=[];for(const c of tags(rn,'c')){const col=cellCol(c.getAttribute('r'));if(col>200)continue;const typ=c.getAttribute('t'),v=tags(c,'v')[0]?.textContent??'';let val=typ==='s'?shared[+v]??'':typ==='inlineStr'?tags(c,'t').map(x=>x.textContent).join(''):typ==='b'?(v==='1'?'true':'false'):v;if(tags(c,'f').length&&val)throw Error('Formula cells unsupported; paste values first / 请先将公式转为数值');row[col]=val;}if(row.some(v=>normalize(v)!=='')){rows.push(row);if(++total>(poolMode?30030:MAX_ROWS+30))throw Error('Too many non-empty rows');}}
  if(rows.length)sheets.push({name:sh.getAttribute('name'),rows,date1904});}
 if(!sheets.length)throw Error('No non-empty worksheet');return sheets;
}
async function readFile(file,poolMode=false){if(/\.csv$/i.test(file.name))return [{name:file.name,rows:parseCSV((await file.text()).replace(/^\uFEFF/,'')),date1904:false}];if(!/\.xlsx$/i.test(file.name))throw Error('Only .xlsx and .csv supported');return readXlsx(file,poolMode);}

root.TQA_TASK_UPGRADE={parseRows,parseCSV,dateOnly,resolveReviewer,parseDeadline,beijingInput,csvCell,validateDraft,cleanHighlights,readFile,readXlsx};})(globalThis);
;
/* TQA planning. Restricted planning metadata stays out of scorer-facing task JSON. */
(function(root){
'use strict';
const tr=root.TQA_TASK_UPGRADE;
const clean=x=>String(x??'').trim();
function day(iso){
 if(!iso)return '';
 if(/^\d{4}-\d\d-\d\d$/.test(iso))return iso;
 const d=new Date(iso);return Number.isFinite(+d)?new Date(+d+28800000).toISOString().slice(0,10):'';
}
function monthShift(m,shift=-1){const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+shift);return d.toISOString().slice(0,7)}
function fridays(m){
 const d=new Date(m+'-01T00:00:00Z'),a=[];
 while(d.toISOString().startsWith(m)){if(d.getUTCDay()===5)a.push(d.toISOString().slice(0,10)); d.setUTCDate(d.getUTCDate()+1)}
 return a;
}
function stamp(s,date){
 let hms=String(s||'').match(/[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/);
 if(hms){if(+hms[1]>23||+hms[2]>59||+(hms[3]||0)>59)return '';return date+' '+hms[1].padStart(2,'0')+':'+hms[2]+':'+(hms[3]||'00')}
 if(/^\d+\.\d+$/.test(s)&&+s%1)return date+' '+new Date(Math.round((+s%1)*86400000)).toISOString().slice(11,19);
 return date;
}
const omit=t=>['topic','onboarding'].includes(clean(t).toLowerCase());
function valid(c){
 try{
  const url=new URL(c.url);
  if(!url.hostname||url.username||url.password||/(?:^|\.)invalid\.?$/i.test(url.hostname))return false;
 }catch{return false}
 return c && /^[1-9]\d*$/.test(c.class_id)&&/^\d+$/.test(c.lesson)&&/^Lv[1-6]$/.test(c.level)
 && c.completion_date && tr.dateOnly(c.completion_date)===c.completion_date&&c.done==='完课'&&['开','未开'].includes(c.camera)
 && /^https?:\/\/[^\s]+$/i.test(c.url)&&c.lesson_type&&!omit(c.lesson_type)
 && (c.lesson_type==='TRIAL'?c.type==='体验课':c.type==='正式课');
}
function ingest(existing,sheets,asOf){
 const index=new Map(existing.map(c=>[c.class_id,c])), rows=[], report={raw:0,excluded:0,invalid:0,duplicates:0,conflicts:0,added:0,errors:[]};
 const message=(s,r,msg)=>{if(report.errors.length<20)report.errors.push(s.name+' · 第 '+r.row+' 行 · '+msg)};
 for(const s of sheets){
  const parsed=tr.parseRows(s.rows,[],'',s.date1904,true);
  for(const r of parsed){
   const c=r.course;report.raw++;
   if(omit(c.lesson_type)){report.excluded++;continue}
   c.lesson_type=c.type==='体验课'?'TRIAL':clean(c.lesson_type).toLowerCase();
   c.completed_at=stamp(r.sourceDate,c.completion_date);c.country=c.country.toUpperCase();
   if(r.errors.length||!valid(c)||!c.completed_at||c.completion_date>asOf){
    report.invalid++;message(s,r,r.errors.join('、')||'请核对日期、级别或具体课型');continue;
   }
   const prior=index.get(c.class_id);
   if(prior){
    const mismatch=['lesson','lesson_type','completion_date','level','course_version','country','teacher','camera','url'].some(k=>prior[k]!==c[k]);
    if(mismatch){report.conflicts++;message(s,r,'同一个 Class ID 内容不同，保留原记录 '+c.class_id)}
    else report.duplicates++;
    continue;
   }
   rows.push(c);index.set(c.class_id,c);
  }
 }
 report.added=rows.length;return {rows,report};
}
function empty(){return {pool:[],imports:[],plans:[],fixes:[],calendars:{},weekly:{},defaults:{},target:3,basket:[]}}
function pack(c){return Object.fromEntries(Object.keys(empty()).map(k=>[k,c[k]]))}
root.TQAPlanData={day,stamp,monthShift,fridays,ingest,empty,valid,pack};})(globalThis);
;
/* Read-only planning engine. Inputs are snapshots. No platform writes. */
(function(root){
'use strict';
const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
const s=x=>String(x??'').trim(), lo=x=>s(x).toLowerCase(), up=x=>s(x).toUpperCase();
const groupKey=x=>x.level+'|'+lo(x.lesson_type||x.lessonType);
const courseKey=x=>x.level+'|'+x.lesson;
const arr=x=>Array.isArray(x)?x:[];
const sum=x=>x.reduce((a,b)=>a+b,0);
const inc=(m,k,n=1)=>m.set(k,(m.get(k)||0)+n);
const dayOK=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dateTime=t=>s(t).replace('T',' ');
const activeFix=f=>!['已解决','暂停'].includes(f.status);
const live=t=>['pending','started'].includes(t.status);
const isTrial=c=>lo(c.lesson_type)==='trial';
const types=['正式课','体验课'];
function schedule(ctx,day){
 const m=day.slice(0,7), dates0=ctx.calendars?.[m];
 let dates=[];
 if(Array.isArray(dates0))dates=Array.from(new Set(dates0.filter(d=>dayOK(d)&&d.slice(0,7)===m))).sort();
 else for(let i=1;i<=31;i++){
  const d=m+'-'+String(i).padStart(2,'0');
  if(dayOK(d)&&new Date(d).getUTCDay()===5)dates.push(d);
 }
 const issued=arr(ctx.tasks).filter(t=>t.kind==='weekly').map(t=>{
  const iso=s(t.published_at||t.assigned_at);
  return ctx.day&&iso.length>10?ctx.day(iso):iso.slice(0,10);
 }).filter(d=>d&&d.slice(0,7)===m);
 const active=[...new Set([...issued,...dates.filter(d=>!ctx.today||d>=ctx.today),day])].sort();
 const past=active.indexOf(day);
 return {dates,active,remaining:Math.max(0,Math.min(4,active.length)-past),buffer:past>=4};
}
function fixEligible(c,f){
 if(!activeFix(f)||courseKey(c)!==courseKey(f)||(f.sourceClassId&&s(c.class_id)===s(f.sourceClassId))||arr(f.history).some(h=>s(h.classId)===s(c.class_id)))return false;
 if(f.lesson_type&&lo(f.lesson_type)!==lo(c.lesson_type))return false;
 if(f.version&&s(f.version)!==s(c.course_version))return false;
 if(f.fixedDate&&(!dayOK(f.fixedDate)||!dayOK(c.completion_date)||c.completion_date<f.fixedDate||(!f.version&&c.completion_date===f.fixedDate)))return false;
 return !(f.status==='已优化，等待复测'&&!f.fixedDate&&!f.version);
}
function inspectPool(ctx,o={}){
 const trial=[],formal=[], seen=new Set(),blocked=new Set(ctx.reservedClassIds||[]), fixes=new Map();
 const from=dateTime(o.from),to=dateTime(o.to),latest=[o.day,ctx.today].filter(Boolean).sort()[0];
 for(const t of ctx.tasks||[])blocked.add(s(t.class_id));
 for(const r of ctx.scores||[])blocked.add(s(r.classId));
 for(const f of ctx.fixes||[])if(activeFix(f)) {
  const key=courseKey(f);
  if(!fixes.has(key))fixes.set(key,[]);
  fixes.get(key).push(f);
 }
 const allow=new Set(arr(o.regularTypes).map(lo)),notIDs=new Set(arr(o.excludeLessons).map(s));
 const countries=arr(o.countries).map(up),no=arr(o.excludeCountries).map(up);
 const vers=arr(o.versions).map(s), teachers=arr(o.teachers).map(lo);
 let prior=0,beforeFix=0;
 for(const c of ctx.pool||[]){
  const id=s(c.class_id),tp=lo(c.lesson_type),trialType=isTrial(c);
  if(!tp||['topic','onboarding','课型待确认'].includes(tp)||!levels.includes(c.level)||!dayOK(c.completion_date)||c.completion_date>latest||
    !/^[1-9]\d*$/.test(id)||!/^\d+$/.test(s(c.lesson))||!/^https?:\/\/[^\s]+$/i.test(s(c.url))||
    c.type!==types[+trialType]||c.done!=='完课'||!['开','未开'].includes(c.camera))continue;
  if(blocked.has(id)){prior++;continue}
  const dt=dateTime(c.completed_at||c.completion_date);
  if((from&&dt.slice(0,from.length)<from)||(to&&dt.slice(0,to.length)>to)||
    (dt.length===10&&(from.length>10&&from.startsWith(dt)||to.length>10&&to.startsWith(dt)))||
    (!trialType&&allow.size&&!allow.has(tp)&&!allow.has(lo(groupKey(c))))||
    (countries.length&&!countries.includes(up(c.country)))||no.includes(up(c.country))||
    (vers.length&&!vers.includes(s(c.course_version)))||(teachers.length&&!teachers.includes(lo(c.teacher)))||
    (['开','未开'].includes(o.camera)&&c.camera!==o.camera)||notIDs.has(s(c.lesson)))continue;
  const related=fixes.get(courseKey(c));
  if(related?.some(f=>f.fixedDate||f.version||f.status==='已优化，等待复测')&&
    !related.some(f=>(f.fixedDate||f.version)&&fixEligible(c,f))){beforeFix++;continue}
  if(seen.has(id))continue;
  seen.add(id);(trialType?trial:formal).push(c);
 }
 return {trial,formal,excluded:(ctx.pool||[]).length-seen.size,beforeFix,prior};
}
// Feasible circulation with lower bounds. Reserve mandatory IDs and countries together
// so a course satisfying two constraints only costs one slot.
function reserve(groups,targets,levelsCount,countryMin,ids,fix){
 const S=0,T=1,A=2,B=3,adj=[[],[],[],[]],bal=[0,0,0,0];
 function node(){adj.push([]);bal.push(0);return adj.length-1}
 function edge(a,b,max,min=0){
  if(max<min)throw Error('各级、课型与指定课件的配额有冲突，请检查上限。');
  const x={to:b,n:max-min},r={to:a,n:0};x.rev=r;r.rev=x;
  adj[a].push(x);adj[b].push(r);bal[a]-=min;bal[b]+=min;return x;
 }
 const kind=targets.map(n=>{const i=node();edge(S,i,n);return i});
 const lv=kind.map((u,k)=>levels.map((l,j)=>{const i=node();edge(u,i,levelsCount[k]?.[j]??targets[k]);return i}));
 const geo=new Map(),idSets=new Map(),paths=[];
 for(const g of groups)for(const c of g.rows){
  if(!geo.has(up(c.country)))geo.set(up(c.country),node());
  if(ids.has(s(c.lesson))){
   const ok=!fix||s(fix.lesson)!==s(c.lesson)||fixEligible(c,fix);
   if(ok){const key=s(c.lesson);if(!idSets.has(key))idSets.set(key,new Set());idSets.get(key).add(g)}
  }
 }
 for(const id of ids){
  const gs=[...(idSets.get(id)||[])].filter(g=>targets[g.k]&&(levelsCount[g.k]?.[g.j]??1)>0);
  if(!gs.length)throw Error('指定 Lesson ID '+id+' 无符合日期、版本、历史去重及级别条件的课堂。');
  if(gs.length>1)throw Error('指定 Lesson ID '+id+' 对应多个级别或课型，请限定课型或级别。');
  gs[0].mandatory.add(id);
 }
 for(const g of groups){
  const u=node();edge(lv[g.k][g.j],u,g.rows.length,g.min);
  const segments=new Map();
  for(const c of g.rows){
   const id=s(c.lesson),key=g.mandatory.has(id)&&(!fix||s(fix.lesson)!==id||fixEligible(c,fix))?id:'';
   if(!segments.has(key))segments.set(key,new Map());
   const seg=segments.get(key),country=up(c.country);
   if(!seg.has(country))seg.set(country,[]);
   seg.get(country).push(c);
  }
  for(const [id,seg]of segments){
   const v=node();edge(u,v,g.rows.length,id?1:0);
   for(const [country,rows]of seg)paths.push({id,country,rows,e:edge(v,geo.get(country),rows.length)});
  }
 }
 const n=sum(targets);
 for(const [country,v]of geo)edge(v,T,n,countryMin.get(country)||0);
 edge(T,S,n);
 let need=0;
 for(let i=0;i<bal.length;i++){
  const d=bal[i];if(d>0){edge(A,i,d);need+=d}else if(d<0)edge(i,B,-d);
 }
 while(need>0){
  const parents=[],q=[A];parents[A]={};
  for(let j=0;j<q.length&&!parents[B];j++)for(const e of adj[q[j]])if(e.n>0&&!parents[e.to]){parents[e.to]=e;q.push(e.to)}
  if(!parents[B])throw Error('国家、级别、课型与指定 Lesson ID 的配额无法同时满足。请调整其中一项。');
  let amount=need;
  for(let i=B;i!==A;i=parents[i].rev.to)amount=Math.min(amount,parents[i].n);
  for(let i=B;i!==A;i=parents[i].rev.to){const e=parents[i];e.n-=amount;e.rev.n+=amount}
  need-=amount;
 }
 return paths.filter(p=>p.e.rev.n>0);
}
function split(reviewers,trialCount,total,chosen){
 const people=reviewers.filter(x=>x.count>0).map(r=>({...r,ideal:r.count*trialCount/total,usage:new Map()}));
 for(const p of people)p.trials=Math.floor(p.ideal);
 const extra=trialCount-sum(people.map(p=>p.trials));
 [...people].sort((x,y)=>(y.ideal-y.trials)-(x.ideal-x.trials)).slice(0,extra).forEach(p=>p.trials++);
 const sizes=new Map();
 for(const a of chosen)inc(sizes,a.course.level);
 chosen.sort((a,b)=>sizes.get(a.course.level)-sizes.get(b.course.level)||a.course.type.localeCompare(b.course.type)||groupKey(a.course).localeCompare(groupKey(b.course)));
 for(const p of people)p.left=[p.count-p.trials,p.trials];
 for(const a of chosen){
  const c=a.course,k=+isTrial(c);
  const keys=[c.level,c.level+c.type,groupKey(c),'id'+c.lesson,'ct'+c.country,'t'+c.teacher,...(a.fixIds.length?['fix']:[])];
  const loss=p=>keys.reduce((v,key,i)=>v+([10,6,3,2,1,1,3][i])*(p.usage.get(key)||0)/p.count,0)-0.01*p.left[k]/p.count;
  const best=people.filter(p=>p.left[k]>0).sort((x,y)=>loss(x)-loss(y))[0];
  a.assigned_to=best.user_id;best.left[k]--;keys.forEach(key=>inc(best.usage,key));
 }
 // Each exchange is within one course category, preserving both reviewer quotas.
 // Prefer all-level coverage when supply permits, then reduce exposure imbalance.
 const counts=new Map(people.map(p=>[p.user_id,p]));
 const unit=(p,l,n)=>Math.pow(n-p.count*(sizes.get(l)||0)/total,2)/p.count+(n||p.count<6?0:3);
 const delta=(p,l,by)=>{const n=p.usage.get(l)||0;return unit(p,l,n+by)-unit(p,l,n)};
 for(let i=0;i<Math.min(30,chosen.length);i++){
  const samples=Array.from(new Map(chosen.map(a=>[[a.assigned_to,a.course.type,a.course.level].join('|'),a])).values());
  if(samples.length>350)break;
  let best=-1e-7,pair;
  for(let a=0;a<samples.length;a++)for(let b=a+1;b<samples.length;b++){
   const x=samples[a],y=samples[b],l=x.course.level,m=y.course.level;
   if(x.assigned_to===y.assigned_to||x.course.type!==y.course.type||l===m)continue;
   const p=counts.get(x.assigned_to),q=counts.get(y.assigned_to);
   const change=delta(p,l,-1)+delta(p,m,1)+delta(q,l,1)+delta(q,m,-1);
   if(change<best){best=change;pair={x,y,l,m,p,q}}
  }
  if(!pair)break;
  const {x,y,l,m,p,q}=pair;
  inc(p.usage,l,-1);inc(p.usage,m);inc(q.usage,l);inc(q.usage,m,-1);
  x.assigned_to=q.user_id;y.assigned_to=p.user_id;
 }
 return chosen.sort((a,b)=>a.assigned_to.localeCompare(b.assigned_to)||a.course.level.localeCompare(b.course.level)||+isTrial(b.course)-+isTrial(a.course));
}

function generate(ctx,options={}){
 const o={day:ctx.today,kind:'weekly',target:3,...options},warnings=[],errors=[];
 try{
  const {day,total,trialCount}=o,targets=[total-trialCount,trialCount],reviewers=o.reviewers||[];
  const quotas=[o.formalLevels,o.trialLevels],retestCount=o.retestCount??Math.round(targets[0]*.2);
  const ok=n=>Number.isInteger(n)&&n>=0&&n<=2000;
  if(!dayOK(day))errors.push('请指定有效的批次日期。');
  if(!ok(total)||!total||!ok(trialCount)||trialCount>total)errors.push('每批 1–2000 节，体验课数不得超过总量。');
  if(!['weekly','extra'].includes(o.kind))errors.push('请指定固定或追加批次。');
  if(!ok(o.target)||!o.target||!ok(retestCount))errors.push('月目标需为正整数，复测数需为非负整数。');
  for(const date of [o.from,o.to].filter(Boolean)){
   if(!/^\d{4}-\d{2}-\d{2}(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(date)||!dayOK(date.slice(0,10)))errors.push('完课起止时间格式不正确。');
  }
  if(o.from&&o.to&&dateTime(o.from)>dateTime(o.to)+(o.to.length===10?' 23:59:59':''))errors.push('完课起始时间晚于结束时间。');
  if(reviewers.some(r=>!r.user_id||!ok(r.count)||ctx.members&&!ctx.members.some(m=>m.user_id===r.user_id&&m.active!==false&&(!m.compare_role||m.compare_role==='regular'||(m.role==='admin'&&!m.deleted&&!m.practice&&m.user_id===ctx.selfReviewId))))||new Set(reviewers.map(r=>r.user_id)).size!==reviewers.length)errors.push('打分者不可重复，须为有效常规打分者或管理员本人，课量须为非负整数。');
  if(sum(reviewers.map(r=>r.count))!==total)errors.push('个人配额合计必须等于总课量。');
  quotas.forEach((q,k)=>{if(q&&(q.length!==6||!q.every(ok)||sum(q)!==targets[k]))errors.push(types[k]+'六级课量合计应为 '+targets[k]+'。')});
  if(errors.length)return {errors,warnings,assignments:[]};
  const month=day.slice(0,7), prev=new Date(Date.UTC(+month.slice(0,4),+month.slice(5)-2,1)).toISOString().slice(0,7);
  const sched=schedule(ctx,day);
  if(o.kind==='weekly'&&!sched.dates.includes(day))warnings.push('本次日期不在月度日历中，已按临时发布机会重新计算剩余安排。');
  if(sched.buffer)warnings.push('本次为机动批次，先补遗漏、复测和专项。');
  const pool=inspectPool(ctx,o);
  if(pool.beforeFix)warnings.push('已排除 '+pool.beforeFix+' 节不符合复测日期或版本的课堂。');
  const candidates=[pool.formal,pool.trial];
  candidates.forEach((list,k)=>{
   if(list.length<targets[k])errors.push(types[k]+'可选 '+list.length+' 节，需要 '+targets[k]+' 节，缺 '+(targets[k]-list.length)+' 节。');
   quotas[k]?.forEach((q,j)=>{
    const n=list.filter(c=>c.level===levels[j]).length;
    if(n<q)errors.push(levels[j]+' '+types[k]+'可选 '+n+' 节，需要 '+q+' 节。');
   });
  });
  const all=candidates.flat(),byClass=new Map(ctx.pool.map(c=>[c.class_id,c]));
  const scoreById=new Map(),known=new Map(),recent=new Map(),knownVer=new Set(),old=new Set(),maxVer=new Map();
  const evidence=new Map(),supply=new Map(),keys=new Map(),items=[],idx=new Map();
  for(const c of byClass.values()){
   if(!isTrial(c)&&c.completion_date?.slice(0,7)===month&&c.completion_date<=day)inc(supply,groupKey(c));
   if(/^\d+$/.test(c.course_version))maxVer.set(courseKey(c),Math.max(+c.course_version,maxVer.get(courseKey(c))||0));
  }
  for(const r of ctx.scores||[]){
   const id=courseKey(r),d=r.scoreDay||'';
   scoreById.set(r.id,r);inc(known,id);
   if(d.slice(0,7)>=prev&&d<=day)inc(recent,id);
   if(r.courseVersion)knownVer.add(id+'|'+r.courseVersion);
  }
  const projected=new Set();
  let expiring=0;
  for(const t of ctx.tasks||[]){
   const c=t.course||byClass.get(t.class_id);if(!c)continue;
   const closes=o.kind==='weekly'&&t.kind==='weekly'&&live(t);
   if(closes)expiring++;
   if(['expired','cancelled'].includes(t.status))old.add(t.class_id);
   const dt=t.published_at||t.assigned_at||'';
   const pub=(ctx.day&&dt.length>10?ctx.day(dt):s(dt)).slice(0,7);
   if((pub!==month&&!closes)||t.status==='cancelled')continue;
   const score=t.score_id&&scoreById.get(t.score_id);
   const linked=score&&Number.isFinite(score.total)&&s(score.classId)===s(t.class_id);
   const source=byClass.get(t.class_id);
   const same=source&&s(source.lesson)===s(c.lesson)&&source.level===c.level;
   const gk=groupKey({level:c.level,lesson_type:c.lesson_type||(linked&&score.lessonType)||(same&&source.lesson_type)||''});
   if(!evidence.has(gk))evidence.set(gk,{done:new Set(),pending:new Set(),lost:new Set()});
   const ev=evidence.get(gk);
   if(t.status==='done'&&linked&&score.scoreDay.slice(0,7)===month)ev.done.add(t.class_id);
   else if(closes||t.status==='expired')ev.lost.add(t.class_id);
   else if(live(t)){ev.pending.add(t.class_id);projected.add(courseKey(c))}
  }
  for(const sc of ctx.scores||[]){
   if(sc.type!=='正式课'||!sc.lessonType||sc.scoreDay.slice(0,7)!==month||sc.scoreDay>day)continue;
   const gk=groupKey(sc);if(!evidence.has(gk))evidence.set(gk,{done:new Set(),pending:new Set(),lost:new Set()});
   evidence.get(gk).done.add(sc.classId);
  }
  if(expiring)warnings.push('预计 '+expiring+' 节未完成固定任务将在发布时失效，未计作已覆盖。');
  const fixes=arr(ctx.fixes).filter(activeFix), specific=o.fixId?fixes.find(f=>f.id===o.fixId):null;
  if(o.fixId&&!specific)errors.push('指定的复测问题已解决、暂停或不存在。');
  const eligible=new Map(), fixCandidates=new Map();
  for(const c of all){
   const gk=groupKey(c),k=+isTrial(c),j=levels.indexOf(c.level);
   if(!keys.has(gk)){
    const ev=evidence.get(gk),covered=(ev?.done.size||0)+(ev?.pending.size||0);
    const goal=supply.has(gk)?Math.min(o.target,supply.get(gk)):(ev?.lost.size?o.target:0),lack=Math.max(0,goal-covered);
    const g={gk,k,j,rows:[],covered,goal,lack,miss:Math.min(ev?.lost.size||0,lack),min:0,mandatory:new Set(),n:0};
    items.push(g);keys.set(gk,g);
   }
   const g=keys.get(gk);g.rows.push(c);idx.set(c,g);
   const fs=fixes.filter(f=>fixEligible(c,f));eligible.set(c,fs);
   for(const f of fs){if(!fixCandidates.has(f.id))fixCandidates.set(f.id,[]);fixCandidates.get(f.id).push(c)}
  }
  const geo=new Map();
  for(const [country,n]of Object.entries(o.countryMin||{})){
   if(!ok(n)){errors.push('国家配额须为非负整数。');continue}
   if(n)inc(geo,up(country),n);
  }
  for(const [country,n]of geo){
   const can=all.filter(c=>up(c.country)===country).length;
   if(n>can)errors.push(country+' 可选 '+can+' 节，最低要求 '+n+' 节。');
  }
  if(sum([...geo.values()])>total)errors.push('各国家最低配额合计超过任务总量。');
  for(const r of arr(o.requirements)){
   if(!ok(r.count)){errors.push('课型最低配额须为非负整数。');continue}
   if(!r.count)continue;
   const g=keys.get(groupKey(r));
   if(!g||g.k||g.rows.length<r.count){errors.push(r.level+' '+r.lesson_type+' 可选 '+(g?.rows.length||0)+' 节，最低要求 '+r.count+' 节。');continue}
   g.min=Math.max(g.min,r.count);
  }
  for(const g of items)g.rare=!g.k&&g.rows.length<=o.target&&g.lack>0;
  const required=new Set(arr(o.requiredLessons).map(s));
  if(specific)required.add(s(specific.lesson));
  if(errors.length)return {errors,warnings,assignments:[]};
  const paths=reserve(items,targets,quotas,geo,required,specific);
  const left=targets.slice(),byLv=targets.map(()=>levels.map(()=>0));
  const chosen=[],used=new Set(),ids=new Map(),doneFix=new Set(),countries=new Map(),teachers=new Map(),versions=new Map();
  let rechecks=0;
  const canPick=c=>{
   const g=idx.get(c);
   return !used.has(c)&&left[g.k]>0&&(quotas[g.k]?.[g.j]??Infinity)>byLv[g.k][g.j];
  };
  function pick(c,manual=false){
   if(!c||!canPick(c))throw Error('所选条件无法同时满足，请检查各级课量和必选项。');
   const g=idx.get(c),id=courseKey(c),ver=id+'|'+c.course_version,fs=eligible.get(c),tags=[];
   const fresh=known.has(id)&&!!c.course_version&&!knownVer.has(ver);
   if(manual||o.kind==='extra'||g.n<g.min)tags.push('专项');
   if(g.n<g.miss)tags.push('补看');
   if(g.rare)tags.push('稀缺');
   if(fs.length){
    tags.push('问题复测');if(!g.k)rechecks++;
    fs.forEach(f=>doneFix.add(f.id));
   }
   if(!tags.includes('补看')&&!tags.includes('专项')&&!fs.length)tags.push('常规覆盖');
   if(fresh)tags.push('新版本');
   if(!known.has(id)&&!ids.has(id))tags.push('首次观察');
   else if(!recent.has(id)&&!ids.has(id))tags.push('近两月未看');
   if(old.has(c.class_id))tags.push('旧任务重选');
   chosen.push({course:c,tags,fixIds:fs.map(f=>f.id)});
   inc(ids,id);inc(countries,up(c.country));inc(teachers,c.teacher);inc(versions,ver);
   used.add(c);left[g.k]--;byLv[g.k][g.j]++;g.n++;
  }
  function rank(c){
   const id=courseKey(c),v=id+'|'+c.course_version,fs=eligible.get(c);
   return -(ids.get(id)||0)*5000-(old.has(c.class_id)?4500:0)-(projected.has(id)?1500:0)
    +(fs.length?(fs.some(f=>!doneFix.has(f.id))&&rechecks<retestCount?2000:-3400):0)
    +(!known.has(id)?1000:!recent.has(id)?700:0)
    +(c.course_version&&!knownVer.has(v)&&!versions.has(v)?160:0)
    +(o.newVersion&&+c.course_version===maxVer.get(id)?1200:0)
    +(o.camera==='prefer'&&c.camera==='开'?260:0)
    -Math.min(75,(recent.get(id)||0)*10)-(countries.get(up(c.country))||0)*.5-(teachers.get(c.teacher)||0)*.3;
  }
  function best(rows){
   let win,score=-Infinity;
   for(const c of rows)if(canPick(c)){
    const r=rank(c)+Math.max(-180, (Date.parse(c.completion_date)-Date.parse(day))/86400000)*16;
    if(r>score||r===score&&s(c.completed_at)>s(win?.completed_at)){score=r;win=c}
   }
   return win;
  }
  for(const p of paths.filter(p=>p.id)){
   pick(best(p.rows),true);p.e.rev.n--;
  }
  for(const [k,n]of geo)while((countries.get(k)||0)<n){
   const choices=paths.filter(p=>p.country===k&&p.e.rev.n);
   const c=best(choices.flatMap(p=>p.rows));pick(c,true);
   choices.find(p=>p.rows.includes(c)).e.rev.n--;
  }
  for(const g of items)while(g.n<g.min)pick(best(g.rows),true);

  // Cover every available trial level, then approximate the actual completion mix.
  const trials=items.filter(g=>g.k),formal=items.filter(g=>!g.k);
  const byGrade=trials.slice().sort((a,b)=>a.j-b.j);
  while(left[1]>0){
   const possible=byGrade.filter(g=>g.rows.length>g.n&&(!quotas[1]||byLv[1][g.j]<quotas[1][g.j]));
   if(!possible.length)throw Error('体验课缺少可选课堂。');
   const strict=targets[1]>=sum(byGrade.map((_,i)=>byGrade.length-i));
   const prior=possible.filter(g=>{
    if(quotas[1])return true;
    const before=byGrade[byGrade.indexOf(g)-1];
    return !before||before.n>g.n+(strict?1:0)||before.n===before.rows.length;
   });
   const slots=prior.length?prior:possible;
   const need=g=>quotas[1]?quotas[1][g.j]:strict?byGrade.length-byGrade.indexOf(g):1;
   slots.sort((a,b)=>{
    if(a.n<need(a)&&b.n<need(b))return a.n-b.n||a.j-b.j;
    return Number(b.n<need(b))-Number(a.n<need(a))||b.rows.length/(b.n+.5)-a.rows.length/(a.n+.5);
   });
   pick(best(slots[0].rows));
  }
  if(!quotas[1]&&byLv[1].some((x,i,a)=>i&&x>a[i-1]))warnings.push('受可选课量、必选项或国家配额限制，体验课未能逐级递减。');
  const urgency=f=>(f.priority==='P0'?1000:f.priority==='高'?100:0)+(f.status==='已优化，等待复测'?80:0)+(f.due&&f.due<=day?200:0);
  const ordered=fixes.filter(f=>fixCandidates.has(f.id)).sort((a,b)=>urgency(b)-urgency(a)||s(a.due||a.created).localeCompare(s(b.due||b.created)));
  const overdue=fixes.filter(f=>f.due&&f.due<=day&&!fixCandidates.has(f.id));
  if(overdue.length)warnings.push(overdue.length+' 项到期问题在当前条件下无可用样本。');
  function checkFixes(urgentOnly){
   for(const f of ordered){
    if(rechecks>=retestCount||!left[0])return;
    if(doneFix.has(f.id)||(urgentOnly&&urgency(f)<80))continue;
    const c=best(fixCandidates.get(f.id));
    if(c)pick(c);
   }
  }
  checkFixes(true);
  const available=g=>g.rows.length>g.n&&(!quotas[0]||byLv[0][g.j]<quotas[0][g.j]);
  const deficit=g=>Math.max(0,g.lack-g.n);
  const slots=Math.max(1,sched.remaining);
  const agenda=new Set(o.scheduledKeys||[]);
  const weight=g=>(agenda.has(g.gk)?55:0)+g.miss*60+(g.rare?180:0)+(g.covered===0?30:0)+deficit(g)*4+Math.log(1+g.rows.length);
  const remaining=formal.filter(g=>g.lack>0);
  const focus=new Set(formal.filter(g=>g.n>0));
  const planned=levels.map((_,j)=>remaining.filter(g=>g.j===j).sort((a,b)=>weight(b)-weight(a)));
  const focusCount=j=>[...focus].filter(g=>g.j===j).length;
  for(const g of remaining)if(g.rare||g.miss||agenda.has(g.gk))focus.add(g);
  for(const [j,groups]of planned.entries()){
   const need=Math.max(1,groups.length-2*(slots-1));
   for(const g of groups)if(focusCount(j)<need)focus.add(g);
  }
  const thisWeek=Math.ceil(remaining.length/slots);
  while([...focus].filter(g=>g.lack).length<thisWeek){
   const extra=remaining.filter(g=>!focus.has(g));
   if(!extra.length)break;
   const v=g=>planned[g.j].length/(1+focusCount(g.j))*400+weight(g);
   focus.add(extra.sort((a,b)=>v(b)-v(a))[0]);
  }
  const priority=[...focus].sort((a,b)=>weight(b)-weight(a));
  for(const g of priority)if(left[0]&&available(g)&&!g.n)pick(best(g.rows));
  checkFixes(false);
  // A minimum of one class in each scheduled combination before filling the target.
  const autoWeights=[10,9,8,6,4,3];
  while(left[0]){
   const possible=formal.filter(available);
   if(!possible.length)throw Error('正式课缺少可选课堂。');
   const rankGroup=g=>{
    const fresh=g.rows.some(c=>!used.has(c)&&!ids.has(courseKey(c)));
    const proportion=(quotas[0]||autoWeights)[g.j]/(byLv[0][g.j]+1);
    const pref=focus.has(g)?1:0;
    if(deficit(g)&&pref)return 3000+deficit(g)*100+weight(g)+proportion+(fresh?1000:0);
    return (fresh?200:0)+pref*250+proportion*30+(deficit(g)?40:0)-g.n*2;
   };
   let g=possible[0],v=-Infinity;
   for(const option of possible){const value=rankGroup(option);if(value>v){g=option;v=value}}
   const c=best(g.rows);pick(c);
   if(!focus.has(g)){chosen.at(-1).tags.push('计划外补充');focus.add(g)}
  }
  if(rechecks<retestCount)warnings.push('正式课复测参考 '+retestCount+' 节，实际匹配 '+rechecks+' 节。其余名额用于其他符合条件的课堂。');
  if(rechecks>retestCount)warnings.push('指定条件及覆盖需要使正式课复测达到 '+rechecks+' 节，高于参考量。');
  const leftOut=remaining.filter(g=>deficit(g)>0),short=sum(leftOut.map(deficit));
  if(targets[0]&&leftOut.length&&(slots===1||short>targets[0]*(slots-1)))warnings.push('按当前可选课型，本批完成后仍有 '+leftOut.length+' 个组合缺 '+short+' 节，剩余计划容量可能不足。');
  const noSupply=[...supply].filter(([k,n])=>!keys.has(k)&&(evidence.get(k)?.done.size||0)+(evidence.get(k)?.pending.size||0)<Math.min(o.target,n));
  if(targets[0]&&noSupply.length)warnings.push('当月另有 '+noSupply.length+' 个未达目标组合在当前范围无可选课，详见覆盖看板。');
  const oldCount=chosen.filter(x=>old.has(x.course.class_id)).length;
  if(oldCount)warnings.push('包含 '+oldCount+' 节曾失效或撤销且未完成评分的课堂，已在预览中标注。');
  if(levels.some((l,j)=>formal.filter(g=>g.j===j&&g.n).length>2))warnings.push('受补看、指定课型或月内剩余机会影响，部分级别本次超过两种课型。');
  if(specific&&!doneFix.has(specific.id))throw Error('未能纳入指定的复测课程。');
  if(chosen.length!==total||new Set(chosen.map(a=>a.course.class_id)).size!==total||items.some(g=>g.n<g.min)||[...geo].some(([k,n])=>(countries.get(k)||0)<n))throw Error('数量、课型或国家配额校验失败，请调整条件重试。');
  const assignments=split(reviewers,trialCount,total,chosen);
  return {assignments,warnings,errors,schedule:sched,formalLevels:byLv[0],trialLevels:byLv[1],rechecks,remainingDeficit:short};
 }catch(err){return {assignments:[],warnings,errors:[...errors,err.message||String(err)]}}
}
const api={generate,inspectPool,fixEligible,schedule};
root.TQAEngine=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);


;
/* TQA planner | offline, static OOXML exports. No macros, formulas, remote assets or third-party scripts. */
(function (root) {
  'use strict';
  const head = ['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接','打分者邮箱'];
  const levels = ['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
  const trial = c => c.type === '体验课';
  const subtype = c => trial(c) ? 'TRIAL' : String(c.lesson_type || '').trim();
  const combo = c => c.level + '|' + subtype(c);
  const clean = value => String(value ?? '').trim();
  const isDay = day => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10) === day;
  const unique = items => [...new Set(items)];
  const tags = row => row.tags || [];
  const retest = row => (row.fixIds || []).length > 0 || tags(row).some(t => t.includes('复测'));
  const person = (ctx,id) => {
    const m = ctx.members.find(m => m.user_id === id);
    return m?.name || m?.email || ctx.who?.(id) || '未匹配';
  };
  const group = (data, key) => {
    const map = new Map();
    for (const row of data) {
      const k = key(row);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(row);
    }
    return map;
  };

  function importRows(ctx, plan) {
    if (!plan.assignments?.length || plan.assignments.length > 2000) throw Error('单批需分配 1 至 2000 节课');
    if (plan.errors?.length) throw Error('请先处理分配错误，再下载导入表');
    const byId = new Map(ctx.members.map(m => [m.user_id, m]));
    const seen = new Set();
    const result = [head.slice()];
    for (const {course:c, assigned_to:id} of plan.assignments) {
      const cid = clean(c.class_id);
      const fail = message => { throw Error('第 ' + (result.length + 1) + ' 行 ' + message); };
      if (!/^[1-9]\d*$/.test(cid) || seen.has(cid)) fail('Class ID 无效或重复');
      seen.add(cid);
      if (!/^\d+$/.test(clean(c.lesson)) || !levels.includes(c.level)) fail('Lesson ID 或级别无效');
      if (!isDay(c.completion_date)) fail('完课日期需为 YYYY-MM-DD');
      if (!['未开','开'].includes(c.camera) || !['已完课','完课'].includes(c.done)) fail('摄像头或完课状态无效');
      if (!subtype(c) || /^(topic|onboarding)$/i.test(clean(c.lesson_type)) ||
          (!trial(c) && (c.type !== '正式课' || /^(trial|正式课|regular|formal|non[-_ ]?trial)$/i.test(subtype(c))))) fail('需使用有效的课程细类');
      if(!root.TQAPlanData.valid(c)) fail('请检查课堂信息和回放链接');
      const reviewer = byId.get(id);
      const email = clean(reviewer?.email);
      if (!/^[^\s@]+@[^\s@]+$/.test(email) || reviewer.active === false ||
          (reviewer.compare_role && reviewer.compare_role !== 'regular' && !(reviewer.role==='admin' && !reviewer.deleted && !reviewer.practice && id===ctx.selfReviewId))) fail('请检查打分者邮箱与账号状态');
      result.push([c.completion_date, subtype(c), c.level, c.lesson, c.course_version, cid, c.teacher, c.country,
        '已完课', c.camera === '开' ? '是' : '否', c.url, email].map(clean));
    }
    return result;
  }

  function planTables(ctx, plan) {
    const rows = plan.assignments, opts = plan.options || {}, month = plan.day.slice(0,7);
    const byUser = group(rows, a => a.assigned_to);
    const byType = group(rows, a => combo(a.course));
    const nTrial = rows.filter(a => trial(a.course)).length;
    const ids = items => unique(items.map(a => a.course.lesson));
    const info = [
      ['项目','本次分配','说明'],
      ['任务批次',plan.label || plan.day,plan.kind === 'extra' ? '临时追加任务' : '每周固定任务'],
      ['计划发布日期',plan.day,'北京时间。手动下发请使用单独的任务导入表。'],
      ['计划总量',rows.length,'按本次分配课堂计数。复测、补看等标签可以重叠。'],
      ['体验课',nTrial,'体验课按六个级别分别统计。'],
      ['正式课',rows.length - nTrial,'正式课按级别与细分课型统计。'],
      ['正式课组合',unique(rows.filter(a => !trial(a.course)).map(a => combo(a.course))).length,'同一课型出现在两个级别时计为两个组合。'],
      ['正式课 Lesson ID',ids(rows.filter(a => !trial(a.course))).length,'同一 Lesson ID 的不同课堂只计一次。'],
      ['补看',rows.filter(a => tags(a).includes('补看')).length,'包含计划需补足的课堂。'],
      ['复测',rows.filter(retest).length,'复测安排及问题描述仅供管理员使用。'],
      ['完课范围',[opts.from || '不限',opts.to || '不限'].join(' 至 '),'筛选时保留原完课时间。平台导入表只保留完课日期。'],
      ['覆盖口径',month,'按当月完课池及本次分配列示。历史已评仅计当月已发布任务中已关联常规评分的课堂。'],
      ...[...(plan.errors || []),...(plan.warnings || [])].map((w,i) => ['注意事项 ' + (i+1),'请核对',w?.message || String(w)])
    ];
    const counts = (name, items) => {
      const num = items.filter(a => trial(a.course)).length;
      return [name,items.length,num,items.length-num,...levels.map(l => items.filter(a => a.course.level === l).length),
        items.filter(retest).length,ids(items.filter(a => !trial(a.course))).length];
    };
    const workload = [['打分者','分配量','体验课','正式课',...levels,'复测','正式课 ID 数'],
      ...[...byUser].map(([id,items]) => counts(person(ctx,id),items)), counts('全批去重统计',rows)];
    const pool = group((ctx.pool || []).filter(c => c.completion_date.slice(0,7) === month), combo);
    const scoreIDs = new Set((ctx.scores || []).map(s => s.id));
    const done = group((ctx.tasks || []).filter(t => t.status === 'done' && t.course && scoreIDs.has(t.score_id) &&
      (ctx.day ? ctx.day(t.published_at) : String(t.published_at)).slice(0,7) === month), t => combo(t.course));
    const coverage = [['级别','课型','当月池量','月度目标','历史已评','仍需完成','本批分配','复测','本批 ID 数','本批 Lesson ID','国家','版本号']];
    for (const key of unique([...pool.keys(),...byType.keys()]).sort()) {
      const items = byType.get(key) || [], courses = pool.get(key) || [];
      const c = courses[0] || items[0].course;
      const n = unique((done.get(key) || []).map(t => t.class_id)).length;
      const target = trial(c) || !courses.length ? null : Math.min(courses.length,opts.target || ctx.target || 3);
      const values = k => unique(items.map(a => a.course[k]).filter(v => v != null && v !== '')).join('、');
      coverage.push([c.level,subtype(c),courses.length,target ?? '—',n,target == null ? '—' : Math.max(0,target-n),
        items.length,items.filter(retest).length,ids(items).length,ids(items).join('、'),values('country'),values('course_version')]);
    }
    const details = [['打分者','级别','课型','Lesson ID','Class ID','完课时间','国家','版本号','老师','摄像头','分配目的','回放链接']];
    const check = [['级别','Lesson ID','Class ID','打分者','课堂版本','完课日期','核查问题','优先级','问题状态','优化日期','优化版本','备注']];
    const fixes = new Map((ctx.fixes || []).map(f => [f.id,f]));
    for (const row of rows) {
      const c = row.course, name = person(ctx,row.assigned_to);
      details.push([name,c.level,subtype(c),String(c.lesson),String(c.class_id),c.completed_at || c.completion_date,c.country,
        c.course_version,c.teacher,c.camera,tags(row).join('、'),c.url]);
      if (!retest(row)) continue;
      for (const id of row.fixIds?.length ? row.fixIds : [null]) {
        const f = fixes.get(id);
        check.push([c.level,String(c.lesson),String(c.class_id),name,c.course_version,c.completion_date,
          f?.issue || '请核对该课历史记录',f?.priority,f?.status,f?.fixedDate,f?.version,f?.note]);
      }
    }
    return [
      ['分配概览', info, [24,45,79], 1],
      ['看课量', workload, [22,12,12,12,10,10,10,10,10,10,12,18], 1],
      ['课型覆盖',coverage,[10,38,14,14,14,14,14,10,14,44,30,16], 2],
      ['分配清单',details,[18,10,38,14,18,25,10,12,14,12,34,50], 2],
      ['复测安排',check,[10,14,18,18,14,16,56,12,25,16,14,44], 3]
    ];
  }
  // Minimal stored ZIP. TQA's browser XLSX reader accepts UTF-8, non-compressed parts.
  const crcTable = Uint32Array.from({length:256}, (_,i) => {
    for (let j=0;j<8;j++) i = (i & 1) ? (i >>> 1) ^ 0xedb88320 : i >>> 1;
    return i;
  });
  function zip(files) {
    const enc = new TextEncoder(), body = [], index = [];
    const le = (v,n=2) => Array.from({length:n},(_,i) => (v >>> (8*i)) & 255);
    const int = v => le(v,4);
    let pos = 0, indexLength = 0;
    for (const [path,xml] of Object.entries(files)) {
      const file = enc.encode(xml), name = enc.encode(path);
      let crc = -1;
      for (const b of file) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
      const meta = [20,0,0,8,0,0,0,0,33,0,...int(~crc),...int(file.length),...int(file.length),...le(name.length),0,0];
      const local = Uint8Array.from([80,75,3,4,...meta,...name]);
      const central = Uint8Array.from([80,75,1,2,20,0,...meta,0,0,0,0,0,0,0,0,0,0,...int(pos),...name]);
      body.push(local,file);
      index.push(central);
      pos += local.length + file.length;
      indexLength += central.length;
    }
    const end = Uint8Array.from([80,75,5,6,0,0,0,0,...le(index.length),...le(index.length),...int(indexLength),...int(pos),0,0]);
    const out = new Uint8Array(pos+indexLength+end.length);
    let offset=0;
    for (const part of [...body,...index,end]) { out.set(part,offset); offset+=part.length; }
    return out;
  }

  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const esc = val => String(val ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const letter = j => String.fromCharCode(65+j); // All templates <= 12 columns.
  const style = XML + '<styleSheet xmlns="'+NS+'"><fonts count="2">' +
    ['183344','FFFFFF'].map((color,i) => '<font>'+(i ? '<b/>' : '')+'<sz val="10"/><color rgb="FF'+color+'"/><name val="Helvetica Neue"/></font>').join('')+
    '</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
    ['153A50','ECF5F6'].map(color => '<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+
    '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
    [2,0,3,0,3].map((fill,i) => '<xf numFmtId="'+(i>2?'0':'49')+'" fontId="'+(i===0?'1':'0')+'" fillId="'+fill+
      '" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1" applyNumberFormat="1"><alignment vertical="center" horizontal="'+
      (i===0?'center':i>2?'right':'left')+'" wrapText="1"/></xf>').join('')+
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function worksheet([name, rows, widths, frozen]) {
    const range = 'A1:'+letter(widths.length-1)+rows.length;
    const cols = widths.map((w,i) => '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('');
    const data = rows.map((line,i) => {
      let lines = 1;
      const cells = line.map((val,j) => {
        const ref = letter(j)+(i+1);
        const num = typeof val === 'number' && Number.isFinite(val);
        const content = String(val ?? '');
        if (content.length>32767) throw Error(name+' '+ref+' 字数超过 Excel 限制');
        const height = content.split('\n').reduce((n,part) =>
          n+Math.max(1,Math.ceil(part.replace(/[^\x00-\x7f]/g,'XX').length/(widths[j]-2))),0);
        lines = Math.max(lines, height);
        const cellStyle = !i ? 1 : (num ? 4 : 2) + (i%2===0 ? 1 : 0);
        return '<c r="'+ref+'" s="'+cellStyle+'" '+(num ? 't="n"><v>'+val+'</v>' :
          't="inlineStr"><is><t xml:space="preserve">'+esc(val)+'</t></is>')+'</c>';
      }).join('');
      return '<row r="'+(i+1)+'" ht="'+Math.min(405,Math.max(i?20:29,lines*15+4))+'" customHeight="1">'+cells+'</row>';
    }).join('');
    return XML+'<worksheet xmlns="'+NS+'"><dimension ref="'+range+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+
      '<pane xSplit="'+frozen+'" ySplit="1" topLeftCell="'+letter(frozen)+'2" activePane="bottomRight" state="frozen"/>'+
      '</sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+data+'</sheetData>'+
      (rows.length>1 ? '<autoFilter ref="'+range+'"/>' : '')+'</worksheet>';
  }

  function build(ctx,plan,mode='import') {
    if (!['import','plan'].includes(mode)) throw Error('文件类型无效');
    if (!isDay(plan.day)) throw Error('请检查批次日期');
    const tables = mode==='plan' ? planTables(ctx,plan) :
      [['任务导入表',importRows(ctx,plan),[16,38,11,15,17,19,16,12,15,21,64,35],3]];
    const parts = {'xl/styles.xml':style};
    const relationships = items => XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      items.map(([kind,target],i) => '<Relationship Id="rId'+(i+1)+'" Type="'+REL+'/'+kind+'" Target="'+target+'"/>').join('')+'</Relationships>';
    parts['_rels/.rels'] = relationships([['officeDocument','xl/workbook.xml']]);
    parts['xl/_rels/workbook.xml.rels'] = relationships([...tables.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]);
    parts['xl/workbook.xml'] = XML+'<workbook xmlns="'+NS+'" xmlns:r="'+REL+'"><sheets>'+
      tables.map(([name],i) => '<sheet name="'+esc(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>';
    tables.forEach((sheet,i) => { parts['xl/worksheets/sheet'+(i+1)+'.xml'] = worksheet(sheet); });
    parts['[Content_Types].xml'] = XML+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      Object.keys(parts).filter(p => p.endsWith('.xml')).map(p => '<Override PartName="/'+p+'" ContentType="'+MIME+'.'+
        (p==='xl/workbook.xml'?'sheet.main':p==='xl/styles.xml'?'styles':'worksheet')+'+xml"/>').join('')+'</Types>';
    const bytes = zip(parts);
    if (mode === 'import' && bytes.length > 25*1024*1024) throw Error('导入文件超过 25 MB，请拆成多个批次');
    return bytes;
  }

  function filename(plan,mode='import') {
    const seq = Number(plan.seq) || 1;
    return 'TQA_'+plan.day.replace(/-/g,'')+'_'+(mode==='plan' ? 'Plan' : plan.assignments.length)+
      (seq>1 ? '_'+String(seq).padStart(2,'0') : '')+'.xlsx';
  }
  function download(ctx,plan,mode='import'){
    if(!root.P?.isAdmin?.())throw Error('仅管理员可导出');
    const url = URL.createObjectURL(new Blob([build(ctx,plan,mode)],{type:MIME+'.sheet'}));
    const a = document.createElement('a');
    try {
      a.href=url; a.download=filename(plan,mode);
      document.body.appendChild(a); a.click();
      return a.download;
    } finally { a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000); }
  }
  root.TQAExport = {build,download,filename,importRows};
  if (typeof module!=='undefined' && module.exports) module.exports=root.TQAExport;
})(globalThis);

;
/* Read-only administrator reports. The task -> score link is authoritative. */
(function(root){
'use strict';
const trial='体验课', formal='正式课', unknown='课型待核对';
const levels=['Lv1','Lv2','Lv3','Lv4','Lv5','Lv6'];
const distinct=(a,k)=>[...new Set((k?a.map(k):a).filter(v=>v!==undefined&&v!==null&&v!==''))];
const sort=(a)=>a.sort((x,y)=>String(x).localeCompare(String(y),'zh-CN',{numeric:true}));
const group=(arr,key)=>{
 const groups=new Map();
 for(const x of arr){const k=key(x);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
 return groups;
};
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const fmt=x=>Number.isFinite(x)?(Math.round((x+1e-9)*100)/100).toFixed(2):'—';
const pct=(a,b)=>b?Math.round(1000*a/b)/10+'%':'—';
const mon=date=>String(date||'').slice(0,7);
const week=day=>{
 const d=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(+d))return '';
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
 return d.toISOString().slice(0,10);
};
const cid=x=>x.class_id;
const id=x=>String(x.lesson||'');
const key=x=>x.level+'|'+x.lesson_type;
const tagKey=(label,classId)=>JSON.stringify([label,classId]);
const fine=x=>String(x||'').trim().toLowerCase();
const excluded=x=>['topic','onboarding'].includes(fine(x));
const live=t=>t.status!=='cancelled';
const statusNames={done:'已完成',pending:'待打分',started:'打分中',expired:'失效',cancelled:'撤销'};
function results(scores){
 const groups=[...group(scores,s=>s.classId||s.id).values()];
 return {n:groups.length,records:scores.length,mean:avg(groups.map(ss=>avg(ss.map(r=>r.total))))};
}
function stats(tasks){
 const a=tasks.filter(live), done=a.filter(t=>t.status==='done'), rated=done.filter(t=>t.score);
 const rs=results(rated.map(t=>t.score));
 return {n:a.length,cancelled:tasks.length-a.length,nClass:distinct(a,cid).length,done:done.length,rated:rated.length,classes:rs.n,avg:rs.mean,unlinked:done.length-rated.length,
   pending:a.filter(t=>t.status==='pending').length,started:a.filter(t=>t.status==='started').length,expired:a.filter(t=>t.status==='expired').length};
}
function model(ctx){
 const {month,prev,today}=ctx;
 const period=[prev,month].filter(Boolean);
 const complete=dt=>dt&&dt<=today&&/^\d{4}-\d{2}-\d{2}$/.test(dt)&&Number.isFinite(Date.parse(dt))&&new Date(dt).toISOString().slice(0,10)===dt;
 const fullPool=new Map();
 for(const c of ctx.pool)if(!excluded(c.lesson_type)&&complete(c.completion_date)&&c.class_id)fullPool.set(c.class_id,c);
 const pool=[...fullPool.values()].filter(c=>mon(c.completion_date)===month);
 const regular=ctx.scores.filter(r=>Number.isFinite(r.total)&&!excluded(r.lessonType)&&!excluded(r.type));
 const byScore=new Map(regular.map(s=>[s.id,s])), byTaskScore=new Map();
 const byPlan=group(ctx.plans.flatMap(p=>(p.assignments||[]).map(a=>({a,p}))),x=>tagKey(x.p.label,x.a.course.class_id));
 const tasks=ctx.tasks.filter(t=>!excluded(t.course?.lesson_type)&&!excluded(t.course?.type)).map(t=>{
  const class_id=t.class_id||t.course?.class_id, matched=fullPool.get(class_id);
  const fromPool=matched?.lesson===t.course?.lesson&&matched?.level===t.course?.level?matched:null;
  const r=t.score_id&&byScore.get(t.score_id);
  // A mismatched Class ID never supplies the score for a task.
  const score=t.status==='done'&&r&&String(class_id)===String(r.classId)?r:null;
  const match=byPlan.get(tagKey(t.label,class_id))||[];
  const draft=match.length===1?match[0].a:null;
  const c=t.course||{}, type=c.type||score?.type||fromPool?.type;
  const subtype=fine(c.lesson_type||score?.lessonType||fromPool?.lesson_type||draft?.course?.lesson_type);
  const when=t.published_at?ctx.day(t.published_at):'';
  const tagged=draft?.tags?.length?draft.tags.map(String):['未标注'];
  const row={...t,class_id,type,lesson_type:type===trial?'TRIAL':subtype||unknown,level:c.level||fromPool?.level||score?.level,lesson:c.lesson||fromPool?.lesson||score?.lesson,
   course_version:c.course_version||fromPool?.course_version||score?.courseVersion||'',completion_date:c.completion_date||fromPool?.completion_date||score?.completionDate||'',
   country:c.country||fromPool?.country||score?.country||'',url:c.url||fromPool?.url||score?.url||'',when,score,tags:tagged};
  if(score)byTaskScore.set(score.id,row);
  return row;
 }).filter(t=>!excluded(t.lesson_type));
 const published=tasks.filter(t=>mon(t.when)===month);
 const effective=published.filter(live);
 const fPool=pool.filter(c=>c.type===formal&&c.lesson_type);
 const fg=group(fPool,key), ag=group(effective.filter(t=>t.type===formal),key);
 const combos=[...fg].map(([k,g])=>{
  const list=ag.get(k)||[],v=stats(list);
  v.classes=new Set(regular.filter(r=>r.type==='正式课'&&mon(r.scoreDay)===month&&r.scoreDay<=today&&r.level+'|'+r.lessonType===k).map(r=>r.classId)).size;
  const goal=Math.min(ctx.target||3,g.length);
  return {k,pool:g,list,v,goal,gap:Math.max(0,goal-v.classes),level:g[0].level,lesson_type:g[0].lesson_type};
 });
 const inWindow=dt=>complete(dt)&&period.includes(mon(dt));
 const recentPool=[...fullPool.values()].filter(c=>c.type===formal&&inWindow(c.completion_date));
 const recentTasks=tasks.filter(t=>live(t)&&t.type===formal&&inWindow(t.when));
 const recentScores=regular.filter(r=>r.type===formal&&inWindow(r.scoreDay));
 return {pool,fullPool,regular,tasks,published,effective,combos,byTaskScore,fg,ag,recentPool,recentTasks,recentScores,complete};
}
root.TQABoards={model};})(globalThis);
;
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
   '<p class="tp-note">按北京时间安排。已看数量按本月完成的常规评分计算。更改日期可以提前或延后，节假日取消勾选即可暂停。日期只用于规划，保存不会发布任务或修改平台已有批次。</p>'+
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

;
/* Administrator follow-up queue. Only ctx.save persists manual decisions. */
(function(root) {
'use strict';
const OPT='已优化，等待复测';
const states=['待跟进',OPT,'仍然存在','部分改善','未触发','暂无法判断','已解决','暂停'];
const priorities=['P0','高','一般'];
const active=f=>!['已解决','暂停'].includes(f.status);
const open=t=>['pending','started'].includes(t.status);
const key=c=>c.level+'|'+c.lesson;
const past=(a,b)=>String(b||'').localeCompare(String(a||''));
const distinct=a=>new Set(a).size;
const month=d=>String(d||'').slice(0,7);
const omitted=c=>['topic','onboarding'].includes(String(c?.lesson_type||c?.lessonType||c?.type||'').trim().toLowerCase());
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function deadline(day,priority){
 if(!valid(day)||priority==='P0')return day;
 const d=new Date(day),n=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+(priority==='高'?1:2));
 d.setUTCDate(Math.min(n,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 return d.toISOString().slice(0,10);
}
function eligible(c,f) {
 if(!c||!c.class_id||key(c)!==key(f)||omitted(c))return false;
 if(f.lesson_type&&c.lesson_type&&String(c.lesson_type).toLowerCase()!==String(f.lesson_type).toLowerCase())return false;
 if(f.version&&String(c.course_version)!==String(f.version))return false;
 if(f.fixedDate&&(!valid(c.completion_date)||c.completion_date<f.fixedDate||(!f.version&&c.completion_date===f.fixedDate)))return false;
 if(f.status===OPT&&!f.fixedDate&&!f.version)return false;
 return true;
}
function add(m,k,v){if(!m.has(k))m.set(k,[]);m.get(k).push(v)}
function build(ctx) {
 const {plans,pool,fixes,today}=ctx;
 const scores=ctx.scores.filter(r=>!omitted(r)&&Number.isFinite(r.total));
 const tasks=ctx.tasks.filter(t=>!omitted(t.course));
 const previous=new Date(ctx.month+'-01');previous.setUTCMonth(previous.getUTCMonth()-1);
 const start=ctx.prev||previous.toISOString().slice(0,7);
 const inRange=d=>valid(d)&&month(d)>=start&&month(d)<=ctx.month&&d<=today;
 const index=new Map(pool.map(c=>[c.class_id,c])),scored=new Map(),live=new Map(),supply=new Map(),seen=new Set(ctx.reservedClassIds||[]),ids=new Map(),action=new Map(),gap=new Map();
 const grade=new Map(scores.map(r=>[r.id,r]));
 for(const p of plans)for(const a of p.assignments||[]){
   for(const id of a.fixIds||[])add(action,JSON.stringify([p.label,a.course.class_id]),id);
 }
 for(const t of tasks){
   const raw=t.course||{}, known=index.get(t.class_id), c={...raw,lesson_type:raw.lesson_type||known?.lesson_type||grade.get(t.score_id)?.lessonType||''};
   if(c&&!index.has(t.class_id))index.set(t.class_id,c);
   if(open(t)&&c)add(live,key(c),t);
   seen.add(t.class_id);
   if(t.status==='cancelled'||!c||c.type!=='正式课'||!c.lesson_type||c.lesson_type==='课型待确认'||month(ctx.day(t.published_at))!==ctx.month)continue;
   const k=c.level+'|'+c.lesson_type;
   if(!gap.has(k))gap.set(k,{level:c.level,lesson_type:c.lesson_type,tasks:[],done:new Set(),expired:new Set(),pending:new Set(),extra:new Set()});
   const g=gap.get(k);g.tasks.push(t);
   if(t.status==='done'&&month(grade.get(t.score_id)?.scoreDay)===ctx.month&&grade.get(t.score_id)?.classId===t.class_id)g.done.add(t.class_id);
   if(t.status==='expired')g.expired.add(t.class_id);
   if(open(t))g.pending.add(t.class_id);
   if(open(t)&&t.kind==='extra')g.extra.add(t.class_id);
 }
 const notices=[];
 for(const r of scores) {
   seen.add(r.classId);
   if(!r.lesson||!r.level)continue;
   const c=index.get(r.classId);
   const subtype=r.lessonType||c?.lesson_type||(r.type==='体验课'?'TRIAL':'');
   const course={class_id:r.classId,level:r.level,lesson:r.lesson,lesson_type:subtype,course_version:r.courseVersion||c?.course_version||'',completion_date:r.completionDate||c?.completion_date||''};
   const entry={r,course};ids.set(r.id,entry);add(scored,key(r),entry);
 }
 for(const c of pool)if(!seen.has(c.class_id)&&valid(c.completion_date)&&c.completion_date<=today)add(supply,key(c),c);
 const free=[...supply.values()].flat();
 const deficits=[];
 for(const g of gap.values()) {
   const belongs=c=>c.level===g.level&&c.lesson_type===g.lesson_type&&month(c.completion_date)===ctx.month&&c.completion_date<=today;
   for(const r of scores)if(r.type==='正式课'&&r.level===g.level&&r.lessonType===g.lesson_type&&month(r.scoreDay)===ctx.month&&r.scoreDay<=today)g.done.add(r.classId);
   const capacity=distinct(pool.filter(belongs).map(c=>c.class_id));
   const goal=Math.min(ctx.target||3,capacity||Infinity),missing=Math.max(0,goal-g.done.size-g.extra.size);
   if(!missing)continue;
   const count=free.filter(belongs).length;
   deficits.push({...g,missing,count,goal});
 }
 for(const arr of scored.values()) {
   arr.sort((a,b)=>past(a.r.scoreDay,b.r.scoreDay)||past(a.course.completion_date,b.course.completion_date));
   const recent=arr.filter(({r})=>inRange(r.scoreDay)&&(String(r.issues||'').trim()||r.issueItems?.length||r.low?.length));
   const count=distinct(recent.map(e=>e.r.classId).filter(Boolean));
   const severe=arr.flatMap(e=>(e.r.issueItems||[]).filter(i=>i.priority==='P0').map(item=>({...e,item})));
   const samples=severe.length?severe:count>=2?[{...recent[0],item:recent[0].r.issueItems?.[0]}]:[];
   const listed=new Set();
   for(const {r,course,item} of samples){
     const issue=String(item?.description||r.issues||r.low?.[0]||item?.root||'核对历史问题').slice(0,1000).trim();
     if(listed.has(issue)||fixes.some(f=>key(f)===key(course)&&(f.issue===issue||f.sourceId===r.id&&f.originalIssue===issue)))continue;
     listed.add(issue);
     notices.push({level:course.level,lesson:course.lesson,lesson_type:course.lesson_type,priority:severe.length?'P0':'高',since:r.scoreDay||today,sourceId:r.id,sourceClassId:r.classId,originalIssue:issue,issue,count});
   }
 }
 notices.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||b.count-a.count);
 const queue=fixes.map(f=>{
   const origin=f.sourceClassId||ids.get(f.sourceId)?.r.classId;
   const used=new Set((f.history||[]).map(x=>x.classId).filter(Boolean));
   const submitted=(scored.get(key(f))||[]).filter(e=>e.r.classId!==origin&&eligible(e.course,f)&&
     (!e.course.completion_date||e.course.completion_date<=today)&&
     e.r.scoreDay&&e.r.scoreDay>=(f.since||f.created||'')&&e.r.scoreDay<=today);
   const waiting=(live.get(key(f))||[]).filter(t=>t.class_id!==origin&&eligible(t.course,f));
   const options=(supply.get(key(f))||[]).filter(c=>c.class_id!==origin&&!used.has(c.class_id)&&eligible(c,f)&&
     (!root.TQAEngine?.fixEligible||root.TQAEngine.fixEligible(c,f)));
   const linked=tasks.filter(t=>t.status==='done'&&t.score_id&&grade.get(t.score_id)?.classId===t.class_id&&action.get(JSON.stringify([t.label,t.class_id]))?.includes(f.id));
   const candidates=submitted.filter(e=>!used.has(e.r.classId));
   const planned=candidates.filter(e=>linked.some(t=>t.score_id===e.r.id));
   const due=f.due||deadline(f.fixedDate||f.since||f.created,f.priority);
   return {f,waiting,candidates,planned,options,due,arr:scored.get(key(f))||[],submitted};
 }).sort((a,b)=>Number(active(b.f))-Number(active(a.f))||priorities.indexOf(a.f.priority)-priorities.indexOf(b.f.priority)||String(a.due).localeCompare(String(b.due)));
 return {queue,notices,deficits,start,scored,ids};
}
root.TQARetest={build,eligible,deadline};})(globalThis);
;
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
 // The V2.1 import parser only resolves regular comparison members.
 // Match the opted-in administrator by an exact, unique email.
 const self=ctx.selfReviewId&&ctx.members.find(m=>m.user_id===ctx.selfReviewId&&m.role==='admin'&&m.active&&!m.deleted&&!m.practice);
 if(self)draft.forEach((row,i)=>{
  if(!row.assigned_to&&plan.assignments[i]?.assigned_to===self.user_id&&row.originalReviewer===self.email&&ctx.members.filter(m=>m.email===self.email).length===1)row.assigned_to=self.user_id;
 });
 if(draft.some((r,i)=>r.assigned_to!==plan.assignments[i]?.assigned_to))throw Error('打分人邮箱与分配结果不一致，请检查成员设置。');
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
root.TQAAssign={parameters,adjudicate};})(globalThis);
;
(function(){
const {e,table,opts,badge,toast}=P,s=P.s,D=TQAPlanData;
function planning(el,title,desc,draw){
 el.innerHTML='<section class="card"><div class="row between"><h3>'+title+'</h3><label>规划月份　<input id="planMonth" type="month" max="2099-12" value="'+e(s.month)+'"></label></div><p class="muted small">'+desc+'</p></section><div id="tqPlan"><section class="stack" id="planMount"></section></div>';
 const input=el.querySelector('#planMonth'),host=el.querySelector('#planMount');
 function paint(){if(!/^\d{4}-\d\d$/.test(input.value))return;s.month=input.value;const c=P.ctx();c.reservedClassIds=P.assignmentExclusions();draw(host,c)}
 input.onchange=paint;paint()
}
P.pages.calendar=el=>planning(el,'本月看课计划','前四次优先完成正式课覆盖。第五次留给补看、复测和临时任务。可按节假日调整计划日期。保存计划不会自动发布。',(host,c)=>TQACalendar.render(host,c));
P.pages.pool=el=>planning(el,'完课池与导入','按完课月份查看课堂分布。文件经检查并确认合并后保存到管理员课程池，保留原回放链接。',(host,c)=>{
 const pool=s.pool.filter(x=>x.completion_date.startsWith(c.month)),formal=pool.filter(x=>x.type==='正式课'),types=[...new Set(pool.map(z=>z.lesson_type))].sort();
 const available=TQAEngine.inspectPool({...c,pool},{day:P.today}),eligible=available.trial.length+available.formal.length;
 const headers=['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接'];
 host.innerHTML=P.kpis([['可观察课堂',pool.length+' 节课'],['体验课',pool.length-formal.length+' 节课'],['正式课',formal.length+' 节课'],['级别 × 正式课型',new Set(formal.map(x=>x.level+x.lesson_type)).size+' 个'],['正式课 Lesson ID',new Set(formal.map(x=>x.lesson)).size+' 个']])+
 '<div class="card"><div class="row between"><h3>当前可分配 '+eligible+' 节课</h3><span class="small muted">体验课 '+available.trial.length+' 节课 · 正式课 '+available.formal.length+' 节课</span></div><p class="small muted">排除已经下发或打分的 Class ID（含失效、试打及上线跟踪）及暂不符合复测条件的课堂。上方为完整完课池统计。</p></div>'+
 '<div class="card"><div class="row between"><h3>新增课程</h3><button class="link" id="sample">下载 CSV 模板</button></div><p class="muted">支持 .xlsx 或 .csv，每份最多 30,000 行。排除 TOPIC、onboarding，按 Class ID 去重。仅合并 Lv1–Lv6 已完课且必填项有效的课堂。</p><div class="row" style="margin:14px 0"><input id="newpool" type="file" multiple accept=".xlsx,.csv"><button id="readpool" class="primary">检查课程池</button></div><div id="report" role="status"></div></div>'+
 '<div class="card"><div class="row between"><h3>'+c.month+'　级别与课型</h3><button data-jump="assign">安排看课 →</button></div>'+table(['课程类型（节课）',...P.levels,'合计'],types.map(t=>{const a=pool.filter(x=>x.lesson_type===t);return [e(t),...P.levels.map(l=>a.filter(x=>x.level===l).length||'—'),'<b>'+a.length+'</b>']}))+'</div>'+
 '<div class="card"><h3>导入记录</h3>'+table(['来源','导入日期','原始','排除','无效','重复','冲突','新增'],s.imports.slice().reverse().map(x=>[e(x.name),e(x.day),x.raw,x.excluded,x.invalid,x.duplicates,x.conflicts,x.added]))+'</div>';
 const $=id=>host.querySelector('#'+id);
 $('sample').onclick=()=>P.csv('完课池模板.csv',[headers]);
 $('newpool').onchange=()=>{$('report').innerHTML=''};
 $('readpool').onclick=async()=>{
 const files=Array.from($('newpool').files||[]);if(!files.length)return toast('请先选择课程文件');
 const session=P.owner()?.user_id,button=$('readpool'),rep=$('report');button.disabled=true;rep.textContent='正在检查课程数据…';
 try{const sheets=[];
 for(const file of files){if(file.size>25*1024*1024)throw Error('单个文件不能超过 25 MB');sheets.push(...await TQA_TASK_UPGRADE.readFile(file,true))}
 if(!P.isAdmin()||session!==P.owner()?.user_id||rep.isConnected===false)return;
 const {rows,report:r}=D.ingest(s.pool,sheets,P.today);
 rep.innerHTML='<div class="note">原始 '+r.raw+' · 排除 '+r.excluded+' · 无效 '+r.invalid+' · 重复 '+r.duplicates+' · 冲突 '+r.conflicts+' · 可新增 '+rows.length+' 节'+(r.errors.length?'<details><summary>未导入明细</summary>'+r.errors.map(z=>'<p>'+e(z)+'</p>').join('')+'</details>':'')+(rows.length?'<p><button id="mergepool" class="primary">合并到课程池</button></p>':'')+'</div>';
 if(rows.length)$('mergepool').onclick=async evt=>{
  const merge=evt.currentTarget;
  if(merge.disabled||!P.isAdmin()||session!==P.owner()?.user_id||rep.isConnected===false)return;
  const ids=new Set(s.pool.map(c=>c.class_id));
  if(rows.some(c=>ids.has(c.class_id)))return toast('课程池已更新，请重新检查文件。');
  merge.disabled=button.disabled=true;
  const dates=rows.map(x=>x.completion_date).sort(),before={pool:s.pool,imports:s.imports,month:s.month};
  s.pool=s.pool.concat(rows);
  s.imports=s.imports.concat({...r,first:dates[0],last:dates.at(-1),day:P.today,name:files.map(f=>f.name).join('、')});
  s.month=dates.at(-1).slice(0,7);
  const pending=s.pool;
  let ok=false;
  try{ok=await P.persist()}catch{}
  if(!P.isAdmin()||session!==P.owner()?.user_id)return;
  if(!ok){
    if(s.pool===pending)Object.assign(s,before);
    merge.disabled=button.disabled=false;
    return toast('保存未确认，请刷新核对导入记录后重试。')
  }
  P.log('新增 '+rows.length+' 节完课');P.refresh();toast('已新增 '+rows.length+' 节完课，回放链接已保留。')
 };
 }catch(err){rep.textContent='无法读取，请核对模板。'+err.message}finally{button.disabled=false}
 }
});
})();

;
(function(){
'use strict';
const {drawer,close,e,badge,table,toast,opts}=P,s=P.s,R=TQARetest;
const OPT='已优化，等待复测',statuses=['待跟进',OPT,'仍然存在','部分改善','未触发','暂无法判断','已解决','暂停'];
const live=f=>!['已解决','暂停'].includes(f.status);
const same=(b,a)=>b.level===a.level&&b.lesson_type===a.lesson_type&&(b.lesson||'')===(a.lesson||'')&&(b.fixId||'')===(a.fixId||'');
const cond=f=>[f.fixedDate&&(f.version?'自 ':'晚于 ')+f.fixedDate,f.version&&'限定版本 '+f.version].filter(Boolean).join(' · ')||'任意可用版本';
const available=()=>{
 const taken=P.assignmentExclusions();
 return TQAEngine.inspectPool(P.ctx(),{day:P.today}).formal.filter(c=>!taken.has(String(c.class_id)));
};
const accept=(c,b)=>{
 const f=s.fixes.find(f=>f.id===b.fixId);
 return b.level===c.level&&b.lesson_type===c.lesson_type&&(!b.lesson||b.lesson===c.lesson)&&(!b.fixId||f&&TQAEngine.fixEligible(c,f));
};
P.queue=(info,cb)=>{
 if(!P.isAdmin())return;
 if(info.lesson_type==='课型待确认')return toast('请先核对该课堂课型，再安排补看或复测。');
 const q={lesson:'',fixId:'',issue:'',fixedDate:'',version:'',...info},f=s.fixes.find(x=>x.id===q.fixId);
 if(f)Object.assign(q,{lesson:f.lesson,level:f.level,lesson_type:f.lesson_type,version:f.version,issue:f.issue,fixedDate:f.fixedDate});
 q.source=q.fixId?'复测':q.source||'补看';
 const config=s.calendars,cal=Object.keys(config).length;let next=P.next;
 if(cal){const days=[];for(let i=0;i<15;i++){const m=TQAPlanData.monthShift(P.today.slice(0,7),i);days.push(...(config[m]||TQAPlanData.fridays(m)).filter(d=>d>P.today));if(days.length)break}
 if(days.length)next=days.sort()[0]}
 const supplied=available().filter(c=>accept(c,q)),old=s.basket.find(b=>same(b,q));
 const box=drawer(q.source==='复测'?'安排复测':'安排补看','<div class="note"><b>'+e(q.level+' · '+q.lesson_type)+'</b><br>'+e(q.lesson?'Lesson ID '+q.lesson:'自动选择该课型下的 Lesson ID')+'<br>'+e(cond(q))+'</div>'+
 (q.issue?'<h4>原问题</h4><p>'+e(q.issue)+'</p>':'')+
 (old?'<div class="warn">已在 '+e(old.day)+' 清单，确认后更新这条安排。</div>':'')+
 '<div class="row between"><h3>可用课堂</h3>'+badge(supplied.length+' 节',supplied.length?'good':'warn')+'</div>'+
 (supplied.length?'<details><summary>查看候选（最多 10 节）</summary>'+table(['Class ID','完课日','版本','国家'],supplied.slice().sort((a,b)=>b.completion_date.localeCompare(a.completion_date)).slice(0,10).map(c=>[e(c.class_id),e(c.completion_date),e(c.course_version),e(c.country)]))+'</details>':'<div class="warn">暂时没有符合条件的课堂。保留跟进记录，导入下一份完课池后再试。</div>')+
 '<div class="grid2"><label class="field">计划批次<input id="qday" type="date" min="'+P.today+'" value="'+e(old?.day||next)+'"></label><label class="field">计划节数<input id="qqty" type="number" min="1" max="'+supplied.length+'" value="'+e(old?.qty||Math.min(supplied.length,q.qty||1))+'"></label></div>'+
 '<p class="small muted">此处指定选课要求，生成方案时确定具体 Class ID 和打分人。补看和复测可共用同一个名额。</p><div class="row"><button id="qsave" class="primary" '+(!supplied.length?'disabled':'')+'>'+(old?'更新清单':'加入待分配清单')+'</button>'+(old?'<button class="danger" id="qdel">撤回</button>':'')+'<button id="qcancel">取消</button></div>','留在当前页继续选择 · 暂不下发');
 const $=id=>box.querySelector('#q'+id);
 const done=text=>{P.log(text);close();if(cb)cb();else P.refresh();toast(text)};
 $('cancel').onclick=close;
 if(old)$('del').onclick=()=>{s.basket=s.basket.filter(b=>b!==old);done('已从待分配清单撤回 · '+q.level+' '+q.lesson_type)};
 $('save').onclick=()=>{
 const day=$('day').value,qty=+$('qty').value;
 if(!day||day<P.today||!Number.isInteger(qty)||qty<1||qty>supplied.length)return toast('请核对日期和可用节数');
 const item={...q,day,qty,id:old?.id||P.uid()};delete item.planId;
 if(old)s.basket.splice(s.basket.indexOf(old),1,item);else s.basket.push(item);
 done('已加入 '+day+' 清单 · '+q.source+' '+qty+' 节');
 };
};
function form(f={},cb,optimized=false){
 const current=!!f.id,from=!!f.sourceId;
 const lev=f.level||'Lv1',ls=[...new Set(s.pool.filter(c=>c.type==='正式课').map(c=>c.lesson))];
 const box=drawer(current?'更新复测记录':'登记问题跟进','<div class="grid2"><label class="field">级别<select id="fxlv" '+(current||from?'disabled':'')+'>'+opts(P.levels,lev)+'</select></label><label class="field">Lesson ID<input list="fxids" inputmode="numeric" id="fxid" value="'+e(f.lesson)+'" '+(current||from?'readonly':'')+'><datalist id="fxids">'+ls.map(x=>'<option value="'+e(x)+'"></option>').join('')+'</datalist></label></div><div class="small muted" id="fxcourse"></div>'+
 '<label class="field">待验证的问题<textarea rows="3" id="fxissue" maxlength="600">'+e(f.issue)+'</textarea></label>'+
 '<div class="grid2"><label class="field">发现日期<input type="date" max="'+P.today+'" id="fxsince" value="'+e(f.since||P.today)+'"></label><label class="field">优先级<select id="fxprio">'+opts(['P0','高','一般'],f.priority||'一般')+'</select></label></div>'+
 '<label class="field">当前状态<select id="fxst">'+opts(statuses,optimized?OPT:f.status||'待跟进')+'</select></label>'+
 '<div class="grid2"><label class="field">优化上线日期<input id="fxdate" type="date" max="'+P.today+'" value="'+e(f.fixedDate)+'"></label><label class="field">优化版本号<input id="fxver" value="'+e(f.version)+'" placeholder="精确匹配"></label></div>'+
 '<div class="note">「已优化，等待复测」至少填写日期或版本。只填日期时从次日完课开始。两项都有时，要求版本一致且不早于上线日。</div>'+
 '<label class="field">关联复测评分<select id="fxsample"></select></label><label class="field">核查结论或依据<textarea id="fxmemo" rows="2" maxlength="400" placeholder="记录场景是否触发，问题是否仍然存在"></textarea></label>'+
 '<div class="row"><button id="fxsave" class="primary">保存记录</button><button id="fxback">取消</button></div>','每条问题独立跟进，产研进度在 Lark 维护');
 const $=k=>box.querySelector('#fx'+k),val=k=>$(k).value.trim();
 const read=()=>{const level=val('lv'),lesson=val('id'),c=s.pool.find(c=>c.level===level&&c.lesson===lesson&&c.type==='正式课');
 return {...f,lesson,level,lesson_type:c?.lesson_type||f.lesson_type||'',issue:val('issue'),since:val('since'),status:val('st'),priority:val('prio'),fixedDate:val('date'),version:val('ver'),note:val('memo')}};
 function update(){
 const x=read();$('course').textContent=x.lesson_type?'课型　'+x.lesson_type:'请选择已导入的正式课，例如 Lv2 · 754';
 const candidates=s.scores.filter(r=>r.kind==='regular'&&r.course.type==='正式课'&&r.course.class_id!==f.sourceClassId&&r.scoreDay>=x.since&&R.eligible(r.course,x));
 $('sample').innerHTML=opts([['','仅登记进度或填写核查依据'],...candidates.map(r=>[r.id,r.course.class_id+' · 完课 '+r.course.completion_date+' · 版本 '+r.course.course_version])],'');
 }
 ['lv','id','since','date','ver','st'].forEach(k=>$(k).oninput=$(k).onchange=update);update();
 $('back').onclick=close;$('save').onclick=()=>{
 const x=read(),r=s.scores.find(t=>t.id===val('sample'));
 if(!x.lesson_type||!x.issue||!/^\d+$/.test(x.lesson)||!x.since||x.since>P.today)return toast('请核对级别、Lesson ID、发现日期和问题描述');
 if(x.status===OPT&&!x.fixedDate&&!x.version)return toast('请填写上线日期或版本号');
 if(x.fixedDate&&(x.fixedDate>P.today||x.fixedDate<x.since))return toast('上线日期应在发现日期至今天之间');
 if(['已解决','部分改善','未触发','仍然存在','暂无法判断'].includes(x.status)&&!r&&!x.note)return toast('请关联复测评分，或说明核查依据');
 if(s.fixes.some(y=>y.id!==x.id&&y.level===x.level&&y.lesson===x.lesson&&x.issue===y.issue))return toast('同一问题已登记，可直接更新原记录');
 const item={status:x.status,day:P.today,note:x.note,fixedDate:x.fixedDate,version:x.version,scoreId:r?.id||'',classId:r?.course.class_id||''};
 x.created=x.created||P.today;x.updated=P.today;x.id=x.id||P.uid();x.history=[...(x.history||[]),item];x.due=R.deadline(x.fixedDate||x.since,x.priority);
 if(current)Object.assign(f,x);else s.fixes.unshift(x);
 for(const b of s.basket.filter(b=>b.fixId===x.id)){b.issue=x.issue;b.fixedDate=x.fixedDate;b.version=x.version;delete b.planId}
 if(!live(x))s.basket=s.basket.filter(b=>b.fixId!==x.id);
 P.log('更新复测 · '+x.lesson+' · '+x.status);close();cb(x);toast('已保存复测记录');
 };
}
P.pages.retest=(el,op={})=>{
 let mode=op.mode||'all',month=op.month||s.month,q=op.fixId?s.fixes.find(x=>x.id===op.fixId)?.lesson||'':'';
 const titles=[['all','全部跟进'],['missing','待补看'],['open','待复测'],['ready','已优化待复测'],['history','复测记录']];
 function draw(){
 const c={...P.ctx(),reservedClassIds:P.assignmentExclusions(),month,prev:TQAPlanData.monthShift(month)},data=R.build(c),free=available(),def=data.deficits,
 queue=data.queue.filter(z=>z.f.lesson_type!=='TRIAL'),open=queue.filter(z=>live(z.f)),ready=open.filter(z=>z.f.status===OPT);
 const actions=[];function btn(text,fn,cls='tiny'){actions.push(fn);return '<button class="'+cls+'" data-do="'+(actions.length-1)+'">'+e(text)+'</button>'}
 const updated=f=>{q=f.lesson;mode='all';draw()};
 function action(b){
  const added=s.basket.find(x=>same(x,b));
  if(added)return '<div class="stack" style="gap:5px">'+badge('已加入 '+added.day+' · '+added.qty+' 节','good')+'<div class="row">'+btn('调整 / 撤回',()=>P.queue(b,draw),'link tiny')+btn(added.planId?'查看草稿':'查看清单',()=>added.planId?P.go('drafts',{planId:added.planId}):P.go('basket',{day:added.day}),'link tiny')+'</div></div>';
  return btn(b.fixId?'安排复测':'补看',()=>P.queue(b,draw),'tiny primary');
 }
 const notices=data.notices.filter(x=>x.lesson_type!=='TRIAL');
 let html=P.kpis([['预计待补组合',def.length,month+' 预计缺口'],['未结问题',open.length,'按问题单独跟踪'],['已优化待复测',ready.length,'按上线日期或版本筛选'],['待分配清单',s.basket.length,'计划要求条数']])+
 '<section class="card"><div class="row between"><div class="pills">'+titles.map(([id,t])=>btn(t,()=>{mode=id;q='';draw()},mode===id?'active':'')).join('')+'</div><div class="row">'+btn('＋ 登记问题',()=>form({},updated))+btn('待分配清单 →',()=>P.go('basket'),'primary')+'</div></div>'+
 '<div class="row" style="margin-top:12px"><label>补看月份　<input id="fixmonth" type="month" value="'+e(month)+'"></label>'+(mode!=='missing'?'<input id="fixfind" type="search" placeholder="Lesson ID、级别或问题" value="'+e(q)+'">'+btn('查询',()=>{q=el.querySelector('#fixfind').value.trim();draw()}):'')+'</div></section>';
 const filtered=queue.filter(({f})=>[f.level,f.lesson,f.issue,f.lesson_type].join(' ').toLowerCase().includes(q.toLowerCase()));
 if(['all','ready','open'].includes(mode)){
 const list=filtered.filter(({f})=>live(f)&&(mode==='all'||(mode==='ready')===(f.status===OPT)));
 html+='<section class="card"><div class="row between"><h3>问题复测</h3><span class="small muted">结果由管理员核查后登记</span></div>'+table(['级别 / Lesson ID','原问题与复测条件','状态','进展','操作'],list.map(({f})=>{
 const b={level:f.level,lesson_type:f.lesson_type,lesson:f.lesson,fixId:f.id,source:'复测',qty:1};
 const avail=free.filter(x=>accept(x,b)).length,track=s.tasks.filter(t=>t.fixIds?.includes(f.id)),last=track.at(-1);
 return [e(f.level)+' · <b>'+e(f.lesson)+'</b><div style="white-space:normal;max-width:145px;font-size:12px" class="muted">'+e(f.lesson_type)+'</div>','<div style="min-width:175px;max-width:295px;white-space:normal">'+e(f.issue)+'<div class="muted small">'+e(cond(f))+'</div></div>',badge(f.status,f.status===OPT?'good':'warn')+'<div class="small muted">'+e(f.priority)+' · '+e(f.since)+'</div>',last?btn('查看 '+track.length+' 节任务',()=>drawer('复测任务',table(['批次','Class ID','打分人','状态'],track.map(t=>[e(t.label),e(t.class_id),e(P.who(t.assigned_to)),e(({done:'已完成',pending:'待打分',started:'打分中',expired:'已失效',cancelled:'撤销'})[t.status])]))),'link tiny'):'<span class="small muted">'+(avail?'可选 '+avail+' 节':'等待新课')+'</span>','<div style="display:grid;gap:7px;justify-items:start">'+action(b)+btn('记录 / 核查',()=>form(f,updated),'link tiny')+(f.status!==OPT?btn('已优化',()=>form(f,updated,true),'link tiny'):'')+'</div>'];
 }),'没有匹配的待复测问题')+'</section>';
 }
 if(['all','missing'].includes(mode)){
 html+='<section class="card"><h3>正式课待补看</h3><p class="muted small" style="margin-bottom:12px">按下次固定批次发布时估算。现有固定任务若仍未完成将失效，未截止的追加任务保留。仅列已下发但未达标的组合。</p>'+
 table(['级别与课型（节课）','目标','已评','待评','失效','预计还差','可用','计划'],def.map(g=>{
 const b={level:g.level,lesson_type:g.lesson_type,qty:g.missing,source:'补看'},cnt=free.filter(x=>accept(x,b)).length;
 return [e(g.level)+' · '+e(g.lesson_type),g.goal,g.done.size,g.pending.size,g.expired.size,badge(g.missing+' 节','warn'),cnt,action(b)]}),'本月已下发的课型没有待补缺口')+'</section>';
 }
 if(mode==='history'){
 const events=filtered.flatMap(({f})=>(f.history||[]).map(h=>({f,h}))).sort((a,b)=>b.h.day.localeCompare(a.h.day));
 html+='<section class="card"><h3>核查与状态变更记录</h3>'+table(['记录日期','级别与课件','状态','关联课堂','核查依据',''],events.map(({f,h})=>[e(h.day),e(f.level+' · '+f.lesson),badge(h.status),h.scoreId?btn(h.classId,()=>P.detail(h.scoreId),'link'):'—','<div style="white-space:normal;min-width:165px;max-width:300px">'+e(h.note||f.issue)+'</div>',btn('更新',()=>form(f,updated))]))+'</section>';
 }
 if(mode==='all'||mode==='open')html+='<section class="card"><h3>建议复查的正式课</h3><p class="small muted" style="margin-bottom:10px">优先列出 P0 记录，再列近两个月至少两节课堂出现问题或低分原因的 Lesson ID。登记后由管理员确认是否复测。</p>'+table(['级别与课件','依据','问题摘要','操作'],notices.map(x=>[e(x.level+' · '+x.lesson),x.priority==='P0'?'P0':x.count+' 节','<div style="white-space:normal;max-width:450px">'+e(x.issue)+'</div>',btn('登记跟进',()=>form(x,updated))]))+'</section>';
 el.innerHTML=html;
 el.querySelectorAll('[data-do]').forEach(b=>b.onclick=actions[+b.dataset.do]);
 el.querySelector('#fixmonth').onchange=ev=>{if(/^\d{4}-\d\d$/.test(ev.target.value)){month=ev.target.value;draw()}};
 const inp=el.querySelector('#fixfind');if(inp)inp.onkeydown=ev=>{if(ev.key==='Enter'){q=inp.value.trim();draw()}};
 }
 draw()
};
})();

;
(function(){
'use strict';
const {e,badge,table,opts,kpis,who}=P, E=TQAEngine, X=TQAExport, A=TQAAssign;
const sum=a=>a.reduce((s,n)=>s+n,0), uniq=a=>[...new Set(a)], key=x=>x.level+'|'+x.lesson_type;
const source=b=>b.source==='补看'?'补看':b.lesson||b.fixId?'复测':'补看';
const meta=b=>b.level+' · '+b.lesson_type+(b.lesson?' · Lesson ID '+b.lesson:'');
const fix=b=>P.s.fixes.find(f=>f.id===b.fixId);
const filterBy=(d,kind='regular')=>kind!=='regular'?[]:P.s.basket.filter(b=>b.day===d);
// All assigned Class IDs are reserved, even when the assignment later expired.
P.assignmentExclusions=()=>new Set([...P.s.tasks.map(t=>t.class_id),...P.s.scores.map(r=>r.course.class_id),
 ...(P.s.archive||[]).map(r=>r.course?.class_id)].map(v=>String(v??'').trim().replace(/^0+/,'')));
const weeklyEpoch=()=>[...new Set(P.s.tasks.filter(t=>t.kind==='weekly').map(t=>t.batch_id))].sort().join('|');
function context(purpose='regular'){
 const ctx=P.ctx(), c={...ctx};
 // The current administrator may opt in to an assignment, without changing their comparison role.
 
 c.selfReviewId=P.isAdmin()?P.owner()?.user_id:null;
 c.members=ctx.members.filter(m=>P.isAssignee(m)&&!m.practice&&(m.role!=='admin'||m.user_id===c.selfReviewId))
  .sort((a,b)=>Number(a.user_id===c.selfReviewId)-Number(b.user_id===c.selfReviewId));
 // Prevent duplicate scoring and double-booking across all observation types.
 const taken=P.assignmentExclusions(),seen=new Set();
 c.pool=c.pool.filter(x=>{
  const id=String(x.class_id);
  if(taken.has(id)||seen.has(id)||!x.lesson_type||['topic','onboarding','课型待确认'].includes(String(x.lesson_type).trim().toLowerCase()))return false;
  seen.add(id);return true;
 });
 if(purpose==='test'){c.tasks=[];c.scores=[];c.fixes=[]}
 return c;
}
function fits(c,b){
 if(key(c)!==key(b)||b.lesson&&String(c.lesson)!==String(b.lesson))return false;
 const f=fix(b);
 if(b.fixId)return !!f&&E.fixEligible(c,f);
 if(b.version&&String(c.course_version)!==String(b.version))return false;
 return !b.fixedDate||c.completion_date>b.fixedDate||c.completion_date===b.fixedDate&&!!b.version;
}
function conditions(b){
 const f=fix(b)||b;
 return [f.version&&'版本 '+f.version,f.fixedDate&&(f.version?'自 ':'晚于 ')+f.fixedDate].filter(Boolean).join(' · ')||'按本批条件';
}
function planBasket(c,o,items){
 const groups=new Map(), specific=new Map(),pool=E.inspectPool(c,o).formal, deficit={...o.countryMin};
 const wants=items.map(b=>({b,rows:pool.filter(x=>fits(x,b))})).sort((a,b)=>a.rows.length-b.rows.length);
 const misses=[];
 for(const {b,rows} of wants){
  if(!Number.isInteger(+b.qty)||+b.qty<1||rows.length<b.qty)misses.push(meta(b)+' 需 '+b.qty+' 节，符合条件 '+rows.length+' 节。');
  if(!groups.has(key(b)))groups.set(key(b),{level:b.level,lesson_type:b.lesson_type,count:0});
  const g=groups.get(key(b));
  g.count=Math.max(g.count,+b.qty);
  if(!b.lesson)continue;
  const chosen=rows.filter(x=>specific.has(x.class_id));
  const rest=rows.filter(x=>!specific.has(x.class_id));
  const weight=x=>(deficit[x.country]>0?10000:0)+wants.filter(y=>y.b.lesson&&fits(x,y.b)).length*500+(o.newVersion?Number(x.course_version)||0:0)+(o.camera==='prefer'&&x.camera==='开'?120:0);
  while(chosen.length<b.qty&&rest.length){
   rest.sort((x,y)=>weight(y)-weight(x)||String(y.completed_at).localeCompare(String(x.completed_at)));
   const x=rest.shift();chosen.push(x);specific.set(x.class_id,x);
   if(deficit[x.country]>0)deficit[x.country]--;
  }
 }
 for(const [k,g] of groups)g.count=Math.max(g.count,[...specific.values()].filter(x=>key(x)===k).length);
 return {specific,groups:[...groups.values()],misses,count:sum([...groups.values()].map(g=>g.count))};
}
function allocate(c,o,items){
 const {specific,groups,misses,count}=planBasket(c,o,items);
 if(misses.length)throw Error(misses.join(' ')+' 请调整条件或待分配清单，未自动换课。');
 if(count>o.total-o.trialCount)throw Error('本批清单至少需要 '+count+' 节正式课，请调整正式课数量。');
 // Static engine reserves one slot per required lesson. Use unique in-memory keys
 // only for additional individual sessions, restoring actual courses before export.
 const required=new Set(o.requiredLessons), pinned=new Set(), mapped=new Map(), repeats=new Set();
 let serial=810000000000;
 const reservedIds=new Set(c.pool.map(x=>String(x.lesson)));
 for(const x of specific.values()){
  let id=String(x.lesson);
  if(pinned.has(id)){
   while(reservedIds.has(String(serial))||required.has(String(serial)))serial++;
   id=String(serial++);repeats.add(x.class_id);
  }
  required.add(id);pinned.add(String(x.lesson));mapped.set(x.class_id,{...x,lesson:id});
 }
 const subset=c.pool.filter(x=>!pinned.has(String(x.lesson))||specific.has(x.class_id)).map(x=>mapped.get(x.class_id)||x);
 const run={...o,requirements:[...o.requirements,...groups],requiredLessons:[...required]};
 const result=E.generate({...c,pool:subset},run);
 if(result.errors.length)throw Error(result.errors.join(' '));
 const a=result.assignments;
 for(const x of a){
  x.basketIds=[];
  if(specific.has(x.course.class_id)){
   x.course=specific.get(x.course.class_id);
   if(repeats.has(x.course.class_id))x.tags=x.tags.filter(t=>!['首次观察','近两月未看','新版本'].includes(t));
  }
  if(o.purpose==='test'){x.tags=['上线跟踪打分'];x.fixIds=[]}
 }
 for(const b of items.slice().sort((x,y)=>Number(!!y.lesson)-Number(!!x.lesson))){
  const picked=a.filter(x=>fits(x.course,b)).sort((x,y)=>y.basketIds.length-x.basketIds.length).slice(0,+b.qty);
  if(picked.length!==+b.qty)throw Error(meta(b)+' 未满足最低数量，请调整清单后重新生成。');
  for(const x of picked){
   x.basketIds.push(b.id);
   x.tags=uniq([source(b)==='补看'?'补看':'问题复测',...x.tags.filter(t=>t!=='常规覆盖')]);
   if(b.fixId)x.fixIds=uniq([...x.fixIds,b.fixId]);
  }
 }
 if(o.purpose==='test')result.warnings=result.warnings.filter(t=>!/复测|缺口|未达目标|未覆盖|补看/.test(t));
 return result;
}
const button=(id,text,cls='')=>`<button class="btn ${cls}" type="button" id="pa-${id}">${e(text)}</button>`;
const bname=b=>`<b>${e(b.level)} · ${e(b.lesson_type)}</b><div class="muted small">${e(b.lesson?'Lesson ID '+b.lesson:'自动选课')}　${e(conditions(b))}</div>`;
P.pages.basket=(el,op={})=>{
 const $=id=>el.querySelector('#pa-'+id), days=uniq(P.s.basket.map(x=>x.day)).sort();
 const day=op.day||days[0]||P.next, items=filterBy(day),c=context();
 const data=planBasket(c,{day},items);
 el.innerHTML=`<section class="card"><div class="row between"><h3>待分配清单</h3><div class="row">${button('more','继续挑选补看与复测')}${button('goto','进入智能分配 →','primary')}</div></div>
 <p class="muted small">按计划批次保留指定要求。生成草稿前可调整或撤回，同一课堂能同时满足补看和复测时只占一个名额。</p>
 <div class="row">${uniq([...days,day]).sort().map(d=>`<button class="btn ${day===d?'primary':''}" data-bday="${e(d)}">${e(d)} · ${filterBy(d).length} 项</button>`).join('')}</div></section>
 ${items.length?kpis([['指定要求',items.length+' 项'],['补看',sum(items.filter(b=>source(b)==='补看').map(x=>+x.qty))+' 节'],['复测',sum(items.filter(b=>source(b)==='复测').map(x=>+x.qty))+' 节'],['预计占用正式课',data.misses.length?'待补课源':data.count+' 节','合并重复要求']]):''}
 <section class="card">${table(['目的','课程与要求','所需 / 可选','草稿','操作'],items.map((b,i)=>{
  const n=E.inspectPool(c,{day}).formal.filter(x=>fits(x,b)).length;
  const p=P.s.plans.find(q=>q.id===b.planId);
  return [badge(source(b),source(b)==='复测'?'blue':'warn'),bname(b)+((fix(b)||b).issue?' <div class="ax-reason">'+e((fix(b)||b).issue)+'</div>':''),badge(b.qty+' / '+n+' 节',n>=b.qty?'good':'bad'),p?`<button class="link" data-link="${i}">查看草稿</button>`:'待生成',`<button class="link" data-edit="${i}">调整</button> <button class="link danger" data-remove="${i}">撤回</button>`]
 }),'本批暂无指定要求。可以先挑选补看和复测，或直接生成常规任务。')}
 ${data.misses.length?'<div class="warn">'+e(data.misses.join(' '))+'</div>':''}</section>`;
 $('more').onclick=()=>P.go('retest');$('goto').onclick=()=>P.go('assign',{day});
 el.querySelectorAll('[data-bday]').forEach(b=>b.onclick=()=>P.go('basket',{day:b.dataset.bday}));
 el.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>P.go('drafts',{planId:items[+b.dataset.link].planId}));
 el.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{
  const x=items[+b.dataset.remove];P.s.basket.splice(P.s.basket.indexOf(x),1);P.log('撤回清单 · '+meta(x));P.refresh();P.toast('已撤回，本批旧草稿需重新生成');
 });
 el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{
  const x=items[+b.dataset.edit],box=P.drawer('调整待分配要求',`<div class="stack">${bname(x)}<label class="field">计划批次<input id="ax-day" type="date" min="${P.today}" value="${e(x.day)}"></label><label class="field">指定节数<input id="ax-count" type="number" min="1" max="2000" value="${e(x.qty)}"></label><button id="ax-save" class="primary">保存调整</button></div>`);
  box.querySelector('#ax-save').onclick=()=>{const d=box.querySelector('#ax-day').value,n=+box.querySelector('#ax-count').value;
   if(!d||d<P.today||!Number.isInteger(n)||n<1||n>2000)return P.toast('请核对批次日期和指定数量');
   x.day=d;x.qty=n;delete x.planId;P.log('调整清单 · '+meta(x)+' · '+d+' · '+n+' 节');P.close();P.go('basket',{day:d});
  };
 });
};

const split=s=>String(s||'').trim().split(/[,，、;；\s]+/).filter(Boolean), levels=P.levels, U=TQA_TASK_UPGRADE;
function layoutOptions(c,n){
 const regular=c.members.filter(m=>m.user_id!==c.selfReviewId);
 const parts=regular.map((m,i)=>[4,2,1][i]||0),total=sum(parts);
 return parts.map((x,i)=>({user_id:regular[i].user_id,count:Math.floor(x*n/total)})).map((m,i,all)=>i===0?{...m,count:m.count+n-sum(all.map(x=>x.count))}:m);
}
P.pages.assign=(el,opts={})=>{
 let c=context();
 const day=opts.day||P.today;
 const def={mode:'count',amount:30,total:70,...P.s.defaults}, week=c.weekly[day]||{};
 const init={...def,...week};
 if(!init.reviewers?.length||!init.reviewers.some(r=>r.count&&c.members.some(m=>m.user_id===r.user_id)))init.reviewers=layoutOptions(c,init.total);
 const scheduled=typeof week.trialCount==='number', cc='';

 const formalGroups=uniq(c.pool.filter(x=>x.type==='正式课').map(x=>x.level+'|'+x.lesson_type)).sort();
 const vals=k=>uniq(c.pool.map(x=>x[k]).filter(Boolean)).sort();
 const input=(id,title,v='',type='text',attr='')=>`<label>${e(title)}<input id="pa-${id}" type="${type}" value="${e(v??'')}" ${attr}></label>`;
 const qty=(id,title,v='',attr='')=>input(id,title,v,'number','min="0" max="2000" step="1" '+attr);
 const select=(id,label,items,current)=>`<label>${e(label)}<select id="pa-${id}">${items.map(([k,v])=>`<option value="${e(k)}" ${k===current?'selected':''}>${e(v)}</option>`).join('')}</select></label>`;
 const list=(id,label,vs,settings)=>`<div><b>${label}</b><div class="tp-checks">${vs.map(v=>`<label><input type="checkbox" name="pa-${id}" value="${e(v)}" ${settings?.includes(v)?'checked':''}>${e(v)}</label>`).join('')||'—'}</div></div>`;
 const dl=new Date(day+'T00:00Z');dl.setUTCDate(dl.getUTCDate()+7);
 const recent=filterBy(day).length?{}:c.imports?.at(-1)||{};
 const invalid=!c.pool.length||!c.members.length;
 el.innerHTML=`<div class="ax-form"><section class="card ax-top"><div class="row between"><h3>本批已指定</h3><button class="link" id="pa-basket">查看待分配清单 →</button></div><div id="pa-bodies"></div></section><div class="card tp-card"><div class="row tp-row"><h3>本次看课安排</h3><span class="tp-badge">只生成草稿，须在批次当天另行确认发布</span></div>
 ${invalid?'<p class="tp-warn">'+(!c.pool.length?'请先在「完课池」导入抽样表。':'当前没有可分配的打分人。')+'</p>':''}
 <details><summary>用一句话填入常用配额</summary><div class="row tp-row"><input id="pa-text" style="flex:1;min-width:200px" placeholder="共70节，${e(c.members[0]?.name||"甲")}40节，${e(c.members[1]?.name||"乙")}30节，体验课60%，复测5节"><button id="pa-recognize" class="btn tp-btn" type="button">填入表单</button></div>
 <div id="pa-hint" class="muted small tp-note">支持姓名与课量、总量、体验课占比或节数和复测量。国家、时间、课型等请在下方选择。</div></details>
 <div class="tp-grid">${select('purpose','看课类型',[['regular','常规看课'],['test','上线跟踪打分']],opts.purpose||'regular')}${input('day','批次日期 · 北京时间',day,'date')}${select('kind','发布类型',[['weekly','每周固定'],['extra','临时追加']],'weekly')}${qty('total','任务总量',init.total)}${input('due','追加截止时间 · 北京时间',dl.toISOString().slice(0,10)+'T14:00','datetime-local')}</div>
 <div class="tp-grid">${c.members.map((m,i)=>qty('review'+i,(m.name||m.email)+(m.user_id===c.selfReviewId?'（本人）':''),init.reviewers?.find(r=>r.user_id===m.user_id)?.count||0)).join('')}</div>
 <div class="row tp-row">${select('split','体验课分配',[['auto','按筛后可选比例'],['percent','指定占比 %'],['count','指定节数']],scheduled?'count':def.mode||'auto')}
 ${input('amount','体验课占比或节数',scheduled?week.trialCount:def.amount??60,'number','min="0" step="any"')}
 ${qty('retest','正式课复测参考量','','placeholder="默认 20%"')}<strong id="pa-stat"></strong></div>
 <div class="tp-tip" id="pa-pool"></div></div>
 <div class="card tp-card"><h3>筛选条件</h3>
 <p class="muted small tp-note">日期以北京时间为准。默认取最近导入的日期范围，定向复查和补看默认在全池查找。清空日期可扩大范围。限定到时分会排除边界日缺少时间的课堂。</p>
 <div class="tp-grid">${input('from','最早完课（含）',recent.first||'','date')}${input('fromTime','起始时间（可空）','','time')}${input('to','最晚完课（含）',recent.last||'','date')}${input('toTime','结束时间（可空）','','time')}</div>
 <div class="tp-grid">${input('must','必选 Lesson ID',opts.lesson||'','text','placeholder="多个用逗号隔开"')}${input('except','排除 Lesson ID')}${select('camera','摄像头',[['','不限'],['开','仅开启'],['未开','仅关闭'],['prefer','优先开启']],def.camera)}
 <label class="tp-inline"><input type="checkbox" id="pa-new" ${def.newVersion?'checked':''}>优先同一课的高版本号</label></div>
 <details class="tp-fold"><summary>国家、版本与老师 · 不勾选表示不限</summary>
 ${list('countries','只选以下国家或地区',vals('country'),def.countries)}
 <div class="tp-grid">${input('exclude','排除国家代码',def.excludeCountries?.join(','))}${input('countryMin','各国最低节数','','text','placeholder="HK=5, VN=3"')}</div>
 ${list('versions','课程版本号',vals('course_version'),def.versions)}${list('teachers','老师',vals('teacher'),def.teachers)}</details>
 <details class="tp-fold" ${cc?'open':''}><summary>正式课类型与最低课量</summary><p class="muted small tp-note">勾选后仅从选中的级别与课型中选。只填写最低节数则允许补入其他课型。全部留空时执行月度计划。</p>
 <div class="tp-grid">${levels.map(l=>`<div class="tp-sub"><b>${l}</b>${formalGroups.map((g,i)=>{const [level,t]=g.split('|'); if(l!==level)return '';return `<div class="tp-type"><label><input id="pa-type${i}" type="checkbox">${e(t)}</label><input type="number" min="0" aria-label="${e(g)} 最低课量" placeholder="最低" id="pa-min${i}" value="${cc===t&&opts.level===l?'1':''}"></div>`}).join('')}</div>`).join('')}</div></details>
 <details class="tp-fold"><summary>指定 Lv1–Lv6 分配节数</summary>
 ${['trial','formal'].map((k,j)=>`<h4>${j?'正式课 · 默认按覆盖目标':'体验课 · 默认逐级递减'}</h4><div class="tp-six">${levels.map((v,i)=>qty(k+i,v)).join('')}</div>`).join('')}<p class="muted small tp-note">同一行全空即为自动。填入后该行空白按 0 处理。</p></details>
 <div class="row tp-row"><button id="pa-create" class="btn tp-btn primary" ${invalid?'disabled':''}>生成草稿并核对 →</button><button id="pa-default" class="btn tp-btn">保存常用条件</button>
 <button id="pa-clear" class="btn tp-btn">清除常用条件</button></div><div id="pa-info" role="status"></div></div>
 <div id="pa-result"></div>
 </div>`;
 const $=s=>el.querySelector('#pa-'+s),v=s=>$(s).value.trim(),checked=k=>[...el.querySelectorAll('[name="pa-'+k+'"]')].filter(q=>q.checked).map(q=>q.value);
 const status=m=>{$('info').className='warn';$('info').textContent=m};
 const fields=['trial','formal'];
 function get(){
  const o={purpose:v('purpose'),kind:v('kind'),day:v('day'),total:+v('total'),target:c.target,reviewers:c.members.map((m,i)=>({user_id:m.user_id,count:+v('review'+i)})).filter(q=>q.count!==0),
   countries:checked('countries'),teachers:checked('teachers'),versions:checked('versions'),camera:v('camera'),newVersion:$('new').checked,
   excludeCountries:split(v('exclude')),requiredLessons:split(v('must')),excludeLessons:split(v('except')),requirements:[],regularTypes:[],fixId:opts.fixId||''};
  for(const k of ['from','to'])o[k]=v(k)+(v(k+'Time')?' '+v(k+'Time'):'');
  fields.forEach(k=>{const a=levels.map((_,i)=>v(k+i));o[k+'Levels']=a.some(Boolean)?a.map(Number):null});
  formalGroups.forEach((g,i)=>{
   const [level,lesson_type]=g.split('|');if($('type'+i).checked)o.regularTypes.push(g);
   if(v('min'+i))o.requirements.push({level,lesson_type,count:+v('min'+i)});
  });
  c=context(o.purpose);const data=E.inspectPool(c,o),t=data.trial.length,f=data.formal.length,pct=t+f?t/(t+f):0;
  const mode=v('split'),num=+v('amount');
  o.trialCount=mode==='count'?num:Math.round(o.total*(mode==='percent'?num/100:pct));
  if(v('retest')!=='')o.retestCount=+v('retest');
  $('amount').disabled=mode==='auto';$('due').disabled=o.kind!=='extra';
  const assigned=o.reviewers.reduce((n,r)=>n+r.count,0);
  $('stat').textContent='已分 '+assigned+' / '+o.total+'　'+(o.total===assigned?'✓':'请核对配额');
  $('pool').textContent='可选体验课 '+t+' 节、正式课 '+f+' 节　·　体验课占 '+(100*pct).toFixed(1)+'%　｜　本批体验课 '+o.trialCount+' 节、正式课 '+(o.total-o.trialCount)+' 节。';

  const test=o.purpose==='test',items=filterBy(o.day,o.purpose), formal=o.total-o.trialCount, spec=planBasket(c,o,items);
  $('retest').disabled=test;
  if(test)o.retestCount=0;
  $('bodies').innerHTML=test?'<div class="warn">上线跟踪打分单列工作量和分数，不计入常规覆盖或常规复测。若不希望全员旧周任务失效，请选择「临时追加」。</div>':
  items.length?`<div class="row"><b>${e(o.day)}</b>${badge(items.length+' 项','blue')}${spec.misses.length?badge('请核对课源','warn'):badge('指定占用 '+spec.count+' / '+formal+' 节正式课',spec.count>formal?'bad':'good')}${spec.misses.length?'':`<span class="small muted">待自动安排 ${Math.max(0,formal-spec.count)} 节正式课</span>`}</div>
  <div class="ax-summary">${items.map(b=>`<div>${badge(source(b),source(b)==='复测'?'blue':'warn')}<span>${bname(b)}</span><b>${e(b.qty)} 节</b></div>`).join('')}</div>${spec.misses.length?'<div class="warn">'+e(spec.misses.join(' '))+'</div>':''}`:
  `<div class="small muted">${e(o.day)} 尚无指定要求，按本批条件自动选课。${P.s.basket.length?'其他日期有 '+P.s.basket.length+' 项待安排。':''}</div>`;
  return o;
 }
 $('basket').onclick=()=>P.go('basket',{day:v('day')});
 $('recognize').onclick=()=>{
  const o=A.parameters(v('text'),c.members);
  if(o.total)$('total').value=o.total;
  if(o.reviewers)c.members.forEach((m,i)=>$('review'+i).value=o.reviewers.find(r=>r.user_id===m.user_id)?.count||0);
  if(o.kind)$('kind').value=o.kind;
  if(o.trialCount!=null||o.percent!=null){$('split').value=o.trialCount!=null?'count':'percent';$('amount').value=o.trialCount??o.percent;levels.forEach((l,i)=>$('trial'+i).value=o.trialLevels?.[i]??'')}
  if(o.retestCount!=null)$('retest').value=o.retestCount;
  $('hint').textContent='已识别 '+(o.reviewers?.length||0)+' 位打分人。只更新已识别的常用配额，请核对下方条件。';get();
 };
 el.querySelectorAll('input,select').forEach(q=>{q.onchange=get});
 $('day').onchange=()=>{
  const d=v('day');if(!d)return;
  const next=new Date(d+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+7);
  $('due').value=next.toISOString().slice(0,10)+'T14:00';
  const w=P.s.weekly[d];
  if(w){
   $('total').value=w.total;$('split').value='count';$('amount').value=w.trialCount;
   const set=w.reviewers?.length?w.reviewers:layoutOptions(c,w.total);
   c.members.forEach((m,i)=>$('review'+i).value=set.find(a=>a.user_id===m.user_id)?.count||0);
  }
  get();
 };
 $('default').onclick=async()=>{if(!P.isAdmin())return;
  const {total,reviewers,camera,newVersion,countries,versions,teachers,excludeCountries}=get();
  if(!Number.isInteger(total)||total<1||reviewers.some(x=>!Number.isInteger(x.count)||x.count<0)||sum(reviewers.map(x=>x.count))!==total)return P.toast('请先核对总量与个人任务数');
  P.s.defaults={total,reviewers,camera,newVersion,countries,versions,teachers,excludeCountries,mode:v('split'),amount:v('amount')};
  P.toast(await P.persist()?'已保存配额、比例及筛选偏好':'保存未确认，请刷新后核对。');
 };
 $('clear').onclick=async()=>{if(!P.isAdmin())return;P.s.defaults={};if(!await P.persist())return P.toast('重置未确认，请刷新核对。');P.go('assign',{day:v('day')})};
 $('create').onclick=async()=>{if(!P.isAdmin()||$('create').disabled)return;const session=P.owner()?.user_id;
  const btn=$('create');btn.disabled=true;$('info').textContent='';$('info').className='';
  try{
   const o=get();if(v('split')!=='auto'&&(!v('amount')||+v('amount')<0||v('split')==='percent'&&+v('amount')>100))throw Error('请核对体验课数量或占比。');
   if(!o.day||o.day<P.today)throw Error('请将批次日期设为今天或之后。');
   if(o.kind==='extra'&&(!U.parseDeadline(v('due'))||v('due')<=o.day+'T00:00'||Date.parse(U.parseDeadline(v('due')))<=Date.now()))throw Error('请设置晚于当前时间且不早于批次日期的截止时间。');
   o.countryMin={};
   for(const item of split(v('countryMin'))){
    const pair=item.match(/^([A-Za-z]{2,4})[=:：](\d+)$/);
    if(!pair)throw Error('请按 HK=5, VN=3 填写国家最低节数');
    o.countryMin[pair[1].toUpperCase()]=+pair[2];
   }
   if(o.purpose==='regular'){
    const month=o.day.slice(0,7),cal=TQACalendar.schedule({...P.ctx(),reservedClassIds:P.assignmentExclusions(),month,prev:TQAPlanData.monthShift(month)});
    o.scheduledKeys=cal.rounds.find(r=>r.day===o.day)?.items.map(x=>x.key)||[];
   }
   const items=filterBy(o.day,o.purpose), result=allocate(c,o,items);
   let seq=1;
   const label=()=>o.day+' 看课任务'+(o.kind==='weekly'?'':' · 追加')+(seq>1?' · '+String(seq).padStart(2,'0'):'');
   while(P.s.plans.some(p=>p.day===o.day&&p.seq===seq)||P.s.tasks.some(t=>t.label===label()))seq++;
   const p={id:P.uid(),weeklyEpoch:weeklyEpoch(),day:o.day,label:label(),purpose:o.purpose,kind:o.kind,due:v('due'),seq,options:o,assignments:result.assignments,warnings:result.warnings,basket:items.map(({planId,...item})=>({...item}))};
   A.adjudicate(c,p);P.s.plans.push(p);items.forEach(x=>x.planId=p.id);
   if(!await P.persist()){
    if(P.s.plans.includes(p)){
     P.s.plans.splice(P.s.plans.indexOf(p),1);
     items.forEach(i=>{if(i.planId===p.id)delete i.planId});
    }
    throw Error('草稿保存未确认，请刷新核对后重试。')
   }
   if(!P.isAdmin()||P.owner()?.user_id!==session)return;
   P.log('已生成分配方案 · '+p.label+' · '+p.assignments.length+' 节');P.go('drafts',{planId:p.id});P.toast('草稿已校验，尚未下发');
  }catch(err){status(err.message)}finally{btn.disabled=false}
 };
 get();
};
function check(p){
 if(!P.isAdmin()||!P.s.plans.includes(p)||p.batchId)throw Error('只有管理员可下发尚未发布的草稿。');
 if(p.kind==='weekly'&&p.weeklyEpoch!==weeklyEpoch())throw Error('已有新的固定批次，需核对当前任务并重新生成。');
 if(p.kind==='extra'&&(!U.parseDeadline(p.due)||p.due<=p.day+'T00:00'||Date.parse(U.parseDeadline(p.due))<=Date.now()))throw Error('追加任务截止时间须晚于本批下发时间。');
 if(p.day<P.today)throw Error('批次日期已过，请选择今天或之后的日期重新生成。');
 const current=filterBy(p.day,p.purpose);
 if(current.length!==p.basket.length||p.basket.some(b=>!current.some(x=>x.id===b.id&&x.qty===b.qty&&meta(x)===meta(b)&&x.fixId===b.fixId&&x.version===b.version&&x.fixedDate===b.fixedDate)))throw Error('待分配清单有变，请重新生成本批草稿。');
 const ctx=context(p.purpose),available=new Set(ctx.pool.map(r=>r.class_id));
 if(p.assignments.some(x=>!available.has(x.course.class_id)))throw Error('部分课堂已分配、打分或不在完课池，需重新生成。');
 if(p.basket.some(b=>p.assignments.filter(x=>x.basketIds.includes(b.id)&&fits(x.course,b)).length<+b.qty))throw Error('复测条件已调整，需重新生成。');
 if(P.s.tasks.some(t=>t.label===p.label))throw Error('已有同名批次，请先核对。');
 if(p.kind==='weekly'&&P.s.tasks.some(t=>t.kind==='weekly'&&TQAPlanData.day(t.published_at)>p.day))throw Error('已有更新日期的固定批次，请调整日期或选择临时追加。');
 if(!['regular','test'].includes(p.purpose)||!['extra','weekly'].includes(p.kind)||p.label!==p.day+' 看课任务'+(p.kind==='weekly'?'':' · 追加')+(p.seq>1?' · '+String(p.seq).padStart(2,'0'):''))throw Error('请核对批次信息并重新生成');
 return A.adjudicate(ctx,p);
}
let publishing=false;
const uncertain=new Set();
function validatedDraft(p,uid){
 if(!uid||!P.isAdmin()||P.owner()?.user_id!==uid)throw Error('会话已变化，请刷新后重新核对。');
 if(uncertain.has(p.id))throw Error('此前的发布结果待核实，请刷新并检查下发记录，避免重复发布。');
 if(p.day!==TQAPlanData.day(new Date()))throw Error('只能在批次当天确认发布，以北京时间为准。');
 return check(p)
}
function checkPreview(result,params){
 if(!result||result.count!==params.p_rows.length||!Number.isInteger(result.weekly_expiring)||result.weekly_expiring<0||
   !('current_weekly_batch' in result)||result.current_weekly_batch!==null&&typeof result.current_weekly_batch!=='string')throw Error('平台预检结果不完整，请刷新后重试。');
 if(params.p_kind==='weekly'&&result.current_weekly_batch&&!P.s.tasks.some(t=>t.kind==='weekly'&&t.batch_id===result.current_weekly_batch))throw Error('固定批次有变化，请刷新核对后重新生成。');
}
async function preflight(p,trigger){
 if(publishing||trigger.disabled||!P.isAdmin())return;
 publishing=true;trigger.disabled=true;
 try{
  const uid=P.owner()?.user_id,tracking=p.purpose==='test',params=validatedDraft(p,uid);
  const snapshot=JSON.stringify(params);
  function unchanged(){
   if(snapshot!==JSON.stringify(validatedDraft(p,uid))||tracking!==(p.purpose==='test'))throw Error('草稿已变化，请重新检查并发布。')
  }
  if(!await P.persist())throw Error('草稿未确认保存，请刷新核对。');
  if(trigger.isConnected===false)return;
  unchanged();
  const first=await P.previewBatch(params);
  if(trigger.isConnected===false)return;
  unchanged();checkPreview(first,params);
  const impact='旧固定批次将失效 '+first.weekly_expiring+' 节未完成任务。'+(p.kind==='weekly'?'所有打分者的上一固定批次已提交记录将转为只读。':'追加任务独立到期，不影响当前固定批次。截止时间为 '+e(p.due.replace('T',' '))+'（北京时间）。');
  const rows=params.p_rows;
  const box=P.drawer('确认发布','<div class="stack"><h3>'+e(p.label)+'</h3><p>'+(p.kind==='weekly'?'每周固定':'临时追加')+' · 共 '+rows.length+' 节课 · '+e(P.kinds[p.purpose])+'</p>'+
   table(['打分人','体验课','正式课','合计'],uniq(rows.map(x=>x.assigned_to)).map(id=>{
    const all=rows.filter(x=>x.assigned_to===id),trial=all.filter(x=>x.course.type==='体验课').length;
    return [e(who(id)),trial,all.length-trial,all.length+' 节课']
   }))+'<div class="warn">'+impact+'<br>确认后将立即向以上打分者下发任务。</div>'+
   '<div class="row">'+button('cancel','取消')+button('confirm','确认发布','primary')+'</div></div>');
  const cancel=box.querySelector('#pa-cancel'),send=box.querySelector('#pa-confirm');
  cancel.onclick=()=>{if(!publishing)P.close()};
  send.onclick=async()=>{
   if(publishing||send.disabled||send.isConnected===false)return;
   publishing=send.disabled=cancel.disabled=true;
   let sent=false,accepted=false;
   try{
    unchanged();
    const second=await P.previewBatch(params);
    if(send.isConnected===false||trigger.isConnected===false||document.getElementById('veil')?.hidden)return;
    unchanged();checkPreview(second,params);
    if(second.weekly_expiring!==first.weekly_expiring||second.current_weekly_batch!==first.current_weekly_batch)throw Error('旧批次或失效数发生变化，请重新预检并确认。');
    sent=true;
    const result=await P.publishBatch({...params,p_expected_weekly:first.current_weekly_batch},tracking);
    if(!result?.batch_id||result.count!==rows.length||!Number.isInteger(result.weekly_expired))throw Error('发布结果不完整');
    accepted=true;
    if(!P.isAdmin()||P.owner()?.user_id!==uid)return;
    p.batchId=result.batch_id;p.publishedCount=result.count;
    P.s.basket=P.s.basket.filter(b=>!p.basket.some(x=>x.id===b.id));
    P.log('发布 '+p.label+' · '+result.count+' 节，旧任务失效 '+result.weekly_expired+' 节');
    const saved=await P.persist();
    if(!P.isAdmin()||P.owner()?.user_id!==uid)return;
    if(send.isConnected!==false)P.close();
    const refreshed=await P.refreshData(['taskData','tracking']);
    if(!P.isAdmin()||P.owner()?.user_id!==uid)return;
    if(refreshed===false)throw Error('未刷新');
    P.go('tasks',{batch:p.batchId});
    P.toast(saved?'已下发 '+result.count+' 节，旧任务失效 '+result.weekly_expired+' 节。':'任务已发布，草稿状态保存未确认，请刷新核对，勿重复下发。');
   }catch(err){
    if(sent&&!accepted)uncertain.add(p.id);
    if(!P.isAdmin()||P.owner()?.user_id!==uid)return;
    if(send.isConnected!==false)P.close();
    P.toast(accepted?'任务已发布，请刷新核对下发记录，勿重复下发。':sent?'发布结果待核实，请刷新并检查下发记录，勿重复下发。'+(err?.message||''):err?.message||'校验失败，请重试。')
   }finally{publishing=false}
  }
 }catch(err){P.toast(err?.message||'预检失败，草稿已保留。')}
 finally{publishing=false;trigger.disabled=false}
}

P.pages.drafts=(el,op={})=>{
 const plans=P.s.plans.slice().reverse(),p=plans.find(x=>x.id===op.planId)||plans[0];
 const $=id=>el.querySelector('#pa-'+id);
 const head=`<section class="card"><div class="row between">${p?`<label class="field">已保存的方案 · ${plans.length} 份<select id="pa-open">${opts(plans.map(q=>[q.id,q.label+' · '+P.kinds[q.purpose]+' · '+q.assignments.length+' 节 · '+(q.batchId?'已发布':'草稿')]),p.id)}</select></label>`:'<h3>尚未生成方案</h3>'}${button('new','新建分配方案','ghost')}</div></section>`;
 if(!p){el.innerHTML=head+'<div class="card empty">先在智能分配中核对配额并生成草稿，再回到这里核对每堂课、导出 Excel 或检查并发布。</div>';$('new').onclick=()=>P.go('assign');return}
 const a=p.assignments,raters=uniq(a.map(x=>x.assigned_to)),formal=a.filter(x=>x.course.type==='正式课'),pinned=a.filter(x=>x.basketIds.length);
 const summary=raters.map(id=>{
  const rows=a.filter(x=>x.assigned_to===id),t=rows.filter(x=>x.course.type==='体验课').length;
  return [e(who(id)),rows.length,t,rows.length-t,...levels.map(l=>rows.filter(x=>x.course.level===l).length)];
 });
 let blocked='';
 if(!p.batchId)try{check(p)}catch(err){blocked=err.message}
 el.innerHTML=head+`<section class="card ax-draft"><div class="row between"><div class="row"><h3>${e(p.label)}</h3>${badge(p.batchId?'已发布':blocked?'需重新生成':'已校验 · 草稿',p.batchId?'good':blocked?'warn':'blue')}</div>
 <span class="small muted">${p.kind==='weekly'?'每周固定':'临时追加 · 截止 '+e(p.due.replace('T',' '))}</span></div>
 ${blocked?'<div class="warn">'+e(blocked)+'</div>':''}
 <div class="row">${p.batchId?button('batch','查看本批任务 →','primary'):blocked?button('redo','返回智能分配','primary'):button('publish','检查并发布','primary')}
 ${button('file','下载任务导入表')}${button('review','下载管理员规划表')}</div>
 <div class="muted small">任务导入表含 12 列。管理员规划表仅供内部核对。上线跟踪打分请在此页面直接发布，以便自动单列。</div></section>
 ${kpis([['本批任务',a.length+' 节课'],['体验课',a.length-formal.length+' 节课'],['正式课',formal.length+' 节课',uniq(formal.map(x=>x.course.lesson)).length+' 个 Lesson ID'],['已指定',pinned.length+' 节','清单中的 '+p.basket.length+' 项要求']])}
 ${p.basket.length?`<section class="card"><h3>清单落实情况</h3>${table(['目的','原始要求','匹配的 Class ID 与打分人','匹配量'],p.basket.map(b=>{
  const rows=pinned.filter(x=>x.basketIds.includes(b.id));
  return [badge(source(b),source(b)==='复测'?'blue':'warn'),bname(b),rows.map(x=>`<button class="link" data-axclass="${e(x.course.class_id)}">${e(x.course.class_id)} · ${e(who(x.assigned_to))}</button>`).join('<br>'),badge(rows.length+' / '+b.qty,'good')];
 }))}</section>`:''}
 <section class="card"><h3>打分人分布</h3>${table(['打分人','合计','体验课','正式课',...levels],summary)}
 ${p.warnings?.length?`<details class="ax-alert"><summary>查看 ${p.warnings.length} 条筛选提示</summary>${p.warnings.map(x=>'<p>'+e(x)+'</p>').join('')}</details>`:''}</section>
 <section class="card"><div class="row between"><h3>逐课核对</h3><div class="row"><select id="pa-rater" aria-label="筛选打分人">${opts([['','全部打分人'],...raters.map(r=>[r,who(r)])],'')}</select>
 <select id="pa-group" aria-label="筛选任务目的">${opts([['','全部课程'],'体验课','正式课','清单指定','补看','问题复测'],'')}</select>
 <input id="pa-query" type="search" placeholder="Lesson ID / Class ID / 课型" aria-label="搜索课堂"></div></div>
 <div id="pa-list"></div></section>`;
 $('new').onclick=()=>P.go('assign');
 $('open').onchange=()=>P.go('drafts',{planId:$('open').value});
 if(p.batchId)$('batch').onclick=()=>P.go('tasks',{batch:p.batchId});
 else if(blocked)$('redo').onclick=()=>P.go('assign',{day:p.day,purpose:p.purpose});
 else {
  const trigger=$('publish');
  if(p.day!==TQAPlanData.day(new Date())){trigger.disabled=true;trigger.textContent='批次当天可发布'}
  else trigger.onclick=()=>preflight(p,trigger);
 }
 for(const [id,mode] of [['file','import'],['review','plan']])$(id).onclick=()=>{
  try{if(!P.isAdmin())return;if(!p.batchId)check(p);const c=context(p.purpose),file=X.download(c,p,mode);P.toast('已生成 '+file)}catch(err){P.toast(err.message)}
 };
 function inspect(id){
  const x=a.find(x=>x.course.class_id===id),r=x.course;
  const match=p.basket.filter(b=>x.basketIds.includes(b.id));
  const choices=a.filter(y=>y.assigned_to!==x.assigned_to&&r.type===y.course.type);
  const box=P.drawer('课堂 '+id,`<div class="stack">
  ${table(['项目','本次安排'],[['打分人',who(x.assigned_to)],['课型',r.level+' · '+r.lesson_type],['Lesson ID',r.lesson],['完课时间',r.completed_at||r.completion_date],['国家 / 地区',r.country],['版本',r.course_version],['老师',r.teacher],['目的',x.tags.join('、')]].map(([k,v])=>[k,e(v)]))}
  <div class="row">${button('replay','查看回放','tiny')}<span class="small muted">新标签页打开回放</span></div>
  ${match.map(b=>`<div class="note"><b>${source(b)} · ${e(conditions(b))}</b><p>${e(b.issue||meta(b))}</p></div>`).join('')}
  ${!p.batchId&&!blocked&&choices.length?`<label class="field">与另一位打分人交换同类课堂<select id="ax-partner">${opts(choices.map((y,i)=>[String(i),who(y.assigned_to)+' · '+y.course.level+' · '+y.course.lesson_type+' · '+y.course.class_id]),'0')}</select></label>
  <p class="muted small">交换仅调整打分人，保留每人体验课与正式课的课量。</p>${button('swap','交换打分人','primary')}`:''}</div>`,p.label);
  box.querySelector('#pa-replay').onclick=()=>P.replay(r);
  const swap=box.querySelector('#pa-swap');if(swap)swap.onclick=()=>{
   const y=choices[+box.querySelector('#ax-partner').value];
   [x.assigned_to,y.assigned_to]=[y.assigned_to,x.assigned_to];P.log('调整草稿 · 交换课堂 '+id+' 与 '+y.course.class_id+' 的打分人');P.close();P.refresh();P.toast('已更新两节课的打分人');
  };
 }
 el.querySelectorAll('[data-axclass]').forEach(b=>b.onclick=()=>inspect(b.dataset.axclass));
 function show(){
  const uid=$('rater').value,g=$('group').value,q=$('query').value.trim().toLowerCase();
  const list=a.filter(x=>(!uid||x.assigned_to===uid)&&(!g||(g==='清单指定'?x.basketIds.length:x.course.type===g||x.tags.includes(g)))&&[x.course.class_id,x.course.lesson,x.course.lesson_type].some(t=>String(t).toLowerCase().includes(q)));
  $('list').innerHTML=`<p class="muted small">共 ${list.length} 节 · 点击 Class ID 查看要求${p.batchId||blocked?'':'或交换打分人'}</p>`+
   table(['打分人','级别与课型','Lesson ID','Class ID','完课日期','版本','国家 / 地区','分配目的'],list.map(x=>{
    const r=x.course;
    return [e(who(x.assigned_to)),e(r.level)+'<div class="small muted">'+e(r.lesson_type)+'</div>',e(r.lesson),`<button class="link" data-viewclass="${e(r.class_id)}">${e(r.class_id)}</button>`,e(r.completion_date),e(r.course_version),e(r.country),'<div class="ax-tags">'+x.tags.map(t=>badge(t,t==='补看'?'warn':t.includes('复测')?'blue':'')).join(' ')+'</div>'];
   }),'未找到符合条件的课堂');
  $('list').querySelectorAll('[data-viewclass]').forEach(b=>b.onclick=()=>inspect(b.dataset.viewclass));
 }
 $('query').oninput=$('group').onchange=$('rater').onchange=show;show();
};
})();
