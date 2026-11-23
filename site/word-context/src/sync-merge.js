// Keep the last shared version as a local inverse patch. A keystroke stores its
// former value, and an appended history entry stores the former array length.
export const canonical = value => value && typeof value === 'object'
  ? Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
    : '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  : JSON.stringify(value);
const equal = (a, b) => a === b || canonical(a) === canonical(b);
const keys = (...objects) => new Set(objects.flatMap(object => Object.keys(object || {})));
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);

export function encodeBase(current, base) {
  const edits = [];
  function visit(value, original, path) {
    if (value === original) return;
    if (isRecord(value) && isRecord(original)) {
      for (const key of keys(value, original)) visit(value[key], original[key], [...path, key]);
    } else if (Array.isArray(original) && Array.isArray(value) && original.length <= value.length &&
               original.every((entry, i) => equal(entry, value[i]))) {
      if (original.length !== value.length) edits.push([path, original.length, 'length']);
    } else if (!equal(value, original)) {
      edits.push(original === undefined ? [path] : [path, original]);
    }
  }
  visit(current, base, []);
  return edits;
}

export function restoreBase(current, edits) {
  const base = structuredClone(current);
  for (const [path, value, kind] of edits) {
    if (!path.length || path.some(key => ['__proto__', 'constructor', 'prototype'].includes(key))) throw Error('本机同步记录需要检查');
    const parent = path.slice(0, -1).reduce((object, key) => object[key], base);
    const key = path.at(-1);
    if (kind === 'length') parent[key].length = value;
    else if (value === undefined) delete parent[key];
    else parent[key] = value;
  }
  return base;
}

function hotlistPosition(left, right) {
  const position = s => [Number(s.phase === 'complete'),s.spellingRound,
    Number(s.phase === 'spelling-result'),s.spellingIndex,Number(s.spellingRevealed)];
  const a = position(left), b = position(right), index = a.findIndex((value, i) => value !== b[i]);
  return index < 0 ? 0 : a[index] - b[index];
}

// A disconnected copy can submit a question that was already answered in
// this same run. Keep one graded result for that question and round.
function alignRepeatedAnswers(base, earlier, further) {
  const id = further.session.id;
  const original = new Set(base.history.map(event => event.id));
  const prompt = event => JSON.stringify([event.questionId,event.wordId,event.round]);
  const fresh = event => event.sessionId === id && event.type === 'spelling' && event.questionId && !original.has(event.id);
  const graded = new Map(further.history.filter(fresh).map(event => [prompt(event), event]));
  const progress = {...earlier.progress};
  let changed = false;
  const history = earlier.history.map(event => {
    const saved = fresh(event) && graded.get(prompt(event));
    if (!saved || equal(saved,event)) return event;
    changed = true;
    if (progress[event.wordId]?.lastEventId === event.id && further.progress[event.wordId]?.lastEventId === saved.id)
      progress[event.wordId] = further.progress[event.wordId];
    return saved;
  });
  return changed ? {...earlier,history,progress} : earlier;
}

// Domain records (a word's counters, an answer, or an active session) stay
// intact. Only independent records are combined automatically.
export function mergeStudyState(base, local, cloud, preference = null) {
  let collision = false, backup = null;
  const sameHotlist = local.session?.plan?.listeningKind === 'hotlist' &&
    local.session.id === cloud.session?.id && local.session.id === base.session?.id;
  if (sameHotlist) {
    const order = hotlistPosition(local.session,cloud.session) || local.session.lastActionAt - cloud.session.lastActionAt;
    const earlier = order > 0 ? cloud : local;
    const aligned = alignRepeatedAnswers(base,earlier,order > 0 ? local : cloud);
    if (aligned !== earlier) {
      if (order > 0) {cloud = aligned; backup = 'cloud';}
      else {local = aligned; backup = 'local';}
    }
  }
  function field(before, left, right, concurrent) {
    if (equal(left, right) || equal(right, before)) return left;
    if (equal(left, before)) return right;
    if (concurrent) return concurrent(before, left, right);
    if (preference) {backup = preference === 'local' ? 'cloud' : 'local'; return preference === 'local' ? left : right;}
    collision = true;
  }
  function records(before, left, right, mergeEntry) {
    return Object.fromEntries([...keys(before, left, right)].map(key =>
      [key, field(before?.[key], left?.[key], right?.[key], mergeEntry)]
    ).filter(([,value]) => value !== undefined));
  }
  function membership(before = [], left = [], right = []) {
    const old = new Set(before), a = new Set(left), b = new Set(right);
    return [...new Set([...right, ...left])].filter(id => old.has(id) ? a.has(id) && b.has(id) : true);
  }
  function entries(before, left, right, identify) {
    const index = list => Object.fromEntries(list.map(item => [identify(item), item]));
    if ([before, left, right].some(list => list.some(item => !identify(item)) || new Set(list.map(identify)).size !== list.length)) {
      collision = true; return [];
    }
    return Object.values(records(index(before), index(left), index(right)));
  }
  function session(before, left, right) {
    // A stale tab can finish playing audio or save a draft after another
    // device submitted that prompt. Neither action moves the resume point.
    function cursor(s) {
      if (!s) return null;
      const {lastActionAt, audioHeard, audioPlays, spellingInput, mixedInput, paused, newWordFlow, ...rest} = s;
      if (newWordFlow) {const {input, ...flow} = newWordFlow; rest.newWordFlow = flow;}
      return rest;
    }
    const initialCursor = cursor(before), leftCursor = cursor(left), rightCursor = cursor(right);
    const localMoved = !equal(initialCursor, leftCursor), cloudMoved = !equal(initialCursor, rightCursor);
    const latestLocal = (left?.lastActionAt ?? local.updatedAt) > (right?.lastActionAt ?? cloud.updatedAt);
    if (left && right && !localMoved && !cloudMoved) {
      const active = {...(latestLocal ? left : right)};
      const draft = (o, a, b) => field(o, a, b, () => {
        if (latestLocal ? b : a) backup = latestLocal ? 'cloud' : 'local';
        return latestLocal ? a : b;
      });
      for (const key of ['spellingInput','mixedInput']) {
        if (key in active) active[key] = draft(before?.[key],left[key],right[key]);
      }
      if (active.newWordFlow) active.newWordFlow = {...active.newWordFlow,
        input:draft(before?.newWordFlow?.input,left.newWordFlow.input,right.newWordFlow.input)};
      if ('audioHeard' in active) active.audioHeard = left.audioHeard || right.audioHeard;
      if ('audioPlays' in active) active.audioPlays = Math.max(left.audioPlays || 0,right.audioPlays || 0);
      active.paused = field(before?.paused,left.paused,right.paused);
      return active;
    }
    let useLocal = localMoved !== cloudMoved ? localMoved : latestLocal;
    if (localMoved && cloudMoved && sameHotlist)
      useLocal = (hotlistPosition(left,right) || (latestLocal ? 1 : -1)) > 0;
    const older = useLocal ? right : left;
    if (older && (localMoved === cloudMoved || older.spellingInput || older.mixedInput || older.newWordFlow?.input)) {
      backup = useLocal ? 'cloud' : 'local';
    }
    return useLocal ? left : right;
  }
  const rules = {
    createdAt: (_, a, b) => Math.min(a, b),
    updatedAt: (_, a, b) => Math.max(a, b),
    sequence: (_, a, b) => Math.max(a, b),
    notes: records, progress: records, settings: records, wordBank: records,
    favorites: membership, session,
    history: (o, a, b) => entries(o, a, b, e => e.id).sort((x, y) => x.at - y.at),
    parkedSessions: (o, a, b) => entries(o, a, b, e => e.session.id),
    listening: (o, a, b) => Object.fromEntries([...keys(o, a, b)].map(key =>
      [key, field(o?.[key], a?.[key], b?.[key], ['selectedIds','reviewedIds','imports'].includes(key) ? membership : null)])),
    dailyPlan: (o, a, b) => {
      if (a && b && a.day !== b.day) return a.day > b.day ? a : b;
      if (!a || !b) {collision = true; return;}
      return Object.fromEntries([...keys(o, a, b)].map(key => [key, field(o?.[key], a[key], b[key],
        ['wordIds','beforeIds'].includes(key) ? membership : null)]));
    },
  };
  const merged = Object.fromEntries([...keys(base, local, cloud)].map(key =>
    [key, field(base[key], local[key], cloud[key], rules[key])]
  ).filter(([,value]) => value !== undefined));
  return collision ? null : {state:merged, backup};
}
