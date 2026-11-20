import {writingFetch,writingStorage,signedIn,hasWritingJob} from '../transport.js';
const KEY = 'writing-workbench:v1';
const workspaceKeys = new WeakMap();
const LEGACY_UNIT = '2072956240561504258';
const isLegacy = id => !id || id === 'local-income-equality' || id === LEGACY_UNIT;
const workspaceKey = id => isLegacy(id) ? KEY : `writing-workbench:unit:${id}:v1`;
export const taskDefinitions = {
  task1: { id: 'custom-task1', type: 'task1', part: 1, title: '小作文', minutes: 20, minimumWords: 150, instruction: 'You should spend about 20 minutes on this task. Write at least 150 words.', intro: 'Describe the information in the task below:', guidance: 'Summarise the information by selecting and reporting the main features, and make comparisons where relevant.' },
  task2: { id: 'custom-task2', type: 'task2', part: 2, title: '大作文', minutes: 40, minimumWords: 250, instruction: 'You should spend about 40 minutes on this task. Write at least 250 words.', intro: 'Write about the following topic:', guidance: 'Give reasons for your answer and include any relevant examples from your own knowledge or experience.' }
};

export function createDraft(type) {
  const task = taskDefinitions[type];
  return { id: task.id, taskType: type, prompt: '', answer: '', notes: '', figure: null, updatedAt: null, timer: { mode: 'untimed', remainingSeconds: task.minutes * 60, deadline: null, running: false } };
}

export function loadWorkspace(unitId) {
  let stored = null;
  let error = null;
  try { stored = JSON.parse(writingStorage.getItem(workspaceKey(unitId)) || 'null'); } catch { error = '本地记录读取遇到问题，当前内容仍可导出保存。'; }
  const result = { version: 1, activeTask: 'task2', fontSize: 18, drafts: { task1: createDraft('task1'), task2: createDraft('task2') } };
  if (stored?.version === 1) {
    if (taskDefinitions[stored.activeTask]) result.activeTask = stored.activeTask;
    if ([16, 18, 20, 22].includes(stored.fontSize)) result.fontSize = stored.fontSize;
    for (const type of Object.keys(taskDefinitions)) {
      const saved = stored.drafts?.[type];
      if (!saved || typeof saved !== 'object') continue;
      for (const key of ['prompt', 'answer', 'notes']) if (typeof saved[key] === 'string') result.drafts[type][key] = saved[key];
      if (typeof saved.updatedAt === 'string') result.drafts[type].updatedAt = saved.updatedAt;
      result.drafts[type].exactStarted = saved.exactStarted === true;
      for (const key of ['anchorNotes', 'highlights']) {
        result.drafts[type][key] = Array.isArray(saved[key]) ? saved[key].filter(value => value && typeof value === 'object') : [];
      }
      if (typeof saved.figure === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(saved.figure)) result.drafts[type].figure = saved.figure;
      if (saved.timer && ['timed', 'untimed'].includes(saved.timer.mode)) {
        result.drafts[type].timer = {
          mode: saved.timer.mode,
          remainingSeconds: Number.isFinite(saved.timer.remainingSeconds) ? saved.timer.remainingSeconds : taskDefinitions[type].minutes * 60,
          deadline: Number.isFinite(saved.timer.deadline) ? saved.timer.deadline : null,
          elapsedSeconds: Number.isFinite(saved.timer.elapsedSeconds) ? saved.timer.elapsedSeconds : 0,
          activeSince: Number.isFinite(saved.timer.activeSince) ? saved.timer.activeSince : null,
          running: saved.timer.running === true && Number.isFinite(saved.timer.deadline)
        };
      }
    }
  }
  workspaceKeys.set(result, workspaceKey(unitId));
  return { workspace: result, error };
}

export function saveWorkspace(workspace) { writingStorage.setItem(workspaceKeys.get(workspace) || KEY, JSON.stringify(workspace)); }
export function readAttempt(unitId) {
  try {
    const key = isLegacy(unitId) ? 'writing-workbench:last-attempt' : `writing-workbench:unit:${unitId}:last-attempt`;
    const attempt = JSON.parse(writingStorage.getItem(key) || 'null');
    if (!attempt) return null;
    if (isLegacy(unitId) && isLegacy(attempt.taskId)) return { ...attempt, taskId: unitId || attempt.taskId, unit: { ...attempt.unit, id: unitId || attempt.unit?.id } };
    return attempt.taskId === unitId ? attempt : null;
  } catch { return null; }
}
export function saveAttempt(attempt) {
  const key = isLegacy(attempt.taskId) ? 'writing-workbench:last-attempt' : `writing-workbench:unit:${attempt.taskId}:last-attempt`;
  writingStorage.setItem(key, JSON.stringify(attempt));
}
export function wordCount(text) { return (text.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length; }
export function remainingSeconds(timer) { return timer.running && timer.deadline ? Math.ceil((timer.deadline - Date.now()) / 1000) : timer.remainingSeconds; }
export function formatTime(seconds) { const value = Math.abs(seconds); return `${seconds < 0 ? '+' : ''}${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
