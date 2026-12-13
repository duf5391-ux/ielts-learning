import {FIRST_REVIEW_CONFIG as config, isHotlistKind} from './listening-config.js?v=yj-1213-exam-1';

const HOUR_MS = 3_600_000;

function calendarDayStart(at) {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

function probability(theta) {
  return 1 / (1 + Math.exp(-(theta - config.wordDifficulty)));
}

function nextTier(state) {
  if (state.observations < config.warmupObservations) {
    return config.standardQuota;
  }
  const p = probability(state.theta);
  if (state.tier === config.reducedQuota) {
    return p >= config.recoverFromReducedAt ? config.standardQuota : config.reducedQuota;
  }
  if (state.tier === config.increasedQuota) {
    return p <= config.recoverFromIncreasedAt ? config.standardQuota : config.increasedQuota;
  }
  if (p < config.reduceBelow) {
    return config.reducedQuota;
  }
  if (p > config.increaseAbove) {
    return config.increasedQuota;
  }
  return config.standardQuota;
}

function advanceToDay(state, at) {
  const target = calendarDayStart(at);
  if (state.day === null) {
    state.day = target;
  }
  // Replay idle days too: hysteresis permits only one tier transition per calendar day.
  while (state.day < target) {
    state.tier = nextTier(state);
    const nextDay = new Date(state.day);
    nextDay.setDate(nextDay.getDate() + 1);
    state.day = nextDay.getTime();
  }
}

function compareEvents(left, right) {
  if (left.at !== right.at) {
    return left.at - right.at;
  }
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? -1 : 1;
}

function createWordState() {
  return {
    pretest: null,
    learnedAt: null,
    lastExposureAt: null,
    reviewed: false,
  };
}

function recordExposure(word, event) {
  word.lastExposureAt = event.at;
  const needsLearning = word.pretest === 'wrong' || word.pretest === 'unknown';
  if (needsLearning && word.learnedAt === null) {
    word.learnedAt = event.at;
  }
}

function isCleanObservation(word, event) {
  if (event.independent !== true || event.hinted || !event.questionId) {
    return false;
  }
  // independent certifies playback when the record omits a separate play count.
  if (event.plays !== undefined && !(event.plays > 0)) {
    return false;
  }
  if (event.skipped !== true && typeof event.correct !== 'boolean') {
    return false;
  }
  const lastExposureAt = Number.isFinite(event.lastExposureAt)
    ? Math.max(word.lastExposureAt, event.lastExposureAt)
    : word.lastExposureAt;
  const elapsedHours = (event.at - lastExposureAt) / HOUR_MS;
  return elapsedHours >= config.minimumExposureHours && elapsedHours <= config.maximumExposureHours;
}

// Older recall events lack a kind, but only due reviews recorded a prediction
// and a last-exposure snapshot. A recall can cross midnight while paused.
export function isLearningRecall(event) {
  return event.type === 'spelling' && (event.listeningKind === 'new' ||
    (!event.listeningKind && event.eloModel === 'first-review-v1' && event.independent === false &&
      !('predicted' in event) && !('lastExposureAt' in event)));
}

function recordReview(state, word, event) {
  if (word.learnedAt === null || word.reviewed || event.mode !== 'dictation' || event.round > 0 || isLearningRecall(event)) {
    return;
  }
  if (calendarDayStart(event.at) <= calendarDayStart(word.learnedAt)) {
    return;
  }
  // An ineligible first due submission still consumes the word's single review opportunity.
  word.reviewed = true;
  if (!isCleanObservation(word, event)) {
    return;
  }
  const learningRate = Math.max(config.minimumLearningRate,
    config.initialLearningRate / (1 + config.learningRateDecay * state.observations));
  const outcome = event.skipped === true ? 0 : Number(event.correct);
  state.theta += learningRate * (outcome - probability(state.theta));
  state.observations += 1;
}

function replayEvent(state, event, wordKeyOf) {
  if (isHotlistKind(event.listeningKind)) return;
  if (!['pretest', 'exposure', 'spelling'].includes(event.type)) {
    return;
  }
  const wordKey = wordKeyOf(event.wordId) || event.wordKey;
  if (!wordKey) {
    return;
  }
  if (!state.words.has(wordKey)) {
    state.words.set(wordKey, createWordState());
  }
  const word = state.words.get(wordKey);
  if (event.type === 'pretest') {
    if (word.pretest === null && ['correct', 'wrong', 'unknown'].includes(event.result)) {
      word.pretest = event.result;
    }
  } else if (event.type === 'exposure') {
    recordExposure(word, event);
  } else {
    recordReview(state, word, event);
  }
}

// wordKeyOf supplies normalized spellings; each numeric tier is its default learning quota.
export function replayPacing(history, wordKeyOf, now, includeWords = false) {
  const state = {
    theta: Math.log(config.initialProbability / (1 - config.initialProbability)),
    observations: 0,
    tier: config.standardQuota,
    day: null,
    words: new Map(),
  };
  const events = history
    .filter(event => !event.undone && Number.isFinite(event.at) && event.at <= now)
    .sort(compareEvents);
  for (const event of events) {
    advanceToDay(state, event.at);
    replayEvent(state, event, wordKeyOf);
  }
  advanceToDay(state, now);
  return {
    theta: state.theta,
    p: probability(state.theta),
    observations: state.observations,
    quota: state.tier,
    tier: state.tier,
    ...(includeWords ? {words: state.words} : {}),
  };
}
