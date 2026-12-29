// The Carillon's one-phase playtests (?start=ringers, ropes and crack): everything they add to the picture, kept in one place.
// The rules are the ordinary fight's (src/sim). This file only shows what the beam is doing:
// ropes, a glint on the side of a ringer the beam strikes, gold light on the bell when bent
// light hits it, the burning rope, a restart button, and a summary at the end. It never moves the aim.
import { W } from '../sim/data.js';
import { pointInPolygon } from '../geom.js';
import { CAPS_FONT } from './ui.js';
import { depthAt, FLOOR_HI } from './depth.js';
import { beamResult } from './ringerResult.js';
import { BELL_DROP } from './foes.js';
import { TILT, sag } from './ropePull.js';

// Where the tops of the three chains are across carillon.png, and where each hangs from above the room.
const CHAINS = [ [ 28, -86 ], [ 120, -34 ], [ 363, 86 ] ];

export class RingerTest
{
    static BUTTON = { id: 'again', x: W - 126, y: 46, r: 32, label: 'Again' };

    constructor (scene)
    {
        this.scene = scene;
        const f = scene.f;
        this.bell = f.enemies.find(e => e.boss);
        this.men = f.enemies.filter(e => e.ringer);
        this.now = null;         // this frame's result
        this.heat = 0;           // how strongly the bell glows with bent light
        this.pulseT = 0;
        this.ripples = [];
        this.time = { bent: 0, direct: 0, past: 0, miss: 0, dim: 0 };
        this.firstBent = null;
        this.fallen = 0;         // pieces of floor already gone, and when the last one went
        this.fellAt = 0;
        this.g = scene.add.graphics().setDepth(FLOOR_HI + 0.03);
        this.glow = null;
        const text = (x, y, size) => scene.add.text(x, y, '', { fontFamily: CAPS_FONT, fontSize: size, color: '#f1dfb6', stroke: '#15120e', strokeThickness: 5 }).setOrigin(0.5).setShadow(0, 2, '#000000', 5, false, true).setDepth(11);
        const B = RingerTest.BUTTON;
        this.again = text(B.x, B.y, '17px');
    }

    // A tap on the restart button. It works during the fight and after it.
    tapped (p)
    {
        const B = RingerTest.BUTTON;
        if (Math.hypot(p.x - B.x, p.y - B.y) > B.r + 8) { return false; }
        this.scene.practiceAgain();
        return true;
    }

    step (dt)
    {
        const s = this.scene; const f = s.f;
        const tr = (f.beamFiring && f.beamTraces[0]) || null;      // the Shutter has no beam while it fills
        this.now = beamResult(tr, this.bell.id, new Set(f.enemies.filter(e => !e.boss).map(e => e.id)), f.beamDim);
        if (this.now) { this.time[this.now] += dt; }
        if (this.now === 'bent')
        {
            if (this.firstBent === null) { this.firstBent = f.time; }
            this.pulseT -= dt;
            if (this.pulseT <= 0)
            {
                this.pulseT = 0.25;
                const h = tr.hits.find(q => q.id === this.bell.id);
                this.ripples.push({ x: h.x, y: h.y - s.beamLift(), t: 0 });
                s.burst(h.x, h.y - s.beamLift(), 0xffe08a, 6, -h.dx * 2, -h.dy * 2, 8);
            }
        }
        else { this.pulseT = 0; }
        this.heat += ((this.now === 'bent' ? 1 : 0) - this.heat) * Math.min(1, dt * 9);
        for (const r of this.ripples) { r.t += dt; }
        this.ripples = this.ripples.filter(r => r.t < 0.45);
    }

    // A shockwave, drawn only where there is floor for it to cross.
    drawWave (g, w)
    {
        const f = this.scene.f;
        const n = 120;
        const at = (i) => ({ x: w.x + Math.cos(i * 2 * Math.PI / n) * w.r, y: w.y + Math.sin(i * 2 * Math.PI / n) * w.r });
        for (let i = 0; i < n; i++)
        {
            const a = at(i); const b = at(i + 1);
            const x = (a.x + b.x) / 2; const y = (a.y + b.y) / 2;
            if (!pointInPolygon(x, y, f.floor) || pointInPolygon(x, y, f.hatch)) { continue; }
            g.lineStyle(w.band, 0x8a6a40, 0.45); g.lineBetween(a.x, a.y, b.x, b.y);
            g.lineStyle(3, 0xd0b080, 0.9); g.lineBetween(a.x, a.y, b.x, b.y);
        }
    }

    // under: the scene's own layer, below everyone. The rest goes on this.g, above them.
    draw (under, t)
    {
        const s = this.scene; const f = s.f; const g = this.g;
        g.clear();
        const e = this.bell;
        const o = s.foes.list.get(e.id);
        if (f.arena.bays) { this.drawBays(under, t); }
        if (e.phase === 3 && o && !e.dead) { this.drawCrack(g, o.im, t); }
        if (!e.dead)
        {
            for (const [ cx, up ] of CHAINS)
            {
                // The chain's top link in the picture, which leans as the bell swings.
                let x = e.x + up * 0.6; let y = e.y - 220;
                if (o)
                {
                    const im = o.im; const c = Math.cos(im.rotation); const n = Math.sin(im.rotation);
                    const dx = (cx - im.width * im.originX) * im.scaleX; const dy = (6 - im.height * im.originY) * im.scaleY;
                    x = im.x + dx * c - dy * n; y = im.y + dx * n + dy * c;
                }
                under.lineStyle(5, 0x24201f, 1); under.lineBetween(x, y, f.arena.boss.x + up, 0);
            }
        }
        const lift = s.beamLift();
        // Where the beam, or the aim line when it isn't firing, strikes each ringer.
        const traces = f.over ? [] : f.beamFiring && f.beamTraces.length ? f.beamTraces : f.beamShape(f.player.ardor <= 0);
        const p = f.player;
        if (e.ropes && !e.dead) { for (const a of e.ropes) { this.drawRope(under, e, a, t); } }
        for (const m of this.men)
        {
            if (!m.ringer) { continue; }      // he has let go
            if (!e.dead)
            {
                // Only the men at the sides have a rope. The one in front has no picture of himself pulling.
                const a = s.foes.ropeEnd(m.id);
                if (a && o)
                {
                    const side = Math.sign(f.arena.boss.x - m.x);
                    // The knot on the bell's near side, with the bell at x and leaning by r.
                    const knot = (x, top, r) => ({ x: x - side * 62 * Math.cos(r) - BELL_DROP * Math.sin(r), y: top + BELL_DROP * Math.cos(r) - side * 62 * Math.sin(r) });
                    const b = knot(e.x, o.im.y, o.im.rotation);
                    // As long as it is with the bell at the far end and his arms out.
                    const far = knot(f.arena.boss.x + side * f.arena.boss.swing, o.im.y, -side * TILT);
                    const hang = 2 * sag(Math.hypot(far.x - a.out.x, far.y - a.out.y), Math.hypot(b.x - a.x, b.y - a.y));
                    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + hang };
                    const pts = [ a ];
                    for (let i = 1; i <= 8; i++) { const u = i / 8; pts.push({ x: (1 - u) * (1 - u) * a.x + 2 * u * (1 - u) * c.x + u * u * b.x, y: (1 - u) * (1 - u) * a.y + 2 * u * (1 - u) * c.y + u * u * b.y }); }
                    // A dark edge under the rope, to match the painted piece in his hands.
                    for (const [ w, color ] of [ [ 5, 0x2a1d12 ], [ 2.8, 0x8a6a45 ] ])
                    {
                        under.lineStyle(w, color, 1);
                        for (let i = 1; i < pts.length; i++) { under.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y); }
                    }
                }
            }
            // Both edges of the glass catch the light. The struck one shines, so it is plain which
            // side the beam is on, and that the two sides differ.
            const h = traces.map(tr => tr.hits.find(q => q.id === m.id)).find(Boolean);
            let side = 0;
            if (h) { side = Math.sign((m.x - p.x) * h.dy - (m.y - p.y) * h.dx) || 1; if (h.bendsBefore) { side = Math.sign((m.x - h.x) * h.dy - (m.y - h.y) * h.dx) || 1; } }
            // The unit vector across the beam; with no beam, across the line from Carré.
            const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
            const ux = h ? h.dy : (m.y - p.y) / d; const uy = h ? -h.dx : -(m.x - p.x) / d;
            for (const k of [ -1, 1 ])
            {
                const on = h && k === -side;
                const x = m.x + ux * k * m.r * 0.75; const y = m.y + uy * k * m.r * 0.75 - lift;
                g.lineStyle(on ? 5 : 2, on ? 0xffe9a8 : 0xcfe0ff, on ? 0.95 : 0.3 + 0.2 * Math.sin(t * 3 + m.x + k));
                g.lineBetween(x, y - (on ? 26 : 16), x, y + (on ? 26 : 16));
            }
        }
        // Bent light on the bell: the whole bell takes on gold, and rings spread from the spot.
        if (o && this.heat > 0.02 && !e.dead)
        {
            if (!this.glow) { this.glow = s.add.image(0, 0, o.im.texture.key).setBlendMode('ADD').setTint(0xffc850); }
            this.glow.setVisible(true).setOrigin(o.im.originX, o.im.originY).setPosition(o.im.x, o.im.y).setScale(o.im.scaleX, o.im.scaleY).setRotation(o.im.rotation)
                .setDepth(depthAt(e.y, f.H, e.x, f.arena.layers) + 0.0004).setAlpha(this.heat * (0.6 + 0.2 * Math.sin(t * 20)));
        }
        else if (this.glow) { this.glow.setVisible(false); }
        for (const r of this.ripples)
        {
            const k = r.t / 0.45;
            g.lineStyle(5 * (1 - k) + 1, 0xffe08a, 1 - k); g.strokeCircle(r.x, r.y, 14 + 60 * k);
        }
        this.drawScreen();
    }

    // Phase 3's falling floor: the piece about to go shakes and drops dust, then falls and leaves a hole.
    drawBays (g, t)
    {
        const f = this.scene.f; const A = f.arena;
        if (f.baysGone !== this.fallen) { this.fallen = f.baysGone; this.fellAt = f.time; }
        const fill = (pts, color, alpha) => { g.fillStyle(color, alpha); g.fillPoints(pts, true); };
        for (let i = 0; i < f.baysGone; i++)
        {
            // A little past the floor's outline, to take the drawn board ends along.
            const hole = A.bays[i].gone.map(q => ({ x: q.x < 300 ? q.x - 16 : q.x > 1340 ? q.x + 16 : q.x, y: q.y === 880 ? 922 : q.y }));
            fill(hole, 0x101014, 1);
        }
        // The sawn ends of the boards that are left, seen from the front.
        const F = f.floor;
        for (let i = 0; f.baysGone && i < F.length; i++)
        {
            const a = F[i]; const b = F[(i + 1) % F.length];
            const front = Math.abs(a.y - b.y) < 1 && a.y > 262 && a.x > b.x && a.y < 880;
            if (front) { fill([ a, b, { x: b.x, y: b.y + 16 }, { x: a.x, y: a.y + 16 } ], 0x3d342c, 1); g.lineStyle(2, 0x9a8f7c, 0.7); g.lineBetween(a.x, a.y, b.x, b.y); }
        }
        const since = f.time - this.fellAt;
        if (f.baysGone && since < 0.7)
        {
            const k = since / 0.7; const q = A.bays[f.baysGone - 1].gone;
            const cx = q.reduce((n, v) => n + v.x, 0) / 4; const cy = q.reduce((n, v) => n + v.y, 0) / 4;
            const size = 1 - 0.45 * k;
            fill(q.map(v => ({ x: cx + (v.x - cx) * size, y: cy + (v.y - cy) * size + 60 * k * k })), 0x6b6259, 1 - k);
        }
        const b = A.bays[f.baysGone];
        if (!b || this.bell.phase !== 3 || this.bell.dead || f.bayT > A.bayWarn) { return; }
        const k = 1 - Math.max(0, f.bayT) / A.bayWarn;
        const jx = Math.sin(t * 61) * (1 + 3 * k); const jy = Math.cos(t * 53) * (1 + 2 * k);
        const q = b.gone.map(v => ({ x: v.x + jx, y: v.y + jy }));
        fill(q, 0x2a1c14, 0.15 + 0.35 * k);
        g.lineStyle(5, 0x15110e, 0.9); g.strokePoints(q, true, true);
        g.lineStyle(2, 0xff9a50, 0.4 + 0.6 * k); g.strokePoints(q, true, true);
        const x0 = Math.min(...q.map(v => v.x)); const x1 = Math.max(...q.map(v => v.x));
        const y0 = Math.min(...q.map(v => v.y)); const y1 = Math.max(...q.map(v => v.y));
        for (let i = 0; i < 26; i++)
        {
            const u = (i * 0.618) % 1; const w = (i * 0.377 + t * 0.9) % 1;
            const x = x0 + (x1 - x0) * u; const y = y0 + (y1 - y0) * ((i * 0.271) % 1);
            if (pointInPolygon(x, y, b.gone)) { g.fillStyle(0xc9bda8, 0.55 * (1 - w)); g.fillCircle(x, y - 26 * w, 2 + 4 * w); }
        }
    }

    // The crack in the middle bell, with the gold light inside it. Points are on carillon.png.
    drawCrack (g, im, t)
    {
        const c = Math.cos(im.rotation); const n = Math.sin(im.rotation);
        const pts = [ [ 196, 330 ], [ 214, 356 ], [ 200, 384 ], [ 222, 410 ], [ 208, 440 ] ].map(([ px, py ]) =>
        {
            const dx = (px - im.width * im.originX) * im.scaleX; const dy = (py - im.height * im.originY) * im.scaleY;
            return { x: im.x + dx * c - dy * n, y: im.y + dx * n + dy * c };
        });
        const glow = (0.75 + 0.25 * Math.sin(t * 5)) * im.alpha;
        for (const [ w, color, a ] of [ [ 16, 0xffb030, 0.2 ], [ 7, 0xffc850, 0.6 ], [ 3, 0xfff4cc, 1 ] ]) { g.lineStyle(w, color, a * glow); g.strokePoints(pts); }
    }

    // The burning rope: down from the bell to the edge of the hatch, then along the boards to the end of
    // the floor. The dark line is as wide as the part that burns him.
    drawRope (g, e, a, t)
    {
        const f = this.scene.f;
        const at = (d) => ({ x: e.x + Math.cos(a) * d, y: e.y + Math.sin(a) * d });
        let from = 0; let to = 0;
        for (let d = 0; d < f.arena.ropeReach; d += 6)
        {
            const q = at(d);
            if (pointInPolygon(q.x, q.y, f.hatch)) { from = d; }
            else if (pointInPolygon(q.x, q.y, f.floor)) { to = d; }
        }
        // It leaves the bell a little above the floor and comes down in one curve by the hatch's edge.
        const line = [];
        for (let i = 0; i <= 10; i++) { const q = at(from * i / 10); line.push({ x: q.x, y: q.y - 24 * (1 - i / 10) ** 2 }); }
        line.push(at(to));
        for (const [ w, color, alpha ] of [ [ 34, 0xff7a20, 0.16 ], [ 16, 0x5a2410, 1 ], [ 8, 0xe8701c, 1 ], [ 3, 0xffd27a, 0.9 ] ])
        {
            g.lineStyle(w, color, alpha); g.strokePoints(line);
        }
        for (let d = from + 14, i = 0; d < to; d += 26, i++)
        {
            const q = at(d); const h = 13 + 7 * Math.sin(t * 11 + i * 2.4);
            g.fillStyle(0xff8a28, 0.75); g.fillTriangle(q.x - 6, q.y + 2, q.x + 6, q.y + 2, q.x + 3 * Math.sin(t * 7 + i), q.y - h);
            g.fillStyle(0xffe08a, 0.85); g.fillTriangle(q.x - 3, q.y + 2, q.x + 3, q.y + 2, q.x, q.y - h * 0.55);
        }
    }

    drawScreen ()
    {
        const s = this.scene;
        const touch = s.isTouch();
        const B = RingerTest.BUTTON;
        this.again.setText(touch ? 'Again' : 'R: start again').setPosition(touch ? B.x : W - 90, B.y).setVisible(!s.paused);
    }

    // The restart button's ring, on the HUD's layer.
    drawButton (g)
    {
        if (this.scene.paused || !this.scene.isTouch()) { return; }
        const B = RingerTest.BUTTON;
        g.fillStyle(0x15161b, 0.75); g.fillCircle(B.x, B.y, B.r);
        g.lineStyle(2, 0xb99a5c, 0.9); g.strokeCircle(B.x, B.y, B.r);
    }

    // For the tester, at the end of a fight.
    summary ()
    {
        const c = this.scene.f.tally; const T = this.time;
        const n = (v) => `${v.toFixed(1)} s`;
        const share = Math.round(100 * c.bent / (c.dealt || 1));
        return `Bent hits did ${share}% of the beam's damage to the bell\nBeam time: ${n(T.bent)} bent, ${n(T.direct)} direct, ${n(T.past + T.miss + T.dim)} missed\n${this.firstBent === null ? 'No bent hit this time' : `First bent hit after ${n(this.firstBent)}`}`;
    }
}
