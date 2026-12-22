// Shared by tests/replay.test.js and scripts/record-replays.mjs.
// A replay is a seeded fight plus recorded inputs. Playing it again must end in exactly the same
// state, so any change to the sim's rules or to how many random numbers it draws shows up here.
import { createHash } from 'node:crypto';
import { Fight, STEP } from '../src/sim/fight.js';
import { botInput, playRun } from '../src/sim/bot.js';

const HOLD = 6;            // inputs are recorded ten times a second and held for 6 steps
const SECONDS = 45;

const AUREL = [ 'heraldsGilt', 'gildedPride', 'prismPride', 'sunburst' ];
const CENDRE = [ 'bronzePeal', 'greatBell', 'bellRope', 'deafEar' ];
const ROOMS = [ 'painted', 'paintedNave', 'painted', 'paintedNave', 'painted', 'paintedNave', 'nave', 'chapel', 'cloister', 'belfry', 'gallery' ];

// 20 fights: the two painted rooms most often, each old room once, elites and the boss.
export const FIGHTS = Array.from({ length: 20 }, (_, i) =>
{
    const kind = i >= 18 ? 'boss' : i >= 14 ? 'elite' : 'fight';
    const arena = kind === 'boss' ? 'tower' : kind === 'elite' ? ROOMS[i % 2] : ROOMS[i % ROOMS.length];
    return {
        name: `${String(i + 1).padStart(2, '0')} ${arena} ${kind}`, arena, kind, depth: kind === 'boss' ? 9 : 1 + i % 8, seed: 4000 + i * 7919, clock: i * 45,
        build: {
            panes: [ [], AUREL, CENDRE ][i % 3], roundels: i % 4 === 0 ? { pilgrim: 2, lantern: 1 } : {}, tempers: [],
            tool: i % 2 ? 'embers' : 'shardcast', lens: [ 'clear', 'burning', 'prism' ][i % 5 % 3], counters: {}
        }
    };
});

export function makeFight (spec)
{
    // Plenty of health, so a fight keeps going even when a change makes the old inputs a bad fit.
    return new Fight({ ...spec, build: structuredClone(spec.build), carry: { integrity: 5000, maxIntegrity: 5000, ardor: 40 } });
}

// ---- inputs: "mx my aim flags" as small whole numbers, one entry per HOLD steps

const pack = (i) => [ Math.round(i.mx * 9), Math.round(i.my * 9), Math.round(i.aim * 100), (i.beam ? 1 : 0) | (i.dash ? 2 : 0) | (i.flare ? 4 : 0) | (i.tool ? 8 : 0) ].join(' ');
const unpack = (s) =>
{
    const [ mx, my, aim, k ] = s.split(' ').map(Number);
    return { mx: mx / 9, my: my / 9, aim: aim / 100, beam: !!(k & 1), dash: !!(k & 2), flare: !!(k & 4), tool: !!(k & 8) };
};
// Presses count once, on the first step of the entry.
const held = (input, n) => n === 0 ? input : { ...input, dash: false, flare: false, tool: false };

export function recordInputs (spec)
{
    const f = makeFight(spec);
    const mem = {};
    const out = [];
    while (!f.over && f.time < SECONDS)
    {
        const s = pack(botInput(f, mem));
        out.push(s);
        for (let n = 0; n < HOLD; n++) { f.step(STEP, held(unpack(s), n)); }
    }
    return out.join(',');
}

// ---- results

const r3 = (v) => Math.round(v * 1000) / 1000;

function snapshot (f)
{
    const p = f.player;
    return [ r3(f.time), r3(p.x), r3(p.y), r3(p.integrity), r3(p.ardor), f.enemies.map(e => [ e.type, r3(e.x), r3(e.y), r3(e.hp), e.state ]), f.zones.length, f.hostile.length, f.shots.length ];
}

// The end of a fight in readable form, plus a fingerprint of its state once a second.
// nextRandom is the generator's next number: it changes if even one more or one fewer was drawn.
function summary (f, trace)
{
    const p = f.player;
    return {
        over: f.over, time: r3(f.time), player: [ r3(p.x), r3(p.y) ], integrity: r3(p.integrity), ardor: r3(p.ardor),
        enemies: f.enemies.length, kills: f.stats.kills, damage: r3(f.damageTotal()), taken: r3(f.stats.damageTaken),
        nextRandom: f.rng.next(), trace: createHash('sha256').update(JSON.stringify(trace)).digest('hex').slice(0, 16)
    };
}

export function replay (spec, inputs)
{
    const f = makeFight(spec);
    const trace = [];
    const list = inputs.split(',').map(unpack);
    for (let i = 0; i < list.length && !f.over; i++)
    {
        for (let n = 0; n < HOLD; n++) { f.step(STEP, held(list[i], n)); }
        if (i % 10 === 9) { trace.push(snapshot(f)); }
    }
    return summary(f, trace);
}

// The nearest bot playing live, every step, with the same fights.
export function botFight (spec)
{
    const f = makeFight(spec);
    const mem = {};
    const trace = [];
    for (let i = 0; !f.over && f.time < SECONDS; i++)
    {
        const input = botInput(f, mem);
        f.step(STEP, input);
        if (i % 60 === 59) { trace.push([ snapshot(f), pack(input) ]); }
    }
    return summary(f, trace);
}

// Whole runs with the bot, so the choices between fights are covered too.
export const RUNS = [ [ 1000, 'shardcast', 'random' ], [ 8919, 'embers', 'greedy' ], [ 16838, 'shardcast', 'aurel' ], [ 24757, 'embers', 'cendre' ], [ 32676, 'shardcast', 'defensive' ], [ 40595, 'embers', 'noUpgrade' ] ];
export function botRun ([ seed, tool, strategy ])
{
    const l = playRun(seed, tool, strategy);
    return { won: l.won, depth: l.depth, time: r3(l.time), kills: l.stats.kills, taken: r3(l.stats.damageTaken), held: [ ...l.held ].join(' '), roundels: l.roundels, lastHitBy: l.lastHitBy };
}
