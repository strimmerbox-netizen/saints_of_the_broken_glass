// The screens around a run: the title window, saves, options, credits and the tool pick.
// Every menu screen sits on the cracked rose window from the title, so the game opens and
// closes on the same picture.
import Phaser from 'phaser';
import { W, H, TOOLS, LENSES } from '../sim/data.js';
import { TEST_LENS } from './room.js';
import * as R from '../sim/run.js';
import { Menu, glassPane, sfxOf, musicOf, fmtTime, FONT, TITLE_FONT, CAPS_FONT, INK, DIM } from './ui.js';
import { fitScene, loadBar } from './res.js';
import { preloadHud } from './hud.js';
import { makeGlow, preloadLit } from './lit.js';
import { preloadRooms } from './room.js';
import { ROUTES } from '../sim/routes.js';
import { loadSettings, saveSettings, fxVolume, musicVolume } from './settings.js';
import { forget, isTester, noticeDue, noticeShown, track } from '../track/track.js';
import { runState } from '../track/summaries.js';

// The rose window painting (Gemini, Upscayl 4x, stored 2560 x 1440) and a grey cut of each
// saint's petal. A saint's petal stays grey until that saint is met in the current save:
// the light was stolen from these windows, and meeting a saint is the first step back.
const ROSE = { w: 2560, h: 1440, cx: 1280, cy: 720 };
export const PETALS = {
    aurel: [ 669, 109 ], cendre: [ 1368, 109 ], verdigris: [ 1491, 467 ],
    rubric: [ 1368, 808 ], lazuli: [ 669, 808 ], tyrian: [ 619, 467 ]
};
// The title shifts the window right so the menu sits on the dark stone at the left.
const TITLE_SHIFT = 253;

export function preloadRose (scene)
{
    if (!scene.textures.exists('rose')) { scene.load.image('rose', 'art/title/rose.jpg'); }
    for (const n of Object.keys(PETALS)) { if (!scene.textures.exists(`rose_${n}`)) { scene.load.image(`rose_${n}`, `art/title/grey_${n}.webp`); } }
    preloadHud(scene);
}

// The window, all petals grey or colored per the save, at layout scale (half the stored pixels).
function drawRose (scene, x0, alpha = 1, met = {})
{
    const k = 0.5;
    const c = scene.add.container(0, 0);
    c.add(scene.add.image(x0, 0, 'rose').setOrigin(0, 0).setScale(k));
    const greys = {};
    for (const [ n, [ px, py ] ] of Object.entries(PETALS))
    {
        const im = scene.add.image(x0 + px * k, py * k, `rose_${n}`).setOrigin(0, 0).setScale(k);
        im.setVisible(!met[n]);
        greys[n] = im;
        c.add(im);
    }
    c.setAlpha(alpha);
    return { c, greys };
}

// Dark backdrop for the inner screens: the same window, dimmed.
export function roseBackdrop (scene, dim = 0.78)
{
    const r = drawRose(scene, 0, 1, R.meta().saints);
    scene.add.rectangle(0, 0, W, H, 0x06060a, dim).setOrigin(0, 0);
    return r;
}

function heading (scene, text, y = 34, size = 56)
{
    return scene.add.text(W / 2, y, text, { fontFamily: TITLE_FONT, fontSize: size + 'px', color: '#f1dfb6' })
        .setOrigin(0.5, 0).setShadow(0, 3, '#000000', 10, false, true);
}

export function hint (scene, text, x = W / 2, y = H - 26, ox = 0.5)
{
    return scene.add.text(x, y, text, { fontFamily: FONT, fontSize: '15px', color: DIM, align: 'center' }).setOrigin(ox, 0.5)
        .setShadow(0, 2, '#000000', 4, false, true);
}

// The button prompt for whatever the player is holding.
function chooseHint (scene)
{
    if (scene.registry.get('touch')) { return 'Tap to choose'; }
    const gp = scene.input.gamepad;
    if (gp && gp.total > 0) { return 'A to choose · B to go back'; }
    return 'Arrows and Enter to choose · Esc to go back';
}

export function fullscreen (scene)
{
    if (scene.registry.get('touch') && !scene.scale.isFullscreen) { try { scene.scale.startFullscreen(); } catch (e) { /* not allowed */ } }
}

function runLine (run)
{
    return `Matins, depth ${run.row + 1} · ${TOOLS[run.tool].name} · ${LENSES[run.lens || 'clear'].name} · ${fmtTime(run.clock)} on the clock`;
}

export class MenuScreen extends Phaser.Scene
{
    get run () { return this.registry.get('run'); }
    set run (r) { this.registry.set('run', r); }

    preload () { preloadRose(this); }

    menu (items, opts) { if (this.m) { this.m.destroy(); } this.m = new Menu(this, items, opts); return this.m; }

    update (time, delta)
    {
        const dt = delta / 1000;
        if (this.sub) { this.sub.update(dt); if (this.sub.backPressed() && this.onSubBack) { this.onSubBack(); } return; }
        if (this.m) { this.m.update(dt); if (this.m.backPressed() && this.back) { this.back(); } }
        if (this.tick) { this.tick(dt); }
    }

    // A small glass dialog over the screen with its own menu (confirmations).
    dialog (text, options, onBack)
    {
        const objs = [];
        const g = this.add.graphics().setDepth(60);
        objs.push(this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0, 0).setDepth(59).setInteractive());
        const w = 620, h = 230, x = (W - w) / 2, y = (H - h) / 2;
        glassPane(g, x, y, w, h, false, 0);
        objs.push(g);
        objs.push(this.add.text(W / 2, y + 30, text, { fontFamily: FONT, fontSize: '22px', color: INK, align: 'center', wordWrap: { width: w - 60 } }).setOrigin(0.5, 0).setDepth(61));
        const iw = 260;
        const items = options.map((o, i) => ({ style: 'list', size: 26, x: W / 2 - (options.length * iw + (options.length - 1) * 20) / 2 + i * (iw + 20), y: y + h - 80, w: iw, h: 50, title: o.title, onPick: () => { close(); o.onPick(); } }));
        if (this.m) { this.m.setVisible(false); }
        const sub = new Menu(this, items, { depth: 62, focus: options.findIndex(o => o.focus) >= 0 ? options.findIndex(o => o.focus) : 0 });
        sub.cool = 0.25;
        this.sub = sub;
        const close = () =>
        {
            sub.destroy();
            for (const o of objs) { o.destroy(); }
            this.sub = null;
            this.onSubBack = null;
            if (this.m) { this.m.setVisible(true); this.m.cool = 0.2; }
        };
        this.onSubBack = () => { close(); if (onBack) { onBack(); } };
        return close;
    }

    toast (text)
    {
        if (this.toastT) { this.toastT.destroy(); }
        const t = this.add.text(W / 2, H - 64, text, { fontFamily: FONT, fontSize: '19px', color: '#fff3d6', backgroundColor: '#15171dee', padding: { x: 16, y: 8 } }).setOrigin(0.5).setDepth(70);
        this.toastT = t;
        this.tweens.add({ targets: t, alpha: 0, delay: 2600, duration: 500, onComplete: () => t.destroy() });
    }
}

// ---------------------------------------------------------------------- splash

// The cards before the title. They cover the time it takes to load the paintings, so the
// title, map and first room open without a wait. A tap, click or key skips a card.
// Tool by tool credit lives on the Credits screen; the card stays general.
export const AI_NOTE = 'Grisaille is made with the help of AI tools, in its art, its animation and its code. People shape and polish all of it.';
const AI_CHOICE = 'We know that isn\'t for everyone, and we respect that. If you would rather not play '
    + 'games made this way, we would rather you knew now than found out later.';

// The AI card holds until the player moves on, so nobody misses it.
const CARDS = [
    { head: 'Made with Phaser', body: '', hold: 1.6 },
    { head: 'Before you begin', body: AI_NOTE + '\n\n' + AI_CHOICE, hold: 9, pane: true, wait: true }
];

// Shown once to someone who came in through a tester link, before anything of theirs is sent.
const TESTER_CARD = { head: 'This is a playtest', body: 'The game records how your runs go: fights, deaths, what you pick, how smoothly it plays, and your browser and screen size. '
    + 'It is saved under the code in your link, with no name, email or location.\n\nYou can turn it off in Options, under "Share play data".', hold: 9, pane: true, wait: true };

export class SplashScene extends Phaser.Scene
{
    constructor () { super('Splash'); }

    create ()
    {
        fitScene(this);
        makeGlow(this);
        this.cameras.main.setBackgroundColor('#050507');
        // Everything the opening screens and the first fight need, loaded behind the cards.
        loadBar(this);
        preloadRose(this);
        preloadLit(this);
        preloadRooms(this);
        for (const list of Object.values(ROUTES)) { for (const rt of list) { if (!this.textures.exists(`map_${rt.id}`)) { this.load.image(`map_${rt.id}`, rt.image); } } }
        this.loaded = false;
        this.load.once('complete', () => { this.loaded = true; });
        this.load.on('progress', (v) => { this.progress = v; });
        this.load.start();
        if (!this.load.isLoading() && this.load.totalToLoad === 0) { this.loaded = true; }
        this.progress = 0;

        // The Clear Window's spark, the game's first and last image.
        this.spark = this.add.image(W / 2, H / 2 - 70, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc860).setDisplaySize(60, 60).setAlpha(0);
        const g = this.add.graphics();
        g.lineStyle(2, 0xbfe0ff, 0.9);
        g.strokePoints([ { x: 0, y: -26 }, { x: 18, y: 0 }, { x: 0, y: 26 }, { x: -18, y: 0 } ], true);
        g.setPosition(W / 2, H / 2 - 70).setAlpha(0);
        this.diamond = g;
        this.head = this.add.text(W / 2, H / 2, '', { fontFamily: TITLE_FONT, fontSize: '42px', color: '#dfe2e8', align: 'center' }).setOrigin(0.5, 0).setAlpha(0);
        this.body = this.add.text(W / 2, H / 2 + 64, '', { fontFamily: FONT, fontSize: '21px', color: '#c9ced8', align: 'center', lineSpacing: 6, wordWrap: { width: 760 } }).setOrigin(0.5, 0).setAlpha(0);
        // The rose window fades in faintly behind the cards once it has loaded.
        this.load.once('filecomplete-image-rose', () =>
        {
            this.roseBg = this.add.image(0, 0, 'rose').setOrigin(0, 0).setScale(0.5).setAlpha(0).setDepth(-2);
        });
        this.paneG = this.add.graphics().setDepth(-1).setAlpha(0);
        glassPane(this.paneG, W / 2 - 430, H / 2 - 150, 860, 290);
        this.cont = this.add.text(W / 2, H / 2 + 160, '', { fontFamily: CAPS_FONT, fontSize: '17px', color: '#e8c27a' }).setOrigin(0.5, 0).setAlpha(0);
        this.bar = this.add.graphics();
        this.cards = noticeDue() ? [ ...CARDS, TESTER_CARD ] : CARDS;
        this.card = -1;
        this.t = 0;
        this.skip = false;
        // The first tap or key also unlocks sound, so the title can open with its music.
        this.input.on('pointerup', () => { this.skip = true; sfxOf(this).unlock(); });
        this.input.keyboard.on('keydown', () => { this.skip = true; sfxOf(this).unlock(); });
        this.next();
    }

    next ()
    {
        this.card += 1;
        this.t = 0;
        this.skip = false;
        this.going = false;
        const c = this.cards[this.card];
        if (!c) { return; }
        if (c === TESTER_CARD) { noticeShown(); }
        this.head.setText(c.head);
        this.body.setText(c.body);
        this.cont.setText(c.wait ? (this.registry.get('touch') ? 'Tap to continue' : 'Press any key to continue') : '');
        const up = c.pane ? 60 : 0;
        this.diamond.setY(H / 2 - 70 - up - 40 * (c.pane ? 1 : 0));
        this.spark.setY(this.diamond.y);
        this.head.setY(H / 2 - up - (c.pane ? 60 : 0));
        this.body.setY(this.head.y + 64);
    }

    update (time, delta)
    {
        const dt = delta / 1000;
        this.t += dt;
        const c = this.cards[this.card];
        if (c)
        {
            const fade = 0.45;
            const a = Math.min(1, this.t / fade, Math.max(0, (c.hold + fade * 2 - this.t) / fade));
            for (const o of [ this.head, this.body, this.diamond ]) { o.setAlpha(a); }
            this.paneG.setAlpha(c.pane ? a : 0);
            this.cont.setAlpha(c.wait ? a * (0.6 + 0.4 * Math.sin(this.t * 3)) : 0);
            if (this.roseBg) { this.roseBg.setAlpha(0.18 * (c.pane ? a : 0)); }
            // A card marked wait stays up until the player moves on.
            if (c.wait && !this.skip && !this.going && this.t > c.hold) { this.t = c.hold; }
            this.spark.setAlpha(a * (0.6 + 0.2 * Math.sin(this.t * 3)));
            if (this.skip && this.t < c.hold + fade) { this.t = c.hold + fade; this.skip = false; this.going = true; }
            if (this.t >= c.hold + fade * 2) { this.next(); }
        }
        // Thin amber line at the foot of the screen while the paintings load.
        this.bar.clear();
        if (!this.loaded)
        {
            this.bar.fillStyle(0x2a2216, 1).fillRect(W / 2 - 160, H - 40, 320, 2);
            this.bar.fillStyle(0xe8c27a, 1).fillRect(W / 2 - 160, H - 40, 320 * this.progress, 2);
        }
        if (!c && this.loaded && !this.leaving)
        {
            this.leaving = true;
            this.cameras.main.fadeOut(400, 5, 5, 7);
            this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Title'));
        }
    }
}

// ---------------------------------------------------------------------- title

export class TitleScene extends MenuScreen
{
    constructor () { super('Title'); }

    create ()
    {
        fitScene(this);
        R.initSaves();
        if (!this.registry.get('savesChosen') && R.firstLaunch())
        {
            this.registry.set('savesChosen', true);
            this.scene.start('Saves', { first: true });
            return;
        }
        this.registry.set('savesChosen', true);
        musicOf(this).want('menu');
        makeGlow(this);
        const meta = R.meta();
        const saved = R.load();
        this.cameras.main.setBackgroundColor('#050507');

        // The window. Newly met saints get their color back while the player watches.
        const shown = meta.shown || {};
        const rose = drawRose(this, TITLE_SHIFT, 1, shown);
        this.roseC = rose.c;
        const fresh = Object.keys(meta.saints).filter(n => meta.saints[n] && !shown[n] && rose.greys[n]);
        fresh.forEach((n, i) =>
        {
            this.tweens.add({ targets: rose.greys[n], alpha: 0, delay: 900 + i * 900, duration: 2200, ease: 'Sine.easeInOut',
                onStart: () => { sfxOf(this).play('toll', 0.5); } });
        });
        if (fresh.length) { R.updateMeta(m => { m.shown = Object.assign({}, m.shown, ...fresh.map(n => ({ [n]: true }))); }); }

        // Light: the spark at the center breathes, a slow wash moves over the glass, motes drift.
        const sx = TITLE_SHIFT + ROSE.cx * 0.5, sy = ROSE.cy * 0.5;
        this.spark = this.add.image(sx, sy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc860).setDisplaySize(150, 150);
        this.spark2 = this.add.image(sx, sy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff0c8).setDisplaySize(40, 40);
        this.wash = this.add.image(sx, sy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0x8fa0ff).setDisplaySize(700, 520).setAlpha(0.08);
        this.motes = [];
        for (let i = 0; i < 26; i++)
        {
            const m = this.add.image(Phaser.Math.Between(300, W), Phaser.Math.Between(0, H), 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe2a8);
            m.vy = -Phaser.Math.FloatBetween(4, 12); m.vx = Phaser.Math.FloatBetween(-3, 3); m.ph = Math.random() * 6;
            m.setDisplaySize(5, 5);
            this.motes.push(m);
        }

        // Stone on the left darkens toward the edge so the words read cleanly.
        const shade = this.add.graphics();
        shade.fillStyle(0x040406, 1).fillRect(0, 0, TITLE_SHIFT + 2, H);
        for (let i = 0; i < 40; i++)
        {
            const x = TITLE_SHIFT + i * 7;
            shade.fillStyle(0x040406, 0.97 * Math.pow(1 - i / 40, 1.5));
            shade.fillRect(x, 0, 7, H);
        }

        // Title: Grisaille in silver-grey glass paint. She has no color of her own.
        this.add.text(70, 92, 'Grisaille', { fontFamily: TITLE_FONT, fontSize: '112px', color: '#dfe2e8' })
            .setShadow(0, 0, '#ffcd82', 24, false, true);

        const items = [];
        let y = 300;
        const add = (title, onPick, extra = {}) => { items.push({ style: 'list', x: 70, y, w: 330, h: 54, size: 32, title, onPick, ...extra }); y += 64 + (extra.body ? 26 : 0); };
        if (saved) { add('Continue', () => this.continueRun(saved), { body: runLine(saved) }); }
        add('New Run', () => this.newRun(saved));
        add('Options', () => this.scene.start('Options', { from: 'Title' }));
        add('Credits', () => this.scene.start('Credits'));
        add('Exit Game', () => this.exitGame());
        const n = R.currentSlot();
        items.push({ style: 'list', x: 54, y: H - 58, w: 300, h: 36, size: 18, title: `Save ${n} · ${meta.runs} ${meta.runs === 1 ? 'run' : 'runs'} · Change`, onPick: () => this.scene.start('Saves') });
        this.menu(items, { focus: 0 });
        this.hintT = hint(this, chooseHint(this), W - 30, H - 40, 1);
        // Which build this is, so a bug report or a screenshot says what it was played on.
        this.add.text(W - 30, H - 14, `v${__VERSION__} · ${__BUILD__}`, { fontFamily: FONT, fontSize: '14px', color: '#8a8378' }).setOrigin(1, 0.5);
        this.t = 0;
    }

    // A web page can only close a tab the game itself opened, so Exit tries to close, and
    // if the browser says no, it leaves full screen and says the tab can be closed.
    // The run is already saved (autosave), so nothing is lost either way.
    exitGame ()
    {
        this.dialog('Leave Grisaille? Your run is saved.', [
            { title: 'Leave', onPick: () => this.leave() },
            { title: 'Stay', focus: true, onPick: () => {} }
        ]);
    }

    leave ()
    {
        if (this.scale.isFullscreen) { try { this.scale.stopFullscreen(); } catch (e) { /* not in full screen */ } }
        try { window.close(); } catch (e) { /* not allowed */ }
        setTimeout(() => { if (!window.closed && this.scene.isActive()) { this.scene.start('Farewell'); } }, 250);
    }

    continueRun (saved)
    {
        fullscreen(this);
        this.run = saved;
        const p = saved.pending;
        if (p) { this.scene.start(p.scene, p.data || {}); return; }
        this.scene.start('Map');
    }

    newRun (saved)
    {
        if (!saved) { fullscreen(this); this.scene.start('Workshop'); return; }
        this.dialog('Start a new run? The run in progress will be lost.', [
            { title: 'Start over', onPick: () => { fullscreen(this); this.scene.start('Workshop'); } },
            { title: 'Keep it', focus: true, onPick: () => {} }
        ]);
    }

    tick (dt)
    {
        this.t += dt;
        const t = this.t;
        const b = 0.5 + 0.5 * Math.sin(t * 1.3);
        this.spark.setAlpha(0.35 + 0.25 * b).setDisplaySize(130 + 40 * b, 130 + 40 * b);
        this.spark2.setAlpha(0.7 + 0.3 * b);
        this.wash.setPosition(TITLE_SHIFT + 640 + Math.sin(t * 0.13) * 260, 360 + Math.cos(t * 0.09) * 140).setAlpha(0.06 + 0.03 * Math.sin(t * 0.4));
        this.roseC.setScale(1 + 0.012 * (0.5 + 0.5 * Math.sin(t * 0.08)));
        this.roseC.setPosition(-(this.roseC.scale - 1) * (TITLE_SHIFT + 640), -(this.roseC.scale - 1) * 360);
        for (const m of this.motes)
        {
            m.y += m.vy * dt; m.x += (m.vx + Math.sin(t * 0.7 + m.ph) * 4) * dt;
            if (m.y < -10) { m.y = H + 10; m.x = Phaser.Math.Between(300, W); }
            m.setAlpha(0.25 + 0.25 * Math.sin(t * 1.7 + m.ph));
        }
        if (this.hintT) { this.hintT.setText(chooseHint(this)); }
    }
}

// ---------------------------------------------------------------------- new run (tool pick)

export class NewRunScene extends MenuScreen
{
    constructor () { super('NewRun'); }

    // Pick a tool, then a lens: Grisaille's bench in the Leadworks, before every run.
    create (data)
    {
        fitScene(this);
        roseBackdrop(this);
        this.tool = data && data.tool;
        if (this.tool) { this.pickLens(); return; }
        heading(this, 'Choose a tool');
        this.add.text(W / 2, 104, 'Press the tool beside the beam. You keep it for the whole run.', { fontFamily: FONT, fontSize: '18px', color: '#c9ced8' }).setOrigin(0.5, 0);
        const pick = (tool) => this.scene.restart({ tool });
        this.menu([
            { x: 190, y: 170, w: 430, h: 300, title: 'Shardcast', body: TOOLS.shardcast.text + '\n\nThe starting tool. Panes and Roundels change how it behaves.', color: 0xd0d8e0, onPick: () => pick('shardcast') },
            { x: 660, y: 170, w: 430, h: 300, title: 'Kiln Embers', body: TOOLS.embers.text, color: 0xff9a3c, onPick: () => pick('embers') },
            { style: 'list', x: W / 2 - 90, y: 520, w: 180, h: 46, size: 24, title: 'Back', onPick: () => this.back() }
        ]);
        hint(this, chooseHint(this));
    }

    pickLens ()
    {
        heading(this, 'Choose a lens');
        this.add.text(W / 2, 104, `${TOOLS[this.tool].name} in hand. The lens shapes the beam for the whole run.`, { fontFamily: FONT, fontSize: '18px', color: '#c9ced8' }).setOrigin(0.5, 0);
        const go = (lens) =>
        {
            const old = R.load();
            if (old) { track('run_dropped', runState(old)); }
            this.run = R.newRun((Date.now() ^ (Math.random() * 1e9)) >>> 0, this.tool, lens);
            R.updateMeta(m => { m.runs += 1; });
            R.save(this.run);
            track('run_started', runState(this.run));
            this.scene.start('Map');
        };
        if (TEST_LENS) { go(TEST_LENS); return; }
        const cols = { clear: 0xe8ebf0, burning: 0xffb060, prism: 0xb8a0ff };
        const items = [ 'clear', 'burning', 'prism' ].map((id, i) => ({ x: 115 + i * 360, y: 170, w: 330, h: 300, title: LENSES[id].name, body: LENSES[id].text, color: cols[id], onPick: () => go(id) }));
        items.push({ style: 'list', x: W / 2 - 90, y: 520, w: 180, h: 46, size: 24, title: 'Back', onPick: () => this.scene.restart({}) });
        this.menu(items);
        hint(this, chooseHint(this));
    }

    back () { this.scene.start('Title'); }
}

// ---------------------------------------------------------------------- saves

export class SavesScene extends MenuScreen
{
    constructor () { super('Saves'); }

    init (data) { this.first = !!(data && data.first); }

    create ()
    {
        fitScene(this);
        musicOf(this).want('menu');
        R.initSaves();
        roseBackdrop(this);
        heading(this, 'Choose a save');
        this.sel = R.currentSlot();
        this.build();
        this.events.once('shutdown', () => this.closeCode());
    }

    build ()
    {
        if (this.cardObjs) { for (const o of this.cardObjs) { o.destroy(); } }
        this.cardObjs = [];
        const items = [];
        const w = 340, h = 330, gap = 36, x0 = (W - 3 * w - 2 * gap) / 2, y = 130;
        for (let n = 1; n <= R.SLOTS; n++)
        {
            const d = R.readSlot(n);
            const x = x0 + (n - 1) * (w + gap);
            items.push({ x, y, w, h, title: '', body: '', slot: n, onPick: () => this.choose(n) });
            this.cardText(n, d, x, y, w);
        }
        const by = 500;
        items.push({ style: 'list', x: 250, y: by, w: 250, h: 44, size: 22, title: 'Copy save code', onPick: () => this.copy() });
        items.push({ style: 'list', x: 530, y: by, w: 260, h: 44, size: 22, title: 'Paste save code', onPick: () => this.paste() });
        items.push({ style: 'list', x: 820, y: by, w: 170, h: 44, size: 22, title: 'Erase', onPick: () => this.erase() });
        if (!this.first) { items.push({ style: 'list', x: W / 2 - 80, y: 566, w: 160, h: 44, size: 22, title: 'Back', onPick: () => this.back() }); }
        this.menu(items, { focus: this.sel - 1, onFocus: (it) => { if (it && it.slot) { this.sel = it.slot; this.updateFor(); } } });
        // Erase is the one red word: it can't be undone.
        Object.assign(items[5], { ink: '#a8685a', inkOn: '#ffb4a0' });
        this.forT = this.forT || this.add.text(W / 2, 556, '', { fontFamily: FONT, fontStyle: 'italic', fontSize: '16px', color: DIM }).setOrigin(0.5, 0);
        if (!this.first) { this.forT.setY(616); }
        this.updateFor();
        if (!this.helpT) { this.helpT = hint(this, 'A save code moves a save between your phone and your computer. Copy it on one, paste it on the other.'); }
    }

    updateFor () { if (this.forT) { this.forT.setText(`Copy, paste and erase act on Save ${this.sel}.`); } }

    cardText (n, d, x, y, w)
    {
        const o = this.cardObjs;
        const tx = (xx, yy, s, st) => { const t = this.add.text(xx, yy, s, st).setDepth(32); o.push(t); return t; };
        if (!d || (!d.run && !d.meta.runs))
        {
            tx(x + 26, y + 22, `Save ${n}`, { fontFamily: TITLE_FONT, fontSize: '40px', color: '#c9ced8' });
            tx(x + w / 2, y + 160, 'Empty', { fontFamily: FONT, fontStyle: 'italic', fontSize: '20px', color: DIM, align: 'center', lineSpacing: 6 }).setOrigin(0.5);
            return;
        }
        const m = d.meta;
        o.push(this.add.image(x + 62, y + 66, 'hud_medallion').setDisplaySize(84, 84).setDepth(32));
        tx(x + 118, y + 26, `Save ${n}`, { fontFamily: TITLE_FONT, fontSize: '40px', color: '#f1dfb6' });
        tx(x + 120, y + 76, lastPlayed(m.last), { fontFamily: CAPS_FONT, fontSize: '15px', color: '#d9c9a3' });
        let yy = y + 128;
        if (d.run)
        {
            tx(x + 26, yy, 'Run in progress', { fontFamily: CAPS_FONT, fontSize: '15px', color: '#e8c27a' });
            tx(x + 26, yy + 22, `Matins, depth ${d.run.row + 1}\n${TOOLS[d.run.tool].name}, ${fmtTime(d.run.clock)} on the clock`, { fontFamily: FONT, fontSize: '19px', color: INK, lineSpacing: 4 });
            yy += 92;
        }
        const met = Object.keys(m.saints).filter(k => m.saints[k]).length;
        tx(x + 26, yy, `${m.runs} ${m.runs === 1 ? 'run' : 'runs'} · ${m.wins} ${m.wins === 1 ? 'win' : 'wins'}\n${met} of 6 saints met\nPlayed for ${playTime(m.playMs)}`,
            { fontFamily: FONT, fontSize: '17px', color: '#c9ced8', lineSpacing: 5 });
    }

    choose (n)
    {
        R.useSlot(n);
        this.registry.set('run', null);
        this.scene.start('Title');
    }

    copy ()
    {
        const code = R.exportCode(this.sel);
        if (!code) { this.toast(`Save ${this.sel} is empty.`); return; }
        const done = () => this.toast(`Save ${this.sel} copied. Paste it into the same screen on your other device.`);
        if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(code).then(done).catch(() => this.codeBox(code)); }
        else { this.codeBox(code); }
    }

    paste ()
    {
        const n = this.sel;
        this.codeBox('', (txt) =>
        {
            if (!R.importCode(n, txt)) { this.toast('That is not a Grisaille save code.'); return false; }
            this.toast(`Save ${n} loaded from the code.`);
            this.build();
            return true;
        }, R.readSlot(n) ? `This replaces Save ${n}.` : '');
    }

    erase ()
    {
        const n = this.sel;
        if (!R.readSlot(n)) { this.toast(`Save ${n} is already empty.`); return; }
        this.dialog(`Erase Save ${n}? Everything in it will be gone. This can't be undone.`, [
            { title: `Erase Save ${n}`, onPick: () => { R.eraseSlot(n); this.toast(`Save ${n} erased.`); this.build(); } },
            { title: 'Keep it', focus: true, onPick: () => {} }
        ]);
    }

    // A real text box over the game, so phones get their own keyboard and paste menu.
    codeBox (text, onLoad, warn = '')
    {
        this.closeCode();
        if (this.m) { this.m.setVisible(false); }
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:fixed;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:Alegreya,Georgia,serif';
        const box = document.createElement('div');
        box.style.cssText = 'background:#15171d;border:2px solid #a98a4a;border-radius:8px;padding:18px;width:min(560px,90vw);color:#e8e2d4;box-shadow:0 0 30px rgba(255,190,90,.25)';
        const p = document.createElement('div');
        p.textContent = onLoad ? `Paste a save code for Save ${this.sel}. ${warn}` : 'Copy this code, then paste it on your other device.';
        p.style.cssText = 'font-size:18px;margin-bottom:10px';
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'width:100%;height:110px;background:#0d0e12;color:#e8e2d4;border:1px solid #6b5a3a;border-radius:4px;font-size:13px;box-sizing:border-box;padding:8px';
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:12px;justify-content:flex-end;margin-top:12px';
        const btn = (label, fn) =>
        {
            const b = document.createElement('button');
            b.textContent = label;
            b.style.cssText = 'font-family:"Alegreya SC",Alegreya,serif;font-size:18px;padding:8px 18px;background:#2a2216;color:#fff3d6;border:1px solid #e8c27a;border-radius:6px;cursor:pointer';
            b.onclick = fn;
            row.appendChild(b);
        };
        if (onLoad) { btn('Load it', () => { if (onLoad(ta.value)) { this.closeCode(); } }); }
        btn(onLoad ? 'Cancel' : 'Done', () => this.closeCode());
        box.append(p, ta, row);
        wrap.appendChild(box);
        document.body.appendChild(wrap);
        ta.addEventListener('keydown', e => e.stopPropagation());
        this.input.keyboard.enabled = false;
        if (text) { ta.select(); } else { ta.focus(); }
        this.codeEl = wrap;
    }

    closeCode ()
    {
        if (!this.codeEl) { return; }
        this.codeEl.remove();
        this.codeEl = null;
        this.input.keyboard.enabled = true;
        if (this.m) { this.m.setVisible(true); this.m.cool = 0.2; }
    }

    update (time, delta) { if (this.codeEl) { return; } super.update(time, delta); }

    back () { if (!this.first) { this.scene.start('Title'); } }
}

function lastPlayed (ms)
{
    if (!ms) { return ''; }
    const days = Math.floor((Date.now() - ms) / 86400000);
    return days <= 0 ? 'last played today' : days === 1 ? 'last played yesterday' : `last played ${days} days ago`;
}

function playTime (ms)
{
    const m = Math.round(ms / 60000);
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// ---------------------------------------------------------------------- options

const SHAKE = [ 'Off', 'Low', 'Full' ];

export class OptionsScene extends MenuScreen
{
    constructor () { super('Options'); }

    init (data) { this.from = (data && data.from) || 'Title'; }

    create ()
    {
        fitScene(this);
        const s = loadSettings();
        const sfx = sfxOf(this);
        if (this.from === 'Fight') { this.add.rectangle(0, 0, W, H, 0x050507, 0.82).setOrigin(0, 0); }
        else { roseBackdrop(this); }
        heading(this, 'Options', 22);
        const px = 300, pw = 680, py = 80, ph = 546;
        const g = this.add.graphics();
        glassPane(g, px, py, pw, ph);
        const items = [];
        let y = py + 14;
        const head = (t) => { this.add.text(px + 22, y, t, { fontFamily: TITLE_FONT, fontSize: '30px', color: '#e8c27a' }).setDepth(31); y += 42; };
        const step = (key, lo, hi, d, wrap) => { let v = s[key] + d; if (wrap) { v = v > hi ? lo : v < lo ? hi : v; } s[key] = Math.max(lo, Math.min(hi, v)); saveSettings(); };
        const rh = isTester() ? 36 : 40;       // testers have one row more
        const row = (title, desc, extra) => { items.push({ style: 'row', x: px + 6, y, w: pw - 12, h: rh - 2, size: 20, title, desc, ...extra }); y += rh; };
        const vol = (key) => ({ slider: () => s[key], onAdjust: (it, d, wrap) => { step(key, 0, 10, d, wrap); sfx.setVolume(fxVolume(s)); musicOf(this).setVolume(musicVolume(s)); } });
        const flag = (key, on, off) => ({ value: () => s[key] ? on : off, onAdjust: () => { s[key] = !s[key]; saveSettings(); } });

        head('Sound');
        row('All sound', 'How loud the whole game is.', vol('volAll'));
        row('Music', 'How loud the music plays.', vol('volMusic'));
        row('Effects', 'How loud hits, the beam and the menus are.', vol('volFx'));
        y += 6;
        head('Screen');
        row('Screen shake', 'How hard the screen shakes on big hits.', { value: () => SHAKE[s.shake], onAdjust: (it, d, wrap) => step('shake', 0, 2, d, wrap) });
        row('Light flashes', 'How bright hit flashes and the glow around light are. Turn it down if they are hard on your eyes.', { slider: () => s.flashes, onAdjust: (it, d, wrap) => step('flashes', 0, 10, d, wrap) });
        row('Full screen', 'Fill the whole screen.', { value: () => this.scale.isFullscreen ? 'On' : 'Off', onAdjust: () => { try { this.scale.toggleFullscreen(); } catch (e) { /* not allowed */ } } });
        y += 6;
        head('Controls');
        row('Aim help (touch and gamepad)', 'Nudges your aim toward a nearby enemy when you aim with a thumb or a stick.', flag('assist', 'On', 'Off'));
        row('Beam on touch', 'Hold: the beam fires while your thumb drags. Stays on: it keeps firing after you lift your thumb, so the same thumb can dash. Tap to stop it.', { value: () => s.beamToggle ? 'Stays on' : 'Hold', onAdjust: () => { s.beamToggle = !s.beamToggle; saveSettings(); } });
        row('Touch buttons', 'Which thumb gets Dash, Flare and Tool on a phone. Left side swaps the screen halves too.', { value: () => s.touchSide === 'left' ? 'Left side' : 'Right side', onAdjust: () => { s.touchSide = s.touchSide === 'left' ? 'right' : 'left'; saveSettings(); } });
        if (isTester()) { row('Share play data', 'Sends how your runs go to the people making the game, under your tester code.', { value: () => s.playData ? 'On' : 'Off', onAdjust: () => { s.playData = !s.playData; saveSettings(); if (!s.playData) { forget(); } } }); }
        items.push({ style: 'list', x: W / 2 - 70, y: py + ph + 6, w: 140, h: 44, size: 24, title: 'Back', desc: '', onPick: () => this.back() });
        this.descT = this.add.text(W / 2, H - 14, '', { fontFamily: FONT, fontStyle: 'italic', fontSize: '17px', color: '#c9ced8', align: 'center', wordWrap: { width: 1000 } }).setOrigin(0.5, 1);
        this.menu(items, { onFocus: (it) => this.descT.setText(it && it.desc ? `${it.title}: ${it.desc}` : '') });
    }

    back ()
    {
        if (this.from === 'Fight')
        {
            const f = this.scene.get('Fight');
            this.scene.stop();
            if (f && f.optionsClosed) { f.optionsClosed(); }
            return;
        }
        this.scene.start(this.from);
    }
}

// ---------------------------------------------------------------------- credits

// After Exit Game, when the browser won't let the page close its own tab.
export class FarewellScene extends MenuScreen
{
    constructor () { super('Farewell'); }

    create ()
    {
        fitScene(this);
        this.cameras.main.setBackgroundColor('#050507');
        this.add.text(W / 2, H / 2 - 60, 'The window is dark.', { fontFamily: TITLE_FONT, fontSize: '48px', color: '#dfe2e8' }).setOrigin(0.5);
        this.add.text(W / 2, H / 2 + 4, 'Your run is saved. You can close this tab.', { fontFamily: FONT, fontSize: '22px', color: INK }).setOrigin(0.5);
        this.menu([ { style: 'list', x: W / 2 - 90, y: H / 2 + 70, w: 180, h: 44, size: 24, title: 'Return', onPick: () => this.scene.start('Title') } ], { focus: 0 });
    }

    back () { this.scene.start('Title'); }
}

export class CreditsScene extends MenuScreen
{
    constructor () { super('Credits'); }

    create ()
    {
        fitScene(this);
        roseBackdrop(this);
        heading(this, 'Credits');
        const g = this.add.graphics();
        glassPane(g, 290, 104, 700, 446);
        const lines = [
            [ 'Engine', 'Phaser' ],
            [ 'Type', 'Grenze Gotisch, Alegreya and Alegreya SC, under the SIL Open Font License' ],
            [ 'Paintings', 'Made with Gemini and upscaled with Upscayl' ],
            [ 'Animation', 'Carré\'s walk made with Kling' ],
            [ 'Music', 'Placeholder, from the VCSL sample library (CC0)' ],
            [ 'About AI', 'Paintings, animation and much of the code were made with the help of AI tools (Gemini, Kling, Claude).' ]
        ];
        let y = 124;
        for (const [ a, b ] of lines)
        {
            this.add.text(330, y, a, { fontFamily: CAPS_FONT, fontSize: '18px', color: '#e8c27a' });
            this.add.text(330, y + 24, b, { fontFamily: FONT, fontSize: '21px', color: INK, wordWrap: { width: 620 } });
            y += b.length > 60 ? 88 : 66;
        }
        this.menu([ { style: 'list', x: W / 2 - 70, y: 560, w: 140, h: 44, size: 24, title: 'Back', onPick: () => this.back() } ]);
    }

    back () { this.scene.start('Title'); }
}
