import {isHotlistKind} from './listening-config.js?v=yj-1213-exam-1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const text = value => typeof value === 'string';
const regexText = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function promptFields(question) {
  const c = question.context || {};
  const cloze = question.text.slice(0, question.answerStart) + '________' +
    question.text.slice(question.answerEnd);
  const visible = [cloze, c.noteTitle, c.groupHeading,
    ...(c.linesBefore || []), ...(c.linesAfter || [])]
    .filter(text).map(value => maskPromptText(value, question));
  return [...visible, c.unitLabel, question.source?.instruction].filter(text).join('\n');
}

function validContext(context) {
  if (!context || !['questionType', 'noteTitle', 'groupHeading', 'unitLabel']
    .every(key => text(context[key]))) return false;
  const wordLimit = context.maxWords === null ? context.allowNumber === true :
    Number.isInteger(context.maxWords) && context.maxWords > 0;
  if (!context.questionType.trim() || !wordLimit ||
      typeof context.allowNumber !== 'boolean') return false;
  return ['linesBefore', 'linesAfter'].every(key => Array.isArray(context[key]) &&
    context[key].every(text));
}

function validPair(pair, question) {
  return pair && text(pair.promptText) && !!pair.promptText.trim() &&
    text(pair.audioText) && !!pair.audioText.trim() && text(pair.glossZh) &&
    !!pair.glossZh.trim() && ['source-analysis', 'reviewed'].includes(pair.basis) &&
    promptFields(question).includes(pair.promptText) &&
    question.explanation.evidenceText.includes(pair.audioText);
}

export function validateMiniQuestion(question, acceptedSpellings = []) {
  if (!question || !text(question.text)) return false;
  question = {...question, acceptedSpellings};
  if (!validContext(question.context)) return false;
  const e = question.explanation;
  if (!e || !['paraphrase', 'locator'].includes(e.kind) || e.reviewStatus !== 'reviewed' ||
      !text(e.evidenceText) || !e.evidenceText.trim() || !text(e.noteZh) || !e.noteZh.trim() ||
      !Array.isArray(e.pairs) || !text(question.contextText)) return false;
  if (!question.contextText.includes(e.evidenceText)) return false;
  if (e.kind === 'paraphrase' ? !e.pairs.length : e.pairs.length > 0) return false;
  return e.pairs.every(pair => validPair(pair, question));
}

function maskPromptText(value, question) {
  const answer = question.text.slice(question.answerStart, question.answerEnd);
  return maskSpellings(value, [question.term, answer, ...(question.acceptedSpellings || [])]);
}

export function maskSpellings(value, spellings, replacement = '[待填]') {
  let result = String(value || '');
  const lower = result.toLowerCase();
  const forms = [...new Set(spellings)].filter(form => form && lower.includes(form.toLowerCase()))
    .sort((a, b) => b.length - a.length);
  for (const spelling of forms) {
    const pattern = `(?<![\\p{L}\\p{N}])${regexText(spelling)}(?![\\p{L}\\p{N}])`;
    result = result.replace(new RegExp(pattern, 'giu'), replacement);
  }
  return result;
}

export function safePromptText(value, question) {
  return esc(maskPromptText(value, question));
}

function cloze(question) {
  const before = safePromptText(question.text.slice(0, question.answerStart), question);
  const after = safePromptText(question.text.slice(question.answerEnd), question);
  return `<div class="listen-cloze" lang="en">${before}<span class="listen-blank"
    aria-label="待填答案">________</span>${after}</div>`;
}

export function renderSentencePrompt(question) {
  if (!question) return '';
  const answer = question.text.slice(question.answerStart, question.answerEnd).trim();
  const count = answer.split(/\s+/).length;
  return `${cloze(question)}<p class="listen-word-limit">填写 ${count} 个英文单词</p>`;
}

export function renderPrompt(question, acceptedSpellings = []) {
  if (!question) return '';
  question = {...question, acceptedSpellings};
  const c = question.context;
  const label = question.source?.editorialNote ? ' · 已校订' : '';
  const number = esc(question.questionBinding?.questionNumber);
  const field = value => safePromptText(value, question);
  const types = {'fill-in-the-blank': '原题填空', 'note-completion': '笔记填空',
    'form-completion': '表格填空', 'sentence-completion': '句子填空',
    'table-completion': '表格填空', 'summary-completion': '摘要填空'};
  const questionType = types[c?.questionType] || '原题填空';
  const lines = rows => (rows || []).map(line =>
    `<p class="mini-context-line" lang="en">${field(line)}</p>`).join('');
  const instruction = question.source?.instruction || '按原题要求填写答案';
  return `<section class="listening-mini-question">
    <p class="listen-word-limit">原题 Q${number}${label}</p>
    ${c ? `<p class="mini-question-type">${questionType}</p>
      <h2 class="mini-note-title" lang="en">${field(c.noteTitle)}</h2>
      <p class="mini-unit-label">${esc(c.unitLabel)}</p>
      <h3 class="mini-group-heading" lang="en">${field(c.groupHeading)}</h3>` :
    `<h2 class="mini-note-title" lang="en">${field(question.source?.title)}</h2>`}
    <p class="mini-instruction">${esc(instruction)}</p>${lines(c?.linesBefore)}
    ${cloze(question)}${lines(c?.linesAfter)}</section>`;
}

function audioTranslation(entry) {
  if (!entry?.zh) return '';
  const label = entry.provider ? '机器参考译文' : '参考译文';
  return `<p lang="zh-CN" class="mini-audio-translation"><small>${label}</small> ${esc(entry.zh)}</p>`;
}

function pairTable(pairs) {
  return `<div class="listen-table-wrap"><table class="mini-paraphrase-pairs"><thead><tr>
    <th>题干表达</th><th>录音表达</th><th>中文解释</th></tr></thead><tbody>
    ${pairs.map(pair => `<tr><td lang="en">${esc(pair.promptText)}</td>
      <td lang="en">${esc(pair.audioText)}</td>
      <td>${esc(pair.glossZh)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

export function renderExplanation(question) {
  const e = question.explanation;
  const source = question.source || {};
  const answer = question.text.slice(question.answerStart, question.answerEnd);
  const before = esc(question.text.slice(0, question.answerStart));
  const after = esc(question.text.slice(question.answerEnd));
  const original = `${before}<mark>${esc(answer)}</mark>${after}`;
  const proof = e ? `<h2>${e.kind === 'paraphrase' ? '同义替换' : '录音定位'}</h2>
    <p class="mini-evidence" lang="en">${esc(e.evidenceText)}</p>
    ${audioTranslation(e.evidenceText === question.contextText ? question.contextTranslation : e.evidenceTranslation)}
    ${e.pairs.length ? pairTable(e.pairs) : ''}
    <p class="mini-explanation-note">${esc(e.noteZh)}</p>` :
    `<h2>原声文本</h2><p lang="en">${esc(question.contextText)}</p>${audioTranslation(question.contextTranslation)}`;
  return `<section class="listen-source-text"><h2>原题与答案</h2>
    <p lang="en">${original}</p>${question.promptTranslation ? `<p lang="zh-CN">${esc(question.promptTranslation)}</p>` : ''}${proof}
    <details class="mini-source-analysis"><summary>来源解析</summary>
      <p>${esc(question.analysis)}</p>${e
        ? `<h3>原声文本</h3><p lang="en">${esc(question.contextText)}</p>${audioTranslation(question.contextTranslation)}` : ''}
      ${source.translationNote ? `<p>${esc(source.translationNote)}</p>` : ''}
      ${source.editorialNote
        ? `<p>校订说明：${esc(source.editorialNote)}</p>` : ''}</details>
    <small>${esc(source.title)} · Part ${esc(source.part)} · 原题
      Q${esc(question.questionBinding?.questionNumber)}</small></section>`;
}

export function guardComposition(event) {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) {
    event.stopImmediatePropagation();
  }
}

export function renderCompletion(session, top, results) {
  const hot = isHotlistKind(session.plan.listeningKind);
  const allCorrect = session.spellingAttempts.every(result => result.correct);
  const message = hot ? (allCorrect ? '本轮全部拼对。' : '错题将在 24 小时后出现在「热榜错题」。') :
    '拼错的词已安排之后复习，这轮到这里就结束。';
  const correct = session.spellingAttempts.filter(result => result.correct).length;
  return `<div class="learning listening-learning">${top}<main class="listen-complete">
    <div class="listen-finish-mark" aria-hidden="true">✓</div><h1>这一轮完成了</h1>
    <p class="listen-score">${correct}<span> / ${session.spellingAttempts.length} 项拼对</span></p>
    <p class="subtle">${message}</p>${results}
    <button type="button" class="button primary" data-action="listen-back">完成，回到听力必会单词</button>
    </main></div>`;
}
