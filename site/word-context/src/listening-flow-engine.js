import {resolveAuthenticQuestion} from './listening.js?v=yj-1213-exam-1';
import {createNewWordFlow, transitionNewWordFlow} from './new-word-flow.js?v=yj-1213-exam-1';
import {isHotlistKind, NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {listeningPacing} from './listening-pacing.js?v=yj-1213-exam-1';
import {normalizeLookupTerm} from './lookup.js?v=yj-1213-exam-1';

const DAY = 86_400_000;

export function initializeListeningFlow(state, options, at, catalog) {
  const s = state.session;
  if (s.mode !== 'dictation' || !['new', 'review'].includes(options.listeningKind)) return;
  s.flowVersion = 1;
  const due = s.queue.filter(id => Number.isFinite(state.progress[id]?.introducedAt) &&
    state.progress[id]?.dueAt <= at && state.progress[id]?.status !== 'familiar');
  if (options.listeningKind === 'new' && due.length) {
    s.queue = due;
    s.spellingQueue = [...due];
    s.plan.listeningKind = 'review';
    restrictQuestions(s);
  }
  if (s.plan.listeningKind === 'review') {
    s.phase = 'spelling';
    return;
  }
  s.queue = s.queue.filter(id => !Number.isFinite(state.progress[id]?.introducedAt) &&
    state.progress[id]?.status !== 'familiar');
  s.spellingQueue = [...s.queue];
  restrictQuestions(s);
  const ids = s.queue.filter(id => s.plan.listeningQuestions?.[id]);
  if (!ids.length) return;
  s.legacyListeningIds = s.queue.filter(id => !ids.includes(id));
  const source = options.listeningSource;
  if (Array.isArray(source?.affixIds)) {
    s.plan.listeningSource = 'listen-jiufen-affix';
    s.plan.affixIds = [...source.affixIds];
  } else if (['listen-jiufen-start','listen-authentic-start'].includes(source)) {
    s.plan.listeningSource = source;
  }
  const quota = options.quota || listeningPacing(state, options.listeningCatalog || catalog, at).quota;
  s.newWordFlow = createNewWordFlow(ids, quota, at);
  s.spellingQueue = ids;
  s.phase = 'spelling';
}

function restrictQuestions(session) {
  if (!session.plan.listeningQuestions) return;
  session.plan.listeningQuestions = Object.fromEntries(
    Object.entries(session.plan.listeningQuestions).filter(([id]) => session.queue.includes(id)),
  );
}

export function flowEventId(state, type, at) {
  const sequence = String(++state.sequence).padStart(16, '0');
  return `flow-${at.toString(36)}-${sequence}-${type}`;
}

export function appendExposure(state, wordId, at, source) {
  state.history.push({id: flowEventId(state, 'exposure', at),
    type: 'exposure', wordId, at, source});
}

export function spellingObservation(state, word, at, catalog = [word]) {
  const s = state.session;
  if (isHotlistKind(s.plan.listeningKind)) return {
    listeningKind: s.plan.listeningKind, independent: false, plays: s.audioPlays || 0,
    replayCount: Math.max(0, (s.audioPlays || 0) - 1),
  };
  if (s.mode !== 'dictation' || !s.flowVersion || s.plan.listeningKind !== 'review') return {};
  const exposure = state.history.filter(e => e.type === 'exposure' && e.wordId === word.id)
    .sort((a, b) => a.at - b.at).at(-1);
  const pacing = listeningPacing(state, catalog, at);
  return {
    independent: !!s.audioHeard && !s.spellingHinted && s.spellingRound === 0,
    lastExposureAt: exposure?.at ?? null, plays: s.audioPlays || 0,
    predicted: pacing.p, eloModel: 'first-review-v1', wordKey: normalizeLookupTerm(word.term),
  };
}

function recordEvents(state, events, at, helpers, word) {
  for (const item of events) {
    if (item.type === 'familiar' || item.type === 'undo-familiar') continue;
    const entry = {...item, id: helpers.identify(state, item.type, at),
      sessionId: state.session.id, wordKey: normalizeLookupTerm(word.term)};
    if (entry.type === 'recall') {
      recordRecall(state, entry, word);
      continue;
    }
    state.history.push(entry);
    if (entry.type !== 'pretest') continue;
    const correct = entry.result === 'correct';
    const p = {...helpers.newProgress(), ...state.progress[word.id]};
    Object.assign(p, {
      introducedAt: p.introducedAt ?? at, lastStudiedAt: at, lastEventId: entry.id,
      stage: correct ? NEW_WORD_CONFIG.correctStage : 0,
      status: correct ? 'familiar' : 'learning', lastGrade: correct ? 'known' : 'forgot',
      dueAt: correct ? null : at + DAY * NEW_WORD_CONFIG.reviewDelayDays,
    });
    if (correct) Object.assign(p, {familiarAt: at, beforeFamiliar: null});
    state.progress[word.id] = p;
  }
}

function recordRecall(state, entry, word) {
  const s = state.session;
  const result = {...entry, type: 'spelling', listeningKind: 'new', mode: s.mode,
    matched: entry.correct, independent: false, hinted: false, skipped: false, round: 0,
    questionId: s.plan.listeningQuestions[word.id], plays: s.audioPlays || 0,
    eloModel: 'first-review-v1'};
  state.history.push(result);
  s.spellingAttempts.push(structuredClone(result));
  const p = state.progress[word.id];
  p.spellingAttempts++;
  if (result.correct) p.spellingCorrect++;
}

function syncPrompt(state, at, helpers) {
  const s = state.session, flow = s.newWordFlow;
  s.spellingIndex = flow.index;
  s.spellingInput = flow.input;
  s.spellingRevealed = ['teach', 'answer'].includes(flow.phase);
  if (flow.phase !== 'complete') {
    s.phase = 'spelling';
    s.completedAt = null;
    state.history = state.history.filter(event => event.id !== s.summary?.id);
    s.summary = null;
    return;
  }
  if (s.legacyListeningIds.length) {
    s.queue = [...s.legacyListeningIds];
    restrictQuestions(s);
    s.spellingQueue = [...s.queue];
    s.index = 0;
    s.spellingIndex = 0;
    s.phase = 'memory';
    delete s.newWordFlow;
  } else {
    helpers.finish(state, at);
    s.summary.studied = flow.tested;
    s.summary.pretestCorrect = flow.tested - flow.learned;
    s.summary.learned = flow.learned;
    const summary = state.history.find(event => event.id === s.summary.id);
    if (summary) Object.assign(summary, s.summary);
  }
}

export function actListeningFlow(state, action, words, at, helpers) {
  const original = state.session;
  if (!original?.newWordFlow) return null;
  const types = {
    SPELL_INPUT: 'input', SPELL_SUBMIT: 'submit', SPELL_SKIP: 'unknown',
    SPELL_NEXT: 'next', FLOW_SKIP: 'skip', FLOW_UNDO: 'undo',
  };
  if (!types[action.type]) return null;
  if (original.paused || action.sessionId && action.sessionId !== original.id) return state;
  const flow = original.newWordFlow, wordId = flow.wordIds[flow.index];
  if (action.wordId && action.wordId !== wordId) return state;
  const word = words.find(w => w.id === wordId);
  if (!word && action.type !== 'FLOW_UNDO') return state;
  if (['SPELL_SUBMIT', 'SPELL_SKIP'].includes(action.type) &&
      (!original.audioHeard || !resolveAuthenticQuestion(word,
        original.plan.listeningQuestions?.[wordId]))) return state;
  const values = [word?.term, ...(word?.acceptedSpellings || [])];
  const correct = values.some(value => helpers.normalize(value) === helpers.normalize(flow.input));
  const update = transitionNewWordFlow(flow, {
    type: types[action.type], value: action.value, correct,
    questionId: original.plan.listeningQuestions?.[wordId],
  }, at);
  let next = structuredClone(state);
  const familiar = update.events.find(e => ['familiar', 'undo-familiar'].includes(e.type));
  if (familiar) {
    const id = familiar.type === 'familiar' ? wordId : update.state.wordIds[update.state.index];
    next = helpers.familiar(next, id, familiar.type === 'familiar', words, at);
  }
  next.session.newWordFlow = update.state;
  recordEvents(next, update.events, at, helpers, word);
  if (flow.index !== update.state.index) {
    next.session.audioHeard = false;
    next.session.audioPlays = 0;
  }
  syncPrompt(next, at, helpers);
  next.updatedAt = at;
  return next;
}
