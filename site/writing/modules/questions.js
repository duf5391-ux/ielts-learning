import {writingFetch,writingStorage,signedIn,hasWritingJob} from '../transport.js';
export const selectedQuestionId = () => new URLSearchParams(location.search).get('unit') || '';
export const questionDataUrl = () => selectedQuestionId()
  ? '/api/writing/unit?id=' + encodeURIComponent(selectedQuestionId()) : './data/writing-unit.json';
export const questionUrl = (path, id = selectedQuestionId()) => path + (id ? '?unit=' + encodeURIComponent(id) : '');

export async function loadQuestion() {
  const response = await writingFetch(questionDataUrl(), { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || '题目读取遇到问题，请返回目录重试。');
  if (!data.id || !Array.isArray(data.paragraphs)) throw new Error('题目资料格式需要更新。');
  return data;
}

export function appendQuestionImages(container, unit) {
  for (const [index, image] of (unit.images || []).entries()) {
    const src = typeof image === 'string' ? image : image.src;
    if (typeof src !== 'string' || !src.startsWith('/assets/jiufen-writing/')) continue;
    const figure = document.createElement('figure');
    figure.style.margin = '20px 0';
    const link = document.createElement('a');
    link.href = '.'+src; link.target = '_blank'; link.rel = 'noopener'; link.title = '查看原图';
    const img = document.createElement('img');
    img.src = '.'+src; img.alt = image.alt || `${unit.title} — 图表 ${index + 1}`;
    img.style.cssText = 'display:block;max-width:100%;height:auto';
    link.append(img); figure.append(link); container.append(figure);
  }
}
