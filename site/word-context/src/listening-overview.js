import {NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {hasListeningStudy} from './listening-word-status.js?v=yj-1213-exam-1';

export function listeningEntrySummary(state) {
  const ids = state.listening?.selectedIds || [];
  const studied = ids.filter(id => hasListeningStudy(state.progress[id])).length;
  return `<section class="listening-entry">
    <h2>听力</h2>
    <small>${ids.length?`已练 ${studied} / ${ids.length} 词`:'填空与同义替换'}</small>
    <button class="sr-only" data-action="listening" title="每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项">进入听力</button>
  </section>`;
}
