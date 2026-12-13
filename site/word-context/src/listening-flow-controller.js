async function handleFlowAction(api, action) {
    if (!action.startsWith('flow-')) return false;
    const s = api.state().session;
    const owner = api.owner?.();
    if (!s?.newWordFlow) return false;
    if (action === 'flow-continue') {
      api.stopAudio();
      await api.update({type: 'CLOSE_SESSION'});
      if (api.owner?.() === owner) {
        const source = s.plan?.listeningSource;
        if (source === 'listen-jiufen-affix') await api.begin(source, s.plan.affixIds);
        else await api.begin(['listen-jiufen-start','listen-authentic-start'].includes(source) ? source : '');
      }
      return true;
    }
    const types = {
      'flow-submit': 'SPELL_SUBMIT', 'flow-unknown': 'SPELL_SKIP',
      'flow-next': 'SPELL_NEXT', 'flow-skip': 'FLOW_SKIP', 'flow-undo': 'FLOW_UNDO',
    };
    if (!types[action]) return false;
    if (action === 'flow-submit') {
      const input = document.querySelector('#spelling-input');
      await api.update({type: 'SPELL_INPUT', value: input?.value || ''}, true);
    }
    if (api.owner?.() === owner) await api.update({type: types[action], sessionId: s.id});
    return true;
  }


function createExposureRecorder(api) {
  let shown = null;
  return session => {
    const visible = session?.flowVersion && !session.paused &&
      (session.phase === 'memory' || session.spellingRevealed);
    if (!visible) {shown = null; return;}
    const index = session.phase === 'memory' ? session.index : session.spellingIndex;
    const phase = session.newWordFlow?.phase || session.phase;
    const owner = api.owner?.();
    const key = `${owner}:${session.id}:${index}:${phase}`;
    if (shown === key) return;
    shown = key;
    const wordId = session.phase === 'memory' ? session.queue[index] : session.spellingQueue[index];
    queueMicrotask(() => {
      if (api.owner?.() === owner) void api.update({type: 'LISTENING_EXPOSURE',
        sessionId: session.id, wordId}, true);
    });
  };
}

export function createListeningFlowController(api) {
  let scene = null;
  const recordExposure = createExposureRecorder(api);

  function syncAudio() {
    const s = api.state().session;
    recordExposure(s);
    if (!s?.flowVersion || s.phase !== 'spelling') {
      if (scene !== null) api.stopAudio();
      scene = null;
      return;
    }
    if (s.paused || s.spellingRevealed) return;
    const key = `${api.owner?.()}:${s.id}:${s.spellingQueue[s.spellingIndex]}`;
    if (scene === key) return;
    scene = key;
    api.stopAudio();
    queueMicrotask(() => {
      const current = api.state().session;
      if (scene === key && !current?.paused && !api.audioBusy()) void api.playAudio();
    });
  }


  function keyboard(event) {
    const s = api.state().session;
    if (event.isComposing || event.keyCode === 229) return;
    if (!s?.newWordFlow || s.paused || event.key !== 'Enter' || event.repeat) return;
    if (document.querySelector('dialog[open]')) return;
    const phase = s.newWordFlow.phase;
    if (['pretest', 'recall'].includes(phase) &&
        ['BUTTON', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
    if (!['pretest', 'teach', 'recall', 'answer'].includes(phase)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void handleFlowAction(api, ['teach', 'answer'].includes(phase) ? 'flow-next' : 'flow-submit');
  }

  return {syncAudio, handle: action => handleFlowAction(api, action), keyboard};
}
