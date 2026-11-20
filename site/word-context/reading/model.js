import {sentenceSpans} from '../src/lookup.js';

export const TOPICS = Object.freeze([
  '自然与生态', '环境与气候', '农业与食物', '医学与健康', '心理与认知',
  '教育与成长', '语言与交流', '科技与工程', '城市与交通', '商业与工作',
  '历史与考古', '艺术与文化', '旅行与探索', '社会与生活',
]);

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

