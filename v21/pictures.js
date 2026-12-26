// Fetch only on explicit request and only through the signed-in client (RLS).
window.TQAPictures=(()=>{
 let current;
 function close(){current?.close();current?.remove();current=null}
 function button(id,notes,lang='zh'){
  const n=Array.isArray(notes)?notes.reduce((s,x)=>s+(Number(x.pictures)||0),0):0;
  return n>0&&/^[a-f0-9-]{36}$/i.test(id)?'<div><button type="button" class="btn sm tiny" data-note-images="'+id+'">'+(lang==='en'?'Screenshots':'查看课堂截图')+' ('+n+')</button></div>':''
 }
 function bind(load,lang='zh'){
  const t=(a,b)=>lang==='en'?b:a;
  document.addEventListener('click',async e=>{
   const b=e.target.closest('[data-note-images]');if(!b)return;
   e.preventDefault();e.stopPropagation();close();
   const d=current=document.createElement('dialog');d.style.cssText='width:min(880px,95vw);max-height:88dvh;overflow:auto;padding:18px;border:1px solid #bed1d7;border-radius:14px';
   const exit=document.createElement('button'),box=document.createElement('div');
   exit.className='btn tiny';exit.style.cssText='position:sticky;top:0;background:#fff;color:#165556;padding:9px';exit.textContent=t('关闭截图','Close images');exit.onclick=close;
   d.oncancel=close;d.append(exit,box);document.body.appendChild(d);d.showModal();box.textContent=t('加载中…','Loading…');
   try{
    const rows=await load(b.dataset.noteImages);
    if(current!==d)return;
    if(!rows.length)throw Error();
    box.replaceChildren();
    for(const row of rows){
     const img=new Image(),caption=document.createElement('p');img.style.cssText='display:block;width:100%;height:auto';caption.style.cssText='margin:16px 0 8px;font-weight:600;overflow-wrap:anywhere';
     img.alt=caption.textContent=row.caption+' · '+t('截图 ','Image ')+(row.pos+1);
     img.src='data:image/jpeg;base64,'+row.jpeg;box.append(caption,img)
    }
   }catch{box.textContent=t('无法读取截图，请核对权限及网络后重试。','Check your access and connection, then try again.')}
  },true)
 }
 function describe(pics,notes,issues,sparks,lang='zh'){
  return pics.map(p=>{
    const n=notes?.find(x=>x.id===p.note_id);
    const f=n?.kind==='issue',x=(f?issues:sparks)?.[n?.pos];
    const title=(lang==='en'?(f?'Issue':'Highlight'):(f?'问题':'高光'));
    return {...p,caption:x?title+' · '+(x.time||x.start+'–'+x.end)+' · '+(x.description||x.issue||x.text):title}
  })
 }
 return {button,bind,close,describe}
})();
