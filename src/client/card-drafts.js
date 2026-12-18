// One in-memory store for the lifetime of this client. Chat, waiting dock and member
// tabs may mount the same card simultaneously, or unmount it during navigation.
export function createCardDrafts({ React }) {
  const entries = new Map();
  const listeners = new Map();
  const revisions = new Map();
  const pending = new Map();
  const key = (sessionId, ...parts) => sessionId ? JSON.stringify([sessionId, ...parts]) : undefined;
  const ledgerKey = (sessionId, card) => key(sessionId, 'ledger', card.id, card.rev);
  const revision = id => revisions.get(id) ?? 0;
  function subscribe(id, fn) {
    if (!id) return () => {};
    const set = listeners.get(id) ?? new Set();
    listeners.set(id, set);
    set.add(fn);
    return () => {
      set.delete(fn);
      if (!set.size) {
        listeners.delete(id);
        if (!entries.has(id) && !pending.has(id)) forget(id);
      }
    };
  }
  function notify(id) {
    for (const fn of listeners.get(id) ?? []) fn();
  }
  function bump(id) {
    revisions.set(id, revision(id) + 1);
    notify(id);
  }
  function forget(id) {
    revisions.delete(id);
  }
  function clear(id) {
    if (!id || !entries.delete(id)) return;
    bump(id);
    if (!listeners.has(id) && !pending.has(id)) forget(id);
  }
  function setPending(id, sessionId, value) {
    if (!id) return false;
    if (value) {
      if (pending.has(id)) return false;
      pending.set(id, sessionId);
    } else {
      if (!pending.delete(id)) return false;
    }
    bump(id);
    if (!listeners.has(id) && !entries.has(id) && !pending.has(id)) forget(id);
    return true;
  }
  function startPending(id, sessionId) {
    return setPending(id, sessionId, true);
  }
  function finishPending(id) {
    return setPending(id, undefined, false);
  }
  function reconcilePending(sessionId, activeIds) {
    for (const [id, owner] of pending) if (owner === sessionId && !activeIds.has(id)) finishPending(id);
  }
  function useRevision(id) {
    const subscribeToId = React.useCallback(fn => subscribe(id, fn), [id]);
    const snapshot = React.useCallback(() => id ? revision(id) : 0, [id]);
    React.useSyncExternalStore(subscribeToId, snapshot, snapshot);
  }
  function usePending(id) {
    useRevision(id);
    return pending.has(id);
  }
  function useField(id, field, initial) {
    const [local, setLocal] = React.useState(initial);
    // Subscribe to a primitive revision. The value itself may come from a fresh initializer
    // after a clear; useSyncExternalStore must not be asked to cache that object for us.
    useRevision(id);
    const fallback = typeof initial === 'function' ? initial() : initial;
    const read = () => {
      if (!id) return local;
      const entry = entries.get(id);
      return entry && Object.hasOwn(entry, field) ? entry[field] : fallback;
    };
    const value = read();
    const write = next => {
      if (!id) return setLocal(next);
      if (pending.has(id)) return;
      const updated = typeof next === 'function' ? next(read()) : next;
      const entry = entries.get(id);
      entries.delete(id);
      entries.set(id, { ...entry, [field]: updated });
      // Bound abandoned drafts without evicting inputs currently shown on screen.
      if (entries.size > 256) {
        for (const old of entries.keys()) if (!listeners.has(old) && !pending.has(old)) { entries.delete(old); forget(old); break; }
      }
      bump(id);
    };
    return [value, write];
  }
  function begin(id) {
    return startPending(id);
  }
  function release(id) {
    return finishPending(id);
  }
  return { key, ledgerKey, useField, usePending, startPending, finishPending, reconcilePending, begin, release, clear };
}
