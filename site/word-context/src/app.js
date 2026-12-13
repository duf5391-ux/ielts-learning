import {resolveRecording,playRecording} from './public-media.js?v=yj-1213-exam-1';
import {guardComposition} from './listening-mini-question.js?v=yj-1213-exam-1';
import {NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {createListeningFlowController} from './listening-flow-controller.js?v=yj-1213-exam-1';
import {withJiufenListening,withJiufenHotlist,refreshRanking,hotlistBatch,hotlistReview,jiufenBatch,setJiufenAffixes} from './jiufen.js?v=yj-1213-exam-1';
import {initializeMotion,sceneControl,nextScene} from './motion.js?v=yj-view-1';
import {installHostBridge} from './host-bridge.js?v=yj-1213-exam-1';
import {currentMixedQuestion} from './mixed-practice.js?v=yj-1213-exam-1';
import {importMarkedBank} from './engine.js?v=yj-1213-exam-1';
import {loadEnglishDictionary,englishMeaning} from './english-dictionary.js?v=yj-1213-exam-1';
import {appearanceControl,initializeAppearance,refreshAppearance} from './appearance.js?v=yj-1213-exam-1';
import {createStudyTranslations,createTranslationView,readingArticleId} from './translations.js?v=yj-1213-exam-1';
import {completeEncounterLookup} from '../reading/lookup.js?v=yj-1213-exam-1';
import {jiufenOrigin, readingDirectory} from '../reading/model.js?v=yj-1213-exam-1';
import {ensureDailyPlan,sessionTrack,sessionFor,activateTrack,startSession,startGroupedSession,newWords,dueWords,unfinishedWords,getBankPending,prioritizeBankWords,compareBankWords,mergeStudyWords,importWordBank,act,getStats,getCurrentView,getSessionStatus} from './engine.js?v=yj-1213-exam-1';
import {createStore} from './storage.js?v=yj-1213-exam-1';
import {createAccount} from './account.js?v=yj-view-1';
import {config} from './config.js?v=yj-1213-exam-1';
import {createCorpus,corpusWithBank,rotateMemoryPassages,memorySnippet,withReadingHotlist,isReadingHotlistPassage} from './corpus.js?v=yj-1213-exam-1';
import {createLookup,wordTokens,normalizeLookupTerm} from './lookup.js?v=yj-1213-exam-1';
import {importListening,listeningSelection,dictationQueue,createPronunciation,withListeningAudio,withAuthenticListening,authenticQuestion,authenticPracticeWords} from './listening.js?v=yj-1213-exam-1';
import {listeningEntry,listeningHub,listeningPage,listeningLearning,listeningResults,listeningAttempts,listeningAttemptsBySession} from './listening-view.js?v=yj-1213-exam-1';

import {loadSynonymBook,isSynonymSession,categoryFromRoute,synonymWordsFor,synonymRound,isLegacySynonymSession,synonymCatalogue,synonymLearningContent} from './synonym-learning.js?v=yj-1213-exam-1';

const app=document.querySelector('#app'),dialog=document.querySelector('#dialog');
const icons={back:'<path d="m14 5-7 7 7 7"/>',next:'<path d="m10 5 7 7-7 7"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',star:'<path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17.3l-5.7 2.9 1.1-6.2-4.5-4.4 6.3-.9Z"/>',note:'<path d="M14 4H5v16h14v-9M9 14l1-4 8-8 4 4-8 8Z"/>',sound:'<path d="M4 9v6h4l5 4V5L8 9ZM17 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14"/>',pause:'<path d="M8 5v14M16 5v14"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',check:'<path d="m5 12 4 4L19 6"/>',light:'<path d="M8 16c0-2-3-3-3-7a7 7 0 0 1 14 0c0 4-3 5-3 7ZM9 20h6M10 23h4"/>'};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,label,action,extra='')=>`<button type="button" class="icon-button ${extra}" aria-label="${esc(label)}" title="${esc(label)}" data-action="${action}"><svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.more}</svg></button>`;
const button=(label,action,cls='',extra='')=>`<button type="button" class="button ${cls}" data-action="${action}" ${extra}>${label}</button>`;
const names={learn:'新词学习',review:'到期复习',practice:'速刷',spelling:'拼写练习',dictation:'听力必会单词'};
let collection,baseData,baseWords=[],baseIds=new Set(),lookupEngine=null,lookupPromise=null,bankFingerprint=null,encounter=null,encounterRequest=0,bankSearch='',corpus,words=[],legacyWords=[],queryTopic='',wordSort='topic',store,account,accountSession={status:'checking'},route=location.hash.slice(1).split('?')[0]||'home',filter='all',search='',toastTimer,modalWordId=null,selectedScope=null,quietPending=0,scrollTimer;
let listeningSources={},listeningWords=[],listeningLoadError='',listeningSeed=null,seedImportRun=null;
try{const raw=new URLSearchParams(location.hash.split('?')[1]||'').get('import');if(raw)listeningSeed=JSON.parse(atob(raw.replace(/-/g,'+').replace(/_/g,'/')));}catch{listeningLoadError='本次勾选链接不完整，请重新打开对话中的入口。';}
let bankSeed=null,bankSeedError='',bankSeedRun=null,bankSeedCount=0;
const decodeBankSeed=raw=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(raw.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
try{const raw=new URLSearchParams(location.hash.split('?')[1]||'').get('words');if(raw)bankSeed=decodeBankSeed(raw);}catch{bankSeedError='勾选链接不完整，请重新打开保存的入口。';}
const encodeSeed=value=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const seedFragment=()=>{const params=new URLSearchParams();if(listeningSeed)params.set('import',encodeSeed(listeningSeed));if(bankSeed)params.set('words',encodeSeed(bankSeed));return params.size?'?'+params.toString():'';};
let synonymBook,synonymWords=[],synonymLegacyWords=[];
const allStudyWords=()=>[...words,...listeningWords,...synonymWords,...synonymLegacyWords];
let bridge;
const wordById=id=>words.find(w=>w.id===id)||listeningWords.find(w=>w.id===id)||synonymWords.find(w=>w.id===id)||synonymLegacyWords.find(w=>w.id===id)||legacyWords.find(w=>w.id===id);
const pronunciation=createPronunciation();let listeningAudio={busy:false,error:''},audioEpoch=0;
function stopListeningAudio(){audioEpoch++;pronunciation.cancel();listeningAudio={busy:false,error:''};}
function listeningState(){
 const s=trackState('listening');
 try{return listeningSeed?importListening(s,listeningSeed,listeningWords):s;}catch{return s;}
}
async function applyListeningSeed(){
 if(!listeningSeed)return;if(seedImportRun)return seedImportRun;
 const seed=listeningSeed,owner=identityEpoch;
 seedImportRun=(async()=>{await store.update(s=>importListening(s,seed,listeningWords));
  if(owner!==identityEpoch)return;
  if(store.identity?.uid){listeningSeed=null;if(route==='listening')route='listening/words';history.replaceState(history.state,'','#'+route+seedFragment());}
  render();})();
 try{await seedImportRun;}finally{seedImportRun=null;}
}
async function applyBankSeed(){
 if(!bankSeed||!['guest','signed-in'].includes(accountSession.status))return;
 if(bankSeedRun)return bankSeedRun;
 const seed=bankSeed,owner=identityEpoch;
 bankSeedRun=(async()=>{
  await ensureLookup();if(owner!==identityEpoch)return;
  const rows=lookupEngine.prepareBankImport(seed);
  await store.update(s=>importWordBank(s,rows,words));
  if(owner!==identityEpoch)return;
  bankSeedCount=rows.length;bankSeedError='';
  if(store.identity?.uid){bankSeed=null;history.replaceState(history.state,'','#'+route+seedFragment());}
  syncBank();render();
 })();
 try{await bankSeedRun;}catch(error){if(owner===identityEpoch){bankSeedError=error.message;render();}}
 finally{bankSeedRun=null;if(owner!==identityEpoch&&bankSeed)queueMicrotask(()=>applyBankSeed());}
}
function bankImportNotice(){
 if(bankSeedError)return `<p class="info-block" role="status">${esc(bankSeedError)} ${bankSeed?button('重试加入','bank-import'):''}</p>`;
 if(!bankSeed&&!bankSeedCount)return '';
 return `<p class="info-block" role="status">${bankSeedCount?`已载入 ${bankSeedCount} 个勾选词。${store.identity?.uid?'已合并到生词本，已有学习进度保留。':'登录后保存到你的账号；这个入口可重新打开。'}`:'正在载入勾选词…'}</p>`;
}
async function playListening(kind='auto'){
 const s=state().session,w=view().word;if(!s||s.mode!=='dictation'||s.paused||!w||!['memory','spelling'].includes(s.phase))return;
 const owner=identityEpoch,token=++audioEpoch,guard={type:'DICTATION_HEARD',sessionId:s.id,wordId:w.id,round:s.spellingRound,spellingIndex:s.spellingIndex};
 listeningAudio={busy:true,error:''};render();
 try{
  const question=s.phase==='spelling'||!w.audio?authenticQuestion(w,s):null;
  if(s.phase==='spelling'&&s.plan.listeningQuestions?.[w.id]&&!question)throw Error('正在恢复这道真题的录音与题目，请刷新重试。');
  const recording=question?(kind==='answer'||s.phase==='memory'?question.answerAudio||question.audio:question.audio):w.audio;
  if(!recording)throw Error('当前词的录音正在补充，真题语料准备完成后即可播放。');
  const playback=await resolveRecording(recording,question?recording.file:'data/listening-audio/'+w.id+'.wav');
  const current=()=>owner===identityEpoch&&token===audioEpoch;
  await playRecording(playback,(url,slice)=>pronunciation.play(w.term,w.audio?.locale||'en-GB',url,slice),current);if(!current())return;
  listeningAudio={busy:false,error:''};if(s.phase==='spelling'&&kind!=='answer')await update(guard);else render();
 }catch(e){if(owner===identityEpoch&&token===audioEpoch){listeningAudio={busy:false,error:e.message};render();}}
}
async function beginListening(kind='new'){
 await applyListeningSeed();
 const due = dictationQueue(state(), listeningWords, Date.now(), undefined, 'review');
 if (due.length) kind = 'review';
 const selected = kind === 'review' ? due :
  dictationQueue(state(), listeningWords, Date.now(), NEW_WORD_CONFIG.maximumPretests, kind);
 if(!selected.length){toast(kind==='review'?'现在没有到期的听力词。':'已选新词已学完，可以复习或再挑一小页。');return;}
 await begin('dictation',selected,{listeningKind:kind});
}
async function handleListening(action,el,groupIds){
 if (await flowController.handle(action)) return true;
 switch(action){
 case'listening':closeDialog();goto('listening');return true;
 case'listen-start':await beginListening();return true;
 case'listen-review':await beginListening('review');return true;
 case'listen-hotlist-review':{
  const selected = hotlistReview(state(), listeningWords).byUnit.get(el.dataset.unit);
  if (selected?.length) await begin('dictation',selected,{listeningKind:'hotlist-review',exactListeningScope:true});
  else {render();toast('这篇的到期错题已复习。');}
  return true;
 }
 case'listen-hotlist-start':{
  const owner=identityEpoch,selected=hotlistBatch(listeningWords,el.dataset.unit);if(!selected.length)return true;
  await store.update(s=>selected.filter(w=>w.jiufenHot).reduce((next,w)=>importListening(next,{id:w.listeningQuestionId,selectedIds:[w.id],reviewedIds:[w.id]},listeningWords),s));
  if(owner!==identityEpoch)return true;
  await begin('dictation',selected,{listeningKind:'hotlist',exactListeningScope:true});return true;
 }
 case'listen-jiufen-affix':
 case'listen-jiufen-start':
 case'listen-authentic-start':{
  const owner=identityEpoch;
  const affixIds=action==='listen-jiufen-affix' ? groupIds || JSON.parse(el.dataset.words) : null;
  const selected=affixIds?jiufenBatch(state(),listeningWords,affixIds):action==='listen-jiufen-start'?jiufenBatch(state(),listeningWords):authenticPracticeWords(state(),listeningWords.filter(w=>!w.jiufen));
  if(!selected.length){
   if(route==='learn')goto('listening/words');
   toast('这一组暂无可练词语。');
   return true;
  }
  await store.update(s=>selected.reduce((next,w)=>importListening(next,{id:w.authentic.questionId,selectedIds:[w.id],reviewedIds:[w.id]},listeningWords),s));
  if(owner!==identityEpoch)return true;
  await begin('dictation',selected,{exactListeningScope:true,listeningSource:affixIds?{affixIds}:action});return true;
 }
 case'listen-screen':await applyListeningSeed();await store.update(s=>listeningSelection(s,listeningWords,{type:'open'}));render();document.querySelector('[data-listen-choice]')?.focus();return true;
 case'listen-selection-later':{const selection=document.querySelector('.listen-selection');if(selection){selection.open=false;selection.querySelector('summary')?.focus();}return true;}
 case'listen-confirm-next':
 case'listen-confirm':{
  const ids=JSON.parse(el.dataset.ids),keepSelecting=action==='listen-confirm-next';let count=0,confirmed=false;
  await store.update(s=>{
   const next=listeningSelection(s,listeningWords,{type:'confirm',ids,continue:keepSelecting});
   if(next!==s){count=s.listening.draft.selectedIds.length;confirmed=true;}return next;
  });
  if(!confirmed)return true;
  render();
  const selection=document.querySelector('.listen-selection');
  if(keepSelecting&&selection){
   selection.open=true;selection.scrollIntoView({block:'start'});
   selection.querySelector('[data-listen-choice]')?.focus({preventScroll:true});
  }else (document.querySelector('[data-action="listen-screen"]')||document.querySelector('.listen-list summary'))?.focus();
  toast(`${count?`已加入 ${count} 项`:'已跳过本页'}${keepSelecting&&selection?'，继续挑下一页':'，本页已筛完'}`);
  return true;
 }
 case'listen-back':stopListeningAudio();await update({type:'PAUSE'});goto('listening/words');return true;
 case'listen-play':await playListening();return true;
 case'listen-play-answer':if(state().session?.spellingRevealed)await playListening('answer');return true;
 case'listen-learn-next':stopListeningAudio();await update({type:'DICTATION_LEARN_NEXT',wordId:el.dataset.word,sessionId:el.dataset.session});if(state().session?.phase==='spelling')void playListening();return true;
 case'listen-history':{openDialog('听写结果',dictationDetails(el.dataset.id));return true;}
 default:return false;
 }
}
const state=()=>store.state;
// Entry pages read their own progress. Only starting or resuming moves a session.
function trackState(track,s=state()){
 const session=sessionFor(s,track);
 return session===s.session?s:{...s,session};
}
const trackForMode=mode=>mode==='dictation'?'listening':'words';
function resumeButton(track){
 return button('继续上次','resume','',`data-track="${track}"`);
}

const studyTranslations = createStudyTranslations();
const sentenceTranslation = createTranslationView(studyTranslations, () => render());
function sourceMeaning(articleId) {
 return `<details data-source-meaning="${esc(articleId || '')}"><summary>查看中文</summary><p aria-live="polite"></p></details>`;
}
dialog.addEventListener('toggle', async event => {
 const details = event.target;
 if (!details.matches('details[data-source-meaning]') || !details.open || details.dataset.loaded) return;
 const source = details.previousElementSibling.textContent;
 const output = details.querySelector('p');
 details.dataset.loaded = 'loading';
 output.textContent = '正在加载译文…';
 try {
  const row = await studyTranslations.lookup(source, details.dataset.sourceMeaning);
  output.textContent = row ? row.zh + (row.kind === 'machine' ? '（机器参考译文）' : '') : '当前原句暂无对应译文。';
  if (row) details.dataset.loaded = 'ready';
  else delete details.dataset.loaded;
 } catch {
  delete details.dataset.loaded;
  output.textContent = '译文暂时加载失败，收起后可重试。';
 }
}, true);
function translationKey(p){return `${identityEpoch}:${store?.identity?.uid||'guest'}:${state().session?.id||''}:${view().wordId||''}:${p.id}`;}
function translationState(p){return sentenceTranslation.select(translationKey(p),p.text);}
async function toggleTranslation(){const list=activeParagraphs(),p=list[passagePage(list)];if(p)await sentenceTranslation.toggle(translationKey(p),p.text,p.source?.route||p.articleId);}
function translationMarkup(p){const t=translationState(p);return `<div class="sentence-meaning"><button class="text-btn" data-action="sentence-meaning" aria-expanded="${t.open}" aria-controls="sentence-translation">${t.open?'收起句意':'显示句意'}</button>${t.open?`<div id="sentence-translation" class="sentence-translation" aria-live="polite">${t.status==='ready'?`<p>${esc(t.entry.zh)}</p><small>${t.entry.kind==='source'?'原文标记':t.entry.kind==='reviewed'?'参考译文':'机器参考译文'}</small>`:t.status==='loading'?'正在加载句意…':t.status==='missing'?'这条语料的译文待补。':`${esc(t.error)}，收起后可重新点击。`}</div>`:''}</div>`;}
let identityEpoch=0,identityRenderPending=false;
const stats=()=>getStats(state(),route==='stats'?[...words,...synonymWords]:words);
const view=()=>getCurrentView(state(),allStudyWords());
function toast(text){const t=document.querySelector('#toast');t.textContent=text;t.classList.add('toast-show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('toast-show'),3600);}
let readingFromLearning=!!history.state?.readingFromLearning;
let readingShelf=history.state?.readingShelf;
function goto(value){route=value;location.hash=value+seedFragment();render();window.scrollTo(0,0);}
function openDialog(title,body,actions=''){dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>${icon('close','关闭','close-dialog')}</div><div class="dialog-body">${body}</div>${actions?`<div class="dialog-actions">${actions}</div>`:''}`;if(!dialog.open)dialog.showModal();
 const labels=dialog.querySelectorAll('[data-reading-title]');
 if(labels.length)fillReadingTitles(labels).catch(()=>{ /* Keep the source title until the next visit. */ });
}
function closeDialog(){dialog.close();modalWordId=null;encounter=null;encounterRequest++;}
function syncLabel(){
 const status=store?.syncStatus;
 if(status?.localWriteFailed)return '本次未保存，请重试';
 return ({synced:'已自动同步',syncing:'正在自动同步',pending:'正在保存',offline:'已存本机 · 自动重试中','download-available':'云端已更新 · 结束编辑后接续',conflict:'记录有冲突'})[status?.phase]||'同步记录';
}
function syncButton(){return accountSession.status==='signed-in'?`<button class="text-btn sync-status" data-action="sync">${esc(syncLabel())}</button>`:'';}
function syncDialog(){const revision=store.syncStatus.revision;openDialog('两台设备都有新记录','<p>本机和云端都有修改，已暂停覆盖。选择继续使用哪一份；另一份会作为副本保留在当前账号的导出记录中。</p>',button('导出全部记录','export')+button('继续用本机这份','sync-local','',`data-revision="${revision}"`)+button('使用云端这份','sync-cloud','primary',`data-revision="${revision}"`));}
function accountLabel(){return accountSession.status==='signed-in'?'我的账号':accountSession.status==='checking'?'正在恢复账号…':accountSession.status==='unavailable'?'账号连接中…':'登录';}
const navIcons = {
 home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
 book:'<path d="M4.5 18V5.5A2.5 2.5 0 0 1 7 3h12v14H7a2.5 2.5 0 0 0 0 5h12M18 17v5M9 7h6"/>',
 reading:'<path d="M12 6Q7.5 3 2 4v15q5.5-1 10 2 4.5-3 10-2V4q-5.5-1-10 2Zm0 0v15"/>',
 listening:'<path d="M3 15v-3a9 9 0 0 1 18 0v3M3 14a2 2 0 0 1 2-2h2v8H5a2 2 0 0 1-2-2Zm18 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2Z"/>',
 bank:'<path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-4-7 4Z"/><path d="M9 9h6m-3-3v6"/>',
 stats:'<path d="M4 20V10m8 10V4m8 16v-7" stroke-width="2.8"/>',
 synonyms:'<path d="M3 7h17l-4-4m5 14H4l4 4"/>',
 stem:'<path d="M9 3h6m-5 0v6l-6 9a2 2 0 0 0 1.7 3h12.6a2 2 0 0 0 1.7-3l-6-9V3M7 14c4-3 6 3 10 0"/>',
 settings:'<path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
 search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 10h18M7 14h1m4 0h1m4 0h.1M7 17h1m4 0h1"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
 arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 close:icons.close, sound:icons.sound, star:icons.star,
};
const navSvg = name => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${navIcons[name]}</svg>`;
const imprint = `<svg class="imprint" viewBox="0 0 44 40" fill="currentColor" aria-hidden="true">
 <path d="M2 10q10 0 18 9v17Q13 29 2 29zm40-2q-12 1-19 11v17q8-8 19-9z"/>
 <path d="M9 3q12 4 13 14Q15 10 9 9zm17 10q3-8 12-11l-1 5q-5 1-11 6Z"/>
 <path fill="none" stroke="currentColor" stroke-width="1.6" d="M2 32q11 0 18 6h3q9-7 19-7"/>
</svg>`;
function localReadingPart(value){
 if (location.origin!=='http://127.0.0.1:8806' && location.origin!=='http://localhost:8806') return 0;
 const match=/^reading\/dddd(?:\/([123]))?$/.exec(value);
 return match ? Number(match[1]||1) : 0;
}
let pairedReading = null;
function articleRoute(value) {
 const id=readingArticleId(value);
 return /^(?:jf-\d+|c\d+-t\d+-p\d+)$/.test(id) ? '#reading/'+id : '';
}
function sourceTitle(p){
 const id=readingArticleId(p.source.route||p.articleId), title=esc(p.source.title);
 return id.startsWith('jf-') ? `<span data-reading-title="${esc(id)}">${title}</span>` : title;
}
async function fillReadingTitles(labels){
 // The original title and link stay usable while the reader resolves the edition.
 const {loadReading}=await import('../reading/view.js?v=yj-answer-1');
 const {articles}=await loadReading();
 for(const label of labels){
  if(!label.isConnected)continue;
  const article=articles.find(a=>a.id===label.dataset.readingTitle);
  if(article)label.textContent=article.title;
 }
}
function renderJiufenReading(part){
 const existing=app.querySelector('[data-jiufen-reading]');
 if(existing?.dataset.jiufenReading===String(part)){
  if(existing.hidden){
   app.querySelector('.shell')?.remove();
   existing.hidden=false;
   existing.querySelector('iframe')?.focus();
  }
  return;
 }
 pairedReading=null;
 const target=new URL('/dddd/',location.origin);
 target.search=new URLSearchParams({app:'yujing',section:'reading',part:String(part)});
 const historyRoute=history.state?.yujingReadingReturn?.hash;
 target.hash=new URLSearchParams({from:typeof historyRoute==='string'&&historyRoute.startsWith('#')?historyRoute:'#home'});
 const main=document.createElement('main'),frame=document.createElement('iframe');
 main.className='dddd-reading-workspace';main.dataset.jiufenReading=String(part);main.setAttribute('aria-label','阅读');
 frame.title='九分阅读';frame.src=target.href;main.append(frame);app.replaceChildren(main);
}
async function fromJiufen(frame, data) {
 const epoch=identityEpoch;
 const text=(value,max)=>typeof value==='string'?value.slice(0,max).trim():'';
 const title=text(data.title,300), context=text(data.context,12000);
 const {findJiufenArticle}=await import('../reading/view.js?v=yj-answer-1');
 const article=await findJiufenArticle(text(data.articleId,50),title);
 if(epoch!==identityEpoch||!frame.isConnected||!localReadingPart(route)||dialog.open)return;
 if(data.type==='ielts:dddd-lookup'){
  const form=text(data.form,100);
  if(!form||wordTokens(form)[0]?.text!==form)return;
  const origin=jiufenOrigin({form,context,start:data.start,title},article);
  if(!origin){toast('请在原文中重新选择一个完整单词。');return;}
  await openEncounter(origin.text,origin);
  return;
 }
 const target=article?'reading/'+article.id:'reading/topics';
 pairedReading={target,context,frame,epoch};
 location.hash=target;
 if(!article&&title)toast('暂未找到对应篇目，已打开阅读目录。');
}
function countMetric(label,num,hint=''){return `<div class="metric"><small>${label}</small><div class="number">${num}</div>${hint?`<div class="hint">${hint}</div>`:''}</div>`;}
function shell(body) {
 const labels = {home:'今日学习',book:'语境词本',listening:'听力',bank:'我的生词',
  stats:'学习记录',settings:'设置',reading:'阅读',synonyms:'写作同义替换',stem:'理工科英语'};
 const section = route.split('/')[0];
 const landing = ['book','bank','stats','settings','synonyms'].includes(route);
 const library = readingDirectory(route) || ['listening','listening/weekly','listening/practice'].includes(route);
 const signed = accountSession.status==='signed-in';
 const link = key => `<a class="nav-link${section===key?' active':''}" href="#${key}" ${section===key?'aria-current="page"':''}>
   ${navSvg(key)}<span>${labels[key]}</span></a>`;
 const brand = `<a class="brand" href="#home" aria-label="语境首页">${imprint}<span>语境</span></a>`;
 const now = new Date();
 const date = now.toLocaleDateString('zh-CN',{month:'long',day:'numeric'})+' '+
   now.toLocaleDateString('zh-CN',{weekday:'long'});
 const host = config.hostEntry && (globalThis.parent && globalThis.parent!==globalThis ? '/#study' : config.hostEntry);
 return `<div class="shell">
  <aside class="sidebar" id="site-menu" aria-label="语境导航">
   <div class="side-title">${brand}<button class="icon-button close-menu" aria-label="关闭导航" data-action="close-menu">${navSvg('close')}</button></div>
   <nav class="nav-links" aria-label="主导航">
    ${['home','book','bank','stats'].map(link).join('')}
    <div class="nav-divider" role="separator"></div>
    ${['listening','reading','synonyms','stem'].map(link).join('')}
   </nav>
   <div class="sidebar-bottom">${link('settings')}
    ${host?`<a class="host-link" target="_top" href="${esc(host)}">← 返回学习网站</a>`:''}
   </div>
  </aside>
  <button class="menu-shade" data-action="close-menu" aria-label="收起导航" tabindex="-1"></button>
  <div class="workspace${landing?' landing':''}">
   <header class="nav">
    <div class="mobile-title"><button class="icon-button" data-action="open-menu" aria-expanded="false" aria-controls="site-menu" aria-label="打开导航">${navSvg('menu')}</button>${brand}</div>
    <div class="workspace-location">${section==='home' ? `<h1>今日学习</h1><time>${date}</time>` : `<a href="#home">今日学习</a><span>/</span>${labels[section]||'学习'}`}</div>
    <div class="workspace-tools">
     <button class="quick-search" data-action="quick-lookup" aria-label="查词">${navSvg('search')}<span>查词</span><kbd>/</kbd></button>
     ${syncButton()}${appearanceControl()}
     <button class="account" data-action="account" aria-label="${accountLabel()}">
      <span class="account-avatar" aria-hidden="true">${signed?'我':'访'}</span><span>${accountLabel()}</span>
     </button>
    </div>
   </header>
   ${library?`<div class="library-heading"><div class="page-title"><h1>${labels[section]}</h1></div></div>`:''}
   ${body}
  </div>
 </div>`;
}
function setMenu(open) {
 const frame = document.querySelector('.shell');
 if (!frame) return;
 const toggle = frame.querySelector('[data-action="open-menu"]');
 frame.classList.toggle('menu-open',open);
 toggle.setAttribute('aria-expanded',String(open));
 frame.querySelector('.workspace').inert = open;
 (open ? frame.querySelector('.close-menu') : toggle).focus();
}
function resumeProgress(s) {
 if (s.mode==='dictation') return s.phase==='spelling' ? `听写 ${s.spellingIndex+1} / ${s.spellingQueue.length}` : `记忆 ${s.index+1} / ${s.queue.length}`;
 return `${s.mode==='spelling'?s.spellingIndex:s.index} / ${s.queue.length} 词`;
}
function home() {
 const vocabulary=trackState('words'), s=getStats(vocabulary,words);
 const bookStats=getStats(vocabulary,baseWords.length?baseWords:words);
 const scoped=getStats(state(),corpus.ranked(queryTopic).filter(w=>w.passages.length));
 const pending=getSessionStatus(vocabulary)==='pending';
 const session=vocabulary.session;
 const remaining=Math.min(scoped.newRemaining,s.dailyNewRemaining)+scoped.unfinished;
 const title=pending ? names[session.mode] : '语境记忆';
 const startReview=!remaining && scoped.due>0;
 const primary=pending ? 'resume' : startReview ? 'start-review' : remaining ? 'start-learn' : 'book';
 const label=pending ? '继续这一轮' : startReview ? '开始复习' : remaining ? '开始学习' : '查看词本';
 const review=button(`复习 ${scoped.due} 词`,'start-review','secondary');
 const intro=pending ? `<span>已完成 ${s.session.completed} / ${s.session.total} 词</span>` :
   `${remaining?`<span>待学 <b>${remaining}</b> 词</span>`:''}${scoped.due?`<span>待复习 <b>${scoped.due}</b> 词</span>`:''}${!remaining&&!scoped.due?'今天的计划已完成':''}`;
 return shell(`<main class="home">
  <section class="study-cover" aria-label="学习计划">
   <div class="cover-text">
    <div class="cover-kicker">${navSvg('book')}${pending?'接着上次学':esc(queryTopic||'全部话题')}</div>
    <h2>${title}</h2>
    <div class="cover-counts">${intro}</div>
    <div class="cover-actions">
     ${button(label+navSvg('arrow'),primary,'primary',pending?'data-track="words"':'')}
     ${!pending && primary!=='start-review' && scoped.due ? review : ''}
    </div>
   </div>
   ${sceneControl()}
  </section>
  <div class="home-layout">
   ${frequencyPanel()}
   <aside class="study-aside">
    <section class="day-plan" data-daily-plan>
     <div class="section-heading"><h2>今日进度</h2><button class="text-btn" data-action="settings">调整计划</button></div>
      <div class="plan-details">
       <div>完成新词<strong>${s.todayCompleted} <span>/ ${s.dailyPlan.total}</span></strong></div>
       <div>已复习<strong>${s.todayReviewed}</strong></div>
      </div>
     <div class="book-total">
      <button class="text-btn" data-action="book" aria-label="打开语境词本">词本进度</button><span>${bookStats.total-bookStats.newRemaining} / ${bookStats.total} 词</span>
     </div>
     <progress value="${bookStats.total-bookStats.newRemaining}" max="${bookStats.total||1}" aria-label="词本进度"></progress>
    </section>
    <div class="home-shortcuts"><div class="listen-link">${navSvg('listening')}${listeningEntry(listeningState())}</div>${bankSummary()}</div>
    <div class="home-foot"><button class="text-btn" data-action="about">词本说明</button>${accountSession.status==='guest'?'<button class="text-btn" data-action="account">登录保存学习记录</button>':''}</div>
   </aside>
  </div>
 </main>`);
}
function highlight(p){let out='',at=0;for(const span of [...(p.highlight||[])].sort((a,b)=>a.start-b.start)){if(span.start<at)continue;out+=esc(p.text.slice(at,span.start))+`<mark>${esc(p.text.slice(span.start,span.end))}</mark>`;at=span.end;}return out+esc(p.text.slice(at));}
function learningTop(s,current){
 const mixed=s.phase==='mixed';
 const spelled=s.mode==='spelling' && (s.phase==='complete'||s.phase==='spelling-result');
 const position=spelled?s.queue.length:s.phase==='memory'?current.index+1:s.phase==='spelling'?s.spellingIndex+1:s.index;
 return `<header class="learning-top"><span class="session-art" aria-hidden="true"></span>${icon('back','返回首页并暂停','leave')}<div class="session-progress"><span>${isSynonymSession(s)?'同义替换':names[s.mode]}</span><span class="thin-line"><span style="width:${mixed?s.mixedRound.progress.reduce((total,p)=>total+p.step/s.mixedRound.recipe.length,0)/s.mixedRound.wordIds.length*100:s.queue.length?((spelled?s.queue.length:s.mode==='spelling'?s.spellingIndex:current.memoryCompleted??s.index)/s.queue.length*100):100}%"></span></span><span>${mixed?`组内练习 · ${s.mixedRound.progress.filter(p=>p.completed).length} / ${s.mixedRound.wordIds.length} 词`:current.isRetry?`本轮再记 · 还剩 ${current.memoryRemaining} 词`:`${position} / ${s.phase==='spelling'?s.spellingQueue.length:s.queue.length}`}</span></div><div class="learning-tools">${appearanceControl()}${syncButton()}${current?.word && s.phase==='memory'?icon('star','收藏当前词','favorite',state().favorites.includes(current.wordId)?'selected':'')+icon('note','写笔记','note'):''}${s.phase!=='complete'?icon('pause','暂停','pause'):''}${icon('more','更多选项','session-more')}</div></header>`;}
function meaning(word,showTerm=true){return `<div class="meaning-panel">${showTerm?`<div class="term-row"><span class="term">${esc(word.term)}</span>${icon('sound','朗读单词','speak-word')}<span class="phonetic">${esc(word.phonetic||'')}</span></div>`:word.phonetic?`<span class="phonetic">${esc(word.phonetic)}</span>`:''}<p class="definition"><span class="pos">${esc(word.pos)}</span>${esc(word.meaning)}</p>${englishMeaning(word)}${word.collocations?.length?`<div class="collocations">${word.collocations.map(c=>`<span><strong>${esc(c.text)}</strong>${esc(c.meaning)}</span>`).join('')}</div>`:''}${state().notes[word.id]?`<p class="reader-note">${esc(state().notes[word.id])}</p>`:''}</div>`;}
function activeWordIds(){const s=state().session;if(!s)return[];const n=s.plan.groupSize,start=Math.floor((view().index||0)/n)*n;const ids=s.queue.slice(start,start+n),current=view().wordId;if(current&&!ids.includes(current))ids.push(current);return ids;}
function activeParagraphs(){
 const s=state().session,w=view().word;if(!w)return[];
 const topic=s.context?.topic??(corpus.topics.includes(s.context?.title)?s.context.title:'');
 const shared=(s.context?.paragraphIds||[]).map(id=>corpus.paragraphs.get(id)).filter(p=>p?.matches?.some(m=>m.wordId===w.id)&&(!topic||p.topics.includes(topic)));
 const own=corpus.forWord(w.id,topic,12,'exclude'),found=new Set(shared.map(p=>p.id));
 for(const p of own)if(!found.has(p.id)){shared.push(corpus.paragraphs.get(p.id)||p);found.add(p.id);}
 const originals=shared.slice(0,12);
 const extra=corpus.forWord(w.id,topic,4,'only').filter(p=>!originals.some(item=>item.id===p.id))
  .map(p=>corpus.paragraphs.get(p.id)||p);
 const rotate=list=>rotateMemoryPassages(list,state().history,w.id,view().isBrowsing?view().answer?.eventId:null);
 // Existing rounds without supplemental cards keep their original page order.
 const result=originals.some(isReadingHotlistPassage)?rotate([...originals,...extra]):[...rotate(originals),...rotate(extra)];
 return result.map(p=>memorySnippet(p,w.id)).filter(Boolean);
}
function currentAnchor(){
 const anchor=state().session?.context?.scroll;
 if(!anchor)return null;
 const v=view();
 return !v.isBrowsing&&anchor.wordId===v.wordId&&anchor.revealed===v.revealed ? anchor : null;
}
function passagePage(list){
 const anchor=currentAnchor(),saved=anchor?list.findIndex(p=>p.id===anchor.paragraphId):-1;
 return Math.max(0,Math.min(list.length-1,saved>=0?saved:state().session.passageIndex||0));
}
function paragraphMarkup(p,focusId,selectedIds=[]){
 const selected=new Set(selectedIds),spans=(p.matches||[]).filter(m=>m.wordId===focusId||selected.has(m.wordId)).flatMap(m=>m.highlight.map(h=>({...h,wordId:m.wordId})));
 const labels=new Map();for(const entry of Object.values(state().wordBank||{}))for(const form of new Set([entry.term,...(entry.forms||[]),...(entry.acceptedSpellings||[])].map(normalizeLookupTerm))){const candidates=labels.get(form)||[];candidates.push(entry);labels.set(form,candidates);}
 let at=0,out='';for(const token of wordTokens(p.text)){
  out+=esc(p.text.slice(at,token.start));const hit=spans.find(h=>h.start<=token.start&&h.end>=token.end);
  const candidates=labels.get(token.form)||[],exactBank=candidates.find(w=>w.origins?.some(o=>o.paragraphId===(p.parentParagraphId||p.id)&&o.start===(p.sentenceStart||0)+token.start&&o.end===(p.sentenceStart||0)+token.end))||candidates.find(w=>normalizeLookupTerm(w.term)===token.form)||(candidates.length===1?candidates[0]:null);
  const label=exactBank?.label==='known'?'known-token':exactBank?.label==='unknown'?'unknown-token':'';
  let text=esc(token.text);if(hit)text=`<mark class="${hit.wordId===focusId?'focus-word':'shared-word'}" data-term="${esc(wordById(hit.wordId)?.term)}">${text}</mark>`;
  out+=`<span class="word-token ${label}" data-action="lookup-word" data-token="${esc(token.text)}" data-pid="${esc(p.id)}" data-start="${token.start}" data-end="${token.end}" title="标记 ${esc(token.text)}：会 / 不会">${text}</span>`;at=token.end;
 }
 return out+esc(p.text.slice(at));
}
function passageCard(p,v){
 const selected=activeWordIds(),hits=(p.matches||[]).filter(m=>selected.includes(m.wordId));
 const hasFocus=hits.some(m=>m.wordId===v.wordId),others=hits.filter(m=>m.wordId!==v.wordId);
 return `<article class="corpus-card ${hasFocus?'has-focus':''}" data-pid="${esc(p.id)}">
   <div class="corpus-card-heading">
    <span>${esc(p.topics?.join(' / ')||'文章正文')}${!hasFocus?' · 同组词':p.isFragment?' · 节选':''}</span>
    <button class="icon-button" aria-label="朗读这段语料" data-action="speak-passage" data-pid="${esc(p.id)}">${navSvg('sound')}</button>
   </div>
   <p class="passage" lang="en" data-pid="${esc(p.id)}">${paragraphMarkup(p,v.wordId,selected)}</p>
   ${others.length?`<p class="shared-terms">同组词 ${others.map(m=>`<span>${esc(wordById(m.wordId).term)}${v.revealed?' · '+esc(wordById(m.wordId).meaning):''}</span>`).join('')}</p>`:''}
   <div class="source-line">
    <button class="source-button" data-action="source" data-pid="${esc(p.memoryParentId||p.id)}" title="查看上下文">${esc(p.sourceLabel||'查看上下文')} ↗</button>
    ${translationMarkup(p)}
   </div>
  </article>`;
}
function learning(){
 const s=state().session;if(!s)return home();if(s.mode==='dictation')return listeningLearning(state(),listeningWords,listeningAudio,syncButton());const v=view();if(isSynonymSession(s))return `<div class="learning syn-learning">${learningTop(s,v)}${synonymLearningContent(synonymBook,state(),v)}</div>`;let content='';
 if(!lookupEngine&&s.queue.some(id=>state().wordBank?.[id]))content='<main class="loading">正在恢复个人词库的原文句子…</main>';
 else if(s.paused)content=`<main class="paused"><h1>已暂停</h1>${button('继续学习','resume','primary')}</main>`;
 else if(s.phase==='complete')content=complete(s);
 else if(s.phase==='spelling-result')content=spellingResult(s);
 else if(s.phase==='spelling')content=spelling(s,v);
 else if(s.phase==='mixed')content=mixedPractice(s);
 else if(v.word){const list=activeParagraphs(),w=v.word,page=passagePage(list),p=list[page],pending=s.pendingGrade;
 const controls=v.isBrowsing?button('回到当前词','return-current','primary'):button('不认识','grade-forgot',pending==='forgot'?'choice-picked':'',`aria-pressed="${pending==='forgot'}" data-word="${esc(w.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}" title="本轮继续出现，直到认识"`)+button('认识','grade-known',pending==='known'?'choice-picked':'',`aria-pressed="${pending==='known'}" data-word="${esc(w.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}" title="认识了，拉长后续复习间隔"`)+button('标为熟词','dismiss-current','skip-known',`data-word="${esc(w.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}" title="双击确认，今后跳过这个词"`);
 content=`<main class="reader memory-stage">
  <div class="reader-heading">
   <h1 class="memory-target">${v.isBrowsing?'<small>回看</small>':''}<strong class="focus-label" lang="en">${esc(w.term)}</strong>${icon('sound','朗读单词','speak-word')}</h1>
   <button class="text-btn" data-action="lookup-input">${navSvg('search')}查词</button>
  </div>
  <section class="memory-card" aria-label="当前词的语料记忆卡">
   <div class="corpus-reader card-reading" data-reader-key="${esc(readerKey())}:${page}">
    ${p?passageCard(p,v):'<p class="empty">此词的原文待补。</p>'}
    <nav class="passage-navigation" aria-label="切换当前词的语料">
     <button data-action="passage-prev" ${page<=0?'disabled':''}>← 上一句</button>
     <span class="passage-counter">${list.length?page+1:0} / ${list.length}</span>
     <button data-action="passage-next" ${page>=list.length-1?'disabled':''}>下一句 →</button>
    </nav>
    ${v.revealed?`<div class="recall-answer">${meaning(w,false)}</div>`:
      '<div class="recall-prompt"><button class="text-btn" data-action="reveal">查看词义</button></div>'}
   </div>
  </section>
 </main>
 <footer class="learning-footer memory-footer">
  <div class="footer-side"><button data-action="previous" ${s.index?'':'disabled'}>上一词</button></div>
  <div class="footer-actions">${controls}</div>
  <div class="footer-side">${pending&&!v.isBrowsing?button('继续 →','grade-continue','primary',`data-word="${esc(w.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}"`):'<span class="keyboard">← 不认识　→ 认识</span>'}</div>
 </footer>`;}
 return `<div class="learning ${s.phase==='mixed'?'mixed-learning':''}">${learningTop(s,v)}${content}</div>`;
}
function readerKey(){const s=state().session;return s?`${store.identity?.uid||'guest'}:${s.id}:${s.browseIndex}:${view().wordId}:${Number(view().revealed)}`:'';}
async function saveAnchor(){
 clearTimeout(scrollTimer);
 const s=state().session,reader=document.querySelector('.corpus-reader');if(!s?.context||!reader||s.paused||view().isBrowsing)return;
 const top=reader.getBoundingClientRect().top;
 const cards=[...reader.querySelectorAll('.corpus-card')],active=cards.find(el=>el.getBoundingClientRect().bottom>top+70)||cards.at(-1);
 if(!active)return;
 const index=s.context.paragraphIds.indexOf(active.dataset.pid),offset=Math.round(top-active.getBoundingClientRect().top);
 const previous=s.context.scroll;
 if(previous?.wordId===view().wordId&&previous.paragraphId===active.dataset.pid&&previous.offset===offset&&previous.revealed===s.revealed)return;
 return update({type:'CONTEXT_PASSAGE',...(index>=0?{index}:{}),wordId:view().wordId,sessionId:s.id,scroll:{wordId:view().wordId,paragraphId:active.dataset.pid,offset}},true);
}
function restoreAnchor(){requestAnimationFrame(()=>{
 const reader=document.querySelector('.corpus-reader'),saved=currentAnchor();
 if(!reader||!saved)return;
 const card=reader.querySelector(`[data-pid="${CSS.escape(saved.paragraphId)}"]`);
 if(card)reader.scrollTop+=card.getBoundingClientRect().top-reader.getBoundingClientRect().top+saved.offset;
});}

const mixedNames={meaning:'英文选中文',word:'中文选英文',spelling:'独立拼写',recall:'无提示回忆'};
function mixedPractice(s){
 const r=s.mixedRound,q=currentMixedQuestion(r),f=r.feedback,completed=r.progress.filter(p=>p.completed).length;
 const answer=q.type==='meaning'?q.meaning:q.term;
 let body='';
 if(['meaning','word'].includes(q.type))body=`<div class="mixed-options">${q.options.map((o,i)=>`<button class="mixed-option ${f?(o.id===q.correctAnswer?'is-correct':o.id===f.selectedAnswer?'is-wrong':''):''}" data-action="mixed-answer" data-answer="${esc(o.id)}" data-question="${esc(q.id)}" ${f?'disabled':''}><span>${i+1}</span>${esc(o.label)}</button>`).join('')}</div>${f?'':button('暂时想不起','mixed-forgot','text-btn',`data-question="${esc(q.id)}"`)}`;
 else if(q.type==='spelling')body=`<label class="sr-only" for="mixed-input">输入英文单词</label><input id="mixed-input" placeholder="输入英文单词" class="spell-input" value="${esc(s.mixedInput)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ${f?'readonly':''} aria-label="输入英文单词">${s.mixedRevealed&&!f?`<p class="mixed-answer">${esc(q.term)}</p>`:''}${f?'':`<div class="inline-actions">${button('检查拼写','mixed-submit','primary',`data-question="${esc(q.id)}"`)}${button('查看答案，再练一次','mixed-spell-skip','',`data-question="${esc(q.id)}"`)}</div>`}`;
 else body=`${s.mixedRevealed||f?`<p class="mixed-answer">${esc(q.meaning)}</p>${f?'':`<div class="inline-actions">${button('还需再记','mixed-answer','',`data-answer="forgot" data-question="${esc(q.id)}"`)}${button('独立想起了','mixed-answer','primary',`data-answer="known" data-question="${esc(q.id)}"`)}</div>`}`:button('显示释义，核对回忆','mixed-reveal','primary')}`;
 return `<main class="mixed-stage"><p class="eyebrow">${esc(mixedNames[q.type])} · 本词第 ${q.step+1} 步</p><h1 class="mixed-prompt">${esc(q.prompt)}</h1>${body}${f?`<div class="mixed-feedback ${f.correct?'':'retry'}" role="status"><strong>${f.correct?'本步完成':'本词从第一步重新练习，稍后再次出现'}</strong><p>${esc(answer)}${q.type==='meaning'?'':` · ${esc(q.meaning)}`}</p></div>`:''}<p class="subtle mixed-status">本组 ${completed} / ${r.wordIds.length} 词完成 · 连续通过 ${r.recipe.length} 步完成一个词</p></main><footer class="learning-footer"><div class="footer-side">${button('暂停','pause','text-btn')}</div><div class="footer-actions">${f?button('继续 →','mixed-next','primary',`data-question="${esc(q.id)}"`):''}</div><div class="footer-side"></div></footer>`;
}
function spelling(s,v){const w=v.word,r=v.spellingResult;const feedback=r?(r.correct?'拼对了':r.hinted&&r.matched?'借助提示拼对了':'再记一下这个词'):'';return `<main class="spell"><span class="eyebrow">${s.spellingRound?'再拼一次':'根据词义拼写单词'}</span><p class="spell-meaning">${esc(w.meaning)}</p><label class="sr-only" for="spelling-input">输入英文单词</label><input id="spelling-input" class="spell-input" value="${esc(s.spellingInput)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ${s.spellingRevealed?'readonly':''} placeholder="输入英文单词" aria-label="输入英文单词">${s.spellingHinted&&!r?`<div class="spell-hint">${esc(w.term.slice(0,s.hintLevel))}${'·'.repeat(Math.max(0,w.term.length-s.hintLevel))}</div>`:''}<div class="spell-feedback ${r&&!r.correct?'wrong':''}" role="status">${feedback}${r?`<span class="correct-answer">${esc(w.term)}</span>`:''}</div></main><footer class="learning-footer"><div class="footer-side">${s.spellingRevealed?'':icon('light','提示一个字母','spell-hint')}${s.spellingRevealed?'':'<button data-action="spell-skip">不会拼</button>'}</div><div class="footer-actions">${s.spellingRevealed?button('下一词 →','spell-next','primary'):button('检查拼写','spell-submit','primary')}</div><div class="footer-side"><span class="keyboard">Enter ${s.spellingRevealed?'下一词':'检查'}</span></div></footer>`;}
function spellingResult(s){const wrong=s.spellResults.filter(r=>!r.correct);return `<main class="result"><div class="result-symbol">✓</div><h1>本组拼写完成</h1><div class="result-summary">${countMetric('独立拼对',s.spellResults.length-wrong.length)}${countMetric('再记一遍',wrong.length)}</div><div class="result-list">${s.spellResults.map(r=>`<div class="result-word"><strong>${esc(wordById(r.wordId).term)}</strong><span>${esc(wordById(r.wordId).meaning)}</span><span class="word-result">${r.correct?'✓':r.hinted?'用过提示':'再练'}</span></div>`).join('')}</div><div class="inline-actions" style="justify-content:center">${wrong.length?button(`只练错词（${wrong.length}）`,'retry-wrong'):''}${button(s.index>=s.queue.length||s.mode==='spelling'?'查看本轮结果':'继续下一组 →','continue','primary')}</div></main>`;}
function dueText(p){if(!p)return '未学习';if(p.status==='familiar')return '已标熟';if(!p.dueAt)return '未安排复习';const mins=Math.ceil((p.dueAt-Date.now())/60000);return mins<=0?'待复习':mins<60?`${mins} 分钟后复习`:mins<1440?`${Math.ceil(mins/60)} 小时后复习`:`${Math.ceil(mins/1440)} 天后复习`;}
function complete(s){if(s.emptyReason)return `<main class="result"><div class="result-symbol">✓</div><h1>${s.emptyReason==='nothing-due'?'现在没有到期单词':'本次计划已完成'}</h1><p class="info-block">${s.emptyReason==='nothing-due'?'可以先学新词，或从词本里选词速刷。':'可以调整每日数量，或去词本里选词练习。'}</p>${button('返回学习首页','home','primary')}${button('打开词本','book')}</main>`;const sum=s.summary;return `<main class="result"><div class="result-symbol">✓</div><h1>本轮学习完成</h1><div class="result-summary">${sum.mode==='spelling'?countMetric('本轮单词',s.queue.length)+countMetric('拼写次数',sum.spellingAttempts)+countMetric('独立拼对',sum.spellingCorrect):countMetric('本轮学习',sum.studied)+countMetric('记住了',sum.known)+countMetric('再复习',sum.forgot)}</div><div class="result-list">${s.queue.map(id=>`<div class="result-word"><strong>${esc(wordById(id).term)}</strong><span>${esc(wordById(id).meaning)}</span><button class="word-result text-btn" data-action="familiar" data-word="${esc(id)}">${dueText(state().progress[id])}${state().progress[id]?.status==='familiar'?'':' · 标熟'}</button></div>`).join('')}</div><div class="inline-actions" style="justify-content:center">${button('返回首页','home','primary')}${button('再练这一组','practice-session')}${s.mode==='learn'?button('继续学新词 →','start-learn'):''}</div></main>`;}
function topicSelect(){return `<label class="topic-select"><select data-topic aria-label="按文章话题检索"><option value="">全部话题</option>${corpus.topics.map(t=>`<option value="${esc(t)}" ${queryTopic===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;}
function filteredWords(){const list=(baseWords.length?baseWords:words).filter(w=>(!search||`${w.term} ${w.meaning}`.toLowerCase().includes(search.toLowerCase()))&&(filter==='all'||filter==='favorites'&&state().favorites.includes(w.id)||filter==='notes'&&state().notes[w.id]||filter==='new'&&newWords(state(),[w]).length||filter==='familiar'&&state().progress[w.id]?.status==='familiar'||filter==='learned'&&Number.isFinite(state().progress[w.id]?.introducedAt)));return corpus.ranked(queryTopic,list,wordSort);}
function frequencyPanel() {
 const available=corpus.ranked(queryTopic,baseWords.length?baseWords:words,wordSort).filter(w=>w.passages.length);
 const list=newWords(state(),available).slice(0,6);
 const row=w=>{
  const saved=state().favorites.includes(w.id), id=esc(w.id), term=esc(w.term);
  return `<div class="preview-row">
    <button class="preview-term" data-action="word-detail" data-word="${id}"><strong lang="en">${term}</strong></button>
    <button class="icon-button" data-action="preview-sound" data-word="${id}" aria-label="朗读 ${term}">${navSvg('sound')}</button>
    <button tabindex="-1" class="preview-meaning" data-action="word-detail" data-word="${id}">${w.pos?`<i>${esc(w.pos)}</i>`:''}${esc(w.meaning)}</button>
    <button class="icon-button ${saved?'selected':''}" data-action="favorite" data-word="${id}" aria-pressed="${saved}" aria-label="${saved?'取消收藏':'收藏'} ${term}">${navSvg('star')}</button>
   </div>`;
 };
 return `<section class="frequency-panel">
  <div class="section-heading"><h2>新词预览</h2>${topicSelect()}</div>
  <div class="frequency-preview">${list.length?list.map(row).join(''):'<p class="empty">这个话题的新词已学完，可以换个话题。</p>'}</div>
  <button class="text-btn frequency-footer" data-action="book">${queryTopic?'查看本话题单词':`查看全部 ${baseWords.length} 词`} ${navSvg('arrow')}</button>
 </section>`;
}
function canStudy(word){
 return state().progress[word.id]?.status!=='familiar' && (!word.bankEntry || word.bankEntry.ready);
}
function book(){
 const list=filteredWords();
 const available=list.filter(canStudy);
 const practice=button('速刷','practice-filter','primary',available.some(w=>w.passages.length)?'':'disabled');
 const spell=button('拼写','spelling-filter','',available.length?'':'disabled');
 return shell(`<main class="content"><div class="page-title"><h1>语境词本</h1><button class="button" data-action="print">导出词表</button></div><div class="toolbar book-tools"><input class="search" type="search" placeholder="搜索单词或词义" aria-label="搜索单词或词义" value="${esc(search)}"><details class="book-options" ${queryTopic||filter!=='all'||wordSort!=='topic'?'open':''}><summary>筛选与排序</summary><div class="toolbar">${topicSelect()}<select class="sort-select" data-sort aria-label="词表排序"><option value="topic" ${wordSort==='topic'?'selected':''}>${queryTopic?'按话题相关度':'默认顺序'}</option><option value="original" ${wordSort==='original'?'selected':''}>原词表顺序</option></select></div><div class="filters">${[['all','全部'],['new','未学'],['learned','已学'],['familiar','熟词'],['favorites','收藏'],['notes','笔记']].map(([id,title])=>`<button class="chip ${filter===id?'active':''}" data-action="filter" data-filter="${id}">${title}</button>`).join('')}</div></details></div><div class="section-heading"><p class="subtle">共 ${list.length} 词</p><div class="inline-actions">${practice}${spell}</div></div><div class="word-list">${list.length?list.map(w=>`<div class="word-row"><button class="word-open" data-action="word-detail" data-word="${esc(w.id)}">${esc(w.term)}</button><span class="word-meaning">${esc(w.meaning)}</span><span class="word-status">${w.readingHotlistWord?'九分 DDDD':`${w.semanticFrequency?.acceptedArticleCount||0} / 132 篇`}<br>${w.passages.length?`${w.passages.length} 段语料`:'语料待补'}</span><button class="icon-button ${state().favorites.includes(w.id)?'selected':''}" data-action="favorite" data-word="${esc(w.id)}" aria-label="${state().favorites.includes(w.id)?'取消收藏':'收藏'} ${esc(w.term)}"><svg viewBox="0 0 24 24">${icons.star}</svg></button></div>`).join(''):'<p class="empty">没有符合当前筛选的词。<br>可以换个话题或搜索条件。</p>'}</div><p class="sample-note">剑雅词频按 132 篇阅读正文统计。九分选词标有 DDDD 来源。</p></main>`);}

function dictationDetails(sessionId){
 return listeningResults(listeningAttempts(trackState('listening'),sessionId),listeningWords,state());
}
function recordWordIds(run,attempts){
 if(run.mode==='dictation'){
  const answers=(attempts||listeningAttemptsBySession(trackState('listening'))).get(run.sessionId)||[];
  return [...new Set(answers.map(e=>e.wordId))];
 }
 return [...new Set(state().history.filter(e=>e.sessionId===run.sessionId&&e.type===(run.mode==='spelling'?'spelling':'memory')&&!e.undone).map(e=>e.wordId))];}
function recordStatus(run){return ({complete:'已完成',archived:'已保留旧词本轮次',active:'进行中',paused:'已暂停'})[run.outcome]||'提前结束';}
function recordRuns(attempts){
 const runs=state().history.filter(e=>e.type==='session').slice().reverse();
 for(const track of ['words','synonyms','listening']){
  const s=sessionFor(state(),track);
  if(!s||s.phase==='complete'||runs.some(r=>r.sessionId===s.id))continue;
  const run={id:s.id,sessionId:s.id,mode:s.mode,at:s.lastActionAt,outcome:s.paused?'paused':'active'};
  run.studied=recordWordIds(run,attempts).length;
  if(run.studied)runs.push(run);
 }
 runs.sort((a,b)=>b.at-a.at);
 return runs;
}
function records(){const s=stats(),attempts=listeningAttemptsBySession(trackState('listening')),runs=recordRuns(attempts);return shell(`<main class="content"><div class="page-title"><div><h1>学习记录</h1></div>${button('导出记录','export')}</div><div class="stats-grid">${[['累计学词',s.learned],['今日新学',s.todayLearned],['今日复习',s.todayReviewed],['收藏单词',s.favorites]].map(([l,n])=>`<div class="stat-card"><small>${l}</small><strong>${n}</strong></div>`).join('')}</div><div class="section-heading"><h2>最近练习</h2><span class="subtle">${runs.length} 轮</span></div>${runs.length?runs.map(r=>`<div class="history-row"><div><strong>${names[r.mode]}</strong><p class="subtle">${new Date(r.at).toLocaleString('zh-CN')}</p></div><span>${recordWordIds(r,attempts).length} 词 · ${recordStatus(r)}</span><button class="text-btn" data-action="history-detail" data-id="${esc(r.id)}">查看 →</button></div>`).join(''):'<p class="empty">还没有学习记录。<br><button class="text-btn" data-action="home">回到今日学习 →</button></p>'}<p class="sample-note">${accountSession.status==='signed-in'?'每次作答后自动保存。':'试学记录保留到刷新页面为止。'}</p></main>`);}
function settings(){const s=state().settings;return shell(`<main class="content"><div class="page-title"><div><h1>学习设置</h1></div></div><div class="settings-section"><div class="setting-row"><div>每日新词<small>需要记忆的新词数，熟词跳过后自动补位</small></div><select data-setting="newPerDay" aria-label="每日新词">${[5,10,15,20,25,30,50,100,300].map(n=>`<option value="${n}" ${s.newPerDay===n?'selected':''}>${n} 词</option>`).join('')}</select></div><div class="setting-row"><div>每组词数<small>新词分组练习，复习按到期数量安排</small></div><select data-setting="groupSize" aria-label="每组词数">${[1,5,6,10,15,20].map(n=>`<option value="${n}" ${s.groupSize===n?'selected':''}>${n} 词</option>`).join('')}</select></div>${[['mixedPractice','组内组合练习','读原句、双向选义、拼写（可选）、独立回忆'],['spellAfterLearn','新词学后拼写','每组语料记忆完成后，检验拼写'],['spellAfterReview','复习后拼写','全部到期词复习后，检验拼写'],['autoSpeak','自动朗读语料','浏览器语音朗读，跟随语料切换']].map(([id,title,hint])=>`<label class="setting-row"><span>${title}<small>${hint}</small></span><input class="switch" type="checkbox" data-setting="${id}" ${s[id]?'checked':''} aria-label="${title}"></label>`).join('')}<div class="setting-row"><span>发音</span><select data-setting="voice" aria-label="发音"><option value="en-GB" ${s.voice==='en-GB'?'selected':''}>英式</option><option value="en-US" ${s.voice==='en-US'?'selected':''}>美式</option></select></div></div><div class="setting-row"><div>网站账号<small>账号沿用网站，词本进度独立</small></div>${button(accountSession.status==='signed-in'?'账号信息':'登录','account')}</div><div class="inline-actions">${button('导出记录','export')}${button('语料与版本说明','about')}</div></main>`);}
let dailyPlanRun=null,dailyPlanRetryAt=0,synonymDay;
const isSynonymCatalogue=()=>route==='synonyms'||route.startsWith('synonyms/');
function refreshDailyPages(foreground=false){
 if(!store||document.visibilityState!=='visible')return;
 syncRanking();
 if(route==='home'&&(foreground||ensureDailyPlan(state(),Date.now(),words.map(w=>w.id))!==state()))render();
 if(isSynonymCatalogue()&&synonymDay!==new Date().toDateString())render();
}
function saveDailyPlan(){
 if(!store || route!=='home' || !['signed-in','guest'].includes(accountSession.status) || dailyPlanRun || Date.now()<dailyPlanRetryAt)return;
 const ids=words.map(w=>w.id);
 if(ensureDailyPlan(state(),Date.now(),ids)===state())return;
 dailyPlanRun=Promise.resolve().then(()=>store.update(s=>ensureDailyPlan(s,Date.now(),ids)))
  .catch(error=>{dailyPlanRetryAt=Date.now()+30000;toast(error.message);})
  .finally(()=>{dailyPlanRun=null;});
}
const flowController = createListeningFlowController({
 state, update, begin: (source,ids)=>source?handleListening(source,null,ids):beginListening(), playAudio: playListening, stopAudio: stopListeningAudio,
 audioBusy: () => listeningAudio.busy, owner: () => identityEpoch,
});
document.addEventListener('keydown', guardComposition, true);
document.addEventListener('keydown', event=>{if(route==='learn')flowController.keyboard(event);}, true);
let linkedPlayer=null;
function syncRanking(){
 if(readingDirectory(route)?.source==='high-frequency'){
  const root=app.querySelector('[data-reading-root]');
  if(root)import('../reading/view.js?v=yj-answer-1').then(({refreshReadingRanking})=>refreshReadingRanking(root));
  return;
 }
 if(document.hidden||!['listening','listening/weekly'].includes(route)||listeningSeed)return;
 refreshRanking()?.then(()=>{
  const list=app.querySelector('.week-list');
  if(!list)return;
  const menu=app.querySelector('.listen-index');
  const scroll=list.scrollTop,focus=menu.contains(document.activeElement)?document.activeElement.hash:null;
  const updated=document.createElement('template');
  updated.innerHTML=listeningHub(listeningState(),route,new URLSearchParams(location.hash.split('?')[1]));
  const panel=updated.content.querySelector('.listen-index');
  menu.replaceWith(panel);
  panel.querySelector('.week-list').scrollTop=scroll;
  if(focus)Array.from(panel.querySelectorAll('a')).find(a=>a.hash===focus)?.focus({preventScroll:true});
 });
}

let composingEditor=null;
document.addEventListener('compositionstart',event=>{composingEditor=event.target;});
document.addEventListener('compositionend',()=>{composingEditor=null;});
function canRestoreProgress(){
 if(quietPending || composingEditor?.isConnected || linkedPlayer?.editing())return false;
 const note=document.querySelector('#note-text');
 if(note && dialog.open && note.value!==note.defaultValue)return false;
 const input=document.querySelector('#spelling-input, #mixed-input');
 if(!input || input.readOnly || input.disabled)return true;
 const session=state().session;
 const saved=input.id==='mixed-input'?session?.mixedInput:session?.newWordFlow?.input??session?.spellingInput;
 return input.value===(saved??'');
}
function inputPrompt(s){
 return s && JSON.stringify([s.id,s.phase,s.index,s.spellingIndex,s.spellingRound,s.spellingRevealed,
   s.phase==='mixed'?currentMixedQuestion(s.mixedRound)?.id:null,s.newWordFlow?.index,s.newWordFlow?.phase]);
}
function render(){
 if(!store||quietPending>0&&!identityRenderPending)return;
 const params=new URLSearchParams(location.hash.split('?')[1]);
 const linked=route==='listening/practice'||route.startsWith('listening/weekly/')||route==='listening/connected'||route==='listening/paraphrase';
 if(linkedPlayer && (linkedPlayer.route!==route||identityRenderPending)){
  linkedPlayer.dispose();
  linkedPlayer=null;
 }
 if(linked){
  if(linkedPlayer){
   linkedPlayer.refresh();
   const status=app.querySelector('.workspace-tools .sync-status');
   if(status)status.textContent=syncLabel();
   return;
  }
  if(!identityRenderPending && app.querySelector('[data-linked-loading]')?.dataset.linkedLoading===route)return;
  identityRenderPending=false;
  if(!store.ready||(!store.identity&&accountSession.status!=='guest')){
   app.innerHTML=shell('<main class="loading" role="status">正在恢复听力记录…</main>');
   return;
  }
  const owner=identityEpoch,playerRoute=route;
  refreshAppearance(false);
  app.innerHTML='<div data-linked-loading><p class="loading" role="status">正在载入题目和录音…</p></div>';
  const root=app.querySelector('[data-linked-loading]');
  root.dataset.linkedLoading=playerRoute;
  import('./linked-listening.js?v=yj-1213-exam-1').then(async ({mountPlayer,loadClips})=>{
   const clips=await loadClips(playerRoute);
   if(root.isConnected && owner===identityEpoch && route===playerRoute){
    const query=new URLSearchParams(location.hash.split('?')[1]);
    const wrap=body=>shell(listeningHub(listeningState(),playerRoute,query,body));
    linkedPlayer=mountPlayer(root,clips,store,syncButton,playerRoute,wrap,listeningSources);
    root.removeAttribute('data-linked-loading');
   }
  }).catch(error=>{
   if(!root.isConnected)return;
   root.removeAttribute('data-linked-loading');
   if(error.message==='本篇暂无录音'){
    root.innerHTML='<p class="loading" role="status">本篇录音正在整理。<a href="#listening/weekly">返回 DDDD 7 天热榜</a></p>';
    return;
   }
   root.innerHTML='<p class="loading" role="alert">录音加载失败。<button>重试</button>　<a href="#listening">返回听力</a></p>';
   root.querySelector('button').onclick=render;
  });
  return;
 }
 if(route==='learn' && store.identity && store.ready===false){
  const offline=store.syncStatus.phase==='offline';
  app.innerHTML=shell('<main class="loading" role="status">'+(offline?'正在重连，连接恢复后会自动打开上次的题目。':'正在取回上次的题目…')+'</main>');
  return;
 }
 const canPreserveInput=!identityRenderPending,previousInput=document.querySelector('#spelling-input, #mixed-input');
 identityRenderPending=false;
 const focused=document.activeElement,choiceId=focused?.dataset?.listenChoice,selectionOpen=document.querySelector('.listen-selection')?.open;
 const menuOpen=!!document.querySelector('.appearance[open]'),scene=document.querySelector('[data-listen-scene]')?.dataset.listenScene;
 const themeFocus=focused?.closest?.('.appearance')?(focused.dataset.styleChoice?`[data-style-choice="${focused.dataset.styleChoice}"]`:focused.dataset.themeChoice?`[data-theme-choice="${focused.dataset.themeChoice}"]`:focused.matches('[data-theme-auto]')?'[data-theme-auto]':'.appearance>summary'):null;
 refreshAppearance(route==='learn'&&!!state().session&&state().session.phase!=='complete');
  if (route==='stem') {
   const owner = accountSession.status==='signed-in' ? accountSession.user.uid : 'guest';
   const waiting = accountSession.status==='checking';
   const existing = app.querySelector('[data-stem-root]');
   if (!waiting && existing?.dataset.owner===owner) return;
   app.innerHTML = shell('<main class="content" data-stem-root><p role="status">' +
    (waiting ? '正在恢复登录状态…' : '正在打开理工科英语…') + '</p></main>');
   if (waiting) return;
   const root = app.querySelector('[data-stem-root]');
   root.dataset.owner = owner;
   import('../stem/view.js?v=yj-1213-exam-1').then(({renderStem}) => {
    if (root.isConnected) return renderStem(root, owner);
   }).catch(() => {
    if (!root.isConnected) return;
    root.replaceChildren('理工词本暂时加载失败。');
    const retry = document.createElement('button');
    retry.className = 'text-btn';
    retry.textContent = '重试';
    retry.onclick = () => { delete root.dataset.owner; render(); };
    root.append(retry);
   });
   return;
  }
  const jiufenPart=localReadingPart(route);
  if(jiufenPart){renderJiufenReading(jiufenPart);return;}
  if(route==='reading'||route.startsWith('reading/')){
   const readingRoute=route,readingOwner=accountSession.status==='signed-in'?accountSession.user.owner:'';
   const previousReading=document.querySelector('[data-reading-root]');
   if(readingRoute.startsWith('reading/exam/')&&!readingDirectory(readingRoute)&&
      previousReading?.dataset.readingRoute===readingRoute&&previousReading.dataset.readingOwner===readingOwner){
    const status=app.querySelector('.sync-status');
    if(status)status.textContent=syncLabel();
    return;
   }
   const source=pairedReading?.target===readingRoute && pairedReading.epoch===identityEpoch ? pairedReading : null;
   const pair=source?.frame?.isConnected ? source : null;
   const page=shell('<main class="content reading" data-reading-root><p>正在加载阅读材料…</p></main>');
   if(pair){
    // Keep the actual question frame mounted, including its answer and scroll position.
    pair.frame.parentElement.hidden=true;
    app.querySelector('.shell')?.remove();
    app.insertAdjacentHTML('beforeend',page);
   }else app.innerHTML=page;
   let root=app.querySelector('[data-reading-root]');
   if(canPreserveInput&&previousReading?.dataset.readingRoute===readingRoute&&previousReading.dataset.readingOwner===readingOwner){root.replaceWith(previousReading);root=previousReading;}
   root.dataset.readingRoute=readingRoute;root.dataset.readingOwner=readingOwner;
   app.querySelector('.workspace-location').lastChild.textContent='阅读';
   import('../reading/view.js?v=yj-answer-1').then(({renderReading})=>{
    if(root.isConnected&&route===readingRoute)return renderReading(root,readingRoute,{
     fromLearning:readingFromLearning,ensureLookup,getWordFrequency:form=>ensureLookup().then(engine=>frequencyLabel(engine,form)),
     importSeedForOwner,getAccountSession:()=>accountSession,toast,
     jiufenContext:source?.context,
     ...(pair?{backToJiufen:()=>history.back()}:{})
    });
   }).catch(error=>{if(root.isConnected)root.textContent=error.message;});
   return;
  }
 const previous=document.querySelector('.corpus-reader'),oldKey=previous?.dataset.readerKey,top=previous?.scrollTop||0;
 syncBank();queryTopic=state().settings.studyTopic||'';const active=route==='learn';if(!active||state().session?.phase!=='memory'||state().session?.paused)sentenceTranslation.select(null,'');app.innerHTML=active?learning():isSynonymCatalogue()?shell(synonymCatalogue(synonymBook,trackState('synonyms'),categoryFromRoute(route))):route==='book'?book():route==='bank'?bankPage():(route==='listening'&&!listeningSeed||route==='listening/weekly')?shell(listeningHub(listeningState(),route,params)):route==='listening/words'||route==='listening'?shell(listeningPage(listeningState(),listeningWords,{importPending:!!listeningSeed,loadError:listeningLoadError,persistent:!!store.identity?.uid})):route==='stats'?records():route==='settings'?settings():home();
 syncRanking();
 if(route==='listening/weekly'&&params.has('paper')){
  const href='#listening/weekly/'+encodeURIComponent(params.get('paper'));
  const title=Array.from(app.querySelectorAll('.week-title')).find(a=>a.hash===href);
  if(title)requestAnimationFrame(()=>title.scrollIntoView({block:'nearest'}));
 }
 if(isSynonymCatalogue())synonymDay=new Date().toDateString();
 saveDailyPlan();
 flowController.syncAudio();
 const reader=document.querySelector('.corpus-reader');
 if(reader){if(oldKey===reader.dataset.readerKey)reader.scrollTop=top;else restoreAnchor();reader.addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(saveAnchor,220);},{passive:true});}
 const selection=document.querySelector('.listen-selection');if(selection&&selectionOpen!==undefined)selection.open=selectionOpen;
 const sameScene=scene===document.querySelector('[data-listen-scene]')?.dataset.listenScene;
 const nextInput=document.querySelector('#spelling-input, #mixed-input');
 // A sync acknowledgement may replace the state object without changing the prompt.
 // Retain the live editor (including selection) only when its saved value agrees.
 if(canPreserveInput&&(scene||state().session?.phase==='mixed')&&sameScene&&previousInput&&nextInput&&previousInput.id===nextInput.id&&previousInput.value===nextInput.value&&previousInput.readOnly===nextInput.readOnly)nextInput.replaceWith(previousInput);
 if(menuOpen&&sameScene){const menu=document.querySelector('.appearance');if(menu)menu.open=true;}
 const restoreFocus=choiceId?document.querySelector(`[data-listen-choice="${choiceId}"]`):menuOpen&&sameScene&&themeFocus?document.querySelector(themeFocus):null;
 if(restoreFocus)restoreFocus.focus({preventScroll:true});
 else if(active&&state().session?.phase==='mixed'&&!state().session?.paused)requestAnimationFrame(()=>{if(!dialog.open)document.querySelector('#mixed-input')?.focus();});
 else if(active&&state().session?.phase==='spelling'&&!state().session?.paused&&!menuOpen)requestAnimationFrame(()=>{if(!dialog.open&&!document.querySelector('.appearance[open]'))document.querySelector('#spelling-input')?.focus();});
}
async function update(action,quiet=false){if(action.type==='GRADE'){const list=activeParagraphs();action={...action,passageId:list[passagePage(list)]?.memoryParentId||list[passagePage(list)]?.id};}const beforeId=view().wordId,beforeIndex=state().session?.passageIndex;const prompt=quiet?inputPrompt(state().session):null;if(quiet)quietPending++;try{await store.update(s=>quiet&&prompt!==inputPrompt(s.session)?s:act(s,action,['MARK_UNKNOWN','MARK_KNOWN'].includes(action.type)?words:allStudyWords()));if(quiet)return true;render();const current=view();if(state().session?.mode!=='dictation'&&state().settings.autoSpeak&&route==='learn'&&state().session?.phase==='memory'&&(beforeId!==current.wordId||beforeIndex!==state().session.passageIndex))speakCurrent(false);
 // Wait until the saved passage anchor is restored before revealing the answer.
 if (['REVEAL','MEMORY_CHOICE','MIXED_ANSWER','MIXED_REVEAL','SPELL_SUBMIT','SPELL_SKIP'].includes(action.type)) {
  const answer=document.querySelector('.recall-answer .definition, .mixed-feedback, .mixed-answer, .syn-spell-answer h2, .spell .spell-feedback:not(:empty)');
  if(answer)requestAnimationFrame(()=>{if(answer.isConnected)answer.scrollIntoView({block:'nearest'});});
 }
 return true;
 }catch(error){
  const feedback=action.type==='NOTE'&&dialog.open&&dialog.querySelector('[data-note-error]');
  if(feedback)feedback.textContent=error.message;else toast(error.message);
  return false;
 }finally{if(quiet && --quietPending===0 && prompt!==inputPrompt(state().session))render();}}
async function beginSynonyms(mode='learn',categoryId=categoryFromRoute(route),ids=null){
 const category=synonymBook.categories.find(c=>c.id===categoryId);
 if(!category){goto('synonyms');return;}
 const ownerEpoch=identityEpoch;
 const scope=ids?synonymWordsFor(synonymBook,categoryId).filter(w=>ids.includes(w.id)):synonymRound(synonymBook,state(),categoryId,mode);
 if(!scope.length){toast(mode==='review'?'这一类的到期复习已完成':'这一类的本轮表达已完成');goto('synonyms/'+categoryId);return;}
 const local=trackState('synonyms');
 if(getSessionStatus(local)==='pending'){
  const previous=local.session;
  if(isSynonymSession(previous)&&!isLegacySynonymSession(synonymBook,previous)&&previous.mode===mode&&previous.plan.categoryId===categoryId&&(!ids||previous.queue.length===ids.length&&previous.queue.every(id=>ids.includes(id)))){await resumeTrack('synonyms');return;}
  selectedScope={track:'synonyms',previousId:previous.id,mode,categoryId,ids};
  openDialog('还有一轮未完成',`<p>上次的判断已保存。可以继续上次，或开始“${esc(category.title)}”。</p>`,resumeButton('synonyms')+button('结束上次并开始','replace-session','primary'));return;
 }
 await store.update(s=>startSession(activateTrack(s,'synonyms'),scope,mode,Date.now(),{collectionId:'synonyms',categoryId,dailyWordIds:synonymWords.map(w=>w.id),refillSkipped:mode==='learn'}));
 if(ownerEpoch===identityEpoch)goto('learn');
}

async function resumeTrack(track){
 const owner=identityEpoch,id=sessionFor(state(),track)?.id;
 if(!id)return;
 closeDialog();
 await store.update(s=>sessionFor(s,track)?.id===id
  ?act(activateTrack(s,track),{type:'RESUME',sessionId:id},allStudyWords()):s);
 if(owner!==identityEpoch||state().session?.id!==id)return;
 goto('learn');restoreAnchor();
 const current=state().session;
 if(current.mode==='dictation'&&current.phase==='spelling'&&!current.spellingRevealed&&!current.audioHeard)void playListening();
}
async function begin(mode,scope=null,options={}){
 const {topic=queryTopic,listeningKind='new',exactListeningScope=false,listeningSource}=options;
 const ownerEpoch=identityEpoch;
 if(Object.keys(state().wordBank||{}).length){await ensureLookup();syncBank();if(scope)scope=scope.map(w=>{const current=wordById(w.id);return current&&w.listeningQuestionId?{...current,listeningQuestionId:w.listeningQuestionId}:current;}).filter(Boolean);}
 if(ownerEpoch!==identityEpoch)throw new Error('账号已切换，请在当前账号重新开始。');
 if(!scope?.length&&scope!==null){toast('没有可练习的单词');return;}
 const track=trackForMode(mode),local=trackState(track);
 if(getSessionStatus(local)==='pending'){
  const previous=local.session;
  const sameScope=mode==='dictation'&&!exactListeningScope||scope===null||(scope.length===previous.queue.length&&scope.every(w=>previous.queue.includes(w.id)));
  const sameTask=!isSynonymSession(previous)&&previous.mode===mode&&sameScope&&(!exactListeningScope||scope.every(w=>w.listeningQuestionId?previous.plan.listeningQuestions?.[w.id]===w.listeningQuestionId:authenticQuestion(w,previous)))&&(mode==='dictation'?previous.plan.listeningKind===listeningKind:(previous.context?.topic||'')===topic);
  if(sameTask){await resumeTrack(track);return;}
  selectedScope={track,previousId:previous.id,mode,words:scope,options};
  openDialog('还有一轮未完成',`<p>上次：${esc(names[previous.mode])} · ${esc(resumeProgress(previous))}。本次选择：${esc(names[mode])} · ${esc(mode==='dictation'?'听力必会单词':topic||'全部话题')}。已完成的词会保留。</p>`,resumeButton(track)+button('结束上次并开始','replace-session','primary'));return;
 }
 if(mode==='dictation'){await store.update(s=>startSession(activateTrack(s,track),scope||[],mode,Date.now(),{listeningKind,listeningSource,listeningCatalog:listeningWords}));if(ownerEpoch===identityEpoch)goto('learn');return;}
 let ranked=corpus.ranked(topic,scope||words,wordSort).filter(canStudy);
 if(mode!=='spelling')ranked=ranked.filter(w=>w.passages.some(p=>!topic||p.topics.includes(topic)));
 if(mode==='learn'){const pendingIds=new Set(getBankPending(state()).map(e=>e.id));const newIds=new Set([...unfinishedWords(state(),ranked),...newWords(state(),ranked)].map(w=>w.id));ranked=prioritizeBankWords(state(),corpus.ranked(topic,ranked.filter(w=>pendingIds.has(w.id)||newIds.has(w.id)),wordSort));}
 if(mode==='practice')ranked=prioritizeBankWords(state(),ranked);
 if(mode==='review')ranked=dueWords(state(),ranked);
 const selected=ranked.map(w=>w.id);
 if(!selected.length && mode==='spelling'){toast('当前筛选下没有可拼写的词');return;}
 if(!selected.length){
  const title=mode==='review'?'当前范围没有到期单词':mode==='learn'&&!stats().dailyNewRemaining?'今日新词计划已完成':'当前范围没有可开始的语料新词';
  const message=mode==='review'?'可以换个话题复习，或从词本里选词速刷。':stats().dailyNewRemaining?'已学过的词保留在词本；尚未检索到语料的词标为“语料待补”。可以换个话题或查看全部词。':'可以调整每日数量，或从词本里选词练习。';
  openDialog(title,`<p>${message}</p>`,button('关闭','close-dialog')+button('打开词本','book','primary'));return;
 }
 const paragraphs=corpus.retrieve(selected.slice(0,state().settings.groupSize),topic,10);
 if(mode==='spelling')await store.update(s=>startSession(activateTrack(s,track),ranked,mode));
 else await store.update(s=>startGroupedSession(activateTrack(s,track),words,{id:`retrieval-${Date.now().toString(36)}`,title:topic||'全部话题',topic,refillSkipped:mode==='learn',mixedRecipe:mode==='learn'&&s.settings.mixedPractice?['meaning','word',...(s.settings.spellAfterLearn?['spelling']:[]),'recall']:undefined,wordIds:selected,paragraphIds:paragraphs.map(p=>p.id)},mode));
 if(ownerEpoch!==identityEpoch)return;goto('learn');if(state().settings.autoSpeak&&state().session?.phase==='memory')speakCurrent(false);
}

function frequencyLabel(engine, form) {
 const scope = engine.frequencyDocuments ? '统一库' : '语境库';
 const count = engine.countForm(form).toLocaleString('zh-CN');
 const articles = engine.countFormArticles(form);
 return `${scope}词频 ${count} 次` + (articles == null ? '' : ` · 覆盖 ${articles.toLocaleString('zh-CN')} 篇`);
}
async function ensureLookup(){
 if(lookupEngine)return lookupEngine;
 if(!lookupPromise)lookupPromise=(async()=>{
  const resources=await Promise.all(['lookup.json','search-corpus.json'].map(async name=>{const r=await fetch(new URL('../data/'+name,import.meta.url));if(!r.ok)throw new Error('原文检索库暂未载入，请稍后重试');return r.json();}));
  lookupEngine=createLookup({...baseData,words:baseWords},resources[0],resources[1]);bankFingerprint=null;syncBank();return lookupEngine;
 })().catch(error=>{lookupPromise=null;throw error;});
 return lookupPromise;
}
function syncBank(){
 if(!baseData||!store)return;
 const bank=state().wordBank||{};
 if(!lookupEngine){
  words=mergeStudyWords(corpus.words,state());
  if(Object.keys(bank).length)ensureLookup().then(()=>render()).catch(e=>toast(e.message));
  return;
 }
 const fingerprint=JSON.stringify([store.identity?.uid||null,bank]);
 if(fingerprint===bankFingerprint)return;
 corpus=corpusWithBank(baseData,bank,lookupEngine);words=corpus.words;baseWords=words.filter(w=>baseIds.has(w.id));bankFingerprint=fingerprint;
}
function bankSummary() {
 const count=Object.values(state().wordBank||{}).filter(e=>e.label==='unknown').length;
 return `<button class="bank-summary" data-action="bank">${navSvg('bank')}<strong>我的生词</strong>${count?`<span>${count} 词</span>`:''}</button>`;
}
function bankList(label){
 const query=bankSearch.trim().toLowerCase();
 return Object.values(state().wordBank||{}).filter(e=>e.label===label&&
  (!query||`${e.term} ${e.meaning}`.toLowerCase().includes(query)))
  .map(e=>wordById(e.id)||{...e,passages:[],bankEntry:e}).sort(compareBankWords);
}
function bankRow(w){
 const e=state().wordBank[w.id];
 const status=w.lexicalFrequency?`${w.lexicalFrequency.totalOccurrences} 次`:!e.meaning?'待补词义':!lookupEngine?'检索中…':!e.ready?'待补例句':'';
 return `<button class="bank-row" data-action="bank-word" data-bank-id="${esc(w.id)}" data-word="${esc(w.id)}" data-label="${e.label}">
   <strong lang="en">${esc(w.term)}</strong><span class="word-meaning">${esc(w.meaning)}</span>
   <span class="bank-count">${esc(status)}</span>${navSvg('arrow')}</button>`;
}
function bankPage(){
 const list=bankList('unknown'), known=bankList('known');
 const ready=list.filter(w=>canStudy(w)&&w.passages?.length);
 const searching=!!bankSearch.trim(),empty=!list.length&&!known.length;
 return shell(`<main class="content bank-content">${bankImportNotice()}
  <div class="page-title"><h1>我的生词</h1>${ready.length?button(`练这 ${ready.length} 个词`,'bank-practice','primary'):''}</div>
  <div class="toolbar"><input class="bank-search input" type="search" placeholder="搜索单词或词义" aria-label="搜索我的生词" value="${esc(bankSearch)}">${button('查词','lookup-input')}</div>
  ${list.length?`<div class="word-list">${list.map(bankRow).join('')}</div>`:''}
  ${empty?`<p class="empty">${searching?'没有找到这个词':'阅读时选中单词，点「加入学习」，就能在这里练习。'}</p>`:''}
  ${known.length?`<details class="known-words" ${searching||!list.length?'open':''}><summary>已掌握的词 · ${known.length}</summary>
    <div class="word-list">${known.map(bankRow).join('')}</div></details>`:''}
 </main>`);
}
function displayParagraph(id){return (String(id).startsWith('mem-')?activeParagraphs().find(p=>p.id===id):null)||corpus.paragraphs.get(id)||encounter?.results?.sentences.find(p=>p.id===id)||lookupEngine?.getParagraph(id)||null;}
function originFor(p,start,end){
 const offset=p.sentenceStart||0;
 return {paragraphId:p.parentParagraphId||p.id,articleId:p.articleId,start:offset+start,end:offset+end,text:p.text.slice(start,end),sourceLabel:p.sourceLabel||'',...(p.source?.route?{sourceRoute:p.source.route}:{})};
}
async function pickToken(el){
 const p=displayParagraph(el?.dataset.pid);if(!p)return;
 const start=Number(el.dataset.start),end=Number(el.dataset.end),text=p.text.slice(start,end);
 if(!text||wordTokens(text).length!==1)return;
 await openEncounter(text,originFor(p,start,end));
}
function restoreLookupEntry(fresh, saved) {
 if (!saved) return fresh;
 if (!fresh) return saved;
 const entry = {...fresh,...saved};
 if (!saved.meaning?.trim() && fresh.meaning) {
  Object.assign(entry, {meaning:fresh.meaning, dictionarySource:fresh.dictionarySource, unresolved:false});
 }
 return entry;
}
async function openEncounter(form,origin,existingEntry=null){
 const owner=store.identity?.uid||null,ownerEpoch=identityEpoch,request=++encounterRequest;await saveAnchor();
 if(request!==encounterRequest||ownerEpoch!==identityEpoch)return;
 openDialog(`选词 · ${form}`,'<p class="info-block">正在从原文文件库检索句子…</p>');
 try{
  await ensureLookup();
  if(request!==encounterRequest||ownerEpoch!==identityEpoch||(store.identity?.uid||null)!==owner)return;
  const result = await completeEncounterLookup(lookupEngine.lookup(form));
  if (request!==encounterRequest || ownerEpoch!==identityEpoch || (store.identity?.uid||null)!==owner) return;
  if(result.error){openDialog('请选择一个英文单词','<p>支持单个词及带连字符的词。选中多个词时，请重新选择。</p>');return;}
  const fresh = result.candidates.find(candidate => candidate.id===existingEntry?.id) || result.entry;
  const entry = restoreLookupEntry(fresh, existingEntry || state().wordBank?.[fresh?.id]);
  encounter={request,owner,ownerEpoch,form,origin,candidates:result.candidates,entry,results:null};
  renderEncounter();
 }catch(error){if(request===encounterRequest)openDialog('原文检索暂不可用',`<p>${esc(error.message)}</p>`,button('关闭','close-dialog'));}
}
function chooseEncounter(index){
 if(!encounter||!encounter.candidates[index])return;
 const selected=encounter.candidates[index],prior=state().wordBank?.[selected.id];encounter.entry=restoreLookupEntry(selected,prior);renderEncounter();
}
function encounterSources(entry, origin) {
 const origins=(entry?.origins||[]).filter(o=>o.context);
 if(origin?.context && !origins.some(o=>o.paragraphId===origin.paragraphId))origins.unshift(origin);
 return origins.map(o=>{
  const label=esc(o.sourceLabel||'阅读与写作标记');
  const href=articleRoute(o.sourceRoute||o.articleId);
  const source=href?`<a class="source-button" data-reading-context="${esc(o.context)}" href="${esc(href)}">${label} ↗</a>`:label;
  return `<article class="lookup-sentence"><small>${source}</small><p lang="en">${esc(o.context)}</p>${sourceMeaning(o.sourceRoute)}</article>`;
 }).join('');
}
function renderEncounter(){
 const e=encounter;if(!e)return;
 const frequency=`<p class="subtle" data-word-frequency>${esc(frequencyLabel(lookupEngine,e.form))}</p>`;
 if(!e.entry){openDialog(`选词 · ${e.form}`,`${frequency}<p class="subtle">选择要记的词条</p><div class="lookup-candidates">${e.candidates.map((w,i)=>`<button data-action="lookup-candidate" data-index="${i}"><strong>${esc(w.term)}</strong><span>${esc(w.meaning||'释义待补')}</span></button>`).join('')}</div>`);return;}
 const w=e.entry,result=lookupEngine.search(w,{limit:12});e.results=result;
 const previous=state().wordBank?.[w.id],label=previous?.label||(state().progress[w.id]?.status==='familiar'?'known':'');
 const sourceName=wordById(w.id)?.readingHotlistWord&&w.dictionarySource==='local-dictionary'?'DDDD 词卡释义':w.dictionarySource==='target303'?'原词表释义':w.dictionarySource==='local-dictionary'?'本地词典释义':w.dictionarySource==='user'?'你填写的词义':'中文释义';
 openDialog(w.term,`${frequency}<div class="lookup-topline"><span class="knowledge-tag ${label}">${label==='known'?'已会':label==='unknown'?'待学':'尚未标记'}</span>${e.form.toLowerCase()===w.term.toLowerCase()?'':`<span class="subtle">原文用词 ${esc(e.form)}</span>`}</div><label class="field-label" for="bank-meaning">${sourceName}${w.baseWordId?'':' · 可编辑'}</label><textarea id="bank-meaning" class="bank-meaning input" rows="3" maxlength="8000" ${w.baseWordId?'readonly':''} placeholder="词义暂缺，可填中文词义或自己的记忆提示">${esc(w.meaning)}</textarea>${englishMeaning(w)}${encounterSources(previous,e.origin)}<div class="lookup-stats"><strong>${result.sentenceCount} 条原句</strong><span>来自 ${result.articleCount} 篇文章</span><small>${result.sentenceCount>result.sentences.length?`选列 ${result.sentences.length} 句`:''}</small></div>${result.insufficient?`<p class="sample-shortage">${result.sentenceCount?'目前样本较少，已展示全部检索结果。':'暂未找到完整句子，可先收录为待补。'}</p>`:''}${!w.meaning?'<p class="sample-shortage">可以先收录；补充词义后再混入下一组学习。</p>':''}<div class="lookup-sentences">${result.sentences.map((p,i)=>`<article class="lookup-sentence" data-sentence-id="${esc(p.id)}" data-article-id="${esc(p.articleId)}"><div class="lookup-sentence-no">${String(i+1).padStart(2,'0')} · ${esc(p.topics.join(' / ')||'原文资料')}</div><p lang="en">${highlight(p)}</p>${sourceMeaning(p.articleId)}<button class="source-button" data-action="source" data-pid="${esc(p.id)}">${esc(p.sourceLabel)} · ${sourceTitle(p)} ↗</button></article>`).join('')}</div>`,button('已会','mark-known',label==='known'?'soft':'')+button('加入学习','mark-unknown','primary'));
}
async function saveEncounter(label){
 const e=encounter;if(!e?.entry)return;
 if(identityEpoch!==e.ownerEpoch||(store.identity?.uid||null)!==e.owner)throw new Error('账号已切换，请在当前账号重新选择这个词。');
 const meaningInput=document.querySelector('#bank-meaning'),text=(meaningInput?.value??e.entry.meaning).trim();
 const entry={...e.entry,meaning:text,unresolved:!text,ready:!!text&&(e.results.sentenceCount>0||!!e.origin?.context||!!state().wordBank?.[e.entry.id]?.origins.some(o=>o.context))};
 if(!entry.baseWordId&&text!==e.entry.meaning)entry.dictionarySource='user';
 let origin=e.origin;
 if(!origin){const first=e.results.sentences[0],hit=first?.highlight[0];origin=first&&hit?originFor(first,hit.start,hit.end):{paragraphId:'manual-lookup',start:0,end:e.form.length,text:e.form,sourceLabel:'手动输入'};}
 await store.update(s=>act(s,{type:label==='known'?'MARK_KNOWN':'MARK_UNKNOWN',entry,origin},words));
 if(identityEpoch!==e.ownerEpoch)return;
 const saved=state().wordBank?.[entry.id];if(!saved||saved.label!==label)throw new Error('本次标记未保存，请重新选择这个词。');
 const active=route==='learn'?view().wordId:null;closeDialog();syncBank();
 if(label==='known'&&active===entry.id)await update({type:'SKIP_KNOWN',wordId:entry.id,sessionId:state().session?.id});else render();
 toast(label==='known'?'已标记为会，后续不再安排记忆':entry.ready?'已加入生词库，按出现频率分批安排':text?'已收录，完整原句待补':'已收录，补充词义后加入学习');
}
async function bankDetail(id){
 const e=state().wordBank?.[id];if(!e)return;
 await openEncounter(e.term,e.origins[0],e);
}
function openLookupInput(){
 encounter=null;encounterRequest++;
 openDialog('查词','<label class="sr-only" for="lookup-input">英文单词</label><input id="lookup-input" class="input" autocomplete="off" spellcheck="false" placeholder="输入英文单词">',button('检索原文','lookup-submit','primary'));
 document.querySelector('#lookup-input')?.focus();
}
async function lookupInput(){const value=document.querySelector('#lookup-input')?.value?.trim();if(!value)return;await openEncounter(value,null);}

function speak(text){if(!('speechSynthesis'in window)){toast('当前浏览器暂不支持朗读');return;}speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);utterance.lang=state().settings.voice;utterance.rate=.88;const voice=speechSynthesis.getVoices().find(v=>v.lang===utterance.lang);if(voice)utterance.voice=voice;utterance.onerror=()=>toast('语音暂不可用，请检查浏览器语音设置');speechSynthesis.speak(utterance);}
function speakCurrent(wordOnly){const w=wordById(modalWordId)||view().word;if(w?.kind==='synonym-card'){if(wordOnly||state().session?.phase==='memory'||view().revealed)speak(w.term);return;}if(w?.kind==='synonym-group'){if(wordOnly||view().revealed)speak(w.spellingAnswers[0]);return;}if(w)speak(wordOnly?w.term:(activeParagraphs()[0]?.text||w.passages[0]?.text||w.term));}
function sourceDialog(id){const input=document.querySelector('#bank-meaning');if(encounter?.entry&&input&&!encounter.entry.baseWordId&&input.value.trim()!==encounter.entry.meaning){encounter.entry={...encounter.entry,meaning:input.value.trim(),dictionarySource:'user'};}let p=displayParagraph(id)||activeParagraphs()[0];if(!p)return;if(p.parentParagraphId){const raw=lookupEngine?.getParagraph(p.parentParagraphId);if(raw)p={...p,...raw,source:p.source,id:raw.id,matches:[]};}const s=p.source,readingRoute=articleRoute(s.route||p.articleId);openDialog('查看上下文',`<h3>${sourceTitle(p)}</h3><p class="subtle">${esc(p.topics?.join(' / ')||'')}</p><p class="source-text" data-pid="${esc(p.id)}">${paragraphMarkup(p,view().wordId,state().session?.queue||[])}</p><div class="source-meta"><span>来源</span><span>${esc(p.sourceLabel)}</span><span>段落</span><span>${esc(s.paragraph)}</span><span>类型</span><span>${s.sourceQuality==='cambridge_original_book_local_transcription'?'剑雅原书阅读正文':s.section==='listening'||String(s.sourceQuality).includes('listening')?'剑雅原书听力对话':s.kind==='dddd-reading'?'九分 DDDD 阅读正文':'补充雅思阅读资料正文'}</span>${p.isSentence||p.parentParagraphId?'<span>检索</span><span>从原文提取的句子；词形自动匹配，释义来自词典。</span>':''}<span>核对</span><span>${s.originalPageCheck==='visually_checked_this_batch'?'本段已对照原书扫描页核对。':'原文文本与来源文件对应；本批未对每段重新看原书扫描页。'}</span></div>`,(readingRoute?`<a class="button" data-reading-context="${esc(p.text)}" href="${esc(readingRoute)}">打开本篇阅读</a>`:'')+(encounter?button('返回选词','lookup-back','primary'):''));}
async function detail(id){
 const w=wordById(id);if(!w)return;modalWordId=id;if(w.bankEntry&&!baseIds.has(id)){await bankDetail(id);return;}const list=corpus.forWord(id,'',12);
 openDialog(w.term,`<p>${esc(w.pos)} ${esc(w.meaning)}</p>${englishMeaning(w)}<p class="subtle">${w.readingHotlistWord?'九分 DDDD 阅读正文':`${w.semanticFrequency?.acceptedArticleCount||0} / 132 篇剑雅阅读正文`} · ${w.passages?.length||0} 段可用语料${w.passages?.length>12?' · 展示其中 12 段':''}</p>${state().notes[id]?`<p class="reader-note">${esc(state().notes[id])}</p>`:''}${list.length?list.map(p=>`<p class="source-text">${highlight(p)}</p>${p.translation?`<p>${esc(p.translation)}</p>`:sourceMeaning(p.articleId)}<p class="subtle">${esc(p.topics.join(' / '))}</p><button class="source-button" data-action="source" data-pid="${esc(p.id)}">${esc(p.sourceLabel)} · ${sourceTitle(p)} ↗</button>`).join(''):'<p class="empty">正文语料待补。原词和释义已保留，可先练习拼写。</p>'}`,button('写笔记','note','',`data-word="${esc(id)}"`)+button(state().progress[id]?.status==='familiar'?'取消标熟':'标为熟词','familiar','',`data-word="${esc(id)}"`)+(!canStudy(w)?'':list.length?button('练习这个词','practice-word','primary',`data-word="${esc(id)}"`):button('练习拼写','spelling-word','primary',`data-word="${esc(id)}"`)));
}
function note(id){const w=wordById(id);modalWordId=id;openDialog(`笔记 · ${w.term}`,`<label class="sr-only" for="note-text">单词笔记</label><textarea id="note-text" class="note-input" maxlength="8000" placeholder="记下自己的理解、联想或搭配…">${esc(state().notes[id]||'')}</textarea><div data-note-error role="alert"></div>`,button('取消','close-dialog')+button('保存笔记','save-note','primary',`data-word="${esc(id)}"`));document.querySelector('#note-text').focus();}
function about(){openDialog('语境词本',`<p>原词表来自阅读538精筛，补充词来自九分 DDDD 阅读正文。当前共 ${baseWords.length} 词。</p><p>选择文章话题可以收窄学习范围。每张词卡可切换原文例句、查看句意和完整段落。</p>`);}

function download(filename,content,type='application/json'){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([content],{type}));link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
function exportRecords(){download(`语境记录-${new Date().toISOString().slice(0,10)}.json`,store.exportRaw()||JSON.stringify({state:state()},null,2));toast('记录已导出');}
function printWords(){const list=filteredWords();document.querySelector('.print-only')?.remove();const area=document.createElement('section');area.className='print-only';area.innerHTML=`<h1>${esc(collection.title)} · ${list.length} 词</h1>${list.map(w=>`<article><h2>${esc(w.term)}</h2><p>${esc(w.pos)} ${esc(w.meaning)}</p>${englishMeaning(w)}${w.passages.map(p=>`<p>${esc(p.text)}</p><small>${esc(p.sourceLabel)}</small>`).join('')}${state().notes[w.id]?`<p>笔记：${esc(state().notes[w.id])}</p>`:''}</article>`).join('')}`;document.body.append(area);window.print();}
function accountDialog(){
 account.cancelCode();
 const s=account.getSession();
 if(['checking','unavailable'].includes(s.status)){
  openDialog('恢复设备登录',`<p>正在恢复此设备的登录状态，连接恢复后会自动接续账号进度。</p><p class="subtle">${s.status==='unavailable'?'暂时未连上账号服务，正在自动重试。':''}</p>`,button('重试连接','refresh-account'));
  return;
 }
 if(s.status==='guest')return emailDialog('login');
 const needsEmail=!s.user.email;
 const address=needsEmail?'手机号 '+s.user.displayName:'登录邮箱 '+s.user.email;
 openDialog('我的账号',`<p style="overflow-wrap:anywhere">${esc(address)}</p>
  ${needsEmail?'<p>绑定邮箱后，可在其他设备用邮箱验证码登录，继续原有进度。</p>':''}
  <p class="subtle">${esc(syncLabel())}</p>`,
  button('导出记录','export')+button('退出账号','logout')+(needsEmail?button('绑定邮箱','bind-email','primary'):''));
}

function emailDialog(mode, value=''){
 account.cancelCode();
 const binding=mode==='bind';
 const title=binding?'绑定邮箱':'邮箱登录';
 const hint=binding?'验证后，邮箱会绑定到当前账号，学习记录会保留。':
  '新邮箱首次验证后自动注册。已有手机号账号，请先在原设备的「我的账号」绑定邮箱。';
 openDialog(title,`<p class="subtle">${hint}</p>
  <label class="field-label" for="email">邮箱地址</label>
  <input class="input" id="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="请输入邮箱" value="${esc(value)}" data-mode="${mode}">
  <p id="auth-message" role="status" class="subtle"></p>`,
  (binding?button('返回','account'):'')+button('发送验证码','send-code','primary'));
 dialog.querySelector('#email').focus();
}

async function sendEmailCode(el,mode,email){
 const message=dialog.querySelector('#auth-message');
 if(!message || el.disabled)return;
 const input=dialog.querySelector('input');
 const verify=dialog.querySelector('[data-action="verify-code"]');
 if(verify)verify.disabled=true;
 el.disabled=true;
 input.readOnly=true;
 message.textContent='正在发送…';
 try{
  const {maskedEmail}=await account.sendCode(email,mode);
  if(!dialog.open||!el.isConnected)return;
  const label=mode==='bind'?'确认绑定':'登录';
  openDialog('输入验证码',`<p style="overflow-wrap:anywhere">验证码已发至 ${esc(maskedEmail)}</p>
   <label class="field-label" for="code">邮箱验证码</label>
   <input id="code" class="input" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="请输入验证码" data-mode="${mode}">
   <p id="auth-message" class="subtle" role="status"></p>`,
   '<button type="button" class="button" id="edit-email">返回</button><button type="button" class="button" id="resend-email" disabled>重新发送</button>'+button(label,'verify-code','primary'));
  const resend=dialog.querySelector('#resend-email');
  dialog.querySelector('#edit-email').onclick=()=>emailDialog(mode,email);
  resend.onclick=()=>sendEmailCode(resend,mode,email);
  function countdown(){
   if(!dialog.open||!resend.isConnected)return;
   const left=account.retryAfter(email);
   resend.disabled=left>0||dialog.querySelector('#code').readOnly;
   resend.textContent=left?'重发（'+left+'s）':'重新发送';
   if(resend.disabled)setTimeout(countdown,1000);
  }
  countdown();
  dialog.querySelector('#code').focus();
 }catch(error){
  if(!el.isConnected)return;
  message.textContent=error.message;
  el.disabled=false;
  if(verify)verify.disabled=false;
  input.readOnly=false;
 }
}

async function verifyEmailCode(el){
 const input=dialog.querySelector('#code'),message=dialog.querySelector('#auth-message');
 if(!input||el.disabled)return;
 const binding=input.dataset.mode==='bind';
 el.disabled=true;
 const resend=dialog.querySelector('#resend-email');
 const back=dialog.querySelector('#edit-email');
 const cooling=resend.disabled;
 input.readOnly=true;
 back.disabled=true;
 resend.disabled=true;
 message.textContent='正在验证…';
 try{
  await account.verifyCode(input.value);
  if(dialog.open&&el.isConnected)closeDialog();
  if(!binding)goto('home');
  toast(binding?'邮箱已绑定，原账号和学习记录已保留':'已登录');
 }catch(error){
  if(!el.isConnected)return;
  message.textContent=error.message;
  back.disabled=false;
  input.readOnly=false;
  resend.disabled=cooling;
  el.disabled=false;
  input.focus();
 }
}

dialog.addEventListener('keydown',event=>{
 if(event.key!=='Enter'||event.isComposing||!event.target.matches('#email,#code'))return;
 event.preventDefault();
 dialog.querySelector('.dialog-actions .primary')?.click();
});
dialog.addEventListener('close',()=>{
 if(!dialog.open&&dialog.querySelector('#auth-message')){
  account.cancelCode();
  dialog.replaceChildren();
 }
});

let skipConfirmation=null,skipConfirmTimer;
function clearSkipConfirmation(){clearTimeout(skipConfirmTimer);skipConfirmation=null;}
function confirmFamiliarSkip(){
 const s=state().session;
 if(!s||s.paused||s.mode==='dictation'||s.phase!=='memory'||view().isBrowsing){clearSkipConfirmation();return false;}
 const key=`${identityEpoch}:${s.id}:${view().promptToken}:${view().wordId}`;
 if(skipConfirmation?.key===key&&Date.now()<skipConfirmation.until){clearSkipConfirmation();return true;}
 clearSkipConfirmation();skipConfirmation={key,until:Date.now()+3000};
 skipConfirmTimer=setTimeout(clearSkipConfirmation,3000);
 toast('3 秒内再点一次「标为熟词」，以后跳过这个词。');return false;
}
async function handle(action,el){const actionEpoch=identityEpoch;if(action==='dismiss-current'){if(!confirmFamiliarSkip())return;}else clearSkipConfirmation();const id=el?.dataset.word||modalWordId||view().wordId;if(await handleListening(action,el))return;switch(action){
 case'scene':nextScene(el);break;
 case'open-menu':setMenu(true);break;
 case'close-menu':setMenu(false);break;
 case'preview-sound':speak(wordById(id).term);break;
 case'quick-lookup':openLookupInput();break;
 case'home':closeDialog();goto('home');break;case'bank':closeDialog();goto('bank');break;case'book':
  closeDialog();
  if(route==='home'){search='';filter='all';}
  goto('book');break;case'settings':goto('settings');break;case'about':about();break;case'close-dialog':closeDialog();break;
 case'start-learn':await begin('learn');break;
 case'syn-category':goto(el?.dataset.category?'synonyms/'+el.dataset.category:'synonyms');break;
 case'syn-upgrade':{
  const saved=sessionFor(state(),'synonyms');
  if(!isLegacySynonymSession(synonymBook,saved))break;
  await store.update(s=>act(activateTrack(s,'synonyms'),{type:'PARK_SYNONYM_GROUP_SESSION',sessionId:saved.id},allStudyWords()));
  if(actionEpoch===identityEpoch)await beginSynonyms('learn',saved.plan.categoryId);
  break;
 }
 case'syn-group':{
  const group=synonymBook.groups.find(g=>g.id===el.dataset.group);
  if(group)await beginSynonyms('practice',group.categoryId,synonymBook.words.filter(w=>w.groupId===group.id).map(w=>w.id));
  break;
 }
 case'syn-home':goto(state().session?.plan.categoryId?'synonyms/'+state().session.plan.categoryId:'synonyms');break;
 case'syn-start':await beginSynonyms(el?.dataset.mode||'learn',el?.dataset.category||categoryFromRoute(route));break;
 case'syn-one':{const w=wordById(id);if(w?.kind==='synonym-card')await beginSynonyms('practice',w.categoryId,[id]);break;}
 case'bank-import':await applyBankSeed();break;
 case'lookup-back':renderEncounter();break;case'lookup-word':await pickToken(el);break;case'lookup-input':openLookupInput();break;case'lookup-submit':await lookupInput();break;case'lookup-candidate':chooseEncounter(Number(el.dataset.index));break;case'mark-unknown':await saveEncounter('unknown');break;case'mark-known':await saveEncounter('known');break;case'bank-word':await bankDetail(id);break;case'bank-practice':await begin('practice',bankList('unknown').filter(w=>canStudy(w)&&w.passages?.length),{topic:''});break;case'start-review':await begin('review');break;
 case'replace-session':{
  const scope=selectedScope;
  if(!scope)break;
  closeDialog();
  await store.update(s=>{
   if(sessionFor(s,scope.track)?.id!==scope.previousId)return s;
   return act(activateTrack(s,scope.track),{type:'CLOSE_SESSION'},allStudyWords());
  });
  if(actionEpoch!==identityEpoch)break;
  if(scope.track==='synonyms')await beginSynonyms(scope.mode,scope.categoryId,scope.ids);
  else await begin(scope.mode,scope.words,scope.options);
  if(actionEpoch===identityEpoch)selectedScope=null;
  break;
 }
 case'leave':case'pause':
  if(await saveAnchor()===false||actionEpoch!==identityEpoch)break;
  if(!await update({type:'PAUSE'})||actionEpoch!==identityEpoch)break;
  stopListeningAudio();
  if(action==='leave')goto(isSynonymSession(state().session)?'synonyms/'+state().session.plan.categoryId:state().session?.mode==='dictation'?'listening/words':'home');
  break;
 case 'resume':await resumeTrack(el?.dataset.track||sessionTrack(state().session));break;
 case'reveal':await update({type:'REVEAL'});break;
 case'dismiss-current':await update({type:'DISMISS_CURRENT',wordId:id,promptToken:el?.dataset.prompt||view().promptToken,sessionId:el?.dataset.session||state().session?.id});if(actionEpoch===identityEpoch&&state().progress[id]?.status==='familiar')toast('已标为会，跳过这个词，以后不再安排学习和复习');break;
 case'sentence-meaning':await toggleTranslation();break;
 case'grade-known':case'grade-forgot':{
  const s=state().session,grade=action==='grade-known'?'known':'forgot';
  const promptToken=el?.dataset.prompt||view().promptToken;
  if(!isSynonymSession(s)&&s?.pendingGrade===grade&&promptToken===view().promptToken){
   await toggleTranslation();break;
  }
  await update({type:'MEMORY_CHOICE',grade,wordId:id,promptToken,sessionId:el?.dataset.session||s?.id});
  break;
 }
 case'grade-continue':if(state().session?.pendingGrade)await update({type:'GRADE',grade:state().session.pendingGrade,wordId:id,promptToken:el?.dataset.prompt||view().promptToken,sessionId:el?.dataset.session||state().session?.id});break;
 case'passage-prev':case'passage-next':{const list=activeParagraphs(),index=passagePage(list),next=index+(action==='passage-next'?1:-1);if(next>=0&&next<list.length)await update({type:'PASSAGE',index:next,wordId:id,sessionId:state().session?.id});break;}
 case'previous':await update({type:'PREVIOUS'});break;case'return-current':await update({type:'RETURN_CURRENT'});break;
 case'correct':{
  const s=state().session;
  closeDialog();
  if(!view().canCorrectLast || s.correctableEventId!==el.dataset.event){toast('学习进度已更新，请核对当前词。');break;}
  await update({type:'CORRECT_LAST',sessionId:s.id,eventId:s.correctableEventId});
  toast('已回到上一词，请重新选择');break;
 }
 case'favorite':await update({type:'FAVORITE',wordId:id});toast(state().favorites.includes(id)?'已收藏':'已取消收藏');break;
 case'note':note(id);break;case'save-note':
  if(await update({type:'NOTE',wordId:id,text:document.querySelector('#note-text').value})&&actionEpoch===identityEpoch){
   closeDialog();toast('笔记已记录');
  }
  break;
 case'familiar':await update({type:'FAMILIAR',wordId:id,value:state().progress[id]?.status!=='familiar'});if(dialog.open)await detail(id);else toast(state().progress[id]?.status==='familiar'?'已标为熟词':'已恢复到原学习状态');break;
 case'source':sourceDialog(el?.dataset.pid);break;case'speak-word':speakCurrent(true);break;case'speak-passage':el?.dataset.pid?speak(displayParagraph(el.dataset.pid)?.text||''):speakCurrent(false);break;
 case'spell-hint':await update({type:'SPELL_HINT'});break;
 case'mixed-answer':await update({type:'MIXED_ANSWER',questionId:el.dataset.question,answer:el.dataset.answer,wordId:id});break;
 case'mixed-forgot':await update({type:'MIXED_ANSWER',questionId:el.dataset.question,answer:null,wordId:id});break;
 case'mixed-reveal':await update({type:'MIXED_REVEAL',wordId:id});break;
 case'mixed-spell-skip':await update({type:'MIXED_REVEAL',wordId:id});if(actionEpoch===identityEpoch)await update({type:'MIXED_ANSWER',questionId:el.dataset.question,wordId:id});break;
 case'mixed-submit':{const input=document.querySelector('#mixed-input');if(!input?.value.trim()){toast('输入拼写后检查，或查看答案再练一次。');break;}await update({type:'MIXED_INPUT',value:input.value},true);if(actionEpoch===identityEpoch)await update({type:'MIXED_ANSWER',questionId:el.dataset.question,wordId:id});break;}
 case'mixed-next':await update({type:'MIXED_NEXT',questionId:el.dataset.question,wordId:id});break;
 case'spell-submit':
 case'spell-skip': {
  const session=state().session;
  const submitting=action==='spell-submit';
  if(submitting){
   const input=document.querySelector('#spelling-input');
   if(session?.phase==='spelling'&&!session.spellingRevealed&&!(input?.value??session.spellingInput).trim()){
    const hint=document.querySelector('#listen-input-feedback');
    if(hint){
     const original=authenticQuestion(view().word,session)?.promptType==='original-question';
     hint.textContent=original?'填写答案后提交，也可以点「查看答案」。':'先输入你听到的词；不会拼可以点「不会拼，查看答案」。';
     input?.setAttribute('aria-invalid','true');
    }else toast(isSynonymSession(session)?'输入这个表达后核对，也可以点击「看答案」。':'先输入拼写；也可以点击「不会拼」。');
    input?.focus();break;
   }
   if(input)await update({type:'SPELL_INPUT',value:input.value,sessionId:session?.id,wordId:id},true);
  }
  if(actionEpoch!==identityEpoch)break;
  await update({type:submitting?'SPELL_SUBMIT':'SPELL_SKIP',sessionId:session?.id,wordId:id});
  const current=state().session;
  if(session?.mode==='dictation'&&!session.spellingRevealed&&current?.id===session.id&&
     current.spellingIndex===session.spellingIndex&&current.spellingRevealed&&(listeningAudio.busy||listeningAudio.error)){
   stopListeningAudio();render();
  }
  break;
 }
 case'spell-next':stopListeningAudio();await update({type:'SPELL_NEXT',wordId:id});if(state().session?.mode==='dictation'&&state().session?.phase==='spelling')void playListening();break;case'retry-wrong':await update({type:'RETRY_WRONG'});break;case'continue':await update({type:'CONTINUE'});break;
 case'filter':filter=el.dataset.filter;render();break;
 case'spelling-word':closeDialog();await begin('spelling',[wordById(id)]);break;
 case'word-detail':await detail(id);break;case'practice-word':closeDialog();await begin('practice',[wordById(id)]);break;
 case'practice-filter':await begin('practice',filteredWords());break;case'spelling-filter':await begin('spelling',filteredWords());break;
 case'practice-session':{if(isSynonymSession(state().session)){await beginSynonyms('practice',state().session.plan.categoryId,state().session.queue);break;}const mode=state().session.mode==='spelling'?'spelling':'practice',list=state().session.queue.map(wordById);await begin(mode,list,{topic:state().session.context?.topic??queryTopic});break;}
 case'session-more':{
  const s=state().session;
  const undo=s?.phase==='memory' && !isSynonymSession(s) && view().canCorrectLast
   ? button('撤销上次判断','correct','',`data-event="${esc(s.correctableEventId)}"`) : '';
  openDialog('本轮学习','<p>暂停可以保留当前位置。提前结束会保留已经学过的词。</p>',
   undo+'<a class="button" href="#reading">阅读</a>'+button('我的生词','bank')+button('学习设置','session-settings')+button('提前结束','end-session','danger'));
  break;
 }
 case'session-settings':closeDialog();await saveAnchor();if(actionEpoch!==identityEpoch)break;await update({type:'PAUSE'});if(actionEpoch===identityEpoch)goto('settings');break;
 case'end-session':{const back=state().session?.mode==='dictation'?'listening/words':'home';stopListeningAudio();closeDialog();await update({type:'CLOSE_SESSION'});goto(back);break;}
 case'history-detail':{const r=recordRuns().find(e=>e.id===el.dataset.id);if(!r)break;openDialog(names[r.mode],`<p class="subtle">${new Date(r.at).toLocaleString('zh-CN')} · ${recordStatus(r)}</p>${r.mode==='dictation'?dictationDetails(r.sessionId):recordWordIds(r).map(wid=>`<p><strong>${esc(wordById(wid)?.term||wid)}</strong>　${esc(wordById(wid)?.meaning||'')}</p>`).join('')}`);break;}
 case'sync':if(store.syncStatus?.phase==='conflict'){syncDialog();break;}await store.sync();if(store.syncStatus?.phase==='conflict')syncDialog();else toast(syncLabel());break;case'sync-local':case'sync-cloud':{const expectedRevision=Number(el.dataset.revision);closeDialog();await store.sync({choice:action==='sync-local'?'local':'cloud',expectedRevision});if(store.syncStatus?.phase==='conflict')syncDialog();else toast(syncLabel());break;}case'export':exportRecords();break;case'print':printWords();break;case'account':accountDialog();break;
 case'bind-email':emailDialog('bind');break;
 case'send-code':{const input=dialog.querySelector('#email');if(input)await sendEmailCode(el,input.dataset.mode,input.value);break;}
 case'verify-code':await verifyEmailCode(el);break;
 case'refresh-account':await account.refresh();accountDialog();break;
 case'logout':
  if(account.getSession().user?.phone&&!account.getSession().user?.email &&
    !confirm('短信验证码服务已停用。请先绑定邮箱，方便下次登录。仍要退出吗？'))break;
  await account.logout();closeDialog();goto('home');toast('已退出，账号进度保留');break;
}}
let pendingReadingReturn=null;
document.addEventListener('click',event=>{
 if(event.target.closest('.menu-open .sidebar a'))setMenu(false);
 const source=event.target.closest('a[data-reading-context]');
 if(source && !event.defaultPrevented && event.button===0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey){
  const context=source.dataset.readingContext;
  const frame=localReadingPart(route)&&app.querySelector('[data-jiufen-reading] iframe');
  pairedReading={target:source.hash.slice(1),context,frame,epoch:identityEpoch};
 }
 const link=event.target.closest('a[href^="#reading/dddd"]');
 if(!link||!localReadingPart(link.hash.slice(1))||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 pendingReadingReturn={hash:location.hash||'#home',key:window.navigation?.currentEntry?.key||null};
 if(dialog.open)closeDialog();
});
window.addEventListener('message',event=>{
 const frame=app.querySelector('[data-jiufen-reading] iframe');
 if(!frame||event.origin!==location.origin||event.source!==frame.contentWindow||!localReadingPart(route))return;
 if(event.data?.type==='ielts:dddd-part'){
  const part=event.data.part;
  if([1,2,3].includes(part)&&localReadingPart(route)!==part){
   route='reading/dddd/'+part;
   frame.parentElement.dataset.jiufenReading=String(part);
   history.replaceState(history.state,'','#'+route+seedFragment());
  }
  return;
 }
 if(event.data?.type==='ielts:dddd-lookup'||event.data?.type==='ielts:dddd-bilingual'){
  fromJiufen(frame,event.data).catch(error=>toast(error.message));
  return;
 }
 if(event.data?.type!=='ielts:dddd-close')return;
 const prior=history.state?.yujingReadingReturn;
 const fallback=typeof prior?.hash==='string'&&prior.hash.startsWith('#')?prior.hash:'#home';
 if(prior?.key&&window.navigation?.entries().some(entry=>entry.key===prior.key)){
  window.navigation.traverseTo(prior.key).finished.catch(()=>location.replace(fallback));
 } else location.replace(fallback);
});
document.addEventListener('click',event=>{const el=event.target.closest('[data-action]');if(el?.dataset.action==='lookup-word'&&window.getSelection()?.toString().trim())return;if(el&&!el.disabled)handle(el.dataset.action,el).catch(e=>toast(e.message));});
document.addEventListener('input',event=>{if(event.target.id==='mixed-input')update({type:'MIXED_INPUT',value:event.target.value},true);});
document.addEventListener('keydown',event=>{if(event.target.id==='mixed-input'&&event.key==='Enter'){event.preventDefault();const el=document.querySelector('[data-action="mixed-submit"],[data-action="mixed-next"]');if(el)handle(el.dataset.action,el).catch(e=>toast(e.message));}});
document.addEventListener('pointerup',event=>{
 if(dialog.open||event.button!==0)return;
 const selection=window.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return;
 const range=selection.getRangeAt(0),node=range.commonAncestorContainer;
 const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement,p=element?.closest('.passage[data-pid]');
 if(!p||!p.contains(range.startContainer)||!p.contains(range.endContainer))return;
 const raw=range.toString(),trimmed=raw.trim();if(!trimmed||wordTokens(trimmed).length!==1||normalizeLookupTerm(wordTokens(trimmed)[0].text)!==normalizeLookupTerm(trimmed))return;
 const prefix=document.createRange();prefix.selectNodeContents(p);prefix.setEnd(range.startContainer,range.startOffset);
 const start=prefix.toString().length+(raw.length-raw.trimStart().length),end=start+trimmed.length,paragraph=displayParagraph(p.dataset.pid);
 if(!paragraph||paragraph.text.slice(start,end)!==trimmed)return;
 // Let the drag's click finish before clearing selection; it must not open twice.
 setTimeout(()=>{selection.removeAllRanges();openEncounter(trimmed,originFor(paragraph,start,end)).catch(e=>toast(e.message));},0);
});
document.addEventListener('input',event=>{if(event.target.matches('.bank-search')){bankSearch=event.target.value;const start=event.target.selectionStart;render();const input=document.querySelector('.bank-search');input.focus();input.setSelectionRange?.(start,start);}if(event.target.matches('.search')){search=event.target.value;const start=event.target.selectionStart;render();const input=document.querySelector('.search');input.focus();input.setSelectionRange?.(start,start);}if(event.target.id==='spelling-input'){clearSkipConfirmation();event.target.removeAttribute('aria-invalid');const hint=document.querySelector('#listen-input-feedback');if(hint)hint.textContent='';update({type:'SPELL_INPUT',value:event.target.value},true);}});
document.addEventListener('change',event=>{
 if(event.target.matches('[data-spelling-choice]')){
  const menu=event.target,tip=menu.closest('.spelling-tip');
  tip.querySelector('summary span').textContent=menu.selectedOptions[0].dataset.hint;
  tip.querySelectorAll('[data-spelling-rule]').forEach((rule,i)=>{rule.hidden=i!==menu.selectedIndex;});
  return;
 }
 if(event.target.dataset.listenChoice){const id=event.target.dataset.listenChoice,checked=event.target.checked;store.update(s=>listeningSelection(s,listeningWords,{type:'toggle',id,checked})).then(()=>render()).catch(e=>toast(e.message));return;}if(event.target.matches('[data-lookup-choice]')){chooseEncounter(Number(event.target.value));return;}if(event.target.matches('[data-topic]')){update({type:'SETTINGS',patch:{studyTopic:event.target.value}});return;}if(event.target.matches('[data-sort]')){wordSort=event.target.value;render();return;}const key=event.target.dataset.setting;if(key)update({type:'SETTINGS',patch:{[key]:event.target.type==='checkbox'?event.target.checked:['newPerDay','groupSize'].includes(key)?Number(event.target.value):event.target.value}});});
document.addEventListener('keydown',event=>{
 if(dialog.open||event.isComposing||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
 if(document.querySelector('.menu-open')){
  if(event.key==='Escape')setMenu(false);
  return;
 }
 if(event.key==='/'&&!document.querySelector('.reading-exam')&&!event.target.closest('input,textarea,select,[contenteditable]')&&document.querySelector('.quick-search')){
  event.preventDefault();openLookupInput();
 }
});
window.matchMedia('(max-width: 900px)').addEventListener('change',e=>{
 if(!e.matches&&document.querySelector('.menu-open'))setMenu(false);
});
document.addEventListener('keydown',event=>{if(event.target.id==='lookup-input'&&event.key==='Enter'){event.preventDefault();lookupInput();return;}if(dialog.open||route!=='learn'||!state().session||state().session.paused)return;const s=state().session;if(event.target.id==='spelling-input'){if(event.key==='Enter'&&!event.repeat){event.preventDefault();handle(s.spellingRevealed?'spell-next':'spell-submit',null).catch(e=>toast(e.message));}return;}if(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(event.target.tagName))return;if(s.mode==='dictation')return;if(isLegacySynonymSession(synonymBook,s))return;if(s.phase==='memory'){if(event.key==='Enter'&&s.pendingGrade){event.preventDefault();handle('grade-continue');}else if(event.code==='Space'&&!view().revealed){event.preventDefault();handle('reveal');}else if(!view().isBrowsing&&['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();handle(event.key==='ArrowRight'?'grade-known':'grade-forgot');}}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveAnchor();else refreshDailyPages(true);});
setInterval(refreshDailyPages,30000);
addEventListener('hashchange',event=>{
 const priorHash=new URL(event.oldURL).hash.split('?')[0],targetHash=location.hash.split('?')[0];
 if(pairedReading && pairedReading.target!==targetHash.slice(1))pairedReading=null;
 const readingPage=hash=>hash==='#reading'||hash.startsWith('#reading/');
 const previous=priorHash.slice(1),target=targetHash.slice(1);
 readingShelf=readingPage(targetHash)&&!readingDirectory(target)&&!localReadingPart(target)
  ? history.state?.readingShelf || readingDirectory(previous) ||
    (localReadingPart(previous)?{source:'high-frequency',part:localReadingPart(previous)}:readingShelf) : null;
 readingFromLearning=readingPage(targetHash)&&(priorHash==='#learn'||(readingPage(priorHash)&&readingFromLearning)||!!history.state?.readingFromLearning);
 if(readingShelf||readingFromLearning)history.replaceState({...history.state,readingShelf,readingFromLearning},'');
 if(readingPage(targetHash)&&dialog.open)closeDialog();
 const previousRoute=route,next=location.hash.slice(1).split('?')[0]||'home';if(next!==route)stopListeningAudio();route=next;
 const raw=new URLSearchParams(location.hash.split('?')[1]||'').get('words');
 if(raw&&(!bankSeed||encodeSeed(bankSeed)!==raw)){
  try{bankSeed=decodeBankSeed(raw);bankSeedCount=0;bankSeedError='';}catch{bankSeedError='勾选链接不完整，请重新打开保存的入口。';}
 }
 if(listeningSeed||bankSeed)history.replaceState(history.state,'','#'+route+seedFragment());
 if(pendingReadingReturn&&localReadingPart(next))history.replaceState({...history.state,yujingReadingReturn:pendingReadingReturn},'');
 pendingReadingReturn=null;
 render();if(bankSeed)void applyBankSeed();if(next!==previousRoute)window.scrollTo(0,0);
});
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeDialog();}});
initializeAppearance();
initializeMotion();
async function importSeedForOwner(seed,owner,markUnknown){
  await ensureLookup();
  const rows=lookupEngine.prepareBankImport(seed);
  await store.update(s=>{
   if(accountSession.status!=='signed-in' || accountSession.user.owner!==owner)throw Error('账号已切换，请重新同步收词。');
   return markUnknown?importMarkedBank(s,rows,words):importWordBank(s,rows,words);
  });
  syncBank();render();return rows.length;
}
bridge=installHostBridge({getOwner:()=>accountSession.status==='signed-in'?accountSession.user.owner:null,importSeed:importSeedForOwner});

try{
 const [response,supplement]=await Promise.all([
  fetch(config.collectionPath), fetch(new URL('../data/reading-hotlist-context.json',import.meta.url))
   .then(result=>result.ok?result.json():null).catch(()=>null)
 ]);
 if(!response.ok)throw new Error('词本加载失败');
 const primary=await response.json();
 let data=primary;
 try{data=withReadingHotlist(primary,supplement);}catch(error){console.warn(error.message);}
 baseData=data;collection=data.words.some(word=>word.readingHotlistWord)
    ? {...data.collection,title:'语境词本 · '+data.words.length+' 词'} : data.collection;
 corpus=createCorpus(data);baseIds=new Set(data.words.map(w=>w.id));words=corpus.words;baseWords=words;try{legacyWords=(await (await fetch(new URL('../data/legacy-sample-18.json',import.meta.url))).json()).words;}catch{}
 try{const response=await fetch(new URL('../data/listening-words.json',import.meta.url));if(!response.ok)throw Error();listeningWords=(await response.json()).words;}catch{listeningLoadError='听力词表暂未加载，请刷新重试。';}
 if(listeningWords.length)try{const response=await fetch(new URL('../data/listening-audio/manifest.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('听力音源信息暂未加载，请刷新重试。');listeningWords=withListeningAudio(listeningWords,await response.json(),{allowMissing:true});}catch(error){listeningLoadError=error.message;}
 if(listeningWords.length)try{const response=await fetch(new URL('../data/listening-corpus.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('真题语料库暂未加载，请刷新重试。');const corpus=await response.json();listeningWords=withAuthenticListening(listeningWords,corpus);listeningSources=corpus.sources;}catch(error){listeningLoadError=[listeningLoadError,error.message].filter(Boolean).join(' ');}
 try{const response=await fetch(new URL('../data/listening-jiufen.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('九分答案词暂未加载，请刷新重试。');listeningWords=withJiufenListening(listeningWords,await response.json());}catch(error){listeningLoadError=[listeningLoadError,error.message].filter(Boolean).join(' ');}
 try{const response=await fetch(new URL('../data/listening-hotlist.json',import.meta.url),{cache:'no-cache'});if(!response.ok)throw Error('九分七天热榜暂未加载，请刷新重试。');listeningWords=withJiufenHotlist(listeningWords,await response.json());}catch(error){listeningLoadError=[listeningLoadError,error.message].filter(Boolean).join(' ');}
 try{const response=await fetch(new URL('../data/listening-affix.json',import.meta.url));if(!response.ok)throw Error('拼写规律表暂未加载');setJiufenAffixes(await response.json());}catch(error){listeningLoadError=[listeningLoadError,error.message].filter(Boolean).join(' ');}
 synonymBook=await loadSynonymBook();synonymWords=synonymBook.words;synonymLegacyWords=synonymBook.groups;
 await loadEnglishDictionary();
 let renderedState=null,renderedReady=null,waitingPhase=null;
 store=createStore(allStudyWords(),(next,error)=>{if(error)toast(error.message);const ready=store.ready,phase=ready?null:store.syncStatus.phase;if(next!==renderedState||ready!==renderedReady||phase!==waitingPhase){renderedState=next;renderedReady=ready;waitingPhase=phase;render();}else{const label=document.querySelector('.sync-status');if(label)label.textContent=syncLabel();}},uid=>account.assertIdentity(uid),globalThis,(uid,action,operation)=>account.wordCloud(uid,action,operation),{canUseGuest:()=>accountSession.status==='guest',canRestore:canRestoreProgress});
 account=createAccount();account.subscribe(snapshot=>{accountSession=snapshot;bridge?.ready();if(['signed-in','guest'].includes(snapshot.status)){const newUid=snapshot.status==='signed-in'?snapshot.user.uid:null;if((store.identity?.uid||null)!==newUid){identityEpoch++;bankSeedCount=0;stopListeningAudio();identityRenderPending=true;closeDialog();selectedScope=null;bankSearch='';store.setIdentity(newUid?{verified:true,uid:newUid}:null);}if(newUid){store.sync();if(listeningSeed)queueMicrotask(()=>applyListeningSeed().catch(e=>toast(e.message)));}if(bankSeed)queueMicrotask(()=>applyBankSeed());}if(store.identity&&['checking','unavailable','signed-in'].includes(snapshot.status)){const entry=document.querySelector('.account');if(entry){entry.setAttribute('aria-label',accountLabel());entry.lastElementChild.textContent=accountLabel();}}else render();if(dialog.open&&document.querySelector('#dialog-title')?.textContent==='恢复设备登录'&&['signed-in','guest'].includes(snapshot.status))accountDialog();});
 render();await account.ready;if(bankSeed)await applyBankSeed();if(listeningSeed&&accountSession.status==='signed-in')await applyListeningSeed();if(Object.keys(state().wordBank||{}).length)ensureLookup().then(()=>render()).catch(e=>toast(e.message));
}catch(error){app.innerHTML=`<div class="loading"><h1>暂时无法打开词本</h1><p>${esc(error.message)}</p><p>请通过本地启动器打开，或刷新重试。</p></div>`;}
