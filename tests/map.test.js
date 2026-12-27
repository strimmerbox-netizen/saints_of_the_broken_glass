// The map's rules, and nothing met twice in a run.
import { describe, it, expect } from 'vitest';
import * as R from '../src/sim/run.js';
import { Fight } from '../src/sim/fight.js';
import { FIGHT_IDEAS, LINES } from '../src/sim/data.js';
import { DECKS, dealDeck } from '../src/sim/deal.js';
import { makeRng } from '../src/rng.js';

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
        expect(weighed / paths).toBeGreaterThan(0.65);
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

    it('is always one of the decks, and shops, rests and elites wait until the fourth stop', () =>
    {
        const kinds = [ 'elite', 'event', 'shop', 'rest' ];
        const decks = new Set(DECKS.map(d => kinds.map(k => d[k]).join()));
        const dealt = new Set();
        for (const map of maps)
        {
            const count = kinds.map(k => map.flat().filter(nd => nd.type === k).length).join();
            expect(decks.has(count)).toBe(true);
            dealt.add(count);
            for (const nd of map.slice(0, 3).flat()) { expect([ 'fight', 'event' ]).toContain(nd.type); }
        }
        expect(dealt.size).toBe(DECKS.length);
    });

    it('every deck fits the route', () =>
    {
        // The search tries every arrangement, so if a deck fits once it always fits.
        const links = maps[0].slice(0, -1).map(row => row.map(nd => nd.links));
        for (const deck of DECKS) { expect(dealDeck(links, deck, makeRng(1), 3)).not.toBe(null); }
    });

    it('from either first door you can reach a shop, a rest and an elite, or get past every elite', () =>
    {
        for (const map of maps)
        {
            map[0].forEach((_, start) =>
            {
                const met = new Set();
                let at = [ start ];
                let calm = [ start ];
                for (const row of map.slice(0, -1))
                {
                    at.forEach(i => met.add(row[i].type));
                    calm = calm.filter(i => row[i].type !== 'elite');
                    at = [ ...new Set(at.flatMap(i => row[i].links)) ];
                    calm = [ ...new Set(calm.flatMap(i => row[i].links)) ];
                }
                for (const k of [ 'shop', 'rest', 'elite' ]) { expect(met.has(k)).toBe(true); }
                expect(calm.length).toBeGreaterThan(0);
            });
        }
    });

    it('two doors in a row never lead to the same room, and few fights repeat the room before', () =>
    {
        let steps = 0;
        let again = 0;
        for (const map of maps)
        {
            map.slice(0, -1).forEach((row, r) =>
            {
                const rooms = row.filter(nd => nd.type === 'fight' || nd.type === 'elite').map(nd => nd.arena);
                expect(rooms.every(id => R.FIGHT_ROOMS.includes(id))).toBe(true);
                expect(new Set(rooms).size).toBe(rooms.length);
                for (const nd of row)
                {
                    for (const next of nd.links.map(j => map[r + 1][j]))
                    {
                        if (!nd.arena || !next.arena || next.type === 'boss') { continue; }
                        steps++;
                        if (nd.arena === next.arena) { again++; }
                    }
                }
            });
        }
        expect(again / steps).toBeLessThan(0.1);
    });
});

describe('fights with an idea of their own', () =>
{
    it('keep to their stops, one of a kind in a row, and never twice running', () =>
    {
        const seen = {};
        for (const map of maps)
        {
            map.forEach((row, r) =>
            {
                const ideas = row.map(nd => nd.idea).filter(Boolean);
                expect(new Set(ideas).size).toBe(ideas.length);
                for (const nd of row.filter(q => q.idea))
                {
                    expect(nd.type).toBe('fight');
                    expect(r + 1).toBeGreaterThanOrEqual(FIGHT_IDEAS[nd.idea].from);
                    expect(r + 1).toBeLessThanOrEqual(FIGHT_IDEAS[nd.idea].to);
                    for (const j of nd.links) { expect(map[r + 1][j].idea).not.toBe(nd.idea); }
                    seen[nd.idea] = (seen[nd.idea] || 0) + 1;
                }
            });
        }
        for (const id of Object.keys(FIGHT_IDEAS)) { expect(seen[id] / maps.length).toBeGreaterThan(0.5); }
    });

    it('put every enemy on open floor, out of reach, with the singer behind its crowd', () =>
    {
        for (const arena of R.FIGHT_ROOMS)
        {
            for (const [ idea, depth ] of [ [ 'panes', 2 ], [ 'panes', 5 ], [ 'evensong', 6 ], [ 'evensong', 8 ] ])
            {
                const f = new Fight({ arena, depth, kind: 'fight', idea, build: R.buildOf(R.newRun(1, 'shardcast')), carry: { integrity: 100, maxIntegrity: 100, ardor: 30 }, clock: 200, seed: 5 });
                const p = f.player;
                for (const w of f.schedule)
                {
                    const s = f.sideSpot(w.from, w.far);
                    expect(f.blocked(s.x, s.y, 30)).toBe(false);
                    expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeGreaterThanOrEqual(w.type === 'wraith' ? 460 : 320);
                }
            }
        }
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
