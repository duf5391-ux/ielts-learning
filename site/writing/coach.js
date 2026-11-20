import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
import { readAttempt } from './modules/drafts.js';
let submittedAttempt;
let toggle;
let active;
let reviewObserver;

const inReview = () => location.hash === '#/writing-review';
const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

async function request(path, body, signal) {
  const response = await writingFetch(path, {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json', 'X-Writing-Workbench': '1' },
    body: JSON.stringify(body)
  });
  let data;
  try { data = await response.json(); } catch { throw new Error('工作台服务返回了无法解析的响应。'); }
  if (!response.ok) {
    const error = new Error(data.error?.message || '工作台请求暂时失败。');
    error.code = data.error?.code || 'REQUEST_FAILED';
    error.status = response.status;
    throw error;
  }
  return data;
}

function getAttempt() {
  if (submittedAttempt) return submittedAttempt;
  return readAttempt(window.WritingWorkbench?.getSnapshot()?.unit?.id);
}

function cacheKey(attempt) { return 'writing-workbench:coach:explain:' + attempt.id; }

function readCache(attempt) {
  try {
    const data = JSON.parse(writingStorage.getItem(cacheKey(attempt)));
    if (typeof data?.praiseZh === 'string' && Array.isArray(data.upgrades) && data.upgrades.length >= 3 && data.upgrades.length <= 6 &&
        data.upgrades.every(item => item && ['before', 'after', 'whyZh'].every(key => typeof item[key] === 'string') &&
          typeof item.suggested === 'boolean' && typeof item.expression?.en === 'string' && typeof item.expression.zh === 'string' &&
          typeof item.expression.fromBank === 'boolean')) return data;
  } catch {}
  return null;
}

function showError(session, error, retry) {
  if (active !== session || session.controller.signal.aborted) return;
  session.error.replaceChildren();
  session.error.append(element('p', '', error instanceof TypeError ? '连接工作台服务遇到问题，请再试一次。' : error.message || '工作台请求暂时失败。'));
  const button = element('button', 'coach-button', '再试一次');
  button.type = 'button';
  button.onclick = retry;
  session.error.append(button);
  session.error.hidden = false;
}

function renderExplanation(session, data) {
  session.data = data;
  session.content.replaceChildren(element('h3', 'coach-section-title', '用得好的地方'), element('p', 'coach-praise', data.praiseZh),
    element('h3', 'coach-section-title', '同样的意思，还可以这样说'));
  const list = element('div', 'coach-upgrades');
  session.checkboxes = data.upgrades.map((item, index) => {
    const card = element('section', 'coach-card coach-upgrade');
    for (const [label, text, className] of [['你写的', item.before, 'coach-before'], ['可以写成', item.after, 'coach-after']]) {
      const quote = element('p', className, text);
      quote.lang = 'en';
      card.append(element('h4', 'coach-quote-label', label), quote);
    }
    const expression = element('div', 'coach-expression');
    const en = element('span', 'coach-en', item.expression.en);
    en.lang = 'en';
    expression.append(en, element('span', 'coach-tag' + (item.expression.fromBank ? '' : ' coach-tag--new'), item.expression.fromBank ? '词库' : '新'));
    const label = element('label', 'coach-keep');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = item.suggested;
    checkbox.setAttribute('aria-label', '记住 ' + item.expression.en);
    checkbox.dataset.upgradeIndex = index;
    checkbox.onchange = () => {
      session.status.textContent = '';
      session.saveButton.disabled = !session.checkboxes.some(input => input.checked);
    };
    label.append(checkbox, document.createTextNode('记住这条表达'));
    card.append(expression, element('p', 'coach-meaning', item.expression.zh), element('p', 'coach-why', item.whyZh), label);
    list.append(card);
    return checkbox;
  });
  session.content.append(list);
  session.saveBar.hidden = false;
  session.saveButton.disabled = !session.checkboxes.some(input => input.checked);
}

async function explain(session) {
  session.error.hidden = true;
  session.saveBar.hidden = true;
  const loading = element('p', 'coach-status', '正在看你的作文…');
  loading.setAttribute('role', 'status');
  session.content.replaceChildren(loading);
  try {
    const attempt = session.attempt;
    const snapshot = window.WritingWorkbench?.getSnapshot();
    const displayedAnswer = document.querySelector('#review-answer');
    if (!attempt?.id || !attempt.unit?.id || attempt.unit.id !== snapshot?.unit?.id ||
        typeof attempt.answer !== 'string' || !displayedAnswer || attempt.answer !== displayedAnswer.textContent) {
      throw new Error('请先提交当前作文，再查看语言讲解。');
    }
    const count = (attempt.answer.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
    if (count < 40) {
      loading.textContent = `当前作文有 ${count} 个英文词。写满 40 词后即可查看语言讲解。`;
      return;
    }
    const cached = readCache(attempt);
    const data = cached || await request('/api/coach/explain', { unit: attempt.unit, answer: attempt.answer, attemptId: attempt.id }, session.controller.signal);
    if (active !== session) return;
    renderExplanation(session, data);
    if (!cached) {
      try { writingStorage.setItem(cacheKey(attempt), JSON.stringify(data)); } catch {}
    }
  } catch (error) {
    if (active !== session) return;
    session.content.replaceChildren();
    showError(session, error, () => explain(session));
  }
}

async function saveExpressions(session) {
  const items = session.data.upgrades.filter((_, index) => session.checkboxes[index].checked).map(item => ({
    en: item.expression.en, zh: item.expression.zh, example: item.after, before: item.before,
    fromBank: item.expression.fromBank, unitId: session.attempt.unit.id
  }));
  if (!items.length || session.saving) return;
  session.saving = true;
  session.saveButton.disabled = true;
  session.checkboxes.forEach(input => { input.disabled = true; });
  session.error.hidden = true;
  session.status.textContent = '';
  try {
    const result = await request('/api/coach/notebook', { items }, session.controller.signal);
    if (active === session) session.status.textContent = `已存 ${result.added} 条，下次写之前会先出现。`;
  } catch (error) { showError(session, error, () => saveExpressions(session)); }
  finally {
    session.saving = false;
    if (active === session) {
      session.saveButton.disabled = !session.checkboxes.some(input => input.checked);
      session.checkboxes.forEach(input => { input.disabled = false; });
    }
  }
}

function closePanel(restoreFocus = true) {
  if (!active) return;
  const session = active;
  active = null;
  session.controller.abort();
  session.resizeObserver.disconnect();
  window.removeEventListener('resize', session.position);
  window.removeEventListener('scroll', session.position, true);
  session.panel.remove();
  toggle?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) toggle?.focus();
}

function openPanel() {
  if (!inReview()) return;
  const left = document.querySelector('#split-left');
  if (!left) return;
  const panel = element('aside', 'coach-panel');
  panel.id = 'coach-panel';
  panel.setAttribute('aria-labelledby', 'coach-panel-title');
  const header = element('header', 'coach-panel-header');
  const title = element('h2', '', '语言讲解');
  title.id = 'coach-panel-title';
  const close = element('button', 'coach-button coach-button--quiet', '关闭');
  close.type = 'button';
  close.onclick = () => closePanel();
  header.append(title, close);
  const scroll = element('div', 'coach-panel-scroll');
  const content = element('div');
  const error = element('div', 'coach-error');
  error.hidden = true;
  error.setAttribute('role', 'alert');
  scroll.append(content, error);
  const saveBar = element('footer', 'coach-save-bar');
  saveBar.hidden = true;
  const saveButton = element('button', 'coach-button coach-button--primary', '存进我的表达本');
  saveButton.type = 'button';
  const status = element('p', 'coach-save-status');
  status.setAttribute('role', 'status');
  saveBar.append(saveButton, status);
  panel.append(header, scroll, saveBar);
  const position = () => {
    const rect = left.getBoundingClientRect();
    Object.assign(panel.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  };
  const session = { panel, content, error, saveBar, saveButton, status, position, attempt: getAttempt(),
    controller: new AbortController(), resizeObserver: new ResizeObserver(position), checkboxes: [] };
  active = session;
  saveButton.onclick = () => saveExpressions(session);
  position();
  document.body.append(panel);
  session.resizeObserver.observe(left);
  window.addEventListener('resize', position);
  window.addEventListener('scroll', position, true);
  toggle.setAttribute('aria-expanded', 'true');
  close.focus();
  explain(session);
}

function attachReviewButton() {
  if (!inReview()) return false;
  const unit = window.WritingWorkbench?.getSnapshot()?.unit;
  if (!unit) return false;
  if (Number(unit.part) !== 2) { reviewObserver?.disconnect(); return true; }
  const highlight = document.querySelector('#review-highlight-button');
  if (!highlight) return false;
  if (!toggle?.isConnected) {
    toggle = element('button', 'footer-bottom-btn btn-highlight-toggle', '语言讲解');
    toggle.id = 'coach-toggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', 'coach-panel');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.onclick = () => active ? closePanel() : openPanel();
    highlight.after(toggle);
  }
  reviewObserver?.disconnect();
  return true;
}

function enterReview() {
  if (!inReview() || attachReviewButton()) return;
  reviewObserver?.disconnect();
  reviewObserver = new MutationObserver(attachReviewButton);
  reviewObserver.observe(document.body, { childList: true, subtree: true });
}

function leaveReview() {
  reviewObserver?.disconnect();
  closePanel(false);
  toggle?.remove();
  toggle = null;
}

window.addEventListener('writing:submit', event => {
  closePanel(false);
  submittedAttempt = event.detail;
  queueMicrotask(enterReview);
});
window.addEventListener('writing:exit', leaveReview);
window.addEventListener('hashchange', () => inReview() ? enterReview() : leaveReview());
window.addEventListener('load', enterReview);
window.addEventListener('pageshow', enterReview);
window.addEventListener('pagehide', leaveReview);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && active) closePanel(); });
enterReview();
