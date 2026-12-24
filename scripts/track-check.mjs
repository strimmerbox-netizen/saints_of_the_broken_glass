// Plays the start of a run as an invited tester in the real game and checks what would be sent:
//   npm run track-check
// It builds with a pretend key, and every request to PostHog is caught here, so nothing leaves the machine.
// Needs a Chromium: set CHROMIUM to its path if Playwright can't find one. SHOTS=folder saves pictures.
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ build: { outDir: 'node_modules/.track-check' }, preview: { port: 0 }, logLevel: 'silent' });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: [ '--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist' ] });
let bad = 0;
const check = (name, ok, got) => { if (!ok) { bad++; } console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`); };

// A new visitor with empty storage. human: hide the flag that marks a scripted browser.
async function visitor (human)
{
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
    if (human) { await ctx.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false })); }
    const events = [], errors = [];
    await ctx.route('https://*.posthog.com/**', async (r) =>
    {
        if (r.request().method() === 'POST') { events.push(...r.request().postDataJSON().batch); }
        await r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"status":"Ok"}' });
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    const active = (key) => page.waitForFunction((key) => window.__game && window.__game.scene.isActive(key), key, { timeout: 60000 });
    const pick = (key, i) => page.evaluate(([ key, i ]) => { const m = window.__game.scene.getScene(key).m; const it = typeof i === 'number' ? m.items[i] : m.items.find(q => q.title.startsWith(i)); it.onPick(it); }, [ key, i ]);
    const shot = async (name) => { if (process.env.SHOTS) { await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };
    const hide = () => page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
    return { ctx, page, events, errors, active, pick, shot, hide };
}
async function toFight (v)
{
    await v.page.evaluate(() => { const G = window.__game; G.scene.stop('Splash'); G.scene.start('Title'); });
    await v.active('Saves');
    await v.page.waitForTimeout(400);
    await v.pick('Saves', 0);
    await v.active('Title');
    await v.page.waitForTimeout(300);
    await v.pick('Title', 'New Run');
    // Grisaille's first talk comes before the tool pick.
    await v.active('Workshop');
    while (!await v.page.evaluate(() => window.__game.scene.isActive('NewRun'))) { await v.page.keyboard.press('Enter'); await v.page.waitForTimeout(350); }
    await v.page.waitForTimeout(300);
    await v.pick('NewRun', 0);
    await v.page.waitForTimeout(500);
    await v.pick('NewRun', 0);
    await v.active('Map');
    await v.page.waitForTimeout(300);
    await v.pick('Map', 0);
    await v.active('Fight');
    await v.page.waitForFunction(() => { const s = window.__game.scene.getScene('Fight'); return s.f && s.f.time > 1; }, null, { timeout: 60000 });
}

const t = await visitor(true);
await t.page.goto(`${base}index.html?res=1&tester=amber-wren-42`);
await t.active('Splash');
await t.page.waitForTimeout(500);
await t.hide();
await t.page.waitForTimeout(300);
check('nothing is sent before the notice', t.events.length === 0, t.events);
await t.page.evaluate(() => { const s = window.__game.scene.getScene('Splash'); s.card = 1; s.next(); });
await t.page.waitForTimeout(1500);
await t.shot('notice');
await toFight(t);
await t.hide();
await t.page.evaluate(() => { const s = window.__game.scene.getScene('Fight'); if (s.paused) { s.togglePause(); } s.f.end('cleared'); s.onEnd(); s.leave(); });
await t.active('Choice');
await t.page.waitForTimeout(500);
await t.pick('Choice', 0);
await t.active('Map');
await t.page.waitForTimeout(300);
await t.pick('Map', 0);
await t.page.waitForTimeout(1500);
// A second fight, or whatever the map holds there: end the run by hand from a fight.
await t.page.evaluate(() => { const G = window.__game; const run = G.registry.get('run'); if (!G.scene.isActive('Fight')) { run.map[run.row][run.col] = { type: 'fight', arena: 'painted', reward: 'aurel', links: [ 0 ] }; G.scene.stop('Choice'); G.scene.start('Fight'); } });
await t.active('Fight');
await t.page.waitForFunction(() => { const s = window.__game.scene.getScene('Fight'); return s.f && s.f.time > 0.2 && !s.f.over; }, null, { timeout: 60000 });
await t.page.evaluate(() => { const s = window.__game.scene.getScene('Fight'); s.f.player.integrity = 0; s.f.over = 'shattered'; s.onEnd(); });
await t.hide();
await t.page.waitForTimeout(500);
await t.page.evaluate(() => { const G = window.__game; G.scene.stop('Fight'); G.scene.start('Options', { from: 'Title' }); });
await t.active('Options');
await t.page.waitForTimeout(400);
await t.shot('options');
const names = t.events.map(e => e.event);
check('every step arrives, in order, once', JSON.stringify(names) === JSON.stringify([ 'session_started', 'run_started', 'path_picked', 'fight_left', 'fight_ended', 'choice_made', 'path_picked', 'fight_ended', 'run_ended' ]), names);
check('all under the tester code', t.events.every(e => e.distinct_id === 'amber-wren-42' && e.properties.tester === 'amber-wren-42'));
const fights = t.events.filter(e => e.event === 'fight_ended').map(e => e.properties);
check('a win, then a death', fights.map(f => f.result).join() === 'cleared,shattered', fights.map(f => f.result));
check('with frame rate and input', fights[0].fps > 0 && fights[0].input === 'keyboard', fights[0]);
check('the pick is one of the offers', t.events.filter(e => e.event === 'choice_made').every(e => e.properties.options.includes(e.properties.picked)));
check('no page errors', !t.errors.length, t.errors);

const sent = t.events.length;
await t.pick('Options', 'Back');
await t.active('Title');
await t.page.evaluate(() => { const o = JSON.parse(localStorage.getItem('grisaille-options')) || {}; o.playData = false; localStorage.setItem('grisaille-options', JSON.stringify(o)); });
await t.page.goto(`${base}playtest.html?tester=amber-wren-42`);
check('the tester page shows the notice too', await t.page.isVisible('#told'));
await t.shot('tester-page');
await t.page.goto(`${base}index.html?res=1&start=chapel`);
await t.active('Fight');
await t.page.waitForTimeout(1000);
await t.hide();
await t.page.waitForTimeout(300);
check('switched off: nothing more is sent', t.events.length === sent, t.events.slice(sent));

// Without a link, and on the device that makes the links.
const plain = await visitor(true);
await plain.page.goto(`${base}playtest.html`);
check('no notice without a tester link', !(await plain.page.isVisible('#told')));
await plain.page.goto(`${base}invite.html`);
await plain.page.setViewportSize({ width: 400, height: 760 });
await plain.page.click('#new');
await plain.page.fill('#list input', 'Tester one');
await plain.shot('invite');
const link = await plain.page.textContent('#list .link');
await plain.page.setViewportSize({ width: 960, height: 540 });
for (const url of [ `${base}index.html?res=1&start=chapel`, `${link}&start=chapel&res=1` ])
{
    await plain.page.goto(url);
    await plain.active('Fight');
    await plain.page.waitForTimeout(700);
    await plain.hide();
    await plain.page.waitForTimeout(300);
}
check('nothing from a visitor or from the device that makes the links', plain.events.length === 0 && !plain.errors.length, [ plain.events, plain.errors ]);

const robot = await visitor(false);
await robot.page.goto(`${base}index.html?res=1&start=chapel&tester=amber-wren-42`);
await robot.active('Fight');
await robot.page.waitForTimeout(700);
await robot.hide();
check('nothing from a scripted browser', robot.events.length === 0, robot.events);

await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
