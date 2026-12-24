// The fight HUD, cut from John's Gemini parts sheet (project files art/hud/parts/,
// cut by cut_hud.py into public/art/hud/). Bars are built from the sheet's frame pieces
// (start, repeating middle, pointed end) with a glass pane in each slot, so any pane count
// works. A bar repaints into its canvas only when one of its panes changes.
import { TITLE_FONT } from './ui.js';

export const HUD_PARTS = [ 'medallion', 'hp_start', 'hp_mid', 'hp_end', 'ar_start', 'ar_mid', 'ar_end',
    'pane_red', 'pane_red_broken', 'pane_amber', 'pane_amber_dark', 'tip_red', 'tip_red_broken', 'tip_amber', 'tip_amber_dark',
    'jewel_pearl', 'jewel_amber', 'btn_flare', 'btn_flare_dim', 'btn_dash', 'btn_dash_dim', 'btn_pause',
    'btn_tool_shardcast', 'btn_tool_shardcast_dim', 'btn_tool_embers', 'btn_tool_embers_dim' ];

export function preloadHud (scene)
{
    for (const n of HUD_PARTS) { if (!scene.textures.exists(`hud_${n}`)) { scene.load.image(`hud_${n}`, `art/hud/${n}.png`); } }
}

// Where the glass goes inside each frame piece, in piece pixels: slot [x0, x1] and inside [y0, y1].
const FRAME = {
    hp: { start: [ 20, 138.5 ], mid: [ 2.5, 118 ], end: [ 2.5, 166 ], y: [ 19, 135 ], lit: 'red', off: 'red_broken' },
    ar: { start: [ 18, 101 ], mid: [ 2, 87.5 ], end: [ 2, 113 ], y: [ 14.5, 90.5 ], lit: 'amber', off: 'amber_dark' }
};

// What a pane looks like if its picture didn't load.
const PLAIN = { red: '#c8414b', red_broken: '#2a1216', amber: '#d9962f', amber_dark: '#33210f' };

// Buttons: the painted glass disc's radius in its picture, so it can be fitted to the touch circle.
const BTN = { flare: 102, flare_dim: 102, dash: 105, dash_dim: 105, pause: 89, tool: 105 };
const JEWEL_R = 68;
const MED_R = 125;

let barSerial = 0;

export class Hud
{
    constructor (scene)
    {
        this.scene = scene;
        const D = 10.2;
        this.medal = scene.add.image(0, 0, 'hud_medallion').setDepth(D + 0.3);
        this.bars = { hp: this.makeBar('hp', 20, D), ar: this.makeBar('ar', 14, D), boss: this.makeBar('ar', 20, D) };
        this.jewels = [ scene.add.image(0, 0, 'hud_jewel_pearl').setDepth(D + 0.1), scene.add.image(0, 0, 'hud_jewel_amber').setDepth(D + 0.1), scene.add.image(0, 0, 'hud_jewel_pearl').setDepth(D + 0.1).setTint(0x9fc4e0) ];
        this.btn = {};
        for (const id of [ 'dash', 'flare', 'pause' ])
        {
            const img = scene.add.image(0, 0, `hud_btn_${id}`).setDepth(D + 0.1).setVisible(false);
            const label = id === 'pause' ? null : scene.add.text(0, 0, id === 'dash' ? 'Dash' : 'Flare', { fontFamily: TITLE_FONT, fontSize: '22px', color: '#efe2c4' })
                .setOrigin(0.5, 0).setDepth(11).setShadow(0, 2, '#000000', 5, false, true).setVisible(false);
            this.btn[id] = { img, label, wasReady: true };
        }
        // The tool button shows what it throws: the Dash button's gold rim around dark glass, with the
        // same painted sliver or ember that flies when it is pressed (art/hud/make_tool_buttons.py).
        this.btn.tool = { img: scene.add.image(0, 0, 'hud_btn_tool_shardcast').setDepth(D + 0.1).setVisible(false), label: scene.add.text(0, 0, 'Tool', { fontFamily: TITLE_FONT, fontSize: '22px', color: '#efe2c4' })
            .setOrigin(0.5, 0).setDepth(11).setShadow(0, 2, '#000000', 5, false, true).setVisible(false), wasReady: true };
        this.g = scene.add.graphics().setDepth(D + 0.5);       // cooldown shading, hit flash
        this.fx = scene.add.graphics().setDepth(D + 0.6);      // shards, ready rings
        this.shards = [];
        this.rings = [];
        this.jewelReady = [ true, true, true ];
        scene.events.once('shutdown', () => { for (const b of Object.values(this.bars)) { b.t.destroy(); } });
    }

    src (key) { return this.scene.textures.get(`hud_${key}`).getSourceImage(); }

    // One pane of glass, or plain color in its place if its picture is missing.
    pane (ctx, name, x, y, w, h)
    {
        if (this.scene.textures.exists(`hud_${name}`)) { ctx.drawImage(this.src(name), x, y, w, h); return; }
        ctx.fillStyle = PLAIN[name.replace('tip_', '').replace('pane_', '')];
        // The pointed end's corners are outside the frame, so the plain tip is a point as well.
        ctx.beginPath(); ctx.moveTo(x, y);
        if (name.startsWith('tip_')) { ctx.lineTo(x + w * 0.45, y); ctx.lineTo(x + w - 12, y + h / 2); ctx.lineTo(x + w * 0.45, y + h); }
        else { ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); }
        ctx.lineTo(x, y + h); ctx.fill();
    }

    makeBar (kind, maxN, depth)
    {
        const st = this.src(`${kind}_start`);
        const mid = this.src(`${kind}_mid`);
        const end = this.src(`${kind}_end`);
        const t = this.scene.textures.createCanvas(`hud_bar_${barSerial++}`, st.width + (maxN - 2) * mid.width + end.width + 4, st.height + 4);
        const img = this.scene.add.image(0, 0, t.key).setOrigin(0, 0).setDepth(depth);
        return { kind, t, img, key: '', st, mid, end };
    }

    // states: one number per pane (1 lit, 0 lost, between = partly lit). Returns the bar's
    // layout size and its slot positions (for shards).
    drawBar (bar, x, y, states, height)
    {
        const n = Math.max(2, states.length);
        const F = FRAME[bar.kind];
        const W = bar.st.width + (n - 2) * bar.mid.width + bar.end.width;
        const H = bar.st.height;
        const sc = height / H;
        bar.img.setPosition(x, y).setScale(sc).setVisible(true);
        const slots = [];
        let ox = 0;
        for (let i = 0; i < n; i++)
        {
            const piece = i === 0 ? 'start' : i === n - 1 ? 'end' : 'mid';
            const sl = F[piece];
            slots.push({ x0: ox + sl[0], x1: ox + sl[1], piece });
            ox += i === 0 ? bar.st.width : i === n - 1 ? bar.end.width : bar.mid.width;
        }
        const geom = { w: W * sc, h: H * sc, sc, slots, y0: F.y[0], y1: F.y[1] };
        const key = states.join(',');
        if (key === bar.key) { return geom; }
        bar.key = key;
        const ctx = bar.t.getContext();
        ctx.clearRect(0, 0, bar.t.width, bar.t.height);
        const m = 5;    // panes reach a little under the frame so no gap shows
        for (let i = 0; i < n; i++)
        {
            const s = slots[i];
            const v = states[i];
            const tip = s.piece === 'end';
            const name = (tip ? 'tip_' : 'pane_') + (v > 0 ? F.lit : F.off);
            const w = s.x1 - s.x0 + 2 * m;
            const h = F.y[1] - F.y[0] + 2 * m;
            if (v > 0 && v < 1)
            {
                // partly filled: the dark pane, with the lit one over it at partial strength
                this.pane(ctx, (tip ? 'tip_' : 'pane_') + F.off, s.x0 - m, F.y[0] - m, w, h);
                ctx.globalAlpha = bar.kind === 'hp' ? 1 : 0.3 + 0.7 * v;
            }
            this.pane(ctx, name, s.x0 - m, F.y[0] - m, w, h);
            ctx.globalAlpha = 1;
        }
        ctx.drawImage(bar.st, 0, 0);
        for (let i = 1; i < n - 1; i++) { ctx.drawImage(bar.mid, bar.st.width + (i - 1) * bar.mid.width, 0); }
        ctx.drawImage(bar.end, bar.st.width + (n - 2) * bar.mid.width, 0);
        bar.t.refresh();
        return geom;
    }

    // A pane breaks: a few glass shards fall from it.
    shatter (x, y, w, h, color)
    {
        for (let i = 0; i < 8; i++)
        {
            this.shards.push({ x: x + Math.random() * w, y: y + Math.random() * h, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 80, a: Math.random() * 6, va: (Math.random() - 0.5) * 12, s: 2 + Math.random() * 4, t: 0.7, color });
        }
    }

    ready (x, y, r) { this.rings.push({ x, y, r, t: 0 }); }

    // d: { big, hp, maxHp, hurt, ardor (0..1), ardorAlpha, beam, dashK, flareK, toolK, boss (0..1 or null), touch, buttons, W, H }
    update (dt, d)
    {
        const s = d.big;
        const g = this.g;
        g.clear();
        // Medallion
        const mr = 42 * s;
        const mx = 12 + mr;
        const my = 10 + mr;
        this.medal.setPosition(mx, my).setScale(mr / MED_R);

        // Integrity: one pane per 10. A pane only partly lost still shows lit.
        const n = Math.max(2, Math.round(d.maxHp / 10));
        const per = d.maxHp / n;
        const hp = [];
        for (let i = 0; i < n; i++) { hp.push(d.hp - i * per > 0 ? 1 : 0); }
        const bx = mx + mr - 6 * s;
        const hy = my - 34 * s;
        const HG = this.drawBar(this.bars.hp, bx, hy, hp, 34 * s);
        if (this.prevHp && this.prevHp.length === n)
        {
            for (let i = 0; i < n; i++)
            {
                if (this.prevHp[i] > 0 && hp[i] <= 0) { const sl = HG.slots[i]; this.shatter(bx + sl.x0 * HG.sc, hy + HG.y0 * HG.sc, (sl.x1 - sl.x0) * HG.sc, (HG.y1 - HG.y0) * HG.sc, 0xe04650); }
            }
        }
        this.prevHp = hp;
        if (d.hurt > 0) { g.fillStyle(0xffffff, 0.45 * d.hurt); g.fillRect(bx + HG.slots[0].x0 * HG.sc, hy + HG.y0 * HG.sc, (HG.slots[n - 1].x1 - HG.slots[0].x0) * HG.sc, (HG.y1 - HG.y0) * HG.sc); }

        // Ardor: 12 panes, the last one partly lit as it fills.
        const ar = [];
        for (let i = 0; i < 12; i++) { ar.push(Math.max(0, Math.min(1, Math.round((d.ardor * 12 - i) * 4) / 4))); }
        const ay = hy + HG.h - 1 * s;
        const AG = this.drawBar(this.bars.ar, bx, ay, ar, 24 * s);
        this.bars.ar.img.setAlpha(d.ardorAlpha);
        if (d.beam) { g.fillStyle(0xffd27a, 0.12); g.fillRect(bx, ay, AG.w * d.ardor, AG.h); }
        this.below = ay + AG.h;

        // Dash, Flare and tool jewels: a dark slice while recharging, a ring when ready again.
        const jr = 12 * s;
        const jy = ay + AG.h / 2;
        const ks = [ d.dashK, d.flareK, d.toolK ];
        for (let i = 0; i < 3; i++)
        {
            const jx = bx + AG.w + 8 * s + jr + i * (jr * 2 + 6 * s);
            this.jewels[i].setPosition(jx, jy).setScale(jr / JEWEL_R);
            if (ks[i] < 1)
            {
                g.fillStyle(0x0c0a0e, 0.72);
                g.slice(jx, jy, jr * 0.85, -Math.PI / 2 + ks[i] * Math.PI * 2, -Math.PI / 2 + Math.PI * 2, false); g.fillPath();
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
            for (let i = 0; i < bn; i++) { st.push(Math.max(0, Math.min(1, Math.round((d.boss * bn - i) * 4) / 4))); }
            const b = this.bars.boss;
            const w = (b.st.width + (bn - 2) * b.mid.width + b.end.width) * (20 / b.st.height);
            this.drawBar(b, d.W / 2 - w / 2, d.H - 46, st, 20);
        }
        else { this.bars.boss.img.setVisible(false); }

        // Touch buttons
        {
            const B = this.btn.tool;
            const b = d.touch ? d.buttons.find(x => x.id === 'tool') : null;
            B.label.setVisible(!!b);
            B.img.setVisible(!!b);
            if (b)
            {
                const rd = d.toolK >= 1;
                const key = `hud_btn_tool_${d.tool === 'embers' ? 'embers' : 'shardcast'}${rd ? '' : '_dim'}`;
                if (this.scene.textures.exists(key)) { B.img.setTexture(key).setPosition(b.x, b.y).setScale(b.r / BTN.tool); }
                else
                {
                    g.fillStyle(0x15121a, 0.85); g.fillCircle(b.x, b.y, b.r);
                    g.lineStyle(4, 0xc9a04a, rd ? 1 : 0.5); g.strokeCircle(b.x, b.y, b.r - 2);
                }
                B.label.setPosition(b.x, b.y + b.r + 6).setAlpha(rd ? 1 : 0.55);
                if (!rd)
                {
                    g.lineStyle(5, 0xf4c440, 0.85);
                    g.beginPath(); g.arc(b.x, b.y, b.r + 3, -Math.PI / 2, -Math.PI / 2 + d.toolK * Math.PI * 2); g.strokePath();
                }
                if (rd && !B.wasReady) { this.ready(b.x, b.y, b.r); }
                B.wasReady = rd;
            }
        }
        for (const id of [ 'dash', 'flare', 'pause' ])
        {
            const B = this.btn[id];
            const b = d.touch ? d.buttons.find(x => x.id === id) : null;
            B.img.setVisible(!!b);
            if (B.label) { B.label.setVisible(!!b); }
            if (!b) { continue; }
            const k = id === 'dash' ? d.dashK : id === 'flare' ? d.flareK : 1;
            const rd = k >= 1;
            const tex = id === 'pause' || rd ? id : `${id}_dim`;
            B.img.setTexture(`hud_btn_${tex}`).setPosition(b.x, b.y).setScale(b.r / BTN[tex]);
            if (B.label) { B.label.setPosition(b.x, b.y + b.r + 6).setAlpha(rd ? 1 : 0.55); }
            if (!rd)
            {
                g.lineStyle(5, 0xf4c440, 0.85);
                g.beginPath(); g.arc(b.x, b.y, b.r + 3, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokePath();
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
