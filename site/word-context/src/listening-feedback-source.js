const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function translationLabel(question) {
  if (!question.translation) return '';
  if (question.translationKind === 'machine') return '机器译文 · 供参考';
  if (question.translationKind === 'reviewed') return '已校订译文';
  return '';
}

function sourceDetails(question) {
  const source = question.source || {};
  const pages = source.pdfPages?.length ? ` · PDF 第 ${source.pdfPages.join('、')} 页` : '';
  const times = Number.isFinite(source.start) && Number.isFinite(source.end)
    ? ` · 原音 ${source.start.toFixed(2)}–${source.end.toFixed(2)} 秒` : '';
  const original = source.originalQuestion ? ` · 原题 Q${source.originalQuestion}` : '';
  return esc(`${source.title || ''}${pages}${times}${original}`);
}

export function listeningSourceText(question) {
  if (!question) return '';
  const before = esc(question.text.slice(0, question.answerStart));
  const answer = esc(question.text.slice(question.answerStart, question.answerEnd));
  const after = esc(question.text.slice(question.answerEnd));
  const label = translationLabel(question);
  return `<section class="listen-source-text"><h2>录音原句</h2>
    <p lang="en">${before}<mark>${answer}</mark>${after}</p>
    <p>${esc(question.translation || '译文待补')}${label
      ? `<br><small class="listen-translation-kind">${label}</small>` : ''}</p>
    <small>${sourceDetails(question)}</small></section>`;
}
