import {selectAuthenticQuestion} from './listening.js';
import {validateMiniQuestion} from './listening-mini-question.js';
import {NEW_WORD_CONFIG} from './listening-config.js';
import {availableListeningWord} from './listening-word-status.js';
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
export function jiufenAffixTable(catalog){
 if(!affixes)return '';
 const playable=new Set(catalog.filter(w=>w.jiufen&&w.authenticQuestions?.length).map(w=>w.id));
 return `<details class="listen-list" id="jiufen-affixes"><summary>词根词缀与拼写规律 <span class="listen-detail-count">${affixes.groups.length} 组 · ${affixes.annotatedHeadwords} 个词</span></summary><p class="subtle">按覆盖词数排序。选一组，先看拼写，再听写练习。</p><p class="subtle">${esc(affixes.countScope)}</p><div class="listen-table-wrap"><table><thead><tr><th>词缀／拼写组</th><th>覆盖词数</th><th>原声文本次数</th><th>拼写方法与答案词</th><th>练习</th></tr></thead><tbody>${affixes.groups.map(g=>{
 const ids=g.examples.flatMap(e=>e.wordIds).filter(id=>playable.has(id));
 return `<tr><td><b>${esc(g.label)}</b><br>${esc(g.meaning)}</td><td>${g.wordCount}</td><td>${g.transcriptCount}</td><td>${esc(g.rule)}<br><span lang="en">${g.examples.map(e=>`${esc(e.base)} → ${esc(e.word)}`).join('； ')}</span></td><td><button class="button" data-action="listen-jiufen-affix" data-words="${esc(JSON.stringify(ids))}" ${ids.length?'':'disabled'}>练本组</button></td></tr>`;
 }).join('')}</tbody></table></div><p class="subtle"><a href="https://dictionary.cambridge.org/grammar/british-grammar/spelling-and-verb-forms" target="_blank" rel="noopener noreferrer">拼写规则来源：Cambridge Grammar</a></p></details>`;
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
export function jiufenBatch(state,catalog){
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
   if(!groups.has(r.unitId)||!Number.isInteger(Number(r.number))||Number(r.number)<1||Number(r.number)>40||seen.has(key)||!validRecallAnswers(r)||r.translation!==undefined&&typeof r.translation!=='string')fail();
   seen.add(key);
  }
 }
 hotlist=structuredClone(data);
 return [...catalog.map(w=>added.get(w.id)||w),...[...added.values()].filter(w=>!map.has(w.id))];
}
export function hotlistBatch(catalog,unitId){
 const rows=catalog.flatMap(w=>(w.authenticQuestions||[]).filter(q=>q.promptType==='original-question'&&q.questionBinding?.unitId===unitId).map(q=>({w,q}))).sort((a,b)=>a.q.questionBinding.questionNumber-b.q.questionBinding.questionNumber);
 return rows.map(({w,q})=>({...w,authentic:q,authenticQuestions:[q],listeningQuestionId:q.questionId}));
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
export function hotlistEntry(catalog){
 if(!hotlist)return '';
 const table = (groups, ranked) => `<div class="listen-table-wrap"><table>
   <thead><tr><th>${ranked ? '排名' : 'Part'}</th><th>题目</th><th>练习</th></tr></thead>
   <tbody>${groups.map(group => {
    const count = hotlistBatch(catalog, group.unitId).length;
    const recall = (hotlist.recallWords || []).filter(row => row.unitId === group.unitId)
     .sort((a, b) => Number(a.number) - Number(b.number));
    const practice = count ? `<button class="button" data-action="listen-hotlist-start" data-unit="${esc(group.unitId)}">开始填空 · ${count} 题</button>` : '';
    const answerCount = recall.reduce((total, row) => total + 1 + (row.additionalAnswers?.length || 0), 0);
    const answers = recall.length ? `<span>机经回忆 · 原声待补</span><details>
     <summary>查看答案词 · ${answerCount} 项</summary>${recall.map(recallAnswerRow).join('')}</details>` : '';
    return `<tr><td>${ranked ? group.rank : `Part ${group.part}`}</td><td><strong>${esc(group.titleZh)}</strong><br>
     <span lang="en">${esc(group.title)}</span></td><td>${practice || answers || `<span>${esc(group.status)}</span>`}</td></tr>`;
   }).join('')}</tbody></table></div>`;
 const observedDate = new Date(hotlist.observedAt).toLocaleDateString('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai',
 });
 const ranks = [1, 2, 3, 4].map(part => {
  const groups = hotlist.groups.filter(group => group.part === part).sort((a, b) => a.rank - b.rank);
  return `<details ${part === 1 ? 'open' : ''}><summary>Part ${part} · ${groups.length} 篇</summary>${table(groups, true)}</details>`;
 }).join('');
 const archive = hotlist.archiveGroups || [];
 return `<section class="listen-list" id="jiufen-hotlist"><span class="listen-source-tag">九分 DDDD</span>
   <h2>听力七天热榜</h2><p class="subtle">${esc(observedDate)}采集 · 各 Part 公开前 20 篇</p>${ranks}
   ${archive.length ? `<details id="jiufen-hotlist-archive"><summary>往期榜单练习 · ${archive.length} 篇</summary>${table(archive, false)}</details>` : ''}</section>`;
}
