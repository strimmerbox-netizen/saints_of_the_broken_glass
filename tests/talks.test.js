// When Grisaille's talks play (src/sim/talks.js).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as R from '../src/sim/run.js';
import { TALKS, nextTalk, talkDone, lineText } from '../src/sim/talks.js';

beforeEach(() =>
{
    const m = new Map();
    globalThis.localStorage = { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
    R.useSlot(1);
});
afterEach(() => { delete globalThis.localStorage; });

// What she says on the way into the next run, read to the end.
function visit ()
{
    const t = nextTalk(R.meta());
    if (t) { R.updateMeta(m => talkDone(m, t.id)); }
    return t && t.id;
}
let seed = 1;
function endRun (result) { const run = R.newRun(seed++, 'shardcast'); R.save(run); run.result = result; R.settle(run); }

describe('which talk plays', () =>
{
    it('opens with the first talk, once', () =>
    {
        expect(visit()).toBe('start');
        expect(visit()).toBe(null);
    });

    it('plays one talk for each finished run, and none for backing out and in again', () =>
    {
        visit();
        R.updateMeta(m => { m.saints.aurel = true; });
        endRun('shattered');
        expect(visit()).toBe('death');
        expect(visit()).toBe(null);
        endRun('shattered');
        expect(visit()).toBe('windows');
        endRun('shattered');
        expect(visit()).toBe(null);
    });

    it('talks about a win right after it, ahead of anything else waiting', () =>
    {
        visit();
        endRun('shattered');
        visit();
        R.updateMeta(m => { m.saints.aurel = true; });
        endRun('won');
        expect(visit()).toBe('carillon');
        endRun('shattered');
        expect(visit()).toBe('windows');
    });

    it('does not talk about a first death after a win', () =>
    {
        visit();
        endRun('won');
        expect(visit()).toBe('carillon');
        endRun('won');
        expect(visit()).toBe(null);
        endRun('shattered');
        expect(visit()).toBe('death');
    });

    it('keeps the windows talk until Aurel has been met', () =>
    {
        visit(); endRun('shattered'); visit(); endRun('shattered');
        expect(visit()).toBe(null);
    });

    it('works with a save from before she could talk', () =>
    {
        localStorage.setItem('grisaille-save-1', JSON.stringify({ v: 2, meta: { runs: 9, wins: 2, bestDepth: 9, playMs: 0, saints: { aurel: true, cendre: true }, last: 0 }, run: null }));
        expect(visit()).toBe('start');
        expect(visit()).toBe(null);
        endRun('shattered');
        expect(R.meta().deaths).toBe(1);
        expect(visit()).toBe('death');
    });
});

it('only brings up Cendre if he has met her', () =>
{
    const l = TALKS.find(t => t.id === 'carillon').lines[0];
    expect(lineText(l, { saints: {} })).not.toMatch(/Cendre/);
    expect(lineText(l, { saints: { cendre: true } })).toMatch(/Cendre/);
});
