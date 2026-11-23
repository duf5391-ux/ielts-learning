import {renderPrompt, renderExplanation, renderSentencePrompt, renderCompletion} from './listening-mini-question.js';
import {listeningSourceText} from './listening-feedback-source.js';
import {NEW_WORD_CONFIG} from './listening-config.js';
import {listeningEntrySummary, refreshListeningCopy} from './listening-overview.js';
import {hasListeningStudy} from './listening-word-status.js';
import {listeningPacingMetric} from './listening-pacing.js';
import {listeningFlowView, concealListeningSpellings} from './listening-flow-view.js?v=sync-20261123';
import {jiufenBatch,jiufenAffixTable,jiufenSpellingNote,hotlistEntry} from './jiufen.js';
import {appearanceControl} from './appearance.js';
import {englishMeaning} from './english-dictionary.js';
import {dictationQueue,emptyListening,authenticQuestion,authenticQuestions,authenticPracticeWords} from './listening.js';
import {getSessionStatus} from './engine.js';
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
function renderListeningPage(state,catalog,{importPending=false,loadError='',persistent=false}={}){
 const batchSize = jiufenBatch(state, catalog).length;
 const now = Date.now();
 catalog = concealListeningSpellings(state, catalog, now);
 const l=state.listening||emptyListening(),byId=new Map(catalog.map(w=>[w.id,w])),selected=l.selectedIds.map(id=>byId.get(id)).filter(Boolean);
 const tested = selected.filter(word => hasListeningStudy(state.progress[word.id]));
 const fresh = dictationQueue(state, catalog, now, NEW_WORD_CONFIG.maximumPretests);
 const review = dictationQueue(state, catalog, now, undefined, 'review');
 const due=review.length;
 const pending=state.session?.mode==='dictation'&&getSessionStatus(state)==='pending';
 const draft=l.draft,history=state.history.filter(e=>e.type==='session'&&e.mode==='dictation').slice().reverse();
 const remaining=catalog.filter(w=>!l.reviewedIds.includes(w.id)&&!l.selectedIds.includes(w.id));
 const hasNext=draft&&remaining.some(w=>!draft.ids.includes(w.id));
 const authentic=catalog.filter(w=>!w.jiufen&&authenticQuestions(w).length),authenticBatch=authenticPracticeWords(state,catalog.filter(w=>!w.jiufen));
 const jf=catalog.filter(w=>w.jiufen&&!w.jiufenHot),jb=jiufenBatch(state,catalog),js=jf[0]?.jiufenSummary;
 const questionCount=authentic.reduce((count,word)=>count+authenticQuestions(word).length,0);
 const sourceCount=new Set(authentic.flatMap(word=>authenticQuestions(word).map(q=>q.sourceId||q.source.title))).size;
 return `<main class="content listening-content">
 <div class="listen-heading"><div><h1>听力必会单词</h1><p>把听到的答案词，准确写下来。</p></div><div class="listen-count"><strong>${tested.length} / ${selected.length}</strong><span>已听写 / 已选词语</span></div></div>
 ${loadError?`<p role="alert">${esc(loadError)}</p>`:''}${importPending?'<p class="listen-notice">本次勾选已带入。登录后自动存入你的账号。</p>':''}
 ${pending?`<div class="resume-strip"><span>上次停在${state.session.phase==='memory'?'记忆':'听写'}第 ${(state.session.phase==='memory'?state.session.index:state.session.spellingIndex)+1} 项</span>${button('继续这一轮','resume',true)}</div>`:''}
 ${hotlistEntry(catalog)}
 <div class="listen-workspace">${jf.length?`<section class="listen-start" id="jiufen-answers"><span class="listen-source-tag">九分机经 · 答案词原声</span><h2>${batchSize?`本轮可练 ${batchSize} 个词`:'本轮可练词已练完'}</h2><p>先看拼写，再听原句，最后检查答案。</p><ol class="listen-flow"><li><b>1</b>记拼写</li><li><b>2</b>听原句</li><li><b>3</b>查结果</li></ol>${button(batchSize?`开始练习 · ${batchSize} 个词`:'本轮词语已练完','listen-jiufen-start',!pending,batchSize?'':'disabled')}<small>已筛选 ${jf.length} 条 · ${js?.playable??batchSize} 条可练 · ${js?.pendingAudio??0} 条录音待补</small><details class="listen-round-preview"><summary>看看这轮练什么</summary><p lang="en">${jb.map(w=>esc(w.term)).join(' · ')}</p></details></section>`:`<section class="listen-start"><div class="listen-start-heading"><span class="listen-symbol">${soundIcon}</span><span>${selected.length-tested.length} 项新词待学</span></div><h2>${fresh.length?`从 ${fresh.length} 个词开始`:selected.length?'这批新词已学完':'先挑几个想练的词'}</h2><p>${fresh.length?'先记住拼写，再听音写出来。':'可以随时加词，按自己的节奏继续。'}</p><ol class="listen-flow"><li><b>1</b>记一遍</li><li><b>2</b>听写</li><li><b>3</b>看结果</li></ol>${button(`开始新词${fresh.length?` · ${fresh.length} 项`:''}`,'listen-start',!pending,fresh.length?'':'disabled')}<small>每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项，实际词数见练习按钮</small></section>
`}
 <section class="listen-review"><div class="listen-review-title"><h2>复习一下</h2><span class="listen-review-mark" aria-hidden="true">↻</span></div><p class="listen-due"><strong>${due}</strong> 项到期</p><p>上次没拼对的词，优先再练。</p>${button(review.length?`复习全部到期 · ${review.length} 项`:'暂无到期复习','listen-review',false,review.length?'':'disabled')}<small>${review.length?'全部做完或随时退出，下次接着复习。':tested.length?'到期后会在这里安排复习。':'完成第一轮听写后，这里就能复习'}</small></section></div>
 ${jiufenAffixTable(catalog)}
 <details class="listen-list listen-library-options" ${draft?'open':''}><summary>其他练习与手动选词</summary>${authentic.length?`<section class="listen-authentic-entry"><div><span class="listen-source-tag">剑雅真题语料库 · ${sourceCount} 份录音</span><h2>在真实对话中听出单词</h2><p>播放原声片段，结合挖空句填写目标词。提交后查看原句、句意和出处；多语境随学习轮次切换。</p><details><summary>可练 ${authentic.length} / ${catalog.filter(w=>!w.jiufen).length} 个词 · ${questionCount} 道题</summary><p class="listen-corpus-terms" lang="en">${authentic.map(w=>esc(w.term)).join(' · ')}</p></details><p class="listen-corpus-coverage">${catalog.filter(w=>!w.jiufen).length-authentic.length} 个词待补合格真题语境。</p></div><div><p class="subtle">本轮：<span lang="en">${authenticBatch.map(w=>esc(w.term)).join(' · ')}</span></p>${button(`加入并练习这 ${authenticBatch.length} 个词`,'listen-authentic-start',true)}<small>沿用听力必会单词进度，优先练习次数较少的词。</small></div></section>`:''}${jf.length?`<section class="listen-start"><div class="listen-start-heading"><span class="listen-symbol">${soundIcon}</span><span>${selected.length-tested.length} 项新词待学</span></div><h2>${fresh.length?`从 ${fresh.length} 个词开始`:selected.length?'这批新词已学完':'先挑几个想练的词'}</h2><p>${fresh.length?'先记住拼写，再听音写出来。':'可以随时加词，按自己的节奏继续。'}</p><ol class="listen-flow"><li><b>1</b>记一遍</li><li><b>2</b>听写</li><li><b>3</b>看结果</li></ol>${button(`开始新词${fresh.length?` · ${fresh.length} 项`:''}`,'listen-start',!pending,fresh.length?'':'disabled')}<small>每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项，实际词数见练习按钮</small></section>
`:''}
 ${draft?`<details class="listen-selection" open><summary><span>挑这一小页 <small>${draft.ids.length} 项</small></span><span class="selection-count">已勾 ${draft.selectedIds.length} 项</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><p class="subtle">勾选想练的词，保存后可直接继续下一页。不勾选也能跳过整页。</p><div class="listen-choices">${draft.ids.map(id=>{const w=byId.get(id);return `<label class="listen-choice"><input type="checkbox" data-listen-choice="${esc(id)}" ${draft.selectedIds.includes(id)?'checked':''}><strong lang="en">${esc(w?.term||id)}</strong><span>${esc(w?.meaning||'原资料未提供释义')}</span></label>`;}).join('')}</div><div class="listen-selection-actions"><div><strong>已选 ${draft.selectedIds.length} 项</strong><span>只加入勾选项，整页标记为已筛。</span></div>${hasNext?button('保存并结束','listen-confirm',false,`data-ids="${esc(JSON.stringify(draft.ids))}"`):''}${button(hasNext?'保存本页，继续下一页':'保存本页，完成挑选',hasNext?'listen-confirm-next':'listen-confirm',true,`data-ids="${esc(JSON.stringify(draft.ids))}"`)}</div><p class="selection-save-note"><button type="button" class="text-btn" data-action="listen-selection-later">稍后再选</button> · ${persistent?'勾选已保存，可以稍后继续。':'本次勾选暂存；登录后可保存，试用刷新会重置。'}</p></details>`:`<section class="listen-screen-prompt"><div><h2>${remaining.length?'添加想练的词':'这份词表已筛完'}</h2><p class="subtle">已筛过 ${l.reviewedIds.length} 项，剩余 ${remaining.length} 项。选过的整页不会再出现。</p></div>${remaining.length?button(`挑接下来的 ${Math.min(10,remaining.length)} 项`,'listen-screen'):''}</section>`}
 </details>
 <details class="listen-list"><summary>已选词表 · ${selected.length} 项</summary><div class="listen-table-wrap"><table><thead><tr><th>单词 / 短语</th><th>原资料释义</th><th>听写情况</th></tr></thead><tbody>${selected.map(w=>`<tr><td lang="en">${esc(w.term)}</td><td>${esc(w.meaning)}</td><td>${listeningWordStatus(w, state.progress[w.id], now)}</td></tr>`).join('')}</tbody></table></div></details>
 ${history.length?`<details class="listen-list"><summary>听写记录 · ${history.length} 轮</summary>${history.map(r=>`<div class="history-row"><div><strong>${new Date(r.at).toLocaleString('zh-CN')}</strong><p class="subtle">拼对 ${r.spellingCorrect} / ${r.spellingAttempts} 项</p></div>${button('查看结果','listen-history',false,`data-id="${esc(r.sessionId)}"`)}</div>`).join('')}</details>`:''}
 <p class="sample-note">词表释义沿用原资料。合格真题语境随语料库更新接入，新一轮听写自动选择对应原声；暂停后保留本题。单词发音使用<a href="https://dictionary.cambridge.org/pronunciation/" target="_blank" rel="noopener noreferrer">剑桥词典英式真人录音</a>或英式 Sonia 合成音，播放处标明实际音源。</p></main>`;
}
export function listeningResults(attempts,catalog){
 const map=new Map(catalog.map(w=>[w.id,w]));
 return `<div class="listen-table-wrap"><table class="listen-results"><thead><tr><th>词语</th><th>你的拼写</th><th>结果</th></tr></thead><tbody>${attempts.map(r=>{const w=map.get(r.wordId);return `<tr><td><strong lang="en">${esc(w?.term)}</strong><small>${esc(w?.meaning)}</small></td><td lang="en">${esc(r.skipped?'未作答':r.input)}</td><td class="${r.correct?'listen-correct':'listen-wrong'}">${r.correct?'✓ 拼对':'待复习'}</td></tr>`;}).join('')}</tbody></table></div>`;
}
export function listeningLearning(state,catalog,audio={},syncStatus=''){
 if (state.session.newWordFlow && state.session.plan.listeningKind !== 'hotlist') {
  return listeningFlowView(state, catalog, audio, syncStatus);
 }
 const s=state.session,hot=s.plan.listeningKind==='hotlist',w=catalog.find(w=>w.id===(s.phase==='memory'?s.queue[s.index]:s.spellingQueue[s.spellingIndex]));
 const complete=s.phase==='complete',n=s.phase==='memory'?s.index+1:s.spellingIndex+1;
 const stage=s.phase==='memory'?0:s.phase==='spelling'?1:2;
 const remembered=Math.min(s.index,s.queue.length),written=new Set((s.spellingAttempts||[]).map(a=>a.wordId)).size;
 const top=`<header class="learning-top">${button('← 听力必会单词','listen-back')}<div class="listen-step">${hot?'七天热榜 · 原题填空':s.plan.listeningKind==='review'?'复习听写':'听力必会单词'}<small data-listening-progress>${complete?'本轮完成 · ':s.paused?'已暂停 · ':''}${hot?'':`已记忆 ${remembered} / ${s.queue.length} · `}已${hot?'作答':'听写'} ${written} / ${s.spellingQueue.length}</small></div><div class="listen-top-tools">${syncStatus}${appearanceControl()}${complete||s.paused?'':button('暂停','pause')}</div></header><ol class="listen-stages" aria-label="本轮进度">${(hot?['填写答案','看结果']:['记一遍','听写','看结果']).map((label,j)=>{const i=hot?j+1:j;return `<li class="${i===stage?'current':i<stage?'done':''}" ${i===stage?'aria-current="step"':''}><b>${i<stage?'✓':j+1}</b>${label}</li>`;}).join('')}</ol>`;
 if(s.paused)return `<div class="learning listening-learning">${top}<main class="listen-card"><h1>已暂停</h1><p>继续后回到刚才的位置。</p>${button('继续这一轮','resume',true)}</main></div>`;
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

export function listeningPage(state, catalog, options = {}) {
 const page = refreshListeningCopy(renderListeningPage(state, catalog, options));
 return page.replace('</main>', listeningPacingMetric(state, catalog, Date.now()) + '</main>');
}
