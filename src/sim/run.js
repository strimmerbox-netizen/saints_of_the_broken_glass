// A run through Act 1: the branching map, rewards, the shop, rest, events, stacking and the
// difficulty clock. Plain data in and out, so it saves to localStorage and the bots can play it.
import { makeRng } from '../rng.js';
import { ROUTES } from './routes.js';
import { ACT, PANES, ROUNDELS, TEMPERS, ECONOMY, FIGHT, PLAYER, SAINTS, LINES } from './data.js';

// The painted rooms. Consecutive depths swap rooms so two fights in a row never share one.
const FIGHT_ARENAS = [ 'painted', 'paintedNave' ];
const SAINT_IDS = Object.keys(SAINTS);

export function rngFor (run, ...salt)
{
    let h = run.seed >>> 0;
    for (const s of salt)
    {
        const str = String(s);
        for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 2654435761) >>> 0; }
        h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    }
    return makeRng(h);
}

export function newRun (seed, tool, lens = 'clear')
{
    const run = {
        v: 1, seed: seed >>> 0, tool, lens,
        panes: [], slots: { beam: null, flare: null, dash: null, tool: null },
        roundels: {}, tempers: [], counters: {},
        integrity: PLAYER.integrity, maxIntegrity: PLAYER.integrity, ardor: 30,
        jewels: 0, clock: 0, row: -1, col: 0, map: null,
        saintOffers: {}, rerolls: 0, result: null,
        stats: { fights: 0, kills: 0, damageBy: {}, damageTaken: 0, fightTime: 0, picks: [] }
    };
    run.map = makeMap(run);
    return run;
}

export function buildOf (run)
{
    return { panes: run.panes, roundels: run.roundels, tempers: run.tempers, tool: run.tool, lens: run.lens || 'clear', counters: run.counters };
}

// ---------------------------------------------------------------------- map

function makeMap (run)
{
    // Pick one of the act's painted routes; its plinths set how many nodes each depth has.
    const routes = ROUTES[run.act || 1] || [];
    const route = routes.length ? routes[rngFor(run, 'route').int(0, routes.length - 1)] : null;
    run.route = route ? route.id : null;
    const counts = route ? route.rows.map(row => row.length) : ACT.nodesPerRow;
    const depths = counts.length;
    const rows = counts.map(n => Array.from({ length: n }, () => ({ type: 'fight' })));
    rows.push([ { type: 'boss', arena: 'tower' } ]);
    linkRows(rows);

    const roomShift = rngFor(run, 'rooms').int(0, 1);
    let eventsBefore = rows[0].map(() => 0);   // the most events any path to each node has met
    for (let r = 0; r < depths; r++)
    {
        const rng = rngFor(run, 'map', r);
        const row = rows[r];
        const parents = row.map((_, i) => r ? rows[r - 1].filter(nd => nd.links.includes(i)) : []);
        if (r > 0) { eventsBefore = row.map((_, i) => Math.max(...rows[r - 1].map((nd, j) => nd.links.includes(i) ? eventsBefore[j] + (nd.type === 'event' ? 1 : 0) : 0))); }
        // Spread the two saints across the first row so the first door is a real choice.
        if (r === 0) { row.forEach((nd, i) => { nd.reward = SAINT_IDS[i % SAINT_IDS.length]; }); }
        else if (r === depths - 1) { row.forEach(nd => { nd.reward = rollReward(rng); }); }
        else if (r === depths - 2) { rollStop(row, rng, parents, eventsBefore); }
        else { rollRow(row, r, rng, parents, eventsBefore, r === depths - 3); }
        for (const nd of row)
        {
            if (nd.type === 'elite') { nd.reward = 'roundel'; }
            if (nd.type === 'fight' || nd.type === 'elite') { nd.arena = FIGHT_ARENAS[(r + roomShift) % FIGHT_ARENAS.length]; }
        }
    }
    return rows;
}

// Links: each node connects to the nearest one to three nodes in the next row.
function linkRows (rows)
{
    for (let r = 0; r < rows.length - 1; r++)
    {
        const a = rows[r];
        const b = rows[r + 1];
        for (let i = 0; i < a.length; i++)
        {
            const c = a.length === 1 ? (b.length - 1) / 2 : i * (b.length - 1) / (a.length - 1);
            a[i].links = b.map((_, j) => j).filter(j => Math.abs(j - c) <= 1);
        }
        for (let j = 0; j < b.length; j++)
        {
            if (!a.some(nd => nd.links.includes(j)))
            {
                let best = 0;
                for (let i = 1; i < a.length; i++) { if (Math.abs(i - j) < Math.abs(best - j)) { best = i; } }
                a[best].links.push(j);
            }
        }
    }
}

function rollReward (rng) { return rng.next() < 0.75 ? rng.pick(SAINT_IDS) : 'roundel'; }

function rollType (r, rng)
{
    const roll = rng.next();
    if (r >= 3 && roll < 0.2) { return 'elite'; }
    if (r >= 2 && roll < 0.33) { return 'shop'; }
    if (r >= 3 && roll < 0.45) { return 'rest'; }
    return roll < 0.55 ? 'event' : 'fight';
}

const NEVER_TWICE = [ 'elite', 'shop', 'rest' ];

// Rolls a row until it keeps the rules:
//   it has at least one fight, and no two nodes offer the same thing, so a split is a real choice
//   an elite, shop or rest never follows one of its own kind (beforeStop: a shop or rest comes next)
//   no path holds more events than there are to meet
function rollRow (row, r, rng, parents, eventsBefore, beforeStop)
{
    const fits = (nd, i) => !(NEVER_TWICE.includes(nd.type) && parents[i].some(p => p.type === nd.type))
        && !(beforeStop && (nd.type === 'shop' || nd.type === 'rest'))
        && !(nd.type === 'event' && eventsBefore[i] >= EVENTS.length);
    for (let tries = 0; tries < 200; tries++)
    {
        const next = row.map(() =>
        {
            const type = rollType(r, rng);
            return type === 'fight' ? { type, reward: rollReward(rng) } : { type };
        });
        const kinds = new Set(next.map(nd => nd.type + (nd.reward || '')));
        if (kinds.size === next.length && next.some(nd => nd.type === 'fight') && next.every(fits))
        {
            next.forEach((nd, i) => Object.assign(row[i], nd));
            return;
        }
    }
    // Fights always fit.
    row.forEach((nd, i) => { nd.reward = [ ...SAINT_IDS, 'roundel' ][i % (SAINT_IDS.length + 1)]; });
}

// The stop before the last fight. The middle room, which every path can reach, is a rest or a
// shop. The rooms beside it are rolled, and all of them differ, so safety is always there and
// often costs a fight, an elite or an event. (rollRow keeps shops and rests out of the row before.)
function rollStop (row, rng, parents, eventsBefore)
{
    const middle = Math.floor(row.length / 2);
    row[middle].type = rng.pick([ 'rest', 'shop' ]);
    const used = [ row[middle].type ];
    row.forEach((nd, i) =>
    {
        if (i === middle) { return; }
        nd.type = rng.pick([ 'fight', 'fight', 'elite', 'event', 'rest', 'shop' ].filter(t => !used.includes(t)
            && !(t === 'elite' && parents[i].some(p => p.type === 'elite'))
            && !(t === 'event' && eventsBefore[i] >= EVENTS.length)));
        if (nd.type === 'fight') { nd.reward = rollReward(rng); }
        used.push(nd.type);
    });
}

export function reachable (run)
{
    if (run.row < 0) { return run.map[0].map((_, i) => i); }
    return run.map[run.row][run.col].links || [];
}

export function enter (run, col)
{
    run.row += 1;
    run.col = col;
    delete run.fightHealth;
    const nd = node(run);
    if (nd.type !== 'fight' && nd.type !== 'elite' && nd.type !== 'boss') { run.clock += 5; }
    return nd;
}

export function node (run) { return run.map[run.row][run.col]; }

// Health a fight in this room starts with. After an abandoned attempt that is the health he left
// with, never more than he came in with (see checkpoint).
export function startHealth (run) { return Math.min(run.integrity, run.fightHealth ?? Infinity); }

export function fightOptions (run, fx)
{
    const nd = node(run);
    return {
        arena: nd.arena, depth: run.row + 1, kind: nd.type, build: buildOf(run),
        carry: { integrity: startHealth(run), maxIntegrity: run.maxIntegrity, ardor: run.ardor },
        clock: run.clock, seed: rngFor(run, 'fight', run.row, run.col).int(1, 2 ** 30), fx, waves: run.waves
    };
}

// Applies a finished fight to the run and returns the reward to offer. A fight counts once:
// asking again gives the same answer and changes nothing.
export function finishFight (run, fight)
{
    if (fight.reward === undefined) { fight.reward = applyFight(run, fight); }
    return fight.reward;
}

function applyFight (run, fight)
{
    delete run.fightHealth;
    const nd = node(run);
    const c = fight.carryOut();
    run.integrity = c.integrity;
    run.ardor = c.ardor;
    run.clock += fight.time;
    const s = run.stats;
    s.fights++;
    s.kills += fight.stats.kills;
    s.damageTaken += fight.stats.damageTaken;
    s.fightTime += fight.time;
    for (const [ k, v ] of Object.entries(fight.stats.damageBy)) { s.damageBy[k] = (s.damageBy[k] || 0) + v; }

    if (fight.over !== 'cleared') { run.result = 'shattered'; run.lastHitBy = fight.stats.lastHitBy; return null; }

    if (nd.type === 'boss')
    {
        run.jewels += ECONOMY.bossJewels;
        run.result = 'won';
        return null;
    }
    const par = FIGHT.length(run.row + 1) + 12;
    const fast = fight.time < par ? ECONOMY.fastBonus : 0;
    if (nd.type === 'elite')
    {
        run.jewels += ECONOMY.eliteJewels + fast;
        return { type: 'roundel', options: roundelOffer(run, 'elite') };
    }
    run.jewels += ECONOMY.clearJewels + fast;
    if (nd.reward === 'roundel') { return { type: 'roundel', options: roundelOffer(run, 'fight') }; }
    const options = paneOffer(run, nd.reward);
    if (!options.length) { run.jewels += 20; return null; }
    return { type: 'pane', saint: nd.reward, options };
}

// ---------------------------------------------------------------------- Panes

export function slotPanes (run, saint)
{
    return run.panes.filter(id => PANES[id].saint === saint && PANES[id].slot !== 'passive');
}

export function eligible (run, id)
{
    const p = PANES[id];
    if (run.panes.includes(id)) { return false; }
    const r = p.req;
    if (!r) { return true; }
    if (r.panes && !r.panes.every(x => run.panes.includes(x))) { return false; }
    if (r.anySlot && slotPanes(run, p.saint).length < r.anySlot) { return false; }
    if (r.tracery)
    {
        return r.tracery.every(s => slotPanes(run, s).length >= 1 && run.panes.some(x => PANES[x].saint === s && PANES[x].slot === 'passive'));
    }
    return true;
}

export function paneOffer (run, saint)
{
    const first = !run.saintOffers[saint];
    run.saintOffers[saint] = (run.saintOffers[saint] || 0) + 1;
    return rollPanes(run, saint, first);
}

// What the saint says over this offer. Every line is heard before one comes back in a run, and a
// reroll or a reload keeps the same line.
export function saintLine (run, saint)
{
    const rng = rngFor(run, 'lines', saint);
    const left = [ ...LINES[saint] ];
    const order = [];
    while (left.length) { order.push(left.splice(rng.int(0, left.length - 1), 1)[0]); }
    return order[(Math.max(1, run.saintOffers[saint] || 0) - 1) % order.length];
}

export function rollPanes (run, saint, firstOffer)
{
    const rng = rngFor(run, 'pane', run.row, run.col, run.rerolls);
    let pool = Object.keys(PANES).filter(id => (PANES[id].saint === saint || (PANES[id].saint === 'tracery' && PANES[id].req.tracery.includes(saint))) && eligible(run, id));
    // A saint's first offer in a run is always slot Panes only (doc).
    if (firstOffer) { pool = pool.filter(id => PANES[id].slot !== 'passive'); }
    const out = [];
    while (pool.length && out.length < 3)
    {
        const i = Math.floor(rng.next() * pool.length);
        out.push(pool.splice(i, 1)[0]);
    }
    return out;
}

export function reroll (run, saint)
{
    if (run.jewels < ECONOMY.rerollPrice) { return null; }
    run.jewels -= ECONOMY.rerollPrice;
    run.rerolls++;
    return rollPanes(run, saint, false);
}

// Returns the Pane it replaced, if any.
export function takePane (run, id)
{
    const p = PANES[id];
    let replaced = null;
    if (p.slot !== 'passive')
    {
        replaced = run.slots[p.slot];
        if (replaced) { run.panes = run.panes.filter(x => x !== replaced); }
        run.slots[p.slot] = id;
    }
    run.panes.push(id);
    run.stats.picks.push(id);
    return replaced;
}

// What an offer card says it leads to.
export function leadsTo (run, id)
{
    const after = { ...run, panes: [ ...run.panes, id ] };
    const opens = Object.keys(PANES).filter(x => !run.panes.includes(x) && x !== id && !eligible(run, x) && eligible(after, x));
    return opens.map(x => PANES[x].name);
}

// ---------------------------------------------------------------------- Roundels

export function roundelOffer (run, salt)
{
    const rng = rngFor(run, 'roundel', run.row, run.col, salt);
    const pool = Object.keys(ROUNDELS).filter(id => !ROUNDELS[id].max || (run.roundels[id] || 0) < ROUNDELS[id].max);
    const out = [];
    while (pool.length && out.length < 3) { out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]); }
    return out;
}

export function takeRoundel (run, id)
{
    run.roundels[id] = (run.roundels[id] || 0) + 1;
    run.stats.picks.push('r:' + id);
}

// ---------------------------------------------------------------------- shop, rest, events

export function shopStock (run)
{
    const items = roundelOffer(run, 'shop').slice(0, 2).map(id => ({ kind: 'roundel', id, price: ROUNDELS[id].price }));
    items.push({ kind: 'repair', price: ECONOMY.repairPrice });
    return items;
}

export function canBuy (run, item)
{
    if (run.jewels < item.price || item.sold) { return false; }
    return !(item.kind === 'repair' && run.integrity >= run.maxIntegrity);
}

export function buy (run, item)
{
    if (!canBuy(run, item)) { return false; }
    run.jewels -= item.price;
    if (item.kind === 'roundel') { takeRoundel(run, item.id); item.sold = true; }
    if (item.kind === 'repair') { run.integrity = Math.min(run.maxIntegrity, run.integrity + ECONOMY.repairAmount); }
    return true;
}

export function restOptions (run)
{
    const out = [ { kind: 'heal', amount: Math.round(run.maxIntegrity * ECONOMY.restHeal) } ];
    for (const t of TEMPERS[run.tool]) { if (!run.tempers.includes(t.id)) { out.push({ kind: 'temper', id: t.id, name: t.name, text: t.text }); } }
    return out;
}

export function rest (run, opt)
{
    if (opt.kind === 'heal') { run.integrity = Math.min(run.maxIntegrity, run.integrity + opt.amount); }
    else { run.tempers.push(opt.id); run.stats.picks.push('t:' + opt.id); }
}

// Every outcome is shown before you choose.
const EVENTS = [
    {
        id: 'reliquary', title: 'A cracked reliquary',
        text: 'A reliquary lies split open under a fallen beam. Something round and bright is wedged inside.',
        options: [
            { label: 'Pry it out: lose 15 Integrity, take a random Roundel', apply: (run, rng) => { run.integrity = Math.max(1, run.integrity - 15); const id = rng.pick(roundelOffer(run, 'event')); if (id) { takeRoundel(run, id); } return id ? `You take the ${ROUNDELS[id].name}.` : 'It was empty.'; } },
            { label: 'Leave it', apply: () => 'You leave it to the dust.' }
        ]
    },
    {
        id: 'votive', title: 'A rack of votive candles',
        text: 'A few candles still burn in front of a blackened statue. Grisaille always lit one before work.',
        options: [
            { label: 'Rest by them: repair 20 Integrity', apply: (run) => { run.integrity = Math.min(run.maxIntegrity, run.integrity + 20); return 'The warmth seals a few cracks.'; } },
            { label: 'Take the offering coins: gain 40 Jewels', apply: (run) => { run.jewels += 40; return 'Forty Jewels, warm from the candles.'; } }
        ]
    },
    {
        id: 'bell', title: 'A fallen handbell',
        text: 'A small bronze handbell rolls against your foot. Cendre goes quiet when you pick it up.',
        options: [
            { label: 'Ring it: fill your light to 100', apply: (run) => { run.ardor = 100; return 'The note fills you with light.'; } },
            { label: 'Sell it to the dark: gain 60 Jewels, lose 10 Integrity', apply: (run) => { run.jewels += 60; run.integrity = Math.max(1, run.integrity - 10); return 'Something takes it and leaves Jewels behind.'; } }
        ]
    }
];

// The event in this room, never one already met this run. Asking again gives the same one.
export function eventFor (run)
{
    const met = run.events || (run.events = {});   // depth: event id
    if (!met[run.row])
    {
        const seen = Object.values(met);
        const fresh = EVENTS.filter(e => !seen.includes(e.id));
        // Runs saved before the map rules can still hold more events than there are to meet.
        met[run.row] = rngFor(run, 'event', run.row, run.col).pick(fresh.length ? fresh : EVENTS).id;
    }
    return EVENTS.find(e => e.id === met[run.row]);
}

export function resolveEvent (run, ev, i)
{
    return ev.options[i].apply(run, rngFor(run, 'eventpick', run.row, run.col));
}

// ---------------------------------------------------------------------- saves

// Three saves. Each holds what the player has earned across runs (meta) and at most one
// run in progress. The game saves by itself only; there is no loading an older point,
// so a shattered run stays shattered.
export const SLOTS = 3;
const SLOT_KEY = n => `grisaille-save-${n}`;
const LAST_KEY = 'grisaille-last-save';
const OLD_KEY = 'sobg-run-v1';
let current = 1;
let first = false;
let lastTick = Date.now();

function store () { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch (e) { return null; } }

export function emptyMeta ()
{
    return { runs: 0, wins: 0, bestDepth: 0, playMs: 0, saints: {}, last: 0, deaths: 0, ended: null, talks: {}, talkAt: -1 };
}

function cleanSlot (d)
{
    if (!d || d.v !== 2) { return null; }
    d.meta = Object.assign(emptyMeta(), d.meta || {});
    if (d.run && (d.run.v !== 1 || d.run.result)) { d.run = null; }
    return d;
}

// What a save holds, or null if it is empty.
export function readSlot (n)
{
    const st = store();
    if (!st) { return null; }
    try { return cleanSlot(JSON.parse(st.getItem(SLOT_KEY(n)))); }
    catch (e) { return null; }
}

function writeSlot (n, d)
{
    const st = store();
    if (!st) { return; }
    d.meta.last = Date.now();
    try { st.setItem(SLOT_KEY(n), JSON.stringify(d)); }
    catch (e) { /* storage may be full or blocked */ }
}

function slotData () { return readSlot(current) || { v: 2, meta: emptyMeta(), run: null }; }

// Picks up where the player left off: the last save used, with a run from before
// saves existed moved into save 1.
export function initSaves ()
{
    const st = store();
    if (!st) { return; }
    try
    {
        const old = JSON.parse(st.getItem(OLD_KEY));
        if (old && !readSlot(1)) { writeSlot(1, { v: 2, meta: emptyMeta(), run: old.v === 1 && !old.result ? old : null }); }
        st.removeItem(OLD_KEY);
    }
    catch (e) { /* ignore */ }
    const n = +st.getItem(LAST_KEY);
    first = !n && ![ 1, 2, 3 ].some(k => readSlot(k));
    current = n >= 1 && n <= SLOTS ? n : 1;
}

// True when this device has never picked a save.
export function firstLaunch () { return first; }

export function currentSlot () { return current; }

export function useSlot (n)
{
    current = n;
    lastTick = Date.now();
    const st = store();
    if (st) { try { st.setItem(LAST_KEY, String(n)); } catch (e) { /* ignore */ } }
    if (!readSlot(n)) { writeSlot(n, { v: 2, meta: emptyMeta(), run: null }); }
}

export function meta () { return slotData().meta; }

// Changes the current save's meta (runs, wins, saints met) and writes it.
export function updateMeta (fn)
{
    const d = slotData();
    fn(d.meta);
    writeSlot(current, d);
}

export function save (run)
{
    if (run.practice) { return; }
    const d = slotData();
    const now = Date.now();
    d.meta.playMs += Math.min(now - lastTick, 10 * 60 * 1000);
    lastTick = now;
    d.run = run;
    writeSlot(current, d);
}

// Saves the run at a screen to come back to, or at the map (pending = null).
export function saveAt (run, pending)
{
    run.pending = pending;
    save(run);
}

// During a fight only his health is written, into the stored run, so nothing else gained in an
// abandoned attempt is kept. The run in memory is not touched.
export function checkpoint (run, health)
{
    if (run.practice) { return; }
    const d = slotData();
    const r = d.run;
    if (run.result || health <= 0 || !sameRun(r, run) || r.row !== run.row || r.col !== run.col || !r.pending || r.pending.scene !== 'Fight') { return; }
    r.fightHealth = Math.min(startHealth(run), health);
    writeSlot(current, d);
}

// The win is saved the moment it happens. Ardor gathered after it, on the walk to the door, is added here.
export function keepArdor (run, ardor)
{
    run.ardor = ardor;
    save(run);
}

// Ends a run that has a result: counts it once and removes it, in a single write.
export function settle (run)
{
    if (!run.result || run.settled || run.practice) { return; }
    run.settled = true;
    const d = slotData();
    if (run.result === 'won') { d.meta.wins += 1; } else { d.meta.deaths += 1; }
    d.meta.ended = run.result;
    d.meta.bestDepth = Math.max(d.meta.bestDepth, run.row + 1);
    if (sameRun(d.run, run)) { d.run = null; }
    writeSlot(current, d);
}

function sameRun (a, b) { return !!a && a.seed === b.seed; }

export function load ()
{
    return slotData().run;
}

export function eraseSlot (n)
{
    const st = store();
    if (st) { try { st.removeItem(SLOT_KEY(n)); } catch (e) { /* ignore */ } }
}

// A save code is the save as text, so it can move between a phone and a computer.
export function exportCode (n)
{
    const d = readSlot(n);
    if (!d) { return ''; }
    const json = JSON.stringify(d);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (const b of bytes) { bin += String.fromCharCode(b); }
    return 'GRISAILLE1:' + btoa(bin);
}

// Returns true if the code was a real save and it replaced save n.
export function importCode (n, code)
{
    try
    {
        const txt = String(code).trim().replace(/\s+/g, '');
        if (!txt.startsWith('GRISAILLE1:')) { return false; }
        const bin = atob(txt.slice(11));
        const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
        const d = cleanSlot(JSON.parse(new TextDecoder().decode(bytes)));
        if (!d) { return false; }
        writeSlot(n, d);
        return true;
    }
    catch (e) { return false; }
}
