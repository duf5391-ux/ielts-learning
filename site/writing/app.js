import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
import { loadWorkspace, saveWorkspace, saveAttempt, remainingSeconds } from './modules/drafts.js';
import { loadQuestion, appendQuestionImages } from './modules/questions.js';
import { mountLanguagePack } from './modules/inside-coach.js';
const $ = selector => document.querySelector(selector);
const unit = await loadQuestion().catch(error => {
  document.body.replaceChildren();
  const text = document.createElement('p'); text.textContent = error.message;
  const link = document.createElement('a'); link.href = './catalog.html'; link.textContent = '返回题库';
  document.body.append(text, link); throw error;
});
const { workspace, error: storageError } = loadWorkspace(unit.id);
if (storageError) {
  document.body.textContent = storageError + ' 请返回原浏览器检查记录后再继续。';
  throw new Error(storageError);
}
workspace.activeTask = unit.part === 1 ? 'task1' : 'task2';
const draft = workspace.drafts[workspace.activeTask];
let started = draft.exactStarted === true, timerMode = 'timed', timerMinutes = unit.part === 1 ? 20 : 40;
let timerPurpose = 'start', review = false, showReviewHighlights = false, pendingSelection = null;
let saveTimeout, confirmAction = null, splitRatio = .5;
draft.anchorNotes = Array.isArray(draft.anchorNotes) ? draft.anchorNotes : [];
draft.highlights = Array.isArray(draft.highlights) ? draft.highlights : [];
const paragraphs = draft.prompt.trim() ? draft.prompt.split(/\n\s*\n/) : unit.paragraphs;
if (!draft.prompt.trim()) draft.prompt = paragraphs.join('\n\n');
const countWords = text => (text.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)?|[\u4e00-\u9fff]/g) || []).length;
function elapsedSeconds(){return Math.max(0,Math.floor((draft.timer.elapsedSeconds||0)+(draft.timer.activeSince?(Date.now()-draft.timer.activeSince)/1000:0)));}
function stopElapsed(){draft.timer.elapsedSeconds=elapsedSeconds();draft.timer.activeSince=null;}
function emit(name, detail) { window.dispatchEvent(new CustomEvent(`writing:${name}`, { detail })); }
function snapshot() { return {taskId:unit.id,unit,answer:draft.answer,prompt:draft.prompt,notes:structuredClone(draft.anchorNotes),highlights:structuredClone(draft.highlights),timer:{...draft.timer,remainingSeconds:remainingSeconds(draft.timer)}}; }
function persist() {
  clearTimeout(saveTimeout); draft.answer = $('#answer').value; draft.exactStarted = started; draft.updatedAt = new Date().toISOString();
  try { saveWorkspace(workspace); } catch { emit('storage-error',{taskId:unit.id}); }
}
function changed() {
  draft.answer = $('#answer').value; $('#word-count').textContent = String(countWords(draft.answer));
  document.querySelectorAll('.answer-indicator,.part-answer-indicator').forEach(el=>el.classList.toggle('answered',Boolean(draft.answer.trim())));
  clearTimeout(saveTimeout); saveTimeout=setTimeout(persist,1500); emit('change',snapshot());
}
function make(tag, className, text, scope='data-v-82065d71') {
  const el=document.createElement(tag); if(className)el.className=className;if(text!==undefined)el.textContent=text;if(scope)el.setAttribute(scope,'');return el;
}
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const attrs={class:`app-icon app-icon--${name}`,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false','data-v-d7613b4c':''};
  Object.entries(attrs).forEach(([key,value])=>svg.setAttribute(key,value));svg.style.width='16px';svg.style.height='16px';
  const shapes=name==='rollback'?[['path',{d:'M9.5 7 5 12 9.5 17'}],['path',{d:'M5 12H14A5 5 0 0 1 19 17V18'}]]:[['path',{d:'M2.6 12C5 7.4 8.4 5.4 12 5.4 15.6 5.4 19 7.4 21.4 12 19 16.6 15.6 18.6 12 18.6 8.4 18.6 5 16.6 2.6 12Z'}],['circle',{cx:'12',cy:'12',r:'3'}],...(name==='eye-close'?[['path',{d:'M4 4 20 20'}]]:[])];
  shapes.forEach(([tag,attributes])=>{const child=document.createElementNS(svg.namespaceURI,tag);Object.entries(attributes).forEach(([key,value])=>child.setAttribute(key,value));svg.append(child);});return svg;
}
function renderMaterial() {
  $('#prompt-content').replaceChildren();let offset=0;
  const highlights=review&&!showReviewHighlights?[]:draft.highlights;
  paragraphs.forEach((text,index)=>{
    const p=make('p','karaoke-paragraph karaoke-paragraph--reading',undefined,'data-v-b3003288');
    const sentence=make('span','karaoke-sentence',undefined,'data-v-b3003288');sentence.dataset.translationLayer='source';sentence.dataset.sentenceIndex=index;
    const marks=highlights.filter(mark=>mark.end>offset&&mark.start<offset+text.length);
    const points=[...new Set([0,text.length,...marks.flatMap(mark=>[Math.max(0,mark.start-offset),Math.min(text.length,mark.end-offset)])])].sort((a,b)=>a-b);
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];let node=document.createTextNode(text.slice(a,b));
      for(const mark of marks.filter(mark=>mark.start<b+offset&&mark.end>a+offset)){
        const span=make('span',mark.type==='note'?'text-highlight note-highlight':'text-highlight',undefined,null);span.dataset.highlightId=mark.id;if(mark.noteId)span.dataset.noteId=mark.noteId;span.append(node);node=span;
      }sentence.append(node);
    }p.append(sentence);$('#prompt-content').append(p);offset+=text.length;
  });
  appendQuestionImages($('#prompt-content'), unit);
}
function renderNotes(focusId) {
  const empty=$('#notes-empty');$('#notes-list').replaceChildren(empty);empty.hidden=draft.anchorNotes.length>0;
  draft.anchorNotes.forEach(note=>{
    const item=make('div','note-item');item.dataset.noteId=note.id;
    const header=make('div','note-header');header.append(make('span','note-part',`Part ${unit.part}`),make('span','note-quote',note.selectedText));
    const container=make('div','note-input-container'),input=make('input','note-input');input.type='text';input.placeholder='Record ideas';input.value=note.content||'';
    input.onclick=e=>e.stopPropagation();input.oninput=()=>{note.content=input.value;clearTimeout(saveTimeout);saveTimeout=setTimeout(persist,1500);};container.append(input);
    const actions=make('div','note-actions'),remove=make('button','delete-btn',' DELETE ');
    remove.onclick=e=>{
      e.stopPropagation();const cancel=make('button','cancel-btn',' CANCEL '),yes=make('button','confirm-delete-btn',' DELETE ');
      cancel.onclick=event=>{event.stopPropagation();actions.replaceChildren(remove);};
      yes.onclick=event=>{event.stopPropagation();draft.anchorNotes=draft.anchorNotes.filter(n=>n.id!==note.id);draft.highlights=draft.highlights.filter(h=>h.noteId!==note.id);renderMaterial();renderNotes();persist();};actions.replaceChildren(cancel,yes);
    };actions.append(remove);item.append(header,container,actions);
    item.onclick=()=>{[...document.querySelectorAll('[data-highlight-id]')].find(el=>el.dataset.noteId===note.id)?.scrollIntoView({block:'center'});};
    $('#notes-list').append(item);if(note.id===focusId){item.classList.add('highlight-new');setTimeout(()=>item.classList.remove('highlight-new'),1500);input.focus();}
  });
}
function hideSelection(){ $('#selection-toolbar').hidden=true;$('#clear-selection-toolbar').hidden=true; }
function selectedOffsets(selection){
  if(!selection||selection.isCollapsed||!selection.rangeCount)return null;
  const root=$('#prompt-content'),range=selection.getRangeAt(0);if(!root.contains(range.startContainer)||!root.contains(range.endContainer))return null;
  const before=document.createRange();before.selectNodeContents(root);before.setEnd(range.startContainer,range.startOffset);
  const end=document.createRange();end.selectNodeContents(root);end.setEnd(range.endContainer,range.endOffset);
  return{start:before.toString().length,end:end.toString().length,selectedText:selection.toString(),rect:range.getBoundingClientRect()};
}
document.addEventListener('mouseup',event=>{
  if(!started||review||event.target.closest('#selection-toolbar,#notes-panel'))return;
  const selected=selectedOffsets(window.getSelection());if(!selected||!selected.selectedText.trim()){hideSelection();return;}pendingSelection=selected;
  $('#selection-toolbar').hidden=false;$('#selection-toolbar').style.left=`${selected.rect.left+selected.rect.width/2}px`;$('#selection-toolbar').style.top=`${selected.rect.top-60}px`;$('#selection-toolbar').style.transform='translateX(-50%)';
});
function addSelection(type){
  if(!pendingSelection)return;const id=crypto.randomUUID(),noteId=type==='note'?crypto.randomUUID():null;
  draft.highlights.push({id,start:pendingSelection.start,end:pendingSelection.end,type,noteId});
  if(noteId)draft.anchorNotes.push({id:noteId,partId:unit.part,selectedText:pendingSelection.selectedText,content:'',highlightId:id});
  hideSelection();window.getSelection()?.removeAllRanges();renderMaterial();if(noteId){$('#notes-panel').hidden=false;renderNotes(noteId);}persist();
}
$('#selection-note').onclick=()=>addSelection('note');$('#selection-highlight').onclick=()=>addSelection('highlight');
$('#prompt-content').onclick=event=>{
  const mark=event.target.closest('[data-highlight-id]');if(!mark||review||!window.getSelection()?.isCollapsed)return;
  if(mark.dataset.noteId){$('#notes-panel').hidden=false;renderNotes(mark.dataset.noteId);return;}
  const clear=$('#clear-selection-toolbar');if(clear){const rect=mark.getBoundingClientRect();clear.hidden=false;clear.style.left=`${rect.left+rect.width/2}px`;clear.style.top=`${rect.top-60}px`;clear.style.transform='translateX(-50%)';$('#selection-clear').onclick=()=>{draft.highlights=draft.highlights.filter(h=>h.id!==mark.dataset.highlightId);clear.hidden=true;renderMaterial();persist();};}
};
$('#notes-button').onclick=()=>{hideSelection();$('#notes-panel').hidden=!$('#notes-panel').hidden;renderNotes();};$('#notes-close').onclick=()=>{$('#notes-panel').hidden=true;persist();};
function textScale(scale){
  const known=['regular','large','xl'].includes(scale)?scale:'regular';document.body.dataset.textScale=known;
  try{writingStorage.setItem('xxgg.exam.textScale',known);}catch{}
  document.querySelectorAll('[data-scale]').forEach(el=>{el.classList.toggle('is-active',el.dataset.scale===known);el.setAttribute('aria-pressed',String(el.dataset.scale===known));});$('#font-menu').hidden=true;$('#font-button').setAttribute('aria-expanded','false');
}
try{textScale(writingStorage.getItem('xxgg.exam.textScale')||'regular');}catch{textScale('regular');}
$('#font-button').onclick=event=>{event.stopPropagation();const menu=$('#font-menu');menu.hidden=!menu.hidden;$('#font-button').setAttribute('aria-expanded',String(!menu.hidden));};
document.querySelectorAll('[data-scale]').forEach(el=>el.onclick=()=>textScale(el.dataset.scale));
document.addEventListener('click',event=>{if(!event.target.closest('#font-button,#font-menu'))$('#font-menu').hidden=true;if(!event.target.closest('#selection-toolbar,#clear-selection-toolbar,[data-highlight-id]'))$('#clear-selection-toolbar').hidden=true;});
function setDisabled(disabled){['answer','pause-timer','font-button','notes-button','finish-button','question-number'].forEach(id=>{if($('#'+id))$('#'+id).disabled=disabled;});}
function updateTimer(){
  if(review)return;const seconds=remainingSeconds(draft.timer);
  $('#timer-text').textContent=!started?'选择计时模式...':draft.timer.mode==='untimed'?'手动模式（不自动计时）':seconds>=0?`${Math.ceil(seconds/60)} minutes remaining`:`${Math.ceil(Math.abs(seconds)/60)} minutes over time`;
  const paused=started&&draft.timer.mode==='timed'&&!draft.timer.running;
  $('#pause-timer').hidden=!started||draft.timer.mode==='untimed';$('#pause-timer').textContent=paused?'暂停中...':'暂停';
  $('#timer-settings').hidden=!started||draft.timer.mode!=='untimed';
  $('#pause-overlay').hidden=!paused;setDisabled(!started||paused||!$('#timer-overlay').hidden);
  const status=$('#timer-text').parentElement,active=started&&draft.timer.mode==='timed'&&!paused;
  status.classList.toggle('exam-header__time-remaining--danger',active&&seconds<0);
  status.classList.toggle('exam-header__time-remaining--flash',active&&[30,15,5,1].includes(Math.ceil(seconds/60)));
}
function timerOptions(mode){timerMode=mode;['untimed','timed'].forEach(value=>{const el=$('#mode-'+value);el.classList.toggle('is-selected',value===mode);el.setAttribute('aria-checked',String(value===mode));if('checked'in el)el.checked=value===mode;});$('#timer-duration')?.classList.toggle('is-open',mode==='timed');$('#timer-duration').setAttribute('aria-hidden',String(mode!=='timed'));if($('#timer-duration'))$('#timer-duration').hidden=mode!=='timed';}
function openTimer(purpose='start'){timerPurpose=purpose;hideSelection();timerMinutes=unit.part===1?20:40;$('#timer-minutes').textContent=String(timerMinutes);timerOptions(started?draft.timer.mode:'timed');$('#timer-overlay').hidden=false;setDisabled(true);}
function closeTimer(){$('#timer-overlay').hidden=true;setDisabled(!started);updateTimer();}
$('#mode-untimed').onclick=()=>timerOptions('untimed');$('#mode-timed').onclick=()=>timerOptions('timed');
function timerStep(delta){timerMinutes=Math.max(1,Math.min(60,timerMinutes+delta));$('#timer-minutes').textContent=String(timerMinutes).padStart(2,'0');$('#timer-minus').disabled=timerMinutes===1;$('#timer-plus').disabled=timerMinutes===60;}
$('#timer-minus').onclick=()=>timerStep(-1);$('#timer-plus').onclick=()=>timerStep(1);
$('#timer-start').onclick=()=>{const elapsed=started?elapsedSeconds():0;started=true;draft.timer={mode:timerMode,remainingSeconds:timerMinutes*60,deadline:timerMode==='timed'?Date.now()+timerMinutes*60000:null,running:timerMode==='timed',elapsedSeconds:elapsed,activeSince:Date.now()};closeTimer();persist();$('#answer').focus();};
$('#timer-close').onclick=()=>{if(timerPurpose==='adjust')closeTimer();else exitToDirectory();};$('#timer-back').onclick=exitToDirectory;
$('#timer-settings').onclick=()=>openTimer('adjust');
function resumeTimer(){draft.timer.deadline=Date.now()+draft.timer.remainingSeconds*1000;draft.timer.running=true;draft.timer.activeSince=Date.now();updateTimer();persist();}
$('#pause-timer').onclick=()=>{if(draft.timer.running){stopElapsed();draft.timer.remainingSeconds=remainingSeconds(draft.timer);draft.timer.running=false;draft.timer.deadline=null;updateTimer();persist();}else resumeTimer();};$('#pause-overlay').onclick=resumeTimer;setInterval(updateTimer,250);
function confirm(title,message,ok,action){const danger=ok==='退出';$('#confirm-icon').className=`exam-confirm__icon exam-confirm__icon--${danger?'danger':'submit'}`;$('#confirm-icon').replaceChildren($(danger?'#exit-button svg':'#finish-button svg').cloneNode(true));$('#confirm-ok').className=`exam-confirm__btn exam-confirm__btn--${danger?'danger':'primary'}`;$('#confirm-title').textContent=title;$('#confirm-message').textContent=message;$('#confirm-ok').textContent=ok;confirmAction=action;$('#confirm-overlay').hidden=false;}
$('#confirm-cancel').onclick=()=>{$('#confirm-overlay').hidden=true;confirmAction=null;};$('#confirm-ok').onclick=()=>{const action=confirmAction;$('#confirm-overlay').hidden=true;confirmAction=null;action?.();};
$('#finish-button').onclick=()=>confirm('提交本节？','提交后将进入复盘页面，确认提交当前作文吗？','提交',()=>{stopElapsed();draft.timer.remainingSeconds=remainingSeconds(draft.timer);draft.timer.running=false;draft.timer.deadline=null;persist();const attempt={id:crypto.randomUUID(),...snapshot(),submittedAt:new Date().toISOString(),scoringStatus:'unscored'};try{saveAttempt(attempt);}catch{}emit('submit',attempt);renderReview();});
$('#exit-button').onclick=()=>review?exitToDirectory():confirm('退出写作？','退出将会丢失未保存的内容。\n\n确定要退出吗？','退出',exitToDirectory);
function renderReview(){
  review=true;$('#exam-view').classList.replace('app-container--writing-exam','app-container--writing-review');$('#exam-header').hidden=true;$('#pause-overlay').hidden=true;$('#notes-panel').hidden=true;hideSelection();
  $('.wc-bar').style.setProperty('--wc-bg','#4A1A2E');$('#window-title').textContent='解析模式';document.title='解析模式';
  let header=$('#review-header');if(!header){header=make('header','review-header',undefined,null);header.id='review-header';$('#exam-header').after(header);}header.replaceChildren();header.hidden=false;
  const title=make('div','review-header__title',unit.title,null),stats=make('div','review-header__stats',undefined,null);const elapsed=elapsedSeconds();
  stats.append(make('span','review-header__stat-tag review-header__stat-elapsed',`耗时 ${String(Math.floor(elapsed/60)).padStart(2,'0')}:${String(elapsed%60).padStart(2,'0')}`,null),make('span','review-header__stat-tag review-header__stat-elapsed','暂不评分',null));header.append(title,stats);
  $('#answer').hidden=true;let result=$('#review-answer');if(!result){result=make('div','writing-answer-panel__textarea writing-answer-panel__readonly',undefined,'data-v-c3b5f822');result.id='review-answer';result.setAttribute('aria-label','提交的作文');$('#answer').before(result);}result.textContent=draft.answer;result.hidden=false;$('#finish-button').hidden=true;
  let toggle=$('#review-highlight-button');if(!toggle){toggle=make('button','footer-bottom-btn btn-highlight-toggle',undefined,null);toggle.id='review-highlight-button';$('#exit-button').before(toggle);}toggle.hidden=false;const toggleLabel=()=>toggle.replaceChildren(icon(showReviewHighlights?'eye':'eye-close'),make('span','',showReviewHighlights?'隐藏做题高亮':'显示做题高亮',null));toggleLabel();toggle.onclick=()=>{showReviewHighlights=!showReviewHighlights;toggleLabel();toggle.classList.toggle('btn-highlight-toggle--active',showReviewHighlights);renderMaterial();};
  $('#exit-button').className='footer-bottom-btn btn-back';$('#exit-button').replaceChildren(icon('rollback'),make('span','','返回目录页',null));renderMaterial();history.replaceState(null,'','#/writing-review');
}
function exitToDirectory(){persist();emit('exit',snapshot());window.location.assign('./catalog.html');}
function layoutSplit(){const total=$('#split-layout').clientWidth;$('#split-left').style.width=`${Math.max(320,Math.min(total-428,(total-8)*splitRatio))}px`;}
$('#split-resizer').addEventListener('pointerdown',event=>{event.preventDefault();$('#split-resizer').setPointerCapture(event.pointerId);const move=e=>{const box=$('#split-layout').getBoundingClientRect(),width=Math.max(320,Math.min(box.width-428,e.clientX-box.left));splitRatio=width/(box.width-8);layoutSplit();};const done=()=>{$('#split-resizer').removeEventListener('pointermove',move);$('#split-resizer').removeEventListener('pointerup',done);};$('#split-resizer').addEventListener('pointermove',move);$('#split-resizer').addEventListener('pointerup',done);});window.addEventListener('resize',layoutSplit);
$('#question-number').onclick=()=>$('#answer').focus();$('#part-label').onclick=()=>$('#answer').focus();
$('#candidate-number').textContent=unit.candidateNumber||'[你的考号]';$('#part-number').textContent=`Part ${unit.part}`;$('#part-description').textContent=unit.instruction;
$('#prompt-top').textContent=unit.supplementPrompt1;$('#prompt-bottom').textContent=unit.supplementPrompt2;$('#part-label').textContent=`Part ${unit.part}`;$('#question-number').textContent=String(unit.part);
if (unit.part === 1) { $('#prompt-top').hidden = true; $('#prompt-bottom').hidden = true; }
const timerDescription = $('#timer-dialog').querySelector('.pack-modal-desc');
if (timerDescription) timerDescription.textContent = `写作 · Task ${unit.part} · 选择本次的计时方式。`;
$('#answer').value=draft.answer;$('#answer').addEventListener('input',changed);renderMaterial();renderNotes();changed();layoutSplit();updateTimer();document.querySelectorAll('[data-wait-for-unit]').forEach(button=>{button.disabled=false;button.removeAttribute('data-wait-for-unit');});$('#etm-title').textContent='设定时间';if(!started)openTimer();else closeTimer();
window.addEventListener('pagehide',persist);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')persist();});document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();persist();}});
$('#nav-back').onclick=exitToDirectory;$('#nav-reload').onclick=()=>{persist();location.reload();};$('#window-menu').onclick=()=>{$('#window-menu-panel').hidden=!$('#window-menu-panel').hidden;$('#window-menu').setAttribute('aria-expanded',String(!$('#window-menu-panel').hidden));};
$('#window-menu-exit').onclick=()=>$('#exit-button').click();$('#window-close').onclick=()=>$('#exit-button').click();
window.WritingWorkbench=Object.freeze({getSnapshot:snapshot,save:persist,version:'0.2.0',apiEndpoint:'ielts-writing-workbench'});
mountLanguagePack(unit);
if(location.hash==='#/writing-review')renderReview();
function closeWindowMenu(){$('#window-menu-panel').hidden=true;$('#window-menu').setAttribute('aria-expanded','false');}
document.addEventListener('click',event=>{if(!event.target.closest('.wc-menu-trigger'))closeWindowMenu();});document.addEventListener('keydown',event=>{if(event.key==='Escape'){closeWindowMenu();hideSelection();$('#font-menu').hidden=true;}});
$('#window-about').onclick=()=>{closeWindowMenu();confirm('版本信息','九分写作界面本地副本\n界面版本 0.2.0','确定',()=>{});};
$('#window-maximize').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.();};
$('#window-minimize').onclick=()=>{persist();emit('window-minimize',{surface:'browser'});};
