import {replayPacing} from './first-review-pacing.js?v=yj-1213-exam-1';
import {FIRST_REVIEW_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {normalizeLookupTerm} from './lookup.js?v=yj-1213-exam-1';

export function listeningPacing(state, catalog, now, includeWords = false) {
  const terms = new Map(catalog.map(word => [word.id, normalizeLookupTerm(word.term)]));
  const keys = new Map(state.history.filter(event => event.wordKey)
    .map(event => [event.wordId, event.wordKey]));
  return replayPacing(state.history, id => terms.get(id) || keys.get(id) || id, now, includeWords);
}

// Use the same replay as the quota. Hide the answer across sources during
// the independence window before the first review, keeping earlier feedback.
export function protectedReviewTerms(state, catalog, now, pacing = listeningPacing(state, catalog, now, true)) {
  const cutoff = now + FIRST_REVIEW_CONFIG.minimumExposureHours * 3_600_000;
  const protectedTerms = new Set();
  for (const word of catalog) {
    const p = state.progress[word.id];
    if (!Number.isFinite(p?.dueAt) || p.dueAt > cutoff || p.status === 'familiar') continue;
    const key = normalizeLookupTerm(word.term), progress = pacing.words.get(key);
    if (progress && progress.learnedAt !== null && !progress.reviewed) protectedTerms.add(key);
  }
  return protectedTerms;
}

export function listeningPacingMetric(state, catalog, now, pacing = listeningPacing(state,catalog,now)) {
  const percent = Math.round(pacing.p * 100);
  return `<section class="listen-pacing" aria-label="学习节奏">
    <p>${pacing.observations === 0 ? '首次复习独立拼对率：暂无样本' : `预计首次复习独立拼对率 <strong>${percent}%</strong> · 样本 ${pacing.observations} 次`}</p>
    <p>当前节奏：每轮最多学习 ${pacing.quota} 个初测需学的新词；实际词数以本轮可练词为准，完成后可以继续学习。</p></section>`;
}
