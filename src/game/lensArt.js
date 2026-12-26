// The floating lenses as sprites cut from a Gemini painting (public/art/lenses.webp, 256 px cells, six to a row, 300 units
// across with the lens about 100 in radius). Each lens has a dark cell and a lit one. The lit one fades in
// with the light, so the glass is only gold while there is light in it.
import Phaser from 'phaser';
import { turned } from './focus.js';

const KEY = 'lenses';
const CELL = 256;
const R = 26;                        // the lens's radius on screen, in game units
const SCALE = (R / 100) * (300 / CELL);
const ART = {
    clear: { dark: 0, lit: 1 },
    burning: { dark: 2, lit: 3, hot: 4 },
    prism: { dark: 5, lit: 6 },
    shutter: { dark: 7, lit: 8, open: [ 9, 10, 11 ] }
};

export function preloadLenses (scene)
{
    if (!scene.textures.exists(KEY)) { scene.load.spritesheet(KEY, 'art/lenses.webp', { frameWidth: CELL, frameHeight: CELL }); }
}

export class LensArt
{
    constructor (scene, kind)
    {
        this.art = ART[kind] || ART.clear;
        // A container inside a container can lean a picture, which one alone can't.
        const image = () => scene.add.image(0, 0, KEY, this.art.dark).setScale(SCALE);
        // Lead has thickness: darker copies set back from the front show it when the lens turns.
        this.edge = [ 0x15171b, 0x2b3037, 0x434a54 ].map(c => image().setTintMode(Phaser.TintModes.FILL).setTint(c));
        // Toned down, because the camera's bloom turns pale glass into a white blob.
        this.dark = image().setTint(0xd4dadf);
        this.lit = image().setTint(this.art.open ? 0xfff4e0 : 0xd6c4aa);
        this.hot = image().setTint(0xd6c4aa);
        this.layers = [ ...this.edge, this.dark, this.lit, this.hot ].map(im => scene.add.container(0, 0, [ im ]));
        this.root = scene.add.container(0, 0, this.layers).setVisible(false);
    }

    hide () { this.root.setVisible(false); }

    // power: how much light is in it. heat: Burning Glass, 0 to 1. fill and open: Shutter, 0 to 1.
    draw (c, aim, depth, { power = 0, heat = 0, fill = 0, open = 0 })
    {
        const A = this.art;
        const m = turned(aim);
        this.layers.forEach((l, i) =>
        {
            const back = Math.max(0, 3 - i) * 1.6;
            l.setPosition(-Math.cos(aim) * back, -Math.sin(aim) * 0.6 * back).setRotation(m.after).setScale(m.sx, m.sy);
            l.first.setRotation(m.before);
        });
        this.root.setPosition(c.x, c.y).setDepth(depth).setVisible(true);
        this.lit.setFrame(A.lit).setAlpha(A.open ? fill : power);
        this.hot.setVisible(!!A.hot && heat > 0 || !!A.open && open > 0).setAlpha(A.open ? 1 : heat * power);
        if (A.hot) { this.hot.setFrame(A.hot); }
        if (A.open) { this.hot.setFrame(A.open[Math.min(A.open.length - 1, Math.floor(open * A.open.length))]); }
    }
}
