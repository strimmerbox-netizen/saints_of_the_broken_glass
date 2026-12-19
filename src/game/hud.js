// The fight HUD, matched to John's Gemini HUD (project files art/hud/hud_gemini_v1.jpg):
// worn gold frames, glass panes lit from behind, a rose-window portrait medallion,
// round glass jewels for cooldowns and big glass buttons for touch.
// Pieces are painted once with Canvas 2D (gradients and soft glows that Phaser Graphics
// can't do) into textures, then placed as images. Bars repaint only when a pane changes.
import { TITLE_FONT } from './ui.js';

const TS = 4;              // texture pixels per layout unit (sharp at RES 1.5 x touch 1.3)

const PAL = {
    rose: { light: '#ffb0a8', body: '#e04650', edge: '#9a1c26', dead: '#4a1e24', deadEdge: '#2a1014' },
    amber: { light: '#fff6c0', body: '#f4c440', edge: '#b07a18', dead: '#3c3a36', deadEdge: '#242320' },
    bronze: { light: '#f4dcb0', body: '#c08a48', edge: '#6a4420', dead: '#33291f', deadEdge: '#1e1812' }
};

// ------------------------------------------------------------------ painting helpers

function metal (ctx, x0, y0, x1, y1)
{
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#e2d29a');
    g.addColorStop(0.35, '#a89060');
    g.addColorStop(0.6, '#6e5a34');
    g.addColorStop(1, '#b8a06a');
    return g;
}

function ring (ctx, x, y, r, w)
{
    ctx.lineWidth = w;
    ctx.strokeStyle = metal(ctx, x - r, y - r, x + r, y + r);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1, w * 0.18);
    ctx.strokeStyle = '#2a2216';
    ctx.beginPath(); ctx.arc(x, y, r + w / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r - w / 2, 0, Math.PI * 2); ctx.stroke();
}

function rnd (seed)
{
    let s = seed * 9301 + 49297;
    return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

// One pane path: a rectangle, or with a pointed right end for the last pane.
function panePath (ctx, x, y, w, h, tip)
{
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + w, y);
    if (tip > 0) { ctx.lineTo(x + w + tip, y + h / 2); }
    ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
}

// state: 1 lit, 0 lost, between = lit but cracked (partly lost)
function paintPane (ctx, x, y, w, h, tip, pal, state, seed, kind)
{
    panePath(ctx, x, y, w, h, tip);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const R = Math.max(w, h) * 0.75;
    if (state > 0)
    {
        const g = ctx.createRadialGradient(cx, cy - h * 0.1, 1, cx, cy, R);
        g.addColorStop(0, pal.light); g.addColorStop(0.45, pal.body); g.addColorStop(1, pal.edge);
        // A partly filled Ardor pane glows dimmer; a partly lost Integrity pane cracks.
        if (state < 1 && kind !== 'broken') { ctx.fillStyle = pal.dead; ctx.fill(); ctx.globalAlpha = 0.35 + 0.65 * state; }
        ctx.fillStyle = g; panePath(ctx, x, y, w, h, tip); ctx.fill();
        ctx.globalAlpha *= 0.25; ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 1.5, y + 1.5, w - 3, h * 0.14); ctx.globalAlpha = 1;
        if (state < 1 && kind === 'broken') { cracks(ctx, x, y, w, h, seed, 'rgba(40,10,10,0.75)', false); }
    }
    else
    {
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, R);
        g.addColorStop(0, pal.dead); g.addColorStop(1, pal.deadEdge);
        ctx.fillStyle = g; ctx.fill();
        if (kind === 'broken') { cracks(ctx, x, y, w, h, seed, 'rgba(200,170,170,0.55)', true); }
    }
    panePath(ctx, x, y, w, h, tip);
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#1c160e'; ctx.stroke();
}

function cracks (ctx, x, y, w, h, seed, color, hole)
{
    const r = rnd(seed + 7);
    const cx = x + w * (0.4 + 0.2 * r());
    const cy = y + h * (0.4 + 0.2 * r());
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (hole)
    {
        ctx.fillStyle = '#050304';
        ctx.beginPath();
        const n = 7;
        for (let i = 0; i < n; i++)
        {
            const t = i / n * Math.PI * 2;
            const rr = Math.min(w, h) * (0.18 + 0.16 * r());
            ctx.lineTo(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr);
        }
        ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++)
    {
        const t = i / 6 * Math.PI * 2 + r() * 0.8;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        const mx = cx + Math.cos(t) * w * 0.35 + (r() - 0.5) * 3;
        const my = cy + Math.sin(t) * h * 0.35 + (r() - 0.5) * 3;
        ctx.lineTo(mx, my); ctx.lineTo(cx + Math.cos(t + 0.2) * w, cy + Math.sin(t + 0.2) * h);
        ctx.stroke();
    }
    ctx.restore();
}

// Bar geometry in layout units for scale s.
export function barSize (n, pw, ph, s)
{
    const rim = 4 * s;
    const m = 3 * s;
    const tip = ph * s * 0.6;
    return { rim, m, tip, pw: pw * s, ph: ph * s, w: rim * 2 + n * pw * s + (n - 1) * m + tip, h: ph * s + rim * 2 };
}

function paintBar (ctx, states, pal, pw, ph, s, kind)
{
    const n = states.length;
    const B = barSize(n, pw, ph, s);
    // frame: a worn gold strip with a pointed end
    const x1 = B.w - B.tip;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(x1, 0); ctx.lineTo(B.w + B.rim * 0.4, B.h / 2); ctx.lineTo(x1, B.h); ctx.lineTo(0, B.h); ctx.closePath();
    ctx.fillStyle = metal(ctx, 0, 0, 0, B.h); ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#2a2216'; ctx.stroke();
    for (let i = 0; i < n; i++)
    {
        const x = B.rim + i * (B.pw + B.m);
        const last = i === n - 1;
        paintPane(ctx, x, B.rim, B.pw, B.ph, last ? B.tip - B.rim * 0.6 : 0, pal, states[i], i * 31 + 3, kind);
    }
}

// ------------------------------------------------------------------ static pieces

function paintJewel (ctx, r, light, body, edge)
{
    const c = r + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(c, c + 1.5, r + 2, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.05, c, c, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, light); g.addColorStop(0.6, body); g.addColorStop(1, edge);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    ring(ctx, c, c, r + 1.2, 2.6);
}

function paintMedallionBack (ctx, r)
{
    const c = r + 8;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(c, c + 3, r + 6, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 12; i++)
    {
        const a0 = i / 12 * Math.PI * 2;
        const a1 = (i + 1) / 12 * Math.PI * 2;
        const g = ctx.createRadialGradient(c, c, r * 0.2, c, c, r);
        g.addColorStop(0, i % 2 ? '#f07a78' : '#e8605e'); g.addColorStop(1, i % 2 ? '#b02a30' : '#a02028');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, r, a0, a1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(c + Math.cos(a0) * r * 0.6, c + Math.sin(a0) * r * 0.6); ctx.lineTo(c + Math.cos(a0) * r, c + Math.sin(a0) * r); ctx.stroke();
    }
    ctx.strokeStyle = '#2a1a14'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c, c, r * 0.6, 0, Math.PI * 2); ctx.stroke();
}

function paintMedallionRing (ctx, r)
{
    const c = r + 8;
    ring(ctx, c, c, r + 2, 6);
}

function paintFlare (ctx, r, lit)
{
    const c = r + 14;
    if (lit)
    {
        const glow = ctx.createRadialGradient(c, c, r * 0.8, c, c, r + 14);
        glow.addColorStop(0, 'rgba(255,200,80,0.55)'); glow.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c, c, r + 14, 0, Math.PI * 2); ctx.fill();
    }
    const g = ctx.createRadialGradient(c, c, r * 0.1, c, c, r);
    if (lit) { g.addColorStop(0, '#fff6c8'); g.addColorStop(0.55, '#f6c84a'); g.addColorStop(1, '#c08820'); }
    else { g.addColorStop(0, '#6e5a34'); g.addColorStop(0.55, '#4a3c22'); g.addColorStop(1, '#2a2214'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    const lead = lit ? '#5a3c10' : '#1a140c';
    // sixteen pointed petals around a round heart
    for (let i = 0; i < 16; i++)
    {
        const t = i / 16 * Math.PI * 2;
        const r0 = r * 0.34;
        const r1 = r * (i % 2 ? 0.74 : 0.86);
        const wdt = 0.2;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(t - wdt) * r0, c + Math.sin(t - wdt) * r0);
        ctx.quadraticCurveTo(c + Math.cos(t - wdt * 0.9) * r1 * 0.75, c + Math.sin(t - wdt * 0.9) * r1 * 0.75, c + Math.cos(t) * r1, c + Math.sin(t) * r1);
        ctx.quadraticCurveTo(c + Math.cos(t + wdt * 0.9) * r1 * 0.75, c + Math.sin(t + wdt * 0.9) * r1 * 0.75, c + Math.cos(t + wdt) * r0, c + Math.sin(t + wdt) * r0);
        ctx.closePath();
        ctx.fillStyle = lit ? (i % 2 ? '#f8d670' : '#fde49a') : (i % 2 ? '#5a4828' : '#66522e');
        ctx.fill();
        ctx.strokeStyle = lead; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c + Math.cos(t) * r0 * 1.1, c + Math.sin(t) * r0 * 1.1); ctx.lineTo(c + Math.cos(t) * r1 * 0.8, c + Math.sin(t) * r1 * 0.8);
        ctx.lineWidth = 0.8; ctx.stroke();
    }
    const h = ctx.createRadialGradient(c - 3, c - 3, 1, c, c, r * 0.3);
    h.addColorStop(0, lit ? '#ffffff' : '#8a7448'); h.addColorStop(1, lit ? '#f4c440' : '#4a3c22');
    ctx.fillStyle = h; ctx.beginPath(); ctx.arc(c, c, r * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = lead; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, r * 0.18, 0, Math.PI * 2); ctx.lineWidth = 1.2; ctx.stroke();
    ctx.strokeStyle = lead; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c, c, r * 0.94, 0, Math.PI * 2); ctx.stroke();
    ring(ctx, c, c, r + 2, 5);
}

function paintDash (ctx, r, lit)
{
    const c = r + 14;
    const g = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
    g.addColorStop(0, lit ? '#9a9a96' : '#5a5a58'); g.addColorStop(0.5, lit ? '#4a4a4c' : '#323234'); g.addColorStop(1, '#1c1c20');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    // lead lines like a cracked round window
    const rr = rnd(5);
    ctx.save(); ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = '#121214'; ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++)
    {
        const t = i / 9 * Math.PI * 2 + rr() * 0.4;
        const k = r * (0.15 + 0.25 * rr());
        ctx.beginPath(); ctx.moveTo(c + Math.cos(t) * k, c + Math.sin(t) * k); ctx.lineTo(c + Math.cos(t + 0.1) * r, c + Math.sin(t + 0.1) * r); ctx.stroke();
    }
    ctx.restore();
    // gold arrow with a forked tail
    const a = ctx.createLinearGradient(c, c - r * 0.3, c, c + r * 0.3);
    a.addColorStop(0, lit ? '#fff4b8' : '#9a8a5a'); a.addColorStop(0.5, lit ? '#f0c04a' : '#7a6a3a'); a.addColorStop(1, lit ? '#b07a18' : '#4a3c1e');
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.moveTo(c + r * 0.72, c);
    ctx.lineTo(c + r * 0.12, c - r * 0.34);
    ctx.lineTo(c + r * 0.22, c - r * 0.08);
    ctx.lineTo(c - r * 0.62, c - r * 0.05);
    ctx.lineTo(c - r * 0.74, c - r * 0.2);
    ctx.lineTo(c - r * 0.6, c);
    ctx.lineTo(c - r * 0.74, c + r * 0.2);
    ctx.lineTo(c - r * 0.62, c + r * 0.05);
    ctx.lineTo(c + r * 0.22, c + r * 0.08);
    ctx.lineTo(c + r * 0.12, c + r * 0.34);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit ? '#5a3c10' : '#2a2010'; ctx.lineWidth = 1.4; ctx.stroke();
    if (lit) { ctx.globalAlpha = 0.35; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(c - r * 0.3, c - r * 0.45, r * 0.4, r * 0.18, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    ring(ctx, c, c, r + 2, 5);
}

function paintPause (ctx, r)
{
    const c = r + 14;
    const g = ctx.createRadialGradient(c - r * 0.3, c - r * 0.3, 1, c, c, r);
    g.addColorStop(0, '#5a5a5c'); g.addColorStop(1, '#1a1a1e');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = metal(ctx, c, c - r, c, c + r);
    ctx.fillRect(c - r * 0.32, c - r * 0.4, r * 0.2, r * 0.8);
    ctx.fillRect(c + r * 0.12, c - r * 0.4, r * 0.2, r * 0.8);
    ring(ctx, c, c, r + 1.5, 4);
}

function canvasTex (scene, key, w, h, paint)
{
    if (scene.textures.exists(key)) { return; }
    const t = scene.textures.createCanvas(key, Math.ceil(w * TS), Math.ceil(h * TS));
    const ctx = t.getContext();
    ctx.scale(TS, TS);
    paint(ctx);
    t.refresh();
}

// ------------------------------------------------------------------ the HUD

const BTN_R = { dash: 64, flare: 56, pause: 32 };
let barSerial = 0;

export class Hud
{
    constructor (scene)
    {
        this.scene = scene;
        const S = 1.3;    // static pieces are painted at the touch size and scaled down on desktop
        this.S = S;
        const mR = 40 * S;
        const jR = 11 * S;
        canvasTex(scene, 'hud_med_back', (mR + 8) * 2, (mR + 8) * 2, ctx => paintMedallionBack(ctx, mR));
        canvasTex(scene, 'hud_med_ring', (mR + 8) * 2, (mR + 8) * 2, ctx => paintMedallionRing(ctx, mR));
        canvasTex(scene, 'hud_jewel_pearl', (jR + 4) * 2, (jR + 4) * 2, ctx => paintJewel(ctx, jR, '#f4f4f0', '#c8ccd0', '#6a7078'));
        canvasTex(scene, 'hud_jewel_amber', (jR + 4) * 2, (jR + 4) * 2, ctx => paintJewel(ctx, jR, '#fff0a0', '#f0a820', '#8a5410'));
        for (const lit of [ true, false ])
        {
            const r = BTN_R.flare; canvasTex(scene, `hud_flare_${lit}`, (r + 14) * 2, (r + 14) * 2, ctx => paintFlare(ctx, r, lit));
            const d = BTN_R.dash; canvasTex(scene, `hud_dash_${lit}`, (d + 14) * 2, (d + 14) * 2, ctx => paintDash(ctx, d, lit));
        }
        canvasTex(scene, 'hud_pause', (BTN_R.pause + 14) * 2, (BTN_R.pause + 14) * 2, ctx => paintPause(ctx, BTN_R.pause));

        const D = 10.2;
        this.medBack = scene.add.image(0, 0, 'hud_med_back').setDepth(D + 0.2);
        this.portrait = scene.add.image(0, 0, 'carre_portrait').setDepth(D + 0.3);
        this.medRing = scene.add.image(0, 0, 'hud_med_ring').setDepth(D + 0.4);
        this.bars = {
            hp: this.makeBar(D, 20, 26, 24),
            ar: this.makeBar(D, 14, 17, 14),
            boss: this.makeBar(D, 20, 22, 12)
        };
        this.jewels = [ scene.add.image(0, 0, 'hud_jewel_pearl').setDepth(D + 0.1), scene.add.image(0, 0, 'hud_jewel_amber').setDepth(D + 0.1) ];
        this.btn = {};
        for (const id of [ 'dash', 'flare', 'pause' ])
        {
            const img = scene.add.image(0, 0, id === 'pause' ? 'hud_pause' : `hud_${id}_true`).setDepth(D + 0.1).setVisible(false);
            const label = id === 'pause' ? null : scene.add.text(0, 0, id === 'dash' ? 'Dash' : 'Flare', { fontFamily: TITLE_FONT, fontSize: '22px', color: '#efe2c4' })
                .setOrigin(0.5, 0).setDepth(11).setShadow(0, 2, '#000000', 5, false, true).setVisible(false);
            this.btn[id] = { img, label, wasReady: true };
        }
        this.g = scene.add.graphics().setDepth(D + 0.5);       // cooldown shading, hit flash
        this.fx = scene.add.graphics().setDepth(D + 0.6);      // shards, ready rings
        this.shards = [];
        this.rings = [];
        this.jewelReady = [ true, true ];
        scene.events.once('shutdown', () => { for (const b of Object.values(this.bars)) { b.t.destroy(); } });
    }

    makeBar (depth, maxN, pw, ph)
    {
        const B = barSize(maxN, pw, ph, 1.3);
        const t = this.scene.textures.createCanvas(`hud_bar_${barSerial++}`, Math.ceil(B.w * TS + 8), Math.ceil(B.h * TS + 8));
        const img = this.scene.add.image(0, 0, t.key).setOrigin(0, 0).setDepth(depth).setScale(1 / TS);
        return { t, img, pw, ph, key: '' };
    }

    // states: one number per pane (1 lit, 0 lost, between = cracked); kind 'broken' shows holes
    drawBar (bar, x, y, states, pal, s, kind)
    {
        const key = states.join(',') + '|' + s + kind;
        bar.img.setPosition(x, y).setVisible(true);
        const geom = barSize(states.length, bar.pw, bar.ph, s);
        if (key === bar.key) { return geom; }
        bar.key = key;
        const ctx = bar.t.getContext();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, bar.t.width, bar.t.height);
        ctx.scale(TS, TS);
        paintBar(ctx, states, pal, bar.pw, bar.ph, s, kind);
        bar.t.refresh();
        return geom;
    }

    // A pane breaks: a few glass shards fall from it.
    shatter (x, y, w, h, color)
    {
        for (let i = 0; i < 7; i++)
        {
            this.shards.push({ x: x + Math.random() * w, y: y + Math.random() * h, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 80, a: Math.random() * 6, va: (Math.random() - 0.5) * 12, s: 2 + Math.random() * 4, t: 0.7, color });
        }
    }

    ready (x, y, r) { this.rings.push({ x, y, r, t: 0 }); }

    // d: { big, hp, maxHp, hurt, ardor (0..1), ardorAlpha, beam, dashK, flareK, boss (0..1 or null), touch, buttons, W, H }
    update (dt, d)
    {
        const s = d.big;
        const g = this.g;
        g.clear();
        // Medallion
        const mr = 40 * s;
        const mx = 14 + mr;
        const my = 12 + mr;
        const ms = s / this.S / TS;
        this.medBack.setPosition(mx, my).setScale(ms);
        this.medRing.setPosition(mx, my).setScale(ms);
        this.portrait.setPosition(mx, my).setDisplaySize(mr * 1.96, mr * 1.96);

        // Integrity: one pane per 10; a pane partly lost shows cracks.
        const n = Math.max(1, Math.round(d.maxHp / 10));
        const per = d.maxHp / n;
        const hpStates = [];
        for (let i = 0; i < n; i++) { hpStates.push(Math.max(0, Math.min(1, Math.ceil((d.hp - i * per) / per * 4) / 4))); }
        const bx = mx + mr - 4 * s;
        const hy = my - 32 * s;
        const prev = this.prevHp;
        const HG = this.drawBar(this.bars.hp, bx, hy, hpStates, PAL.rose, s, 'broken');
        if (prev && prev.length === n) { for (let i = 0; i < n; i++) { if (prev[i] > 0 && hpStates[i] <= 0) { this.shatter(bx + HG.rim + i * (HG.pw + HG.m), hy + HG.rim, HG.pw, HG.ph, 0xe04650); } } }
        this.prevHp = hpStates;
        if (d.hurt > 0) { g.fillStyle(0xffffff, 0.5 * d.hurt); g.fillRect(bx + HG.rim, hy + HG.rim, HG.w - 2 * HG.rim - HG.tip, HG.ph); }
        this.hpEnd = bx + HG.w;
        this.hpMid = hy + HG.h / 2;

        // Ardor: 12 panes.
        const arStates = [];
        for (let i = 0; i < 12; i++) { arStates.push(Math.max(0, Math.min(1, Math.ceil((d.ardor * 12 - i) * 4) / 4))); }
        const ay = hy + HG.h + 3 * s;
        const AG = this.drawBar(this.bars.ar, bx, ay, arStates, PAL.amber, s, 'empty');
        this.bars.ar.img.setAlpha(d.ardorAlpha);
        if (d.beam) { g.fillStyle(0xffd27a, 0.14); g.fillRect(bx, ay - 3, AG.w * d.ardor, AG.h + 6); }
        this.below = ay + AG.h;

        // Dash and Flare jewels: a dark slice while recharging, a ring when ready again.
        const jy = ay + AG.h / 2;
        const jr = 11 * s;
        const ks = [ d.dashK, d.flareK ];
        for (let i = 0; i < 2; i++)
        {
            const jx = bx + AG.w + 12 * s + jr + i * (jr * 2 + 8 * s);
            this.jewels[i].setPosition(jx, jy).setScale(s / this.S / TS);
            if (ks[i] < 1)
            {
                g.fillStyle(0x0c0a0e, 0.72);
                g.slice(jx, jy, jr, -Math.PI / 2 + ks[i] * Math.PI * 2, -Math.PI / 2 + Math.PI * 2, false); g.fillPath();
            }
            const rd = ks[i] >= 1;
            if (rd && !this.jewelReady[i]) { this.ready(jx, jy, jr); }
            this.jewelReady[i] = rd;
        }

        // Boss bar
        if (d.boss !== null)
        {
            const bn = 20;
            const st = [];
            for (let i = 0; i < bn; i++) { st.push(Math.max(0, Math.min(1, Math.ceil((d.boss * bn - i) * 4) / 4))); }
            const geom = barSize(bn, this.bars.boss.pw, this.bars.boss.ph, 1);
            this.drawBar(this.bars.boss, d.W / 2 - geom.w / 2, d.H - 44, st, PAL.bronze, 1, 'empty');
        }
        else { this.bars.boss.img.setVisible(false); }

        // Touch buttons
        for (const id of [ 'dash', 'flare', 'pause' ])
        {
            const B = this.btn[id];
            const b = d.touch ? d.buttons.find(x => x.id === id) : null;
            B.img.setVisible(!!b);
            if (B.label) { B.label.setVisible(!!b); }
            if (!b) { continue; }
            const k = id === 'dash' ? d.dashK : id === 'flare' ? d.flareK : 1;
            const rd = k >= 1;
            if (id !== 'pause') { B.img.setTexture(`hud_${id}_${rd}`); }
            B.img.setPosition(b.x, b.y).setScale(b.r / BTN_R[id] / TS);
            if (B.label) { B.label.setPosition(b.x, b.y + b.r + 6).setAlpha(rd ? 1 : 0.55); }
            if (!rd)
            {
                g.lineStyle(5, 0xf4c440, 0.8);
                g.beginPath(); g.arc(b.x, b.y, b.r - 6, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokePath();
            }
            if (rd && !B.wasReady) { this.ready(b.x, b.y, b.r); }
            B.wasReady = rd;
        }

        // Effects
        const fx = this.fx;
        fx.clear();
        this.shards = this.shards.filter(p => (p.t -= dt) > 0);
        for (const p of this.shards)
        {
            p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
            fx.fillStyle(p.color, Math.min(1, p.t * 2));
            const c = Math.cos(p.a) * p.s;
            const sn = Math.sin(p.a) * p.s;
            fx.fillTriangle(p.x + c, p.y + sn, p.x - sn, p.y + c, p.x - c * 0.6, p.y - sn * 0.6);
        }
        this.rings = this.rings.filter(r => (r.t += dt) < 0.45);
        for (const r of this.rings)
        {
            const k = r.t / 0.45;
            fx.lineStyle(3 * (1 - k) + 1, 0xfff0b0, 1 - k);
            fx.strokeCircle(r.x, r.y, r.r + 4 + k * 18);
        }
    }
}
