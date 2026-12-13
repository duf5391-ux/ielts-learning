import {getStats, getDailyPlan, getSessionStatus, newWords, unfinishedWords, dueWords, spellingTargets} from './engine.js?v=yj-1213-exam-1';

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
  if (mode === 'learn') {
    // Match startSession's daily allowance. Unfinished cards have already used a place.
    const {remaining} = getDailyPlan(state, now, book.words.map(w=>w.id));
    return [...unfinished, ...newWords(state, spread).slice(0, remaining)].slice(0, limit);
  }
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
function groupButton(group, label, primary=false) {
  return button(esc(label),'syn-group',primary?'primary':'',
    `data-group="${esc(group.id)}" aria-label="${esc(label)} · ${esc(group.meaning)}"`);
}

function expressionLine(word) {
  return `<div class="syn-expression"><strong lang="en">${esc(word.term)}</strong><span>${esc(word.meaning)}</span>
    ${word.usage?.text?`<p lang="en">${esc(word.usage.text)}</p>`:''}</div>`;
}

function reference(book, word) {
  const group = book.groups.find(g => g.id === word.groupId);
  if (!group) return '';
  const cards=book.words.filter(w=>w.groupId===group.id);
  return `<details class="syn-reference"><summary>${cards.length>1?'比较同组表达':'查看用法'}</summary>
    <div class="syn-reference-body"><ul>${cards.map(w=>`<li${w.id===word.id?' class="syn-current"':''}>${expressionLine(w)}</li>`).join('')}</ul>
    <div class="syn-source-text">${sourceBody(group)}</div></div></details>`;
}


function usage(word) {
  return word.usage?.text ? `<div class="syn-use"><span>${esc(word.usage.label || '搭配')}</span><p lang="en">${esc(word.usage.text)}</p>${word.usage.zh?`<p class="syn-use-zh">${esc(word.usage.zh)}</p>`:''}</div>` : '';
}
function resumeBox(book, state, inCategory=false) {
  const s = state.session;
  if (!isSynonymSession(s) || !['pending','unstarted'].includes(getSessionStatus(state))) return '';
  const category = book.categories.find(c => c.id === s.plan.categoryId), legacy = isLegacySynonymSession(book, s);
  const first=book.words.find(w=>w.id===s.queue[0]);
  const group=s.mode==='practice' && book.groups.find(g=>g.id===first?.groupId);
  const activity=s.phase==='spelling'?'拼写练习':s.mode==='practice'?'改写练习':s.mode==='review'?'到期复习':'表达学习';
  const index=s.phase==='spelling'?s.spellingIndex:s.browseIndex??(s.retryWordId?s.queue.indexOf(s.retryWordId):s.index), size=s.phase==='spelling'?s.spellingQueue.length:s.queue.length;
  return `<div class="syn-resume"><div><strong>${group?esc(group.term):inCategory?activity:esc(category?.title||'同义替换')}</strong>
    <span>${legacy?'原组进度已保留':`第 ${Math.min(index+1,size)} / ${size} 个表达`}</span></div>
    ${button(legacy?'逐个练习':'继续学习',legacy?'syn-upgrade':'resume','primary','data-track="synonyms"')}</div>`;
}
function categoryActions(book, state, category) {
  const continuing = isSynonymSession(state.session)&&state.session.plan.categoryId===category.id&&
    ['pending','unstarted'].includes(getSessionStatus(state)) ? state.session.mode : null;
  const learning = synonymRound(book,state,category.id), reviews=synonymRound(book,state,category.id,'review');
  const practice=synonymRound(book,state,category.id,'practice');
  const cards=synonymWordsFor(book,category.id);
  const unfinished=unfinishedWords(state,cards).length;
  const emptyLabel=newWords(state,cards).length?'今日新词已完成':'本类新表达已学完';
  const action=(label,mode,primary=false,disabled=false)=>continuing===mode?'':button(label,'syn-start',primary&&!continuing?'primary':'',
    `data-mode="${mode}" data-category="${esc(category.id)}" ${disabled?'disabled':''}`);
  return `<div class="inline-actions">
   ${action(learning.length?(unfinished?`接着学 ${learning.length} 个`:`混合学 ${learning.length} 个表达`):emptyLabel,'learn',true,!learning.length)}
   ${reviews.length?action(`复习 ${reviews.length} 个`,'review'):''}
   ${practice.length?action('练习拼写','spelling'):''}
  </div>`;
}

export function synonymCatalogue(book, state, categoryId) {
  const category = book.categories.find(c => c.id === categoryId);
  if (!category) {
    const dueCategory=book.categories.find(c=>synonymRound(book,state,c.id,'review').length);
    const unfinishedCategory=book.categories.find(c=>unfinishedWords(state,synonymWordsFor(book,c.id)).length);
    const suggested=dueCategory || unfinishedCategory || book.categories.find(c=>synonymRound(book,state,c.id).length) || book.categories[0];
    const suggestedRound=synonymRound(book,state,suggested.id,dueCategory?'review':'learn');
    const suggestedCount=suggestedRound.length;
    const resume=resumeBox(book,state);
    const group=book.groups.find(g=>g.id===suggestedRound[0]?.groupId);
    const groupWords=group?book.words.filter(w=>w.groupId===group.id):[];
    const offerGroup=group && !dueCategory && !unfinishedCategory &&
      newWords(state,groupWords).length===groupWords.length &&
      groupWords.length<=getDailyPlan(state,Date.now(),book.words.map(w=>w.id)).remaining;
    const mix=button(dueCategory?'开始复习':unfinishedCategory?'接着学':suggestedCount?'混合认词':'当前安排已完成',
      'syn-start',offerGroup?'':'primary',`data-mode="${dueCategory?'review':'learn'}" data-category="${esc(suggested.id)}" ${suggestedCount?'':'disabled'}`);
    const next=offerGroup?`<div><p class="eyebrow">${esc(suggested.title)}</p><h2>${esc(group.term)}</h2></div>
      <div class="syn-start-actions">${groupButton(group,`同组改写 · ${groupWords.length} 个`,true)}${mix}</div>`:
      `<div><p class="eyebrow">${dueCategory?'到期复习':unfinishedCategory?'继续学习':'本轮新学'}</p><h2>${esc(suggested.title)}</h2></div>${mix}`;
    return `<main class="content syn-catalogue"><div class="page-title"><div><h1>写作同义替换</h1><p class="subtle">${book.words.length} 个表达 · ${book.groupCount} 组意思 · ${book.categories.length} 类写作用途</p></div></div>
      ${resume||`<section class="syn-next">${next}</section>`}<div class="syn-category-grid">${book.categories.map(c=>{

      const words=synonymWordsFor(book,c.id),stats=getStats(state,words);
      return `<button class="syn-category-card" data-action="syn-category" data-category="${esc(c.id)}"><h2>${esc(c.title)}</h2><p>${esc(c.description)}</p><div class="syn-category-counts"><span>${words.length} 个表达</span><span>待学 ${stats.newRemaining+stats.unfinished}</span>${stats.due?`<strong>待复习 ${stats.due}</strong>`:''}</div></button>`;
    }).join('')}</div></main>`;
  }
  const resume=state.session?.plan.categoryId===category.id?resumeBox(book,state,true):'';
  const words=synonymWordsFor(book,category.id), stats=getStats(state,words), groups=book.groups.filter(g=>g.categoryId===category.id);
  return `<main class="content syn-catalogue"><a class="syn-back" href="#synonyms">← 全部分类</a><div class="page-title"><div><p class="eyebrow">${groups.length} 组意思 · ${words.length} 个表达</p><h1>${esc(category.title)}</h1><p class="subtle">${esc(category.description)}</p></div></div>${resume}${resume?'<details class="syn-alternatives"><summary>其他练习</summary>':''}<section class="syn-plan"><div class="syn-category-counts"><span>待学 <strong>${stats.newRemaining+stats.unfinished}</strong></span>${stats.due?`<span>待复习 <strong>${stats.due}</strong></span>`:''}${stats.familiar?`<span>已标熟 <strong>${stats.familiar}</strong></span>`:''}</div>${categoryActions(book,state,category)}</section>${resume?'</details>':''}<div class="section-heading"><h2>按意思练改写</h2></div>${groups.map(g=>{
    const cards=words.filter(w=>w.groupId===g.id),learned=cards.filter(w=>state.progress[w.id]?.introducedAt||state.progress[w.id]?.status==='familiar').length;
    const english=g.term.replace(/[\p{Script=Han}].*/u,'').trim();
    return `<div class="syn-group-row">
      <details class="syn-list-entry" data-synonym-id="${esc(g.id)}">
        <summary><span><strong>${esc(g.meaning)}</strong>${english?`<small lang="en">${esc(english)}</small>`:''}</span><span class="subtle">已学 ${learned} / ${cards.length}</span></summary>
        <div class="syn-card-list">
         ${cards.map(w=>`<div class="syn-word-row"><div>${expressionLine(w)}<small>${status(state,w)}</small></div>${button('单练','syn-one','',`data-word="${esc(w.id)}" aria-label="练习 ${esc(w.term)}"`)}</div>`).join('')}
         <div class="syn-source-text">${sourceBody(g)}</div>
        </div>
      </details>
      ${groupButton(g,'练这一组')}
    </div>`;

  }).join('')}</main>`;
}

function rewritePrompt(book,word){
  const group=book.groups.find(g=>g.id===word.groupId);
  const phrase=word.usage.text;
  let at=phrase.toLowerCase().indexOf(word.term.toLowerCase()),length=word.term.length;
  // A pattern such as "take into account" can surround an object in the example.
  if(at<0){
    const verb=word.term.toLowerCase().split(' ')[0];
    const match=Array.from(phrase.matchAll(/[a-z]+/gi)).find(([token])=>[verb,verb+'s'].includes(token.toLowerCase()));
    if(match){at=match.index;length=match[0].length;}
  }
  const gap=at<0?'':`<p class="syn-gap" lang="en">${esc(phrase.slice(0,at))}<span aria-label="填入合适的表达">____</span>${esc(phrase.slice(at+length))}</p>`;
  return `<div class="syn-focus-prompt syn-rewrite">
    <p class="eyebrow">换个说法 · ${esc(group?.term)}</p>
    <h1>${esc(word.usage.zh)}</h1>${gap}</div>`;
}

function memory(book,state,v,word) {
  const s=state.session,pending=s.pendingGrade,attrs=`data-word="${esc(word.id)}" data-session="${esc(s.id)}" data-prompt="${esc(v.promptToken)}"`;
  const category=book.categories.find(c=>c.id===word.categoryId),p=state.progress[word.id];
  const rewrite=(s.mode==='practice'||s.mode==='review')&&word.usage?.zh&&word.usage.text;
  const personal=v.isBrowsing?'回看':v.isRetry?'这个表达，再回忆一次':p?.lastGrade==='forgot'?'接着练上次卡住的表达':p?.introducedAt?'复习这个表达':'第一次学这个表达';
  return `<main class="syn-focus"><div class="syn-focus-meta"><span>${esc(category?.title)}</span><span>${personal}</span></div><section class="syn-focus-card ${v.revealed?'is-revealed':''}">${rewrite&&!v.revealed?rewritePrompt(book,word):`<div class="syn-focus-prompt"><p class="eyebrow">${v.revealed?'核对刚才的回忆':'想一想词义和常用搭配'}</p><h1 lang="en">${esc(word.term)}</h1>${button('听发音','speak-word','text-btn',`aria-label="听 ${esc(word.term)} 的发音"`)}</div>`}${v.revealed?`<div class="syn-focus-answer"><h2>${esc(word.meaning)}</h2>${usage(word)}${reference(book,word)}</div>`:`<div class="syn-recall-space">${button(rewrite?'看参考表达':'核对意思','reveal','primary')}<span class="keyboard">空格 · 核对</span></div>`}</section></main><footer class="syn-focus-footer">${v.isBrowsing?button('回到当前表达','return-current','primary'):v.revealed?`<div class="syn-choice-row">${button('<strong>再记一次</strong><span>看答案后才想起</span>','grade-forgot',`syn-choice ${pending==='forgot'?'choice-picked':''}`,attrs+` aria-pressed="${pending==='forgot'}"`)}${button(`<strong>想起来了</strong><span>${rewrite?'能独立写出合适的表达':'能说出意思和搭配'}</span>`,'grade-known',`syn-choice ${pending==='known'?'choice-picked':''}`,attrs+` aria-pressed="${pending==='known'}"`)}</div><div class="syn-commit-row"><span role="status">${pending==='forgot'?'这个表达会在本轮再出现。':pending==='known'?'保存后安排下一次复习。':'根据揭晓前的回忆选择。'}</span>${button('保存并继续 →','grade-continue','primary',attrs+(pending?'':' disabled'))}</div>`:''}<div class="syn-footer-links"><button data-action="previous" ${s.index?'':'disabled'}>回看上一张</button><span>${v.revealed?'← 再记一次　→ 想起来了':'先回忆，再核对'}</span></div></footer>`;
}

function spelling(book,s,v,word) {
  const result=v.spellingResult,target=spellingTargets(word)[0],shape=target.split(' ').map(piece=>piece.length).join(' · ');
  return `<main class="spell syn-spell"><p class="eyebrow">根据中文，写出对应表达</p><h1 class="syn-spell-prompt">${esc(word.meaning)}</h1><p class="syn-spell-clue">${target.split(' ').length===1?'一个单词':'各词字母数'} · ${shape} 个字母 · ${esc(target[0])} 开头</p><label class="sr-only" for="spelling-input">输入这个表达</label><input id="spelling-input" class="spell-input" value="${esc(s.spellingInput)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ${s.spellingRevealed?'readonly':''} aria-label="输入这个表达" placeholder="输入完整单词或短语">${s.spellingHinted&&!result?`<div class="spell-hint">${esc(target.slice(0,s.hintLevel))}${'·'.repeat(Math.max(0,target.length-s.hintLevel))}</div>`:''}<div class="spell-feedback ${result&&!result.correct?'wrong':''}" role="status">${result?(result.correct?'这个表达写对了':result.hinted&&result.matched?'借助提示写出，稍后再练一次':'再看一眼这个表达') : ''}</div>${result?`<section class="syn-spell-answer"><h2 lang="en">${esc(word.term)}</h2>${usage(word)}${reference(book,word)}</section>`:''}</main><footer class="learning-footer"><div class="footer-side">${s.spellingRevealed?'':button('提示字母','spell-hint','text-btn')}${s.spellingRevealed?'':button('看答案','spell-skip','text-btn')}</div><div class="footer-actions">${s.spellingRevealed?button('继续 →','spell-next','primary'):button('核对拼写','spell-submit','primary')}</div><div class="footer-side"><span class="keyboard">Enter ${s.spellingRevealed?'继续':'核对'}</span></div></footer>`;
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
  if(s.phase==='complete') {
    const groupId=s.mode==='practice' && !s.emptyReason && byId.get(s.queue[0])?.groupId;
    const groups=book.groups.filter(g=>g.categoryId===s.plan.categoryId);
    const index=groups.findIndex(g=>g.id===groupId);
    const group=groups[index];
    const whole=group && book.words.filter(w=>w.groupId===groupId).every(w=>s.queue.includes(w.id));
    const nextGroup=whole?groups[index+1]:group;
    const nextCount=group?0:synonymRound(book,state,s.plan.categoryId).length;
    const again=nextGroup?groupButton(nextGroup,whole?`下一组 · ${nextGroup.meaning} →`:'练这一组',true):
      nextCount?button(`再学 ${nextCount} 个`,'syn-start','primary',`data-mode="learn" data-category="${esc(s.plan.categoryId)}"`):'';
    const spellingOnly=s.mode==='spelling';
    const latest=spellingOnly ? new Map(s.spellingAttempts.map(a=>[a.wordId,a])) : null;
    const correct=spellingOnly ? s.queue.filter(id=>latest.get(id)?.correct).length : 0;
    const heading=s.emptyReason?'当前学习安排已完成':spellingOnly?'本轮拼写完成':group?esc(group.term):'本轮学习完成';
    const summary=spellingOnly?`独立写出 ${correct} 个 · 待巩固 ${s.queue.length-correct} 个`:`本轮 ${s.queue.length} 个`;
    const rows=s.queue.map(id=>{
      const word=byId.get(id);
      if(group&&word)return expressionLine(word);
      const result=spellingOnly?(latest.get(id)?.correct?'已写出':'待巩固'):status(state,word||{id});
      return `<div class="result-word"><strong>${esc(word?.term)}</strong><span>${result}</span></div>`;
    });
    return `<main class="result${group?' syn-practice-result':''}"><h1>${heading}</h1><p>${esc(category?.title || '同义替换')} · ${summary}</p>
      <div class="result-list">${rows.join('')}</div>
      ${whole?`<div class="syn-source-text">${sourceBody(group)}</div>`:''}
      <div class="inline-actions">${again}${button('回到这一类','syn-home')}${button('查看全部分类','syn-category','',`data-category=""`)}</div></main>`;

  }
  return '<main class="loading">正在恢复同义表达…</main>';
}
