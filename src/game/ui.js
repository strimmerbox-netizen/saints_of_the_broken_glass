// Shared UI: a menu of big buttons that works with touch, mouse, keyboard and gamepad,
// plus small drawing helpers. Every screen outside a fight is built from this.
import Phaser from 'phaser';
import { Sfx } from '../audio.js';
import { ElementMusic } from './musicElement.js';
import { MusicPlayer } from './musicPlayer.js';
import { px, py } from './res.js';
import { fxVolume, musicVolume } from './settings.js';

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
    if (!s) { s = new Sfx(); s.setVolume(fxVolume()); scene.game.registry.set('sfx', s); }
    return s;
}

// The music lives in the game registry too, so it carries on across scene changes.
export function musicOf (scene)
{
    let m = scene.game.registry.get('music');
    if (!m)
    {
        // The plain audio player by default; ?music=webaudio for the Web Audio player.
        const webaudio = new URLSearchParams(location.search).get('music');
        const P = webaudio === 'webaudio' || webaudio === 'raw' ? MusicPlayer : ElementMusic;
        m = new P(sfxOf(scene));
        m.setVolume(musicVolume());
        scene.game.registry.set('music', m);
    }
    return m;
}

export function isTouch (scene)
{
    return !!scene.game.registry.get('touch');
}

// Item: { x, y, w, h, title, body, color, disabled, onPick, small, style }
// style 'card' (default): a dark glass pane in a gold lead frame, used for offers and choices.
// style 'list': big small-caps words with no box; the chosen one sits in the Ardor bar's gold
//   pointed frame with an amber jewel, so menus and the fight HUD read as one set of glass.
// style 'row': an option line, label on the left and value on the right. Items with onAdjust
//   take left and right (keys, stick, or a tap on the value side) to change the value.
//   it.slider = () => 0..10 draws ten HUD amber panes instead of a value text.
export class Menu
{
    constructor (scene, items, opts = {})
    {
        this.scene = scene;
        this.items = items;
        this.focus = opts.focus ?? items.findIndex(i => !i.disabled);
        if (this.focus < 0) { this.focus = 0; }
        this.depth = opts.depth || 30;
        this.g = scene.add.graphics().setDepth(this.depth);
        this.texts = [];
        this.images = [];
        this.padPrev = {};
        this.cool = 0.25;
        this.onFocus = opts.onFocus || null;
        const D = this.depth + 1;
        for (const it of items)
        {
            const style = it.style || 'card';
            if (style === 'list')
            {
                const fs = it.size || 34;
                it._t = scene.add.text(it.x + 40, it.y + it.h / 2, it.title || '', { fontFamily: CAPS_FONT, fontSize: fs + 'px', color: INK }).setOrigin(0, 0.5).setDepth(D + 0.2);
                it._t.setShadow(0, 2, '#000000', 6, false, true);
                it._b = scene.add.text(it.x + 40, it.y + it.h - 2, it.body || '', { fontFamily: FONT, fontStyle: 'italic', fontSize: '17px', color: '#d9c9a3' }).setOrigin(0, 0).setDepth(D + 0.2);
                it._b.setShadow(0, 2, '#000000', 4, false, true);
                if (scene.textures.exists('hud_ar_start'))
                {
                    it._frame = [ 'start', 'mid', 'end' ].map(n => scene.add.image(0, 0, `hud_ar_${n}`).setOrigin(0, 0.5).setDepth(D));
                    it._jewel = scene.add.image(0, 0, 'hud_jewel_amber').setDepth(D + 0.1);
                    this.images.push(...it._frame, it._jewel);
                }
            }
            else if (style === 'row')
            {
                it._t = scene.add.text(it.x + 22, it.y + it.h / 2, it.title || '', { fontFamily: FONT, fontSize: (it.size || 22) + 'px', color: INK }).setOrigin(0, 0.5).setDepth(D);
                it._b = scene.add.text(it.x + it.w - 22, it.y + it.h / 2, it.body || '', { fontFamily: FONT, fontSize: (it.size || 22) + 'px', color: '#e8c27a' }).setOrigin(1, 0.5).setDepth(D);
                if (it.slider)
                {
                    it._panes = [];
                    for (let k = 0; k < 10; k++) { const im = scene.add.image(0, 0, 'hud_pane_amber').setDepth(D); it._panes.push(im); this.images.push(im); }
                }
            }
            else
            {
                it._t = scene.add.text(it.x + 14, it.y + 10, it.title || '', { fontFamily: FONT, fontSize: it.small ? '18px' : '22px', color: INK, wordWrap: { width: it.w - 28 } }).setDepth(D);
                it._b = scene.add.text(it.x + 14, it.y + (it.small ? 36 : 44), it.body || '', { fontFamily: UI_FONT, fontSize: it.small ? '14px' : '15px', color: '#c9ced8', wordWrap: { width: it.w - 28 }, lineSpacing: 3 }).setDepth(D);
            }
            this.texts.push(it._t, it._b);
        }
        this.onPointer = (p) =>
        {
            for (let i = 0; i < this.items.length; i++)
            {
                const it = this.items[i];
                if (px(p) >= it.x && px(p) <= it.x + it.w && py(p) >= it.y && py(p) <= it.y + it.h)
                {
                    if (it.disabled) { return; }
                    this.setFocus(i);
                    if (Math.hypot(p.upX - p.downX, p.upY - p.downY) >= 30) { return; }
                    // A tap on a row's value side steps it: right half up, left half down.
                    if (it.onAdjust && it.slider)
                    {
                        const x0 = it.x + it.w - 22 - 10 * 30;
                        if (px(p) >= x0) { this.adjustTo(it, Math.min(10, Math.max(0, Math.round((px(p) - x0) / 30 + 0.5)))); }
                        return;
                    }
                    if (it.onAdjust && !it.onPick) { this.adjust(it, px(p) >= it.x + it.w / 2 ? 1 : -1); return; }
                    this.pick();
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
                if (!it.disabled && px(p) >= it.x && px(p) <= it.x + it.w && py(p) >= it.y && py(p) <= it.y + it.h) { this.setFocus(i, true); }
            }
        };
        scene.input.on('pointerup', this.onPointer);
        scene.input.on('pointermove', this.onMove);
        // Key events, not JustDown: a key object made while the previous screen's Enter was
        // still settling could miss the next press.
        this.keyQ = [];
        this.onKey = (e) => { if (!e.repeat) { this.keyQ.push(e.key); } };
        scene.input.keyboard.on('keydown', this.onKey);
        this.draw();
        if (this.onFocus) { this.onFocus(this.items[this.focus]); }
    }

    destroy ()
    {
        this.scene.input.off('pointerup', this.onPointer);
        this.scene.input.off('pointermove', this.onMove);
        this.scene.input.keyboard.off('keydown', this.onKey);
        this.g.destroy();
        for (const t of this.texts) { t.destroy(); }
        for (const im of this.images) { im.destroy(); }
        this.dead = true;
    }

    setVisible (v)
    {
        this.hidden = !v;
        this.g.setVisible(v);
        for (const t of this.texts) { t.setVisible(v); }
        for (const im of this.images) { im.setVisible(v); }
    }

    setFocus (i, quiet)
    {
        if (i === this.focus) { return; }
        this.focus = i;
        if (!quiet) { sfxOf(this.scene).tone(520, 0.04, 'sine', 0.04); }
        if (this.onFocus) { this.onFocus(this.items[i]); }
    }

    pick ()
    {
        const it = this.items[this.focus];
        if (!it || it.disabled || this.cool > 0 || this.hidden) { return; }
        if (!it.onPick && it.onAdjust) { this.adjust(it, 1, true); return; }
        this.cool = 0.2;
        sfxOf(this.scene).unlock();
        sfxOf(this.scene).tone(660, 0.08, 'triangle', 0.08);
        it.onPick && it.onPick(it);
    }

    adjust (it, d, wrap)
    {
        sfxOf(this.scene).unlock();
        it.onAdjust(it, d, wrap);
        sfxOf(this.scene).tone(d > 0 ? 700 : 560, 0.05, 'triangle', 0.06);
    }

    adjustTo (it, v)
    {
        const cur = it.slider();
        if (v !== cur) { this.adjust(it, v - cur); }
    }

    // Moves focus to the nearest enabled item in a direction.
    move (dx, dy)
    {
        const cur = this.items[this.focus];
        if (!cur || this.hidden) { return; }
        if (dx && cur.onAdjust) { this.adjust(cur, dx); return; }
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
        if (best >= 0) { this.setFocus(best); }
    }

    update (dt)
    {
        if (this.dead) { return; }
        this.cool = Math.max(0, this.cool - dt);
        const q = this.keyQ;
        this.keyQ = [];
        if (this.hidden) { return; }
        for (const key of q)
        {
            const kk = key.length === 1 ? key.toLowerCase() : key;
            if (kk === 'ArrowUp' || kk === 'w') { this.move(0, -1); }
            else if (kk === 'ArrowDown' || kk === 's') { this.move(0, 1); }
            else if (kk === 'ArrowLeft' || kk === 'a') { this.move(-1, 0); }
            else if (kk === 'ArrowRight' || kk === 'd') { this.move(1, 0); }
            else if (kk === 'Enter' || kk === ' ') { this.pick(); }
            else if (kk === 'Escape') { this.escQ = true; }
        }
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

    // B or Esc: true once when pressed (screens use it to go back).
    backPressed ()
    {
        const pad = this.scene.input.gamepad && this.scene.input.gamepad.total > 0 ? this.scene.input.gamepad.getPad(0) : null;
        const b = !!(pad && pad.buttons[1] && pad.buttons[1].pressed);
        const was = this.padPrev.b;
        this.padPrev.b = b;
        const esc = !!this.escQ;
        this.escQ = false;
        return (b && !was) || esc;
    }

    draw ()
    {
        const g = this.g;
        g.clear();
        const t = this.scene.time.now / 1000;
        this.items.forEach((it, i) =>
        {
            const f = i === this.focus && !it.disabled;
            const style = it.style || 'card';
            if (style === 'list') { this.drawList(it, f, t); return; }
            if (style === 'row') { this.drawRow(g, it, f, t); return; }
            const col = it.color ?? 0x9aa1ad;
            glassPane(g, it.x, it.y, it.w, it.h, f, t, it.disabled);
            if (!it.disabled) { g.fillStyle(col, f ? 0.16 : 0.07); g.fillRect(it.x + 5, it.y + 5, it.w - 10, it.h - 10); }
            if (it.shape) { drawShape(g, it.shape, it.x + it.w - 26, it.y + 24, 11, col, it.disabled ? 0.3 : 0.9); }
            it._t.setAlpha(it.disabled ? 0.4 : 1);
            it._b.setAlpha(it.disabled ? 0.4 : 1);
        });
    }

    drawList (it, f, t)
    {
        it._t.setColor(it.disabled ? '#5c6270' : f ? (it.inkOn || '#fff3d6') : (it.ink || '#a7adb8'));
        it._t.setShadow(0, 2, f ? '#c88a2a' : '#000000', f ? 14 : 6, false, true);
        if (!it._frame) { return; }
        const h = it.h * 0.95;
        const k = h / 106;
        const [ s, m, e ] = it._frame;
        const midW = Math.max(10, it.w - (103 + 116) * k);
        s.setPosition(it.x, it.y + it.h / 2).setScale(k);
        m.setPosition(it.x + 103 * k - 1, it.y + it.h / 2).setDisplaySize(midW + 2, h);
        e.setPosition(it.x + 103 * k + midW, it.y + it.h / 2).setScale(k);
        const a = f ? 0.85 + 0.15 * Math.sin(t * 3) : 0;
        for (const im of it._frame) { im.setAlpha(a).setVisible(!this.hidden && f); }
        it._jewel.setPosition(it.x + 6, it.y + it.h / 2).setDisplaySize(h * 0.5, h * 0.5).setVisible(!this.hidden && f);
    }

    drawRow (g, it, f, t)
    {
        if (f)
        {
            g.fillGradientStyle(0xffbe5a, 0xffbe5a, 0xffbe5a, 0xffbe5a, 0.22, 0.0, 0.22, 0.0);
            g.fillRect(it.x, it.y + 2, it.w, it.h - 4);
            g.fillStyle(0xe8c27a, 0.8 + 0.2 * Math.sin(t * 4));
            g.fillRect(it.x, it.y + 2, 3, it.h - 4);
        }
        it._t.setColor(it.disabled ? '#5c6270' : f ? '#fff3d6' : INK);
        if (it.value) { it._b.setText(it.value()); }
        if (it._panes)
        {
            const n = it.slider();
            const sz = 27;
            const x0 = it.x + it.w - 22 - 10 * (sz + 3);
            it._panes.forEach((im, k) =>
            {
                im.setTexture(k < n ? 'hud_pane_amber' : 'hud_pane_amber_dark').setDisplaySize(sz, sz)
                    .setPosition(x0 + k * (sz + 3) + sz / 2, it.y + it.h / 2).setAlpha(k < n ? 1 : 0.7).setVisible(!this.hidden);
            });
        }
    }
}

// A pane of dark glass in a gold lead frame (the HUD's gold), glowing amber when chosen.
export function glassPane (g, x, y, w, h, on = false, t = 0, dim = false)
{
    if (on)
    {
        for (let k = 3; k >= 1; k--) { g.fillStyle(0xffbe5a, 0.05 + 0.02 * Math.sin(t * 3)); g.fillRoundedRect(x - k * 5, y - k * 5, w + k * 10, h + k * 10, 8 + k * 4); }
    }
    g.fillStyle(0x15171d, 0.94);
    g.fillRoundedRect(x, y, w, h, 6);
    g.fillGradientStyle(0x3a4050, 0x3a4050, 0x15171d, 0x15171d, 0.35, 0.35, 0, 0);
    g.fillRect(x + 5, y + 5, w - 10, Math.min(h * 0.5, 120));
    g.lineStyle(5, 0x1c160d, 1);
    g.strokeRoundedRect(x, y, w, h, 6);
    g.lineStyle(2.5, on ? 0xf0cc84 : 0xa98a4a, dim ? 0.4 : 1);
    g.strokeRoundedRect(x + 1, y + 1, w - 2, h - 2, 6);
    g.lineStyle(1, 0x2a2216, 1);
    g.strokeRoundedRect(x + 5, y + 5, w - 10, h - 10, 4);
    if (on) { g.fillStyle(0xffb450, 0.08); g.fillRoundedRect(x + 5, y + 5, w - 10, h - 10, 4); }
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
