import {NEW_WORD_CONFIG as config} from './listening-config.js?v=yj-1213-exam-1';

export function createNewWordFlow(wordIds, quota, at) {
  return {
    wordIds: [...wordIds], index: 0, quota, tested: 0, learned: 0,
    phase: wordIds.length ? 'pretest' : 'complete', input: '', startedAt: at,
    undo: null,
  };
}

function event(state, type, at, fields) {
  return {type, wordId: state.wordIds[state.index], at, ...fields};
}

function advance(state, at) {
  state.index += 1;
  state.input = '';
  state.startedAt = at;
  const finished = state.index >= state.wordIds.length || state.learned >= state.quota;
  state.phase = finished || state.tested >= config.maximumPretests ? 'complete' : 'pretest';
}

function pretest(state, action, at) {
  const result = action.type === 'unknown' ? 'unknown' : action.correct ? 'correct' : 'wrong';
  const events = [event(state, 'pretest', at, {
    result, input: state.input, elapsedMs: Math.max(0, at - state.startedAt),
    questionId: action.questionId,
  })];
  state.tested += 1;
  if (result === 'correct') {
    advance(state, at);
  } else {
    state.learned += 1;
    state.phase = 'teach';
    events.push(event(state, 'exposure', at, {source: 'pretest-feedback'}));
  }
  return events;
}

// The caller grades spelling and assigns persistent event identifiers.
export function transitionNewWordFlow(previous, action, at) {
  const state = structuredClone(previous);
  let events = [];
  if (action.type === 'undo' && state.undo) {
    return {state: state.undo, events: [{type: 'undo-familiar', at}]};
  }
  if (['submit', 'unknown', 'next'].includes(action.type)) state.undo = null;
  if (action.type === 'input' && ['pretest', 'recall'].includes(state.phase)) {
    state.input = String(action.value || '').slice(0, 200);
  } else if (state.phase === 'pretest') {
    if (action.type === 'skip') {
      state.undo = {...structuredClone(previous), undo: null};
      events = [event(state, 'familiar', at, {})];
      advance(state, at);
    } else if (action.type === 'unknown' || action.type === 'submit' && state.input.trim()) {
      events = pretest(state, action, at);
    }
  } else if (state.phase === 'teach' && action.type === 'next') {
    state.phase = 'recall';
    state.input = '';
  } else if (state.phase === 'recall' && action.type === 'submit' && state.input.trim()) {
    events = [event(state, 'recall', at, {input: state.input, correct: action.correct})];
    if (action.correct) {
      advance(state, at);
    } else {
      state.phase = 'answer';
      events.push(event(state, 'exposure', at, {source: 'recall-feedback'}));
    }
  } else if (state.phase === 'answer' && action.type === 'next') {
    advance(state, at);
  }
  return {state, events};
}

export function validNewWordFlow(flow, session) {
  const phases = ['pretest', 'teach', 'recall', 'answer', 'complete'];
  if (!flow || !Array.isArray(flow.wordIds) || !phases.includes(flow.phase)) return false;
  if (flow.wordIds.some(id => !session.queue.includes(id)) ||
      new Set(flow.wordIds).size !== flow.wordIds.length) return false;
  if (!Number.isInteger(flow.index) || flow.index < 0 || flow.index > flow.wordIds.length) {
    return false;
  }
  if (!Number.isInteger(flow.tested) || flow.tested < 0 ||
      flow.tested > config.maximumPretests) return false;
  if (!Number.isInteger(flow.learned) || flow.learned < 0 || flow.learned > flow.tested) {
    return false;
  }
  if (!Number.isInteger(flow.quota) || flow.quota < 1 || !Number.isFinite(flow.startedAt) ||
      typeof flow.input !== 'string' || flow.input.length > 200) return false;
  if (flow.phase !== 'complete' && flow.index >= flow.wordIds.length) return false;
  if (flow.undo) {
    const snapshot = {...session, spellingIndex: flow.undo.index};
    if (flow.undo.undo || !validNewWordFlow(flow.undo, snapshot)) return false;
  }
  return session.spellingIndex === flow.index &&
    JSON.stringify(session.spellingQueue) === JSON.stringify(flow.wordIds);
}
