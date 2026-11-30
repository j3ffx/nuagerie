import { describe, expect, it } from 'vitest';
import { activateUpdate, RELOAD_FALLBACK_MS, type ActivateDeps } from './activateUpdate.ts';

function setup(waiting: boolean, state: ServiceWorkerState = 'installed') {
  const sent: unknown[] = [];
  const listeners: (() => void)[] = [];
  const stateListeners: (() => void)[] = [];
  const timers: { callback: () => void; ms: number }[] = [];
  let reloads = 0;
  const worker = {
    state,
    postMessage: (message: unknown) => void sent.push(message),
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'statechange') stateListeners.push(listener);
    },
  };
  const changeState = (next: ServiceWorkerState) => {
    worker.state = next;
    stateListeners.forEach((listener) => listener());
  };
  const deps: ActivateDeps = {
    waiting: waiting ? (worker as unknown as ActivateDeps['waiting']) : null,
    onControllerChange: (listener) => void listeners.push(listener),
    reload: () => void reloads++,
    setTimeout: (callback, ms) => void timers.push({ callback, ms }),
  };
  return { deps, sent, listeners, timers, changeState, reloads: () => reloads };
}

describe('activateUpdate', () => {
  it('asks the waiting version to take over, and reloads once it has', () => {
    const t = setup(true);
    activateUpdate(t.deps);
    expect(t.sent).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(t.reloads()).toBe(0);
    t.listeners.forEach((listener) => listener());
    expect(t.reloads()).toBe(1);
  });

  it('reloads anyway when the browser never says so, and only once', () => {
    const t = setup(true);
    activateUpdate(t.deps);
    expect(t.timers.map((timer) => timer.ms)).toEqual([RELOAD_FALLBACK_MS]);
    t.timers.forEach((timer) => timer.callback());
    t.listeners.forEach((listener) => listener());
    expect(t.reloads()).toBe(1);
  });

  it('waits for a slow takeover instead of reloading into the old version', () => {
    const t = setup(true);
    activateUpdate(t.deps);
    // A phone may need several seconds to start the waiting version.
    expect(RELOAD_FALLBACK_MS).toBeGreaterThanOrEqual(20_000);
    t.changeState('activating');
    expect(t.reloads()).toBe(0);
    t.changeState('activated');
    expect(t.reloads()).toBe(1);
    t.listeners.forEach((listener) => listener());
    expect(t.reloads()).toBe(1);
  });

  it('reloads at once when the waiting version has already taken over', () => {
    const t = setup(true, 'activated');
    activateUpdate(t.deps);
    expect(t.reloads()).toBe(1);
    expect(t.sent).toEqual([]);
  });

  it('reloads at once when nothing is waiting any more', () => {
    const t = setup(false);
    activateUpdate(t.deps);
    expect(t.reloads()).toBe(1);
    expect(t.sent).toEqual([]);
  });
});
