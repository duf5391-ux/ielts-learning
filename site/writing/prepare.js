import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
import { loadQuestion, questionUrl, appendQuestionImages } from './modules/questions.js';
const $ = selector => document.querySelector(selector);
const embedded = new URLSearchParams(location.search).get('embedded') === '1';
if (embedded) {
  document.body.classList.add('coach-embedded');
  document.querySelector('.coach-header').hidden = true;
  document.querySelector('.question-pack-bar-header > div').append($('#question-pack-status'));
}
document.addEventListener('keydown', event => {
  if (embedded && event.key === 'Escape') window.parent.postMessage({ type: 'writing-coach:close' }, location.origin);
});
writingFetch('/api/health', { cache: 'no-store' }).then(response => response.json()).then(health => {
  $('#api-model').textContent = health.ready ? `DeepSeek · ${health.model}` : '连接设置待完成';
}).catch(() => { $('#api-model').textContent = '连接状态暂时无法读取'; });
document.querySelector('a[href="./"]').href = questionUrl('./');
let notebookBusy = false;
let notebookRefreshPending = false;

async function request(path, { method = 'GET', body } = {}) {
  const response = await writingFetch(path, {
    method, credentials: 'same-origin', cache: 'no-store',
    ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/json', 'X-Writing-Workbench': '1' } }),
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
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

function showError(selector, error, retry) {
  const area = $(selector);
  area.querySelector('p').textContent = error instanceof TypeError ? '连接工作台服务遇到问题，请再试一次。' : error.message || '工作台请求暂时失败。';
  area.querySelector('button').onclick = retry;
  area.hidden = false;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function expression(item) {
  const line = element('div', 'coach-expression');
  const en = element('span', 'coach-en', item.en);
  en.lang = 'en';
  line.append(en, element('span', 'coach-tag' + (item.fromBank ? '' : ' coach-tag--new'), item.fromBank ? '词库' : '新'));
  return line;
}

function card(item) {
  const node = element('li', 'coach-card');
  node.append(expression(item), element('p', 'coach-meaning', item.zh));
  if (item.example) {
    const example = element('p', 'coach-example', item.example);
    example.lang = 'en';
    node.append(example);
  }
  return node;
}

function renderNotebook(items) {
  $('#review-section').hidden = items.length === 0;
  $('#review-items').replaceChildren(...items.slice(0, 5).map(card));
  $('#notebook-empty').hidden = items.length > 0;
  $('#notebook-items').replaceChildren(...items.map(item => {
    const node = card(item);
    const button = element('button', 'coach-button coach-delete', '删除');
    button.type = 'button';
    button.setAttribute('aria-label', '删除 ' + item.en);
    button.addEventListener('click', () => deleteItem(item.id));
    node.append(button);
    return node;
  }));
}

function setNotebookBusy(busy) {
  notebookBusy = busy;
  $('#notebook-error button').disabled = busy;
  document.querySelectorAll('.coach-delete').forEach(button => { button.disabled = busy; });
  if (!busy && notebookRefreshPending) {
    notebookRefreshPending = false;
    queueMicrotask(refreshNotebook);
  }
}

async function refreshNotebook() {
  if (notebookBusy) {
    notebookRefreshPending = true;
    return;
  }
  setNotebookBusy(true);
  $('#notebook-error').hidden = true;
  try { renderNotebook((await request('/api/coach/notebook')).items); }
  catch (error) { showError('#notebook-error', error, refreshNotebook); }
  finally {
    $('#notebook-loading').hidden = true;
    setNotebookBusy(false);
  }
}

async function deleteItem(id) {
  if (notebookBusy) return;
  setNotebookBusy(true);
  $('#notebook-error').hidden = true;
  try { renderNotebook((await request('/api/coach/notebook/' + encodeURIComponent(id), { method: 'DELETE' })).items); }
  catch (error) {
    showError('#notebook-error', error, error.status === 404 ? refreshNotebook : () => deleteItem(id));
  } finally { setNotebookBusy(false); }
}

async function loadPrompt() {
  $('#prompt-error').hidden = true;
  $('#prompt-loading').hidden = false;
  try {
    const unit = await loadQuestion();
    $('#prompt-text').replaceChildren(...unit.paragraphs.map(text => element('p', '', text)));
    appendQuestionImages($('#prompt-text'), unit);
    $('#prompt-heading').textContent = embedded
      ? unit.paragraphs.join(' ').match(/^.*?[.!?](?:\s|$)/)?.[0].trim() || unit.paragraphs[0]
      : `查看题目 · ${unit.titleZh || 'Task ' + unit.part}`;
    $('#prompt-text').dispatchEvent(new Event('prompt:loaded'));
  } catch (error) { showError('#prompt-error', error, loadPrompt); }
  finally { $('#prompt-loading').hidden = true; }
}

window.addEventListener('pageshow', event => {
  if (event.persisted && !embedded) refreshNotebook();
});
loadPrompt();
if (!embedded) refreshNotebook();
