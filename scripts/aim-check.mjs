// Checks the beam in the real game: npm run build && npm run aim-check [-- types] [--shots folder]
// For each enemy, from 8 sides, with the mouse at 15%, 50% and 85% of its drawn height:
//   intent    the game says the cursor is on that enemy
//   collision the simulation's beam hits it first (or strikes its shield)
//   drawing   the lines really drawn match the traced beam's angles and cross the enemy's picture
// Needs a Chromium: set CHROMIUM to its path if Playwright can't find one.
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shots = shotsAt >= 0 ? args.splice(shotsAt, 2)[1] : null;
const ALL = [ 'hollow', 'censer', 'shardling', 'leadspout', 'wraith', 'effigy', 'weeper', 'acolyte', 'fallen', 'carillon' ];
const TOWER = [ 'carillon', 'hollow', 'shardling', 'leadspout' ];
const types = args[0] ? args[0].split(',') : ALL;

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: [ '--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist' ] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(`${url}index.html?res=1`);
await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Splash'), null, { timeout: 60000 });

async function open (arena, type)
{
    await page.evaluate(([ arena, type ]) =>
    {
        const G = window.__game;
        const depth = type === 'boss' ? 9 : 5;
        const run = {
            v: 1, seed: 5, tool: 'shardcast', lens: 'clear', panes: [], slots: { beam: null, flare: null, dash: null, tool: null }, roundels: {}, tempers: [], counters: {},
            integrity: 100, maxIntegrity: 100, ardor: 100, jewels: 0, clock: depth * 75, row: depth - 1, col: 0, map: [], saintOffers: {}, rerolls: 0, result: null,
            stats: { fights: 0, kills: 0, damageBy: {}, damageTaken: 0, fightTime: 0, picks: [] }
        };
        for (let r = 0; r < 9; r++) { run.map.push([ { type, arena, reward: 'aurel', links: [ 0 ] } ]); }
        G.registry.set('run', run);
        for (const s of G.scene.getScenes(true)) { G.scene.stop(s.scene.key); }
        G.scene.start('Fight');
    }, [ arena, type ]);
    await page.waitForTimeout(400);
    await page.waitForFunction((arena) => { const s = window.__game.scene.getScene('Fight'); return s.f && s.lit && s.f.arenaId === arena && window.__game.scene.isActive('Fight'); }, arena, { timeout: 60000 });
    // An empty room with nothing in the way: only the enemy under test.
    await page.evaluate((BEAM_CORE) =>
    {
        const s = window.__game.scene.getScene('Fight'); const f = s.f;
        f.schedule = [ { t: 1e9, type: 'hollow', n: 1 } ]; f.waveIdx = 0; f.hazardT = 1e9; f.pillars = []; f.walls = f.walls.slice(0, 4); f.floor = null;
        f.kind = 'fight';          // so the tower fight doesn't end while the boss is away
        f.updateHazards = () => {}; f.updateHostile = () => {};
        // Note every white core line of the beam that is really drawn.
        window.__drawn = [];
        for (const g of s.gBeam)
        {
            const style = g.lineStyle.bind(g); const line = g.lineBetween.bind(g);
            let core = false;
            g.lineStyle = (w, c, a) => { core = window.__beam && c === BEAM_CORE; return style(w, c, a); };
            g.lineBetween = (ax, ay, bx, by) => { if (core) { window.__drawn.push([ ax, ay, bx, by ]); } return line(ax, ay, bx, by); };
        }
        delete s.render;           // the scene object is reused, so drop the last room's wrapper
        const render = s.render.bind(s);
        s.render = () => { window.__drawn = []; window.__beam = f.beamFiring; render(); };
    }, 0xfff6d8);          // C.beamCore in FightScene.js
}

async function check (type, room)
{
    const out = { n: 0, intent: 0, hit: 0, shield: 0, drawn: 0, off: 0 };
    const c = room === 'tower' ? { x: 640, y: 400 } : { x: 690, y: 430 };
    for (let k = 0; k < 8; k++)
    {
        const boss = type === 'carillon';
        const dx = Math.round(Math.cos(k * Math.PI / 4) * (boss ? 300 : 190)); const dy = Math.round(Math.sin(k * Math.PI / 4) * (boss ? 190 : 150));
        await page.evaluate(([ type, c, dx, dy ]) =>
        {
            const s = window.__game.scene.getScene('Fight'); const f = s.f;
            f.enemies.length = 0; f.zones.length = 0; f.litter.length = 0;
            const e = f.spawn(type === 'weeper' ? 'effigy' : type, 0, 0);
            if (type === 'weeper') { e.weeper = true; }
            e.spawnT = 0; e.hp = e.maxHp = 1e7;
            // The boss stays put and Carre goes round it; everyone else is placed round Carre.
            const boss = type === 'carillon';
            const pin = () => { e.x = c.x + (boss ? 0 : dx); e.y = c.y + (boss ? -60 : dy); f.player.x = c.x + (boss ? dx : 0); f.player.y = c.y + (boss ? dy : 0); f.player.vx = f.player.vy = 0; f.player.ardor = 100; f.player.integrity = 100; e.flash = 0; };
            f.updateEnemies = pin; pin();
            window.__e = e;
        }, [ type, c, dx, dy ]);
        await page.waitForTimeout(150);
        await page.mouse.move(5, 5);
        await page.mouse.down();
        for (const v of [ 0.15, 0.5, 0.85 ])
        {
            const m = await page.evaluate((v) =>
            {
                const s = window.__game.scene.getScene('Fight'); const b = s.foes.list.get(window.__e.id).im.getBounds(); const cam = s.cameras.main;
                return { x: (b.centerX - cam.worldView.x) * cam.zoom, y: (b.y + b.height * v - cam.worldView.y) * cam.zoom };
            }, v);
            await page.mouse.move(m.x, m.y);
            await page.waitForTimeout(130);
            const r = await page.evaluate(() =>
            {
                const s = window.__game.scene.getScene('Fight'); const f = s.f; const e = window.__e; const tr = f.beamTrace;
                if (!tr) { return null; }
                const b = s.foes.list.get(e.id).im.getBounds();
                const segs = window.__drawn;
                const ang = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax);
                // Lines are drawn in order but may be cut in pieces (behind and in front of a pillar).
                let off = 0; let i = 0; const lift = s.beamLift(); const P = tr.points;
                for (const q of segs)
                {
                    if (i >= P.length - 1) { off = 999; break; }
                    const d = ang(...q) - ang(P[i].x, P[i].y, P[i + 1].x, P[i + 1].y);
                    off = Math.max(off, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI);
                    if (Math.hypot(q[2] - P[i + 1].x, q[3] - (P[i + 1].y - lift)) < 0.01) { i++; }
                }
                if (i !== P.length - 1) { off = 999; }
                // A weeper is child sized: the beam strikes its hood or passes just over it.
                const near = e.weeper ? 15 : 0;
                const crosses = segs.some(([ ax, ay, bx, by ]) => { for (let i = 0; i <= 200; i++) { const x = ax + (bx - ax) * i / 200; const y = ay + (by - ay) * i / 200; if (Math.abs(x - b.centerX) <= b.width / 2 + near && Math.abs(y - b.centerY) <= b.height / 2 + near) { return true; } } return false; });
                return { intent: !!s.aimAt && s.aimAt.id === e.id, hit: !!tr.hits[0] && tr.hits[0].id === e.id, shield: !!tr.reflectPts[0] && Math.hypot(tr.reflectPts[0].x - e.x, tr.reflectPts[0].y - e.y) < e.r + 25, off, crosses };
            });
            out.n++;
            if (!r) { continue; }
            out.intent += r.intent; out.hit += r.hit; out.shield += r.shield && !r.hit; out.drawn += r.crosses; out.off = Math.max(out.off, r.off);
        }
        if (shots && k === 1) { await page.screenshot({ path: `${shots}/${room}-${type}.png` }); }
        await page.mouse.up();
        await page.waitForTimeout(40);
    }
    return out;
}

let bad = 0;
console.log('room      enemy      intent  hit  shield  drawn over it  worst angle error');
for (const [ room, arena, kind, list ] of [ [ 'chapel', 'painted', 'fight', types.filter(t => t !== 'carillon') ], [ 'tower', 'tower', 'boss', types.filter(t => TOWER.includes(t)) ] ])
{
    if (!list.length) { continue; }
    await open(arena, kind);
    for (const type of list)
    {
        const o = await check(type, room);
        const ok = o.intent === o.n && o.hit + o.shield === o.n && o.drawn === o.n && o.off < 0.5;
        if (!ok) { bad++; }
        console.log(`${room.padEnd(9)} ${type.padEnd(10)} ${`${o.intent}/${o.n}`.padStart(6)}  ${String(o.hit).padStart(3)}  ${String(o.shield).padStart(6)}  ${`${o.drawn}/${o.n}`.padStart(13)}  ${o.off.toFixed(3).padStart(10)} deg${ok ? '' : '   FAIL'}`);
    }
}
for (const e of errors) { console.log('page error:', e); }
await browser.close();
await server.close();
process.exit(bad || errors.length ? 1 : 0);
