// Screens outside the fights: title, map, rewards, shop, rest, events and the run summary.
import Phaser from 'phaser';
import { W, H, PANES, ROUNDELS, SAINTS, TOOLS, LENSES, ECONOMY, LINES, clockLevel } from '../sim/data.js';
import * as R from '../sim/run.js';
import { ROUTES, routeFor } from '../sim/routes.js';
import { Menu, drawShape, bar, fmtTime, sfxOf, FONT, UI_FONT, TITLE_FONT, INK, DIM } from './ui.js';
import { fitScene } from './res.js';

const SLOT_NAMES = { beam: 'Beam', flare: 'Flare', dash: 'Dash', tool: 'Tool', passive: 'Passive' };

function colorOf (saint) { return SAINTS[saint] ? SAINTS[saint].color : 0xc9b6e8; }
function shapeOf (saint) { return SAINTS[saint] ? SAINTS[saint].shape : 'roundel'; }

class Screen extends Phaser.Scene
{
    get run () { return this.registry.get('run'); }
    set run (r) { this.registry.set('run', r); }

    title (text, sub)
    {
        this.add.text(W / 2, 34, text, { fontFamily: TITLE_FONT, fontSize: '44px', color: '#f1dfb6' }).setOrigin(0.5, 0);
        if (sub) { this.add.text(W / 2, 86, sub, { fontFamily: UI_FONT, fontSize: '16px', color: DIM, align: 'center', wordWrap: { width: 1000 } }).setOrigin(0.5, 0); }
    }

    // Top bar: Integrity, Jewels, the clock and what Carré is carrying.
    runBar ()
    {
        const run = this.run;
        if (!run) { return; }
        const g = this.add.graphics();
        bar(g, 20, H - 46, 200, 12, run.integrity / run.maxIntegrity, 0xd5d9e0);
        bar(g, 20, H - 26, 200, 8, run.ardor / 100, 0xffd27a);
        const lvl = clockLevel(run.clock);
        const roundels = Object.entries(run.roundels).map(([ id, n ]) => `${ROUNDELS[id].name.replace(' Roundel', '').replace("'s", '')} x${n}`).join(', ');
        const panes = run.panes.map(id => PANES[id].name).join(', ');
        this.add.text(232, H - 52, `Integrity ${Math.ceil(run.integrity)}/${run.maxIntegrity}   Jewels ${run.jewels}   Clock ${fmtTime(run.clock)} (${lvl.name}, enemies ${Math.round((lvl.hp - 1) * 100)}% tougher)   ${TOOLS[run.tool].name}${run.tempers.length ? ' (' + run.tempers.join(', ') + ')' : ''}`,
            { fontFamily: UI_FONT, fontSize: '14px', color: '#c9ced8' });
        this.add.text(232, H - 32, `Panes: ${panes || 'none yet'}${roundels ? '   ·   Roundels: ' + roundels : ''}`, { fontFamily: UI_FONT, fontSize: '13px', color: DIM, wordWrap: { width: W - 260 } });
    }

    menu (items, opts) { this.m = new Menu(this, items, opts); return this.m; }

    update (time, delta) { if (this.m) { this.m.update(delta / 1000); } }
}

// ---------------------------------------------------------------------- title

export class TitleScene extends Screen
{
    constructor () { super('Title'); }

    // Before a run Carre picks a tool, then a lens (the Leadworks bench, for now this screen).
    create (data)
    {
        fitScene(this);
        if (data && data.tool) { this.pickLens(data.tool); return; }
        this.title('Saints of Broken Glass', 'Systems prototype: Act 1, Matins. Two saints, two tools, three lenses, four Roundels.');
        const saved = R.load();
        const items = [];
        const pick = (tool) => { this.fullscreen(); this.scene.restart({ tool }); };
        items.push({ x: 200, y: 170, w: 420, h: 230, title: 'Shardcast', body: TOOLS.shardcast.text + '\n\nThe starting tool. Panes and Roundels change how it behaves.', color: 0xd0d8e0, onPick: () => pick('shardcast') });
        items.push({ x: 660, y: 170, w: 420, h: 230, title: 'Kiln Embers', body: TOOLS.embers.text + '\n\nThe safest pick for new players.', color: 0xff9a3c, onPick: () => pick('embers') });
        if (saved)
        {
            items.push({ x: 200, y: 430, w: 880, h: 80, small: true, title: `Continue the run in progress (depth ${saved.row + 1}, ${TOOLS[saved.tool].name})`, body: 'Runs save at every map node.', color: 0xffd98a, onPick: () => { this.fullscreen(); this.run = saved; this.scene.start('Map'); } });
        }
        this.menu(items, { focus: saved ? 2 : 0 });
        this.add.text(W / 2, H - 70, 'Pick a tool for this run. Touch, mouse, keyboard (arrows and Enter) or gamepad (stick and A) all work here.',
            { fontFamily: UI_FONT, fontSize: '15px', color: DIM, align: 'center', wordWrap: { width: 1000 } }).setOrigin(0.5);
    }

    pickLens (tool)
    {
        this.title('Choose a lens', `${TOOLS[tool].name} in hand. Grisaille grinds a lens for the beam before each run.`);
        const go = (lens) =>
        {
            this.run = R.newRun((Date.now() ^ (Math.random() * 1e9)) >>> 0, tool, lens);
            R.save(this.run);
            this.scene.start('Map');
        };
        const ids = [ 'clear', 'burning', 'prism' ];
        const cols = { clear: 0xe8ebf0, burning: 0xffb060, prism: 0xb8a0ff };
        const items = ids.map((id, i) => ({ x: 120 + i * 360, y: 170, w: 320, h: 250, title: LENSES[id].name, body: LENSES[id].text, color: cols[id], onPick: () => go(id) }));
        items.push({ x: 440, y: 470, w: 400, h: 64, small: true, title: 'Back to tools', body: '', onPick: () => this.scene.restart({}) });
        this.menu(items, { focus: 0 });
    }

    // Phones get the whole screen once the player taps in.
    fullscreen ()
    {
        if (this.registry.get('touch') && !this.scale.isFullscreen) { try { this.scale.startFullscreen(); } catch (e) { /* not allowed */ } }
    }
}

// ---------------------------------------------------------------------- map

// Painted map view: how far it may zoom past fitting the painting, and how far above the plinths it looks.
const PAINTED = { maxZoom: 2.4, lookAhead: 0.08 };

// Depth map camera. Units: one depth step = 1. focal sets how big the near steps look.
const DEPTH = { horizon: 90, focal: 250, height: 3, near: 0.35, step: 2.3, back: 0.1, soft: 0.7, lean: 1.6, laneX: 4.2, laneZ: 0.6, follow: 2.2, nodeScale: 2.6, glide: 0.9 };

// Each act dresses the map differently. Matins: grey stone at dawn, warm light from the far end.
// The Held Breath: the choir under still black water. Nearer the Stars: open roof, night sky.
// Only Act 1 is playable; ?act=2 or ?act=3 previews the others.
const ACT_LOOK = {
    1: { name: 'Act 1: Matins', floor: 0x23252b, far: 0x6b5a4a, grid: 0x34363e, wall: 0x15161a, pier: 0x2e3038, glass: [ 0x6a4fa0, 0x2f6fb0, 0xb0473a, 0xc9a23a, 0x3d8a5a ], pools: 0.16, sky: null, water: false },
    2: { name: 'Act 2: The Held Breath', floor: 0x0c1a1e, far: 0x1d4a4a, grid: 0x1a3a40, wall: 0x0a1416, pier: 0x1a2a2e, glass: [ 0x2f8a8a, 0x2f6fb0, 0x3d8a5a, 0x6a9ab0 ], pools: 0.1, sky: null, water: true },
    3: { name: 'Act 3: Nearer the Stars', floor: 0x1a1830, far: 0x3a3070, grid: 0x2a2848, wall: null, pier: 0x2a2840, glass: [ 0x6a4fa0, 0xc9a23a, 0x8a7ad0, 0xd8c890 ], pools: 0.12, sky: 0x07061a, water: false }
};

function mix (a, b, t)
{
    const ch = (c, k) => (c >> k) & 255, m = k => Math.round(ch(a, k) + (ch(b, k) - ch(a, k)) * t);
    return (m(16) << 16) | (m(8) << 8) | m(0);
}

const NODE_LABEL = { fight: 'Fight', elite: 'Elite', shop: 'Shop', rest: 'Rest', event: 'Event', boss: 'The Carillon' };

export class MapScene extends Screen
{
    constructor () { super('Map'); }

    preload ()
    {
        for (const list of Object.values(ROUTES)) { for (const rt of list) { if (!this.textures.exists(`map_${rt.id}`)) { this.load.image(`map_${rt.id}`, rt.image); } } }
    }

    create ()
    {
        fitScene(this);
        const run = this.run;
        R.save(run);
        const actQ = +new URLSearchParams(location.search).get('act');
        this.look = ACT_LOOK[actQ] || ACT_LOOK[run.act || 1];
        this.add.text(W / 2, 6, this.look.name, { fontFamily: TITLE_FONT, fontSize: '32px', color: '#f1dfb6' }).setOrigin(0.5, 0);
        this.add.text(W / 2, 44, 'Colored doors lead to a saint\'s Panes. The ring is a Roundel.',
            { fontFamily: UI_FONT, fontSize: '14px', color: DIM, align: 'center', wordWrap: { width: 1100 } }).setOrigin(0.5, 0);

        const flat = new URLSearchParams(location.search).get('map') === 'flat';
        const mapQ = new URLSearchParams(location.search).get('map');
        const route = routeFor(run.act || 1, run.route);
        if (route && mapQ !== 'depth' && !flat) { this.createPainted(route); return; }
        if (!flat) { this.createDepth(); return; }
        const cols = run.map.length;
        const x0 = 90;
        const dx = (W - 180) / (cols - 1);
        const pos = (r, i, n) => ({ x: x0 + r * dx, y: 120 + (i + 0.5) * (480 / n), s: 1 });
        const g = this.add.graphics();
        for (let r = 0; r < cols - 1; r++)
        {
            run.map[r].forEach((nd, i) =>
            {
                const a = pos(r, i, run.map[r].length);
                for (const j of nd.links)
                {
                    const b = pos(r + 1, j, run.map[r + 1].length);
                    const live = r === run.row && i === run.col;
                    g.lineStyle(2, 0x5c6270, live ? 0.9 : 0.35);
                    g.lineBetween(a.x, a.y, b.x, b.y);
                }
            });
        }
        const next = R.reachable(run);
        const items = [];
        run.map.forEach((row, r) =>
        {
            row.forEach((nd, i) =>
            {
                const p = pos(r, i, row.length);
                const sh = nd.type === 'fight' ? shapeOf(nd.reward) : nd.type;
                const col = this.nodeColor(nd);
                const here = r === run.row && i === run.col;
                const past = r <= run.row;
                g.fillStyle(0x16171b, 1);
                g.fillCircle(p.x, p.y, 24);
                g.lineStyle(here ? 4 : 2, here ? 0xffffff : col, past && !here ? 0.3 : 0.9);
                g.strokeCircle(p.x, p.y, 24);
                drawShape(g, sh, p.x, p.y, 11, col, past && !here ? 0.35 : 1);
                if (r === run.row + 1 && next.includes(i)) { items.push(this.itemFor(nd, i, p)); }
            });
        });
        this.runBar();
        this.focusText = this.add.text(W / 2, 630, '', { fontFamily: UI_FONT, fontSize: '17px', color: INK, align: 'center' }).setOrigin(0.5);
        this.menu(items);
        this.m.g.setDepth(-1);
        this.m.g.setAlpha(0.55);
    }

    itemFor (nd, i, p)
    {
        const label = nd.type === 'fight' ? (nd.reward === 'roundel' ? 'Roundel' : SAINTS[nd.reward].name) : NODE_LABEL[nd.type];
        const w = Math.max(90, 110 * p.s), h = w * 0.85;
        return { x: p.x - w / 2, y: p.y - h * 0.55, w, h, title: '', body: '', color: this.nodeColor(nd), onPick: () => this.go(i), label, arena: nd.arena };
    }

    // ------------------------------------------------------------ painted map
    // The route is painted: plinths and paths are in the picture. The game marks what waits on each
    // plinth, lights the paths open from where Carré stands, and the view moves into the painting
    // one depth at a time, framing the plinths he can reach next.

    plinthAt (r, i)
    {
        const rt = this.route, run = this.run;
        if (r < 0) { return rt.start; }
        if (r >= rt.rows.length) { return rt.boss; }
        return rt.rows[r][i];
    }

    // Plinths look smaller further back; their painted radius grows with height in the picture.
    plinthR (pt) { const r = this.route.radius; return Math.max(8, r.k * (pt.y - r.y0)); }

    viewFor (row, col)
    {
        const rt = this.route, run = this.run;
        const here = this.plinthAt(row, col);
        const nextRow = row + 1;
        const pts = [ here ];
        if (nextRow < run.map.length) { run.map[nextRow].forEach((_, j) => pts.push(this.plinthAt(nextRow, j))); }
        const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
        const bw = Math.max(...xs) - Math.min(...xs) + 2.5 * this.plinthR(here), bh = Math.max(...ys) - Math.min(...ys) + 2.5 * this.plinthR(here);
        const k0 = Math.max(W / rt.w, H / rt.h);
        let k = Math.min(0.62 * W / bw, 0.52 * H / bh);
        k = Math.max(k0, Math.min(k0 * PAINTED.maxZoom, k));
        let cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2 - PAINTED.lookAhead * H / k;
        cx = Math.max(W / 2 / k, Math.min(rt.w - W / 2 / k, cx));
        cy = Math.max(H / 2 / k, Math.min(rt.h - H / 2 / k, cy));
        return { cx, cy, k };
    }

    toScreen (pt) { const v = this.view; return { x: W / 2 + (pt.x - v.cx) * v.k, y: H / 2 + (pt.y - v.cy) * v.k }; }

    createPainted (route)
    {
        const run = this.run;
        this.route = route;
        this.bgImg = this.add.image(0, 0, `map_${route.id}`).setOrigin(0).setDepth(-3);
        this.glowG = this.add.graphics().setDepth(1);
        this.markG = this.add.graphics().setDepth(2);
        this.shade = this.add.graphics().setDepth(-1);
        this.shade.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.55, 0.55, 0, 0); this.shade.fillRect(0, 0, W, 110);
        this.shade.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0, 0, 0.7, 0.7); this.shade.fillRect(0, H - 150, W, 150);
        const prev = run.row < 0 ? { row: -1, col: 0 } : { row: run.row - 1, col: 0 };
        this.viewTo = this.viewFor(run.row, run.col);
        this.viewFrom = run.row < 0 ? { ...this.viewTo, k: this.viewTo.k * 0.8 } : this.viewFor(prev.row, Math.min(prev.col, (run.map[prev.row] || [ 0 ]).length - 1));
        this.camT = 0;
        this.view = this.viewTo;
        const next = R.reachable(run);
        const items = next.map(i =>
        {
            const pt = this.plinthAt(run.row + 1, i);
            const p = this.toScreen(pt);
            p.s = this.plinthR(pt) * this.view.k / 40;
            const it = this.itemFor(run.map[run.row + 1][i], i, p);
            return it;
        });
        this.view = this.viewFrom;
        this.drawPainted();
        this.runBar();
        this.focusText = this.add.text(W / 2, 630, '', { fontFamily: UI_FONT, fontSize: '17px', color: INK, align: 'center' }).setOrigin(0.5).setDepth(3);
        this.menu(items);
        this.m.g.setDepth(0.5);
        this.m.g.setAlpha(0);
    }

    drawPainted ()
    {
        const run = this.run, v = this.view, g = this.markG.clear();
        this.bgImg.setPosition(W / 2 - v.cx * v.k, H / 2 - v.cy * v.k).setScale(v.k);
        const debug = new URLSearchParams(location.search).get('debug') === 'map';
        // Light the painted paths that are open from here.
        this.trails = [];
        const here = run.row < 0 ? { r: -1, i: 0 } : { r: run.row, i: run.col };
        for (const j of R.reachable(run))
        {
            const a = this.toScreen(this.plinthAt(here.r, here.i)), b = this.toScreen(this.plinthAt(here.r + 1, j));
            a.s = b.s = this.plinthR(this.plinthAt(here.r + 1, j)) * v.k / 40;
            this.trails.push({ a, b, col: this.nodeColor(run.map[here.r + 1][j]) });
        }
        if (debug)
        {
            g.lineStyle(2, 0x00ffcc, 0.8);
            for (let r = 0; r < run.map.length - 1; r++) { run.map[r].forEach((nd, i) => { for (const j of nd.links) { const a = this.toScreen(this.plinthAt(r, i)), b = this.toScreen(this.plinthAt(r + 1, j)); g.lineBetween(a.x, a.y, b.x, b.y); } }); }
        }
        // A marker over each plinth: a ring of the reward's color with its sign floating above.
        for (let r = run.map.length - 1; r >= 0; r--)
        {
            run.map[r].forEach((nd, i) =>
            {
                const pt = this.plinthAt(r, i), p = this.toScreen(pt), rad = this.plinthR(pt) * v.k;
                const sh = nd.type === 'fight' ? shapeOf(nd.reward) : nd.type;
                const col = this.nodeColor(nd);
                const isHere = r === run.row && i === run.col, past = r <= run.row && !isHere;
                const a = past ? 0.3 : 1;
                g.lineStyle(Math.max(1.5, rad * 0.08), isHere ? 0xffffff : col, 0.85 * a);
                g.strokeEllipse(p.x, p.y, rad * 1.7, rad * 0.62);
                drawShape(g, sh, p.x, p.y - rad * 0.75, Math.max(5, rad * 0.42), col, a);
            });
        }
        const st = this.toScreen(this.route.start);
        if (run.row < 0) { const rad = this.plinthR(this.route.start) * v.k; g.lineStyle(3, 0xffffff, 0.9); g.strokeEllipse(st.x, st.y, rad * 1.7, rad * 0.62); }
    }

    // ------------------------------------------------------------ depth map
    // The act is laid out along the nave floor, running away from the viewer. Each depth sits one
    // step further in, and a little further right, so the route leans diagonally into the distance.
    // When the map opens, the camera glides forward one step: Carré has walked deeper in.

    // World position of a node: x across the nave, z into it. The boss sits at the far end.
    worldPos (r, i, n)
    {
        const lane = n === 1 ? 0 : (i + 0.5) / n - 0.5;
        return { x: r * DEPTH.lean + lane * DEPTH.laneX, z: r * DEPTH.step + lane * DEPTH.laneZ };
    }

    // Perspective onto the screen from a camera at (cam.x, height 1, cam.z), horizon at DEPTH.horizon.
    project (x, z, y = 0)
    {
        const dz0 = z - this.cam.z;
        if (dz0 < DEPTH.near) { return null; }
        // Softened perspective: far rows shrink less than true perspective so they stay readable.
        const dz = Math.pow(dz0, DEPTH.soft);
        return { x: W / 2 + DEPTH.focal * (x - this.cam.x) / dz, y: DEPTH.horizon + DEPTH.focal * (DEPTH.height - y) / dz, s: DEPTH.nodeScale / dz };
    }

    camFor (row)
    {
        const r = Math.max(-1, Math.min(row, this.run.map.length - 3));
        return { z: r * DEPTH.step - DEPTH.back, x: (r + DEPTH.follow) * DEPTH.lean };
    }

    createDepth ()
    {
        const run = this.run;
        this.bgG = this.add.graphics().setDepth(-2);
        this.trailG = this.add.graphics();
        this.glowG = this.add.graphics().setDepth(1);
        this.nodeG = this.add.graphics().setDepth(2);
        this.camTo = this.camFor(run.row);
        const from = this.camFor(run.row - 1);
        this.cam = { ...from };
        this.camT = from.z === this.camTo.z ? 1 : 0;
        this.from = from;
        this.drawDepth();

        // Menu boxes sit where the next doors will be once the camera has arrived.
        const keep = this.cam;
        this.cam = this.camTo;
        const next = R.reachable(run);
        const items = next.map(i =>
        {
            const n = run.map[run.row + 1].length;
            const w = this.worldPos(run.row + 1, i, n);
            return this.itemFor(run.map[run.row + 1][i], i, this.project(w.x, w.z));
        });
        this.cam = keep;
        this.runBar();
        this.focusText = this.add.text(W / 2, 630, '', { fontFamily: UI_FONT, fontSize: '17px', color: INK, align: 'center' }).setOrigin(0.5).setDepth(3);
        this.menu(items);
        this.m.g.setDepth(0.5);
        this.m.g.setAlpha(0);
    }

    drawDepth ()
    {
        const run = this.run;
        const bg = this.bgG.clear(), g = this.trailG.clear(), ng = this.nodeG.clear();
        this.drawNaveDepth(bg);
        const at = (r, i) => { const n = run.map[r].length, w = this.worldPos(r, i, n); return this.project(w.x, w.z); };
        this.trails = [];
        const link = (a, b, col, alpha, live) =>
        {
            if (!a || !b) { return; }
            this.trail(g, a, b, col, alpha);
            if (live) { this.trails.push({ a, b, col }); }
        };
        if (run.row < 0)
        {
            const door = this.project(-0.6 * DEPTH.lean, -DEPTH.step);
            R.reachable(run).forEach(i => link(door, at(0, i), this.nodeColor(run.map[0][i]), 0.95, true));
        }
        for (let r = run.map.length - 2; r >= 0; r--)
        {
            run.map[r].forEach((nd, i) =>
            {
                for (const j of nd.links)
                {
                    const live = r === run.row && i === run.col;
                    link(at(r, i), at(r + 1, j), this.nodeColor(run.map[r + 1][j]), live ? 0.95 : r < run.row ? 0.15 : 0.3, live);
                }
            });
        }
        // Far nodes first so near plinths overlap them.
        for (let r = run.map.length - 1; r >= 0; r--)
        {
            run.map[r].forEach((nd, i) =>
            {
                const p = at(r, i);
                if (!p) { return; }
                const sh = nd.type === 'fight' ? shapeOf(nd.reward) : nd.type;
                const here = r === run.row && i === run.col;
                const fade = Math.min(1, Math.max(0, (p.s - 0.25) / 0.25));
                ng.setAlpha(1);
                this.plinth(ng, p, sh, this.nodeColor(nd), here, r <= run.row, nd.type === 'boss', fade);
            });
        }
    }

    // The act's hall in depth: floor fading into haze, piers down each side with window light
    // falling between them, and the far end (rose window, or open sky in Act 3).
    drawNaveDepth (g)
    {
        const L = this.look;
        const end = (this.run.map.length - 1) * DEPTH.step + 1.2;
        const left = -3, right = (this.run.map.length - 1) * DEPTH.lean + 3;
        const P = (x, z, y) => this.project(x, z, y);
        const z0 = this.cam.z + DEPTH.near + 0.02;
        const haze = z => Math.min(1, Math.max(0, (z - this.cam.z - 1.5) / 9));
        const backH = P(left, end) ? P(left, end).y - P(left, end, 5).y : 0;
        if (L.sky !== null)
        {
            const hz = P(left, end);
            g.fillStyle(L.sky, 1); g.fillRect(0, 0, W, hz ? hz.y : DEPTH.horizon);
            for (let k = 0; k < 90; k++)
            {
                const sx = (k * 733) % W, sy = (k * 397) % Math.max(1, (hz ? hz.y : 200));
                g.fillStyle(0xffffff, 0.25 + (k % 5) * 0.12); g.fillCircle(sx, sy, k % 7 === 0 ? 1.8 : 1);
            }
        }
        // Floor in bands so the far end sinks into the act's haze.
        for (let z = z0; z < end; z += 0.25)
        {
            const a = P(left - 3, z), b = P(right + 3, z), c = P(right + 3, Math.min(end, z + 0.26)), d = P(left - 3, Math.min(end, z + 0.26));
            if (!a || !d) { continue; }
            g.fillStyle(mix(L.floor, L.far, haze(z)), 1); g.fillPoints([ a, b, c, d ], true);
        }
        g.lineStyle(1, L.grid, 0.8);
        for (let z = Math.ceil(z0 * 2) / 2; z <= end; z += 0.5)
        {
            const a = P(left, z), b = P(right, z);
            if (a && b) { g.lineStyle(1, mix(L.grid, L.far, haze(z)), L.water ? 0.35 : 0.8); g.lineBetween(a.x, a.y, b.x, b.y); }
        }
        if (!L.water)
        {
            for (let x = left; x <= right + 0.01; x += 0.5)
            {
                const a = P(x, z0), b = P(x, end);
                if (a && b) { g.lineStyle(1, L.grid, 0.5); g.lineBetween(a.x, a.y, b.x, b.y); }
            }
        }
        // Back wall with the rose window above the Carillon (Act 3 has no roof or wall, only sky).
        const bl = P(left, end), br = P(right, end);
        const boss = this.worldPos(this.run.map.length - 1, 0, 1);
        const rose = P(boss.x, end), rr = backH * 0.24;
        if (L.wall !== null && bl && br)
        {
            g.fillStyle(mix(L.wall, L.far, 0.35), 1); g.fillRect(bl.x, bl.y - backH * 1.3, br.x - bl.x, backH * 1.3);
            for (let k = 0; k < 8; k++) { g.fillStyle(L.glass[k % L.glass.length], 0.6); g.slice(rose.x, rose.y - backH * 0.6, rr, k * Math.PI / 4, (k + 1) * Math.PI / 4, false); g.fillPath(); }
            g.lineStyle(2, 0x08090b, 1); g.strokeCircle(rose.x, rose.y - backH * 0.6, rr); g.strokeCircle(rose.x, rose.y - backH * 0.6, rr * 0.35);
        }
        else if (rose)
        {
            g.fillStyle(0xf0e6c0, 0.9); g.fillCircle(rose.x, rose.y - backH * 0.8, rr * 0.5);
            g.fillStyle(0xf0e6c0, 0.12); g.fillCircle(rose.x, rose.y - backH * 0.8, rr * 1.2);
        }
        // Piers down both sides, far ones first. Light from the window between two piers lands
        // on the floor beside them (on water it is a long broken shimmer).
        for (let z = Math.floor(end); z >= Math.ceil(z0); z--)
        {
            for (const x of [ left, right ])
            {
                const b = P(x, z);
                if (!b) { continue; }
                const dz = z - this.cam.z, h = b.y - P(x, z, L.sky !== null ? 3.5 : 7).y, w = Math.max(4, 0.35 * DEPTH.focal / Math.pow(dz, DEPTH.soft));
                const col = L.glass[(z + (x === left ? 0 : 2)) % L.glass.length];
                const inward = x === left ? 1 : -1;
                const p1 = P(x + inward * 0.2, z + 0.25), p2 = P(x + inward * 1.6, z + 0.45), p3 = P(x + inward * 1.6, z + 0.85), p4 = P(x + inward * 0.2, z + 0.75);
                if (p1 && p2 && p3 && p4) { g.fillStyle(col, L.pools * (1 - haze(z) * 0.6)); g.fillPoints([ p1, p2, p3, p4 ], true); }
                const win = P(x, z + 0.5, 4.2), winB = P(x, z + 0.5, 2.2);
                if (win && winB) { g.fillStyle(col, 0.45 * (1 - haze(z) * 0.5)); g.fillRect(win.x - w * 0.25, win.y, w * 0.5, winB.y - win.y); }
                g.fillStyle(mix(L.pier, L.far, haze(z) * 0.7), 1); g.fillRect(b.x - w / 2, b.y - h, w, h);
                if (L.water) { g.fillStyle(mix(L.pier, L.far, haze(z) * 0.7), 0.25); g.fillRect(b.x - w / 2, b.y, w, h * 0.35); }
                else { g.fillStyle(0x000000, 0.3); g.fillEllipse(b.x, b.y, w * 1.6, w * 0.5); }
            }
        }
    }

    nodeColor (nd) { return nd.type === 'fight' ? colorOf(nd.reward) : nd.type === 'elite' ? 0xd5d9e0 : nd.type === 'boss' ? 0xc08a5a : 0x9aa1ad; }

    // A path set into the floor like a strip of stained glass: lead edges, colored glass, cames across it.
    trail (g, a, b, col, alpha)
    {
        const w = 11 * (a.s + b.s) / 2;
        g.lineStyle(w + 4, 0x08090b, Math.min(1, alpha + 0.3)); g.lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(w, col, alpha * 0.75); g.lineBetween(a.x, a.y, b.x, b.y);
        g.lineStyle(w * 0.3, 0xffffff, alpha * 0.3); g.lineBetween(a.x, a.y, b.x, b.y);
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
        g.lineStyle(2, 0x08090b, Math.min(1, alpha + 0.3));
        for (let d = 26; d < len - 20; d += 24)
        {
            const x = a.x + dx * d / len, y = a.y + dy * d / len;
            g.lineBetween(x - nx * w / 2, y - ny * w / 2, x + nx * w / 2, y + ny * w / 2);
        }
    }

    // A stone plinth with the room's sign standing on it.
    plinth (g, p, sh, col, here, past, boss, fade = 1)
    {
        const rx = (boss ? 38 : 28) * p.s, ry = rx * 0.5, h = (boss ? 22 : 14) * p.s;
        const dim = (past && !here ? 0.4 : 1) * fade;
        g.fillStyle(0x000000, 0.35); g.fillEllipse(p.x + 4, p.y + h + 4, rx * 2.2, ry * 2.2);
        g.fillStyle(0x2a2c33, dim); g.fillRect(p.x - rx, p.y, rx * 2, h); g.fillEllipse(p.x, p.y + h, rx * 2, ry * 2);
        g.fillStyle(0x3b3e47, dim); g.fillEllipse(p.x, p.y, rx * 2, ry * 2);
        g.lineStyle(here ? 4 : 2, here ? 0xffffff : col, dim * 0.9); g.strokeEllipse(p.x, p.y, rx * 2, ry * 2);
        drawShape(g, sh, p.x, p.y - 18 * p.s, 15 * p.s, col, (past && !here ? 0.35 : 1) * fade);
    }

    go (i)
    {
        const run = this.run;
        const nd = R.enter(run, i);
        if (nd.type === 'fight' || nd.type === 'elite' || nd.type === 'boss') { this.scene.start('Fight'); return; }
        if (nd.type === 'shop') { this.scene.start('Choice', { mode: 'shop' }); return; }
        if (nd.type === 'rest') { this.scene.start('Choice', { mode: 'rest' }); return; }
        this.scene.start('Choice', { mode: 'event' });
    }

    update (time, delta)
    {
        super.update(time, delta);
        if (this.route && this.camT < 1)
        {
            this.camT = Math.min(1, this.camT + delta / 1000 / DEPTH.glide);
            const e = 1 - Math.pow(1 - this.camT, 3), A = this.viewFrom, B = this.viewTo;
            const lk = Math.log(A.k) + (Math.log(B.k) - Math.log(A.k)) * e;
            this.view = { cx: A.cx + (B.cx - A.cx) * e, cy: A.cy + (B.cy - A.cy) * e, k: Math.exp(lk) };
            this.drawPainted();
            if (this.camT === 1) { this.m.g.setAlpha(0.35); }
        }
        else if (this.cam && this.camT < 1)
        {
            this.camT = Math.min(1, this.camT + delta / 1000 / DEPTH.glide);
            const e = 1 - Math.pow(1 - this.camT, 3);
            this.cam = { x: this.from.x + (this.camTo.x - this.from.x) * e, z: this.from.z + (this.camTo.z - this.from.z) * e };
            this.drawDepth();
            if (this.camT === 1) { this.m.g.setAlpha(0.35); }
        }
        else if (this.m && this.cam && this.m.g.alpha === 0) { this.m.g.setAlpha(0.35); }
        if (this.trails && this.trails.length)
        {
            const g = this.glowG.clear(), k = 0.5 + 0.5 * Math.sin(time / 300);
            for (const t of this.trails) { g.lineStyle(20 * t.b.s, t.col, 0.08 + 0.12 * k); g.lineBetween(t.a.x, t.a.y, t.b.x, t.b.y); }
        }
        const it = this.m && this.m.items[this.m.focus];
        if (it)
        {
            const arena = it.arena ? ` · ${{ nave: 'The Nave', chapel: 'Side Chapel', cloister: 'The Cloister', belfry: 'Belfry Stair', gallery: 'Rose Window Gallery', tower: 'The Bell Tower' }[it.arena]}` : '';
            this.focusText.setText(`${it.label}${arena}`);
        }
    }
}

// ---------------------------------------------------------------------- rewards, shop, rest, events, summary

export class ChoiceScene extends Screen
{
    constructor () { super('Choice'); }

    init (data)
    {
        this.data_ = data;
        if (data.mode === 'shop' && !data.keep) { this.stock = null; }
    }

    create ()
    {
        fitScene(this);
        const d = this.data_;
        const run = this.run;
        if (d.mode === 'pane') { this.paneOffer(d.reward.saint, d.reward.options); }
        else if (d.mode === 'roundel') { this.roundelOffer(d.reward.options); }
        else if (d.mode === 'shop') { this.shop(R.shopStock(run)); }
        else if (d.mode === 'rest') { this.rest(); }
        else if (d.mode === 'event') { this.event(); }
        else if (d.mode === 'summary') { this.summary(); return; }
        this.runBar();
    }

    back () { this.scene.start('Map'); }

    cards (list, y = 160, h = 330)
    {
        const n = list.length;
        const w = Math.min(380, (W - 120 - (n - 1) * 24) / n);
        const x0 = (W - (n * w + (n - 1) * 24)) / 2;
        return list.map((c, i) => ({ x: x0 + i * (w + 24), y, w, h, ...c }));
    }

    paneOffer (saint, options)
    {
        const run = this.run;
        const S = SAINTS[saint];
        const line = R.rngFor(run, 'line', run.row).pick(LINES[saint]);
        this.title(`${S.name}, ${S.title}`, `"${line}"`);
        const items = this.cards(options.map(id =>
        {
            const p = PANES[id];
            const old = p.slot !== 'passive' ? run.slots[p.slot] : null;
            let body = `${SLOT_NAMES[p.slot]}${p.saint === 'tracery' ? ' · Tracery' : ''}\n\n${p.text}`;
            if (old) { body += `\n\nReplaces ${PANES[old].name}: ${PANES[old].text}`; }
            return { title: p.name, body, color: colorOf(p.saint === 'tracery' ? 'aurel' : p.saint), shape: shapeOf(p.saint === 'tracery' ? 'aurel' : p.saint), onPick: () => { R.takePane(run, id); this.back(); } };
        }));
        items.push({ x: 380, y: 520, w: 250, h: 64, small: true, title: `Reroll (${ECONOMY.rerollPrice} Jewels)`, body: '', disabled: run.jewels < ECONOMY.rerollPrice, color: 0x9aa1ad,
            onPick: () => { const o = R.reroll(run, saint); if (o) { this.scene.restart({ mode: 'pane', reward: { saint, options: o } }); } } });
        items.push({ x: 650, y: 520, w: 250, h: 64, small: true, title: 'Skip (+10 Jewels)', body: '', color: 0x9aa1ad, onPick: () => { run.jewels += 10; this.back(); } });
        this.menu(items);
    }

    roundelOffer (options)
    {
        const run = this.run;
        this.title('Roundels in the rubble', 'Roundels stack.');
        const items = this.cards(options.map(id => ({
            title: ROUNDELS[id].name, body: `${ROUNDELS[id].text}\n\nYou hold ${run.roundels[id] || 0}.`, color: 0xc9b6e8, shape: 'roundel',
            onPick: () => { R.takeRoundel(run, id); this.back(); }
        })));
        this.menu(items);
    }

    shop (stock)
    {
        const run = this.run;
        this.stock = this.stock || stock;
        this.title('A glazier\'s cart', `Spend Jewels. You have ${run.jewels}.`);
        const items = this.cards(this.stock.map(it => ({
            title: it.kind === 'repair' ? `Repair (${it.price})` : `${ROUNDELS[it.id].name} (${it.price})`,
            body: it.sold ? 'Sold.' : it.kind === 'repair' ? `Repair ${ECONOMY.repairAmount} Integrity.` : `${ROUNDELS[it.id].text}\n\nYou hold ${run.roundels[it.id] || 0}.`,
            color: it.kind === 'repair' ? 0xd5d9e0 : 0xc9b6e8, shape: it.kind === 'repair' ? 'rest' : 'roundel',
            disabled: it.sold || run.jewels < it.price || (it.kind === 'repair' && run.integrity >= run.maxIntegrity),
            onPick: () => { if (R.buy(run, it)) { sfxOf(this).tone(880, 0.15, 'sine', 0.1); this.scene.restart({ mode: 'shop', keep: true }); } }
        })), 160, 280);
        items.push({ x: W / 2 - 150, y: 470, w: 300, h: 64, small: true, title: 'Leave', body: '', color: 0x9aa1ad, onPick: () => this.back() });
        this.menu(items, { focus: items.findIndex(i => !i.disabled) });
    }

    rest ()
    {
        const run = this.run;
        this.title('A quiet chapel', 'Re-lead your cracks or temper your tool. Each temper can be taken once per run.');
        const items = this.cards(R.restOptions(run).map(o => ({
            title: o.kind === 'heal' ? `Re-lead (+${o.amount} Integrity)` : `Temper: ${o.name}`,
            body: o.kind === 'heal' ? 'Grisaille\'s lead holds the cracks together.' : o.text,
            color: o.kind === 'heal' ? 0xd5d9e0 : 0xff9a3c, shape: o.kind === 'heal' ? 'rest' : 'shop',
            onPick: () => { R.rest(run, o); this.back(); }
        })), 160, 260);
        this.menu(items);
    }

    event ()
    {
        const run = this.run;
        const ev = R.eventFor(run);
        this.title(ev.title, ev.text);
        const items = ev.options.map((o, i) => ({
            x: 240, y: 200 + i * 110, w: 800, h: 90, small: true, title: o.label, body: '', color: 0x9aa1ad,
            onPick: () => { const msg = R.resolveEvent(run, ev, i); this.m.destroy(); this.m = null; this.result(msg); }
        }));
        this.menu(items);
    }

    result (msg)
    {
        this.add.text(W / 2, 470, msg, { fontFamily: FONT, fontSize: '22px', color: INK }).setOrigin(0.5);
        this.menu([ { x: W / 2 - 150, y: 520, w: 300, h: 64, small: true, title: 'Continue', body: '', color: 0x9aa1ad, onPick: () => this.back() } ]);
    }

    summary ()
    {
        const run = this.run;
        R.clearSave();
        const s = run.stats;
        const won = run.result === 'won';
        this.title(won ? 'The Carillon falls' : 'Carré shattered', won
            ? 'Its bells crack open, and a thread of stolen gold light drifts upward. The prototype ends here.'
            : `Last hit by ${run.lastHitBy}. The borrowed Panes fly home to their saints' windows.`);
        const total = Object.values(s.damageBy).reduce((a, b) => a + b, 0) || 1;
        const pct = (v) => Math.round(100 * (v || 0) / total) + '%';
        const lines = [
            `Reached depth ${Math.min(run.row + 1, 9)} of 9 · run clock ${fmtTime(run.clock)} · fights ${s.fights} · kills ${s.kills}`,
            `Damage: beam ${pct(s.damageBy.beam)}, Flare ${pct(s.damageBy.flare)}, tool ${pct(s.damageBy.tool)}, Toll ${pct(s.damageBy.toll)}, Lantern ${pct(s.damageBy.lantern)}`,
            `Integrity lost ${Math.round(s.damageTaken)} · Jewels left ${run.jewels}`,
            '',
            `Panes: ${run.panes.map(id => PANES[id].name).join(', ') || 'none'}`,
            `Roundels: ${Object.entries(run.roundels).map(([ id, n ]) => ROUNDELS[id].name + ' x' + n).join(', ') || 'none'}`,
            `Tool: ${TOOLS[run.tool].name}${run.tempers.length ? ', tempered ' + run.tempers.join(', ') : ''}. Lens: ${LENSES[run.lens || 'clear'].name}`
        ];
        this.add.text(W / 2, 170, lines.join('\n'), { fontFamily: UI_FONT, fontSize: '18px', color: '#c9ced8', align: 'center', lineSpacing: 8, wordWrap: { width: 1100 } }).setOrigin(0.5, 0);
        this.summaryText = lines.join('\n');
        this.menu([
            { x: W / 2 - 320, y: 520, w: 300, h: 70, small: true, title: 'New run', body: '', color: 0xffd98a, onPick: () => this.scene.start('Title') },
            { x: W / 2 + 20, y: 520, w: 300, h: 70, small: true, title: 'Copy results', body: '', color: 0x9aa1ad, onPick: (it) => { navigator.clipboard && navigator.clipboard.writeText(this.summaryText).then(() => it._b.setText('Copied')).catch(() => {}); } }
        ]);
    }
}
