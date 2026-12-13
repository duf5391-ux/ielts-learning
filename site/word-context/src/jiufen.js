import {selectAuthenticQuestion} from './listening.js?v=yj-1213-exam-1';
import {maskSpellings,validateMiniQuestion} from './listening-mini-question.js?v=yj-1213-exam-1';
import {isHotlistKind, NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {availableListeningWord} from './listening-word-status.js?v=yj-1213-exam-1';
const norm=s=>String(s).trim().toLowerCase();
let affixes=null;
let hotlist=null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function setJiufenAffixes(data){
 if(data?.schemaVersion!==1||!Array.isArray(data.groups)||!data.annotations)throw Error('拼写规律表加载失败，请刷新重试。');
 affixes=data;
}
export function jiufenSpellingNote(word){
 const rows=affixes?.annotations[word?.id]||[];
 return rows.length?`<aside class="info-block"><strong>先记拼写</strong>${rows.map(r=>`<p><b lang="en">${esc(r.base)} → ${esc(r.word)}</b> · ${esc(r.label)}<br>${esc(r.rule)}</p>`).join('')}</aside>`:'';
}
export function jiufenSpellingTip(catalog, state = {progress:{}}, protectedTerms = new Set()){
 if(!affixes?.groups.length)return '';
 const visible=text=>esc(maskSpellings(text,protectedTerms,'复习后显示拼写'));
 const hint=g=>g.label==='-tion / -ation'?'表示动作或过程的名词，常以 -tion 或 -ation 结尾。':g.label+' · '+(g.meaning||g.rule);
 const options=affixes.groups.map((g,i)=>`<option value="${i}" data-hint="${visible(hint(g))}">${esc(g.label)}</option>`).join('');
 const topics=affixes.groups.map((g,i)=>{
  const ids=g.examples.flatMap(e=>e.wordIds);
  const available=jiufenBatch(state,catalog,ids).length;
  const examples=visible(g.examples.map(e=>`${e.base} → ${e.word}`).join('； '));
  return `<div data-spelling-rule ${i?'hidden':''}>
   <p>${visible(g.rule)}</p><p lang="en">${examples}</p>
   <button class="button" data-action="listen-jiufen-affix" data-words="${esc(JSON.stringify(ids))}" ${available?'':'disabled'}>${available?'练本组':'暂无可练词'}</button>
  </div>`;
 }).join('');
 return `<details class="spelling-tip" id="jiufen-affixes">
  <summary><strong>拼写提示</strong> <span>${visible(hint(affixes.groups[0]))}</span></summary>
  <div class="tip-body"><select aria-label="选择拼写规律" data-spelling-choice>${options}</select>
   ${topics}
   <a href="https://dictionary.cambridge.org/grammar/british-grammar/spelling-and-verb-forms" target="_blank" rel="noopener noreferrer">Cambridge Grammar</a>
  </div>
 </details>`;
}

export function withJiufenListening(catalog,data){
 const fail=()=>{throw Error('九分答案词语境加载校验失败，请刷新重试。');};
 if(data?.schemaVersion!=='jiufen-context-1'||!Array.isArray(data.words)||!Array.isArray(data.questions)||data.legacyQuestions!==undefined&&!Array.isArray(data.legacyQuestions))fail();
 const old=new Set(catalog.map(w=>w.id)),map=new Map(),ids=new Set();
 for(const w of data.words){if(!/^listen-[a-f0-9]{16}$/.test(w.id)||old.has(w.id)||map.has(w.id)||!w.term)fail();map.set(w.id,{...w,jiufen:true,jiufenSummary:data.summary,authenticQuestions:[],legacyAuthenticQuestions:[]});}
 const audio=a=>a&&/^data\/listening-jiufen\/clips\/[sw]-[a-f0-9]{24}\.mp3$/.test(a.file)&&/^[a-f0-9]{64}$/.test(a.sha256)&&Number.isFinite(a.duration)&&a.duration>0&&a.duration<=21;
 for(const [questions,archived] of [[data.questions,false],[data.legacyQuestions||[],true]])for(const q of questions){
  const w=map.get(q.wordId);
  if(!w||w.term!==q.term||ids.has(q.questionId)||!/^jf-[a-f0-9]{28}$/.test(q.questionId)||!audio(q.audio)||!audio(q.answerAudio)||q.gradingSource!=='transcript')fail();
  if(typeof q.text!=='string'||!Number.isInteger(q.answerStart)||!Number.isInteger(q.answerEnd)||q.answerStart<0||q.answerEnd>q.text.length||q.answerEnd<=q.answerStart)fail();
  const forms=[w.term,...(w.acceptedSpellings||[])];
  if(!forms.some(f=>norm(f)===norm(q.text.slice(q.answerStart,q.answerEnd))))fail();
  const before=q.text[q.answerStart-1],after=q.text[q.answerEnd];if(/[\p{L}\p{N}'’-]/u.test(before||'')||/[\p{L}\p{N}'’-]/u.test(after||''))fail();
  if(!q.source?.title||![1,2,3,4].includes(q.source.part)||q.source.end<=q.source.start)fail();
  if(archived&&(!Array.isArray(q.pendingReasons)||!q.pendingReasons.length||q.pendingReasons.some(r=>typeof r!=='string'||!r)))fail();
  ids.add(q.questionId);
  w[archived?'legacyAuthenticQuestions':'authenticQuestions'].push(structuredClone(q));
 }
 for(const w of map.values())if(w.authenticQuestions.length)w.authentic=w.authenticQuestions[0];
 return [...catalog,...map.values()];
}
export function jiufenBatch(state,catalog,affixIds){
 if (affixIds) {
  const selected = new Set(affixIds);
  catalog = catalog.filter(w=>!w.jiufen || selected.has(w.id));
 }
 const mastered=new Set(catalog.filter(w=>state.progress[w.id]?.status==='familiar').map(w=>norm(w.term)));
 const now=Date.now(),seen=new Set();
 return catalog.filter(word => word.jiufen && !word.jiufenHot &&
   selectAuthenticQuestion(word) && !mastered.has(norm(word.term)))
  .filter(word => availableListeningWord(state.progress[word.id], now))
  .sort((a, b) => Number(state.progress[b.id]?.dueAt <= now) -
    Number(state.progress[a.id]?.dueAt <= now) || a.jiufenRank - b.jiufenRank)
  .filter(word => {
    const key = norm(word.term);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, NEW_WORD_CONFIG.maximumPretests);
}

export function jiufenFirstSpellingNote(word) {
 const row = affixes?.annotations[word?.id]?.[0];
 if (!row) return '';
 return `<aside class="info-block"><strong>${esc(row.label)}</strong>
   <p>${esc(row.rule)}</p></aside>`;
}
function recallAnswerSpans(row) {
 return [row, ...(row.additionalAnswers || [])];
}
function validRecallAnswers(row) {
 if (typeof row.text !== 'string' ||
     (row.additionalAnswers !== undefined && !Array.isArray(row.additionalAnswers))) return false;
 let previousEnd = 0;
 for (const span of recallAnswerSpans(row)) {
  if (!span || typeof span.answer !== 'string' || !span.answer.trim() ||
      !Number.isInteger(span.answerStart) || !Number.isInteger(span.answerEnd) ||
      span.answerStart < previousEnd || span.answerEnd > row.text.length ||
      span.answerStart >= span.answerEnd || row.text.slice(span.answerStart, span.answerEnd) !== span.answer) return false;
  previousEnd = span.answerEnd;
 }
 return true;
}
function validPracticeAudio(row) {
 if ([row.practiceAudio, row.practiceText, row.practiceSource, row.practiceSentence, row.practiceMeaning].every(value => value === undefined)) return true;
 const audio = row.practiceAudio, source = row.practiceSource;
 const feedback = [row.practiceSentence, row.practiceMeaning];
 return typeof row.practiceText === 'string' &&
   (feedback.every(value => value === undefined) || feedback.every(value => typeof value === 'string' && value.trim())) &&
   (row.practiceText.match(/\[blank\]/gi) || []).length === recallAnswerSpans(row).length &&
   source?.kind === 'jiufen-spelling-sentence' && source.number === Number(row.number) &&
   typeof source.questionId === 'string' && /^\d{10,22}$/.test(source.questionId) &&
   typeof source.unitId === 'string' && /^\d{10,22}$/.test(source.unitId) &&
   audio?.file === `data/listening-jiufen/special/${source.questionId}.mp3` &&
   /^[a-f0-9]{64}$/.test(audio.sha256) && Number.isFinite(audio.duration) && audio.duration > 0;
}
export function withJiufenHotlist(catalog,data){
 const fail=()=>{throw Error('九分七天热榜加载校验失败，请刷新重试。');};
 const schema = data?.schemaVersion;
 if (!['jiufen-hotlist-1', 'jiufen-hotlist-2'].includes(schema) || !data.title ||
     !data.observedAt || !Array.isArray(data.groups) || !Array.isArray(data.words) ||
     !Array.isArray(data.questions) ||
     (data.archiveGroups !== undefined && !Array.isArray(data.archiveGroups))) fail();
 const groups=new Map(),ranks=new Set();
 for (const [list, ranked] of [[data.groups, true], [data.archiveGroups || [], false]]) {
  for (const g of list) {
   const key = `${g.part}:${g.rank}`;
   if(typeof g.unitId!=='string'||!g.unitId||groups.has(g.unitId)||![1,2,3,4].includes(g.part)||!Number.isInteger(g.rank)||g.rank<1||g.rank>20||(ranked&&ranks.has(key))||!g.title||!g.titleZh||!Number.isInteger(g.questionCount)||g.questionCount<0||typeof g.status!=='string'||!g.status)fail();
   groups.set(g.unitId,g);
   if (ranked) ranks.add(key);
  }
 }
 const map=new Map(catalog.map(w=>[w.id,w])),added=new Map(),declared=new Map(),ids=new Set(catalog.flatMap(w=>(w.authenticQuestions||[]).map(q=>q.questionId)));
 for(const w of data.words){
  if(!/^listen-[a-f0-9]{16}$/.test(w.id)||typeof w.term!=='string'||!w.term.trim()||declared.has(w.id)||w.acceptedSpellings!==undefined&&(!Array.isArray(w.acceptedSpellings)||w.acceptedSpellings.some(f=>typeof f!=='string')))fail();
  const old=map.get(w.id);if(old&&norm(old.term)!==norm(w.term))fail();
  const merged=old?{...old,authenticQuestions:[...(old.authenticQuestions|| (old.authentic?[old.authentic]:[]))]}:{...w,jiufen:true,jiufenHot:true,authenticQuestions:[]};
  declared.set(w.id,merged);added.set(w.id,merged);
 }
 const audio=a=>a&&/^data\/listening-jiufen\/hot\/[0-9]+\.mp3$/.test(a.file)&&/^[a-f0-9]{64}$/.test(a.sha256)&&Number.isFinite(a.duration)&&a.duration>0&&a.duration<=180;
 const bindings=new Set(),unitWords=new Set();
 for(const q of data.questions){
  const w=declared.get(q.wordId),g=groups.get(q.questionBinding?.unitId),num=q.questionBinding?.questionNumber;
  if (schema === 'jiufen-hotlist-2' && !validateMiniQuestion(q, w?.acceptedSpellings)) fail();
  if(!w||w.term!==q.term||ids.has(q.questionId)||!/^jfh-[a-f0-9]{28}$/.test(q.questionId)||q.sourceKind!=='jiufen'||q.promptType!=='original-question'||!audio(q.audio)||q.gradingSource!=='source-analysis-reviewed')fail();
  if(!g||!Number.isInteger(num)||num<1||num>40||bindings.has(`${g.unitId}:${num}`)||unitWords.has(`${g.unitId}:${w.id}`)||q.source?.part!==g.part||!q.source.title||!Number.isFinite(q.source.start)||q.source.start<0||!Number.isFinite(q.source.end)||q.source.end<=q.source.start||typeof q.analysis!=='string'||!q.analysis.trim()||typeof q.contextText!=='string'||!q.contextText.trim())fail();
  if(typeof q.text!=='string'||!Number.isInteger(q.answerStart)||!Number.isInteger(q.answerEnd)||q.answerStart<0||q.answerEnd>q.text.length||q.answerEnd<=q.answerStart)fail();
  if(![w.term,...(w.acceptedSpellings||[])].some(f=>norm(f)===norm(q.text.slice(q.answerStart,q.answerEnd))))fail();
  if(/[\p{L}\p{N}'’-]/u.test(q.text[q.answerStart-1]||'')||/[\p{L}\p{N}'’-]/u.test(q.text[q.answerEnd]||''))fail();
  ids.add(q.questionId);bindings.add(`${g.unitId}:${num}`);unitWords.add(`${g.unitId}:${w.id}`);w.authenticQuestions.push(structuredClone(q));if(!w.authentic)w.authentic=w.authenticQuestions[0];
 }
 for(const g of groups.values()){const n=data.questions.filter(q=>q.questionBinding.unitId===g.unitId).length;if(n>g.questionCount)fail();}
 if(data.recallWords!==undefined){
  if(!Array.isArray(data.recallWords))fail();const seen=new Set();
  for(const r of data.recallWords){
   const key=`${r.unitId}:${Number(r.number)}`;
   if(!groups.has(r.unitId)||!Number.isInteger(Number(r.number))||Number(r.number)<1||Number(r.number)>40||seen.has(key)||!validRecallAnswers(r)||!validPracticeAudio(r)||r.translation!==undefined&&typeof r.translation!=='string')fail();
   seen.add(key);
  }
 }
 hotlist=structuredClone(data);
 restoreRanking();
 return [...catalog.map(w=>added.get(w.id)||w),...[...added.values()].filter(w=>!map.has(w.id))];
}
function pinHotlistQuestion(word, question) {
 return {...word, authentic: question, authenticQuestions: [question], listeningQuestionId: question.questionId};
}
export function hotlistBatch(catalog,unitId){
 const rows=catalog.flatMap(w=>(w.authenticQuestions||[]).filter(q=>q.promptType==='original-question'&&q.questionBinding?.unitId===unitId).map(q=>({w,q}))).sort((a,b)=>a.q.questionBinding.questionNumber-b.q.questionBinding.questionNumber);
 return rows.map(({w,q})=>pinHotlistQuestion(w, q));
}
export function hotlistReview(state, catalog, now = Date.now()) {
 const latest = new Map(), byUnit = new Map();
 let nextDueAt = null;
 for (const attempt of state?.history || []) {
  if (attempt.type !== 'spelling' || attempt.mode !== 'dictation' || attempt.undone ||
      !Number.isFinite(attempt.at) || typeof attempt.correct !== 'boolean' ||
      typeof attempt.questionId !== 'string' || !attempt.questionId.startsWith('jfh-') ||
      (attempt.listeningKind && !isHotlistKind(attempt.listeningKind))) continue;
  const key = `${attempt.wordId}:${attempt.questionId}`;
  const previous = latest.get(key);
  if (!previous || previous.at <= attempt.at) latest.set(key, attempt);
 }
 if (latest.size) for (const word of catalog) {
  for (const q of word.authenticQuestions || []) {
   if (q.promptType !== 'original-question') continue;
   const attempt = latest.get(`${word.id}:${q.questionId}`);
   if (!attempt || attempt.correct) continue;
   const dueAt = attempt.at + NEW_WORD_CONFIG.reviewDelayDays * 86400000;
   if (dueAt > now) {
    nextDueAt = Math.min(nextDueAt ?? Infinity, dueAt);
    continue;
   }
   const unitId = q.questionBinding.unitId;
   if (!byUnit.has(unitId)) byUnit.set(unitId, []);
   byUnit.get(unitId).push(pinHotlistQuestion(word, q));
  }
 }
 for (const items of byUnit.values()) {
  items.sort((a, b) => a.authentic.questionBinding.questionNumber - b.authentic.questionBinding.questionNumber);
 }
 return {byUnit, nextDueAt};
}
function recallAnswerRow(row) {
 const spans = recallAnswerSpans(row);
 let end = 0;
 const parts = spans.map(span => {
  const before = esc(row.text.slice(end, span.answerStart));
  end = span.answerEnd;
  return `${before}<mark>${esc(span.answer)}</mark>`;
 });
 return `<section class="listen-source-text">
   <strong>Q${esc(row.number)} · <span lang="en">${spans.map(span => esc(span.answer)).join(' · ')}</span></strong>
   <p lang="en">${parts.join('')}${esc(row.text.slice(end))}</p>
   ${row.translation ? `<p>${esc(row.translation)}</p>` : ''}</section>`;
}
function practiceAudioRows(rows) {
 const matched = rows.filter(row => row.practiceAudio);
 if (!matched.length) return '';
 return `<div><details class="listen-recalled-answers"><summary>九分专项单句录音 · ${matched.length} 题</summary>
  ${matched.map(row => {
   const audio = row.practiceAudio;
   const answers = recallAnswerSpans(row).map(span => esc(span.answer)).join(' · ');
   return `<section class="listen-source-text"><strong>Q${esc(row.number)}</strong>
    <p lang="en">${esc(row.practiceText.replace(/\[blank\]/gi, '________'))}</p>
    <audio controls preload="none" style="max-width:100%" aria-label="Q${esc(row.number)} 九分专项单句录音"
      src="./${esc(audio.file)}?v=${audio.sha256.slice(0,16)}"></audio>
    <details><summary>核对答案</summary><p lang="en">${answers}</p>
     ${row.practiceMeaning ? `<p>${esc(row.practiceMeaning)}</p><p lang="en">${esc(row.practiceSentence)}</p>` : ''}</details></section>`;
  }).join('')}</details></div>`;
}
export const listeningKinds={single:'单选',multiple:'多选',matching:'配对',map:'地图'};
const rankingURL='https://www.9fnnn.com/api/practice/v1/high-frequency/albums?includeEntryModes=memory_link,spelling_recall';
const charts={
 listening:{albumId:'2062072431402598401',parts:4},
 reading:{albumId:'2062072260316938241',parts:3}
};
const rankingKey=channel=>'word-context:dddd-'+channel+'-ranking';
let checking,checkedAt=0,materials=[];
export function rankingStatus(){
 return {time:hotlist?.observedAt,offline:!!charts.listening.offline};
}
export function isWeeklySource(sourceId){
 return hotlist?.groups.some(g=>'jiufen-'+g.unitId===sourceId);
}

// Validate the two albums independently so one incomplete chart cannot displace the other.
function checkGroups(groups,parts){
 const count=parts*20;
 if(groups.length!==count||new Set(groups.map(g=>g.unitId)).size!==count||
  !groups.every((g,i)=>typeof g.unitId==='string'&&/^\d{10,22}$/.test(g.unitId)&&g.rank===i%20+1&&g.part===Math.floor(i/20)+1&&
   typeof g.title==='string'&&g.title.trim()&&typeof g.titleZh==='string'&&Number.isSafeInteger(g.sevenDayReportTotal)&&g.sevenDayReportTotal>=0&&
   (g.rankDelta===null||Number.isSafeInteger(g.rankDelta))))throw Error('榜单条目异常');
}
function albumRanking(data,channel){
 const {albumId,parts}=charts[channel];
 const album=data?.data?.list?.find(a=>a.channel===channel&&a.albumId===albumId);
 if(String(data?.code)!=='200'||album?.slots?.length!==parts)throw Error('榜单格式异常');
 const groups=Array.from({length:parts},(_,i)=>i+1).flatMap(part=>{
  const slot=album.slots.find(s=>s.key==='part:Part '+part);
  if(slot?.list?.length!==20)throw Error('榜单不完整');
  return slot.list.map((row,i)=>{
   const {id,title,titleZh,sevenDayReportTotal,rankDelta}=row;
   if(row.partNo!=='Part '+part||row.rank!==i+1)throw Error('榜单条目异常');
   return {unitId:id,part,rank:i+1,title,titleZh,sevenDayReportTotal,
    rankDelta:Number.isSafeInteger(rankDelta)?rankDelta:null,recall:row.entryMode==='memory_link'};
  });
 });
 checkGroups(groups,parts);
 return groups;
}
function applyRanking({observedAt,groups}){
 const byId=new Map(materials.map(g=>[g.unitId,g]));
 const current=groups.map(g=>{
  const old=byId.get(g.unitId);
  return {...old,...g,status:old?.status||(g.recall?'机经回忆':'新上榜')};
 });
 const active=new Set(current.map(g=>g.unitId));
 hotlist={...hotlist,observedAt,groups:current,archiveGroups:materials.filter(g=>!active.has(g.unitId))};
}
function newerRanking(channel,baseline){
 const chart=charts[channel];
 if(!chart.last){
  try{
   const last=JSON.parse(localStorage.getItem(rankingKey(channel)));
   if(!last||!Number.isFinite(Date.parse(last.observedAt)))return;
   checkGroups(last.groups,chart.parts);
   chart.last=last;
  }catch{return;}
 }
 if(Date.parse(chart.last.observedAt)>Date.parse(baseline))return chart.last;
}
function restoreRanking(){
 materials=[...hotlist.groups,...(hotlist.archiveGroups||[])];
 const last=newerRanking('listening',hotlist.observedAt);
 if(last)applyRanking(last);
}
export function readingRanking(bundled){
 const last=newerRanking('reading',bundled.observedAt);
 if(!last)return bundled;
 const parts=[[],[],[]],entries={};
 for(const g of last.groups){
  const id='jf-'+g.unitId;
  parts[g.part-1].push(id);
  entries[id]=g;
 }
 return {parts,entries,observedAt:last.observedAt,offline:charts.reading.offline!==false};
}
export function refreshRanking(){
 if(checking)return checking;
 if(Date.now()-checkedAt<60000)return;
 checkedAt=Date.now();
 checking=fetch(rankingURL,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})
  .then(response=>response.ok?response.json():null).catch(()=>null)
  .then(data=>{
   const observedAt=new Date().toISOString();
   for(const [channel,chart] of Object.entries(charts)){
    let groups;
    try{groups=albumRanking(data,channel);}catch{chart.offline=true;continue;}
    chart.last={observedAt,groups};
    chart.offline=false;
    if(channel==='listening'&&hotlist)applyRanking(chart.last);
    try{localStorage.setItem(rankingKey(channel),JSON.stringify(chart.last));}catch{/* Storage may be disabled. */}
   }
  }).finally(()=>{checking=null;});
 return checking;
}

export function weeklyPart(part){
 return (hotlist?.groups||[]).filter(g=>g.part===part).sort((a,b)=>a.rank-b.rank);
}
function recallRows(unitId){
 return (hotlist?.recallWords||[]).filter(row=>row.unitId===unitId).sort((a,b)=>a.number-b.number);
}
export function weeklyPaper(unitId){
 const group=hotlist?.groups.find(g=>g.unitId===unitId)||materials.find(g=>g.unitId===unitId);
 if(!group)throw Error('找不到这篇听力');
 return {...group,recall:recallRows(unitId)};
}
function recallResources(unitId){
    const recall=recallRows(unitId);
    const answerCount = recall.reduce((total, row) => total + 1 + (row.additionalAnswers?.length || 0), 0);
    const sentencePractice = practiceAudioRows(recall);
    return recall.length ? `<span class="listen-availability">机经回忆 · ${sentencePractice ? '原卷音频待补' : '原声待补'}</span>${sentencePractice}<details class="listen-recalled-answers">
     <summary>查看答案词 · ${answerCount} 项</summary>${recall.map(recallAnswerRow).join('')}</details>` : '';
}
export function hotlistEntry(catalog, state, now = Date.now()){
 if(!hotlist)return '';
 const {byUnit, nextDueAt} = hotlistReview(state, catalog, now);
 const reviewRows = [...hotlist.groups, ...(hotlist.archiveGroups || [])].filter(g => byUnit.has(g.unitId));
 const review = reviewRows.length ? reviewRows.map(g => `<section class="listen-review">
   <div><h3>${esc(g.titleZh || g.title)}</h3><p lang="en">${esc(g.title)}</p></div>
   <button class="button" data-action="listen-hotlist-review" data-unit="${esc(g.unitId)}">复习错题 · ${byUnit.get(g.unitId).length} 题</button></section>`).join('')
   : `<p class="subtle">${nextDueAt === null ? '暂无到期错题' : '下次复习 · ' + esc(new Date(nextDueAt).toLocaleString('zh-CN', {month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'}))}</p>`;
 const table = (groups, ranked) => `<div class="listen-table-wrap listen-chart"><table>
   <thead><tr><th>${ranked ? '排名' : 'Part'}</th><th>题目</th><th>练习</th></tr></thead>
   <tbody>${groups.map(group => {
    const count = hotlistBatch(catalog, group.unitId).length;
    const practice = count ? `<button class="button" data-action="listen-hotlist-start" data-unit="${esc(group.unitId)}">开始填空 · ${count} 题</button>` : '';
    const answers=recallResources(group.unitId);
    return `<tr><td>${ranked ? group.rank : `Part ${group.part}`}</td>
     <td class="listen-chart-title"><strong lang="en">${esc(group.title)}</strong>
       ${group.titleZh && group.titleZh !== group.title ? `<span>${esc(group.titleZh)}</span>` : ''}</td>
     <td class="listen-chart-action">${practice || answers || `<span class="listen-availability">${esc(group.status)}</span>`}</td></tr>`;
   }).join('')}</tbody></table></div>`;
 const observedDate = new Date(hotlist.observedAt).toLocaleDateString('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai',
 });
 const ranks = [1, 2, 3, 4].map(part => {
  const groups = weeklyPart(part);
  return `<details ${part === 1 ? 'open' : ''}><summary>Part ${part} · ${groups.length} 篇</summary>${table(groups, true)}</details>`;
 }).join('');
 const archive = hotlist.archiveGroups || [];
 return `<section class="listen-list" id="jiufen-hotlist"><header class="listen-chart-heading">
   <h2>听力七天热榜</h2><p>九分 DDDD · ${esc(observedDate)}</p></header>
   <section aria-label="热榜错题"><h3>热榜错题</h3>${review}</section>${ranks}
   ${archive.length ? `<details id="jiufen-hotlist-archive"><summary>往期榜单练习 · ${archive.length} 篇</summary>${table(archive, false)}</details>` : ''}</section>`;
}
