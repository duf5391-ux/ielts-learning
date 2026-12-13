import {sentenceSpans, wordTokens, normalizeLookupTerm} from '../src/lookup.js?v=yj-1213-exam-1';

export const TOPICS = Object.freeze([
  '自然与生态', '环境与气候', '农业与食物', '医学与健康', '心理与认知',
  '教育与成长', '语言与交流', '科技与工程', '城市与交通', '商业与工作',
  '历史与考古', '艺术与文化', '旅行与探索', '社会与生活',
]);

export function readingDirectory(route) {
  const match = /^reading(\/exam)?(?:\/(high-frequency|jiufen|cambridge)(?:\/([123]))?)?$/.exec(route);
  return match ? {exam:!!match[1], source:match[2] || 'high-frequency', part:Number(match[3] || 1)} : null;
}

// Include empty topics and preserve the taxonomy's order.
export function groupByTopic(catalog) {
  return TOPICS.map(topic => ({topic, articles: catalog.filter(article => article.topics.includes(topic))}));
}

// Offsets use the same [start, end) convention as sentenceSpans and text selections.
export function sentenceAround(text, start, end) {
  text = String(text ?? '');
  if (!Number.isInteger(start) || !Number.isInteger(end)
      || start < 0 || end < start || end > text.length) return '';
  return sentenceSpans(text).find(span => start >= span.start && start < span.end && end <= span.end)?.text || '';
}

// The question viewer and reading library can differ in punctuation and
// paragraph labels. Only use an unambiguous text match within the same paper.
const comparable = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
export function jiufenArticle(articles, id, title) {
  const exact = articles.find(a => a.id === id && /^jf-\d+$/.test(a.id));
  if (exact || !title) return exact;
  const key = comparable(title);
  const matches = articles.filter(a => a.id.startsWith('jf-') && comparable(a.title) === key);
  return matches.length === 1 ? matches[0] : undefined;
}
export function findPassageBlock(texts, context) {
  const key = comparable(context || '');
  if (!key) return -1;
  const blocks = texts.map(comparable);
  const exact = blocks.indexOf(key);
  if (exact !== -1) return exact;
  if (key.length < 16) return -1;
  const matches = blocks.flatMap((block, i) =>
    block.includes(key) || (block.length >= 32 && key.includes(block)) ? [i] : []);
  return matches.length === 1 ? matches[0] : -1;
}
export function jiufenOrigin({form, context, start, title}, article) {
  const term = normalizeLookupTerm(form);
  const hits = wordTokens(context).filter(token => token.form === term);
  const hit = hits.find(t => t.start === start) || hits[0];
  if (!hit) return null;
  const sentence = sentenceAround(context, hit.start, hit.end) || context.trim();
  if (sentence.length > 4000) return null;
  const offset = hit.start - context.lastIndexOf(sentence, hit.start);
  const label = article?.title || title || '阅读题面';
  // Distinguish separate examples of one word, and deduplicate a repeated mark.
  let hash = 0;
  for (const char of sentence) hash = (Math.imul(hash,31) + char.charCodeAt(0)) >>> 0;
  return {paragraphId:`dddd-${article?.id || 'question'}-${hash}`, start:offset,
    end:offset + hit.text.length, text:hit.text, context:sentence,
    sourceLabel:`九分 · ${label}`.slice(0,500),
    ...(article ? {articleId:article.id, sourceRoute:`#reading/${article.id}`} : {})};
}

