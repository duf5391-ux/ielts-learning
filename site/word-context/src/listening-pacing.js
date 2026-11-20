import {replayPacing} from './first-review-pacing.js';
import {normalizeLookupTerm} from './lookup.js';

export function listeningPacing(state, catalog, now) {
  const terms = new Map(catalog.map(word => [word.id, normalizeLookupTerm(word.term)]));
  const keys = new Map(state.history.filter(event => event.wordKey)
    .map(event => [event.wordId, event.wordKey]));
  return replayPacing(state.history, id => terms.get(id) || keys.get(id) || id, now);
}

export function listeningPacingMetric(state, catalog, now) {
  const pacing = listeningPacing(state, catalog, now);
  const percent = Math.round(pacing.p * 100);
  return `<section class="listen-pacing" aria-label="学习节奏">
    <p>${pacing.observations === 0 ? '首次复习独立拼对率：暂无样本' : `首次复习独立拼对率 <strong>${percent}%</strong> · 样本 ${pacing.observations} 次`}</p>
    <p>当前节奏：每轮最多学习 ${pacing.quota} 个初测需学的新词；实际词数以本轮可练词为准，完成后可以继续学习。</p></section>`;
}
