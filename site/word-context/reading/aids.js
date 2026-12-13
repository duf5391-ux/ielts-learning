import {sentenceSpans} from '../src/lookup.js?v=yj-1213-exam-1';

// Keep headings, footnotes and the final unpunctuated fragment alongside complete sentences.
export function translationParts(text) {
  const parts = [];
  let offset = 0;
  for (const span of sentenceSpans(text)) {
    const prefix = text.slice(offset, span.start).trim();
    if (prefix) parts.push(prefix);
    parts.push(span.text);
    offset = span.end;
  }
  const tail = text.slice(offset).trim();
  if (tail) parts.push(tail);
  return parts;
}

const translationPacks = new Map();

async function loadArticleEntries(articleId) {
  if (typeof articleId !== 'string' || !/^[\w-]+$/.test(articleId)) return null;
  if (!translationPacks.has(articleId)) {
    const url = new URL('./data/translations/' + articleId + '.json', import.meta.url);
    const pending = fetch(url).then(async response => {
      if (!response.ok) throw new Error('暂时无法加载文章译文。');
      const pack = await response.json();
      if (pack.articleId !== articleId || !pack.entries) throw new Error('文章译文版本不匹配。');
      return pack.entries;
    }).catch(() => {
      translationPacks.delete(articleId);
      return null;
    });
    translationPacks.set(articleId, pending);
  }
  return translationPacks.get(articleId);
}

export async function lookupArticleTranslation(articleId, text) {
  const source = text?.trim();
  if (!source) return null;
  const entries = await loadArticleEntries(articleId);
  if (!entries) return null;
  if (Object.hasOwn(entries, source)) return entries[source];
  const parts = translationParts(source);
  if (!parts.length || !parts.every(part => Object.hasOwn(entries, part))) return null;
  const rows = parts.map(part => entries[part]);
  return {zh: rows.map(row => row.zh).join(''), kind: rows.some(row => row.kind === 'machine') ? 'machine' : 'reviewed',
    provider: [...new Set(rows.map(row => row.provider))].join('、')};
}

// Pure reading-aid values and range logic. Paragraph offsets use UTF-16 [start, end).
export const FONT_SIZES = Object.freeze([
  {value: 'standard', label: '标准'}, {value: 'large', label: '大'}, {value: 'larger', label: '更大'},
]);

export function storageKey(owner, articleId) {
  if (typeof owner !== 'string' || !owner || typeof articleId !== 'string' || !articleId) return null;
  return `reading:aids:v1:${encodeURIComponent(owner)}:${encodeURIComponent(articleId)}`;
}

export function selectionSegments(paragraphs, start, end) {
  const valid = point => point && Number.isInteger(point.paragraph) && Number.isInteger(point.offset)
    && point.paragraph >= 0 && point.paragraph < paragraphs.length
    && point.offset >= 0 && point.offset <= paragraphs[point.paragraph].length;
  if (!valid(start) || !valid(end)) return [];
  if (start.paragraph > end.paragraph || (start.paragraph === end.paragraph && start.offset > end.offset)) {
    [start, end] = [end, start];
  }
  const segments = [];
  for (let paragraph = start.paragraph; paragraph <= end.paragraph; paragraph++) {
    const from = paragraph === start.paragraph ? start.offset : 0;
    const to = paragraph === end.paragraph ? end.offset : paragraphs[paragraph].length;
    const quote = paragraphs[paragraph].slice(from, to);
    if (quote.trim()) segments.push({paragraph, start: from, end: to, quote});
  }
  return segments;
}

export function validAnnotation(annotation, paragraphs) {
  return !!annotation && typeof annotation.id === 'string' && !!annotation.id
    && ['highlight', 'note'].includes(annotation.kind)
    && typeof annotation.note === 'string' && annotation.note.length <= 500
    && Array.isArray(annotation.segments) && annotation.segments.length > 0
    && annotation.segments.every(segment => Number.isInteger(segment?.paragraph)
      && typeof paragraphs[segment.paragraph] === 'string'
      && Number.isInteger(segment.start) && Number.isInteger(segment.end)
      && segment.start >= 0 && segment.end > segment.start
      && segment.end <= paragraphs[segment.paragraph].length
      && typeof segment.quote === 'string' && !!segment.quote.trim()
      && paragraphs[segment.paragraph].slice(segment.start, segment.end) === segment.quote);
}

export function restoreAids(raw, paragraphs) {
  let saved;
  try { saved = JSON.parse(raw); } catch { /* Start with page-local defaults. */ }
  const state = {version: 1, fontSize: 'standard', annotations: []};
  if (saved?.version !== 1) return state;
  if (FONT_SIZES.some(size => size.value === saved.fontSize)) state.fontSize = saved.fontSize;
  const ids = new Set();
  for (const annotation of Array.isArray(saved.annotations) ? saved.annotations : []) {
    if (!validAnnotation(annotation, paragraphs) || ids.has(annotation.id)) continue;
    ids.add(annotation.id);
    state.annotations.push({id: annotation.id, kind: annotation.kind, note: annotation.note,
      segments: annotation.segments.map(({paragraph, start, end, quote}) => ({paragraph, start, end, quote}))});
  }
  return state;
}

// Split overlapping annotations into non-overlapping spans for text-node painting.
export function annotationSlices(annotations, paragraph) {
  const segments = annotations.flatMap(annotation => annotation.segments
    .filter(segment => segment.paragraph === paragraph)
    .map(segment => ({...segment, id: annotation.id, kind: annotation.kind})));
  const bounds = [...new Set(segments.flatMap(segment => [segment.start, segment.end]))].sort((a, b) => a - b);
  const slices = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i], end = bounds[i + 1];
    const active = segments.filter(segment => segment.start <= start && segment.end >= end);
    if (active.length) slices.push({start, end, ids: [...new Set(active.map(segment => segment.id))],
      hasNote: active.some(segment => segment.kind === 'note')});
  }
  return slices;
}

export function translationURL(text) {
  return 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en%7Czh-CN';
}

export function bingURL(text) {
  return 'https://www.bing.com/translator?from=en&to=zh-CN&text=' + encodeURIComponent(text);
}

export function parseTranslation(data) {
  const text = data?.responseData?.translatedText;
  if (data?.quotaFinished || Number(data?.responseStatus) !== 200 || typeof text !== 'string'
      || !text.trim() || /NEXT AVAILABLE IN|USED ALL AVAILABLE FREE/i.test(text)) {
    throw new Error('翻译暂时无法加载。');
  }
  const entities = {amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0'};
  const decoded = text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, code) => {
    if (code[0] !== '#') return entities[code.toLowerCase()];
    const hex = code[1].toLowerCase() === 'x';
    const value = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    return value >= 0 && value <= 0x10ffff ? String.fromCodePoint(value) : all;
  }).trim();
  if (!decoded) throw new Error('翻译暂时无法加载。');
  return decoded;
}
