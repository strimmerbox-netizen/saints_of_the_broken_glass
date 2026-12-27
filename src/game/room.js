// Painted room test: a Gemini-painted background with cut-out pillars and pews that
// Carre can walk behind, a camera that follows him around a room bigger than the screen,
// a tint taken from the painted floor under his feet, and dust drifting in the window light.
// ?room=old goes back to the grey-box arenas, ?room=chapel, nave or chapter picks a room. ?zoom=1 shows the whole room at once.
// ?mirrors=on puts the test mirrors in the Side Chapel; on or off also shows what they did after each fight there.
// ?steady=off goes back to the full bend wherever the beam strikes, and to aim help that pulls to an enemy's center.
// ?fine=off goes back to a thumb's or stick's aim that turns at one speed everywhere, and to aim help that moves an aim already on an enemy.
// ?start=chapel, nave, chapter, lined, scattered, guarded, ringers, ropes, crack or boss opens straight in that fight, unsaved (src/sim/practice.js). playtest.html links to them all.
// ?bend=off takes away the double damage after a bend; on or off also shows the share of damage that came after one.
import Phaser from 'phaser';
import { RES } from './res.js';
import * as R from '../sim/run.js';
import { depthAt, FLOOR_HI } from './depth.js';
import { ARENAS, LENSES, VIEW } from '../sim/data.js';
import { PRACTICE } from '../sim/practice.js';
import { WindowLight, preloadLight } from './windowLight.js';

const Q = new URLSearchParams(location.search);
export const PAINTED = Q.get('room') !== 'old';
const ASKED = Number(Q.get('zoom'));
// How close the camera stands. A room can set its own.
export const zoomOf = (arena) => Math.max(1, Math.min(2.5, ASKED || arena.zoom || VIEW.zoom));
export const MIRRORS = Q.get('mirrors');   // 'on', 'off' or null
export const BEND = Q.get('bend');         // 'on', 'off' or null
export const STEADY = Q.get('steady') !== 'off';
export const FINER = Q.get('fine') !== 'off';
export const PUSH = Q.get('push') === 'on';
// ?lens=clear, burning, prism, shutter, standing or lighthouse: that lens in every fight started from this address, and in new runs. The last three aren't in the lens menu yet.
export const TEST_LENS = Object.hasOwn(LENSES, Q.get('lens')) ? Q.get('lens') : null;
export const START = Object.hasOwn(PRACTICE, Q.get('start')) ? Q.get('start') : null;
const DEBUG = Q.get('debug') === 'room';
const UI_DEPTH = 9;        // objects at or above this depth are screen space (HUD, menus)

// Which room a fight uses. The map already names a painted room for each fight, so the
// room shown on the map is the room you get. ?room=chapel, nave or chapter forces one,
// ?room=old goes back to the grey-box arenas, and a run saved before rooms were on the
// map gets a painted room from its seed.
const PAINTED_ROOMS = [ 'painted', 'paintedNave' ];
const OLD_ROOM = { painted: 'chapel', paintedNave: 'nave' };
export function roomFor (run, arena)
{
    const r = Q.get('room');
    if (r === 'chapel') { return 'painted'; }
    if (r === 'nave') { return 'paintedNave'; }
    if (r === 'chapter') { return 'chapterHouse'; }
    if (!PAINTED) { return OLD_ROOM[arena] || arena; }
    if (PAINTED_ROOMS.includes(arena) || arena === 'chapterHouse') { return arena; }
    const nd = R.node(run);
    if (!nd.room) { nd.room = R.rngFor(run, 'room', run.row, run.col).pick(PAINTED_ROOMS); }
    return nd.room;
}

// The rooms a visit can lead to. The Chapter House isn't on the map yet, so only its own links load it.
export function preloadRooms (scene)
{
    if (!PAINTED) { return; }
    for (const id of PAINTED_ROOMS) { preloadRoom(scene, ARENAS[id]); }
    if (Q.get('room') === 'chapter' || START === 'chapter') { preloadRoom(scene, ARENAS.chapterHouse); }
    if (START === 'ringers' || START === 'ropes' || START === 'crack') { preloadRoom(scene, ARENAS.bellGrey); }   // all three use its picture
}

function preloadRoom (scene, arena)
{
    if (!arena.art) { return; }
    const a = arena.art;
    if (!scene.textures.exists(`${a}_bg`)) { scene.load.image(`${a}_bg`, `art/rooms/${a}_bg.jpg`); }
    preloadLight(scene, a);
    if (arena.open && !scene.textures.exists(`${a}_open`)) { scene.load.image(`${a}_open`, `art/rooms/${a}_open.png`); }
    for (const sp of arena.spouts || []) { const k = `${a}_${sp.key}`; if (!scene.textures.exists(k)) { scene.load.image(k, `art/rooms/${k}.png`); } }
    for (const l of arena.layers) { const k = `${a}_${l.key}`; if (!scene.textures.exists(k)) { scene.load.image(k, `art/rooms/${k}.png`); } }
}

export class Room
{
    constructor (scene, arena)
    {
        this.scene = scene;
        this.arena = arena;
        scene.add.image(0, 0, `${arena.art}_bg`).setOrigin(0).setScale(arena.imgScale).setDepth(0);
        // Each cut-out sits in the floor draw order at the middle of its footprint (sortY), so
        // whoever stands behind it is covered and whoever stands beside or in front is not.
        // sortY past the room's bottom (the chapel's front pews) means always in front.
        this.layers = arena.layers.map(l => ({ ...l, im: scene.add.image(l.x, l.y, `${arena.art}_${l.key}`).setOrigin(0).setScale(arena.imgScale)
            .setDepth(l.sortY >= arena.h ? FLOOR_HI + 0.02 : depthAt(l.sortY, arena.h) + 0.0005) }));
        // When a pillar or heap covers most of Carre, his light shows through it as a faint
        // glow in his shape, so he is never lost behind the scenery mid-fight.
        this.ghost = null;
        this.buildTintMap();
        this.buildDust();
        this.light = new WindowLight(scene, arena);
        this.buildCameras();
        if (DEBUG) { this.drawDebug(); }
    }

    // After a win: fade in the repainted open door, with its light on the floor. It sits under
    // the cut-out pillars and pews, so they still cover it.
    showOpen ()
    {
        const o = this.arena.open;
        if (!o) { return false; }
        const im = this.scene.add.image(o.x, o.y, `${this.arena.art}_open`).setOrigin(0).setScale(this.arena.imgScale).setDepth(0.5).setAlpha(0);
        this.scene.tweens.add({ targets: im, alpha: 1, duration: 1400, ease: 'Sine.easeOut' });
        return true;
    }

    // The test mirrors, drawn in code until they earn a painting: polished lead plates on the
    // window wall, and leaded panels standing on the floor. All reach past the height the beam is
    // drawn at, so it meets the panel and not the air above it.
    showMirrors (mirrors, lift)
    {
        for (const m of mirrors)
        {
            if (m.painted) { continue; }
            const g = this.scene.add.graphics().setDepth(m.wall ? 0.6 : depthAt((m.ay + m.by) / 2, this.arena.h) + 0.0005);
            const lo = m.wall ? lift - 34 : 0;
            const hi = lift + (m.wall ? 34 : 22);
            // A point u of the way along the mirror and v of the way up it.
            const at = (u, v) => ({ x: m.ax + (m.bx - m.ax) * u, y: m.ay + (m.by - m.ay) * u - lo - (hi - lo) * v });
            const quad = (v0, v1) => [ at(0, v0), at(1, v0), at(1, v1), at(0, v1) ];
            const line = (a, b) => g.lineBetween(a.x, a.y, b.x, b.y);
            // Darker at the foot, paler at the top, with the window's blue in it.
            for (let i = 0; i < 8; i++)
            {
                g.fillStyle(Phaser.Display.Color.GetColor(48 + 8 * i, 62 + 10 * i, 88 + 12 * i), m.wall ? 0.95 : 0.72);
                g.fillPoints(quad(i / 8, (i + 1) / 8), true);
            }
            // The faint sheen: slanted streaks.
            for (const [ u, w, a ] of [ [ 0.2, 0.12, 0.28 ], [ 0.38, 0.05, 0.2 ], [ 0.72, 0.08, 0.16 ] ])
            {
                g.fillStyle(0xe6f0ff, a); g.fillPoints([ at(u, 0), at(u + w, 0), at(u + w + 0.12, 1), at(u + 0.12, 1) ], true);
            }
            if (!m.wall)
            {
                g.lineStyle(2, 0x1c212b, 0.9);
                for (let i = 1; i < 5; i++) { line(at(i / 5, 0), at(i / 5, 1)); }
                line(at(0, 0.5), at(1, 0.5));
            }
            g.lineStyle(5, 0x1c212b, 1); g.strokePoints(quad(0, 1), true, true);
            g.lineStyle(2, 0xdcebff, 0.95); g.strokePoints(quad(0, 1), true, true);
            if (m.rubble) { this.drawStones(g, at); }
        }
    }

    // The rubble that holds a standing mirror up, at both ends of its foot.
    drawStones (g, at)
    {
        for (const [ u, dx, dy, r ] of [ [ 0.04, -8, 4, 15 ], [ 0.13, 4, 8, 10 ], [ 0.9, -2, 9, 12 ], [ 0.98, 8, 3, 16 ] ])
        {
            const o = at(u, 0);
            const pts = [ [ -1, 0.1 ], [ -0.6, -0.7 ], [ 0.2, -0.95 ], [ 0.9, -0.3 ], [ 1, 0.35 ], [ -0.7, 0.5 ] ].map(([ x, y ]) => ({ x: o.x + dx + x * r, y: o.y + dy + y * r }));
            g.fillStyle(0x3b3d46, 1); g.fillPoints(pts, true);
            g.fillStyle(0x565a66, 1); g.fillPoints([ pts[1], pts[2], pts[3], { x: o.x + dx, y: o.y + dy - r * 0.2 } ], true);
            g.lineStyle(2, 0x15161b, 1); g.strokePoints(pts, true, true);
        }
    }

    // A small blurred copy of the painting. Reading it under Carre's feet tells how much
    // light, and what color, the painter put on that bit of floor.
    buildTintMap ()
    {
        const src = this.scene.textures.get(`${this.arena.art}_bg`).getSourceImage();
        const mw = 84;
        const mh = 48;
        const c = document.createElement('canvas');
        c.width = mw; c.height = mh;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.filter = 'blur(1.5px)';
        ctx.drawImage(src, 0, 0, mw, mh);
        this.map = { w: mw, h: mh, data: ctx.getImageData(0, 0, mw, mh).data };
        // The floor's average brightness is the "normal" light level.
        let sum = 0;
        let n = 0;
        const d = this.map.data;
        for (let i = 0; i < d.length; i += 4) { sum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; n++; }
        this.meanLum = sum / n;
        this.tint = { r: 1, g: 1, b: 1 };
    }

    sample (x, y)
    {
        const m = this.map;
        const fx = Math.max(0, Math.min(m.w - 1.001, x / this.arena.w * m.w - 0.5));
        const fy = Math.max(0, Math.min(m.h - 1.001, y / this.arena.h * m.h - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const out = [ 0, 0, 0 ];
        for (const [ dx, dy, wgt ] of [ [ 0, 0, (1 - tx) * (1 - ty) ], [ 1, 0, tx * (1 - ty) ], [ 0, 1, (1 - tx) * ty ], [ 1, 1, tx * ty ] ])
        {
            const i = ((y0 + dy) * m.w + x0 + dx) * 4;
            for (let c = 0; c < 3; c++) { out[c] += m.data[i + c] / 255 * wgt; }
        }
        return out;
    }

    // Tint for Carre standing at (x, y): darker in dim corners, colored in window light.
    // glow (0..1) is his own Ardor light, which keeps him from going too dark.
    tintAt (x, y, glow, dt)
    {
        const [ r, g, b ] = this.sample(x, y - 8);
        const lum = r * 0.3 + g * 0.59 + b * 0.11;
        const level = Math.min(1, Math.max(0.5 + 0.25 * glow, 0.42 + 0.75 * lum / (this.meanLum * 1.6)));
        const mx = Math.max(r, g, b, 1e-3);
        const hue = 0.45;   // how much of the floor's color he picks up
        const want = [ r / mx, g / mx, b / mx ].map(c => level * (1 - hue + hue * c));
        const k = Math.min(1, dt * 8);   // ease, so walking across tile lines doesn't flicker
        this.tint.r += (want[0] - this.tint.r) * k;
        this.tint.g += (want[1] - this.tint.g) * k;
        this.tint.b += (want[2] - this.tint.b) * k;
        return (Math.round(this.tint.r * 255) << 16) | (Math.round(this.tint.g * 255) << 8) | Math.round(this.tint.b * 255);
    }

    buildDust ()
    {
        const s = this.scene;
        if (!s.textures.exists('mote'))
        {
            const g = s.make.graphics({}, false);
            g.fillStyle(0xffffff, 1); g.fillCircle(3, 3, 3);
            g.generateTexture('mote', 6, 6); g.destroy();
        }
        this.dust = [];
        for (const sh of this.arena.shafts)
        {
            const e = s.add.particles(sh.x, sh.y, 'mote', {
                x: { min: 0, max: sh.w }, y: { min: -sh.h * 0.6, max: sh.h },
                lifespan: { min: 2600, max: 5200 }, frequency: 140, quantity: 1,
                speedX: { min: -6, max: 10 }, speedY: { min: -10, max: 4 },
                scale: { min: 0.25, max: 0.7 },
                alpha: { onEmit: () => 0, onUpdate: (q, key, t) => 0.55 * Math.sin(t * Math.PI) },   // fades in, then out
                tint: [ 0xfff1c8, 0xd8e4ff, 0xffd6e6 ], blendMode: 'ADD'
            }).setDepth(4.5);
            this.dust.push({ e, sh });
        }
        // A few motes drift through the whole room, not just the shafts.
        this.dust.push({ e: s.add.particles(0, 0, 'mote', {
            x: { min: 0, max: this.arena.w }, y: { min: 0, max: this.arena.h }, lifespan: 6000, frequency: 260,
            speedX: { min: -4, max: 6 }, speedY: { min: -6, max: 2 }, scale: { min: 0.2, max: 0.45 },
            tint: 0xe8e0d0, blendMode: 'ADD', alpha: { onEmit: () => 0, onUpdate: (q, key, t) => 0.25 * Math.sin(t * Math.PI) }
        }).setDepth(4.5) });
    }

    // The room is bigger than the screen: the main camera zooms in and follows Carre.
    // A second, unzoomed camera draws the HUD and menus.
    buildCameras ()
    {
        const s = this.scene;
        const cam = s.cameras.main;
        cam.setOrigin(0.5).setBounds(0, 0, this.arena.w, this.arena.h).setZoom(zoomOf(this.arena) * RES);
        this.follow = { x: this.arena.w / 2, y: this.arena.h / 2 };
        cam.startFollow(this.follow, true, 0.1, 0.1);
        this.ui = s.cameras.add(0, 0, s.scale.width, s.scale.height).setOrigin(0, 0).setZoom(RES);
        this.ui.setName('ui');
        this.sorted = new Set();
        // One color grade over the whole picture, so the painting and the sprites share one look.
        if (s.renderer.type === Phaser.WEBGL)
        {
            const cm = cam.filters.external.addColorMatrix();
            cm.colorMatrix.saturate(0.12);
            cm.colorMatrix.contrast(0.06, true);
        }
    }

    // New objects go to one camera or the other, by depth.
    assignCameras ()
    {
        const cam = this.scene.cameras.main;
        for (const o of this.scene.children.list)
        {
            if (this.sorted.has(o)) { continue; }
            this.sorted.add(o);
            if (o.depth >= UI_DEPTH) { cam.ignore(o); } else { this.ui.ignore(o); }
        }
    }

    // Converts a screen position (pointer) to the room.
    toWorld (sx, sy) { return this.scene.cameras.main.getWorldPoint(sx, sy); }

    update (f, dt)
    {
        const p = f.player;
        this.follow.x = p.x;
        this.follow.y = p.y - VIEW.up;
        this.updateGhost(f);
        for (const d of this.dust)
        {
            if (!d.sh) { continue; }
            const s = f.shafts.find(q => Math.abs(q.x - d.sh.x) < 1 && Math.abs(q.y - d.sh.y) < 1);
            d.e.emitting = !s || s.dousedT <= 0;
        }
        this.light.update(f, dt, this.scene.lit ? this.scene.lit.chest(p) : { x: p.x, y: p.y - 60 });
        this.assignCameras();
    }

    // How much of Carre's sprite is covered by cut-outs drawn in front of him, 0..1. Tests a
    // few points down his middle against the cut-outs' painted pixels (not their boxes).
    covered (im)
    {
        const tex = this.scene.textures;
        let hit = 0;
        const n = 6;
        for (let i = 0; i < n; i++)
        {
            const wy = im.y - im.displayHeight * im.originY + im.displayHeight * (0.12 + 0.8 * i / (n - 1));
            for (const l of this.layers)
            {
                if (l.im.depth <= im.depth) { continue; }
                const lx = (im.x - l.im.x) / l.im.scaleX;
                const ly = (wy - l.im.y) / l.im.scaleY;
                if (lx < 0 || ly < 0 || lx >= l.im.width || ly >= l.im.height) { continue; }
                if (tex.getPixelAlpha(Math.floor(lx), Math.floor(ly), l.im.texture.key) > 128) { hit++; break; }
            }
        }
        return hit / n;
    }

    updateGhost (f)
    {
        const im = this.scene.lit && this.scene.lit.sprite;
        if (!im) { return; }
        if (!this.ghost)
        {
            this.ghost = this.scene.add.image(0, 0, im.texture.key, 0).setBlendMode(Phaser.BlendModes.ADD)
                .setTintMode(Phaser.TintModes.FILL).setTint(0xffd9a0).setDepth(FLOOR_HI + 0.05).setAlpha(0);
            this.ghostA = 0;
        }
        const want = this.covered(im) >= 0.5 ? 0.45 : 0;
        this.ghostA += (want - this.ghostA) * 0.2;
        const g = this.ghost.setTexture(im.texture.key, im.frame.name).setOrigin(im.originX, im.originY).setFlipX(im.flipX)
            .setScale(im.scaleX, im.scaleY).setRotation(im.rotation).setPosition(im.x, im.y);
        g.setAlpha(this.ghostA * im.alpha).setVisible(this.ghostA > 0.01);
    }

    drawDebug ()
    {
        const g = this.scene.add.graphics().setDepth(8);
        g.lineStyle(2, 0x00ff88, 0.9);
        g.strokePoints(this.arena.floor, true, true);
        g.lineStyle(2, 0xff4060, 0.9);
        for (const c of this.arena.pillars) { g.strokeCircle(c.x, c.y, c.r); }
        g.lineStyle(1, 0xffe070, 0.9);
        for (const s of this.arena.shafts) { g.strokePoints(s.shape, true, true); }
    }
}
