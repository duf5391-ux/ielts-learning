export const ROUND_SIZE = 8;

export function mixedOrder(cards) {
  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.field)) groups.set(card.field, []);
    groups.get(card.field).push(card.id);
  }
  const order = [];
  const lengths = Array.from(groups.values(), group => group.length);
  for (let row = 0; row < Math.max(0, ...lengths); row++) {
    for (const group of groups.values()) {
      if (row < group.length) order.push(group[row]);
    }
  }
  return order;
}

export function restoreProgress(raw, ids) {
  const allowed = new Set(ids);
  const clean = values => [...new Set(Array.isArray(values) ? values : [])].filter(id => allowed.has(id));
  const saved = raw?.version === 1 ? raw : {};
  const queue = clean(saved.queue).slice(0, ROUND_SIZE);
  const cardId = queue[0];
  const mode = saved.mode === 'review' ? 'review' : saved.mode === 'study' && cardId ? 'study' : 'home';
  return {
    version: 1, mode, queue,
    learned: clean(saved.learned), seen: clean(saved.seen),
    revealed: !!cardId && saved.revealed === cardId ? cardId : null,
    translated: !!cardId && saved.translated === cardId ? cardId : null,
    returnToStudy: !!cardId && saved.returnToStudy === true,
  };
}

export function advanceProgress(previous, action, order, expectedId) {
  const next = restoreProgress(previous, order);
  const id = next.queue[0];
  if (action === 'start') {
    if (!next.queue.length) {
      const known = new Set(next.learned);
      const pending = order.filter(word => !known.has(word));
      const reviewOrder = [...new Set([...next.seen, ...order])];
      next.queue = (pending.length ? pending : reviewOrder).slice(0, ROUND_SIZE);
    }
    next.mode = next.queue.length ? 'study' : 'home';
  } else if (action === 'home') {
    next.mode = 'home';
  } else if (action === 'review') {
    next.returnToStudy = next.mode === 'study';
    next.mode = 'review';
  } else if (action === 'back') {
    next.mode = next.returnToStudy && id ? 'study' : 'home';
  } else if (next.mode === 'study' && id && id === expectedId) {
    if (action === 'reveal') {
      next.revealed = id;
      next.seen = [...next.seen.filter(word => word !== id), id];
    } else if (action === 'translate') {
      next.translated = next.translated === id ? null : id;
    } else if ((action === 'known' || action === 'again') && next.revealed === id) {
      next.queue.shift();
      if (action === 'again') {
        next.learned = next.learned.filter(word => word !== id);
        next.queue.push(id);
      } else if (!next.learned.includes(id)) {
        next.learned.push(id);
      }
      next.revealed = null;
      next.translated = null;
      if (!next.queue.length) next.mode = 'home';
    }
  }
  return next;
}
