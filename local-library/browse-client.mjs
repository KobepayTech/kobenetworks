// Delivered as the versioned same-origin /browse.js script by the library.
export const browseScript=`
const popup=document.querySelector('#pass-gate');
if(popup&&typeof popup.showModal==='function'){
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest('a[data-pick]');
  if(!link)return;
  const id=link.dataset.pick;
  if(!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id))return;
  event.preventDefault();
  popup.querySelector('#gate-selection').textContent=link.dataset.title;
  popup.querySelector('[name=title]').value=id;
  const checkout=popup.querySelector('[data-checkout]');
  if(checkout){const url=new URL(checkout.dataset.checkout);url.searchParams.set('resume_title',id);checkout.href=url.href;}
  popup.showModal();
 });
 popup.querySelector('[data-close]').addEventListener('click',()=>popup.close());
}
`;
export const positionScript=`
const title=location.pathname.split('/').at(-1);
const key='kobe:position:v1:'+title;
const resumePosition=()=>{
 try{
  const saved=Number(sessionStorage.getItem(key));
  const end=player.duration;
  if(saved>0&&Number.isFinite(saved)&&Number.isFinite(end)&&saved<end-3)player.currentTime=saved;
 }catch{}
};
if(player.readyState>=1)resumePosition();
else player.addEventListener('loadedmetadata',resumePosition,{once:true});
let last=-10;
const remember=()=>{try{
 if(player.currentTime>=0.5&&Number.isFinite(player.currentTime))sessionStorage.setItem(key,String(Math.trunc(player.currentTime*10)/10));
}catch{}};
player.addEventListener('timeupdate',()=>{if(Math.abs(player.currentTime-last)>=2){last=player.currentTime;remember();}});
player.addEventListener('pause',remember);
player.addEventListener('seeked',remember);
player.addEventListener('ended',()=>{try{sessionStorage.removeItem(key);}catch{}});
`;
