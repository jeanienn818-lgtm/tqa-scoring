#!/usr/bin/env python3
"""Browser-level importer test. Optional CLI args: the four real XLSX files.
No network, uploads or database actions. Requires playwright and local Chromium.
"""
from pathlib import Path
import argparse, json, shutil
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('files',nargs='*',type=Path);args=p.parse_args()
with sync_playwright() as pw:
    exe=shutil.which('chromium') or shutil.which('chromium-browser')
    browser=pw.chromium.launch(executable_path=exe,headless=True,args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('<input type="file" id="f">')
    page.add_script_tag(path=str(HERE/'task-upgrade.js'))
    # Check importer and validation with synthetic, non-personal test records.
    result=page.evaluate('''() => {
      const u=TQA_TASK_UPGRADE,m=[{user_id:'test-1',name:'Tester',email:'tester@example.test',active:true,compare_role:'regular'}];
      const rows=[['完课日期','课程类型','级别','Lesson ID','课程版本号','Class ID','老师','国家','完课状态','摄像头是否打开','回放链接','打分者邮箱'],['2026-12-04 12:00:01','TRIAL','Lv1','11','4','123','T','VN','已完课','是','https://example.test/replay','tester@example.test'],['2026-12-03','grammar','Lv3','22','1','456','T','TH','完课','否','https://example.test/replay','tester@example.test']];
      const a=u.parseRows(rows,m);
      const valid=(s,e)=>{const sec=v=>v.split(':').map(Number).reduce((n,x)=>n*60+x,0);return /^\\d{1,2}:[0-5]\\d$/.test(s)&&/^\\d{1,2}:[0-5]\\d$/.test(e)&&sec(e)>sec(s)};
      const good=u.cleanHighlights([{start:'03:10',end:'03:30',text:'Example'},{start:'',end:'',text:''}],valid);
      let rejected=false;try{u.cleanHighlights([{start:'03:30',end:'03:10',text:'x'}],valid)}catch(e){rejected=true;}
      return {mapping:a.every(r=>r.assigned_to==='test-1'&&!r.errors.length),trial:a[0].course.type==='体验课',grammar:a[1].course.lesson_type==='grammar',dups:u.validateDraft([...a,a[0]]).filter(e=>e.includes('duplicate Class ID')).length===2,deadline:u.parseDeadline('2026-12-11T20:00')==='2026-12-11T12:00:00.000Z',highlights:good.length===1&&rejected,invalidDate:u.dateOnly('2026-02-30')==='',csv:u.parseCSV('a,b\\r\\n"c,d",e')[1][0]==='c,d'};
    }''')
    print('Synthetic tests:',json.dumps(result,ensure_ascii=False));assert all(result.values())
    counts=[];ids=set();types={};levels={}
    for i,f in enumerate(args.files):
        page.locator('#f').set_input_files(str(f))
        r=page.evaluate('''async i=>{const u=TQA_TASK_UPGRADE;const sheets=await u.readFile(document.querySelector('#f').files[0]);const m=[{user_id:'test-'+i,name:'Reviewer '+i,email:'reviewer'+i+'@example.test',active:true,compare_role:'regular'}];const rows=sheets.flatMap(s=>u.parseRows(s.rows,m,m[0].user_id,s.date1904));return {n:rows.length,errors:u.validateDraft(rows).filter(x=>x.length).length,rows:rows.map(x=>({id:x.course.class_id,type:x.course.type,level:x.course.level,lesson_type:x.course.lesson_type}))};}''',i)
        assert r['errors']==0, f'Import validation errors: {f.name}: {r["errors"]}'
        counts.append(r['n']);print(f.name,r['n'],'rows; 0 validation errors')
        for row in r['rows']:
            assert row['id'] not in ids,'Duplicate Class ID';ids.add(row['id']);types[row['type']]=types.get(row['type'],0)+1;levels[row['level']]=levels.get(row['level'],0)+1
    if counts:print('TOTAL',len(ids),'TYPES',types,'LEVELS',levels);assert sorted(counts)==[10,18,20,32] and len(ids)==80 and types=={'体验课':54,'正式课':26}
    browser.close()
