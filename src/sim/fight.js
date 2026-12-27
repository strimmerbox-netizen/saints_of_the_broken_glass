// One arena fight, with no Phaser in it, so the game and the balance bots run the same code.
// The scene feeds input and draws the state; fx() calls tell it about sounds and effects.
import { makeRng } from '../rng.js';
import { traceBeam } from '../beam.js';
import { pushCircleFromCircle, pushCircleFromSegment, pointInPolygon, nearestOnPolygon, containCircleInPolygon, pushCircleFromPolygon, segmentHitsBox } from '../geom.js';
import { updateShutter, widen } from './shutter.js';
import { sweepRules, updateLighthouse } from './lighthouse.js';
import { onThread, recall, updateStanding } from './standing.js';
import { W, H, WALL, VIEW, PLAYER, LIGHT, STATUS, TOOLS, LENSES, ENEMIES, ARENAS, DEPTH_POOL, FIGHT, PANES, LINES, clockLevel } from './data.js';

export const STEP = 1 / 60;
// Least distance between two Leadspouts, centre to centre (a front-view one is about 66 wide).
const SPOUT_GAP = 160;

export class Fight
{
    // opts: { arena, depth, kind: 'fight'|'elite'|'boss', build, carry: { integrity, maxIntegrity, ardor }, clock, seed, zoom, fx,
    //         mirrors: use the room's mirrors (left out: only where they are part of the room), straight: glass doesn't bend the beam (testing only) }
    constructor (opts)
    {
        this.opts = opts;
        this.kind = opts.kind || 'fight';
        this.depth = opts.depth || 1;
        this.arena = ARENAS[opts.arena];
        this.arenaId = opts.arena;
        // Each room can have its own size (painted rooms); the grey-box arenas are one screen.
        this.W = this.arena.w || W;
        this.H = this.arena.h || H;
        // How much of the room the screen shows. The old one-screen rooms and the tower show it all.
        const zoom = opts.zoom || VIEW.zoom;
        this.view = this.arena.art ? { w: Math.min(this.W, W / zoom), h: Math.min(this.H, H / zoom) } : null;
        this.build = opts.build;
        this.fx = opts.fx || (() => {});
        this.rng = makeRng(opts.seed >>> 0);
        this.clockStart = opts.clock || 0;
        this.lvl = clockLevel(this.clockStart);
        this.time = 0;
        this.over = null;
        this.nextId = 1;

        this.beamRules = opts.straight ? { ...LIGHT.beam, maxGlassBends: 0 } : opts.steady === false ? { ...LIGHT.beam, softBend: null } : LIGHT.beam;
        // Full-power beam seconds, damage, and how much of it came after a reflection, a room mirror, a bend, or a reflection and a bend.
        this.tally = { time: 0, hits: 0, dealt: 0, reflected: 0, mirrored: 0, bent: 0, both: 0 };
        this.buildGeometry();

        const c = opts.carry;
        const pil = Math.min(5, this.roundel('pilgrim'));
        this.player = {
            x: this.arena.start ? this.arena.start.x : this.W / 2, y: this.arena.start ? this.arena.start.y : this.H / 2 + 150, vx: 0, vy: 0, r: PLAYER.radius,
            integrity: c.integrity, maxIntegrity: c.maxIntegrity,
            ardor: Math.max(LIGHT.startArdor, c.ardor),
            speed: PLAYER.speed * (1 + 0.06 * pil),
            dashT: 0, dashCd: 0, dashDx: 1, dashDy: 0, invuln: 0, hurtFlash: 0,
            slowT: 0, pushX: 0, pushY: 0, flareCd: 0, toolT: 0, beamLocked: false, brimT: 0, burnT: 0, burnId: null, aim: -Math.PI / 2,
            beamHeld: 0, pulseT: 0, haloCd: 0, emberA: 0, trail: [],
            filling: false, fill: 0, fillDim: false, fillBrim: false, fillFrom: 0, shutT: 0      // the Shutter lens
        };
        if (this.arenaId === 'tower') { this.player.y = this.H - 120; }

        this.enemies = [];
        this.shots = [];       // player tool shards
        this.hostile = [];     // lead globs, orbs
        this.waves = [];       // shockwave rings that hurt the player
        this.zones = [];       // fire, thorns, dark pools, pits, glassfall marks
        this.litter = [];
        this.motes = [];
        this.pickups = [];     // candles
        this.rings = [];       // visual rings (Flare, Toll, pulses)
        this.bells = [];       // Great Bell
        this.scheduled = [];   // delayed Tolls
        this.warnings = [];
        this.pending = [];
        this.lines = [];       // saint lines on screen
        this.dashQueued = -99;
        this.flareQueued = -99;
        this.toolQueued = null;
        this.embers = [];      // Kiln Embers fires on the floor
        this.peals = [];       // Bronze Peal rings rolling down the beam
        this.beamTrace = null;
        this.beamTraces = [];
        this.beamFiring = false;
        this.shutter = this.build.lens === 'shutter';
        this.shot = null;      // the Shutter's shot while it shows
        this.standing = this.build.lens === 'standing';
        this.planted = null;   // the Standing Lens while it stands on the floor
        this.standT = 0;
        this.plants = { n: 0, time: 0, walked: 0, let: 0, cut: 0, far: 0 };
        this.lighthouse = this.build.lens === 'lighthouse';
        this.sweep = null;     // the Lighthouse's swing while it lasts
        this.sweepTrail = [];  // where its light has just been, for drawing
        this.sweepTurn = 0;    // how far to the side of his aim it points now
        this.sweepSide = -1;
        this.sweepWait = 0;
        this.sweepEnd = null;
        this.sweepLog = [];
        this.pealTrace = null;
        this.shotLog = [];
        this.lastToll = -99;
        this.reflectGate = 0;
        this.contact = new Map();

        this.stats = {
            kills: 0, damageTaken: 0, hitsTaken: 0, dashes: 0, flares: 0, tolls: 0, glares: 0,
            damageBy: { beam: 0, flare: 0, tool: 0, toll: 0, lantern: 0 },
            lastHitBy: '-', emptyTime: 0, hurtBy: {}
        };

        this.schedule = this.makeSchedule();
        this.waveIdx = 0;
        this.setupHazard();
        if (this.kind === 'boss') { this.spawnBoss(); }
    }

    has (id) { return this.build.panes.includes(id); }
    roundel (id) { return this.build.roundels[id] || 0; }
    temper (id) { return this.build.tempers.includes(id); }

    // ------------------------------------------------------------------ setup

    buildGeometry ()
    {
        const A = this.arena;
        this.walls = [
            { ax: WALL, ay: WALL, bx: this.W - WALL, by: WALL, mat: 'stone' },
            { ax: this.W - WALL, ay: WALL, bx: this.W - WALL, by: this.H - WALL, mat: 'stone' },
            { ax: this.W - WALL, ay: this.H - WALL, bx: WALL, by: this.H - WALL, mat: 'stone' },
            { ax: WALL, ay: this.H - WALL, bx: WALL, by: WALL, mat: 'stone' },
            ...A.lead.map(s => ({ ...s, mat: 'lead' }))
        ];
        this.mirrors = (this.opts.mirrors ?? A.mirrorRoom) ? (A.mirrors || []).map(m => ({ ...m, mat: 'lead', mirror: true })) : [];
        this.walls.push(...this.mirrors);
        this.pews = A.pews.map(p => ({ ...p }));
        for (const p of this.pews)
        {
            const { x, y, w, h } = p;
            this.walls.push(
                { ax: x, ay: y, bx: x + w, by: y, mat: 'stone' }, { ax: x + w, ay: y, bx: x + w, by: y + h, mat: 'stone' },
                { ax: x + w, ay: y + h, bx: x, by: y + h, mat: 'stone' }, { ax: x, ay: y + h, bx: x, by: y, mat: 'stone' });
        }
        // A painted room's floor outline: stone walls for the beam, and the edge of where anything can stand.
        this.floor = A.floor || null;
        if (this.floor)
        {
            const F = A.wallLine || this.floor;
            for (let i = 0; i < F.length; i++) { const a = F[i]; const b = F[(i + 1) % F.length]; this.walls.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, mat: 'stone' }); }
        }
        this.pillars = A.pillars.map(p => ({ ...p }));
        this.hatch = A.hatch || null;      // a hole in the floor: it stops feet, and the beam passes over it
        this.baysGone = 0;                // how many of the arena's floor pieces have fallen
        this.bayT = A.bays ? 3 : 0;       // seconds until the next one does
        this.shafts = A.shafts.map(s => ({ ...s, dousedT: 0 }));
        // A room with spouts painted into its walls: Leadspouts wake only there, one per spout. Each
        // one's floor spot is under its mouth, as far down as it hangs, so the chest-high beam meets the mouth.
        this.spoutSpots = A.spouts ? A.spouts.map((sp, i) => this.spoutHome(sp, i)) : this.floor ? this.findSpoutSpots() : [];
    }

    setupHazard ()
    {
        const hz = this.arena.hazard;
        this.hazardT = 4;
        if (hz === 'thorns')
        {
            for (const [ x, y ] of [ [ 420, 200 ], [ 860, 200 ], [ 420, 520 ], [ 860, 520 ] ])
            {
                this.zones.push({ kind: 'thorns', x, y, r: 62, life: Infinity });
            }
        }
    }

    // Waves are rolled once, from the seed, before the fight starts: randomness decides what
    // you face, never what happens after you act.
    makeSchedule ()
    {
        if (this.kind === 'boss') { return []; }
        if (this.opts.waves) { return this.opts.waves.map(w => ({ ...w })); }      // a set-up practice fight
        if (this.opts.idea === 'panes') { return this.panesSchedule(); }
        if (this.opts.idea === 'evensong') { return this.evensongSchedule(); }
        const pool = DEPTH_POOL[Math.min(this.depth, DEPTH_POOL.length - 1)].filter(t => !(this.arena.without || []).includes(t));
        const len = FIGHT.length(this.depth) * (this.arena.tight || 1);
        let budget = FIGHT.budget(this.depth) * this.lvl.count * (this.arena.tight || 1);
        const out = [];
        if (this.kind === 'elite')
        {
            const elite = this.depth >= 7 ? 'fallen' : 'acolyte';
            out.push({ t: 2, type: elite, n: 1 });
            budget *= 0.45;
        }
        // The newest enemy for this depth always shows up, so it gets its moment.
        const newest = pool[pool.length - 1];
        let t = 1;
        let first = true;
        const gap = len / Math.max(6, budget / 5);
        while (budget > 0 && t < len)
        {
            let type = first && this.depth > 1 ? newest : weighted(this.rng, pool);
            if (first && this.depth === 1) { type = 'shardling'; }
            first = false;
            const g = FIGHT.groupSize[type];
            const n = this.rng.int(g[0], g[1]);
            out.push({ t, type, n });
            budget -= n * ENEMIES[type].cost;
            t += gap * this.rng.range(0.7, 1.3);
        }
        return out.sort((a, b) => a.t - b.t);
    }

    // Broken panes: Shardlings from three or four sides at once, and a few of the Lapsed between them, so
    // there is glass big enough to bend through. Deeper in, more of it is the Lapsed.
    panesSchedule ()
    {
        const budget = FIGHT.budget(this.depth) * this.lvl.count;
        const waves = 5;
        const gap = FIGHT.length(this.depth) * 0.75 / (waves - 1);
        const lapsed = Math.round(budget * (0.2 + 0.03 * this.depth) / ENEMIES.hollow.cost / (waves - 1));
        const shards = (budget - lapsed * (waves - 1) * ENEMIES.hollow.cost) / ENEMIES.shardling.cost / waves;
        const out = [];
        for (let w = 0; w < waves; w++)
        {
            const t = 1 + w * gap;
            const sides = w % 2 ? 4 : 3;
            const turn = this.rng.range(0, Math.PI * 2);
            for (let i = 0; i < sides; i++) { out.push({ t, type: 'shardling', n: Math.round(shards / sides), from: turn + i / sides * Math.PI * 2 }); }
            if (w < waves - 1) { for (let i = 0; i < lapsed; i++) { out.push({ t: t + gap * 0.5, type: 'hollow', n: 1, from: turn + (i + 0.5) / lapsed * Math.PI * 2 }); } }
        }
        return out.sort((a, b) => a.t - b.t);
    }

    // Evensong: a Choir Wraith far off, with its crowd between them. Each verse comes from another side,
    // and the last has two singers, so one shot can't end both songs. A Tomb Effigy walks along in the second.
    evensongSchedule ()
    {
        const budget = FIGHT.budget(this.depth) * this.lvl.count * 1.1;
        const verses = 3;
        const crowd = Math.max(4, Math.round((budget - (verses + 1) * ENEMIES.wraith.cost - ENEMIES.effigy.cost) / (verses + 1) / ENEMIES.hollow.cost));
        const gap = FIGHT.length(this.depth) * 0.3;
        const out = [];
        let side = this.rng.range(0, Math.PI * 2);
        for (let v = 0; v < verses; v++)
        {
            const t = 1 + v * gap;
            for (const from of v === verses - 1 ? [ side, side + Math.PI * 0.8 ] : [ side ])
            {
                out.push({ t, type: 'wraith', n: 1, from, far: true });
                const half = Math.floor(crowd / 2);
                out.push({ t, type: 'hollow', n: half, from: from - 0.2 }, { t, type: 'hollow', n: crowd - half, from: from + 0.2 });
                if (v === 1) { out.push({ t: t + 2, type: 'effigy', n: 1, from }); }
            }
            side += Math.PI * this.rng.range(0.6, 1.4);
        }
        return out;
    }

    // ------------------------------------------------------------------ main step

    // input: { mx, my, aim, beam, dash, flare } where dash and flare are presses this step.
    step (dt, input)
    {
        if (this.over) { return; }
        this.time += dt;
        if (input.dash) { this.dashQueued = this.time; }
        if (input.flare) { this.flareQueued = this.time; }
        if (input.tool) { this.toolQueued = this.time; }
        this.inp = input;

        this.updateSpawns(dt);
        this.updateHazards(dt);
        this.updatePlayer(dt);
        this.updateBeam(dt);
        this.updateFlare();
        this.updateTool(dt);
        this.updateScheduled(dt);
        this.updateMotes(dt);
        this.updateShots(dt);
        this.updateEnemies(dt);
        this.updateHostile(dt);
        this.processDeaths();
        this.updateEffects(dt);

        const p = this.player;
        if (p.ardor < 1) { this.stats.emptyTime += dt; }
        if (p.integrity <= 0) { this.end('shattered'); return; }
        if (this.kind === 'boss')
        {
            if (!this.enemies.some(e => e.type === 'carillon')) { this.end('cleared'); }
        }
        else if (this.waveIdx >= this.schedule.length && !this.pending.length && !this.warnings.length && !this.enemies.length)
        {
            this.end('cleared');
        }
    }

    // After a win Carre can still walk (and dash) to the exit door, and gather Ardor from the
    // light on the way. Nothing else moves.
    stroll (dt, input)
    {
        if (this.over !== 'cleared') { return; }
        this.zones.length = 0;
        this.time += dt;
        if (input.dash) { this.dashQueued = this.time; }
        // No firing on the way out: the beam only exists during the fight.
        this.inp = { ...input, beam: false, flare: false, tool: false };
        this.updateShafts(dt);
        this.updatePlayer(dt);
        this.gather(dt);
    }

    end (result)
    {
        this.over = result;
        this.endTime = this.time;
        // Drop the beam outright, or its last trace keeps being drawn while Carre walks out.
        this.beamFiring = false;
        this.beamTrace = null;
        this.beamTraces = [];
        this.peals.length = 0;
        this.beamDim = false;
        this.beamBrim = false;
        this.shot = null;
        recall(this, 'let');
        this.sweep = null;
        this.sweepTrail = [];
        this.sweepTurn = 0;
        this.pealTrace = null;
        this.player.filling = false;
        this.player.fill = 0;
        this.player.beamHeld = 0;
        this.player.pulseT = 0;
        this.fx('hum', { level: 0 });
        this.fx(result === 'cleared' ? 'clear' : 'shatter-player');
    }

    // ------------------------------------------------------------------ spawning

    updateSpawns (dt)
    {
        while (this.waveIdx < this.schedule.length && this.time >= this.schedule[this.waveIdx].t - FIGHT.spawnWarning)
        {
            const w = this.schedule[this.waveIdx++];
            const spot = w.type === 'leadspout' ? null : w.from !== undefined ? this.sideSpot(w.from, w.far) : w.x === undefined ? this.spawnSpot() : w;
            this.warnings.push({ ...w, x: spot ? spot.x : 0, y: spot ? spot.y : 0, t: FIGHT.spawnWarning, total: FIGHT.spawnWarning });
            if (w.type === 'shardling') { this.fx('chime'); }
        }
        for (let i = this.warnings.length - 1; i >= 0; i--)
        {
            const wr = this.warnings[i];
            wr.t -= dt;
            if (wr.t > 0) { continue; }
            for (let n = 0; n < wr.n; n++)
            {
                if (wr.type === 'leadspout') { const s = this.wallSpot(); if (s) { this.pending.push({ type: wr.type, x: s.x, y: s.y, spout: s.spout }); } continue; }
                const spread = wr.type === 'shardling' ? 28 : 70;
                if (wr.exact) { this.pending.push({ type: wr.type, x: wr.x, y: wr.y }); continue; }
                this.pending.push({ type: wr.type, x: clamp(wr.x + this.rng.range(-spread, spread), 60, this.W - 60), y: clamp(wr.y + this.rng.range(-spread, spread), 60, this.H - 60) });
            }
            this.warnings.splice(i, 1);
        }
        while (this.pending.length && this.enemies.length < FIGHT.maxAlive)
        {
            const s = this.pending.shift();
            const e = this.spawn(s.type, s.x, s.y);
            if (s.spout !== undefined) { e.spout = s.spout; }
            if (this.arena.lapsedR && s.type === 'hollow') { e.r = this.arena.lapsedR; }
        }
    }

    spawnSpot ()
    {
        const p = this.player;
        const m = 70;
        for (let tries = 0; tries < 30; tries++)
        {
            const edge = this.rng.int(0, 3);
            const x = edge === 1 ? this.W - m : edge === 3 ? m : this.rng.range(m, this.W - m);
            const y = edge === 0 ? m : edge === 2 ? this.H - m : this.rng.range(m, this.H - m);
            if (Math.hypot(x - p.x, y - p.y) > 320 && !this.blocked(x, y, 30)) { return { x, y }; }
        }
        if (!this.floor) { return { x: m, y: m }; }
        // Painted room: its corners are off the floor, so take the open floor spot farthest from him.
        let best = null;
        for (let y = m; y <= this.H - m; y += 40)
        {
            for (let x = m; x <= this.W - m; x += 40)
            {
                const d = Math.hypot(x - p.x, y - p.y);
                if ((!best || d > best.d) && !this.blocked(x, y, 30)) { best = { x, y, d }; }
            }
        }
        return best ? { x: best.x, y: best.y } : { x: p.x, y: p.y };
    }

    // Open floor on one side of him: just out of reach, or far off for a singer. The room may not
    // reach that way, so it takes the spot closest to that direction.
    sideSpot (from, far)
    {
        const p = this.player;
        const lo = far ? 460 : 320;
        const hi = far ? 640 : 450;
        let best = null;
        for (let y = 70; y <= this.H - 70; y += 40)
        {
            for (let x = 70; x <= this.W - 70; x += 40)
            {
                const d = Math.hypot(x - p.x, y - p.y);
                if (d < lo || d > hi || this.blocked(x, y, 30)) { continue; }
                const off = Math.abs(Math.atan2(Math.sin(Math.atan2(y - p.y, x - p.x) - from), Math.cos(Math.atan2(y - p.y, x - p.x) - from)));
                if (!best || off < best.off) { best = { x, y, off }; }
            }
        }
        return best || this.spawnSpot();
    }

    // Leadspouts cling to the walls. Returns null when a painted room has nowhere to put one.
    wallSpot ()
    {
        const p = this.player;
        const away = (s) => Math.hypot(s.x - p.x, s.y - p.y);
        // Each Leadspout gets its own stretch of wall: two side by side read as one lump of stone.
        const others = [ ...this.enemies.filter(e => e.type === 'leadspout' && !e.dead), ...this.pending.filter(q => q.type === 'leadspout') ];
        const free = (s) => !others.some(o => Math.hypot(o.x - s.x, o.y - s.y) < SPOUT_GAP);
        if (this.arena.spouts)
        {
            // Painted spouts: a free one away from him, or the farthest free one. All awake: none comes.
            const open = this.spoutSpots.filter(s => !others.some(o => o.spout === s.spout));
            if (!open.length) { return null; }
            const far = open.filter(s => away(s) > 200);
            const s = far.length ? this.rng.pick(far) : open.reduce((a, b) => away(b) > away(a) ? b : a);
            return { x: s.x, y: s.y, spout: s.spout };
        }
        if (this.floor)
        {
            // Painted room: a spot just inside a random stretch of the floor's outline.
            for (let tries = 0; tries < 30; tries++)
            {
                const i = this.rng.int(0, this.floor.length - 1);
                const s = this.spoutSpotOn(i, this.rng.range(0.15, 0.85));
                if (s && away(s) > 200 && free(s)) { return s; }
            }
            // Unlucky: pick from the spots known to work, or the farthest one if he is near them all.
            // If every wall spot is taken, this one doesn't come.
            const open = this.spoutSpots.filter(free);
            if (!open.length) { return null; }
            const far = open.filter(s => away(s) > 200);
            const s = far.length ? this.rng.pick(far) : open.reduce((a, b) => away(b) > away(a) ? b : a);
            return { x: s.x, y: s.y };
        }
        for (let tries = 0; tries < 30; tries++)
        {
            const edge = this.rng.int(0, 3);
            const x = edge === 1 ? this.W - WALL - 16 : edge === 3 ? WALL + 16 : this.rng.range(120, this.W - 120);
            const y = edge === 0 ? WALL + 16 : edge === 2 ? this.H - WALL - 16 : this.rng.range(120, this.H - 120);
            if (free({ x, y }) && Math.hypot(x - p.x, y - p.y) > 200) { return { x, y }; }
        }
        return { x: this.W / 2, y: WALL + 16 };
    }

    // Where a painted spout's Leadspout stands: under the mouth by its hang height, or the nearest
    // open floor straight up or down from there if a wall or pillar base is in the way.
    spoutHome (sp, i)
    {
        const x = sp.mouth.x;
        const y0 = sp.mouth.y + ENEMIES.leadspout.hang;
        for (let d = 0; d < 200; d += 4)
        {
            for (const y of [ y0 + d, y0 - d ]) { if (y > sp.mouth.y && !this.blocked(x, y, 16)) { return { x, y, spout: i }; } }
        }
        return { x, y: y0, spout: i };
    }

    // The Leadspout spot on stretch i of a painted floor's outline, u of the way along it, or null
    // if one can't hang there.
    spoutSpotOn (i, u)
    {
        const F = this.floor;
        const a = F[i]; const b = F[(i + 1) % F.length];
        // Only real walls: not the open picture edge (the room goes on past it), not tiny nooks.
        const edgeOfPicture = (a.y >= this.H - 2 && b.y >= this.H - 2) || (a.x >= this.W - 2 && b.x >= this.W - 2) || (a.x <= 2 && b.x <= 2);
        if (edgeOfPicture || Math.hypot(b.x - a.x, b.y - a.y) < 120) { return null; }
        let x = a.x + (b.x - a.x) * u; let y = a.y + (b.y - a.y) * u;
        const nx = -(b.y - a.y); const ny = b.x - a.x; const l = Math.hypot(nx, ny) || 1;
        for (const sgn of [ 1, -1 ]) { const tx = x + sgn * nx / l * 22; const ty = y + sgn * ny / l * 22; if (!this.blocked(tx, ty, 14)) { x = tx; y = ty; break; } }
        // Not on the wall behind a pillar: the pillar would cover it, or it would look stuck to the pillar.
        const hidden = this.pillars.some(c => c.tall && y < c.y + c.r && Math.abs(x - c.x) < c.r * 1.3 + 60)
            || (this.arena.noSpout || []).some(q => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1);
        // Nor on a mirror, which it would cover.
        return hidden || this.nearMirror(x, y, 40) || this.blocked(x, y, 14) ? null : { x, y };
    }

    // Every spot that works, about 40 units apart along the walls.
    findSpoutSpots ()
    {
        const out = [];
        const F = this.floor;
        for (let i = 0; i < F.length; i++)
        {
            const a = F[i]; const b = F[(i + 1) % F.length];
            const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 0.7 / 40));
            for (let k = 0; k <= n; k++) { const s = this.spoutSpotOn(i, 0.15 + 0.7 * k / n); if (s) { out.push(s); } }
        }
        return out;
    }

    blocked (x, y, r)
    {
        if (this.floor && (!pointInPolygon(x, y, this.floor) || nearestOnPolygon(x, y, this.floor).d < r)) { return true; }
        if (this.hatch && (pointInPolygon(x, y, this.hatch) || nearestOnPolygon(x, y, this.hatch).d < r)) { return true; }
        for (const c of this.pillars) { if (Math.hypot(x - c.x, y - c.y) < c.r + r) { return true; } }
        for (const p of this.pews) { if (x > p.x - r && x < p.x + p.w + r && y > p.y - r && y < p.y + p.h + r) { return true; } }
        return this.nearMirror(x, y, r + 3);
    }

    nearMirror (x, y, d) { return this.mirrors.some(m => segmentDistance(x, y, m) < d); }

    // Can Carre stand anywhere within r of this point? Looks along 48 directions every 6 units.
    inReach (x, y, r)
    {
        if (!this.floor) { return true; }
        for (let d = r; d > 0; d -= 6)
        {
            for (let k = 0; k < 48; k++) { const a = k * Math.PI / 24; if (!this.blocked(x + Math.cos(a) * d, y + Math.sin(a) * d, this.player.r)) { return true; } }
        }
        return !this.blocked(x, y, this.player.r);
    }

    spawn (type, x, y)
    {
        const d = ENEMIES[type];
        const hp = d.hp * this.lvl.hp;
        const e = {
            id: this.nextId++, type, x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: d.radius, hp, maxHp: hp, mat: d.mat,
            elite: !!d.elite, boss: !!d.boss,
            flash: 0, dead: false, state: 'walk', stateT: 0, cd: this.rng.range(0.5, 1.5),
            jx: this.rng.range(-30, 30), jy: this.rng.range(-30, 30),
            glareT: 0, seenX: 0, seenY: 0, resistN: 0, resistT: 0, tollT: 0, tollHit: null, buffT: 0,
            facing: 0, staggerT: 0, killDx: 0, killDy: 0, killSource: null, inShaftAtDeath: false,
            spawnT: 0.25, aimX: 0, aimY: 0, beamContact: 0, t: 0
        };
        e.facing = Math.atan2(this.player.y - y, this.player.x - x);
        this.enemies.push(e);
        return e;
    }

    spawnBoss ()
    {
        const at = this.arena.boss;        // rooms built around the bell say where it hangs and how big a target it is
        const b = this.spawn('carillon', at ? at.x : this.W / 2, at ? at.y : 150);
        if (at) { b.r = at.r; }
        if (this.arena.startHp) { b.hp = b.maxHp * this.arena.startHp; }
        b.phase = 1;
        b.ringT = 2.5;
        b.ropeA = 0;
        b.crowdT = 4;
        b.breakT = 3;
        b.spawnT = 0;
        for (const [ x, y ] of this.arena.ringers || [])
        {
            // The Lapsed at the bell ropes: glass that stands still, does nothing and can't be broken.
            const e = this.spawn('hollow', x, y);
            e.ringer = true; e.r = this.arena.ringerR; e.spawnT = 0;
        }
        this.say('cendre', LINES.carillon[0]);
    }

    say (saint, text)
    {
        this.lines.push({ saint, text, t: 4 });
        if (this.lines.length > 2) { this.lines.shift(); }
        this.fx('line', { saint, text });
    }

    // ------------------------------------------------------------------ hazards

    // A doused shaft lights again once its time is up.
    updateShafts (dt) { for (const s of this.shafts) { s.dousedT = Math.max(0, s.dousedT - dt); } }

    updateHazards (dt)
    {
        const hz = this.arena.hazard;
        this.hazardT -= dt;
        this.updateShafts(dt);
        if (this.hazardT <= 0)
        {
            if (hz === 'glassfall')
            {
                this.hazardT = 6;
                for (let i = 0; i < 2; i++)
                {
                    const z = { kind: 'mark', x: this.rng.range(140, this.W - 140), y: this.rng.range(120, this.H - 120), r: 42, t: 1.2, life: 1.2, then: 'glass' };
                    // Behind a wall it could never matter: nothing is shown and nothing lands.
                    if (!this.inReach(z.x, z.y, z.r + this.player.r * 0.5)) { z.kind = 'missed'; z.r = 0; }
                    this.zones.push(z);
                }
            }
            else if (hz === 'fire')
            {
                this.hazardT = 9;
                const z = { kind: 'fire', x: this.rng.range(160, this.W - 160), y: this.rng.range(140, this.H - 140), r: 18, grow: 5, max: 70, life: 13 };
                if (this.inReach(z.x, z.y, z.max + this.player.r * 0.5)) { this.zones.push(z); }
            }
            else if (hz === 'stairs')
            {
                this.hazardT = 6;
                const a = this.rng.range(0, Math.PI * 2);
                this.zones.push({ kind: 'mark', x: this.W / 2 + Math.cos(a) * 230, y: this.H / 2 + Math.sin(a) * 210, r: 60, t: 1.5, life: 1.5, then: 'pit' });
            }
            else { this.hazardT = 999; }
        }
    }

    // ------------------------------------------------------------------ player

    updatePlayer (dt)
    {
        const p = this.player;
        const { mx, my, aim } = this.inp;
        p.aim = aim;
        p.dashCd = Math.max(0, p.dashCd - dt);
        p.invuln = Math.max(0, p.invuln - dt);
        p.hurtFlash = Math.max(0, p.hurtFlash - dt);
        p.slowT = Math.max(0, p.slowT - dt);
        p.flareCd = Math.max(0, p.flareCd - dt);
        p.haloCd = Math.max(0, p.haloCd - dt);

        if (p.dashT <= 0 && p.dashCd <= 0 && this.time - this.dashQueued <= PLAYER.dash.buffer)
        {
            let dx = mx;
            let dy = my;
            if (Math.hypot(dx, dy) < 0.1) { dx = Math.cos(aim); dy = Math.sin(aim); }
            const l = Math.hypot(dx, dy) || 1;
            p.dashDx = dx / l; p.dashDy = dy / l;
            p.dashT = PLAYER.dash.duration;
            p.dashCd = PLAYER.dash.cooldown;
            p.invuln = Math.max(p.invuln, PLAYER.dash.duration + PLAYER.dash.invulnExtra);
            this.dashQueued = -99;
            this.stats.dashes++;
            this.fx('dash');
            if (this.has('proclamation')) { this.glareArea(p.x, p.y, 110); this.rings.push(ring(p.x, p.y, 110, 0.25, 'aurel')); }
        }

        if (p.dashT > 0)
        {
            p.dashT -= dt;
            p.vx = p.dashDx * PLAYER.dash.speed;
            p.vy = p.dashDy * PLAYER.dash.speed;
            p.trail.push({ x: p.x, y: p.y, t: 0.18 });
            if (p.dashT <= 0)
            {
                p.vx *= 0.35; p.vy *= 0.35;
                if (this.has('bellRope')) { this.toll(p.x, p.y, 90, 1); }
            }
        }
        else
        {
            let slow = p.slowT > 0 ? ENEMIES.hollow.slow : 1;
            for (const z of this.zones)
            {
                if ((z.kind === 'thorns' || z.kind === 'dark') && Math.hypot(p.x - z.x, p.y - z.y) < z.r) { slow = Math.min(slow, z.kind === 'thorns' ? 0.55 : ENEMIES.acolyte.poolSlow); }
            }
            const tx = mx * p.speed * slow;
            const ty = my * p.speed * slow;
            const rate = (Math.hypot(mx, my) > 0.1 ? PLAYER.accel : PLAYER.decel) * dt;
            p.vx = approach(p.vx, tx, rate);
            p.vy = approach(p.vy, ty, rate);
        }

        const pd = Math.exp(-8 * dt);
        p.x += (p.vx + p.pushX) * dt;
        p.y += (p.vy + p.pushY) * dt;
        p.pushX *= pd; p.pushY *= pd;
        if (this.arena.ringers) { for (const e of this.enemies) { if (e.ringer) { pushCircleFromCircle(p, p.r, e.x, e.y, 20); } } }
        this.collide(p, p.r);
        for (let i = p.trail.length - 1; i >= 0; i--) { p.trail[i].t -= dt; if (p.trail[i].t <= 0) { p.trail.splice(i, 1); } }

        // Hazards that touch Carré.
        for (const z of this.zones)
        {
            const inside = Math.hypot(p.x - z.x, p.y - z.y) < z.r + p.r * 0.5;
            if (!inside) { continue; }
            if (z.kind === 'fire') { this.hurtTick(8 * dt, 'Chapel fire'); }
            if (z.kind === 'pit') { this.hurtTick(10 * dt, 'Falling stairs'); }
        }
        const s = this.inShaft(p.x, p.y);
        if (s && s.lens && !this.beamFiring) { this.hurtTick(LIGHT.lensCrack * dt, 'Lens shaft'); }
    }

    // Small continuous damage that skips hit-stop and invulnerability frames.
    hurtTick (amount, source)
    {
        const p = this.player;
        if (p.dashT > 0) { return; }
        p.integrity -= amount;
        this.stats.damageTaken += amount;
        this.stats.lastHitBy = source;
        this.stats.hurtBy[source] = (this.stats.hurtBy[source] || 0) + amount;
    }

    hurt (amount, source, from)
    {
        const p = this.player;
        if (p.invuln > 0 || p.dashT > 0) { return false; }
        p.integrity -= amount;
        p.invuln = PLAYER.hurtInvuln;
        p.hurtFlash = 0.12;
        this.stats.damageTaken += amount;
        this.stats.hitsTaken++;
        this.stats.lastHitBy = source;
        this.stats.hurtBy[source] = (this.stats.hurtBy[source] || 0) + amount;
        this.fx('hurt');
        if (this.has('traceryHalo') && p.haloCd <= 0)
        {
            p.haloCd = 8;
            this.glareArea(p.x, p.y, 120);
            this.rings.push(ring(p.x, p.y, 120, 0.3, 'aurel'));
        }
        if (from && from.dead === false && this.has('traceryHalo')) { this.glare(from, STATUS.glare.time); }
        return true;
    }

    knockPlayer (nx, ny, force)
    {
        const k = this.has('deafEar') ? 0.4 : 1;
        this.player.pushX += nx * force * k;
        this.player.pushY += ny * force * k;
    }

    collide (o, r)
    {
        const before = o.x + o.y * 10000;
        o.x = clamp(o.x, WALL + r, this.W - WALL - r);
        o.y = clamp(o.y, WALL + r, this.H - WALL - r);
        let hit = before !== o.x + o.y * 10000;
        if (this.floor && containCircleInPolygon(o, r, this.floor)) { hit = true; }
        if (this.hatch && pushCircleFromPolygon(o, r, this.hatch)) { hit = true; }
        for (const c of this.pillars) { if (pushCircleFromCircle(o, r, c.x, c.y, c.r)) { hit = true; } }
        for (const w of this.walls) { if (w.mat === 'lead' && pushCircleFromSegment(o, r, w.ax, w.ay, w.bx, w.by, 3)) { hit = true; } }
        for (const p of this.pews)
        {
            const cx = clamp(o.x, p.x, p.x + p.w);
            const cy = clamp(o.y, p.y, p.y + p.h);
            const dx = o.x - cx;
            const dy = o.y - cy;
            const d = Math.hypot(dx, dy);
            if (d < r)
            {
                hit = true;
                if (d > 1e-6) { o.x = cx + dx / d * r; o.y = cy + dy / d * r; }
                else { o.y = p.y - r; }
            }
        }
        return hit;
    }

    inShaft (x, y)
    {
        for (const s of this.shafts)
        {
            if (s.dousedT > 0 || x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) { continue; }
            if (!s.shape || pointInPolygon(x, y, s.shape)) { return s; }
        }
        return null;
    }

    nearWall (x, y)
    {
        if (x < WALL + 60 || y < WALL + 60 || x > this.W - WALL - 60 || y > this.H - WALL - 60) { return true; }
        if (this.floor && nearestOnPolygon(x, y, this.floor).d < 60) { return true; }
        for (const c of this.pillars) { if (Math.hypot(x - c.x, y - c.y) < c.r + 60) { return true; } }
        for (const p of this.pews) { if (x > p.x - 50 && x < p.x + p.w + 50 && y > p.y - 50 && y < p.y + p.h + 50) { return true; } }
        return false;
    }

    // ------------------------------------------------------------------ light

    beamWorld ()
    {
        const mirrors = this.litter.slice();
        for (const e of this.enemies)
        {
            if (e.type === 'effigy' && !e.weeper && !e.dead && e.staggerT <= 0 && e.spawnT <= 0) { mirrors.push(shieldSeg(e)); }
        }
        return { walls: this.walls, litter: mirrors, pillars: this.pillars, enemies: this.enemies.filter(e => !e.dead && e.spawnT <= 0) };
    }

    // Where the beam starts and which way it points: from Carre, or from the Standing Lens once it is planted.
    beamFrom ()
    {
        const p = this.player, q = this.planted;
        return q ? { x: q.x, y: q.y, a: q.a } : { x: p.x, y: p.y, a: (this.sweep ? this.sweep.a : p.aim) + this.sweepTurn };
    }

    // The beam traces this frame: one, or three for the Prism. Dim when the gauge is empty.
    beamShape (dim)
    {
        const from = this.beamFrom();
        const L = LENSES[this.build.lens || 'clear'];
        const lens = this.build.lens || 'clear';
        let opts = this.beamRules;
        if (lens === 'burning') { opts = { ...opts, maxGlassBends: Math.min(L.bends, opts.maxGlassBends) }; }
        if (lens === 'prism') { opts = { ...opts, maxLen: opts.maxLen * L.lenMul }; }
        if (this.lighthouse) { opts = sweepRules(opts, dim); }
        else if (dim) { opts = { ...opts, maxLen: opts.maxLen * LIGHT.dim.lenMul, maxGlassBends: 0, maxTotal: 0, stopAtFirst: true }; }
        const world = this.beamWorld();
        if (lens !== 'prism') { return [ traceBeam(world, from.x, from.y, from.a, opts) ]; }
        const out = [];
        const step = L.spreadDeg * Math.PI / 180;
        for (let i = 0; i < L.count; i++) { out.push(traceBeam(world, from.x, from.y, from.a + (i - (L.count - 1) / 2) * step, opts)); }
        return out;
    }

    updateBeam (dt)
    {
        const p = this.player;
        p.beamLocked = false;
        if (this.shutter) { updateShutter(this, dt); return; }
        if (this.lighthouse) { updateLighthouse(this, dt); return; }
        const firing = this.standing ? updateStanding(this, dt) : this.inp.beam && p.dashT <= 0;
        const wasFiring = this.beamFiring;
        this.beamFiring = firing;

        if (firing)
        {
            if (!wasFiring) { p.brimT = p.ardor >= LIGHT.maxArdor - 0.5 ? LIGHT.brim.time : 0; }
            const dim = p.ardor <= 0;
            this.beamDim = dim;
            p.brimT = dim ? 0 : Math.max(0, (p.brimT || 0) - dt);
            this.beamBrim = p.brimT > 0;
            if (!dim) { p.ardor = Math.max(0, p.ardor - LIGHT.beamDrain * dt); }
            p.beamHeld += dt;
            const lens = this.build.lens || 'clear';
            const traces = this.beamShape(dim);
            const tr = traces[0];
            if (this.planted && !dim) { widen(this, tr, LENSES.standing.wide * this.planted.k); }
            if (!dim) { this.tally.time += dt; }
            // Herald's Gilt: two short gold rays fan out from every bend.
            if (this.has('heraldsGilt') && !dim) { this.gildRays(traces); }
            this.beamTraces = traces;
            this.beamTrace = tr;
            // Burning Glass heats up while the beam stays on the same first enemy.
            let mul = dim ? LIGHT.dim.dpsMul : 1;
            if (this.beamBrim) { mul *= LIGHT.brim.dpsMul; }
            if (lens === 'prism') { mul *= LENSES.prism.dpsMul; }
            if (this.planted)
            {
                const S = LENSES.standing;
                for (const e of onThread(this)) { this.damage(e, LIGHT.beam.dps * dt * mul * S.thread, 'beam', Math.cos(this.planted.a), Math.sin(this.planted.a), 0.6); }
                if (!dim) { mul *= 1 + (S.power - 1) * this.planted.k; }
            }
            if (lens === 'burning')
            {
                const B = LENSES.burning;
                const first = tr.hits.length ? tr.hits[0].id : null;
                if (first !== null && first === p.burnId) { p.burnT += dt; }
                else { p.burnId = first; p.burnT = 0; }
                this.beamHeat = Math.min(1, p.burnT / B.rampTime);
                mul *= B.rampMin + (B.rampMax - B.rampMin) * this.beamHeat;
            }
            const byId = new Map(this.enemies.map(e => [ e.id, e ]));
            const touched = new Set();
            for (const t of traces)
            {
                for (const h of t.hits)
                {
                    const e = byId.get(h.id);
                    if (!e || e.dead) { continue; }
                    touched.add(e.id);
                    let dmg = LIGHT.beam.dps * dt * mul * (t.ray ? LIGHT.gildRay.dpsMul : 1);
                    dmg *= this.bendMul(h);
                    if (this.has('prismPride') && h.bendsBefore >= 2) { dmg *= 2; }
                    if (this.has('heraldsGilt') && e.mat === 'glass') { this.glare(e, STATUS.glare.time); }
                    const dealt = this.damage(e, dmg, 'beam', h.dx, h.dy, 0.6);
                    if (!dim) { this.count(h, dealt, dt); }
                    e.beamContact += dt;
                    if (e.beamContact >= 0.25) { e.beamContact -= 0.25; this.beamHit(e); }
                }
            }
            for (const e of this.enemies) { if (!touched.has(e.id)) { e.beamContact = 0; } }
            const reflectPts = traces.flatMap(t => t.reflectPts);
            if (this.has('mirrorOfVanity') && reflectPts.length)
            {
                this.reflectGate -= dt;
                if (this.reflectGate <= 0)
                {
                    this.reflectGate = 0.5;
                    for (const q of reflectPts) { this.vanity(q); }
                }
            }
            if (this.has('bronzePeal'))
            {
                p.pulseT += dt;
                if (p.pulseT >= 1)
                {
                    p.pulseT -= 1;
                    this.peals.push({ d: 0, hit: new Set() });
                }
                this.updatePeals(dt, tr);
            }
            this.fx('hum', { level: dim ? 0.2 : 0.4 + 0.6 * (tr.bends + tr.reflections) / LIGHT.beam.maxTotal });
        }
        else
        {
            if (wasFiring && this.has('tollingPulse') && p.beamHeld >= 1 && this.beamTrace)
            {
                const end = this.beamTrace.points[this.beamTrace.points.length - 1];
                this.toll(end.x, end.y, 100, 1);
            }
            p.beamHeld = 0;
            p.pulseT = 0;
            p.brimT = 0;
            p.burnT = 0; p.burnId = null;
            this.peals.length = 0;
            this.beamTrace = null;
            this.beamTraces = [];
            this.beamDim = false;
            this.beamBrim = false;
            this.beamHeat = 0;
            this.fx('hum', { level: 0 });
            this.gather(dt);
        }
    }

    gildRays (traces)
    {
        const G = LIGHT.gildRay;
        const ro = { ...LIGHT.beam, maxLen: G.len, maxGlassBends: 0, maxTotal: 0 };
        const world = this.beamWorld();
        for (const t of traces.slice())
        {
            for (const b of t.bendPts)
            {
                for (const sg of [ -1, 1 ])
                {
                    const ray = traceBeam(world, b.x, b.y, b.a + sg * G.deg * Math.PI / 180, ro);
                    ray.ray = true;
                    traces.push(ray);
                }
            }
        }
    }

    // Mirror of Vanity: a flash where the beam reflects.
    vanity (q) { this.glareArea(q.x, q.y, 50); this.rings.push(ring(q.x, q.y, 50, 0.2, 'aurel')); }

    // Standing in window light or firelight fills his Ardor.
    gather (dt)
    {
        const p = this.player;
        const s = this.inShaft(p.x, p.y);
        if (s) { p.ardor = Math.min(LIGHT.maxArdor, p.ardor + (s.lens ? LIGHT.lensFill : LIGHT.shaftFill) * dt); }
        if (this.inFirelight(p.x, p.y))
        {
            const trickle = this.temper('banked') ? 8 : TOOLS.embers.trickle;
            p.ardor = Math.min(LIGHT.maxArdor, p.ardor + trickle * dt);
        }
    }

    // Bent light: glass focuses the beam, so what it hits after a bend takes more.
    // opts.bendBonus is how much more, for each bend up to opts.bendMax. The game asks for LIGHT.bendBonus; a fight that asks for nothing has none.
    bendMul (h)
    {
        return 1 + (this.opts.bendBonus || 0) * Math.min(h.bendsBefore, this.opts.bendMax || 1);
    }

    count (h, dealt, dt)
    {
        const c = this.tally;
        c.hits += dt; c.dealt += dealt;
        if (h.reflectsBefore) { c.reflected += dealt; }
        if (h.mirrorsBefore) { c.mirrored += dealt; }
        if (h.bendsBefore) { c.bent += dealt; }
        if (h.reflectsBefore && h.bendsBefore) { c.both += dealt; }
    }

    // Bronze Peal: a heavy ring rolls from Carre down the beam, hits and shoves what it passes,
    // and rings a small Toll when it reaches the end.
    updatePeals (dt, tr)
    {
        const P = LIGHT.peal;
        const pts = tr.points;
        let total = 0;
        for (let i = 0; i < pts.length - 1; i++) { total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y); }
        for (let k = this.peals.length - 1; k >= 0; k--)
        {
            const pl = this.peals[k];
            pl.d += P.speed * dt;
            if (pl.d >= total)
            {
                const end = pts[pts.length - 1];
                this.toll(end.x, end.y, 60, 0.65);
                this.peals.splice(k, 1);
                continue;
            }
            let d = pl.d;
            for (let i = 0; i < pts.length - 1; i++)
            {
                const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
                if (d > len) { d -= len; continue; }
                const ux = (pts[i + 1].x - pts[i].x) / (len || 1);
                const uy = (pts[i + 1].y - pts[i].y) / (len || 1);
                pl.x = pts[i].x + ux * d; pl.y = pts[i].y + uy * d;
                for (const e of this.enemies)
                {
                    if (e.dead || e.spawnT > 0 || pl.hit.has(e.id) || Math.hypot(e.x - pl.x, e.y - pl.y) > P.radius + e.r) { continue; }
                    pl.hit.add(e.id);
                    this.damage(e, P.damage, 'beam', ux, uy, P.shove);
                }
                break;
            }
        }
    }

    inFirelight (x, y)
    {
        for (const f of this.embers) { if (Math.hypot(x - f.x, y - f.y) < f.r) { return true; } }
        return false;
    }

    // Counted beam hits drive the Lantern Roundel: every 8th fires a jumping mote.
    beamHit (e)
    {
        const n = this.roundel('lantern');
        if (!n) { return; }
        const c = this.build.counters;
        c.beamHits = (c.beamHits || 0) + 1;
        if (c.beamHits % 8 !== 0) { return; }
        let from = e;
        let dmg = 18;
        const hitIds = new Set([ e.id ]);
        const path = [ { x: e.x, y: e.y } ];
        for (let j = 0; j < 1 + n; j++)
        {
            let best = null;
            let bd = 240;
            for (const o of this.enemies)
            {
                if (o.dead || hitIds.has(o.id) || o.spawnT > 0) { continue; }
                const d = Math.hypot(o.x - from.x, o.y - from.y);
                if (d < bd) { bd = d; best = o; }
            }
            if (!best) { break; }
            hitIds.add(best.id);
            this.damage(best, dmg, 'lantern', 0, 0, 0);
            path.push({ x: best.x, y: best.y });
            dmg *= 0.7;
            from = best;
        }
        if (path.length > 1) { this.rings.push({ kind: 'chain', path, t: 0.25, total: 0.25 }); this.fx('mote'); }
    }

    updateFlare ()
    {
        const F = LIGHT.flare;
        const p = this.player;
        if (p.flareCd > 0 || this.time - this.flareQueued > 0.15) { return; }
        this.flareQueued = -99;
        p.flareCd = F.cooldown;
        this.stats.flares++;
        const power = p.ardor;
        const full = power >= LIGHT.maxArdor - 1;
        const radius = F.baseRadius + F.radiusPerArdor * power;
        const damage = power > 0 ? F.baseDamage + F.damagePerArdor * power : 0;
        p.ardor = 0;
        let hit = false;
        for (const e of this.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const dx = e.x - p.x;
            const dy = e.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d > radius + e.r) { continue; }
            const nx = d > 0 ? dx / d : 1;
            const ny = d > 0 ? dy / d : 0;
            const fall = 1 - Math.min(1, d / (radius + e.r));
            const kb = power > 0 ? F.knockback * (0.4 + 0.6 * fall) : F.emptyShove * (0.5 + 0.5 * fall);
            if (damage > 0) { this.damage(e, damage, 'flare', nx, ny, 0); }
            const kt = ENEMIES[e.type].knock;
            e.kx += nx * kb * kt; e.ky += ny * kb * kt;
            if (this.has('sunburst')) { this.glare(e, STATUS.glare.time); }
            // A Flare breaks wind-ups and charges.
            if (e.state === 'windup' || e.state === 'charge') { e.state = 'walk'; e.cd = 1; e.staggerT = Math.max(e.staggerT, 0.6); }
            hit = true;
        }
        this.rings.push(ring(p.x, p.y, radius, 0.28, this.has('sunburst') ? 'aurel' : 'light', power));
        this.fx('flare', { power, hit });
        if (this.has('greatBell')) { this.bells.push({ x: p.x, y: p.y, t: 0, rung: 0 }); }
        if (this.has('pealOnTheHour') && full)
        {
            for (let i = 0; i < 3; i++) { this.scheduled.push({ t: 0.35 * i + 0.05, follow: true, r: 110, k: 1 }); }
        }
    }

    updateScheduled (dt)
    {
        const p = this.player;
        for (let i = this.scheduled.length - 1; i >= 0; i--)
        {
            const s = this.scheduled[i];
            s.t -= dt;
            if (s.t <= 0) { this.toll(s.follow ? p.x : s.x, s.follow ? p.y : s.y, s.r, s.k); this.scheduled.splice(i, 1); }
        }
        for (let i = this.bells.length - 1; i >= 0; i--)
        {
            const b = this.bells[i];
            b.t += dt;
            if (b.t >= 0.25 + 0.6 * b.rung) { b.rung++; this.toll(b.x, b.y, 110, 1); }
            if (b.rung >= 3) { this.bells.splice(i, 1); this.fx('crack'); }
        }
    }

    // Toll: a ring of force; enemies slammed into walls or each other take impact damage.
    toll (x, y, radius, k)
    {
        const T = STATUS.toll;
        let scale = 1;
        if (this.has('carillon') && this.time - this.lastToll <= 2) { scale = 1.25; }
        this.lastToll = this.time;
        const r = radius * scale;
        const gild = this.has('gildedCarillon');
        this.stats.tolls++;
        for (const e of this.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const dx = e.x - x;
            const dy = e.y - y;
            const d = Math.hypot(dx, dy);
            if (d > r + e.r) { continue; }
            const nx = d > 0 ? dx / d : 1;
            const ny = d > 0 ? dy / d : 0;
            const force = T.knock * k * scale * (0.5 + 0.5 * (1 - d / (r + e.r)));
            const kt = ENEMIES[e.type].knock;
            e.kx += nx * force * kt; e.ky += ny * force * kt;
            e.tollT = T.impactWindow;
            e.tollHit = new Set();
            e.tollPower = k * scale;
            if (e.type === 'effigy') { e.staggerT = ENEMIES.effigy.stagger; }
            if (e.state === 'charge') { e.state = 'walk'; e.cd = 1; }
            if (gild) { this.glare(e, STATUS.glare.time); }
        }
        this.rings.push(ring(x, y, r, 0.3, 'cendre'));
        this.fx('toll', { k });
    }

    impact (e, other)
    {
        let dmg = STATUS.toll.impact * (e.tollPower || 1);
        if (other && this.has('gildedCarillon') && e.glareT > 0 && other.glareT > 0) { dmg *= 2; }
        this.damage(e, dmg, 'toll', 0, 0, 0);
        if (other) { this.damage(other, dmg, 'toll', 0, 0, 0); }
        this.fx('impact', { x: e.x, y: e.y });
    }

    glare (e, time)
    {
        if (e.dead) { return; }
        let t = time;
        if (e.elite || e.boss)
        {
            if (e.glareT > 0) { return; }
            t = time / Math.pow(2, e.resistN);
            if (t < STATUS.resist.min) { return; }
            e.resistN++;
            e.resistT = STATUS.resist.reset;
        }
        if (e.glareT <= 0) { this.stats.glares++; e.seenX = this.player.x; e.seenY = this.player.y; }
        e.glareT = Math.max(e.glareT, t);
    }

    glareArea (x, y, r)
    {
        for (const e of this.enemies) { if (!e.dead && e.spawnT <= 0 && Math.hypot(e.x - x, e.y - y) < r + e.r) { this.glare(e, STATUS.glare.time); } }
    }

    // ------------------------------------------------------------------ tool

    // The tool is pressed, never automatic. A press shortly before the cooldown ends still goes off.
    updateTool (dt)
    {
        const p = this.player;
        p.toolT = Math.max(0, p.toolT - dt);
        const T = TOOLS[this.build.tool];
        if (this.build.tool === 'embers') { this.updateFires(dt); }
        if (this.toolQueued === null || this.time - this.toolQueued > PLAYER.dash.buffer || p.toolT > 0) { return; }
        this.toolQueued = null;
        p.toolT = T.cooldown;
        if (this.build.tool === 'embers')
        {
            let tx = p.x + Math.cos(p.aim) * T.throw;
            let ty = p.y + Math.sin(p.aim) * T.throw;
            // Land on the floor: step back toward Carre until the spot is open.
            for (let k = 1; k > 0 && this.blocked(tx, ty, 0); k -= 0.1) { tx = p.x + Math.cos(p.aim) * T.throw * k; ty = p.y + Math.sin(p.aim) * T.throw * k; }
            this.embers.push({ x: tx, y: ty, r: T.radius * (this.temper('stoked') ? 4 / 3 : 1), life: T.life, total: T.life });
            this.fx('shot');
            return;
        }
        for (let i = 0; i < T.count; i++)
        {
            const a = p.aim + (i - (T.count - 1) / 2) * T.spread;
            this.shots.push({ x: p.x, y: p.y, dx: Math.cos(a), dy: Math.sin(a), dist: 0, pierce: this.temper('keen') ? 1 : 0, hit: new Set() });
        }
        this.fx('shards');
    }

    updateFires (dt)
    {
        const T = TOOLS.embers;
        for (let i = this.embers.length - 1; i >= 0; i--)
        {
            const f = this.embers[i];
            f.life -= dt;
            if (f.life <= 0) { this.embers.splice(i, 1); continue; }
            for (const e of this.enemies)
            {
                if (e.dead || e.spawnT > 0 || Math.hypot(e.x - f.x, e.y - f.y) > f.r + e.r) { continue; }
                const key = 'fire' + e.id;
                if ((this.contact.get(key) || 0) > this.time) { continue; }
                this.contact.set(key, this.time + T.hitGap);
                const dx = e.x - f.x;
                const dy = e.y - f.y;
                const d = Math.hypot(dx, dy) || 1;
                this.damage(e, T.damage, 'tool', dx / d, dy / d, 30);
                this.toolHit(e, e.x, e.y);
            }
        }
    }

    toolHit (e, x, y)
    {
        if (this.has('giltEdge')) { this.glare(e, STATUS.glare.time); }
        if (this.has('bellClapper'))
        {
            const c = this.build.counters;
            c.toolHits = (c.toolHits || 0) + 1;
            if (c.toolHits % 4 === 0) { this.toll(x, y, 60, 0.65); }
        }
    }

    updateShots (dt)
    {
        const S = TOOLS.shardcast;
        for (let i = this.shots.length - 1; i >= 0; i--)
        {
            const b = this.shots[i];
            const mv = S.speed * dt;
            b.x += b.dx * mv; b.y += b.dy * mv; b.dist += mv;
            let gone = false;
            for (const e of this.enemies)
            {
                if (e.dead || e.spawnT > 0 || b.hit.has(e.id) || Math.hypot(e.x - b.x, e.y - b.y) > e.r + 3) { continue; }
                b.hit.add(e.id);
                let dmg = S.damage;
                if (e.type === 'effigy' && !e.weeper && e.staggerT <= 0 && facingHit(e, b.dx, b.dy)) { dmg *= 0.25; }
                this.damage(e, dmg, 'tool', b.dx, b.dy, 90);
                this.toolHit(e, e.x, e.y);
                if (this.temper('splinter'))
                {
                    const a = Math.atan2(b.dy, b.dx);
                    this.addLitter(e.x, e.y, Math.cos(a + 0.7), Math.sin(a + 0.7), LIGHT.litter.toolLife, true);
                    this.addLitter(e.x, e.y, Math.cos(a - 0.7), Math.sin(a - 0.7), LIGHT.litter.toolLife, true);
                }
                if (b.pierce-- <= 0) { gone = true; break; }
            }
            if (gone) { this.shots.splice(i, 1); continue; }
            const out = b.x < WALL || b.y < WALL || b.x > this.W - WALL || b.y > this.H - WALL || this.blocked(b.x, b.y, 0);
            if (out || b.dist >= S.range)
            {
                if (!out) { this.addLitter(b.x, b.y, b.dx, b.dy, LIGHT.litter.toolLife, true); }
                this.shots.splice(i, 1);
            }
        }
    }

    nearest (x, y, range)
    {
        let best = null;
        let bd = range;
        for (const e of this.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const d = Math.hypot(e.x - x, e.y - y);
            if (d < bd) { bd = d; best = e; }
        }
        return best;
    }

    updateMotes (dt)
    {
        const p = this.player;
        for (let i = this.motes.length - 1; i >= 0; i--)
        {
            const m = this.motes[i];
            m.life -= dt;
            const dx = p.x - m.x;
            const dy = p.y - m.y;
            const d = Math.hypot(dx, dy);
            if (d < LIGHT.motePickupRadius) { m.x += dx / (d || 1) * 520 * dt; m.y += dy / (d || 1) * 520 * dt; }
            if (d < p.r + 6) { p.ardor = Math.min(LIGHT.maxArdor, p.ardor + m.value); this.fx('pickup'); this.motes.splice(i, 1); continue; }
            if (m.life <= 0) { this.motes.splice(i, 1); }
        }
        for (let i = this.pickups.length - 1; i >= 0; i--)
        {
            const c = this.pickups[i];
            c.life -= dt;
            if (Math.hypot(p.x - c.x, p.y - c.y) < p.r + 12)
            {
                p.integrity = Math.min(p.maxIntegrity, p.integrity + c.heal);
                this.fx('heal');
                this.pickups.splice(i, 1);
                continue;
            }
            if (c.life <= 0) { this.pickups.splice(i, 1); }
        }
    }

    // ------------------------------------------------------------------ enemies

    // Where an enemy should walk to reach a spot: straight there, or first to the corner of the hatch
    // that makes the shortest way around it.
    aroundHatch (e, x, y)
    {
        const xs = this.hatch.map(q => q.x); const ys = this.hatch.map(q => q.y);
        const box = (m) => ({ x0: Math.min(...xs) - m, y0: Math.min(...ys) - m, x1: Math.max(...xs) + m, y1: Math.max(...ys) + m });
        const near = box(Math.min(e.r, this.player.r) - 2);
        const to = { x, y };
        const open = (a, b) => !segmentHitsBox(a.x, a.y, b.x, b.y, near);
        if (open(e, to)) { return to; }
        const c = box(e.r + 8);
        const corners = [ { x: c.x0, y: c.y0 }, { x: c.x1, y: c.y0 }, { x: c.x1, y: c.y1 }, { x: c.x0, y: c.y1 } ];
        const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        let best = to; let least = Infinity;
        for (let i = 0; i < 4; i++)
        {
            const a = corners[i];
            if (!open(e, a)) { continue; }
            const rest = open(a, to) ? len(a, to) : Math.min(...[ corners[(i + 1) % 4], corners[(i + 3) % 4] ].map(b => open(b, to) ? len(a, b) + len(b, to) : Infinity));
            const d = len(e, a) + rest;
            if (d < least) { least = d; best = len(e, a) > 12 ? a : corners.find(b => b !== a && open(a, b) && open(b, to)) || to; }
        }
        return best;
    }

    updateEnemies (dt)
    {
        const p = this.player;
        const chase = LIGHT.shardlingChaseMin + (LIGHT.shardlingChaseMax - LIGHT.shardlingChaseMin) * (p.ardor / LIGHT.maxArdor);
        const spd = this.lvl.speed;

        // Choir Wraith song speeds up nearby enemies.
        for (const w of this.enemies)
        {
            if (w.type !== 'wraith' || w.dead || w.spawnT > 0) { continue; }
            for (const e of this.enemies) { if (e !== w && Math.hypot(e.x - w.x, e.y - w.y) < ENEMIES.wraith.aura) { e.buffT = 0.3; } }
        }

        // Attack tokens: only a few enemies wind up at the same moment, so every warning reads.
        let windups = this.enemies.filter(e => !e.dead && !e.boss && !e.elite && (e.state === 'windup' || e.state === 'charge')).length;
        const token = () => { if (windups >= FIGHT.maxWindups) { return false; } windups++; return true; };

        for (const e of this.enemies)
        {
            if (e.dead) { continue; }
            e.flash = Math.max(0, e.flash - dt);
            if (e.spawnT > 0) { e.spawnT -= dt; continue; }
            e.t += dt;
            e.glareT = Math.max(0, e.glareT - dt);
            e.buffT = Math.max(0, e.buffT - dt);
            e.staggerT = Math.max(0, e.staggerT - dt);
            e.tollT = Math.max(0, e.tollT - dt);
            if (e.resistT > 0) { e.resistT -= dt; if (e.resistT <= 0) { e.resistN = 0; } }
            if (e.ringer) { continue; }

            const d = ENEMIES[e.type];
            const buff = e.buffT > 0 ? ENEMIES.wraith.buff : 1;
            const windMul = (e.glareT > 0 && !e.boss ? STATUS.glare.windupMul : 1) / buff;
            // Glared enemies walk toward where they last saw Carré.
            const glared = e.glareT > 0 && !e.boss;
            const gx = glared ? e.seenX : p.x;
            const gy = glared ? e.seenY : p.y;
            const way = this.hatch && !e.boss ? this.aroundHatch(e, gx, gy) : { x: gx, y: gy };
            const toX = way.x - e.x;
            const toY = way.y - e.y;
            const dist = Math.hypot(toX, toY) || 1;
            const pdist = Math.hypot(p.x - e.x, p.y - e.y) || 1;
            const speed = d.speed * spd * buff * (e.staggerT > 0 ? 0.3 : 1) * this.zoneSlow(e);
            let tx = dist > 8 ? toX / dist * speed : 0;
            let ty = dist > 8 ? toY / dist * speed : 0;
            let turn = 4;

            switch (e.type)
            {
                case 'shardling':
                    if (!glared) { tx *= chase; ty *= chase; }
                    this.separate(e, 'shardling', d.radius * 2.3, 140, (sx, sy) => { tx += sx; ty += sy; });
                    turn = 7;
                    if (pdist < e.r + p.r && this.hurt(d.contact, 'Shardling', e)) { e.kx -= (p.x - e.x) / pdist * 320; e.ky -= (p.y - e.y) / pdist * 320; }
                    break;

                case 'hollow':
                    e.cd = Math.max(0, e.cd - dt);
                    if (e.state === 'windup')
                    {
                        tx = 0; ty = 0;
                        e.stateT -= dt;
                        if (e.stateT <= 0)
                        {
                            if (pdist < d.grabReach + p.r && this.hurt(d.grab, 'Lapsed grab', e)) { p.slowT = d.slowTime * (this.has('deafEar') ? 0.4 : 1); }
                            e.state = 'walk'; e.cd = d.cd / buff;
                        }
                    }
                    else
                    {
                        // Every enemy comes for Carre. Close in, a Lapsed lunges a short way.
                        e.lungeCd = Math.max(0, (e.lungeCd || 0) - dt);
                        if (e.lungeT > 0) { e.lungeT -= dt; tx *= d.lungeMul; ty *= d.lungeMul; turn = 10; }
                        else if (!glared && e.lungeCd <= 0 && pdist < d.lungeRange && pdist > d.grabRange + p.r && e.staggerT <= 0) { e.lungeT = d.lungeTime; e.lungeCd = d.lungeCd; }
                        this.separate(e, 'hollow', e.r * 2.2, 40, (sx, sy) => { tx += sx; ty += sy; });
                        if (pdist < d.grabRange + p.r && e.cd <= 0 && e.staggerT <= 0 && token()) { e.state = 'windup'; e.stateT = d.windup * windMul; this.fx('grasp'); }
                    }
                    break;

                case 'leadspout':
                    tx = 0; ty = 0;
                    e.cd -= dt * buff;
                    if (e.state === 'windup')
                    {
                        e.stateT -= dt;
                        if (e.stateT <= 0)
                        {
                            // Normal spouts aim at Carré now; Glared ones locked their aim when the wind-up began.
                            const ax = glared ? e.aimX : p.x;
                            const ay = glared ? e.aimY : p.y;
                            this.hostile.push({ kind: 'glob', sx: e.x, sy: e.y, x: e.x, y: e.y, tx: ax, ty: ay, t: 0, total: d.flight, r: d.splash, dmg: d.damage });
                            e.state = 'walk'; e.cd = d.spitEvery;
                            this.fx('spit');
                        }
                    }
                    else if (e.cd <= 0 && e.staggerT <= 0 && this.inView(e) && token())
                    {
                        e.state = 'windup'; e.stateT = d.windup * windMul; e.aimX = p.x; e.aimY = p.y;
                    }
                    break;

                case 'censer':
                    e.cd = Math.max(0, e.cd - dt * buff);
                    if (e.state === 'windup')
                    {
                        tx = 0; ty = 0;
                        e.stateT -= dt;
                        if (e.stateT <= 0) { e.state = 'charge'; e.stateT = d.chargeTime; this.fx('charge'); }
                    }
                    else if (e.state === 'charge')
                    {
                        tx = Math.cos(e.facing) * d.chargeSpeed * spd;
                        ty = Math.sin(e.facing) * d.chargeSpeed * spd;
                        turn = 30;
                        e.stateT -= dt;
                        if (pdist < e.r + p.r + 4) { this.hurt(d.contact, 'Censer Bearer charge', e); }
                        if (e.stateT <= 0) { e.state = 'walk'; e.cd = d.cd; }
                    }
                    else if (pdist < d.range && e.cd <= 0 && e.staggerT <= 0 && this.inView(e) && token())
                    {
                        // Smoke trails toward where it will charge: the aim locks now.
                        e.state = 'windup'; e.stateT = d.windup * windMul;
                        e.facing = Math.atan2(gy - e.y, gx - e.x);
                        this.fx('censer');
                    }
                    break;

                case 'effigy':
                {
                    const want = Math.atan2(gy - e.y, gx - e.x);
                    e.facing = turnToward(e.facing, want, (e.staggerT > 0 ? 0 : 0.8) * dt);
                    if (pdist < e.r + p.r + 2) { this.hurt(d.contact, e.weeper ? 'Weeper' : 'Tomb Effigy', e); }
                    break;
                }

                case 'wraith':
                {
                    // Floats behind the crowd, keeping its distance.
                    const away = pdist < d.keep ? -1 : pdist > d.keep + 80 ? 1 : 0;
                    tx = (p.x - e.x) / pdist * speed * away;
                    ty = (p.y - e.y) / pdist * speed * away;
                    if (glared) { tx = toX / dist * speed; ty = toY / dist * speed; }
                    e.cd -= dt;
                    if (e.cd <= 0) { e.cd = d.pulse; this.rings.push(ring(e.x, e.y, d.aura, 0.6, 'wraith')); }
                    break;
                }

                case 'acolyte': this.acolyte(e, d, dt, pdist, windMul); tx = (p.x - e.x) / pdist * speed * 0.5; ty = (p.y - e.y) / pdist * speed * 0.5; break;
                case 'fallen': this.fallen(e, d, dt, pdist, windMul); if (pdist < e.r + p.r) { this.hurt(d.contact, 'The Fallen Effigy', e); } break;
                case 'carillon': this.carillon(e, dt); tx = 0; ty = 0; break;
            }

            if (e.boss) { continue; }
            if (e.type === 'fallen') { [ tx, ty ] = this.wayTo(e, gx, gy, Math.hypot(tx, ty)); }
            else if (e.state !== 'charge' && e.type !== 'leadspout') { [ tx, ty ] = this.steer(e, tx, ty); }
            if (p.dashT <= 0 && e.state !== 'charge') { pushCircleFromCircle(e, e.r, p.x, p.y, p.r - 2); }
            const t = Math.min(1, turn * dt);
            e.vx += (tx - e.vx) * t;
            e.vy += (ty - e.vy) * t;
            const kd = Math.exp(-9 * dt);
            e.x += (e.vx + e.kx) * dt;
            e.y += (e.vy + e.ky) * dt;
            const kspeed = Math.hypot(e.kx, e.ky);
            e.kx *= kd; e.ky *= kd;
            const hitWall = this.collide(e, e.r);
            if (e.type === 'leadspout') { continue; }
            if (hitWall && e.state === 'charge') { e.state = 'walk'; e.cd = ENEMIES.censer.cd; e.staggerT = 0.5; }
            // Toll impacts: slammed into a wall, a pillar or another enemy.
            if (e.tollT > 0 && kspeed > 120)
            {
                if (hitWall) { this.impact(e, null); e.tollT = 0; continue; }
                for (const o of this.enemies)
                {
                    if (o === e || o.dead || o.spawnT > 0 || e.tollHit.has(o.id)) { continue; }
                    if (Math.hypot(o.x - e.x, o.y - e.y) < o.r + e.r)
                    {
                        e.tollHit.add(o.id);
                        if (o.tollHit) { o.tollHit.add(e.id); }
                        this.impact(e, o);
                        break;
                    }
                }
            }
        }
    }

    // Walks around pillars, pews and lead walls instead of pressing into them.
    steer (o, tx, ty)
    {
        const sp = Math.hypot(tx, ty);
        if (sp < 1) { return [ tx, ty ]; }
        const a = Math.atan2(ty, tx);
        const probe = o.r + 26;
        // A mirror in the way is long and thin: walk to its nearer end, then on past it.
        for (const m of this.mirrors)
        {
            if (m.wall || segmentDistance(o.x + Math.cos(a) * probe, o.y + Math.sin(a) * probe, m) >= o.r + 4) { continue; }
            const l = Math.hypot(m.bx - m.ax, m.by - m.ay);
            const ux = (m.bx - m.ax) / l * (o.r + 8); const uy = (m.by - m.ay) / l * (o.r + 8);
            const ends = [ { x: m.ax - ux, y: m.ay - uy }, { x: m.bx + ux, y: m.by + uy } ].filter(q => !this.solidAt(q.x, q.y, o.r));
            const d = ends.map(q => Math.hypot(q.x - o.x, q.y - o.y));
            const i = d[1] < d[0] ? 1 : 0;
            if (ends.length && d[i] > 4) { return [ (ends[i].x - o.x) / d[i] * sp, (ends[i].y - o.y) / d[i] * sp ]; }
        }
        if (!this.solidAt(o.x + Math.cos(a) * probe, o.y + Math.sin(a) * probe, o.r)) { o.steerSide = 0; return [ tx, ty ]; }
        // Commit to a way around for a moment, so it doesn't dither against the obstacle.
        if (o.steerT > this.time && !this.solidAt(o.x + Math.cos(o.steerA) * probe, o.y + Math.sin(o.steerA) * probe, o.r))
        {
            return [ Math.cos(o.steerA) * sp, Math.sin(o.steerA) * sp ];
        }
        const side = o.steerSide || 1;
        for (const k of [ 0.8, 1.57, 2.2, 2.8 ])
        {
            for (const sgn of [ side, -side ])
            {
                const b = a + k * sgn;
                if (!this.solidAt(o.x + Math.cos(b) * probe, o.y + Math.sin(b) * probe, o.r))
                {
                    o.steerSide = sgn;
                    o.steerA = b;
                    o.steerT = this.time + 0.7;
                    return [ Math.cos(b) * sp, Math.sin(b) * sp ];
                }
            }
        }
        return [ tx, ty ];
    }

    // The Fallen Effigy's way to a point. It is too wide for some gaps in the Nave and too slow to
    // get past a pillar before steer() changes its mind, so it plans a whole route on a coarse grid.
    // Where it can't fit, it goes to the nearest spot it can reach. Uses no random numbers.
    wayTo (o, x, y, sp)
    {
        if (sp < 1) { return [ 0, 0 ]; }
        if (!(o.wayT > this.time))
        {
            o.wayT = this.time + 0.5;
            o.way = this.clearWay(o.x, o.y, x, y, o.r) ? null : this.route(o, x, y);
        }
        const to = o.way || { x, y };
        const d = Math.hypot(to.x - o.x, to.y - o.y);
        return d < 4 ? [ 0, 0 ] : [ (to.x - o.x) / d * sp, (to.y - o.y) / d * sp ];
    }

    clearWay (ax, ay, bx, by, r)
    {
        const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 10);
        for (let k = 1; k <= n; k++) { if (this.solidAt(ax + (bx - ax) * k / n, ay + (by - ay) * k / n, r)) { return false; } }
        return true;
    }

    // The first point to walk to on the shortest route from o to (x, y), or null if o has no room to move.
    route (o, x, y)
    {
        const S = 20;
        const W = Math.ceil(this.W / S);
        const H = Math.ceil(this.H / S);
        const at = (i) => ({ x: (i % W + 0.5) * S, y: (Math.floor(i / W) + 0.5) * S });
        // Nothing solid moves during a fight, so each spot is only checked once per size of enemy.
        const grids = this.grids ??= new Map();
        if (!grids.has(o.r)) { grids.set(o.r, Uint8Array.from({ length: W * H }, (_, i) => { const c = at(i); return this.solidAt(c.x, c.y, o.r) ? 1 : 0; })); }
        const solid = grids.get(o.r);

        let start = -1; let near = Infinity;
        for (let i = 0; i < solid.length; i++)
        {
            if (solid[i]) { continue; }
            const d = Math.hypot((i % W + 0.5) * S - o.x, (Math.floor(i / W) + 0.5) * S - o.y);
            if (d < near) { near = d; start = i; }
        }
        if (start < 0) { return null; }

        // Shortest walk from the start to every spot, 5 units a step or 7 on a diagonal.
        const from = new Int32Array(solid.length).fill(-1);
        const cost = new Int32Array(solid.length).fill(1e9);
        const rows = [ [ start ] ];
        cost[start] = 0;
        let goal = start; let best = Infinity;
        for (let c = 0; c < rows.length; c++)
        {
            for (const i of rows[c] || [])
            {
                if (cost[i] !== c) { continue; }
                const cx = i % W; const cy = Math.floor(i / W);
                const d = Math.hypot((cx + 0.5) * S - x, (cy + 0.5) * S - y);
                if (d < best) { best = d; goal = i; }
                for (let dy = -1; dy <= 1; dy++)
                {
                    for (let dx = -1; dx <= 1; dx++)
                    {
                        const nx = cx + dx; const ny = cy + dy; const j = ny * W + nx;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H || solid[j]) { continue; }
                        if (dx && dy && (solid[cy * W + nx] || solid[ny * W + cx])) { continue; }
                        const g = c + (dx && dy ? 7 : 5);
                        if (g < cost[j]) { cost[j] = g; from[j] = i; (rows[g] ??= []).push(j); }
                    }
                }
            }
        }

        // Head for the farthest spot on the route it can walk straight to. In a tight place that can be
        // none of them, so it lines up with the start spot, then takes the route one spot at a time.
        let next = start;
        for (let i = goal; i !== start; i = from[i]) { const c = at(i); if (this.clearWay(o.x, o.y, c.x, c.y, o.r)) { return c; } next = i; }
        return at(near < 5 ? next : start);
    }

    solidAt (x, y, r)
    {
        if (this.blocked(x, y, r)) { return true; }
        for (const w of this.walls)
        {
            if (w.mat === 'lead' && segmentDistance(x, y, w) < r + 4) { return true; }
        }
        return false;
    }

    zoneSlow (e)
    {
        let s = 1;
        for (const z of this.zones) { if (z.kind === 'thorns' && Math.hypot(e.x - z.x, e.y - z.y) < z.r) { s = 0.55; } }
        return s;
    }

    separate (e, type, range, force, add)
    {
        for (const o of this.enemies)
        {
            if (o === e || o.dead || o.type !== type) { continue; }
            const sx = e.x - o.x;
            const sy = e.y - o.y;
            const sd = Math.hypot(sx, sy);
            if (sd > 0 && sd < range) { const k = (range - sd) / range * force; add(sx / sd * k, sy / sd * k); }
        }
    }

    nearestShaft (x, y)
    {
        let best = null;
        let bd = Infinity;
        for (const s of this.shafts)
        {
            if (s.dousedT > 0) { continue; }
            const d = Math.hypot(s.x + s.w / 2 - x, s.y + s.h / 2 - y);
            if (d < bd) { bd = d; best = s; }
        }
        return best;
    }

    // Can the player see this enemy? Worked out from Carre's position and a fixed screen size,
    // never from the real camera, so a replay plays the same on every device.
    inView (e, margin = VIEW.margin)
    {
        const v = this.view;
        if (!v) { return true; }
        const cx = clamp(this.player.x, v.w / 2, this.W - v.w / 2);
        const cy = clamp(this.player.y - VIEW.up, v.h / 2, this.H - v.h / 2);
        const y = e.y - (ENEMIES[e.type].hang || 0);         // a Leadspout hangs above its floor spot
        return Math.abs(e.x - cx) < v.w / 2 - margin && Math.abs(y - cy) < v.h / 2 - margin;
    }

    // The last few enemies once nothing more is coming, for the arrows at the screen edge.
    strays (most = 3)
    {
        if (this.over || this.waveIdx < this.schedule.length || this.pending.length || this.warnings.length) { return []; }
        const left = this.enemies.filter(e => !e.dead);
        return left.length <= most ? left : [];
    }

    acolyte (e, d, dt, pdist, windMul)
    {
        const p = this.player;
        // The lantern drains light inside its visible ring.
        if (pdist < d.ring && p.dashT <= 0) { p.ardor = Math.max(0, p.ardor - d.drain * dt); }
        e.cd -= dt;
        e.orbT = (e.orbT ?? 1.5) - dt;
        if (e.orbT <= 0 && e.state !== 'flicker' && this.inView(e))
        {
            e.orbT = d.orbEvery;
            const a = Math.atan2(p.y - e.y, p.x - e.x);
            this.hostile.push({ kind: 'orb', x: e.x, y: e.y, dx: Math.cos(a), dy: Math.sin(a), speed: 250, life: 4, r: 8, dmg: d.orbDamage });
        }
        if (e.state === 'flicker')
        {
            e.stateT -= dt;
            if (e.stateT <= 0)
            {
                this.zones.push({ kind: 'dark', x: e.x, y: e.y, r: d.pool, life: d.poolLife });
                let spot = this.spawnSpot();
                for (let i = 0; i < 6 && Math.hypot(spot.x - p.x, spot.y - p.y) > 520; i++) { spot = this.spawnSpot(); }
                e.x = spot.x; e.y = spot.y; e.kx = 0; e.ky = 0;
                const s = this.nearestShaft(e.x, e.y);
                if (s && Math.hypot(s.x + s.w / 2 - e.x, s.y + s.h / 2 - e.y) < 260) { s.dousedT = 8; }
                e.state = 'walk'; e.cd = d.teleEvery;
                this.fx('teleport');
            }
        }
        else if (e.cd <= 0) { e.state = 'flicker'; e.stateT = d.flicker * windMul; }
    }

    fallen (e, d, dt, pdist, windMul)
    {
        e.cd -= dt;
        e.sumT = (e.sumT ?? d.summonEvery) - dt;
        if (e.sumT <= 0)
        {
            e.sumT = d.summonEvery;
            const n = this.enemies.filter(o => o.type === 'effigy').length;
            // The weepers climb out of the niches on its tomb chest. They move like Tomb Effigies
            // but carry no shield: mourners hold their hands clasped, so they can be hit from any side.
            for (let i = 0; i < Math.min(2, 4 - n); i++) { this.spawn('effigy', clamp(e.x + (i ? 60 : -60), 60, this.W - 60), clamp(e.y + 40, 60, this.H - 60)).weeper = true; }
        }
        if (e.state === 'dust')
        {
            e.stateT -= dt;
            if (e.stateT <= 0)
            {
                this.waves.push({ x: e.x, y: e.y, r: e.r, max: d.wave, speed: d.waveSpeed, band: 22, dmg: d.waveDamage, push: 260, src: 'Fallen Effigy slam', hit: false });
                e.state = 'walk'; e.cd = d.slamEvery;
                this.fx('slam');
            }
        }
        else if (e.cd <= 0 && pdist < 380 && this.inView(e)) { e.state = 'dust'; e.stateT = d.dust * windMul; }
    }

    // The Carillon: three phases (Act 1 tab).
    // The next piece of floor shakes, then falls for good with whatever stands on it. Carré catches the edge
    // and climbs back up, a little hurt.
    dropBays (dt)
    {
        const A = this.arena;
        const b = A.bays[this.baysGone];
        if (!b) { return; }
        this.bayT -= dt;
        if (this.bayT > 0) { return; }
        this.baysGone++;
        this.bayT = A.bayEvery;
        this.floor = b.floor;
        this.fx('bayFall', { gone: b.gone });
        const on = (o) => pointInPolygon(o.x, o.y, b.gone);
        for (const s of this.shafts) { if (on({ x: s.x + s.w / 2, y: s.y + s.h / 2 })) { s.gone = true; s.dousedT = Infinity; } }
        for (const list of [ this.motes, this.pickups ]) { for (let i = list.length - 1; i >= 0; i--) { if (on(list[i])) { list.splice(i, 1); } } }
        for (const q of this.enemies) { if (!q.dead && !q.boss && !q.ringer && on(q)) { q.dead = true; q.fell = true; q.killSource = 'fall'; q.killDx = 0; q.killDy = 0; } }
        const p = this.player;
        if (on(p))
        {
            p.dashT = 0; p.invuln = 0;
            this.hurt(A.bayHurt, 'Falling floor', null);
            p.vx = 0; p.vy = 0; p.pushX = 0; p.pushY = 0;
            p.invuln = Math.max(p.invuln, 1);
            this.collide(p, p.r);
        }
    }

    carillon (e, dt)
    {
        const p = this.player;
        const at = this.arena.boss || { x: this.W / 2, y: 150, swing: 150 };
        e.x = at.x + Math.sin(e.t * 0.6) * at.swing;
        e.y = at.y + Math.abs(Math.cos(e.t * 0.6)) * 20;
        const A = this.arena;
        // The ringers who hold on in phase 2 brace a step lower down, and the swinging bell tugs them back and forth.
        if (e.phase >= 2 && A.holds)
        {
            for (const m of this.enemies)
            {
                if (!m.ringer) { continue; }
                const dx = m.post.x + (e.x - at.x) * A.holds.tug - m.x;
                const dy = m.post.y - m.y;
                const d = Math.hypot(dx, dy);
                const go = d > 0 ? Math.min(1, 60 * dt / d) : 0;
                m.vx = dx * go / dt; m.vy = dy * go / dt;
                m.x += dx * go; m.y += dy * go;
            }
        }
        const k = e.hp / e.maxHp;
        const last = A.lastPhase || 3;
        if (e.phase === 1 && k < 0.66 && last > 1)
        {
            e.phase = 2; this.say('cendre', LINES.carillon[1]);
            this.enemies.filter(m => m.ringer).forEach((m, i) =>
            {
                if (A.holds.at[i]) { m.post = { x: A.holds.at[i][0], y: A.holds.at[i][1] }; }
                else { m.ringer = false; m.r = A.lapsedR; }
            });
            // A rope that goes all the way around starts on the far side of the bell from Carré.
            if (A.ropeReach) { e.ropeA = Math.atan2(e.y - p.y, e.x - p.x); }
        }
        if (e.phase === 2 && k < 0.33 && last > 2) { e.phase = 3; this.say('cendre', LINES.carillon[2]); }
        const ringEvery = e.phase === 1 ? 2.6 : e.phase === 2 ? 3 : 1.8;
        e.ringT -= dt;
        if (e.state === 'windup')
        {
            e.stateT -= dt;
            if (e.stateT <= 0)
            {
                this.waves.push({ x: e.x, y: e.y, r: e.r, max: 1100, speed: e.phase === 3 ? 380 : 300, band: 22, dmg: 12, push: 320, src: 'Carillon shockwave', hit: false });
                e.state = 'walk'; e.ringT = ringEvery;
                this.fx('bell');
            }
        }
        else if (e.ringT <= 0) { e.state = 'windup'; e.stateT = 0.7; }

        if (e.phase >= 2)
        {
            // Burning ropes sweep the floor from the bell.
            e.ropeA += dt * 0.45;
            const reach = A.ropeReach || 620;
            e.ropes = [ A.ropeReach ? e.ropeA : Math.PI / 2 + Math.sin(e.ropeA) * 1.1 ];
            if (e.phase === 3) { e.ropes.push(A.ropeReach ? e.ropeA + Math.PI : Math.PI / 2 - Math.sin(e.ropeA * 0.8 + 1) * 1.1); }
            for (const a of e.ropes)
            {
                const ex = Math.cos(a);
                const ey = Math.sin(a);
                const along = (p.x - e.x) * ex + (p.y - e.y) * ey;
                const off = Math.abs((p.x - e.x) * ey - (p.y - e.y) * ex);
                if (along > 0 && along < reach && off < 8 + p.r) { this.hurt(6, 'Burning bell rope', null); }
            }
            e.crowdT -= dt;
            // Up the stair one behind the other. With none of them left walking, the next group comes at once.
            if (A.stair && !this.warnings.length && !this.pending.length && !this.enemies.some(q => q !== e && !q.ringer && !q.dead)) { e.crowdT = 0; }
            if (e.crowdT <= 0 && A.stair)
            {
                e.crowdT = 8;
                const n = Math.round(3 * this.lvl.count);
                for (let i = 0; i < n; i++) { this.warnings.push({ type: 'hollow', n: 1, x: A.stair.x + (i % 2 ? 24 : -24), y: A.stair.y, exact: true, t: 0.9 + i * 0.6, total: 0.9 }); }
            }
            else if (e.crowdT <= 0)
            {
                e.crowdT = 8;
                const spot = this.spawnSpot();
                this.warnings.push({ type: 'hollow', n: Math.round(3 * this.lvl.count), x: spot.x, y: Math.max(spot.y, 320), t: 0.9, total: 0.9 });
            }
        }
        else { e.ropes = null; }

        if (e.phase === 3 && A.bays) { this.dropBays(dt); }
        else if (e.phase === 3)
        {
            e.breakT -= dt;
            if (e.breakT <= 0)
            {
                e.breakT = 2.6;
                const near = this.rng.next() < 0.5;
                const x = near ? p.x : this.rng.range(140, this.W - 140);
                const y = near ? p.y : this.rng.range(260, this.H - 100);
                this.zones.push({ kind: 'mark', x, y, r: 55, t: 1.2, life: 1.2, then: 'pit' });
            }
        }
    }

    updateHostile (dt)
    {
        const p = this.player;
        for (let i = this.hostile.length - 1; i >= 0; i--)
        {
            const h = this.hostile[i];
            if (h.kind === 'glob')
            {
                h.t += dt;
                const k = Math.min(1, h.t / h.total);
                h.x = h.sx + (h.tx - h.sx) * k;
                h.y = h.sy + (h.ty - h.sy) * k;
                if (k >= 1)
                {
                    if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.5) { this.hurt(h.dmg, 'Leadspout lead', null); }
                    this.rings.push(ring(h.x, h.y, h.r, 0.3, 'lead'));
                    this.hostile.splice(i, 1);
                }
                continue;
            }
            h.x += h.dx * h.speed * dt;
            h.y += h.dy * h.speed * dt;
            h.life -= dt;
            if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r && this.hurt(h.dmg, "Acolyte's dark orb", null)) { this.hostile.splice(i, 1); continue; }
            if (h.life <= 0 || h.x < WALL || h.y < WALL || h.x > this.W - WALL || h.y > this.H - WALL) { this.hostile.splice(i, 1); }
        }
        // Shockwave rings: dash through them instead of away.
        for (let i = this.waves.length - 1; i >= 0; i--)
        {
            const w = this.waves[i];
            w.r += w.speed * dt;
            const d = Math.hypot(p.x - w.x, p.y - w.y);
            if (!w.hit && Math.abs(d - w.r) < w.band / 2 + p.r * 0.6)
            {
                if (this.hurt(w.dmg, w.src, null))
                {
                    w.hit = true;
                    this.knockPlayer((p.x - w.x) / (d || 1), (p.y - w.y) / (d || 1), w.push);
                }
            }
            if (w.r > w.max) { this.waves.splice(i, 1); }
        }
    }

    // Returns the health actually taken.
    damage (e, amount, source, dx, dy, knock)
    {
        if (e.dead || e.ringer) { return 0; }
        let a = amount;
        if (e.glareT > 0)
        {
            if (source === 'beam') { a *= 1 + STATUS.glare.beamBonus; }
            if (this.has('gildedPride'))
            {
                const others = this.build.panes.filter(id => PANES[id].saint === 'aurel' && id !== 'gildedPride').length;
                a *= 1.1 + 0.05 * others;
            }
        }
        const mason = this.roundel('mason');
        if (mason && this.nearWall(e.x, e.y)) { a *= 1 + 0.08 * mason; }
        if (e.type === 'carillon' && e.phase === 3 && source === 'beam') { a *= 1.5; }
        const dealt = Math.min(a, e.hp);
        e.hp -= a;
        e.flash = 0.07;
        this.stats.damageBy[source] = (this.stats.damageBy[source] || 0) + dealt;
        const kt = ENEMIES[e.type].knock;
        e.kx += dx * knock * kt; e.ky += dy * knock * kt;
        if (e.hp <= 0)
        {
            e.dead = true;
            e.killDx = dx; e.killDy = dy; e.killSource = source;
            e.inShaftAtDeath = !!this.inShaft(e.x, e.y);
        }
        return dealt;
    }

    processDeaths ()
    {
        for (let i = this.enemies.length - 1; i >= 0; i--)
        {
            const e = this.enemies[i];
            if (!e.dead) { continue; }
            this.enemies.splice(i, 1);
            this.stats.kills++;
            this.fx('kill', { e });
            if (e.fell) { continue; }          // gone with the floor under it, and its light too
            if (e.type === 'carillon')
            {
                this.say('cendre', LINES.carillon[3]);
                for (const o of this.enemies) { o.dead = true; }
                continue;
            }
            const big = e.type === 'hollow' && e.inShaftAtDeath;
            const value = e.type === 'acolyte' ? 25 : big ? LIGHT.moteValueInShaft : LIGHT.moteValue;
            if (e.mat === 'glass' || e.type === 'acolyte') { this.motes.push({ x: e.x, y: e.y, value, life: LIGHT.moteLife, big: value > LIGHT.moteValue }); }
            if (e.mat === 'glass' && (e.killSource === 'beam' || e.killSource === 'flare')) { this.addLitter(e.x, e.y, e.killDx || 1, e.killDy, LIGHT.litter.life); }
            const candle = this.roundel('candle');
            if (candle)
            {
                const c = this.build.counters;
                c.kills = (c.kills || 0) + 1;
                const need = Math.max(6, 15 - 3 * (candle - 1));
                if (c.kills >= need) { c.kills = 0; this.pickups.push({ x: e.x, y: e.y, heal: 8, life: 10 }); }
            }
        }
    }

    // tool: a Shardcast sliver stuck in the floor (drawn as Carre's clean glass, not enemy cullet).
    addLitter (x, y, dx, dy, life, tool = false)
    {
        const L = LIGHT.litter;
        const l = Math.hypot(dx, dy) || 1;
        const hx = dx / l * L.length / 2;
        const hy = dy / l * L.length / 2;
        this.litter.push({ ax: x - hx, ay: y - hy, bx: x + hx, by: y + hy, life, total: life, tool });
        while (this.litter.length > L.max) { this.litter.shift(); }
    }

    updateEffects (dt)
    {
        const p = this.player;
        for (let i = this.litter.length - 1; i >= 0; i--) { this.litter[i].life -= dt; if (this.litter[i].life <= 0) { this.litter.splice(i, 1); } }
        for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].t -= dt; if (this.rings[i].t <= 0) { this.rings.splice(i, 1); } }
        for (let i = this.lines.length - 1; i >= 0; i--) { this.lines[i].t -= dt; if (this.lines[i].t <= 0) { this.lines.splice(i, 1); } }
        for (let i = this.zones.length - 1; i >= 0; i--)
        {
            const z = this.zones[i];
            z.life -= dt;
            if (z.kind === 'fire') { z.r = Math.min(z.max, z.r + z.grow * dt); for (const e of this.enemies) { if (!e.boss && Math.hypot(e.x - z.x, e.y - z.y) < z.r) { this.damage(e, 8 * dt, 'other', 0, 0, 0); } } }
            if (z.kind === 'mark' && z.life <= 0)
            {
                if (Math.hypot(p.x - z.x, p.y - z.y) < z.r + p.r * 0.5) { this.hurt(z.then === 'glass' ? 12 : 14, z.then === 'glass' ? 'Falling glass' : 'Breaking floor', null); }
                if (z.then === 'glass')
                {
                    for (let k = 0; k < 3; k++) { const a = this.rng.range(0, Math.PI); this.addLitter(z.x + this.rng.range(-25, 25), z.y + this.rng.range(-25, 25), Math.cos(a), Math.sin(a), LIGHT.litter.life); }
                    this.fx('glassfall');
                }
                else { this.zones.push({ kind: 'pit', x: z.x, y: z.y, r: z.r * 0.8, life: 4 }); this.fx('crack'); }
            }
            // A dropped mark still draws the random numbers its glass would have, so every later
            // roll in the fight, and so every other hazard, stays where it was.
            if (z.kind === 'missed' && z.life <= 0) { for (let k = 0; k < 9; k++) { this.rng.range(0, 1); } }
            if (z.life <= 0) { this.zones.splice(i, 1); }
        }
    }

    // ------------------------------------------------------------------ results

    damageTotal ()
    {
        return Object.values(this.stats.damageBy).reduce((a, b) => a + b, 0);
    }

    // What carries out of the fight.
    carryOut ()
    {
        const p = this.player;
        return { integrity: Math.max(0, p.integrity), maxIntegrity: p.maxIntegrity, ardor: p.ardor };
    }
}

// ---------------------------------------------------------------------- helpers

export function shieldSeg (e)
{
    const fx = Math.cos(e.facing);
    const fy = Math.sin(e.facing);
    const cx = e.x + fx * (e.r + 5);
    const cy = e.y + fy * (e.r + 5);
    const hw = e.r + 6;
    return { ax: cx - fy * hw, ay: cy + fx * hw, bx: cx + fy * hw, by: cy - fx * hw, shield: true };
}

// True when a hit travelling (dx, dy) strikes the shield side.
export function facingHit (e, dx, dy)
{
    return Math.cos(e.facing) * dx + Math.sin(e.facing) * dy < -0.5;
}

function weighted (rng, pool)
{
    const total = pool.reduce((a, t) => a + ENEMIES[t].weight, 0);
    let x = rng.next() * total;
    for (const t of pool) { x -= ENEMIES[t].weight; if (x <= 0) { return t; } }
    return pool[pool.length - 1];
}

function ring (x, y, r, t, tone, power = 1)
{
    return { x, y, r, t, total: t, tone, power };
}

function segmentDistance (x, y, w)
{
    const vx = w.bx - w.ax;
    const vy = w.by - w.ay;
    const t = Math.max(0, Math.min(1, ((x - w.ax) * vx + (y - w.ay) * vy) / (vx * vx + vy * vy)));
    return Math.hypot(x - w.ax - vx * t, y - w.ay - vy * t);
}

function clamp (v, a, b) { return v < a ? a : v > b ? b : v; }

function approach (v, target, rate)
{
    if (v < target) { return Math.min(target, v + rate); }
    return Math.max(target, v - rate);
}

function turnToward (a, b, max)
{
    let d = b - a;
    while (d > Math.PI) { d -= Math.PI * 2; }
    while (d < -Math.PI) { d += Math.PI * 2; }
    return a + Math.max(-max, Math.min(max, d));
}
