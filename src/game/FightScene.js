// Plays one fight from the run: reads input, steps the shared simulation and draws it.
import { FLOAT_LENS, NEAR, along, leavesOpen, lensDepth, lensSpan, ringRound } from './focus.js';
import { traceBeam } from '../beam.js';
import { LensArt, preloadLenses } from './lensArt.js';
import Phaser from 'phaser';
import { Fight, STEP, shieldSeg } from '../sim/fight.js';
import { W, H, WALL, PLAYER, LIGHT, ENEMIES, ARENAS, SAINTS, PANES, ROUNDELS, TOOLS, LENSES, clockLevel } from '../sim/data.js';
import * as R from '../sim/run.js';
import { practiceRun } from '../sim/practice.js';
import { LIT, Lit, preloadLit } from './lit.js';
import { BEND, MIRRORS, STEADY, FINER, PUSH, START, Room, zoomOf, roomFor, preloadRooms } from './room.js';
import { fitScene, px, py, askAgain, loadBar } from './res.js';
import { Menu, glassPane, sfxOf, musicOf, bar, fmtTime, drawShape, FONT, UI_FONT, TITLE_FONT, CAPS_FONT, INK, DIM } from './ui.js';
import { Hud, preloadHud } from './hud.js';
import { Foes, preloadFoes, artKeys } from './foes.js';
import { Deaths } from './shatter.js';
import { aimHelp, thumbAim, aimPoint, raise, bandOf, splitByBand } from '../aim.js';
import { liftAim, pushAim, ringAt } from '../thumb.js';
import { plantSummary } from '../sim/standing.js';
import { sweepSummary } from '../sim/lighthouse.js';
import { shotSummary, shotWidth, widen } from '../sim/shutter.js';
import { depthAt, mirrorLayers } from './depth.js';
import { RingerTest } from './ringerTest.js';
import { fullscreen } from './menus.js';
import { ToolArt, preloadTools, TOOL_ART } from './tools.js';
import { loadSettings, fxVolume, flashLevel } from './settings.js';
import { DEATH_BEATS, BOSS_BEATS } from '../sfxData.js';
import { flush, track } from '../track/track.js';
import { FrameLog, fightRecord, runRecord } from '../track/summaries.js';

const C = {
    bg: 0x16171b, floor: 0x1f2127, stone: 0x3d4048, stoneEdge: 0x5a5e68, lead: 0x6f7a90, pew: 0x3a3430,
    shaft: 0xffd98a, player: 0x9aa1ad, playerLit: 0xffe7a8, beamCore: 0xfff6d8, beamGlow: 0xffd27a,
    shardling: 0x9fb0c4, hollow: 0x4d535e, hollowEdge: 0x7d8594, hands: 0xc8bfa8, litter: 0xd6e6ff, mote: 0xffe08a,
    bolt: 0xc9d3de, warn: 0xb9c2cf, flash: 0xffffff, smoke: 0x8a8f99, throat: 0xd8742c, bronze: 0x8a6a40,
    rope: 0x8a3d2a, dark: 0x1a1022, fire: 0x9a4a2a, thorn: 0x4a5a44, wraith: 0x6a7488
};

export class FightScene extends Phaser.Scene
{
    constructor () { super('Fight'); }

    preload () { loadBar(this); preloadHud(this); preloadLit(this); preloadFoes(this); preloadTools(this); preloadRooms(this); if (FLOAT_LENS) { preloadLenses(this); } }

    create ()
    {
        if (askAgain(this)) { return; }
        fitScene(this);
        this.run = this.registry.get('run');
        this.sfx = sfxOf(this);
        this.settings = loadSettings();
        this.sfx.setVolume(fxVolume(this.settings));
        this.hitStop = 0;
        this.acc = 0;
        this.particles = [];
        this.paused = false;
        this.endT = -1;
        this.left = false;
        this.reward = null;
        this.pauseMenu = null;
        this.endMenu = null;
        this.padAim = undefined;
        this.aimAt = null;     // the floor point the mouse aims at, and whose body it is on
        this.exitMode = false;
        const opts = R.fightOptions(this.run, (name, d) => this.onFx(name, d));
        if (opts.kind !== 'boss') { opts.arena = roomFor(this.run, opts.arena); }
        this.zoom = opts.zoom = zoomOf(ARENAS[opts.arena]);
        opts.mirrors = MIRRORS ? MIRRORS === 'on' : undefined;
        opts.bendBonus = BEND === 'off' ? 0 : LIGHT.bendBonus;
        opts.steady = STEADY;
        this.f = new Fight(opts);
        if (this.f.mirrors.length) { this.f.arena = { ...this.f.arena, layers: [ ...this.f.arena.layers, ...mirrorLayers(this.f.mirrors) ] }; }
        this.savedHealth = this.f.player.integrity;
        this.savedAt = 0;
        this.reported = false;
        this.frames = new FrameLog();
        this.inputs = { touch: 0, gamepad: 0, keyboard: 0 };   // frames played with each
        // A button still held from the screen before (a reward click, the end of the last fight)
        // must be let go once before the beam fires.
        this.f.player.beamLocked = true;
        this.arena = ARENAS[this.f.arenaId];
        this.music = musicOf(this);
        this.music.fightStart(this.f.kind);

        this.gStatic = this.add.graphics();
        this.gDyn = this.add.graphics().setDepth(2);
        // The beam gets one layer for each strip of floor between the painted cut-outs, so a pillar
        // or a heap hides it only where it really runs behind.
        this.beamCuts = (this.f.arena.layers || []).map(l => l.sortY).filter(y => y < this.f.H).sort((a, b) => a - b);
        this.gBeam = [ 2.01, ...this.beamCuts.map(y => depthAt(y, this.f.H) + 0.0006) ].map(d => this.add.graphics().setDepth(d));
        this.gLens = FLOAT_LENS ? this.add.graphics() : null;
        this.lensArt = FLOAT_LENS ? new LensArt(this, this.run.lens || 'clear') : null;
        this.gHud = this.add.graphics().setDepth(10);
        this.room = this.arena.art ? new Room(this, this.arena) : null;
        if (!this.room) { this.drawStatic(); }
        this.lit = LIT ? new Lit(this, this.room) : null;
        if (this.room) { this.room.showMirrors(this.f.mirrors, this.beamLift()); }
        this.foes = new Foes(this);
        this.deaths = this.lit ? new Deaths(this) : null;
        if (this.deaths) { this.deaths.prepare(artKeys(this.f)); }
        this.ending = null;    // a death worth watching: { t, banner, skip }, in seconds
        this.shakeEnd = 0; this.shakeAmt = 0;
        this.contact = new Map();   // enemy id -> seconds since the beam last knocked it
        this.wasBeam = false;
        this.bossPhase = 1;
        this.txtTally = null;
        this.toolArt = new ToolArt(this);
        this.ringers = this.f.arena.ringers ? new RingerTest(this) : null;   // the Carillon's one-phase playtests only
        this.litDt = 0;

        const font = { fontFamily: UI_FONT, fontSize: '15px', color: '#d8cfbd' };
        const shadow = (t, b = 4) => t.setShadow(0, 2, '#000000', b, false, true);
        this.txtTop = shadow(this.add.text(W / 2, 8, '', { fontFamily: TITLE_FONT, fontSize: '30px', color: '#f1dfb6', align: 'center' }).setOrigin(0.5, 0).setDepth(11), 6);
        this.txtSub = shadow(this.add.text(W / 2, 44, '', { fontFamily: CAPS_FONT, fontSize: '15px', color: '#cfc6b4', align: 'center' }).setOrigin(0.5, 0).setDepth(11));
        this.txtPips = shadow(this.add.text(16, 70, '', { fontFamily: CAPS_FONT, fontSize: '15px', color: '#d8cfbd' }).setDepth(11));
        this.txtHelp = shadow(this.add.text(16, H - 10, '', { ...font, fontSize: '14px', color: '#9a9284' }).setOrigin(0, 1).setDepth(11));
        this.txtLine = shadow(this.add.text(W / 2, H - 84, '', { fontFamily: FONT, fontSize: '22px', color: INK, align: 'center', fontStyle: 'italic' }).setOrigin(0.5).setDepth(11), 6);
        this.txtBig = shadow(this.add.text(W / 2, H / 2 - 40, '', { fontFamily: TITLE_FONT, fontSize: '56px', color: '#f1dfb6', align: 'center' }).setOrigin(0.5).setDepth(21), 8);
        this.txtBoss = shadow(this.add.text(W / 2, H - 48, '', { fontFamily: TITLE_FONT, fontSize: '22px', color: '#f1dfb6' }).setOrigin(0.5, 1).setDepth(11));
        this.hud = new Hud(this);
        this.hurtT = 0;
        this.edgeT = 0;
        this.edge = this.lit ? this.add.image(0, 0, this.edgeTexture()).setOrigin(0).setDisplaySize(W, H).setDepth(9.1).setAlpha(0) : null;
        this.lastHp = null;

        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,E,F,Q,P,ESC,K,M,R,F1');
        this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT,F1');
        this.input.mouse.disableContextMenu();
        this.input.addPointer(3);
        this.touch = { stick: null, aim: null, lastAim: -Math.PI / 2, pushed: false, fired: false, log: [] };
        this.input.on('pointerdown', (p) =>
        {
            this.sfx.unlock();
            this.skipEnding();
            if (p.wasTouch) { this.registry.set('touch', true); this.touchDown(p); return; }
            if (p.rightButtonDown()) { this.toolPress = true; }
        });
        // Moving the mouse hands aiming back to it after a gamepad's right stick.
        this.input.on('pointermove', (p) => { if (p.wasTouch) { this.touchMove(p); } else { this.padAim = undefined; } });
        this.input.on('pointerup', (p) => this.touchUp(p));
        this.input.on('pointerupoutside', (p) => this.touchUp(p));
        // A practice fight skips the screens that would have gone full screen on a tap.
        if (this.run.practice) { this.input.on('pointerup', () => fullscreen(this)); }
        this.padPrev = {};
        this.dashPress = false;
        this.flarePress = false;
        this.toolPress = false;
        this.input.keyboard.on('keydown', () => { this.sfx.unlock(); this.skipEnding(); });
        if (this.input.gamepad) { const press = () => this.skipEnding(); this.input.gamepad.on('down', press); this.events.once('shutdown', () => this.input.gamepad.off('down', press)); }
        this.updateHelp();
        const onPad = () => this.updateHelp();
        if (this.input.gamepad) { this.input.gamepad.on('connected', onPad); this.events.once('shutdown', () => this.input.gamepad.off('connected', onPad)); }
        // A phone call or a switched tab pauses the fight instead of letting it run on.
        this.onHide = () => { if (document.hidden) { this.checkpoint(); this.reportAway(); } if (document.hidden && !this.paused && (!this.f.over || this.exitMode)) { this.togglePause(); } };
        document.addEventListener('visibilitychange', this.onHide);
        const onLeave = () => this.checkpoint();
        window.addEventListener('pagehide', onLeave);
        this.events.once('shutdown', () => window.removeEventListener('pagehide', onLeave));
        this.events.once('shutdown', () =>
        {
            this.sfx.setHum(false);
            this.music.release();
            this.report('quit');
            document.removeEventListener('visibilitychange', this.onHide);
            this.closePause();
            this.optionsOpen = false;
            if (this.scene.isActive('Options')) { this.scene.stop('Options'); }
        });
    }

    // ------------------------------------------------------------------ input

    // Touch: left half moves (floating stick), right half aims and fires while you drag,
    // with big Dash and Flare buttons under the right thumb and a pause button top right.
    // With ?push=on a short drag only aims, and pushing past the ring fires (thumb.js).
    buttons ()
    {
        // Left-handed option: buttons move under the left thumb and the halves swap.
        const mx = x => this.settings.touchSide === 'left' ? W - x : x;
        return [
            { id: 'dash', x: mx(W - 105), y: H - 175, r: 64, label: 'DASH' },
            { id: 'flare', x: mx(W - 245), y: H - 88, r: 56, label: 'FLARE' },
            { id: 'tool', x: mx(W - 250), y: H - 230, r: 50, label: 'TOOL' },
            { id: 'pause', x: W - 46, y: 46, r: 32, label: 'II' },
            ...(this.ringers ? [ RingerTest.BUTTON ] : [])
        ];
    }

    touchDown (ptr)
    {
        const p = { id: ptr.id, x: px(ptr), y: py(ptr) };
        const T = this.touch;
        this.updateHelp();
        if (this.ringers && !this.paused && this.ringers.tapped(p)) { return; }
        if (this.paused || (this.f.over && !this.exitMode)) { return; }
        for (const b of this.buttons())
        {
            if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 12)
            {
                if (b.id === 'dash') { this.dashPress = true; }
                else if (b.id === 'flare') { this.flarePress = true; }
                else if (b.id === 'tool') { this.toolPress = true; }
                else { this.togglePause(); }
                return;
            }
        }
        const moveHalf = this.settings.touchSide === 'left' ? p.x >= W / 2 : p.x < W / 2;
        if (moveHalf && !T.stick) { T.stick = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y }; }
        else if (!moveHalf && !T.aim) { T.aim = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y, moved: false, firing: false }; }
    }

    touchMove (ptr)
    {
        const p = { id: ptr.id, x: px(ptr), y: py(ptr) };
        const T = this.touch;
        if (T.stick && T.stick.id === p.id) { T.stick.x = p.x; T.stick.y = p.y; }
        if (T.aim && T.aim.id === p.id) { T.aim.x = p.x; T.aim.y = p.y; if (Math.hypot(p.x - T.aim.ox, p.y - T.aim.oy) > 16) { T.aim.moved = true; } }
    }

    touchUp (p)
    {
        const T = this.touch;
        if (T.stick && T.stick.id === p.id) { T.stick = null; }
        if (T.aim && T.aim.id === p.id)
        {
            // Beam set to stay on: a drag leaves it firing, a tap turns it off.
            T.beamOn = !!this.settings.beamToggle && !this.f.shutter && (PUSH ? T.aim.firing : T.aim.moved);
            // Lifting a thumb drags it a little, so the Shutter fires where it aimed just before.
            if (this.f.shutter) { T.lastAim = liftAim(T.log, this.time.now) ?? T.lastAim; T.log = []; }
            T.aim = null;
        }
    }

    isTouch () { return !!this.registry.get('touch'); }

    // The controls, once: only in a run's first fight, only for the input in use, and they fade
    // (on touch the one line stays until he has fired).
    updateHelp ()
    {
        const pad = this.input.gamepad && this.input.gamepad.total > 0;
        let text = '';
        if (!this.isTouch() && this.f.depth <= 1)
        {
            text = pad ? 'Left stick move · right stick aim · RT beam · RB tool · A dash · B Flare · Start pause'
                : 'WASD move · hold left mouse: beam · right mouse: tool · Space dash · E Flare · Esc pause';
        }
        // The push to fire test says how it works until he has fired once.
        const drag = this.touchHint();
        const how = drag || (PUSH && this.isTouch() && !this.touch.pushed) || (this.f.shutter && !this.f.shotLog.length) || (this.f.standing && !this.f.plants.let && !this.f.plants.far) || (this.f.lighthouse && this.f.sweepLog.length < 4);
        if (how) { text = this.f.shutter && !PUSH ? 'Hold to fill the lens. Let go to fire.' : this.f.shutter ? 'Drag a little to aim. Push past the ring to fill the lens, then let go.' : 'Drag a little to aim. Push past the ring to fire.'; }
        if (drag) { text = `Drag on the ${this.settings.touchSide === 'left' ? 'left' : 'right'} side to aim and fire.`; }
        if (how && this.f.standing) { text = PUSH ? 'Push past the ring to plant the lens. Step sideways to swing the beam, back away to make it stronger.' : 'Hold to plant the lens. Step sideways to swing the beam, back away to make it stronger.'; }
        if (how && this.f.lighthouse) { text = PUSH ? 'Push past the ring to swing the light. It is short, so get in close.' : 'Hold to swing the light. It is short, so get in close.'; }
        this.txtHelp.setPosition(how ? W / 2 : 16, how ? H - 30 : H - 10).setOrigin(how ? 0.5 : 0, 1).setFontSize(how ? 24 : 14).setColor(how ? '#f1dfb6' : '#9a9284');
        this.txtHelp.setText(text);
    }

    // On touch the first fight says how to fire, until he has fired once. The Shutter,
    // Standing Lens, Lighthouse and push to fire tests have their own lines.
    touchHint () { return this.isTouch() && !PUSH && this.f.depth <= 1 && !this.touch.fired && !this.f.over && !this.f.shutter && !this.f.standing && !this.f.lighthouse; }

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
            if (T.aim && PUSH)
            {
                const q = pushAim(T.aim, T.aim.firing, W, H);
                T.aim.firing = beam = q.fire;
                if (q.fire && !T.pushed) { T.pushed = true; this.updateHelp(); }
                if (q.aim !== null) { aim = T.lastAim = q.aim; assist = 0.22; }
            }
            else if (T.aim)
            {
                const ax = T.aim.x - T.aim.ox;
                const ay = T.aim.y - T.aim.oy;
                if (Math.hypot(ax, ay) > 16) { aim = Math.atan2(ay, ax); T.lastAim = aim; beam = true; assist = 0.22; if (!T.fired) { T.fired = true; this.updateHelp(); } }
            }
            else if (T.beamOn && this.settings.beamToggle) { beam = true; }
        }
        else
        {
            const wp = this.pointerWorld(ptr);
            // What the cursor is on (aim.js) decides the aim; what the beam then hits is the sim's business.
            this.aimAt = aimPoint(this.foes.bodies(this.f), wp.x, wp.y, this.beamLift(), this.aimAt && this.aimAt.id);
            aim = Math.atan2(this.aimAt.y - p.y, this.aimAt.x - p.x);
            beam = ptr.leftButtonDown();
        }
        const JD = Phaser.Input.Keyboard.JustDown;
        if (mx || my) { this.padUsed = false; }        // the pad is read below, so this is the keyboard
        if (JD(k.SPACE) || JD(k.SHIFT)) { this.dashPress = true; }
        if (JD(k.E) || JD(k.F)) { this.flarePress = true; }
        if (JD(k.Q)) { this.toolPress = true; }

        const gp = this.input.gamepad;
        const pad = gp && gp.total > 0 ? gp.getPad(0) : null;
        if (pad)
        {
            const ls = pad.leftStick;
            if (Math.hypot(ls.x, ls.y) > 0.2 || pad.buttons.some(q => q.pressed)) { this.padUsed = true; }
            if (Math.hypot(ls.x, ls.y) > 0.2) { mx = ls.x; my = ls.y; }
            const rs = pad.rightStick;
            if (Math.hypot(rs.x, rs.y) > 0.3) { aim = Math.atan2(rs.y, rs.x); this.padAim = aim; assist = 0.14; }
            else if (this.padAim !== undefined && !ptr.isDown) { aim = this.padAim; }
            if (pad.R2 > 0.3) { beam = true; }
            const a = pad.buttons[0] && pad.buttons[0].pressed;
            const b = (pad.buttons[1] && pad.buttons[1].pressed) || (pad.buttons[4] && pad.buttons[4].pressed);
            const st = pad.buttons[9] && pad.buttons[9].pressed;
            const x = (pad.buttons[2] && pad.buttons[2].pressed) || (pad.buttons[5] && pad.buttons[5].pressed);
            if (x && !this.padPrev.x) { this.toolPress = true; }
            if (a && !this.padPrev.a) { this.dashPress = true; }
            if (b && !this.padPrev.b) { this.flarePress = true; }
            if (st && !this.padPrev.st) { this.togglePause(); }
            this.padPrev = { a, b, st, x };
        }

        // Aim assist for thumbs and sticks: nudge toward an enemy close to the aim line.
        const help = (from) => !assist || !this.settings.assist ? aim : this.ringers || FINER ? thumbAim(this.f.enemies, from, aim, assist) : aimHelp(this.f.enemies, from, aim, assist, STEADY);
        aim = help(p);

        if (this.f.shutter && this.isTouch() && T.aim && beam) { T.log.push({ t: this.time.now, aim }); if (T.log.length > 30) { T.log.shift(); } }

        const len = Math.hypot(mx, my);
        if (len > 1) { mx /= len; my /= len; }
        const inp = { mx, my, aim, beam, dash: this.dashPress, flare: this.flarePress, tool: this.toolPress };
        return inp;
    }

    togglePause ()
    {
        // After a win Carre still walks to the door, so pause works then too.
        if ((this.f.over && !this.exitMode) || this.left || this.optionsOpen) { return; }
        this.paused = !this.paused;
        this.music.setPaused(this.paused);
        if (this.paused)
        {
            this.pauseG = this.add.graphics().setDepth(39);
            this.pauseG.fillStyle(0x050507, 0.72).fillRect(0, 0, W, H);
            glassPane(this.pauseG, W / 2 - 220, 150, 440, 380);
            this.pauseTitle = this.add.text(W / 2, 166, 'Paused', { fontFamily: TITLE_FONT, fontSize: '44px', color: '#f1dfb6' }).setOrigin(0.5, 0).setDepth(41);
            const it = (y, title, onPick) => ({ style: 'list', x: W / 2 - 150, y, w: 300, h: 50, size: 28, title, onPick });
            const practice = this.run.practice;
            const ways = practice ? [
                it(372, 'Start again', () => this.practiceAgain()),
                it(438, 'Tester page', () => this.toTesterPage())
            ] : [
                it(372, 'Save and quit', () => this.saveAndQuit()),
                it(438, 'Give up this run', () => { this.run.result = 'shattered'; this.run.lastHitBy = 'giving up'; this.report('gave up'); track('run_ended', runRecord(this.run)); R.settle(this.run); this.scene.start('Choice', { mode: 'summary' }); })
            ];
            this.pauseMenu = new Menu(this, [ it(240, 'Resume', () => this.togglePause()), it(306, 'Options', () => this.openOptions()), ...ways ], { depth: 40 });
            if (!practice) { Object.assign(this.pauseMenu.items[3], { ink: '#a8685a', inkOn: '#ffb4a0' }); }
            const note = practice ? 'A practice fight. Nothing here is saved.' : this.exitMode ? 'This room is won. Save and quit keeps the win.' : 'Save and quit brings you back to the start of this room. Lost Integrity stays lost.';
            this.pauseNote = this.add.text(W / 2, 545, note, { fontFamily: FONT, fontStyle: 'italic', fontSize: '16px', color: '#9a9284' }).setOrigin(0.5, 0).setDepth(41);
            this.pauseMenu.cool = 0.2;
        }
        else { this.closePause(); }
    }

    // Mid-fight the save points at the start of this room, with the health he has left. Once the
    // room is won, onEnd has already saved past it (to the reward, or the map).
    saveAndQuit ()
    {
        this.checkpoint();
        this.scene.start('Title');
    }

    // Writes his health to the save, so closing the page can't undo the damage taken. Once the
    // room is won, writes the Ardor he has gathered since.
    checkpoint ()
    {
        if (this.exitMode && !this.left) { R.keepArdor(this.run, this.f.player.ardor); }
        if (this.f.over) { return; }
        this.savedHealth = this.f.player.integrity;
        this.savedAt = this.time.now;
        R.checkpoint(this.run, this.savedHealth);
    }

    closePause ()
    {
        if (this.pauseMenu) { this.pauseMenu.destroy(); this.pauseMenu = null; }
        for (const k of [ 'pauseG', 'pauseTitle', 'pauseNote' ]) { if (this[k]) { this[k].destroy(); this[k] = null; } }
    }

    // Options opens over the paused fight and hands back here when closed.
    openOptions ()
    {
        this.optionsOpen = true;
        this.pauseMenu.setVisible(false);
        this.scene.launch('Options', { from: 'Fight' });
        this.scene.bringToTop('Options');
    }

    optionsClosed ()
    {
        this.optionsOpen = false;
        this.keys.ESC.reset(); this.keys.P.reset();
        this.settings = loadSettings();
        this.sfx.setVolume(fxVolume(this.settings));
        if (this.lit) { this.lit.flashK = flashLevel(this.settings); }
        if (this.pauseMenu) { this.pauseMenu.setVisible(true); this.pauseMenu.cool = 0.25; }
    }

    // ------------------------------------------------------------------ loop

    update (time, delta)
    {
        if (this.loadingAgain) { return; }
        const k = this.keys;
        const JD = Phaser.Input.Keyboard.JustDown;
        if ((JD(k.P) || JD(k.ESC)) && !this.optionsOpen) { this.togglePause(); }
        if (this.ringers && JD(k.R) && !this.optionsOpen) { this.practiceAgain(); return; }
        if (JD(k.F1)) { this.settings.debug = !this.settings.debug; }
        this.frames.tick(this.paused || this.f.over || document.hidden ? null : performance.now());
        if (this.paused)
        {
            if (this.pauseMenu && !this.optionsOpen) { this.pauseMenu.update(delta / 1000); }
            this.sfx.setHum(false);
            this.render();
            return;
        }
        const f = this.f;
        if (!f.over)
        {
            const inp = this.readInput();
            this.inputs[this.isTouch() ? 'touch' : this.padUsed ? 'gamepad' : 'keyboard']++;
            this.acc += Math.min(delta / 1000, 0.1);
            let stepped = false;
            while (this.acc >= STEP)
            {
                if (this.hitStop > 0) { this.hitStop -= STEP; }
                else
                {
                    f.step(STEP, stepped ? { ...inp, dash: false, flare: false, tool: false } : inp);
                    stepped = true;
                }
                this.acc -= STEP;
                if (f.over) { break; }
            }
            if (stepped) { this.dashPress = false; this.flarePress = false; this.toolPress = false; }
            if (this.ringers) { this.ringers.step(delta / 1000); }
            if (f.over) { this.onEnd(); }
            // A crash or a dead battery gives no warning, so damage is also saved as it happens.
            else if (Math.abs(f.player.integrity - this.savedHealth) >= 1 && this.time.now - this.savedAt > 250) { this.checkpoint(); }
        }
        else if (this.exitMode)
        {
            // Won: the door lights up and Carre walks out through it.
            this.endT -= delta / 1000;
            const inp = this.readInput();
            this.acc += Math.min(delta / 1000, 0.1);
            let stepped = false;
            while (this.acc >= STEP) { f.stroll(STEP, stepped ? { ...inp, dash: false } : inp); stepped = true; this.acc -= STEP; }
            if (stepped) { this.dashPress = false; this.flarePress = false; this.toolPress = false; }
            const ex = this.arena.exit;
            if (Math.hypot(f.player.x - ex.x, f.player.y - ex.y) < 60 && !this.left) { this.leave(); }
        }
        else
        {
            this.endT -= delta / 1000;
            if (this.ending) { this.ending.t += delta / 1000; }
            if (this.endT <= 0 && !this.left) { this.leave(); }
            if (this.endMenu) { this.endMenu.update(delta / 1000); }
        }
        if (!this.f.beamFiring || f.over) { this.sfx.setHum(false); }
        this.txtHelp.setAlpha(this.touchHint() ? 1 : Math.max(0, Math.min(1, (14 - f.time) / 2)));
        this.updateParticles(delta / 1000);
        // A freeze-frame holds the pieces as well as the fight.
        if (this.deaths && (this.hitStop <= 0 || f.over)) { this.deaths.update(Math.min(delta / 1000, 0.05)); }
        this.beamContact(delta / 1000);
        this.litDt = delta / 1000;
        this.render();
    }

    onEnd ()
    {
        const f = this.f;
        const run = this.run;
        const jBefore = run.jewels;
        this.report(f.over);
        this.reward = R.finishFight(run, f);
        if (run.result && !run.practice) { track('run_ended', runRecord(run)); }
        // Saved now, not after the animation or the walk to the door: a finished run is over, and
        // a won room comes back at its reward.
        if (run.result) { R.settle(run); }
        else { R.saveAt(run, this.reward ? { scene: 'Choice', data: { mode: this.reward.type, reward: this.reward } } : null); }
        this.music.fightEnd(f.over);
        this.endT = 1.6;
        // Carré's own death and the boss's are shown before the banner covers them. A press skips on.
        if (this.deaths && f.over === 'shattered') { this.ending = { t: 0, banner: 2.1, skip: 0.9 }; this.endT = 3.7; }
        else if (this.deaths && f.kind === 'boss') { this.ending = { t: 0, banner: 2.3, skip: 1.4 }; this.endT = 4.2; }
        this.sfx.setHum(false);
        if (f.over === 'cleared')
        {
            if (this.run.practice || BEND || (MIRRORS && f.arenaId === 'painted')) { this.showTally(); }
            this.txtBig.setText(f.kind === 'boss' ? 'The Carillon Falls' : `Cleared  ${fmtTime(f.time)}${run.practice ? '' : `\n+${run.jewels - jBefore} Jewels`}`);
        }
        else { if (run.practice) { this.showTally(); } this.txtBig.setText('Carré Shattered'); }
        if (f.over === 'cleared' && f.kind !== 'boss' && !run.result && !run.practice && this.arena.exit) { this.openExit(); }
    }

    // For playtests: how this fight went, once, however it ended.
    report (result)
    {
        if (this.reported) { return; }
        this.reported = true;
        track('fight_ended', fightRecord(this.run, this.f, result, this.playedHow()));
    }

    // The tab was closed or hidden mid-fight. It may be the last we hear, so it says how far it got.
    reportAway ()
    {
        if (this.reported || this.paused) { return; }
        track('fight_left', fightRecord(this.run, this.f, 'page hidden', this.playedHow()));
        flush();
    }

    playedHow ()
    {
        const [ [ input ] ] = Object.entries(this.inputs).sort((a, b) => b[1] - a[1]);
        return { input, ...this.frames.summary() };
    }

    skipEnding () { if (this.ending && this.ending.t > this.ending.skip) { this.endT = Math.min(this.endT, 0); } }

    // For the mirror and bent light playtests: what the beam did, after a fight.
    showTally ()
    {
        const c = this.f.tally;
        const n = (v) => `${Math.round(100 * v / (c.dealt || 1))}%`;
        const on = (v) => v ? 'on' : 'off';
        let text = BEND ? `Bent light ${BEND}. Beam damage after a bend ${n(c.bent)}` : `Mirrors ${MIRRORS}. Beam damage after a mirror ${n(c.mirrored)}, after a bend ${n(c.bent)}`;
        if (this.run.practice) { text = `Double damage after a bend ${on(BEND !== 'off')}, steadier aim ${on(STEADY)}, finer aim ${on(FINER)}, push to fire ${on(PUSH)}, mirrors ${on(this.f.mirrors.length)}\nBeam damage after a bend ${n(c.bent)}${c.mirrored ? `, after a mirror ${n(c.mirrored)}` : ''}`; }
        const s = this.run.practice ? shotSummary(this.f.shotLog) : null;
        if (s) { text = `${s.shots} shots, ${s.full_pct}% full, ${s.missed_pct}% missed, ${s.bent_pct}% bent. ${s.enemies} enemies hit per shot, ${s.kills} broken\nHeld ${s.held} s on average. Lost ${s.hurt} health while holding. Beam damage after a bend ${n(c.bent)}`; }
        const q = this.run.practice ? plantSummary(this.f.plants) : null;
        if (q) { text = `Planted ${q.plants} times, ${q.seconds} s each. Walked ${q.walked} away from it on average\nCame back by itself ${q.cut + q.too_far} times: ${q.cut} behind stone, ${q.too_far} too far. Beam damage after a bend ${n(c.bent)}`; }
        const w = this.run.practice ? sweepSummary(this.f.sweepLog) : null;
        if (w) { text = `${w.sweeps} swings, ${w.enemies} enemies touched by each, ${w.missed_pct}% missed, ${w.bent_pct}% bent. ${w.kills} broken\nBeam damage after a bend ${n(c.bent)}`; }
        if (this.ringers) { text = this.ringers.summary(); }
        this.txtTally = this.add.text(W / 2, H / 2 + 60, text, { fontFamily: UI_FONT, fontSize: '20px', color: '#d8cfbd', align: 'center' })
            .setOrigin(0.5).setShadow(0, 2, '#000000', 4, false, true).setDepth(21);
    }

    // The painted door swings open: the room fades to Gemini's open-door repaint around it.
    openExit ()
    {
        this.exitMode = true;
        if (this.room) { this.room.showOpen(); }
    }

    // Where the line from the middle of the screen to (sx, sy) meets the screen edge, m units in.
    edgePoint (sx, sy, m)
    {
        const ang = Math.atan2(sy - H / 2, sx - W / 2);
        const c = Math.cos(ang); const sn = Math.sin(ang);
        const k = Math.min((W / 2 - m) / Math.abs(c || 1e-6), (H / 2 - m) / Math.abs(sn || 1e-6));
        return { x: W / 2 + c * k, y: H / 2 + sn * k, c, sn };
    }

    // When only the last few enemies are left, a small cold chevron at the screen edge points to
    // each one that is off screen.
    drawStrays (g)
    {
        this.strayMarks = [];
        if (!this.room) { return; }
        const cam = this.cameras.main;
        const a = 0.6 + 0.25 * Math.sin(this.time.now / 1000 * 4);
        for (const e of this.f.strays())
        {
            const sx = (e.x - cam.worldView.x) * this.zoom;
            const sy = (e.y - this.foes.rise(e) - cam.worldView.y) * this.zoom;
            if (sx > 0 && sx < W && sy > 0 && sy < H) { continue; }
            const { x, y: ey, c, sn } = this.edgePoint(sx, sy, 28);
            const y = x < 440 ? Math.max(ey, 116) : ey;          // below the health and Ardor bars
            this.strayMarks.push({ id: e.id, x, y });
            for (const [ w, color, alpha ] of [ [ 9, 0x0b0d12, 0.7 * a ], [ 4, 0xdfe8f5, a ] ])
            {
                g.lineStyle(w, color, alpha);
                g.beginPath();
                g.moveTo(x - c * 8 - sn * 13, y - sn * 8 + c * 13); g.lineTo(x + c * 7, y + sn * 7); g.lineTo(x - c * 8 + sn * 13, y - sn * 8 - c * 13);
                g.strokePath();
            }
        }
    }

    // While the door is off screen, an arrow at the screen edge points to it.
    drawExitArrow (g)
    {
        const cam = this.cameras.main;
        const d = this.arena.door;
        // Point at the top of the painted doorway, or above the exit spot.
        const tx = d ? d.reduce((a, p) => a + p.x, 0) / d.length : this.arena.exit.x;
        const ty = d ? Math.min(...d.map(p => p.y)) + 70 : this.arena.exit.y - 60;
        const sx = (tx - cam.worldView.x) * this.zoom;
        const sy = (ty - cam.worldView.y) * this.zoom;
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
        const { x: ax, y: ay, c, sn } = this.edgePoint(sx, sy, m);
        g.fillStyle(0xffd98a, a);
        g.fillTriangle(ax + c * 16, ay + sn * 16, ax - c * 10 - sn * 13, ay - sn * 10 + c * 13, ax - c * 10 + sn * 13, ay - sn * 10 - c * 13);
    }

    leave ()
    {
        this.checkpoint();
        this.left = true;
        const run = this.run;
        if (run.practice) { this.practiceMenu(); return; }
        if (run.result) { this.scene.start('Choice', { mode: 'summary' }); return; }
        if (!this.reward) { this.scene.start('Map'); return; }
        this.scene.start('Choice', { mode: this.reward.type, reward: this.reward });
    }

    // After a practice fight: the same fight again, or back to the tester page.
    practiceMenu ()
    {
        const it = (x, title, onPick) => ({ style: 'list', x, y: H / 2 + 120, w: 300, h: 56, size: 28, title, onPick });
        this.endMenu = new Menu(this, [ it(W / 2 - 320, 'Start again', () => this.practiceAgain()), it(W / 2 + 20, 'Tester page', () => this.toTesterPage()) ], { depth: 40 });
    }

    practiceAgain ()
    {
        this.registry.set('run', practiceRun(START));
        this.scene.restart();
    }

    // With the same switches still set.
    toTesterPage () { this.report('quit'); window.location.assign(`playtest.html${window.location.search}`); }

    onFx (name, d)
    {
        const s = this.sfx;
        const p = this.f && this.f.player;
        switch (name)
        {
            case 'dash': s.play('dash'); break;
            case 'shot': s.play('shot'); break;
            case 'lens-shot': this.onLensShot(d); break;
            case 'sweep': s.play('dash', d.dim ? 0.4 : 0.8); this.updateHelp(); break;
            case 'lens-plant': this.sfx.play('step', 1.5); if (this.deaths) { this.deaths.puff(d.x, d.y, 40, 0.25, 0.4); } break;
            case 'lens-back': this.updateHelp(); if (d.why !== 'let') { this.sfx.play('mote'); } break;
            case 'shards': s.play('shards'); break;
            case 'mote': s.play('mote'); break;
            case 'pickup': s.play('pickup'); break;
            case 'chime': s.play('chime'); break;
            case 'grasp': s.play('grasp'); break;
            case 'hurt': this.onHurt(p); break;
            case 'flare': this.onFlare(p, d); break;
            case 'toll': s.play('toll', d.k < 1 ? 0.6 : 1); break;
            case 'impact':
                s.play('impact');
                this.hitStop = Math.max(this.hitStop, 0.03);
                this.burst(d.x, d.y, 0xff9a3c, 5);
                if (this.lit) { this.lit.flash(d.x, d.y, 90, 0xff9a3c); }
                if (this.deaths) { this.deaths.puff(d.x, d.y, 60, 0.3); }
                break;
            case 'spit': s.play('spit'); break;
            case 'censer': s.play('hiss'); break;
            case 'charge': s.play('charge'); break;
            case 'teleport': s.play('warp'); break;
            case 'slam': s.play('slam'); this.shake(220, 0.006); this.slamDust(); break;
            case 'bell': s.play('bell'); this.shake(160, 0.003); break;
            case 'heal': s.play('heal'); break;
            case 'glassfall': s.play('break', 0.8); break;
            case 'crack': s.play('stone', 0.7); break;
            case 'hum': s.setHum(d.level > 0, d.level); break;
            case 'clear': if (this.f.kind === 'boss' && this.deaths) { this.deaths.after(2.3, () => s.play('clear')); } else { s.play('clear'); } break;
            case 'shatter-player': this.onShattered(p); break;
            case 'kill': this.onKill(d.e); break;
        }
    }

    // Carré is glass, so a hit chips him: slivers fly, the screen's edge reddens, the fight
    // freezes for a few frames.
    onHurt (p)
    {
        this.sfx.play('hurt');
        this.hitStop = Math.max(this.hitStop, 0.08);
        this.shake(170, 0.006);
        this.edgeT = 1;
        const y = p.y - this.beamLift() * 0.8;
        this.burst(p.x, y, 0xffe2b0, 12, 0, -0.6, 6);
        this.burst(p.x, y, 0xff6a50, 6, 0, 0, 4);
        if (this.lit) { this.lit.flash(p.x, y, 120, 0xff5a4a, 0.22, 0.55, 0.3); }
    }

    // The Shutter lets go: louder and heavier the fuller it was.
    onLensShot (d)
    {
        const k = d.dim ? 0.2 : d.k;
        this.updateHelp();
        this.sfx.play('shutter', 0.25 + 0.75 * k);
        if (d.hits) { this.hitStop = Math.max(this.hitStop, 0.05 * k); }
        this.shake(90 + 60 * k, 0.001 + 0.0025 * k);
        if (this.lit && this.lens) { this.lit.flash(this.lens.x, this.lens.y, 90 + 110 * k, C.beamGlow, 0.18); }
    }

    onFlare (p, d)
    {
        const k = d.power / 100;
        this.sfx.play(d.power >= 20 ? 'flare' : 'flareWeak', d.power >= 20 ? 0.6 + 0.4 * k : 1);
        if (d.hit) { this.hitStop = Math.max(this.hitStop, 0.04 + 0.05 * k); }
        this.shake(140 + 120 * k, 0.002 + 0.004 * k);
        if (this.lit) { this.lit.flash(p.x, p.y, 240 + 2 * d.power, 0xffe7a8, 0.32, 0.5, 0.35); }
        // Sparks race out to the edge of the blast.
        for (let i = 0; i < 6 + 18 * k; i++) { const a = Math.random() * Math.PI * 2; this.burst(p.x + Math.cos(a) * 20, p.y + Math.sin(a) * 20, 0xffe7a8, 1, Math.cos(a) * (2 + 3 * k), Math.sin(a) * (2 + 3 * k), 7); }
        if (this.deaths) { for (let i = 0; i < 8 * k; i++) { const a = i * Math.PI / 4; this.deaths.puff(p.x + Math.cos(a) * 40, p.y + Math.sin(a) * 26, 70, 0.2, 0.5, Math.cos(a) * 160 * k, Math.sin(a) * 100 * k); } }
    }

    // A foot lands: a tap, and a little dust at a run.
    footstep (k)
    {
        const p = this.f.player;
        this.sfx.play('step', 0.5 + 0.5 * k);
        if (this.deaths && k > 0.5) { this.deaths.puff(p.x - (p.vx || 0) * 0.04, p.y + p.r - 2, 26, 0.16, 0.35); }
    }

    // Dust thrown ahead of him as he pulls up.
    skid (vx, vy)
    {
        if (!this.deaths) { return; }
        const p = this.f.player;
        for (const k of [ 0.25, 0.45 ]) { this.deaths.puff(p.x + vx * 0.03, p.y + p.r - 2, 34, 0.2, 0.4, vx * k, vy * k * 0.7); }
    }

    slamDust ()
    {
        const e = this.f.enemies.find(q => q.type === 'fallen');
        if (!e || !this.deaths) { return; }
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; this.deaths.puff(e.x + Math.cos(a) * 45, e.y + 18 + Math.sin(a) * 26, 80, 0.32, 0.7, Math.cos(a) * 130, Math.sin(a) * 80); }
    }

    // While the beam burns something, sparks spray back off the surface four times a second. The
    // surface is only heard when the beam first finds it, and now and then after that.
    beamContact (dt)
    {
        const f = this.f;
        if (this.paused || f.over) { this.contact.clear(); return; }
        if (f.shutter)
        {
            // A small chime when the lens is full.
            const full = f.player.filling && f.player.fill >= 1;
            if (full && !this.wasFull) { this.sfx.play('mote'); }
            this.wasFull = full;
        }
        else if (f.beamFiring && !this.wasBeam)
        {
            this.sfx.play('beamOn', f.beamDim ? 0.4 : f.beamBrim ? 1.5 : 1);
            if (this.lit && !f.beamDim) { const q = f.planted, c = q ? { x: q.x, y: q.y - this.beamLift() } : this.lens || this.lit.chest(f.player); this.lit.flash(c.x, c.y, f.beamBrim ? 170 : 110, C.beamGlow, 0.14); }
        }
        this.wasBeam = f.beamFiring;
        const now = new Set();
        for (const tr of f.beamTraces || [])
        {
            for (const h of tr.hits)
            {
                const e = f.enemies.find(q => q.id === h.id);
                if (!e || now.has(h.id)) { continue; }
                now.add(h.id);
                const c = this.contact.get(h.id) || { t: 0.25, n: 0 };
                this.contact.set(h.id, c);
                c.t += dt;
                if (c.t < 0.25) { continue; }
                c.t %= 0.25;
                const y = h.y - this.beamLift();
                // The boss is the only thing to hit for most of its fight, and its bells and music are
                // loud, so hits on it don't fade and are more than twice as strong.
                if (c.n++ % 5 === 0) { this.sfx.play(e.mat === 'glass' ? 'hitGlass' : 'hitStone', (f.beamDim ? 0.5 : 1) * (e.boss ? 2.4 : c.n > 1 ? 0.6 : 1)); }
                this.burst(h.x, y, e.mat === 'glass' ? 0xfff1c1 : 0xffb060, f.beamDim ? 1 : 4, -h.dx * 1.6, -h.dy * 1.6, 5);
                if (this.lit && !f.beamDim) { this.lit.flash(h.x, y, 60, 0xfff1d0, 0.12, 0.8, 0); }
            }
        }
        // The bell cracks as it enters each new phase.
        const boss = f.enemies.find(q => q.boss);
        if (boss && boss.phase > (this.bossPhase || 1)) { this.sfx.play('stone', 1.6); this.shake(160, 0.004); }
        this.bossPhase = boss ? boss.phase : 1;
        for (const id of this.contact.keys()) { if (!now.has(id)) { this.contact.delete(id); } }
    }

    onKill (e)
    {
        const big = e.r > 14 || e.type === 'censer' || e.type === 'wraith';
        const heavy = e.boss || e.elite;
        const o = this.foes.list.get(e.id);
        const y = o ? o.im.getCenter().y : e.y - this.foes.rise(e);
        const col = e.mat === 'glass' ? (e.type === 'hollow' ? C.hollowEdge : C.shardling) : e.mat === 'lead' ? C.lead : C.stoneEdge;
        const dx = e.killDx; const dy = e.killDy;
        // Light adds up, so in a crowd each kill gets less of it. Otherwise ten together are one white blob.
        const now = this.f.time;
        this.crowd = (this.crowd || 0) * Math.exp(-Math.max(0, now - (this.crowdT || 0)) / 0.4);
        const share = heavy ? 1 : 1 / (1 + this.crowd);
        this.crowd += 1; this.crowdT = now;
        this.burst(e.x, y, col, Math.ceil((big ? 10 : 5) * share), dx, dy, big ? 7 : 4);
        this.burst(e.x, y, 0xfff1c1, Math.ceil((big ? 10 : 5) * share), dx * 2, dy * 2, 5);
        if (this.lit && share > 0.3) { this.lit.flash(e.x, y, big ? 170 : 90, 0xfff1d0, big ? 0.2 : 0.15, 0.45 * share, 0.12 * share); }
        this.sfx.play(e.type === 'wraith' || e.type === 'acolyte' ? 'cloth' : e.mat === 'lead' ? 'lead' : e.mat === 'stone' ? 'stone' : e.boss ? 'bossfall' : big ? 'break' : 'shatter');
        if (heavy) { this.hitStop = Math.max(this.hitStop, 0.1); this.shake(320, 0.006); }
        else if (e.mat === 'stone') { this.hitStop = Math.max(this.hitStop, 0.04); this.shake(120, 0.003); }
        else if (big) { this.hitStop = Math.max(this.hitStop, 0.03); }
        if (e.boss) { this.bossFall(e, o, y); }
        // Hand the last drawn picture over to be broken, and let foes.js drop its own copy.
        else if (o && this.deaths) { this.deaths.kill(e.type, o.im, e.y + e.r * 0.6, dx, dy, null, share); }
    }

    // The Carillon cracks three times on its chains, then comes down. Everything it called dies with it.
    bossFall (e, o, y)
    {
        if (!o || !this.deaths) { this.burst(e.x, y, 0xffd27a, 40); return; }
        this.deaths.kill('carillon', o.im, e.y + e.r, 0, 0, BOSS_BEATS);
        const flash = (size, life) => this.lit.flash(e.x, y, size, 0xffd27a, life, 0.75, 0.4);
        for (const t of BOSS_BEATS.cracks) { this.deaths.after(t, () => { flash(260, 0.45); this.shake(140, 0.004, true); this.burst(e.x, y, 0xffd27a, 14, 0, 0, 6); }); }
        this.deaths.after(BOSS_BEATS.burst, () => { flash(620, 0.7); this.shake(520, 0.006, true); this.burst(e.x, y, 0xffd27a, 40, 0, 0, 8); });
        this.f.enemies.filter(q => q !== e).forEach((q, i) =>
        {
            const im = this.foes.take(q.id);
            if (!im) { return; }
            this.deaths.after(0.15 + i * 0.06, () => { this.deaths.kill(q.type, im, q.y + q.r * 0.6); im.destroy(); this.sfx.play('shatter', 0.7); });
        });
    }

    // Carré cracks where he stands, once, twice, three times, then the glass lets go. The sliver
    // of light he carried hangs there a moment longer, sinks and goes out.
    onShattered (p)
    {
        if (!this.deaths) { return; }
        this.sfx.play('death');
        this.hitStop = 0;
        const c = this.lit.chest(p);
        this.deaths.kill('carre', this.lit.sprite, p.y + p.r, 0, 0, DEATH_BEATS);
        this.lit.shattered = { t: 0, burst: DEATH_BEATS.burst, x: c.x, y: c.y, floorY: p.y + p.r };
        DEATH_BEATS.cracks.forEach((t, i) => this.deaths.after(t, () => { this.shake(90, 0.002 + 0.001 * i, true); this.burst(c.x, c.y, 0xffe2b0, 5 + 3 * i, 0, 0, 5); }));
        this.deaths.after(DEATH_BEATS.burst, () => { this.shake(380, 0.006, true); this.burst(c.x, c.y, 0xffe2b0, 34, 0, -0.5, 7); });
    }

    // Red light at the edge of the screen for a hit, drawn once.
    edgeTexture ()
    {
        if (this.textures.exists('hurtEdge')) { return 'hurtEdge'; }
        const t = this.textures.createCanvas('hurtEdge', 320, 180); const c = t.getContext();
        c.save(); c.scale(1, 180 / 320);
        const g = c.createRadialGradient(160, 160, 90, 160, 160, 215);
        g.addColorStop(0, 'rgba(200,30,20,0)'); g.addColorStop(1, 'rgba(200,30,20,0.9)');
        c.fillStyle = g; c.fillRect(0, 0, 320, 320); c.restore(); t.refresh();
        return 'hurtEdge';
    }

    burst (x, y, color, n, dx = 0, dy = 0, len = 4)
    {
        for (let i = 0; i < n; i++)
        {
            const a = Math.random() * Math.PI * 2;
            const sp = 60 + Math.random() * 200;
            if (this.particles.length > 260) { this.particles.shift(); }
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

    // A weaker shake never cuts a stronger one short. force: start now, whatever is running.
    shake (ms, intensity, force = false)
    {
        const now = this.time.now; const amt = Math.min(intensity, 0.006);
        if (!force && now < this.shakeEnd && amt < this.shakeAmt) { return; }
        this.shakeEnd = now + ms; this.shakeAmt = amt;
        if (this.settings.shake) { this.cameras.main.shake(ms, amt * (this.settings.shake === 1 ? 0.4 : 1), true); }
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

    // The beam leaves from Carre's chest pane (the sliver of the Ardent), so it is drawn this far
    // above the floor it is traced on, all the way along.
    beamLift () { return this.lit ? this.lit.lift(this.f.player) : 0; }

    // Will what he fires now be dim? The Shutter's light is already in the lens.
    aimDim () { const p = this.f.player; return p.filling ? p.fillDim : p.ardor <= 0; }

    // Floats the lens in front of him for this frame, with the light that feeds it from his chest.
    placeLens (lift)
    {
        this.lens = null;
        if (!this.gLens) { return; }
        this.gLens.clear();
        this.lensArt.hide();
        const f = this.f;
        const p = f.player;
        if (!this.lit || f.over === 'shattered') { return; }
        const traces = f.beamFiring && f.beamTraces && f.beamTraces.length ? f.beamTraces : f.beamShape(this.aimDim());
        const pts = (traces.find(q => !q.ray) || traces[0]).points;
        const len = pts.length > 1 ? Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) : NEAR;
        const from = f.beamFrom();
        const stand = f.planted;
        const at = stand ? 0 : lensSpan(len, from.a).at;
        const power = f.lighthouse && !f.sweep ? (f.beamFiring ? 0.35 : 0) : f.shutter && !f.shot ? 0.6 * p.fill : !f.beamFiring ? 0 : f.beamDim ? 0.4 : 1;
        const floor = { x: from.x + Math.cos(from.a) * at, y: from.y + Math.sin(from.a) * at };
        this.lens = { x: floor.x, y: floor.y - lift, at, power, aim: from.a, floorY: floor.y, near: stand ? Math.min(NEAR, len) : lensSpan(len, from.a).near };
        if (f.standing) { this.glideLens(lift); }
        // His sprite is only moved after this, so its own depth is still last frame's.
        this.gLens.setDepth(stand ? depthAt(floor.y, f.H, floor.x, f.arena.layers) : lensDepth(depthAt(p.y, f.H, p.x, f.arena.layers), from.a));
        if (stand) { return; }     // its thread is drawn with the beam
        const c = this.lit.chest(p);
        const feed = 0.15 + 0.7 * power;
        this.gLens.lineStyle(7, C.beamGlow, 0.25 * feed).lineBetween(c.x, c.y, this.lens.x, this.lens.y);
        this.gLens.lineStyle(2, C.beamCore, feed).lineBetween(c.x, c.y, this.lens.x, this.lens.y);
    }

    // The Standing Lens flies between him and the floor instead of jumping.
    glideLens (lift)
    {
        const L = this.lens, G = this.glide ||= { on: false, dx: 0, dy: 0, stand: 0 };
        const dt = this.paused ? 0 : this.litDt || 0;
        const on = !!this.f.planted;
        if (on !== G.on && G.x !== undefined) { G.dx = G.x - L.x; G.dy = G.y - L.y; }
        G.on = on;
        const k = Math.exp(-dt * 16);
        G.dx *= k; G.dy *= k;
        G.stand += ((on ? 1 : 0) - G.stand) * (1 - Math.exp(-dt * 22));
        L.x += G.dx; L.y += G.dy;
        L.floorY = L.y + lift;
        L.stand = G.stand;
        G.x = L.x; G.y = L.y;
    }

    render ()
    {
        const g = this.gDyn;
        const f = this.f;
        const p = f.player;
        const t = f.time;
        g.clear();

        // Grey-box arenas only: a painted room lights its own shafts (windowLight.js).
        for (const s of this.room ? [] : f.shafts)
        {
            const lit = s.dousedT <= 0;
            const col = s.lens ? 0xfff3c0 : C.shaft;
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
        this.foes.draw(f, t, this.paused ? 0 : this.litDt);
        this.toolArt.draw(f, t);

        for (const h of f.hostile)
        {
            if (h.kind === 'glob')
            {
                const k = h.t / h.total;
                g.lineStyle(2, C.throat, 0.3 + 0.5 * k); g.strokeCircle(h.tx, h.ty, h.r);
                // Leaves the Leadspout's mouth, up on the wall, and lands on the floor.
                const arc = Math.sin(k * Math.PI) * 60 + (1 - k) * (this.foes.has('leadspout') ? this.beamLift() : 0);
                g.fillStyle(C.lead, 1); g.fillCircle(h.x, h.y - arc, 6);
                g.fillStyle(C.throat, 0.9); g.fillCircle(h.x, h.y - arc, 3);
            }
            else { g.fillStyle(0x3a2a50, 1); g.fillCircle(h.x, h.y, h.r); g.lineStyle(2, 0x7a6a9a, 0.8); g.strokeCircle(h.x, h.y, h.r); }
        }
        for (const w of f.waves)
        {
            if (this.ringers) { this.ringers.drawWave(g, w); continue; }
            g.lineStyle(w.band, C.bronze, 0.35); g.strokeCircle(w.x, w.y, w.r);
            g.lineStyle(2, 0xd0b080, 0.8); g.strokeCircle(w.x, w.y, w.r);
        }
        if (this.ringers) { this.ringers.draw(g, t); }

        if (!TOOL_ART) { for (const b of f.shots) { g.lineStyle(2, C.bolt, 1); g.lineBetween(b.x - b.dx * 10, b.y - b.dy * 10, b.x, b.y); } }
        if (f.embers) { for (const em of f.embers) { const a = Math.min(1, em.life); g.fillStyle(0xff7a20, 0.16 * a); g.fillCircle(em.x, em.y, em.r); g.lineStyle(2, 0xffa050, 0.5 * a); g.strokeCircle(em.x, em.y, em.r); if (!TOOL_ART) { for (let i = 0; i < 5; i++) { const q = t * 3 + i * 1.26; g.fillStyle(0xffc070, a); g.fillCircle(em.x + Math.cos(q) * em.r * 0.35, em.y + Math.sin(q * 1.3) * em.r * 0.25, 4); } } } }

        for (const q of this.particles)
        {
            const a = q.t / q.total;
            g.lineStyle(2, q.color, a);
            g.lineBetween(q.x - Math.cos(q.a) * q.len, q.y - Math.sin(q.a) * q.len, q.x + Math.cos(q.a) * q.len, q.y + Math.sin(q.a) * q.len);
        }

        const beamPane = this.run.slots.beam;
        const beamCol = beamPane ? SAINTS[PANES[beamPane].saint].color : C.beamGlow;
        const lift = this.beamLift();
        for (const q of this.gBeam) { q.clear(); }
        // Everything about the beam is worked out on the floor, then drawn at chest height.
        const beamG = (y) => this.gBeam[bandOf(y, this.beamCuts)];
        const beamLine = (a, b, w, c, alpha) =>
        {
            for (const q of splitByBand(a, b, this.beamCuts))
            {
                const [ u, v ] = raise([ q.a, q.b ], lift);
                this.gBeam[q.band].lineStyle(w, c, alpha).lineBetween(u.x, u.y, v.x, v.y);
            }
        };
        this.placeLens(lift);
        if (this.lens && f.planted)
        {
            // His light on its way to the planted lens. It thins and flickers when it is about to give out.
            const S = LENSES.standing, q = f.planted;
            const strain = Math.max(q.cutT / S.grace, (Math.hypot(q.x - p.x, q.y - p.y) / S.leash - 0.8) / 0.2, 0);
            const a = (f.beamDim ? 0.5 : 1) * (strain > 0 ? 0.55 + 0.45 * Math.sin(t * 45) : 1);
            beamLine(p, q, 12, strain > 0 ? 0xff8a5a : beamCol, 0.13 * a);
            beamLine(p, q, 5, strain > 0 ? 0xff8a5a : beamCol, 0.35 * a);
            beamLine(p, q, strain > 0 ? 1.2 : 2, strain > 0 ? 0xffc0a0 : C.beamCore, 0.9 * a);
        }
        // The stretch by the lens is drawn with the lens, in front of him or behind him.
        const beamPiece = (pts, i, w, c, alpha) =>
        {
            if (i || !this.lens) { beamLine(pts[i], pts[i + 1], w, c, alpha); return; }
            const len = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const span = this.lens;
            const cut = along(pts[0], pts[1], span.near);
            const [ u, v ] = raise([ along(pts[0], pts[1], span.at), cut ], lift);
            this.gLens.lineStyle(w, c, alpha).lineBetween(u.x, u.y, v.x, v.y);
            if (len > span.near) { beamLine(cut, pts[1], w, c, alpha); }
        };
        if (f.shutter && !f.shot && !f.over)
        {
            // The Shutter shows the shot's whole path, bends and all, with a mark on everything it would hit.
            // Pale blue, so it isn't taken for the gold beam.
            const k = p.filling ? 0.55 + 0.45 * p.fill : 0.4;
            const wide = p.filling ? shotWidth(p.fill, p.fillDim) : 0;
            for (const tr of f.beamShape(this.aimDim()))
            {
                widen(f, tr, wide);
                // The band is how far to each side the shot reaches. It grows as the lens fills.
                if (wide > 2) { for (let i = 0; i < tr.points.length - 1; i++) { beamPiece(tr.points, i, 2 * wide, 0xcfe8ff, 0.3); } }
                for (let i = 0; i < tr.points.length - 1; i++) { beamPiece(tr.points, i, 6, 0x10141c, 0.45 * k); beamPiece(tr.points, i, 3, 0xcfe8ff, k); }
                for (const h of tr.hits)
                {
                    const e = f.enemies.find(q => q.id === h.id);
                    if (e) { beamG(e.y).lineStyle(2.5, h.bendsBefore ? 0xffe7a8 : 0xcfe8ff, k).strokeCircle(e.x, e.y - lift, e.r + 7); }
                }
            }
        }
        else if (f.lighthouse && !f.sweep && !f.over)
        {
            // The edge of the next swing's arc, cut short where stone stands.
            const S = LENSES.lighthouse, world = f.beamWorld(), dim = p.ardor <= 0, half = S.arcDeg * Math.PI / 360;
            const rules = { ...LIGHT.beam, maxLen: S.reach * (dim ? S.dimReach : 1), maxGlassBends: 0, maxTotal: 0 };
            world.enemies = [];
            const rim = Array.from({ length: 21 }, (_, i) => traceBeam(world, p.x, p.y, p.aim + half * (i / 10 - 1), rules).points[1]);
            for (let i = 0; i < 20; i++) { beamLine(rim[i], rim[i + 1], 2.5, beamCol, f.beamFiring ? 0.6 : 0.5); }
            for (const q of [ rim[0], rim[20] ]) { beamLine(along(p, q, 60), q, 1.5, beamCol, 0.3); }
        }
        else if (!f.beamFiring && !f.over)
        {
            // Aim preview up to the first bend, in the shape the beam will take (lens, dim or full).
            // Easier to see while a thumb lines up a shot.
            const [ w, alpha ] = PUSH && this.isTouch() && this.touch.aim ? [ 3, 0.8 ] : this.ringers ? [ 2, 0.5 ] : [ 1, 0.3 ];
            for (const tr of f.beamShape(p.ardor <= 0))
            {
                const pts = tr.points.slice(0, 3);
                for (let i = 0; i < pts.length - 1; i++) { beamPiece(pts, i, w, beamCol, alpha); }
            }
        }
        // The Lighthouse's light hangs in the air for a moment behind the swing.
        f.sweepTrail.forEach((q, j) =>
        {
            const a = q.t / LENSES.lighthouse.glow * (q.dim ? 0.35 : 1);
            const last = f.sweepTrail[j - 1];
            if (last && last.n === q.n)
            {
                // One slice of the arc. Slices side by side don't pile up near the lens the way lines would.
                const [ u0, u1 ] = last.pts, [ v0, v1 ] = q.pts;
                const c = raise([ along(u0, u1, 44), u1, v1, along(v0, v1, 44) ], lift);
                if (Math.min(Math.hypot(u1.x - u0.x, u1.y - u0.y), Math.hypot(v1.x - v0.x, v1.y - v0.y)) > 46) { beamG((u1.y + v1.y) / 2).fillStyle(beamCol, 0.6 * a).fillPoints(c, true); }
            }
            // What glass threw onward is thin, or a crowd turns into a tangle.
            for (let i = 1; i < q.pts.length - 1; i++) { beamLine(q.pts[i], q.pts[i + 1], 2, beamCol, 0.1 * a); }
        });
        for (const tr of (f.beamTraces || []))
        {
            const pts = tr.points;
            const pulse = beamPane === 'bronzePeal' ? 1 + 0.6 * Math.max(0, 1 - p.pulseT * 4) : 1;
            // Dim beam: thin and pale. Brimming: wide. Burning Glass: narrow, whiter as it heats.
            const lens = this.run.lens || 'clear';
            const wide = (f.beamDim ? 0.4 : f.shot ? 0.8 + 1.4 * f.shot.power * (f.beamBrim ? 1.4 : 1) : f.beamBrim ? 2 : lens === 'burning' ? 0.6 : lens === 'prism' ? 0.7 : 1) * pulse * (tr.ray ? 0.45 : 1);
            const alpha = (f.beamDim ? 0.45 : 1) * (f.shot ? Math.min(1, 1.6 * f.shot.t / f.shot.total) : 1);
            // Mirrors stand on the floor: a glint runs up from each one to the beam it turns.
            if (lift && !tr.ray)
            {
                for (const q of tr.reflectPts) { beamG(q.y).lineStyle(3, C.litter, 0.55 * alpha).lineBetween(q.x, q.y, q.x, q.y - lift); }
            }
            // With the bent light bonus on, the beam is wider and whiter from its first bend, where it hits harder.
            const b0 = f.opts.bendBonus && !f.beamDim && !tr.ray && tr.bendPts.length ? pts.findIndex(q => q.x === tr.bendPts[0].x && q.y === tr.bendPts[0].y) : -1;
            const hot = (i) => b0 >= 0 && i >= b0 ? 1.8 : 1;
            const line = (w, c, a) => { for (let i = 0; i < pts.length - 1; i++) { beamPiece(pts, i, w * hot(i), c, Math.min(1, a * hot(i))); } };
            if (f.shot && f.shot.wide && !tr.ray) { for (let i = 0; i < pts.length - 1; i++) { beamPiece(pts, i, 2 * f.shot.wide, beamCol, 0.4 * alpha); beamPiece(pts, i, 1.1 * f.shot.wide, C.beamCore, 0.45 * alpha); } }
            // The Standing Lens gathers the light: as wide as it reaches, and brighter the farther back he is.
            const k = f.planted && !f.beamDim && !tr.ray ? f.planted.k : 0;
            if (k > 0) { const w = 2 * LENSES.standing.wide * k; for (let i = 0; i < pts.length - 1; i++) { beamPiece(pts, i, w, beamCol, 0.3 * k); beamPiece(pts, i, 0.5 * w, C.beamCore, 0.3 * k); } }
            line(12 * wide, beamCol, 0.13 * alpha * (0.85 + 0.15 * Math.sin(t * 50)));
            line(5 * wide, beamCol, 0.45 * alpha);
            line(Math.max(1, 2 * wide), C.beamCore, alpha);
            // Glass splits light as it bends it: a short rainbow fringe fans out past each bend.
            if (!tr.ray && !f.beamDim)
            {
                for (const b of (tr.bendPts || []))
                {
                    const j = pts.findIndex(q => Math.abs(q.x - b.x) < 0.5 && Math.abs(q.y - b.y) < 0.5);
                    const nx = j >= 0 && pts[j + 1] ? Math.hypot(pts[j + 1].x - b.x, pts[j + 1].y - b.y) : 90;
                    const L = Math.min(120, nx);
                    const fan = [ [ -0.2, 0xff4a3a ], [ -0.11, 0xffc23a ], [ 0.11, 0x4adf8a ], [ 0.2, 0x7a5aff ] ];
                    for (const [ da, c ] of fan)
                    {
                        const end = { x: b.x + Math.cos(b.a + da) * L, y: b.y + Math.sin(b.a + da) * L };
                        const mid = { x: b.x + Math.cos(b.a + da) * L * 0.5, y: b.y + Math.sin(b.a + da) * L * 0.5 };
                        beamLine(b, mid, Math.max(1.5, 3 * wide), c, 0.75);
                        beamLine(mid, end, Math.max(1, 2 * wide), c, 0.25);
                    }
                }
            }
            if (lens === 'burning' && f.beamHeat > 0 && tr.hits.length)
            {
                const h = tr.hits[0];
                beamG(h.y).fillStyle(0xfff4d0, 0.3 + 0.6 * f.beamHeat).fillCircle(h.x, h.y - lift, 6 + 12 * f.beamHeat);
            }
            // The saint's shape rides along the beam, so the tint reads without color too.
            if (beamPane && !f.beamDim)
            {
                const shape = SAINTS[PANES[beamPane].saint].shape;
                for (let i = 0; i < pts.length - 1; i++)
                {
                    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
                    for (let d = (t * 120) % 70; d < len; d += 70)
                    {
                        const k = d / len;
                        const y = pts[i].y + (pts[i + 1].y - pts[i].y) * k;
                        drawShape(beamG(y), shape, pts[i].x + (pts[i + 1].x - pts[i].x) * k, y - lift, 5, C.beamCore, 0.8);
                    }
                }
            }
        }

        if (this.lens)
        {
            const fill = p.filling ? p.fill : 0;
            const heat = f.beamHeat || 0;
            if (f.standing) { this.lensArt.drawStand(this.lens, this.lens.floorY, this.lens.stand, this.gLens.depth + 0.00005); }
            this.lensArt.draw(this.lens, this.lens.aim, this.gLens.depth + 0.0001, { power: this.lens.power, heat, fill, open: f.shot ? leavesOpen(f.shot.t / f.shot.total) : 0 });
            // A bright ring marks the Shutter full.
            if (fill >= 1) { this.gLens.lineStyle(3, 0xfff1c1, 0.95).strokePoints(ringRound(this.lens, p.aim, 27), true); }
        }

        // Bronze Peal: heavy bronze rings rolling down the beam.
        for (const pl of (f.peals || []))
        {
            if (pl.x === undefined) { continue; }
            beamG(pl.y).lineStyle(5, 0xff9a3c, 0.85).strokeCircle(pl.x, pl.y - lift, 22);
            beamG(pl.y).lineStyle(2, 0xffe0a0, 0.9).strokeCircle(pl.x, pl.y - lift, 14);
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
            this.lit.draw(f, { shaft: C.shaft, maxArdor: LIGHT.maxArdor, beamCol, lens: this.lens, rise: (e) => this.foes.rise(e), spark: (x, y, c) => this.burst(x, y, c, 1, 0, 0, 3), step: (k) => this.footstep(k), skid: (vx, vy) => this.skid(vx, vy) }, this.paused ? 0 : this.litDt);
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
        // Painted sprites (foes.js) replace the grey-box bodies; the warnings below still draw.
        const S = this.foes.has(e.type);
        // Placeholder enemies over a busy painting: a ground shadow and a dark rim keep them
        // readable against the floor and its window light.
        if (!D.boss && !S)
        {
            const R0 = e.type === 'shardling' ? e.r * 1.9 : e.r;
            g.fillStyle(0x000000, 0.4 * a0); g.fillEllipse(e.x, e.y + R0 * 0.7, R0 * 2.8, R0 * 1.2);
            g.fillStyle(0x0b0c0e, 0.55 * a0); g.fillCircle(e.x, e.y, R0 + 4);
            g.lineStyle(1.5, 0xf1e6cc, 0.5 * a0); g.strokeCircle(e.x, e.y, R0 + 4);
        }
        switch (e.type)
        {
            case 'shardling':
            {
                if (S) { break; }
                const a = Math.atan2(e.vy, e.vx);
                const r = e.r * 1.9;
                g.fillStyle(fl ? C.flash : C.shardling, 0.9 * a0);
                g.fillTriangle(e.x + Math.cos(a) * r * 1.3, e.y + Math.sin(a) * r * 1.3, e.x + Math.cos(a + 2.4) * r, e.y + Math.sin(a + 2.4) * r, e.x + Math.cos(a - 2.4) * r, e.y + Math.sin(a - 2.4) * r);
                break;
            }
            case 'hollow':
            {
                const lift = e.state === 'windup' ? 1 - e.stateT / D.windup : 0;
                if (!S)
                {
                    g.fillStyle(fl ? C.flash : C.hollow, 0.95 * a0); g.fillCircle(e.x, e.y, e.r);
                    g.lineStyle(2, C.hollowEdge, a0); g.strokeCircle(e.x, e.y, e.r);
                    const hy = e.y - 4 - Math.min(1, lift) * 16;
                    g.fillStyle(C.hands, 0.5 + 0.5 * Math.min(1, lift));
                    g.fillCircle(e.x - 11 - lift * 3, hy, 4 + lift * 2); g.fillCircle(e.x + 11 + lift * 3, hy, 4 + lift * 2);
                }
                if (lift > 0) { g.lineStyle(2, C.hands, 0.25 + 0.45 * Math.min(1, lift)); g.strokeCircle(e.x, e.y, D.grabReach); }
                break;
            }
            case 'leadspout':
            {
                if (S) { break; }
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
                if (S) { break; }
                g.fillStyle(fl ? C.flash : 0x6a6458, a0);
                g.fillTriangle(e.x, e.y - e.r - 4, e.x - e.r, e.y + e.r, e.x + e.r, e.y + e.r);
                const sw = e.state === 'charge' ? e.facing : t * 4 + e.id;
                g.lineStyle(1, 0x9a9488, 0.8); g.lineBetween(e.x, e.y, e.x + Math.cos(sw) * 24, e.y + Math.sin(sw) * 24);
                g.fillStyle(0xb06a3a, 0.9); g.fillCircle(e.x + Math.cos(sw) * 24, e.y + Math.sin(sw) * 24, 5);
                break;
            }
            case 'effigy':
            {
                if (S) { break; }
                const fx = Math.cos(e.facing);
                const fy = Math.sin(e.facing);
                g.fillStyle(fl ? C.flash : C.stone, a0);
                g.fillCircle(e.x, e.y, e.r);
                g.lineStyle(2, C.stoneEdge, a0); g.strokeCircle(e.x, e.y, e.r);
                g.fillStyle(C.stoneEdge, a0); g.fillCircle(e.x - fx * 6, e.y - fy * 6, 5);
                if (e.weeper) { g.lineStyle(2, C.stoneEdge, a0); g.strokeCircle(e.x, e.y, e.r * 0.55); } // hooded weeper mark
                if (!e.weeper)
                {
                    const s = shieldSeg(e);
                    g.lineStyle(7, C.lead, e.staggerT > 0 ? 0.25 : a0); g.lineBetween(s.ax, s.ay, s.bx, s.by);
                    g.lineStyle(1, 0xb8c2d6, e.staggerT > 0 ? 0.2 : 0.8); g.lineBetween(s.ax, s.ay, s.bx, s.by);
                }
                break;
            }
            case 'wraith':
            {
                const bob = Math.sin(t * 3 + e.id) * 4;
                if (!S)
                {
                    g.fillStyle(fl ? C.flash : C.wraith, 0.75 * a0);
                    g.fillEllipse(e.x, e.y + bob, e.r * 1.6, e.r * 2.2);
                    g.fillStyle(0x0d0e11, 0.9); g.fillCircle(e.x, e.y - 4 + bob, 3);
                }
                g.lineStyle(1, C.wraith, 0.25); g.strokeCircle(e.x, e.y, D.aura);
                break;
            }
            case 'acolyte':
            {
                const fk = e.state === 'flicker' && Math.floor(t * 18) % 2 === 0;
                g.lineStyle(2, 0x50406a, 0.5); g.strokeCircle(e.x, e.y, D.ring);
                g.fillStyle(0x3a2a50, 0.08); g.fillCircle(e.x, e.y, D.ring);
                if (S) { break; }
                g.fillStyle(fl ? C.flash : 0x2a2433, a0);
                g.fillTriangle(e.x, e.y - 30, e.x - 18, e.y + 20, e.x + 18, e.y + 20);
                g.fillStyle(fk ? 0x111111 : 0xe0c070, 1); g.fillCircle(e.x + 16, e.y + 2, 6);
                break;
            }
            case 'fallen':
            {
                if (!S)
                {
                    g.fillStyle(fl ? C.flash : C.stone, a0);
                    g.fillRect(e.x - 26, e.y - 34, 52, 68);
                    g.lineStyle(3, C.stoneEdge, a0); g.strokeRect(e.x - 26, e.y - 34, 52, 68);
                }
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
                if (e.ropes && !this.ringers)
                {
                    for (const a of e.ropes)
                    {
                        g.lineStyle(10, C.rope, 0.35); g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 620, e.y + Math.sin(a) * 620);
                        g.lineStyle(3, 0xc0602a, 0.9); g.lineBetween(e.x, e.y, e.x + Math.cos(a) * 620, e.y + Math.sin(a) * 620);
                    }
                }
                const glow = e.state === 'windup' ? 1 - e.stateT / 0.7 : 0;
                if (glow > 0) { g.fillStyle(0xd0b080, 0.15 + 0.3 * glow); g.fillCircle(e.x, e.y, 60 + 20 * glow); }
                if (S) { break; }
                g.lineStyle(3, 0x5a5e68, 1); g.lineBetween(e.x, WALL, e.x, e.y - 40);
                g.fillStyle(fl ? C.flash : C.bronze, 1);
                g.fillTriangle(e.x, e.y - 50, e.x - 52, e.y + 38, e.x + 52, e.y + 38);
                g.fillRect(e.x - 52, e.y + 30, 104, 12);
                if (e.phase === 3) { g.lineStyle(3, 0xffd27a, 0.6 + 0.4 * Math.sin(t * 10)); g.lineBetween(e.x - 4, e.y - 30, e.x + 8, e.y); g.lineBetween(e.x + 8, e.y, e.x - 6, e.y + 34); }
                break;
            }
        }
        const y = e.y - this.foes.rise(e);
        // Glare: a gold glint over the eyes, plus the spot the enemy is walking to.
        if (e.glareT > 0)
        {
            drawShape(g, 'sun', e.x, y - e.r - 10, 5, SAINTS.aurel.color, 0.9);
        }
        if (e.tollT > 0) { g.lineStyle(2, SAINTS.cendre.color, 0.7); g.strokeCircle(e.x, y, e.r + 4); }
        if (e.hp < e.maxHp && (e.maxHp >= 40))
        {
            const w = e.elite ? 80 : 28;
            if (!e.boss)
            {
                g.fillStyle(0x000000, 0.5); g.fillRect(e.x - w / 2, y + e.r + 6, w, 3);
                g.fillStyle(0xc9ced8, 0.9); g.fillRect(e.x - w / 2, y + e.r + 6, w * Math.max(0, e.hp / e.maxHp), 3);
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
        if (this.f.over === 'shattered') { return; }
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
        const big = this.isTouch() ? 1.3 : 1;
        // Portrait medallion, Integrity, Ardor, cooldown jewels and touch buttons (hud.js).
        const hp = Math.max(0, p.integrity);
        const dt = this.game.loop.delta / 1000;
        if (this.lastHp !== null && hp < this.lastHp) { this.hurtT = 1; }
        this.lastHp = hp;
        this.hurtT = Math.max(0, this.hurtT - dt / 0.3);
        if (!this.paused) { this.edgeT = Math.max(0, this.edgeT - dt / 0.4); }
        if (this.edge) { this.edge.setAlpha(this.edgeT * this.edgeT * (0.2 + 0.6 * flashLevel(this.settings))); }
        const boss = f.enemies.find(e => e.boss);
        this.hud.update(dt, {
            big, hp, maxHp: p.maxIntegrity, hurt: this.hurtT,
            ardor: Math.max(0, Math.min(1, p.ardor / LIGHT.maxArdor)), ardorAlpha: p.ardor < 15 ? 0.55 + 0.45 * Math.sin(f.time * 12) : 1, beam: f.beamFiring,
            dashK: Math.max(0, Math.min(1, 1 - p.dashCd / PLAYER.dash.cooldown)), flareK: Math.max(0, Math.min(1, 1 - p.flareCd / LIGHT.flare.cooldown)), toolK: Math.max(0, Math.min(1, 1 - p.toolT / TOOLS[run.tool].cooldown)), tool: run.tool,
            boss: boss ? Math.max(0, boss.hp / boss.maxHp) : null, touch: this.isTouch(), buttons: this.buttons(), W, H
        });
        this.txtPips.setPosition(14 + 80 * big, this.hud.below + 6 * big).setFontSize(Math.round(15 * big));

        // Trigger counters show as pips, so nothing is a dice roll.
        const c = run.counters;
        const pips = [];
        if (run.roundels.lantern) { pips.push(`Lantern ${(c.beamHits || 0) % 8}/8`); }
        if (run.roundels.candle) { pips.push(`Candle ${c.kills || 0}/${Math.max(6, 15 - 3 * (run.roundels.candle - 1))}`); }
        if (run.slots.tool === 'bellClapper') { pips.push(`Clapper ${(c.toolHits || 0) % 4}/4`); }
        if (run.panes.includes('traceryHalo')) { pips.push(`Halo ${p.haloCd > 0 ? Math.ceil(p.haloCd) + 's' : 'ready'}`); }
        if (run.panes.includes('tollingPulse') && f.beamFiring) { pips.push(`Release ${(f.shutter ? p.fill >= 1 : p.beamHeld >= 1) ? 'now' : '...'}`); }
        this.txtPips.setText(pips.join('   '));

        const tt = f.endTime ?? f.time;
        const lvl = clockLevel(f.clockStart + tt);
        this.txtTop.setText(this.paused ? 'Paused' : this.arena.name);
        // One clock only: the run clock, because it is the one that makes enemies tougher.
        // The fight's own time still shows on the Cleared banner.
        this.txtSub.setText(`Depth ${f.depth}${f.kind === 'elite' ? ' · Elite' : ''} · ${fmtTime(f.clockStart + tt)} · ${lvl.name}`);

        if (boss)
        {
            this.txtBoss.setText(`The Carillon · ${[ '', 'The Hours', 'The Ropes', 'The Crack' ][boss.phase]}`);
        }
        else { this.txtBoss.setText(''); }

        const line = f.lines[f.lines.length - 1];
        this.txtLine.setText(line ? `${SAINTS[line.saint].name}: "${line.text}"` : '').setColor(line ? SAINTS[line.saint].css : INK).setAlpha(line ? Math.min(1, line.t) : 0);

        if (this.ringers) { this.ringers.drawButton(g); }
        if (this.isTouch()) { this.drawTouch(g); }
        const banner = !!f.over && !(this.exitMode && this.endT <= 0);
        // The banner waits for the last enemy, the boss or Carré to finish breaking.
        const since = this.ending ? this.ending.t - this.ending.banner : 1.6 - this.endT - 0.4;
        const show = banner ? Math.max(0, Math.min(1, since / 0.3)) : 0;
        if (this.paused || banner) { g.fillStyle(0x000000, this.paused ? 0.6 : 0.6 * show); g.fillRect(0, 0, W, H); }
        this.txtBig.setVisible(banner).setAlpha(show);
        if (this.txtTally) { this.txtTally.setAlpha(banner ? show : 1); }
        if (this.exitMode && !this.paused) { this.drawExitArrow(g); }
        if (!f.over && !this.paused) { this.drawStrays(g); }
    }

    drawTouch (g)
    {
        const T = this.touch;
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
            if (PUSH)
            {
                const ring = Array.from({ length: 48 }, (_, i) => { const a = i * Math.PI / 24; const r = ringAt(T.aim.ox, T.aim.oy, a, W, H); return { x: T.aim.ox + Math.cos(a) * r, y: T.aim.oy + Math.sin(a) * r }; });
                g.lineStyle(T.aim.firing ? 5 : 2, C.beamGlow, T.aim.firing ? 0.8 : 0.5).strokePoints(ring, true);
            }
            else { g.lineStyle(2, C.beamGlow, 0.35); g.strokeCircle(T.aim.ox, T.aim.oy, 70); }
            const dx = T.aim.x - T.aim.ox;
            const dy = T.aim.y - T.aim.oy;
            const d = Math.hypot(dx, dy);
            const reach = PUSH ? 105 : 70;        // the knob goes past the ring, so firing shows
            const k = d > reach ? reach / d : 1;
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

export { ROUNDELS, TOOLS };
