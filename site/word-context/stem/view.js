import {advanceProgress, mixedOrder, restoreProgress, ROUND_SIZE} from './model.js?v=yj-1213-exam-1';

const views = new WeakMap();
const fieldNames = {math:'数学', mechanics:'机械', electrical:'电气', chemistry:'化学'};
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const button = (action, label, primary = false, cardId = '') =>
  `<button class="button${primary ? ' primary' : ''}" type="button" data-stem="${action}" data-card="${escape(cardId)}">${escape(label)}</button>`;
let loadingBook;

async function loadBook() {
  const response = await fetch(new URL('./terms.json', import.meta.url), {cache:'no-cache'});
  if (!response.ok) throw Error('词本加载失败');
  const {cards, sources} = await response.json();
  const byId = new Map();
  for (const card of cards) {
    if (byId.has(card.id) || !sources[card.field] ||
        ['id','term','field','zh','definition','example','translation'].some(key =>
          typeof card[key] !== 'string' || !card[key].trim())) throw Error('词条内容不完整');
    byId.set(card.id, card);
  }
  if (!byId.size) throw Error('词本还没有词条');
  return {byId, sources, order:mixedOrder(cards)};
}

function readProgress(view) {
  if (view.storageFailed && view.state) return restoreProgress(view.state, view.book.order);
  try {
    const raw = view.storage.getItem(view.key);
    if (raw) return restoreProgress(JSON.parse(raw), view.book.order);
  } catch {
    view.storageFailed = true;
  }
  return restoreProgress(view.state, view.book.order);
}

function reference(book, field) {
  const source = book.sources[field];
  if (!source || !/^https?:\/\//i.test(source.url)) return '';
  return `<a class="stem-reference" target="_blank" rel="noopener noreferrer" href="${escape(source.url)}">课程参考 · ${escape(source.title)} ↗</a>`;
}

function home(view) {
  const {state, book} = view;
  const total = book.order.length, done = state.learned.length;
  const count = Math.min(ROUND_SIZE, done === total ? total : total - done);
  const label = state.queue.length ? '继续学习' : done === total ? `复习 ${count} 个词` :
    done ? `学习接下来 ${count} 个词` : `开始学习 · ${count} 个词`;
  const subtitle = state.queue.length ? `本轮还剩 ${state.queue.length} 个词。` :
    done === total ? `你已认识全册 ${total} 个词。` : '数学、机械、电气与化学词汇';
  return `<header class="stem-header"><h1>理工科英语</h1></header>
    <section class="stem-surface"><p class="stem-lead">${escape(subtitle)}</p>
    <div class="stem-meter"><label for="stem-progress">已认识</label><strong>${done} / ${total}</strong>
    <progress id="stem-progress" value="${done}" max="${total}"></progress></div>
    <div class="stem-actions">${button('start', label, true)}${state.seen.length ? button('review', '回看已学词') : ''}</div></section>`;
}

function study(view) {
  const {state, book} = view;
  const id = state.queue[0], card = book.byId.get(id);
  const revealed = state.revealed === id, translated = state.translated === id;
  return `<header class="stem-header"><h1>理工科英语</h1>${button('home', '返回词本')}</header>
    <section class="stem-surface" aria-label="当前词卡">
    <div class="stem-meta"><span>${escape(fieldNames[card.field] || card.field)}</span><span>本轮还剩 ${state.queue.length} 个词</span></div>
    <h2 class="stem-term" tabindex="-1" lang="en">${escape(card.term)}</h2>
    ${revealed ? `<div class="stem-definition"><strong>${escape(card.zh)}</strong><p>${escape(card.definition)}</p></div>` : ''}
    <div class="stem-example"><small>自编教学例句</small><p lang="en">${escape(card.example)}</p>
    <button class="text-btn" type="button" data-stem="translate" data-card="${escape(id)}" aria-expanded="${translated}" aria-controls="stem-translation">${translated ? '收起句意' : '显示句意'}</button>
    ${translated ? `<p id="stem-translation" class="stem-translation" lang="zh-CN">${escape(card.translation)}</p>` : ''}</div>
    <div class="stem-actions">${revealed ? button('again','再练一次',false,id)+button('known','认识了',true,id) : button('reveal','显示释义',true,id)}</div></section>
    <footer class="stem-footer">${reference(book, card.field)}${state.seen.length ? button('review','回看已学词') : ''}</footer>`;
}

function review(view) {
  const {state, book} = view;
  const learned = new Set(state.learned);
  return `<header class="stem-header"><h1>已学词回看</h1>${button('back', state.returnToStudy ? '回到当前词' : '返回词本')}</header>
    <section class="stem-review">${[...state.seen].reverse().map(id => {
      const card = book.byId.get(id);
      return `<details><summary><span lang="en">${escape(card.term)}</span><small>${learned.has(id) ? '已认识' : '学习中'}</small></summary>
        <p><strong>${escape(card.zh)}</strong> · ${escape(card.definition)}</p>
        <small>自编教学例句</small><p lang="en">${escape(card.example)}</p><p>${escape(card.translation)}</p>${reference(book, card.field)}</details>`;
    }).join('')}</section>`;
}

function paint(root, view) {
  const content = view.state.mode === 'study' ? study(view) : view.state.mode === 'review' ? review(view) : home(view);
  root.innerHTML = `<section class="stem-book">${content}${view.storageFailed ? '<p role="status">浏览器存储暂不可用，当前进度保留在本页。</p>' : ''}</section>`;
}

async function handleAction(root, view, action, cardId) {
  if (action === 'retry') return renderStem(root, view.owner);
  if (!view.book || view.busy) return;
  view.busy = true;
  const update = () => {
    if (views.get(root) !== view) return;
    view.state = advanceProgress(readProgress(view), action, view.book.order, cardId);
    try {
      view.storage.setItem(view.key, JSON.stringify(view.state));
      view.storageFailed = false;
    } catch {
      view.storageFailed = true;
    }
    paint(root, view);
    const target = action === 'translate' ? '[data-stem="translate"]' :
      action === 'reveal' ? '[data-stem="known"]' : '.stem-term, .stem-header h1';
    const focusTarget = root.querySelector(target);
    if (focusTarget) {
      if (focusTarget.tagName === 'H1') focusTarget.tabIndex = -1;
      focusTarget.focus({preventScroll:true});
    }
  };
  try {
    const locks = root.ownerDocument.defaultView.navigator.locks;
    if (locks) await locks.request(view.key, update);
    else update();
  } finally {
    view.busy = false;
  }
}

export async function renderStem(root, owner = 'guest') {
  const doc = root.ownerDocument;
  if (!doc.querySelector('link[data-stem-style]')) {
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./style.css', import.meta.url).href;
    css.dataset.stemStyle = '';
    doc.head.append(css);
  }
  if (!views.has(root)) {
    root.addEventListener('click', event => {
      const control = event.target.closest?.('button[data-stem]');
      if (control && root.contains(control)) void handleAction(root, views.get(root), control.dataset.stem, control.dataset.card);
    });
  }
  const key = 'word-context:stem:v1:' + encodeURIComponent(owner);
  const previous = views.get(root);
  const view = {owner, key, state:previous?.key === key ? previous.state : null};
  try { view.storage = doc.defaultView.localStorage; } catch { view.storageFailed = true; }
  views.set(root,view);
  root.innerHTML = '<section class="stem-book"><p role="status">正在加载理工科英语词本…</p></section>';
  try {
    loadingBook ||= loadBook().catch(error => { loadingBook = null; throw error; });
    view.book = await loadingBook;
    if (views.get(root) !== view) return;
    view.state = readProgress(view);
    paint(root,view);
  } catch {
    if (views.get(root) === view) root.innerHTML = `<section class="stem-book"><p role="alert">理工科英语词本暂时无法加载。</p>${button('retry','重新加载')}</section>`;
  }
}
