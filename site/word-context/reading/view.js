import {refreshRanking, readingRanking} from '../src/jiufen.js?v=yj-1213-exam-1';
import {mountExam} from './exam.js?v=yj-1213-exam-1';
import {readingDirectory, groupByTopic, sentenceAround, jiufenArticle, findPassageBlock} from './model.js?v=yj-1213-exam-1';
import {lookupTerm, buildMarkSeed} from './lookup.js?v=yj-1213-exam-1';
import {wordTokens, normalizeLookupTerm} from '../src/lookup.js?v=yj-1213-exam-1';
import {FONT_SIZES, storageKey, selectionSegments, restoreAids, annotationSlices,
  translationURL, bingURL, parseTranslation, lookupArticleTranslation} from './aids.js?v=yj-1213-exam-1';

const mounted = new WeakMap();
let catalogPromise, currentOrigin;
const translationCache = new Map();
let positionListener;

// Keep only a scroll offset for this tab, account and reading page. Going back
// to the controls above the article should not discard the paragraph just read.
function followPosition(root, route) {
  positionListener?.abort();
  const controller = positionListener = new AbortController();
  const {signal} = controller;
  const position = mounted.get(root);
  const body = root.querySelector('.reading-text');
  const list = root.querySelector('.reading-papers');
  const key = 'reading:position:' + JSON.stringify([root.dataset.readingOwner || '',
    ['reading','reading/exam'].includes(route) ? route + '/high-frequency' : route]);
  try { position.y = Number(sessionStorage.getItem(key)) || 0; } catch {}
  const save = () => {
    try { sessionStorage.setItem(key, String(position.y)); } catch {}
  };
  const onPage = () => root.isConnected && location.hash.split('?')[0] === '#' + route;
  const remember = () => { position.y = Math.max(0, list ? list.scrollTop : window.scrollY); };
  list?.addEventListener('click', remember, {signal});
  window.addEventListener('hashchange', () => {
    if (onPage()) return;
    save();
    controller.abort();
  }, {signal});
  window.addEventListener('pagehide', save, {signal});
  requestAnimationFrame(() => {
    if (!onPage() || signal.aborted) return;
    const focus = body?.querySelector('.reading-current-block');
    if (focus) focus.scrollIntoView({block:'center'});
    else (list || window).scrollTo(0, position.y);
    remember();
    (list || window).addEventListener('scroll', () => {
      if (!onPage()) return;
      if (body && (body.getBoundingClientRect().top > 0 || root.querySelector('.reading-bilingual'))) return;
      remember();
    }, {passive:true, signal});
  });
}

async function readJSON(file, revalidate = false) {
  const response = await fetch(new URL('../' + file + '?v=yj-1213-exam-1', import.meta.url), {cache: revalidate ? 'no-cache' : 'default'});
  if (!response.ok) throw new Error('阅读材料暂时加载失败，请刷新重试。');
  return response.json();
}

export function loadReading(revalidate = false) {
  if (revalidate || !catalogPromise) {
    const request = readJSON('reading/data/catalog.json', revalidate)
      .then(articles => ({articles, groups: groupByTopic(articles)}));
    catalogPromise = request;
    request.catch(() => { if (catalogPromise === request) catalogPromise = null; });
  }
  return catalogPromise;
}

export async function findJiufenArticle(id, title) {
  return jiufenArticle((await loadReading()).articles, id, title);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function catalogBack() {
  const back = element('a', 'reading-back', '← 阅读话题');
  back.href = '#reading/topics';
  return back;
}

function topicLink(topic, className = '') {
  const link = element('a', className, topic);
  link.href = '#reading/topic/' + encodeURIComponent(topic);
  return link;
}

function catalogPage(root, groups) {
  const navigation = element('nav', 'reading-topics');
  navigation.setAttribute('aria-label', '阅读话题');
  for (const {topic, articles} of groups) {
    const link = topicLink(topic, 'reading-topic');
    link.dataset.readingTopic = topic;
    link.replaceChildren(element('span', '', topic), element('small', '', `${articles.length} 篇`));
    navigation.append(link);
  }
  const {source = 'high-frequency', part = history.state?.jiufenPart || 1} = history.state?.readingShelf || {};
  const back = shelfLink(source, part, '← ' + shelves[source], 'reading-back');
  root.replaceChildren(back, element('h1', '', '阅读话题'), navigation);
}

function articleList(articles) {
  const list = element('div', 'reading-catalog');
  for (const article of articles) {
    const link = element('a', 'reading-catalog-row');
    link.href = '#reading/' + encodeURIComponent(article.id);
    link.append(element('h2', '', article.title), element('p', 'reading-subtitle', article.titleZh),
      element('small', 'reading-source', article.sourceLabel));
    list.append(link);
  }
  return list;
}

function topicPage(root, group) {
  root.replaceChildren(catalogBack(), element('h1', '', group.topic),
    element('p', 'reading-message', group.articles.length + ' 篇'), articleList(group.articles));
}

const shelves = {'high-frequency':'7 天热榜', jiufen:'九分', cambridge:'剑桥'};

function shelfLink(source, part, text, className = '', exam = false) {
  const link = element('a', className, text);
  link.href = (exam ? '#reading/exam/' : '#reading/') + source + (part === 1 ? '' : '/' + part);
  return link;
}

function readingMenu(source, part, exam) {
  const shelf = element('aside', 'listen-shelf');
  const modes = element('nav', 'reading-modes');
  modes.setAttribute('aria-label', '阅读模式');
  for (const testing of [false, true]) {
    const link = shelfLink(source, part, testing ? '机考' : '纯读', '', testing);
    if (testing === exam) link.setAttribute('aria-current', 'page');
    modes.append(link);
  }
  const doors = element('nav', 'listen-doors');
  doors.setAttribute('aria-label', '阅读题库');
  for (const [key, label] of Object.entries(shelves)) {
    const link = shelfLink(key, part, label, '', exam);
    if (key === source) link.setAttribute('aria-current', 'page');
    doors.append(link);
  }
  shelf.append(modes, doors);
  if (!exam) {
    const topics = element('a', 'reading-by-topic', '按话题浏览');
    topics.href = '#reading/topics';
    shelf.append(topics);
  }
  return shelf;
}

function paperRow(article, exam, rank) {
  const item = element('li');
  const weekly = Boolean(rank);
  const entry = rank || article;
  const available = article && entry.available !== false;
  const row = element(available ? 'a' : 'div', weekly ? 'reading-rank-row' : 'reading-paper');
  const path = available && encodeURIComponent(article.id);
  if (available) row.href = (exam ? '#reading/exam/' : '#reading/') + path;
  if (weekly) {
    const delta = rank.rankDelta;
    const change = element('span', 'rank-change' + (delta > 0 ? ' up' : delta < 0 ? ' down' : ''),
      delta ? (delta > 0 ? '↑' : '↓') + Math.abs(delta) : '–');
    change.setAttribute('aria-label', delta ? (delta > 0 ? '上升' : '下降') + Math.abs(delta) + '名' : '持平');
    row.append(change, element('span', 'week-rank', String(rank.rank)));
  } else if (article.group === 'cambridge') {
    row.append(element('span', 'reading-book', article.sourceLabel.split(' · Passage')[0]));
  }
  const titles = element('span', 'paper-name');
  const title = element('strong', '', entry.title || article?.title);
  title.lang = 'en';
  titles.append(title);
  const zh = entry.titleZh || article?.titleZh;
  if (zh && zh !== title.textContent) {
    const subtitle = element('span', '', zh);
    subtitle.lang = 'zh';
    titles.append(subtitle);
  }
  if (!available) titles.append(element('small', 'reading-source', '原文暂不可用'));
  row.append(titles);
  if (weekly) {
    const count = rank.sevenDayReportTotal;
    row.append(element('span', 'paper-count', Number.isInteger(count) ? count + ' 次' : '—'));
  }
  item.append(row);
  return item;
}

function directoryPage(root, articles, directory, bundled) {
  const {source, part, exam} = directory;
  const panel = element('section', 'listen-index');
  panel.setAttribute('aria-label', shelves[source]);
  const tools = element('div', 'listen-tools');
  const nav = element('nav', 'part-tabs');
  nav.setAttribute('aria-label', '阅读分区');
  const group = source === 'jiufen' ? 'jijing' : 'cambridge';
  const parts = bundled ? bundled.parts : [1, 2, 3].map(n =>
    articles.filter(a => a.group === group && a.part === n));
  parts.forEach((rows, index) => {
    const link = shelfLink(source, index + 1, 'Part ' + (index + 1), 'reading-part-link', exam);
    link.append(element('small', '', rows.length + ' 篇'));
    if (index === part - 1) link.setAttribute('aria-current', 'page');
    nav.append(link);
  });
  tools.append(nav);
  const list = element('ol', 'reading-papers' + (bundled ? ' reading-ranking' : ''));
  list.setAttribute('aria-label', shelves[source] + ' Part ' + part);
  panel.append(tools, list);
  root.classList.remove('content');
  root.classList.add('listen-hub');
  root.replaceChildren(readingMenu(source, part, exam), panel);
  if (!bundled) {
    const rows = parts[part - 1];
    if (source === 'cambridge') {
      rows.sort((a,b) => Number(b.id.split('-')[0].slice(1)) - Number(a.id.split('-')[0].slice(1)));
    } else {
      rows.sort((a,b) => a.title.localeCompare(b.title, 'en', {numeric:true}));
    }
    currentOrigin = {...directory, ids:rows.map(a => a.id)};
    for (const article of rows) list.append(paperRow(article, exam));
    return;
  }
  const catalog = new Map(articles.map(a => [a.id, a]));
  const info = element('div', 'rank-info');
  const stamp = element('span');
  info.append(element('strong', '', 'DDDD 7 天热榜'), stamp, element('span', '', '七天上报'));
  tools.append(info);
  const draw = () => {
    const data = readingRanking(bundled);
    const time = new Date(data.observedAt).toLocaleString('zh-CN', {
      timeZone:'Asia/Shanghai', month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false
    });
    stamp.textContent = (data.offline === false ? '更新于 ' : '上次同步 ') + time;
    const ids = data.parts[part - 1];
    currentOrigin = {...directory, ids};
    const y = list.scrollTop;
    const focus = list.contains(document.activeElement) ? document.activeElement.hash : null;
    list.replaceChildren(...ids.map((id, i) => {
      const article = catalog.get(id);
      return paperRow(article, exam, data.entries?.[id] || {rank:i+1});
    }));
    list.scrollTop = y;
    if (focus) Array.from(list.querySelectorAll('a')).find(a => a.hash === focus)?.focus({preventScroll:true});
  };
  draw();
  mounted.get(root).draw = draw;
  refreshReadingRanking(root);
}

export function refreshReadingRanking(root) {
  const draw = mounted.get(root)?.draw;
  if (draw && root.isConnected && !document.hidden) {
    refreshRanking()?.then(() => { if (root.isConnected) draw(); });
  }
}

function wrapTextNode(node) {
  const text = node.textContent, root = document.createDocumentFragment();
  let start = 0;
  for (const token of wordTokens(text)) {
    root.append(document.createTextNode(text.slice(start, token.start)),
      element('span', 'reading-word', token.text));
    start = token.end;
  }
  root.append(document.createTextNode(text.slice(start)));
  node.replaceWith(root);
}

function wrapWords(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(wrapTextNode);
}

function selectedSentence(span) {
  const block = span.closest('p,h1,h2,h3,h4,li,th,td') || span.closest('.reading-text');
  const range = document.createRange();
  range.selectNodeContents(block);
  range.setEndBefore(span);
  const start = range.toString().length, text = block.textContent;
  return sentenceAround(text, start, start + span.textContent.length) || text.trim();
}

function frequencyNote(measurement) {
  if (!measurement) return '';
  const note = element('small', 'reading-source', '正在统计词频…');
  note.dataset.wordFrequency = '';
  measurement.then(label => { note.textContent = label; })
    .catch(() => { note.textContent = '词频暂时无法加载'; });
  return note;
}

function installWordPopup(root, article, deps) {
  let popup = null, listeners = null;
  const close = () => {
    listeners?.abort();
    popup?.remove();
    popup = null;
  };
  root.addEventListener('click', async event => {
    if (!window.getSelection()?.isCollapsed) return;
    const span = event.target.closest('.reading-word');
    if (!span || !root.contains(span)) return;
    close();
    const sentence = selectedSentence(span);
    let word = {term: normalizeLookupTerm(span.textContent), meaning: '', found: false};
    const panel = element('div', 'reading-popup');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '单词释义');
    const meaning = element('p', 'reading-meaning', '正在查词…');
    const add = element('button', 'button primary', '不会，加入语境待学');
    add.type = 'button';
    add.disabled = true;
    const measurement = deps.getWordFrequency?.(word.term);
    panel.append(element('strong', 'reading-term', word.term), frequencyNote(measurement), meaning,
      element('h3', '', '本页用法'), element('p', 'reading-context', sentence), add);
    root.append(panel);
    popup = panel;
    const rect = span.getBoundingClientRect();
    const place = () => {
      panel.style.left = Math.max(16, Math.min(rect.left, innerWidth - panel.offsetWidth - 16)) + 'px';
      panel.style.top = Math.max(16, Math.min(rect.bottom + 8, innerHeight - panel.offsetHeight - 16)) + 'px';
    };
    place();
    listeners = new AbortController();
    const options = {signal: listeners.signal};
    document.addEventListener('pointerdown', event => {
      if (!panel.contains(event.target)) close();
    }, options);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); }, options);
    window.addEventListener('hashchange', close, options);
    add.addEventListener('click', async () => {
      const accountSession = deps.getAccountSession();
      if (accountSession.status !== 'signed-in') {
        deps.toast('请先登录语境账号，再加入待学');
        return;
      }
      add.disabled = true;
      try {
        const seed = buildMarkSeed({word, sentence, article});
        await deps.importSeedForOwner(seed, accountSession.user.owner, true);
        if (deps.getAccountSession().user?.owner === accountSession.user.owner) {
          close();
          deps.toast('已加入语境待学');
        }
      } catch (error) {
        deps.toast(error.message);
        add.disabled = false;
      }
    });
    try {
      word = await lookupTerm(span.textContent);
      if (popup !== panel || !root.isConnected) return;
      meaning.textContent = word.meaning || '本地词典释义待补。';
      if (word.source === 'reading-study') meaning.after(element('small', 'reading-translation-label', '语境词典 · AI 参考释义'));
    } catch (error) {
      if (popup !== panel || !root.isConnected) return;
      meaning.textContent = error.message;
    }
    await measurement?.catch(() => {});
    if (popup === panel && root.isConnected) {
      add.disabled = false;
      place();
    }
  });
}

function aidButton(label, action) {
  const button = element('button', 'reading-aid-button', label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

async function translateSelection(text) {
  if (!translationCache.has(text)) {
    const pending = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(translationURL(text), {credentials: 'omit', referrerPolicy: 'no-referrer',
          signal: controller.signal});
        if (!response.ok) throw new Error('翻译暂时无法加载。');
        return parseTranslation(await response.json());
      } finally { clearTimeout(timer); }
    })().catch(error => { translationCache.delete(text); throw error; });
    translationCache.set(text, pending);
  }
  return translationCache.get(text);
}

function paintAnnotations(body, paragraphs, annotations) {
  for (const mark of body.querySelectorAll('mark[data-reading-annotation]')) mark.replaceWith(...mark.childNodes);
  body.normalize();
  paragraphs.forEach((paragraph, index) => {
    const slices = annotationSlices(annotations, index);
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let offset = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      nodes.push({node, start: offset, end: offset + node.length});
      offset += node.length;
    }
    for (const {node, start, end} of nodes) {
      const matches = slices.filter(slice => slice.start < end && slice.end > start);
      if (!matches.length) continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const slice of matches) {
        const from = Math.max(start, slice.start) - start, to = Math.min(end, slice.end) - start;
        fragment.append(document.createTextNode(node.data.slice(cursor, from)));
        const mark = element('mark', slice.hasNote ? 'reading-note-mark' : 'reading-highlight', node.data.slice(from, to));
        mark.dataset.readingAnnotation = slice.ids.join(' ');
        fragment.append(mark);
        cursor = to;
      }
      fragment.append(document.createTextNode(node.data.slice(cursor)));
      node.replaceWith(fragment);
    }
  });
}

function installAids(root, body, article, deps) {
  // Leaf text blocks include paragraphs, headings and table/list text in source order.
  const selector = 'p,h3,h4,li,th,td';
  const paragraphs = [...body.querySelectorAll(selector)].filter(node => !node.querySelector(selector));
  const texts = paragraphs.map(node => node.textContent);
  const focus = findPassageBlock(texts, deps.jiufenContext);
  const position = mounted.get(root);
  const session = deps.getAccountSession();
  const owner = session.status === 'signed-in' ? session.user.owner : null;
  const key = storageKey(owner, article.id);
  let raw = null;
  try { if (key) raw = localStorage.getItem(key); } catch { /* Reading stays usable without storage. */ }
  const state = restoreAids(raw, texts);
  const controls = element('div', 'reading-aids');
  const fonts = element('div', 'reading-fonts');
  fonts.setAttribute('role', 'group');
  fonts.setAttribute('aria-label', '字号');
  fonts.append(element('span', '', '字号'));
  const notes = element('details', 'reading-notes');
  const summary = element('summary', '', '笔记');
  const list = element('div', 'reading-note-list');
  notes.append(summary, list);
  controls.append(fonts, notes);
  body.before(controls);
  let selected = null, dialog = null;
  const toolbar = element('div', 'reading-selection');
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', '选文阅读辅助');
  toolbar.hidden = true;
  root.append(toolbar);

  function save() {
    const current = deps.getAccountSession();
    if (!key || current.status !== 'signed-in' || current.user.owner !== owner) return;
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { deps.toast('本次阅读记录保留在当前页面。'); }
  }
  function applyFont() {
    body.dataset.fontSize = state.fontSize;
    for (const button of fonts.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.fontSize === state.fontSize));
    }
  }
  for (const size of FONT_SIZES) {
    const button = aidButton(size.label, () => { state.fontSize = size.value; applyFont(); save(); });
    button.dataset.fontSize = size.value;
    fonts.append(button);
  }
  function renderNotes() {
    summary.textContent = `笔记 · ${state.annotations.length}`;
    list.replaceChildren();
    if (!state.annotations.length) list.append(element('p', 'reading-message', '选中文字后，可添加高亮或笔记。'));
    for (const annotation of state.annotations) {
      const row = element('div', 'reading-note-row');
      row.dataset.annotationId = annotation.id;
      row.append(element('small', '', annotation.kind === 'note' ? '笔记' : '高亮'),
        element('blockquote', '', annotation.segments.map(segment => segment.quote).join('\n')));
      if (annotation.note) row.append(element('p', 'reading-note-content', annotation.note));
      row.append(aidButton(annotation.kind === 'note' ? '删除笔记' : '删除高亮', () => {
        state.annotations = state.annotations.filter(item => item.id !== annotation.id);
        paintAnnotations(body, paragraphs, state.annotations);
        save();
        renderNotes();
      }));
      list.append(row);
    }
  }
  function closeDialog() {
    if (dialog?.classList.contains('reading-bilingual')) window.scrollTo(0, position.y);
    dialog?.remove();
    dialog = null;
  }
  function openDialog(label) {
    closeDialog();
    window.getSelection()?.removeAllRanges();
    dialog = element('section', 'reading-aid-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', label);
    dialog.append(element('h3', '', label), aidButton('关闭', closeDialog));
    root.append(dialog);
    return dialog;
  }
  const fullTranslation = aidButton('全文译文', async () => {
    const panel = openDialog('全文译文');
    panel.classList.add('reading-bilingual');
    const header = element('header', 'reading-bilingual-header');
    header.append(...panel.children);
    panel.append(header);
    const status = element('p', 'reading-translation-label', '正在加载译文…');
    panel.append(status);
    const blocks = paragraphs.filter(p => p.textContent.trim());
    const rows = await Promise.all(blocks.map(p => lookupArticleTranslation(article.id, p.textContent)));
    if (!panel.isConnected) return;
    if (!rows.some(Boolean)) {
      status.textContent = '本篇译文暂时无法加载。请重新打开全文译文，或在正文中选中需要翻译的文字。';
      return;
    }
    status.textContent = rows.some(row => row?.kind === 'machine') ? '本篇含机器参考译文' : '中文参考译文';
    const middle = position.y + innerHeight / 2 - window.scrollY;
    const current = position.y ? blocks.find(p => p.getBoundingClientRect().bottom >= middle) : paragraphs[focus];
    let target;
    for (const [index, source] of blocks.entries()) {
      const block = element('section', 'reading-parallel-paragraph');
      const en = element('p', '', source.textContent);
      en.lang = 'en';
      wrapWords(en);
      block.append(en, element('p', 'reading-translation-result', rows[index]?.zh || '本段译文待补，可在正文选中需要翻译的文字。'));
      panel.append(block);
      if (source === current) target = block;
    }
    if (target) panel.scrollTop = target.offsetTop - header.offsetHeight - 20;
  });
  fonts.after(fullTranslation);
  function addAnnotation(kind, choice, note = '') {
    if (!choice?.segments.length || !root.isConnected) return;
    const current = deps.getAccountSession();
    if (owner && (current.status !== 'signed-in' || current.user.owner !== owner)) return;
    state.annotations.push({id: crypto.randomUUID(), kind, segments: choice.segments, note});
    window.getSelection()?.removeAllRanges();
    toolbar.hidden = true;
    paintAnnotations(body, paragraphs, state.annotations);
    renderNotes();
    save();
  }
  toolbar.append(aidButton('翻译', async () => {
    if (!selected) return;
    const choice = selected;
    const text = choice.text;
    toolbar.hidden = true;
    const panel = openDialog('翻译');
    panel.append(element('blockquote', 'reading-translation-source', text));
    const result = element('p', 'reading-translation-result', '正在翻译…');
    panel.append(result);
    try {
      const hits = await Promise.all(choice.segments.map(segment => lookupArticleTranslation(article.id, segment.quote)));
      const offline = hits.length > 0 && hits.every(Boolean);
      const translated = offline ? hits.map(row => row.zh).join('\n') : await translateSelection(text);
      if (!panel.isConnected) return;
      result.textContent = translated;
      const label = offline ? (hits.some(row => row.kind === 'machine') ? '机器参考译文' : '参考译文') + ' · 本篇阅读' : '机器翻译 · MyMemory';
      panel.append(element('small', 'reading-translation-label', label));
    } catch {
      if (!panel.isConnected) return;
      result.textContent = '翻译暂时无法加载，可使用必应翻译。';
      const link = element('a', 'reading-translation-fallback', '用必应翻译打开选文');
      link.href = bingURL(text);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      panel.append(link);
    }
  }));
  toolbar.append(aidButton('高亮', () => addAnnotation('highlight', selected)), aidButton('笔记', () => {
    if (!selected?.segments.length) return;
    const choice = selected;
    toolbar.hidden = true;
    const panel = openDialog('添加笔记');
    panel.append(element('blockquote', '', choice.text));
    const label = element('label', '', '笔记内容');
    const input = element('textarea', 'reading-note-input');
    input.maxLength = 500;
    input.rows = 4;
    label.append(input);
    panel.append(label, aidButton('保存笔记', () => {
      if (!input.value.trim()) { input.focus(); return; }
      addAnnotation('note', choice, input.value.trim());
      closeDialog();
    }));
    input.focus();
  }));
  toolbar.addEventListener('pointerdown', event => event.preventDefault());

  function captureSelection() {
    if (!root.isConnected || dialog) return;
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) { toolbar.hidden = true; selected = null; return; }
    const range = selection.getRangeAt(0);
    if (!body.contains(range.startContainer) || !body.contains(range.endContainer)) { toolbar.hidden = true; return; }
    const points = [];
    paragraphs.forEach((paragraph, index) => {
      if (!range.intersectsNode(paragraph)) return;
      const offset = (container, at, fallback) => {
        if (!paragraph.contains(container)) return fallback;
        const before = document.createRange();
        before.selectNodeContents(paragraph);
        before.setEnd(container, at);
        return before.toString().length;
      };
      points.push({paragraph: index, start: offset(range.startContainer, range.startOffset, 0),
        end: offset(range.endContainer, range.endOffset, texts[index].length)});
    });
    const text = selection.toString().trim();
    if (!text || !points.length) { toolbar.hidden = true; return; }
    const first = points[0], last = points.at(-1);
    selected = {text, segments: selectionSegments(texts, {paragraph: first.paragraph, offset: first.start},
      {paragraph: last.paragraph, offset: last.end})};
    toolbar.querySelector('[data-word-frequency]')?.remove();
    if (deps.getWordFrequency && points.length === 1 && !/\s/u.test(text)) {
      const words = paragraphs[first.paragraph].querySelectorAll('.reading-word');
      if (Array.from(words).some(span => span.textContent === text && range.intersectsNode(span))) {
        toolbar.prepend(frequencyNote(deps.getWordFrequency(text)));
      }
    }
    toolbar.hidden = false;
    const rect = range.getBoundingClientRect();
    toolbar.style.left = Math.max(12, Math.min(rect.left, innerWidth - toolbar.offsetWidth - 12)) + 'px';
    toolbar.style.top = Math.max(12, Math.min(rect.bottom + 8, innerHeight - toolbar.offsetHeight - 12)) + 'px';
  }
  root.addEventListener('pointerup', event => {
    if (body.contains(event.target)) setTimeout(captureSelection, 0);
  });
  root.addEventListener('keyup', event => { if (event.key === 'Shift' || event.key.startsWith('Arrow')) captureSelection(); });
  root.addEventListener('pointerdown', event => {
    if (!body.contains(event.target) && !toolbar.contains(event.target)) toolbar.hidden = true;
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !root.querySelector('.reading-popup')) {
      toolbar.hidden = true;
      closeDialog();
    }
  });
  applyFont();
  paintAnnotations(body, paragraphs, state.annotations);
  if (focus >= 0) paragraphs[focus].classList.add('reading-current-block');
  renderNotes();
}

function articleBack(article, exam) {
  const stored = history.state?.readingArticleOrigin;
  const source = stored?.id === article.id ? stored :
    currentOrigin?.ids.includes(article.id) ? currentOrigin : null;
  const origin = source && Boolean(source.exam) === exam ? source : null;
  const shelf = Object.hasOwn(shelves, origin?.source) ? origin.source :
    article.group === 'cambridge' ? 'cambridge' : 'jiufen';
  const part = origin?.part || article.part;
  const topic = !exam && !origin?.part && article.topics.includes(origin?.topic) ? origin.topic : null;
  const entry = {id:article.id, source:shelf, part:topic ? null : part, topic, exam};
  history.replaceState({...history.state, readingArticleOrigin:entry}, '');
  currentOrigin = null;
  if (!topic) return shelfLink(shelf, part, '← ' + shelves[shelf], 'reading-back', exam);
  const back = topicLink(topic, 'reading-back');
  back.textContent = '← ' + topic;
  return back;
}

function articlePage(root, article, deps, back) {
  const page = element('article', 'reading-article');
  page.dataset.articleId = article.id;
  const heading = element('header', 'reading-heading');
  const topics = element('nav', 'reading-article-topics');
  topics.setAttribute('aria-label', '本文话题');
  topics.append(...article.topics.map(topic => topicLink(topic)));
  const body = element('div', 'reading-text');
  body.lang = 'en';
  body.innerHTML = article.html;
  for (const paragraph of body.querySelectorAll('p')) {
    if (!paragraph.textContent.trim()) paragraph.remove();
  }
  // The module build supplies safe HTML; only text nodes gain lookup spans.
  wrapWords(body);
  if (!body.querySelector('h3,h4')) {
    const title = element('h1', '', article.title);
    wrapWords(title);
    heading.append(title);
  }
  heading.append(element('p', 'reading-subtitle', article.titleZh),
    element('small', 'reading-source', article.sourceLabel), topics);
  page.append(heading, body);
  root.replaceChildren(back, page);
  installAids(root, body, article, deps);
  installWordPopup(root, article, deps);
}

export async function renderReading(root, route, deps) {
  if (mounted.has(root)) return;
  mounted.set(root, {y:0});
  let back;
  try {
    const directory = readingDirectory(route);
    if (directory) {
      const weekly = directory.source === 'high-frequency';
      const [{articles}, data] = await Promise.all([
        loadReading(weekly), weekly ? readJSON('reading/data/jiufen-high-frequency.json', true) : null
      ]);
      if (!root.isConnected) return;
      directoryPage(root, articles, directory, data);
      return;
    }
    const {articles, groups} = await loadReading();
    if (!root.isConnected) return;
    if (route === 'reading/topics') {
      currentOrigin = null;
      catalogPage(root, groups);
      return;
    }
    if (route.startsWith('reading/topic/')) {
      const topic = decodeURIComponent(route.slice('reading/topic/'.length));
      const group = groups.find(group => group.topic === topic);
      if (!group) throw new Error('这个话题暂未收录，请返回阅读话题选择。');
      currentOrigin = {topic, ids: group.articles.map(a => a.id)};
      topicPage(root, group);
      return;
    }
    const exam = route.startsWith('reading/exam/');
    const id = decodeURIComponent(route.slice(exam ? 'reading/exam/'.length : 'reading/'.length));
    const entry = articles.find(article => article.id === id);
    if (!entry) throw new Error('这篇阅读材料暂未收录。');
    back = articleBack(entry, exam);
    const file = encodeURIComponent(id) + '.json';
    if (exam) {
      const [paper, passage] = await Promise.all([
        readJSON('reading/data/exams/' + file, true),
        entry.group === 'cambridge' ? readJSON('reading/data/articles/' + file) : null
      ]);
      if (!root.isConnected) return;
      if ((paper.channel === 'reading' ? 'jf-' + paper.id : paper.id) !== entry.id) throw new Error('题目与文章编号不符。');
      mountExam(root, {...entry, html:passage?.html}, paper, back, deps);
    } else {
      const article = await readJSON('reading/data/articles/' + file, true);
      if (root.isConnected) articlePage(root, article, deps, back);
    }
  } catch (error) {
    mounted.delete(root);
    if (root.isConnected) root.replaceChildren(back || catalogBack(), element('p', 'reading-message', error.message));
  } finally {
    if (root.isConnected && mounted.has(root) && !root.classList.contains('reading-exam')) followPosition(root, route);
    if (root.isConnected && deps.backToJiufen) {
      const back = element('button', 'reading-jiufen-back', '← 返回九分原题');
      back.addEventListener('click', deps.backToJiufen);
      root.prepend(back);
    }
    if (root.isConnected && deps.fromLearning && !root.classList.contains('reading-exam')) {
      const back = element('a', 'reading-learn-back', '← 返回学习卡');
      back.href = '#learn';
      root.prepend(back);
    }
  }
}
