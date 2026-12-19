// Shared UI: a menu of big buttons that works with touch, mouse, keyboard and gamepad,
// plus small drawing helpers. Every screen outside a fight is built from this.
import Phaser from 'phaser';
import { Sfx } from '../audio.js';
import { px, py } from './res.js';

// Fonts (SIL Open Font License, bundled through @fontsource, see fonts.js):
// Grenze Gotisch for names and titles, Alegreya for reading, Alegreya SC for small labels.
export const TITLE_FONT = '"Grenze Gotisch", Georgia, serif';
export const FONT = 'Alegreya, Georgia, serif';
export const UI_FONT = FONT;
export const CAPS_FONT = '"Alegreya SC", Alegreya, Georgia, serif';
export const INK = '#e8e2d4';
export const DIM = '#8d93a0';

export function sfxOf (scene)
{
    let s = scene.game.registry.get('sfx');
    if (!s) { s = new Sfx(); scene.game.registry.set('sfx', s); }
    return s;
}

export function isTouch (scene)
{
    return !!scene.game.registry.get('touch');
}

// Item: { x, y, w, h, title, body, color, disabled, onPick, small }
export class Menu
{
    constructor (scene, items, opts = {})
    {
        this.scene = scene;
        this.items = items;
        this.focus = opts.focus ?? items.findIndex(i => !i.disabled);
        if (this.focus < 0) { this.focus = 0; }
        this.g = scene.add.graphics().setDepth(opts.depth || 30);
        this.texts = [];
        this.padPrev = {};
        this.cool = 0.25;
        for (const it of items)
        {
            const t = scene.add.text(it.x + 14, it.y + 10, it.title || '', { fontFamily: FONT, fontSize: it.small ? '18px' : '22px', color: INK, wordWrap: { width: it.w - 28 } }).setDepth((opts.depth || 30) + 1);
            const b = scene.add.text(it.x + 14, it.y + (it.small ? 36 : 44), it.body || '', { fontFamily: UI_FONT, fontSize: it.small ? '14px' : '15px', color: '#c9ced8', wordWrap: { width: it.w - 28 }, lineSpacing: 3 }).setDepth((opts.depth || 30) + 1);
            this.texts.push(t, b);
            it._t = t; it._b = b;
        }
        this.onPointer = (p) =>
        {
            for (let i = 0; i < this.items.length; i++)
            {
                const it = this.items[i];
                if (px(p) >= it.x && px(p) <= it.x + it.w && py(p) >= it.y && py(p) <= it.y + it.h)
                {
                    this.focus = i;
                    if (Math.hypot(p.upX - p.downX, p.upY - p.downY) < 30) { this.pick(); }
                    return;
                }
            }
        };
        this.onMove = (p) =>
        {
            if (p.wasTouch) { return; }
            for (let i = 0; i < this.items.length; i++)
            {
                const it = this.items[i];
                if (!it.disabled && p.x >= it.x && p.x <= it.x + it.w && p.y >= it.y && p.y <= it.y + it.h) { this.focus = i; }
            }
        };
        scene.input.on('pointerup', this.onPointer);
        scene.input.on('pointermove', this.onMove);
        this.keys = scene.input.keyboard.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,ENTER,SPACE');
        this.draw();
    }

    destroy ()
    {
        this.scene.input.off('pointerup', this.onPointer);
        this.scene.input.off('pointermove', this.onMove);
        this.g.destroy();
        for (const t of this.texts) { t.destroy(); }
    }

    pick ()
    {
        const it = this.items[this.focus];
        if (!it || it.disabled || this.cool > 0) { return; }
        this.cool = 0.2;
        sfxOf(this.scene).unlock();
        sfxOf(this.scene).tone(660, 0.08, 'triangle', 0.08);
        it.onPick && it.onPick(it);
    }

    // Moves focus to the nearest enabled item in a direction.
    move (dx, dy)
    {
        const cur = this.items[this.focus];
        if (!cur) { return; }
        const cx = cur.x + cur.w / 2;
        const cy = cur.y + cur.h / 2;
        let best = -1;
        let bs = Infinity;
        this.items.forEach((it, i) =>
        {
            if (i === this.focus || it.disabled) { return; }
            const ox = it.x + it.w / 2 - cx;
            const oy = it.y + it.h / 2 - cy;
            const along = ox * dx + oy * dy;
            if (along <= 1) { return; }
            const side = Math.abs(ox * dy - oy * dx);
            const s = along + side * 2;
            if (s < bs) { bs = s; best = i; }
        });
        if (best >= 0) { this.focus = best; sfxOf(this.scene).tone(520, 0.04, 'sine', 0.04); }
    }

    update (dt)
    {
        this.cool = Math.max(0, this.cool - dt);
        const k = this.keys;
        const JD = Phaser.Input.Keyboard.JustDown;
        if (JD(k.UP) || JD(k.W)) { this.move(0, -1); }
        if (JD(k.DOWN) || JD(k.S)) { this.move(0, 1); }
        if (JD(k.LEFT) || JD(k.A)) { this.move(-1, 0); }
        if (JD(k.RIGHT) || JD(k.D)) { this.move(1, 0); }
        if (JD(k.ENTER) || JD(k.SPACE)) { this.pick(); }
        const gp = this.scene.input.gamepad;
        const pad = gp && gp.total > 0 ? gp.getPad(0) : null;
        if (pad)
        {
            const st = pad.leftStick;
            const dir = {
                up: (pad.up) || st.y < -0.6, down: (pad.down) || st.y > 0.6,
                left: (pad.left) || st.x < -0.6, right: (pad.right) || st.x > 0.6,
                a: pad.buttons[0] && pad.buttons[0].pressed
            };
            const P = this.padPrev;
            if (dir.up && !P.up) { this.move(0, -1); }
            if (dir.down && !P.down) { this.move(0, 1); }
            if (dir.left && !P.left) { this.move(-1, 0); }
            if (dir.right && !P.right) { this.move(1, 0); }
            if (dir.a && !P.a) { this.pick(); }
            this.padPrev = dir;
        }
        this.draw();
    }

    draw ()
    {
        const g = this.g;
        g.clear();
        const t = this.scene.time.now / 1000;
        this.items.forEach((it, i) =>
        {
            const f = i === this.focus && !it.disabled;
            const col = it.color ?? 0x9aa1ad;
            g.fillStyle(0x0d0e11, 0.92);
            g.fillRoundedRect(it.x, it.y, it.w, it.h, 10);
            g.fillStyle(col, it.disabled ? 0.04 : f ? 0.2 : 0.09);
            g.fillRoundedRect(it.x, it.y, it.w, it.h, 10);
            g.lineStyle(f ? 3 : 1.5, col, it.disabled ? 0.25 : f ? 0.75 + 0.25 * Math.sin(t * 6) : 0.55);
            g.strokeRoundedRect(it.x, it.y, it.w, it.h, 10);
            if (it.shape) { drawShape(g, it.shape, it.x + it.w - 26, it.y + 24, 11, col, it.disabled ? 0.3 : 0.9); }
            it._t.setAlpha(it.disabled ? 0.4 : 1);
            it._b.setAlpha(it.disabled ? 0.4 : 1);
        });
    }
}

// Saint shapes double as a colorblind-safe pattern (doc: Tinting).
export function drawShape (g, shape, x, y, r, color, a = 1)
{
    g.fillStyle(color, a);
    g.lineStyle(2, color, a);
    if (shape === 'sun')
    {
        g.fillCircle(x, y, r * 0.55);
        for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4; g.lineBetween(x + Math.cos(an) * r * 0.75, y + Math.sin(an) * r * 0.75, x + Math.cos(an) * r * 1.15, y + Math.sin(an) * r * 1.15); }
    }
    else if (shape === 'bell')
    {
        g.fillTriangle(x, y - r, x - r * 0.85, y + r * 0.6, x + r * 0.85, y + r * 0.6);
        g.fillCircle(x, y + r * 0.85, r * 0.25);
    }
    else if (shape === 'roundel')
    {
        g.strokeCircle(x, y, r * 0.9);
        g.fillCircle(x, y, r * 0.4);
    }
    else if (shape === 'elite')
    {
        g.fillTriangle(x, y - r, x + r, y, x, y + r);
        g.fillTriangle(x, y - r, x - r, y, x, y + r);
        g.fillStyle(0x0d0e11, 1);
        g.fillCircle(x, y, r * 0.35);
    }
    else if (shape === 'shop')
    {
        g.strokeRect(x - r * 0.8, y - r * 0.5, r * 1.6, r * 1.2);
        g.lineBetween(x - r * 0.4, y - r * 0.5, x - r * 0.2, y - r);
        g.lineBetween(x + r * 0.4, y - r * 0.5, x + r * 0.2, y - r);
    }
    else if (shape === 'rest')
    {
        g.fillRect(x - r * 0.15, y - r * 0.3, r * 0.3, r * 1.1);
        g.fillTriangle(x, y - r, x - r * 0.3, y - r * 0.35, x + r * 0.3, y - r * 0.35);
    }
    else if (shape === 'event')
    {
        g.strokeCircle(x, y, r * 0.9);
        g.fillCircle(x, y + r * 0.45, r * 0.15);
        g.fillRect(x - r * 0.1, y - r * 0.5, r * 0.2, r * 0.7);
    }
    else if (shape === 'boss')
    {
        g.fillTriangle(x, y - r * 1.2, x - r * 1.1, y + r * 0.7, x + r * 1.1, y + r * 0.7);
        g.fillStyle(0x0d0e11, 1);
        g.fillTriangle(x, y - r * 0.2, x - r * 0.3, y + r * 0.5, x + r * 0.3, y + r * 0.5);
    }
    else { g.fillCircle(x, y, r * 0.6); }
}

export function bar (g, x, y, w, h, k, color, alpha = 1)
{
    g.fillStyle(0x000000, 0.55);
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle(color, alpha);
    g.fillRect(x, y, w * Math.max(0, Math.min(1, k)), h);
}

export function fmtTime (s)
{
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${r.toString().padStart(2, '0')}`;
}
