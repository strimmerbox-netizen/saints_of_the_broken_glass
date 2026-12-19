import Phaser from 'phaser';
import { TUNING } from '../tuning.js';
import { makeRng } from '../rng.js';
import { traceBeam } from '../beam.js';
import { pushCircleFromCircle, pushCircleFromSegment } from '../geom.js';
import { Sfx } from '../audio.js';

const STEP = 1 / 60;

const COLORS = {
    bg: 0x16171b,
    floorLine: 0x1f2127,
    stone: 0x3d4048,
    stoneEdge: 0x5a5e68,
    lead: 0x6f7a90,
    shaft: 0xffd98a,
    player: 0x9aa1ad,
    playerLit: 0xffe7a8,
    beamCore: 0xfff6d8,
    beamGlow: 0xffd27a,
    shardling: 0x9fb0c4,
    hollow: 0x4d535e,
    hollowEdge: 0x7d8594,
    hands: 0xc8bfa8,
    litter: 0xd6e6ff,
    mote: 0xffe08a,
    shard: 0xd0d8e0,
    bolt: 0xc9d3de,
    warn: 0xb9c2cf,
    flash: 0xffffff
};

const SETTINGS_KEY = 'sobg-feel-settings';

export class ArenaScene extends Phaser.Scene
{
    constructor ()
    {
        super('Arena');
    }

    init (data)
    {
        this.mode = data.mode === 'auto' ? 'auto' : 'light';
        this.light = this.mode === 'light';
    }

    create ()
    {
        this.T = TUNING;
        this.W = TUNING.arena.width;
        this.H = TUNING.arena.height;

        this.settings = Object.assign({ shake: true, muted: false, debug: false }, loadSettings());
        this.sfx = this.game.registry.get('sfx');
        if (!this.sfx) { this.sfx = new Sfx(); this.game.registry.set('sfx', this.sfx); }
        this.sfx.setMuted(this.settings.muted);

        this.buildGeometry();

        this.gStatic = this.add.graphics();
        this.gDyn = this.add.graphics();
        this.gHud = this.add.graphics().setDepth(10);
        this.drawStatic();

        const font = { fontFamily: 'system-ui, sans-serif', fontSize: '15px', color: '#c9ced8' };
        this.txtTimer = this.add.text(this.W / 2, 14, '', { ...font, fontSize: '18px' }).setOrigin(0.5, 0).setDepth(11);
        this.txtMode = this.add.text(this.W - 16, 14, '', { ...font, align: 'right' }).setOrigin(1, 0).setDepth(11);
        this.txtHelp = this.add.text(16, this.H - 12, '', { ...font, fontSize: '13px', color: '#8d93a0' }).setOrigin(0, 1).setDepth(11);
        const small = { ...font, fontSize: '11px', color: '#8d93a0' };
        this.add.text(242, 14, 'INTEGRITY', small).setDepth(11);
        if (this.light)
        {
            this.add.text(242, 47, 'ARDOR', small).setDepth(11);
            this.add.text(242, 30, 'DASH · FLARE', small).setDepth(11);
        }
        else
        {
            this.add.text(82, 30, 'DASH', small).setDepth(11);
        }
        this.txtDebug = this.add.text(16, 96, '', { ...font, fontSize: '12px', color: '#9fd' }).setDepth(11);
        this.txtOver = this.add.text(this.W / 2, this.H / 2, '', { ...font, fontSize: '20px', align: 'center', color: '#e8ebf0', lineSpacing: 6 })
            .setOrigin(0.5).setDepth(21).setVisible(false);
        this.gOver = this.add.graphics().setDepth(20);

        this.txtMode.setText(this.light ? 'LIGHT CORE\nshafts, Ardor, beam, Flare' : 'PLAIN AUTO-FIRE\nmove, dash, auto weapon');
        this.txtHelp.setText(this.light
            ? 'WASD move   Space/Shift dash   hold Left mouse: beam   Right mouse/E: Flare   ·   P pause  R restart  T other version  K shake  M mute  F1 debug'
            : 'WASD move   Space/Shift dash   (weapon fires on its own)   ·   P pause  R restart  T other version  K shake  M mute  F1 debug');

        this.keys = this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,SHIFT,E,R,K,M,P,T,C,F1,ENTER');
        this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT,F1');
        this.input.mouse.disableContextMenu();
        this.input.addPointer(3);
        this.touch = { enabled: false, stick: null, aim: null, lastAim: -Math.PI / 2 };
        this.input.on(Phaser.Input.Events.POINTER_DOWN, (p) =>
        {
            this.sfx.unlock();
            if (p.wasTouch) { this.touchDown(p); return; }
            if (p.rightButtonDown()) { this.queueFlare(); }
        });
        this.input.on(Phaser.Input.Events.POINTER_MOVE, (p) => { if (p.wasTouch) { this.touchMove(p); } });
        this.input.on(Phaser.Input.Events.POINTER_UP, (p) => { this.touchUp(p); });
        this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, (p) => { this.touchUp(p); });
        this.input.keyboard.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, () => this.sfx.unlock());

        this.padPrev = {};
        this.resetFight();
    }

    // ------------------------------------------------------------------ setup

    buildGeometry ()
    {
        const { W, H } = this;
        const wall = this.T.arena.wall;
        const L = this.T.layout;

        this.walls = [
            { ax: wall, ay: wall, bx: W - wall, by: wall, mat: 'stone' },
            { ax: W - wall, ay: wall, bx: W - wall, by: H - wall, mat: 'stone' },
            { ax: W - wall, ay: H - wall, bx: wall, by: H - wall, mat: 'stone' },
            { ax: wall, ay: H - wall, bx: wall, by: wall, mat: 'stone' },
            ...L.leadWalls.map(s => ({ ...s, mat: 'lead' }))
        ];
        this.pillars = L.pillars.map(p => ({ ...p }));
        this.shafts = this.light ? L.shafts.map(s => ({ ...s })) : [];
    }

    resetFight ()
    {
        const T = this.T;
        this.rng = makeRng(T.fight.seed);
        this.simTime = 0;
        this.fightTime = 0;
        this.acc = 0;
        this.hitStop = 0;
        this.nextId = 1;
        this.over = null;
        this.paused = false;

        this.player = {
            x: this.W / 2, y: this.H / 2 + 130, vx: 0, vy: 0,
            r: T.player.radius,
            integrity: T.player.integrity,
            ardor: this.light ? T.light.startArdor : 0,
            dashT: 0, dashCd: 0, dashDx: 1, dashDy: 0,
            invuln: 0, hurtFlash: 0, slowT: 0,
            flareCd: 0, toolT: 0.5,
            beamLocked: false, aim: 0,
            trail: []
        };

        this.enemies = [];
        this.projectiles = [];
        this.litter = [];
        this.motes = [];
        this.particles = [];
        this.rings = [];
        this.warnings = [];
        this.waveIdx = 0;
        this.pendingSpawns = [];

        this.dashQueuedAt = -99;
        this.flareQueuedAt = -99;
        this.beamTrace = null;
        this.beamFiring = false;

        this.stats = {
            kills: 0, damageTaken: 0, hitsTaken: 0, dashes: 0, flares: 0,
            damageBy: { beam: 0, flare: 0, tool: 0, auto: 0 },
            emptyTime: 0, beamTime: 0, bendWeighted: 0, shaftTime: 0,
            lastHitBy: '-'
        };

        this.txtOver.setVisible(false);
        this.gOver.clear();
    }

    // ------------------------------------------------------------------ input

    queueDash () { this.dashQueuedAt = this.simTime; }

    // Touch: left half is a floating stick, right half is drag-to-aim (the beam fires while
    // dragging), plus Dash and Flare buttons. Tap the screen after a fight to play again.
    touchButtons ()
    {
        const { W, H } = this;
        const b = [ { id: 'dash', x: W - 92, y: H - 150, r: 48, label: 'DASH' } ];
        if (this.light) { b.push({ id: 'flare', x: W - 210, y: H - 72, r: 42, label: 'FLARE' }); }
        return b;
    }

    touchDown (p)
    {
        const T = this.touch;
        if (!T.enabled) { T.enabled = true; this.updateHelp(); }
        if (this.over) { this.resetFight(); return; }
        if (p.y < 70 && p.x > this.W - 200) { this.paused = !this.paused; return; }
        for (const b of this.touchButtons())
        {
            if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 10)
            {
                if (b.id === 'dash') { this.queueDash(); }
                else { this.queueFlare(); }
                return;
            }
        }
        if (p.x < this.W / 2 && !T.stick) { T.stick = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y }; }
        else if (p.x >= this.W / 2 && !T.aim) { T.aim = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y }; }
    }

    touchMove (p)
    {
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

    updateHelp ()
    {
        if (this.touch.enabled)
        {
            this.txtHelp.setText(this.light
                ? 'Left thumb: move   Right thumb: drag to aim and fire the beam   Buttons: Dash, Flare   Tap top right: pause'
                : 'Left thumb: move   Right thumb: Dash button   (weapon fires on its own)   Tap top right: pause');
        }
    }

    queueFlare () { if (this.light) { this.flareQueuedAt = this.simTime; } }

    readInput ()
    {
        const k = this.keys;
        let mx = 0;
        let my = 0;
        if (k.A.isDown || k.LEFT.isDown) { mx -= 1; }
        if (k.D.isDown || k.RIGHT.isDown) { mx += 1; }
        if (k.W.isDown || k.UP.isDown) { my -= 1; }
        if (k.S.isDown || k.DOWN.isDown) { my += 1; }

        const p = this.player;
        const ptr = this.input.activePointer;
        const T = this.touch;
        let aim;
        let beam = false;

        if (T.enabled)
        {
            aim = T.lastAim;
            if (T.stick)
            {
                const sx = (T.stick.x - T.stick.ox) / 60;
                const sy = (T.stick.y - T.stick.oy) / 60;
                if (Math.hypot(sx, sy) > 0.15) { mx = sx; my = sy; }
            }
            if (T.aim)
            {
                const ax = T.aim.x - T.aim.ox;
                const ay = T.aim.y - T.aim.oy;
                if (Math.hypot(ax, ay) > 14) { aim = Math.atan2(ay, ax); T.lastAim = aim; beam = true; }
            }
        }
        else
        {
            aim = Math.atan2(ptr.worldY - p.y, ptr.worldX - p.x);
            beam = ptr.leftButtonDown();
        }

        if (Phaser.Input.Keyboard.JustDown(k.SPACE) || Phaser.Input.Keyboard.JustDown(k.SHIFT)) { this.queueDash(); }
        if (Phaser.Input.Keyboard.JustDown(k.E)) { this.queueFlare(); }

        // Gamepad (optional): left stick move, right stick aim, RT beam, A dash, B or LB Flare.
        const gp = this.input.gamepad;
        if (gp && gp.total > 0)
        {
            const pad = gp.getPad(0);
            if (pad)
            {
                const ls = pad.leftStick;
                if (Math.hypot(ls.x, ls.y) > 0.2) { mx = ls.x; my = ls.y; }
                const rs = pad.rightStick;
                if (Math.hypot(rs.x, rs.y) > 0.3) { aim = Math.atan2(rs.y, rs.x); this.padAim = aim; }
                else if (this.padAim !== undefined && !ptr.isDown) { aim = this.padAim; }
                if (pad.R2 > 0.3) { beam = true; }
                const a = pad.buttons[0] && pad.buttons[0].pressed;
                const b = (pad.buttons[1] && pad.buttons[1].pressed) || (pad.buttons[4] && pad.buttons[4].pressed);
                if (a && !this.padPrev.a) { this.queueDash(); }
                if (b && !this.padPrev.b) { this.queueFlare(); }
                this.padPrev = { a, b };
            }
        }

        const len = Math.hypot(mx, my);
        if (len > 1) { mx /= len; my /= len; }

        this.inp = { mx, my, aim, beam };
    }

    // ------------------------------------------------------------------ loop

    update (time, delta)
    {
        const k = this.keys;
        const JD = Phaser.Input.Keyboard.JustDown;

        if (JD(k.R)) { this.resetFight(); }
        if (JD(k.T)) { this.switchMode(); return; }
        if (JD(k.K)) { this.settings.shake = !this.settings.shake; saveSettings(this.settings); }
        if (JD(k.M)) { this.settings.muted = !this.settings.muted; this.sfx.setMuted(this.settings.muted); saveSettings(this.settings); }
        if (JD(k.F1)) { this.settings.debug = !this.settings.debug; saveSettings(this.settings); }
        if (JD(k.P) && !this.over) { this.paused = !this.paused; }
        if (this.over && JD(k.ENTER)) { this.resetFight(); }
        if (this.over && JD(k.C)) { this.copyResults(); }

        this.readInput();
        if (this.over && this.dashQueuedAt !== -99 && this.touch && !this.touch.enabled) { this.resetFight(); this.render(); return; }

        if (!this.paused && !this.over)
        {
            this.acc += Math.min(delta / 1000, 0.1);
            while (this.acc >= STEP)
            {
                if (this.hitStop > 0) { this.hitStop -= STEP; }
                else { this.step(STEP); }
                this.acc -= STEP;
                if (this.over) { break; }
            }
        }

        if (!this.light || this.paused || this.over || !this.beamFiring) { this.sfx.setHum(false); }

        this.render();
    }

    switchMode ()
    {
        const next = this.light ? 'auto' : 'light';
        const url = new URL(window.location.href);
        url.searchParams.set('mode', next);
        window.history.replaceState(null, '', url);
        this.scene.restart({ mode: next });
    }

    step (dt)
    {
        this.simTime += dt;
        this.fightTime += dt;

        this.updateSpawns(dt);
        this.updatePlayer(dt);
        if (this.light)
        {
            this.updateBeam(dt);
            this.updateFlare();
            this.updateShardcast(dt);
            this.updateMotes(dt);
        }
        else
        {
            this.updateAutoWeapon(dt);
        }
        this.updateProjectiles(dt);
        this.updateEnemies(dt);
        this.processDeaths();
        this.updateEffects(dt);

        const p = this.player;
        if (this.light && p.ardor < 1) { this.stats.emptyTime += dt; }

        if (p.integrity <= 0) { this.endFight('shattered'); return; }

        const allSpawned = this.waveIdx >= this.T.fight.waves.length && this.pendingSpawns.length === 0 && this.warnings.length === 0;
        if (allSpawned && this.enemies.length === 0) { this.endFight('cleared'); }
    }

    // ------------------------------------------------------------------ spawning

    updateSpawns (dt)
    {
        const F = this.T.fight;
        while (this.waveIdx < F.waves.length && this.fightTime >= F.waves[this.waveIdx].t - F.spawnWarning)
        {
            const w = F.waves[this.waveIdx++];
            const spot = this.pickSpawnSpot();
            this.warnings.push({ ...w, x: spot.x, y: spot.y, t: F.spawnWarning, total: F.spawnWarning });
            if (w.type === 'shardling') { this.sfx.flockChime(); }
        }

        for (let i = this.warnings.length - 1; i >= 0; i--)
        {
            const wr = this.warnings[i];
            wr.t -= dt;
            if (wr.t <= 0)
            {
                for (let n = 0; n < wr.n; n++)
                {
                    const spread = wr.type === 'shardling' ? 28 : 70;
                    this.pendingSpawns.push({
                        type: wr.type,
                        x: clamp(wr.x + this.rng.range(-spread, spread), 50, this.W - 50),
                        y: clamp(wr.y + this.rng.range(-spread, spread), 50, this.H - 50)
                    });
                }
                this.warnings.splice(i, 1);
            }
        }

        while (this.pendingSpawns.length > 0 && this.enemies.length < F.maxAlive)
        {
            const s = this.pendingSpawns.shift();
            this.spawnEnemy(s.type, s.x, s.y);
        }
    }

    pickSpawnSpot ()
    {
        const p = this.player;
        const m = 70;
        for (let tries = 0; tries < 20; tries++)
        {
            const edge = this.rng.int(0, 3);
            let x;
            let y;
            if (edge === 0) { x = this.rng.range(m, this.W - m); y = m; }
            else if (edge === 1) { x = this.W - m; y = this.rng.range(m, this.H - m); }
            else if (edge === 2) { x = this.rng.range(m, this.W - m); y = this.H - m; }
            else { x = m; y = this.rng.range(m, this.H - m); }
            if (Math.hypot(x - p.x, y - p.y) > 320) { return { x, y }; }
        }
        return { x: m, y: m };
    }

    spawnEnemy (type, x, y)
    {
        const d = this.T.enemies[type];
        this.enemies.push({
            id: this.nextId++, type, x, y, vx: 0, vy: 0, kx: 0, ky: 0,
            r: d.radius, hp: d.hp, maxHp: d.hp, mat: 'glass',
            flash: 0, dead: false, state: 'walk', stateT: 0, grabCd: 0,
            jx: this.rng.range(-30, 30), jy: this.rng.range(-30, 30),
            killDx: 0, killDy: 0, killSource: null, inShaftAtDeath: false,
            spawnT: 0.25
        });
    }

    // ------------------------------------------------------------------ player

    updatePlayer (dt)
    {
        const P = this.T.player;
        const p = this.player;
        const { mx, my, aim } = this.inp;
        p.aim = aim;

        p.dashCd = Math.max(0, p.dashCd - dt);
        p.invuln = Math.max(0, p.invuln - dt);
        p.hurtFlash = Math.max(0, p.hurtFlash - dt);
        p.slowT = Math.max(0, p.slowT - dt);
        p.flareCd = Math.max(0, p.flareCd - dt);

        // Buffered dash: a press slightly before the cooldown ends still goes off.
        if (p.dashT <= 0 && p.dashCd <= 0 && this.simTime - this.dashQueuedAt <= P.dash.buffer)
        {
            let dx = mx;
            let dy = my;
            if (Math.hypot(dx, dy) < 0.1) { dx = Math.cos(aim); dy = Math.sin(aim); }
            const l = Math.hypot(dx, dy) || 1;
            p.dashDx = dx / l; p.dashDy = dy / l;
            p.dashT = P.dash.duration;
            p.dashCd = P.dash.cooldown;
            p.invuln = Math.max(p.invuln, P.dash.duration + P.dash.invulnExtra);
            this.dashQueuedAt = -99;
            this.stats.dashes++;
            this.sfx.dash();
        }

        if (p.dashT > 0)
        {
            p.dashT -= dt;
            p.vx = p.dashDx * P.dash.speed;
            p.vy = p.dashDy * P.dash.speed;
            p.trail.push({ x: p.x, y: p.y, t: 0.18 });
            if (p.dashT <= 0) { p.vx *= 0.35; p.vy *= 0.35; }
        }
        else
        {
            const slow = p.slowT > 0 ? this.T.enemies.hollow.grabSlow : 1;
            const tx = mx * P.speed * slow;
            const ty = my * P.speed * slow;
            const rate = (Math.hypot(mx, my) > 0.1 ? P.accel : P.decel) * dt;
            p.vx = approach(p.vx, tx, rate);
            p.vy = approach(p.vy, ty, rate);
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.collideBody(p, p.r);

        for (let i = p.trail.length - 1; i >= 0; i--)
        {
            p.trail[i].t -= dt;
            if (p.trail[i].t <= 0) { p.trail.splice(i, 1); }
        }

        if (this.light && this.inShaft(p.x, p.y)) { this.stats.shaftTime += dt; }
    }

    collideBody (o, r)
    {
        const wall = this.T.arena.wall;
        o.x = clamp(o.x, wall + r, this.W - wall - r);
        o.y = clamp(o.y, wall + r, this.H - wall - r);
        for (const c of this.pillars) { pushCircleFromCircle(o, r, c.x, c.y, c.r); }
        for (const w of this.walls)
        {
            if (w.mat === 'lead') { pushCircleFromSegment(o, r, w.ax, w.ay, w.bx, w.by, 3); }
        }
    }

    inShaft (x, y)
    {
        for (const s of this.shafts)
        {
            if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) { return s; }
        }
        return null;
    }

    hurtPlayer (amount, source)
    {
        const p = this.player;
        if (p.invuln > 0 || p.dashT > 0) { return false; }
        p.integrity -= amount;
        p.invuln = this.T.player.hurtInvuln;
        p.hurtFlash = 0.12;
        this.stats.damageTaken += amount;
        this.stats.hitsTaken++;
        this.stats.lastHitBy = source;
        this.hitStop = Math.max(this.hitStop, this.T.feel.hitStopHurt);
        this.shake(140, 0.006);
        this.sfx.hurt();
        return true;
    }

    // ------------------------------------------------------------------ light

    beamWorld ()
    {
        return { walls: this.walls, litter: this.litter, pillars: this.pillars, enemies: this.enemies.filter(e => !e.dead && e.spawnT <= 0) };
    }

    updateBeam (dt)
    {
        const L = this.T.light;
        const p = this.player;

        if (!this.inp.beam) { p.beamLocked = false; }

        const wanted = this.inp.beam && p.dashT <= 0;
        const firing = wanted && !p.beamLocked && p.ardor > 0;
        this.beamFiring = firing;

        if (firing)
        {
            p.ardor = Math.max(0, p.ardor - L.beamDrain * dt);
            if (p.ardor <= 0) { p.beamLocked = true; }
            if (p.ardor < 15) { this.sfx.lowGauge(); }

            const tr = traceBeam(this.beamWorld(), p.x, p.y, p.aim, L.beam);
            this.beamTrace = tr;
            this.stats.beamTime += dt;
            this.stats.bendWeighted += (tr.bends + tr.reflections) * dt;

            const byId = new Map(this.enemies.map(e => [ e.id, e ]));
            for (const h of tr.hits)
            {
                const e = byId.get(h.id);
                if (e && !e.dead) { this.damageEnemy(e, L.beam.dps * dt, 'beam', h.dx, h.dy, 30 * dt * 60 * 0.02); }
            }
            this.sfx.setHum(true, 0.4 + 0.6 * (tr.bends + tr.reflections) / L.beam.maxTotal);
        }
        else
        {
            this.beamTrace = null;
            this.sfx.setHum(false);
            // The glass either fills with light or gives it out, never both.
            if (this.inShaft(p.x, p.y))
            {
                p.ardor = Math.min(L.maxArdor, p.ardor + L.shaftFill * dt);
            }
        }
    }

    updateFlare ()
    {
        const F = this.T.light.flare;
        const p = this.player;
        if (p.flareCd > 0 || this.simTime - this.flareQueuedAt > 0.15) { return; }

        this.flareQueuedAt = -99;
        p.flareCd = F.cooldown;
        this.stats.flares++;

        const power = p.ardor;
        const radius = F.baseRadius + F.radiusPerArdor * power;
        const damage = power > 0 ? F.baseDamage + F.damagePerArdor * power : 0;
        p.ardor = 0;

        let hit = false;
        for (const e of this.enemies)
        {
            if (e.dead) { continue; }
            const dx = e.x - p.x;
            const dy = e.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d > radius + e.r) { continue; }
            const nx = d > 0 ? dx / d : 1;
            const ny = d > 0 ? dy / d : 0;
            const falloff = 1 - Math.min(1, d / (radius + e.r));
            const kb = power > 0 ? F.knockback * (0.4 + 0.6 * falloff) : F.emptyShove * (0.5 + 0.5 * falloff);
            if (damage > 0) { this.damageEnemy(e, damage, 'flare', nx, ny, 0); }
            const t = this.T.enemies[e.type];
            e.kx += nx * kb * t.knockbackTaken;
            e.ky += ny * kb * t.knockbackTaken;
            if (e.state === 'windup') { e.state = 'walk'; e.grabCd = 0.8; }
            hit = true;
        }

        this.rings.push({ x: p.x, y: p.y, r: radius, t: 0.28, total: 0.28, power });
        this.sfx.flare(power);
        if (hit) { this.hitStop = Math.max(this.hitStop, this.T.feel.hitStopFlare); }
        this.shake(160, 0.002 + 0.004 * power / 100);
    }

    updateShardcast (dt)
    {
        const S = this.T.light.shardcast;
        const p = this.player;
        p.toolT -= dt;
        if (p.toolT > 0) { return; }
        const target = this.nearestEnemy(p.x, p.y, S.range);
        p.toolT = S.interval;
        if (!target) { p.toolT = 0.1; return; }
        const a = Math.atan2(target.y - p.y, target.x - p.x);
        this.projectiles.push({
            x: p.x, y: p.y, dx: Math.cos(a), dy: Math.sin(a), speed: S.speed,
            dist: 0, range: S.range, damage: S.damage, pierce: 0, source: 'tool', hitIds: new Set()
        });
        this.sfx.shot();
    }

    updateMotes (dt)
    {
        const L = this.T.light;
        const p = this.player;
        for (let i = this.motes.length - 1; i >= 0; i--)
        {
            const m = this.motes[i];
            m.life -= dt;
            const dx = p.x - m.x;
            const dy = p.y - m.y;
            const d = Math.hypot(dx, dy);
            if (d < L.motePickupRadius)
            {
                const sp = 520;
                m.x += dx / (d || 1) * sp * dt;
                m.y += dy / (d || 1) * sp * dt;
            }
            if (d < p.r + 6)
            {
                p.ardor = Math.min(L.maxArdor, p.ardor + m.value);
                this.sfx.mote();
                this.motes.splice(i, 1);
                continue;
            }
            if (m.life <= 0) { this.motes.splice(i, 1); }
        }
    }

    // ------------------------------------------------------------------ auto version

    updateAutoWeapon (dt)
    {
        const A = this.T.auto;
        const p = this.player;
        p.toolT -= dt;
        if (p.toolT > 0) { return; }
        const target = this.nearestEnemy(p.x, p.y, A.range);
        if (!target) { p.toolT = 0.05; return; }
        p.toolT = A.interval;
        const a = Math.atan2(target.y - p.y, target.x - p.x);
        this.projectiles.push({
            x: p.x, y: p.y, dx: Math.cos(a), dy: Math.sin(a), speed: A.speed,
            dist: 0, range: A.range, damage: A.damage, pierce: A.pierce, source: 'auto', hitIds: new Set()
        });
        this.sfx.shot();
    }

    nearestEnemy (x, y, range)
    {
        let best = null;
        let bd = range;
        for (const e of this.enemies)
        {
            if (e.dead || e.spawnT > 0) { continue; }
            const d = Math.hypot(e.x - x, e.y - y);
            if (d < bd) { bd = d; best = e; }
        }
        return best;
    }

    updateProjectiles (dt)
    {
        const wall = this.T.arena.wall;
        for (let i = this.projectiles.length - 1; i >= 0; i--)
        {
            const b = this.projectiles[i];
            const move = b.speed * dt;
            b.x += b.dx * move;
            b.y += b.dy * move;
            b.dist += move;

            let gone = false;
            for (const e of this.enemies)
            {
                if (e.dead || e.spawnT > 0 || b.hitIds.has(e.id)) { continue; }
                if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 3)
                {
                    b.hitIds.add(e.id);
                    this.damageEnemy(e, b.damage, b.source, b.dx, b.dy, 90);
                    if (b.pierce-- <= 0) { gone = true; break; }
                }
            }
            if (gone) { this.projectiles.splice(i, 1); continue; }

            let blocked = b.x < wall || b.y < wall || b.x > this.W - wall || b.y > this.H - wall;
            for (const c of this.pillars) { if (Math.hypot(b.x - c.x, b.y - c.y) < c.r) { blocked = true; } }

            if (blocked || b.dist >= b.range)
            {
                // Shardcast shards that miss stick in the floor as shard litter.
                if (b.source === 'tool' && !blocked)
                {
                    this.addLitter(b.x, b.y, b.dx, b.dy, this.T.light.litter.toolLife);
                }
                this.projectiles.splice(i, 1);
            }
        }
    }

    // ------------------------------------------------------------------ enemies

    updateEnemies (dt)
    {
        const p = this.player;
        const E = this.T.enemies;
        const L = this.T.light;
        const chase = this.light
            ? L.shardlingChaseMin + (L.shardlingChaseMax - L.shardlingChaseMin) * (p.ardor / L.maxArdor)
            : 1;

        for (const e of this.enemies)
        {
            if (e.dead) { continue; }
            e.flash = Math.max(0, e.flash - dt);
            if (e.spawnT > 0) { e.spawnT -= dt; continue; }

            const d = E[e.type];
            const toPx = p.x - e.x;
            const toPy = p.y - e.y;
            const dist = Math.hypot(toPx, toPy) || 1;
            let tx = 0;
            let ty = 0;

            if (e.type === 'shardling')
            {
                tx = toPx / dist * d.speed * chase;
                ty = toPy / dist * d.speed * chase;
                // Separation keeps the flock readable.
                for (const o of this.enemies)
                {
                    if (o === e || o.dead || o.type !== 'shardling') { continue; }
                    const sx = e.x - o.x;
                    const sy = e.y - o.y;
                    const sd = Math.hypot(sx, sy);
                    if (sd > 0 && sd < d.separation * 2)
                    {
                        const push = (d.separation * 2 - sd) / (d.separation * 2) * 140;
                        tx += sx / sd * push;
                        ty += sy / sd * push;
                    }
                }
                const turn = Math.min(1, 7 * dt);
                e.vx += (tx - e.vx) * turn;
                e.vy += (ty - e.vy) * turn;

                if (dist < e.r + p.r && this.hurtPlayer(d.contactDamage, 'Shardling'))
                {
                    e.kx -= toPx / dist * 320;
                    e.ky -= toPy / dist * 320;
                }
            }
            else
            {
                e.grabCd = Math.max(0, e.grabCd - dt);
                if (e.state === 'windup')
                {
                    e.stateT -= dt;
                    e.vx *= 0.8; e.vy *= 0.8;
                    if (e.stateT <= 0)
                    {
                        if (dist < d.grabReach + p.r && this.hurtPlayer(d.grabDamage, 'Lapsed grab'))
                        {
                            p.slowT = d.grabSlowTime;
                        }
                        e.state = 'walk';
                        e.grabCd = d.grabCooldown;
                    }
                }
                else
                {
                    let gx = p.x;
                    let gy = p.y;
                    // Light version: when Carré is far, the Lapsed drift into shafts to soak up light.
                    if (this.light && dist > d.shaftSeekRange)
                    {
                        const s = this.nearestShaft(e.x, e.y);
                        if (s) { gx = s.x + s.w / 2 + e.jx; gy = s.y + s.h / 2 + e.jy; }
                    }
                    const gdx = gx - e.x;
                    const gdy = gy - e.y;
                    const gd = Math.hypot(gdx, gdy);
                    if (gd > 6) { tx = gdx / gd * d.speed; ty = gdy / gd * d.speed; }
                    // Light separation between the Lapsed so crowds spread.
                    for (const o of this.enemies)
                    {
                        if (o === e || o.dead || o.type !== 'hollow') { continue; }
                        const sx = e.x - o.x;
                        const sy = e.y - o.y;
                        const sd = Math.hypot(sx, sy);
                        if (sd > 0 && sd < e.r * 2.2) { tx += sx / sd * 40; ty += sy / sd * 40; }
                    }
                    const turn = Math.min(1, 4 * dt);
                    e.vx += (tx - e.vx) * turn;
                    e.vy += (ty - e.vy) * turn;

                    if (dist < d.grabRange + p.r && e.grabCd <= 0)
                    {
                        e.state = 'windup';
                        e.stateT = d.grabWindup;
                        this.sfx.graspCue();
                    }
                }
            }

            // Bodies don't overlap Carré; they press against the hero instead.
            if (p.dashT <= 0) { pushCircleFromCircle(e, e.r, p.x, p.y, p.r - 2); }

            const kd = Math.exp(-9 * dt);
            e.x += (e.vx + e.kx) * dt;
            e.y += (e.vy + e.ky) * dt;
            e.kx *= kd; e.ky *= kd;
            this.collideBody(e, e.r);
        }
    }

    nearestShaft (x, y)
    {
        let best = null;
        let bd = Infinity;
        for (const s of this.shafts)
        {
            const d = Math.hypot(s.x + s.w / 2 - x, s.y + s.h / 2 - y);
            if (d < bd) { bd = d; best = s; }
        }
        return best;
    }

    damageEnemy (e, amount, source, dx, dy, knock)
    {
        if (e.dead) { return; }
        const dealt = Math.min(amount, e.hp);
        e.hp -= amount;
        e.flash = this.T.feel.hitFlash;
        this.stats.damageBy[source] += dealt;
        const kt = this.T.enemies[e.type].knockbackTaken;
        e.kx += dx * knock * kt;
        e.ky += dy * knock * kt;
        if (e.hp <= 0)
        {
            e.dead = true;
            e.killDx = dx; e.killDy = dy;
            e.killSource = source;
            e.inShaftAtDeath = !!this.inShaft(e.x, e.y);
        }
    }

    processDeaths ()
    {
        const L = this.T.light;
        for (let i = this.enemies.length - 1; i >= 0; i--)
        {
            const e = this.enemies[i];
            if (!e.dead) { continue; }
            this.enemies.splice(i, 1);
            this.stats.kills++;

            const count = e.type === 'hollow' ? 12 : 6;
            for (let n = 0; n < count; n++)
            {
                const a = this.rng.range(0, Math.PI * 2);
                const sp = this.rng.range(60, 260);
                this.particles.push({
                    x: e.x, y: e.y, vx: Math.cos(a) * sp + e.killDx * 120, vy: Math.sin(a) * sp + e.killDy * 120,
                    a: this.rng.range(0, Math.PI), t: this.rng.range(0.25, 0.55), total: 0.55,
                    len: e.type === 'hollow' ? 7 : 4, color: e.type === 'hollow' ? COLORS.hollowEdge : COLORS.shardling
                });
            }

            if (e.type === 'hollow')
            {
                this.sfx.crack();
                this.hitStop = Math.max(this.hitStop, this.T.feel.hitStopHollowKill);
            }
            else
            {
                this.sfx.shatter();
            }

            if (this.light)
            {
                const value = e.type === 'hollow' && e.inShaftAtDeath ? L.moteValueInShaft : L.moteValue;
                this.motes.push({ x: e.x, y: e.y, value, life: L.moteLife, big: value > L.moteValue });
                // Shattered glass lies along the line of the hit that broke it.
                if (e.killSource === 'beam' || e.killSource === 'flare')
                {
                    this.addLitter(e.x, e.y, e.killDx, e.killDy, L.litter.life);
                }
            }
        }
    }

    addLitter (x, y, dx, dy, life)
    {
        const L = this.T.light.litter;
        const l = Math.hypot(dx, dy) || 1;
        const hx = dx / l * L.length / 2;
        const hy = dy / l * L.length / 2;
        this.litter.push({ ax: x - hx, ay: y - hy, bx: x + hx, by: y + hy, life, total: life });
        while (this.litter.length > L.max) { this.litter.shift(); }
    }

    updateEffects (dt)
    {
        for (let i = this.litter.length - 1; i >= 0; i--)
        {
            this.litter[i].life -= dt;
            if (this.litter[i].life <= 0) { this.litter.splice(i, 1); }
        }
        for (let i = this.particles.length - 1; i >= 0; i--)
        {
            const q = this.particles[i];
            q.t -= dt;
            q.x += q.vx * dt; q.y += q.vy * dt;
            q.vx *= 0.9; q.vy *= 0.9;
            q.a += 8 * dt;
            if (q.t <= 0) { this.particles.splice(i, 1); }
        }
        for (let i = this.rings.length - 1; i >= 0; i--)
        {
            this.rings[i].t -= dt;
            if (this.rings[i].t <= 0) { this.rings.splice(i, 1); }
        }
    }

    shake (ms, intensity)
    {
        if (!this.settings.shake) { return; }
        this.cameras.main.shake(ms, Math.min(intensity, this.T.feel.shakeMax));
    }

    // ------------------------------------------------------------------ end

    endFight (result)
    {
        this.over = result;
        this.dashQueuedAt = -99;
        this.beamFiring = false;
        this.sfx.setHum(false);
        if (result === 'cleared') { this.sfx.clear(); }
        const s = this.stats;
        const lines = [];
        lines.push(result === 'cleared' ? 'FIGHT CLEARED' : 'CARRÉ SHATTERED');
        lines.push(`${this.light ? 'Light core' : 'Plain auto-fire'}  ·  ${fmtTime(this.fightTime)}`);
        lines.push('');
        lines.push(`Kills ${s.kills}   Integrity lost ${Math.round(s.damageTaken)} (${s.hitsTaken} hits)   Dashes ${s.dashes}`);
        if (result !== 'cleared') { lines.push(`Last hit by: ${s.lastHitBy}`); }
        if (this.light)
        {
            const total = s.damageBy.beam + s.damageBy.flare + s.damageBy.tool || 1;
            const pct = (v) => Math.round(100 * v / total) + '%';
            lines.push(`Damage: beam ${pct(s.damageBy.beam)}, Flare ${pct(s.damageBy.flare)}, Shardcast ${pct(s.damageBy.tool)}`);
            lines.push(`Time with an empty gauge ${Math.round(100 * s.emptyTime / this.fightTime)}%   Time in shafts ${Math.round(100 * s.shaftTime / this.fightTime)}%`);
            lines.push(`Avg bends + reflections while firing ${(s.beamTime > 0 ? s.bendWeighted / s.beamTime : 0).toFixed(2)}   Flares ${s.flares}`);
        }
        lines.push('');
        lines.push(this.touch.enabled
            ? 'Tap to play again. Switch versions with the links above the game.'
            : 'Enter, R or gamepad A: play again    T: other version    C: copy these results');
        this.overText = lines.join('\n');
        this.txtOver.setText(this.overText).setVisible(true);
    }

    copyResults ()
    {
        if (!this.overText || !navigator.clipboard) { return; }
        navigator.clipboard.writeText(this.overText.split('\n').slice(0, -2).join('\n')).then(() =>
        {
            this.txtOver.setText(this.overText + '\n(copied)');
        }).catch(() => {});
    }

    // ------------------------------------------------------------------ drawing

    drawStatic ()
    {
        const g = this.gStatic;
        const { W, H } = this;
        const wall = this.T.arena.wall;
        g.clear();
        g.fillStyle(COLORS.bg, 1);
        g.fillRect(0, 0, W, H);

        g.lineStyle(1, COLORS.floorLine, 1);
        for (let x = wall; x < W - wall; x += 40) { g.lineBetween(x, wall, x, H - wall); }
        for (let y = wall; y < H - wall; y += 40) { g.lineBetween(wall, y, W - wall, y); }

        for (const s of this.shafts)
        {
            g.fillStyle(COLORS.shaft, 0.10);
            g.fillRect(s.x, s.y, s.w, s.h);
            g.lineStyle(1, COLORS.shaft, 0.35);
            g.strokeRect(s.x, s.y, s.w, s.h);
            g.lineStyle(10, COLORS.shaft, 0.05);
            for (let k = -s.h; k < s.w; k += 26)
            {
                const x1 = s.x + Math.max(0, k);
                const y1 = s.y + Math.max(0, -k);
                const len = Math.min(s.w - Math.max(0, k), s.h - Math.max(0, -k));
                g.lineBetween(x1, y1, x1 + len, y1 + len);
            }
        }

        g.fillStyle(COLORS.stone, 1);
        g.fillRect(0, 0, W, wall);
        g.fillRect(0, H - wall, W, wall);
        g.fillRect(0, 0, wall, H);
        g.fillRect(W - wall, 0, wall, H);
        g.lineStyle(2, COLORS.stoneEdge, 1);
        g.strokeRect(wall, wall, W - wall * 2, H - wall * 2);

        for (const c of this.pillars)
        {
            g.fillStyle(COLORS.stone, 1);
            g.fillCircle(c.x, c.y, c.r);
            g.lineStyle(2, COLORS.stoneEdge, 1);
            g.strokeCircle(c.x, c.y, c.r);
        }

        for (const w of this.walls)
        {
            if (w.mat !== 'lead') { continue; }
            g.lineStyle(7, COLORS.lead, 1);
            g.lineBetween(w.ax, w.ay, w.bx, w.by);
            g.lineStyle(1, 0xb8c2d6, 0.8);
            g.lineBetween(w.ax, w.ay, w.bx, w.by);
        }
    }

    render ()
    {
        const g = this.gDyn;
        const p = this.player;
        const t = this.simTime;
        g.clear();

        // Occupied shaft glows a little brighter.
        if (this.light)
        {
            const s = this.inShaft(p.x, p.y);
            if (s && !this.beamFiring)
            {
                g.fillStyle(COLORS.shaft, 0.08 + 0.04 * Math.sin(t * 8));
                g.fillRect(s.x, s.y, s.w, s.h);
            }
        }

        // Spawn telegraphs.
        for (const w of this.warnings)
        {
            const k = 1 - w.t / w.total;
            g.lineStyle(2, COLORS.warn, 0.25 + 0.5 * k);
            g.strokeCircle(w.x, w.y, (w.type === 'shardling' ? 34 : 80) * (1.2 - 0.5 * k));
            g.fillStyle(COLORS.warn, 0.08 + 0.12 * k);
            g.fillCircle(w.x, w.y, (w.type === 'shardling' ? 34 : 80) * (1.2 - 0.5 * k));
        }

        // Shard litter: short mirror lines that glint.
        for (const l of this.litter)
        {
            const a = Math.min(1, l.life / 0.6);
            g.lineStyle(3, COLORS.litter, 0.55 * a);
            g.lineBetween(l.ax, l.ay, l.bx, l.by);
            const glint = 0.5 + 0.5 * Math.sin(t * 6 + l.ax * 0.05);
            g.lineStyle(1, 0xffffff, 0.6 * a * glint);
            g.lineBetween(l.ax, l.ay, l.bx, l.by);
        }

        for (const m of this.motes)
        {
            const a = Math.min(1, m.life / 1);
            g.fillStyle(COLORS.mote, 0.25 * a);
            g.fillCircle(m.x, m.y, m.big ? 9 : 6);
            g.fillStyle(COLORS.mote, a);
            g.fillCircle(m.x, m.y, m.big ? 4 : 2.5);
        }

        for (const e of this.enemies) { this.drawEnemy(g, e, t); }

        for (const b of this.projectiles)
        {
            g.lineStyle(b.source === 'auto' ? 3 : 2, COLORS.bolt, 1);
            g.lineBetween(b.x - b.dx * 10, b.y - b.dy * 10, b.x, b.y);
        }

        for (const q of this.particles)
        {
            const a = q.t / q.total;
            g.lineStyle(2, q.color, a);
            g.lineBetween(q.x - Math.cos(q.a) * q.len, q.y - Math.sin(q.a) * q.len, q.x + Math.cos(q.a) * q.len, q.y + Math.sin(q.a) * q.len);
        }

        // Aim preview: path up to the first bend or reflection.
        if (this.light && !this.beamFiring && !this.over)
        {
            const tr = traceBeam(this.beamWorld(), p.x, p.y, p.aim, this.T.light.beam);
            const pts = tr.points.slice(0, 3);
            g.lineStyle(1, COLORS.beamGlow, 0.28);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
        }

        // The beam.
        if (this.beamTrace)
        {
            const pts = this.beamTrace.points;
            const flick = 0.85 + 0.15 * Math.sin(t * 50);
            g.lineStyle(12, COLORS.beamGlow, 0.13 * flick);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            g.lineStyle(5, COLORS.beamGlow, 0.45);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            g.lineStyle(2, COLORS.beamCore, 1);
            for (let i = 0; i < pts.length - 1; i++) { g.lineBetween(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y); }
            for (let i = 1; i < pts.length - 1; i++)
            {
                g.fillStyle(COLORS.beamCore, 0.9);
                g.fillCircle(pts[i].x, pts[i].y, 3);
            }
        }

        for (const r of this.rings)
        {
            const k = 1 - r.t / r.total;
            const rad = r.r * (0.3 + 0.7 * easeOut(k));
            g.lineStyle(4, r.power > 0 ? COLORS.beamGlow : COLORS.warn, 0.8 * (1 - k));
            g.strokeCircle(r.x, r.y, rad);
            g.fillStyle(r.power > 0 ? COLORS.beamGlow : COLORS.warn, 0.12 * (1 - k));
            g.fillCircle(r.x, r.y, rad);
        }

        this.drawPlayer(g, p, t);
        this.drawHud();
        this.drawOverlay();

        if (this.settings.debug)
        {
            g.lineStyle(1, 0x00ff99, 0.6);
            g.strokeCircle(p.x, p.y, p.r);
            for (const e of this.enemies) { g.strokeCircle(e.x, e.y, e.r); }
            const tr = this.beamTrace;
            this.txtDebug.setText([
                `fps ${Math.round(this.game.loop.actualFps)}`,
                `enemies ${this.enemies.length}  litter ${this.litter.length}  motes ${this.motes.length}`,
                this.light ? `ardor ${p.ardor.toFixed(1)}  beam bends ${tr ? tr.bends : '-'} refl ${tr ? tr.reflections : '-'}` : '',
                `seed ${this.T.fight.seed}  t ${this.fightTime.toFixed(1)}`
            ].join('\n')).setVisible(true);
        }
        else
        {
            this.txtDebug.setVisible(false);
        }
    }

    drawEnemy (g, e, t)
    {
        const spawnA = e.spawnT > 0 ? 1 - e.spawnT / 0.25 : 1;
        const flash = e.flash > 0;
        if (e.type === 'shardling')
        {
            const a = Math.atan2(e.vy, e.vx);
            const r = e.r + 2;
            const p1 = { x: e.x + Math.cos(a) * r * 1.3, y: e.y + Math.sin(a) * r * 1.3 };
            const p2 = { x: e.x + Math.cos(a + 2.4) * r, y: e.y + Math.sin(a + 2.4) * r };
            const p3 = { x: e.x + Math.cos(a - 2.4) * r, y: e.y + Math.sin(a - 2.4) * r };
            g.fillStyle(flash ? COLORS.flash : COLORS.shardling, 0.9 * spawnA);
            g.fillTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        }
        else
        {
            g.fillStyle(flash ? COLORS.flash : COLORS.hollow, 0.95 * spawnA);
            g.fillCircle(e.x, e.y, e.r);
            g.lineStyle(2, COLORS.hollowEdge, spawnA);
            g.strokeCircle(e.x, e.y, e.r);
            // Hands lift before a grab.
            const lift = e.state === 'windup' ? 1 - e.stateT / this.T.enemies.hollow.grabWindup : 0;
            const handY = e.y - 4 - lift * 16;
            g.fillStyle(COLORS.hands, 0.5 + 0.5 * lift);
            g.fillCircle(e.x - 11 - lift * 3, handY, 4 + lift * 2);
            g.fillCircle(e.x + 11 + lift * 3, handY, 4 + lift * 2);
            if (lift > 0)
            {
                g.lineStyle(2, COLORS.hands, 0.25 + 0.45 * lift);
                g.strokeCircle(e.x, e.y, this.T.enemies.hollow.grabReach);
            }
            // Health tick so a tougher target reads as damaged.
            if (e.hp < e.maxHp)
            {
                g.fillStyle(0x000000, 0.5);
                g.fillRect(e.x - 14, e.y + e.r + 4, 28, 3);
                g.fillStyle(0xc9ced8, 0.9);
                g.fillRect(e.x - 14, e.y + e.r + 4, 28 * Math.max(0, e.hp / e.maxHp), 3);
            }
        }
    }

    drawPlayer (g, p, t)
    {
        const L = this.T.light;
        for (const tr of p.trail)
        {
            g.fillStyle(COLORS.player, 0.25 * tr.t / 0.18);
            drawDiamond(g, tr.x, tr.y, p.r);
        }

        const blink = p.invuln > 0 && p.dashT <= 0 && Math.floor(t * 20) % 2 === 0;
        const k = this.light ? p.ardor / L.maxArdor : 0;
        const body = p.hurtFlash > 0 ? 0xff9a8a : lerpColor(COLORS.player, COLORS.playerLit, k);

        if (this.light && k > 0)
        {
            g.fillStyle(COLORS.playerLit, 0.08 + 0.18 * k);
            g.fillCircle(p.x, p.y, p.r + 6 + 10 * k);
        }
        g.fillStyle(body, blink ? 0.35 : 1);
        drawDiamond(g, p.x, p.y, p.r + 2);
        g.lineStyle(2, 0x0b0c0e, 1);
        strokeDiamond(g, p.x, p.y, p.r + 2);

        // Facing tick toward the aim.
        g.lineStyle(2, 0xe8ebf0, 0.8);
        g.lineBetween(p.x + Math.cos(p.aim) * (p.r + 4), p.y + Math.sin(p.aim) * (p.r + 4), p.x + Math.cos(p.aim) * (p.r + 10), p.y + Math.sin(p.aim) * (p.r + 10));

        // Reticle (mouse only).
        if (!this.touch.enabled)
        {
            const ptr = this.input.activePointer;
            g.lineStyle(1, 0xe8ebf0, 0.6);
            g.strokeCircle(ptr.worldX, ptr.worldY, 7);
        }
    }

    drawHud ()
    {
        const g = this.gHud;
        const p = this.player;
        const P = this.T.player;
        const L = this.T.light;
        g.clear();

        // Integrity.
        bar(g, 16, 16, 220, 12, Math.max(0, p.integrity) / P.integrity, 0xd5d9e0);
        // Dash cooldown pip.
        bar(g, 16, 34, 60, 6, 1 - p.dashCd / P.dash.cooldown, 0x9aa1ad);

        if (this.light)
        {
            const lowPulse = p.ardor < 15 ? 0.6 + 0.4 * Math.sin(this.simTime * 12) : 1;
            bar(g, 16, 48, 220, 12, p.ardor / L.maxArdor, COLORS.beamGlow, lowPulse);
            // Flare cooldown.
            bar(g, 84, 34, 152, 6, 1 - p.flareCd / L.flare.cooldown, 0xfff1c1);
        }

        if (this.touch.enabled) { this.drawTouch(g); }

        this.txtTimer.setText(fmtTime(this.fightTime) + (this.paused ? '   PAUSED' : ''));
    }

    drawTouch (g)
    {
        const T = this.touch;
        const p = this.player;
        for (const b of this.touchButtons())
        {
            const ready = b.id === 'dash' ? p.dashCd <= 0 : p.flareCd <= 0;
            g.fillStyle(0xffffff, ready ? 0.12 : 0.04);
            g.fillCircle(b.x, b.y, b.r);
            g.lineStyle(2, b.id === 'flare' ? COLORS.beamGlow : 0xd5d9e0, ready ? 0.7 : 0.25);
            g.strokeCircle(b.x, b.y, b.r);
            if (!ready)
            {
                const k = b.id === 'dash' ? 1 - p.dashCd / this.T.player.dash.cooldown : 1 - p.flareCd / this.T.light.flare.cooldown;
                g.lineStyle(4, 0xffffff, 0.5);
                g.beginPath();
                g.arc(b.x, b.y, b.r - 6, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
                g.strokePath();
            }
        }
        if (T.stick)
        {
            g.lineStyle(2, 0xffffff, 0.25);
            g.strokeCircle(T.stick.ox, T.stick.oy, 60);
            const dx = T.stick.x - T.stick.ox;
            const dy = T.stick.y - T.stick.oy;
            const d = Math.hypot(dx, dy);
            const k = d > 60 ? 60 / d : 1;
            g.fillStyle(0xffffff, 0.3);
            g.fillCircle(T.stick.ox + dx * k, T.stick.oy + dy * k, 22);
        }
        if (T.aim)
        {
            g.lineStyle(2, COLORS.beamGlow, 0.3);
            g.strokeCircle(T.aim.ox, T.aim.oy, 14);
            g.lineBetween(T.aim.ox, T.aim.oy, T.aim.x, T.aim.y);
        }
        // Pause tap zone hint.
        g.lineStyle(1, 0xffffff, 0.15);
        g.strokeRect(this.W - 200, 4, 196, 62);
    }

    drawOverlay ()
    {
        const g = this.gOver;
        g.clear();
        if (!this.over) { return; }
        g.fillStyle(0x000000, 0.72);
        g.fillRect(0, 0, this.W, this.H);
    }
}

// ---------------------------------------------------------------------- helpers

function clamp (v, a, b) { return v < a ? a : v > b ? b : v; }

function approach (v, target, rate)
{
    if (v < target) { return Math.min(target, v + rate); }
    return Math.max(target, v - rate);
}

function easeOut (k) { return 1 - (1 - k) * (1 - k); }

function lerpColor (a, b, k)
{
    const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
    const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
    return ((ar + (br - ar) * k) << 16) | ((ag + (bg - ag) * k) << 8) | (ab + (bb - ab) * k);
}

function drawDiamond (g, x, y, r)
{
    g.fillTriangle(x, y - r, x + r, y, x, y + r);
    g.fillTriangle(x, y - r, x - r, y, x, y + r);
}

function strokeDiamond (g, x, y, r)
{
    g.strokePoints([ { x, y: y - r }, { x: x + r, y }, { x, y: y + r }, { x: x - r, y } ], true);
}

function bar (g, x, y, w, h, k, color, alpha = 1)
{
    g.fillStyle(0x000000, 0.55);
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle(color, alpha);
    g.fillRect(x, y, w * clamp(k, 0, 1), h);
}

function fmtTime (s)
{
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${r.toString().padStart(2, '0')}`;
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
