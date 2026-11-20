import {getStats, getSessionStatus, newWords, unfinishedWords, dueWords, spellingTargets} from './engine.js?v=synonyms-r6-20261116';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button = (text, action, cls='', attributes='') => `<button type="button" class="button ${cls}" data-action="${action}" ${attributes}>${text}</button>`;
const inline = text => esc(text).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
export const isSynonymSession = session => session?.plan?.collectionId === 'synonyms';
export const categoryFromRoute = route => route.startsWith('synonyms/') ? route.slice('synonyms/'.length) : '';
export const synonymWordsFor = (book, id) => book.words.filter(w => w.categoryId === id);
export const isLegacySynonymSession = (book, session) => isSynonymSession(session) && session.queue.some(id => book.groups.some(g => g.id === id));

export async function loadSynonymBook() {
  const response = await fetch(new URL('../synonyms/cards.json', import.meta.url), {cache:'no-cache'});
  if (!response.ok) throw new Error('同义替换词本暂未加载，请刷新重试。');
  const book = await response.json();
  if (book.schemaVersion !== 1 || !Array.isArray(book.categories) || !Array.isArray(book.words) || !Array.isArray(book.groups) ||
      book.words.some(w => w.kind !== 'synonym-card' || !w.spellingAnswers?.length)) throw new Error('同义替换词本格式需要更新。');
  return book;
}

// Alternate meanings in a small round; persisted unfinished cards take priority.
export function synonymRound(book, state, categoryId, mode='learn', limit=5, now=Date.now()) {
  const words = synonymWordsFor(book, categoryId), buckets = new Map();
  for (const word of words) { if (!buckets.has(word.groupId)) buckets.set(word.groupId, []); buckets.get(word.groupId).push(word); }
  const spread = [];
  for (let index=0; [...buckets.values()].some(group => group[index]); index++) {
    for (const group of buckets.values()) if (group[index]) spread.push(group[index]);
  }
  if (mode === 'review') return dueWords(state, words, now).slice(0, limit);
  const unfinished = unfinishedWords(state, spread);
  if (mode === 'learn') return [...unfinished, ...newWords(state, spread)].slice(0, limit);
  const due = dueWords(state, spread, now);
  const lastSpelling = new Map();
  for (const event of state.history || []) if (event.type === 'spelling' && !event.undone) lastSpelling.set(event.wordId,event);
  const weak = spread.filter(w => state.progress[w.id]?.status !== 'familiar' && (state.progress[w.id]?.lastGrade === 'forgot' || lastSpelling.get(w.id)?.correct === false));
  const result = [...unfinished, ...weak, ...due, ...spread.filter(w => state.progress[w.id]?.status !== 'familiar')];
  return result.filter((w, i) => result.findIndex(other => other.id === w.id) === i).slice(0, limit);
}

function sourceBody(word) {
  return word.sourceText.split(/\r?\n/).slice(1).filter(line => line.trim() && !/^\s*---+\s*$/.test(line)).map(line => `<p>${inline(line.replace(/^\s*-\s*/, '').trim())}</p>`).join('');
}
function status(state, word) {
  const p = state.progress[word.id];
  if (p?.status === 'familiar') return '已标熟';
  if (!Number.isFinite(p?.introducedAt)) return '还没学';
  if (p.lastGrade === 'forgot') return '需要再记';
  if (Number.isFinite(p.dueAt)) return p.dueAt <= Date.now() ? '今天复习' : '已安排复习';
  return '继续巩固';
}
function reference(book, word) {
  const group = book.groups.find(g => g.id === word.groupId);
  if (!group) return '';
  return `<details class="syn-reference"><summary>同组表达与原文用法</summary><div class="syn-reference-body"><p class="subtle">${esc(group.term)} · 可按搭配选用</p><ul>${book.words.filter(w => w.groupId === group.id).map(w => `<li${w.id===word.id?' class="syn-current"':''}><strong lang="en">${esc(w.term)}</strong><span>${esc(w.meaning)}</span></li>`).join('')}</ul><div class="syn-source-text">${sourceBody(group)}</div></div></details>`;
}
function usage(word) {
  return word.usage?.text ? `<div class="syn-use"><span>${esc(word.usage.label || '搭配')}</span><p lang="en">${esc(word.usage.text)}</p>${word.usage.zh?`<p class="syn-use-zh">${esc(word.usage.zh)}</p>`:''}</div>` : '';
}
function resumeBox(book, state) {
  const s = state.session;
  if (!isSynonymSession(s) || !['pending','unstarted'].includes(getSessionStatus(state))) return '';
  const category = book.categories.find(c => c.id === s.plan.categoryId), legacy = isLegacySynonymSession(book, s);
  return `<div class="resume-strip"><div><strong>${legacy?'逐个表达，接着学':'接着上次的表达'}</strong><span>${esc(category?.title || '同义替换')} · ${legacy?'原来这一轮的进度已保留':'回忆和拼写进度已保留'}</span></div>${button(legacy?'开始逐个学':'继续学习',legacy?'syn-upgrade':'resume','primary')}</div>`;
}
function categoryActions(book, state, category) {
  const learning = synonymRound(book,state,category.id), reviews=synonymRound(book,state,category.id,'review');
  const practice=synonymRound(book,state,category.id,'practice');
  const unfinished=unfinishedWords(state,synonymWordsFor(book,category.id)).length;
  return `<div class="inline-actions">${button(learning.length?(unfinished?`接着学 ${learning.length} 个`:`学 ${learning.length} 个表达`):'本类新表达已学完','syn-start','primary',`data-mode="learn" data-category="${esc(category.id)}" ${learning.length?'':'disabled'}`)}${button(`复习到期表达${reviews.length?' · '+reviews.length:''}`,'syn-start','',`data-mode="review" data-category="${esc(category.id)}" ${reviews.length?'':'disabled'}`)}${button('练习拼写','syn-start','',`data-mode="spelling" data-category="${esc(category.id)}" ${practice.length?'':'disabled'}`)}</div>`;
}

export function synonymCatalogue(book, state, categoryId) {
  const category = book.categories.find(c => c.id === categoryId);
  if (!category) {
    const dueCategory=book.categories.find(c=>synonymRound(book,state,c.id,'review').length);
    const unfinishedCategory=book.categories.find(c=>unfinishedWords(state,synonymWordsFor(book,c.id)).length);
    const suggested=dueCategory || unfinishedCategory || book.categories.find(c=>synonymRound(book,state,c.id).length) || book.categories[0];
    const suggestedCount=synonymRound(book,state,suggested.id,dueCategory?'review':'learn').length;
    const hasResume=isSynonymSession(state.session)&&['pending','unstarted'].includes(getSessionStatus(state));
    return `<main class="content syn-catalogue"><div class="page-title"><div><p class="eyebrow">你的同义替换词本</p><h1>一次，记住一个表达</h1><p class="subtle">${book.words.length} 个表达 · ${book.groupCount} 组意思 · ${book.categories.length} 类写作用途</p></div></div>${resumeBox(book,state)}${!hasResume?`<section class="syn-next"><div><p class="eyebrow">${dueCategory?'今天该复习了':unfinishedCategory?'接着上次卡住的地方':'从小小一轮开始'}</p><h2>${esc(suggested.title)}</h2><p>${dueCategory?'先回忆到期的表达。':unfinishedCategory?'需要再记的表达排在前面。':'每轮最多 5 个，先回忆意思，再核对搭配。'}</p></div>${button(dueCategory?'开始复习':unfinishedCategory?'接着学':suggestedCount?`开始 ${suggestedCount} 个表达`:'当前安排已完成','syn-start','primary',`data-mode="${dueCategory?'review':'learn'}" data-category="${esc(suggested.id)}" ${suggestedCount?'':'disabled'}`)}</section>`:''}<div class="section-heading"><h2>按写作用途选一类</h2><span class="subtle">每个表达单独记进度</span></div><div class="syn-category-grid">${book.categories.map((c,index)=>{
      const words=synonymWordsFor(book,c.id),stats=getStats(state,words);
      return `<button class="syn-category-card" data-action="syn-category" data-category="${esc(c.id)}"><span class="syn-number">${String(index+1).padStart(2,'0')}</span><h2>${esc(c.title)}</h2><p>${esc(c.description)}</p><div class="syn-category-counts"><span>${words.length} 个表达</span><span>待学 ${stats.newRemaining+stats.unfinished}</span>${stats.due?`<strong>待复习 ${stats.due}</strong>`:''}</div></button>`;
    }).join('')}</div></main>`;
  }
  const words=synonymWordsFor(book,category.id), stats=getStats(state,words), groups=book.groups.filter(g=>g.categoryId===category.id);
  return `<main class="content syn-catalogue"><a class="syn-back" href="#synonyms">← 全部分类</a><div class="page-title"><div><p class="eyebrow">${groups.length} 组意思 · ${words.length} 个表达</p><h1>${esc(category.title)}</h1><p class="subtle">${esc(category.description)}</p></div></div>${resumeBox(book,state)}<section class="syn-plan"><div class="syn-category-counts"><span>待学 <strong>${stats.newRemaining+stats.unfinished}</strong></span><span>待复习 <strong>${stats.due}</strong></span><span>已标熟 <strong>${stats.familiar}</strong></span></div>${categoryActions(book,state,category)}<p class="subtle">每轮最多 5 个。先接着练未记住的表达，再从不同意思里各选一个。新学额度沿用你的每日设置。</p></section><div class="section-heading"><h2>这一类的表达</h2><span class="subtle">展开查看，单独练习</span></div>${groups.map(g=>{
    const cards=words.filter(w=>w.groupId===g.id),learned=cards.filter(w=>state.progress[w.id]?.introducedAt||state.progress[w.id]?.status==='familiar').length;
    return `<details class="syn-list-entry" data-synonym-id="${esc(g.id)}"><summary><span><strong>${esc(g.meaning)}</strong><small>${esc(g.term.replace(/[\p{Script=Han}].*/u,'').trim())}</small></span><span class="subtle">学过 ${learned} / ${cards.length}</span></summary><div class="syn-card-list">${cards.map(w=>`<div class="syn-word-row"><div><strong lang="en">${esc(w.term)}</strong><p>${esc(w.meaning)}</p><small>${status(state,w)}</small></div>${button('练这个','syn-one','',`data-word="${esc(w.id)}"`)}</div>`).join('')}</div></details>`;
  }).join('')}</main>`;
}

function memory(book,state,v,word) {
  const s=state.session,pending=s.pendingGrade,attrs=`data-word="${esc(word.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}"`;
  const category=book.categories.find(c=>c.id===word.categoryId),p=state.progress[word.id];
  const personal=v.isBrowsing?'回看':v.isRetry?'这个表达，再回忆一次':p?.lastGrade==='forgot'?'接着练上次卡住的表达':p?.introducedAt?'复习这个表达':'第一次学这个表达';
  return `<main class="syn-focus"><div class="syn-focus-meta"><span>${esc(category?.title)}</span><span>${personal}</span></div><section class="syn-focus-card ${v.revealed?'is-revealed':''}"><div class="syn-focus-prompt"><p class="eyebrow">${v.revealed?'核对刚才的回忆':'试着说出它的中文意思'}</p><h1 lang="en">${esc(word.term)}</h1>${button('听发音','speak-word','text-btn',`aria-label="听 ${esc(word.term)} 的发音"`)}</div>${v.revealed?`<div class="syn-focus-answer"><h2>${esc(word.meaning)}</h2>${usage(word)}<p class="syn-criterion">能独立想起这个意思，就选“想起来了”。看答案后记住，选“再记一次”。</p>${reference(book,word)}</div>`:`<div class="syn-recall-space"><p>先在心里回答，准备好后核对。</p>${button('核对意思','reveal','primary')}<span class="keyboard">空格 · 核对</span></div>`}</section></main><footer class="syn-focus-footer">${v.isBrowsing?button('回到当前表达','return-current','primary'):v.revealed?`<div class="syn-choice-row">${button('<strong>再记一次</strong><span>看答案后才想起</span>','grade-forgot',`syn-choice ${pending==='forgot'?'choice-picked':''}`,attrs+` aria-pressed="${pending==='forgot'}"`)}${button('<strong>想起来了</strong><span>刚才能自己说出意思</span>','grade-known',`syn-choice ${pending==='known'?'choice-picked':''}`,attrs+` aria-pressed="${pending==='known'}"`)}</div><div class="syn-commit-row"><span role="status">${pending==='forgot'?'这个表达会在本轮再出现。':pending==='known'?'保存后安排下一次复习。':'根据揭晓前的回忆选择。'}</span>${button('保存并继续 →','grade-continue','primary',attrs+(pending?'':' disabled'))}</div>`:`<p class="syn-gentle-note">这一张只记 <strong>${esc(word.term)}</strong></p>`}<div class="syn-footer-links"><button data-action="previous" ${s.index?'':'disabled'}>回看上一张</button><span>${v.revealed?'← 再记一次　→ 想起来了':'先回忆，再核对'}</span></div></footer>`;
}

function spelling(book,s,v,word) {
  const result=v.spellingResult,target=spellingTargets(word)[0],shape=target.split(' ').map(piece=>piece.length).join(' · ');
  return `<main class="spell syn-spell"><p class="eyebrow">根据中文，写出对应表达</p><h1 class="syn-spell-prompt">${esc(word.meaning)}</h1><p class="syn-spell-clue">${target.split(' ').length===1?'一个单词':'各词字母数'} · ${shape} 个字母 · ${esc(target[0])} 开头</p><label class="sr-only" for="spelling-input">输入这个表达</label><input id="spelling-input" class="spell-input" value="${esc(s.spellingInput)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ${s.spellingRevealed?'readonly':''} aria-label="输入这个表达" placeholder="输入完整单词或短语">${s.spellingHinted&&!result?`<div class="spell-hint">${esc(target.slice(0,s.hintLevel))}${'·'.repeat(Math.max(0,target.length-s.hintLevel))}</div>`:''}<div class="spell-feedback ${result&&!result.correct?'wrong':''}" role="status">${result?(result.correct?'这个表达写对了':result.hinted&&result.matched?'借助提示写出，稍后再练一次':'再看一眼这个表达') : ''}</div>${result?`<section class="syn-spell-answer"><h2 lang="en">${esc(word.term)}</h2>${usage(word)}${reference(book,word)}</section>`:''}</main><footer class="learning-footer"><div class="footer-side">${button('提示字母','spell-hint','text-btn')}${s.spellingRevealed?'':button('看答案','spell-skip','text-btn')}</div><div class="footer-actions">${s.spellingRevealed?button('继续 →','spell-next','primary'):button('核对拼写','spell-submit','primary')}</div><div class="footer-side"><span class="keyboard">Enter ${s.spellingRevealed?'继续':'核对'}</span></div></footer>`;
}

export function synonymLearningContent(book,state,v) {
  const s=state.session,category=book.categories.find(c=>c.id===s.plan.categoryId);
  if(isLegacySynonymSession(book,s)) return `<main class="syn-upgrade"><p class="eyebrow">${esc(category?.title || '同义替换')}</p><h1>现在，一次学一个表达</h1><p>每张卡有自己的释义、搭配和学习进度。<br>原来这一轮的整组记录会完整保留。</p><ol><li>看一个英文，回忆它的意思</li><li>展开释义与搭配，核对回忆</li><li>选择再记或继续，按表现安排复习</li></ol>${button('从这一类逐个学','syn-upgrade','primary')}${button('返回分类','syn-home','text-btn')}</main>`;
  if(s.paused) return `<main class="paused"><p class="eyebrow">${esc(category?.title || '同义替换')}</p><h1>进度已保留</h1><p>继续时回到刚才的表达。</p>${button('继续学习','resume','primary')}${button('返回分类','syn-home')}</main>`;
  if(s.phase==='memory'&&v.word) return memory(book,state,v,v.word);
  if(s.phase==='spelling'&&v.word) return spelling(book,s,v,v.word);
  const byId=new Map(book.words.map(w=>[w.id,w]));
  if(s.phase==='spelling-result') {
    const wrong=s.spellResults.filter(r=>!r.correct);
    return `<main class="result"><h1>这一轮，拼写完成</h1><p>独立写出 ${s.spellResults.length-wrong.length} 个 · 待巩固 ${wrong.length} 个</p><div class="result-list">${s.spellResults.map(r=>`<div class="result-word"><strong>${esc(byId.get(r.wordId)?.term)}</strong><span>${r.correct?'已写出':r.hinted?'用过提示':'再练'}</span></div>`).join('')}</div><div class="inline-actions">${wrong.length?button('只练待巩固表达','retry-wrong'):''}${button(s.index>=s.queue.length||s.mode==='spelling'?'查看本轮结果':'继续下一组 →','continue','primary')}</div></main>`;
  }
  const nextCount=synonymRound(book,state,s.plan.categoryId).length;
  if(s.phase==='complete') return `<main class="result"><h1>${s.emptyReason?'当前学习安排已完成':'又记住了几个表达'}</h1><p>${esc(category?.title || '同义替换')} · 本轮 ${s.queue.length} 个</p><div class="result-list">${s.queue.map(id=>`<div class="result-word"><strong>${esc(byId.get(id)?.term)}</strong><span>${status(state,byId.get(id)||{id})}</span></div>`).join('')}</div><div class="inline-actions">${nextCount?button(`再学 ${nextCount} 个`,'syn-start','primary',`data-mode="learn" data-category="${esc(s.plan.categoryId)}"`):''}${button('回到这一类','syn-home')}${button('查看全部分类','syn-category','',`data-category=""`)}</div></main>`;
  return '<main class="loading">正在恢复同义表达…</main>';
}
