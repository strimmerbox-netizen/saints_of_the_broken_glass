// Lit look: painted saint sprite, additive light pools, bloom and flashes.
// Turn it off with ?look=flat to compare against the grey-box look.
import Phaser from 'phaser';
import { depthAt } from './depth.js';
import { flashLevel } from './settings.js';
import { raise } from '../aim.js';
import { TOP } from './shatter.js';

export const LIT = new URLSearchParams(location.search).get('look') !== 'flat';
const VIEWS = [ 'front', 'back', 'side' ];
const SPRITE_H = 100;
// The painted rooms were drawn at real scale: a person stands about this tall in them.
const ROOM_SPRITE_H = 150;
// Hero art: ?hero=aurel shows the old painted Aurel cutouts. Default is Carre, whose run is cut
// from image-to-video clips.
export const HERO = new URLSearchParams(location.search).get('hero') === 'aurel' ? 'aurel' : 'carre';
// Drawn facing right and mirrored for left. ground is the row where the floor is.
const SHEET = { fw: 216, fh: 250, ground: 240 };
// Each loop is two steps. strikes: where in the loop each foot lands.
const RUNS = {
    front: { key: 'carre_run_front', frames: 29, strikes: [ 0.28, 0.76 ] },
    side: { key: 'carre_run_side', frames: 16, strikes: [ 0.31, 0.75 ] },
    up: { key: 'carre_run_up', frames: 24, strikes: [ 0.35, 0.88 ] },
    back: { key: 'carre_run_back', frames: 12, strikes: [ 0.4, 0.9 ] }
};
// He stands five ways, one frame each. There is no clip yet for running straight down, so it
// borrows the lower right one.
const STAND = 'carre_stand';
const FACINGS = {
    down: { stand: 0, run: RUNS.front },
    front: { stand: 1, run: RUNS.front },
    side: { stand: 2, run: RUNS.side },
    back: { stand: 3, run: RUNS.back },
    up: { stand: 4, run: RUNS.up }
};
const ORDER = [ 'up', 'back', 'side', 'front', 'down' ];
// The planted foot covers about this much floor in one step.
const STEP_LEN = 45;
const CHEST = 0.33;  // how far down him his chest pane is
// He is nearly white, so at full strength the bloom burns out his lead lines.
const PALE = 0.85;
const GHOST_A = 0.3; // how strong a dash's afterimages start
const RUN = 230;    // Carre's full speed

// Steps a second for a speed. Slow, the planted foot stays exactly where it landed. Faster than
// that he would need five steps a second, so the steps lengthen instead.
export function stepRate (speed) { return Math.min(speed / STEP_LEN, 1.5 + 1.2 * speed / RUN); }

// Which of the five ways he faces for a direction, up to down. A thumb is never perfectly steady,
// so he keeps the way he faces until the direction is well past the line between two of them.
export function facingFor (x, y, was)
{
    const a = Math.atan2(y, Math.abs(x)) / (Math.PI / 4);   // -2 straight up, 0 sideways, 2 straight down
    const i = ORDER.indexOf(was);
    if (i >= 0 && Math.abs(a - (i - 2)) < 0.65) { return was; }
    return ORDER[Math.round(a) + 2];
}

const dim = (col, k) => Math.round((col >> 16) * k) << 16 | Math.round((col >> 8 & 255) * k) << 8 | Math.round((col & 255) * k);

export function preloadLit (scene)
{
    if (!LIT) { return; }
    for (const v of VIEWS) { if (!scene.textures.exists(`aurel_${v}`)) { scene.load.image(`aurel_${v}`, `art/aurel_${v}.png`); } }
    if (HERO === 'carre')
    {
        for (const key of [ STAND, ...Object.values(RUNS).map(c => c.key) ]) { if (!scene.textures.exists(key)) { scene.load.spritesheet(key, `art/${key}.webp`, { frameWidth: SHEET.fw, frameHeight: SHEET.fh }); } }
    }
}

// A soft oval shadow, darkest in the middle.
function makeShadow (scene)
{
    if (scene.textures.exists('contact')) { return; }
    const w = 128;
    const h = 64;
    const tex = scene.textures.createCanvas('contact', w, h);
    const ctx = tex.getContext();
    ctx.save(); ctx.scale(1, h / w);
    const grd = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grd.addColorStop(0, 'rgba(0,0,0,1)');
    grd.addColorStop(0.35, 'rgba(0,0,0,0.75)');
    grd.addColorStop(0.7, 'rgba(0,0,0,0.25)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, w, w);
    ctx.restore(); tex.refresh();
}

export function makeGlow (scene)
{
    if (scene.textures.exists('glow')) { return; }
    const s = 128;
    const tex = scene.textures.createCanvas('glow', s, s);
    const ctx = tex.getContext();
    const grd = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, s, s);
    tex.refresh();
}

export class Lit
{
    constructor (scene, room = null)
    {
        this.scene = scene;
        this.room = room;   // painted room: tint from the floor, softer self light, vignette over everything
        makeGlow(scene);
        this.floor = [];   // light pooled on the floor, under everything that stands
        this.air = [];     // glow in the air, over everything but the HUD
        this.nFloor = 0; this.nAir = 0;
        this.flashes = [];
        if (!scene.textures.exists('vignette'))
        {
            const v = scene.textures.createCanvas('vignette', 640, 360);
            const c = v.getContext();
            const grd = c.createRadialGradient(320, 180, 90, 320, 180, 380);
            grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.85)');
            c.fillStyle = grd; c.fillRect(0, 0, 640, 360); v.refresh();
        }
        // In a painted room the vignette sits over Carre too (screen space), so he shares the room's falloff.
        scene.add.image(0, 0, 'vignette').setOrigin(0).setDisplaySize(1280, 720).setDepth(room ? 9 : 1.6).setAlpha(room ? 0.55 : 1);
        makeShadow(scene);
        // Two shadows: a wide soft one, and a tight dark one where the robe meets the floor.
        this.shadow = scene.add.image(0, 0, 'contact').setAlpha(room ? 0.6 : 0.7).setDepth(1.5);
        this.contact = scene.add.image(0, 0, 'contact').setAlpha(room ? 0.9 : 0).setDepth(1.51);
        this.sprite = HERO === 'carre'
            ? scene.add.image(0, 0, STAND, 1).setOrigin(0.5, SHEET.ground / SHEET.fh).setDepth(3)
            : scene.add.image(0, 0, 'aurel_front').setOrigin(0.5, 0.95).setDepth(3);
        this.walkT = 0; this.stillT = 1; this.faceLeft = false; this.facing = 'front'; this.turnT = 0;   // walkT counts loops
        this.h = room ? ROOM_SPRITE_H : SPRITE_H;
        // Dash: fading afterimages left along the path, a lean, and a puff of light where he pushes off.
        this.ghosts = [];
        this.ghostT = 0;
        this.wasDashing = false;
        this.stretch = 0;
        this.turn = 1;        // 1 facing right, -1 facing left, and in between while he turns
        this.leanV = 0;       // how fast his lean is changing: it swings past and settles
        this.squash = 0;      // a dip on landing and stopping
        this.wasMoving = false;
        this.shattered = null; // set when he dies (FightScene.onShattered)
        // The Light flashes option scales hit flashes and the bloom (some players need them softer).
        this.flashK = flashLevel();
        Phaser.Actions.AddEffectBloom(scene.cameras.main, { threshold: 0.7, blurRadius: 3, blurSteps: 3, blurQuality: 1, blendAmount: 0.3 + 0.6 * this.flashK });
    }

    light (list, depth, x, y, size, color, alpha, h = size * 0.8, rot = 0)
    {
        const n = list === this.floor ? this.nFloor++ : this.nAir++;
        let im = list[n];
        if (!im) { im = this.scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(depth); list.push(im); }
        im.setVisible(true).setPosition(x, y).setRotation(rot).setDisplaySize(size, h).setTint(color).setAlpha(Math.min(1, alpha));
        return im;
    }

    // Carre's chest pane, where Grisaille set the sliver of the Ardent: the beam starts here.
    chest (p)
    {
        const top = p.y + p.r - 0.95 * this.h;
        return { x: p.x, y: top + (HERO === 'carre' ? CHEST * this.h : 14) };
    }

    // How far above the floor the beam is drawn: the height of the chest pane.
    lift (p) { return p.y - this.chest(p).y; }

    pool (x, y, size, color, alpha) { return this.light(this.floor, 1, x, y, size, color, alpha); }
    glow (x, y, size, color, alpha) { return this.light(this.air, 4, x, y, size, color, alpha); }

    // A fading copy of the current frame, in warm light, left behind during a dash.
    addGhost (im)
    {
        let g = this.ghosts.find(q => !q.visible);
        if (!g) { g = this.scene.add.image(0, 0, im.texture.key, 0).setBlendMode(Phaser.BlendModes.ADD).setDepth(2.9); this.ghosts.push(g); }
        g.setTexture(im.texture.key, im.frame.name).setOrigin(im.originX, im.originY).setFlipX(im.flipX)
            .setScale(im.scaleX, im.scaleY).setRotation(im.rotation).setPosition(im.x, im.y)
            .setTintMode(Phaser.TintModes.FILL).setTint(0xffd98a).setVisible(true).setAlpha(GHOST_A);
        g.life = 0.3;
    }

    // Specks of dust that drift into the beam light up for a moment, then fall dark again.
    seedMotes (pts, k, col, dt)
    {
        if (!dt) { return; }
        this.beamMotes = this.beamMotes || [];
        for (let i = 0; i < pts.length - 1; i++)
        {
            const dx = pts[i + 1].x - pts[i].x, dy = pts[i + 1].y - pts[i].y;
            const len = Math.hypot(dx, dy);
            if (len < 1) { continue; }
            let n = len / 450 * 60 * dt * Math.sqrt(k);
            while (n > 0 && this.beamMotes.length < 160)
            {
                if (n < 1 && Math.random() > n) { break; }
                n -= 1;
                const u = Math.random();
                const off = (Math.random() - 0.5) * 22 * Math.sqrt(k);
                const life = 0.35 + Math.random() * 0.5;
                this.beamMotes.push({
                    x: pts[i].x + dx * u - dy / len * off, y: pts[i].y + dy * u + dx / len * off,
                    vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.7) * 12,
                    life, total: life, size: 8 + Math.random() * 8, col: Math.random() < 0.6 ? 0xffffff : col
                });
            }
        }
    }

    drawMotes (dt)
    {
        if (!this.beamMotes) { return; }
        for (const m of this.beamMotes)
        {
            m.life -= dt; m.x += m.vx * dt; m.y += m.vy * dt;
            const a = Math.sin(Math.PI * Math.max(0, m.life) / m.total);
            if (m.life > 0) { this.glow(m.x, m.y, m.size, m.col, 0.9 * a); }
        }
        this.beamMotes = this.beamMotes.filter(m => m.life > 0);
    }

    // After Carre breaks: light leaks through his seams, then the sliver from his chest hangs in
    // the air, sinks to the floor and goes out.
    drawSliver (S, f, dt)
    {
        S.t += dt || 0;
        // The room goes dark around him, and he and his light stand in front of the dark.
        if (!this.dark) { this.dark = this.scene.add.rectangle(0, 0, f.W, f.H, 0x050507).setOrigin(0).setDepth(TOP - 0.1); this.top = []; }
        this.dark.setAlpha(0.72 * Math.min(1, S.t / 0.5));
        let n = 0;
        const light = (depth, x, y, size, h, col, a) =>
        {
            const im = this.top[n] || (this.top[n] = this.scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD));
            n++;
            im.setVisible(true).setDepth(depth).setPosition(x, y).setDisplaySize(size, h).setTint(col).setAlpha(Math.max(0, Math.min(1, a)));
        };
        if (S.t < S.burst)
        {
            const k = S.t / S.burst;
            light(TOP - 0.02, S.x, S.y + 20, 150 + 120 * k, 220 + 100 * k, 0xffd98a, 0.25 + 0.75 * k);   // behind him, out through the seams
            light(TOP - 0.03, S.x, S.floorY, 220 + 160 * k, 80 + 50 * k, 0xffd98a, 0.25 + 0.2 * k);
            return;
        }
        const u = S.t - S.burst;
        const sink = Math.max(0, Math.min(1, (u - 0.5) / 1.3));
        const y = S.y + (S.floorY - 6 - S.y) * sink * sink;
        const a = Math.max(0, 1 - Math.max(0, u - 1.3) / 0.9) * (0.85 + 0.15 * Math.sin(u * 13));
        const pop = Math.max(0, 1 - u / 0.35);
        light(TOP - 0.02, S.x, S.y, 260 + 260 * (1 - pop), 260 + 260 * (1 - pop), 0xffd98a, 0.8 * pop * this.flashK);   // the burst, behind the pieces
        light(TOP - 0.03, S.x, S.floorY, 240, 84, 0xffd98a, 0.45 * a);
        light(TOP + 0.02, S.x, y, 90, 90, 0xffd98a, 0.7 * a);
        light(TOP + 0.03, S.x, y, 24, 24, 0xffffff, a);
    }

    // air and floor: how bright it is in front of things and on the ground under them.
    flash (x, y, size, color, life = 0.25, air = 1, floor = 0.5) { this.flashes.push({ x, y, size, color, t: life, total: life, air, floor }); }

    draw (f, ctx, dt)
    {
        this.nFloor = 0; this.nAir = 0;
        const t = f.time;
        const p = f.player;

        for (const s of this.room ? [] : f.shafts)
        {
            const lit = s.dousedT <= 0;
            const col = s.lens ? 0xfff3c0 : ctx.shaft;
            const sz = Math.max(s.w, s.h) * 1.6;
            this.pool(s.x + s.w / 2, s.y + s.h / 2, sz, col, lit ? 0.7 + 0.08 * Math.sin(t * 2 + s.x) : 0.06);
            if (lit) { this.pool(s.x + s.w / 2, s.y + s.h / 2, sz * 2.2, col, 0.18); }
            if (lit) { this.glow(s.x + s.w / 2, s.y + s.h / 2, sz * 0.5, col, 0.12); }
        }

        // The saint carries his own light; more Ardor, brighter.
        const k = p.ardor / ctx.maxArdor;
        const S = this.shattered;
        if (S) { this.drawSliver(S, f, dt); }
        const own = S ? 0 : 1;
        this.pool(p.x, p.y + 6, 190 + 110 * k, 0xffd98a, own * (this.room ? 0.1 + 0.22 * k : 0.45 + 0.4 * k));
        const SH = this.h;
        const top = p.y + p.r - 0.95 * SH;
        this.glow(p.x, top + (HERO === 'carre' ? CHEST * SH : 14), (46 + 20 * k) * SH / SPRITE_H, 0xffe7a8, own * (0.12 + 0.15 * k) * (this.facing === 'up' || this.facing === 'back' ? 0.3 : 1));   // his back hides it
        if (!S && this.top) { for (const q of this.top) { q.setVisible(false); } }
        // The beam leaves from the chest pane, so it blazes while he fires.
        if (f.beamFiring) { const c = this.chest(p); this.glow(c.x, c.y, (f.beamDim ? 24 : 36) * SH / SPRITE_H, ctx.beamCol, (f.beamDim ? 0.35 : 0.6) * (ctx.lens ? 0.2 : 1)); }
        // The floating lens (focus.js) gathers that light and throws the beam.
        if (ctx.lens) { const L = ctx.lens; this.glow(L.x, L.y, 60 + 40 * L.power, ctx.beamCol, 0.05 * (1 + L.power)); }

        for (const tr of (f.beamTraces || []))
        {
            // The beam glows at chest height; the light it spills lies on the floor below it.
            const lift = this.lift(p);
            const pts = raise(tr.points, lift);
            const k = (f.beamDim ? 0.35 : f.beamBrim ? 1.6 : 1) * (tr.ray ? 0.5 : 1);
            for (let i = 0; i < pts.length - 1; i++)
            {
                const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
                for (let d = 0; d < len; d += 34)
                {
                    const x = pts[i].x + (pts[i + 1].x - pts[i].x) * d / len;
                    const y = pts[i].y + (pts[i + 1].y - pts[i].y) * d / len;
                    // The Prism's three beams start together, so each spills a third of the light by the lens.
                    const share = ctx.lens && !i && d < 150 ? 1 / f.beamTraces.filter(q => !q.ray).length : 1;
                    this.pool(x, y + lift, 110 * Math.sqrt(k), ctx.beamCol, 0.22 * k * share);
                    // The floating lens has its own glow; this one would wash it out.
                    if (i || !ctx.lens || d > ctx.lens.at + 34) { this.glow(x, y, 34 * Math.sqrt(k), ctx.beamCol, 0.35 * k * share); }
                }
            }
            const end = pts[pts.length - 1];
            const fl = 0.8 + 0.2 * Math.sin(t * 40);
            this.glow(end.x, end.y, 120 * fl * Math.sqrt(k), ctx.beamCol, 0.7 * Math.min(1, k));
            this.pool(end.x, end.y + lift, 200, ctx.beamCol, 0.4 * Math.min(1, k));
            // Where it lands, the light spills over the floor in a long splash, stretched the way
            // the beam was going (light striking at a low angle smears along its path), with a hot core.
            const last = pts[pts.length - 2] || end;
            const ang = Math.atan2(end.y - last.y, end.x - last.x);
            const km = Math.min(1, k);
            const sw = 0.9 + 0.1 * Math.sin(t * 23) + 0.05 * Math.sin(t * 61);
            this.light(this.floor, 1, end.x + Math.cos(ang) * 30, end.y + lift + Math.sin(ang) * 30, 300 * sw * Math.sqrt(k), ctx.beamCol, 0.32 * km, 110 * sw * Math.sqrt(k), ang);
            this.light(this.floor, 1, end.x, end.y + lift, 70 * sw, 0xfff4dc, 0.55 * km, 40 * sw, ang);
            // Dust in the beam's path catches the light and sparkles.
            this.seedMotes(pts, k, ctx.beamCol, dt);
            if (!f.beamDim && Math.random() < 0.6) { ctx.spark(end.x, end.y, ctx.beamCol); }
        }

        this.drawMotes(dt);

        for (const pl of (f.peals || [])) { if (pl.x !== undefined) { this.glow(pl.x, pl.y - this.lift(p), 70, 0xff9a3c, 0.6); } }
        for (const m of f.motes) { this.glow(m.x, m.y, m.big ? 60 : 38, 0xffe08a, 0.45 * Math.min(1, m.life)); }
        // Broken glass on the floor catches the light, with a hard glint now and then.
        for (const l of f.litter)
        {
            const x = (l.ax + l.bx) / 2; const y = (l.ay + l.by) / 2;
            const a = Math.min(1, l.life / 0.6);
            if (!l.tool) { this.pool(x, y, 110, 0xa8d0ff, 0.34 * a); }
            this.glow(x, y - 18, 40, 0xdcefff, (0.06 + 0.5 * Math.max(0, Math.sin(t * 5 + l.ax)) ** 8) * a);
        }
        if (f.embers) { for (const em of f.embers) { const a = Math.min(1, em.life); this.glow(em.x, em.y, em.r, 0xff8a30, 0.55 * a); this.pool(em.x, em.y, em.r * 2, 0xff7a20, 0.3 * a); } }
        for (const z of f.zones) { if (z.kind === 'fire') { this.pool(z.x, z.y, z.r * 3, 0xff6a20, 0.3); } }
        for (const e of f.enemies) { if (e.flash > 0) { this.glow(e.x, e.y - ctx.rise(e), e.r * 4, 0xfff0d0, 0.3); } }

        for (let i = this.flashes.length - 1; i >= 0; i--)
        {
            const q = this.flashes[i];
            q.t -= dt;
            if (q.t <= 0) { this.flashes.splice(i, 1); continue; }
            const a = q.t / q.total;
            this.glow(q.x, q.y, q.size * (1.4 - 0.4 * a), q.color, q.air * a * this.flashK);
            this.pool(q.x, q.y, q.size * 2, q.color, q.floor * a * this.flashK);
        }

        for (let i = this.nFloor; i < this.floor.length; i++) { this.floor[i].setVisible(false); }
        for (let i = this.nAir; i < this.air.length; i++) { this.air[i].setVisible(false); }

        // Painted sprite: picks a view from the aim, bobs while walking.
        const sy = Math.sin(p.aim);
        const sx = Math.cos(p.aim);
        const view = sy > 0.6 ? 'front' : sy < -0.6 ? 'back' : 'side';
        const moving = Math.hypot(p.vx || 0, p.vy || 0) > 20;
        const bob = moving ? -Math.abs(Math.sin(t * 11)) * 3 : Math.sin(t * 2) * 0.6;
        const im = this.sprite;
        if (HERO === 'carre')
        {
            // Walk loop plays while moving, at a rate tied to speed. He only drops to the
            // standing frame after a short stop, so quick turns don't flash the idle pose,
            // and the loop carries on from where it was instead of restarting.
            const spd = Math.hypot(p.vx || 0, p.vy || 0);
            this.stillT = moving ? 0 : this.stillT + dt;
            const walking = this.stillT < 0.12;
            // Standing still he keeps the way he was walking, and only turns to the aim while the beam fires.
            const hx = moving ? (p.vx || 0) : f.beamFiring ? sx : 0;
            const hy = moving ? (p.vy || 0) : f.beamFiring ? sy : 0;
            // A thumb is never perfectly straight, so running up or down must not flick him left
            // and right: he only turns once a direction is clearly part of the move.
            const hl = Math.hypot(hx, hy);
            if (Math.abs(hx) > 0.2 * hl) { this.faceLeft = hx < 0; }
            // Letting go of two keys never happens at the same instant, so a turn from a diagonal to
            // straight waits a moment. Otherwise he would end every diagonal run facing sideways.
            const to = hl > 0 ? facingFor(hx, hy, this.facing) : this.facing;
            this.turnT = to === this.facing ? 0 : this.turnT + (dt || 0);
            if ((this.facing !== 'front' && this.facing !== 'back') || this.turnT > 0.07) { this.facing = to; this.turnT = 0; }
            const way = FACINGS[this.facing];
            const c = way.run;
            const fast = Math.max(0, Math.min(1, (spd - 90) / (RUN - 90)));
            if (moving)
            {
                const was = this.walkT % 1;
                this.walkT += dt * stepRate(Math.min(spd, 1.3 * RUN)) / 2;
                const now = this.walkT % 1;
                const landed = c.strikes.some(q => was <= now ? was < q && now >= q : q > was || q <= now);
                if (landed && p.dashT <= 0 && dt) { ctx.step(fast); this.squash = Math.max(this.squash, 0.35 * fast); }
            }
            // Setting off pushes him down for a moment, and so does stopping.
            if (moving !== this.wasMoving && dt) { this.squash = Math.max(this.squash, 0.8); if (!moving) { ctx.skid(this.lastVx || 0, this.lastVy || 0); } }
            this.wasMoving = moving;
            if (spd > 60) { this.lastVx = p.vx; this.lastVy = p.vy; }
            const key = walking ? c.key : STAND;
            const fr = walking ? Math.floor((this.walkT % 1) * c.frames) : way.stand;
            if (im.texture.key !== key) { im.setTexture(key, fr); }
            im.setFrame(fr);
            const dashing = p.dashT > 0;
            if (dashing && !this.wasDashing)
            {
                // Push-off: a burst of light at his feet and a quick squash before the stretch.
                this.flash(p.x, p.y + p.r, 90, 0xffe7a8, 0.22, 0.6, 0.35);
                this.stretch = 1;
                this.ghostT = 0;
            }
            if (!dashing && this.wasDashing) { this.squash = 1; ctx.skid(p.dashDx * 400, p.dashDy * 400); }
            this.wasDashing = dashing;
            this.squash = Math.max(0, this.squash - (dt || 0) * 7);
            // Turning swings him through instead of flipping the picture between two frames.
            const face = this.faceLeft ? -1 : 1;
            this.turn += Math.max(-1, Math.min(1, face - this.turn)) * Math.min(1, (dt || 0) * 22);
            if (Math.abs(face - this.turn) < 0.05) { this.turn = face; }
            im.setFlipX(this.turn < 0);
            const side = 0.55 + 0.45 * Math.abs(this.turn);
            this.stretch = Math.max(0, this.stretch - (dt || 0) * 5);
            const base = this.h / SHEET.ground;
            // Standing still, he breathes.
            const breath = walking ? 0 : 0.006 * Math.sin(t * 2);
            // Stretched along the dash while it lasts, settling back after.
            const along = Math.abs(p.dashDx || 0); const updown = Math.abs(p.dashDy || 0);
            const scX = base * side * (1 + (0.16 * along - 0.07 * updown) * this.stretch + 0.05 * this.squash);
            const scY = base * (1 + (0.12 * updown - 0.08 * along) * this.stretch - 0.07 * this.squash + breath);
            im.setScale(scX, scY).setPosition(p.x, p.y + p.r);
            // He leans into a dash and into a run. The lean is a spring, so when he stops or
            // turns his weight carries on for a moment and comes back.
            const lean = dashing ? 0.26 * (p.dashDx || 0) : moving ? 0.11 * Math.max(-1, Math.min(1, (p.vx || 0) / RUN)) : 0;
            const h = Math.min(dt || 0, 0.03);
            this.leanV += ((lean - im.rotation) * 420 - this.leanV * 24) * h;
            im.setRotation(im.rotation + this.leanV * h);
            if (dashing)
            {
                this.ghostT -= dt || 0;
                if (this.ghostT <= 0) { this.ghostT = 0.025; this.addGhost(im); }
            }
        }
        else
        {
            im.setTexture(`aurel_${view}`).setFlipX(view === 'side' && sx < 0);
            im.setScale(this.h / im.height).setPosition(p.x, p.y + p.r + bob);
            im.setRotation(moving ? Math.sin(t * 11) * 0.03 : 0);
        }
        im.setDepth(depthAt(p.y, f.H, p.x, f.arena.layers));
        const blink = p.invuln > 0 && p.dashT <= 0 && Math.floor(t * 20) % 2 === 0;
        im.setAlpha(this.shattered ? 0 : blink ? 0.35 : p.dashT > 0 ? 0.75 : 1);
        if (p.hurtFlash > 0) { im.setTintMode(Phaser.TintModes.FILL).setTint(0xff9a8a); }
        else { im.setTintMode(Phaser.TintModes.MULTIPLY).setTint(dim(this.room ? this.room.tintAt(p.x, p.y + p.r, k, dt || 1 / 60) : 0xffffff, HERO === 'carre' ? PALE : 1)); }
        // Shadow sits at his feet; it shrinks and fades a little during a dash, as if he lifts off.
        const lift = p.dashT > 0 ? 0.75 : 1;
        const ss = this.h / SPRITE_H;
        const whole = !this.shattered || this.shattered.t < this.shattered.burst;
        this.shadow.setVisible(whole); this.contact.setVisible(whole);
        this.shadow.setPosition(p.x, p.y + p.r).setDisplaySize(72 * ss * lift, 22 * ss * lift);
        this.contact.setPosition(p.x, p.y + p.r).setDisplaySize(40 * ss * lift, 11 * ss * lift);
        for (const g of this.ghosts)
        {
            if (!g.visible) { continue; }
            g.life -= dt || 0;
            if (g.life <= 0) { g.setVisible(false); continue; }
            g.setAlpha(GHOST_A * g.life / 0.3);
        }
    }
}
