import {NEW_WORD_CONFIG} from './listening-config.js';
import {hasListeningStudy} from './listening-word-status.js';

export function listeningEntrySummary(state) {
  const ids = state.listening?.selectedIds || [];
  const studied = ids.filter(id => hasListeningStudy(state.progress[id])).length;
  return `<section class="listening-entry"><div class="path-heading">
    <div><h2>听力必会单词</h2><p>听原句初测，再学需要记住的词。</p></div></div>
    <div class="path-metrics"><div><strong>${studied} / ${ids.length}</strong>
      <span>已作答 / 已选词语</span></div></div>
    <div class="path-actions"><button class="button" data-action="listening">进入听力必会单词</button>
    </div><p>每轮初测上限 ${NEW_WORD_CONFIG.maximumPretests} 项，实际词数见练习按钮；到期词优先复习。</p></section>`;
}

export function refreshListeningCopy(page) {
  return page.replaceAll('记一遍，再听写', '听原句初测，再按需学习')
    .replaceAll('先看拼写，再听原句，最后检查答案。', '先听原句初测，拼错后立即学习并回忆一次。')
    .replaceAll('先记住拼写，再听音写出来。', '先听原句初测，拼错后立即学习并回忆一次。')
    .replaceAll('记拼写</li>', '先初测</li>')
    .replaceAll('记一遍</li>', '先初测</li>')
    .replace(/<details class="listen-round-preview">[\s\S]*?<\/details>/g,
      '<p class="subtle">本轮词数见上方，作答后查看词语。</p>')
    .replace(/<p class="listen-corpus-terms"[^>]*>[\s\S]*?<\/p>/g,
      '<p>可练词数见上方，作答后查看词语。</p>')
    .replace(/本轮：<span lang="en">[\s\S]*?<\/span>/g, '本轮数量见练习按钮');
}
