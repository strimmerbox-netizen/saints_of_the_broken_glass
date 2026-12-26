// The window light that fills Ardor, in the painted rooms. There is no outline: the painted light
// itself is brighter than the rest of the floor, and rays fall on it from its window. While Carre
// draws it in, it turns gold and flecks of it rise into his chest pane. When the Acolyte puts a
// shaft out, its color goes and leaves gray stone. The pictures come from scripts/window-light.py,
// and the shapes from src/sim/data.js, so the light on the floor is exactly the light that counts.
import Phaser from 'phaser';
import { LIGHT } from '../sim/data.js';
import { pointInPolygon } from '../geom.js';
import { depthAt } from './depth.js';
import PICTURES from './windowLight.json';

const LOW = 30;          // below this much Ardor the light calls to him: it swells more
const FLECKS = 26;       // flecks a second while he draws it in
const NEAR = 75;         // they come from the floor this close to him

const lightKey = (art) => `${art}_light`;

export function preloadLight (scene, art)
{
    if (PICTURES[art] && !scene.textures.exists(lightKey(art))) { scene.load.image(lightKey(art), `art/rooms/${lightKey(art)}.webp`); }
}

const ease = (from, to, rate, dt) => from + (to - from) * Math.min(1, rate * dt);

export class WindowLight
{
    constructor (scene, arena)
    {
        this.scene = scene;
        this.t = 0;
        this.due = 0;
        this.flecks = [];
        this.spare = [];
        const key = lightKey(arena.art);
        const tex = scene.textures.get(key);
        const k = arena.artScale;
        this.shafts = (PICTURES[arena.art] || []).map((pic, i) =>
        {
            const put = (name, box, depth, add) =>
            {
                const frame = `${name}${i}`;
                if (!tex.has(frame)) { tex.add(frame, 0, ...pic.cells[name]); }
                const im = scene.add.image(box.x * k, box.y * k, key, frame).setOrigin(0).setDisplaySize(box.w * k, box.h * k).setDepth(depth).setAlpha(0);
                return add ? im.setBlendMode(Phaser.BlendModes.ADD) : im;
            };
            const s = arena.shafts[i];
            return {
                on: 1, draw: 0,
                off: put('off', pic.floor, 0.6), glow: put('glow', pic.floor, 0.61, true), gold: put('gold', pic.floor, 0.62, true),
                // The rays stand on the light's near edge, so whoever is in the light is seen through
                // them, and a pillar or a person in front of it hides them.
                rays: put('rays', pic.rays, depthAt(s.y + s.h, arena.h), true)
            };
        });
    }

    // chest: where the light goes in.
    update (f, dt, chest)
    {
        this.t += dt;
        const p = f.player;
        const here = f.over && f.over !== 'cleared' ? null : f.inShaft(p.x, p.y);
        const drawing = here && !f.beamFiring && p.ardor < LIGHT.maxArdor - 0.01 ? here : null;
        const low = Math.max(0, 1 - p.ardor / LOW);
        this.shafts.forEach((v, i) =>
        {
            const s = f.shafts[i];
            v.on = ease(v.on, s.dousedT > 0 ? 0 : 1, 3.5, dt);
            v.draw = ease(v.draw, s === drawing ? 1 : 0, 6, dt);
            const swell = 0.5 + 0.5 * Math.sin(this.t * (1.5 + low) + i * 1.9);
            const breath = 1 - (0.14 + 0.2 * low) * (1 - swell);
            // Turning gold, the glass colors go out of the floor first, or blue and gold would add up to white.
            v.off.setAlpha(s.gone ? 0 : 0.94 * Math.max(1 - v.on, v.draw));
            v.glow.setAlpha(v.on * breath * 0.85 * (1 - v.draw));
            v.gold.setAlpha(v.on * v.draw * (0.9 + 0.08 * Math.sin(this.t * 5)));
            v.rays.setAlpha(v.on * breath * 0.5).setTint(v.draw > 0.5 ? 0xffd48a : 0xffffff);
        });
        this.drawFlecks(drawing, p, chest, dt);
    }

    drawFlecks (shaft, p, chest, dt)
    {
        this.due = shaft ? this.due + FLECKS * dt : 0;
        while (this.due >= 1)
        {
            this.due -= 1;
            const a = Math.random() * Math.PI * 2;
            const r = NEAR * Math.sqrt(Math.random());
            const x = p.x + Math.cos(a) * r;
            const y = p.y + Math.sin(a) * r * 0.55;
            if (!pointInPolygon(x, y, shaft.shape)) { continue; }
            const im = this.spare.pop() || this.scene.add.image(0, 0, this.scene.textures.exists('glow') ? 'glow' : 'mote').setBlendMode(Phaser.BlendModes.ADD).setDepth(4.6);
            this.flecks.push({ im: im.setVisible(true), x, y, t: 0, life: 0.55 + 0.35 * Math.random(), side: (Math.random() - 0.5) * 50, size: 9 + 9 * Math.random() });
        }
        this.flecks = this.flecks.filter(q =>
        {
            q.t += dt / q.life;
            if (q.t >= 1) { this.spare.push(q.im.setVisible(false)); return false; }
            // Slow off the floor, then drawn in, swinging a little to one side on the way.
            const u = q.t * q.t;
            const swing = Math.sin(q.t * Math.PI) * q.side;
            q.im.setPosition(q.x + (chest.x - q.x) * u + swing * (1 - u), q.y + (chest.y - q.y) * u - 10 * q.t * (1 - u))
                .setDisplaySize(q.size * (1 - 0.4 * u), q.size * (1 - 0.4 * u)).setTint(q.t < 0.25 ? 0xfff6e0 : 0xffcf70).setAlpha(Math.min(1, q.t * 6) * 0.95);
            return true;
        });
    }
}
