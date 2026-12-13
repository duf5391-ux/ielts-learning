import {checkReadingKey} from './exam.js?v=yj-1213-exam-1';
import {createApp, createNode as h, ref, watch, nextTick, onMounted} from './renderer/index-touFg3Uy.js';
import {U as UnifiedLayout} from './renderer/UnifiedLayout-Cs_X53eV.js';
import {T as TextPanel} from './renderer/TextPanel-CrX6bIZB.js';
import {e as questionData, Q as QuestionPanel} from './renderer/examDataService-BtCJRleA.js';
import {E as ExamHeader, P as PauseOverlay, m as NotePanel, o as TimerSetup} from './renderer/useExamTimerLifecycle-hzBFzOTc.js';
import {P as PartHeader, T as TextSelection} from './renderer/TextSelection--pjPfLm2.js';
import ReadingFooter from './renderer/reading-footer.js';

const button = (label, action, attrs = {}) => h('button', {type:'button', onClick:action, ...attrs}, label);
function plain(html) {
  const fragment = document.createElement('template');
  fragment.innerHTML = html || '';
  return fragment.content.textContent.trim();
}

function checkAnswers(paper, answers, selfChecks) {
  const local = checkReadingKey(paper, answers);
  const byNumber = new Map(local.map(row => [row.number, row]));
  const rows = paper.numbers ? local : paper.parts[0].groups.flatMap(group => group.questions.map(q => {
    const row = byNumber.get(String(q.qNumber));
    const {number, value} = row;
    const mark = selfChecks[number];
    const options = q.options?.length ? q.options : group.options?.length ? group.options : group.questions[0].options;
    function describe(code) {
      const label = options?.find(o => o.optionNum === code);
      const option = plain(label?.optionContent || label?.option);
      return option && option !== code ? code + ' · ' + option : code;
    }
    const correct = !value ? null : row.expected ? row.correct :
      mark?.answer === value ? mark.correct : null;
    const notes = (q.analyses || []).map(a => plain(a.content)).filter(Boolean);
    if (!notes.length && q.analysisText) notes.push(plain(q.analysisText));
    return {number, correct, expected:describe(row.expected), value:describe(value), notes, prompt:plain(q.question),
      source:paper.references?.[number]};
  }));
  const done = rows.filter(r => r.value).length;
  const yes = rows.filter(r => r.correct === true).length;
  const no = rows.filter(r => r.correct === false).length;
  const pending = done - yes - no;
  const summary = `${yes} 对 · ${no} 错` + (pending ? ` · ${pending} 待核对` : '') + ` · ${rows.length - done} 未答`;
  function rate(row, correct) {
    if (row.correct === correct) delete selfChecks[row.number];
    else selfChecks[row.number] = {answer:answers[row.number].trim(), correct};
  }
  return h('section', {class:'answer-review'}, [
    h('h2', paper.numbers || !paper.key ? '作答核对' : '本地批改'),
    h('p', {class:'review-count'}, summary),
    ...rows.map(row => h('article', [
      h('strong', '第 ' + row.number + ' 题'),
      row.correct != null && h('span', {class:row.correct ? 'answer-right' : 'answer-wrong'}, row.correct ? '正确' : '错误'),
      row.prompt && h('p', row.prompt),
      h('p', {class:'answer-value'}, '你的作答　' + (row.value || '未答')),
      row.expected && h('p', '参考答案　' + row.expected),
      !paper.numbers && h('details', [h('summary', '原题解析'), ...row.notes.map(text => h('p', text)),
        row.source && h('a', {href:row.source, target:'_blank', rel:'noopener noreferrer'}, '鸭圈同题参考'),
        !row.expected && row.value && h('div', {class:'self-check'}, ['自评', ...[true,false].map(v =>
          button(v ? '对' : '错', () => rate(row,v), {'aria-pressed':row.correct === v}))])])
    ]))
  ]);
}


function readingExam(article, paper, draft, exit) {
  const state = draft.state;
  const cambridge = article.group === 'cambridge';
  const part = cambridge ? {id:article.id, partNum:'Part ' + paper.part} : paper.parts[0];
  if (!cambridge) questionData.setRuntimeData(paper, paper.id);
  const numbers = cambridge ? paper.numbers : questionData.getPartQuestionNumbers(part.id);
  const formatted = cambridge ? numbers.map(n => ({display:n, value:n, type:'single'})) :
    questionData.getPartFormattedQuestionNumbers(part.id);
  const navigation = [{id:part.id, label:part.partNum, questionNumbers:numbers, formattedQuestionNumbers:formatted}];
  const articleText = cambridge ? null :
    typeof part.articleJson === 'string' ? JSON.parse(part.articleJson) : part.articleJson;

  const selfChecks = ref(state.selfChecks);
  const answers = ref(state.answers), bookmarks = ref(state.bookmarks), annotations = ref(state.annotations);
  const active = ref(formatted.find(q => String(q.value) === state.number ||
    q.qNumbers?.some(n => String(n) === state.number))?.value ?? formatted[0].value);
  const scroll = ref(false), questionsOpen = ref(state.questionsOpen);
  const notes = ref(false), selection = ref(null), showMarks = ref(true);
  const review = ref(state.submitted), paused = ref(false), setup = ref(false);
  const clock = ref(''), overtime = ref(false);
  const left = () => document.querySelector('.karaoke-transcript, .book-text');
  const right = () => document.querySelector('.unified-right__content');
  let start = performance.now();
  function tick() {
    const now = performance.now();
    const previous = state.elapsed;
    if (start !== null) state.elapsed += now - start;
    start = document.hidden || paused.value || setup.value || review.value ? null : now;
    const seconds = Math.floor(state.elapsed / 1000) - state.minutes * 60;
    const duration = Math.abs(seconds);
    overtime.value = state.minutes > 0 && seconds > 0;
    clock.value = (overtime.value ? '+' : '') + Math.floor(duration / 60) + ':' + String(duration % 60).padStart(2,'0');
    const end = state.minutes * 60000;
    if (previous < end && state.elapsed >= end && !document.hidden && !review.value) {
      start = null;
      if (confirm('计时结束。现在交卷核对吗？')) toggleReview(true, true);
      else start = performance.now();
    }
  }
  function save() {
    draft.save({...state, answers:answers.value, bookmarks:bookmarks.value, annotations:annotations.value,
      number:String(active.value), questionsOpen:questionsOpen.value, submitted:review.value});
  }
  function flush() { tick(); save(); }
  watch([answers, bookmarks, annotations, selfChecks], save, {deep:true, flush:'sync'});
  function activate(question) {
    active.value = question?.qNumber ?? question;
  }
  function bookmark(question) {
    const n = question?.qNumber ?? question;
    bookmarks.value[n] = !bookmarks.value[n];
  }
  // Touch screens need a way to fill the original drag targets without a mouse.
  function chooseMatch(event) {
    if (cambridge || review.value || !matchMedia('(pointer: coarse), (max-width:800px)').matches) return;
    const n = event.target.closest('.dropzone')?.dataset.qnumber;
    if (!n || window.getSelection()?.toString().trim()) return;
    const group = part.groups.find(g => g.type === 'matching' && g.questions.some(q => String(q.qNumber) === n));
    if (!group) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'match-picker';
    dialog.setAttribute('aria-label', '第 ' + n + ' 题');
    function add(label, value, disabled = false) {
      const item = document.createElement('button');
      item.textContent = label;
      item.disabled = disabled;
      if (value && answers.value[n] === value) item.setAttribute('aria-pressed','true');
      item.onclick = () => {
        if (value != null) answers.value = {...answers.value, [n]:value};
        dialog.close();
      };
      dialog.append(item);
    }
    add('第 ' + n + ' 题　关闭');
    for (const o of group.options) {
      const used = group.nb !== 1 && group.questions.some(q => String(q.qNumber) !== n && answers.value[q.qNumber] === o.optionNum);
      add(o.optionNum + '　' + plain(o.optionContent || o.option), o.optionNum, used);
    }
    if (answers.value[n]) add('清除选择', '');
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  }
  function switchPane(visible) {
    questionsOpen.value = visible;
    nextTick(() => {
      if (left()?.clientHeight) left().scrollTop = state.left;
      if (right()?.clientHeight) right().scrollTop = review.value ? 0 : state.right;
    });
    save();
  }
  async function jump(n) {
    scroll.value = false;
    active.value = n;
    switchPane(true);
    await nextTick();
    if (cambridge) {
      const input = document.querySelector('[data-number="' + n + '"]');
      input?.scrollIntoView({block:'center'});
      input?.focus({preventScroll:true});
    } else scroll.value = true;
  }
  function bookQuestions() {
    return h('section', {class:'question-panel book-questions', key:'book-questions',
      onVnodeMounted({el}) {
        el.innerHTML = paper.html;
        for (const input of el.querySelectorAll('[data-number]')) {
          const n = input.dataset.number;
          input.value = answers.value[n] || '';
          input.setAttribute('aria-label', '第 ' + n + ' 题');
          input.addEventListener('focus', () => { active.value = n; });
          const update = () => { answers.value[n] = input.value; };
          input.addEventListener('input', update);
          input.addEventListener('change', update);
        }
      }
    });
  }
  function passage() {
    if (cambridge) return h('section', {class:'book-text', 'data-highlight-root':'text-body',
      onVnodeMounted({el}) {
        el.innerHTML = article.html;
        if (!el.querySelector('h3,h4')) el.prepend(Object.assign(document.createElement('h3'),{textContent:article.title}));
        for (const image of el.querySelectorAll('img')) {
          image.src = new URL('../' + image.getAttribute('src'), location.href).href;
        }
      }
    });
    return h(TextPanel, {textData:articleText, mode:'reading-exam', title:part.title || article.title,
      currentPartKey:part.id, showUserHighlights:true, hasTranslations:false});
  }
  function questions() {
    if (review.value) return checkAnswers(paper, answers.value, selfChecks.value);
    if (cambridge) return bookQuestions();
    return h(QuestionPanel, {groups:part.groups, modelValue:answers.value, activeQuestion:active.value,
      bookmarks:bookmarks.value, shouldScroll:scroll.value, partKey:part.id,
      reviewMode:false, showCorrectAnswers:false, onActivate:activate, onBookmark:bookmark,
      onScrollDone:() => { scroll.value = false; },
      'onUpdate:modelValue':value => { answers.value = value; }});
  }

  async function restoreMarks() {
    await nextTick();
    if (!selection.value) return;
    for (const [area, selector] of [['text','[data-highlight-root="text-content"],[data-highlight-root="text-body"]'], ['question','.question-panel']]) {
      const node = document.querySelector(selector);
      if (!node) continue;
      selection.value.clearRenderedHighlights(node);
      if (showMarks.value) selection.value.restoreHighlights(annotations.value.filter(a => a.rangeInfo?.area === area), node);
    }
  }
  function annotate(event, type) {
    if (review.value || !['text','question'].includes(event?.rangeInfo?.area)) return;
    const id = event.highlightId || crypto.randomUUID();
    annotations.value.push({id, highlightId:id, partId:part.id, partLabel:part.partNum, type,
      rangeInfo:event.rangeInfo, selectedText:event.selectedText, content:''});
    if (type === 'note') notes.value = true;
    showMarks.value = true;
  }
  function removeMark(id) {
    annotations.value = annotations.value.filter(mark => mark.id !== id);
    restoreMarks();
  }
  function toggleReview(on, confirmed = false) {
    if (on && !confirmed) {
      const blank = numbers.filter(n => !String(answers.value[n] || '').trim()).length;
      if (blank && !confirm('还有 ' + blank + ' 题未答，确认交卷？')) return;
    }
    review.value = on;
    notes.value = false;
    switchPane(on || questionsOpen.value);
    flush();
    nextTick(() => {
      right().scrollTop = on ? 0 : state.right;
      if (!on) restoreMarks();
    });
  }
  onMounted(() => {
    tick();
    setInterval(tick, 500);
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('scroll', e => {
      if (e.target === left() && e.target.clientHeight) state.left = e.target.scrollTop;
      if (e.target === right() && !review.value && e.target.clientHeight) state.right = e.target.scrollTop;
    }, true);
    switchPane(questionsOpen.value);
    restoreMarks();
  });
  const leave = () => { flush(); exit(); };
  const closeSetup = () => { setup.value = false; flush(); };
  const description = part.description || part.partDescription ||
    'You should spend about 20 minutes on Questions ' + numbers[0] + '–' + numbers.at(-1) +
    ', which are based on Reading Passage ' + article.part + ' below.';
  return () => h('main', {class:['app-container', 'app-container--reading-exam',
    cambridge && 'cambridge', questionsOpen.value && 'show-questions']}, [
    h(ExamHeader, {candidateNumber:'Offline',
      timeRemaining:clock.value, timeTone:overtime.value ? 'danger' : 'normal',
      showTimerAction:!review.value, showPauseAction:!review.value,
      pauseActionDisabled:paused.value, onOpenTimerSetup:() => { setup.value = true; flush(); },
      onPauseTimer:() => { paused.value = true; flush(); },
      onToggleSidebar:() => { notes.value = !notes.value; }}),
    h(PartHeader, {partNum:part.partNum, partDescription:description}),
    h('nav', {class:'exam-tabs'}, [
      button('原文', () => switchPane(false), {'aria-pressed':!questionsOpen.value}),
      button(review.value ? '核对' : '题目', () => switchPane(true), {'aria-pressed':questionsOpen.value})
    ]),
    h('div', {class:'main-content', inert:paused.value || setup.value, onClick:chooseMatch}, [
      h(UnifiedLayout, {singleColumn:false, initialRatio:0.5, minLeftWidth:280, minRightWidth:285,
        rightBookmarkSpace:!cambridge && !review.value}, {left:passage, right:questions}),
      h(NotePanel, {isOpen:notes.value, notes:annotations.value.filter(a => a.type === 'note'),
        onClose:() => { notes.value = false; },
        onNoteClick:note => { switchPane(note.rangeInfo.area === 'question'); nextTick(() => selection.value?.scrollToHighlight(note.id)); },
        onToggleVisibility:() => { showMarks.value = !showMarks.value; restoreMarks(); },
        onUpdateNote:(id, content) => { const note = annotations.value.find(a => a.id === id); if (note) note.content = content; },
        onDeleteNote:removeMark})
    ]),
    review.value ? h('footer', {class:'review-actions'}, [
      button('返回作答', () => toggleReview(false)), button('返回目录', leave)
    ]) : h(ReadingFooter, {currentPart:part.id, parts:navigation, pageStatus:'ok', activeQuestion:active.value,
      answers:answers.value, bookmarks:{[part.id]:bookmarks.value}, onQuestionClick:jump, onFinishSection:() => toggleReview(true), onExit:leave}),
    !review.value && h(TextSelection, {ref:selection, onCreateNote:event => annotate(event,'note'),
      onCreateHighlight:event => annotate(event,'highlight'), onDeleteHighlight:removeMark,
      onOpenSidebarForNote:() => { notes.value = true; }}),
    h(PauseOverlay, {visible:paused.value, onResume:() => { paused.value = false; flush(); }}),
    h(TimerSetup, {open:setup.value, channel:'reading', sessionType:'ordinary', defaultMinutes:state.minutes || 20,
      maxMinutes:60, onConfirm:plan => { state.minutes = plan.minutes || 0; state.elapsed = 0; closeSetup(); },
      onCancel:leave, onClose:closeSetup})
  ]);
}

window.startReadingExam = (...params) => createApp({setup:() => readingExam(...params)}).mount('#app');
