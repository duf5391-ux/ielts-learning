// Keep the existing per-account draft, including answers from the earlier reading page.
export function restoreExam(paper, raw) {
  let saved;
  try { saved = JSON.parse(raw); } catch { /* Empty draft */ }
  const questions = paper.parts?.[0].groups.flatMap(group => group.questions) || [];
  const numbers = paper.numbers || questions.map(q => String(q.qNumber));
  const answers = {};
  for (const n of numbers) {
    const value = saved?.answers?.[n];
    if (typeof value === 'string' && value.trim() && value.length <= 200) answers[n] = value;
  }
  for (const group of paper.parts?.[0].groups || []) {
    const selected = new Set();
    for (const q of group.questions) {
      const value = answers[q.qNumber];
      if (!value || group.type === 'fill-in-the-blank') continue;
      const options = q.options?.length ? q.options : group.options?.length ? group.options : group.questions[0].options;
      if (!options?.some(o => String(o.optionNum) === value) ||
          (group.type === 'multiple-choice' && selected.has(value))) delete answers[q.qNumber];
      selected.add(value);
    }
  }
  const positive = n => Number.isFinite(n) && n > 0 ? n : 0;
  const active = String(saved?.number || '').split('-');
  const number = active.every(n => numbers.includes(n)) ? String(saved.number) : numbers[0];
  return {answers, number, left:positive(saved?.left), right:positive(saved?.right), elapsed:positive(saved?.elapsed),
    questionsOpen:!!saved?.questionsOpen, submitted:!!saved?.submitted,
    minutes:Number.isInteger(saved?.minutes) && saved.minutes > 0 && saved.minutes <= 60 ? saved.minutes : 0,
    selfChecks:Object.fromEntries(Object.entries(saved?.selfChecks || {}).filter(([n, mark]) =>
      answers[n] && mark?.answer === answers[n].trim() && typeof mark.correct === 'boolean')),
    bookmarks:saved?.bookmarks && typeof saved.bookmarks === 'object' ? saved.bookmarks : {},
    annotations:Array.isArray(saved?.annotations) ? saved.annotations : []};
}

export function examDraft(id, paper, deps) {
  const owner = deps.getAccountSession().user?.owner;
  const key = 'reading:exam:v1:' + encodeURIComponent(owner || 'guest') + ':' + id;
  let storage, raw;
  try {
    storage = owner ? localStorage : sessionStorage;
    raw = storage.getItem(key);
  } catch { /* Storage can be disabled. */ }
  const state = restoreExam(paper, raw);
  let warned = false;
  function save(next) {
    if (warned || deps.getAccountSession().user?.owner !== owner) return;
    try { storage.setItem(key, JSON.stringify(next)); }
    catch {
      warned = true;
      deps.toast('本次作答仅保留在当前页面。');
    }
  }
  return {state, save};
}

// The original exam renderer has its own document, styles and keyboard handling.
export function mountExam(root, article, paper, back, deps) {
  const frame = document.createElement('iframe');
  frame.title = '阅读机考 · ' + article.title;
  frame.src = new URL('./exam.html?v=yj-answer-1', import.meta.url).href;
  const draft = examDraft(article.id, paper, deps);
  const exit = () => { if (root.isConnected) location.hash = back.hash; };
  frame.addEventListener('load', () => {
    if (!frame.isConnected) return;
    try {
      const sheet = frame.contentDocument.documentElement;
      const palette = getComputedStyle(document.documentElement);
      sheet.dataset.style = document.documentElement.dataset.style || 'clear';
      for (const token of ['--sans','--serif','--ink','--muted','--line','--page','--surface','--sidebar',
        '--accent','--accent-soft','--accent-line','--success','--error','--control-radius','--control-line']) {
        const value = palette.getPropertyValue(token);
        if (value) sheet.style.setProperty(token, value);
      }
      frame.contentWindow.startReadingExam(article, paper, draft, exit);
    } catch (error) {
      console.error(error);
      root.classList.remove('reading-exam');
      root.replaceChildren(back, '机考页面暂时无法打开，请刷新重试。');
    }
  }, {once:true});
  root.classList.add('reading-exam');
  root.replaceChildren(frame);
}

// Each choice in an unordered group earns credit once, in any slot.
export function checkReadingKey(paper, answers) {
  const normalize = s => s.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[’‘]/g, "'").toLowerCase();
  const used = new Set();
  const numbers = paper.numbers || paper.parts[0].groups.flatMap(g => g.questions.map(q => String(q.qNumber)));
  return numbers.map(number => {
    const pair = paper.unordered?.find(group => group.includes(number));
    const keys = [...new Set((pair || [number]).flatMap(n => paper.key?.[n] || []))];
    const value = answers[number]?.trim() || '';
    const token = normalize(value);
    const id = pair && pair[0] + ':' + token;
    const correct = value && keys.length ? keys.some(k => normalize(k) === token) && !used.has(id) : null;
    if (pair && correct) used.add(id);
    return {number, value, correct, expected:keys.join(pair ? '、' : ' / ')};
  });
}
