export function hasListeningStudy(progress) {
  return progress?.spellingAttempts > 0 || Number.isFinite(progress?.introducedAt);
}

export function availableListeningWord(progress, now) {
  return progress?.status !== 'familiar' &&
    (!hasListeningStudy(progress) || Number.isFinite(progress?.dueAt) && progress.dueAt <= now);
}
