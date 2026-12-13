const scenes = ['海岸灯塔','山间湖畔','金色丘陵','山谷列车'];
const date = new Date();
let picture = Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000) % scenes.length;

export function sceneControl(){
 return `<button type="button" class="scene-switch" data-action="scene" aria-label="换风景，当前为${scenes[picture]}">
  <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><rect width="20" height="16" x="2" y="4" rx="4"/><circle cx="8" cy="9" r="1.6"/><path d="m3 18 5-5 3 3 5-6 6 6"/></svg>换风景</button>
  <svg class="paper-flight" aria-hidden="true" viewBox="0 0 32 32"><path fill="currentColor" d="M1 4 31 16 1 25l6-9Z"/><path fill="#5991aa" d="m7 16 24 0-20 3-3 6Z"/></svg>`;
}

export function nextScene(button){
 const doc=button.ownerDocument;
 picture=(picture+1)%scenes.length;
 doc.documentElement.dataset.scene=picture;
 button.setAttribute('aria-label','换风景，当前为'+scenes[picture]);
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const cover=button.closest('.study-cover');
 const plane=cover.querySelector('.paper-flight');
 plane.getAnimations().forEach(a=>a.cancel());
 const {clientWidth:w,clientHeight:h}=cover;
 const flight=[[.36,.62,-25,0],[.49,.34,-15,1],[.62,.26,3,1],[.76,.34,6,1],[.9,.29,-16,1],[1.03,.06,-33,0]];
 plane.animate(flight.map(([x,y,angle,opacity])=>({
  transform:`translate(${x*w}px,${y*h}px) rotate(${angle}deg)`,opacity
 })),{duration:1350,easing:'ease-in-out'});
 cover.animate([{opacity:.55,scale:1.035},{opacity:1,scale:1}],{pseudoElement:'::before',duration:600,easing:'ease-out'});
}


// Animate meaningful state changes only; audio callbacks and text input stay still.
export function initializeMotion(doc=document){
 doc.documentElement.dataset.scene=picture;
 const root=doc.querySelector('#app');if(!root)return;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let previousScene='',previousChoices=new Set();
 const respond=()=>{
  const card=root.querySelector('[data-listen-scene]');
  const scene=card?.dataset.listenScene||'';
  if(card&&scene!==previousScene&&!reduce.matches){
   const feedback=card.querySelector('.listen-answer');
   const target=feedback||card;
   target.animate(feedback?[{opacity:.35,transform:'scale(.98)'},{opacity:1,transform:'scale(1)'}]:[{opacity:.35,transform:'translateX(14px)'},{opacity:1,transform:'translateX(0)'}],{duration:feedback?180:230,easing:'cubic-bezier(.16,1,.3,1)'});
  }
  previousScene=scene;
  const checked=new Set();
  root.querySelectorAll('[data-listen-choice]:checked').forEach(input=>{
   checked.add(input.dataset.listenChoice);
   if(!previousChoices.has(input.dataset.listenChoice)&&!reduce.matches)input.animate([{transform:'scale(.8)'},{transform:'scale(1.1)',offset:.65},{transform:'scale(1)'}],{duration:180});
  });
  previousChoices=checked;
 };
 new MutationObserver(respond).observe(root,{childList:true,subtree:true});
}
