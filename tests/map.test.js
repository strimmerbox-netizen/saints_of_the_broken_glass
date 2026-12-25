// The map's rules, and nothing met twice in a run.
import { describe, it, expect } from 'vitest';
import * as R from '../src/sim/run.js';
import { LINES } from '../src/sim/data.js';

const maps = Array.from({ length: 2000 }, (_, i) => R.newRun(i * 7919 + 1, 'shardcast').map);
const thing = nd => nd.type + (nd.reward || '');

describe('map rules', () =>
{
    it('every path can reach a rest or a shop right before the last fight', () =>
    {
        const stops = new Set();
        let paths = 0;
        let weighed = 0;
        for (const map of maps)
        {
            const stop = map.length - 3;
            const kinds = map[stop].map(nd => nd.type);
            expect(new Set(kinds).size).toBe(kinds.length);
            stops.add(kinds.join());
            for (const nd of map[stop - 1])
            {
                const next = nd.links.map(j => kinds[j]);
                expect(next.some(t => t === 'rest' || t === 'shop')).toBe(true);
                paths++;
                if (next.some(t => t !== 'rest' && t !== 'shop')) { weighed++; }
            }
        }
        // It varies between runs, and most paths have to give something up for the rest or shop.
        expect(stops.size).toBeGreaterThan(10);
        expect(weighed / paths).toBeGreaterThan(0.7);
    });

    it('no elite, shop or rest follows one of its own kind', () =>
    {
        for (const map of maps)
        {
            map.slice(0, -1).forEach((row, r) => row.forEach(nd =>
            {
                if ([ 'elite', 'shop', 'rest' ].includes(nd.type)) { for (const j of nd.links) { expect(map[r + 1][j].type).not.toBe(nd.type); } }
            }));
        }
    });

    it('a split leads to different things, and each depth keeps a fight', () =>
    {
        for (const map of maps)
        {
            for (const row of map.slice(0, -3))
            {
                expect(new Set(row.map(thing)).size).toBe(row.length);
                expect(row.some(nd => nd.type === 'fight')).toBe(true);
            }
        }
    });

    it('still rolls every kind of room', () =>
    {
        const kinds = new Set(maps.flatMap(m => m.slice(0, -3).flat()).map(nd => nd.type));
        expect([ ...kinds ].sort()).toEqual([ 'elite', 'event', 'fight', 'rest', 'shop' ]);
    });
});

describe('no repeats in a run', () =>
{
    it('never meets the same event twice, and asking again gives the same one', () =>
    {
        let met = 0;
        for (let s = 1; s <= 2000; s++)
        {
            const run = R.newRun(s, 'embers');
            const rng = R.rngFor(run, 'walk');
            const seen = [];
            while (run.row < run.map.length - 2)
            {
                // Walk toward events, to meet as many as a path allows.
                const open = R.reachable(run);
                const events = open.filter(i => run.map[run.row + 1][i].type === 'event');
                if (R.enter(run, rng.pick(events.length ? events : open)).type !== 'event') { continue; }
                const before = JSON.stringify(run);
                const id = R.eventFor(run).id;
                expect(R.eventFor(run).id).toBe(id);
                expect(R.eventFor(JSON.parse(before)).id).toBe(id);   // a reload in the room
                seen.push(id);
            }
            expect(new Set(seen).size).toBe(seen.length);
            met = Math.max(met, seen.length);
        }
        expect(met).toBe(3);
    });

    it('a saint says every line before one comes back, and a reroll keeps the line', () =>
    {
        const run = R.newRun(8, 'shardcast');
        for (const saint of [ 'aurel', 'cendre' ])
        {
            const said = [];
            for (let i = 0; i < 6; i++)
            {
                run.row = i;
                R.paneOffer(run, saint);
                said.push(R.saintLine(run, saint));
                run.jewels = 100;
                R.reroll(run, saint);
                expect(R.saintLine(run, saint)).toBe(said[i]);
            }
            expect([ ...said.slice(0, 3) ].sort()).toEqual([ ...LINES[saint] ].sort());
            expect(said.slice(3)).toEqual(said.slice(0, 3));
        }
    });
});
