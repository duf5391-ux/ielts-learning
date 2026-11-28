import {groupByTopic, sentenceAround} from './model.js';
import {lookupTerm, buildMarkSeed} from './lookup.js';
import {wordTokens, normalizeLookupTerm} from '../src/lookup.js';
import {FONT_SIZES, storageKey, selectionSegments, restoreAids, annotationSlices,
  translationURL, bingURL, parseTranslation} from './aids.js';

const mounted = new WeakSet();
let catalogPromise, currentTopic, currentFrequency;
const translationCache = new Map();

async function readJSON(file, revalidate = false) {
  const response = await fetch(new URL('../' + file, import.meta.url), {cache: revalidate ? 'no-cache' : 'default'});
  if (!response.ok) throw new Error('阅读材料暂时加载失败，请刷新重试。');
  return response.json();
}

function loadReading(revalidate = false) {
  if (revalidate || !catalogPromise) {
    const request = readJSON('reading/data/catalog.json', revalidate)
      .then(articles => ({articles, groups: groupByTopic(articles)}));
    catalogPromise = request;
    request.catch(() => { if (catalogPromise === request) catalogPromise = null; });
  }
  return catalogPromise;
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

function highFrequencyLink(part, text, className) {
  const link = element('a', className, text);
  link.href = '#reading/high-frequency' + (part === 1 ? '' : '/' + part);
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
  const hotlist = highFrequencyLink(1, '← DDDD 阅读热榜', 'reading-back');
  root.replaceChildren(hotlist, element('h1', '', '阅读话题'), navigation);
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

function highFrequencyPage(root, catalog, data, part) {
  const nav = element('nav', 'reading-high-frequency-tabs');
  nav.setAttribute('aria-label', '阅读热榜 Part');
  data.parts.forEach((ids, index) => {
    const link = highFrequencyLink(index + 1, 'Part ' + (index + 1), 'reading-part-link');
    link.append(element('small', '', ids.length + ' 篇'));
    if (index === part - 1) link.setAttribute('aria-current', 'page');
    nav.append(link);
  });
  const header = element('header', 'reading-rank-header');
  const heading = element('div');
  const observed = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric',
  }).format(new Date(data.observedAt));
  heading.append(element('h1', '', 'DDDD 阅读热榜'), element('p', 'reading-rank-date', '九分学长 · ' + observed + '更新'));
  const topics = element('a', 'reading-all-topics', '阅读话题');
  topics.href = '#reading/topics';
  header.append(heading, topics);

  const list = element('ol', 'reading-ranking');
  list.setAttribute('aria-label', 'Part ' + part + ' 阅读排名');
  const labels = element('div', 'reading-rank-labels');
  labels.setAttribute('aria-hidden', 'true');
  labels.append(element('span', '', '排名'), element('span', '', '阅读篇目'), element('span', '', '七天上报'));
  for (const [index, id] of data.parts[part - 1].entries()) {
    const article = catalog.get(id);
    const entry = data.entries?.[id] || article;
    if (!entry) throw new Error('阅读热榜暂时加载失败，请刷新重试。');
    const available = Boolean(article) && entry.available !== false;
    const row = element(available ? 'a' : 'div', 'reading-rank-row');
    if (available) row.href = '#reading/' + encodeURIComponent(id);
    const position = element('span', 'reading-rank-number', String(entry.rank ?? index + 1));
    if (Number.isInteger(entry.rankDelta) && entry.rankDelta !== 0) {
      const up = entry.rankDelta > 0;
      const change = element('small', 'reading-rank-change', (up ? '↑' : '↓') + Math.abs(entry.rankDelta));
      change.setAttribute('aria-label', (up ? '上升' : '下降') + Math.abs(entry.rankDelta) + '名');
      position.append(change);
    }
    const titles = element('span', 'reading-rank-titles');
    const title = element('strong', '', entry.title || article?.title);
    title.lang = 'en';
    titles.append(title, element('span', '', entry.titleZh || article?.titleZh));
    if (!available) titles.append(element('small', 'reading-rank-date', '原文暂不可用'));
    const hasReports = Number.isInteger(entry.sevenDayReportTotal);
    const reports = element('span', 'reading-report-count', hasReports ? String(entry.sevenDayReportTotal) : '—');
    reports.setAttribute('aria-label', hasReports ? '七天上报 ' + entry.sevenDayReportTotal + ' 次' : '暂无上报数');
    row.append(position, titles, reports);
    const item = element('li');
    item.append(row);
    list.append(item);
  }
  root.replaceChildren(header, nav, labels, list);
  if (!list.children.length) root.append(element('p', 'reading-message', '本期这个 Part 暂无上榜篇目。'));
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
    panel.append(element('strong', 'reading-term', word.term), meaning,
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
    } catch (error) {
      if (popup !== panel || !root.isConnected) return;
      meaning.textContent = error.message;
    }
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
  function closeDialog() { dialog?.remove(); dialog = null; }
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
    const text = selected.text;
    toolbar.hidden = true;
    const panel = openDialog('翻译');
    panel.append(element('blockquote', 'reading-translation-source', text));
    const result = element('p', 'reading-translation-result', '正在翻译…');
    panel.append(result);
    try {
      const translated = await translateSelection(text);
      if (!panel.isConnected) return;
      result.textContent = translated;
      panel.append(element('small', 'reading-translation-label', '机器翻译 · MyMemory'));
    } catch {
      if (!panel.isConnected) return;
      result.textContent = '翻译暂时无法加载，可使用必应翻译。';
      const link = element('a', 'reading-translation-fallback', '用必应翻译打开选文');
      link.href = bingURL(text);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      panel.append(link);
    }
  }), aidButton('高亮', () => addAnnotation('highlight', selected)), aidButton('笔记', () => {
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
    if (event.key === 'Escape') { toolbar.hidden = true; closeDialog(); }
  });
  applyFont();
  paintAnnotations(body, paragraphs, state.annotations);
  renderNotes();
}

function questionOptions(options) {
  const list = element('ul', 'reading-options');
  for (const option of options) {
    const item = element('li');
    if (option.label) item.append(element('b', '', option.label), ' ');
    if (option.text) item.append(option.text);
    list.append(item);
  }
  return list;
}

function questionPanel(groups) {
  const panel = element('details', 'reading-questions');
  const count = groups.reduce((total, group) => total + group.questions.length, 0);
  const summary = element('summary', '', '阅读原题');
  summary.append(element('small', '', count + ' 题'));
  panel.append(summary);
  for (const group of groups) {
    const section = element('section', 'reading-question-group');
    if (group.range) section.append(element('h3', '', group.range));
    for (const html of [group.descriptionHtml, group.contentHtml]) {
      if (!html) continue;
      const material = element('div', 'reading-question-material');
      // The public content builder sanitizes markup and resolves artwork at build time.
      material.innerHTML = html;
      section.append(material);
    }
    if (group.image) {
      const image = element('img');
      image.src = new URL('../' + group.image, import.meta.url).href;
      image.alt = '本组原题配图';
      image.loading = 'lazy';
      section.append(image);
    }
    if (group.options?.length) section.append(questionOptions(group.options));
    for (const question of group.questions) {
      if (!question.text && !question.options?.length && !question.analysis?.length) continue;
      const item = element('div', 'reading-question');
      if (question.text || question.options?.length) {
        const stem = element('p');
        stem.append(element('b', '', question.number + '.'), ' ', question.text || '');
        item.append(stem);
      }
      if (question.options?.length) item.append(questionOptions(question.options));
      if (question.analysis?.length) {
        const explanation = element('details', 'reading-explanation');
        explanation.append(element('summary', '', '第 ' + question.number + ' 题解析'));
        for (const paragraph of question.analysis) explanation.append(element('p', '', paragraph));
        item.append(explanation);
      }
      section.append(item);
    }
    panel.append(section);
  }
  return panel;
}

function articlePage(root, article, deps) {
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
  if (article.questionGroups?.length) page.append(questionPanel(article.questionGroups));
  const stored = history.state?.readingArticleOrigin;
  const prior = stored?.id === article.id ? stored : null;
  const topic = [prior?.topic, currentTopic].find(t => article.topics.includes(t)) || article.topics[0];
  const frequencyPart = prior ? prior.part : currentFrequency?.ids.includes(article.id) ? currentFrequency.part : null;
  if (!prior && (frequencyPart || currentTopic)) {
    history.replaceState({...history.state, readingArticleOrigin:{id:article.id,part:frequencyPart,topic}}, '');
  }
  const back = frequencyPart || !topic
    ? highFrequencyLink(frequencyPart || 1, '← 阅读七天热榜', 'reading-back')
    : topicLink(topic, 'reading-back');
  if (!frequencyPart && topic) back.textContent = '← ' + topic;
  root.replaceChildren(back, page);
  installAids(root, body, article, deps);
  installWordPopup(root, article, deps);
}

export async function renderReading(root, route, deps) {
  if (mounted.has(root)) return;
  mounted.add(root);
  try {
    const frequencyRoute = /^reading\/high-frequency(?:\/([123]))?$/.exec(route);
    if (route === 'reading' || frequencyRoute) {
      const [{articles}, data] = await Promise.all([loadReading(true), readJSON('reading/data/jiufen-high-frequency.json', true)]);
      if (!root.isConnected) return;
      const part = Number(frequencyRoute?.[1] || 1);
      highFrequencyPage(root, new Map(articles.map(article => [article.id, article])), data, part);
      currentTopic = null;
      currentFrequency = {part, ids: data.parts[part - 1]};
      return;
    }
    const {articles, groups} = await loadReading();
    if (!root.isConnected) return;
    if (route === 'reading/topics') {
      currentTopic = currentFrequency = null;
      catalogPage(root, groups);
      return;
    }
    if (route.startsWith('reading/topic/')) {
      const topic = decodeURIComponent(route.slice('reading/topic/'.length));
      const group = groups.find(group => group.topic === topic);
      if (!group) throw new Error('这个话题暂未收录，请返回阅读话题选择。');
      currentTopic = topic;
      currentFrequency = null;
      topicPage(root, group);
      return;
    }
    const id = decodeURIComponent(route.slice('reading/'.length));
    if (!articles.some(article => article.id === id)) throw new Error('这篇阅读材料暂未收录，请返回阅读话题选择。');
    const article = await readJSON('reading/data/articles/' + encodeURIComponent(id) + '.json', true);
    if (!root.isConnected) return;
    articlePage(root, article, deps);
  } catch (error) {
    if (root.isConnected) root.replaceChildren(catalogBack(), element('p', 'reading-message', error.message));
  } finally {
    if (root.isConnected && deps.fromLearning) {
      const back = element('a', 'reading-learn-back', '← 返回学习卡');
      back.href = '#learn';
      root.prepend(back);
    }
  }
}
