// Systems prototype data: Act 1, two saints (Aurel and Cendre, 16 Panes), two tools
// (Shardcast and Kiln Embers), four Roundels, enemies, arenas and the difficulty clock.
// Every number is a starting value to tune. Values from the design doc say "doc".

export const W = 1280;
export const H = 720;
export const WALL = 24;

// The part of a painted room the player sees: the 1280 x 720 screen at this zoom, centered on
// Carre and a little above his feet, kept inside the room. The real camera trails him by up to
// 35 units at a walk, so an enemy must be `margin` inside the edge before it starts an attack.
export const VIEW = { zoom: 1.1, up: 30, margin: 40 };

export const PLAYER = {
    radius: 13, speed: 230, accel: 3200, decel: 3800,
    integrity: 100, hurtInvuln: 0.6,
    dash: { speed: 880, duration: 0.16, cooldown: 0.9, invulnExtra: 0.05, buffer: 0.15 }
};

export const LIGHT = {
    maxArdor: 100, startArdor: 30, shaftFill: 40, beamDrain: 20,
    moteValue: 3, moteValueInShaft: 10, motePickupRadius: 70, moteLife: 6,
    // softBend: glass bends the beam more the further from its center it is struck. Straight within `from` of
    // the center, the full bend from `to` out, as shares of the enemy's radius. (?steady=off: always the full bend.)
    beam: { dps: 48, maxLen: 1920, bendDeg: 25, maxGlassBends: 4, maxTotal: 6, softBend: { from: 0.1, to: 0.5 } },
    litter: { life: 4, max: 30, length: 30, toolLife: 2 },
    flare: { cooldown: 10, baseRadius: 70, radiusPerArdor: 1.6, baseDamage: 6, damagePerArdor: 0.9, knockback: 520, emptyShove: 260 },
    bendBonus: 1,            // extra damage after a bend: 1 = double (?bend=off takes it away)
    lensFill: 80, lensCrack: 4,                      // doc: twice as fast; crack rate is a guess
    shardlingChaseMin: 0.85, shardlingChaseMax: 1.3,
    // At 0 Ardor the beam stays on, dim: weaker, shorter, no bends, stops at the first enemy.
    dim: { dpsMul: 0.35, lenMul: 0.5 },
    // Firing from a full gauge opens with a short, wide blast.
    brim: { time: 1, dpsMul: 1.6 },
    // Saint beam shapes. Herald's Gilt: rays fan out at each bend. Bronze Peal: a peal rolls down the beam.
    gildRay: { len: 170, deg: 28, dpsMul: 0.4 },
    peal: { speed: 1100, radius: 26, damage: 8, shove: 260 }
};

// Lenses: picked with the tool before the run, like a weapon aspect in Hades.
// Each one changes the beam's shape and job.
export const LENSES = {
    clear: { name: 'Clear Lens', text: 'The plain beam. Bends four times through glass and reaches far.' },
    burning: { name: 'Burning Glass', text: 'A narrow beam that bends twice. It gets hotter the longer it stays on one enemy, up to double damage after 2 seconds.', bends: 2, rampMin: 0.7, rampMax: 2, rampTime: 2 },
    prism: { name: 'Prism', text: 'Splits into three shorter beams that fan out. Each deals less, so it suits crowds.', count: 3, spreadDeg: 11, dpsMul: 0.45, lenMul: 0.55 },
    // A test, only reached with ?lens=shutter (shutter.js). least: with less than this in the lens when the light runs out, the shot is a dim one.
    // wide: how far to each side of its path a full shot reaches. A half full one reaches a quarter of that.
    shutter: { name: 'Shutter', text: 'Hold to fill the lens, then let go. All the light leaves in one shot.', damage: 60, fillTime: 1, rest: 0.25, least: 0.25, knock: 60, show: 0.18, wide: 34 },
    // A test, only reached with ?lens=standing (standing.js). leash: how far he can walk from it. grace: how long it stays lit with
    // stone in between. back: the rest before it can be planted again. full: how far back he stands for the widest, strongest beam:
    // `wide` to each side and `power` times the damage. thread: the damage of the light between him and the lens. swingDeg: how fast
    // the beam can swing in a second. pullDeg, pull: an enemy this close to the line draws the beam this much of the way to it.
    standing: { name: 'Standing Lens', text: 'Plants itself when you fire, and your beam runs through it. Step sideways to swing the beam. Back away to make it wider and stronger.', leash: 450, grace: 0.35, back: 0.25, full: 240, wide: 26, power: 1.8, thread: 0.5, swingDeg: 200, pullDeg: 9, pull: 0.7 },
    // A test, only reached with ?lens=lighthouse (lighthouse.js). A swing takes `time` and a new one starts `every` half second or so. reach:
    // how long the beam is, plus perBend for each bend, up to `most`. cost: Ardor for each swing. dimReach: the share of its reach left
    // with no light. glow: how long the light hangs in the air behind it.
    lighthouse: { name: 'Lighthouse', text: 'A short beam that swings wide in front of you, back and forth. Glass throws it farther. Best up close.', damage: 24, arcDeg: 120, time: 0.24, every: 0.5, reach: 200, perBend: 150, most: 500, cost: 10, dimReach: 0.7, knock: 90, glow: 0.16 }
};

export const STATUS = {
    glare: { time: 4, windupMul: 1.5, beamBonus: 0.25 },                 // doc
    toll: { radius: 90, knock: 460, impact: 14, impactWindow: 0.4 },     // impact is a guess
    // Elites and the boss: each new Glare lasts half as long as the last (4, 2, 1, 0.5 s). One that
    // would be shorter than min doesn't land. Resistance clears `reset` seconds after the last that did.
    resist: { reset: 10, min: 0.5 }                                      // doc
};

export const SAINTS = {
    aurel: { name: 'Aurel', title: 'the Gilded Herald', color: 0xf2c94c, css: '#f2c94c', shape: 'sun', status: 'Glare' },
    cendre: { name: 'Cendre', title: 'the Ember Bellringer', color: 0xff9a3c, css: '#ff9a3c', shape: 'bell', status: 'Toll' }
};

// slot: beam, flare, dash, tool, passive. req: what must be held first (doc, "When Panes unlock").
export const PANES = {
    heraldsGilt: { saint: 'aurel', slot: 'beam', name: "Herald's Gilt", text: 'The beam turns gold and fans out two short rays at every bend. Everything it bends through and every ray it touches is Glared.' },
    proclamation: { saint: 'aurel', slot: 'dash', name: 'Proclamation', text: 'Dashing leaves a flash of light that Glares nearby enemies.' },
    sunburst: { saint: 'aurel', slot: 'flare', name: 'Sunburst', text: 'The Flare Glares everything it reaches.' },
    giltEdge: { saint: 'aurel', slot: 'tool', name: 'Gilt Edge', text: 'Tool hits Glare.' },
    prismPride: { saint: 'aurel', slot: 'passive', name: 'Prism Pride', text: "The beam's 3rd and 4th bends deal double damage.", req: { panes: [ 'heraldsGilt' ] } },
    mirrorOfVanity: { saint: 'aurel', slot: 'passive', name: 'Mirror of Vanity', text: 'Each reflection flashes a small Glare.', req: { anySlot: 1 } },
    gildedPride: { saint: 'aurel', slot: 'passive', name: 'Gilded Pride', text: 'Glared enemies take 10% more damage, +5% for each other Aurel Pane.', req: { anySlot: 1 } },
    traceryHalo: { saint: 'aurel', slot: 'passive', name: 'Tracery Halo', text: 'When hit, a flash Glares attackers (every 8 s).', req: { panes: [ 'proclamation' ] } },

    bronzePeal: { saint: 'cendre', slot: 'beam', name: 'Bronze Peal', text: 'The beam turns amber. Once a second a heavy peal rolls down it, hitting and shoving every enemy it passes, and rings a small Toll where the beam ends.' },
    bellRope: { saint: 'cendre', slot: 'dash', name: 'Bell Rope', text: 'The dash ends in a Toll ring.' },
    greatBell: { saint: 'cendre', slot: 'flare', name: 'Great Bell', text: 'The Flare drops a bronze bell that tolls three times.' },
    bellClapper: { saint: 'cendre', slot: 'tool', name: 'Bell Clapper', text: 'Every 4th tool hit rings a small Toll.' },
    tollingPulse: { saint: 'cendre', slot: 'passive', name: 'Tolling Pulse', text: 'Letting go of the beam after a full second rings a Toll where it ended.', req: { panes: [ 'bronzePeal' ] } },
    pealOnTheHour: { saint: 'cendre', slot: 'passive', name: 'Peal on the Hour', text: 'A Flare at a full gauge rings three Tolls in a row.', req: { panes: [ 'greatBell' ] } },
    carillon: { saint: 'cendre', slot: 'passive', name: 'Carillon', text: 'Each Toll within 2 s of the last one is 25% larger.', req: { anySlot: 2 } },
    deafEar: { saint: 'cendre', slot: 'passive', name: 'Deaf Ear', text: 'Knockback and stagger against you are reduced by 60%.', req: { anySlot: 1 } },

    gildedCarillon: { saint: 'tracery', slot: 'passive', name: 'Gilded Carillon', text: 'Every Toll also Glares; Glared enemies slammed into each other take double impact damage.', req: { tracery: [ 'aurel', 'cendre' ] } }
};

export const TOOLS = {
    shardcast: { name: 'Shardcast', text: 'Press to throw three clear shards where you aim (every 1.5 s). Shards that miss stick in the floor as mirrors for the beam.', cooldown: 1.5, count: 3, spread: 0.16, damage: 7, speed: 620, range: 520 },
    embers: { name: 'Kiln Embers', text: 'Press to throw embers that land as a small fire for 6 s (every 4 s) and burn what touches it. Standing in its light gives 5 Ardor a second while the beam is off.', cooldown: 4, life: 6, throw: 230, radius: 75, damage: 14, hitGap: 0.35, trickle: 5 }
};

export const TEMPERS = {
    shardcast: [
        { id: 'splinter', name: 'Splinter', text: 'Shards split on hit into two pieces of shard litter.' },
        { id: 'keen', name: 'Keen', text: 'Shards pierce one enemy.' }
    ],
    embers: [
        { id: 'stoked', name: 'Stoked', text: 'The fire is a third wider.' },
        { id: 'banked', name: 'Banked Fire', text: 'Firelight trickles 8 Ardor a second instead of 5.' }
    ]
};

export const ROUNDELS = {
    pilgrim: { name: "Pilgrim's Roundel", text: '+6% movement speed per stack (up to 5).', max: 5, price: 70 },
    mason: { name: "Mason's Roundel", text: '+8% damage per stack to enemies near a wall or pillar.', price: 100 },
    candle: { name: 'Candle Roundel', text: 'Every 15th kill drops a candle that heals 8; each extra stack needs 3 fewer kills (at least 6).', price: 90 },
    lantern: { name: 'Lantern Roundel', text: 'Every 8th beam hit fires a mote that jumps to 2 more enemies; each extra stack adds a jump.', price: 110 }
};

export const ECONOMY = {
    clearJewels: 25, fastBonus: 15, fastTime: 55, eliteJewels: 60, bossJewels: 100,
    repairPrice: 50, repairAmount: 30, rerollPrice: 30,
    restHeal: 0.3, actRepair: 0.5
};

// Difficulty clock (Risk of Rain style): rises with total run time, not only depth.
export const CLOCK = {
    hpPerMin: 0.06, countPerMin: 0.04, speedPerMin: 0.012,
    names: [ 'Dawn', 'First hour', 'Second hour', 'Third hour', 'Fourth hour', 'Noon that never comes' ],
    minutesPerName: 3
};
export function clockLevel (seconds)
{
    const m = seconds / 60;
    return {
        hp: 1 + CLOCK.hpPerMin * m,
        count: 1 + CLOCK.countPerMin * m,
        speed: 1 + CLOCK.speedPerMin * m,
        name: CLOCK.names[Math.min(CLOCK.names.length - 1, Math.floor(m / CLOCK.minutesPerName))]
    };
}

// mat: glass bends the beam; stone, lead and bronze stop it and take full damage.
export const ENEMIES = {
    shardling: { name: 'Shardling', mat: 'glass', weight: 3, radius: 7, hp: 5, speed: 150, contact: 5, knock: 1.4, cost: 0.5 },
    hollow: { name: 'The Lapsed', mat: 'glass', weight: 3, radius: 16, hp: 40, speed: 48, grab: 12, grabRange: 34, grabReach: 42, windup: 0.55, cd: 1.4, slow: 0.45, slowTime: 0.6, knock: 0.6, lungeRange: 170, lungeMul: 3.4, lungeTime: 0.3, lungeCd: 2.6, cost: 2 },
    leadspout: { name: 'Leadspout', mat: 'lead', weight: 1.2, radius: 15, hang: 72, hp: 45, speed: 0, spitEvery: 2.8, windup: 0.8, flight: 0.9, splash: 34, damage: 12, knock: 0, cost: 4 },
    censer: { name: 'Censer Bearer', mat: 'glass', weight: 1.2, radius: 14, hp: 55, speed: 70, range: 300, windup: 0.9, chargeSpeed: 560, chargeTime: 0.5, contact: 14, cd: 2.2, knock: 0.7, cost: 4 },
    effigy: { name: 'Tomb Effigy', mat: 'stone', weight: 0.8, radius: 18, hp: 110, speed: 38, contact: 10, shieldArc: 1.2, knock: 0.35, stagger: 1.5, cost: 6 },
    wraith: { name: 'Choir Wraith', mat: 'glass', weight: 0.6, radius: 13, hp: 50, speed: 70, keep: 330, aura: 190, buff: 1.35, pulse: 2, knock: 0.8, cost: 5 },
    acolyte: { name: "Vesper's Acolyte", mat: 'stone', radius: 20, hp: 420, speed: 60, elite: true, ring: 150, drain: 10, teleEvery: 5, flicker: 0.7, pool: 70, poolLife: 6, poolSlow: 0.6, orbEvery: 1.8, orbDamage: 10, knock: 0.2, cost: 30 },
    fallen: { name: 'The Fallen Effigy', mat: 'stone', radius: 32, hp: 650, speed: 30, elite: true, slamEvery: 4, dust: 1, wave: 260, waveSpeed: 320, waveDamage: 16, summonEvery: 12, contact: 12, knock: 0.05, cost: 30 },
    carillon: { name: 'The Carillon', mat: 'bronze', radius: 46, hp: 1300, boss: true, knock: 0, cost: 0 }
};

// Arenas: real parts of a cathedral, each with its own layout and hazard (Act 1 tab).
// A traced shaft, with the box around it: bots and the Acolyte head for its middle.
function shaftOf (s, k)
{
    const shape = s.shape.map(([ x, y ]) => ({ x: x * k, y: y * k }));
    const xs = shape.map(q => q.x);
    const ys = shape.map(q => q.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { ...s, shape, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

// A painted room. Shapes are traced on the painting in traceW x traceH pixels; worldW sets
// how wide the room is in game units (a screen is 1280 x 720), which also fixes how big
// Carre is against the painted doors and pews. artW is the stored image's width.
// exit: the floor spot in front of the painted door Carre leaves by after a win; door: its outline.
// wallLine: the walls the beam meets, where low benches keep feet away from them (else the floor's edge).
// mirrorRoom: its mirrors are part of the painting and always there. without: enemies that don't belong in it.
// open: where the open-door cut-out (art/rooms/<art>_open.png, Gemini's open-door repaint) sits.
function paintedRoom (a)
{
    const k = a.worldW / a.traceW;
    const w = Math.round(a.traceW * k);
    return {
        ...a, artScale: k, w, h: Math.round(a.traceH * k), imgScale: w / a.artW, lead: [], pews: [],
        floor: a.floor.map(([ x, y ]) => ({ x: x * k, y: y * k })),
        pillars: a.pillars.map(p => ({ ...p, x: p.x * k, y: p.y * k, r: p.r * k })),
        shafts: a.shafts.map(s => shaftOf(s, k)),
        layers: a.layers.map(l => ({ ...l, x: l.x * k, y: l.y * k, sortY: l.sortY * k, edge: l.edge ? l.edge.map(([ x, y ]) => ({ x: x * k, y: y * k })) : undefined })),
        start: a.start ? { x: a.start[0] * k, y: a.start[1] * k } : null,
        exit: a.exit ? { x: a.exit[0] * k, y: a.exit[1] * k } : null,
        wallLine: a.wallLine ? a.wallLine.map(([ x, y ]) => ({ x: x * k, y: y * k })) : null,
        door: a.door ? a.door.map(([ x, y ]) => ({ x: x * k, y: y * k })) : null,
        open: a.open ? { x: a.open[0] * k, y: a.open[1] * k } : null,
        mirrors: (a.mirrors || []).map(m => ({ ...m, ax: m.ax * k, ay: m.ay * k, bx: m.bx * k, by: m.by * k })),
        noSpout: (a.noSpout || []).map(([ x0, y0, x1, y1 ]) => ({ x0: x0 * k, y0: y0 * k, x1: x1 * k, y1: y1 * k })),
        spouts: a.spouts ? a.spouts.map(sp => ({ key: sp.key, x: sp.x * k, y: sp.y * k, mouth: { x: sp.mouth[0] * k, y: sp.mouth[1] * k } })) : null
    };
}

// The bell room of the Carillon tests: the bell hangs over the hatch in the middle, and three of the
// Lapsed hold its ropes, which is glass to bend the beam through. The bell's floor circle is as wide as
// it is drawn, and a ringer's is a little wider.
const BELL_ROOM = {
    name: 'The Bell Tower', hazard: 'none', art: 'bellgrey', artW: 1664, traceW: 1664, traceH: 936, worldW: 1664, start: [ 730, 820 ], zoom: 1,
    boss: { x: 832, y: 530, swing: 110, r: 80, rise: 66 },
    ringers: [ [ 540, 590 ], [ 1124, 590 ], [ 832, 712 ] ], ringerR: 34,
    floor: [ [ 372, 262 ], [ 1292, 262 ], [ 1464, 880 ], [ 200, 880 ] ],
    hatch: [ { x: 640, y: 445 }, { x: 1024, y: 445 }, { x: 1038, y: 635 }, { x: 626, y: 635 } ],
    pillars: [], layers: [], shafts: [ { shape: [ [ 325, 746 ], [ 507, 746 ], [ 486, 849 ], [ 301, 849 ] ], from: [ 40, -170 ] },
        { shape: [ [ 1178, 746 ], [ 1362, 746 ], [ 1342, 849 ], [ 1155, 849 ] ], from: [ 40, -170 ] }, { shape: [ [ 1008, 290 ], [ 1123, 290 ], [ 1101, 369 ], [ 987, 369 ] ], from: [ 40, -170 ] } ]
};

// The boards that fall in the Carillon's phase 3, in order: the front first, because no wall is left to hold
// it up. `gone` is the outline of a piece, and `floor` is what is left to stand on once it has fallen.
const BAYS = (() =>
{
    const A = [ 372, 262 ]; const B = [ 1292, 262 ]; const C = [ 1464, 880 ]; const D = [ 200, 880 ];
    const l1 = [ 242, 730 ]; const l2 = [ 600, 730 ]; const l3 = [ 585, 880 ];                         // front left
    const r1 = [ 1422, 730 ]; const r2 = [ 1064, 730 ]; const r3 = [ 1079, 880 ];                      // front right
    const e1 = [ 1353, 480 ]; const e2 = [ 1235, 480 ]; const e3 = [ 1262, 730 ];                      // right side
    const w1 = [ 289, 560 ]; const w2 = [ 420, 560 ]; const w3 = [ 402, 730 ];                         // left side
    return [
        { gone: [ l1, l2, l3, D ], floor: [ A, B, C, l3, l2, l1 ] },
        { gone: [ r2, r1, C, r3 ], floor: [ A, B, r1, r2, r3, l3, l2, l1 ] },
        { gone: [ e2, e1, r1, e3 ], floor: [ A, B, e1, e2, e3, r2, r3, l3, l2, l1 ] },
        { gone: [ w1, w2, w3, l1 ], floor: [ A, B, e1, e2, e3, r2, r3, l3, l2, w3, w2, w1 ] },
        { gone: [ l2, r2, r3, l3 ], floor: [ A, B, e1, e2, e3, w3, w2, w1 ] }
    ].map(b => ({ gone: b.gone.map(([ x, y ]) => ({ x, y })), floor: b.floor.map(([ x, y ]) => ({ x, y })) }));
})();

export const ARENAS = {
    nave: {
        name: 'The Nave', hazard: 'glassfall',
        pillars: [ { x: 330, y: 200, r: 22 }, { x: 950, y: 200, r: 22 }, { x: 330, y: 520, r: 22 }, { x: 950, y: 520, r: 22 } ],
        lead: [ { ax: 560, ay: 250, bx: 720, by: 250 }, { ax: 560, ay: 470, bx: 720, by: 470 } ],
        pews: [ { x: 450, y: 330, w: 70, h: 14 }, { x: 760, y: 330, w: 70, h: 14 }, { x: 450, y: 390, w: 70, h: 14 }, { x: 760, y: 390, w: 70, h: 14 } ],
        shafts: [ { x: 160, y: 100, w: 110, h: 130 }, { x: 1010, y: 490, w: 110, h: 130 }, { x: 590, y: 300, w: 100, h: 120 } ]
    },
    chapel: {
        name: 'Side Chapel', hazard: 'fire', meet: 'aurel',
        pillars: [ { x: 420, y: 250, r: 26 }, { x: 860, y: 250, r: 26 }, { x: 420, y: 470, r: 26 }, { x: 860, y: 470, r: 26 } ],
        lead: [ { ax: 600, ay: 110, bx: 680, by: 110 }, { ax: 180, ay: 330, bx: 180, by: 390 }, { ax: 1100, ay: 330, bx: 1100, by: 390 } ],
        pews: [ { x: 590, y: 340, w: 100, h: 40 } ],
        shafts: [ { x: 230, y: 90, w: 110, h: 130 }, { x: 940, y: 500, w: 110, h: 130 } ],
        tight: 0.8
    },
    cloister: {
        name: 'The Cloister', hazard: 'thorns',
        pillars: [ { x: 640, y: 360, r: 46 }, { x: 260, y: 160, r: 18 }, { x: 1020, y: 160, r: 18 }, { x: 260, y: 560, r: 18 }, { x: 1020, y: 560, r: 18 } ],
        lead: [ { ax: 520, ay: 180, bx: 520, by: 260 }, { ax: 760, ay: 460, bx: 760, by: 540 } ],
        pews: [],
        shafts: [ { x: 120, y: 300, w: 110, h: 120 }, { x: 1050, y: 300, w: 110, h: 120 }, { x: 585, y: 90, w: 110, h: 100 } ]
    },
    belfry: {
        name: 'Belfry Stair', hazard: 'stairs', meet: 'cendre',
        pillars: [ { x: 640, y: 360, r: 120 } ],
        lead: [ { ax: 140, ay: 120, bx: 220, by: 120 }, { ax: 1060, ay: 600, bx: 1140, by: 600 }, { ax: 1100, ay: 120, bx: 1160, by: 180 } ],
        pews: [],
        shafts: [ { x: 120, y: 470, w: 120, h: 130 }, { x: 1040, y: 130, w: 120, h: 120 }, { x: 590, y: 70, w: 100, h: 90 } ]
    },
    gallery: {
        name: 'Rose Window Gallery', hazard: 'lens',
        pillars: [ { x: 300, y: 360, r: 24 }, { x: 980, y: 360, r: 24 } ],
        lead: [ { ax: 600, ay: 600, bx: 680, by: 600 }, { ax: 140, ay: 180, bx: 140, by: 260 }, { ax: 1140, ay: 460, bx: 1140, by: 540 } ],
        pews: [ { x: 470, y: 470, w: 80, h: 14 }, { x: 730, y: 250, w: 80, h: 14 } ],
        shafts: [ { x: 160, y: 470, w: 110, h: 120 }, { x: 1010, y: 130, w: 110, h: 120 }, { x: 580, y: 300, w: 120, h: 120, lens: true } ]
    },
    // Test room on a painted background (public/art/rooms/chapel_bg.jpg, 2688 wide: Gemini's
    // 1344 x 756 painting upscaled 4x in Upscayl, then halved). Shapes are traced in the
    // original 1344 pixels, then scaled to the arena.
    painted: paintedRoom({
        name: 'Side Chapel', hazard: 'fire', art: 'chapel', artW: 2688, traceW: 1344, traceH: 756, worldW: 1280, exit: [ 185, 245 ],
        door: [ [ 118, 192 ], [ 118, 10 ], [ 130, 0 ], [ 185, 0 ], [ 192, 15 ], [ 192, 200 ] ], open: [ 22, 0 ],
        floor: [ [ 60, 265 ], [ 210, 215 ], [ 300, 175 ], [ 440, 150 ], [ 560, 160 ], [ 680, 200 ], [ 760, 238 ], [ 1010, 320 ], [ 1120, 360 ],
            [ 1344, 400 ], [ 1344, 756 ], [ 735, 756 ], [ 730, 715 ], [ 690, 692 ], [ 500, 608 ], [ 395, 600 ], [ 395, 560 ], [ 190, 455 ],
            [ 135, 445 ], [ 130, 350 ], [ 60, 330 ] ],
        // Each pillar base is three circles across its width (see the Nave), sitting on the base's front.
        pillars: [ { x: 463, y: 266, r: 30, tall: true }, { x: 515, y: 289, r: 30, tall: true }, { x: 564, y: 263, r: 30, tall: true },
            { x: 826, y: 415, r: 36, tall: true }, { x: 887, y: 444, r: 36, tall: true }, { x: 949, y: 415, r: 36, tall: true } ],
        // Each shaft is traced around the window light in the painting, so the light you see is the light
        // that fills Ardor. from: which way it falls from, for the rays (scripts/window-light.py).
        shafts: [ { shape: [ [ 694, 242 ], [ 712, 243 ], [ 817, 286 ], [ 815, 350 ], [ 806, 385 ], [ 765, 400 ], [ 728, 380 ], [ 745, 335 ], [ 600, 332 ], [ 582, 318 ], [ 590, 300 ] ], from: [ 85, -240 ] },
            { shape: [ [ 1000, 450 ], [ 1078, 398 ], [ 1102, 390 ], [ 1261, 452 ], [ 1273, 466 ], [ 1246, 524 ], [ 1234, 534 ], [ 1048, 535 ], [ 1000, 525 ] ], from: [ 85, -240 ] },
            { shape: [ [ 462, 152 ], [ 462, 214 ], [ 456, 250 ], [ 400, 285 ], [ 330, 285 ], [ 280, 262 ], [ 289, 244 ], [ 356, 188 ], [ 412, 166 ] ], from: [ 85, -240 ] } ],
        // Cut-out layers drawn over Carre when he is behind them. sortY: he is behind when his feet are
        // above it. For a pillar that is the front corner of its base.
        layers: [ { key: 'pillar1', x: 448, y: 0, sortY: 319, edge: [ [ 450, 296 ], [ 515, 319 ], [ 577, 293 ] ] },
            { key: 'pillar2', x: 805, y: 0, sortY: 480, edge: [ [ 807, 451 ], [ 885, 480 ], [ 968, 451 ] ] },
            { key: 'pewsL', x: 0, y: 416, sortY: 9999 }, { key: 'pewsB', x: 282, y: 572, sortY: 9999 } ],
        // The floor's edge runs along the pews here; a Leadspout needs stone to cling to, not a pew back.
        noSpout: [ [ 0, 410, 400, 756 ], [ 275, 565, 730, 756 ] ],
        // Stone gargoyle spouts painted into the walls (John's Gemini repaint, cut by project files
        // art/rooms/spouts/cut_spouts.py). Leadspouts wake only in these. x, y: the molten cut-out
        // laid over the stone one; mouth: where the lead comes out. The fourth painted spout, by the
        // big pillar, has its head behind the pillar, so it stays stone.
        spouts: [ { key: 'spout1', x: 300, y: 30, mouth: [ 382, 94 ] }, { key: 'spout2', x: 565, y: 76, mouth: [ 583, 155 ] },
            { key: 'spout4', x: 1180, y: 294, mouth: [ 1196, 390 ] } ],
        // The mirror experiment (off unless a fight asks for it). Two polished lead memorial plates
        // on the window wall, a panel fallen from the great window and held up by rubble, and one
        // propped against the front pew. The plates sit just inside the wall, so the beam meets them first.
        mirrors: [ { ax: 562, ay: 163, bx: 682, by: 203, wall: true }, { ax: 1012, ay: 323, bx: 1118, by: 362, wall: true },
            { ax: 1130, ay: 640, bx: 1250, by: 600, rubble: true }, { ax: 520, ay: 600, bx: 690, by: 676 } ]
    }),
    // Second painted room: a ruined nave two screens wide (Gemini 1493 x 640, Upscayl 4x,
    // stored 2986 wide). The roof broke over the middle, so ceiling rubble lies in heaps.
    paintedNave: paintedRoom({
        name: 'The Nave', hazard: 'glassfall', art: 'nave', artW: 2986, traceW: 1493, traceH: 640, worldW: 2560, start: [ 800, 560 ], exit: [ 275, 400 ],
        door: [ [ 203, 370 ], [ 203, 265 ], [ 210, 240 ], [ 225, 218 ], [ 240, 235 ], [ 250, 262 ], [ 250, 383 ] ], open: [ 159, 211 ],
        floor: [ [ 55, 640 ], [ 55, 600 ], [ 95, 602 ], [ 175, 606 ], [ 265, 600 ], [ 347, 556 ], [ 367, 505 ], [ 347, 468 ], [ 287, 435 ],
            [ 255, 420 ], [ 245, 405 ], [ 270, 375 ], [ 310, 348 ], [ 360, 315 ], [ 410, 285 ], [ 470, 272 ], [ 600, 285 ], [ 760, 290 ],
            [ 1000, 305 ], [ 1200, 318 ], [ 1400, 345 ], [ 1493, 355 ], [ 1493, 640 ] ],
        // Three arcade pillars, then the rubble heaps as clusters of stones.
        // The heap circles cover each heap's whole footprint on the floor (back stones to front
        // stones), so nobody can stand inside a heap and vanish behind it.
        // Each pillar base is three circles across its full width, sitting on the base's front edge.
        // Carre is drawn about twice as wide as he stands, so the outer circles reach past the base
        // by that much: standing beside a base, his picture stops at its edge instead of overlapping it.
        pillars: [ { x: 500, y: 340, r: 22, tall: true }, { x: 531, y: 348, r: 22, tall: true }, { x: 562, y: 330, r: 22, tall: true },
            { x: 779, y: 370, r: 22, tall: true }, { x: 812, y: 378, r: 22, tall: true }, { x: 845, y: 365, r: 22, tall: true },
            { x: 1061, y: 392, r: 22, tall: true }, { x: 1092, y: 401, r: 22, tall: true }, { x: 1124, y: 390, r: 22, tall: true },
            { x: 585, y: 437, r: 20 }, { x: 620, y: 440, r: 30 }, { x: 665, y: 440, r: 34 }, { x: 710, y: 445, r: 32 }, { x: 752, y: 440, r: 24 },
            { x: 995, y: 484, r: 18 }, { x: 1030, y: 482, r: 22 }, { x: 1065, y: 487, r: 24 }, { x: 1100, y: 485, r: 22 }, { x: 1123, y: 488, r: 12 }, { x: 1012, y: 467, r: 14 }, { x: 1048, y: 466, r: 14 }, { x: 1090, y: 465, r: 16 },
            { x: 380, y: 540, r: 16 }, { x: 410, y: 548, r: 20 }, { x: 445, y: 548, r: 22 }, { x: 480, y: 543, r: 20 }, { x: 503, y: 535, r: 14 }, { x: 398, y: 527, r: 14 } ],
        // Window light on the floor, traced from the painting, plus the daylight under the hole in the
        // roof (roof: the painting has none there, so the light picture brightens the stone itself).
        shafts: [ { shape: [ [ 424, 290 ], [ 440, 285 ], [ 497, 285 ], [ 497, 305 ], [ 491, 336 ], [ 470, 366 ], [ 364, 366 ], [ 374, 328 ] ], from: [ 30, -170 ] },
            { shape: [ [ 595, 344 ], [ 624, 314 ], [ 642, 302 ], [ 697, 302 ], [ 777, 316 ], [ 766, 366 ], [ 599, 366 ] ], from: [ 30, -170 ] },
            { shape: [ [ 854, 322 ], [ 857, 316 ], [ 936, 320 ], [ 934, 340 ], [ 904, 378 ], [ 886, 386 ], [ 858, 384 ] ], from: [ 30, -170 ] },
            { shape: [ [ 1002, 329 ], [ 1016, 325 ], [ 1055, 333 ], [ 1051, 388 ], [ 1042, 413 ], [ 948, 415 ], [ 938, 408 ], [ 956, 377 ] ], from: [ 30, -170 ] },
            { shape: [ [ 1244, 343 ], [ 1366, 350 ], [ 1376, 358 ], [ 1365, 389 ], [ 1323, 426 ], [ 1162, 426 ], [ 1160, 415 ], [ 1183, 392 ] ], from: [ 30, -170 ] },
            { shape: [ [ 784, 418 ], [ 812, 422 ], [ 828, 404 ], [ 866, 409 ], [ 872, 424 ], [ 898, 434 ], [ 880, 450 ], [ 884, 470 ], [ 842, 466 ], [ 818, 480 ], [ 806, 460 ], [ 780, 452 ] ], from: [ -30, -400 ], roof: true } ],
        // sortY: a pillar's is the front corner of its base, a heap's the middle of its footprint.
        // Pillars and the slanted pews also carry their front edge on the floor (depth.js), so
        // standing just past a corner puts Carre in front of it.
        layers: [ { key: 'pillar1', x: 486, y: 0, sortY: 370, edge: [ [ 488, 362 ], [ 540, 370 ], [ 574, 352 ] ] },
            { key: 'pillar2', x: 764, y: 0, sortY: 400, edge: [ [ 766, 392 ], [ 815, 400 ], [ 858, 387 ] ] },
            { key: 'pillar3', x: 1046, y: 0, sortY: 423, edge: [ [ 1048, 414 ], [ 1095, 423 ], [ 1137, 412 ] ] }, { key: 'heap1', x: 560, y: 359, sortY: 440 },
            { key: 'heap2', x: 972, y: 431, sortY: 485 }, { key: 'heap3', x: 362, y: 494, sortY: 545 },
            { key: 'pews', x: 83, y: 416, sortY: 595, edge: [ [ 85, 568 ], [ 125, 570 ], [ 160, 573 ], [ 190, 575 ], [ 228, 579 ], [ 258, 582 ], [ 300, 540 ], [ 357, 499 ] ] } ],
        // The left pews and the strip of open floor in front of them: there is no wall there to hang on.
        noSpout: [ [ 0, 410, 370, 640 ] ]
    }),
    // The mirror room: an eight-sided chapter house around one pillar (Gemini 1344 x 756), with leaded
    // mirror panels above the monks' benches. A shot at someone behind the pillar goes round by the walls.
    // Its vault is whole, so there is no melting roof for a Leadspout to drain.
    chapterHouse: paintedRoom({
        name: 'The Chapter House', hazard: 'none', art: 'chapter', artW: 2688, traceW: 1344, traceH: 756, worldW: 1920, start: [ 672, 640 ], exit: [ 790, 362 ],
        door: [ [ 752, 335 ], [ 752, 235 ], [ 765, 205 ], [ 790, 182 ], [ 815, 205 ], [ 829, 235 ], [ 829, 335 ] ], open: null,
        without: [ 'leadspout' ], mirrorRoom: true,
        // Along the feet of the benches and piers, then inside the low walls at the front.
        floor: [ [ 125, 590 ], [ 161, 470 ], [ 170, 455 ], [ 303, 408 ], [ 322, 399 ], [ 336, 395 ], [ 462, 354 ], [ 481, 349 ], [ 621, 349 ], [ 626, 342 ],
            [ 727, 342 ], [ 857, 344 ], [ 885, 353 ], [ 1008, 395 ], [ 1025, 399 ], [ 1042, 408 ], [ 1176, 455 ], [ 1184, 470 ], [ 1222, 590 ],
            [ 1138, 630 ], [ 1130, 650 ], [ 1018, 686 ], [ 932, 718 ], [ 412, 718 ], [ 324, 684 ], [ 212, 648 ], [ 205, 630 ] ],
        // The beam is held at chest height, so it passes over the benches and meets the wall behind them.
        wallLine: [ [ 125, 590 ], [ 81, 588 ], [ 125, 462 ], [ 145, 441 ], [ 282, 397 ], [ 303, 404 ], [ 320, 383 ], [ 440, 344 ], [ 462, 347 ], [ 481, 337 ], [ 621, 337 ],
            [ 727, 340 ], [ 857, 342 ], [ 882, 347 ], [ 904, 344 ], [ 1024, 383 ], [ 1041, 404 ], [ 1062, 397 ], [ 1199, 441 ], [ 1219, 462 ], [ 1263, 588 ], [ 1222, 590 ],
            [ 1138, 630 ], [ 1130, 650 ], [ 1018, 686 ], [ 932, 718 ], [ 412, 718 ], [ 324, 684 ], [ 212, 648 ], [ 205, 630 ] ],
        // The pillar's base is three circles across its width, as in the other rooms.
        pillars: [ { x: 637, y: 508, r: 35, tall: true }, { x: 672, y: 510, r: 35, tall: true }, { x: 707, y: 508, r: 35, tall: true } ],
        // The window light painted on the floor.
        shafts: [ { shape: [ [ 197, 544 ], [ 203, 508 ], [ 216, 496 ], [ 342, 526 ], [ 354, 536 ], [ 352, 545 ], [ 326, 564 ], [ 288, 566 ], [ 210, 553 ] ], from: [ -120, -150 ] },
            { shape: [ [ 254, 473 ], [ 317, 442 ], [ 346, 434 ], [ 400, 445 ], [ 426, 464 ], [ 424, 470 ], [ 392, 488 ], [ 346, 498 ], [ 282, 488 ] ], from: [ -90, -170 ] },
            { shape: [ [ 422, 408 ], [ 484, 383 ], [ 560, 370 ], [ 600, 366 ], [ 632, 385 ], [ 632, 412 ], [ 588, 431 ], [ 540, 448 ], [ 458, 431 ] ], from: [ -50, -200 ] },
            { shape: [ [ 776, 413 ], [ 786, 399 ], [ 840, 380 ], [ 862, 384 ], [ 922, 402 ], [ 928, 408 ], [ 851, 446 ], [ 826, 452 ], [ 806, 450 ] ], from: [ 50, -200 ] },
            { shape: [ [ 902, 468 ], [ 946, 441 ], [ 993, 432 ], [ 1062, 452 ], [ 1092, 471 ], [ 1066, 488 ], [ 1005, 500 ], [ 968, 500 ], [ 908, 476 ] ], from: [ 90, -170 ] },
            { shape: [ [ 985, 532 ], [ 1012, 516 ], [ 1052, 505 ], [ 1118, 497 ], [ 1136, 505 ], [ 1147, 545 ], [ 1112, 560 ], [ 1034, 572 ], [ 990, 545 ] ], from: [ 120, -150 ] } ],
        layers: [ { key: 'pillar', x: 610, y: 98, sortY: 543, edge: [ [ 612, 526 ], [ 647, 543 ], [ 697, 543 ], [ 731, 525 ] ] } ],
        // One for each painted panel, just inside its wall so the beam meets it first.
        mirrors: [ [ 86, 580, 124, 471 ], [ 159, 439, 274, 402 ], [ 328, 383, 436, 348 ], [ 490, 340, 614, 340 ],
            [ 908, 348, 1016, 383 ], [ 1070, 402, 1185, 439 ], [ 1220, 471, 1258, 580 ] ].map(([ ax, ay, bx, by ]) => ({ ax, ay, bx, by, wall: true, painted: true }))
    }),
    // One phase of the Carillon at a time, in a grey room. Only the playtest links lead here.
    // ?start=ringers stays in phase 1 until the bell breaks.
    bellGrey: paintedRoom({ ...BELL_ROOM, lastPhase: 1 }),
    // ?start=ropes begins just before phase 2 and stays there. The front ringer lets go. The two at the sides
    // hold on (`holds`: where each braces, and how much of the bell's swing tugs him along: none, his feet stay put), so there is glass
    // to bend through from inside both front pools of light. More of the Lapsed come up the stair at the back
    // left, and the burning rope goes all the way around the bell.
    // The Lapsed here are as wide a target as they are drawn, 28 instead of the usual 16.
    bellRopes: paintedRoom({ ...BELL_ROOM, lastPhase: 2, startHp: 0.7, holds: { at: [ [ 542, 640 ], [ 1122, 640 ] ], tug: 0 }, stair: { x: 485, y: 300 }, lapsedR: 28, ropeReach: 760 }),
    // ?start=crack begins just before phase 3: the same, and five pieces of floor fall for good.
    bellCrack: paintedRoom({ ...BELL_ROOM, startHp: 0.37, holds: { at: [ [ 542, 640 ], [ 1122, 640 ] ], tug: 0 }, stair: { x: 485, y: 300 }, lapsedR: 28, ropeReach: 760,
        bays: BAYS, bayEvery: 6, bayWarn: 1.5, bayHurt: 10 }),
    tower: {
        name: 'The Bell Tower', hazard: 'none',
        pillars: [ { x: 200, y: 360, r: 22 }, { x: 1080, y: 360, r: 22 } ],
        lead: [ { ax: 600, ay: 650, bx: 680, by: 650 } ],
        pews: [],
        shafts: [ { x: 120, y: 520, w: 120, h: 130 }, { x: 1040, y: 520, w: 120, h: 130 }, { x: 590, y: 430, w: 100, h: 90 } ]
    }
};

// New enemies arrive one depth at a time (Act 1 tab, "Pacing").
export const DEPTH_POOL = [
    null,
    [ 'shardling', 'hollow' ],
    [ 'shardling', 'hollow', 'leadspout' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer', 'effigy' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer', 'effigy', 'wraith' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer', 'effigy', 'wraith' ],
    [ 'shardling', 'hollow', 'leadspout', 'censer', 'effigy', 'wraith' ]
];

export const FIGHT = {
    spawnWarning: 0.9, maxAlive: 40,
    maxWindups: 3,                          // at most this many enemies wind up an attack at once
    length: (depth) => 38 + depth * 4,      // seconds of spawning; shorter early in the act
    budget: (depth) => 40 + depth * 9,      // enemy cost spread over the fight
    groupSize: { shardling: [ 5, 9 ], hollow: [ 3, 5 ], leadspout: [ 1, 2 ], censer: [ 1, 2 ], effigy: [ 1, 1 ], wraith: [ 1, 1 ] }
};

// Fights with an idea of their own. The map deals them (deal.js) and fight.js makes the waves; every other
// fight is the usual mix. from, to: the first and last stop, as on screen. often: how many rows in ten get one.
export const FIGHT_IDEAS = {
    panes: { name: 'Broken panes', from: 2, to: 5, often: 6 },     // Shardlings from every side
    evensong: { name: 'Evensong', from: 6, to: 8, often: 6 }       // a Choir Wraith behind its crowd
};

export const ACT = { depths: 8, nodesPerRow: [ 2, 3, 3, 3, 3, 3, 3, 1 ] };

export const LINES = {
    aurel: [ 'Look at me when you shine, little window.', 'Bend it wider. They should see it from the sea.', 'Gold suits you. Of course it does.' ],
    cendre: [ 'Ring it on the beat, glass. The hour is waiting.', 'Let go when the bell tells you to.', 'Hear that? No. Neither do I. Swing anyway.' ],
    carillon: [ 'Those were my bells.', 'Mind the ring. Dash through it.', 'It is cracking. There is gold inside. That is not ours.', 'Someone carried the light out through this tower.' ]
};
