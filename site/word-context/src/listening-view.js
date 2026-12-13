import {renderPrompt, renderExplanation, renderSentencePrompt, renderCompletion} from './listening-mini-question.js?v=yj-1213-exam-1';
import {listeningSourceText} from './listening-feedback-source.js?v=yj-1213-exam-1';
import {isHotlistKind, NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {listeningEntrySummary} from './listening-overview.js?v=yj-1213-exam-1';
import {hasListeningStudy} from './listening-word-status.js?v=yj-1213-exam-1';
import {isLearningRecall} from './first-review-pacing.js?v=yj-1213-exam-1';
import {normalizeLookupTerm} from './lookup.js?v=yj-1213-exam-1';
import {listeningPacing, listeningPacingMetric, protectedReviewTerms} from './listening-pacing.js?v=yj-1213-exam-1';
import {listeningFlowView, concealListeningSpellings} from './listening-flow-view.js?v=yj-1213-exam-1';
import {jiufenBatch,jiufenSpellingTip,jiufenSpellingNote,hotlistEntry,weeklyPart,rankingStatus} from './jiufen.js?v=yj-1213-exam-1';
import {appearanceControl} from './appearance.js?v=yj-1213-exam-1';
import {englishMeaning} from './english-dictionary.js?v=yj-1213-exam-1';
import {practicedListeningUnits,dictationQueue,emptyListening,authenticQuestion,authenticQuestions,authenticPracticeWords} from './listening.js?v=yj-1213-exam-1';
import {getSessionStatus} from './engine.js?v=yj-1213-exam-1';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(label,action,primary=false,extra='')=>`<button type="button" class="button ${primary?'primary':''}" data-action="${action}" ${extra}>${label}</button>`;
const soundIcon=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M17 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>`;
const date=value=>new Date(value).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
function listeningWordStatus(word, progress, now) {
 if (progress?.status === 'familiar') {
  const studied = hasListeningStudy(progress);
  const label = studied ? '已通过' : '已标熟';
  const add = studied ? '加入复习' : '重新加入学习';
  return word.jiufenHot ? `${label} · 可在七天热榜按篇重练` : `${label} · <button type="button" class="text-btn" data-action="familiar" data-word="${esc(word.id)}">${add}</button>`;
 }
 if (!hasListeningStudy(progress)) return '待学';
 if (!Number.isFinite(progress.dueAt)) return '已练习';
 const review = progress.dueAt <= now ? '待复习' : `${date(progress.dueAt)} 复习`;
 if (progress.lastGrade === 'forgot') return `上次未拼对 · ${review}`;
 if (progress.lastGrade === 'known') return `上次拼对 · ${review}`;
 return review;
}
export function listeningEntry(state) {
 return listeningEntrySummary(state);
}

// Legacy pretests lacked session ids. A mixed round replaced its original queue
// with the dictionary words. Only recover those tests before the first card in
// a unique round, with the saved event sequence confirming their order.
function legacyPretestSession(e,runs,cards) {
 const start = e.at - (e.elapsedMs ?? 0);
 const candidates = runs.filter(run=>run.startedAt<=start && e.at<=run.at);
 if (candidates.length!==1) return;
 const [run] = candidates;
 if (run.wordIds?.includes(e.wordId)) return run.sessionId;
 if (!e.questionId || !Number.isFinite(e.elapsedMs) || run.pretestCorrect!=null) return;
 const card = cards.find(c=>c.at>=run.startedAt && c.at<=run.at && run.wordIds?.includes(c.wordId));
 if (!card || e.at>card.at) return;
 const sequence = id=>Number(/^(?:session|flow)-\w+-(\d+)(?:-|$)/.exec(id)?.[1]);
 if (sequence(run.sessionId)<sequence(e.id) && sequence(e.id)<sequence(card.id)) return run.sessionId;
}

export function listeningAttemptsBySession(state) {
 const runs = state.history.filter(e=>e.type==='session' && e.mode==='dictation');
 const active = state.session;
 if (active?.mode==='dictation' && !runs.some(r=>r.sessionId===active.id)) {
  runs.push({sessionId:active.id,wordIds:active.queue,startedAt:active.startedAt,at:active.completedAt ?? Infinity});
 }
 const cards = state.history.filter(e=>e.type==='exposure' && e.source==='memory-card' && !e.undone);
 const attempts = new Map();
 for (const e of state.history) {
  const pretest = e.type==='pretest';
  if (e.undone || (!pretest && !(e.type==='spelling' && e.mode==='dictation'))) continue;
  const id = e.sessionId || (pretest && legacyPretestSession(e,runs,cards));
  if (!id) continue;
  if (!attempts.has(id)) attempts.set(id,[]);
  attempts.get(id).push(pretest ? {...e,correct:e.result==='correct',skipped:e.result==='unknown'} : e);
 }
 return attempts;
}

export function listeningAttempts(state,sessionId) {
 return listeningAttemptsBySession(state).get(sessionId) || [];
}

function historyRow(run,answers=[]) {
 const rows = [];
 function count(label,items) {
  if (items.length) rows.push(`${label} ${items.filter(a=>a.correct).length} / ${items.length} 项`);
 }
 count('初测通过',answers.filter(a=>a.type==='pretest'));
 count('回拼',answers.filter(isLearningRecall));
 count('拼对',answers.filter(a=>a.type==='spelling' && !isLearningRecall(a)));
 return `<div class="history-row"><div><strong>${new Date(run.at).toLocaleString('zh-CN')}</strong>
  <p class="subtle">${rows.join(' · ') || (run.outcome==='closed'?'提前结束':'本轮已跳过')}</p></div>
  ${rows.length ? button('查看结果','listen-history',false,`data-id="${esc(run.sessionId)}"`) : ''}</div>`;
}

export function listeningHub(state,route='listening',query=new URLSearchParams(),catalog=''){
 const weekly=route==='listening/weekly'||route==='listening';
 const part=[1,2,3,4].includes(+query.get('part'))?+query.get('part'):1;
 const on=active=>active?' aria-current="page"':'';
 const pending=state.session?.mode==='dictation'&&getSessionStatus(state)==='pending';
 const menu=`<aside class="listen-shelf">
   <nav class="listen-doors" aria-label="听力题库">
    <a href="#listening/weekly"${on(weekly)}>7 天热榜</a>
    <a href="#listening/practice"${on(!weekly)}>分类练习</a>
   </nav>
   ${weekly?'':'<a class="listen-words-link" href="#listening/words">单词听写与复习</a>'}
   ${pending?button('继续上次听写','resume',false,'data-track="listening"'):''}
  </aside>`;
 if(weekly){
  const groups=[1,2,3,4].map(weeklyPart);
  const {time,offline}=rankingStatus();
  const stamp=time?new Date(time).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'';
  const practiced=practicedListeningUnits(state.listening?.linked);
  const rows=groups[part-1].map(g=>{
   const title=g.title.replace(/\s*-\s*Recall$/i,'');
   const d=g.rankDelta;
   return `<li><a class="week-title" href="#listening/weekly/${encodeURIComponent(g.unitId)}">
    <span class="rank-change ${d>0?'up':d<0?'down':''}" aria-label="${d?(d>0?'上升':'下降')+Math.abs(d)+'名':'持平'}">${d?(d>0?'↑':'↓')+Math.abs(d):'–'}</span>
    <span class="week-rank">${g.rank}</span>
    <span class="paper-name"><strong lang="en">${esc(title)}</strong>${g.titleZh&&g.titleZh!==title?`<span lang="zh">${esc(g.titleZh)}</span>`:''}</span>
    ${g.status.includes('机经回忆')?'<span class="paper-kind">机经</span>':''}
    <span class="paper-meta">${practiced.has(g.unitId)?'<span class="practice-mark">练过</span>':''}<span class="paper-count">${Number.isInteger(g.sevenDayReportTotal)?g.sevenDayReportTotal+' 次':''}</span></span></a></li>`;
  }).join('');
  catalog=`<div class="listen-tools"><nav class="part-tabs week-parts" aria-label="听力分区">
   ${groups.map((group,i)=>`<a href="#listening/weekly?part=${i+1}"${on(i+1===part)}>Part ${i+1}<small>${group.length}</small></a>`).join('')}
  </nav><div class="rank-info"><strong>DDDD 7 天热榜</strong><span>${offline?'上次同步':'更新于'} ${esc(stamp)}</span><span>七天上报</span></div></div>
  <ol class="week-list">${rows||'<li>本期榜单暂时无法打开</li>'}</ol>`;
 }
 return `<main class="listen-hub">${menu}
  <section class="listen-index" aria-label="${weekly?'7 天热榜':'分类练习'}">${catalog}</section>
 </main>`;
}

export function listeningPage(state,catalog,{importPending=false,loadError='',persistent=false}={}){
 const now = Date.now(), pacing = listeningPacing(state,catalog,now,true);
 const protectedTerms = protectedReviewTerms(state,catalog,now,pacing);
 const batchSize = jiufenBatch(state, catalog).length;
 const byId=new Map(catalog.map(w=>[w.id,protectedTerms.has(normalizeLookupTerm(w.term))?
   {...w,term:'待复习',meaning:'复习后显示'}:w]));
 const l=state.listening||emptyListening();
 const selected=concealListeningSpellings(state,l.selectedIds.map(id=>byId.get(id)).filter(Boolean),now);
 const tested = selected.filter(word => hasListeningStudy(state.progress[word.id]));
 const fresh = dictationQueue(state, catalog, now, NEW_WORD_CONFIG.maximumPretests);
 const review = dictationQueue(state, catalog, now, undefined, 'review');
 const due=review.length;
 const pending=state.session?.mode==='dictation'&&getSessionStatus(state)==='pending';
 const draft=l.draft,history=state.history.filter(e=>e.type==='session'&&e.mode==='dictation').slice().reverse();
 const attempts=listeningAttemptsBySession(state);
 const remaining=catalog.filter(w=>!l.reviewedIds.includes(w.id)&&!l.selectedIds.includes(w.id));
 const hasNext=draft&&remaining.some(w=>!draft.ids.includes(w.id));
 const authentic=catalog.filter(w=>!w.jiufen&&authenticQuestions(w).length),authenticBatch=authenticPracticeWords(state,catalog.filter(w=>!w.jiufen));
 const jf=catalog.filter(w=>w.jiufen&&!w.jiufenHot),js=jf[0]?.jiufenSummary;
 const questionCount=authentic.reduce((count,word)=>count+authenticQuestions(word).length,0);
 const sourceCount=new Set(authentic.flatMap(word=>authenticQuestions(word).map(q=>q.sourceId||q.source.title))).size;
 const selectedPractice = `<section class="listen-start"><div class="listen-start-copy">
   <h2>自选词听写</h2><p>${selected.length ? `待学 ${selected.length-tested.length} 个词 · 每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项` : `添加词语后开始听写，每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项。`}</p></div>
   ${button(`开始新词${fresh.length?` · ${fresh.length} 项`:''}`,'listen-start',!pending,fresh.length?'':'disabled')}</section>`;
 return `<main class="content listening-content"><a class="back-to-listen" href="#listening/practice">← 分类练习</a>
 <div class="listen-heading"><div><h1>听力必会单词</h1>${jiufenSpellingTip(catalog,state,protectedTerms)||'<p>把听到的答案词，准确写下来。</p>'}</div>${selected.length ? `<div class="listen-count"><strong>${tested.length} / ${selected.length}</strong><span>已听写 / 已选词语</span></div>` : ''}</div>
 ${loadError?`<p role="alert">${esc(loadError)}</p>`:''}${importPending?'<p class="listen-notice">本次勾选已带入。登录后自动存入你的账号。</p>':''}
 ${pending?`<div class="resume-strip"><span>上次停在${state.session.phase==='memory'?'记忆':'听写'}第 ${(state.session.phase==='memory'?state.session.index:state.session.spellingIndex)+1} 项</span>${button('继续这一轮','resume',true,'data-track="listening"')}</div>`:''}
 <div class="listen-workspace">${jf.length ? `<section class="listen-start" id="jiufen-answers">
   <div class="listen-start-copy"><h2>答案词原声听写</h2><p>九分机经 · ${batchSize ? `本轮可练 ${batchSize} 个词` : '本轮词语已练完'}</p>
   <details class="listen-coverage"><summary>语料范围</summary><small>已筛选 ${jf.length} 条 · ${js?.playable??batchSize} 条可练 · ${js?.pendingAudio??0} 条录音待补</small></details></div>
   ${button('开始练习','listen-jiufen-start',!pending,batchSize?`aria-label="开始练习 · ${batchSize} 个词"`:'disabled')}</section>` : selectedPractice}
   ${due?`<section class="listen-review"><h2>到期 ${due} 词</h2>${button('开始复习','listen-review')}</section>`:''}</div>
 ${jf.length?`<details class="listen-list listen-hot-words"><summary>按热榜练词</summary>${hotlistEntry(catalog,state,now)}</details>`:''}
 <details class="listen-list listen-library-options" ${draft?'open':''}><summary>剑雅与自选词</summary>${authentic.length?`<section class="listen-authentic-entry"><div><span class="listen-source-tag">剑雅真题语料库 · ${sourceCount} 份录音</span><h2>剑雅原声填空</h2><p>听原声片段填词，答后对照原句和译文。</p><details><summary>可练 ${authentic.length} / ${catalog.filter(w=>!w.jiufen).length} 个词 · ${questionCount} 道题</summary><p>完成初测后可查看答案词。</p></details><p class="listen-corpus-coverage">${catalog.filter(w=>!w.jiufen).length-authentic.length} 个词待补合格真题语境。</p></div><div>${button(`加入并练习这 ${authenticBatch.length} 个词`,'listen-authentic-start',true)}</div></section>`:''}${jf.length ? selectedPractice : ''}
 ${draft?`<details class="listen-selection" open><summary><span>挑这一小页 <small>${draft.ids.length} 项</small></span><span class="selection-count">已勾 ${draft.selectedIds.length} 项</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><p class="subtle">勾选要加入听写的词语。</p><div class="listen-choices">${draft.ids.map(id=>{const w=byId.get(id);return `<label class="listen-choice"><input type="checkbox" data-listen-choice="${esc(id)}" ${draft.selectedIds.includes(id)?'checked':''}><strong lang="en">${esc(w?.term||id)}</strong><span>${esc(w?.meaning||'原资料未提供释义')}</span></label>`;}).join('')}</div><div class="listen-selection-actions"><div><strong>已选 ${draft.selectedIds.length} 项</strong><span>保存后整页记为已筛。</span></div>${hasNext?button('保存并结束','listen-confirm',false,`data-ids="${esc(JSON.stringify(draft.ids))}"`):''}${button(hasNext?'保存本页，继续下一页':'保存本页，完成挑选',hasNext?'listen-confirm-next':'listen-confirm',true,`data-ids="${esc(JSON.stringify(draft.ids))}"`)}</div><p class="selection-save-note"><button type="button" class="text-btn" data-action="listen-selection-later">稍后再选</button> · ${persistent?'勾选已保存，可以稍后继续。':'本次勾选暂存；登录后可保存，试用刷新会重置。'}</p></details>`:`<section class="listen-screen-prompt"><div><h2>${remaining.length?'添加想练的词':'这份词表已筛完'}</h2><p class="subtle">已筛 ${l.reviewedIds.length} 项 · 待筛 ${remaining.length} 项</p></div>${remaining.length?button(`挑接下来的 ${Math.min(10,remaining.length)} 项`,'listen-screen'):''}</section>`}
 </details>
 ${selected.length?`<details class="listen-list"><summary>已选词表 · ${selected.length} 项</summary><div class="listen-table-wrap"><table><thead><tr><th>单词 / 短语</th><th>原资料释义</th><th>听写情况</th></tr></thead><tbody>${selected.map(w=>`<tr><td lang="en">${esc(w.term)}</td><td>${esc(w.meaning)}</td><td>${listeningWordStatus(w, state.progress[w.id], now)}</td></tr>`).join('')}</tbody></table></div></details>`:''}
 ${history.length?`<details class="listen-list"><summary>听写记录 · ${history.length} 轮</summary>${history.map(r=>historyRow(r,attempts.get(r.sessionId))).join('')}</details>`:''}
 <details class="listen-list listen-pace-info"><summary>复习安排与发音来源</summary>${listeningPacingMetric(state,catalog,now,pacing)}
 <p class="sample-note">单词发音采用<a href="https://dictionary.cambridge.org/pronunciation/" target="_blank" rel="noopener noreferrer">剑桥词典英式真人录音</a>或英式 Sonia 合成音。</p></details></main>`;
}
export function listeningResults(attempts,catalog,state){
 if (!attempts.length) return '<p class="subtle">本轮没有提交拼写。</p>';
 const map=new Map(catalog.map(w=>[w.id,w]));
 const protectedTerms=state ? protectedReviewTerms(state,catalog,Date.now()) : new Set();
 const rows=attempts.map(r=>{
  const w=map.get(r.wordId);
  const hidden=protectedTerms.has(normalizeLookupTerm(w?.term));
  const label=r.type==='pretest'?'<small>初测</small>':isLearningRecall(r)?'<small>回拼</small>':'';
  return `<tr><td><strong lang="en">${hidden?'待复习':esc(w?.term)}</strong><small>${hidden?'复习后显示':esc(w?.meaning)}</small></td>
   <td lang="en">${hidden?'—':esc(r.skipped?'未作答':r.input)}</td>
   <td class="${r.correct?'listen-correct':'listen-wrong'}">${label}${r.correct?'✓ 拼对':'待复习'}</td></tr>`;
 });
 return `<div class="listen-table-wrap"><table class="listen-results"><thead><tr><th>词语</th><th>你的拼写</th><th>结果</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
export function listeningLearning(state,catalog,audio={},syncStatus=''){
 if (state.session.newWordFlow && !isHotlistKind(state.session.plan.listeningKind)) {
  return listeningFlowView(state, catalog, audio, syncStatus);
 }
 const s=state.session,hot=isHotlistKind(s.plan.listeningKind),w=catalog.find(w=>w.id===(s.phase==='memory'?s.queue[s.index]:s.spellingQueue[s.spellingIndex]));
 const hotTitle=s.plan.listeningKind==='hotlist-review'?'七天热榜 · 错题复习':'七天热榜 · 原题填空';
 const complete=s.phase==='complete',n=s.phase==='memory'?s.index+1:s.spellingIndex+1;
 const stage=s.phase==='memory'?0:s.phase==='spelling'?1:2;
 const remembered=Math.min(s.index,s.queue.length),written=new Set((s.spellingAttempts||[]).map(a=>a.wordId)).size;
 const top=`<header class="learning-top">${button('← 听力必会单词','listen-back')}<div class="listen-step">${hot?hotTitle:s.plan.listeningKind==='review'?'复习听写':'听力必会单词'}<small data-listening-progress>${complete?'本轮完成 · ':s.paused?'已暂停 · ':''}${hot?'':`已记忆 ${remembered} / ${s.queue.length} · `}已${hot?'作答':'听写'} ${written} / ${s.spellingQueue.length}</small></div><div class="listen-top-tools">${syncStatus}${appearanceControl()}${complete||s.paused?'':button('暂停','pause')}</div></header><ol class="listen-stages" aria-label="本轮进度">${(hot?['填写答案','看结果']:['记一遍','听写','看结果']).map((label,j)=>{const i=hot?j+1:j;return `<li class="${i===stage?'current':i<stage?'done':''}" ${i===stage?'aria-current="step"':''}><b>${i<stage?'✓':j+1}</b>${label}</li>`;}).join('')}</ol>`;
 if(s.paused)return `<div class="learning listening-learning">${top}<main class="listen-card"><h1>已暂停</h1><p>继续后回到刚才的位置。</p>${button('继续这一轮','resume',true,'data-track="listening"')}</main></div>`;
 if (complete) return renderCompletion(s, top, listeningResults(s.spellingAttempts, catalog));
 if(!w)return `<div class="learning listening-learning">${top}<main class="listen-card"><p>当前词条加载失败，请返回后重试。</p></main></div>`;
 const pinned=authenticQuestion(w,s),question=s.phase==='spelling'?pinned:null;
 const unavailable=s.phase==='spelling'&&s.plan.listeningQuestions?.[w.id]&&!question;
 const original=question?.promptType==='original-question';
 const gradingDisabled=unavailable||(!original&&!s.audioHeard)?'disabled':'';
 const meaning=pinned?.contextMeaning||w.meaning;
 const recordingQuestion=question||(!w.audio?pinned:null);
 const provenance=recordingQuestion?.sourceKind==='jiufen'?`九分机经 · ${original?'七天热榜 · 原题录音':'答案词原声语境'} · Part ${recordingQuestion.source.part}`:recordingQuestion?`剑雅 ${recordingQuestion.source.volume} · Test ${recordingQuestion.source.test} · Part ${recordingQuestion.source.part} · 真题原声`:w.audio?.label||'录音待补';
 const playback=`<div class="listen-playback"><button type="button" class="listen-play-button" data-action="listen-play" ${audio.busy?'disabled aria-busy="true"':''}>${soundIcon}<span>${audio.busy?'播放中…':audio.error?'重试播放':original?'播放本题录音':question?.sourceKind==='jiufen'?'播放原句录音':question?'播放真题片段':s.phase==='memory'?'听发音':'播放发音'}</span></button><p class="listen-audio-status" role="status">${esc(audio.error||(unavailable?'正在恢复这道真题的录音与题目，请刷新重试。':s.phase==='spelling'&&!s.spellingRevealed?(s.audioHeard?(original?'听完了，填写答案。':'听完了，输入你听到的词。'):original?'听录音，填写原题空位。':question?'听短片段，填写句中空缺的单词。':'听发音后，拼出完整词语。'):''))}</p><small class="subtle">${esc(unavailable?'真题资源恢复中':provenance)}</small></div>`;
 const prompt = original ? renderPrompt(question, w.acceptedSpellings) : renderSentencePrompt(question);
 const explanation = original ? renderExplanation(question) : listeningSourceText(question);
 let body;
 if(s.phase==='memory')body=`<p class="listen-instruction">看一遍，记住拼写</p><h1 class="listen-term" lang="en">${esc(w.term)}</h1><p class="listen-meaning">${esc(meaning)}</p>${jiufenSpellingNote(w)}${englishMeaning(w)}${playback}<div class="listen-bottom">${button(s.index+1===s.queue.length?'记完了，开始听写 →':'下一词 →','listen-learn-next',true,`data-word="${esc(w.id)}" data-session="${esc(s.id)}"`)}</div>`;
 else {const result=s.spellingRevealed?s.spellResults.at(-1):null;
 body=`<h1>${original?'听录音，填写答案':question?.sourceKind==='jiufen'?'听录音，补全这句话':question?'听真题，补全这句话':'这个词怎么拼？'}</h1>${prompt}${playback}<label class="listen-input-label" for="spelling-input">${original?'你的答案':'你的拼写'}</label><input id="spelling-input" class="input listen-input" type="text" lang="en" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" aria-describedby="listen-input-feedback listen-keyboard-hint" placeholder="${original?'填写答案':'输入听到的单词或短语'}" value="${esc(s.spellingInput)}" ${result?'readonly':''}><p id="listen-input-feedback" class="listen-input-feedback" role="alert"></p>
 ${result?`<div class="listen-answer ${result.correct?'listen-correct':'listen-wrong'}"><strong>${result.correct?'✓ 拼对了':'这次未拼对'}</strong><p lang="en">${esc(w.term)}</p><span>${esc(meaning)}</span></div>${explanation}${question?.answerAudio?button('再听答案词','listen-play-answer'):''}${englishMeaning(w)}<div class="listen-bottom">${button(s.spellingIndex+1===s.spellingQueue.length?'查看本轮结果':'下一词 →','spell-next',true)}</div>`:`<div class="listen-bottom">${button(original?'查看答案':'不会拼，查看答案','spell-skip',false,gradingDisabled)}${button(original?'提交答案':'检查拼写','spell-submit',true,gradingDisabled)}</div>`}<p class="listen-keyboard-hint" id="listen-keyboard-hint">Enter · ${result?'下一词':original?'提交答案':'检查拼写'}</p>`;
 }
 return `<div class="learning listening-learning">${top}<main class="listen-card" data-listen-scene="${esc(s.id)}-${s.phase}-${n}-${!!s.spellingRevealed}">${body}</main></div>`;
}
