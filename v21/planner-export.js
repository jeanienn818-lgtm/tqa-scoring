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
      if (!/^https?:\/\/[^\s]+$/i.test(c.url || '')) fail('回放链接无效');
      const reviewer = byId.get(id);
      const email = clean(reviewer?.email);
      if (!/^[^\s@]+@[^\s@]+$/.test(email) || reviewer.active === false ||
          (reviewer.compare_role && reviewer.compare_role !== 'regular')) fail('请检查打分者邮箱与账号状态');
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
      ['计划发布日期',plan.day,'本文件用于管理员核对，实际下发以平台发布记录为准。'],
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
      [['任务导入',importRows(ctx,plan),[16,38,11,15,17,19,16,12,15,21,64,35],3]];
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
  function download(ctx,plan,mode='import') {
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
