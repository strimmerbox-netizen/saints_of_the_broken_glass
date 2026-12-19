// Plays one fight from the run: reads input, steps the shared simulation and draws it.
import Phaser from 'phaser';
import { Fight, STEP, shieldSeg } from '../sim/fight.js';
import { W, H, WALL, PLAYER, LIGHT, ENEMIES, ARENAS, SAINTS, PANES, ROUNDELS, TOOLS, clockLevel } from '../sim/data.js';
import { traceBeam } from '../beam.js';
import * as R from '../sim/run.js';
import { LIT, Lit, preloadLit } from './lit.js';
import { PAINTED, Room, ZOOM, paintedPick, preloadRoom } from './room.js';
import { fitScene, px, py } from './res.js';
import { Menu, sfxOf, bar, fmtTime, drawShape, FONT, UI_FONT, INK, DIM } from './ui.js';

const C = {
    bg: 0x16171b, floor: 0x1f2127, stone: 0x3d4048, stoneEdge: 0x5a5e68, lead: 0x6f7a90, pew: 0x3a3430,
    shaft: 0xffd98a, player: 0x9aa1ad, playerLit: 0xffe7a8, beamCore: 0xfff6d8, beamGlow: 0xffd27a,
    shardling: 0x9fb0c4, hollow: 0x4d535e, hollowEdge: 0x7d8594, hands: 0xc8bfa8, litter: 0xd6e6ff, mote: 0xffe08a,
    bolt: 0xc9d3de, warn: 0xb9c2cf, flash: 0xffffff, smoke: 0x8a8f99, throat: 0xd8742c, bronze: 0x8a6a40,
    rope: 0x8a3d2a, dark: 0x1a1022, fire: 0x9a4a2a, thorn: 0x4a5a44, wraith: 0x6a7488
};
const SETTINGS_KEY = 'sobg-settings';

export class FightScene extends Phaser.Scene
{
    constructor () { super('Fight'); }

    preload () { preloadLit(this); if (PAINTED) { preloadRoom(this, ARENAS.painted); preloadRoom(this, ARENAS.paintedNave); } }

    create ()
    {
        fitScene(this);
        this.run = this.registry.get('run');
        this.sfx = sfxOf(this);
        this.settings = Object.assign({ shake: true, muted: false, assist: true }, loadSettings());
        this.sfx.setMuted(this.settings.muted);
        this.hitStop = 0;
        this.acc = 0;
        this.particles = [];
        this.paused = false;
        this.endT = -1;
        this.left = false;
        this.reward = null;
        this.pauseMenu = null;
        this.padAim = undefined;
        this.exitMode = false;
        this.exitGlow = null;
        const opts = R.fightOptions(this.run, (name, d) => this.onFx(name, d));
        // Painted room test: every fight but the boss happens in a painted room.
        if (PAINTED && opts.kind !== 'boss') { opts.arena = paintedPick(this.run); }
        this.f = new Fight(opts);
        this.arena = ARENAS[this.f.arenaId];

        this.gStatic = this.add.graphics();
        this.gDyn = this.add.graphics().setDepth(2);
        this.gHud = this.add.graphics().setDepth(10);
        this.room = this.arena.art ? new Room(this, this.arena) : null;
        if (!this.room) { this.drawStatic(); }
        this.lit = LIT ? new Lit(this, this.room) : null;
        this.litDt = 0;

        const font = { fontFamily: UI_FONT, fontSize: '15px', color: '#c9ced8' };
        this.txtTop = this.add.text(W / 2, 8, '', { ...font, fontSize: '16px', align: 'center' }).setOrigin(0.5, 0).setDepth(11);
        this.txtPips = this.add.text(16, 70, '', { ...font, fontSize: '13px', color: DIM }).setDepth(11);
        this.txtHelp = this.add.text(16, H - 10, '', { ...font, fontSize: '13px', color: '#7d838f' }).setOrigin(0, 1).setDepth(11);
        this.txtLine = this.add.text(W / 2, H - 84, '', { fontFamily: FONT, fontSize: '20px', color: INK, align: 'center', fontStyle: 'italic' }).setOrigin(0.5).setDepth(11);
        this.txtBig = this.add.text(W / 2, H / 2 - 40, '', { fontFamily: FONT, fontSize: '40px', color: INK, align: 'center' }).setOrigin(0.5).setDepth(21);
        this.txtBoss = this.add.text(W / 2, H - 34, '', { ...font, fontSize: '13px' }).setOrigin(0.5, 1).setDepth(11);

        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,E,Q,P,ESC,K,M,F1');
        this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT,F1');
        this.input.mouse.disableContextMenu();
        this.input.addPointer(3);
        this.touch = { stick: null, aim: null, lastAim: -Math.PI / 2 };
        this.input.on('pointerdown', (p) =>
        {
            this.sfx.unlock();
            if (p.wasTouch) { this.registry.set('touch', true); this.touchDown(p); return; }
            if (p.rightButtonDown()) { this.flarePress = true; }
        });
        this.input.on('pointermove', (p) => { if (p.wasTouch) { this.touchMove(p); } });
        this.input.on('pointerup', (p) => this.touchUp(p));
        this.input.on('pointerupoutside', (p) => this.touchUp(p));
        this.padPrev = {};
        this.dashPress = false;
        this.flarePress = false;
        this.updateHelp();
        this.events.once('shutdown', () => { this.sfx.setHum(false); if (this.pauseMenu) { this.pauseMenu.destroy(); } });
    }

    // ------------------------------------------------------------------ input

    // Touch: left half moves (floating stick), right half aims and fires while you drag,
    // with big Dash and Flare buttons under the right thumb and a pause button top right.
    buttons ()
    {
        return [
            { id: 'dash', x: W - 105, y: H - 175, r: 64, label: 'DASH' },
            { id: 'flare', x: W - 245, y: H - 88, r: 56, label: 'FLARE' },
            { id: 'pause', x: W - 46, y: 46, r: 32, label: 'II' }
        ];
    }

    touchDown (ptr)
    {
        const p = { id: ptr.id, x: px(ptr), y: py(ptr) };
        const T = this.touch;
        this.updateHelp();
        if (this.paused || (this.f.over && !this.exitMode)) { return; }
        for (const b of this.buttons())
        {
            if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 12)
            {
                if (b.id === 'dash') { this.dashPress = true; }
                else if (b.id === 'flare') { this.flarePress = true; }
                else { this.togglePause(); }
                return;
            }
        }
        if (p.x < W / 2 && !T.stick) { T.stick = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y }; }
        else if (p.x >= W / 2 && !T.aim) { T.aim = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y }; }
    }

    touchMove (ptr)
    {
        const p = { id: ptr.id, x: px(ptr), y: py(ptr) };
        const T = this.touch;
        if (T.stick && T.stick.id === p.id) { T.stick.x = p.x; T.stick.y = p.y; }
        if (T.aim && T.aim.id === p.id) { T.aim.x = p.x; T.aim.y = p.y; }
    }

    touchUp (p)
    {
        const T = this.touch;
        if (T.stick && T.stick.id === p.id) { T.stick = null; }
        if (T.aim && T.aim.id === p.id) { T.aim = null; }
    }

    isTouch () { return !!this.registry.get('touch'); }

    updateHelp ()
    {
        this.txtHelp.setText(this.isTouch()
            ? ''
            : 'WASD move · Space/Shift dash · hold left mouse: beam · right mouse/E: Flare · P/Esc pause · Gamepad: sticks, RT beam, A dash, B/LB Flare, Start pause');
    }

    readInput ()
    {
        const k = this.keys;
        const p = this.f.player;
        let mx = 0;
        let my = 0;
        if (k.A.isDown || k.LEFT.isDown) { mx -= 1; }
        if (k.D.isDown || k.RIGHT.isDown) { mx += 1; }
        if (k.W.isDown || k.UP.isDown) { my -= 1; }
        if (k.S.isDown || k.DOWN.isDown) { my += 1; }
        const ptr = this.input.activePointer;
        const T = this.touch;
        let aim;
        let beam = false;
        let assist = 0;
        if (this.isTouch())
        {
            aim = T.lastAim;
            if (T.stick)
            {
                const sx = (T.stick.x - T.stick.ox) / 70;
                const sy = (T.stick.y - T.stick.oy) / 70;
                if (Math.hypot(sx, sy) > 0.12) { mx = sx; my = sy; }
            }
            if (T.aim)
            {
                const ax = T.aim.x - T.aim.ox;
                const ay = T.aim.y - T.aim.oy;
                if (Math.hypot(ax, ay) > 16) { aim = Math.atan2(ay, ax); T.lastAim = aim; beam = true; assist = 0.22; }
            }
        }
        else
        {
            const wp = this.pointerWorld(ptr);
            aim = Math.atan2(wp.y - p.y, wp.x - p.x);
            beam = ptr.leftButtonDown();
        }
        const JD = Phaser.Input.Keyboard.JustDown;
        if (JD(k.SPACE) || JD(k.SHIFT)) { this.dashPress = true; }
        if (JD(k.E) || JD(k.Q)) { this.flarePress = true; }

        const gp = this.input.gamepad;
        const pad = gp && gp.total > 0 ? gp.getPad(0) : null;
        if (pad)
        {
            const ls = pad.leftStick;
            if (Math.hypot(ls.x, ls.y) > 0.2) { mx = ls.x; my = ls.y; }
            const rs = pad.rightStick;
            if (Math.hypot(rs.x, rs.y) > 0.3) { aim = Math.atan2(rs.y, rs.x); this.padAim = aim; assist = 0.14; }
            else if (this.padAim !== undefined && !ptr.isDown) { aim = this.padAim; }
            if (pad.R2 > 0.3) { beam = true; }
            const a = pad.buttons[0] && pad.buttons[0].pressed;
            const b = (pad.buttons[1] && pad.buttons[1].pressed) || (pad.buttons[4] && pad.buttons[4].pressed);
            const st = pad.buttons[9] && pad.buttons[9].pressed;
            if (a && !this.padPrev.a) { this.dashPress = true; }
            if (b && !this.padPrev.b) { this.flarePress = true; }
            if (st && !this.padPrev.st) { this.togglePause(); }
            this.padPrev = { a, b, st };
        }

        // Aim assist for thumbs and sticks: nudge toward an enemy close to the aim line.
        if (assist && this.settings.assist) { aim = this.assistAim(aim, assist); }

        const len = Math.hypot(mx, my);
        if (len > 1) { mx /= len; my /= len; }
        const inp = { mx, my, aim, beam, dash: this.dashPress, flare: this.flarePress };
        return inp;
    }

    assistAim (aim, maxOff)
    {
        const p = this.f.player;
        let best = null;
        let bo = maxOff;
        for (const e of this.f.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d > 750) { continue; }
            let off = Math.atan2(e.y - p.y, e.x - p.x) - aim;
            while (off > Math.PI) { off -= Math.PI * 2; }
            while (off < -Math.PI) { off += Math.PI * 2; }
            const score = Math.abs(off) + d / 6000;
            if (score < bo) { bo = score; best = off; }
        }
        return best === null ? aim : aim + best * 0.8;
    }

    togglePause ()
    {
        if (this.f.over) { return; }
        this.paused = !this.paused;
        if (this.paused)
        {
            const s = this.settings;
            const save = () => saveSettings(s);
            this.pauseMenu = new Menu(this, [
                { x: W / 2 - 200, y: 180, w: 400, h: 64, small: true, title: 'Resume', body: '', color: 0xffd98a, onPick: () => this.togglePause() },
                { x: W / 2 - 200, y: 260, w: 400, h: 64, small: true, title: `Aim assist (touch and gamepad): ${s.assist ? 'on' : 'off'}`, body: '', onPick: (it) => { s.assist = !s.assist; save(); it._t.setText(`Aim assist (touch and gamepad): ${s.assist ? 'on' : 'off'}`); } },
                { x: W / 2 - 200, y: 340, w: 400, h: 64, small: true, title: `Screen shake: ${s.shake ? 'on' : 'off'}`, body: '', onPick: (it) => { s.shake = !s.shake; save(); it._t.setText(`Screen shake: ${s.shake ? 'on' : 'off'}`); } },
                { x: W / 2 - 200, y: 420, w: 400, h: 64, small: true, title: `Sound: ${s.muted ? 'off' : 'on'}`, body: '', onPick: (it) => { s.muted = !s.muted; this.sfx.setMuted(s.muted); save(); it._t.setText(`Sound: ${s.muted ? 'off' : 'on'}`); } },
                { x: W / 2 - 200, y: 520, w: 400, h: 64, small: true, title: 'Give up this run', body: '', color: 0x8a3d2a, onPick: () => { this.run.result = 'shattered'; this.run.lastHitBy = 'giving up'; this.scene.start('Choice', { mode: 'summary' }); } }
            ], { depth: 40 });
            this.pauseMenu.cool = 0.2;
        }
        else if (this.pauseMenu) { this.pauseMenu.destroy(); this.pauseMenu = null; }
    }

    // ------------------------------------------------------------------ loop

    update (time, delta)
    {
        const k = this.keys;
        const JD = Phaser.Input.Keyboard.JustDown;
        if (JD(k.P) || JD(k.ESC)) { this.togglePause(); }
        if (JD(k.F1)) { this.settings.debug = !this.settings.debug; }
        if (this.paused)
        {
            if (this.pauseMenu) { this.pauseMenu.update(delta / 1000); }
            this.sfx.setHum(false);
            this.render();
            return;
        }
        const f = this.f;
        if (!f.over)
        {
            const inp = this.readInput();
            this.acc += Math.min(delta / 1000, 0.1);
            let stepped = false;
            while (this.acc >= STEP)
            {
                if (this.hitStop > 0) { this.hitStop -= STEP; }
                else
                {
                    f.step(STEP, stepped ? { ...inp, dash: false, flare: false } : inp);
                    stepped = true;
                }
                this.acc -= STEP;
                if (f.over) { break; }
            }
            if (stepped) { this.dashPress = false; this.flarePress = false; }
            if (f.over) { this.onEnd(); }
        }
        else if (this.exitMode)
        {
            // Won: the door lights up and Carre walks out through it.
            this.endT -= delta / 1000;
            const inp = this.readInput();
            this.acc += Math.min(delta / 1000, 0.1);
            let stepped = false;
            while (this.acc >= STEP) { f.stroll(STEP, stepped ? { ...inp, dash: false } : inp); stepped = true; this.acc -= STEP; }
            if (stepped) { this.dashPress = false; this.flarePress = false; }
            const ex = this.arena.exit;
            if (Math.hypot(f.player.x - ex.x, f.player.y - ex.y) < 60 && !this.left) { this.leave(); }
        }
        else
        {
            this.endT -= delta / 1000;
            if (this.endT <= 0 && !this.left) { this.leave(); }
        }
        if (!this.f.beamFiring || f.over) { this.sfx.setHum(false); }
        this.updateParticles(delta / 1000);
        this.litDt = delta / 1000;
        this.render();
    }

    onEnd ()
    {
        const f = this.f;
        const run = this.run;
        const jBefore = run.jewels;
        this.reward = R.finishFight(run, f);
        this.endT = 1.6;
        this.sfx.setHum(false);
        if (f.over === 'cleared')
        {
            this.txtBig.setText(f.kind === 'boss' ? 'THE CARILLON FALLS' : `CLEARED  ${fmtTime(f.time)}\n+${run.jewels - jBefore} Jewels`);
        }
        else { this.txtBig.setText('CARRÉ SHATTERED'); }
        if (f.over === 'cleared' && f.kind !== 'boss' && !run.result && this.arena.exit) { this.openExit(); }
    }

    // Light pours out of the painted doorway: a white-hot opening with sharp edges, an orange
    // halo around the frame, and the doorway's shape cast across the floor toward the room.
    openExit ()
    {
        this.exitMode = true;
        const door = this.arena.door;
        const ex = this.arena.exit;
        const parts = [];
        if (door)
        {
            const A = door[0]; const B = door[door.length - 1];          // threshold corners
            const top = Math.min(...door.map(p => p.y));
            const hgt = Math.max(A.y, B.y) - top;
            // Floor patch: the threshold pushed out into the room, widening as it goes.
            const mx = (A.x + B.x) / 2; const my = (A.y + B.y) / 2;
            // Straight out of the doorway into the room. doorDir (set per room) is the way the
            // door's wall faces on screen; without it, square to the traced threshold.
            let dx; let dy;
            const tl = Math.hypot(B.x - A.x, B.y - A.y) || 1;
            if (this.arena.doorDir) { [ dx, dy ] = this.arena.doorDir; }
            else
            {
                dx = -(B.y - A.y) / tl; dy = (B.x - A.x) / tl;
                if (dx * (ex.x - mx) + dy * (ex.y - my) < 0) { dx = -dx; dy = -dy; }
                dx = dx * 0.6; dy = dy * 0.6 + 0.4;
            }
            const l = Math.hypot(dx, dy); dx /= l; dy /= l;
            const reach = hgt * 1.1;
            // The patch starts as wide as the door, square to the light, and both edges flare
            // out by the same amount so it spreads evenly.
            const ux = -dy; const uy = dx;
            const half = tl / 2; const spread = tl * 0.55;
            const P = { x: mx - ux * half, y: my - uy * half }; const Q = { x: mx + ux * half, y: my + uy * half };
            const C = { x: Q.x + dx * reach + ux * spread, y: Q.y + dy * reach + uy * spread };
            const D = { x: P.x + dx * reach - ux * spread, y: P.y + dy * reach - uy * spread };
            const pts = [ ...door, C, D ];
            const pad = 60;
            const x0 = Math.min(...pts.map(p => p.x)) - pad; const y0 = Math.min(...pts.map(p => p.y)) - pad;
            const w = Math.ceil(Math.max(...pts.map(p => p.x)) - x0 + pad); const h = Math.ceil(Math.max(...pts.map(p => p.y)) - y0 + pad);
            const path = (ctx, list) => { ctx.beginPath(); list.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, p.x - x0, p.y - y0)); ctx.closePath(); };
            const key = `door_${this.arena.art}`;
            if (!this.textures.exists(key))
            {
                const tex = this.textures.createCanvas(key, w, h);
                const ctx = tex.getContext();
                // Light cast on the floor, fading away from the threshold.
                const g1 = ctx.createLinearGradient(mx - x0, my - y0, mx + dx * reach - x0, my + dy * reach - y0);
                g1.addColorStop(0, 'rgba(255,200,120,0.85)');
                g1.addColorStop(1, 'rgba(255,150,60,0)');
                ctx.filter = 'blur(6px)'; ctx.fillStyle = g1; path(ctx, [ P, Q, C, D ]); ctx.fill();
                // Orange halo around the frame.
                ctx.filter = 'blur(22px)'; ctx.fillStyle = 'rgba(255,140,40,0.9)'; path(ctx, door); ctx.fill();
                ctx.filter = 'blur(8px)'; ctx.fillStyle = 'rgba(255,170,70,0.9)'; path(ctx, door); ctx.fill();
                // White-hot opening with crisp edges.
                ctx.filter = 'blur(1.5px)';
                const g2 = ctx.createLinearGradient(0, top - y0, 0, hgt + top - y0);
                g2.addColorStop(0, 'rgba(255,236,200,1)'); g2.addColorStop(1, 'rgba(255,252,240,1)');
                ctx.fillStyle = g2; path(ctx, door); ctx.fill();
                tex.refresh();
            }
            parts.push(this.add.image(x0, y0, key).setOrigin(0).setBlendMode(Phaser.BlendModes.ADD).setDepth(1.5));
            // A soft warm wash over the room near the door.
            parts.push(this.add.image(mx + dx * reach * 0.5, my + dy * reach * 0.5, 'glow').setBlendMode(Phaser.BlendModes.ADD)
                .setTint(0xff9a40).setDepth(1.4).setScale(hgt / 30, hgt / 45));
        }
        for (const im of parts)
        {
            const top = im.texture.key === 'glow' ? 0.35 : 1;
            im.setAlpha(0);
            this.tweens.add({ targets: im, alpha: { from: 0, to: top }, duration: 1200, onComplete: () =>
                this.tweens.add({ targets: im, alpha: { from: top, to: top * 0.85 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }) });
        }
        this.exitGlow = parts;
    }

    // While the door is off screen, an arrow at the screen edge points to it.
    drawExitArrow (g)
    {
        const cam = this.cameras.main;
        const d = this.arena.door;
        // Point at the top of the painted doorway, or above the exit spot.
        const tx = d ? d.reduce((a, p) => a + p.x, 0) / d.length : this.arena.exit.x;
        const ty = d ? Math.min(...d.map(p => p.y)) + 70 : this.arena.exit.y - 60;
        const sx = (tx - cam.worldView.x) * ZOOM;
        const sy = (ty - cam.worldView.y) * ZOOM;
        const m = 40;
        const inView = sx > m && sx < W - m && sy > m && sy < H - m;
        const t = this.time.now / 1000;
        const a = 0.55 + 0.35 * Math.sin(t * 4);
        if (inView)
        {
            g.fillStyle(0xffd98a, a);
            g.fillTriangle(sx - 12, sy - 96, sx + 12, sy - 96, sx, sy - 78);
            return;
        }
        const cx = W / 2; const cy = H / 2;
        const ang = Math.atan2(sy - cy, sx - cx);
        const k = Math.min((W / 2 - m) / Math.abs(Math.cos(ang) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(ang) || 1e-6));
        const ax = cx + Math.cos(ang) * k; const ay = cy + Math.sin(ang) * k;
        const c = Math.cos(ang); const sn = Math.sin(ang);
        g.fillStyle(0xffd98a, a);
        g.fillTriangle(ax + c * 16, ay + sn * 16, ax - c * 10 - sn * 13, ay - sn * 10 + c * 13, ax - c * 10 + sn * 13, ay - sn * 10 - c * 13);
    }

    leave ()
    {
        this.left = true;
        const run = this.run;
        if (run.result) { this.scene.start('Choice', { mode: 'summary' }); return; }
        if (!this.reward) { this.scene.start('Map'); return; }
        this.scene.start('Choice', { mode: this.reward.type, reward: this.reward });
    }

    onFx (name, d)
    {
        const s = this.sfx;
        switch (name)
        {
            case 'dash': s.dash(); break;
            case 'shot': s.shot(); break;
            case 'mote': s.mote(); break;
            case 'chime': s.flockChime(); break;
            case 'grasp': s.graspCue(); break;
            case 'hurt': if (this.lit) { const p = this.f.player; this.lit.flash(p.x, p.y, 140, 0xff5a4a, 0.3); } s.hurt(); this.hitStop = Math.max(this.hitStop, 0.08); this.shake(140, 0.006); break;
            case 'flare': if (this.lit) { const p = this.f.player; this.lit.flash(p.x, p.y, 260 + 2 * d.power, 0xffe7a8, 0.45); } s.flare(d.power); if (d.hit) { this.hitStop = Math.max(this.hitStop, 0.06); } this.shake(160, 0.002 + 0.004 * d.power / 100); break;
            case 'toll': if (s.gate('toll', 0.08)) { s.tone(196 * (d.k < 1 ? 1.5 : 1), 0.5, 'sine', 0.16, 180); s.tone(587, 0.35, 'triangle', 0.05); } break;
            case 'impact': if (s.gate('impact', 0.05)) { s.noise(0.1, 700, 0.25); } this.hitStop = Math.max(this.hitStop, 0.03); this.burst(d.x, d.y, 0xff9a3c, 5); if (this.lit) { this.lit.flash(d.x, d.y, 90, 0xff9a3c); } break;
            case 'spit': if (s.gate('spit', 0.1)) { s.noise(0.15, 500, 0.15); } break;
            case 'censer': if (s.gate('censer', 0.2)) { s.noise(0.4, 300, 0.1); } break;
            case 'charge': if (s.gate('charge', 0.2)) { s.tone(140, 0.3, 'sawtooth', 0.07, 90); } break;
            case 'teleport': s.tone(900, 0.25, 'sine', 0.08, 300); break;
            case 'slam': s.noise(0.4, 200, 0.35); this.shake(220, 0.006); break;
            case 'bell': s.tone(110, 1.2, 'sine', 0.25, 104); s.tone(330, 0.8, 'triangle', 0.06); this.shake(160, 0.003); break;
            case 'heal': s.tone(784, 0.25, 'sine', 0.12, 1046); break;
            case 'glassfall': s.shatter(); break;
            case 'crack': s.crack(); break;
            case 'hum': s.setHum(d.level > 0, d.level); break;
            case 'clear': s.clear(); break;
            case 'kill': this.onKill(d.e); break;
        }
    }

    onKill (e)
    {
        const big = e.r > 14;
        const col = e.mat === 'glass' ? (e.type === 'hollow' ? C.hollowEdge : C.shardling) : e.mat === 'lead' ? C.lead : C.stoneEdge;
        this.burst(e.x, e.y, col, big ? 12 : 6, e.killDx, e.killDy, big ? 7 : 4);
        if (this.lit) { this.lit.flash(e.x, e.y, big ? 200 : 110, 0xfff1d0, big ? 0.35 : 0.22); this.burst(e.x, e.y, 0xfff1c1, big ? 10 : 5, e.killDx, e.killDy, 3); }
        if (big) { this.sfx.crack(); this.hitStop = Math.max(this.hitStop, 0.025); }
        else { this.sfx.shatter(); }
        if (e.boss) { this.shake(500, 0.006); this.burst(e.x, e.y, 0xffd27a, 40); }
    }

    burst (x, y, color, n, dx = 0, dy = 0, len = 4)
    {
        for (let i = 0; i < n; i++)
        {
            const a = Math.random() * Math.PI * 2;
            const sp = 60 + Math.random() * 200;
            this.particles.push({ x, y, vx: Math.cos(a) * sp + dx * 120, vy: Math.sin(a) * sp + dy * 120, a: Math.random() * 3, t: 0.3 + Math.random() * 0.3, total: 0.6, len, color });
        }
    }

    updateParticles (dt)
    {
        for (let i = this.particles.length - 1; i >= 0; i--)
        {
            const q = this.particles[i];
            q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.9; q.vy *= 0.9; q.a += 8 * dt;
            if (q.t <= 0) { this.particles.splice(i, 1); }
        }
    }

    shake (ms, intensity)
    {
        if (this.settings.shake) { this.cameras.main.shake(ms, Math.min(intensity, 0.006)); }
    }

    // ------------------------------------------------------------------ drawing

    drawStatic ()
    {
        const g = this.gStatic;
        const f = this.f;
        g.fillStyle(LIT ? 0x0a0a0d : C.bg, 1);
        g.fillRect(0, 0, W, H);
        g.lineStyle(1, LIT ? 0x16171c : C.floor, 1);
        for (let x = WALL; x < W - WALL; x += 40) { g.lineBetween(x, WALL, x, H - WALL); }
        for (let y = WALL; y < H - WALL; y += 40) { g.lineBetween(WALL, y, W - WALL, y); }
        if (this.f.arenaId === 'belfry')
        {
            g.lineStyle(2, C.floor, 1);
            for (let r = 160; r < 420; r += 50) { g.strokeEllipse(W / 2, H / 2, r * 2.2, r * 1.6); }
        }
        g.fillStyle(C.stone, 1);
        g.fillRect(0, 0, W, WALL); g.fillRect(0, H - WALL, W, WALL); g.fillRect(0, 0, WALL, H); g.fillRect(W - WALL, 0, WALL, H);
        g.lineStyle(2, C.stoneEdge, 1);
        g.strokeRect(WALL, WALL, W - WALL * 2, H - WALL * 2);
        for (const p of f.pews)
        {
            g.fillStyle(C.pew, 1);
            g.fillRect(p.x, p.y, p.w, p.h);
            g.lineStyle(1, C.stoneEdge, 0.8);
            g.strokeRect(p.x, p.y, p.w, p.h);
        }
        for (const c of f.pillars)
        {
            g.fillStyle(C.stone, 1); g.fillCircle(c.x, c.y, c.r);
            g.lineStyle(2, C.stoneEdge, 1); g.strokeCircle(c.x, c.y, c.r);
        }
        for (const w of f.walls)
        {
            if (w.mat !== 'lead') { continue; }
            g.lineStyle(7, C.lead, 1); g.lineBetween(w.ax, w.ay, w.bx, w.by);
            g.lineStyle(1, 0xb8c2d6, 0.8); g.lineBetween(w.ax, w.ay, w.bx, w.by);
        }
    }

    render ()
    {
        const g = this.gDyn;
        const f = this.f;
        const p = f.player;
        const t = f.time;
        g.clear();

        for (const s of f.shafts)
        {
            const lit = s.dousedT <= 0;
            const col = s.lens ? 0xfff3c0 : C.shaft;
            // The painting already shows the window light; a doused shaft just goes dark.
            if (this.room) { if (!lit) { g.fillStyle(0x05050a, 0.55); g.fillEllipse(s.x + s.w / 2, s.y + s.h / 2, s.w * 1.3, s.h * 1.5); } continue; }
            g.fillStyle(col, lit ? (s.lens ? 0.16 : 0.1) : 0.02);
            g.fillRect(s.x, s.y, s.w, s.h);
            g.lineStyle(1, col, lit ? 0.4 : 0.12);
            g.strokeRect(s.x, s.y, s.w, s.h);
            if (lit)
            {
                g.lineStyle(s.lens ? 6 : 10, col, 0.05);
                for (let k = -s.h; k < s.w; k += s.lens ? 16 : 26)
                {
                    const x1 = s.x + Math.max(0, k);
                    const y1 = s.y + Math.max(0, -k);
                    const len = Math.min(s.w - Math.max(0, k), s.h - Math.max(0, -k));
                    g.lineBetween(x1, y1, x1 + len, y1 + len);
                }
            }
        }
        const here = f.inShaft(p.x, p.y);
        if (here && !f.beamFiring && !this.room) { g.fillStyle(C.shaft, 0.08 + 0.04 * Math.sin(t * 8)); g.fillRect(here.x, here.y, here.w, here.h); }

        for (const z of f.zones)
        {
            if (z.kind === 'thorns')
            {
                g.fillStyle(C.thorn, 0.35); g.fillCircle(z.x, z.y, z.r);
                g.lineStyle(2, 0x7a8a6a, 0.5);
                for (let i = 0; i < 10; i++) { const a = i * 0.63; g.lineBetween(z.x + Math.cos(a) * z.r * 0.3, z.y + Math.sin(a) * z.r * 0.3, z.x + Math.cos(a + 0.5) * z.r * 0.9, z.y + Math.sin(a + 0.5) * z.r * 0.9); }
            }
            else if (z.kind === 'fire') { g.fillStyle(C.fire, 0.3 + 0.08 * Math.sin(t * 9 + z.x)); g.fillCircle(z.x, z.y, z.r); g.lineStyle(2, 0xc0602a, 0.6); g.strokeCircle(z.x, z.y, z.r); }
            else if (z.kind === 'dark') { g.fillStyle(C.dark, 0.7 * Math.min(1, z.life)); g.fillCircle(z.x, z.y, z.r); g.lineStyle(1, 0x50406a, 0.6); g.strokeCircle(z.x, z.y, z.r); }
            else if (z.kind === 'pit') { g.fillStyle(0x050506, 0.9); g.fillCircle(z.x, z.y, z.r); g.lineStyle(2, 0x5a5e68, 0.8); g.strokeCircle(z.x, z.y, z.r); }
            else if (z.kind === 'mark')
            {
                const k = 1 - z.life / z.t;
                g.lineStyle(2, C.warn, 0.3 + 0.6 * k); g.strokeCircle(z.x, z.y, z.r);
                g.fillStyle(C.warn, 0.08 + 0.2 * k); g.fillCircle(z.x, z.y, z.r * k);
            }
        }

        for (const w of f.warnings)
        {
            const k = 1 - w.t / w.total;
            const rr = (w.type === 'shardling' ? 34 : 70) * (1.2 - 0.5 * k);
            if (w.type === 'leadspout') { continue; }
            g.lineStyle(2, C.warn, 0.25 + 0.5 * k); g.strokeCircle(w.x, w.y, rr);
            g.fillStyle(C.warn, 0.08 + 0.12 * k); g.fillCircle(w.x, w.y, rr);
        }

        for (const l of f.litter)
        {
            const a = Math.min(1, l.life / 0.6);
            g.lineStyle(3, C.litter, 0.55 * a); g.lineBetween(l.ax, l.ay, l.bx, l.by);
            g.lineStyle(1, 0xffffff, 0.6 * a * (0.5 + 0.5 * Math.sin(t * 6 + l.ax * 0.05))); g.lineBetween(l.ax, l.ay, l.bx, l.by);
        }
        for (const m of f.motes)
        {
            const a = Math.min(1, m.life);
            g.fillStyle(C.mote, 0.25 * a); g.fillCircle(m.x, m.y, m.big ? 9 : 6);
            g.fillStyle(C.mote, a); g.fillCircle(m.x, m.y, m.big ? 4 : 2.5);
        }
        for (const c of f.pickups)
        {
            g.fillStyle(0xe8e2d4, 1); g.fillRect(c.x - 3, c.y - 4, 6, 12);
            g.fillStyle(0xffe08a, 0.8 + 0.2 * Math.sin(t * 12)); g.fillTriangle(c.x, c.y - 14, c.x - 4, c.y - 5, c.x + 4, c.y - 5);
        }
        for (const b of f.bells)
        {
            const col = SAINTS.cendre.color;
            g.fillStyle(col, 0.85); g.fillTriangle(b.x, b.y - 22, b.x - 18, b.y + 12, b.x + 18, b.y + 12);
            g.fillStyle(col, 1); g.fillCircle(b.x, b.y + 15, 4);
        }

        for (const e of f.enemies) { this.drawEnemy(g, e, t); }

        for (const h of f.hostile)
        {
            if (h.kind === 'glob')
            {
                const k = h.t / h.total;
                g.lineStyle(2, C.throat, 0.3 + 0.5 * k); g.strokeCircle(h.tx, h.ty, h.r);
                const arc = Math.sin(k * Math.PI) * 60;
                g.fillStyle(C.lead, 1); g.fillCircle(h.x, h.y - arc, 6);
                g.fillStyle(C.throat, 0.9); g.fillCircle(h.x, h.y - arc, 3);
            }
            else { g.fillStyle(0x3a2a50, 1); g.fillCircle(h.x, h.y, h.r); g.lineStyle(2, 0x7a6a9a, 0.8); g.strokeCircle(h.x, h.y, h.r); }
        }
        for (const w of f.waves)
        {
            g.lineStyle(w.band, C.bronze, 0.35); g.strokeCircle(w.x, w.y, w.r);
            g.lineStyle(2, 0xd0b080, 0.8); g.strokeCircle(w.x, w.y, w.r);
        }

        for (const b of f.shots) { g.lineStyle(2, C.bolt, 1); g.lineBetween(b.x - b.dx * 10, b.y - b.dy * 10, b.x, b.y); }
        if (f.embers) { for (const em of f.embers) { g.fillStyle(0xff9a3c, 0.3); g.fillCircle(em.x, em.y, 9); g.fillStyle(0xffc070, 1); g.fillCircle(em.x, em.y, 4); } }

        for (const q of this.particles)
        {
            const a = q.t / q.total;
            g.lineStyle(2, q.color, a);
            g.lineBetween(q.x - Math.cos(q.a) * q.len, q.y - Math.sin(q.a) * q.len, q.x + Math.cos(q.a) * q.len, q.y + Math.sin(q.a) * q.len);
        }

        const beamPane = this.run.slots.beam;
        const beamCol = beamPane ? SAINTS[PANES[beamPane].saint].color : C.beamGlow;
        if (!f.beamFiring && !f.over)
        {
            const tr = traceBeam(f.beamWorld(), p.x, p.y, p.aim, LIGHT.beam);
            const pts = tr.points.slice(0, 3);
            g.lineStyle(1, beamCol, 0.3);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
        }
        if (f.beamTrace)
        {
            const pts = f.beamTrace.points;
            const pulse = beamPane === 'bronzePeal' ? 1 + 0.6 * Math.max(0, 1 - p.pulseT * 4) : 1;
            g.lineStyle(12 * pulse, beamCol, 0.13 * (0.85 + 0.15 * Math.sin(t * 50)));
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            g.lineStyle(5, beamCol, 0.45);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            g.lineStyle(2, C.beamCore, 1);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            // The saint's shape rides along the beam, so the tint reads without color too.
            if (beamPane)
            {
                const shape = SAINTS[PANES[beamPane].saint].shape;
                for (let i = 0; i < pts.length - 1; i++)
                {
                    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
                    for (let d = (t * 120) % 70; d < len; d += 70)
                    {
                        const k = d / len;
                        drawShape(g, shape, pts[i].x + (pts[i + 1].x - pts[i].x) * k, pts[i].y + (pts[i + 1].y - pts[i].y) * k, 5, C.beamCore, 0.8);
                    }
                }
            }
        }

        for (const r of f.rings)
        {
            if (r.kind === 'chain')
            {
                g.lineStyle(2, C.mote, r.t / r.total);
                for (let i = 0; i < r.path.length - 1; i++) { g.lineBetween(r.path[i].x, r.path[i].y, r.path[i + 1].x, r.path[i + 1].y); }
                continue;
            }
            const k = 1 - r.t / r.total;
            const rad = r.r * (0.3 + 0.7 * (1 - (1 - k) * (1 - k)));
            const col = r.tone === 'aurel' ? SAINTS.aurel.color : r.tone === 'cendre' ? SAINTS.cendre.color : r.tone === 'wraith' ? C.wraith : r.tone === 'lead' ? C.lead : r.power > 0 ? C.beamGlow : C.warn;
            g.lineStyle(r.tone === 'wraith' ? 2 : 4, col, (r.tone === 'wraith' ? 0.4 : 0.8) * (1 - k)); g.strokeCircle(r.x, r.y, rad);
            if (r.tone !== 'wraith') { g.fillStyle(col, 0.12 * (1 - k)); g.fillCircle(r.x, r.y, rad); }
        }

        if (this.lit)
        {
            this.lit.draw(f, { shaft: C.shaft, maxArdor: LIGHT.maxArdor, beamCol, spark: (x, y, c) => this.burst(x, y, c, 1, 0, 0, 3) }, this.paused ? 0 : this.litDt);
        }
        this.drawPlayer(g, p, t);
        this.drawHud();
        if (this.room) { this.room.update(f, this.paused ? 0 : this.litDt); }

        if (this.settings.debug)
        {
            g.lineStyle(1, 0x00ff99, 0.6);
            for (const e of f.enemies) { g.strokeCircle(e.x, e.y, e.r); }
        }
    }

    drawEnemy (g, e, t)
    {
        const a0 = e.spawnT > 0 ? 1 - e.spawnT / 0.25 : 1;
        const fl = e.flash > 0;
        const D = ENEMIES[e.type];
        switch (e.type)
        {
            case 'shardling':
            {
                const a = Math.atan2(e.vy, e.vx);
                const r = e.r + 2;
                g.fillStyle(fl ? C.flash : C.shardling, 0.9 * a0);
                g.fillTriangle(e.x + Math.cos(a) * r * 1.3, e.y + Math.sin(a) * r * 1.3, e.x + Math.cos(a + 2.4) * r, e.y + Math.sin(a + 2.4) * r, e.x + Math.cos(a - 2.4) * r, e.y + Math.sin(a - 2.4) * r);
                break;
            }
            case 'hollow':
            {
                g.fillStyle(fl ? C.flash : C.hollow, 0.95 * a0); g.fillCircle(e.x, e.y, e.r);
                g.lineStyle(2, C.hollowEdge, a0); g.strokeCircle(e.x, e.y, e.r);
                const lift = e.state === 'windup' ? 1 - e.stateT / D.windup : 0;
                const hy = e.y - 4 - Math.min(1, lift) * 16;
                g.fillStyle(C.hands, 0.5 + 0.5 * Math.min(1, lift));
                g.fillCircle(e.x - 11 - lift * 3, hy, 4 + lift * 2); g.fillCircle(e.x + 11 + lift * 3, hy, 4 + lift * 2);
                if (lift > 0) { g.lineStyle(2, C.hands, 0.25 + 0.45 * Math.min(1, lift)); g.strokeCircle(e.x, e.y, D.grabReach); }
                break;
            }
            case 'leadspout':
            {
                g.fillStyle(fl ? C.flash : C.lead, a0);
                g.fillRect(e.x - 14, e.y - 12, 28, 24);
                g.fillStyle(0x2a2d34, 1); g.fillTriangle(e.x - 14, e.y - 12, e.x - 4, e.y - 20, e.x - 2, e.y - 12); g.fillTriangle(e.x + 14, e.y - 12, e.x + 4, e.y - 20, e.x + 2, e.y - 12);
                const glow = e.state === 'windup' ? 1 - e.stateT / D.windup : 0;
                g.fillStyle(C.throat, 0.2 + 0.8 * Math.min(1, glow)); g.fillCircle(e.x, e.y + 3, 4 + 4 * Math.min(1, glow));
                break;
            }
            case 'censer':
            {
                if (e.state === 'windup')
                {
                    const k = 1 - e.stateT / (D.windup * 1.5);
                    g.lineStyle(10, C.smoke, 0.12 + 0.25 * k);
                    g.lineBetween(e.x, e.y, e.x + Math.cos(e.facing) * 300, e.y + Math.sin(e.facing) * 300);
                }
                g.fillStyle(fl ? C.flash : 0x6a6458, a0);
                g.fillTriangle(e.x, e.y - e.r - 4, e.x - e.r, e.y + e.r, e.x + e.r, e.y + e.r);
                const sw = e.state === 'charge' ? e.facing : t * 4 + e.id;
                g.lineStyle(1, 0x9a9488, 0.8); g.lineBetween(e.x, e.y, e.x + Math.cos(sw) * 24, e.y + Math.sin(sw) * 24);
                g.fillStyle(0xb06a3a, 0.9); g.fillCircle(e.x + Math.cos(sw) * 24, e.y + Math.sin(sw) * 24, 5);
                break;
            }
            case 'effigy':
            {
                const fx = Math.cos(e.facing);
                const fy = Math.sin(e.facing);
                g.fillStyle(fl ? C.flash : C.stone, a0);
                g.fillCircle(e.x, e.y, e.r);
                g.lineStyle(2, C.stoneEdge, a0); g.strokeCircle(e.x, e.y, e.r);
                g.fillStyle(C.stoneEdge, a0); g.fillCircle(e.x - fx * 6, e.y - fy * 6, 5);
                const s = shieldSeg(e);
                g.lineStyle(7, C.lead, e.staggerT > 0 ? 0.25 : a0); g.lineBetween(s.ax, s.ay, s.bx, s.by);
                g.lineStyle(1, 0xb8c2d6, e.staggerT > 0 ? 0.2 : 0.8); g.lineBetween(s.ax, s.ay, s.bx, s.by);
                break;
            }
            case 'wraith':
            {
                const bob = Math.sin(t * 3 + e.id) * 4;
                g.fillStyle(fl ? C.flash : C.wraith, 0.75 * a0);
                g.fillEllipse(e.x, e.y + bob, e.r * 1.6, e.r * 2.2);
                g.fillStyle(0x0d0e11, 0.9); g.fillCircle(e.x, e.y - 4 + bob, 3);
                g.lineStyle(1, C.wraith, 0.25); g.strokeCircle(e.x, e.y, D.aura);
                break;
            }
            case 'acolyte':
            {
                const fk = e.state === 'flicker' && Math.floor(t * 18) % 2 === 0;
                g.lineStyle(2, 0x50406a, 0.5); g.strokeCircle(e.x, e.y, D.ring);
                g.fillStyle(0x3a2a50, 0.08); g.fillCircle(e.x, e.y, D.ring);
                g.fillStyle(fl ? C.flash : 0x2a2433, a0);
                g.fillTriangle(e.x, e.y - 30, e.x - 18, e.y + 20, e.x + 18, e.y + 20);
                g.fillStyle(fk ? 0x111111 : 0xe0c070, 1); g.fillCircle(e.x + 16, e.y + 2, 6);
                break;
            }
            case 'fallen':
            {
                g.fillStyle(fl ? C.flash : C.stone, a0);
                g.fillRect(e.x - 26, e.y - 34, 52, 68);
                g.lineStyle(3, C.stoneEdge, a0); g.strokeRect(e.x - 26, e.y - 34, 52, 68);
                if (e.state === 'dust')
                {
                    const k = 1 - e.stateT / D.dust;
                    g.fillStyle(0xb9b0a0, 0.6);
                    for (let i = 0; i < 8; i++) { g.fillCircle(e.x - 30 + i * 9, e.y - 40 + ((t * 120 + i * 13) % 30), 2); }
                    g.lineStyle(2, C.warn, 0.2 + 0.5 * k); g.strokeCircle(e.x, e.y, D.wave * k);
                }
                break;
            }
            case 'carillon':
            {
                if (e.ropes)
                {
                    for (const a of e.ropes)
                    {
                        g.lineStyle(10, C.rope, 0.35); g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 620, e.y + Math.sin(a) * 620);
                        g.lineStyle(3, 0xc0602a, 0.9); g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 620, e.y + Math.sin(a) * 620);
                    }
                }
                g.lineStyle(3, 0x5a5e68, 1); g.lineBetween(e.x, WALL, e.x, e.y - 40);
                const glow = e.state === 'windup' ? 1 - e.stateT / 0.7 : 0;
                if (glow > 0) { g.fillStyle(0xd0b080, 0.15 + 0.3 * glow); g.fillCircle(e.x, e.y, 60 + 20 * glow); }
                g.fillStyle(fl ? C.flash : C.bronze, 1);
                g.fillTriangle(e.x, e.y - 50, e.x - 52, e.y + 38, e.x + 52, e.y + 38);
                g.fillRect(e.x - 52, e.y + 30, 104, 12);
                if (e.phase === 3) { g.lineStyle(3, 0xffd27a, 0.6 + 0.4 * Math.sin(t * 10)); g.lineBetween(e.x - 4, e.y - 30, e.x + 8, e.y); g.lineBetween(e.x + 8, e.y, e.x - 6, e.y + 34); }
                break;
            }
        }
        // Glare: a gold glint over the eyes, plus the spot the enemy is walking to.
        if (e.glareT > 0)
        {
            drawShape(g, 'sun', e.x, e.y - e.r - 10, 5, SAINTS.aurel.color, 0.9);
        }
        if (e.tollT > 0) { g.lineStyle(2, SAINTS.cendre.color, 0.7); g.strokeCircle(e.x, e.y, e.r + 4); }
        if (e.hp < e.maxHp && (e.maxHp >= 40))
        {
            const w = e.elite ? 80 : 28;
            if (!e.boss)
            {
                g.fillStyle(0x000000, 0.5); g.fillRect(e.x - w / 2, e.y + e.r + 6, w, 3);
                g.fillStyle(0xc9ced8, 0.9); g.fillRect(e.x - w / 2, e.y + e.r + 6, w * Math.max(0, e.hp / e.maxHp), 3);
            }
        }
    }

    drawPlayer (g, p, t)
    {
        for (const tr of p.trail) { g.fillStyle(C.player, 0.25 * tr.t / 0.18); diamond(g, tr.x, tr.y, p.r); }
        if (this.lit) { this.drawAim(g, p); return; }
        const blink = p.invuln > 0 && p.dashT <= 0 && Math.floor(t * 20) % 2 === 0;
        const k = p.ardor / LIGHT.maxArdor;
        const crack = 1 - p.integrity / p.maxIntegrity;
        const body = p.hurtFlash > 0 ? 0xff9a8a : lerpColor(C.player, C.playerLit, k);
        if (k > 0) { g.fillStyle(C.playerLit, 0.08 + 0.18 * k); g.fillCircle(p.x, p.y, p.r + 6 + 10 * k); }
        g.fillStyle(body, blink ? 0.35 : 1);
        diamond(g, p.x, p.y, p.r + 2);
        g.lineStyle(2, 0x0b0c0e, 1);
        g.strokePoints([ { x: p.x, y: p.y - p.r - 2 }, { x: p.x + p.r + 2, y: p.y }, { x: p.x, y: p.y + p.r + 2 }, { x: p.x - p.r - 2, y: p.y } ], true);
        // Cracks show health on the body too.
        if (crack > 0.3) { g.lineStyle(1, 0x0b0c0e, 0.8); g.lineBetween(p.x - 6, p.y - 8, p.x + 2, p.y + 1); }
        if (crack > 0.6) { g.lineBetween(p.x + 2, p.y + 1, p.x - 3, p.y + 10); g.lineBetween(p.x + 2, p.y + 1, p.x + 9, p.y - 3); }
        // Panes fused onto the body: beam on the chest, Flare at the halo, dash at the legs, tool at the hands.
        const S = this.run.slots;
        const col = (id) => SAINTS[PANES[id].saint].color;
        if (S.beam) { g.fillStyle(col(S.beam), 1); g.fillCircle(p.x, p.y, 4); }
        if (S.flare) { g.lineStyle(2, col(S.flare), 0.9); g.strokeEllipse(p.x, p.y - p.r - 7, 18, 6); }
        if (S.dash) { g.fillStyle(col(S.dash), 1); g.fillRect(p.x - 3, p.y + p.r - 2, 6, 5); }
        if (S.tool) { g.fillStyle(col(S.tool), 1); g.fillCircle(p.x - p.r - 3, p.y, 3); g.fillCircle(p.x + p.r + 3, p.y, 3); }
        this.drawAim(g, p);
    }

    // With the painted room's zoomed camera, pointer.worldX would be read through the HUD camera.
    pointerWorld (ptr) { return this.room ? this.room.toWorld(ptr.x, ptr.y) : { x: ptr.worldX, y: ptr.worldY }; }

    drawAim (g, p)
    {
        g.lineStyle(2, 0xe8ebf0, 0.8);
        g.lineBetween(p.x + Math.cos(p.aim) * (p.r + 4), p.y + Math.sin(p.aim) * (p.r + 4), p.x + Math.cos(p.aim) * (p.r + 10), p.y + Math.sin(p.aim) * (p.r + 10));
        if (!this.isTouch()) { const ptr = this.input.activePointer; g.lineStyle(1, 0xe8ebf0, 0.6); const wp = this.pointerWorld(ptr); g.strokeCircle(wp.x, wp.y, 7); }
    }

    drawHud ()
    {
        const g = this.gHud;
        const f = this.f;
        const p = f.player;
        const run = this.run;
        g.clear();
        const big = this.isTouch() ? 1.4 : 1;
        bar(g, 16, 16, 240 * big, 12 * big, Math.max(0, p.integrity) / p.maxIntegrity, 0xd5d9e0);
        bar(g, 16, 16 + 18 * big, 70 * big, 6 * big, 1 - p.dashCd / PLAYER.dash.cooldown, 0x9aa1ad);
        bar(g, 16 + 80 * big, 16 + 18 * big, 160 * big, 6 * big, 1 - p.flareCd / LIGHT.flare.cooldown, 0xfff1c1);
        const low = p.ardor < 15 ? 0.6 + 0.4 * Math.sin(f.time * 12) : 1;
        bar(g, 16, 16 + 30 * big, 240 * big, 12 * big, p.ardor / LIGHT.maxArdor, C.beamGlow, low);
        this.txtPips.setY(16 + 48 * big).setFontSize(Math.round(13 * big));

        // Trigger counters show as pips, so nothing is a dice roll.
        const c = run.counters;
        const pips = [];
        if (run.roundels.lantern) { pips.push(`Lantern ${(c.beamHits || 0) % 8}/8`); }
        if (run.roundels.candle) { pips.push(`Candle ${c.kills || 0}/${Math.max(6, 15 - 3 * (run.roundels.candle - 1))}`); }
        if (run.slots.tool === 'bellClapper') { pips.push(`Clapper ${(c.toolHits || 0) % 4}/4`); }
        if (run.panes.includes('traceryHalo')) { pips.push(`Halo ${p.haloCd > 0 ? Math.ceil(p.haloCd) + 's' : 'ready'}`); }
        if (run.panes.includes('tollingPulse') && f.beamFiring) { pips.push(`Release ${p.beamHeld >= 1 ? 'now' : '...'}`); }
        this.txtPips.setText(pips.join('   '));

        const lvl = clockLevel(f.clockStart + (f.endTime ?? f.time));
        this.txtTop.setText(`${this.arena.name} · depth ${f.depth}${f.kind === 'elite' ? ' · ELITE' : ''}   ${fmtTime(f.endTime ?? f.time)}\nClock ${fmtTime(f.clockStart + (f.endTime ?? f.time))} · ${lvl.name}${this.paused ? '   PAUSED' : ''}`);

        const boss = f.enemies.find(e => e.boss);
        if (boss)
        {
            bar(g, W / 2 - 250, H - 30, 500, 10, boss.hp / boss.maxHp, C.bronze);
            this.txtBoss.setText(`The Carillon · ${[ '', 'The Hours', 'The Ropes', 'The Crack' ][boss.phase]}`);
        }
        else { this.txtBoss.setText(''); }

        const line = f.lines[f.lines.length - 1];
        this.txtLine.setText(line ? `${SAINTS[line.saint].name}: "${line.text}"` : '').setColor(line ? SAINTS[line.saint].css : INK).setAlpha(line ? Math.min(1, line.t) : 0);

        if (this.isTouch()) { this.drawTouch(g); }
        const banner = !!f.over && !(this.exitMode && this.endT <= 0);
        if (this.paused || banner) { g.fillStyle(0x000000, 0.6); g.fillRect(0, 0, W, H); }
        this.txtBig.setVisible(banner);
        if (this.exitMode && !this.paused) { this.drawExitArrow(g); }
    }

    drawTouch (g)
    {
        const T = this.touch;
        const p = this.f.player;
        for (const b of this.buttons())
        {
            const ready = b.id === 'dash' ? p.dashCd <= 0 : b.id === 'flare' ? p.flareCd <= 0 : true;
            g.fillStyle(0xffffff, ready ? 0.12 : 0.04); g.fillCircle(b.x, b.y, b.r);
            g.lineStyle(3, b.id === 'flare' ? C.beamGlow : 0xd5d9e0, ready ? 0.75 : 0.25); g.strokeCircle(b.x, b.y, b.r);
            if (b.id === 'pause') { g.fillStyle(0xd5d9e0, 0.8); g.fillRect(b.x - 8, b.y - 10, 5, 20); g.fillRect(b.x + 3, b.y - 10, 5, 20); }
            else if (!ready)
            {
                const k = b.id === 'dash' ? 1 - p.dashCd / PLAYER.dash.cooldown : 1 - p.flareCd / LIGHT.flare.cooldown;
                g.lineStyle(5, 0xffffff, 0.5); g.beginPath(); g.arc(b.x, b.y, b.r - 7, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); g.strokePath();
            }
            if (b.id === 'dash') { g.fillStyle(0xd5d9e0, ready ? 0.8 : 0.3); g.fillTriangle(b.x - 14, b.y - 14, b.x + 16, b.y, b.x - 14, b.y + 14); }
            if (b.id === 'flare') { g.lineStyle(3, C.beamGlow, ready ? 0.9 : 0.3); g.strokeCircle(b.x, b.y, 14); g.strokeCircle(b.x, b.y, 24); }
        }
        if (T.stick)
        {
            g.lineStyle(2, 0xffffff, 0.25); g.strokeCircle(T.stick.ox, T.stick.oy, 70);
            const dx = T.stick.x - T.stick.ox;
            const dy = T.stick.y - T.stick.oy;
            const d = Math.hypot(dx, dy);
            const k = d > 70 ? 70 / d : 1;
            g.fillStyle(0xffffff, 0.3); g.fillCircle(T.stick.ox + dx * k, T.stick.oy + dy * k, 26);
        }
        if (T.aim)
        {
            g.lineStyle(2, C.beamGlow, 0.35); g.strokeCircle(T.aim.ox, T.aim.oy, 70);
            const dx = T.aim.x - T.aim.ox;
            const dy = T.aim.y - T.aim.oy;
            const d = Math.hypot(dx, dy);
            const k = d > 70 ? 70 / d : 1;
            g.fillStyle(C.beamGlow, 0.35); g.fillCircle(T.aim.ox + dx * k, T.aim.oy + dy * k, 26);
        }
    }
}

function diamond (g, x, y, r)
{
    g.fillTriangle(x, y - r, x + r, y, x, y + r);
    g.fillTriangle(x, y - r, x - r, y, x, y + r);
}

function lerpColor (a, b, k)
{
    const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
    const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
    return ((ar + (br - ar) * k) << 16) | ((ag + (bg - ag) * k) << 8) | (ab + (bb - ab) * k);
}

function loadSettings ()
{
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; }
    catch (e) { return {}; }
}

function saveSettings (s)
{
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); }
    catch (e) { /* storage may be unavailable */ }
}

export { ROUNDELS, TOOLS };
