// Checks saving in the real game with real page reloads: npm run build && npm run save-check
//   quit mid-fight, close mid-fight, close in the frame after death, close on the reward screen,
//   close after a reroll, close after an event, Ardor gathered after a win.
// Needs a Chromium: set CHROMIUM to its path if Playwright can't find one.
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 0 }, logLevel: 'silent' });
const url = `${server.resolvedUrls.local[0]}index.html?res=1`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: [ '--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist' ] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));

const active = (key) => page.waitForFunction((key) => window.__game && window.__game.scene.isActive(key), key, { timeout: 60000 });
const slot = () => page.evaluate(() => JSON.parse(localStorage.getItem('grisaille-save-1')));
// Loads the page afresh and stops at the title. The page closes without the game being told.
async function reload ()
{
    await page.goto(url);
    await active('Splash');
    await page.evaluate(() => { const G = window.__game; G.scene.stop('Splash'); G.scene.start('Title'); });
    await active('Title');
    await page.waitForTimeout(200);
}
const pick = (key, title) => page.evaluate(([ key, title ]) => { const it = window.__game.scene.getScene(key).m.items.find(i => i.title.startsWith(title)); if (it) { it.onPick(it); } return !!it; }, [ key, title ]);
// Puts a run in the save, standing at the given screen, and continues it from the title.
async function begin (type, pending, over = {})
{
    await page.evaluate(([ type, pending, over ]) =>
    {
        const run = {
            v: 1, seed: 42, tool: 'shardcast', lens: 'clear', panes: [], slots: { beam: null, flare: null, dash: null, tool: null }, roundels: {}, tempers: [], counters: {},
            integrity: 80, maxIntegrity: 100, ardor: 30, jewels: 100, clock: 0, row: 0, col: 0, saintOffers: {}, rerolls: 0, result: null, route: null, pending,
            stats: { fights: 0, kills: 0, damageBy: {}, damageTaken: 0, fightTime: 0, picks: [] },
            map: [ [ { type, arena: 'painted', reward: 'aurel', links: [ 0 ] } ], [ { type: 'fight', arena: 'paintedNave', reward: 'cendre', links: [ 0 ] } ], [ { type: 'boss', arena: 'tower' } ] ], ...over
        };
        localStorage.setItem('grisaille-last-save', '1');
        localStorage.setItem('grisaille-save-1', JSON.stringify({ v: 2, meta: { runs: 1, wins: 0, bestDepth: 0, playMs: 0, saints: { aurel: true }, last: 0 }, run }));
    }, [ type, pending, over ]);
    await reload();
    await pick('Title', 'Continue');
    await active(pending.scene);
    if (pending.scene === 'Fight') { await page.waitForFunction(() => { const s = window.__game.scene.getScene('Fight'); return s.f && s.lit; }); }
    await page.waitForTimeout(200);
}
const inFight = (fn, arg) => page.evaluate(`(${fn})(window.__game.scene.getScene('Fight'), ${JSON.stringify(arg ?? null)})`);

let bad = 0;
const same = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) { bad++; } console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : `: got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`}`); };
const health = () => inFight(s => Math.round(s.f.player.integrity));
const plan = () => inFight(s => s.f.schedule);
// Nothing else can hurt him while the test looks on.
const hold = (h) => inFight((s, h) => { s.f.hazardT = 1e9; s.f.waveIdx = s.f.schedule.length; s.f.pending.length = 0; s.f.warnings.length = 0; s.f.enemies.length = 0; s.f.warnings.push({ type: 'hollow', n: 1, x: 640, y: 400, t: 1e9, total: 1e9 }); if (h !== null) { s.f.player.integrity = h; } }, h);

await page.goto(url);
await active('Splash');

// Won, then stood in the window light before leaving: the light fills him, and it is kept.
const ardor = () => inFight(s => Math.round(s.f.player.ardor));
const winAndGather = async () =>
{
    await begin('fight', { scene: 'Fight' });
    await inFight(s => { const f = s.f; f.player.ardor = 0; f.waveIdx = f.schedule.length; f.pending.length = 0; f.warnings.length = 0; f.enemies.length = 0; });
    await page.waitForFunction(() => window.__game.scene.getScene('Fight').exitMode);
    await inFight(s => { const w = s.f.shafts[0]; s.f.player.x = w.x + w.w / 2; s.f.player.y = w.y + w.h / 2; });
    await page.waitForFunction(() => window.__game.scene.getScene('Fight').f.player.ardor >= 100, null, { timeout: 60000 });
};
await winAndGather();
same('light fills Ardor after a win', await ardor(), 100);
await inFight(s => { const e = s.arena.exit; s.f.player.x = e.x; s.f.player.y = e.y; });
await active('Choice');
same('leaving by the door keeps it', (await slot()).run.ardor, 100);
await winAndGather();
await inFight(s => { s.togglePause(); s.saveAndQuit(); });
await active('Title');
same('save and quit after a win keeps it', [ (await slot()).run.ardor, (await slot()).run.pending.scene ], [ 100, 'Choice' ]);

await begin('fight', { scene: 'Fight' });
const waves = await plan();
await hold(30);
await inFight(s => { s.togglePause(); s.saveAndQuit(); });
await active('Title');
await pick('Title', 'Continue');
await active('Fight');
await page.waitForTimeout(300);
same('quit at 30 of 80: starts again with 30', await health(), 30);
same('  and the same enemies', await plan(), waves);
await hold(12);
await page.waitForTimeout(600);
await reload();
await pick('Title', 'Continue');
await active('Fight');
await page.waitForTimeout(300);
same('page closed at 12: starts again with 12', await health(), 12);
await hold(70);
await page.waitForTimeout(600);
await reload();
same('healed to 70, then closed: still 12', (await slot()).run.fightHealth, 12);

await begin('fight', { scene: 'Fight' });
// Die, then reload in the same breath, long before the summary opens.
await inFight(s => { s.f.player.integrity = 0; s.f.over = 'shattered'; s.onEnd(); });
const dead = await slot();
same('closed in the frame after death: the run is gone', dead.run, null);
same('  and best depth is counted once', dead.meta.bestDepth, 1);
await reload();
same('  and there is nothing to continue', await pick('Title', 'Continue'), false);
same('  and no win or depth is added later', [ (await slot()).meta.wins, (await slot()).meta.bestDepth ], [ 0, 1 ]);

await begin('fight', { scene: 'Fight' });
await inFight(s => { s.f.end('cleared'); s.onEnd(); });
const won = (await slot()).run;
same('closed right after a win: saved at the reward', won.pending.data.mode, 'pane');
await reload();
await pick('Title', 'Continue');
await active('Choice');
const offer = () => page.evaluate(() => window.__game.scene.getScene('Choice').data_.reward.options);
same('  and the same offer returns', await offer(), won.pending.data.reward.options);
same('  and Jewels and fights are counted once', [ (await slot()).run.jewels, (await slot()).run.stats.fights ], [ won.jewels, 1 ]);

await pick('Choice', 'Reroll');
await page.waitForTimeout(500);
const rolled = await offer();
await reload();
await pick('Title', 'Continue');
await active('Choice');
same('closed after a reroll: the rerolled offer returns', await offer(), rolled);
same('  with the Jewels spent', (await slot()).run.jewels < won.jewels, true);

await begin('event', { scene: 'Choice', data: { mode: 'event' } });
await page.evaluate(() => window.__game.scene.getScene('Choice').m.items[0].onPick());
const after = (await slot()).run;
await reload();
await pick('Title', 'Continue');
await active('Map');
const kept = (await slot()).run;
same('closed on an event result: the result stands and the map opens', [ kept.integrity, kept.ardor, kept.jewels, kept.roundels, kept.row ], [ after.integrity, after.ardor, after.jewels, after.roundels, 0 ]);
same('  and it did change something', JSON.stringify([ after.integrity, after.ardor, after.jewels ]) !== '[80,30,100]', true);

for (const e of errors) { console.log('page error:', e); }
await browser.close();
await server.close();
process.exit(bad || errors.length ? 1 : 0);
