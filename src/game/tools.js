// Carre's tool art, painted in Gemini and cut by art/tools/cut/cut_tools.py (project files).
// Shardcast slivers fly tip first and stick in the floor as small mirrors; Kiln Embers are
// kiln coals with melted glass on them, thrown in an arc. ?tools=box shows the old lines.
import Phaser from 'phaser';
import { depthAt } from './depth.js';

export const TOOL_ART = new URLSearchParams(location.search).get('tools') !== 'box';
const FLY_LEN = 42;      // a sliver about a hand long, next to Carre at 150
const STUCK_H = 34;
const EMBER_H = 30;
const ARC = 0.28;        // seconds an ember is in the air

export function preloadTools (scene)
{
    if (!TOOL_ART) { return; }
    for (let i = 0; i < 3; i++)
    {
        scene.load.image(`tool_fly${i}`, `art/tools/shard_fly${i}.png`);
        scene.load.image(`tool_stuck${i}`, `art/tools/shard_stuck${i}.png`);
    }
    for (let i = 0; i < 4; i++) { scene.load.image(`tool_ember${i}`, `art/tools/ember${i}.png`); }
}

export class ToolArt
{
    constructor (scene)
    {
        this.scene = scene;
        this.on = TOOL_ART;
        this.pool = {};
        this.seen = new WeakMap();   // per shot, litter piece or ember: which picture, and when it appeared
        this.n = 0;
    }

    get (kind, key, depth)
    {
        const list = this.pool[kind] = this.pool[kind] || [];
        const i = this.used[kind] = (this.used[kind] || 0) + 1;
        let im = list[i - 1];
        if (!im) { im = this.scene.add.image(0, 0, key); list.push(im); }
        return im.setTexture(key).setVisible(true).setDepth(depth).setAlpha(1).setRotation(0).setFlipX(false);
    }

    info (o, t, extra)
    {
        let s = this.seen.get(o);
        if (!s) { s = { v: this.n++, t0: t, ...extra }; this.seen.set(o, s); }
        return s;
    }

    // Behind Carre when above him on screen, in front when below, like the enemies.
    depth (f, y, x) { return depthAt(y, f.H, x, f.arena.layers); }

    draw (f, t)
    {
        if (!this.on) { return; }
        this.used = {};
        for (const b of f.shots)
        {
            const s = this.info(b, t);
            const im = this.get('fly', `tool_fly${s.v % 3}`, this.depth(f, b.y, b.x));
            im.setOrigin(0.85, 0.5).setPosition(b.x, b.y - 26).setRotation(Math.atan2(b.dy, b.dx));
            im.setScale(FLY_LEN / im.width);
        }
        for (const l of f.litter)
        {
            if (!l.tool) { continue; }
            const s = this.info(l, t);
            const x = (l.ax + l.bx) / 2, y = (l.ay + l.by) / 2;
            const im = this.get('stuck', `tool_stuck${s.v % 3}`, this.depth(f, y, x));
            // Sinks in with a small wobble when it lands, then fades as it cools.
            const age = t - s.t0;
            const wob = age < 0.2 ? Math.sin(age * 60) * 0.12 * (1 - age / 0.2) : 0;
            im.setOrigin(0.5, 0.97).setPosition(x, y).setScale(STUCK_H / im.height).setRotation(wob)
                .setFlipX(l.bx - l.ax < 0).setAlpha(Math.min(1, l.life / 0.6));
        }
        for (const em of (f.embers || []))
        {
            const s = this.info(em, t, { sx: f.player.x, sy: f.player.y - 60 });
            const k = Math.min(1, (t - s.t0) / ARC);
            const x = s.sx + (em.x - s.sx) * k;
            const y = s.sy + (em.y - s.sy) * k - Math.sin(k * Math.PI) * 70;
            const im = this.get('ember', `tool_ember${s.v % 4}`, this.depth(f, em.y, em.x));
            const cool = Math.min(1, em.life / 0.8);
            im.setOrigin(0.5, 0.8).setPosition(x, y).setScale(EMBER_H / im.height)
                .setRotation(k < 1 ? k * 5 : 0).setAlpha(cool);
        }
        for (const kind in this.pool) { const u = this.used[kind] || 0; this.pool[kind].forEach((im, i) => { if (i >= u) { im.setVisible(false); } }); }
    }
}
