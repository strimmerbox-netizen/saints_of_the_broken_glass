// Screens outside the fights: title, map, rewards, shop, rest, events and the run summary.
import Phaser from 'phaser';
import { W, H, PANES, ROUNDELS, SAINTS, TOOLS, ECONOMY, LINES, clockLevel } from '../sim/data.js';
import * as R from '../sim/run.js';
import { Menu, drawShape, bar, fmtTime, sfxOf, FONT, UI_FONT, INK, DIM } from './ui.js';

const SLOT_NAMES = { beam: 'Beam', flare: 'Flare', dash: 'Dash', tool: 'Tool', passive: 'Passive' };

function colorOf (saint) { return SAINTS[saint] ? SAINTS[saint].color : 0xc9b6e8; }
function shapeOf (saint) { return SAINTS[saint] ? SAINTS[saint].shape : 'roundel'; }

class Screen extends Phaser.Scene
{
    get run () { return this.registry.get('run'); }
    set run (r) { this.registry.set('run', r); }

    title (text, sub)
    {
        this.add.text(W / 2, 40, text, { fontFamily: FONT, fontSize: '34px', color: INK }).setOrigin(0.5, 0);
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

    create ()
    {
        this.title('Saints of Broken Glass', 'Systems prototype: Act 1, the Fallen Nave. Two saints, two tools, four Roundels, grey boxes.');
        const saved = R.load();
        const items = [];
        const pick = (tool) =>
        {
            this.fullscreen();
            this.run = R.newRun((Date.now() ^ (Math.random() * 1e9)) >>> 0, tool);
            R.save(this.run);
            this.scene.start('Map');
        };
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

    // Phones get the whole screen once the player taps in.
    fullscreen ()
    {
        if (this.registry.get('touch') && !this.scale.isFullscreen) { try { this.scale.startFullscreen(); } catch (e) { /* not allowed */ } }
    }
}

// ---------------------------------------------------------------------- map

const NODE_LABEL = { fight: 'Fight', elite: 'Elite', shop: 'Shop', rest: 'Rest', event: 'Event', boss: 'The Carillon' };

export class MapScene extends Screen
{
    constructor () { super('Map'); }

    create ()
    {
        const run = this.run;
        R.save(run);
        this.add.text(W / 2, 16, 'Act 1: The Fallen Nave', { fontFamily: FONT, fontSize: '26px', color: INK }).setOrigin(0.5, 0);
        this.add.text(W / 2, 50, 'Pick a door. Colored doors lead to a saint and their Panes; the ring is a Roundel. The clock keeps rising, so the long way costs.',
            { fontFamily: UI_FONT, fontSize: '14px', color: DIM, align: 'center', wordWrap: { width: 1100 } }).setOrigin(0.5, 0);

        const cols = run.map.length;
        const x0 = 90;
        const dx = (W - 180) / (cols - 1);
        const pos = (r, i, n) => ({ x: x0 + r * dx, y: 120 + (i + 0.5) * (480 / n) });
        const g = this.add.graphics();
        for (let r = 0; r < cols - 1; r++)
        {
            run.map[r].forEach((nd, i) =>
            {
                const a = pos(r, i, run.map[r].length);
                for (const j of nd.links)
                {
                    const b = pos(r + 1, j, run.map[r + 1].length);
                    const onPath = r <= run.row;
                    g.lineStyle(2, 0x5c6270, onPath && r === run.row && i === run.col ? 0.9 : 0.35);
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
                const col = nd.type === 'fight' ? colorOf(nd.reward) : nd.type === 'elite' ? 0xd5d9e0 : nd.type === 'boss' ? 0xc08a5a : 0x9aa1ad;
                const here = r === run.row && i === run.col;
                const past = r <= run.row;
                g.fillStyle(0x16171b, 1);
                g.fillCircle(p.x, p.y, 24);
                g.lineStyle(here ? 4 : 2, here ? 0xffffff : col, past && !here ? 0.3 : 0.9);
                g.strokeCircle(p.x, p.y, 24);
                drawShape(g, sh, p.x, p.y, 11, col, past && !here ? 0.35 : 1);
                if (r === run.row + 1 && next.includes(i))
                {
                    const label = nd.type === 'fight' ? (nd.reward === 'roundel' ? 'Roundel' : SAINTS[nd.reward].name) : NODE_LABEL[nd.type];
                    items.push({ x: p.x - 54, y: p.y - 46, w: 108, h: 92, title: '', body: '', color: col, onPick: () => this.go(i), label, arena: nd.arena });
                }
            });
        });
        this.runBar();
        this.focusText = this.add.text(W / 2, 612, '', { fontFamily: UI_FONT, fontSize: '17px', color: INK, align: 'center' }).setOrigin(0.5);
        this.menu(items);
        this.m.g.setDepth(-1);
        this.m.g.setAlpha(0.55);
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
        const it = this.m && this.m.items[this.m.focus];
        if (it)
        {
            const arena = it.arena ? ` · ${{ nave: 'The Nave', chapel: 'Side Chapel', cloister: 'The Cloister', belfry: 'Belfry Stair', gallery: 'Rose Window Gallery', tower: 'The Bell Tower' }[it.arena]}` : '';
            this.focusText.setText(`${it.label}${arena}   (tap, Enter or A to go)`);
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
            const leads = R.leadsTo(run, id);
            let body = `${SLOT_NAMES[p.slot]}${p.saint === 'tracery' ? ' · Tracery' : ''}\n\n${p.text}`;
            if (old) { body += `\n\nReplaces ${PANES[old].name}: ${PANES[old].text}`; }
            if (leads.length) { body += `\n\nOpens: ${leads.join(', ')}`; }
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
        this.title('Roundels in the rubble', 'Pick one. Roundels stack with no cap and fit any build.');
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
        this.title('A quiet chapel', 'Rest here: re-lead your cracks, or temper your tool. Each temper can be taken once per run.');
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
            `Tool: ${TOOLS[run.tool].name}${run.tempers.length ? ', tempered ' + run.tempers.join(', ') : ''}`
        ];
        this.add.text(W / 2, 170, lines.join('\n'), { fontFamily: UI_FONT, fontSize: '18px', color: '#c9ced8', align: 'center', lineSpacing: 8, wordWrap: { width: 1100 } }).setOrigin(0.5, 0);
        this.summaryText = lines.join('\n');
        this.menu([
            { x: W / 2 - 320, y: 520, w: 300, h: 70, small: true, title: 'New run', body: '', color: 0xffd98a, onPick: () => this.scene.start('Title') },
            { x: W / 2 + 20, y: 520, w: 300, h: 70, small: true, title: 'Copy results', body: 'For playtest notes', color: 0x9aa1ad, onPick: (it) => { navigator.clipboard && navigator.clipboard.writeText(this.summaryText).then(() => it._b.setText('Copied')).catch(() => {}); } }
        ]);
    }
}
