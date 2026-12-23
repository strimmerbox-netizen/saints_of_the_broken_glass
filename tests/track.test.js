import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameLog, fightRecord, runRecord, runState } from '../src/track/summaries.js';
import { Fight, STEP } from '../src/sim/fight.js';
import { practiceRun } from '../src/sim/practice.js';
import * as R from '../src/sim/run.js';

describe('what a record says', () =>
{
    it('sums up a fight without changing it', () =>
    {
        const run = practiceRun('chapel');
        const f = new Fight(R.fightOptions(run, () => {}));
        for (let i = 0; i < 1200 && !f.over; i++) { f.step(STEP, { mx: 0, my: 0, aim: i / 50, beam: true }); }
        const before = JSON.stringify([ run, f.stats, f.tally ]);
        const r = fightRecord(run, f, 'quit', { input: 'touch' });
        expect(JSON.stringify([ run, f.stats, f.tally ])).toBe(before);
        expect(r).toMatchObject({ result: 'quit', kind: 'fight', room: 'painted', run: 'practice', depth: 3, input: 'touch' });
        expect(r.seconds).toBeGreaterThan(5);
        expect(r.damage_by.beam).toBeGreaterThan(0);
    });
    it('names a run by its seed and says what ended it', () =>
    {
        const run = R.newRun(1234567, 'embers', 'prism');
        expect(runState(run)).toMatchObject({ run: (1234567).toString(36), tool: 'embers', lens: 'prism', depth: 0 });
        expect(runRecord({ ...run, result: 'shattered', lastHitBy: 'Shardling' }).killed_by).toBe('Shardling');
        expect(runRecord({ ...run, result: 'won', lastHitBy: 'Shardling' }).killed_by).toBe(null);
    });
    it('leaves pauses out of the frame times', () =>
    {
        const log = new FrameLog();
        for (const t of [ 0, 16, 32, null, 9000, 9016, 9116 ]) { log.tick(t); }
        expect(log.summary()).toEqual({ fps: 27, slow_frames_pct: 25, worst_frame_ms: 100 });
        expect(new FrameLog().summary().fps).toBe(null);
    });
});

describe('who is recorded', () =>
{
    let store, sent, reply;
    // A fresh page: new modules, the same storage.
    async function open (search, { key = 'phc_test', robot = false } = {})
    {
        vi.resetModules();
        vi.stubEnv('VITE_TRACK_KEY', key);
        vi.stubGlobal('location', { search });
        vi.stubGlobal('navigator', { webdriver: robot });
        const T = await import('../src/track/track.js');
        const code = T.claimTester();
        T.startTracking({ version: '1' });
        T.track('hello', { n: 1 });
        return { ...T, code };
    }
    beforeEach(() =>
    {
        store = new Map(); sent = []; reply = async () => ({ ok: true });
        vi.useFakeTimers();
        vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) });
        vi.stubGlobal('addEventListener', () => {});
        vi.stubGlobal('document', { addEventListener: () => {} });
        vi.stubGlobal('fetch', (url, o) => { sent.push({ url, ...JSON.parse(o.body) }); return reply(); });
        return () => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); };
    });
    const settle = () => vi.advanceTimersByTimeAsync(1);

    it('records nobody without a tester link, a key, or a person', async () =>
    {
        for (const [ search, o ] of [ [ '', {} ], [ '?tester=<b>', {} ], [ '?tester=amber-wren-42', { key: '' } ], [ '?tester=amber-wren-42', { robot: true } ] ])
        {
            store.clear();
            const T = await open(search, o);
            T.noticeShown(); T.flush();
            expect(T.code).toBe(null);
            expect(sent).toEqual([]);
        }
    });
    it('never records the device that makes the links', async () =>
    {
        (await open('')).markOwner();
        const T = await open('?tester=amber-wren-42');
        expect(T.code).toBe(null);
        expect(store.has('grisaille-tester')).toBe(false);
    });
    it('waits for the notice, then sends under the code and remembers it', async () =>
    {
        const T = await open('?tester=amber-wren-42');
        T.flush();
        expect(sent).toEqual([]);
        T.noticeShown(); T.flush(); await settle();
        expect(sent.length).toBe(1);
        expect(sent[0].batch[0]).toMatchObject({ event: 'hello', distinct_id: 'amber-wren-42', properties: { n: 1, version: '1', $geoip_disable: true, $process_person_profile: false } });
        T.flush();
        expect(sent.length).toBe(1);
        expect((await open('')).code).toBe('amber-wren-42');
    });
    it('keeps what could not be sent for the next visit, with the same ids', async () =>
    {
        reply = async () => { throw new Error('offline'); };
        const T = await open('?tester=amber-wren-42');
        T.noticeShown(); T.flush(); await settle();
        reply = async () => ({ ok: true });
        const U = await open('');
        U.flush(); await settle();
        expect(sent[1].batch.length).toBe(2);
        expect(sent[1].batch[0].uuid).toBe(sent[0].batch[0].uuid);
        expect(store.has('grisaille-play-data')).toBe(false);
    });
    it('splits a long queue and sends all of it', async () =>
    {
        const T = await open('?tester=amber-wren-42');
        T.noticeShown();
        for (let i = 0; i < 99; i++) { T.track('big', { text: 'x'.repeat(1500) }); }
        for (let i = 0; i < 6; i++) { T.flush(); await settle(); }
        expect(sent.length).toBeGreaterThan(1);
        for (const s of sent) { expect(JSON.stringify(s).length).toBeLessThan(64000); }
        expect(new Set(sent.flatMap(s => s.batch.map(e => e.uuid))).size).toBe(100);
    });
    it('stops and throws away the rest when switched off', async () =>
    {
        store.set('grisaille-options', JSON.stringify({ playData: false }));
        const T = await open('?tester=amber-wren-42');
        T.noticeShown(); T.flush(); await settle();
        expect(sent).toEqual([]);
        expect(store.has('grisaille-play-data')).toBe(false);
    });
});
