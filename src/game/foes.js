import Phaser from 'phaser';
import { depthAt } from './depth.js';
import { spoutWall } from './spoutWall.js';
import { GRAB, grabPose } from './lapsedGrab.js';
import { HAUL, ROPE_END, CHEST, TILT, swingTime, haul, haulFrame } from './ropePull.js';

// Painted enemies: Gemini art cut into sprites (art/enemies/cut/cut_enemies.py in project
// files), moved in code. Stone, glass and metal move stiffly, so tilts, bobs and swings
// fit them better than video frames would. ?foes=box shows the old grey-box shapes.
export const FOES = new URLSearchParams(location.search).get('foes') !== 'box';

// The rope pictures are only for the bell tower, which so far is only in these tests.
const BELL_TEST = [ 'ringers', 'ropes', 'crack' ].includes(new URLSearchParams(location.search).get('start'));

// h = height in game units (Carre is 150 in painted rooms). keys = art variants.
const ART = {
    shardling: { keys: [ 'shardling0', 'shardling1', 'shardling2' ], h: 40, float: true },
    hollow: { keys: [ 'lapsed0', 'lapsed1', 'lapsed2' ], h: 138 },
    leadspout: { keys: [ 'leadspout_side', 'leadspout_front' ], h: 92, float: true },
    censer: { keys: [ 'censer' ], h: 142 },
    effigy: { keys: [ 'effigy', 'weeper' ], h: 168 },
    wraith: { keys: [ 'wraith' ], h: 150, float: true },
    acolyte: { keys: [ 'acolyte' ], h: 170 },
    fallen: { keys: [ 'fallen' ], h: 280 },
    carillon: { keys: [ 'carillon' ], h: 330, float: true }
};
const GRABBER = 'lapsed1';
const BESIDE = 150;      // a ringer farther than this from the bell's middle stands beside it
export const BELL_DROP = 248;   // from the top of the bell's picture down to where the ropes are tied
const WEEPER_H = 124;      // shorter than Carre, tall enough for his beam to strike the hood
// These fly or hang on a wall, so their art sits at the height of the beam, above their floor spot.
const RAISED = [ 'shardling', 'leadspout' ];

export function preloadFoes (scene)
{
    if (!FOES) { return; }
    if (BELL_TEST && !scene.textures.exists(HAUL.key)) { scene.load.spritesheet(HAUL.key, `art/enemies/${HAUL.file}`, { frameWidth: HAUL.w, frameHeight: HAUL.h }); }
    for (const a of [ ...Object.values(ART), GRAB ])
    {
        for (const k of a.keys) { if (!scene.textures.exists(`foe_${k}`)) { scene.load.image(`foe_${k}`, `art/enemies/${k}.png`); } }
    }
}

// The pictures a fight can break, as [type, texture] pairs, for shatter.js to cut up ahead of time.
export function artKeys (f)
{
    if (!FOES) { return []; }
    const types = new Set(f.schedule.map(w => w.type));
    if (types.has('fallen')) { types.add('effigy'); }
    if (f.kind === 'boss') { for (const t of [ 'carillon', 'shardling', 'hollow', 'leadspout' ]) { types.add(t); } }
    return [ ...types ].filter(t => ART[t]).flatMap(t => ART[t].keys.map(k => [ t, `foe_${k}` ]));
}

export class Foes
{
    constructor (scene)
    {
        this.scene = scene;
        this.list = new Map();
    }

    has (type) { return FOES && !!ART[type]; }

    // How far above its floor spot an enemy is drawn.
    rise (e) { return this.has(e.type) && RAISED.includes(e.type) ? this.scene.beamLift() : 0; }

    // The drawn bodies a cursor can be on, for aim.js. Plain shapes use their floor circle.
    bodies (f)
    {
        const out = [];
        for (const e of f.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const o = this.list.get(e.id);
            // The rope picture is mostly rope and legs: only his body counts.
            const b = o && o.hauls ? { centerX: e.x, centerY: e.y - 46, width: 62, height: HAUL.tall } : o ? o.im.getBounds() : { centerX: e.x, centerY: e.y, width: e.r * 2, height: e.r * 2 };
            out.push({ id: e.id, x: e.x, y: e.y, r: e.r, cx: b.centerX, cy: b.centerY, hw: b.width / 2, hh: b.height / 2 });
        }
        return out;
    }

    make (e)
    {
        const s = this.scene;
        const A = ART[e.type];
        let key = A.keys[e.id % A.keys.length];
        // The rope pictures are of the man in the cap, so a ringer is always him.
        if (e.ringer) { key = A.keys[1]; }
        if (e.type === 'effigy') { key = e.weeper ? 'weeper' : 'effigy'; }
        if (e.type === 'leadspout') { key = 'leadspout_side'; }
        const o = { im: s.add.image(0, 0, `foe_${key}`), key, prev: e.state, slamT: 0, t0: Math.random() * 10 };
        o.h = e.type === 'effigy' && e.weeper ? WEEPER_H : A.h;
        if (!A.float || e.type === 'shardling') { o.shadow = s.textures.exists('contact') ? s.add.image(0, 0, 'contact').setDepth(1.5).setAlpha(0.75) : null; }
        if ((e.type === 'hollow' || e.type === 'leadspout') && s.textures.exists('glow')) { o.glow = s.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(3.1); }
        return o;
    }

    // Where the rope leaves a hauling ringer's hands, and where it does with his arms out, or null.
    ropeEnd (id)
    {
        const o = this.list.get(id);
        return o && o.hauls ? { ...o.ropeEnd, out: o.ropeOut } : null;
    }

    // Hands over an enemy's picture, which then belongs to whoever asked.
    take (id)
    {
        const o = this.list.get(id);
        if (!o) { return null; }
        this.list.delete(id);
        for (const q of [ o.hot, o.shadow, o.glow ]) { if (q) { q.destroy(); } }
        return o.im;
    }

    drop (o) { o.im.destroy(); if (o.hot) { o.hot.destroy(); } if (o.shadow) { o.shadow.destroy(); } if (o.glow) { o.glow.destroy(); } }

    draw (f, t, dt)
    {
        const seen = new Set();
        const p = f.player;
        for (const e of f.enemies)
        {
            if (!this.has(e.type) || e.dead) { continue; }
            seen.add(e.id);
            let o = this.list.get(e.id);
            if (!o) { o = this.make(e); this.list.set(e.id, o); }
            this.place(o, e, f, p, t + o.t0, dt);
        }
        for (const [ id, o ] of this.list) { if (!seen.has(id)) { this.drop(o); this.list.delete(id); } }
    }

    place (o, e, f, p, t, dt)
    {
        const im = o.im;
        const a0 = e.spawnT > 0 ? 1 - e.spawnT / 0.25 : 1;
        const sc = o.h / im.height;
        im.setScale(sc).setAlpha(a0).setRotation(0).setFlipX(false).setOrigin(0.5, 0.96);
        // Draw order by floor y, shared with Carre and the room's cut-outs (depth.js).
        im.setDepth(depthAt(e.y, f.H, e.x, f.arena.layers));
        let x = e.x; let y = e.y + e.r * 0.6;
        const moving = Math.hypot(e.vx || 0, e.vy || 0) > 5;
        const toward = p.x < e.x;
        switch (e.type)
        {
            case 'shardling':
            {
                // The art dives toward the lower left; turn it to fly along its path.
                im.setOrigin(0.5, 0.5).setRotation(Math.atan2(e.vy, e.vx) - 2.36 + Math.sin(t * 9) * 0.12);
                y = e.y - this.rise(e) + Math.sin(t * 7) * 3;
                break;
            }
            case 'hollow':
            {
                // A stiff glass walk: a little rise and a side-to-side roll with each step.
                const step = moving ? Math.abs(Math.sin(t * 5.5)) : 0;
                y -= step * 4;
                im.setRotation(moving ? Math.sin(t * 5.5) * 0.045 : 0).setFlipX(e.vx > 0);
                // A ringer beside the bell hauls when it swings his way and is dragged when it swings back.
                const bell = e.ringer ? f.enemies.find(q => q.boss) : null;
                o.hauls = !!bell && Math.abs(e.x - f.arena.boss.x) > BESIDE;
                if (o.hauls)
                {
                    const side = Math.sign(f.arena.boss.x - e.x);
                    const k = haulFrame(haul(swingTime(bell.t, side), f.arena.boss.swing + Math.sin(TILT) * BELL_DROP));
                    im.setTexture(HAUL.key, k);
                    const z = HAUL.tall / HAUL.h;
                    im.setScale(z).setOrigin(side > 0 ? HAUL.ox : 1 - HAUL.ox, HAUL.oy).setFlipX(side < 0).setRotation(0);
                    y = e.y + e.r * 0.6;
                    const at = ([ u, v ]) => ({ x: x + side * (u - HAUL.ox) * HAUL.w * z, y: y + (v - HAUL.oy) * HAUL.tall });
                    o.ropeEnd = at(ROPE_END[k]);
                    o.ropeOut = at(ROPE_END[0]);
                    o.chest = at(CHEST[k]);
                }
                else if (o.key === GRABBER)
                {
                    // The man in the cap has his own pictures for the grab.
                    if (o.prev === 'windup' && e.state !== 'windup' && !(e.staggerT > 0)) { o.struck = 0; }
                    o.struck = (o.struck ?? 9) + dt;
                    const right = p.x > e.x ? 1 : -1;
                    if (e.state === 'windup' || o.struck > 0.6 || !o.side) { o.side = o.side && Math.abs(p.x - e.x) < 8 ? o.side : right; }
                    const w = e.state === 'windup' ? Math.min(1, Math.max(0, 1 - e.stateT / (o.wound = Math.max(o.wound || 0, e.stateT)))) : null;
                    if (w === null) { o.wound = 0; }
                    const g = grabPose(w, o.struck, t + o.t0);
                    im.setTexture(`foe_${GRAB.keys[g.pose]}`);
                    const z = GRAB.tall / im.height;
                    const roll = moving && g.pose === 0 ? Math.sin(t * 5.5) * 0.045 : 0;
                    im.setScale(z * g.sx, z * g.sy).setOrigin(o.side > 0 ? GRAB.ox : 1 - GRAB.ox, GRAB.oy).setFlipX(o.side < 0).setRotation(roll + g.lean * o.side);
                    x += g.push * o.side;
                    const c = GRAB.chest[g.pose];
                    o.chest = c ? { x: x + o.side * (c[0] - GRAB.ox) * GRAB.tall, y: y + (c[1] - GRAB.oy) * GRAB.tall } : null;
                }
                else if (im.texture.key !== `foe_${o.key}`)
                {
                    im.setTexture(`foe_${o.key}`); im.setScale(o.h / im.height);
                }
                if (e.state === 'windup' && o.key !== GRABBER) { im.setScale(im.scaleX * 1.04, im.scaleY * 0.98); }
                if (o.glow)
                {
                    // The chest hole: faint when empty, brighter while it soaks up a shaft.
                    const lit = f.inShaft && f.inShaft(e.x, e.y) ? 1 : 0;
                    o.lit = (o.lit || 0) + (lit - (o.lit || 0)) * Math.min(1, dt * 3);
                    o.glow.setVisible(o.chest !== null).setPosition(o.chest ? o.chest.x : x + (e.vx > 0 ? 2 : -2), o.chest ? o.chest.y : y - o.h * 0.63).setScale(0.18 + 0.12 * o.lit).setAlpha((0.25 + 0.55 * o.lit) * a0).setTint(0xe8f0ff).setDepth(im.depth + 0.001);
                }
                break;
            }
            case 'leadspout':
            {
                // Faces away from the wall it hangs on: a back wall gets the front view, with the
                // plaque flat on the wall; a side wall gets the side view, plaque on the wall and
                // the spout reaching into the room.
                const sp = e.spout !== undefined && f.arena.spouts ? f.arena.spouts[e.spout] : null;
                if (sp)
                {
                    // A spout painted into the wall: the molten version of it fades in over the
                    // stone one, and stays put on the wall.
                    const key = `${f.arena.art}_${sp.key}`;
                    if (im.texture.key !== key) { im.setTexture(key); }
                    im.setOrigin(0, 0).setScale(f.arena.imgScale).setDepth(0.6);
                    x = sp.x; y = sp.y; o.fixed = true;
                    if (o.glow)
                    {
                        const g = e.state === 'windup' ? Math.min(1, 1 - e.stateT / 0.8) : 0;
                        o.glow.setPosition(sp.mouth.x, sp.mouth.y).setScale(0.12 + 0.22 * g).setAlpha((0.1 + 0.9 * g) * a0).setTint(0xff8a3a).setDepth(0.61);
                    }
                    break;
                }
                if (!o.wall) { o.wall = spoutWall(f, e); }
                const front = o.wall.front;
                const key = front ? 'foe_leadspout_front' : 'foe_leadspout_side';
                if (im.texture.key !== key) { im.setTexture(key); }
                im.setScale(o.h / im.height).setOrigin(0.5, 0.5).setFlipX(!front && o.wall.nx < 0);
                // The side art's plaque is its back third: put that on the wall line.
                if (!front) { x = o.wall.x + Math.sign(o.wall.nx || 1) * 0.33 * im.displayWidth; }
                y = e.y - this.rise(e);
                const glow = e.state === 'windup' ? 1 - e.stateT / 0.8 : 0;
                // Swells as the lead reaches its throat, then kicks back when it spits.
                if (o.prev === 'windup' && e.state !== 'windup') { o.slamT = 0.18; }
                o.slamT = Math.max(0, o.slamT - dt);
                const k = 1 + 0.06 * Math.min(1, glow) - 0.08 * (o.slamT / 0.18);
                im.setScale(im.scaleX * k, im.scaleY * k);
                if (o.glow)
                {
                    // The warning: its throat glows orange as the lead reaches the mouth.
                    const w = im.displayWidth; const hh = im.displayHeight;
                    const mx = front ? x : x + (o.wall.nx < 0 ? -1 : 1) * w * 0.42;
                    const my = front ? y + hh * 0.3 : y + hh * 0.18;
                    const g = Math.min(1, glow);
                    o.glow.setPosition(mx, my).setScale(0.15 + 0.25 * g).setAlpha((0.15 + 0.85 * g) * a0).setTint(0xff8a3a).setDepth(im.depth + 0.01);
                }
                break;
            }
            case 'censer':
            {
                // Leans back against the censer's weight; leans into the charge.
                const left = Math.cos(e.facing) < 0;
                im.setFlipX(left);
                const lean = e.state === 'charge' ? 0.16 : e.state === 'windup' ? -0.1 : Math.sin(t * 3.2) * 0.05;
                im.setRotation(left ? -lean : lean);
                if (moving && e.state !== 'charge') { y -= Math.abs(Math.sin(t * 5)) * 3; }
                break;
            }
            case 'effigy':
            {
                // Carved lying down, so it walks like a statue: a heavy rock from foot to foot.
                const left = Math.cos(e.facing) < 0;
                im.setFlipX(e.weeper ? toward : !left);
                const rock = moving ? Math.sin(t * 2.4) * 0.06 : 0;
                y -= moving ? Math.abs(Math.sin(t * 2.4)) * 2 : 0;
                im.setRotation(e.staggerT > 0 ? Math.sin(t * 30) * 0.05 + 0.12 : rock);
                break;
            }
            case 'wraith':
            {
                // An empty cope floating: it rises and sinks, and sways as the hem trails.
                im.setFlipX(!toward);
                y = e.y + 30 + Math.sin(t * 2.2) * 6;
                im.setRotation(Math.sin(t * 1.4) * 0.05).setAlpha(0.92 * a0);
                break;
            }
            case 'acolyte':
            {
                // No feet: it glides. It flickers out before each jump.
                im.setFlipX(!toward);
                y += Math.sin(t * 1.6) * 2;
                if (e.state === 'flicker') { im.setAlpha(a0 * (Math.floor(t * 18) % 2 ? 0.25 : 0.9)); }
                break;
            }
            case 'fallen':
            {
                // Rears back with the model while dust falls, then drops it on the floor.
                im.setFlipX(!toward);
                if (o.prev === 'dust' && e.state !== 'dust') { o.slamT = 0.3; this.scene.shake(160, 0.006); }
                o.slamT = Math.max(0, o.slamT - dt);
                if (e.state === 'dust')
                {
                    const k = 1 - e.stateT / 1;
                    im.setRotation((toward ? 1 : -1) * 0.08 * k).setScale(sc * (1 - 0.02 * k), sc * (1 + 0.05 * k));
                }
                else if (o.slamT > 0)
                {
                    const k = o.slamT / 0.3;
                    im.setRotation((toward ? -1 : 1) * 0.07 * k).setScale(sc * (1 + 0.07 * k), sc * (1 - 0.09 * k));
                }
                else if (moving) { im.setRotation(Math.sin(t * 1.8) * 0.035); }
                break;
            }
            case 'carillon':
            {
                // Hangs from its chains and swings like a pendulum from the top.
                im.setOrigin(0.5, 0.02);
                const hung = f.arena.boss;      // a room built around the bell hangs it at the height of the beam
                y = e.y - o.h * 0.5 - (hung ? hung.rise : 0);
                const wind = e.state === 'windup' ? 1 - e.stateT / 0.7 : 0;
                if (!hung) { im.setRotation(Math.sin(t * 1.1) * (0.07 + 0.05 * wind)); im.setDepth(3.4); break; }
                // On its chains it is one heavy pendulum: it leans only as far as it has swung, and it slows
                // and turns at each end without a bump.
                const c = Math.cos(e.t * 0.6);
                y += (c * c - Math.abs(c)) * 20;
                im.setRotation(-TILT * (e.x - hung.x) / hung.swing);
                // Here Carré can walk behind it, so it turns see-through while it covers him.
                const covers = p.y < e.y && Math.abs(p.x - e.x) < 130;
                o.veil = (o.veil ?? 1) + ((covers ? 0.4 : 1) - (o.veil ?? 1)) * Math.min(1, dt * 8);
                im.setAlpha(a0 * o.veil);
                break;
            }
        }
        // A hit snaps the body white for an instant and knocks it back a little. Under a steady
        // beam it then heats up and shudders instead, so its picture stays readable, and it
        // blazes brighter the closer it is to breaking.
        const hit = e.flash > 0;
        if (hit && !o.wasHit) { o.pop = 1; }
        o.wasHit = hit;
        o.pop = Math.max(0, (o.pop || 0) - dt * 9);
        o.heat = Math.max(0, Math.min(1, (o.heat || 0) + (hit ? 5 : -6) * dt));
        const heavy = e.boss || e.elite;
        if (o.pop > 0.45) { im.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL); } else { im.clearTint().setTintMode(Phaser.TintModes.MULTIPLY); }
        if (o.pop > 0 && !heavy && !o.fixed) { im.setScale(im.scaleX * (1 + 0.07 * o.pop), im.scaleY * (1 - 0.05 * o.pop)); }
        if (hit && dt > 0 && !o.fixed) { const j = (heavy ? 1.1 : 1.8) * (0.5 + 0.5 * o.heat); x += (Math.random() - 0.5) * 2 * j; y += (Math.random() - 0.5) * j; }
        im.setPosition(x, y);
        if (o.heat > 0.02)
        {
            if (!o.hot) { o.hot = this.scene.add.image(0, 0, im.texture.key).setBlendMode(Phaser.BlendModes.ADD); }
            const worn = 1 - Math.max(0, e.hp / e.maxHp);
            o.hot.setTexture(im.texture.key).setVisible(true).setOrigin(im.originX, im.originY).setFlipX(im.flipX).setRotation(im.rotation).setPosition(x, y)
                .setScale(im.scaleX, im.scaleY).setDepth(im.depth + 0.0002).setTint(e.mat === 'glass' ? 0xffe2b0 : 0xffb070)
                .setAlpha(im.alpha * o.heat * (0.22 + 0.4 * worn) * (0.8 + 0.2 * Math.sin(t * 45)));
        }
        else if (o.hot) { o.hot.setVisible(false); }
        o.prev = e.state;
        if (o.shadow)
        {
            const w = e.type === 'shardling' ? 34 : Math.max(60, im.displayWidth * 0.7);
            o.shadow.setPosition(e.x, e.y + e.r * 0.6 + (e.type === 'shardling' ? 14 : 0)).setDisplaySize(w, w * 0.32).setAlpha(0.7 * a0);
        }
    }
}

