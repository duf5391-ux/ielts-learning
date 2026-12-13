export const isHotlistKind = kind => kind === 'hotlist' || kind === 'hotlist-review';

export const FIRST_REVIEW_CONFIG = Object.freeze({
  initialProbability: 0.8,
  wordDifficulty: 0,
  initialLearningRate: 0.6,
  learningRateDecay: 0.05,
  minimumLearningRate: 0.08,
  minimumExposureHours: 12,
  maximumExposureHours: 96,
  warmupObservations: 30,
  reducedQuota: 5,
  standardQuota: 10,
  increasedQuota: 15,
  reduceBelow: 0.68,
  recoverFromReducedAt: 0.72,
  increaseAbove: 0.92,
  recoverFromIncreasedAt: 0.88,
});

export const NEW_WORD_CONFIG = Object.freeze({
  maximumPretests: 20,
  correctStage: 3,
  reviewDelayDays: 1,
  correctDelayDays: 7,
});
