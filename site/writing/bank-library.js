import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
import { questionDataUrl, selectedQuestionId, loadQuestion } from './modules/questions.js';
const $ = selector => document.querySelector(selector);
const pageParams = new URLSearchParams(location.search);
const embedded = pageParams.get('embedded') === '1';
let resumeOnly=false; const directlyRequested = embedded && pageParams.get('requested') === '1' && (()=>{try{const f=window.frameElement;if(!f||f.id!=='language-pack-frame'||!['open','resume'].includes(f.dataset.writingIntent)&&!hasWritingJob(selectedQuestionId()))return false;resumeOnly=f.dataset.writingIntent!=='open';delete f.dataset.writingIntent;return true;}catch{return false;}})();
let initialRequestStarted = false;
let questionResumePending = false;
const STORAGE_KEY = 'writing-workbench:bank-library:v2' + (selectedQuestionId() ? ':' + selectedQuestionId() : '') + (embedded ? ':embedded' : '');
const QUESTION_USES = [
  ['priority', '我的提问（优先）'],
  ['opening', '开头与立场'], ['linking', '连接与衔接'], ['body', '主体句型'],
  ['vocab', '词汇升级与替换'], ['topic', '本题话题表达'], ['closing', '结尾总结'], ['paraphrase', '同义替换']
];
const questionUses = () => QUESTION_USES.filter(([use]) => !embedded || use !== 'priority').map(([use, title]) => [use, Number(unit?.part) === 1
  ? ({ opening: '开头改写', body: '概述与描述', vocab: '描述表达' }[use] || title) : title]);
const questionCategory = { id: 'question', label: '本题表达', description: '按写作用途查看，点开表达可查用法和例句。' };
let library;
let sectionsById = new Map();
let blocksById = new Map();
let supplementalSectionIds = new Set();
let loading = false;
let unit;
let expectedPromptHash = '';
let questionPack;
let questionBusy = false;
let questionStartedAt = 0;
let questionError = '';
let questionNeedsReload = false;
let questionSerial = 0;
let questionController;
let state = { category: 'question', libraryCategory: 'task2', questionUse: '', query: '', expanded: false, topic: '', unitHash: '' };

try {
  const saved = JSON.parse(writingStorage.getItem(STORAGE_KEY));
  if (saved && typeof saved === 'object') {
    for (const key of ['category', 'libraryCategory', 'questionUse', 'query', 'topic', 'unitHash']) if (typeof saved[key] === 'string') state[key] = saved[key];
    state.expanded = saved.expanded === true;
  } else {
    const previous = JSON.parse(writingStorage.getItem('writing-workbench:bank-library:v1'));
    state.expanded = previous?.expanded === true;
  }
} catch {}
if (embedded) {
  state.category = 'question';
  state.questionUse = 'all';
  state.query = '';
  state.expanded = false;
}

function persist() {
  try { writingStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

function node(tag, className, text) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text !== undefined) item.textContent = text;
  return item;
}

// Source text is rendered as text nodes. Only the bank's bold/code notation is formatted.
function inline(target, text) {
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    target.append(document.createTextNode(text.slice(cursor, match.index)));
    target.append(node(match[1] === undefined ? 'code' : 'strong', '', match[1] ?? match[2]));
    cursor = match.index + match[0].length;
  }
  target.append(document.createTextNode(text.slice(cursor)));
  return target;
}

const cleanLine = text => text.trim().replace(/^(?:#{1,6}\s+|[-*]\s+)/, '');
const linesOf = text => String(text).split(/\r?\n/).filter(line => line.trim());
const countEntries = sections => sections.reduce((sum, section) => sum + section.entryCount, 0);
const allSections = () => [...library.sections, ...library.supplemental.sections];
const sourceKind = section => supplementalSectionIds.has(section.id) ? 'supplemental' : 'main';
const sourceLabel = section => sourceKind(section) === 'supplemental' ? '补充库' : '主词库';

function sourceBadge(section) {
  const badge = node('span', 'bank-source-badge', sourceLabel(section));
  badge.dataset.sourceLibrary = sourceKind(section);
  return badge;
}

function imageLine(line) {
  const match = /^!\[([^\]\n]*)\]\((?:\.\.\/\.\.\/public)?\/assets\/priority-review\/([a-zA-Z0-9_-]+\.(?:png|jpe?g))\)$/.exec(line.trim());
  if (!match) return null;
  const figure = node('figure', 'bank-figure');
  const link = node('a', 'bank-figure-link');
  link.href = './assets/priority-review/' + match[2];
  link.target = '_blank';
  link.rel = 'noopener';
  link.setAttribute('aria-label', match[1] + '，查看原图');
  const image = node('img');
  image.src = link.href;
  image.alt = match[1];
  image.loading = 'lazy';
  image.decoding = 'async';
  image.width = 1280;
  image.height = 720;
  link.append(image);
  figure.append(link, node('figcaption', '', match[1] + ' · 点击查看原图'));
  return figure;
}

function detailLine(line) {
  const picture = imageLine(line);
  if (picture) return picture;
  const clean = cleanLine(line);
  const example = /^(?:例|例句|教学例句)\s*[:：]/.test(clean);
  const item = node('p', 'bank-entry-line' + (example ? ' bank-example' : /^\s+\S/.test(line) ? ' bank-indented' : ''));
  return inline(item, clean);
}

function copyTextButton(text, label = '复制英文', selectionLabel = '英文') {
  const button = node('button', 'bank-text-button bank-copy-expression', label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '已复制';
      setTimeout(() => { if (button.isConnected) button.textContent = label; }, 1800);
    } catch {
      let fallback = button.nextElementSibling;
      if (!fallback?.classList.contains('bank-copy-fallback')) {
        fallback = node('textarea', 'bank-copy-fallback');
        fallback.readOnly = true;
        fallback.setAttribute('aria-label', '选中' + selectionLabel + '后复制');
        button.after(fallback);
      }
      fallback.value = text;
      fallback.focus();
      fallback.select();
      button.textContent = selectionLabel + '已选中，按 Ctrl+C 复制';
    }
  });
  return button;
}

function copyExpressionButton(block) {
  const first = cleanLine(linesOf(block.text)[0] || '').replace(/〔[^〕]*〕/g, '').replace(/\*\*|`/g, '').replace(/^\d+\.\s*/, '').trim();
  const expressions = block.numbered
    ? linesOf(block.text).filter(questionSynonymLine).flatMap(line => cleanLine(line.replace(/〔[^〕]*〕/g, '')).split('·'))
    : [first];
  const english = expressions.map(text => text.replace(/\*\*|`/g, '').replace(/^[^A-Za-z]*?(?=[A-Za-z])/, '').split(/[\u3400-\u9fff〔（]/)[0].replace(/[\s:：—–-]+$/, '').trim())
    .filter(text => /[A-Za-z]/.test(text));
  return english.length ? copyTextButton([...new Set(english)].join('\n')) : null;
}

function renderBlock(block, questionGroup, sourceSection) {
  const locators = new Set();
  const lines = linesOf(block.text).map(line => line.replace(/〔([^〕]*)〕/g, (_, tag) => {
    for (const locator of tag.split('；')) if (locator.trim()) locators.add(locator.trim());
    return '';
  }));
  if (block.type === 'label') {
    const label = node('h5', 'bank-label');
    label.dataset.blockId = block.id;
    for (const [index, line] of lines.entries()) {
      if (index) label.append(document.createElement('br'));
      inline(label, cleanLine(line));
    }
    return label;
  }
  if (block.type !== 'entry') {
    const note = node('div', 'bank-note');
    note.dataset.blockId = block.id;
    for (const line of lines) note.append(imageLine(line) || inline(node('p'), cleanLine(line)));
    return note;
  }
  const card = node('article', 'bank-entry');
  card.dataset.blockId = block.id;
  card.dataset.sourceLibrary = sourceKind(sourceSection || blocksById.get(block.id).section);
  card.append(inline(node('h5', 'bank-entry-heading'), cleanLine(lines.shift() || '')));
  if (block.numbered && lines.length && /^-\s+/.test(lines[0])) {
    card.append(inline(node('p', 'bank-entry-main'), cleanLine(lines.shift())));
  }
  if (questionGroup || state.query.trim()) {
    const source = node('p', 'bank-question-source');
    source.append(sourceBadge(sourceSection), document.createTextNode(sourceSection.title || '词库说明'));
    card.append(source);
  }
  if (questionGroup?.use === 'paraphrase' && questionGroup.target) {
    card.append(node('p', 'bank-question-target', '替换题干的：' + questionGroup.target));
  }
  if (lines.length || locators.size) {
    const details = node('details', 'bank-entry-detail');
    details.open = state.expanded || Boolean(state.query.trim());
    details.append(node('summary', '', '用法与例句'));
    for (const line of lines) details.append(detailLine(line));
    if (locators.size) details.append(node('p', 'bank-entry-source', '出处：' + [...locators].join('；')));
    const copy = copyExpressionButton(block);
    if (copy) details.append(copy);
    card.append(details);
  } else {
    const copy = copyExpressionButton(block);
    if (copy) card.append(copy);
  }
  return card;
}

function sectionsForCategory(category) {
  return (category.sectionIds || []).map(id => sectionsById.get(id)).filter(Boolean);
}

function libraryCategories() {
  if (Number(unit?.part) !== 1) return library.categories.map(category => category.id === 'relevant'
    ? { ...category, description: '按本题话题与通用写作用途组织表达。' } : category);
  const task1 = library.sections.filter(section => /^6\./.test(section.chapter));
  const type = unit.writingTaskTypeLabel || '';
  const chapter = number => library.sections.filter(section => section.chapter.startsWith(number + '.'));
  const category = (id, label, description, sections) => ({ id, label, description, sectionIds: sections.map(section => section.id) });
  const common = task1.filter(section => /^(开头改写|概述句|时间|小作文升级)$/.test(section.title));
  const specific = /地图/.test(type) ? task1.filter(section => section.title === '地图')
    : /流程图|示意图/.test(type) ? task1.filter(section => section.title === '流程图')
    : task1.filter(section => !/地图|流程图/.test(section.title));
  const applicable = [...new Map([...common, ...specific].map(section => [section.id, section])).values()];
  return [
    category('task1', type ? type + '常用表达' : '小作文表达', '按写作步骤查阅原词库中的表达、用法和例句。', applicable),
    category('task1-all', '全部小作文', '图表、地图和流程图的完整表达。', task1),
    category('priority', '我的提问', '已整理的课堂讲解与例句。', chapter(9)),
    category('usage', '搭配与用法', '易混词、词形和固定搭配。', chapter(7)),
    library.categories.find(item => item.id === 'all')
  ].filter(Boolean);
}

const categories = () => Number(unit?.part) === 1 && !embedded ? libraryCategories() : [questionCategory, ...libraryCategories()];

function updateModes() {
  const questionMode = state.category === 'question';
  const task1 = Number(unit?.part) === 1 && !embedded;
  document.body.dataset.bankMode = questionMode ? 'question' : 'library';
  document.body.classList.toggle('bank-task1', task1);
  for (const button of document.querySelectorAll('#bank-mode-tabs [data-bank-mode]')) {
    button.hidden = task1 && button.dataset.bankMode === 'question';
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(button.dataset.bankMode === (questionMode ? 'question' : 'library')));
  }
  $('#question-pack-bar').hidden = task1 || !questionMode;
  $('.bank-sidebar').hidden = questionMode;
  $('.bank-search-label').textContent = questionMode ? '搜索本题表达' : '搜索完整词库';
  $('#bank-search').placeholder = questionMode ? '查本题词句、中文意思或用法' : '查英文、中文意思、例句或用法';
}

function setCategory(id, { scroll = false } = {}) {
  if (!categories().some(category => category.id === id)) return;
  state.category = id;
  if (id !== 'question') state.libraryCategory = id;
  state.query = '';
  state.topic = '';
  $('#bank-search').value = '';
  persist();
  render();
  if (scroll && window.scrollY > $('#bank-library').offsetTop) $('#bank-main').scrollIntoView({ block: 'start' });
}

function buildNavigation() {
  const buttons = [];
  const options = [];
  for (const category of libraryCategories()) {
    const count = countEntries(sectionsForCategory(category));
    const button = node('button', 'bank-category');
    button.type = 'button';
    button.dataset.category = category.id;
    button.append(node('span', '', category.label), node('span', 'bank-category-count', String(count)));
    button.addEventListener('click', () => setCategory(category.id, { scroll: true }));
    buttons.push(button);
    const option = node('option', '', category.label + ' · ' + count + (typeof count === 'number' ? ' 组' : ''));
    option.value = category.id;
    options.push(option);
  }
  $('#bank-categories').replaceChildren(...buttons);
  $('#bank-category-select').replaceChildren(...options);
  const allTopics = node('option', '', '全部话题');
  allTopics.value = '';
  $('#bank-topic-select').replaceChildren(allTopics, ...library.topics.map(topic => {
    const option = node('option', '', topic.title + ' · ' + topic.entryCount + ' 组');
    option.value = topic.id;
    return option;
  }));
}

let jobStatus=''; window.addEventListener('writing-job-progress',e=>{if(e.detail?.unitId!==unit?.id)return;const {stage,completedCalls}=e.detail;jobStatus=({ready:'正在准备下一步。',running:'正在整理本题。',reconnecting:'正在重新连接并查询已有任务。',deferred:'等待服务额度或空闲名额。',done:'整理完成。',uncertain:'上次调用的计费结果待确认。',failed:'整理已停止。'})[stage]||'';if(jobStatus)jobStatus+=' 已完成 '+completedCalls+' 次处理。';updateQuestionStatus();}); function updateQuestionStatus() {
  $('#question-pack-loading').hidden = !questionBusy;
  $('#question-pack-loading').textContent = '可以继续写作，整理完成后回来查看。';
  $('#question-pack-refresh').disabled = questionBusy || !library;
  $('#question-pack-refresh').hidden = embedded && !questionPack;
  $('#question-pack-refresh').textContent = questionBusy ? '整理中…' : questionPack ? '重新整理' : '按本题配词';
  $('#question-pack-retry').disabled = questionBusy;
  $('#question-pack-error').hidden = !questionError;
  $('#question-pack-error p').textContent = questionError;
  $('#question-pack-open').hidden = true;
  let status = embedded ? '正在准备本题表达…' : '点击后整理本题表达，已有结果会直接打开。';
  if (questionPack) {
    const date = new Date(questionPack.generatedAt);
    const updated = Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    status = embedded ? `已保存${updated ? ' · ' + updated : ''}`
      : `${questionPack.model} · ${questionPack.cached ? '已读取本题保存结果' : '本题已整理并保存'}${updated ? ' · ' + updated : ''}`;
  }
  if (questionBusy) status = `正在读题并整理表达 · 已等待 ${Math.floor((Date.now() - questionStartedAt) / 1000)} 秒`;
  if (questionError) status = '本题表达等待重试';
  $('#question-pack-status').textContent = questionBusy&&jobStatus?jobStatus:status;
  const count = questionPack?.groups.filter(group => group.use !== 'priority').length ?? '按需';
  const countLabel = $('#bank-categories [data-category="question"] .bank-category-count');
  if (countLabel) countLabel.textContent = String(count);
  const option = $('#bank-category-select option[value="question"]');
  if (option) option.textContent = '本题语言包 · ' + count + (typeof count === 'number' ? ' 组' : '');
  const analysis = questionPack?.analysis;
  const questionType = analysis?.questionType?.trim() || questionPack?.questionType?.trim() || '';
  const notes = [
    ...(analysis?.requirements || []).map(text => '作答要求：' + text),
    ...(analysis?.facts || []).map(fact => '题目信息：' + fact.text),
    ...(analysis?.constraints || []).map(text => '表达范围：' + text),
    ...(analysis?.uncertainties || []).map(text => '待核信息：' + text),
    ...(questionPack?.notesZh || [])
  ];
  const showNotes = state.category === 'question' && !state.query.trim() && (notes.length || questionType || analysis?.subjectZh);
  $('#question-pack-notes').hidden = !showNotes;
  $('#question-pack-notes summary').textContent = analysis ? '本题要求与用词提示' : '题干用词提示';
  $('#question-pack-notes .qp-type')?.remove();
  $('#question-pack-notes .qp-subject')?.remove();
  if (showNotes && analysis?.subjectZh) $('#question-pack-notes ul').before(node('p', 'qp-subject', '本题：' + analysis.subjectZh));
  if (showNotes && questionType) $('#question-pack-notes ul').before(node('p', 'qp-type', '题型：' + questionType));
  if (showNotes) $('#question-pack-notes ul').replaceChildren(...[...new Set(notes)].map(text => {
    const item = node('li');
    let cursor = 0;
    for (const match of text.matchAll(/[A-Za-z]+(?:[ '\u2019-]+[A-Za-z]+)*/g)) {
      if ((match[0].match(/[A-Za-z]/g) || []).length < 2) continue;
      item.append(document.createTextNode(text.slice(cursor, match.index)));
      const term = node('span', 'qp-term', match[0]);
      term.lang = 'en';
      item.append(term);
      cursor = match.index + match[0].length;
    }
    item.append(document.createTextNode(text.slice(cursor)));
    return item;
  }));
}

const questionSynonymLine = line => /^- /.test(line) && !/^- (?:例|例句|教学例句|原句|升级)/.test(line);

function questionSource(block) {
  const tags = [...block.text.split(/\r?\n/)[0].matchAll(/〔([^〕]*)〕/g)].map(match => match[1]).join(' ');
  if (/\bY01\b/.test(tags)) return 'yoyo';
  if (/\b(?:H01|H03|H04|H05|H06|H07)\b/.test(tags)) return 'simon';
  if (/\b(?:H02|T02)\b/.test(tags)) return 'agu';
  const key = block.text.split(/\r?\n/)[0].replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/^[\s\p{P}\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]+|[\s\p{P}\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]+$/gu, '');
  const source = library.sourceTags?.[key]?.source;
  return ['yoyo', 'simon', 'agu'].includes(source) ? source : '';
}

function questionExpression(block) {
  const lines = linesOf(block.text).map(line => cleanLine(line.replace(/〔[^〕]*〕/g, '')).trim());
  const first = lines[0] || '';
  const plain = text => text.replace(/\*\*|`/g, '').trim();
  if (block.numbered) return { head: plain(first).replace(/^\d+\.\s*/, ''), chipLines: linesOf(block.text).filter(questionSynonymLine)
    .map(line => cleanLine(line.replace(/〔[^〕]*〕/g, '')).split('·').map(plain)) };
  let match = /^\*\*(.+?)\*\*\s*[:：]\s*(.+)$/.exec(first);
  if (match) return { head: match[1], chips: match[2].split('·').map(plain) };
  match = /^([^:：]{1,24})[:：](.*·.*)$/.exec(first);
  if (match && /[\u3400-\u9fff]/.test(match[1])) return { head: plain(match[1]), colon: true, chips: match[2].split('·').map(plain) };
  match = /^\*\*(.+?)\*\*（([^）]+)）(.*)$/.exec(first);
  if (match) return { chips: [match[1]], strong: true, gloss: match[2] + match[3] };
  if (first.includes('·')) return { chips: first.split('·').map(plain) };
  match = /^([\x20-\x7e]+?)\s+([\u3400-\u9fff].*)$/.exec(plain(first));
  if (match) return { chips: [match[1]], gloss: match[2] };
  return { sentence: plain(first) };
}

function setQuestionRowOpen(row, open) {
  row.setAttribute('aria-expanded', String(open));
  document.getElementById(row.getAttribute('aria-controls')).hidden = !open;
}

const topicWidths = new WeakMap();
const topicRowsObserver = new ResizeObserver(entries => {
  for (const { target, contentRect } of entries) {
    if (topicWidths.get(target) === contentRect.width) continue;
    topicWidths.set(target, contentRect.width);
    target.classList.toggle('qp-topic-columns', contentRect.width >= 560);
    const rows = [...target.querySelectorAll('.qp-row')];
    rows.forEach(row => row.classList.remove('qp-wide'));
    if (contentRect.width < 560) continue;
    const wide = rows.filter(row => {
      const content = row.querySelector('.qp-expression');
      const lineHeight = Math.max(...[...content.children].map(child => {
        const style = getComputedStyle(child);
        return parseFloat(style.lineHeight) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      }));
      return content.querySelector('.qp-frame') || content.getBoundingClientRect().height > lineHeight + 1;
    });
    wide.forEach(row => row.classList.add('qp-wide'));
  }
});

function questionRow(group) {
  const { block, section } = blocksById.get(group.blockId);
  const parsed = questionExpression(block);
  const item = node('div', 'qp-item');
  const row = node('button', 'qp-row');
  row.type = 'button';
  row.id = 'qp-row-' + block.id;
  row.dataset.blockId = block.id;
  const content = node('span', 'qp-expression');
  const source = questionSource(block);
  const badge = source && group.use !== 'priority' ? node('span', 'qp-src', { yoyo: 'yoyo', simon: 'Simon', agu: '阿古门特' }[source]) : null;
  if (group.use === 'paraphrase') {
    const target = node('strong', 'qp-target', group.target || parsed.head || '—');
    target.lang = 'en';
    if (badge) target.prepend(badge, document.createTextNode(' '));
    row.append(target);
  } else {
    if (badge) row.append(badge);
  }
  if (group.use !== 'paraphrase' && parsed.head) {
    const head = node('strong', 'qp-head', parsed.head);
    head.lang = 'en';
    content.append(head, node('span', parsed.colon ? 'qp-colon' : 'qp-arrow', parsed.colon ? '：' : '→'));
  }
  if (parsed.chipLines) {
    const synonymLines = node('span', 'qp-synonym-lines');
    for (const texts of parsed.chipLines) {
      const line = node('span', 'qp-synonym-line');
      for (const text of texts) {
        if (!text) continue;
        const chip = node('span', 'qp-chip', text);
        chip.lang = 'en';
        line.append(chip);
      }
      synonymLines.append(line);
    }
    content.append(synonymLines);
  }
  for (const text of parsed.chips || []) {
    if (!text) continue;
    const chip = node(parsed.strong ? 'strong' : 'span', 'qp-chip', text);
    chip.lang = 'en';
    content.append(chip);
  }
  if (parsed.sentence) {
    const sentence = node('span', 'qp-frame', parsed.sentence);
    sentence.lang = 'en';
    content.append(sentence);
  }
  if (parsed.gloss) content.append(node('span', 'qp-gloss', parsed.gloss));
  if (group.application) content.append(node('span', 'qp-application-preview', '本题：' + group.application.reasonZh));
  const disclosure = node('span', 'qp-disclosure', '⌄');
  disclosure.setAttribute('aria-hidden', 'true');
  row.append(content, disclosure);
  const fold = node('div', 'qp-fold');
  fold.id = row.id + '-fold';
  fold.hidden = !state.expanded;
  if (group.application) {
    const application = node('div', 'qp-application');
    application.append(node('h6', 'qp-detail-heading', '本题用法'), node('p', 'qp-application-reason', group.application.reasonZh));
    const example = node('p', 'qp-application-example', group.application.exampleEn);
    example.lang = 'en';
    application.append(node('p', 'qp-example-label', '本题示例'), example);
    const copy = copyTextButton(group.application.exampleEn, '复制本题例句', '本题例句');
    copy.classList.add('qp-copy-application');
    application.append(copy);
    fold.append(application);
  }
  fold.append(node('h6', 'qp-detail-heading qp-original-heading', '原资料用法'));
  // Reuse the existing card fold so usage, examples and deduplicated sources stay identical.
  const details = renderBlock(block, null, section).querySelector('details');
  if (sourceKind(section) === 'supplemental') fold.append(sourceBadge(section));
  if (block.numbered) {
    for (const line of linesOf(block.text).slice(1).filter(line => !questionSynonymLine(line))) {
      fold.append(detailLine(line.replace(/〔[^〕]*〕/g, '')));
    }
    if (details?.querySelector('.bank-entry-source')) fold.append(details.querySelector('.bank-entry-source'));
    const copy = copyExpressionButton(block);
    if (copy) fold.append(copy);
  } else if (details) fold.append(...Array.from(details.children).filter(child => child.tagName !== 'SUMMARY'));
  else {
    const copy = copyExpressionButton(block);
    if (copy) fold.append(copy);
  }
  row.setAttribute('aria-controls', fold.id);
  row.setAttribute('aria-expanded', String(state.expanded));
  row.addEventListener('click', () => setQuestionRowOpen(row, row.getAttribute('aria-expanded') !== 'true'));
  item.append(row, fold);
  return item;
}

function questionScroll(target) {
  target?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

function highlightPrompt(show) {
  const prompt = $('#prompt-text');
  for (const mark of prompt.querySelectorAll('mark.prompt-target')) mark.replaceWith(document.createTextNode(mark.textContent));
  prompt.normalize();
  if (!show || !questionPack) return;
  const targets = questionPack.groups.filter(group => group.use === 'paraphrase' && group.target)
    .slice().sort((a, b) => b.target.length - a.target.length);
  for (const group of targets) {
    const walker = document.createTreeWalker(prompt, NodeFilter.SHOW_TEXT, {
      acceptNode: text => text.parentElement.closest('mark') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (let text of texts) {
      let at;
      while ((at = text.data.toLowerCase().indexOf(group.target.toLowerCase())) !== -1) {
        const match = text.splitText(at);
        text = match.splitText(group.target.length);
        const mark = node('mark', 'prompt-target', match.data);
        mark.tabIndex = 0;
        mark.setAttribute('role', 'button');
        mark.setAttribute('aria-label', '查看替换：' + match.data);
        const activate = () => {
          state.questionUse = 'paraphrase';
          state.query = '';
          $('#bank-search').value = '';
          persist();
          render();
          const row = document.getElementById('qp-row-' + group.blockId);
          if (!row) return;
          questionScroll(row);
          row.classList.add('qp-highlight');
          setTimeout(() => row.classList.remove('qp-highlight'), 1600);
        };
        mark.addEventListener('click', activate);
        mark.addEventListener('keydown', event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
        });
        match.replaceWith(mark);
      }
    }
  }
}

function matchingQuestionGroups(query = '') {
  if (!questionPack) return [];
  return questionPack.groups.filter(group => {
    if (embedded && group.use === 'priority') return false;
    if (state.questionUse && state.questionUse !== 'all' && group.use !== state.questionUse) return false;
    const { block, section } = blocksById.get(group.blockId);
    return !query || [block.text, section.title, group.target || '', group.application?.reasonZh || '', group.application?.exampleEn || ''].join(' ').toLocaleLowerCase().includes(query);
  });
}

function ensureQuestionUse() {
  if (!questionPack) return;
  const available = new Set(questionPack.groups.filter(group => !embedded || group.use !== 'priority').map(group => group.use));
  if (state.questionUse !== 'all' && !available.has(state.questionUse)) {
    state.questionUse = available.has('opening') ? 'opening' : questionUses().find(([use]) => available.has(use))?.[0] || 'all';
  }
}

function questionSections(query = '') {
  if (!questionPack) return [];
  const visibleGroups = matchingQuestionGroups(query);
  return questionUses().flatMap(([use, title]) => {
    const weight = group => ['yoyo', 'simon', 'agu', ''].indexOf(questionSource(blocksById.get(group.blockId).block));
    const groups = visibleGroups.filter(group => group.use === use).sort((a, b) => weight(a) - weight(b));
    if (!groups.length) return [];
    const area = node('section', 'bank-section qp-use');
    area.id = 'question-use-' + use;
    area.dataset.questionUse = use;
    const header = node('header', 'bank-section-header');
    header.append(node('h4', '', title), node('span', 'bank-section-source', groups.length + ' 组'));
    area.append(header);
    if (use === 'paraphrase') {
      const swaps = node('div', 'qp-swap');
      const labels = node('div', 'qp-swap-header');
      labels.append(node('span', '', '题干里的词'), node('span', '', '可以换成'));
      swaps.append(labels, ...groups.map(questionRow));
      area.append(swaps);
    } else {
      const subgroups = new Map();
      for (const section of allSections()) {
        const selected = groups.filter(group => blocksById.get(group.blockId).section.id === section.id);
        if (!selected.length) continue;
        const tier = /^第.*档/.test(section.title);
        const label = tier ? section.chapter.replace(/^\d+\.\s*/, '') : section.title.replace(/^开头[:：]/, '');
        const key = tier ? section.chapter : section.id;
        if (!subgroups.has(key)) subgroups.set(key, { label, ids: new Set() });
        for (const group of selected) subgroups.get(key).ids.add(group.blockId);
      }
      for (const { label, ids } of subgroups.values()) {
        const sub = node('div', 'qp-sub');
        const rows = node('div', 'qp-rows');
        rows.append(...groups.filter(group => ids.has(group.blockId)).map(questionRow));
        sub.append(node('h5', 'qp-sub-label', label), rows);
        area.append(sub);
      }
    }
    return [area];
  });
}

function render() {
  if (!library) return;
  const category = categories().find(item => item.id === state.category);
  const query = state.query.trim().toLocaleLowerCase();
  const viewingQuestion = category.id === 'question';
  ensureQuestionUse();
  updateModes();
  let selected = query && !viewingQuestion ? allSections() : sectionsForCategory(category);
  if (!query && category.id === 'topics' && state.topic) selected = selected.filter(section => section.id === state.topic);
  if (!query && category.id === 'supplemental') {
    const merged = new Map();
    for (const section of selected) {
      if (!merged.has(section.title)) merged.set(section.title, { ...section, blocks: [], entryCount: 0 });
      const target = merged.get(section.title);
      target.blocks.push(...section.blocks);
      target.entryCount += section.entryCount;
    }
    selected = [...merged.values()];
  }
  const browsing = !query && !viewingQuestion;
  $('#bank-sections').classList.toggle('bank-browse', browsing);
  for (const id of ['#bank-expand-sections', '#bank-collapse-sections']) $(id).hidden = !browsing;
  $('#bank-topic-filter').hidden = Boolean(query) || category.id !== 'topics';
  $('#bank-topic-select').value = state.topic;
  $('#bank-category-select').value = state.category === 'question' ? state.libraryCategory : state.category;
  for (const button of $('#bank-categories').children) button.setAttribute('aria-current', String(!query && button.dataset.category === state.category));
  $('#bank-current-title').textContent = query ? (viewingQuestion ? '本题搜索结果' : '全库搜索结果') : viewingQuestion && questionPack ? questionUses().find(([use]) => use === state.questionUse)?.[1] || '全部本题表达' : category.label;
  $('#bank-current-description').textContent = query ? (viewingQuestion ? '在当前用途的本题表达、用法与例句中查找。' : '在主词库与补充库中查找。') : category.description;
  $('#bank-clear-search').hidden = !state.query;
  let entryCount = 0, noteCount = 0;
  const output = viewingQuestion ? questionSections(query) : [];
  const priorityCount = questionPack?.groups.filter(group => group.use === 'priority').length || 0;
  if (viewingQuestion) entryCount = matchingQuestionGroups(query).length;
  for (const section of viewingQuestion ? [] : selected) {
    const sectionMatches = query && (section.chapter + ' ' + section.title).toLocaleLowerCase().includes(query);
    const blocks = query ? section.blocks.filter(block => sectionMatches || block.text.toLocaleLowerCase().includes(query)) : section.blocks;
    if (!blocks.length) continue;
    const entries = blocks.filter(block => block.type === 'entry').length;
    entryCount += entries;
    noteCount += blocks.length - entries;
    const area = node('section', 'bank-section');
    area.id = 'bank-section-' + section.id;
    area.dataset.sectionId = section.id;
    area.dataset.sourceLibrary = sourceKind(section);
    const header = node('header', 'bank-section-header');
    const source = node('span', 'bank-section-source');
    source.append(sourceBadge(section), document.createTextNode(section.chapter + ' · ' + entries + ' 组'));
    header.append(node('h4', '', section.title || section.chapter), source);
    const grid = node('div', 'bank-blocks');
    const populate = () => {
      const hasFigures = section.blocks.some(block => /^!\[[^\]\n]*\]\(/m.test(block.text));
      const ordered = hasFigures ? blocks : [
        ...blocks.filter(block => block.type === 'note'),
        ...blocks.filter(block => block.type !== 'note')
      ];
      grid.append(...ordered.map(block => renderBlock(block, null, section)));
    };
    if (browsing) {
      area.classList.add('bank-section-collapsible');
      const toggle = node('button', 'bank-section-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', 'false');
      grid.id = area.id + '-blocks';
      toggle.setAttribute('aria-controls', grid.id);
      toggle.append(node('span', '', section.title || section.chapter), node('span', 'bank-section-source', entries + ' 组'));
      let populated = false;
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        if (open && !populated) { populate(); populated = true; }
        toggle.setAttribute('aria-expanded', String(open));
        area.classList.toggle('bank-section-open', open);
        grid.hidden = !open;
        updateDetailControls();
      });
      grid.hidden = true;
      area.append(toggle, grid);
    } else {
      populate();
      area.append(header, grid);
    }
    output.push(area);
  }
  $('#bank-sections').replaceChildren(...output);
  if (viewingQuestion && !questionPack && !questionError && !embedded) {
    const empty = node('div', 'qp-empty-state');
    empty.append(node('h3', '', questionBusy || directlyRequested ? '正在读题并整理表达' : '为这道题准备表达'),
      node('p', '', questionBusy || directlyRequested ? '可以继续写作，整理完成后回到这里查看。' : '按开头、衔接、主体与结尾整理，点开表达查看用法。'));
    $('#bank-sections').append(empty);
  }
  topicRowsObserver.disconnect();
  document.querySelectorAll('.qp-use[data-question-use="topic"] .qp-rows').forEach(rows => topicRowsObserver.observe(rows));
  const jump = $('.qp-jump');
  jump.hidden = !viewingQuestion || !questionPack;
  jump.replaceChildren();
  if (!jump.hidden) for (const [use, title] of (embedded ? [['all', '全部'], ...questionUses()] : [...questionUses(), ['all', '全部']])) {
    const count = use === 'all' ? questionPack.groups.filter(group => !embedded || group.use !== 'priority').length : questionPack.groups.filter(group => group.use === use).length;
    if (!count) continue;
    const pill = node('button', 'qp-jump-pill', title + ' ' + count);
    pill.type = 'button';
    pill.dataset.questionUse = use;
    pill.setAttribute('aria-pressed', String(state.questionUse === use));
    pill.addEventListener('click', () => {
      state.questionUse = use;
      persist();
      render();
    });
    jump.append(pill);
  }
  if (embedded) {
    $('#question-pack-notes').before(jump);
    const active = jump.querySelector('[aria-pressed="true"]');
    if (active) jump.scrollLeft = Math.max(0, active.offsetLeft - jump.offsetLeft - (jump.clientWidth - active.offsetWidth) / 2);
  }
  highlightPrompt(viewingQuestion);
  $('#bank-empty').hidden = (viewingQuestion && !questionPack) || output.length > 0;
  $('#bank-empty p').textContent = viewingQuestion ? '当前用途中暂无匹配表达，可切换用途或清空搜索。' : '换一个词或更短的表达，继续查找。';
  $('#bank-result-count').textContent = viewingQuestion
    ? questionPack ? `${entryCount} 组${query ? '匹配表达' : '当前表达'} · 本题共 ${questionPack.groups.length - priorityCount} 组${priorityCount && !embedded ? ' · 我的提问 ' + priorityCount + ' 条' : ''}` : questionBusy ? '正在整理表达' : '配词后按用途查看'
    : `${entryCount} 组表达 · ${output.length} 个分节` + (entryCount === 0 && noteCount ? ` · ${noteCount} 段说明` : '');
  if (viewingQuestion && questionPack?.sourceCounts && !embedded) {
    const counts = questionPack.sourceCounts;
    $('#bank-result-count').append(node('span', 'qp-sources',
      `来源：yoyo ${counts.yoyo} · Simon ${counts.simon} · 阿古门特 ${counts.agu} · 其他 ${counts.other}` +
      (counts.priority > 0 ? ` · 我的提问 ${counts.priority}` : '')));
  }
  updateDetailControls();
  updateQuestionStatus();
}

function updateDetailControls() {
  const hasDetails = Boolean($('#bank-sections .bank-blocks:not([hidden]) details, #bank-sections .qp-row'));
  $('#bank-expand-all').disabled = !hasDetails;
  $('#bank-collapse-all').disabled = !hasDetails;
}

function clearSearch() {
  state.query = '';
  $('#bank-search').value = '';
  persist();
  render();
  $('#bank-search').focus();
}

async function promptHash(value) {
  const bytes = new TextEncoder().encode(JSON.stringify({ id: value.id, part: value.part, paragraphs: value.paragraphs }));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readJSON(response) {
  let data;
  try { data = await response.json(); } catch { throw new Error('本题语言包读取遇到问题，请再试一次。'); }
  if (!response.ok) throw new Error(data.error?.message || '本题语言包暂时读取失败，请再试一次。');
  return data;
}

function validateQuestionPack(data, { sourceSha256, supplementSourceSha256 }) {
  if (data?.unitId !== unit.id || data.promptHash !== expectedPromptHash || data.sourceSha256 !== sourceSha256 || library.sourceSha256 !== sourceSha256 || data.supplementSourceSha256 !== supplementSourceSha256 || library.supplemental.sourceSha256 !== supplementSourceSha256) {
    const error = new Error('题目或词库已更新，请重新配题。');
    error.identityMismatch = true;
    throw error;
  }
  const uses = new Set(QUESTION_USES.map(([use]) => use));
  const seen = new Set();
  const text = value => typeof value === 'string' && Boolean(value.trim());
  const textList = value => Array.isArray(value) && value.every(text);
  const factIds = new Set();
  const analysis = data.analysis;
  if (analysis !== undefined && (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)
    || !text(analysis.subjectZh) || !text(analysis.questionType)
    || !textList(analysis.requirements) || !textList(analysis.constraints) || !textList(analysis.uncertainties)
    || !Array.isArray(analysis.facts) || analysis.facts.some(fact => {
      if (!fact || typeof fact !== 'object' || !text(fact.id) || !text(fact.text) || factIds.has(fact.id)) return true;
      factIds.add(fact.id);
      return false;
    }))) throw new Error('本题审题信息需要更新，请重新整理。');
  if ((data.questionType !== undefined && typeof data.questionType !== 'string') || typeof data.model !== 'string' || typeof data.generatedAt !== 'string' || !Array.isArray(data.notesZh) || !data.notesZh.every(text => typeof text === 'string') || !Array.isArray(data.groups) || data.groups.some(group => {
    if (!group || !blocksById.has(group.blockId) || blocksById.get(group.blockId).block.type !== 'entry' || seen.has(group.blockId) || !uses.has(group.use)) return true;
    const application = group.application;
    if (application !== undefined && (!application || typeof application !== 'object' || Array.isArray(application)
      || !text(application.reasonZh) || !text(application.exampleEn) || !textList(application.factIds)
      || new Set(application.factIds).size !== application.factIds.length || application.factIds.some(id => !factIds.has(id)))) return true;
    seen.add(group.blockId);
    return false;
  })) throw new Error('这次配题内容需要更新，请重新配题。');
  return data;
}

async function prepareQuestion({ refresh = false } = {}) {
  if (!library || (questionBusy && !refresh)) return;
  const serial = ++questionSerial;
  questionController?.abort();
  const controller = new AbortController();
  questionController = controller;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 660000);
  questionStartedAt = Date.now();
  questionBusy = true;
  questionError = '';
  updateQuestionStatus();
  if (state.category === 'question') render();
  const progressTimer = setInterval(() => {
    if (serial === questionSerial && questionBusy) updateQuestionStatus();
  }, 1000);
  try {
    {
      const response = await writingFetch(questionDataUrl(), { credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      const nextUnit = await readJSON(response);
      if (!nextUnit?.id || !Array.isArray(nextUnit.paragraphs)) throw new Error('请重新读取题目后再配语言包。');
      const hash = await promptHash(nextUnit);
      if (serial !== questionSerial) return;
      unit = nextUnit;
      expectedPromptHash = hash;
      if (state.unitHash && state.unitHash !== hash) {
        questionPack = null;
        state.category = 'question';
        state.query = '';
        state.topic = '';
        $('#bank-search').value = '';
        render();
      }
      state.unitHash = hash;
      persist();
    }
    const sourceSnapshot = { sourceSha256: library.sourceSha256, supplementSourceSha256: library.supplemental.sourceSha256 };
    const response = await writingFetch('/api/coach/question-pack', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-Writing-Workbench': '1' },
      body: JSON.stringify({ unit, resumeOnly, ...(refresh ? { refresh: true } : {}) })
    });
    const data = await readJSON(response);
    if (serial !== questionSerial) return;
    questionPack = validateQuestionPack(data, sourceSnapshot);
    questionNeedsReload = false;
  } catch (error) {
    if (serial !== questionSerial) return;
    if (error.identityMismatch) {
      questionPack = null;
      questionNeedsReload = true;
    }
    questionError = timedOut ? '这次配题用时较长，请再试一次。'
      : error instanceof TypeError ? '连接配题服务遇到问题，请再试一次。' : error.message;
  } finally {
    clearTimeout(timeout);
    clearInterval(progressTimer);
    if (serial === questionSerial) {
      questionBusy = false;
      questionController = null;
      updateQuestionStatus();
      if (state.category === 'question' && !state.query.trim()) render();
    }
  }
}

async function loadLibrary() {
  if (loading) return;
  loading = true;
  $('#bank-error').hidden = true;
  $('#bank-loading').textContent = embedded ? '正在准备本题表达…' : '正在展开词库里的词句、用法和例句…';
  $('#bank-loading').hidden = false;
  $('#bank-retry').disabled = true;
  try {
    const [response, currentUnit] = await Promise.all([
      writingFetch('/api/coach/bank' + (selectedQuestionId() ? '?unit=' + encodeURIComponent(selectedQuestionId()) : ''), { credentials: 'same-origin', cache: 'no-store' }),
      loadQuestion()
    ]);
    unit = currentUnit;
    let data;
    try { data = await response.json(); } catch { throw new Error('词库资料读取遇到问题，请再试一次。'); }
    if (!response.ok) throw new Error(data.error?.message || '词库资料读取遇到问题，请再试一次。');
    if (!Array.isArray(data.sections) || !Array.isArray(data.categories) || !data.categories.length || !Array.isArray(data.topics) || !Array.isArray(data.supplemental?.sections) || typeof data.sourceSha256 !== 'string' || typeof data.supplemental.sourceSha256 !== 'string') throw new Error('词库资料格式需要更新，请再试一次。');
    if (library && (library.sourceSha256 !== data.sourceSha256 || library.supplemental.sourceSha256 !== data.supplemental.sourceSha256)) {
      questionSerial++;
      questionController?.abort();
      questionBusy = false;
      questionPack = null;
    }
    library = data;
    supplementalSectionIds = new Set(data.supplemental.sections.map(section => section.id));
    sectionsById = new Map(allSections().map(section => [section.id, section]));
    blocksById = new Map(allSections().flatMap(section => section.blocks.map(block => [block.id, { block, section }])));
    const defaultLibrary = Number(unit.part) === 1 ? 'task1' : 'task2';
    if (!libraryCategories().some(category => category.id === state.libraryCategory)) state.libraryCategory = defaultLibrary;
    if (!categories().some(category => category.id === state.category)) state.category = Number(unit.part) === 1 ? defaultLibrary : 'question';
    if (!data.topics.some(topic => topic.id === state.topic)) state.topic = '';
    buildNavigation();
    $('#bank-search').value = state.query;
    $('#bank-total').textContent = Number(unit.part) === 1
      ? `小作文 ${countEntries(library.sections.filter(section => /^6\./.test(section.chapter)))} 组`
      : `主词库 ${data.entryCount} 组 · 补充库 ${data.supplemental.entryCount} 组`;
    $('#bank-source-caption').textContent = `主词库：${data.sourceName}；补充库：${data.supplemental.sourceName}。同义词组、用法和例句沿用原资料。`;
    $('#bank-workspace').hidden = false;
    render();
    persist();
    if (directlyRequested && (!initialRequestStarted || questionResumePending) && !questionBusy) {
      initialRequestStarted = true;
      questionResumePending = false;
      void prepareQuestion();
    }
    return true;
  } catch (error) {
    $('#bank-error p').textContent = error instanceof TypeError ? '连接本机词库遇到问题，请再试一次。' : error.message;
    $('#bank-error').hidden = false;
    $('#bank-total').textContent = '词库等待重新读取';
    return false;
  } finally {
    loading = false;
    $('#bank-loading').hidden = true;
    $('#bank-retry').disabled = false;
  }
}

$('#bank-search').addEventListener('input', event => {
  state.query = event.target.value;
  if (state.category === 'question') state.questionUse = 'all';
  persist();
  render();
});
for (const button of document.querySelectorAll('#bank-mode-tabs [data-bank-mode]')) {
  button.addEventListener('click', () => {
    if (!library) return;
    setCategory(button.dataset.bankMode === 'question' ? 'question' : state.libraryCategory);
  });
}
$('#bank-clear-search').addEventListener('click', clearSearch);
$('#bank-reset-search').addEventListener('click', clearSearch);
$('#bank-category-select').addEventListener('change', event => setCategory(event.target.value));
$('#bank-topic-select').addEventListener('change', event => { state.topic = event.target.value; persist(); render(); });
$('#bank-retry').addEventListener('click', loadLibrary);
async function retryQuestion() { resumeOnly=false;
  if (questionBusy) return;
  const refresh = Boolean(questionPack);
  if (questionNeedsReload) {
    if (!await loadLibrary()) return;
    questionNeedsReload = false;
  }
  setCategory('question');
  prepareQuestion({ refresh });
}
$('#question-pack-refresh').addEventListener('click', retryQuestion);
$('#question-pack-retry').addEventListener('click', retryQuestion);
$('#question-pack-open').addEventListener('click', () => setCategory('question', { scroll: true }));
for (const [selector, expanded] of [['#bank-expand-all', true], ['#bank-collapse-all', false]]) {
  $(selector).addEventListener('click', () => {
    state.expanded = expanded;
    document.querySelectorAll('#bank-sections .bank-blocks:not([hidden]) details').forEach(details => { details.open = expanded; });
    document.querySelectorAll('#bank-sections .qp-row').forEach(row => setQuestionRowOpen(row, expanded));
    persist();
  });
}
for (const [id, text, expanded] of [['bank-expand-sections', '展开全部分节', true], ['bank-collapse-sections', '收起全部分节', false]]) {
  const button = node('button', 'bank-text-button', text);
  button.id = id;
  button.type = 'button';
  button.addEventListener('click', () => {
    document.querySelectorAll('.bank-section-toggle').forEach(toggle => {
      if ((toggle.getAttribute('aria-expanded') === 'true') !== expanded) toggle.click();
    });
  });
  $('.bank-view-actions').append(button);
}
$('#bank-notebook-link').addEventListener('click', () => { $('#notebook').open = true; });
window.addEventListener('pagehide', () => {
  if (directlyRequested && questionBusy) questionResumePending = true;
  questionSerial++;
  questionController?.abort();
  questionController = null;
  questionBusy = false;
});
window.addEventListener('pageshow', event => {
  if (event.persisted && library) loadLibrary();
});
const questionJump = node('nav', 'qp-jump');
questionJump.setAttribute('aria-label', '本题语言用途');
questionJump.hidden = true;
$('#question-pack-notes').after(questionJump);
$('#prompt-text').addEventListener('prompt:loaded', () => highlightPrompt(state.category === 'question' && !state.query.trim()));
loadLibrary();
