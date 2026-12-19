/* The existing V2.1 page owns the only Supabase session and the original score form. */
(function(){
'use strict';
// The top-level page owns authentication. A panel borrows that session, never
// mounts another admin console, and can only report back to its current host.
if (window !== parent && new URLSearchParams(location.search).has('panel')) {
 const root=document.documentElement;
 root.classList.add('admin-panel');
 root.dataset.theme='light';
 let port=null;
 try { port=parent.P?.connectPanel?.(window); } catch {}
 if(!port){
  document.body.textContent='工作区已关闭，请从管理员首页重新进入。';
  window.TQAPanel={invalid:true};
  return;
 }
 window.TQAPanel=port;
 window.TQAShell={route(s){
   if(!port.valid())return;
   if(!s?.uid||!s.member?.is_admin||!s.isAdmin||s.uid!==port.uid||s.needName){port.fail('当前会话无法打开管理功能，请刷新并重新登录。');return}
   port.ready(location.hash.slice(1));
 }};
 const changed=ev=>{
   const t=ev.target;
   if(t.closest('#form')||t.closest('[data-view="setup"]')&&!t.closest('dialog,form,[data-newpw]'))port.edit(true);
 };
 document.addEventListener('input',changed,true);
 document.addEventListener('change',changed,true);
 document.addEventListener('click',ev=>{
   if(ev.target.closest('#form .scale button, #form [data-act="rm"], #form [data-rm]'))port.edit(true)
 },true);
 return;
}

const frame=document.getElementById('tqa-admin-screen'),link=document.getElementById('tqa-admin-link');
const account=()=>window.TQALive?.S;
const admin=()=>{const s=account();return !!(s?.uid&&s.member?.is_admin&&s.isAdmin&&!s.needName&&!s.renaming)};
let mountedAs='',epoch=0,previous='';
function remove(){
 if(mountedAs){frame.removeAttribute('src');mountedAs='';epoch++}
 frame.hidden=true;document.body.classList.remove('console-open')
}
function route(s){
 const ok=admin()&&s===account();link.hidden=!ok;link.textContent=window.TQALive?.LANG==='en'?'Admin home':'管理员首页';
 if(!ok){remove();previous='';return}
 const hash=location.hash.slice(1);
 const open=!hash||hash==='manage';
 if(!open){remove();return}
 if(mountedAs&&mountedAs!==s.uid)remove();
 if(!mountedAs){
  mountedAs=s.uid;
  frame.src='./management.html?v=20261220-2'
 }
 frame.hidden=false;document.body.classList.add('console-open');
}
async function legacy(id,from){
 if(!admin()||!mountedAs||!['tasks-mine','mine','score','setup','sync','review','tasks-admin','board','low-reasons','high-reasons','highlights','logout'].includes(id))return;
 const current=epoch,uid=mountedAs;
 const {API,S,loadData,route:render}=window.TQALive;
 const session=await API.session();
 if(!admin()||epoch!==current||session?.user.id!==uid)return;
 previous=from||'home';
 if(id==='logout'){document.querySelector('#who .out')?.click();return}
 await loadData();
 if(epoch!==current||uid!==S.uid||!admin())return;
 location.hash=id;
}
window.TQAShell={route,legacy,previous:()=>previous,active:id=>admin()&&mountedAs===id&&id===account().uid};
link.addEventListener('click',()=>{previous='home'});
window.addEventListener('pageshow',ev=>{if(ev.persisted)location.reload()});
})();
