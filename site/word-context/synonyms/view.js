import {initializeAppearance, appearanceControl} from '../src/appearance.js?v=yj-1213-exam-1';

const results = document.querySelector('#results');
const search = document.querySelector('#search');
const categories = document.querySelector('#categories');
const count = document.querySelector('#count');
const expand = document.querySelector('#expand-all');
const params = new URLSearchParams(location.hash.slice(1));
let selected = params.get('section') || 'all';
let query = params.get('q') || '';
let data;
const opened = new Set();
initializeAppearance();
document.querySelector('#appearance').innerHTML = appearanceControl();
search.value = query;

// Render the retained Markdown as text with bold spans. Source HTML stays text.
function inline(node, text) {
  for (const [index, part] of text.split('**').entries()) {
    if (index % 2) { const strong = document.createElement('strong'); strong.textContent = part; node.append(strong); }
    else node.append(document.createTextNode(part));
  }
}

function entryCard(entry) {
  const card = document.createElement('details');
  card.className = 'entry'; card.dataset.entryId = entry.id; card.open = opened.has(entry.id);
  const lines = entry.text.split(/\r?\n/);
  const summary = document.createElement('summary');
  const heading = document.createElement('span'); heading.className = 'entry-heading';
  inline(heading, lines.shift().replace(/^\s*-\s*/, ''));
  summary.append(heading); card.append(summary);
  const body = document.createElement('div'); body.className = 'entry-body';
  for (const line of lines) {
    if (!line.trim() || /^\s*---+\s*$/.test(line)) continue;
    const p = document.createElement('p');
    const text = line.replace(/^\s*-\s*/, '').trim();
    p.className = 'entry-line' + (/^(?:例|例句|教学例句)[:：]/.test(text) ? ' example' : /^(?:出处|来源)[:：]/.test(text) ? ' source' : /^用法[:：]/.test(text) ? ' usage' : /^\s{4,}/.test(line) ? ' indented' : '');
    inline(p, text); body.append(p);
  }
  card.append(body);
  card.addEventListener('toggle', () => {
    if (!card.isConnected) return;
    if (card.open) opened.add(entry.id); else opened.delete(entry.id);
    updateExpandLabel();
  });
  return card;
}

function updateExpandLabel() {
  const cards = [...results.querySelectorAll('.entry')];
  expand.disabled = cards.length === 0;
  expand.textContent = cards.length && cards.every(card => card.open) ? '收起全部用法' : '展开全部用法';
}

function saveView() {
  const next = new URLSearchParams();
  if (selected !== 'all') next.set('section', selected);
  if (query) next.set('q', query);
  history.replaceState(null, '', location.pathname + location.search + (next.size ? '#' + next : ''));
}

function render() {
  if (!data) return;
  categories.replaceChildren();
  for (const item of [{id:'all', title:'全部'}, ...data.sections]) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'category';
    button.textContent = item.title; button.dataset.section = item.id;
    button.setAttribute('aria-pressed', String(selected === item.id));
    button.addEventListener('click', () => {selected = item.id; saveView(); render();});
    categories.append(button);
  }
  const fragment = document.createDocumentFragment();
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  let total = 0;
  for (const section of data.sections) {
    if (selected !== 'all' && selected !== section.id) continue;
    const entries = section.entries.filter(entry => tokens.every(token => `${section.title} ${entry.text}`.toLocaleLowerCase().includes(token)));
    if (!entries.length) continue;
    total += entries.length;
    const wrapper = document.createElement('section'); wrapper.dataset.sectionId = section.id;
    const header = document.createElement('div'); header.className = 'section-heading';
    const h2 = document.createElement('h2'); h2.textContent = section.title;
    const meta = document.createElement('span'); meta.textContent = `${entries.length} 组 · ${section.chapter.replace(/^\d+\.\s*/, '')}`;
    header.append(h2, meta); wrapper.append(header);
    for (const entry of entries) wrapper.append(entryCard(entry));
    fragment.append(wrapper);
  }
  results.replaceChildren(fragment);
  if (!total) {const empty = document.createElement('p'); empty.className = 'notice'; empty.textContent = '暂无匹配表达，试试其他单词或中文。'; results.append(empty);}
  results.setAttribute('aria-busy', 'false');
  count.textContent = query || selected !== 'all' ? `找到 ${total} 组 · 共 ${data.entryCount} 组` : `共 ${data.entryCount} 组同义替换`;
  updateExpandLabel();
}

async function load() {
  results.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(new URL('./data.json', import.meta.url), {cache:'no-cache'});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const next = await response.json();
    if (next.schemaVersion !== 1 || !Array.isArray(next.sections) || next.sections.some(s => !Array.isArray(s.entries))) throw new Error('内容格式待更新');
    data = next;
    if (!data.sections.some(s => s.id === selected)) selected = 'all';
    document.querySelector('#source-note').textContent = '来源：雅思写作语料库 · 动词替换 / 形容词、副词、名词替换。每组保留原文用法与例句。';
    render();
  } catch {
    results.replaceChildren(); results.setAttribute('aria-busy', 'false');
    const message = document.createElement('p'); message.className = 'notice'; message.textContent = '同义替换加载暂时中断，请重试。';
    const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'retry'; retry.textContent = '重新加载'; retry.addEventListener('click', load);
    results.append(message, retry); count.textContent = '等待加载';
  }
}
search.addEventListener('input', () => {query = search.value; saveView(); render();});
expand.addEventListener('click', () => {
  const cards = [...results.querySelectorAll('.entry')];
  const shouldOpen = !cards.every(card => card.open);
  for (const card of cards) {card.open = shouldOpen; if (shouldOpen) opened.add(card.dataset.entryId); else opened.delete(card.dataset.entryId);}
  updateExpandLabel();
});
load();
