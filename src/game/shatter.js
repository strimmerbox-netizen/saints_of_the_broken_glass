// Deaths. Whoever dies breaks into pieces of their own picture: glass flies apart, stone drops
// in lumps, bronze comes down heavily, and an empty robe folds up. Only drawing: nothing here
// changes the fight, and Math.random is fine because no rule depends on it.
//
// The pieces are thrown away quickly and go dark once they land, so they don't look like the
// dropped glass that bends the beam.
import Phaser from 'phaser';
import { depthAt } from './depth.js';

const MAX_PIECES = 150;
// Above the dark that falls over the room when Carré dies.
export const TOP = 5;

// n pieces. out: speed away from the middle. push: how much of the killing blow they carry.
// up: speed off the floor. fall: gravity. bounce: 0 to 1. life: seconds until gone.
// hold: a beat where the whole body flashes before it goes.
const GLASS = { n: 9, out: 150, push: 250, up: 190, fall: 1100, bounce: 0.28, life: 0.85, hold: 0.045, edge: 0xffffff, rest: 0x6a7280 };
const STONE = { n: 10, out: 70, push: 90, up: 90, fall: 1500, bounce: 0.14, life: 1.25, hold: 0.07, edge: 0x15161b, rest: 0x77777f, dust: 5 };
const STYLES = {
    shardling: { ...GLASS, n: 4, out: 120, push: 260, up: 60, life: 0.55, hold: 0 },
    hollow: GLASS,
    censer: { ...GLASS, n: 11 },
    leadspout: { ...STONE, n: 7, out: 60, push: 40, up: 20, bounce: 0.22, dust: 3 },
    effigy: STONE,
    wraith: { fold: 0.6 },
    acolyte: { fold: 0.8, dust: 4 },
    fallen: { ...STONE, n: 17, out: 110, up: 160, life: 1.7, hold: 0.12, dust: 10 },
    carillon: { ...STONE, n: 20, out: 170, push: 0, up: 210, life: 2.1, hold: 0, dust: 14 },
    carre: { ...GLASS, n: 16, out: 120, push: 40, up: 250, fall: 900, life: 1.9, hold: 0 }
};

// Splits a w by h picture into n cells (each point goes to its nearest seed), as polygons.
export function cells (w, h, n, rand = Math.random)
{
    const cols = Math.max(1, Math.round(Math.sqrt(n * w / h)));
    const rows = Math.max(1, Math.round(n / cols));
    const seeds = [];
    for (let r = 0; r < rows; r++) { for (let c = 0; c < cols; c++) { seeds.push({ x: (c + 0.12 + 0.76 * rand()) * w / cols, y: (r + 0.12 + 0.76 * rand()) * h / rows }); } }
    return seeds.map((s) =>
    {
        let poly = [ { x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h } ];
        for (const q of seeds)
        {
            if (q === s) { continue; }
            // Keep the half that is nearer to s than to q.
            const nx = q.x - s.x; const ny = q.y - s.y;
            const d = nx * (q.x + s.x) / 2 + ny * (q.y + s.y) / 2;
            const out = [];
            for (let i = 0; i < poly.length; i++)
            {
                const a = poly[i]; const b = poly[(i + 1) % poly.length];
                const da = nx * a.x + ny * a.y - d; const db = nx * b.x + ny * b.y - d;
                if (da <= 0) { out.push(a); }
                if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const k = da / (da - db); out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }); }
            }
            poly = out;
        }
        return poly;
    }).filter(p => p.length > 2);
}

// Cuts one frame of a picture into piece frames on a texture of its own, once.
// Returns [{ frame, x, y }] with x and y the middle of each piece in the picture, 0 to 1.
function cut (scene, frame, style, name)
{
    if (scene.textures.exists(name)) { return scene.textures.get(name).customData.pieces; }
    const src = frame.source.image;
    const w = frame.cutWidth; const h = frame.cutHeight;
    const polys = cells(w, h, style.n);
    const boxes = polys.map((p) =>
    {
        const x0 = Math.floor(Math.min(...p.map(q => q.x))); const y0 = Math.floor(Math.min(...p.map(q => q.y)));
        return { p, x0, y0, w: Math.ceil(Math.max(...p.map(q => q.x))) - x0, h: Math.ceil(Math.max(...p.map(q => q.y))) - y0 };
    }).sort((a, b) => b.h - a.h);
    // Shelves, tallest first.
    const W = Math.max(w * 2, ...boxes.map(b => b.w + 2));
    let x = 0; let y = 0; let row = 0;
    for (const b of boxes)
    {
        if (x + b.w + 2 > W) { x = 0; y += row + 2; row = 0; }
        b.u = x; b.v = y; x += b.w + 2; row = Math.max(row, b.h);
    }
    const tex = scene.textures.createCanvas(name, W, y + row);
    const ctx = tex.getContext('2d', { willReadFrequently: true });
    for (const b of boxes)
    {
        ctx.save();
        ctx.translate(b.u - b.x0, b.v - b.y0);
        ctx.beginPath();
        b.p.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(src, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
        // A lit or dark broken edge, only where there is picture.
        ctx.globalCompositeOperation = 'source-atop';
        ctx.strokeStyle = `#${style.edge.toString(16).padStart(6, '0')}`;
        ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(3, h / 55);
        ctx.stroke();
        ctx.restore();
    }
    const px = ctx.getImageData(0, 0, W, y + row).data;
    const pieces = [];
    boxes.forEach((b, i) =>
    {
        let solid = 0;
        for (let v = b.v; v < b.v + b.h; v += 3) { for (let u = b.u; u < b.u + b.w; u += 3) { if (px[(v * W + u) * 4 + 3] > 120) { solid++; } } }
        if (solid * 9 < w * h * 0.004) { return; }
        tex.add(`p${i}`, 0, b.u, b.v, b.w, b.h);
        pieces.push({ frame: `p${i}`, x: (b.x0 + b.w / 2) / w, y: (b.y0 + b.h / 2) / h });
    });
    tex.refresh();
    tex.customData.pieces = pieces;
    return pieces;
}

export class Deaths
{
    constructor (scene)
    {
        this.scene = scene;
        this.pieces = [];
        this.bodies = [];   // held whole, cracking, or folding
        this.puffs = [];
        this.timers = [];
        this.pool = [];
    }

    after (sec, fn) { this.timers.push({ t: sec, fn }); }

    // Cut the pictures this fight will break before it starts, so no kill makes the game hitch.
    prepare (keys)
    {
        for (const [ type, key ] of keys)
        {
            const s = STYLES[type];
            if (s && s.n && this.scene.textures.exists(key)) { cut(this.scene, this.scene.textures.getFrame(key), s, `bits_${key}`); }
        }
    }

    image (key, frame)
    {
        const im = this.pool.pop() || this.scene.add.image(0, 0, key, frame);
        return im.setTexture(key, frame).setVisible(true).setActive(true).setAlpha(1).setOrigin(0.5).setFlipX(false).setRotation(0)
            .setBlendMode(Phaser.BlendModes.NORMAL).clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    }

    free (im) { im.setVisible(false).setActive(false); this.pool.push(im); }

    // im: the picture as it was last drawn. floorY: where its feet are. dx, dy: the way the blow went.
    // beats: { cracks, burst } breaks it slowly, for the two deaths worth watching.
    // bright: 0 to 1, how much the pieces may shine; less when many break together.
    kill (type, im, floorY, dx = 0, dy = 0, beats = null, bright = 1)
    {
        const s = STYLES[type];
        if (!s) { return; }
        const at = { x: im.x, y: im.y, sx: im.scaleX, sy: im.scaleY, rot: im.rotation, flip: im.flipX, ox: im.originX, oy: im.originY, w: im.width, h: im.height, depth: beats && type === 'carre' ? TOP : im.depth };
        if (s.fold)
        {
            const c = this.image(im.texture.key, im.frame.name).setOrigin(at.ox, at.oy).setFlipX(at.flip).setPosition(at.x, at.y).setRotation(at.rot).setDepth(at.depth);
            this.bodies.push({ bright, fold: s.fold, t: 0, im: c, at, s, floorY });
            return;
        }
        const own = type === 'carre';
        const name = own ? 'bits_carre' : `bits_${im.texture.key}`;
        if (own && this.scene.textures.exists(name)) { this.scene.textures.remove(name); }
        const bits = cut(this.scene, im.frame, s, name);
        const cos = Math.cos(at.rot); const sin = Math.sin(at.rot);
        const list = bits.map((b) =>
        {
            const lx = (at.flip ? 1 - b.x - at.ox : b.x - at.ox) * at.w * at.sx;
            const ly = (b.y - at.oy) * at.h * at.sy;
            const x = at.x + lx * cos - ly * sin; const y = at.y + lx * sin + ly * cos;
            const p = this.image(name, b.frame).setFlipX(at.flip).setScale(at.sx, at.sy).setRotation(at.rot).setDepth(at.depth).setPosition(x, y);
            return { im: p, x, y, gy: floorY, z: Math.max(0, floorY - y), lx, ly };
        });
        const mid = { x: list.reduce((a, p) => a + p.x, 0) / (list.length || 1), y: list.reduce((a, p) => a + p.y, 0) / (list.length || 1) };
        const body = { t: 0, list, s, mid, dx, dy, burst: beats ? beats.burst : s.hold, cracks: beats ? beats.cracks.slice() : null, top: own, gap: 0, floorY, jolt: 0, bright };
        if (body.burst <= 0) { this.burst(body); return; }
        if (!beats && bright > 0.6) { for (const p of list) { p.im.setTintMode(Phaser.TintModes.FILL).setTint(0xfff3dc); } }
        this.bodies.push(body);
    }

    burst (b)
    {
        const { s, mid } = b;
        const l = Math.hypot(b.dx, b.dy) || 1;
        for (const p of b.list)
        {
            let ox = p.x - mid.x; let oy = p.y - mid.y;
            const d = Math.hypot(ox, oy) || 1;
            ox /= d; oy /= d;
            const k = 0.55 + 0.9 * Math.random();
            // Glass catches the light while it flies.
            p.im.clearTint().setTintMode(Phaser.TintModes.MULTIPLY).setBlendMode(s.edge === GLASS.edge && !b.top && b.bright > 0.6 ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
            p.vx = ox * s.out * k + b.dx / l * s.push * k;
            p.vg = b.dy / l * s.push * k * 0.6 + (Math.random() - 0.5) * s.out * 0.5;   // along the floor
            p.vz = s.up * (0.4 + Math.random()) - oy * s.out * 0.8;                      // off the floor
            p.spin = (Math.random() - 0.5) * (s.edge === GLASS.edge ? 16 : 7);
            p.t = s.life * (0.75 + 0.35 * Math.random()); p.life = p.t; p.s = s; p.hits = 0;
            this.pieces.push(p);
        }
        while (this.pieces.length > MAX_PIECES) { this.free(this.pieces.shift().im); }
        for (let i = 0; i < (s.dust || 0); i++) { this.puff(mid.x + (Math.random() - 0.5) * 70, b.floorY - Math.random() * 30, 60 + Math.random() * 60, 0.3, 0.9); }
        if (b.onBurst) { b.onBurst(); }
    }

    // A soft cloud of dust that swells and thins out.
    puff (x, y, size, alpha = 0.25, life = 0.5, vx = 0, vy = -14)
    {
        if (this.puffs.length > 40) { return; }
        const im = this.image('glow').setTint(0xa39a8c).setPosition(x, y).setDepth(depthAt(y, this.scene.f.H, x, this.scene.f.arena.layers) + 0.0002).setAlpha(0);
        this.puffs.push({ im, x, y, vx, vy, size, alpha, t: life, life });
    }

    update (dt)
    {
        for (let i = this.timers.length - 1; i >= 0; i--) { const q = this.timers[i]; q.t -= dt; if (q.t <= 0) { this.timers.splice(i, 1); q.fn(); } }
        for (let i = this.bodies.length - 1; i >= 0; i--)
        {
            const b = this.bodies[i];
            b.t += dt;
            if (b.fold)
            {
                // The robe empties: it sinks straight down, spreads a little and is gone.
                const k = Math.min(1, b.t / b.fold); const e = k * k;
                const flash = b.t < 0.05 && b.bright > 0.6;
                b.im.setTintMode(flash ? Phaser.TintModes.FILL : Phaser.TintModes.MULTIPLY).setTint(flash ? 0xfff3dc : 0xffffff);
                b.im.setOrigin(0.5, 0.97).setScale(b.at.sx * (1 + 0.22 * e), b.at.sy * (1 - 0.9 * e)).setAlpha(k < 0.6 ? 1 : (1 - k) / 0.4)
                    .setPosition(b.at.x + Math.sin(b.t * 11) * 4 * (1 - k), b.at.y + (b.floorY - b.at.y) * e).setRotation(b.at.rot + Math.sin(b.t * 9) * 0.05);
                if (k >= 1) { this.free(b.im); this.bodies.splice(i, 1); for (let n = 0; n < (b.s.dust || 0); n++) { this.puff(b.at.x + (Math.random() - 0.5) * 50, b.floorY, 60, 0.25, 0.7); } }
                continue;
            }
            if (b.cracks)
            {
                // Each crack jolts the body and opens the seams a little wider.
                while (b.cracks.length && b.t >= b.cracks[0]) { b.cracks.shift(); b.gap += 1; b.jolt = 1; if (b.onCrack) { b.onCrack(b.gap); } }
                b.jolt = Math.max(0, b.jolt - dt * 5);
                const jx = Math.sin(b.t * 90) * 4 * b.jolt;
                for (const p of b.list) { const g = b.gap * (b.top ? 0.04 : 0.022) + b.jolt * 0.02; p.im.setPosition(p.x + (p.x - b.mid.x) * g + jx, p.y + (p.y - b.mid.y) * g); }
            }
            if (b.t >= b.burst) { this.bodies.splice(i, 1); this.burst(b); }
        }
        for (let i = this.pieces.length - 1; i >= 0; i--)
        {
            const p = this.pieces[i];
            p.t -= dt;
            if (p.t <= 0) { this.free(p.im); this.pieces.splice(i, 1); continue; }
            p.vz -= p.s.fall * dt; p.z += p.vz * dt;
            p.x += p.vx * dt; p.gy += p.vg * dt;
            if (p.z <= 0)
            {
                p.z = 0; p.hits++;
                p.vz = p.hits < 3 ? -p.vz * p.s.bounce : 0;
                p.vx *= 0.55; p.vg *= 0.55; p.spin *= 0.4;
                p.im.setTint(p.s.rest).setBlendMode(Phaser.BlendModes.NORMAL);
            }
            const air = Math.max(0, 1 - 1.4 * dt);
            p.vx *= air; p.vg *= air;
            p.im.setPosition(p.x, p.gy - p.z).rotation += p.spin * dt;
            // Lying down, a piece shows its flat side.
            if (p.hits) { p.im.scaleY += (p.im.scaleX * 0.5 - p.im.scaleY) * Math.min(1, dt * 14); }
            p.im.setAlpha(Math.min(1, p.t / (p.life * 0.35)));
        }
        for (let i = this.puffs.length - 1; i >= 0; i--)
        {
            const q = this.puffs[i];
            q.t -= dt;
            if (q.t <= 0) { this.free(q.im); this.puffs.splice(i, 1); continue; }
            const k = 1 - q.t / q.life;
            q.x += q.vx * dt; q.y += q.vy * dt;
            q.im.setPosition(q.x, q.y).setDisplaySize(q.size * (0.5 + 0.8 * k), q.size * (0.35 + 0.5 * k)).setAlpha(q.alpha * Math.sin(Math.PI * Math.min(1, 0.15 + k * 0.85)));
        }
    }
}
