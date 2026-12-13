import {listeningSourceText} from './listening-feedback-source.js?v=yj-1213-exam-1';
import {authenticQuestion, authenticPracticeWords, dictationQueue} from './listening.js?v=yj-1213-exam-1';
import {jiufenFirstSpellingNote, jiufenBatch} from './jiufen.js?v=yj-1213-exam-1';
import {maskSpellings, safePromptText} from './listening-mini-question.js?v=yj-1213-exam-1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function button(label, action, disabled = false) {
  return `<button type="button" class="button" data-action="${action}"
    ${disabled ? 'disabled' : ''}>${label}</button>`;
}

function cloze(question) {
  if (!question) return '<p role="alert">正在恢复原声题目，请刷新重试。</p>';
  const before = safePromptText(question.text.slice(0, question.answerStart), question);
  const after = safePromptText(question.text.slice(question.answerEnd), question);
  return `<p class="listen-cloze" lang="en">${before}<span>________</span>${after}</p>`;
}

function editor(flow, disabled) {
  return `<label for="spelling-input">你的拼写</label>
    <input id="spelling-input" class="input listen-input" type="text" lang="en"
      autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
      value="${esc(flow.input)}" ${disabled ? 'disabled' : ''}>
    <p id="listen-input-feedback" role="alert"></p>`;
}

function correction(word, flow, question) {
  const note = jiufenFirstSpellingNote(word);
  const rule = note || '';
  return `<p class="listen-wrong" style="color:var(--danger,#b42318)" lang="en">
      ${esc(flow.input)}</p>
    <div class="listen-answer"><h1 lang="en">${esc(word.term)}</h1>
      <p>${esc(question?.contextMeaning || word.meaning)}</p>${rule}</div>
    <p class="listen-keyboard-hint">Enter · 继续</p>
    ${button(flow.phase === 'teach' ? '再拼一次' : '下一词', 'flow-next')}`;
}

function pretest(flow, heard) {
  return `${editor(flow, false)}
    <div class="listen-bottom">${button('不会，看拼写', 'flow-unknown', !heard)}
      ${button('会拼，跳过', 'flow-skip')}
      ${button('检查拼写', 'flow-submit', !heard)}</div><p class="listen-keyboard-hint">Enter · 检查拼写</p>`;
}

function recall(flow, heard) {
  return `${editor(flow, false)}
    ${button('检查拼写', 'flow-submit', !heard)}<p class="listen-keyboard-hint">Enter · 检查拼写</p>`;
}

function hasNextBatch(state, catalog) {
  const source = state.session.plan.listeningSource;
  if (source === 'listen-jiufen-start') return jiufenBatch(state, catalog).length > 0;
  if (source === 'listen-authentic-start') return authenticPracticeWords(state, catalog.filter(w => !w.jiufen)).length > 0;
  if (source === 'listen-jiufen-affix') return jiufenBatch(state, catalog, state.session.plan.affixIds).length > 0;
  return dictationQueue(state, catalog).length > 0 || dictationQueue(state, catalog, Date.now(), undefined, 'review').length > 0;
}

export function listeningFlowView(state, catalog, audio, syncStatus = '') {
  const s = state.session, flow = s.newWordFlow;
  const word = catalog.find(w => w.id === flow.wordIds[flow.index]);
  const header = `<header class="learning-top">${button('← 听力必会单词', 'listen-back')}
    <span>已初测 ${flow.tested} 项 · 已学 ${flow.learned} / ${flow.quota} 项</span>
    ${syncStatus}${button(s.paused ? '继续这一轮' : '暂停', s.paused ? 'resume' : 'pause')}</header>`;
  let body;
  if (s.paused) body = '<h1>已暂停</h1>';
  else if (flow.phase === 'complete') {
    body = `<h1>这一轮完成了</h1><p>初测通过 ${flow.tested - flow.learned} 项 · 明天复习 ${flow.learned} 项。</p>
      ${hasNextBatch(state, catalog) ? button('继续学习', 'flow-continue') : ''}${button('撤销上次跳过', 'flow-undo', !flow.undo)}
      ${button('完成，回到听力必会单词', 'listen-back')}`;
  } else if (word) {
    const question = authenticQuestion(word, s);
    const feedback = ['teach', 'answer'].includes(flow.phase);
    const heading = feedback ? '' : flow.phase === 'recall' ? '<h1>凭记忆拼一次</h1>' : '<h1>听原句，补全单词</h1>';
    body = `${heading}${cloze(question)}${button(audio.busy ? '播放中…' : '重播原句', 'listen-play')}
      <p role="status">${esc(audio.error || (s.audioHeard ? '原句播放完成' : feedback ? '' : '听完录音即可检查拼写。'))}</p>`;
    body += feedback ? correction(word, flow, question)
      : flow.phase === 'recall' ? recall(flow, s.audioHeard && !!question)
        : pretest(flow, s.audioHeard && !!question);
    if (feedback) body += listeningSourceText(question);
    body += button('撤销上次跳过', 'flow-undo', !flow.undo);
  } else body = '<p role="alert">正在恢复本轮词条。</p>';
  return `<div class="learning listening-learning">${header}
    <main class="listen-card" data-flow-phase="${flow.phase}"
      data-listen-scene="${esc(s.id)}-${flow.index}-${flow.phase}">${body}</main></div>`;
}

export function concealListeningSpellings(state, catalog, now = Date.now()) {
  return catalog.map(word => {
    const p = state.progress[word.id];
    const pending = !Number.isFinite(p?.introducedAt) || p?.dueAt <= now;
    if (!pending || p?.status === 'familiar') return word;
    const meaning = p?.introducedAt == null
      ? maskSpellings(word.meaning, [word.term, ...(word.acceptedSpellings || [])]) : '作答后显示释义';
    return {...word, term: '待测词', meaning};
  });
}
